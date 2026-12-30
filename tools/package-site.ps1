$ErrorActionPreference='Stop'
Push-Location "$PSScriptRoot\.."
try {
  $dest=Join-Path $PWD ('bin/site-'+[guid]::NewGuid().ToString('N'))
  $null=New-Item -Path $dest -ItemType Directory
  foreach($file in 'web/index.html','web/site.css','web/site.js','web/mark.svg','web/server.mjs','web/package.json','ui/demo.mp3','ui/inter.woff2','ui/manrope.woff2','Notices.txt'){
    Copy-Item -LiteralPath $file -Destination $dest
  }
  $tag=[regex]::Match((Get-Content 'ui/index.html' -Raw),'<meta name="discord-invite" content="(?:https://discord\.gg/[A-Za-z0-9-]{2,64})?" />')
  if(!$tag.Success){throw 'Use an empty or valid Discord server invitation.'}
  $page=Get-Content "$dest/index.html" -Raw
  $page.Replace('<meta name="discord-invite" content="" />',$tag.Value) | Set-Content "$dest/index.html" -Encoding utf8NoBOM -NoNewline
  & ffmpeg -loglevel error -i ui/coast.png -c:v libwebp -quality 90 "$dest/coast.webp"
  if($LASTEXITCODE){throw 'Coast encoding failed'}
  0..5 | ForEach-Object {
    $x=($_%2)*768+2
    $y=[math]::Floor($_/2)*341+3
    & ffmpeg -loglevel error -i ui/scenes.png -vf "crop=764:334:${x}:$y" -c:v libwebp -quality 86 "$dest/scene$($_+1).webp"
    if($LASTEXITCODE){throw 'Scene encoding failed'}
  }
  Compress-Archive -Path "$dest/*" -DestinationPath "$dest.zip"
  Write-Output $dest
} finally { Pop-Location }
