const fs = require('fs');

function loadPolarCsv(filePath) {
  const text = fs.readFileSync(filePath, 'utf8').trim();
  const rows = text.split(/\r?\n/).map(line => line.split(',').map(cell => cell.trim()));
  if (rows.length < 2) throw new Error('CSV polaire trop court');

  const twsValues = rows[0].slice(1).map(Number);
  if (twsValues.some(v => !Number.isFinite(v))) throw new Error('Colonnes TWS invalides');

  const twaValues = [];
  const table = [];
  for (const row of rows.slice(1)) {
    const twa = Number(row[0]);
    const speeds = row.slice(1).map(Number);
    if (!Number.isFinite(twa) || speeds.some(v => !Number.isFinite(v))) continue;
    twaValues.push(twa);
    table.push(speeds);
  }

  if (twaValues.length < 2) throw new Error('Pas assez de lignes TWA valides');
  return { twsValues, twaValues, table };
}

function bracket(values, x) {
  if (x <= values[0]) return [0, 0];
  if (x >= values[values.length - 1]) return [values.length - 1, values.length - 1];
  for (let i = 0; i < values.length - 1; i++) {
    if (x >= values[i] && x <= values[i + 1]) return [i, i + 1];
  }
  return [0, 0];
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function interpolatePolar(polar, twa, tws) {
  const { twsValues, twaValues, table } = polar;
  const twaAbs = Math.abs(Number(twa));
  const twsNum = Number(tws);
  const [i0, i1] = bracket(twaValues, twaAbs);
  const [j0, j1] = bracket(twsValues, twsNum);

  const twaT = i0 === i1 ? 0 : (twaAbs - twaValues[i0]) / (twaValues[i1] - twaValues[i0]);
  const twsT = j0 === j1 ? 0 : (twsNum - twsValues[j0]) / (twsValues[j1] - twsValues[j0]);

  const q11 = table[i0][j0];
  const q21 = table[i1][j0];
  const q12 = table[i0][j1];
  const q22 = table[i1][j1];

  const r1 = lerp(q11, q21, twaT);
  const r2 = lerp(q12, q22, twaT);
  return lerp(r1, r2, twsT);
}

module.exports = { loadPolarCsv, interpolatePolar };
