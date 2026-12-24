import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { hasCafeName, stallWords } from '../src/cafeName';
import { areas, areaVenues, isOrigin, isPick, nearestCafe, options, place, planFor, registerArea } from '../src/places';
import { buildSearchIndex } from '../src/searchIndex';

for (const { code } of areas)
  registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));

const stalls = areas.flatMap(({ code }) => areaVenues(code)).filter((id) =>
  stallWords.some((word) => place(id).name.includes(word)),
);

test('가판대, 포장마차, 푸드트럭, 커피트럭, 자판기 상호는 약속을 옮길 곳으로 치지 않는다', () => {
  assert.deepEqual(stallWords, ['가판대', '포장마차', '푸드트럭', '커피트럭', '자판기']);
  for (const name of ['도동항노점가판대제9호점', '행구포장마차', '어디야푸드트럭', '리커피트럭', '마이커피자판기'])
    assert.equal(hasCafeName(name), false, name);
  // A branch name that only happens to end in the same syllables stays.
  for (const name of ['투썸플레이스인덕원대륭 테크노점', '스트럭트서울', '투썸플레이스갈매점', '역마차카페', '코너트럭'])
    assert.equal(hasCafeName(name), true, name);
});

test('전국 자료의 가판대류 상호 23곳은 자료에 남고 출발지와 후보에서는 빠진다', () => {
  assert.equal(stalls.length, 23);
  for (const id of stalls) {
    assert.equal(place(id).active, 0, place(id).name);
    assert.equal(isOrigin(id), false);
    assert.equal(isPick(id), false);
    assert.deepEqual(options(id), []);
  }
  for (const { code, start } of areas) assert.ok(!stalls.includes(start), code);
  // Every start in the districts that hold a stall, with all of its combinations.
  const offered = new Set<string>();
  for (const code of new Set(stalls.map((id) => id.slice(0, 5))))
    for (const id of areaVenues(code)) for (const pair of options(id)) pair.forEach((x) => offered.add(x));
  for (const id of stalls) assert.ok(!offered.has(id), place(id).name);
});

test('울릉군 기본 출발지의 플랜 B와 가장 가까운 곳은 가판대가 아니다', () => {
  const { start } = areas.find(({ code }) => code === '47940')!;
  const names = [...planFor(start).pair, nearestCafe(start)!.id].map((id) => place(id).name);
  assert.ok(names.every((name) => !name.includes('가판대')), names.join());
});

test('가판대류 상호는 검색 색인에 넣지 않는다', async () => {
  const area = areas.find(({ code }) => code === '47940')!;
  const rows: [string, string, string][] = [['a', '도동항노점가판대제9호점', '도동리'], ['b', '카페울라', '북면']];
  const index = await buildSearchIndex({ '47940': rows }, [area]);
  assert.deepEqual(index[0].rows.map((row) => row.name), ['카페울라']);
});
