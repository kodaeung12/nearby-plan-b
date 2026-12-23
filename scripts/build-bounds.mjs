import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const { areas } = readJson('../data/areas.json');
const lines = [...areas]
  .sort((a, b) => a.code.localeCompare(b.code))
  .map(({ code, count }) => {
    const rows = readJson(`../public/korea/${code}.json`);
    assert(rows.length && rows.length === count, `잘못된 지역 데이터 ${code}`);
    let south = Infinity,
      west = Infinity,
      north = -Infinity,
      east = -Infinity;
    for (const [, , , lat, lon] of rows) {
      assert(
        Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180,
        `잘못된 카페 좌표 ${code}`,
      );
      south = Math.min(south, lat);
      west = Math.min(west, lon);
      north = Math.max(north, lat);
      east = Math.max(east, lon);
    }
    return `  ${JSON.stringify(code)}: ${JSON.stringify([south, west, north, east])}`;
  });

writeFileSync(new URL('../src/areaBounds.json', import.meta.url), `{\n${lines.join(',\n')}\n}\n`);
