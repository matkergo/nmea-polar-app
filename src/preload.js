const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  init: () => ipcRenderer.invoke('init'),
  listSerialPorts: () => ipcRenderer.invoke('listSerialPorts'),
  connectSource: (source) => ipcRenderer.invoke('connectSource', source),
  disconnectSource: () => ipcRenderer.invoke('disconnectSource'),
  selectBoat: (mmsi) => ipcRenderer.invoke('selectBoat', mmsi),
  setRabbitTarget: (mmsi) => ipcRenderer.invoke('setRabbitTarget', mmsi),
  upsertBoat: (boat) => ipcRenderer.invoke('upsertBoat', boat),
  choosePolar: (mmsi) => ipcRenderer.invoke('choosePolar', mmsi),
  chooseReplayFile: () => ipcRenderer.invoke('chooseReplayFile'),
  onState: (callback) => ipcRenderer.on('state', (_event, state) => callback(state))
});
