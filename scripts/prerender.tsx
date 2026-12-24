import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderToString } from 'react-dom/server';
import { App } from '../src/App';
import {
  areas,
  origins,
  picks,
  place,
  planFor,
  meetPath,
  registerArea,
  type Origin,
  type Pick,
} from '../src/places';
import { base, brand, escapeMarkup, metadata, site, togetherPage, type SharePage } from './page-meta';
import { writeShareImage } from './share-image';
import { writeTogether } from './together-build';

type Page = SharePage & {
  start?: Origin;
  meet?: Pick;
  areaCode?: string;
  listName?: string;
};

const output = 'dist';
const rootPlaceholder = '<div id="root"></div>';
const metaPlaceholder = /<!-- page-meta -->[\s\S]*?<!-- \/page-meta -->/;

const pages: Page[] = [
  {
    path: '',
    title: `가려던 카페가 만석이라면? | ${brand}`,
    description:
      '전국에서 가려던 카페를 고르세요. GenRank의 4주간 AI 추천 기록과 직선거리로 근처 두 곳을 골라요. 친구와 한 곳씩 나눠 확인하고 자리 잡은 곳의 지도를 보내세요.',
    card: { headline: ['가려던 카페가', '만석이라면?'], caption: '친구와 한 곳씩 나눠 찾아요', map: 'alternatives' },
  },
  ...origins.map((start): Page => {
    const venue = place(start);
    return {
      path: `seongsu/${start}/`,
      start,
      listName: `${venue.name} 근처 대안 카페`,
      title: `${venue.name} 근처 대안 카페 | ${brand}`,
      description: `${venue.name}에서 자리를 찾기 어렵다면, AI 한 곳이 반복해 언급한 근처 대안 카페와 직선거리를 지도에서 살펴보세요.`,
      card: { headline: [venue.name, '근처 대안 카페'], caption: '거리와 AI 추천 기록을 비교해요', map: 'alternatives' },
    };
  }),
  ...picks.map((meet): Page => {
    const venue = place(meet);
    return {
      path: `meet/${meet}/`,
      start: 'daelim' as const,
      meet,
      title: `${venue.name}에서 만나요 | ${brand}`,
      description: `${venue.fullAddr}. ${venue.desc}`,
      card: { headline: [venue.name, '여기서 만나요'], caption: '카페 위치와 주소를 확인해요', map: 'meeting' },
    };
  }),
  ...areas.map(({ code, label, start }): Page => ({
    path: `area/${code}/`,
    start,
    areaCode: code,
    listName: `${label} 근처 대안 카페`,
    title: `${label} 카페가 만석일 때 갈 곳 | ${brand}`,
    description: `${label}에서 약속한 카페가 만석이라면, 근처 카페 후보와 직선거리를 확인하고 새 약속 장소를 공유하세요.`,
    card: { headline: [label, '카페가 만석일 때'], caption: '근처 카페 두 곳을 찾아봐요', map: 'alternatives' },
  })),
  {
    path: 'meet/',
    title: `전국 카페 약속 장소 공유 | ${brand}`,
    description: '친구가 공유한 전국 카페의 이름과 주소를 확인하고 지도에서 약속 장소를 찾아보세요.',
    noindex: true,
    card: { headline: ['새 약속 장소', '여기서 만나요'], caption: '친구가 공유한 카페를 확인해요', map: 'meeting' },
  },
];

function cafe(id: Pick, url: URL) {
  const venue = place(id);
  return {
    '@type': 'CafeOrCoffeeShop',
    name: venue.name,
    url: url.href,
    address: venue.fullAddr,
    geo: { '@type': 'GeoCoordinates', latitude: venue.lat, longitude: venue.lon },
    hasMap: venue.mapUrl,
  };
}

function structuredData(page: Page, url: URL) {
  const context = 'https://schema.org';
  if (page.meet) return { '@context': context, ...cafe(page.meet, url) };

  if (page.start && page.listName) {
    const items = planFor(page.start).pair;
    return {
      '@context': context,
      '@type': 'ItemList',
      name: page.listName,
      description: page.description,
      url: url.href,
      numberOfItems: items.length,
      itemListElement: items.map((id, index) => {
        const meeting = new URL(meetPath(id), site);
        return { '@type': 'ListItem', position: index + 1, item: cafe(id, meeting) };
      }),
    };
  }

  if (page.path === '') {
    return {
      '@context': context,
      '@type': 'WebApplication',
      name: brand,
      description: page.description,
      url: url.href,
      inLanguage: 'ko',
      applicationCategory: 'LifestyleApplication',
      operatingSystem: 'Web',
      isAccessibleForFree: true,
    };
  }
}

const template = await readFile(join(output, 'index.html'), 'utf8');
if (!template.includes(rootPlaceholder) || !metaPlaceholder.test(template)) {
  throw new Error('Vite에서 생성한 HTML에서 정적 페이지의 삽입 위치를 찾지 못했습니다.');
}

await mkdir(join(output, 'share'), { recursive: true });
for (const page of pages) {
  let areaData = '';
  if (page.areaCode) {
    const data = await readFile(join('public', 'korea', `${page.areaCode}.json`), 'utf8');
    const rows = JSON.parse(data);
    registerArea(page.areaCode, rows);
    // Hydrate a direct district visit without waiting for a second network request.
    const json = JSON.stringify(rows).replaceAll('<', '\\u003c');
    areaData = `<script type="application/json" id="area-data" data-code="${page.areaCode}">${json}</script>`;
  }
  let root = rootPlaceholder;
  if (!page.path) {
    const markup = renderToString(<App home start="daelim" base={base} />);
    root = `<div id="root" data-home>${markup}</div>`;
  } else if (page.start) {
    const markup = renderToString(<App start={page.start} meet={page.meet} base={base} />);
    const meetAttribute = page.meet ? ` data-meet="${escapeMarkup(page.meet)}"` : '';
    root = `<div id="root" data-start="${escapeMarkup(page.start)}"${meetAttribute}>${markup}</div>`;
  }
  const schema = structuredData(page, new URL(page.path, site));
  const html = template
    .replace(metaPlaceholder, () => metadata(page, schema))
    .replace(rootPlaceholder, () => root + areaData);
  const directory = join(output, page.path);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'index.html'), html);
  await writeShareImage(output, page);
}

await writeTogether(join(output, togetherPage.path), 'hosted');
await writeShareImage(output, togetherPage);

const sitemapEntries = [...pages, togetherPage]
  .filter(({ noindex }) => !noindex)
  .map(({ path }) => `  <url><loc>${escapeMarkup(new URL(path, site).href)}</loc></url>`);
await writeFile(
  join(output, 'sitemap.xml'),
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...sitemapEntries,
    '</urlset>',
    '',
  ].join('\n'),
);
await writeFile(
  join(output, 'robots.txt'),
  `User-agent: *\nAllow: /\nSitemap: ${new URL('sitemap.xml', site).href}\n`,
);

const home = escapeMarkup(base);
const returnLinks = origins.map(
  (start) =>
    `      <li><a href="${home}seongsu/${start}/">${escapeMarkup(place(start).name)}에서 시작하기</a></li>`,
);
await writeFile(
  join(output, '404.html'),
  `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="robots" content="noindex" />
    <link rel="icon" type="image/svg+xml" href="${home}mark.svg" />
    <title>페이지를 찾을 수 없어요 | ${brand}</title>
    <style>
      body { margin: 0; background: #f9f6ee; color: #213e39; font: 1rem/1.65 system-ui, sans-serif; }
      main { max-width: 34rem; margin: 12vh auto 0; padding: 1.5rem; }
      a { color: #146e54; }
      li { margin-top: .5rem; }
    </style>
  </head>
  <body>
    <main>
      <a href="${home}">${brand}</a>
      <h1>페이지를 찾을 수 없어요</h1>
      <p><a href="${home}">홈에서 전국 지역을 다시 선택</a>하거나 성수의 출발지에서 시작해 보세요.</p>
      <ul>
${returnLinks.join('\n')}
      </ul>
    </main>
  </body>
</html>
`,
);

console.log(`정적 페이지와 공유 이미지 ${pages.length + 1}개, 사이트맵, robots.txt, 404 페이지를 생성했습니다.`);
