# dsh-screenshot-suite

> DeepSeek Harness（DSH）Windows 桌面端的**整屏截图 + 读图**插件。  
> 按 `Ctrl+Alt+S`，在真实屏幕上框选任意区域，截图直接进入当前会话输入框；同时提供 `read_any_image` 工具读取多种图片格式。

当前版本：**v1.0.0**（首个独立发布的整合版）

## 功能

- **整屏截图**：不限于 DSH 窗口，可以框选整个电脑桌面、其他软件窗口或任意区域。
- **三个入口**：全局快捷键 `Ctrl+Alt+S`、输入框左侧「+」菜单第一项「截取屏幕」、输入框右侧相机按钮。
- **先调整再确认**：冻结画面后悬停窗口可自动框选，也可拖拽自选区域；松手后可用 8 个手柄缩放、拖动选区平移，再按 `Enter` 或「确认」放入输入框。
- **多种读图格式**：内置 `read_any_image` 工具，可读取 PNG、JPEG、WebP、GIF、BMP、TIFF、AVIF、SVG、ICO、CUR、HEIC 等格式，并自动规范化为对话可用的图片。

## 安装（从 GitHub Release）

1. 打开 [GitHub Releases](https://github.com/Lan0316/dsh-screenshot-suite/releases)，下载最新版本的 `dsh-screenshot-suite-v1.0.0.zip`。
2. 解压到一个**固定且不会移动或删除**的文件夹，得到完整的 `dsh-screenshot-suite` 目录。目录里应能看到 `package.json`、`lib`、`runtime`、`cordis.patch.yml`。
3. 打开 DeepSeek Harness → 左侧「插件」→「添加插件」。
4. 选择解压后的 `dsh-screenshot-suite` **整个文件夹**（不是其中的某个文件）。
5. 启用插件；如果没有立即生效，重启 DSH。启动后输入框右侧应出现一个相机图标。

安装不需要运行 `npm install`。Windows 上需要带 `tkinter` 的 Python 3；DSH 桌面端自带的 Python 通常可以直接使用，也可通过环境变量 `DSH_SCREENSHOT_PYTHON` 指定解释器。

## 截图用法

### 启动截图

- 按 `Ctrl+Alt+S`：系统级全局热键，DSH 在后台、最小化或焦点在其他应用时也可用。
- 或点输入框右侧的**相机按钮**，选择「截取屏幕」。
- 或打开输入框左下的「+」菜单，第一项「截取屏幕」默认选中，直接按 `Enter` 即可。

开始后，DSH 会把本应用的窗口收起来，抓取整个虚拟桌面并显示冻结的框选画面。

### 框选与确认

1. 鼠标悬停在某个窗口上会自动框住该窗口；也可以按住鼠标拖动，自选任意区域。
2. 松开鼠标进入可调整状态：拖动手柄改变大小、拖动选区内部平移；右上角会显示当前像素尺寸。
3. 选区下方的确认条提供：
   - `⧉ 复制`：把当前选区写入剪贴板后退出，不放入输入框；
   - `✕ 取消`：取消本次截图；
   - `✓ 确认`：等同于按 `Enter`，把截图放进当前输入框。
4. `Esc` 或鼠标右键也可取消。截图放入输入框后不会自动发送，可以先写问题再按回车。

输入框里已有文字时也可以添加截图。若当前回复还在生成，插件会等待结束后自动放入（最长等待约 90 秒）。同一时间只允许一次框选。

### 操作速查

| 操作 | 效果 |
|---|---|
| `Ctrl+Alt+S` | 开始一次整屏框选 |
| `Enter` | 确认当前选区并放入输入框 |
| `Esc` / 鼠标右键 | 取消本次截图 |
| 鼠标悬停窗口 | 自动框选该窗口 |
| 鼠标拖拽 | 自定义选区 |
| 拖动手柄 / 选区内部 | 调整大小 / 平移 |
| 双击 | 进入调整状态，不会直接落图 |

## 读图工具 `read_any_image`

插件会向 DSH 的代理注册 `read_any_image` 工具。需要使用非常见格式或大图时，直接让助手调用即可，例如：

```text
用 read_any_image 看一下 C:\photos\sample.heic
```

- 支持 PNG、JPEG、WebP、GIF、BMP、TIFF、AVIF、SVG、ICO、CUR、HEIC 等常见格式（实际支持范围取决于 DSH 内置的 `sharp` 与 Windows 图像组件）。
- 读取后优先转为 PNG（有透明通道）或 JPEG（无透明通道）；最长边超过 2560 像素会等比缩小。
- GIF 取第一帧；单文件上限 80 MB。
- 相对路径按当前会话工作目录解析；结果会通过 DSH 的附件服务保存到当前对话中。

## 隐私与数据

- **截图路径**：抓屏、压暗、裁剪、PNG 编码在内存中完成，不写本地图片临时文件。只有点「复制」时才会写剪贴板。按「确认」后，图片作为会话附件交给 DSH，由 DSH 自己的附件子系统保存并随对话发送。
- **读图路径**：`read_any_image` 只读取用户指定或助手请求读取的本地图片。优先使用 DSH 安装中的 `sharp` 解码；需要 Windows 图像组件（WIC）兜底时，会在系统临时目录建立临时文件夹并在完成后清理。规范化后的图片同样交给 DSH 附件服务保存。
- 插件自身不包含账号系统、统计上报或第三方上传服务。

## 已知限制

1. 仅支持 Windows（抓屏依赖 Win32 GDI，全局热键依赖 `RegisterHotKey`）。
2. 如果 `Ctrl+Alt+S` 已被其他程序占用，全局热键会注册失败，此时退回「DSH 有焦点时可用」的页面级快捷键；可通过 `/screenshot/api/diag` 查看热键状态。
3. 多显示器按虚拟桌面整体抓取；旧版已知在某些负坐标布局下会退化为只贴主屏，遇到问题请反馈显示器排列。
4. 悬停自动框选只识别可见的顶层窗口，任务栏、桌面和无标题悬浮窗不会被选中。某些覆盖整个桌面的置顶浮层（例如 `NVIDIA GeForce Overlay`）可能被当成一个全屏窗口命中。
5. `read_any_image` 依赖 DSH 提供 `tools`、`attachments`、`fs` 等宿主服务及可解析的 `sharp`；若 DSH 版本接口变化，日志中会出现 `read_any_image not registered` 或解码错误。
6. 更新插件后需重启 DSH 或刷新窗口，客户端模块才会加载新版本。
7. 本整合版不提供旧版的「只截 DSH 窗口」入口和 `Ctrl+Alt+Shift+S` 快捷键；相机菜单和「+」菜单都只保留「截取屏幕」。

## 环境要求

| 项 | 要求 |
|---|---|
| 操作系统 | Windows 10/11（仅 `win32`） |
| DSH | `>= 0.2.2-rc.1` |
| Python（截图） | Python 3，需包含 `tkinter`；优先使用 DSH 自带运行时，也可用 `DSH_SCREENSHOT_PYTHON` 指定 |
| Pillow（可选） | 有则用抗锯齿绘制浮条与尺寸角标；没有则退回 Tk 图元，功能不变 |
| Node（仅开发/构建） | `^22.19 || >=24` |

找不到 Python 时，截图会给出明确错误而不是静默失败。

## 开发与自检

`lib/` 是可直接加载的构建产物，`src/` 是源码；构建脚本零第三方依赖。

```console
npm run check        # 构建 + 加载期校验 + 单元测试
npm run build        # 只构建 lib/
npm run verify       # 校验 lib/ 的宿主与客户端形状
```

在本机没有全局 Node 时，可以把 DSH 的 Node 目录加入 `PATH` 后运行；也可以直接运行 `node scripts/build.mjs`、`node scripts/verify.mjs`、`node --test`。

浮层与热键的 Python 自检位于 `runtime/` 与 `tests/`，适合在真实 Windows 桌面上排障；默认测试不会接管屏幕。

## 更新记录

见 [CHANGELOG.md](CHANGELOG.md)。更早的 `dsh-quick-screenshot` 版本历史见旧仓库的 Releases。

## 来源与许可

- 截图能力来自 `dsh-quick-screenshot 0.3.11`；
- 多格式读图能力来自 `dsh-desktop-snap`；
- 整合与打包：wwmww。

MIT License，见 [LICENSE](LICENSE)。
