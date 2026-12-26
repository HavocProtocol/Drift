# Only a maintainer should change the trusted server. Rebuild both clients after changing it.
[CmdletBinding(DefaultParameterSetName='Enable')]
param(
 [Parameter(Mandatory,ParameterSetName='Enable')][string]$Origin,
 [Parameter(Mandatory,ParameterSetName='Disable')][switch]$Disable
)
$ErrorActionPreference='Stop'
$value='disabled'
if(!$Disable){
  $Origin=$Origin.Trim().TrimEnd('/').ToLowerInvariant()
  $uri=$null
  if($Origin -cnotmatch '\Ahttps://[a-z0-9][a-z0-9.-]*[a-z0-9](:[0-9]{1,5})?\z' -or
     ![Uri]::TryCreate($Origin,[UriKind]::Absolute,[ref]$uri) -or
     $uri.Port -lt 1 -or $uri.IsLoopback -or $uri.HostNameType -notin 'Dns','IPv4' -or $uri.GetLeftPart([UriPartial]::Authority) -cne $Origin){
      throw 'Use a dedicated HTTPS origin with a trusted certificate. No path, credentials, query or default port.'
  }
  $value=$Origin
}
Set-Content -LiteralPath "$PSScriptRoot\..\ui\home-origin.txt" -Value $value -Encoding utf8NoBOM
Write-Host 'Updated the bundled service configuration. Rebuild both clients.'
