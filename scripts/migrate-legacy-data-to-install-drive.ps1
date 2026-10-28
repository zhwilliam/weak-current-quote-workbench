param(
  [string]$InstallRoot = 'D:\weak-current-quote-workbench'
)

$ErrorActionPreference = 'Stop'
$ResolvedInstallRoot = [IO.Path]::GetFullPath($InstallRoot)
$LegacyRoot = [IO.Path]::GetFullPath((Join-Path $env:APPDATA 'weak-current-quote-workbench'))
$ExpectedLegacyRoot = [IO.Path]::GetFullPath((Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'weak-current-quote-workbench'))
$InstalledExe = Join-Path $ResolvedInstallRoot '弱电报价工作台.exe'
$WorkRoot = Join-Path $ResolvedInstallRoot '工作数据'
$BackupRoot = Join-Path $WorkRoot ('C盘旧数据备份-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))

if ($LegacyRoot -ne $ExpectedLegacyRoot) {
  throw '拒绝迁移：旧数据目录不是预期的 AppData 目录。'
}
if (-not $ResolvedInstallRoot.StartsWith('D:\', [StringComparison]::OrdinalIgnoreCase)) {
  throw '拒绝迁移：当前安装目录不在 D 盘。'
}

Get-Process -Name '弱电报价工作台' -ErrorAction SilentlyContinue |
  Where-Object { $_.Path -and ([IO.Path]::GetFullPath($_.Path) -eq [IO.Path]::GetFullPath($InstalledExe)) } |
  Stop-Process -Force
Start-Sleep -Milliseconds 700

if (-not (Test-Path -LiteralPath $LegacyRoot)) {
  [pscustomobject]@{ Migrated = $false; Reason = 'C盘旧数据目录不存在'; LegacyRoot = $LegacyRoot } | ConvertTo-Json
  exit 0
}

$SourceFiles = @(Get-ChildItem -LiteralPath $LegacyRoot -Recurse -File -Force)
$SourceBytes = ($SourceFiles | Measure-Object Length -Sum).Sum
New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null
Get-ChildItem -LiteralPath $LegacyRoot -Force | ForEach-Object {
  Copy-Item -LiteralPath $_.FullName -Destination $BackupRoot -Recurse -Force
}
$BackupFiles = @(Get-ChildItem -LiteralPath $BackupRoot -Recurse -File -Force)
$BackupBytes = ($BackupFiles | Measure-Object Length -Sum).Sum

if ($SourceFiles.Count -ne $BackupFiles.Count -or $SourceBytes -ne $BackupBytes) {
  throw '拒绝删除 C 盘旧数据：D 盘备份校验不一致。'
}

Remove-Item -LiteralPath $LegacyRoot -Recurse -Force
[pscustomobject]@{
  Migrated = $true
  LegacyRoot = $LegacyRoot
  LegacyRemoved = -not (Test-Path -LiteralPath $LegacyRoot)
  BackupRoot = $BackupRoot
  Files = $BackupFiles.Count
  SizeMB = [math]::Round($BackupBytes / 1MB, 2)
} | ConvertTo-Json
