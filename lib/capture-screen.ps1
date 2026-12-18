# desktop-snap: capture the Windows virtual desktop to one PNG.
# Pure ASCII source for Windows PowerShell 5.1.
param(
  [Parameter(Mandatory = $true)][string]$Out
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

if (-not ('DesktopSnapNative' -as [type])) {
  Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class DesktopSnapNative {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
}
[DesktopSnapNative]::SetProcessDPIAware() | Out-Null

$vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
if ($vs.Width -le 0 -or $vs.Height -le 0) { throw 'no usable desktop bounds' }

$bmp = New-Object System.Drawing.Bitmap($vs.Width, $vs.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
try {
  $g.CopyFromScreen($vs.X, $vs.Y, 0, 0, (New-Object System.Drawing.Size($vs.Width, $vs.Height)), [System.Drawing.CopyPixelOperation]::SourceCopy)
} finally {
  $g.Dispose()
}
try {
  $bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
  $bmp.Dispose()
}
Write-Output ('{"ok":true,"width":' + $vs.Width + ',"height":' + $vs.Height + '}')
