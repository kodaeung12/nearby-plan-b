import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  areaPage,
  areaSources,
  areasPage,
  brand,
  breadcrumbs,
  cafeNeighbors,
  cafePage,
  cafePageServices,
  cafePages,
  measured,
  metadata,
  sitemap,
  startPage,
} from '../scripts/page-meta';
import {
  answerSpread,
  areaByCode,
  areaCode,
  areaVenues,
  areas,
  cafePath,
  dataset,
  distance,
  farLegs,
  isOrigin,
  metres,
  origins,
  place,
  planFor,
  registerArea,
} from '../src/places';

const words = (page: ReturnType<typeof startPage>) =>
  [page.listName, page.title, page.description, ...page.card.headline, page.card.caption].join(' ');

test('가까운 출발지의 제목과 설명, 공유 그림 문구는 그대로 근처라고 쓴다', () => {
  const plan = planFor('daelim');
  assert.deepEqual(farLegs(plan.start, plan.pair), []);
  const start = startPage('daelim');
  assert.equal(start.title, `대림창고 근처 대안 카페 | ${brand}`);
  assert.equal(start.listName, '대림창고 근처 대안 카페');
  assert.deepEqual(start.card.headline, ['대림창고', '근처 대안 카페']);
  assert.match(start.description, /^대림창고에 자리가 없을 때 갈 근처 두 곳: /);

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

test('성수 출발지 세 곳의 설명은 플랜 B·C와 게시본에서 센 수, 측정한 주를 적는다', () => {
  const spread = answerSpread();
  // 2026-12-20 게시본: AI 6곳이 말한 95곳 중 80곳은 한 곳만 말했다. 홈 첫 화면의 수와 같다.
  assert.deepEqual([dataset.models.length, spread.named, spread.solo], [6, 95, 80]);
  assert.equal(measured, '11.29–12.20');
  const texts = origins.map((start) => startPage(start).description);
  assert.equal(
    texts[0],
    '대림창고에 자리가 없을 때 갈 근처 두 곳: 클래식 해례커피 성수본점(직선 390m), 따우전드 성수점. ' +
      '2026.11.29–12.20 GenRank 기록에서 AI 6곳이 말한 성수 카페 95곳 중 80곳은 AI 한 곳만 말했어요.',
  );
  assert.equal(new Set(texts).size, origins.length, '설명이 서로 달라야 합니다.');
  origins.forEach((start, index) => {
    const [b, c] = planFor(start).pair.map(place);
    assert.ok(texts[index].startsWith(`${place(start).name}에 자리가 없을 때 갈 `), texts[index]);
    assert.ok(texts[index].includes(`두 곳: ${b.name}(직선 ${metres(distance(start, b.id))}), ${c.name}. 2026.${measured} GenRank 기록에서 `), texts[index]);
    assert.ok(texts[index].endsWith(`AI 6곳이 말한 성수 카페 ${spread.named}곳 중 ${spread.solo}곳은 AI 한 곳만 말했어요.`), texts[index]);
    assert.doesNotMatch(texts[index], /도보|분 거리|자리 있/);
  });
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

test('AI 기록의 질문이 둘인 지역의 설명은 두 질문을 기록이 많은 순서로 함께 적는다', () => {
  const tallies: [string, string, [string, number][]][] = [];
  for (const { code, label } of areas) {
    registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));
    const tally = new Map<string, number>();
    for (const id of areaVenues(code)) {
      const { active, question } = place(id);
      if (active && question) tally.set(question, (tally.get(question) || 0) + 1);
    }
    if (tally.size > 1) tallies.push([code, label, [...tally].sort((x, y) => y[1] - x[1])]);
  }
  // 2026-12-20 게시본: 다섯 지역, 모두 질문 둘
  assert.deepEqual(tallies.map(([, label]) => label).sort(), ['광주 서구', '대구 수성구', '대전 서구', '부산 부산진구', '인천 연수구']);
  for (const [code, label, tally] of tallies) {
    assert.equal(tally.length, 2, label);
    const zone = areaByCode.get(code)!;
    assert.equal(tally[0][1] + tally[1][1], zone.ai, label);
    const text = areaPage(zone).description;
    assert.ok(text.includes(`GenRank의 4주 AI 추천 기록(‘${tally[0][0]}’, ‘${tally[1][0]}’)이 있어요.`), text);
  }
  // 대전 서구: 둔산 질문 20곳, 대전 질문 12곳
  assert.match(areaPage(areaByCode.get('30170')!).description, /32곳에 GenRank의 4주 AI 추천 기록\(‘둔산 카페 추천해 줘’, ‘대전 카페 추천해 줘’\)이 있어요\./);
});

test('AI 3곳 이상이 언급한 카페는 제 이름과 플랜 B·C, 직선거리를 적은 쪽을 따로 갖는다', () => {
  for (const { code } of areas)
    registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));
  assert.equal(cafePageServices, 3);
  const expected = areas
    .flatMap(({ code }) => areaVenues(code))
    .filter((id) => isOrigin(id) && place(id).active >= 3);
  const featured = cafePages();
  assert.deepEqual(featured, expected);
  assert.equal(featured.length, 215);
  assert.equal(new Set(featured.map(cafePath)).size, featured.length);
  assert.match(cafePath(featured[0]), /^cafe\/\d{5}-[0-9a-f]{10}\/$/);

  // 부산 해운대 비비비당: AI 4곳 언급, 플랜 B 리러브 직선 220m, B에서 C까지 790m라 근처라고 쓰지 않는다.
  const id = areaByCode.get('26350')!.start;
  assert.ok(featured.includes(id));
  const venue = place(id);
  const [b, c] = planFor(id).pair.map(place);
  const page = cafePage(id);
  assert.equal(page.title, `비비비당 만석일 때 갈 카페 | ${brand}`);
  assert.deepEqual(page.card.headline, ['비비비당', '만석일 때 갈 카페']);
  assert.equal(page.card.caption, `AI ${venue.active}곳 언급 · 두 곳`);
  assert.equal(venue.active, 4);
  assert.equal(
    page.description,
    `부산 해운대구 비비비당에 자리가 없을 때 갈 두 곳: ${b.name}(직선 220m), ${c.name}. ` +
      '2026.11.29–12.20 GenRank 기록에서 AI 4곳이 비비비당을 언급했어요(‘해운대 카페 추천해 줘’).',
  );
  assert.equal(metres(distance(id, b.id)), '220m');
  assert.doesNotMatch(words(page), /근처/);
  // 두 구간 모두 500m 안이면 근처라고 쓴다.
  const near = featured.find((start) => farLegs(start, planFor(start).pair).length === 0)!;
  assert.equal(cafePage(near).title, `${place(near).name} 만석일 때 갈 근처 카페 | ${brand}`);
  assert.match(cafePage(near).card.caption, /^AI \d곳 언급 · 근처 두 곳$/);
  const all = featured.map((start) => cafePage(start));
  assert.equal(new Set(all.map((p) => p.description)).size, all.length, '설명이 서로 달라야 합니다.');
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

test('지역 목록 쪽의 제목과 설명은 지역 수와 카페 수, AI 기록 수를 자료에서 더해 적는다', () => {
  const count = areas.reduce((sum, area) => sum + area.count, 0);
  const ai = areas.reduce((sum, area) => sum + area.ai, 0);
  // 2026-12-20 게시본
  assert.deepEqual([areas.length, count, ai], [256, 117865, 2066]);
  assert.equal(areasPage.path, 'areas/');
  assert.equal(areasPage.title, `전국 256개 시군구 카페가 만석일 때 갈 곳 | ${brand}`);
  assert.equal(
    areasPage.description,
    '전국 256개 시군구의 카페 117,865곳을 시도별로 모았어요. 그중 2,066곳에 2026.11.29–12.20 GenRank의 AI 추천 기록이 있어요. ' +
      '지역을 골라 약속한 카페가 만석일 때 갈 두 곳을 찾아보세요.',
  );
  assert.ok(!areasPage.noindex);
});

test('지역의 AI 기록에는 그 기록이 답한 GenRank 질문의 주소가 따라온다', () => {
  for (const { code } of areas)
    registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));
  assert.deepEqual(
    areaSources('26350').map(({ question }) => question),
    ['해운대 카페 추천해 줘'],
  );
  // 대전 서구: 기록이 많은 둔산 질문이 먼저다.
  assert.deepEqual(
    areaSources('30170').map(({ question, cafes }) => [question, cafes]),
    [['둔산 카페 추천해 줘', 20], ['대전 카페 추천해 줘', 12]],
  );
  for (const { code, label, ai } of areas) {
    const sources = areaSources(code);
    assert.equal(sources.length > 0, ai > 0, label);
    assert.equal(sources.reduce((sum, { cafes }) => sum + cafes, 0), ai, label);
    for (const { link } of sources) assert.match(link, /^https:\/\/www\.genrank\.com\/ko-kr\/q\/[a-z0-9-]+$/, label);
  }
});

test('카페 쪽의 이웃은 같은 지역에서 제 쪽이 있는 다른 카페이고 가까운 순서다', () => {
  for (const { code } of areas)
    registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));
  const featured = cafePages();
  const perArea = new Map<string, string[]>();
  for (const id of featured) perArea.set(areaCode(id), [...(perArea.get(areaCode(id)) || []), id]);
  // 2026-12-20 게시본: 카페 쪽이 있는 지역 77곳, 한 지역에 많아야 7곳
  assert.equal(perArea.size, 77);
  assert.equal(Math.max(...[...perArea.values()].map((list) => list.length)), 7);
  for (const start of featured) {
    const near = cafeNeighbors(start, featured);
    assert.deepEqual([...near].sort(), perArea.get(areaCode(start))!.filter((id) => id !== start).sort());
    const away = near.map((id) => distance(start, id));
    assert.deepEqual(away, [...away].sort((a, b) => a - b));
  }
});

test('경로 표시는 홈에서 그 쪽까지의 이름과 주소를 차례로 적고, 구조화 자료는 하나씩 따로 적힌다', () => {
  const home = new URL('https://example.org/nearby-plan-b/');
  const steps = breadcrumbs([[brand, ''], ['전국 지역', 'areas/'], ['부산 해운대구', 'area/26350/']], home);
  assert.deepEqual(steps, {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: brand, item: 'https://example.org/nearby-plan-b/' },
      { '@type': 'ListItem', position: 2, name: '전국 지역', item: 'https://example.org/nearby-plan-b/areas/' },
      { '@type': 'ListItem', position: 3, name: '부산 해운대구', item: 'https://example.org/nearby-plan-b/area/26350/' },
    ],
  });
  const head = metadata(areasPage, [{ '@type': 'ItemList', name: '</script>' }, steps], home);
  const scripts = [...head.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((found) => JSON.parse(found[1]));
  assert.deepEqual(scripts, [{ '@type': 'ItemList', name: '</script>' }, steps]);
  assert.ok(head.includes('<link rel="canonical" href="https://example.org/nearby-plan-b/areas/" />'));
  assert.ok(head.includes('<meta property="og:image" content="https://example.org/nearby-plan-b/share/areas.png" />'));
  // 하나만 넘겨도 전과 같이 하나가 적힌다.
  assert.equal(metadata(areasPage, steps, home).match(/application\/ld\+json/g)?.length, 1);
  assert.doesNotMatch(metadata(areasPage, undefined, home), /ld\+json/);
});
