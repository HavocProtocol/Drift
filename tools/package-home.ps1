# Build a deployable server ZIP from a strict list of public files. Never package the project.
param([string]$Destination=(Join-Path $PSScriptRoot '..\bin\Drift-Home.zip'))
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot\..").Path
$stage=Join-Path $root ('bin\home-build-'+[guid]::NewGuid().ToString('N'))
$null=New-Item -ItemType Directory -Path "$stage\public" -Force
$html=Get-Content "$root\ui\index.html" -Raw
$ids=[regex]::Matches($html,'name="discord-application-id" content="([1-9][0-9]{14,20})"')
if($ids.Count -ne 1){throw 'Missing Discord application ID'}
@{applicationId=$ids[0].Groups[1].Value}|ConvertTo-Json|Set-Content "$stage\application.json" -Encoding utf8NoBOM
foreach($name in 'server.mjs','health.mjs','workspace.mjs','features.mjs','membership.mjs','recovery.mjs','README.md','PREMIUM.md','package.json'){
    Copy-Item -LiteralPath "$root\server\$name" -Destination $stage
}
foreach($name in 'index.html','admin.css','admin.js'){
    Copy-Item -LiteralPath "$root\server\public\$name" -Destination "$stage\public"
}
foreach($name in 'manrope.woff2','inter.woff2'){
    Copy-Item -LiteralPath "$root\ui\$name" -Destination "$stage\public"
}
Copy-Item -LiteralPath "$root\Notices.txt" -Destination $stage
$archive=[IO.Path]::GetFullPath($Destination)
$tmp="$stage.zip"
[IO.Compression.ZipFile]::CreateFromDirectory($stage,$tmp)
$z=[IO.Compression.ZipFile]::OpenRead($tmp)
try{
 if($z.Entries.Count -ne 16 -or !$z.GetEntry('PREMIUM.md') -or !($z.GetEntry('public/index.html')) -or !$z.GetEntry('server.mjs')){throw 'Invalid package'}
}finally{$z.Dispose()}
Move-Item -LiteralPath $tmp -Destination $archive -Force
Write-Host "Created $archive"
