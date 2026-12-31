const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('updates', {
  watch(listener) {
    const pass = (_event, state) => listener(state);
    ipcRenderer.on('updates', pass);
    void ipcRenderer.invoke('updates').then((state) => state && listener(state));
    return () => ipcRenderer.off('updates', pass);
  },
  check: () => void ipcRenderer.invoke('updates', 'check'),
  install: () => void ipcRenderer.invoke('updates', 'install'),
});
