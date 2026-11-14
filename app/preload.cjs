const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('reader', {
  ready: () => ipcRenderer.invoke('reader:ready'),
  chooseDocument: () => ipcRenderer.invoke('reader:open-dialog'),
  openDroppedFile: file => ipcRenderer.invoke('reader:open-path', webUtils.getPathForFile(file)),
  releaseDocument: id => ipcRenderer.invoke('reader:release', id),
  openDefaultApps: () => ipcRenderer.invoke('reader:default-apps'),
  showLicenses: () => ipcRenderer.invoke('reader:licenses'),
  setPresentationWindow: enabled => ipcRenderer.invoke('reader:presentation', enabled),
  onDocument: callback => {
    const listener = (_event, descriptor) => callback(descriptor);
    ipcRenderer.on('reader:document', listener);
    return () => ipcRenderer.removeListener('reader:document', listener);
  },
  onFullscreenExit: callback => {
    const listener = () => callback();
    ipcRenderer.on('reader:fullscreen-exit', listener);
    return () => ipcRenderer.removeListener('reader:fullscreen-exit', listener);
  },
});
