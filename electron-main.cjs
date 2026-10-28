const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const installRoot = app.isPackaged ? path.dirname(process.execPath) : __dirname;
const workRoot = app.isPackaged ? path.join(installRoot, '工作数据') : path.join(__dirname, '.desktop-data');
const businessDataRoot = path.join(workRoot, '业务数据');
const programConfigRoot = path.join(workRoot, '程序配置');
const legacyUserRoot = path.join(process.env.APPDATA || app.getPath('appData'), 'weak-current-quote-workbench');

function copyIfPresent(source, destination) {
  if (!fs.existsSync(source) || fs.existsSync(destination)) return;
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.cpSync(source, destination, { recursive: true, force: false, errorOnExist: false });
}

if (app.isPackaged) {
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
  for (const seedDoc of seedIndex.documents || []) {
    const relative = String(seedDoc.path || '').split(/[\\/]+/).filter(Boolean);
    const absolutePath = path.join(businessDataRoot, ...relative);
    documents.set(seedDoc.id, { ...seedDoc, path: absolutePath, bundled: true });
  }
  writeJson(indexPath, { documents: [...documents.values()], updatedAt: Date.now() });

  const catalogPath = path.join(businessDataRoot, 'product-catalog.json');
  const existingCatalog = readJson(catalogPath, { products: [], sources: [] });
  const seedCatalog = readJson(path.join(seedRoot, 'product-catalog.json'), { products: [], sources: [] });
  const products = new Map((seedCatalog.products || []).map(product => [product.id || String(product.name).toLowerCase(), product]));
  for (const product of existingCatalog.products || []) products.set(product.id || String(product.name).toLowerCase(), product);
  writeJson(catalogPath, {
    ...seedCatalog,
    ...existingCatalog,
    products: [...products.values()],
    sources: [...new Set([...(seedCatalog.sources || []), ...(existingCatalog.sources || [])])],
    uniqueCount: products.size,
    updatedAt: Date.now()
  });

  const configPath = path.join(businessDataRoot, 'config.json');
  const config = readJson(configPath, {});
  const seedConfig = readJson(path.join(seedRoot, 'config.json'), {});
  const configuredPath = String(config.knowledgePath || '');
  const migratedFromLegacy = configuredPath.toLowerCase().startsWith(legacyUserRoot.toLowerCase());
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
