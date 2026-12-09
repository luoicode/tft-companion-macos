'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tft', {
  mode: new URLSearchParams(location.search).get('mode') || 'main',
  getData: (opts) => ipcRenderer.invoke('data:get', opts),
  getState: () => ipcRenderer.invoke('game:state'),
  getHistory: (count) => ipcRenderer.invoke('game:history', count),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  toggleOverlay: () => ipcRenderer.invoke('window:toggleOverlay'),
  openMain: () => ipcRenderer.invoke('window:openMain'),
  hideSelf: () => ipcRenderer.invoke('window:hideSelf'),
  openExternal: (url) => ipcRenderer.invoke('shell:open', url),
  onState: (cb) => ipcRenderer.on('game:state', (_, s) => cb(s)),
  onSettings: (cb) => ipcRenderer.on('settings:changed', (_, s) => cb(s)),
  onHistoryChanged: (cb) => ipcRenderer.on('game:historyChanged', () => cb()),
});
