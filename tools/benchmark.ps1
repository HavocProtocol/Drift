# Compares native WebView2 runs on the same device. Uses only QA profiles.
param([ValidateRange(1,5)][int]$Runs=1,[switch]$LowMemory)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
    & .\build.ps1 -Test
    foreach ($run in 1..$Runs) {
        $dir=Join-Path $root ('bin\bench-'+[Guid]::NewGuid().ToString('N'))
        $null=New-Item -ItemType Directory -Path $dir
        $null=New-Item -ItemType File -Path "$dir\benchmark.flag"
        if($LowMemory){$null=New-Item -ItemType File -Path "$dir\low-memory.flag"}
        & ffmpeg.exe -v error -ss 2 -i ui\demo.mp3 -t 5 "$dir\sample.wav"
        if($LASTEXITCODE){throw 'Fixture creation failed'}
        Write-Output $dir
        $proc=Start-Process -FilePath "$root\bin\DriftTest.exe" -WorkingDirectory $dir -WindowStyle Hidden -PassThru
        if(!$proc.WaitForExit(1100000)){throw 'Benchmark timed out'}
        if(Test-Path "$dir\native.log"){Get-Content "$dir\native.log";throw 'Benchmark did not complete'}
        $data=@(Get-Content -LiteralPath "$dir\benchmark.jsonl")
        if($data.Count -ne 3){throw 'Missing benchmark phase'}
        $data
        foreach($name in 'output.mp4','extra.mp4'){
            $height=if($name -eq 'output.mp4'){720}else{1080}
            $info=& ffprobe.exe -v error -show_entries stream=codec_name,height,nb_frames,duration,avg_frame_rate -of json "$dir\$name"|ConvertFrom-Json
            $v=$info.streams | Where-Object codec_name -eq 'h264'
            $a=$info.streams | Where-Object codec_name -eq 'aac'
            if(!$v -or !$a -or $v.height -ne $height -or $v.nb_frames -ne 269 -or $v.avg_frame_rate -ne '30/1' -or [math]::Abs([double]$a.duration-8.95238) -gt .05){throw "Invalid $name"}
        }
    }
} finally { Pop-Location }
