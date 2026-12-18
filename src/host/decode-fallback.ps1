# desktop-snap: decode formats that libvips cannot read (BMP/ICO/HEIC via WIC).
# Pure ASCII source for Windows PowerShell 5.1.
param(
  [Parameter(Mandatory = $true)][string]$InputPath,
  [Parameter(Mandatory = $true)][string]$Out,
  [int]$MaxEdge = 2560
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore

$stream = [System.IO.File]::OpenRead($InputPath)
try {
  $decoder = [System.Windows.Media.Imaging.BitmapDecoder]::Create(
    $stream,
    [System.Windows.Media.Imaging.BitmapCreateOptions]::PreservePixelFormat,
    [System.Windows.Media.Imaging.BitmapCacheOption]::OnLoad)

  # Multi-resolution ICO files store small frames first; take the largest.
  $best = $null
  $bestArea = -1
  foreach ($candidate in $decoder.Frames) {
    $area = [int64]$candidate.PixelWidth * [int64]$candidate.PixelHeight
    if ($area -gt $bestArea) {
      $bestArea = $area
      $best = $candidate
    }
  }
  if ($null -eq $best) { throw 'image decoder returned no frames' }

  $source = [System.Windows.Media.Imaging.BitmapFrame]::Create($best)
  $width = $source.PixelWidth
  $height = $source.PixelHeight
  if ($width -gt $MaxEdge -or $height -gt $MaxEdge) {
    $scale = [Math]::Min($MaxEdge / [double]$width, $MaxEdge / [double]$height)
    $transform = New-Object System.Windows.Media.ScaleTransform($scale, $scale)
    $resized = New-Object System.Windows.Media.Imaging.TransformedBitmap($source, $transform)
    $source = [System.Windows.Media.Imaging.BitmapFrame]::Create($resized)
  }

  $encoder = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
  $encoder.Frames.Add($source)
  $streamOut = [System.IO.File]::Create($Out)
  try {
    $encoder.Save($streamOut)
  } finally {
    $streamOut.Dispose()
  }
  Write-Output ('{"ok":true,"width":' + $width + ',"height":' + $height + '}')
} finally {
  $stream.Dispose()
}
