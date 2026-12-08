$OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.DataWriter, Windows.Foundation, ContentType=WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRT($WinRtTask, $ResultType) {
  $netTask = $asTaskGeneric.MakeGenericMethod($ResultType).Invoke($null, @($WinRtTask))
  if (-not $netTask.Wait(6000)) {
    throw "WinRT OCR task timed out"
  }
  $netTask.Result
}

$available = @([Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages)
$engines = @{}

function Get-Engine($prefix) {
  if ($engines.ContainsKey($prefix)) { return $engines[$prefix] }
  $lang = $available | Where-Object { $_.LanguageTag -like "$prefix*" } | Select-Object -First 1
  if (-not $lang -and $prefix -eq 'zh-Hans') {
    $lang = $available | Where-Object { $_.LanguageTag -like "zh-CN*" -or $_.LanguageTag -like "zh-Hant*" } | Select-Object -First 1
  }
  if (-not $lang) {
    $lang = $available | Where-Object { $_.LanguageTag -like "zh-*" } | Select-Object -First 1
  }
  if (-not $lang) {
    $lang = $available | Select-Object -First 1
  }
  if (-not $lang) { return $null }
  $eng = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
  $engines[$prefix] = $eng
  return $eng
}

# Warm up zh-Hant & en on startup
$null = Get-Engine "zh-Hant"
$null = Get-Engine "en"

$availTags = @($available | ForEach-Object { $_.LanguageTag })
$readyObj = @{ ready = $true; languages = $availTags }
[Console]::Out.WriteLine(($readyObj | ConvertTo-Json -Compress))
[Console]::Out.Flush()

try {
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ([string]::IsNullOrWhiteSpace($line)) { continue }

  $reqId = 0
  try {
    $req = $line | ConvertFrom-Json
    $reqId = $req.id
    $langKey = if ($req.lang) { [string]$req.lang } else { "zh-Hant" }
    $eng = Get-Engine $langKey
    if ($null -eq $eng) {
      throw "No Windows OCR language pack installed"
    }

    $bytes = [Convert]::FromBase64String([string]$req.b64)
    $ras = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
    $dw = $null
    $sBmp = $null
    $imgW = 1.0
    $imgH = 1.0
    try {
      $dw = New-Object Windows.Storage.Streams.DataWriter($ras)
      $dw.WriteBytes($bytes)
      $null = [System.WindowsRuntimeSystemExtensions]::AsTask($dw.StoreAsync()).Wait()
      $ras.Seek(0)

      $decoder = Await-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
      $sBmp = Await-WinRT ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
      $imgW = [Math]::Max(1.0, [double]$sBmp.PixelWidth)
      $imgH = [Math]::Max(1.0, [double]$sBmp.PixelHeight)
      $res = Await-WinRT ($eng.RecognizeAsync($sBmp)) ([Windows.Media.Ocr.OcrResult])
    } finally {
      if ($null -ne $sBmp) { $sBmp.Dispose() }
      if ($null -ne $dw) { $dw.Dispose() }
      if ($null -ne $ras) { $ras.Dispose() }
    }

    $lines = @($res.Lines | ForEach-Object { $_.Text })
    $resp = @{
      id = $reqId
      ok = $true
      text = ($lines -join "`n")
      lines = $lines
    }

    if ($req.withBoxes -eq $true) {
      $boxes = New-Object System.Collections.ArrayList
      foreach ($ln in $res.Lines) {
        $words = @($ln.Words)
        if ($words.Count -eq 0) { continue }
        # Cluster adjacent words by horizontal gap into separate button bounding boxes
        $curText = ""
        $minX = 0.0; $minY = 0.0; $maxX = 0.0; $maxY = 0.0
        $hasCur = $false
        $prevRight = 0.0
        $prevH = 0.0

        foreach ($w in $words) {
          $r = $w.BoundingRect
          $wx1 = [double]$r.X
          $wy1 = [double]$r.Y
          $wx2 = $wx1 + [double]$r.Width
          $wy2 = $wy1 + [double]$r.Height
          $wh = [double]$r.Height

          $gapLimit = [Math]::Max([Math]::Max($prevH, $wh) * 1.15, $imgW * 0.018)
          if ($hasCur -and (($wx1 - $prevRight) -gt $gapLimit)) {
            $null = $boxes.Add(@{
              text = $curText
              x = [Math]::Round($minX / $imgW, 4)
              y = [Math]::Round($minY / $imgH, 4)
              w = [Math]::Round(($maxX - $minX) / $imgW, 4)
              h = [Math]::Round(($maxY - $minY) / $imgH, 4)
              cx = [Math]::Round((($minX + $maxX) / 2.0) / $imgW, 4)
              cy = [Math]::Round((($minY + $maxY) / 2.0) / $imgH, 4)
            })
            $hasCur = $false
          }

          if (-not $hasCur) {
            $curText = [string]$w.Text
            $minX = $wx1; $minY = $wy1; $maxX = $wx2; $maxY = $wy2
            $hasCur = $true
          } else {
            $curText = $curText + [string]$w.Text
            if ($wx1 -lt $minX) { $minX = $wx1 }
            if ($wy1 -lt $minY) { $minY = $wy1 }
            if ($wx2 -gt $maxX) { $maxX = $wx2 }
            if ($wy2 -gt $maxY) { $maxY = $wy2 }
          }
          $prevRight = $wx2
          $prevH = $wh
        }

        if ($hasCur) {
          $null = $boxes.Add(@{
            text = $curText
            x = [Math]::Round($minX / $imgW, 4)
            y = [Math]::Round($minY / $imgH, 4)
            w = [Math]::Round(($maxX - $minX) / $imgW, 4)
            h = [Math]::Round(($maxY - $minY) / $imgH, 4)
            cx = [Math]::Round((($minX + $maxX) / 2.0) / $imgW, 4)
            cy = [Math]::Round((($minY + $maxY) / 2.0) / $imgH, 4)
          })
        }
      }
      $resp["boxes"] = @($boxes)
    }

    [Console]::Out.WriteLine(($resp | ConvertTo-Json -Depth 4 -Compress))
    [Console]::Out.Flush()
  } catch {
    if ($reqId -eq 0 -and $line -match '"id"\s*:\s*(\d+)') { $reqId = [int]$Matches[1] }
    $errResp = @{
      id = $reqId
      ok = $false
      error = $_.Exception.Message
      text = ""
    }
    [Console]::Out.WriteLine(($errResp | ConvertTo-Json -Compress))
    [Console]::Out.Flush()
  }
}
} finally {
  $engines.Clear()
  [GC]::Collect()
  [GC]::WaitForPendingFinalizers()
}
