$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    & .\build.ps1 -Test
    $qa=Join-Path $PSScriptRoot ('bin\qa-'+[Guid]::NewGuid().ToString('N'))
    $null=New-Item -ItemType Directory -Path $qa
    & ffmpeg.exe -v error -ss 2 -i ui\demo.mp3 -t 5 "$qa\sample.wav"
    if ($LASTEXITCODE) { throw 'Could not create audio fixture' }
    & ffmpeg.exe -v error -f lavfi -i "sine=frequency=373:sample_rate=44100:duration=31.25" -ac 2 "$qa\long.wav"
    if ($LASTEXITCODE) { throw 'Could not create recording fixture' }
    & ffmpeg.exe -v error -f lavfi -i "testsrc2=size=320x180:rate=10:duration=1" "$qa\test-visual.gif"
    if ($LASTEXITCODE) { throw 'Could not create video fixture' }
    & ffmpeg.exe -v error -f lavfi -i "testsrc2=size=320x180:rate=30:duration=0.2" -an -c:v libx264 -pix_fmt yuv420p -movflags +faststart "$qa\loop.mp4"
    if ($LASTEXITCODE) { throw 'Could not create background fixture' }
    & ffmpeg.exe -v error -f lavfi -i "sine=frequency=500:duration=0.4" "$qa\short.wav"
    if ($LASTEXITCODE) { throw 'Could not create batch fixture' }
    # Keep the fixture tools in the parent. Drift must work when Explorer has no FFmpeg on PATH.
    $oldPath=$env:Path
    try {
        $env:Path="$env:SystemRoot\System32;$env:SystemRoot"
        $proc=Start-Process -FilePath (Resolve-Path bin\DriftTest.exe) -WorkingDirectory $qa -WindowStyle Hidden -PassThru
    } finally { $env:Path=$oldPath }
    if(-not $proc.WaitForExit(1200000)){throw 'Timed out waiting for Windows test'}
    Get-Content "$qa\native.log"
    # A failed native stage can exit before the resume fixture exists.
    if(!(Select-String -SimpleMatch 'Windows tests complete' -Quiet -Path "$qa\native.log")){
        throw 'Windows self-test stopped early. See the failed stage in native.log above.'
    }
    $resumed=(& ffprobe.exe -v error -show_entries stream=codec_type,nb_frames,duration,avg_frame_rate -of json "$qa\resumed.mp4" | ConvertFrom-Json).streams
    $video=$resumed|Where-Object codec_type -eq 'video'
    $audio=$resumed|Where-Object codec_type -eq 'audio'
    if(!$audio -or !$video -or $video.nb_frames -ne 264 -or $video.avg_frame_rate -ne '24/1' -or
      [Math]::Abs([double]$audio.duration-11) -gt .05 -or [Math]::Abs([double]$video.duration-11) -gt .05){throw 'Video resume lost synchronization.'}
    & ffmpeg.exe -v error -xerror -i "$qa\resumed.mp4" -f null -
    if($LASTEXITCODE){throw 'Resumed video has a decode error.'}
    Write-Output "Verified resumed video, 264 frames at 24 fps and 11 seconds of audio."
    if(!(Select-String -SimpleMatch 'WAV imported with bundled FFmpeg' -Quiet -Path "$qa\native.log")){throw 'Standalone import failed.'}
    if(!(Select-String -SimpleMatch 'QR round trip passed' -Quiet -Path "$qa\native.log")){throw 'Library or QR test did not complete.'}
    foreach($item in @(@('output.m4a','aac',''),@('output.webm','opus,vp9','24/1'),@('fast.mp4','aac,h264','60/1'))){
        $streams=(& ffprobe.exe -v error -show_entries stream=codec_name,avg_frame_rate,codec_type -of json (Join-Path $qa $item[0]) | ConvertFrom-Json).streams
        if($LASTEXITCODE -or ($streams.codec_name|Sort-Object) -join ',' -ne $item[1]){throw "Invalid creator export $($item[0])"}
        if($item[2] -and ($streams|Where-Object codec_type -eq video).avg_frame_rate -ne $item[2]){throw "Wrong frame rate for $($item[0])"}
        Write-Output "Verified $($item[0]) $($item[1]) $($item[2])"
    }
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
    foreach($short in 1440,2160){
        $file="$qa\quality-$short.mp4"
        $data=& ffprobe.exe -v error -show_entries stream=codec_name,width,height,duration -of json $file | ConvertFrom-Json
        $video=$data.streams | Where-Object codec_name -eq 'h264'
        if ($LASTEXITCODE -or $video.width -ne $short*16/9 -or $video.height -ne $short -or 'aac' -notin $data.streams.codec_name){throw "Invalid $short export"}
        & ffmpeg.exe -v error -xerror -i $file -f null -
        if ($LASTEXITCODE) {throw "Invalid video at $short"}
        Write-Host "Verified short $short video"
    }
    Expand-Archive -LiteralPath "$qa\batch.zip" -DestinationPath "$qa\batch"
    $entries=@(Get-ChildItem -LiteralPath "$qa\batch" -File | Sort-Object Name)
    if (($entries.Name -join ',') -ne '01 - Test.mp4,02 - Short.mp4'){throw 'Unexpected batch contents'}
    foreach ($i in 0,1) {
        $file=$entries[$i].FullName
        $data=& ffprobe.exe -v error -show_entries stream=codec_name,width,height,duration -of json $file | ConvertFrom-Json
        $video=$data.streams | Where-Object codec_name -eq 'h264'
        if ($LASTEXITCODE -or $video.width -ne 720 -or $video.height -ne 1280 -or 'aac' -notin $data.streams.codec_name){throw 'Invalid portrait batch'}
        foreach ($stream in $data.streams) {
            if ([Math]::Abs($stream.duration-(0.3+0.1*$i)) -gt 0.06){throw 'Incorrect batch duration'}
        }
        & ffmpeg.exe -v error -xerror -i $file -f null -
        if ($LASTEXITCODE) {throw 'Invalid batch file'}
    }
    Write-Host 'Verified portrait batch with edited current track and untrimmed second track.'
    Write-Host "Test files and screenshot saved in $qa"
} finally {Pop-Location}

