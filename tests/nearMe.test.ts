import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { type TestContext } from 'node:test';
import { findNearby } from '../src/nearMe';
import { areaVenues, distance, isOrigin, origins, picks, place } from '../src/places';

function mockGeolocation(t: TestContext, callback: Geolocation['getCurrentPosition']) {
  const geolocation = { getCurrentPosition: callback };
  const request = t.mock.method(geolocation, 'getCurrentPosition');
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { navigator: { geolocation } },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
  });
  return request;
}

function mockCoordinates(t: TestContext, latitude: number, longitude: number) {
  return mockGeolocation(t, (success) => {
    success({ coords: { latitude, longitude } } as GeolocationPosition);
  });
}

function mockAreaFiles(t: TestContext, unavailable = new Set<string>()) {
  const codes: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const match = /^\/plan\/korea\/(\d{5})\.json$/.exec(url);
    assert(match, '기존 정적 지역 파일만 요청해야 합니다.');
    const code = match[1];
    codes.push(code);
    if (unavailable.has(code)) return new Response(null, { status: 503 });
    const json = await readFile(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8');
    return new Response(json);
  });
  return codes;
}

test('서버에서 위치와 데이터 파일을 요청하지 않는다', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () =>
    assert.fail('서버에서 지역 파일을 요청했습니다.'),
  );
  await assert.rejects(findNearby('/plan/'), /이 브라우저에서 위치를 확인할 수 없어요/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('위치 권한 거절 또는 시간 초과시 데이터 파일을 요청하지 않는다', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('지역 파일을 먼저 요청했습니다.'));
  let code = 1;
  mockGeolocation(t, (_success, failure) => failure?.({ code } as GeolocationPositionError));
  await assert.rejects(findNearby('/plan/'), /위치 권한을 허용해 주세요/);
  code = 3;
  await assert.rejects(findNearby('/plan/'), /위치 확인 시간이 지났어요/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('성수 출발지 여덟 곳과 인접 지역 정적 파일을 사용해 가장 가까운 10곳을 반환한다', async (t) => {
  const codes = mockAreaFiles(t);
  const home = place('daelim');
  let here = home;
  const request = mockGeolocation(t, (success) => {
    success({ coords: { latitude: here.lat, longitude: here.lon } } as GeolocationPosition);
  });
  assert.equal(request.mock.callCount(), 0);
  const { hits } = await findNearby('/plan/');
  assert.equal(request.mock.callCount(), 1);
  assert.equal(hits.length, 10);
  assert.deepEqual(hits[0], { id: home.id, name: home.name, label: home.fullAddr, distance: '10m' });
  assert(codes.includes('11200') && codes.includes('11215'));
  assert(codes.length < 15);
  assert(hits.every(({ id }) => isOrigin(id)));
  const metres = hits.map(({ id }) => distance(home.id, id));
  assert.deepEqual(
    metres,
    [...metres].sort((a, b) => a - b),
  );
  assert(metres.every((d) => d <= 3000));
  assert.deepEqual(areaVenues('50110'), []);

  for (const id of [...origins, ...picks].filter((id) => id !== home.id)) {
    here = place(id);
    assert.equal((await findNearby('/plan/')).hits[0]?.id, id);
  }
});

test('해외와 인근 등록 카페가 없는 섬에서는 지역 파일을 요청하지 않는다', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('지역 파일을 요청했습니다.'));
  let latitude = 35.6762;
  let longitude = 139.6503;
  mockGeolocation(t, (success) => success({ coords: { latitude, longitude } } as GeolocationPosition));
  const result = await findNearby('/plan/');
  assert.deepEqual(result.hits, []);
  assert.deepEqual(result.failedAreaCodes, []);
  assert.equal(result.allAreasFailed, false);
  assert.equal(result.retry, undefined);
  latitude = 37.2411;
  longitude = 131.8656;
  assert.deepEqual((await findNearby('/plan/')).hits, []);
  assert.equal(fetch.mock.callCount(), 0);
});

test('행정 구역 경계에서는 양쪽의 카페를 함께 반환한다', async (t) => {
  mockCoordinates(t, 37.525, 127.061);
  mockAreaFiles(t);
  const { hits } = await findNearby('/plan/');
  assert(hits.some(({ id }) => id.startsWith('11215-')));
  assert(hits.some(({ id }) => id.startsWith('11680-')));
});

test('한 지역이 실패해도 인접 지역의 결과를 제공하고 그 지역만 다시 요청한다', async (t) => {
  const request = mockCoordinates(t, 35.158, 129.055);
  const unavailable = new Set(['26230']);
  const codes = mockAreaFiles(t, unavailable);
  const partial = await findNearby('/plan/');
  assert.deepEqual(partial.failedAreaCodes, ['26230']);
  assert.equal(partial.allAreasFailed, false);
  assert.equal(partial.hits.length, 10);
  assert(partial.hits.every(({ id }) => !id.startsWith('26230-')));
  assert(partial.retry);

  unavailable.clear();
  const retryStart = codes.length;
  const recovered = await partial.retry();
  assert.deepEqual(codes.slice(retryStart), ['26230']);
  assert.equal(request.mock.callCount(), 1);
  assert.deepEqual(recovered.failedAreaCodes, []);
  assert.equal(recovered.allAreasFailed, false);
  assert.equal(recovered.retry, undefined);
  assert.equal(recovered.hits.length, 10);
  assert(recovered.hits[0]?.id.startsWith('26230-'));
});

test('가장 가까운 카페의 이름이 없으면 추천에서 제외한다', async (t) => {
  mockCoordinates(t, 35.153194, 129.030657);
  mockAreaFiles(t);

  const { hits } = await findNearby('/plan/');
  assert.equal(place('26230-2c836b608c').name, '업소명없음');
  assert.equal(hits.length, 10);
  assert(hits.every(({ name }) => name !== '업소명없음'));
});

test('모든 지역이 실패한 뒤 새로 성공한 지역을 보존하며 나머지만 다시 요청한다', async (t) => {
  const request = mockCoordinates(t, 33.4996, 126.5312);
  const unavailable = new Set(['50110', '50130']);
  const codes = mockAreaFiles(t, unavailable);
  const failed = await findNearby('/plan/');
  assert.deepEqual(failed.failedAreaCodes, ['50110', '50130']);
  assert.equal(failed.allAreasFailed, true);
  assert.deepEqual(failed.hits, []);
  assert(failed.retry);

  unavailable.delete('50110');
  const partial = await failed.retry();
  assert.deepEqual(codes, ['50110', '50130', '50110', '50130']);
  assert.deepEqual(partial.failedAreaCodes, ['50130']);
  assert.equal(partial.allAreasFailed, false);
  assert(partial.hits.length && partial.hits.every(({ id }) => id.startsWith('50110-')));
  assert(partial.retry);

  unavailable.clear();
  const recovered = await partial.retry();
  assert.deepEqual(codes, ['50110', '50130', '50110', '50130', '50130']);
  assert.equal(request.mock.callCount(), 1);
  assert.deepEqual(recovered.failedAreaCodes, []);
  assert.equal(recovered.allAreasFailed, false);
  assert.equal(recovered.retry, undefined);
  assert.deepEqual(recovered.hits, partial.hits);
});

test('지역 바운딩박스 안에서도 3km 이내 카페가 없으면 빈 결과를 반환한다', async (t) => {
  mockCoordinates(t, 33.36, 126.53);
  mockAreaFiles(t);
  assert.deepEqual((await findNearby('/plan/')).hits, []);
});
