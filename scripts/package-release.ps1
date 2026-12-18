#requires -Version 5.1
<#
.SYNOPSIS
  构建 dsh-screenshot-suite 的 GitHub Release 附件。
.DESCRIPTION
  先运行构建、加载校验与测试，再在 dist/ 生成：
    - dsh-screenshot-suite-v<version>.zip          解压后可在 DSH 中本地安装的插件包
    - dsh-screenshot-suite-v<version>-source.zip   可上传到 GitHub 仓库的完整源码包
    - SHA256SUMS.txt                               两个 zip 的 SHA-256
  本脚本自身不调用 GitHub、不进行任何上传。
#>
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$pkg = Get-Content -Raw -Encoding UTF8 (Join-Path $root 'package.json') | ConvertFrom-Json
$version = [string]$pkg.version
if ($version -notmatch '^\d+\.\d+\.\d+([-.][0-9A-Za-z.-]+)?$') { throw "package.json 的 version 无效：$version" }

Push-Location $root
try {
  foreach ($command in @('node scripts/build.mjs', 'node scripts/verify.mjs', 'node --test')) {
    Write-Host "==> $command"
    & cmd.exe /d /c $command
    if ($LASTEXITCODE -ne 0) { throw "校验失败（exit $LASTEXITCODE）：$command" }
  }
} finally {
  Pop-Location
}

$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$stage = Join-Path ([IO.Path]::GetTempPath()) ('dsh-screenshot-suite-release-' + [guid]::NewGuid().ToString('N'))
$installFolder = Join-Path $stage 'install\dsh-screenshot-suite'
$sourceFolder = Join-Path $stage 'source\dsh-screenshot-suite'
New-Item -ItemType Directory -Force -Path $installFolder, $sourceFolder, $stage | Out-Null

$installEntries = @(
  'package.json', 'cordis.patch.yml', 'icon.png', 'README.md', 'CHANGELOG.md', '安装说明.txt', 'LICENSE',
  'lib', 'docs', 'locale', 'runtime', 'src', 'scripts', 'tests'
)
$sourceEntries = @(
  '.gitignore', '.github', 'package.json', 'cordis.patch.yml', 'icon.png', 'README.md', 'CHANGELOG.md',
  '安装说明.txt', 'LICENSE', 'lib', 'docs', 'locale', 'runtime', 'src', 'scripts', 'tests'
)

function Copy-ReleaseEntries([string]$Destination, [string[]]$Entries) {
  foreach ($entry in $Entries) {
    $from = Join-Path $root $entry
    if (-not (Test-Path -LiteralPath $from)) { throw "缺少发布文件或目录：$entry" }
    Copy-Item -LiteralPath $from -Destination $Destination -Recurse -Force
  }
}

try {
  Copy-ReleaseEntries $installFolder $installEntries
  Copy-ReleaseEntries $sourceFolder $sourceEntries

  $installZip = Join-Path $dist "dsh-screenshot-suite-v$version.zip"
  $sourceZip = Join-Path $dist "dsh-screenshot-suite-v$version-source.zip"
  Remove-Item -LiteralPath $installZip, $sourceZip -Force -ErrorAction SilentlyContinue
  Compress-Archive -LiteralPath $installFolder -DestinationPath $installZip -CompressionLevel Optimal
  Compress-Archive -LiteralPath $sourceFolder -DestinationPath $sourceZip -CompressionLevel Optimal

  $sums = foreach ($file in @($installZip, $sourceZip)) {
    $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $(Split-Path -Leaf $file)"
  }
  $sumFile = Join-Path $dist 'SHA256SUMS.txt'
  [IO.File]::WriteAllLines($sumFile, [string[]]$sums, [Text.UTF8Encoding]::new($false))

  Write-Host ''
  Write-Host "发布文件已生成：$dist"
  Get-ChildItem -LiteralPath $dist -File | ForEach-Object {
    '{0}  ({1:N0} bytes)' -f $_.Name, $_.Length
  }
} finally {
  Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
}
