param(
  [Parameter(Mandatory = $true)]
  [string]$Path,
  [string]$Thumbprint = $env:WEAK_CURRENT_SIGNING_THUMBPRINT,
  [switch]$RequireSignature
)

$ErrorActionPreference = 'Stop'
$resolved = (Resolve-Path -LiteralPath $Path).Path
if (-not $Thumbprint) {
  $thumbprintFile = Join-Path $PSScriptRoot '..\build\signing-cert-thumbprint.txt'
  if (Test-Path -LiteralPath $thumbprintFile) {
    $Thumbprint = (Get-Content -Raw -LiteralPath $thumbprintFile).Trim()
  }
}

if (-not $Thumbprint) {
  if ($RequireSignature) { throw '未配置代码签名证书指纹，拒绝生成未签名发布包。' }
  Write-Warning '未配置代码签名证书，跳过签名。'
  exit 0
}

$certPath = "Cert:\CurrentUser\My\$Thumbprint"
if (-not (Test-Path -LiteralPath $certPath)) {
  if ($RequireSignature) { throw "当前用户证书库找不到代码签名证书：$Thumbprint" }
  Write-Warning "找不到代码签名证书 $Thumbprint，跳过签名。"
  exit 0
}

$certificate = Get-Item -LiteralPath $certPath
if (-not $certificate.HasPrivateKey) { throw '代码签名证书没有私钥。' }
$signtool = Join-Path $PSScriptRoot '..\node_modules\@electron\windows-sign\vendor\signtool.exe'
if (-not (Test-Path -LiteralPath $signtool)) { throw "找不到 signtool.exe：$signtool" }

& $signtool sign /sha1 $Thumbprint /s My /fd SHA256 /tr 'http://timestamp.digicert.com' /td SHA256 $resolved
if ($LASTEXITCODE -ne 0) {
  Write-Warning '时间戳签名失败，尝试生成无时间戳签名。'
  & $signtool sign /sha1 $Thumbprint /s My /fd SHA256 $resolved
  if ($LASTEXITCODE -ne 0) { throw "signtool 签名失败，退出码：$LASTEXITCODE" }
}

$result = Get-AuthenticodeSignature -LiteralPath $resolved
if ($result.SignerCertificate.Thumbprint -ne $Thumbprint) { throw '文件签名证书指纹不匹配' }
if ($result.Status -ne 'Valid') {
  # 在未安装内部根证书的构建机上，仅为本次校验指定信任的公钥。
  if (!$env:WORKBENCH_OSSLSIGNCODE -or $result.Status -notin 'UnknownError','NotTrusted') {
    throw "签名校验失败：$($result.Status) $($result.StatusMessage)"
  }
  $pem = New-TemporaryFile
  try {
    $certificate.ExportCertificatePem() | Set-Content -LiteralPath $pem.FullName -Encoding ascii
    & $env:WORKBENCH_OSSLSIGNCODE verify -CAfile $pem.FullName -ignore-timestamp -in $resolved
    if ($LASTEXITCODE -ne 0) { throw '内部公钥验签失败' }
  } finally {
    Remove-Item -LiteralPath $pem.FullName
  }
}
Write-Host "已签名：$resolved"
