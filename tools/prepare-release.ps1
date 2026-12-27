# Local release only. Never run this script on a pull request or a CI runner.
param(
    [string]$Destination = (Join-Path $PSScriptRoot '..\bin\release'),
    [string]$SdkDir = ($env:ANDROID_HOME ?? $env:ANDROID_SDK_ROOT ?? "$env:LOCALAPPDATA\Android\Sdk"),
    [string]$JavaDir = ($env:JAVA_HOME ?? "$env:ProgramFiles\Android\Android Studio\jbr")
)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$windows="$root\bin\Drift.exe"
$android="$root\android\bin\Drift.apk"
$version=[Reflection.AssemblyName]::GetAssemblyName($windows).Version.ToString(3)
if($version -notmatch '^\d{1,4}\.\d{1,4}\.\d{1,4}$'){throw 'Unexpected Windows version'}
$bt="$SdkDir\build-tools\36.0.0"
& "$PSScriptRoot\verify-signing.ps1" -SdkDir $SdkDir -JavaDir $JavaDir
function Get-DriftSignerFingerprint([string]$File){
    $result=& "$JavaDir\bin\java.exe" -jar "$bt\lib\apksigner.jar" verify --print-certs $File 2>&1
    if($LASTEXITCODE){throw 'APK verification failed'}
    $matchesFound=@($result|Select-String '^Signer #\d+ certificate SHA-256 digest: ([0-9a-f]{64})$')
    if($matchesFound.Count -ne 1){throw 'Expected one release signer'}
    $matchesFound[0].Matches[0].Groups[1].Value
}
if((Get-DriftSignerFingerprint $android) -ne (Get-DriftSignerFingerprint "$root\releases\Drift-2-Android.apk")){
    throw 'Unexpected Android signing identity'
}
$info=& "$bt\aapt2.exe" dump badging $android
if($LASTEXITCODE -or ($info -match '^application-debuggable') -or $info[0] -notmatch "^package: name='studio\.drift\.remix' versionCode='([1-9]\d*)' versionName='([^']+)'"){
    throw 'Expected a production Android package'
}
$code=$Matches[1]
if($Matches[2] -cne $version){throw 'Windows and Android version mismatch'}
$null=New-Item -ItemType Directory -Path $Destination -Force
$fields=@('Drift-v1',$version,$code)
$ipaHash=& "$PSScriptRoot\add-ios-release.ps1" -Destination $Destination
if($ipaHash -notmatch '^[a-f0-9]{64}$'){throw 'Missing iOS artifact checksum'}
$sums=@("$ipaHash  Drift.ipa")
foreach($file in @($windows,$android)){
    $name=Split-Path -Leaf $file
    $copy=Join-Path $Destination $name
    Copy-Item -LiteralPath $file -Destination $copy
    $hash=(Get-FileHash -LiteralPath $copy).Hash.ToLowerInvariant()
    $size=(Get-Item -LiteralPath $copy).Length
    if($size -lt 1 -or $size -gt 256MB){throw 'Update size outside client limits'}
    $fields+=@($size,$hash)
    $sums+="$hash  $name"
}
$record=($fields -join "`n")+"`n"
$key=[Security.Cryptography.RSA]::Create()
try{
    $encrypted=[IO.File]::ReadAllBytes("$root\private\updates\release.dpapi")
    $bytes=[Security.Cryptography.ProtectedData]::Unprotect($encrypted,$null,'CurrentUser')
    $used=0
    $key.ImportPkcs8PrivateKey($bytes,[ref]$used)
    if([Convert]::ToBase64String($key.ExportParameters($false).Modulus) -cne [IO.File]::ReadAllText("$root\update-public.txt").Trim()){
        throw 'Update signing identity mismatch'
    }
    $sig=$key.SignData([Text.Encoding]::ASCII.GetBytes($record),[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
    [IO.File]::WriteAllText("$Destination\Drift.update",$record+[Convert]::ToBase64String($sig))
}finally{
    if($bytes){[array]::Clear($bytes,0,$bytes.Length)}
    $key.Dispose()
}
$sums+="$((Get-FileHash "$Destination\Drift.update").Hash.ToLowerInvariant())  Drift.update"
[IO.File]::WriteAllLines("$Destination\SHA256SUMS.txt",$sums)
Write-Output "Prepared v$version, Android $code"
