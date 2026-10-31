const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync, execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const thumbprintFile = path.join(root, 'build', 'signing-cert-thumbprint.txt');
const thumbprint = (process.env.WEAK_CURRENT_SIGNING_THUMBPRINT || (fs.existsSync(thumbprintFile) ? fs.readFileSync(thumbprintFile, 'utf8') : '')).trim();
if (!thumbprint) throw new Error('缺少代码签名证书指纹，拒绝生成未签名发布包。');

const env = { ...process.env, WEAK_CURRENT_SIGNING_THUMBPRINT: thumbprint };
const cli = path.join(root, 'node_modules', 'electron-builder', 'out', 'cli', 'cli.js');
const build = spawnSync(process.execPath, [cli, '--win', 'nsis', '--x64'], { cwd: root, env, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status || 1);

const releaseDir = path.join(root, 'release');
const installer = path.join(releaseDir, `WeakCurrentQuoteWorkbench-${pkg.version}-Setup.exe`);
if (!fs.existsSync(installer)) throw new Error(`安装包不存在：${installer}`);
execFileSync('pwsh.exe', [
  '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'scripts', 'sign-file.ps1'),
  '-Path', installer, '-Thumbprint', thumbprint, '-RequireSignature'
], { cwd: root, env, stdio: 'inherit' });

const blockmap = `${installer}.blockmap`;
const appBuilder = path.join(root, 'node_modules', 'app-builder-bin', 'win', 'x64', 'app-builder.exe');
execFileSync(appBuilder, ['blockmap', '--input', installer, '--output', blockmap], { cwd: root, stdio: 'inherit' });

const bytes = fs.readFileSync(installer);
const sha512 = crypto.createHash('sha512').update(bytes).digest('base64');
const sha256 = crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase();
const latest = [
  `version: ${pkg.version}`,
  'files:',
  `  - url: ${path.basename(installer)}`,
  `    sha512: ${sha512}`,
  `    size: ${bytes.length}`,
  `path: ${path.basename(installer)}`,
  `sha512: ${sha512}`,
  `releaseDate: '${new Date().toISOString()}'`,
  ''
].join('\n');
fs.writeFileSync(path.join(releaseDir, 'latest.yml'), latest, 'utf8');
console.log(`签名安装包已生成：${installer}`);
console.log(`SHA256: ${sha256}`);
