import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  areaMap, areaVenues, dataset, describe, distance, genrank, isKey, isOrigin, isPick, nextPair,
  options, origins, picks, place, planFor, planUrl, readPlan, registerArea, routeTotal, shareText,
  sourceUrl, span, type Plan,
} from '../src/places';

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
