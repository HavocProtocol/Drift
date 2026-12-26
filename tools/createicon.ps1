Add-Type -AssemblyName System.Drawing
$f=[IO.BinaryWriter]::new([IO.File]::Create((Join-Path (Get-Location).Path 'Drift.ico')))
$dim=16,24,32,48,64,128,256
$f.Write([int16]0);$f.Write([int16]1);$f.Write([int16]$dim.Count)
$offset=6+16*$dim.Count
$imgs=@()
foreach($n in $dim) {
$b=[Drawing.Bitmap]::new($n,$n)
$g=[Drawing.Graphics]::FromImage($b)
$g.SmoothingMode='AntiAlias'
$g.ScaleTransform($n/64,$n/64)
$p=[Drawing.Drawing2D.GraphicsPath]::new()
$p.AddArc(1,1,26,26,180,90);$p.AddArc(37,1,26,26,270,90);$p.AddArc(37,37,26,26,0,90);$p.AddArc(1,37,26,26,90,90);$p.CloseFigure()
$g.FillPath([Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(27,23,42)),$p)
$brush=[Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Point]::new(10,11),[Drawing.Point]::new(56,44),[Drawing.Color]::FromArgb(255,171,214),[Drawing.Color]::FromArgb(148,121,255))
$pen=[Drawing.Pen]::new($brush,7.1)
$pen.StartCap=$pen.EndCap='Round'
$g.DrawLine($pen,10,37,18,23);$g.DrawLine($pen,18,47,36,16);$g.DrawLine($pen,32,47,47,21);$g.DrawLine($pen,46,45,54,31)
$m=[IO.MemoryStream]::new();$b.Save($m,[Drawing.Imaging.ImageFormat]::Png)
$imgs+=,($m.ToArray())
$f.Write([byte]($n%256));$f.Write([byte]($n%256));$f.Write([int16]0);$f.Write([int16]1);$f.Write([int16]32);$f.Write([int32]$m.Length);$f.Write([int32]$offset)
$offset+=$m.Length
$g.Dispose();$b.Dispose();$pen.Dispose();$brush.Dispose();$m.Dispose()
}
foreach($buf in $imgs){$f.Write([byte[]]$buf)}
$f.Dispose()

