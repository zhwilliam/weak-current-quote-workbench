$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$OutputRoot = [IO.Path]::GetFullPath((Join-Path $ProjectRoot 'release\win-unpacked'))
$Target = [IO.Path]::GetFullPath((Join-Path $OutputRoot '工作数据'))

if (-not $Target.StartsWith($OutputRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw '拒绝清理：目标不在打包测试输出目录内。'
}
if ((Split-Path $Target -Leaf) -ne '工作数据') {
  throw '拒绝清理：目标目录名称不正确。'
}
if (Test-Path -LiteralPath $Target) {
  Remove-Item -LiteralPath $Target -Recurse -Force
}
Write-Output "Packaged test data removed: $Target"
