const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('zhonghuiSetup', {
  submitPassword: (password) => ipcRenderer.invoke('setup-admin-password', password),
});
