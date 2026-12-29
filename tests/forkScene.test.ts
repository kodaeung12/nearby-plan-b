import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { forkScene, ifFull, sceneBox, sceneRects } from '../src/forkScene';
import { mercator, screenPoint } from '../src/mapProjection';
import { cafesAround, distance, origins, place, registerArea } from '../src/places';
import { splitPlan } from '../src/scout';

const trio = (start: string) => {
  const plan = splitPlan(start)!;
  return [plan.start, ...plan.pair].map(place);
};
const overlap = (a: number[], b: number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

test('the home scene puts the start and both cafes inside the frame, north up', () => {
  const [start, mine, friend] = trio('daelim');
  const scene = forkScene(start, [mine, friend]);
  for (const [x, y] of scene.at) {
    assert.ok(x > 0 && x < sceneBox.w && y > 0 && y < sceneBox.h, `${x},${y}`);
  }
  // Both cafes of the Daelim Changgo example lie north-west of it.
  for (const [i, stop] of [mine, friend].entries()) {
    assert.equal(scene.at[i + 1][0] < scene.at[0][0], stop.lon < start.lon);
    assert.equal(scene.at[i + 1][1] < scene.at[0][1], stop.lat > start.lat);
  }
});

test('the two straight lines keep the proportion of the two distances', () => {
  const [start, mine, friend] = trio('daelim');
  const { at, perMetre } = forkScene(start, [mine, friend]);
  const drawn = (to: number) => Math.hypot(at[to][0] - at[0][0], at[to][1] - at[0][1]);
  const walked = [distance(start.id, mine.id), distance(start.id, friend.id)];
  assert.ok(Math.abs(drawn(1) / drawn(2) / (walked[0] / walked[1]) - 1) < 0.02);
  assert.ok(Math.abs(drawn(1) / perMetre / walked[0] - 1) < 0.02, `${drawn(1) / perMetre} against ${walked[0]}`);
});

for (const start of origins) {
  test(`the name cards and the start label of ${start} stay whole inside the frame and off each other`, () => {
    const spots = trio(start);
    const scene = forkScene(spots[0], spots.slice(1));
    const rects = sceneRects(scene);
    for (const [l, t, r, b] of rects.labels) {
      assert.ok(l >= 0 && t >= 0 && r <= sceneBox.w && b <= sceneBox.h, [l, t, r, b].join());
    }
    const all = [...rects.labels, ...rects.marks];
    for (let i = 0; i < rects.labels.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        // A label may touch the mark it names.
        if (j === i + rects.labels.length) continue;
        assert.ok(!overlap(all[i], all[j]), `${i} over ${j}: ${all[i]} / ${all[j]}`);
      }
  });
}

test('with the start northmost its label goes above it and the southmost cafe gets its card underneath', () => {
  const start = place('daelim');
  const southWest = { lat: start.lat - 0.0012, lon: start.lon - 0.0022 };
  const southEast = { lat: start.lat - 0.0009, lon: start.lon + 0.0022 };
  const scene = forkScene(start, [southWest, southEast]);
  assert.equal(scene.startBelow, false);
  assert.equal(scene.below[0], true);
  const { labels, marks } = sceneRects(scene);
  for (const [l, t, r, b] of labels) assert.ok(l >= 0 && t >= 0 && r <= sceneBox.w && b <= sceneBox.h, [l, t, r, b].join());
  assert.ok(!overlap(labels[1], labels[2]) && !overlap(labels[0], labels[1]) && !overlap(labels[0], labels[2]));
  assert.ok(!overlap(labels[1], marks[0]) && !overlap(labels[2], marks[0]));
});

test('the street drawing under the scene uses the same projection at any width', () => {
  const spots = trio('daelim');
  const scene = forkScene(spots[0], spots.slice(1));
  for (const width of [328, 343, 600]) {
    const size = { w: width, h: (width * sceneBox.h) / sceneBox.w };
    const camera = scene.camera(width);
    spots.forEach((spot, i) => {
      const [x, y] = screenPoint(mercator(spot), camera, size);
      assert.ok(Math.abs(x - (scene.at[i][0] * width) / sceneBox.w) < 0.5, `x ${x}`);
      assert.ok(Math.abs(y - (scene.at[i][1] * width) / sceneBox.w) < 0.5, `y ${y}`);
    });
  }
});

test('the ground under the whole frame holds every cafe drawn in it and none far outside', () => {
  const spots = trio('daelim');
  const scene = forkScene(spots[0], spots.slice(1));
  const { south, west, north, east } = scene.bounds;
  for (const corner of [
    { lat: north, lon: west, at: [0, 0] },
    { lat: south, lon: east, at: [sceneBox.w, sceneBox.h] },
  ]) {
    const [x, y] = scene.project(corner);
    assert.ok(Math.abs(x - corner.at[0]) < 0.3 && Math.abs(y - corner.at[1]) < 0.3, `${x},${y}`);
  }
  assert.ok(scene.inside(scene.at[0]) && !scene.inside([-1, 10]) && !scene.inside([10, sceneBox.h + 1]));
});

test('a preset Seongsu cafe draws its district only once that list has been asked for', () => {
  // The bundle holds the eight preset cafes without their district's list, so the first HTML cannot have it either.
  registerArea('11200', JSON.parse(readFileSync(new URL('../public/korea/11200.json', import.meta.url), 'utf8')));
  const alone = cafesAround('daelim');
  const withList = cafesAround('daelim', ['11200']);
  assert.ok(withList.length > alone.length);
  assert.ok(alone.every((id) => !id.startsWith('11200-')), 'no cafe of the own district before its list is asked for');
});

test('출발 카페 이름표는 만석을 가정으로 말하고 받침에 맞는 조사를 쓴다', () => {
  assert.equal(ifFull('대림창고').join(' '), '대림창고가 만석이라면');
  assert.equal(ifFull('어니언 성수').join(' '), '어니언 성수가 만석이라면');
  assert.equal(ifFull('센터커피 서울숲점').join(' '), '센터커피 서울숲점이 만석이라면');
});

test('a name card keeps off both dotted lines when the scene has a place for it that is clear of them', () => {
  const spots = trio('daelim');
  const scene = forkScene(spots[0], spots.slice(1));
  const { labels } = sceneRects(scene);
  const [start, ...stops] = scene.at;
  for (const [i, [l, t, r, b]] of labels.slice(1).entries()) {
    for (const [x, y] of stops) {
      for (let step = 0; step <= 100; step++) {
        const px = start[0] + ((x - start[0]) * step) / 100;
        const py = start[1] + ((y - start[1]) * step) / 100;
        assert.ok(!(px > l && px < r && py > t && py < b), `card ${i} lies on a line at ${px},${py}`);
      }
    }
  }
  // The friend's card sits over its cafe and leans west, away from the line that leaves the cafe eastward.
  assert.deepEqual(scene.lean, [0, -1]);
});
