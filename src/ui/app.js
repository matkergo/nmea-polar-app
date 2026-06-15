import {
  fitFleetBounds,
  initMap,
  updateMapOptions,
  updateMapState
} from './mapView.js';
import { bearingBetween, distanceNm } from '../utils/geo.js';

let state = {};
let activeSource = 'udp';
let replayFile = '';
let mapReady = false;

const MAP_OPTIONS_KEY = 'nmeaPolar.mapOptions';
const DEFAULT_MAP_OPTIONS = {
  showLabels: true,
  showTrails: true,
  trailMinutes: 20,
  showVectors: true,
  vectorMinutes: 10,
  showOnlyTrackedFleet: false,
  showWaypoint: true,
  showWaypointLine: true,
  autoFollowSelected: false
};

const $ = id => document.getElementById(id);
const fmt = (v, unit = '') => Number.isFinite(Number(v)) ? `${Number(v).toFixed(1)}${unit}` : '-';

async function init() {
  state = await window.api.init();
  applySourceConfig(state.source);
  bindUi();
  bindMapOptions();
  await refreshPorts();
  render(state);
}

function applySourceConfig(source) {
  if (!source?.type) return;
  activeSource = source.type;
  if (source.type === 'udp') $('udpPort').value = source.port ?? source.udpPort ?? 10110;
  if (source.type === 'tcp') {
    $('tcpHost').value = source.host ?? source.tcpHost ?? '';
    $('tcpPort').value = source.port ?? source.tcpPort ?? 10110;
  }
  if (source.type === 'serial') {
    $('baudRate').value = source.baudRate ?? 38400;
  }
  if (source.type === 'replay') {
    replayFile = source.filePath || '';
    $('replayFile').value = replayFile;
    $('replayInterval').value = source.intervalMs ?? 350;
  }
}

function bindUi() {
  activateSourceTab(activeSource);
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      activeSource = btn.dataset.source;
      activateSourceTab(activeSource);
    });
  });

  document.querySelectorAll('.view-tab').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  $('refreshPorts').addEventListener('click', refreshPorts);
  $('chooseReplay').addEventListener('click', async () => {
    const res = await window.api.chooseReplayFile();
    if (res.ok) {
      replayFile = res.filePath;
      $('replayFile').value = replayFile;
    }
  });

  $('connect').addEventListener('click', async () => {
    const source = buildSource();
    const res = await window.api.connectSource(source);
    if (!res.ok) alert(res.error);
  });

  $('disconnect').addEventListener('click', () => window.api.disconnectSource());

  $('saveBoat').addEventListener('click', async () => {
    const mmsi = $('manualMmsi').value.trim();
    const name = $('manualName').value.trim();
    if (!mmsi) return alert('MMSI requis');
    await window.api.upsertBoat({ mmsi, name, tracked: true });
    await window.api.selectBoat(mmsi);
  });

  $('choosePolar').addEventListener('click', async () => {
    const mmsi = state.selectedMmsi || $('manualMmsi').value.trim();
    const res = await window.api.choosePolar(mmsi);
    if (!res.ok && !res.canceled) alert(res.error || 'Erreur import polaire');
  });

  $('mapFitFleet').addEventListener('click', fitFleetBounds);

  window.api.onState(render);
}

function activateSourceTab(sourceType) {
  document.querySelectorAll('.tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.source === sourceType);
  });
  document.querySelectorAll('.source-form').forEach(form => {
    form.classList.toggle('hidden', form.dataset.form !== sourceType);
  });
}

function bindMapOptions() {
  const options = loadMapOptions();
  setOptionControls(options);
  const controls = [
    'mapShowLabels',
    'mapShowTrails',
    'mapTrailMinutes',
    'mapShowVectors',
    'mapVectorMinutes',
    'mapOnlyTracked',
    'mapShowWaypoint',
    'mapShowWaypointLine',
    'mapAutoFollow'
  ];
  controls.forEach(id => $(id).addEventListener('change', () => {
    const nextOptions = readOptionControls();
    saveMapOptions(nextOptions);
    updateMapOptions(nextOptions);
    updateMapState(buildMapState(state));
  }));
}

function switchView(view) {
  document.querySelectorAll('.view-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
  $('dashboardView').classList.toggle('active', view === 'dashboard');
  $('mapView').classList.toggle('active', view === 'map');
  if (view === 'map') {
    ensureMap();
    updateMapState(buildMapState(state));
  }
}

function ensureMap() {
  if (mapReady) return;
  initMap('fleetMap', loadMapOptions());
  mapReady = true;
}

async function refreshPorts() {
  const ports = await window.api.listSerialPorts();
  const select = $('serialPort');
  select.innerHTML = '';
  for (const p of ports) {
    const opt = document.createElement('option');
    opt.value = p.path;
    opt.textContent = `${p.path}${p.manufacturer ? ' - ' + p.manufacturer : ''}`;
    select.appendChild(opt);
  }
  if (!ports.length) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Aucun port detecte';
    select.appendChild(opt);
  }
}

function buildSource() {
  if (activeSource === 'udp') return { type: 'udp', port: Number($('udpPort').value || 10110) };
  if (activeSource === 'tcp') return { type: 'tcp', host: $('tcpHost').value.trim(), port: Number($('tcpPort').value || 10110) };
  if (activeSource === 'serial') return { type: 'serial', path: $('serialPort').value, baudRate: Number($('baudRate').value || 38400) };
  if (activeSource === 'replay') return { type: 'replay', filePath: replayFile || $('replayFile').value, intervalMs: Number($('replayInterval').value || 250) };
}

function render(nextState) {
  state = nextState;
  $('status').textContent = state.connected ? 'connecte' : 'deconnecte';
  $('status').classList.toggle('ok', !!state.connected);

  renderAis();
  renderSelected();
  renderInstruments();
  renderPerformance();
  renderCounters();
  $('rawLines').textContent = (state.rawLines || []).join('\n');
  $('errors').textContent = (state.lastErrors || []).map(e => `${e.at}  ${e.message}`).join('\n');

  if (mapReady) updateMapState(buildMapState(state));
}

function renderAis() {
  const tbody = $('aisTable');
  tbody.innerHTML = '';
  const targets = Object.values(state.aisTargets || {}).sort((a, b) => String(a.mmsi).localeCompare(String(b.mmsi)));
  for (const target of targets) {
    const tr = document.createElement('tr');
    tr.className = 'clickable';
    tr.innerHTML = `
      <td>${escapeHtml(target.mmsi || '')}</td>
      <td>${escapeHtml(target.name || state.boats?.[target.mmsi]?.name || '')}</td>
      <td>${fmt(target.sog, ' kt')}</td>
      <td>${fmt(target.cog, ' deg')}</td>
      <td>${target.lastSeen ? Math.round((Date.now() - target.lastSeen) / 1000) + ' s' : '-'}</td>`;
    tr.addEventListener('click', () => window.api.selectBoat(target.mmsi));
    tbody.appendChild(tr);
  }
}

function renderSelected() {
  const mmsi = state.selectedMmsi;
  if (!mmsi) {
    $('selectedBoat').textContent = 'Aucun bateau selectionne';
    $('polarInfo').textContent = '';
    return;
  }
  const boat = state.boats?.[mmsi] || {};
  const ais = state.aisTargets?.[mmsi] || {};
  $('selectedBoat').innerHTML = `
    <strong>${escapeHtml(boat.name || ais.name || 'Sans nom')}</strong><br>
    MMSI : ${escapeHtml(mmsi)}<br>
    SOG : ${fmt(ais.sog ?? state.ownShip?.sog, ' kt')}<br>
    COG : ${fmt(ais.cog ?? state.ownShip?.cog, ' deg')}`;
  $('polarInfo').textContent = boat.polarPath ? `Polaire : ${boat.polarPath}` : 'Aucune polaire associee';
}

function renderInstruments() {
  $('tws').textContent = fmt(state.wind?.tws, ' kt');
  $('twa').textContent = fmt(state.wind?.twa, ' deg');
  $('aws').textContent = fmt(state.wind?.aws, ' kt');
  $('awa').textContent = fmt(state.wind?.awa, ' deg');
  $('sog').textContent = fmt(state.ownShip?.sog, ' kt');
  $('cog').textContent = fmt(state.ownShip?.cog, ' deg');
}

function renderPerformance() {
  const p = state.performance;
  if (!p || !Number.isFinite(Number(p.percent))) {
    $('perfPercent').textContent = '-';
    $('perfDetails').textContent = 'Associer une polaire et recevoir TWS/TWA + SOG.';
    return;
  }
  $('perfPercent').textContent = `${p.percent.toFixed(0)} %`;
  $('perfDetails').innerHTML = `
    Vitesse reelle : ${p.actualSpeed.toFixed(2)} kt<br>
    Cible polaire : ${p.targetSpeed.toFixed(2)} kt<br>
    Ecart : ${p.delta.toFixed(2)} kt<br>
    TWA/TWS utilises : ${p.twa.toFixed(1)} deg / ${p.tws.toFixed(1)} kt`;
}

function renderCounters() {
  const root = $('counters');
  root.innerHTML = '';
  for (const [key, value] of Object.entries(state.counters || {}).sort()) {
    const div = document.createElement('div');
    div.className = 'counter';
    div.textContent = `${key}: ${value}`;
    root.appendChild(div);
  }
}

function buildMapState(appState) {
  const waypoint = normalizeWaypoint(appState.waypoint);
  const targets = Object.values(appState.aisTargets || {}).map(target => {
    const mmsi = String(target.mmsi || '');
    const boat = appState.boats?.[mmsi] || {};
    const isSelected = mmsi === String(appState.selectedMmsi || '');
    const performance = isSelected ? appState.performance : null;
    const distanceToWaypoint = target.distanceToWaypoint ?? (waypoint && hasPosition(target) ? distanceNm(target, waypoint) : null);
    const bearingToWaypoint = target.bearingToWaypoint ?? (waypoint && hasPosition(target) ? bearingBetween(target, waypoint) : null);
    return {
      ...target,
      mmsi,
      name: target.name || boat.name,
      tracked: target.tracked ?? boat.tracked ?? !!boat.name,
      sogAvg: target.sogAvg,
      cogAvg: target.cogAvg,
      performancePercent: target.performancePercent ?? performance?.percent,
      targetSpeed: target.targetSpeed ?? performance?.targetSpeed,
      deltaSpeed: target.deltaSpeed ?? performance?.delta,
      distanceToWaypoint,
      bearingToWaypoint,
      lastSeenSeconds: target.lastSeenSeconds ?? (target.lastSeen ? Math.round((Date.now() - target.lastSeen) / 1000) : null),
      history: target.history || []
    };
  });

  return {
    timestamp: appState.timestamp || Date.now(),
    waypoint,
    selectedMmsi: appState.selectedMmsi,
    rabbitMmsi: appState.rabbitMmsi,
    targets
  };
}

function normalizeWaypoint(waypoint) {
  if (!hasPosition(waypoint)) return null;
  return {
    name: waypoint.name || 'Waypoint',
    lat: Number(waypoint.lat),
    lon: Number(waypoint.lon)
  };
}

function hasPosition(value) {
  return Number.isFinite(Number(value?.lat)) && Number.isFinite(Number(value?.lon));
}

function loadMapOptions() {
  try {
    return { ...DEFAULT_MAP_OPTIONS, ...JSON.parse(localStorage.getItem(MAP_OPTIONS_KEY) || '{}') };
  } catch {
    return { ...DEFAULT_MAP_OPTIONS };
  }
}

function saveMapOptions(options) {
  localStorage.setItem(MAP_OPTIONS_KEY, JSON.stringify(options));
}

function setOptionControls(options) {
  $('mapShowLabels').checked = !!options.showLabels;
  $('mapShowTrails').checked = !!options.showTrails;
  $('mapTrailMinutes').value = options.trailMinutes;
  $('mapShowVectors').checked = !!options.showVectors;
  $('mapVectorMinutes').value = options.vectorMinutes;
  $('mapOnlyTracked').checked = !!options.showOnlyTrackedFleet;
  $('mapShowWaypoint').checked = !!options.showWaypoint;
  $('mapShowWaypointLine').checked = !!options.showWaypointLine;
  $('mapAutoFollow').checked = !!options.autoFollowSelected;
}

function readOptionControls() {
  return {
    showLabels: $('mapShowLabels').checked,
    showTrails: $('mapShowTrails').checked,
    trailMinutes: Number($('mapTrailMinutes').value || DEFAULT_MAP_OPTIONS.trailMinutes),
    showVectors: $('mapShowVectors').checked,
    vectorMinutes: Number($('mapVectorMinutes').value || DEFAULT_MAP_OPTIONS.vectorMinutes),
    showOnlyTrackedFleet: $('mapOnlyTracked').checked,
    showWaypoint: $('mapShowWaypoint').checked,
    showWaypointLine: $('mapShowWaypointLine').checked,
    autoFollowSelected: $('mapAutoFollow').checked
  };
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));
}

init();
