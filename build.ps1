param([switch]$Test,[switch]$Preview)
$ErrorActionPreference="Stop"
if($Test -and $Preview){throw 'Choose either an automated test or an interactive preview.'}
Push-Location $PSScriptRoot
try {
  $null = New-Item -ItemType Directory -Force -Path bin
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $wd=(Get-Location).Path
  # Separate resource: rebuilding Drift does not recompress the 105 MiB encoder.
  $encoder='dependencies\windows\ffmpeg-9.1-essentials-win64.zip'
  if(!(Test-Path -LiteralPath $encoder -PathType Leaf) -or
     (Get-FileHash -LiteralPath $encoder -Algorithm SHA256).Hash -ne '0FDDA205AA2BB6373F3B9284A79CE9A7868DFB3405626D2FDD7C421DD45A0954'){
    throw 'Missing or unexpected FFmpeg bundle. Restore dependencies\windows from the private project backup.'
  }
  $pack=Join-Path $wd "bin\Drift.zip"
  if(Test-Path -LiteralPath $pack){Remove-Item -LiteralPath $pack}
  $zip=[System.IO.Compression.ZipFile]::Open($pack,[System.IO.Compression.ZipArchiveMode]::Create)
  try {
    & .\android\package-scenes.ps1 $zip 'ui/' 'ui\scenes.png'
    foreach ($file in (Get-ChildItem -Path "lib\*.dll","ui\*","Notices.txt" -File)) {
      $entry=$file.Name
      if ($file.Directory.Name -eq "ui") { $entry="ui/"+$entry }
      $null=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,$entry)
    }
  } finally { $zip.Dispose() }
  $flags=@('/nologo','/target:winexe','/optimize+','/platform:x64','/win32manifest:Drift.manifest','/win32icon:Drift.ico','/resource:bin\Drift.zip,Drift.zip','/r:System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Web.Extensions.dll,System.Web.dll,System.Security.dll,System.IO.Compression.dll,System.IO.Compression.FileSystem.dll,lib\Microsoft.Web.WebView2.Core.dll,lib\Microsoft.Web.WebView2.WinForms.dll')
  $flags+="/resource:$encoder,Drift.FFmpeg.zip"
  $flags+='/resource:update-public.txt,Drift.UpdateKey'
  if($Test){ $flags+='/define:TEST';$flags+='/out:bin\DriftTest.exe'}
  elseif($Preview){ $flags+='/define:PREVIEW';$flags+='/out:bin\Drift-Preview.exe' }
  else { $flags+='/out:bin\Drift.exe' }
  if($Test){$flags+='tools\Benchmark.cs'}
  & "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" @flags Drift.cs Library.cs Hub.cs Home.cs Updates.cs
  if($LASTEXITCODE -ne 0){throw "Compilation failed."}
} finally {Pop-Location}

