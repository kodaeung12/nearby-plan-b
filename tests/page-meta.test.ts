import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { areaPage, brand, sitemap, startPage } from '../scripts/page-meta';
import { areaByCode, areaVenues, farLegs, place, planFor, registerArea } from '../src/places';

const words = (page: ReturnType<typeof startPage>) =>
  [page.listName, page.title, page.description, ...page.card.headline, page.card.caption].join(' ');

test('가까운 출발지의 제목과 설명, 공유 그림 문구는 그대로 근처라고 쓴다', () => {
  const plan = planFor('daelim');
  assert.deepEqual(farLegs(plan.start, plan.pair), []);
  const start = startPage('daelim');
  assert.equal(start.title, `대림창고 근처 대안 카페 | ${brand}`);
  assert.equal(start.listName, '대림창고 근처 대안 카페');
  assert.deepEqual(start.card.headline, ['대림창고', '근처 대안 카페']);
  assert.match(start.description, /반복해 언급한 근처 대안 카페와 직선거리/);

  const code = '11200';
  registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));
  const zone = areaByCode.get(code)!;
  const near = planFor(zone.start);
  assert.deepEqual(farLegs(near.start, near.pair), []);
  const area = areaPage(zone);
  assert.equal(area.title, `${zone.label} 카페가 만석일 때 갈 곳 | ${brand}`);
  assert.equal(area.listName, `${zone.label} 근처 대안 카페`);
  assert.match(area.description, /만석이라면, 근처 카페 후보와 직선거리/);
  assert.equal(area.card.caption, '근처 카페 두 곳을 찾아봐요');
});

test('직선 500m를 넘는 구간이 있는 출발지의 제목과 설명, 공유 그림 문구에는 근처가 없다', () => {
  const code = '51130';
  registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));
  const zone = areaByCode.get(code)!;
  const plan = planFor(zone.start);
  assert.ok(farLegs(plan.start, plan.pair).length > 0);

  const area = areaPage(zone);
  assert.doesNotMatch(words(area), /근처/);
  assert.equal(area.title, `${zone.label} 카페가 만석일 때 갈 곳 | ${brand}`);
  assert.equal(area.listName, `${zone.label} 대안 카페`);
  assert.match(area.description, /만석이라면, 카페 후보와 직선거리/);
  assert.equal(area.card.caption, '카페 두 곳을 찾아봐요');

  // 화면이 다른 출발지로 옮겨 갔을 때 붙이는 탭 제목과 같은 문장이다.
  const start = startPage(zone.start);
  assert.doesNotMatch(words(start), /근처/);
  assert.equal(start.title, `${place(zone.start).name} 대신 갈 카페 | ${brand}`);
  assert.deepEqual(start.card.headline, [place(zone.start).name, '대신 갈 카페']);
});

test('지역 쪽 설명은 그 지역의 카페 수와 AI 기록 수, 질문을 자료에서 가져와 적는다', () => {
  const read = (code: string) =>
    registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));
  // AI 기록이 있는 지역
  read('26350');
  const haeundae = areaByCode.get('26350')!;
  const recorded = areaVenues('26350').filter((id) => place(id).active > 0);
  assert.equal(recorded.length, haeundae.ai);
  const withRecord = areaPage(haeundae).description;
  assert.ok(withRecord.startsWith(
    `부산 해운대구 카페 ${haeundae.count.toLocaleString('ko-KR')}곳 중 ${haeundae.ai}곳에 GenRank의 4주 AI 추천 기록(‘해운대 카페 추천해 줘’)이 있어요.`,
  ), withRecord);
  // AI 기록이 없는 지역
  read('47940');
  const ulleung = areaByCode.get('47940')!;
  assert.equal(ulleung.ai, 0);
  const plain = areaPage(ulleung).description;
  assert.ok(plain.startsWith(`경북 울릉군 카페 ${ulleung.count}곳에는 연결된 AI 추천 기록이 없어 직선거리로 골라요.`), plain);
  assert.notEqual(withRecord, plain);
  for (const text of [withRecord, plain]) assert.match(text, /만석이라면, (근처 )?카페 후보와 직선거리/);
});

test('사이트맵은 주소마다 게시본의 측정 주를 마지막 수정일로 적는다', () => {
  const site = new URL('https://example.org/nearby-plan-b/');
  const xml = sitemap(['', 'area/11200/', 'meet/a&b/'], '2026-12-20', site);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'));
  assert.ok(xml.endsWith('</urlset>\n'));
  assert.deepEqual(xml.split('\n').slice(2, 5), [
    '  <url><loc>https://example.org/nearby-plan-b/</loc><lastmod>2026-12-20</lastmod></url>',
    '  <url><loc>https://example.org/nearby-plan-b/area/11200/</loc><lastmod>2026-12-20</lastmod></url>',
    '  <url><loc>https://example.org/nearby-plan-b/meet/a&amp;b/</loc><lastmod>2026-12-20</lastmod></url>',
  ]);
  assert.throws(() => sitemap([''], '2026.12.20', site), /날짜/);
});
