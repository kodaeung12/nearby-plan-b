import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderToString } from 'react-dom/server';
import { App } from '../src/App';
import { origins, picks, place, type Origin, type Pick } from '../src/places';

type Page = {
  path: string;
  start: Origin;
  meet?: Pick;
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
    start: 'daelim',
    title: brand + ' | 성수 카페가 만석일 때 갈 곳',
    description:
      '대림창고, 어니언 성수, 브루크 성수가 만석이라면? AI 한 곳만 반복해 언급한 근처 카페 두 곳을 지도로 보고 새 약속 장소를 공유하세요.',
  },
  ...origins.map((start) => {
    const venue = place(start);
    return {
      path: `seongsu/${start}/`,
      start,
      title: `${venue.name} 근처 대안 카페 | ${brand}`,
      description: `${venue.name}에서 자리를 찾기 어렵다면, 근처의 대안 카페 두 곳을 지도에서 살펴보세요.`,
    };
  }),
  ...picks.map((meet) => {
    const venue = place(meet);
    return {
      path: `meet/${meet}/`,
      start: 'daelim' as const,
      meet,
      title: `${venue.name}에서 만나요 | ${brand}`,
      description: `서울 성동구 ${venue.addr}. ${venue.desc}`,
    };
  }),
];

function escapeMarkup(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function metadata(page: Page) {
  const title = escapeMarkup(page.title);
  const description = escapeMarkup(page.description);
  const url = escapeMarkup(new URL(page.path, site).href);
  const image = escapeMarkup(new URL('share.jpg', site).href);
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:locale" content="ko_KR" />',
    `<meta property="og:site_name" content="${brand}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="여기 옆, 플랜B 성수 카페 안내" />',
    '<meta name="twitter:card" content="summary_large_image" />',
  ].join('\n    ');
}

const template = await readFile(join(output, 'index.html'), 'utf8');
if (!template.includes(rootPlaceholder) || !metaPlaceholder.test(template)) {
  throw new Error('Vite에서 생성한 HTML에서 정적 페이지의 삽입 위치를 찾지 못했습니다.');
}

for (const page of pages) {
  const markup = renderToString(<App start={page.start} meet={page.meet} base={base} />);
  const meetAttribute = page.meet ? ` data-meet="${page.meet}"` : '';
  const root = `<div id="root" data-start="${page.start}"${meetAttribute}>${markup}</div>`;
  const html = template
    .replace(metaPlaceholder, () => metadata(page))
    .replace(rootPlaceholder, () => root);
  const directory = join(output, page.path);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'index.html'), html);
}

const sitemapEntries = pages.map(
  ({ path }) => `  <url><loc>${escapeMarkup(new URL(path, site).href)}</loc></url>`,
);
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
      <p>홈으로 돌아가거나 성수의 출발지를 골라주세요.</p>
      <ul>
${returnLinks.join('\n')}
      </ul>
    </main>
  </body>
</html>
`,
);

console.log(`정적 페이지 ${pages.length}개와 사이트맵, robots.txt, 404 페이지를 생성했습니다.`);
