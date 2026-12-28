import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  areaMap, areaVenues, dataset, describe, distance, genrank, isKey, isOrigin, isPick, metres, nextPair,
  options, origins, picks, place, planFor, planUrl, readPlan, registerArea, routeTotal, shareText,
  sourceUrl, span, farLegs, nearLimit, areaByCode, nearestCafe, lastStart, readLastStart, weekChange, sinceChange, changeText, weekNews, isStale, staleAfterDays, lonelyLimit, lonelyStart, answerSpread, type Plan,
} from '../src/places';
import { splitFacts, splitOptions } from '../src/split';
import { assignments, invite, joinHere, readRoute, routeUrl, splitPlan } from '../src/scout';

test('분담 초대는 두 역할을 뒤집고 합류 요청은 발신자의 약속 장소만 가리킨다', () => {
  const base = 'https://example.org/nearby-plan-b/';
  for (const start of origins) {
    for (const role of [1, 2] as const) {
      const plan = splitPlan(start, role)!;
      const mine = assignments(plan);
      const url = new URL(routeUrl(base, plan));
      assert.deepEqual(readRoute(start, url.search), plan);
      const received = readRoute(start, new URL(invite(base, plan).url).search);
      assert.equal(assignments(received).mine.id, mine.friend.id);
      assert.equal(invite(base, received).url, url.href);
      assert.equal(joinHere(base, plan).url, base + 'meet/' + mine.mine.id + '/');
    }
  }
});

test('10m 단위로 올림해 1km가 되는 거리는 km로 적는다', () => {
  assert.deepEqual(
    [4, 994, 995, 999.9, 1000, 1049].map(metres),
    ['10m', '990m', '1.0km', '1.0km', '1.0km', '1.0km'],
  );
});

test('잘못된 역할, 다른 지역과 중복 매장, 진행 단계가 섞인 링크는 분담으로 해석하지 않는다', () => {
  for (const query of ['pair=brewing,haerye&split=3','pair=haerye,haerye&split=1',
    'pair=51720-83e2bc253d,haerye&split=2','pair=brewing,haerye&step=2&split=1']) {
    const parsed = readRoute('daelim', '?' + query);
    assert.equal(parsed.scout, undefined);
    assert.ok(options('daelim').some(pair => pair.join() === parsed.pair.join()));
  }
});

test('게시 장소와 출처 링크는 검증된 엔티티, 좌표, 주소를 사용한다', () => {
  const ids = new Set<string>();
  for (const key of [...origins, ...picks]) {
    const venue = place(key);
    assert.equal(venue.id, key);
    assert.equal(venue.item.id, venue.entity);
    assert.equal(ids.has(venue.entity), false);
    ids.add(venue.entity);
    assert.ok(venue.addr && venue.name && venue.feature);
    assert.ok(venue.lat > 37.53 && venue.lat < 37.56);
    assert.ok(venue.lon > 127.04 && venue.lon < 127.07);
    assert.equal(new URL(venue.ref).protocol, 'https:');
    assert.equal(new URL(sourceUrl(key)).protocol, 'https:');
    assert.equal(new URL(venue.mapUrl).host, 'map.naver.com');
    assert.match(new URL(venue.mapUrl).pathname, /^\/p\/entry\/place\/\d+$/);
    assert.match(decodeURIComponent(new URL(areaMap(key)).pathname), new RegExp(`${venue.addr} 주변 카페$`));
  }
  assert.ok(genrank.endsWith(`/q/${dataset.slug}`));
  assert.equal(new URL(place('daelim').mapUrl).pathname, '/p/entry/place/37910590');
  assert.equal(new URL(place('haerye').mapUrl).pathname, '/p/entry/place/1870682567');
});

test('장소는 최신 6개 서비스의 단독 반복 또는 공통 언급 기준을 충족한다', () => {
  for (const key of origins) {
    const venue = place(key);
    assert.ok(venue.active >= 4);
    assert.equal(venue.qualified, false);
  }
  for (const key of picks) {
    const venue = place(key);
    assert.equal(venue.qualified, true);
    assert.equal(venue.active, 1);
    assert.equal(venue.item.extra, 0);
    assert.ok(venue.count >= 2 && venue.count <= 4);
    const modelIndex = dataset.models.indexOf(venue.model);
    assert.ok(modelIndex >= 0);
    assert.equal(venue.item.weekly.reduce((sum, row) => sum + row[modelIndex], 0), venue.count);
  }
  assert.equal(place('haerye').model, '네이버 AI탭');
  assert.equal(place('thousand').model, '네이버 AI 브리핑');
});

test('출발지마다 유효한 두 후보를 배치하고 직선 구간의 합을 구한다', () => {
  assert.deepEqual(planFor('daelim').pair, ['haerye', 'thousand']);
  assert.deepEqual(planFor('onion').pair, ['brewing', 'haerye']);
  assert.deepEqual(planFor('brook').pair, ['standard', 'farben']);
  assert.equal(span('daelim', 'haerye'), '390m');
  assert.equal(span('haerye', 'thousand'), '260m');
  assert.equal(distance('daelim', 'daelim'), 0);
  assert.equal(distance('daelim', 'haerye'), distance('haerye', 'daelim'));
  const initial = describe(planFor('daelim'));
  assert.ok(Math.abs(initial.total - 650) < 5);
  assert.ok(Math.abs(initial.reverse - 890) < 5);

  for (const start of origins) {
    const pairs = options(start);
    assert.ok(pairs.length > 0);
    assert.equal(new Set(pairs.map(pair => pair.join())).size, pairs.length);
    for (const [near, far] of pairs) {
      assert.notEqual(near, far);
      assert.ok(place(near).qualified && place(far).qualified);
      assert.ok(distance(start, near) <= distance(start, far));
      assert.ok(distance(start, far) <= 680);
      assert.ok(distance(near, far) <= 800);
      assert.equal(routeTotal(start, [near, far]), distance(start, near) + distance(near, far));
    }
  }
  assert.equal(options('onion').some(pair => pair.includes('thousand')), false);
  assert.deepEqual(options('brook'), [['standard', 'farben']]);
});

test('공유 링크는 하위 경로부터 모든 유효한 후보와 진행 단계까지 왕복한다', () => {
  const base = 'https://example.com/nearby-plan-b/';
  for (const start of origins) {
    for (const pair of options(start)) {
      for (const step of [0, 1, 2]) {
        const plan: Plan = { start, pair, step };
        const url = new URL(planUrl(base, plan));
        assert.equal(url.pathname, `/nearby-plan-b/seongsu/${start}/`);
        assert.equal(url.searchParams.get('pair'), pair.join());
        assert.equal(url.searchParams.get('step'), step ? String(step) : null);
        assert.deepEqual(readPlan(start, url.search), plan);
        const display = describe(plan);
        assert.deepEqual(display.left, pair.slice(step));
        assert.deepEqual(display.spots.map(venue => venue.id), [display.current, ...display.left]);
        assert.equal(display.current, [start, ...pair][step]);
        assert.equal(display.total, routeTotal(display.current, display.left));
        if (step === 2) assert.equal(display.total, 0);
      }
    }
  }
  const url = planUrl(base, planFor('daelim'));
  const venue = place('haerye');
  const message = shareText('haerye', url);
  assert.ok(message.includes(`${venue.name}에서 만날까?`));
  assert.ok(message.includes(`서울 성동구 ${venue.addr}`));
  assert.ok(message.includes(venue.mapUrl));
  assert.ok(message.endsWith(url));
});

test('잘못된 장소와 상태를 거르고 다음 후보에서는 이동 상태를 초기화한다', () => {
  for (const value of [undefined, null, 0, '', 'onion/', '__proto__', ['onion']]) {
    assert.equal(isKey(value), false);
  }
  assert.ok(isOrigin('onion') && !isPick('onion'));
  assert.ok(isPick('haerye') && isOrigin('haerye'));
  const original = planFor('daelim');
  for (const pair of ['', 'x,y', 'thousand,haerye', 'haerye,haerye', 'daelim,haerye', 'haerye,thousand,farben']) {
    assert.deepEqual(readPlan('daelim', `?pair=${encodeURIComponent(pair)}&step=2`), original);
  }
  assert.deepEqual(readPlan('brook', '?pair=haerye,thousand&step=2'), planFor('brook'));
  assert.deepEqual(readPlan('daelim', '?step=NaN'), original);
  assert.deepEqual(readPlan('daelim', '?pair=haerye,thousand&step=3'), original);
  for (const start of origins) {
    const choices = options(start);
    let current = { ...planFor(start), step: 1 };
    for (let index = 1; index <= choices.length; index++) {
      current = nextPair(current);
      assert.deepEqual(current, { start, pair: choices[index % choices.length], step: 0 });
    }
  }
});

test('출발지 지역만 읽어도 행정경계 너머의 AI 추천을 가져온다', () => {
  const register = (code: string) =>
    registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));
  register('11140');
  assert.equal(areaVenues('11170').length, 0);

  const start = '11140-4ab7505823';
  const onlyOriginLoaded = options(start);
  const crossBorder = '11170-21e7c5acf9';
  assert.equal(place(crossBorder).name, '엘카페커피로스터스');
  assert.ok(distance(start, crossBorder) < 240 && place(crossBorder).active);
  assert.ok(onlyOriginLoaded.some((pair) => pair.includes(crossBorder)));
  assert.ok(onlyOriginLoaded[0].every((id) => id.startsWith('11170-') && place(id).qualified));

  register('11170');
  assert.deepEqual(options(start), onlyOriginLoaded);
});

test('둘이 나눠 찾기는 대림창고에서 서로 다른 두 서비스의 후보를 가까운 순으로 배치한다', () => {
  const baseline = options('daelim');
  const split = splitOptions('daelim');
  assert.deepEqual(split[0], ['brewing', 'haerye']);
  assert.deepEqual(options('daelim'), baseline);
  assert.deepEqual(planFor('daelim').pair, ['haerye', 'thousand']);
  const facts = splitFacts('daelim', split[0]);
  assert.ok(facts.distinct && facts.outside);
  assert.deepEqual(facts.sourceModels, ['Claude', 'Gemini', 'ChatGPT', '구글 AI 개요']);
  assert.equal(splitFacts('brook', ['standard', 'farben']).outside, false);

  for (const pair of split) {
    assert.ok(baseline.some((p) => p.every((id) => pair.includes(id))));
    const { legs, reunion, serial, parallel } = splitFacts('daelim', pair);
    const [near, far] = pair;
    assert.deepEqual(legs, [distance('daelim', near), distance('daelim', far)]);
    assert.ok(legs[0] <= legs[1]);
    assert.equal(reunion, distance(near, far));
    assert.equal(serial, routeTotal('daelim', pair));
    assert.equal(parallel, legs[1]);
    const reverse = splitFacts('daelim', [far, near]);
    assert.deepEqual(reverse.legs, [legs[1], legs[0]]);
    assert.equal(reverse.serial, serial);
    assert.equal(reverse.parallel, parallel);
  }
});

test('홍천군에서 AI 언급이 없으면 기존 후보 중 가까운 두 곳을 고른다', () => {
  const code = '51720';
  const rows = JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8'));
  registerArea(code, rows);
  const start = '51720-dc24d08cc9';
  const baseline = options(start);
  const snapshot = baseline.map((pair) => [...pair]);
  const ranked = splitOptions(start);
  const pair = ranked[0];
  assert.deepEqual(pair, ['51720-83e2bc253d', '51720-c444ffa97f']);
  assert.equal(pair.some((id) => place(id).active > 0), false);
  const facts = splitFacts(start, pair);
  assert.deepEqual(facts.sourceModels, []);
  assert.equal(facts.distinct, false);
  assert.equal(facts.outside, false);
  assert.equal(facts.parallel, Math.min(...baseline.map((choice) => splitFacts(start, choice).parallel)));
  assert.notEqual(place(pair[0]).fullAddr, place(pair[1]).fullAddr);
  ranked[0][0] = 'invalid';
  assert.deepEqual(options(start), snapshot);
  assert.deepEqual(splitOptions(start)[0], ['51720-83e2bc253d', '51720-c444ffa97f']);
});

test('둘이 나눠 찾기는 잘못된 ID와 중복 목적지를 거른다', () => {
  for (const start of ['', '__proto__', '11200-0000000000']) {
    assert.deepEqual(splitOptions(start), []);
    assert.throws(() => splitFacts(start, ['brewing', 'haerye']), RangeError);
  }
  for (const pair of [
    ['haerye', 'haerye'],
    ['daelim', 'haerye'],
    ['__proto__', 'haerye'],
    ['brewing'],
    ['brewing', ,],
    [],
  ]) {
    assert.throws(() => splitFacts('daelim', pair as [string, string]), RangeError);
  }
});

test('직선 500m를 넘는 구간이 있으면 근처라고 부르지 않는다', () => {
  assert.equal(nearLimit, 500);
  // 대림창고 → 해례커피 약 390m → 따우전드 약 260m
  const seongsu = planFor('daelim');
  assert.deepEqual(farLegs(seongsu.start, seongsu.pair), []);

  const code = '51130';
  registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));
  const wonju = planFor(areaByCode.get(code)!.start);
  const first = distance(wonju.start, wonju.pair[0]);
  assert.ok(first > 500 && first <= 1400, String(first));
  const far = farLegs(wonju.start, wonju.pair);
  assert.deepEqual(far[0], { from: wonju.start, to: wonju.pair[0], metres: first });
  assert.equal(far.length, distance(...wonju.pair) > 500 ? 2 : 1);
  // 두 번째 카페로 넘어간 뒤에는 남은 구간만 본다.
  assert.deepEqual(
    farLegs(wonju.pair[0], wonju.pair.slice(1)).map(({ from }) => from),
    far.slice(1).map(({ from }) => from),
  );
});

test('가장 가까운 후보도 직선 1km를 넘으면 근처에 다른 카페가 없는 출발지로 본다', () => {
  assert.equal(lonelyLimit, 1000);
  const code = '12730';
  registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));
  // 구례 카페흰구름가는길: 가장 가까운 후보가 직선 약 1.8km
  const remote = '12730-0306079896';
  const nearest = nearestCafe(remote)!;
  assert.equal(metres(nearest.metres), '1.8km');
  assert.deepEqual(lonelyStart(remote), nearest);
  assert.ok(options(remote).flat().every((id) => distance(remote, id) > lonelyLimit));
  // 구례 기본 출발지는 90m 거리에 다른 카페가 있다.
  const { start } = areaByCode.get(code)!;
  assert.ok(nearestCafe(start)!.metres <= lonelyLimit);
  assert.equal(lonelyStart(start), undefined);
  assert.equal(lonelyStart('daelim'), undefined, '지역 자료를 읽기 전에는 말하지 않는다');
  const lonely = areaVenues(code).filter((id) => isOrigin(id) && lonelyStart(id));
  assert.equal(lonely.length, 22);
});

test('직선거리로 가장 가까운 카페는 추천 조합을 바꾸지 않고 따로 알려 준다', () => {
  const code = '36110';
  const zone = areaByCode.get(code)!;
  assert.equal(areaVenues(code).length, 0);
  assert.equal(nearestCafe(zone.start), undefined, '지역 자료를 읽기 전에는 알 수 없다');
  registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));
  const starts = [zone.start, ...areaVenues(code).filter(isOrigin).slice(0, 40)];
  let differs = 0;
  for (const start of starts) {
    const before = options(start).map((pair) => [...pair]);
    const origin = place(start);
    const expected = areaVenues(code)
      .filter((id) => id !== start && isOrigin(id))
      .map((id) => ({ id, metres: distance(start, id) }))
      .filter(({ id, metres }) => metres >= 15 && place(id).fullAddr !== origin.fullAddr && place(id).name !== origin.name)
      .sort((a, b) => a.metres - b.metres)[0];
    const nearest = nearestCafe(start)!;
    assert.ok(nearest.metres <= expected.metres, start);
    if (nearest.id.startsWith(code)) assert.deepEqual(nearest, expected);
    assert.ok(options(start).flat().every((id) => distance(start, id) >= nearest.metres), start);
    assert.deepEqual(options(start), before);
    differs += Number(options(start)[0][0] !== nearest.id);
  }
  assert.ok(differs > 0, '추천 플랜 B와 가장 가까운 곳이 다른 출발지가 있어야 이 줄이 뜻이 있다');
  assert.equal(nearestCafe('unknown'), undefined);
});

test('지난번 출발지는 장소 ID와 이름, 지역만 남기고 좌표나 모르는 값은 버린다', () => {
  const saved = lastStart('daelim');
  assert.deepEqual(saved, {
    id: 'daelim',
    name: '대림창고',
    label: '서울 성수동',
    week: dataset.week,
    now: ['Claude', 'Gemini', 'ChatGPT'],
  });
  assert.deepEqual(readLastStart(JSON.stringify(saved)), saved);
  const national = { id: '51130-0123456789', name: '어느 카페', label: '강원 원주시' };
  assert.deepEqual(readLastStart(JSON.stringify({ ...national, lat: 37.1, lon: 127.9 })), national);
  // What the visitor saw is kept only when it is a week and names from the published table.
  for (const extra of [
    { week: '2026/12/20', now: ['Claude'] },
    { week: '2026-12-20', now: ['Claude', '모르는 AI'] },
    { week: '2026-12-20', now: 'Claude' },
    { week: '2026-12-20' },
  ]) {
    assert.deepEqual(readLastStart(JSON.stringify({ ...national, ...extra })), national, JSON.stringify(extra));
  }
  for (const raw of [
    null,
    '',
    '{',
    'null',
    '[]',
    JSON.stringify({ id: 'unknown', name: 'a', label: 'b' }),
    JSON.stringify({ id: '99999-0123456789', name: 'a', label: 'b' }),
    JSON.stringify({ id: 'daelim', name: '', label: 'b' }),
    JSON.stringify({ id: 'daelim', name: 'a'.repeat(81), label: 'b' }),
    JSON.stringify({ id: 'daelim', name: 1, label: 'b' }),
    JSON.stringify({ id: 'haerye', name: '해례커피', label: '서울 성수동' }),
  ]) {
    assert.equal(readLastStart(raw), undefined, String(raw));
  }
});

test('가장 최근 주의 AI 언급을 한 주 전과 견줘 새로 언급한 곳과 빠진 곳을 가른다', () => {
  // 대림창고 12.13 [Claude, Gemini, ChatGPT] → 12.20 같은 세 곳
  assert.deepEqual(weekChange(place('daelim')), { now: ['Claude', 'Gemini', 'ChatGPT'], gained: [], lost: [] });
  // 어니언 성수는 12.20 주에 구글 AI 개요가 더해졌다
  assert.deepEqual(weekChange(place('onion'))?.gained, ['구글 AI 개요']);
  // 해례커피는 12.13 주까지 네이버 AI탭에 나오다가 12.20 주에는 없다
  assert.deepEqual(weekChange(place('haerye')), { now: [], gained: [], lost: ['네이버 AI탭'] });
  for (const id of [...origins, ...picks]) {
    const change = weekChange(place(id))!;
    const rows = place(id).item.weekly;
    assert.equal(change.now.length, rows[3].filter(Boolean).length, id);
    assert.ok(change.gained.every((model) => change.now.includes(model)), id);
    assert.ok(change.lost.every((model) => !change.now.includes(model)), id);
  }
  const code = '11680';
  registerArea(code, JSON.parse(readFileSync('public/korea/' + code + '.json', 'utf8')));
  const plain = areaVenues(code).map(place).find((v) => !v.active)!;
  assert.equal(weekChange(plain), undefined, 'AI 기록이 없는 곳은 변화를 말하지 않는다');
});

test('주별 변화 문장은 새로 언급, 빠짐, 그대로, 언급 없음을 가려 적는다', () => {
  assert.equal(changeText({ now: ['Claude', 'Gemini'], gained: [], lost: [] }), 'Claude, Gemini 언급 · 한 주 전과 같아요');
  assert.equal(changeText({ now: ['Claude', 'ChatGPT'], gained: ['ChatGPT'], lost: [] }), 'ChatGPT가 새로 언급했어요 · 지금 AI 2곳');
  assert.equal(changeText({ now: ['Claude'], gained: [], lost: ['Gemini'] }), 'Gemini 답에서 빠졌어요 · 지금 AI 1곳');
  assert.equal(
    changeText({ now: ['ChatGPT'], gained: ['ChatGPT'], lost: ['Gemini'] }),
    'ChatGPT가 새로 언급했고 Gemini 답에서 빠졌어요 · 지금 AI 1곳',
  );
  assert.equal(changeText({ now: [], gained: [], lost: ['네이버 AI탭'] }), '네이버 AI탭 답에서 빠졌어요 · 이 주엔 언급이 없어요');
  assert.equal(changeText({ now: [], gained: [], lost: [] }), '이 주엔 언급이 없어요 · 한 주 전과 같아요');
  assert.equal(changeText({ now: ['Claude'], gained: [], lost: [] }, '지난번'), 'Claude 언급 · 지난번과 같아요');
  // 지난번에 본 목록과 지금 목록을 견준다
  assert.deepEqual(sinceChange(['Claude', 'Gemini'], ['Claude', 'ChatGPT']), {
    now: ['Claude', 'ChatGPT'],
    gained: ['ChatGPT'],
    lost: ['Gemini'],
  });
});

test('성수 질문의 가장 최근 주에서 한 주 전에 없던 곳과 빠진 곳을 센다', () => {
  const named = (row: number[]) => row.some(Boolean);
  const [before, latest] = [2, 3].map((week) =>
    dataset.places.filter((item) => named(item.weekly[week])).map((item) => item.id),
  );
  const news = weekNews();
  assert.equal(news.now, latest.length);
  assert.equal(news.fresh, latest.filter((id) => !before.includes(id)).length);
  assert.equal(news.gone, before.filter((id) => !latest.includes(id)).length);
  assert.equal(news.now - news.fresh, before.length - news.gone, '두 주 모두 나온 곳의 수가 같아야 한다');
  // 2026-12-20 게시본
  if (dataset.week === '2026-12-20') assert.deepEqual(news, { now: 37, fresh: 25, gone: 19 });
});

test('마지막 측정 주에서 3주가 넘게 지나면 오래된 자료로 본다', () => {
  const day = 86400000;
  const week = Date.parse('2026-12-20T00:00:00+09:00');
  assert.equal(staleAfterDays, 21);
  assert.equal(isStale(week, '2026-12-20'), false);
  assert.equal(isStale(week + 3 * day, '2026-12-20'), false, '검토해 올린 날');
  assert.equal(isStale(week + 21 * day + day - 1, '2026-12-20'), false, '21일째의 마지막 순간');
  assert.equal(isStale(week + 22 * day, '2026-12-20'), true);
  assert.equal(isStale(week - 40 * day, '2026-12-20'), false, '시계가 뒤로 가 있어도 오래됐다고 하지 않는다');
  assert.equal(isStale(Date.parse(dataset.week + 'T00:00:00+09:00') + 22 * day), true, '기본값은 게시본의 주');
});

test('성수 질문에서 AI 6곳의 4주 답이 얼마나 겹치는지 게시본에서 센다', () => {
  const services = (item: (typeof dataset.places)[number]) => item.counts.filter((count) => count > 0).length;
  const named = dataset.places.filter((item) => services(item) > 0);
  const perService = dataset.models.map((_, index) => named.filter((item) => item.counts[index] > 0).length);
  const spread = answerSpread();
  assert.equal(spread.named, named.length);
  assert.equal(spread.solo, named.filter((item) => services(item) === 1).length);
  assert.equal(spread.widest, Math.max(...perService));
  assert.equal(spread.named - spread.solo, named.filter((item) => services(item) >= 2).length);
  // 한 곳만 말한 카페 가운데 표 밖 서비스가 말한 기록(extra)도 있는 곳은 따로 센다.
  assert.equal(spread.soloOutside, named.filter((item) => services(item) === 1 && item.extra > 0).length);
  // 2026-12-20 게시본: 표의 AI 6곳이 말한 95곳 중 80곳은 그중 한 곳만(5곳은 표 밖 서비스도 말함), 가장 많이 말한 Claude도 32곳
  assert.deepEqual(spread, { named: 95, solo: 80, soloOutside: 5, widest: 32, widestModel: 'Claude' });
});
