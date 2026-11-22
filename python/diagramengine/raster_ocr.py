"""Local OCR engines used by the optional raster interpreter."""

import base64
import json
import math
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

# Windows OCR returns words with pixel bounds. Use the installed profile's OCR
# languages and never send an image to a remote service.
_WINDOWS_OCR = r"""
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult, Windows.Foundation, ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and
  $_.GetGenericArguments().Count -eq 1 -and $_.GetParameters().Count -eq 1
} | Select-Object -First 1
function Wait-WinRt($op, $type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  $task.GetAwaiter().GetResult()
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $engine) { throw 'No Windows OCR language is installed' }
function Read-Image($path) {
$file = Wait-WinRt ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])
$stream = Wait-WinRt ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
try {
  $decoder = Wait-WinRt ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $bitmap = Wait-WinRt ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  try {
    $result = Wait-WinRt ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $i = 0
    $words = foreach ($line in $result.Lines) {
      foreach ($word in $line.Words) {
        $b = $word.BoundingRect
        @{text=$word.Text; x=$b.X; y=$b.Y; w=$b.Width; h=$b.Height; line=$i}
      }
      $i++
    }
    @{words=@($words); angle=$result.TextAngle}
  } finally { $bitmap.Dispose() }
} finally { $stream.Dispose() }
}
$paths = Get-Content -Raw -Encoding UTF8 -LiteralPath $env:DIAGRAMENGINE_OCR_MANIFEST | ConvertFrom-Json
$results = foreach ($path in $paths) { Read-Image $path }
ConvertTo-Json -InputObject @($results) -Depth 5 -Compress
"""


def _source_word_bounds(page, width, height):
    angle = page.get("angle")
    if not angle or not math.isfinite(angle):
        return page["words"]
    # WinRT reports text rectangles in a deskewed coordinate frame.
    # Rotate each rectangle clockwise about the image center before assigning
    # the text to any source shape or using it to measure source typography.
    radians = math.radians(angle)
    cosine, sine = math.cos(radians), math.sin(radians)
    center_x, center_y = width / 2, height / 2
    words = []
    for word in page["words"]:
        x, y, w, h = (word[key] for key in ("x", "y", "w", "h"))
        dx, dy = x + w / 2 - center_x, y + h / 2 - center_y
        x = center_x + cosine * dx - sine * dy
        y = center_y + sine * dx + cosine * dy
        half_width = (abs(cosine) * w + abs(sine) * h) / 2
        half_height = (abs(sine) * w + abs(cosine) * h) / 2
        left, top = max(0, round(x - half_width)), max(0, round(y - half_height))
        right, bottom = min(width, round(x + half_width)), min(height, round(y + half_height))
        if left < right and top < bottom:
            words.append({**word, "x": left, "y": top, "w": right - left, "h": bottom - top, "deskewed": True})
    return words


def read_windows_pages(images):
    """Return a word list per image in one hidden Windows OCR process."""
    if os.name != "nt" or not images:
        return [[] for _ in images]
    powershell = Path(os.environ.get("SystemRoot", r"C:\Windows")) / (
        "System32/WindowsPowerShell/v1.0/powershell.exe"
    )
    script = base64.b64encode(_WINDOWS_OCR.encode("utf-16-le")).decode("ascii")
    try:
        with TemporaryDirectory(prefix="diagramengine-ocr-") as folder:
            paths = []
            for i, image in enumerate(images):
                path = Path(folder) / f"reference-{i}.png"
                image.save(path)
                paths.append(str(path))
            manifest = Path(folder) / "images.json"
            manifest.write_text(json.dumps(paths), encoding="utf-8")
            result = subprocess.run(
                [str(powershell), "-NoProfile", "-NonInteractive", "-EncodedCommand", script],
                env={**os.environ, "DIAGRAMENGINE_OCR_MANIFEST": str(manifest)},
                timeout=15, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                check=True, creationflags=subprocess.CREATE_NO_WINDOW,
            )
        pages = json.loads(result.stdout.decode("utf-8"))
        if len(pages) == len(images):
            return [_source_word_bounds(page, image.width, image.height) for page, image in zip(pages, images)]
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        pass
    return [[] for _ in images]


def read_windows_words(image):
    return read_windows_pages([image])[0]
