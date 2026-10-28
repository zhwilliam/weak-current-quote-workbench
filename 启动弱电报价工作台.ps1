$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$DataDir = Join-Path $Root '.data'
$PidFile = Join-Path $DataDir 'server.pid'
$Url = 'http://127.0.0.1:4173'
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null

if (Test-Path -LiteralPath $PidFile) {
  $SavedPid = [int](Get-Content -LiteralPath $PidFile -Raw)
  $Existing = Get-Process -Id $SavedPid -ErrorAction SilentlyContinue
  if ($Existing) {
    Start-Process $Url
    exit 0
  }
}

$Node = (Get-Command node.exe -ErrorAction Stop).Source
$Server = Join-Path $Root 'server.mjs'
$Process = Start-Process -FilePath $Node -ArgumentList @($Server) -WorkingDirectory $Root -WindowStyle Hidden -PassThru
Set-Content -LiteralPath $PidFile -Value $Process.Id -Encoding ascii

for ($i = 0; $i -lt 30; $i++) {
  try {
    $Response = Invoke-WebRequest -Uri "$Url/api/health" -UseBasicParsing -TimeoutSec 1
    if ($Response.StatusCode -eq 200) { break }
  } catch { Start-Sleep -Milliseconds 250 }
}
Start-Process $Url

