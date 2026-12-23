import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initial,
  all,
  cafes,
  qualified,
  closest,
  compromise,
  routes,
  scenario,
  meters,
  week,
  weeks,
} from '../src/together/engine';
const group = initial.map((id) => all.find((v) => v.id === id)!);
test('every group candidate has at least two separate weeks from one AI in the local snapshot', () => {
  assert.ok(qualified.length);
  assert.equal(weeks.at(-1), week);
  assert.equal(all.length, new Set(all.map((v) => v.id)).size);
  for (const q of qualified) {
    assert.equal(q.weeks?.length, 4);
    assert.equal(q.counts?.filter(Boolean).length, 1);
    assert.equal(q.extra, 0);
    assert.ok(q.weeks!.filter((a) => a.some(Boolean)).length >= 2);
    for (let i = 0; i < 6; i++) assert.equal(q.weeks!.filter((a) => a[i] > 0).length, q.counts![i]);
  }
});
test('group order, cap, blocked destinations and tradeoff', () => {
  const rs = routes(group).filter((r) => r.dist[0] <= 600);
  const top = rs[0],
    near = closest(rs),
    alt = compromise(rs, top);
  assert.ok(top.worst <= near.worst);
  assert.ok(routes(group, [top.stop.id]).every((q) => q.stop.id !== top.stop.id));
  assert.ok(routes([top.stop, ...group]).every((q) => q.stop.id !== top.stop.id));
  assert.equal(meters(top.stop, top.stop), 0);
  if (week === '2026-12-20') {
    assert.deepEqual(
      [rs.length, top.stop.name, top.dist, near.stop.name, near.worst],
      [6, '라에비뉴', [581, 280, 588], '파벤', 994],
    );
    assert.equal(alt.stop.name, '차백도 성수점');
    assert.equal(alt.total, 1271);
    assert.equal(alt.worst - top.worst, 9);
    assert.equal(top.dist[0] - alt.dist[0], 168);
    assert.equal(Math.min(...rs.map((r) => r.total)), 1184);
  }
});
test('reproduce the two fixed station comparison for every cafe', () => {
  const { compared, shorter, lessSum } = scenario();
  assert.ok(shorter <= compared && lessSum <= compared && compared <= cafes.length);
  if (week === '2026-12-20')
    assert.deepEqual(
      [cafes.length, qualified.length, compared, shorter, lessSum],
      [389, 12, 338, 279, 154],
    );
});
test('use the same distance rules for both GenRank sets', async () => {
  const { shared, select } = await import('../src/together/engine');
  assert.ok(
    shared.every(
      (q) =>
        q.counts!.filter(Boolean).length >= 2 &&
        q.weeks!.filter((row) => row.some(Boolean)).length >= 2 &&
        !qualified.includes(q),
    ),
  );
  const list = routes(group, [], shared).filter((r) => r.dist[0] <= 600);
  assert.equal(select([], 0), undefined);
  if (week === '2026-12-20') {
    assert.equal(select(list, 0)?.stop.name, '삼옥');
    assert.equal(select(list, 0)?.worst, 646);
    assert.equal(select(list, 2)?.stop.name, '어니언 성수');
    const { both, soloWins, sharedWins, onlySolo, onlyShared } = scenario();
    assert.deepEqual([both, soloWins, sharedWins, onlySolo, onlyShared], [223, 210, 13, 147, 7]);
  }
});
