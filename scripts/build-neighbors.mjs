import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const { areas } = readJson('../data/areas.json');
const grid = new Map();
// A 0.02-degree cell is wider and taller than 1.4 km at Korean latitudes.
const cell = (degrees) => Math.floor(degrees / 0.02);
const key = (lat, lon) => lat + ':' + lon;
const radians = Math.PI / 180;

function withinRadius(lat, lon, targetLat, targetLon) {
  const haversine =
    Math.sin(((lat - targetLat) * radians) / 2) ** 2 +
    Math.cos(lat * radians) *
      Math.cos(targetLat * radians) *
      Math.sin(((lon - targetLon) * radians) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(haversine)) <= 1400;
}

const districts = [...areas].sort((a, b) => a.code.localeCompare(b.code));
for (const { code, count } of districts) {
  const rows = readJson(`../public/korea/${code}.json`);
  assert.equal(rows.length, count, `잘못된 지역 데이터 ${code}`);
  for (const [, , , lat, lon] of rows) {
    const index = key(cell(lat), cell(lon));
    const sites = grid.get(index) || [];
    sites.push({ code, lat, lon });
    grid.set(index, sites);
  }
}

const entries = [];
for (const { code } of districts) {
  const rows = readJson(`../public/korea/${code}.json`);
  for (const row of rows) {
    const [, , , lat, lon, , , evidence] = row;
    if (!evidence?.[3].some(Boolean)) continue;
    const nearbyCodes = new Set();
    for (let x = cell(lat) - 1; x <= cell(lat) + 1; x++) {
      for (let y = cell(lon) - 1; y <= cell(lon) + 1; y++) {
        for (const origin of grid.get(key(x, y)) || []) {
          if (origin.code === code || nearbyCodes.has(origin.code)) continue;
          if (withinRadius(lat, lon, origin.lat, origin.lon)) nearbyCodes.add(origin.code);
        }
      }
    }
    if (nearbyCodes.size) entries.push([code, row, [...nearbyCodes].sort()]);
  }
}

const output = '[\n' + entries.map((entry) => '  ' + JSON.stringify(entry)).join(',\n') + '\n]\n';
writeFileSync(new URL('../src/neighborCafes.json', import.meta.url), output);
