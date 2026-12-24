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
