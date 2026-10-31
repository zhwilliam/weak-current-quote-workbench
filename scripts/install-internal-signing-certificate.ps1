param(
  [string]$CertificatePath = ''
)

$ErrorActionPreference = 'Stop'
if (-not $CertificatePath) {
  $besideScript = Join-Path $PSScriptRoot 'weak-current-quote-workbench-internal.cer'
  $inRepository = Join-Path $PSScriptRoot '..\build\certs\weak-current-quote-workbench-internal.cer'
  $CertificatePath = if (Test-Path -LiteralPath $besideScript) { $besideScript } else { $inRepository }
}
$resolved = (Resolve-Path -LiteralPath $CertificatePath).Path
Import-Certificate -FilePath $resolved -CertStoreLocation 'Cert:\CurrentUser\Root' | Out-Null
Import-Certificate -FilePath $resolved -CertStoreLocation 'Cert:\CurrentUser\TrustedPublisher' | Out-Null
$cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($resolved)
Write-Host "Trusted internal publisher certificate: $($cert.Thumbprint)"
Write-Host 'Run this script only when the certificate came from your trusted internal channel.'
