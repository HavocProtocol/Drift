param(
    [string]$SdkDir = ($env:ANDROID_HOME ?? $env:ANDROID_SDK_ROOT ?? "$env:LOCALAPPDATA\Android\Sdk"),
    [string]$JavaDir = ($env:JAVA_HOME ?? "$env:ProgramFiles\Android\Android Studio\jbr")
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath "$PSScriptRoot\..").Path
$test = Join-Path $root 'bin\phone-test'
$android = Join-Path $test 'android'
$null = New-Item -ItemType Directory -Path "$android\res\drawable","$test\ui" -Force
Copy-Item -LiteralPath "$root\Notices.txt" -Destination $test
Copy-Item -LiteralPath "$root\update-public.txt" -Destination $test
Get-ChildItem -LiteralPath "$root\ui" -File | Copy-Item -Destination "$test\ui" -Force
Get-ChildItem -LiteralPath "$root\android" -File | Copy-Item -Destination $android -Force
Get-ChildItem -LiteralPath "$root\android\res" -Recurse -File | ForEach-Object {
    $file = [IO.Path]::GetRelativePath("$root\android", $_.FullName)
    $dest = Join-Path $android $file
    $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dest)
    Copy-Item -LiteralPath $_.FullName -Destination $dest -Force
}
$previous = $env:DRIFT_QA
try {
    $env:DRIFT_QA = $null
    & "$android\build-android.ps1" -Test -KitDir "$root\dependencies\android" -SdkDir $SdkDir -JavaDir $JavaDir
} finally {
    $env:DRIFT_QA = $previous
}
