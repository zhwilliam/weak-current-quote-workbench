const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopBridge', {
  selectFolder: initialPath => ipcRenderer.invoke('desktop:select-folder', initialPath),
  getPaths: () => ipcRenderer.invoke('desktop:get-paths'),
  saveProjectsSync: payload => ipcRenderer.sendSync('desktop:save-projects-sync', payload)
});
