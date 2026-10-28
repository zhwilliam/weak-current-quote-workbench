$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$PidFile = Join-Path $Root '.data\server.pid'
if (-not (Test-Path -LiteralPath $PidFile)) { exit 0 }
$SavedPid = [int](Get-Content -LiteralPath $PidFile -Raw)
$Process = Get-Process -Id $SavedPid -ErrorAction SilentlyContinue
if ($Process) { Stop-Process -Id $SavedPid -Force }
Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue

