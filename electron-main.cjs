const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let mainWindow = null;
const port = 41730 + Math.floor(Math.random() * 1000);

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
  const dataRoot = path.join(app.getPath('userData'), 'data');
  process.env.PORT = String(port);
  process.env.WEAK_CURRENT_DATA_DIR = dataRoot;
  process.env.WEAK_CURRENT_KNOWLEDGE_PATH = path.join(dataRoot, 'knowledge');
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
  try {
    await startLocalServer();
    createWindow();
  } catch (error) {
    console.error(error);
    app.quit();
  }
});

app.on('window-all-closed', () => app.quit());
