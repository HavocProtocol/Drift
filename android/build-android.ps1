param(
 [string]$KitDir = "",
 [string]$SdkDir = ($env:ANDROID_HOME ?? $env:ANDROID_SDK_ROOT ?? "$env:LOCALAPPDATA\Android\Sdk"),
 [string]$JavaDir = ($env:JAVA_HOME ?? "$env:ProgramFiles\Android\Android Studio\jbr"),
 [switch]$Test
)
$ErrorActionPreference="Stop"
Push-Location $PSScriptRoot
function Invoke-DriftBuild([string]$Program,[string[]]$Arguments) {
  & $Program @Arguments
  if ($LASTEXITCODE -ne 0) {throw "Build failed in $Program"}
}
try {
 $bt="$SdkDir\build-tools\36.0.0"
 $lib="$SdkDir\platforms\android-36\android.jar"
 $j="$JavaDir\bin"
 $base=(Get-Location).Path
 $out=Join-Path $base "bin"
 # Even when invoked directly, a test build must never read or create release credentials.
 $keys=if($Test){"$out\qa-private"}else{"$out\private"}
 $hasStore=Test-Path -LiteralPath "$keys\drift.p12" -PathType Leaf
 $hasPassword=Test-Path -LiteralPath "$keys\local.key" -PathType Leaf
 if($hasStore -ne $hasPassword -or (!$Test -and !$hasStore)){
   throw 'Signing pair missing or incomplete. Restore the original pair from your private backup.'
 }
 if(!$Test){
   & "$base\..\tools\verify-signing.ps1" -SdkDir $SdkDir -JavaDir $JavaDir
 }
 if(!$KitDir -and (Test-Path "$base\..\dependencies\android\small.zip")){
   $KitDir="$base\..\dependencies\android"
 }
 $temp=Join-Path $out ([guid]::NewGuid().ToString("N").Substring(0,7))
 $null=New-Item -ItemType Directory -Force -Path "$temp\classes","$temp\dex","$temp\assets"
 if(!$KitDir){$KitDir="$out\kit"}
 $null=New-Item -ItemType Directory -Force -Path $KitDir
 $KitDir=(Resolve-Path -LiteralPath $KitDir).Path
 $maven='https://repo.maven.apache.org/maven2'
 if(!(Test-Path "$KitDir\small.zip")){Invoke-WebRequest -Uri "$maven/io/github/jamaismagic/ffmpeg/ffmpeg-kit-main-16kb/6.1.4/ffmpeg-kit-main-16kb-6.1.4.aar" -OutFile "$KitDir\small.zip"}
 if(!(Test-Path "$KitDir\smart.jar")){Invoke-WebRequest -Uri "$maven/com/arthenica/smart-exception-java/0.2.1/smart-exception-java-0.2.1.jar" -OutFile "$KitDir\smart.jar"}
 if((Get-FileHash "$KitDir\small.zip").Hash -ne 'DF46B4BE7CB2BB49D78893A3F694C4F5511258C5A80F99A3D3D82A57E3F45AA4' -or (Get-FileHash "$KitDir\smart.jar").Hash -ne '5B96AAA5F191DEDBEF72FB0C38F1A2B01807920AFC0D92A75A2ACD6E0CC7703C'){throw 'Dependency checksum mismatch'}
 if(!(Test-Path "$KitDir\small\classes.jar")){Expand-Archive -LiteralPath "$KitDir\small.zip" -DestinationPath "$KitDir\small"}
 if(!(Test-Path "$KitDir\common.jar")){Invoke-WebRequest -Uri "$maven/com/arthenica/smart-exception-common/0.2.1/smart-exception-common-0.2.1.jar" -OutFile "$KitDir\common.jar"}
 if((Get-FileHash "$KitDir\common.jar").Hash -ne '1CAD0FB4DFA01755A014331B5ED199281D2C3FAB5ACA5C9D7ABD0B41D0EC3F7B'){throw 'Invalid common library'}
 $ff="$KitDir\small\classes.jar"
 $smart="$KitDir\smart.jar"
 Copy-Item -Recurse -LiteralPath ..\ui -Destination "$temp\assets\ui"
 Copy-Item -LiteralPath ..\Notices.txt -Destination "$temp\assets\ui\notices.txt"
 Copy-Item -LiteralPath ..\update-public.txt -Destination "$temp\assets"
 $sourceFiles=@('Main.java','LibraryJob.java','Account.java','Home.java','PlaybackService.java','ExportService.java','ExportPolicy.java','SignInService.java','DiscordCallback.java','RecentTrack.java','Updates.java','UpdateProvider.java','ReleaseInfo.java')
 Copy-Item -LiteralPath (@('AndroidManifest.xml')+$sourceFiles) -Destination $temp
 if($Test){
   (Get-Content -Raw "$temp\AndroidManifest.xml").Replace('studio.drift.remix.updates','studio.drift.remix.qa.updates') | Set-Content -Encoding utf8NoBOM "$temp\AndroidManifest.xml"
   if ($env:DRIFT_QA){Copy-Item -LiteralPath "$env:DRIFT_QA\pair.json","$env:DRIFT_QA\sample.wav" -Destination "$temp\assets\ui"; Get-Content "$env:DRIFT_QA\android-test.js" -Raw | Add-Content "$temp\assets\ui\studio.js" -Encoding UTF8}
   (Get-Content -Raw "$temp\AndroidManifest.xml").Replace('package="studio.drift.remix"','package="studio.drift.remix.qa"').Replace('android:scheme="studio.drift.remix"','android:scheme="studio.drift.remix.qa"').Replace('android:name=".Main"','android:name="studio.drift.remix.Main"').Replace('android:allowBackup="false"','android:debuggable="true" android:allowBackup="false"') | Set-Content -Encoding UTF8 "$temp\AndroidManifest.xml"
   (Get-Content -Raw "$temp\AndroidManifest.xml").Replace('android:label="Drift"','android:label="Drift Preview"') | Set-Content -Encoding utf8NoBOM "$temp\AndroidManifest.xml"
   if ($env:DRIFT_QA) {
     (Get-Content -Raw "$temp\Main.java").Replace('web.setWebChromeClient(new WebChromeClient(){','web.setWebChromeClient(new WebChromeClient(){public boolean onConsoleMessage(ConsoleMessage m){android.util.Log.d("DriftQA",m.message()+" L"+m.lineNumber());return true;}') | Set-Content -Encoding utf8NoBOM "$temp\Main.java"
   }
 }
 Invoke-DriftBuild "$bt\aapt2.exe" @('compile','--dir','res','-o',"$temp\res.zip")
 Invoke-DriftBuild "$bt\aapt2.exe" @('link','-o',"$temp\base.apk",'-I',$lib,'--manifest',"$temp\AndroidManifest.xml","$temp\res.zip")
 $sources=$sourceFiles|ForEach-Object {Join-Path $temp $_}
 Invoke-DriftBuild "$j\javac.exe" (@('-encoding','UTF-8','-source','8','-target','8','-classpath',"$lib;$ff;$smart",'-d',"$temp\classes")+$sources)
 Invoke-DriftBuild "$j\jar.exe" @('cf',"$temp\app.jar",'-C',"$temp\classes",'.')
 Invoke-DriftBuild "$j\java.exe" @('-cp',"$bt\lib\d8.jar",'com.android.tools.r8.D8','--release','--min-api','28','--lib',$lib,'--output',"$temp\dex","$temp\app.jar",$ff,$smart,"$KitDir\common.jar")
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 $zip=[System.IO.Compression.ZipFile]::Open("$temp\base.apk",[System.IO.Compression.ZipArchiveMode]::Update)
 try {
  $null=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,"$temp\assets\update-public.txt","assets/update-public.txt")
  & .\package-scenes.ps1 $zip 'assets/ui/' "$temp\assets\ui\scenes.png"
  foreach($asset in (Get-ChildItem "$temp\assets\ui" -File)){
    $null=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$asset.FullName,"assets/ui/"+$asset.Name)
  }
  $null=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,"$temp\dex\classes.dex","classes.dex")
  foreach($license in (Get-ChildItem "$KitDir\small\res\raw\*" -File)){
    $null=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$license.FullName,"assets/ffmpeg-licenses/"+$license.Name)
  }
  foreach($abi in @("arm64-v8a","x86_64")){
   foreach($f in (Get-ChildItem "$KitDir\small\jni\$abi\*.so")){
     $null=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$f.FullName,"lib/$abi/"+$f.Name)
   }
  }
 } finally {$zip.Dispose()}
 Invoke-DriftBuild "$bt\zipalign.exe" @('-f','-P','16','4',"$temp\base.apk","$temp\zip.apk")
 if($Test -and !$hasStore){
    $null=New-Item -ItemType Directory -Force -Path $keys
    $env:DRIFT_SIGN=[guid]::NewGuid().ToString('N')
    Invoke-DriftBuild "$j\keytool.exe" @('-genkeypair','-keystore',"$keys\drift.p12",'-storepass:env','DRIFT_SIGN','-alias','drift','-dname','CN=Drift Local Build','-keyalg','RSA','-keysize','3072','-validity','10000')
    [IO.File]::WriteAllText("$keys\local.key",$env:DRIFT_SIGN)
 }
 $env:DRIFT_SIGN=[IO.File]::ReadAllText("$keys\local.key")
 $apk=if($Test){"$out\DriftTest.apk"}else{"$out\Drift.apk"}
 Invoke-DriftBuild "$j\java.exe" @('-jar',"$bt\lib\apksigner.jar",'sign','--ks',"$keys\drift.p12",'--ks-pass','env:DRIFT_SIGN','--out',$apk,"$temp\zip.apk")
 Invoke-DriftBuild "$j\java.exe" @('-jar',"$bt\lib\apksigner.jar",'verify','--verbose',$apk)
 Write-Output $apk
} finally {Remove-Item Env:DRIFT_SIGN -ErrorAction SilentlyContinue; Pop-Location}

