# Extract the six existing atlas regions once per build, losslessly.
# Both hosts can show them immediately without creating new PNGs on startup.
param([Parameter(Mandatory)][IO.Compression.ZipArchive]$Zip,[Parameter(Mandatory)][string]$Prefix,[Parameter(Mandatory)][string]$Atlas)
Add-Type -AssemblyName System.Drawing
$picture=[Drawing.Bitmap]::new((Resolve-Path -LiteralPath $Atlas).Path)
try {
  for ($i=0;$i -lt 6;$i++) {
    $rect=[Drawing.Rectangle]::new((3+768*($i%2)),(4+341*[Math]::Floor($i/2)),762,334)
    $crop=$picture.Clone($rect,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
    try {
      $entry=$Zip.CreateEntry($Prefix+'scene'+($i+1)+'.png',[IO.Compression.CompressionLevel]::NoCompression)
      $out=$entry.Open()
      try { $crop.Save($out,[Drawing.Imaging.ImageFormat]::Png) } finally { $out.Dispose() }
    } finally { $crop.Dispose() }
  }
} finally { $picture.Dispose() }
