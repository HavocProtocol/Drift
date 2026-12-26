# Compare the public certificate of the existing key with the verified backup APK.
# Nothing is signed. The private material stays in this process.
param(
    [string]$SdkDir = ($env:ANDROID_HOME ?? $env:ANDROID_SDK_ROOT ?? "$env:LOCALAPPDATA\Android\Sdk"),
    [string]$JavaDir = ($env:JAVA_HOME ?? "$env:ProgramFiles\Android\Android Studio\jbr")
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$keys = Join-Path $root 'android\bin\private'
$apk = Join-Path $root 'releases\Drift-2-Android.apk'
$signer = Join-Path $SdkDir 'build-tools\36.0.0\lib\apksigner.jar'
$report = & "$JavaDir\bin\java.exe" -jar $signer verify --print-certs $apk 2>&1
if ($LASTEXITCODE) { throw 'Could not verify the backup APK signature.' }
$signers = @($report | Select-String '^Signer #\d+ certificate SHA-256 digest: ([0-9a-f]{64})$')
if ($signers.Count -ne 1) { throw 'Expected one release signer.' }
$cert = $null
try {
    $cert = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new(
        "$keys\drift.p12", [IO.File]::ReadAllText("$keys\local.key"),
        [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet)
    $matchesRelease = $cert.HasPrivateKey -and
        $cert.GetCertHashString('SHA256') -eq $signers[0].Matches[0].Groups[1].Value
} catch {
    throw 'Cannot load the existing release signing pair. No changes made.'
} finally {
    if ($cert) { $cert.Dispose() }
}
if (!$matchesRelease) { throw 'Release identity does not match the backup APK. Signing stopped.' }
Write-Host 'Original APK verified. Local signing certificate matches.'
