const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

const { NmeaHub } = require('./nmea/hub');
const { parseNmeaSentence } = require('./nmea/parser');
const { loadPolarCsv, interpolatePolar } = require('./polar/polar');
const { loadJson, saveJson } = require('./storage/jsonStore');

const DATA_DIR = path.join(__dirname, '..', 'data');
const BOATS_FILE = path.join(DATA_DIR, 'boats.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

let win;
let hub;

const state = {
  connected: false,
  source: null,
  counters: {},
  rawLines: [],
  aisTargets: {},
  ownShip: {},
  wind: {},
  waypoint: null,
  selectedMmsi: '',
  rabbitMmsi: '',
  boats: {},
  performance: null,
  lastErrors: []
};

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js')
    }
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

function sendState() {
  if (!win) return;
  win.webContents.send('state', state);
}

function incCounter(key) {
  state.counters[key] = (state.counters[key] || 0) + 1;
}

function rememberRaw(line) {
  state.rawLines.unshift(line);
  state.rawLines = state.rawLines.slice(0, 60);
}

function pushError(message) {
  state.lastErrors.unshift({ at: new Date().toISOString(), message });
  state.lastErrors = state.lastErrors.slice(0, 10);
}

function updateTargetHistory(target) {
  const lat = Number(target.lat);
  const lon = Number(target.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

  const now = Date.now();
  const history = Array.isArray(target.history) ? target.history : [];
  const last = history[history.length - 1];
  if (!last || last.lat !== lat || last.lon !== lon || now - Number(last.timestamp || 0) > 5000) {
    history.push({
      timestamp: now,
      lat,
      lon,
      sog: target.sog,
      cog: target.cog
    });
  }

  const cutoff = now - 6 * 60 * 60 * 1000;
  target.history = history.filter(point => Number(point.timestamp || 0) >= cutoff).slice(-2000);
  updateAverages(target);
}

function updateAverages(target) {
  const samples = (target.history || []).slice(-30);
  const sogValues = samples.map(point => Number(point.sog)).filter(Number.isFinite);
  if (sogValues.length) {
    target.sogAvg = sogValues.reduce((sum, value) => sum + value, 0) / sogValues.length;
  }

  const cogValues = samples.map(point => Number(point.cog)).filter(Number.isFinite);
  if (cogValues.length) {
    const radians = cogValues.map(value => value * Math.PI / 180);
    const sin = radians.reduce((sum, value) => sum + Math.sin(value), 0) / radians.length;
    const cos = radians.reduce((sum, value) => sum + Math.cos(value), 0) / radians.length;
    target.cogAvg = ((Math.atan2(sin, cos) * 180 / Math.PI) + 360) % 360;
  }
}

function recomputePerformance() {
  const mmsi = state.selectedMmsi;
  if (!mmsi || !state.boats[mmsi]) {
    state.performance = null;
    return;
  }

  const boatConfig = state.boats[mmsi];
  const polarPath = boatConfig.polarPath;
  if (!polarPath) {
    state.performance = null;
    return;
  }

  const tws = Number(state.wind.tws);
  const twa = Math.abs(Number(state.wind.twa));
  const actualSpeed = Number(state.aisTargets[mmsi]?.sog ?? state.ownShip.sog);

  if (!Number.isFinite(tws) || !Number.isFinite(twa) || !Number.isFinite(actualSpeed)) {
    state.performance = null;
    return;
  }

  try {
    const polar = loadPolarCsv(polarPath);
    const targetSpeed = interpolatePolar(polar, twa, tws);
    const perf = targetSpeed > 0 ? (actualSpeed / targetSpeed) * 100 : null;
    state.performance = {
      actualSpeed,
      targetSpeed,
      percent: perf,
      delta: actualSpeed - targetSpeed,
      twa,
      tws
    };
  } catch (err) {
    pushError(`Erreur polaire: ${err.message}`);
    state.performance = null;
  }
}

function handleLine(line) {
  const trimmed = String(line).trim();
  if (!trimmed) return;

  rememberRaw(trimmed);
  const parsed = parseNmeaSentence(trimmed);
  incCounter(parsed.kind || 'UNKNOWN');

  if (parsed.kind === 'MWV') {
    Object.assign(state.wind, parsed.data);
  }

  if (parsed.kind === 'RMC' || parsed.kind === 'VTG') {
    Object.assign(state.ownShip, parsed.data);
  }

  if (parsed.kind === 'AIS') {
    // V1: AIS full payload decoding is intentionally isolated for V2.
    // If the sentence contains a pre-decoded fake/test MMSI field, accept it for UI testing.
    if (parsed.data.mmsi) {
      const target = {
        ...(state.aisTargets[parsed.data.mmsi] || {}),
        ...parsed.data,
        lastSeen: Date.now()
      };
      updateTargetHistory(target);
      state.aisTargets[parsed.data.mmsi] = target;
    }
  }

  state.timestamp = Date.now();
  recomputePerformance();
  sendState();
}

async function startSource(source) {
  if (hub) await hub.stop();
  hub = new NmeaHub(handleLine, pushError);
  state.source = source;
  state.connected = false;

  await hub.start(source);
  state.connected = true;
  sendState();
}

ipcMain.handle('init', async () => {
  state.boats = loadJson(BOATS_FILE, {});
  const config = loadJson(CONFIG_FILE, {});
  state.selectedMmsi = config.selectedMmsi || '';
  state.rabbitMmsi = config.rabbitMmsi || '';
  state.waypoint = config.waypoint || null;
  state.source = config.source || null;
  return state;
});

ipcMain.handle('listSerialPorts', async () => {
  return NmeaHub.listSerialPorts();
});

ipcMain.handle('connectSource', async (_event, source) => {
  try {
    await startSource(source);
    const config = loadJson(CONFIG_FILE, {});
    config.source = source;
    saveJson(CONFIG_FILE, config);
    return { ok: true };
  } catch (err) {
    pushError(err.message);
    sendState();
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('disconnectSource', async () => {
  if (hub) await hub.stop();
  state.connected = false;
  sendState();
  return { ok: true };
});

ipcMain.handle('selectBoat', async (_event, mmsi) => {
  state.selectedMmsi = String(mmsi || '');
  const config = loadJson(CONFIG_FILE, {});
  config.selectedMmsi = state.selectedMmsi;
  saveJson(CONFIG_FILE, config);
  recomputePerformance();
  sendState();
  return { ok: true };
});

ipcMain.handle('setRabbitTarget', async (_event, mmsi) => {
  state.rabbitMmsi = String(mmsi || '');
  const config = loadJson(CONFIG_FILE, {});
  config.rabbitMmsi = state.rabbitMmsi;
  saveJson(CONFIG_FILE, config);
  sendState();
  return { ok: true };
});

ipcMain.handle('upsertBoat', async (_event, boat) => {
  const mmsi = String(boat.mmsi || '').trim();
  if (!mmsi) return { ok: false, error: 'MMSI manquant' };
  state.boats[mmsi] = { ...(state.boats[mmsi] || {}), ...boat, mmsi };
  saveJson(BOATS_FILE, state.boats);
  recomputePerformance();
  sendState();
  return { ok: true };
});

ipcMain.handle('choosePolar', async (_event, mmsi) => {
  const result = await dialog.showOpenDialog(win, {
    title: 'Choisir une polaire CSV',
    filters: [{ name: 'CSV', extensions: ['csv'] }],
    properties: ['openFile']
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };

  const polarPath = result.filePaths[0];
  // Validate immediately
  loadPolarCsv(polarPath);

  const key = String(mmsi || state.selectedMmsi || '').trim();
  if (!key) return { ok: false, error: 'Sélectionner ou saisir un MMSI avant d’associer une polaire.' };

  state.boats[key] = { ...(state.boats[key] || {}), mmsi: key, polarPath };
  saveJson(BOATS_FILE, state.boats);
  recomputePerformance();
  sendState();
  return { ok: true, polarPath };
});

ipcMain.handle('chooseReplayFile', async () => {
  const result = await dialog.showOpenDialog(win, {
    title: 'Choisir un fichier NMEA replay',
    filters: [{ name: 'NMEA/TXT', extensions: ['nmea', 'txt', 'log'] }],
    properties: ['openFile']
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return { ok: true, filePath: result.filePaths[0] };
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
