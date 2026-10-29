const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const installRoot = app.isPackaged ? path.dirname(process.execPath) : __dirname;
const legacyInstallWorkRoot = path.join(installRoot, '工作数据');
const workRoot = app.isPackaged ? path.join(path.dirname(installRoot), '弱电报价工作台数据') : path.join(__dirname, '.desktop-data');
const businessDataRoot = path.join(workRoot, '业务数据');
const programConfigRoot = path.join(workRoot, '程序配置');
const legacyUserRoot = path.join(process.env.APPDATA || app.getPath('appData'), 'weak-current-quote-workbench');

function copyIfPresent(source, destination) {
  if (!fs.existsSync(source) || fs.existsSync(destination)) return;
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.cpSync(source, destination, { recursive: true, force: false, errorOnExist: false });
}

if (app.isPackaged) {
  if (fs.existsSync(legacyInstallWorkRoot) && !fs.existsSync(workRoot)) {
    fs.cpSync(legacyInstallWorkRoot, workRoot, { recursive: true, force: false, errorOnExist: false });
  }
  fs.mkdirSync(workRoot, { recursive: true });
  for (const name of ['Local Storage', 'Session Storage', 'IndexedDB', 'Preferences', 'Network']) {
    copyIfPresent(path.join(legacyUserRoot, name), path.join(programConfigRoot, name));
  }
  fs.mkdirSync(programConfigRoot, { recursive: true });
  app.setPath('userData', programConfigRoot);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let mainWindow = null;
const port = 41730 + Math.floor(Math.random() * 1000);

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return structuredClone(fallback); }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
}

function migrateLegacyBusinessData() {
  const legacyData = path.join(legacyUserRoot, 'data');
  if (!app.isPackaged || !fs.existsSync(legacyData)) return;
  fs.mkdirSync(businessDataRoot, { recursive: true });
  for (const entry of fs.readdirSync(legacyData, { withFileTypes: true })) {
    const source = path.join(legacyData, entry.name);
    const destination = path.join(businessDataRoot, entry.name);
    if (!fs.existsSync(destination)) fs.cpSync(source, destination, { recursive: true, force: false, errorOnExist: false });
  }
}

function installBundledKnowledge() {
  const seedRoot = app.isPackaged ? path.join(process.resourcesPath, 'seed-data') : path.join(__dirname, 'seed-data');
  if (!fs.existsSync(seedRoot)) return;
  fs.mkdirSync(businessDataRoot, { recursive: true });
  const destinationKnowledge = path.join(businessDataRoot, 'knowledge');
  fs.cpSync(path.join(seedRoot, 'knowledge'), destinationKnowledge, { recursive: true, force: false, errorOnExist: false });

  const indexPath = path.join(businessDataRoot, 'knowledge-index.json');
  const existingIndex = readJson(indexPath, { documents: [], updatedAt: null });
  const seedIndex = readJson(path.join(seedRoot, 'knowledge-index.json'), { documents: [] });
  const documents = new Map((existingIndex.documents || []).map(doc => [doc.id, doc]));
  for (const doc of existingIndex.documents || []) {
    const localPath = path.join(destinationKnowledge, doc.kind || 'reference', path.basename(doc.path || doc.name || ''));
    if (fs.existsSync(localPath)) doc.path = localPath;
  }
  // 种子数据合并必须按【路径】判重，不能按 id：
  // 种子记录的 id 是旧算法产物，而服务端 indexOne 用 sha1(path:kind) 生成新 id；
  // 只要索引被重建过一次（reindex），同一条资料就会因 id 不同被并存一份，实测 30 → 48。
  const existingByPath = new Map((existingIndex.documents || []).map(doc => [String(doc.path || '').toLowerCase(), doc]));
  for (const seedDoc of seedIndex.documents || []) {
    const relative = String(seedDoc.path || '').split(/[\\/]+/).filter(Boolean);
    const absolutePath = path.join(businessDataRoot, ...relative);
    if (existingByPath.has(absolutePath.toLowerCase())) continue; // 本地已有同一文件，以本地索引为准
    documents.set(seedDoc.id, { ...seedDoc, path: absolutePath, bundled: true });
  }
  // 按路径兜底去重：同一文件只留一条，优先保留服务端真实索引（非 bundled）的记录
  const deduped = new Map();
  for (const doc of documents.values()) {
    const key = String(doc.path || '').toLowerCase();
    const prev = deduped.get(key);
    if (!prev) { deduped.set(key, doc); continue; }
    const prevLocal = prev.bundled ? 0 : 1;
    const curLocal = doc.bundled ? 0 : 1;
    if (curLocal > prevLocal || (curLocal === prevLocal && (doc.indexedAt || 0) > (prev.indexedAt || 0))) deduped.set(key, doc);
  }
  writeJson(indexPath, { documents: [...deduped.values()], updatedAt: Date.now() });

  const catalogPath = path.join(businessDataRoot, 'product-catalog.json');
  const existingCatalog = readJson(catalogPath, { products: [], sources: [] });
  const seedCatalog = readJson(path.join(seedRoot, 'product-catalog.json'), { products: [], sources: [] });
  // 产品合并必须按【产品名】判重，不能按 id：
  // id 是 sha1(型号) 的产物，抽取规则一改（例如型号列识别更准），同一台设备就会换个 name、
  // 换个 id，种子里的旧条目便与本地新条目并存——实测重启后 3346 → 3373，还混出「设备清单」这种非法分类。
  const productKeyOf = (p) => String(p?.name || '').normalize('NFKC').replace(/ /g, ' ').trim().toLowerCase().replace(/\s+/g, '') || String(p?.id || '');
  // 分类规则升级（种子版本 > 本地版本）时，本地产品库里缓存的全是旧分类；
  // 按名称合并是「本地覆盖种子」，装了新版也还是旧分类——实测安装 1.0.15 后仍是 9 类。
  // 处理：有本地库且版本落后 → 清空 products，交给服务端启动时按新规则重建。
  const seedRuleVer = Number(seedCatalog.categoryRuleVersion) || 0;
  const localRuleVer = Number(existingCatalog.categoryRuleVersion) || 0;
  const hasLocal = (existingCatalog.products || []).length > 0;
  const staleCategories = hasLocal && localRuleVer < seedRuleVer;
  const products = new Map((seedCatalog.products || []).map(product => [productKeyOf(product), product]));
  for (const product of existingCatalog.products || []) products.set(productKeyOf(product), product);
  writeJson(catalogPath, {
    ...seedCatalog,
    ...existingCatalog,
    products: staleCategories ? [] : [...products.values()],
    categoryRuleVersion: staleCategories ? 0 : Math.max(seedRuleVer, localRuleVer),
    sources: [...new Set([...(seedCatalog.sources || []), ...(existingCatalog.sources || [])])],
    uniqueCount: staleCategories ? 0 : products.size,
    updatedAt: Date.now()
  });

  const configPath = path.join(businessDataRoot, 'config.json');
  const config = readJson(configPath, {});
  const seedConfig = readJson(path.join(seedRoot, 'config.json'), {});
  const configuredPath = String(config.knowledgePath || '');
  const migratedFromLegacy = configuredPath.toLowerCase().startsWith(legacyUserRoot.toLowerCase()) || configuredPath.toLowerCase().startsWith(legacyInstallWorkRoot.toLowerCase());
  writeJson(configPath, {
    model: config.model || seedConfig.model || 'deepseek-flash',
    knowledgePath: !configuredPath || migratedFromLegacy ? destinationKnowledge : configuredPath,
    formatProfile: config.formatProfile || seedConfig.formatProfile || '',
    updatedAt: new Date().toISOString()
  });
  copyIfPresent(path.join(seedRoot, 'manifest.json'), path.join(businessDataRoot, 'bundled-data-manifest.json'));
}

async function waitForServer(url) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(`${url}/api/health`);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('本地服务启动超时');
}

async function startLocalServer() {
  migrateLegacyBusinessData();
  installBundledKnowledge();
  process.env.PORT = String(port);
  process.env.WEAK_CURRENT_DATA_DIR = businessDataRoot;
  process.env.WEAK_CURRENT_KNOWLEDGE_PATH = path.join(businessDataRoot, 'knowledge');
  process.env.OFFICECLI_PATH = app.isPackaged
    ? path.join(process.resourcesPath, 'officecli', 'officecli.exe')
    : path.join(__dirname, 'node_modules', '@officecli', 'officecli', 'vendor', 'officecli.exe');
  await import(pathToFileURL(path.join(__dirname, 'server.mjs')).href);
  await waitForServer(`http://127.0.0.1:${port}`);
}

function createWindow() {
  const icon = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(__dirname, 'build', 'icon.ico');
  mainWindow = new BrowserWindow({
    title: '弱电报价工作台',
    width: 1560,
    height: 980,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    backgroundColor: '#F3F6FB',
    icon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.loadURL(`http://127.0.0.1:${port}/`);
}

app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  ipcMain.handle('desktop:select-folder', async (_event, initialPath) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择弱电报价资料库文件夹',
      defaultPath: initialPath && fs.existsSync(initialPath) ? initialPath : path.join(businessDataRoot, 'knowledge'),
      properties: ['openDirectory', 'createDirectory']
    });
    return result.canceled ? '' : result.filePaths[0];
  });
  ipcMain.handle('desktop:get-paths', () => ({ workRoot, businessDataRoot }));
  try {
    await startLocalServer();
    createWindow();
  } catch (error) {
    console.error(error);
    app.quit();
  }
});

app.on('window-all-closed', () => app.quit());
