param([string]$Directory="$PSScriptRoot\..\bin\release",[switch]$Live)
$ErrorActionPreference='Stop'
Push-Location "$PSScriptRoot\.."
try {
  $test="$PWD\bin\test-update"
  $null=New-Item -ItemType Directory -Path $test -Force
  $extra=if($Live){@('live')}else{@()}
  & "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /platform:x64 "/out:$test\UpdateTest.exe" /resource:update-public.txt,Drift.UpdateKey /r:System.Windows.Forms.dll Updates.cs tools\UpdateTest.cs
  if($LASTEXITCODE){throw 'Windows test compile failed'}
  & "$test\UpdateTest.exe" "$Directory\Drift.update" "$Directory\Drift.exe" @extra
  if($LASTEXITCODE){throw 'Windows verification failed'}
  & "$env:JAVA_HOME\bin\javac.exe" -encoding UTF-8 -d "$test" android\ReleaseInfo.java tools\ReleaseInfoTest.java
  if($LASTEXITCODE){throw 'JVM test compile failed'}
  & "$env:JAVA_HOME\bin\java.exe" -cp "$test" studio.drift.remix.ReleaseInfoTest "$Directory\Drift.update" "$Directory\Drift.apk" @extra
  if($LASTEXITCODE){throw 'JVM verification failed'}
}finally{Pop-Location}
