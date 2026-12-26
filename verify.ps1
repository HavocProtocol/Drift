$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    & .\build.ps1 -Test
    $qa=Join-Path $PSScriptRoot ('bin\qa-'+[Guid]::NewGuid().ToString('N'))
    $null=New-Item -ItemType Directory -Path $qa
    & ffmpeg.exe -v error -ss 2 -i ui\demo.mp3 -t 5 "$qa\sample.wav"
    if ($LASTEXITCODE) { throw 'Could not create audio fixture' }
    & ffmpeg.exe -v error -f lavfi -i "testsrc2=size=320x180:rate=10:duration=1" "$qa\test-visual.gif"
    if ($LASTEXITCODE) { throw 'Could not create video fixture' }
    # Keep the fixture tools in the parent. Drift must work when Explorer has no FFmpeg on PATH.
    $oldPath=$env:Path
    try {
        $env:Path="$env:SystemRoot\System32;$env:SystemRoot"
        $proc=Start-Process -FilePath (Resolve-Path bin\DriftTest.exe) -WorkingDirectory $qa -WindowStyle Hidden -PassThru
    } finally { $env:Path=$oldPath }
    if(-not $proc.WaitForExit(1200000)){throw 'Timed out waiting for Windows test'}
    Get-Content "$qa\native.log"
    if(!(Select-String -SimpleMatch 'WAV imported with bundled FFmpeg' -Quiet -Path "$qa\native.log")){throw 'Standalone import failed.'}
    if(!(Select-String -SimpleMatch 'QR round trip passed' -Quiet -Path "$qa\native.log")){throw 'Library or QR test did not complete.'}
    if(!(Select-String -SimpleMatch 'Windows tests complete' -Quiet -Path "$qa\native.log")){throw 'Playback, mini player or tray test did not complete.'}
    foreach($name in @('output.wav','output.mp3','output.flac','output.mp4','extra.mp4')){
        $file=Join-Path $qa $name
        if (-not (Test-Path $file)) {throw "Missing $file"}
        $data=& ffprobe.exe -v error -show_entries stream=codec_name,width,height,duration -of json $file | ConvertFrom-Json
        if ($LASTEXITCODE) {throw "Could not inspect $name"}
        $expected=@{'output.wav'='pcm_s16le';'output.flac'='flac';'output.mp3'='mp3';'output.mp4'='aac,h264';'extra.mp4'='aac,h264'}
        if(($data.streams.codec_name | Sort-Object) -join ',' -ne $expected[$name]){throw "Unexpected codecs in $name"}
        if($name.EndsWith('.mp4')){
            $video=$data.streams | Where-Object codec_name -eq 'h264'
            $height=if($name -eq 'output.mp4'){1080}else{720}
            if($video.height -ne $height -or $video.width -ne $height*16/9){throw "Incorrect resolution in $name"}
        }
        $data.streams | Format-Table codec_name,width,height,duration
        foreach($s in $data.streams) {if([Math]::Abs([double]$s.duration-8.95238) -gt 0.1){throw "Unexpected length in $name"}}
        & ffmpeg.exe -v error -xerror -i $file -f null -
        if($LASTEXITCODE){throw "Invalid media in $name"}
    }
    Write-Host "Test files and screenshot saved in $qa"
} finally {Pop-Location}

