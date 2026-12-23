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

type Page = {
  path: string;
  start?: Origin;
  meet?: Pick;
  areaCode?: string;
  listName?: string;
  title: string;
  description: string;
};

const brand = '여기 옆, 플랜B';
const base = process.env.SITE_BASE || '/';
const site = new URL(base, 'https://kodaeung12.github.io');
const output = 'dist';
const rootPlaceholder = '<div id="root"></div>';
const metaPlaceholder = /<!-- page-meta -->[\s\S]*?<!-- \/page-meta -->/;

const pages: Page[] = [
  {
    path: '',
    title: brand + ' | 가려던 카페가 만석이라면?',
    description:
      '전국에서 가려던 카페를 고르세요. GenRank의 4주간 AI 추천 기록과 직선거리를 비교해 근처 카페 두 곳을 찾고 새 약속 장소를 공유할 수 있어요.',
  },
  ...origins.map((start) => {
    const venue = place(start);
    return {
      path: `seongsu/${start}/`,
      start,
      listName: `${venue.name} 근처 대안 카페`,
      title: `${venue.name} 근처 대안 카페 | ${brand}`,
      description: `${venue.name}에서 자리를 찾기 어렵다면, AI 한 곳이 반복해 언급한 근처 대안 카페와 직선거리를 지도에서 살펴보세요.`,
    };
  }),
  ...picks.map((meet) => {
    const venue = place(meet);
    return {
      path: `meet/${meet}/`,
      start: 'daelim' as const,
      meet,
      title: `${venue.name}에서 만나요 | ${brand}`,
      description: `${venue.fullAddr}. ${venue.desc}`,
    };
  }),
  ...areas.map(({ code, label, start }) => ({
    path: `area/${code}/`,
    start,
    areaCode: code,
    listName: `${label} 근처 대안 카페`,
    title: `${label} 카페가 만석일 때 갈 곳 | ${brand}`,
    description: `${label}에서 약속한 카페가 만석이라면, 근처 카페 후보와 직선거리를 확인하고 새 약속 장소를 공유하세요.`,
  })),
  {
    path: 'meet/',
    title: `전국 카페 약속 장소 공유 | ${brand}`,
    description: '친구가 공유한 전국 카페의 이름과 주소를 확인하고 지도에서 약속 장소를 찾아보세요.',
  },
];

function escapeMarkup(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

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

function metadata(page: Page) {
  const title = escapeMarkup(page.title);
  const description = escapeMarkup(page.description);
  const canonical = new URL(page.path, site);
  const url = escapeMarkup(canonical.href);
  const image = escapeMarkup(new URL('share.jpg', site).href);
  const schema = structuredData(page, canonical);
  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    page.start || !page.path
      ? `<link rel="canonical" href="${url}" />`
      : '<meta name="robots" content="noindex" />',
    '<meta property="og:type" content="website" />',
    '<meta property="og:locale" content="ko_KR" />',
    `<meta property="og:site_name" content="${brand}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="여기 옆, 플랜B 전국 카페 안내" />',
    '<meta name="twitter:card" content="summary_large_image" />',
  ];
  if (schema) {
    const json = JSON.stringify(schema).replaceAll('<', '\\u003c');
    tags.push(`<script type="application/ld+json">${json}</script>`);
  }
  return tags.join('\n    ');
}

const template = await readFile(join(output, 'index.html'), 'utf8');
if (!template.includes(rootPlaceholder) || !metaPlaceholder.test(template)) {
  throw new Error('Vite에서 생성한 HTML에서 정적 페이지의 삽입 위치를 찾지 못했습니다.');
}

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
  const html = template
    .replace(metaPlaceholder, () => metadata(page))
    .replace(rootPlaceholder, () => root + areaData);
  const directory = join(output, page.path);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'index.html'), html);
}

const sitemapEntries = pages
  .filter(({ path, start }) => !path || start !== undefined)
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

console.log(`정적 페이지 ${pages.length}개와 사이트맵, robots.txt, 404 페이지를 생성했습니다.`);
