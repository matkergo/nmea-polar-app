export function degToRad(deg) {
  return Number(deg) * Math.PI / 180;
}

export function radToDeg(rad) {
  return Number(rad) * 180 / Math.PI;
}

export function normalizeAngle(angle) {
  const n = Number(angle);
  if (!Number.isFinite(n)) return null;
  return ((n % 360) + 360) % 360;
}

export function distanceNm(a, b, c, d) {
  const lat1 = typeof a === 'object' ? Number(a.lat) : Number(a);
  const lon1 = typeof a === 'object' ? Number(a.lon) : Number(b);
  const lat2 = typeof a === 'object' ? Number(b?.lat) : Number(c);
  const lon2 = typeof a === 'object' ? Number(b?.lon) : Number(d);
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return null;

  const earthRadiusNm = 3440.065;
  const dLat = degToRad(lat2 - lat1);
  const dLon = degToRad(lon2 - lon1);
  const rLat1 = degToRad(lat1);
  const rLat2 = degToRad(lat2);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadiusNm * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearingBetween(a, b, c, d) {
  const lat1 = typeof a === 'object' ? Number(a.lat) : Number(a);
  const lon1 = typeof a === 'object' ? Number(a.lon) : Number(b);
  const lat2 = typeof a === 'object' ? Number(b?.lat) : Number(c);
  const lon2 = typeof a === 'object' ? Number(b?.lon) : Number(d);
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return null;

  const phi1 = degToRad(lat1);
  const phi2 = degToRad(lat2);
  const lambda = degToRad(lon2 - lon1);
  const y = Math.sin(lambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2)
    - Math.sin(phi1) * Math.cos(phi2) * Math.cos(lambda);
  return normalizeAngle(radToDeg(Math.atan2(y, x)));
}

export function projectPosition(position, bearingDeg, distanceNmValue) {
  const lat = Number(position?.lat);
  const lon = Number(position?.lon);
  const bearing = Number(bearingDeg);
  const distance = Number(distanceNmValue);
  if (![lat, lon, bearing, distance].every(Number.isFinite)) return null;

  const earthRadiusNm = 3440.065;
  const angularDistance = distance / earthRadiusNm;
  const theta = degToRad(bearing);
  const phi1 = degToRad(lat);
  const lambda1 = degToRad(lon);

  const sinPhi2 = Math.sin(phi1) * Math.cos(angularDistance)
    + Math.cos(phi1) * Math.sin(angularDistance) * Math.cos(theta);
  const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));
  const lambda2 = lambda1 + Math.atan2(
    Math.sin(theta) * Math.sin(angularDistance) * Math.cos(phi1),
    Math.cos(angularDistance) - Math.sin(phi1) * Math.sin(phi2)
  );

  return {
    lat: radToDeg(phi2),
    lon: ((radToDeg(lambda2) + 540) % 360) - 180
  };
}
