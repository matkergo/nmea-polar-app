import { projectPosition } from '../utils/geo.js';
import { performanceColor } from '../utils/performanceColor.js';

const DEFAULT_OPTIONS = {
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

let map;
let options = { ...DEFAULT_OPTIONS };
let currentState = {};
let selectedMmsi = '';
let rabbitMmsi = '';
let waypointMarker = null;
let waypointLine = null;
let containerEl = null;

const markersByMmsi = new Map();
const trailsByMmsi = new Map();
const vectorsByMmsi = new Map();

export function initMap(containerId, initOptions = {}) {
  options = { ...DEFAULT_OPTIONS, ...initOptions };
  containerEl = document.getElementById(containerId);
  if (!containerEl || map) return map;

  map = L.map(containerEl, {
    zoomControl: true,
    preferCanvas: true
  }).setView([46.8, 2.5], 6);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);

  containerEl.addEventListener('click', event => {
    const button = event.target.closest('[data-map-action]');
    if (!button) return;
    const mmsi = button.dataset.mmsi;
    if (button.dataset.mapAction === 'select') setSelectedTarget(mmsi);
    if (button.dataset.mapAction === 'rabbit') setRabbitTarget(mmsi);
    if (button.dataset.mapAction === 'center') centerOnTarget(mmsi);
  });

  setTimeout(() => map.invalidateSize(), 0);
  return map;
}

export function updateMapOptions(nextOptions = {}) {
  options = { ...options, ...nextOptions };
  if (map) updateMapState(currentState);
}

export function updateMapState(state = {}) {
  currentState = state;
  selectedMmsi = String(state.selectedMmsi || selectedMmsi || '');
  rabbitMmsi = String(state.rabbitMmsi || rabbitMmsi || '');
  renderTargets(state.targets || []);
  renderWaypoint(state.waypoint);
  renderWaypointLine((state.targets || []).find(t => String(t.mmsi) === selectedMmsi), state.waypoint);
  if (options.autoFollowSelected && selectedMmsi) centerOnTarget(selectedMmsi, { animate: false });
}

export function renderTargets(targets = []) {
  if (!map) return;
  const visibleTargets = targets.filter(target => {
    if (!hasPosition(target)) return false;
    return !options.showOnlyTrackedFleet || target.tracked;
  });
  const visibleMmsi = new Set(visibleTargets.map(target => String(target.mmsi)));

  for (const target of visibleTargets) {
    renderBoatMarker(target);
    renderTargetTrail(target);
    renderCourseVector(target);
  }

  removeMissing(markersByMmsi, visibleMmsi);
  removeMissing(trailsByMmsi, visibleMmsi);
  removeMissing(vectorsByMmsi, visibleMmsi);
}

export function renderBoatMarker(target) {
  if (!map || !hasPosition(target)) return null;
  const mmsi = String(target.mmsi);
  const position = [Number(target.lat), Number(target.lon)];
  const marker = markersByMmsi.get(mmsi);
  const icon = makeBoatIcon(target);
  const popup = makePopupHtml(target);

  if (marker) {
    marker.setLatLng(position);
    marker.setIcon(icon);
    marker.setPopupContent(popup);
    return marker;
  }

  const nextMarker = L.marker(position, { icon, riseOnHover: true })
    .bindPopup(popup, { className: 'map-popup-root' })
    .addTo(map);
  markersByMmsi.set(mmsi, nextMarker);
  return nextMarker;
}

export function renderTargetTrail(target) {
  const mmsi = String(target?.mmsi || '');
  if (!map || !mmsi) return null;
  if (!options.showTrails) return removeLayer(trailsByMmsi, mmsi);

  const cutoff = Date.now() - Number(options.trailMinutes || 0) * 60 * 1000;
  const points = (target.history || [])
    .filter(point => hasPosition(point))
    .filter(point => !point.timestamp || Number(point.timestamp) >= cutoff)
    .map(point => [Number(point.lat), Number(point.lon)]);

  if (points.length < 2) return removeLayer(trailsByMmsi, mmsi);

  const color = performanceColor(target.performancePercent);
  const line = trailsByMmsi.get(mmsi);
  if (line) {
    line.setLatLngs(points);
    line.setStyle({ color });
    return line;
  }

  const nextLine = L.polyline(points, {
    color,
    weight: 2,
    opacity: 0.65,
    dashArray: '4 5'
  }).addTo(map);
  trailsByMmsi.set(mmsi, nextLine);
  return nextLine;
}

export function renderCourseVector(target) {
  const mmsi = String(target?.mmsi || '');
  if (!map || !mmsi || !hasPosition(target)) return null;
  if (!options.showVectors) return removeLayer(vectorsByMmsi, mmsi);

  const speed = Number(target.sogAvg ?? target.sog);
  const course = Number(target.cogAvg ?? target.cog);
  const minutes = Number(options.vectorMinutes || 0);
  if (![speed, course, minutes].every(Number.isFinite) || speed <= 0 || minutes <= 0) {
    return removeLayer(vectorsByMmsi, mmsi);
  }

  const projected = projectPosition({ lat: target.lat, lon: target.lon }, course, speed * minutes / 60);
  if (!projected) return removeLayer(vectorsByMmsi, mmsi);

  const points = [[Number(target.lat), Number(target.lon)], [projected.lat, projected.lon]];
  const line = vectorsByMmsi.get(mmsi);
  if (line) {
    line.setLatLngs(points);
    line.setStyle({ color: performanceColor(target.performancePercent), opacity: ageOpacity(target) });
    return line;
  }

  const nextLine = L.polyline(points, {
    color: performanceColor(target.performancePercent),
    weight: 3,
    opacity: ageOpacity(target),
    dashArray: '8 6'
  }).addTo(map);
  vectorsByMmsi.set(mmsi, nextLine);
  return nextLine;
}

export function renderWaypoint(waypoint) {
  if (!map || !options.showWaypoint || !hasPosition(waypoint)) {
    if (waypointMarker) {
      waypointMarker.remove();
      waypointMarker = null;
    }
    return null;
  }

  const position = [Number(waypoint.lat), Number(waypoint.lon)];
  const icon = L.divIcon({
    className: '',
    html: '<div class="waypoint-marker"><span>W</span></div>',
    iconSize: [26, 26],
    iconAnchor: [13, 13]
  });

  if (waypointMarker) {
    waypointMarker.setLatLng(position);
    waypointMarker.setIcon(icon);
    waypointMarker.setPopupContent(`<strong>${escapeHtml(waypoint.name || 'Waypoint')}</strong>`);
    return waypointMarker;
  }

  waypointMarker = L.marker(position, { icon })
    .bindPopup(`<strong>${escapeHtml(waypoint.name || 'Waypoint')}</strong>`)
    .addTo(map);
  return waypointMarker;
}

export function renderWaypointLine(selectedTarget, waypoint) {
  if (!map || !options.showWaypointLine || !hasPosition(selectedTarget) || !hasPosition(waypoint)) {
    if (waypointLine) {
      waypointLine.remove();
      waypointLine = null;
    }
    return null;
  }

  const points = [
    [Number(selectedTarget.lat), Number(selectedTarget.lon)],
    [Number(waypoint.lat), Number(waypoint.lon)]
  ];
  if (waypointLine) {
    waypointLine.setLatLngs(points);
    return waypointLine;
  }

  waypointLine = L.polyline(points, {
    color: '#38bdf8',
    weight: 3,
    opacity: 0.85
  }).addTo(map);
  return waypointLine;
}

export async function setSelectedTarget(mmsi) {
  selectedMmsi = String(mmsi || '');
  if (window.api?.selectBoat) await window.api.selectBoat(selectedMmsi);
  updateMapState({ ...currentState, selectedMmsi });
}

export async function setRabbitTarget(mmsi) {
  rabbitMmsi = String(mmsi || '');
  if (window.api?.setRabbitTarget) await window.api.setRabbitTarget(rabbitMmsi);
  updateMapState({ ...currentState, rabbitMmsi });
}

export function centerOnTarget(mmsi, panOptions = {}) {
  const marker = markersByMmsi.get(String(mmsi || ''));
  if (!map || !marker) return;
  map.setView(marker.getLatLng(), Math.max(map.getZoom(), 13), panOptions);
}

export function fitFleetBounds() {
  if (!map) return;
  const latLngs = [...markersByMmsi.values()].map(marker => marker.getLatLng());
  if (waypointMarker) latLngs.push(waypointMarker.getLatLng());
  if (!latLngs.length) return;
  map.fitBounds(L.latLngBounds(latLngs), { padding: [40, 40], maxZoom: 14 });
}

function makeBoatIcon(target) {
  const heading = Number.isFinite(Number(target.heading)) ? target.heading : target.cog;
  const rotation = Number.isFinite(Number(heading)) ? Number(heading) : 0;
  const color = ageState(target) === 'lost' ? '#64748b' : performanceColor(target.performancePercent);
  const classes = [
    'boat-marker',
    String(target.mmsi) === selectedMmsi ? 'is-selected' : '',
    String(target.mmsi) === rabbitMmsi ? 'is-rabbit' : '',
    ageState(target) === 'stale' ? 'is-stale' : '',
    ageState(target) === 'lost' ? 'is-lost' : ''
  ].filter(Boolean).join(' ');

  return L.divIcon({
    className: '',
    html: `
      <div class="${classes}" style="--boat-color:${color}; opacity:${ageOpacity(target)}">
        <div class="boat-marker__shape" style="transform: rotate(${rotation}deg)"></div>
        ${options.showLabels ? `<div class="boat-label">${labelHtml(target)}</div>` : ''}
      </div>`,
    iconSize: [34, options.showLabels ? 54 : 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -16]
  });
}

function makePopupHtml(target) {
  const mmsi = escapeHtml(target.mmsi || '');
  return `
    <div class="map-popup">
      <h3>${escapeHtml(target.name || 'Bateau AIS')}</h3>
      <dl>
        <dt>MMSI</dt><dd>${mmsi || '-'}</dd>
        <dt>SOG</dt><dd>${fmt(target.sog, ' kt')}</dd>
        <dt>SOG moy.</dt><dd>${fmt(target.sogAvg, ' kt')}</dd>
        <dt>COG</dt><dd>${fmt(target.cog, ' deg')}</dd>
        <dt>CMG</dt><dd>${fmt(target.cmg, ' deg')}</dd>
        <dt>VMC</dt><dd>${fmt(target.vmc, ' kt')}</dd>
        <dt>Perf.</dt><dd>${fmt(target.performancePercent, ' %', 0)}</dd>
        <dt>Cible</dt><dd>${fmt(target.targetSpeed, ' kt')}</dd>
        <dt>Delta</dt><dd>${fmt(target.deltaSpeed, ' kt')}</dd>
        <dt>Dist. WP</dt><dd>${fmt(target.distanceToWaypoint, ' NM')}</dd>
        <dt>Vu</dt><dd>${fmt(target.lastSeenSeconds, ' s', 0)}</dd>
      </dl>
      <div class="map-popup-actions">
        <button data-map-action="select" data-mmsi="${mmsi}">Selectionner</button>
        <button data-map-action="rabbit" data-mmsi="${mmsi}">Lievre</button>
        <button data-map-action="center" data-mmsi="${mmsi}">Centrer</button>
      </div>
    </div>`;
}

function labelHtml(target) {
  const name = escapeHtml(target.name || target.mmsi || 'AIS');
  const sog = fmt(target.sogAvg ?? target.sog, ' kt');
  const perf = fmt(target.performancePercent, ' %', 0);
  return `${name}<br>${sog} · ${perf}`;
}

function ageState(target) {
  const seconds = Number(target?.lastSeenSeconds);
  if (!Number.isFinite(seconds)) return 'fresh';
  if (seconds > 60) return 'lost';
  if (seconds > 15) return 'stale';
  return 'fresh';
}

function ageOpacity(target) {
  const state = ageState(target);
  if (state === 'lost') return 0.45;
  if (state === 'stale') return 0.62;
  return 1;
}

function hasPosition(value) {
  return Number.isFinite(Number(value?.lat)) && Number.isFinite(Number(value?.lon));
}

function removeMissing(layerMap, visibleMmsi) {
  for (const [mmsi, layer] of layerMap.entries()) {
    if (visibleMmsi.has(mmsi)) continue;
    layer.remove();
    layerMap.delete(mmsi);
  }
}

function removeLayer(layerMap, key) {
  const layer = layerMap.get(key);
  if (layer) layer.remove();
  layerMap.delete(key);
  return null;
}

function fmt(value, unit = '', digits = 1) {
  const n = Number(value);
  return Number.isFinite(n) ? `${n.toFixed(digits)}${unit}` : '-';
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
