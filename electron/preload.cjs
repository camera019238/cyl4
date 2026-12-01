const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('__CIFRAS_DESKTOP__', {
  runtime: 'electron',
  platform: process.platform,
});
