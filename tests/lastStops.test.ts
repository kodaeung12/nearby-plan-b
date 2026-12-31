import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { districtsIn, miniMap, spanToHold } from '../src/dotMap';
import {
  afterBoth, areaByCode, areaCode, areaVenues, areas, distance, isOrigin, lastGround, origins, place, planFor,
  registerArea, unvisited, type Plan,
} from '../src/places';

for (const { code } of areas)
  registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));
const everyCafe = areas.flatMap(({ code }) => areaVenues(code)).filter(isOrigin);
const cell = ({ lat, lon }: { lat: number; lon: number }) => [Math.floor(lat * 10), Math.floor(lon * 10)];
const grid = new Map<string, string[]>();
for (const id of everyCafe) {
  const key = cell(place(id)).join();
  const ids = grid.get(key);
  if (ids) ids.push(id);
  else grid.set(key, [id]);
}
// Every cafe in the country within about 9 km of this one.
const aroundCell = (id: string) => {
  const [y, x] = cell(place(id));
  return [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => grid.get([y + i, x + j].join()) || []));
};
const starts = areas.map(({ start }) => start);
// The districts the screen asks for, as useLastStops in src/DotMaps.tsx does.
const asked = (plan: Plan) => {
  const ground = lastGround(plan);
  return ground ? districtsIn(ground, areaCode(plan.start)) : [];
};
// Counted over every registered cafe in the country, without the choice under test: nearest to C first,
// and without the start, B and C.
const nearestToLast = (plan: Plan, within: number) => {
  const last = plan.pair[1];
  const [start, first, c] = [plan.start, ...plan.pair].map(place);
  return aroundCell(last)
    .map((id) => ({ id, d: distance(last, id), v: place(id) }))
    .filter(({ d }) => d <= within)
    .sort((a, b) => a.d - b.d)
    .filter(({ v }) => [start, first, c].every((s) => s.id !== v.id && s.name !== v.name))
    // Another cafe in B's building still counts. One in the start's or C's is no different place to meet.
    .filter(({ id, v }) => [start, c].every((s) => s.fullAddr !== v.fullAddr && distance(s.id, id) >= 15));
};
const abroad = (plan: Plan) => (id: string) => areaCode(id) !== areaCode(plan.start);

test('강남구에서 B와 C가 모두 만석이면 옆 서초구의 더 가까운 카페가 먼저 나온다', () => {
  const plan = planFor(areaByCode.get('11680')!.start);
  assert.equal(place(plan.pair[1]).name, '흐르르');
  assert.equal(place(unvisited(plan)[0]).name, '소르비');
  assert.ok(asked(plan).includes('11650'));
  const list = afterBoth(plan, asked(plan));
  assert.deepEqual(list.slice(0, 3).map((id) => place(id).name), ['카페스테이', '티티까페', '지유명차 신사점']);
  assert.deepEqual(list.slice(0, 3).map((id) => Math.round(distance(plan.pair[1], id))), [281, 332, 466]);
});

test('기본 출발지 256곳에서 C에 가장 가까운 세 곳이 시군구 경계와 상관없이 들어간다', () => {
  let before = 0, after = 0;
  for (const start of starts) {
    const plan = planFor(start);
    const [, last] = plan.pair;
    const old = unvisited(plan);
    const label = place(start).areaLabel + ' ' + place(start).name;
    const nearest = nearestToLast(plan, Math.max(5000, ...old.map((id) => distance(last, id))));
    const missed = (list: string[], farthest: string) => {
      const limit = distance(last, farthest);
      return nearest.some(({ id, d }) => d < limit && abroad(plan)(id) && !list.includes(id));
    };
    if (abroad(plan)(last) || missed(old, old.at(-1)!)) before++;
    const list = afterBoth(plan, asked(plan));
    // A cafe kept for its AI record may stand farther off. The ones picked by distance leave no nearer one out.
    const byDistance = list.filter((id) => !old.includes(id) || !place(id).active);
    if (byDistance.length && missed(list, byDistance.at(-1)!)) after++;
    if (start === 'daelim') {
      assert.deepEqual(list, old);
      continue;
    }
    assert.deepEqual(list.slice(0, 3), nearest.slice(0, 3).map(({ id }) => id), label);
    assert.equal(list.length, Math.max(3, old.length), label);
    assert.equal(new Set([...list, start, ...plan.pair]).size, list.length + 3, label);
    assert.deepEqual(list, [...list].sort((a, b) => distance(last, a) - distance(last, b)), label);
  }
  assert.deepEqual({ before, after }, { before: 48, after: 0 });
});

test('AI가 말한 후보는 가까운 세 곳 다음의 자리에 남고, 직접 대조한 성수 출발지는 그대로다', () => {
  for (const start of starts.filter((id) => id !== 'daelim')) {
    const plan = planFor(start);
    const said = unvisited(plan).filter((id) => place(id).active);
    const list = afterBoth(plan, asked(plan));
    const kept = list.filter((id) => said.includes(id)).length;
    assert.ok(kept >= Math.min(said.length, list.length - 3), place(start).name);
  }
  for (const start of origins) {
    const plan = planFor(start);
    assert.equal(lastGround(plan), undefined);
    assert.deepEqual(afterBoth(plan, []), unvisited(plan));
  }
});

test('3단계 점 지도는 C에서 가까운 세 곳을 담을 만큼만, 위아래 600m까지만 넓어진다', () => {
  const box = { w: 300, h: 76, pad: 14, span: 250 };
  const reach = 600;
  for (const start of starts) {
    const plan = planFor(start);
    const c = place(plan.pair[1]);
    const near = afterBoth(plan, asked(plan)).slice(0, 3).map(place);
    const span = spanToHold(c, near, box, reach);
    const map = miniMap([c], { ...box, span });
    assert.ok(span >= box.span && box.h / 2 / map.perMetre <= reach + 1, c.name);
    // Only a cafe the widest frame cannot hold with its whole dot may be left out.
    const widest = miniMap([c], { ...box, span: (reach * 48) / 38 });
    for (const v of near) {
      const [x, y] = widest.project(v);
      if (Math.abs(x - 150) < 144 && Math.abs(y - 38) < 32) assert.ok(map.inside(map.project(v)), c.name + ' ' + v.name);
    }
  }
  const gangnam = planFor(areaByCode.get('11680')!.start);
  const c = place(gangnam.pair[1]);
  const near = afterBoth(gangnam, asked(gangnam)).slice(0, 3).map(place);
  const map = miniMap([c], { ...box, span: spanToHold(c, near, box, reach) });
  assert.ok(near.every((v) => map.inside(map.project(v))));
  // Cafes already inside leave the drawing as it was.
  assert.equal(spanToHold(c, [c], box, reach), box.span);
});
