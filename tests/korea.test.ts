import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import catalog from '../data/areas.json';
import {
  areaCode,
  areaVenues,
  dataset,
  describe,
  distance,
  fromUrl,
  isLocal,
  isOrigin,
  isPick,
  meetPath,
  originPath,
  place,
  planFor,
  planUrl,
  questionLink,
  readPlan,
  registerArea,
  registerSource,
  shareText,
  sourceUrl,
  tokenCode,
  validCode,
} from '../src/places';

const base = new URL('https://example.com/nearby-plan-b/');
const areas = catalog.areas;

before(() => {
  for (const { code } of areas) {
    const file = new URL(`../public/korea/${code}.json`, import.meta.url);
    registerArea(code, JSON.parse(readFileSync(file, 'utf8')));
  }
});

function readStart(url: URL) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { configurable: true, value: url });
  try {
    return fromUrl(base.pathname);
  } finally {
    if (prior) Object.defineProperty(globalThis, 'location', prior);
    else Reflect.deleteProperty(globalThis, 'location');
  }
}

test('전국 시군구 256개 자료에는 해당 지역의 카페, 행정구역, 좌표가 등록되어 있다', () => {
  assert.equal(areas.length, 256);
  assert.equal(new Set(areas.map(({ code }) => code)).size, areas.length);
  assert.equal(new Set(areas.map(({ city }) => city)).size, 17);
  assert.equal(catalog.week, dataset.week);

  let total = 0;
  for (const { code, label, city, count, start } of areas) {
    assert.match(code, /^\d{5}$/);
    assert.ok(validCode(code) && label.startsWith(city));
    assert.ok(Number.isInteger(count) && count >= 3, label);
    assert.ok(isOrigin(start));
    assert.equal(areaCode(start), code);
    const ids = areaVenues(code);
    assert.equal(ids.length, count, label);
    assert.equal(new Set(ids).size, count, label);
    total += count;

    // Check examples across each shard and the advertised starting cafe.
    const sample = new Set([start, ids[0], ids[Math.floor(count / 2)], ids.at(-1)!]);
    for (const id of sample) {
      const cafe = place(id);
      assert.equal(cafe.id, id);
      assert.ok(cafe.name.trim() && cafe.dong.trim(), id);
      assert.equal(cafe.fullAddr, isLocal(id) ? `서울 성동구 ${cafe.addr}` : cafe.addr);
      assert.ok(cafe.fullAddr.startsWith(label + ' '), id);
      assert.ok(cafe.lat >= 33 && cafe.lat <= 39, id);
      assert.ok(cafe.lon >= 124 && cafe.lon <= 132, id);
      if (!isLocal(id)) {
        assert.equal(cafe.areaLabel, label);
        assert.equal(tokenCode(id), code);
      }
    }
  }
  assert.ok(total > 117_000, `전국 카페 수: ${total}`);
});

test('기본 동선은 지역 안에서 두 곳을 연결하고 공유 링크로 진행 단계를 복원한다', () => {
  for (const { code, start } of areas) {
    const plan = planFor(start);
    const [first, second] = plan.pair;
    assert.ok(isPick(first) && isPick(second), start);
    assert.equal(new Set([start, first, second]).size, 3, start);
    assert.equal(areaCode(first), code);
    assert.equal(areaCode(second), code);
    assert.equal(new Set([start, first, second].map((id) => place(id).fullAddr)).size, 3, start);

    const firstLeg = distance(start, first);
    const secondLeg = distance(first, second);
    assert.ok(firstLeg > 0 && secondLeg > 0, start);
    assert.ok(firstLeg <= distance(start, second), start);
    assert.equal(describe(plan).total, firstLeg + secondLeg);

    for (const step of [0, 1, 2]) {
      const progressed = { ...plan, step };
      const url = new URL(planUrl(base.href, progressed));
      assert.equal(
        url.pathname,
        base.pathname + (isLocal(start) ? `seongsu/${start}/` : `area/${code}/`),
      );
      assert.equal(url.searchParams.get('step'), step ? String(step) : null);
      const restoredStart = readStart(url);
      assert.equal(restoredStart, start);
      const restored = readPlan(restoredStart, url.search);
      assert.deepEqual(restored, progressed);
      assert.deepEqual(describe(restored).left, plan.pair.slice(step));
    }

    const meeting = new URL(meetPath(first), base);
    assert.equal(meeting.pathname, base.pathname + (isLocal(first) ? `meet/${first}/` : 'meet/'));
    assert.equal(meeting.searchParams.get('id'), isLocal(first) ? null : first);
    const message = shareText(first, meeting.href);
    assert.equal(message.split('\n')[1], place(first).fullAddr);
    assert.ok(message.includes(sourceUrl(first)));
    assert.ok(message.endsWith(meeting.href));
  }
});

test('같은 지역의 출발지 링크를 복원하고 타지역과 잘못된 입력은 기본값으로 되돌린다', () => {
  const local = areas.find(({ code }) => code === '51150')!;
  const other = areas.find(({ code }) => code === '50110')!;
  const initial = planFor(local.start);
  const sameArea = initial.pair[0];
  const own = new URL(originPath(sameArea), base);
  assert.equal(own.pathname, base.pathname + `area/${local.code}/`);
  assert.equal(own.searchParams.get('from'), sameArea);
  assert.equal(readStart(own), sameArea);
  assert.equal(isOrigin(other.start), true);
  for (const from of [other.start, local.code + '-zzzzzzzzzz', '__proto__', 'daelim']) {
    const forged = new URL(`area/${local.code}/`, base);
    forged.searchParams.set('from', from);
    assert.equal(readStart(forged), initial.start);
  }
  for (const pair of [
    [initial.pair[0], other.start],
    [other.start, other.start],
    [initial.start, initial.pair[1]],
  ]) {
    const forged = new URLSearchParams({ pair: pair.join(','), step: '2' });
    assert.deepEqual(readPlan(local.start, forged.toString()), initial);
  }
  assert.equal(readStart(new URL('area/99999/', base)), 'daelim');
});

test('AI 주별 근거는 집계와 일치하며 공공데이터에만 있는 카페에는 AI 근거가 없다', () => {
  assert.equal(Object.keys(catalog.questions).length, 75);
  assert.equal(new URL(registerSource).hostname, 'www.data.go.kr');
  const questions = new Map(Object.entries(catalog.questions));
  let unmentioned = 0;
  let totalMentioned = 0;

  for (const area of areas) {
    let mentioned = 0;
    let strict = 0;
    for (const id of areaVenues(area.code)) {
      const cafe = place(id);
      const { counts, extra, weekly } = cafe.item;
      if (!counts.length) {
        assert.equal(cafe.active, 0);
        assert.equal(cafe.count, 0);
        assert.equal(cafe.qualified, false);
        assert.equal(cafe.model, '');
        assert.equal(cafe.slug, '');
        assert.deepEqual(weekly, []);
        unmentioned++;
        continue;
      }

      mentioned++;
      assert.equal(counts.length, dataset.models.length, id);
      assert.equal(weekly.length, dataset.weeks.length, id);
      assert.ok(
        weekly.every(
          (week) => week.length === counts.length && week.every((mark) => mark === 0 || mark === 1),
        ),
        id,
      );
      assert.deepEqual(
        counts,
        counts.map((_, i) => weekly.reduce((sum, week) => sum + week[i], 0)),
      );
      const active = counts.filter(Boolean).length;
      const highest = Math.max(...counts);
      const qualified = active === 1 && highest >= 2 && extra === 0;
      assert.ok(active > 0, id);
      assert.equal(cafe.active, active);
      assert.equal(cafe.count, highest);
      assert.equal(cafe.model, dataset.models[counts.indexOf(highest)]);
      assert.equal(cafe.qualified, qualified);
      if (qualified) strict++;

      const slug = cafe.slug.replace(/^places-cafes--/, '');
      assert.ok(questions.has(slug), id);
      assert.equal(cafe.question, questions.get(slug));
      assert.equal(new URL(questionLink(cafe)).pathname, `/ko-kr/q/${cafe.slug}`);
      assert.equal(new URL(sourceUrl(id)).hostname, 'map.naver.com');
      assert.equal(
        decodeURIComponent(new URL(sourceUrl(id)).pathname),
        `/p/search/${cafe.name} ${cafe.fullAddr}`,
      );
    }
    assert.equal(mentioned, area.ai, area.code);
    assert.equal(strict, area.strict, area.code);
    totalMentioned += mentioned;
  }
  assert.ok(totalMentioned > 0 && unmentioned > totalMentioned);
});
