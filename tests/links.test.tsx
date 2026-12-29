import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AreaIndex, MoreLinks, NotFound, areaIndex, moreLinks, notFound, plain, provinces, trail } from '../scripts/links';
import { areaSources, areasPage, base as root, brand, cafeNeighbors, cafePages, measured, site } from '../scripts/page-meta';
import { areaByCode, areaCode, areas, cafePath, origins, picks, place, registerArea } from '../src/places';

for (const { code } of areas)
  registerArea(code, JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8')));

const base = '/nearby-plan-b/';
const hrefs = (markup: string) => [...markup.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)].map((found) => found[1]);
// What the pages must not claim to know: walking time, seats, opening hours.
const unknown = /도보|걸어서|분 거리|자리 있|영업 중|영업중/;
const featured = cafePages();

test('지역 목록 쪽은 256개 지역을 시도별로 묶어 모두 링크하고, AI 기록 수 옆에 측정한 주와 GenRank 질문을 단다', () => {
  const markup = renderToStaticMarkup(<AreaIndex base={base} />);
  const links = hrefs(markup);
  for (const { code } of areas)
    assert.equal(links.filter((href) => href === `${base}area/${code}/`).length, 1, code);

  // 2026-12-20 게시본: 17개 시도. 위의 시도 줄은 각 묶음으로 내려간다.
  const groups = provinces();
  assert.equal(groups.length, 17);
  assert.equal(new Set(groups.map(({ id }) => id)).size, groups.length);
  assert.equal(groups.reduce((sum, { list }) => sum + list.length, 0), areas.length);
  for (const { city, id, list } of groups) {
    assert.ok(list.every((area) => area.city === city));
    assert.ok(links.includes('#' + id), city);
    assert.ok(markup.includes(`<section id="${id}"`), city);
  }

  // 지역마다 한 줄: 카페 수는 자료의 값이고, AI 기록이 있는 지역만 그 수와 출처가 붙는다.
  const rows = [...markup.matchAll(/<li><a class="place"[\s\S]*?<\/li>/g)].map((found) => found[0]);
  assert.equal(rows.length, areas.length);
  for (const row of rows) {
    const code = row.match(/area\/(\d{5})\//)![1];
    const area = areaByCode.get(code)!;
    assert.ok(row.includes(`<b>${area.label}</b><span>카페 ${area.count.toLocaleString('ko-KR')}곳</span>`), area.label);
    if (area.ai) {
      // 질문마다 그 질문에 답한 카페 수와 그 질문의 링크가 한 짝이다. 수를 더하면 지역의 AI 기록 수다.
      const sources = areaSources(code);
      assert.equal(sources.reduce((sum, source) => sum + source.cafes, 0), area.ai, area.label);
      const records = [...row.matchAll(/<a class="record" href="([^"]*)" target="_blank" rel="noopener noreferrer"><b>AI 기록 ([\d,]+)곳<\/b>(.*?)<\/a>/g)];
      assert.deepEqual(
        records.map(([, link, cafes]) => [link, cafes]),
        sources.map((source) => [source.link, source.cafes.toLocaleString('ko-KR')]),
        area.label,
      );
      records.forEach(([, , , rest], index) => {
        assert.ok(rest.includes(`GenRank · ${measured}`), area.label);
        // 질문이 둘이면 어느 질문의 수인지 적는다.
        assert.equal(rest.includes(`‘${sources[index].question}’`), sources.length > 1, area.label);
      });
    } else {
      assert.doesNotMatch(row, /AI|GenRank/, area.label);
    }
  }
  // 2026-12-20 게시본: AI 기록이 있는 지역 126곳, 그중 질문이 둘인 지역 5곳
  assert.equal(rows.filter((row) => row.includes('AI 기록')).length, 126);
  assert.equal(rows.filter((row) => row.split('class="record"').length === 3).length, 5);
  // 대전 서구: 둔산 질문 20곳, 대전 질문 12곳
  const seogu = rows.find((row) => row.includes('area/30170/'))!;
  assert.ok(seogu.includes('<b>AI 기록 20곳</b><span>‘둔산 카페 추천해 줘’</span>'));
  assert.ok(seogu.includes('<b>AI 기록 12곳</b><span>‘대전 카페 추천해 줘’</span>'));
  assert.doesNotMatch(seogu, /AI 기록 32곳/);
  assert.ok(markup.includes(`<h1>전국 ${areas.length}개 시군구</h1>`));
  assert.ok(links.includes(base), '홈으로 가는 링크');
  assert.doesNotMatch(markup, unknown);
  assert.doesNotMatch(markup, /<script/);
});

test('지역 쪽 아래에는 그 지역에서 제 쪽이 있는 카페가 모두 링크되고 AI 수 옆에 출처가 달린다', () => {
  const zone = areaByCode.get('26350')!;
  const cafes = featured.filter((id) => areaCode(id) === zone.code);
  assert.ok(cafes.length > 1);
  const markup = renderToStaticMarkup(<MoreLinks base={base} zone={zone} cafes={cafes} here />);
  const links = hrefs(markup);
  for (const id of cafes) assert.ok(links.includes(base + cafePath(id)), place(id).name);
  assert.ok(markup.includes('<h2>부산 해운대구에서 AI 3곳 이상이 말한 카페</h2>'));
  assert.ok(markup.includes(`AI 수는 ${measured} 4주 집계예요.`));
  assert.ok(links.includes(areaSources(zone.code)[0].link));
  assert.ok(markup.includes('GenRank ‘해운대 카페 추천해 줘’'));
  for (const id of cafes) assert.ok(markup.includes(`${place(id).name}<span>AI ${place(id).active}곳</span>`));
  assert.ok(links.includes(base + 'areas/'));
  // 제 쪽으로 돌아오는 링크는 두지 않는다.
  assert.ok(!links.includes(`${base}area/${zone.code}/`));
  assert.doesNotMatch(markup, unknown);

  // 제 쪽이 있는 카페가 없는 지역은 지역 목록으로 가는 길만 둔다.
  const plain = renderToStaticMarkup(<MoreLinks base={base} zone={areaByCode.get('47940')!} here />);
  assert.deepEqual(hrefs(plain), [base + 'areas/']);
  assert.doesNotMatch(plain, /AI|GenRank/);
});

test('카페 쪽 아래에는 제 지역 쪽과 같은 지역의 다른 카페, 지역 목록으로 가는 링크가 있다', () => {
  const start = areaByCode.get('26350')!.start;
  const zone = areaByCode.get(areaCode(start))!;
  const near = cafeNeighbors(start, featured);
  assert.ok(near.length > 0);
  const markup = renderToStaticMarkup(<MoreLinks base={base} zone={zone} cafes={near} />);
  const links = hrefs(markup);
  assert.deepEqual(
    links.filter((href) => href.startsWith(base)),
    [...near.map((id) => base + cafePath(id)), `${base}area/${zone.code}/`, base + 'areas/'],
  );
  assert.ok(!links.includes(base + cafePath(start)));
  assert.ok(markup.includes('<h2>부산 해운대구에서 AI 3곳 이상이 말한 다른 카페</h2>'));
  assert.ok(markup.includes(`부산 해운대구 카페 ${zone.count.toLocaleString('ko-KR')}곳에서 찾기`));
  assert.ok(links.includes(areaSources(zone.code)[0].link));

  // 같은 지역에 다른 카페 쪽이 없으면 AI 이야기 없이 두 길만 남는다.
  const alone = featured.find((id) => cafeNeighbors(id, featured).length === 0)!;
  const single = renderToStaticMarkup(<MoreLinks base={base} zone={areaByCode.get(areaCode(alone))!} />);
  assert.deepEqual(hrefs(single), [`${base}area/${areaCode(alone)}/`, base + 'areas/']);
  assert.doesNotMatch(single, /AI|GenRank/);
});

test('홈 아래에는 지역 목록으로 가는 링크가, 성수 쪽 아래에는 성수의 출발지와 약속 장소 쪽도 있다', () => {
  assert.deepEqual(hrefs(renderToStaticMarkup(<MoreLinks base={base} />)), [base + 'areas/']);
  const seongsu = areaByCode.get('11200')!;
  const markup = renderToStaticMarkup(<MoreLinks base={base} zone={seongsu} starts={[...origins]} meets={[...picks]} />);
  assert.deepEqual(hrefs(markup), [
    ...origins.map((id) => `${base}seongsu/${id}/`),
    ...picks.map((id) => `${base}meet/${id}/`),
    `${base}area/11200/`,
    base + 'areas/',
  ]);
  for (const id of [...origins, ...picks]) assert.ok(markup.includes(`>${place(id).name}</a>`));
  assert.ok(markup.includes('<h2>성수에서 시작할 카페</h2>'));
  assert.ok(markup.includes('<h2>성수에서 만날 카페</h2>'));

  // 제 쪽을 뺀 묶음은 남은 곳을 다른 카페라고 쓴다.
  const others = renderToStaticMarkup(
    <MoreLinks base={base} zone={seongsu} starts={origins.slice(1)} meets={picks.slice(1)} />,
  );
  assert.ok(others.includes('<h2>성수에서 시작할 다른 카페</h2>'));
  assert.ok(others.includes('<h2>성수에서 만날 다른 카페</h2>'));
});

test('없는 주소의 쪽은 홈과 지역 목록, 성수의 출발지 세 곳으로 보낸다', () => {
  const markup = renderToStaticMarkup(<NotFound base={base} />);
  assert.deepEqual(hrefs(markup), [
    base,
    base,
    base + 'areas/',
    ...origins.map((start) => `${base}seongsu/${start}/`),
  ]);
  assert.ok(markup.includes('<h1>페이지를 찾을 수 없어요</h1>'));
  assert.ok(markup.includes(`<img src="${base}mark.svg" width="40" height="40" alt=""/>`));
});

test('쪽의 종류에 따라 앱 아래에 붙는 링크가 정해진다', () => {
  // `root` is where the build is told the site sits: / unless SITE_BASE says otherwise.
  const inside = (markup: string) => hrefs(markup).filter((href) => href.startsWith('/'));
  const zone = areaByCode.get('26350')!;
  const cafes = featured.filter((id) => areaCode(id) === zone.code);
  // 지역 쪽: 그 지역의 카페 쪽 전부와 지역 목록
  assert.deepEqual(
    inside(moreLinks({ path: 'area/26350/', start: zone.start, areaCode: '26350' }, featured)),
    [...cafes.map((id) => root + cafePath(id)), root + 'areas/'],
  );
  // 카페 쪽: 같은 지역의 다른 카페, 제 지역, 지역 목록
  assert.deepEqual(
    inside(moreLinks({ path: cafePath(zone.start), start: zone.start, cafe: true }, featured)),
    [...cafeNeighbors(zone.start, featured).map((id) => root + cafePath(id)), root + 'area/26350/', root + 'areas/'],
  );
  // 성수 출발지 쪽: 저를 뺀 출발지 두 곳과 약속 장소 다섯 곳. 홈은 대림창고 쪽만 링크하므로
  // 어니언과 브루크 쪽은 여기서 이어진다.
  const starts = origins.map((id) => `${root}seongsu/${id}/`);
  const meets = picks.map((id) => `${root}meet/${id}/`);
  const onion = moreLinks({ path: 'seongsu/onion/', start: 'onion' }, featured);
  assert.deepEqual(inside(onion), [
    ...starts.filter((href) => !href.includes('onion')),
    ...meets,
    root + 'area/11200/',
    root + 'areas/',
  ]);
  assert.ok(onion.includes('<h2>성수에서 시작할 다른 카페</h2>'));
  assert.ok(onion.includes('<h2>성수에서 만날 카페</h2>'));
  assert.deepEqual(
    inside(moreLinks({ path: 'seongsu/daelim/', start: 'daelim' }, featured)).slice(0, 2),
    [root + 'seongsu/onion/', root + 'seongsu/brook/'],
  );
  // 성동구 쪽: 출발지 세 곳과 약속 장소 다섯 곳
  const seongdong = inside(moreLinks({ path: 'area/11200/', start: 'daelim', areaCode: '11200' }, featured));
  for (const link of [...starts, ...meets]) assert.ok(seongdong.includes(link), link);
  assert.ok(!seongdong.includes(root + 'area/11200/'));
  // 약속 장소 쪽: 출발지 세 곳과 저를 뺀 약속 장소 네 곳
  const haerye = moreLinks({ path: 'meet/haerye/', start: 'daelim', meet: 'haerye' }, featured);
  assert.deepEqual(inside(haerye), [
    ...starts,
    ...meets.filter((href) => !href.includes('haerye')),
    root + 'area/11200/',
    root + 'areas/',
  ]);
  assert.ok(haerye.includes('<h2>성수에서 시작할 카페</h2>'));
  assert.ok(haerye.includes('<h2>성수에서 만날 다른 카페</h2>'));
  // 성동구의 카페 쪽에는 성수 묶음을 두지 않는다.
  const cafeIn = featured.find((id) => areaCode(id) === '11200');
  if (cafeIn) assert.doesNotMatch(moreLinks({ path: cafePath(cafeIn), start: cafeIn, cafe: true }, featured), /성수에서/);
  // 홈: 지역 목록만
  assert.deepEqual(inside(moreLinks({ path: '', start: 'daelim' }, featured)), [root + 'areas/']);
});

test('경로 표시는 지역 목록, 지역 쪽, 카페 쪽에만 붙고 제 쪽에서 끝난다', () => {
  const names = (page: Parameters<typeof trail>[0]) =>
    trail(page)?.itemListElement.map(({ name, item }) => [name, item.slice(site.href.length)]);
  assert.deepEqual(names(areasPage), [[brand, ''], ['전국 지역', 'areas/']]);
  const start = areaByCode.get('26350')!.start;
  assert.deepEqual(names({ path: 'area/26350/', start, areaCode: '26350' }), [
    [brand, ''],
    ['전국 지역', 'areas/'],
    ['부산 해운대구', 'area/26350/'],
  ]);
  assert.deepEqual(names({ path: cafePath(start), start, cafe: true }), [
    [brand, ''],
    ['전국 지역', 'areas/'],
    ['부산 해운대구', 'area/26350/'],
    ['비비비당', cafePath(start)],
  ]);
  assert.equal(trail({ path: '', start: 'daelim' }), undefined);
  assert.equal(trail({ path: 'seongsu/daelim/', start: 'daelim' }), undefined);
  assert.equal(trail({ path: 'meet/haerye/', start: 'daelim', meet: 'haerye' }), undefined);
});

test('앱이 필요 없는 쪽은 스타일만 남기고 스크립트를 뺀다', () => {
  const template = [
    '<head>',
    '    <!-- page-meta --><title>x</title><!-- /page-meta -->',
    '    <script type="module" crossorigin src="/nearby-plan-b/assets/index-abc.js"></script>',
    '    <link rel="modulepreload" crossorigin href="/nearby-plan-b/assets/nearby-cafes-abc.js">',
    '    <link rel="stylesheet" crossorigin href="/nearby-plan-b/assets/index-abc.css">',
    '</head><body><div id="root"></div></body>',
  ].join('\n');
  const page = plain(template);
  assert.doesNotMatch(page, /<script|modulepreload/);
  assert.ok(page.includes('<link rel="stylesheet" crossorigin href="/nearby-plan-b/assets/index-abc.css">'));
  assert.ok(page.includes('<div id="root"></div>'));
  assert.throws(() => plain(template.replace('rel="stylesheet"', 'rel="preload"')), /정적 페이지/);
  assert.throws(() => plain(template + '<script src="other.js"></script>'), /정적 페이지/);

  // 지역 목록은 스크립트 없이, 없는 주소의 쪽은 옛 카페 주소를 지역 쪽으로 넘기는 스크립트만 갖는다.
  assert.doesNotMatch(areaIndex(), /<script/);
  assert.equal(notFound().match(/<script/g)?.length, 1);
  assert.ok(notFound().includes(`location.replace('${root}area/' + match[2] + '/?from=' + match[1])`));
});
