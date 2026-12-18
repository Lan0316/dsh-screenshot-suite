/**
 * desktop-snap  —  host half.
 *
 * 1. GET  /desktop-snap/capture        full virtual desktop, frozen as PNG
 * 2. POST /desktop-snap/convert?name=  any common image format -> PNG/JPEG
 * 3. read_any_image tool                read any common image format into chat
 *
 * The browser half is client.js.  Everything here is local: screenshots and
 * uploaded image bytes never leave the machine.
 */
import { createRequire } from 'node:module'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import { homedir, tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = fileURLToPath(new URL('.', import.meta.url))
const execFileAsync = promisify(execFile)

const MAX_UPLOAD_BYTES = 80 * 1024 * 1024
const MAX_INPUT_PIXELS = 268402689 // 16384 * 16384; still limited, but accepts most camera images
const MAX_EDGE = 2560
const ROUTE_BASE = '/desktop-snap'

export const name = 'desktop-snap'
export const inject = []

function log(...args) {
  console.log('[desktop-snap]', ...args)
}

/* -------------------------------------------------------------------------- */
/* DSH module resolution                                                       */
/* -------------------------------------------------------------------------- */

let defineTool
try {
  const mod = await import('@deepseek-ai/dsh-tools')
  defineTool = mod.defineTool ?? mod.default?.defineTool
} catch (firstError) {
  const candidates = []
  if (process.env.DSH_INSTALL_DIR) {
    candidates.push(resolve(process.env.DSH_INSTALL_DIR, '..', 'dsh-tools', 'lib', 'index.js'))
    candidates.push(resolve(process.env.DSH_INSTALL_DIR, '..', 'dsh-tools', 'dist', 'index.js'))
  }
  for (const candidate of candidates) {
    try {
      const mod = await import(pathToFileURL(candidate).href)
      defineTool = mod.defineTool ?? mod.default?.defineTool
      if (defineTool) break
    } catch { /* try the next location */ }
  }
  if (!defineTool) log('defineTool unavailable:', String(firstError?.message ?? firstError))
}

function installAnchors() {
  const anchors = []
  const seen = new Set()
  const add = (value) => {
    if (!value || seen.has(value)) return
    seen.add(value)
    anchors.push(value)
  }
  if (process.env.DSH_INSTALL_DIR) add(join(process.env.DSH_INSTALL_DIR, 'package.json'))
  try {
    const toolsEntry = fileURLToPath(import.meta.resolve('@deepseek-ai/dsh-tools'))
    add(toolsEntry)
  } catch { /* bare resolution is not required for sharp */ }
  for (const arg of process.argv.slice(1)) {
    if (typeof arg !== 'string') continue
    if (/[\\/]dsh[\\/]?$/i.test(arg.replace(/[\\/]+$/, ''))) add(join(arg, 'package.json'))
  }
  add(fileURLToPath(import.meta.url))
  return anchors
}

let sharpPromise
async function getSharp() {
  if (!sharpPromise) {
    sharpPromise = (async () => {
      const failures = []
      for (const anchor of installAnchors()) {
        try {
          const requireFrom = createRequire(anchor)
          const resolved = requireFrom.resolve('sharp')
          const sharp = requireFrom(resolved)
          if (typeof sharp === 'function') return sharp
        } catch (error) {
          failures.push(String(error?.message ?? error).slice(0, 140))
        }
      }
      throw new Error(`无法加载本机图片转换组件 sharp：${failures[0] ?? 'not found'}`)
    })()
  }
  return sharpPromise
}

/* -------------------------------------------------------------------------- */
/* Screen capture                                                              */
/* -------------------------------------------------------------------------- */

async function captureDesktopPng() {
  if (process.platform !== 'win32') {
    throw new Error('当前版本的桌面截图只支持 Windows')
  }
  const out = join(tmpdir(), `desktop-snap-${randomUUID()}.png`)
  try {
    const { stderr } = await execFileAsync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', join(HERE, 'capture-screen.ps1'), '-Out', out,
    ], { windowsHide: true, timeout: 30000, maxBuffer: 1 << 20 })
    if (stderr && /Exception|Error|错误/i.test(String(stderr))) {
      throw new Error(String(stderr).trim().slice(0, 240))
    }
    const png = await readFile(out)
    if (png.length < 100) throw new Error('系统返回了空白的截图')
    return png
  } catch (error) {
    const detail = String(error?.stderr || error?.message || error).trim().replace(/\s+/g, ' ').slice(0, 240)
    throw new Error(`桌面截图失败：${detail}`)
  } finally {
    await rm(out, { force: true }).catch(() => {})
  }
}

/* -------------------------------------------------------------------------- */
/* Image normalization                                                         */
/* -------------------------------------------------------------------------- */

async function decodeWithWindows(data) {
  if (process.platform !== 'win32') throw new Error('该格式需要 Windows 图像解码器')
  const work = join(tmpdir(), `desktop-snap-decode-${randomUUID()}`)
  await mkdir(work, { recursive: true })
  const input = join(work, 'input.bin')
  const output = join(work, 'decoded.png')
  try {
    await writeFile(input, data)
    await execFileAsync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Sta', '-ExecutionPolicy', 'Bypass',
      '-File', join(HERE, 'decode-fallback.ps1'),
      '-InputPath', input, '-Out', output, '-MaxEdge', String(MAX_EDGE),
    ], { windowsHide: true, timeout: 35000, maxBuffer: 1 << 20 })
    const decoded = await readFile(output)
    if (decoded.length < 100) throw new Error('Windows 图像解码器返回了空结果')
    return decoded
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * Convert raw image bytes into a chat-safe PNG (with alpha) or JPEG (without
 * alpha), capped at 2560px on the longest side. Returns the final bytes and
 * enough metadata for both the HTTP route and the read_any_image tool.
 */
async function normalizeImage(data, originalName = 'image') {
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data)
  if (!bytes.length) throw new Error('图片内容为空')
  const sharp = await getSharp()

  const render = async (sourceBytes, meta) => {
    const pipeline = sharp(sourceBytes, {
      limitInputPixels: MAX_INPUT_PIXELS,
      pages: 1,
      animated: false,
      density: 144,
    }).rotate().resize({
      width: MAX_EDGE,
      height: MAX_EDGE,
      fit: 'inside',
      withoutEnlargement: true,
    })

    let mediaType
    if (meta.hasAlpha) {
      pipeline.png({ compressionLevel: 8 })
      mediaType = 'image/png'
    } else {
      pipeline.flatten({ background: '#ffffff' }).jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
      mediaType = 'image/jpeg'
    }
    const { data: out, info } = await pipeline.toBuffer({ resolveWithObject: true })
    return { data: out, mediaType, width: info.width, height: info.height }
  }

  let meta
  let result
  let converter = 'sharp'
  try {
    meta = await sharp(bytes, {
      limitInputPixels: MAX_INPUT_PIXELS, pages: 1, animated: false, density: 144,
    }).metadata()
    result = await render(bytes, meta)
  } catch (firstError) {
    if (process.platform !== 'win32') {
      throw new Error(`无法解码图片：${String(firstError?.message ?? firstError).slice(0, 180)}`)
    }
    let decoded
    try {
      decoded = await decodeWithWindows(bytes)
    } catch (secondError) {
      throw new Error(
        `无法解码这张图片（${String(extname(originalName) || '未知格式').toLowerCase()}）。`
        + `sharp: ${String(firstError?.message ?? firstError).slice(0, 100)}；`
        + `Windows: ${String(secondError?.message ?? secondError).slice(0, 100)}`,
      )
    }
    converter = 'windows-wic'
    const decodedSharp = sharp(decoded, {
      limitInputPixels: MAX_INPUT_PIXELS, pages: 1, animated: false,
    })
    meta = await decodedSharp.metadata()
    result = await render(decoded, meta)
  }

  return {
    ...result,
    converter,
    sourceFormat: meta.format ?? null,
    sourceWidth: Number.isFinite(meta.width) ? meta.width : null,
    sourceHeight: Number.isFinite(meta.height) ? meta.height : null,
  }
}

/* -------------------------------------------------------------------------- */
/* Small HTTP helpers                                                          */
/* -------------------------------------------------------------------------- */

function sendJson(res, status, payload) {
  if (res.headersSent) {
    try { if (!res.writableEnded) res.end() } catch { /* gone */ }
    return
  }
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(body)
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let settled = false
    const fail = (message, statusCode) => {
      if (settled) return
      settled = true
      const error = new Error(message)
      error.statusCode = statusCode
      reject(error)
    }
    req.on('data', (chunk) => {
      if (settled) return
      size += chunk.length
      if (size > limit) {
        fail(`图片太大了：最大 ${Math.round(limit / 1024 / 1024)} MB`, 413)
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (settled) return
      settled = true
      resolve(Buffer.concat(chunks))
    })
    req.on('aborted', () => fail('浏览器中断了图片上传', 400))
    req.on('error', (error) => fail(String(error?.message ?? error), 400))
  })
}

function outputExtension(mediaType) {
  return mediaType === 'image/png' ? 'png' : 'jpg'
}

function convertedName(originalName, mediaType) {
  const base = String(originalName || 'image').replace(/^.*[\\/]/, '')
  const stem = base.replace(/\.[^./\\]+$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 120) || 'image'
  return `${stem}.${outputExtension(mediaType)}`
}

/* -------------------------------------------------------------------------- */
/* HTTP routes                                                                 */
/* -------------------------------------------------------------------------- */

async function handleCapture(req, res) {
  const method = String(req.method || 'GET').toUpperCase()
  if (method !== 'GET' && method !== 'POST') return sendJson(res, 405, { ok: false, error: '只支持 GET/POST' })
  try {
    const png = await captureDesktopPng()
    res.writeHead(200, {
      'content-type': 'image/png',
      'content-length': String(png.length),
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    })
    res.end(png)
  } catch (error) {
    sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
  }
}

async function handleConvert(req, res) {
  if (String(req.method || 'GET').toUpperCase() !== 'POST') {
    return sendJson(res, 405, { ok: false, error: '只支持 POST' })
  }
  try {
    const url = new URL(req.url || '/', 'http://desktop-snap.local')
    const originalName = (url.searchParams.get('name') || 'image').slice(0, 240)
    const declaredLength = Number(req.headers['content-length'])
    if (Number.isFinite(declaredLength) && declaredLength > MAX_UPLOAD_BYTES) {
      return sendJson(res, 413, { ok: false, error: `图片太大了：最大 ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB` })
    }
    const body = await readBody(req, MAX_UPLOAD_BYTES)
    if (!body.length) return sendJson(res, 400, { ok: false, error: '没有收到图片内容' })

    let normalized
    try {
      normalized = await normalizeImage(body, originalName)
    } catch (error) {
      return sendJson(res, 422, { ok: false, error: String(error?.message ?? error) })
    }

    const finalName = convertedName(originalName, normalized.mediaType)
    res.writeHead(200, {
      'content-type': normalized.mediaType,
      'content-length': String(normalized.data.length),
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-desktop-snap-name': encodeURIComponent(finalName),
      'x-desktop-snap-converter': normalized.converter,
    })
    res.end(normalized.data)
  } catch (error) {
    const status = Number(error?.statusCode) || 500
    sendJson(res, status, { ok: false, error: String(error?.message ?? error) })
  }
}

function registerRoutes(ctx) {
  if (typeof ctx?.inject !== 'function') return
  ctx.inject(['webServer'], (webCtx) => {
    const server = webCtx.webServer
    if (!server || typeof server.register !== 'function') return

    let admission
    ctx.inject(['connection'], (connectionCtx) => {
      admission = (req) => connectionCtx.connection.requestRejection(req)
      return () => { admission = undefined }
    })

    const guard = (routeName, handler) => (req, res) => {
      try {
        if (typeof admission === 'function') {
          const rejection = admission(req)
          if (rejection !== undefined && rejection !== null) {
            const status = rejection === 401 ? 401 : rejection === 503 ? 503 : 403
            sendJson(res, status, { ok: false, error: 'forbidden' })
            return
          }
        }
        Promise.resolve(handler(req, res)).catch((error) => {
          log(routeName, 'failed:', String(error?.message ?? error))
          sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
        })
      } catch (error) {
        log(routeName, 'failed:', String(error?.message ?? error))
        sendJson(res, 500, { ok: false, error: String(error?.message ?? error) })
      }
    }

    const routes = new Map([
      [`${ROUTE_BASE}/capture`, guard('capture', handleCapture)],
      [`${ROUTE_BASE}/convert`, guard('convert', handleConvert)],
    ])
    const disposers = []
    for (const [path, handler] of routes) {
      try {
        const dispose = server.register({ kind: 'exact', path, handler })
        if (typeof dispose === 'function') disposers.push(dispose)
      } catch (error) {
        console.warn(`[desktop-snap] route ${path} failed:`, error?.message ?? error)
      }
    }
    return () => {
      for (const dispose of disposers) {
        try { dispose() } catch { /* plugin unloading */ }
      }
    }
  })
}

/* -------------------------------------------------------------------------- */
/* read_any_image agent tool                                                   */
/* -------------------------------------------------------------------------- */

const IMAGE_VALUE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: true,
  properties: {
    attachmentId: { type: 'string', required: true },
    mediaType: { type: 'string', enum: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'], required: true },
    bytes: { type: 'integer', required: true },
    width: { type: 'integer', required: true },
    height: { type: 'integer', required: true },
    name: { type: 'string' },
    originalDimensions: {
      type: 'object',
      additionalProperties: false,
      properties: {
        width: { type: 'integer', required: true },
        height: { type: 'integer', required: true },
      },
    },
  },
}

function registerReadTool(ctx) {
  if (typeof ctx?.inject !== 'function') return
  if (typeof defineTool !== 'function') {
    log('read_any_image not registered because defineTool is unavailable')
    return
  }
  ctx.inject(['tools', 'attachments', 'fs', 'workingDirectory'], (scope) => {
    const attachments = scope.get('attachments')
    const fs = scope.get('fs')
    const workingDirectory = scope.get('workingDirectory')
    if (!attachments?.saveImage || !fs?.resolve || !fs?.readBytes) {
      log('read_any_image not registered because filesystem/attachment services are unavailable')
      return
    }

    scope.tools.register(defineTool({
      name: 'read_any_image',
      description: '读取各种常见格式的图片并直接显示出来：PNG、JPEG、WebP、GIF、BMP、TIFF、AVIF、SVG、ICO、CUR、HEIC 等。'
        + '大图会自动缩小；需要查看非标准格式的图片时使用本工具，不要为了看图安装图像库或外部转换工具。',
      parameters: {
        file_path: {
          type: 'string',
          required: true,
          description: '图片文件路径。相对路径按当前会话工作目录解析。',
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            path: { type: 'string', required: true },
            image: IMAGE_VALUE_SCHEMA,
            note: { type: 'string' },
          },
        },
        render: (_args, value) => {
          const image = value.image
          const scaled = image.originalDimensions
            ? `（原图 ${image.originalDimensions.width}×${image.originalDimensions.height}，已自动缩小）`
            : ''
          const text = `<path>${value.path}</path>\n<type>image</type>\n<content>\n`
            + `${image.mediaType} image, ${image.width}×${image.height} px, ${image.bytes} bytes${scaled}\n</content>`
            + (value.note ? `\n${value.note}` : '')
          return [
            { type: 'text', text },
            { type: 'image', attachment: image },
          ]
        },
        presentationMeta: (_args, value) => ({ path: value.path }),
      },
      isConcurrencySafe: () => true,
      host: 'bound',
      async execute(args, exec) {
        const rawPath = String(args?.file_path ?? '').trim()
        if (!rawPath) throw new Error('file_path 不能为空')

        const cwd = exec.agent === undefined
          ? undefined
          : await workingDirectory.ensure(exec.agent, exec.signal)
        const options = { ...(cwd === undefined ? {} : { cwd }), signal: exec.signal }
        const target = await fs.resolve(rawPath, options)
        const info = await fs.stat(target, exec.signal)
        if (info === undefined) throw new Error(`找不到图片文件：${target.displayPath}`)
        if (info.type !== 'file') throw new Error(`不是普通文件：${target.displayPath}`)

        const bytes = await fs.readBytes(target, exec.signal, MAX_UPLOAD_BYTES)
        const normalized = await normalizeImage(bytes, target.displayPath)
        const attachedName = convertedName(originalNameFromPath(target.displayPath), normalized.mediaType)
        const width = normalized.width
        const height = normalized.height
        const originalDimensions = normalized.sourceWidth && normalized.sourceHeight
          && (normalized.sourceWidth > width || normalized.sourceHeight > height)
          ? { width: normalized.sourceWidth, height: normalized.sourceHeight }
          : undefined

        let ref
        try {
          ref = await attachments.saveImage({
            data: normalized.data,
            mediaType: normalized.mediaType,
            name: attachedName,
            ...(originalDimensions ? { originalDimensions } : {}),
          })
        } catch (error) {
          throw new Error(`图片已解码，但保存到对话附件失败：${String(error?.message ?? error).slice(0, 200)}`)
        }

        try { scope.emit('fs/observed', target, { kind: 'present', version: info.version }, exec) } catch { /* optional hook */ }

        const note = normalized.converter === 'windows-wic'
          ? `原格式 ${normalized.sourceFormat ?? extname(target.displayPath) ?? '未知'} 已在本机转换为 ${normalized.mediaType}。`
          : (normalized.sourceFormat && !['jpeg', 'png'].includes(normalized.sourceFormat)
            ? `原格式 ${normalized.sourceFormat} 已在本机转换为 ${normalized.mediaType}${width < (normalized.sourceWidth ?? width) ? ' 并缩小' : ''}。`
            : '')

        return {
          path: typeof fs.processPath === 'function' ? fs.processPath(target) : String(target.displayPath ?? rawPath),
          image: {
            attachmentId: ref.attachmentId,
            mediaType: ref.mediaType,
            bytes: ref.bytes,
            width: ref.width,
            height: ref.height,
            ...(ref.name === undefined ? {} : { name: ref.name }),
            ...(ref.originalDimensions === undefined ? {} : { originalDimensions: { ...ref.originalDimensions } }),
          },
          ...(note ? { note } : {}),
        }
      },
    }))
    log('read_any_image registered')
  })
}

function originalNameFromPath(value) {
  return basename(String(value || 'image'))
}

function registerAll(ctx) {
  try { registerRoutes(ctx) } catch (error) { log('route registration failed:', String(error?.message ?? error)) }
  try { registerReadTool(ctx) } catch (error) { log('tool registration failed:', String(error?.message ?? error)) }
  log('host loaded')
}

export function apply(ctx) {
  registerAll(ctx)
}
