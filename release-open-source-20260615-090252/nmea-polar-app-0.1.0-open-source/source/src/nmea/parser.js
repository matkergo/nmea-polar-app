function checksumOk(sentence) {
  const star = sentence.indexOf('*');
  if (star < 0) return true;
  const provided = sentence.slice(star + 1).trim().toUpperCase();
  const body = sentence.slice(1, star);
  let sum = 0;
  for (const ch of body) sum ^= ch.charCodeAt(0);
  return sum.toString(16).toUpperCase().padStart(2, '0') === provided;
}

function fields(sentence) {
  const noChecksum = sentence.split('*')[0];
  return noChecksum.split(',');
}

function nmeaFloat(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function parseCoord(value, hemi) {
  const raw = String(value || '');
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const degDigits = hemi === 'N' || hemi === 'S' ? 2 : 3;
  const deg = Number(raw.slice(0, degDigits));
  const minutes = Number(raw.slice(degDigits));
  if (!Number.isFinite(deg) || !Number.isFinite(minutes)) return null;
  const sign = hemi === 'S' || hemi === 'W' ? -1 : 1;
  return sign * (deg + minutes / 60);
}

function parseMwv(f) {
  // $WIMWV,angle,R/T,speed,N/M/K,A*hh
  const angle = nmeaFloat(f[1]);
  const ref = f[2];
  const speed = nmeaFloat(f[3]);
  const unit = f[4];
  const valid = f[5] === 'A';
  if (!valid) return {};

  let knots = speed;
  if (unit === 'M') knots = speed * 1.943844;
  if (unit === 'K') knots = speed * 0.539957;

  if (ref === 'T') return { twa: angle, tws: knots };
  return { awa: angle, aws: knots };
}

function parseRmc(f) {
  // $GPRMC,time,status,lat,N,lon,E,sog,cog,date,...
  if (f[2] !== 'A') return {};
  return {
    lat: parseCoord(f[3], f[4]),
    lon: parseCoord(f[5], f[6]),
    sog: nmeaFloat(f[7]),
    cog: nmeaFloat(f[8])
  };
}

function parseVtg(f) {
  // $GPVTG,cog,T,...,sog,N,...
  return {
    cog: nmeaFloat(f[1]),
    sog: nmeaFloat(f[5])
  };
}

function parseAis(f) {
  // Full AIS decoding requires 6-bit payload decoding.
  // For testing, accepts synthetic lines like: !AIVDM,...,MMSI=227123456,SOG=7.2,COG=45
  const joined = f.join(',');
  const mmsi = /MMSI=(\d+)/.exec(joined)?.[1];
  const sog = nmeaFloat(/SOG=([-0-9.]+)/i.exec(joined)?.[1]);
  const cog = nmeaFloat(/COG=([-0-9.]+)/i.exec(joined)?.[1]);
  const heading = nmeaFloat(/(?:HEADING|HDG)=([-0-9.]+)/i.exec(joined)?.[1]);
  const lat = nmeaFloat(/LAT=([-0-9.]+)/i.exec(joined)?.[1]);
  const lon = nmeaFloat(/(?:LON|LNG)=([-0-9.]+)/i.exec(joined)?.[1]);
  const sogAvg = nmeaFloat(/SOGAVG=([-0-9.]+)/i.exec(joined)?.[1]);
  const cogAvg = nmeaFloat(/COGAVG=([-0-9.]+)/i.exec(joined)?.[1]);
  const performancePercent = nmeaFloat(/(?:PERF|PERFORMANCE)=([-0-9.]+)/i.exec(joined)?.[1]);
  const targetSpeed = nmeaFloat(/TARGET=([-0-9.]+)/i.exec(joined)?.[1]);
  const deltaSpeed = nmeaFloat(/DELTA=([-0-9.]+)/i.exec(joined)?.[1]);
  const vmc = nmeaFloat(/VMC=([-0-9.]+)/i.exec(joined)?.[1]);
  const cmg = nmeaFloat(/CMG=([-0-9.]+)/i.exec(joined)?.[1]);
  const distanceToWaypoint = nmeaFloat(/(?:DIST|DISTWP)=([-0-9.]+)/i.exec(joined)?.[1]);
  const bearingToWaypoint = nmeaFloat(/(?:BRG|BRGWP)=([-0-9.]+)/i.exec(joined)?.[1]);
  const name = /NAME=([^,*]+)/.exec(joined)?.[1];
  return {
    mmsi,
    sog,
    cog,
    heading,
    lat,
    lon,
    sogAvg,
    cogAvg,
    performancePercent,
    targetSpeed,
    deltaSpeed,
    vmc,
    cmg,
    distanceToWaypoint,
    bearingToWaypoint,
    name
  };
}

function parseNmeaSentence(sentence) {
  if (!sentence || !/^[!$]/.test(sentence)) return { kind: 'TEXT', data: {} };
  const ok = checksumOk(sentence);
  const f = fields(sentence);
  const talkerAndType = f[0].slice(1);
  const type = talkerAndType.slice(-3);

  if (!ok) return { kind: 'CHECKSUM_ERROR', data: { sentence } };
  if (sentence.startsWith('!AI') && (type === 'VDM' || type === 'VDO')) return { kind: 'AIS', data: parseAis(f) };
  if (type === 'MWV') return { kind: 'MWV', data: parseMwv(f) };
  if (type === 'RMC') return { kind: 'RMC', data: parseRmc(f) };
  if (type === 'VTG') return { kind: 'VTG', data: parseVtg(f) };
  return { kind: type || 'UNKNOWN', data: {} };
}

module.exports = { parseNmeaSentence, checksumOk };
