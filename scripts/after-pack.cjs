const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const rceditModule = require('rcedit');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const rcedit = rceditModule.rcedit || rceditModule.default || rceditModule;
  const productName = context.packager.appInfo.productFilename;
  const executable = path.join(context.appOutDir, `${productName}.exe`);
  const icon = path.join(context.packager.projectDir, 'build', 'icon.ico');
  if (!fs.existsSync(executable) || !fs.existsSync(icon)) throw new Error('主程序或品牌图标不存在，无法统一程序图标');
  await rcedit(executable, {
    icon,
    'file-version': context.packager.appInfo.version,
    'product-version': context.packager.appInfo.version,
    'version-string': {
      CompanyName: 'zhwilliam',
      FileDescription: '弱电工程智能报价工作台',
      ProductName: '弱电报价工作台',
      LegalCopyright: 'Copyright © 2026 zhwilliam',
      OriginalFilename: `${productName}.exe`
    }
  });

  const signer = path.join(context.packager.projectDir, 'scripts', 'sign-file.ps1');
  execFileSync('pwsh.exe', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', signer,
    '-Path', executable,
    '-Thumbprint', process.env.WEAK_CURRENT_SIGNING_THUMBPRINT || '',
    '-RequireSignature'
  ], { stdio: 'inherit' });
};
