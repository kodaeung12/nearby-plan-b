import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderToString } from 'react-dom/server';
import { App } from '../src/App';
import {
  areas,
  cafePath,
  origins,
  picks,
  place,
  dataset,
  planFor,
  meetPath,
  registerArea,
  span,
  type Origin,
  type Pick,
} from '../src/places';
import {
  areaPage,
  areasPage,
  base,
  cafePage,
  cafePages,
  brand,
  escapeMarkup,
  metadata,
  site,
  sitemap,
  startPage,
  togetherPage,
  type SharePage,
} from './page-meta';
import { areaIndex, moreLinks, notFound, plain, trail } from './links';
import { ifFull } from '../src/forkScene';
import { splitPlan } from '../src/scout';
import { weeklyCalendar } from './calendar';
import { writeShareImage } from './share-image';
import { writeTogether } from './together-build';

type Page = SharePage & {
  start?: Origin;
  meet?: Pick;
  areaCode?: string;
  cafe?: boolean;
  listName?: string;
};

const output = 'dist';
const rootPlaceholder = '<div id="root"></div>';
const metaPlaceholder = /<!-- page-meta -->[\s\S]*?<!-- \/page-meta -->/;

// Whether a district's default plan is far can only be told once its cafes are known.
const areaRows = new Map<string, string>();
for (const { code } of areas) {
  const data = await readFile(join('public', 'korea', `${code}.json`), 'utf8');
  registerArea(code, JSON.parse(data));
  areaRows.set(code, data);
}

const featured = cafePages();

const pages: Page[] = [
  {
    path: '',
    title: `가려던 카페가 만석이라면? | ${brand}`,
    description:
      '전국에서 가려던 카페를 골라 보세요. GenRank의 4주간 AI 추천 기록과 직선거리로 근처 두 곳을 골라요. 친구와 한 곳씩 나눠 확인하고 자리 잡은 곳의 지도를 보내요.',
    card: { headline: ['가려던 카페가', '만석이라면?'], caption: '친구와 한 곳씩 나눠 찾아요', map: 'alternatives' },
  },
  ...origins.map((start): Page => ({ path: `seongsu/${start}/`, start, ...startPage(start) })),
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
  ...areas.map((area): Page => ({
    path: `area/${area.code}/`,
    start: area.start,
    areaCode: area.code,
    ...areaPage(area),
  })),
  // One page per cafe that several AI services named. The district file is fetched on arrival, not embedded.
  ...featured.map((start): Page => ({ path: cafePath(start), start, cafe: true, ...cafePage(start) })),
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
    const list = {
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
    const steps = trail(page);
    return steps ? [list, steps] : list;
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

const homeFork = splitPlan('daelim');
const homeScene = homeFork ? [homeFork.start, ...homeFork.pair].map(place) : undefined;

const template = await readFile(join(output, 'index.html'), 'utf8');
if (!template.includes(rootPlaceholder) || !metaPlaceholder.test(template)) {
  throw new Error('Vite에서 생성한 HTML에서 정적 페이지의 삽입 위치를 찾지 못했습니다.');
}

await mkdir(join(output, 'share'), { recursive: true });
for (const page of pages) {
  let areaData = '';
  if (page.areaCode) {
    const rows = JSON.parse(areaRows.get(page.areaCode)!);
    // Hydrate a direct district visit without waiting for a second network request.
    const json = JSON.stringify(rows).replaceAll('<', '\\u003c');
    areaData = `<script type="application/json" id="area-data" data-code="${page.areaCode}">${json}</script>`;
  }
  let root = rootPlaceholder;
  if (!page.path) {
    const markup = renderToString(<App home start="daelim" base={base} />);
    root = `<div id="root" data-home>${markup}</div>` + moreLinks(page, featured);
  } else if (page.start) {
    const markup = renderToString(<App start={page.start} meet={page.meet} base={base} />);
    const meetAttribute = page.meet ? ` data-meet="${escapeMarkup(page.meet)}"` : '';
    root = `<div id="root" data-start="${escapeMarkup(page.start)}"${meetAttribute}>${markup}</div>` + moreLinks(page, featured);
  }
  const schema = structuredData(page, new URL(page.path, site));
  const html = template
    .replace(metaPlaceholder, () => metadata(page, schema))
    .replace(rootPlaceholder, () => root + areaData);
  const directory = join(output, page.path);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'index.html'), html);
  // A page about one cafe draws that cafe and its alternatives where they are.
  // The home page draws the scene it opens with: the Seongsu example, split between two.
  const spots = page.meet
    ? [place(page.meet)]
    : page.start && page.path
      ? [page.start, ...planFor(page.start).pair].map(place)
      : homeScene;
  await writeShareImage(
    output,
    page,
    spots,
    page.path || !homeScene
      ? undefined
      : homeScene.map((v, i) => (i ? (i > 1 ? '친구 ' : '나 ') + span(homeScene[0].id, v.id) : ifFull(v.short).join(' '))),
  );
}

await writeTogether(join(output, togetherPage.path), 'hosted');
await writeShareImage(output, togetherPage);

await writeFile(
  join(output, 'sitemap.xml'),
  sitemap(
    [...pages, togetherPage, areasPage].filter(({ noindex }) => !noindex).map(({ path }) => path),
    dataset.week,
  ),
);
await writeFile(
  join(output, 'robots.txt'),
  `User-agent: *\nAllow: /\nSitemap: ${new URL('sitemap.xml', site).href}\n`,
);

// The home page links to this file so visitors can put the weekly collection day in their calendar.
await writeFile(join(output, 'weekly.ics'), weeklyCalendar(dataset.week, site.href));

// An address that does not exist gets the top bar and the ways back in: the home page, the list of districts
// and the Seongsu starts. Like that list it is the same for every visitor and loads none of the app.
await writeFile(
  join(output, '404.html'),
  plain(template)
    .replace(
      metaPlaceholder,
      () => `<title>페이지를 찾을 수 없어요 | ${brand}</title>\n    <meta name="robots" content="noindex" />`,
    )
    .replace(rootPlaceholder, notFound),
);

await mkdir(join(output, areasPage.path), { recursive: true });
await writeFile(
  join(output, areasPage.path, 'index.html'),
  plain(template)
    .replace(metaPlaceholder, () => metadata(areasPage, trail(areasPage)))
    .replace(rootPlaceholder, areaIndex),
);
await writeShareImage(output, areasPage);

console.log(`정적 페이지와 공유 이미지 ${pages.length + 2}개, 사이트맵, robots.txt, 달력 파일, 404 페이지를 생성했습니다.`);
