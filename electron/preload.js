const { contextBridge, ipcRenderer } = require('electron');

// Only the setup screen and an app-version lookup are exposed to web content.
contextBridge.exposeInMainWorld('mealmate', {
  appVersion: () => ipcRenderer.invoke('app:version'),
  setup: {
    current: () => ipcRenderer.invoke('setup:current'),
    save: (values) => ipcRenderer.invoke('setup:save', values),
  },
});
