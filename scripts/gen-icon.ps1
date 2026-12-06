param(
  [string]$OutPath = "build\icon.ico"
)

Add-Type -AssemblyName System.Drawing

$outDir = Split-Path -Parent $OutPath
if ($outDir -and -not (Test-Path $outDir)) {
  New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}

function New-StarPngBytes([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.Clear([System.Drawing.Color]::Transparent)

  # Rounded dark navy background with subtle cyan border
  $pad = [float]($size * 0.06)
  $w = [float]($size - $pad * 2)
  $r = [float]($size * 0.24)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc($pad, $pad, $r, $r, 180, 90)
  $path.AddArc($pad + $w - $r, $pad, $r, $r, 270, 90)
  $path.AddArc($pad + $w - $r, $pad + $w - $r, $r, $r, 0, 90)
  $path.AddArc($pad, $pad + $w - $r, $r, $r, 90, 90)
  $path.CloseFigure()

  $bgRect = New-Object System.Drawing.RectangleF(0, 0, [float]$size, [float]$size)
  $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $bgRect,
    [System.Drawing.Color]::FromArgb(255, 11, 19, 43),
    [System.Drawing.Color]::FromArgb(255, 24, 42, 86),
    45.0
  )
  $g.FillPath($bgBrush, $path)

  $borderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(220, 56, 189, 248), [float][Math]::Max(1.2, $size * 0.04))
  $g.DrawPath($borderPen, $path)

  # 4-point cyan-indigo star
  $cx = [float]($size / 2.0)
  $cy = [float]($size / 2.0)
  $outer = [float]($size * 0.36)
  $inner = [float]($size * 0.115)
  [System.Drawing.PointF[]]$pts = @(
    (New-Object System.Drawing.PointF($cx, ($cy - $outer))),
    (New-Object System.Drawing.PointF(($cx + $inner), ($cy - $inner))),
    (New-Object System.Drawing.PointF(($cx + $outer), $cy)),
    (New-Object System.Drawing.PointF(($cx + $inner), ($cy + $inner))),
    (New-Object System.Drawing.PointF($cx, ($cy + $outer))),
    (New-Object System.Drawing.PointF(($cx - $inner), ($cy + $inner))),
    (New-Object System.Drawing.PointF(($cx - $outer), $cy)),
    (New-Object System.Drawing.PointF(($cx - $inner), ($cy - $inner)))
  )
  $starRect = New-Object System.Drawing.RectangleF(($cx - $outer), ($cy - $outer), ($outer * 2), ($outer * 2))
  $starBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $starRect,
    [System.Drawing.Color]::FromArgb(255, 56, 189, 248),
    [System.Drawing.Color]::FromArgb(255, 129, 140, 248),
    45.0
  )
  $g.FillPolygon($starBrush, $pts)

  # Golden center core
  $cr = [float]($size * 0.095)
  $goldBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 253, 224, 71))
  $g.FillEllipse($goldBrush, $cx - $cr, $cy - $cr, $cr * 2, $cr * 2)

  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $ms.ToArray()

  $ms.Dispose()
  $goldBrush.Dispose()
  $starBrush.Dispose()
  $borderPen.Dispose()
  $bgBrush.Dispose()
  $path.Dispose()
  $g.Dispose()
  $bmp.Dispose()
  return ,$bytes
}

$sizes = @(16, 32, 48, 64, 256)
$pngs = New-Object 'System.Collections.Generic.List[byte[]]'
foreach ($s in $sizes) {
  [byte[]]$buf = New-StarPngBytes $s
  $pngs.Add($buf)
}

# Build multi-frame ICO with PNG payloads
$fs = [System.IO.File]::Open($OutPath, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([UInt16]0)             # Reserved
$bw.Write([UInt16]1)             # Type = ICO
$bw.Write([UInt16]$sizes.Count)  # Image count

$offset = 6 + (16 * $sizes.Count)
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $s = $sizes[$i]
  [byte[]]$data = $pngs[$i]
  $dim = if ($s -ge 256) { [byte]0 } else { [byte]$s }
  $bw.Write($dim)                # Width
  $bw.Write($dim)                # Height
  $bw.Write([byte]0)             # ColorCount
  $bw.Write([byte]0)             # Reserved
  $bw.Write([UInt16]1)           # Planes
  $bw.Write([UInt16]32)          # BitCount
  $bw.Write([UInt32]$data.Length)
  $bw.Write([UInt32]$offset)
  $offset += $data.Length
}
for ($i = 0; $i -lt $sizes.Count; $i++) {
  [byte[]]$data = $pngs[$i]
  $bw.Write($data)
}
$bw.Flush()
$bw.Dispose()
$fs.Dispose()
Write-Output "Generated icon: $OutPath"
