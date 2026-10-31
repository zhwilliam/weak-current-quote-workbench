param(
  [string]$SourceDataRoot = 'D:\弱电报价工作台数据\业务数据',
  [string]$RepositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
)

$ErrorActionPreference = 'Stop'
$source = (Resolve-Path -LiteralPath $SourceDataRoot).Path
$repo = (Resolve-Path -LiteralPath $RepositoryRoot).Path
$seed = Join-Path $repo 'seed-data'
$targetKnowledge = Join-Path $seed 'knowledge'
$expectedSeedPrefix = $repo.TrimEnd('\') + '\seed-data\'
if (-not (($targetKnowledge.TrimEnd('\') + '\').StartsWith($expectedSeedPrefix, [StringComparison]::OrdinalIgnoreCase))) {
  throw "拒绝同步到仓库以外的位置：$targetKnowledge"
}

$sourceKnowledge = Join-Path $source 'knowledge'
foreach ($required in @($sourceKnowledge, (Join-Path $source 'knowledge-index.json'), (Join-Path $source 'product-catalog.json'))) {
  if (-not (Test-Path -LiteralPath $required)) { throw "安装版资料缺少：$required" }
}

New-Item -ItemType Directory -Path $seed -Force | Out-Null
if (Test-Path -LiteralPath $targetKnowledge) { Remove-Item -LiteralPath $targetKnowledge -Recurse -Force }
Copy-Item -LiteralPath $sourceKnowledge -Destination $targetKnowledge -Recurse -Force

$index = Get-Content -Raw -LiteralPath (Join-Path $source 'knowledge-index.json') | ConvertFrom-Json
foreach ($document in $index.documents) {
  $absolute = (Resolve-Path -LiteralPath $document.path).Path
  if (-not $absolute.StartsWith($sourceKnowledge.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) {
    throw "索引文件不在安装版知识库内：$absolute"
  }
  $relative = $absolute.Substring($source.Length).TrimStart('\')
  $document.path = $relative.Replace('\', '/')
  if ($document.PSObject.Properties.Name -contains 'bundled') { $document.bundled = $true }
  else { $document | Add-Member -NotePropertyName bundled -NotePropertyValue $true }
}
$index.updatedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$index | ConvertTo-Json -Depth 100 | Set-Content -LiteralPath (Join-Path $seed 'knowledge-index.json') -Encoding utf8

Copy-Item -LiteralPath (Join-Path $source 'product-catalog.json') -Destination (Join-Path $seed 'product-catalog.json') -Force
if (Test-Path -LiteralPath (Join-Path $source 'user-products.json')) {
  Copy-Item -LiteralPath (Join-Path $source 'user-products.json') -Destination (Join-Path $seed 'user-products.json') -Force
}

$config = Get-Content -Raw -LiteralPath (Join-Path $source 'config.json') | ConvertFrom-Json
$safeConfig = [ordered]@{
  model = if ($config.model) { [string]$config.model } else { 'deepseek-flash' }
  knowledgePath = ''
  formatProfile = [string]$config.formatProfile
  updatedAt = [DateTimeOffset]::UtcNow.ToString('o')
}
$safeConfig | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $seed 'config.json') -Encoding utf8

$documents = @($index.documents)
$catalog = Get-Content -Raw -LiteralPath (Join-Path $seed 'product-catalog.json') | ConvertFrom-Json
$manifest = [ordered]@{
  version = '1.0.26'
  generatedAt = [DateTimeOffset]::UtcNow.ToString('o')
  cases = @($documents | Where-Object kind -eq 'case').Count
  prices = @($documents | Where-Object kind -eq 'price').Count
  references = @($documents | Where-Object kind -eq 'reference').Count
  solutions = @($documents | Where-Object kind -eq 'solution').Count
  products = @($catalog.products).Count
  userProducts = if (Test-Path -LiteralPath (Join-Path $seed 'user-products.json')) { @((Get-Content -Raw -LiteralPath (Join-Path $seed 'user-products.json') | ConvertFrom-Json).products).Count } else { 0 }
  containsApiKey = $false
  source = 'Windows installed workbench'
}
$manifest | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $seed 'manifest.json') -Encoding utf8

if (Get-ChildItem -LiteralPath $seed -Recurse -File | Where-Object { $_.Name -match '(?i)deepseek-key|\.env$|secret' }) {
  throw '安全检查失败：种子资料中出现疑似密钥文件。'
}
Write-Host "同步完成：$($documents.Count) 份索引资料，$(@($catalog.products).Count) 个厂家产品。"
