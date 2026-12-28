import { areas, areaVenues, dataset, distance, farLegs, isOrigin, metres, place, planFor, type Origin } from '../src/places';

export const brand = '여기 옆, 플랜B';
export const base = process.env.SITE_BASE || '/';
export const publishedSite = new URL('https://kodaeung12.github.io/nearby-plan-b/');
export const site = process.env.SITE_BASE ? new URL(base, publishedSite.origin) : publishedSite;
export const imageWidth = 1200;
export const imageHeight = 630;

export type SharePage = {
  path: string;
  title: string;
  description: string;
  noindex?: boolean;
  card: {
    headline: [string, string];
    caption: string;
    map: 'alternatives' | 'meeting' | 'group';
  };
};

export const togetherPage: SharePage = {
  path: 'together/',
  title: `성수동에서 친구와 만날 카페 찾기 | ${brand}`,
  description: '성수동에서 친구별 출발지를 고르고 GenRank 4주 추천 기록을 바탕으로 만날 카페를 찾아보세요. 가장 먼 친구의 직선거리와 일행 전체의 직선거리 합계를 비교해요.',
  card: {
    headline: ['성수동에서', '어디로 모일까?'],
    caption: '친구별 직선거리를 비교해요',
    map: 'group',
  },
};

type ListPage = Omit<SharePage, 'path'> & { listName: string };

// Past the wording limit the title, description and share image stop calling the plan nearby, as the page itself does.
const farStart = (start: Origin) => farLegs(start, planFor(start).pair).length > 0;

export function startPage(start: Origin): ListPage {
  const { name } = place(start);
  const far = farStart(start);
  const tail = far ? '대신 갈 카페' : '근처 대안 카페';
  return {
    listName: `${name} ${tail}`,
    title: `${name} ${tail} | ${brand}`,
    description: `${name}에서 자리를 찾기 어렵다면, AI 한 곳이 반복해 언급한 ${far ? '' : '근처 '}대안 카페와 직선거리를 지도에서 살펴보세요.`,
    card: { headline: [name, tail], caption: '거리와 AI 추천 기록을 비교해요', map: 'alternatives' },
  };
}

// The GenRank questions a district's recorded cafes are matched to, the one with the most cafes first.
// Five districts have two: a neighbourhood question and its city's.
function areaQuestions(code: string) {
  const tally = new Map<string, number>();
  for (const id of areaVenues(code)) {
    const { active, question } = place(id);
    if (active && question) tally.set(question, (tally.get(question) || 0) + 1);
  }
  return [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([question]) => question);
}

// The district's rows have to be registered before this is called.
export function areaPage({ code, label, start, count, ai }: {
  code: string;
  label: string;
  start: Origin;
  count: number;
  ai: number;
}): ListPage {
  const near = farStart(start) ? '' : '근처 ';
  const cafes = `${label} 카페 ${count.toLocaleString('ko-KR')}곳`;
  const questions = areaQuestions(code).map((question) => `‘${question}’`).join(', ');
  // Each district's description opens with its own counts, so no two read the same.
  const record = ai && questions
    ? `${cafes} 중 ${ai.toLocaleString('ko-KR')}곳에 GenRank의 4주 AI 추천 기록(${questions})이 있어요.`
    : `${cafes}에는 연결된 AI 추천 기록이 없어 직선거리로 골라요.`;
  return {
    listName: `${label} ${near}대안 카페`,
    title: `${label} 카페가 만석일 때 갈 곳 | ${brand}`,
    description: `${record} 약속한 카페가 만석이라면, ${near}카페 후보와 직선거리를 확인하고 새 약속 장소를 공유해 보세요.`,
    card: { headline: [label, '카페가 만석일 때'], caption: `${near}카페 두 곳을 찾아봐요`, map: 'alternatives' },
  };
}

// A cafe that at least this many of the six services named gets a page of its own.
// All 2,066 recorded cafes would add about 177 MB of pages and share images to each deploy (86 KB a cafe).
export const cafePageServices = 3;

// Every district's rows have to be registered before this is called.
export function cafePages() {
  return areas
    .flatMap(({ code }) => areaVenues(code))
    .filter((id) => isOrigin(id) && place(id).active >= cafePageServices);
}

const period = dataset.weeks[0].replaceAll('-', '.') + '–' + dataset.week.slice(5).replace('-', '.');
// Whether the last syllable of a Korean name ends in a consonant, for 을/를.
const object = (name: string) => {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  return name + (code >= 0 && code <= 11171 ? (code % 28 ? '을' : '를') : '');
};

export function cafePage(start: Origin): ListPage {
  const { name, areaLabel, active, question } = place(start);
  const [b, c] = planFor(start).pair.map(place);
  const near = farStart(start) ? '' : '근처 ';
  const tail = `만석일 때 갈 ${near}카페`;
  return {
    listName: `${name} ${tail}`,
    title: `${name} ${tail} | ${brand}`,
    description:
      `${areaLabel} ${name}에 자리가 없을 때 갈 두 곳: ${b.name}(직선 ${metres(distance(start, b.id))}), ${c.name}. ` +
      `${period} GenRank 기록에서 AI ${active}곳이 ${object(name)} 언급했어요(‘${question}’).`,
    card: { headline: [name, tail], caption: `AI ${active}곳 언급 · ${near}두 곳`, map: 'alternatives' },
  };
}

export function escapeMarkup(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function imagePath(page: SharePage) {
  return `share/${page.path ? page.path.slice(0, -1).replaceAll('/', '-') : 'home'}.png`;
}

export function metadata(page: SharePage, schema?: object, siteUrl = site) {
  const title = escapeMarkup(page.title);
  const description = escapeMarkup(page.description);
  const url = escapeMarkup(new URL(page.path, siteUrl).href);
  const image = escapeMarkup(new URL(imagePath(page), siteUrl).href);
  const imageAlt = escapeMarkup(`${brand} · ${page.card.headline.join(' ')} · ${page.card.caption}`);
  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    page.noindex
      ? '<meta name="robots" content="noindex" />'
      : `<link rel="canonical" href="${url}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:locale" content="ko_KR" />',
    `<meta property="og:site_name" content="${brand}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${image}" />`,
    '<meta property="og:image:type" content="image/png" />',
    `<meta property="og:image:width" content="${imageWidth}" />`,
    `<meta property="og:image:height" content="${imageHeight}" />`,
    `<meta property="og:image:alt" content="${imageAlt}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:image:alt" content="${imageAlt}" />`,
  ];
  if (schema) {
    const json = JSON.stringify(schema).replaceAll('<', '\\u003c');
    tags.push(`<script type="application/ld+json">${json}</script>`);
  }
  return tags.join('\n    ');
}

// A page changes when a new measured week is published, so that week is given as its last modification date.
export function sitemap(paths: string[], lastmod: string, siteUrl = site) {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(lastmod)) throw new Error('사이트맵 날짜 형식을 확인하세요.');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...paths.map(
      (path) => `  <url><loc>${escapeMarkup(new URL(path, siteUrl).href)}</loc><lastmod>${lastmod}</lastmod></url>`,
    ),
    '</urlset>',
    '',
  ].join('\n');
}
