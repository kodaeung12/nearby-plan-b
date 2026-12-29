import assert from 'node:assert/strict';
import test from 'node:test';
import { districtsIn, dotPath, miniMap, nameSpots, nameWidth, spread } from '../src/dotMap';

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

test('the frame reports the ground it covers, so the districts it reaches into can be found', () => {
  const map = miniMap([start, east], box);
  const { south, west, north, east: right } = map.bounds;
  assert.ok(south < start.lat && north > start.lat && west < start.lon && right > east.lon);
  // The four corners of that ground are the four corners of the drawing.
  assert.deepEqual(map.project({ lat: north, lon: west }), [0, 0]);
  assert.deepEqual(map.project({ lat: south, lon: right }), [box.w, box.h]);
});

test('a frame inside one district reaches no other, and one on a border reaches the district across it', () => {
  // Daelim Changgo is well inside Seongdong-gu.
  assert.deepEqual(districtsIn(miniMap([start], { w: 100, h: 100, pad: 28, span: 220 }).bounds, '11200'), []);
  // Apgujeong sits across the river from Seongdong-gu: a frame over both banks reaches Gangnam-gu.
  const river = miniMap([start, { lat: 37.527, lon: 127.04 }], box);
  assert.ok(districtsIn(river.bounds, '11200').includes('11680'));
  assert.ok(!districtsIn(river.bounds, '11200').includes('11200'));
});

const frame = { w: 300, h: 76 };
const apart = (points: [number, number][], radii: number[]) => {
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) {
      const gap = Math.hypot(points[j][0] - points[i][0], points[j][1] - points[i][1]);
      assert.ok(gap >= radii[i] + radii[j] - 0.2, `${i} and ${j} are ${gap} apart`);
    }
};

test('pins that are already apart stay where the cafes are', () => {
  const points: [number, number][] = [[40, 20], [150, 40], [250, 60]];
  assert.deepEqual(spread(points, [8, 12, 12], frame), points);
});

test('pins of cafes next door to each other are moved apart, the start stays put and nothing leaves the frame', () => {
  const radii = [8, 12, 12];
  for (const points of [
    [[150, 38], [150, 38], [150, 38]],
    [[150, 38], [152, 39], [149, 36]],
    [[20, 14], [21, 14], [20, 15]],
    [[286, 62], [280, 62], [286, 55]],
    [[150, 14], [150, 20], [150, 62]],
  ] as [number, number][][]) {
    const moved = spread(points, radii, frame);
    assert.deepEqual(moved[0], points[0], 'the start is drawn where it is');
    apart(moved, radii);
    moved.forEach(([x, y], i) => {
      assert.ok(x >= radii[i] && x <= frame.w - radii[i] && y >= radii[i] && y <= frame.h - radii[i], `${x},${y}`);
    });
    assert.deepEqual(spread(points, radii, frame), moved, 'the server and the browser move them the same way');
  }
});

const overlapping = (a: number[], b: number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const size = { w: 110, h: 17 };

test('a name goes beside its pin, inside the frame and clear of every mark and of the other name', () => {
  const radii = [9, 12.5, 12.5];
  for (const marks of [
    [[150, 38], [60, 30], [240, 50]],
    [[40, 20], [150, 40], [250, 60]],
    [[150, 38], [130, 20], [172, 56]],
    [[20, 14], [44, 14], [20, 40]],
    [[286, 62], [258, 62], [286, 36]],
  ] as [number, number][][]) {
    const names = nameSpots(marks, radii, [size, size], frame);
    const rects = names.flatMap((name) => (name ? [name.rect] : []));
    for (const rect of rects) {
      assert.ok(rect[0] >= 0 && rect[1] >= 0 && rect[2] <= frame.w && rect[3] <= frame.h, `in the frame: ${rect}`);
      marks.forEach(([x, y], i) =>
        assert.ok(!overlapping(rect, [x - radii[i], y - radii[i], x + radii[i], y + radii[i]]), `off mark ${i}: ${rect}`),
      );
    }
    if (rects.length === 2) assert.ok(!overlapping(rects[0], rects[1]), 'the two names keep apart');
    assert.deepEqual(nameSpots(marks, radii, [size, size], frame), names, 'the server and the browser place them the same way');
  }
});

test('pins with room on both sides both get their name, and a name with no room is left out instead of covering a pin', () => {
  const open = nameSpots([[150, 38], [60, 30], [240, 50]], [9, 12.5, 12.5], [size, size], frame);
  assert.ok(open[0] && open[1]);
  const wide = { w: 290, h: 30 };
  assert.deepEqual(nameSpots([[150, 38], [130, 38], [172, 38]], [9, 12.5, 12.5], [wide, wide], frame), [undefined, undefined]);
});

test('the width a name needs is counted from its letters, a Hangul letter wider than a digit', () => {
  assert.ok(nameWidth('해례커피 390m') > nameWidth('해례 390m'));
  assert.ok(nameWidth('가') > nameWidth('1'));
  assert.equal(nameWidth('브루잉 세레모니 210m'), nameWidth('브루잉 세레모니 210m'));
});
