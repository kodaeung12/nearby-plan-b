import assert from 'node:assert/strict';
import test from 'node:test';
import { dotPath, miniMap } from '../src/dotMap';

const box = { w: 300, h: 90, pad: 14 };
// Daelim Changgo in Seongsu, a point 400 m east of it and one 100 m north.
const start = { lat: 37.5417, lon: 127.0564 };
const east = { lat: 37.5417, lon: 127.0564 + 400 / (111_320 * Math.cos((37.5417 * Math.PI) / 180)) };
const north = { lat: 37.5417 + 100 / 110_574, lon: 127.0564 };

test('every point the map is fitted to stays inside the padding', () => {
  const map = miniMap([start, east, north], box);
  for (const [x, y] of [start, east, north].map(map.project)) {
    assert.ok(x >= box.pad - 0.1 && x <= box.w - box.pad + 0.1, `x ${x}`);
    assert.ok(y >= box.pad - 0.1 && y <= box.h - box.pad + 0.1, `y ${y}`);
  }
});

test('north is up and east is right', () => {
  const map = miniMap([start, east, north], box);
  const [sx, sy] = map.project(start);
  assert.ok(map.project(east)[0] > sx);
  assert.equal(map.project(east)[1], sy);
  assert.ok(map.project(north)[1] < sy);
  assert.equal(map.project(north)[0], sx);
});

test('a metre is as long across as it is up, so straight-line distances keep their proportions', () => {
  const map = miniMap([start, east, north], { w: 1000, h: 1000, pad: 100 });
  const [sx, sy] = map.project(start);
  const across = (map.project(east)[0] - sx) / 400;
  const up = (sy - map.project(north)[1]) / 100;
  assert.ok(Math.abs(across / up - 1) < 0.01, `${across} against ${up}`);
  assert.ok(Math.abs(map.perMetre / across - 1) < 0.01, `${map.perMetre} against ${across}`);
});

test('one cafe alone sits in the middle and the frame still spans the least width asked for', () => {
  const map = miniMap([start], { w: 100, h: 100, pad: 22, span: 280 });
  assert.deepEqual(map.project(start), [50, 50]);
  assert.ok(Math.abs(map.perMetre * 280 - 56) < 0.6, String(map.perMetre * 280));
});

test('two cafes at the same address do not blow the scale up', () => {
  const map = miniMap([start, start], box);
  assert.ok(Number.isFinite(map.perMetre) && map.perMetre > 0);
  assert.deepEqual(map.project(start), [150, 45]);
});

test('a cafe outside the frame is left out of the dots, and two on the same spot are drawn once', () => {
  const map = miniMap([start, east], box);
  const far = { lat: start.lat + 0.2, lon: start.lon };
  assert.equal(map.inside(map.project(far)), false);
  assert.equal(map.inside(map.project(start)), true);
  const path = dotPath([start, start, far].map(map.project).filter(map.inside));
  assert.equal(path.match(/M/g)?.length, 1);
  assert.equal(dotPath([]), '');
});

test('the same input gives the same markup on the server and in the browser', () => {
  const draw = () => {
    const map = miniMap([start, east, north], box);
    return dotPath([start, east, north].map(map.project));
  };
  assert.equal(draw(), draw());
  assert.match(draw(), /^(M-?\d+(\.\d)? -?\d+(\.\d)?h0)+$/);
});
