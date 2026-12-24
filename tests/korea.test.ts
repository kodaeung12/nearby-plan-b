import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import catalog from '../data/areas.json';
import {
  areaCode,
  areaVenues,
  cafePath,
  dataset,
  describe,
  distance,
  fromUrl,
  lostStart,
  isLocal,
  isOrigin,
  isPick,
  meetPath,
  nextPair,
  options,
  originPath,
  origins,
  picks,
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

import study from '../src/splitStudy.json';
import { readRoute, scoutPath, unseenSplit } from '../src/scout';
import { splitFacts } from '../src/split';

const base = new URL('https://example.com/nearby-plan-b/');
const areas = catalog.areas;

before(() => {
  for (const { code } of areas) {
    const file = new URL(`../public/korea/${code}.json`, import.meta.url);
    registerArea(code, JSON.parse(readFileSync(file, 'utf8')));
  }
});

function lost(url: URL) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { configurable: true, value: url });
  try {
    return lostStart(base.pathname);
  } finally {
    if (prior) Object.defineProperty(globalThis, 'location', prior);
    else Reflect.deleteProperty(globalThis, 'location');
  }
}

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

test('기본 동선은 가까운 두 곳을 연결하고 공유 링크로 진행 단계를 복원한다', () => {
  for (const { code, start } of areas) {
    const plan = planFor(start);
    const [first, second] = plan.pair;
    assert.ok(isPick(first) && isPick(second), start);
    assert.equal(new Set([start, first, second]).size, 3, start);
    for (const id of plan.pair.filter((id) => areaCode(id) !== code)) {
      assert.ok(place(id).active && distance(start, id) <= 1400);
    }
    assert.equal(new Set([start, first, second].map((id) => place(id).fullAddr)).size, 3, start);

    const firstLeg = distance(start, first);
    const secondLeg = distance(first, second);
    assert.ok(firstLeg > 0 && secondLeg > 0, start);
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

test('단독 반복, 다른 AI 언급, 일반 카페 순으로 가까운 대안을 고른다', () => {
  const repeated = planFor('51150-d1b6a1f0e6');
  assert.deepEqual(repeated.pair, ['51150-03b1239ebd', '51150-c451cd7d6c']);
  assert.ok(repeated.pair.every((id) => place(id).qualified));
  assert.ok(distance(repeated.start, repeated.pair[0]) > distance(repeated.start, '51150-bcac49b5be'));

  const mentioned = planFor('12330-d0cd45757e');
  const [first, second] = mentioned.pair.map(place);
  assert.ok(first.active && !first.qualified);
  assert.equal(second.active, 0);
  assert.equal(second.id, '12330-a47f947148');
  assert.ok(distance(first.id, second.id) < 20);

  const ordinary = planFor('51820-725282ad87');
  assert.ok(ordinary.pair.every((id) => place(id).active === 0));
  assert.ok(distance(ordinary.start, ordinary.pair[0]) <= distance(ordinary.start, ordinary.pair[1]));
});

test('강릉 세이렌의별다방에서 출발하면 쎄라비와 가까운 카페프랑을 추천한다', () => {
  const start = '51150-0c9b98c573';
  const first = '51150-637dd98624';
  const second = '51150-54d090943b';
  const previous = '51150-b3c3bf7600';
  assert.deepEqual(planFor(start).pair, [first, second]);
  assert.ok(distance(start, first) <= 1400 && distance(start, second) <= 1400);
  assert.equal(Math.round(distance(first, second)), 241);
  assert.equal(Math.round(distance(first, previous)), 2428);
  assert.deepEqual(nextPair({ ...planFor(start), step: 1 }), {
    start,
    pair: [first, previous],
    step: 0,
  });
  const query = new URLSearchParams({ pair: [first, previous].join(), step: '2' });
  assert.deepEqual(readPlan(start, query.toString()), { start, pair: [first, previous], step: 2 });
});

test('업소명없음은 등록 자료에 남고 티키타카는 정상 출발지로 복원된다', () => {
  const placeholders = areas.flatMap(({ code }) =>
    areaVenues(code).filter((id) => place(id).name === '업소명없음'),
  );
  assert.equal(placeholders.length, 90);
  for (const id of placeholders) {
    const code = areaCode(id);
    assert.equal(isOrigin(id), false);
    assert.equal(isPick(id), false);
    assert.deepEqual(options(id), []);
    assert.equal(
      readStart(new URL(originPath(id), base)),
      areas.find((area) => area.code === code)!.start,
    );
  }

  const tikitaka = '51130-9e15e92aa5';
  assert.equal(place(tikitaka).name, '티키타카');
  assert.equal(readStart(new URL(originPath(tikitaka), base)), tikitaka);
  assert.ok(options('51130-0dd691056e').some((pair) => pair.includes(tikitaka)));
  assert.ok(planFor(tikitaka).pair.every((id) => place(id).name !== '업소명없음'));
  const start = '51130-0ac69b5d49';
  const first = '51130-d27544e01f',
    second = '51130-34b462d4d8';
  assert.equal(place(second).name, '업소명없음');
  assert.ok(options(start).every((pair) => !pair.includes(second)));
  for (const pair of [
    [first, second],
    [second, first],
  ]) {
    const query = new URLSearchParams({ pair: pair.join(), step: '2' });
    assert.deepEqual(readPlan(start, query.toString()), planFor(start));
  }
});

test('전국 추천 순서가 바뀌어도 기존 공유 링크의 동선과 진행 단계를 복원한다', () => {
  const start = '51150-d1b6a1f0e6';
  const previous = ['51150-bcac49b5be', '51150-03b1239ebd'];
  const url = new URL(originPath(start), base);
  url.searchParams.set('pair', previous.join());
  url.searchParams.set('step', '1');
  const plan = readPlan(readStart(url), url.search);
  assert.deepEqual(plan, { start, pair: previous, step: 1 });
  assert.equal(describe(plan).current, previous[0]);
});

test('성동구의 전국 자료 출발지에서 수동 확인한 성수 추천을 공유할 수 있다', () => {
  const start = '11200-2ec026aab1';
  const plan = planFor(start);
  assert.deepEqual(plan.pair, ['haerye', 'thousand']);
  assert.ok(plan.pair.every((id) => isPick(id) && distance(start, id) <= 1400));
  const url = new URL(planUrl(base.href, plan));
  assert.equal(readStart(url), start);
  assert.deepEqual(readPlan(start, url.search), plan);
  url.searchParams.set('pair', 'haerye,brewing');
  url.searchParams.set('step', '1');
  assert.deepEqual(readPlan(start, url.search), { start, pair: ['haerye', 'brewing'], step: 1 });
});

test('성수 수동 추천 다섯 곳도 지역 출발지와 공유 링크로 복원된다', () => {
  for (const start of picks) {
    const plan = planFor(start);
    assert.ok(isOrigin(start) && isPick(start));
    assert.ok(plan.pair.every((id) => id !== start && distance(start, id) >= 15));
    const url = new URL(planUrl(base.href, plan));
    assert.equal(url.pathname, base.pathname + 'area/11200/');
    assert.equal(url.searchParams.get('from'), start);
    assert.equal(readStart(url), start);
    assert.deepEqual(readPlan(start, url.search), plan);

    url.pathname = base.pathname + 'area/11140/';
    assert.notEqual(readStart(url), start);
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

test('카페 쪽 주소는 그 카페를 출발지로 읽고 없는 카페면 기본값으로 돌아간다', () => {
  const start = planFor(areas.find(({ code }) => code === '26350')!.start).pair[0];
  assert.equal(cafePath(start), `cafe/${start}/`);
  assert.equal(readStart(new URL(cafePath(start), base)), start);
  assert.equal(lost(new URL(cafePath(start), base)), false);
  for (const id of ['26350-zzzzzzzzzz', '99999-0123456789', 'daelim', '__proto__'])
    assert.equal(readStart(new URL(cafePath(id), base)), 'daelim', id);
});

test('링크의 출발 카페를 찾지 못해 기본 출발지로 열었는지 알려 준다', () => {
  const local = areas.find(({ code }) => code === '11680')!;
  const other = areas.find(({ code }) => code === '50110')!;
  const known = planFor(local.start).pair[0];
  const at = (from?: string) => {
    const url = new URL(`area/${local.code}/`, base);
    if (from !== undefined) url.searchParams.set('from', from);
    return url;
  };
  // 없는 ID, 다른 지역의 카페, 형식이 틀린 값은 기본 출발지로 열리고 그 사실을 알린다.
  for (const from of [local.code + '-zzzzzzzz', local.code + '-zzzzzzzzzz', other.start, '__proto__']) {
    assert.equal(readStart(at(from)), local.start, from);
    assert.equal(lost(at(from)), true, from);
  }
  // 맞는 출발지, from이 없는 주소, 지역 기본 출발지를 적은 주소에는 안내가 없다.
  assert.equal(lost(at(known)), false);
  assert.equal(lost(at()), false);
  assert.equal(lost(at(local.start)), false);
  assert.equal(lost(new URL('seongsu/daelim/?from=nothing', base)), false);
  const picked = new URL('area/11200/', base);
  picked.searchParams.set('from', 'haerye');
  assert.equal(lost(picked), false);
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

test('언급한 AI의 답에 없던 두 곳이 나오는 출발지는 집계한 수와 같고 나눠 찾기 링크로 열린다', () => {
  const starts = [
    ...new Set([...origins, ...picks, ...areas.flatMap(({ code }) => areaVenues(code))]),
  ].filter((id) => isOrigin(id) && place(id).active > 0);
  const found = starts.filter((id) => unseenSplit(id));
  assert.equal(study.week, dataset.week);
  assert.equal(found.length, study.splitOutside);
  // Starts that only one of the six services named in the four weeks.
  assert.equal(starts.filter((id) => place(id).active === 1).length, study.soloStarts);
  assert.equal(study.soloStarts, 1536);
  for (const start of found.filter((_, index) => index % 40 === 0)) {
    const plan = unseenSplit(start)!;
    assert.equal(plan.scout, 1);
    assert.equal(splitFacts(start, plan.pair).outside, true);
    assert.deepEqual(readRoute(start, new URL(scoutPath(plan), base).search), plan);
  }
  const plain = areaVenues('11680').find((id) => isOrigin(id) && !place(id).active)!;
  assert.equal(unseenSplit(plain), null);
  assert.equal(unseenSplit('unknown'), null);
});
