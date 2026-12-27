# Retrieve the simulator-tested unsigned package for this exact source commit.
param(
    [string]$Destination = (Join-Path $PSScriptRoot '..\bin\release'),
    [string]$GitHubCLI = $(if(Get-Command gh -ErrorAction SilentlyContinue){'gh'}else{"$env:LOCALAPPDATA\Programs\DriftDev\gh\bin\gh.exe"})
)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$repo='HavocProtocol/Drift'
$Destination=[IO.Path]::GetFullPath($Destination)
function Invoke-DriftGitHub {
    $result=& $GitHubCLI @args
    if($LASTEXITCODE){throw 'GitHub CLI failed. Check Actions, the network and GitHub authentication.'}
    $result
}
function Get-DriftPlistField([string]$Name) {
    $plist.SelectSingleNode("/plist/dict/key[.='$Name']/following-sibling::*[1]").InnerText
}
Push-Location $root
try {
    $commit=git rev-parse HEAD
    if($LASTEXITCODE -or $commit -notmatch '^[0-9a-f]{40}$'){throw 'A source commit is required'}
    $remote=(git ls-remote origin refs/heads/main) -split '\s+'
    if($LASTEXITCODE -or $remote[0] -ne $commit -or (git status --porcelain)){
        throw 'Commit and push the exact release sources to main before preparing the release.'
    }
    $manifest=[xml](Get-Content -Raw android/AndroidManifest.xml)
    $version=$manifest.manifest.versionName
    $code=$manifest.manifest.versionCode
    if($version -notmatch '^\d+\.\d+\.\d+$' -or $code -notmatch '^\d+$'){throw 'Invalid shared version'}
    $deadline=(Get-Date).AddMinutes(40)
    $dispatched=$false
    $existing=0
    $artifact=$null
    while((Get-Date) -lt $deadline){
        $runs=Invoke-DriftGitHub api "repos/$repo/actions/workflows/ios.yml/runs?head_sha=$commit&branch=main&per_page=10"|ConvertFrom-Json
        $run=$runs.workflow_runs|Where-Object {$_.head_sha -eq $commit -and $_.head_repository.full_name -eq $repo -and $_.event -in 'push','workflow_dispatch' -and $_.id -gt $existing}|Select-Object -First 1
        if($run -and $run.status -ne 'completed'){
            Write-Host "Waiting for iOS build $($run.html_url)"
        }elseif($run -and $run.conclusion -eq 'success'){
            $available=Invoke-DriftGitHub api "repos/$repo/actions/runs/$($run.id)/artifacts"|ConvertFrom-Json
            $artifact=$available.artifacts|Where-Object {$_.name -ceq 'Drift-iOS' -and !$_.expired}|Select-Object -First 1
            if($artifact){break}
        }elseif($run){throw "Check the failed iOS build before publishing. $($run.html_url)"}
        if(!$dispatched -and (!$run -or $run.status -eq 'completed')){
            if($run){$existing=$run.id}
            Invoke-DriftGitHub workflow run ios.yml --repo $repo --ref main |Out-Host
            $dispatched=$true
        }
        Start-Sleep -Seconds 15
    }
    if(!$artifact){throw 'No successful iOS artifact yet. Resume when GitHub Actions finishes.'}
    $stage=Join-Path $root ('bin\ios-check-'+[guid]::NewGuid().ToString('N'))
    $null=New-Item -ItemType Directory -Path $stage -Force
    Invoke-DriftGitHub run download $run.id --repo $repo --name Drift-iOS --dir $stage
    $ipa=Join-Path $stage 'Drift.ipa'
    $hash=(Get-FileHash $ipa).Hash.ToLowerInvariant()
    if((Get-Content -Raw "$stage\commit.txt").Trim() -cne $commit -or (Get-Content -Raw "$stage\Drift.ipa.sha256").Trim() -cne "$hash  Drift.ipa"){throw 'iOS build provenance mismatch'}
    $zip=[IO.Compression.ZipFile]::OpenRead($ipa)
    try{
        $app='Payload/Drift.app/'
        if($zip.Entries.FullName -match '(^/|(^|/)\.\./|(^|/)(private|personal|\.git|_CodeSignature)/|\.(key|p8|p12|sqlite|mobileprovision|account|pem)$)'){throw 'Unexpected IPA contents'}
        $reader=[IO.StreamReader]::new($zip.GetEntry($app+'Info.plist').Open())
        try{$plist=[xml]$reader.ReadToEnd()}finally{$reader.Dispose()}
        if((Get-DriftPlistField CFBundleIdentifier) -cne 'studio.drift.remix.ios' -or
           (Get-DriftPlistField CFBundleShortVersionString) -cne $version -or
           (Get-DriftPlistField CFBundleVersion) -cne $code -or
           (Get-DriftPlistField CFBundleSupportedPlatforms) -cne 'iPhoneOS' -or
           $zip.GetEntry($app+'Drift').Length -lt 100000){throw 'Expected a matching iPhone device build'}
        foreach($path in @(git ls-files ui)+@('LICENSE','Notices.txt','update-public.txt')){
            $stream=$zip.GetEntry($app+$path).Open()
            try{if([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($stream)) -ne (Get-FileHash -LiteralPath $path).Hash){throw "iOS bundled asset mismatch $path"}}finally{$stream.Dispose()}
        }
    }finally{$zip.Dispose()}
    $null=New-Item -ItemType Directory -Path $Destination -Force
    Copy-Item -LiteralPath $ipa -Destination "$Destination\Drift.ipa"
    Write-Host "Verified iOS $version ($code) at $commit. $($run.html_url)"
    Write-Output $hash
}finally{Pop-Location}
