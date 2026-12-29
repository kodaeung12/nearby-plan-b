import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { districtsIn, dotPath, miniMap, spread } from '../src/dotMap';
import { areaCode, cafesAround, listsToFetch, place, type Venue } from '../src/places';
import { brand, escapeMarkup, imageHeight, imagePath, imageWidth, type SharePage } from './page-meta';

const require = createRequire(import.meta.url);
const fonts = join(dirname(require.resolve('pretendard/package.json')), 'dist/public/static');
const fontOptions = {
  fontFiles: ['Pretendard-ExtraBold.otf', 'Pretendard-Medium.otf'].map((font) => join(fonts, font)),
  loadSystemFonts: false,
  defaultFontFamily: 'Pretendard',
};

const ink = '#173d34';
const lime = '#e7ecbb';
const orange = '#f49a56';
const cream = '#f8f2e5';

const streets = [
  'M695 201L820 245 879 231 962 239 1147 302',
  'M679 336L773 350 829 330 914 344 1018 374 1167 443',
  'M657 443L741 434 824 452 955 473 1135 541',
  'M718 521L770 401 788 304 817 139',
  'M837 561L863 464 895 396 918 301 960 140',
  'M976 584L1000 468 1018 375 1059 292 1098 151',
  'M1087 592L1103 514 1131 437 1174 322',
  'M759 192L942 173 1098 201 1170 220',
  'M651 270L724 279 788 303 874 281 984 312 1117 348 1179 350',
  'M724 486L826 505 906 512 979 547 1106 574',
];

function cup(x: number, y: number, fill: string, halo = false) {
  return `<g transform="translate(${x} ${y})">
    ${halo ? '<circle r="51" fill="#f8f2e5" fill-opacity=".25"/>' : ''}
    <circle cy="3" r="35" fill="${ink}" fill-opacity=".4"/>
    <circle r="34" fill="${fill}" stroke="${cream}" stroke-width="3"/>
    <path d="M-12-8h19v10a9.5 9.5 0 0 1-19 0zM7-6h4a4 4 0 1 1 0 8H7m-23 14h28M-7-15l2-4m5 4 2-4" fill="none" stroke="${ink}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
  </g>`;
}

function origin(x: number, y: number, fill = cream) {
  return `<circle cx="${x}" cy="${y}" r="12" fill="${ink}" stroke="${fill}" stroke-width="4"/>`;
}

function route(path: string, stroke: string) {
  return `<path d="${path}" fill="none" stroke="${ink}" stroke-width="10" stroke-linecap="round"/>
    <path d="${path}" fill="none" stroke="${stroke}" stroke-width="4" stroke-dasharray="4 9" stroke-linecap="round"/>`;
}

function routeMarkers(map: SharePage['card']['map']) {
  if (map === 'group') {
    return route('M771 280Q800 315 844 313T969 334', lime) +
      route('M821 461Q859 444 878 398T969 334', orange) +
      route('M1080 458Q1038 429 1037 387T969 334', cream) +
      origin(771, 280, lime) + origin(821, 461, orange) + origin(1080, 458) + cup(969, 334, lime, true);
  }
  if (map === 'meeting') {
    return route('M778 442Q859 458 877 393T980 309', lime) + origin(778, 442) + cup(980, 309, orange, true);
  }
  return route('M780 405Q832 400 850 337T944 268', orange) +
    route('M780 405Q846 420 896 411T1046 402', lime) +
    origin(780, 405) + cup(944, 268, orange, true) + cup(1046, 402, lime);
}

const panel = { x: 693, y: 64, w: 443, h: 502 };

// The page's own cafes at their coordinates, among the other registered cafes of the district.
// `spots` is the starting cafe and its two alternatives, or the one cafe to meet at.
// With `fork` the two alternatives are each reached from the start, and the three are named: the home page's scene.
function placedMap(spots: Venue[], fork?: string[]) {
  const map = miniMap(spots, { w: panel.w, h: panel.h, pad: 105, span: 320 });
  const onPanel = ([x, y]: readonly number[]) => [Math.round(x + panel.x), Math.round(y + panel.y)] as const;
  const placed = spots.map(map.project);
  // Cafes next door to each other would be drawn cup on cup, so the cups step aside and keep a line to their cafe.
  const marks = spread(placed, [18, 40, 40], panel).map(onPanel);
  const shown = new Set(spots.map((v) => v.id));
  // Every district's list is at hand while the pages are built, so cafes across a border are drawn too.
  const near = cafesAround(spots[0].id, [...listsToFetch(spots[0].id), ...districtsIn(map.bounds, areaCode(spots[0].id))])
    .filter((id) => !shown.has(id))
    .map(place);
  const dots = (rows: Venue[], stroke: string, width: number) => {
    const d = dotPath(rows.map(map.project).filter(map.inside));
    return d && `<path d="${d}" transform="translate(${panel.x} ${panel.y})" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>`;
  };
  const [start, b, c] = placed.map(onPanel);
  const [, cupB, cupC] = marks;
  const leg = (from: readonly [number, number], to: readonly [number, number], stroke: string) =>
    route(`M${from[0]} ${from[1]}L${to[0]} ${to[1]}`, stroke);
  const lead = (from: readonly [number, number], to: readonly [number, number]) =>
    Math.hypot(from[0] - to[0], from[1] - to[1]) < 2
      ? ''
      : `<path d="M${from[0]} ${from[1]}L${to[0]} ${to[1]}" stroke="${cream}" stroke-width="2.5"/><circle cx="${from[0]}" cy="${from[1]}" r="5" fill="${cream}"/>`;
  return dots(near.filter((v) => !v.active), '#4b7b70', 7) +
    dots(near.filter((v) => v.active > 0), '#9cc0a4', 10) +
    (b ? leg(start, b, orange) : '') +
    (b && c ? leg(fork ? start : b, c, lime) : '') +
    (b ? lead(b, cupB) : '') +
    (c ? lead(c, cupC) : '') +
    (b ? cup(cupB[0], cupB[1], orange, true) : cup(start[0], start[1], orange, true)) +
    (c ? cup(cupC[0], cupC[1], lime) : '') +
    // The start goes on last so that nothing covers it.
    (b ? origin(start[0], start[1]) : '') +
    (fork
      ? [start, cupB, cupC].map((at, i) => nameTag(fork[i], at, i ? 40 : 18, i > 0 && at[1] < start[1], [undefined, orange, lime][i])).join('')
      : '');
}

// A name card on the map panel, under its mark or above it, kept inside the panel.
// With `pill` the first word (나, 친구) sits in a pill of its cup's colour, as on the home page's scene.
function nameTag(text: string, [x, y]: readonly [number, number], radius: number, above: boolean, pill?: string) {
  const wide = (part: string) =>
    Array.from(part).reduce((sum, glyph) => sum + (/[가-힣]/.test(glyph) ? 23 : /\s/.test(glyph) ? 8 : 15), 0);
  const cut = pill ? text.indexOf(' ') : -1;
  const who = cut > 0 ? text.slice(0, cut) : '';
  const rest = who ? text.slice(cut + 1) : text;
  const badge = who ? wide(who) + 22 : 0;
  const width = (who ? 8 + badge + 10 : 16) + wide(rest) + 16;
  const left = Math.min(panel.x + panel.w - width - 12, Math.max(panel.x + 12, Math.round(x - width / 2)));
  const top = above ? y - radius - 58 : y + radius + 12;
  const words = `font-family="Pretendard" font-weight="800"`;
  return `<rect x="${left}" y="${top}" width="${width}" height="46" rx="15" fill="${cream}"/>` +
    (who
      ? `<rect x="${left + 8}" y="${top + 7}" width="${badge}" height="32" rx="16" fill="${pill}"/>
    <text x="${left + 8 + badge / 2}" y="${top + 31}" text-anchor="middle" ${words} font-size="21" fill="${pill === orange ? cream : ink}">${escapeMarkup(who)}</text>`
      : '') +
    `<text x="${left + (who ? 8 + badge + 10 : 16)}" y="${top + 32}" ${words} font-size="25" fill="${ink}">${escapeMarkup(rest)}</text>`;
}

function shareMap(map: SharePage['card']['map'], spots?: Venue[], fork?: string[]) {
  const frame = `<defs><clipPath id="map"><rect x="693" y="64" width="443" height="502" rx="37"/></clipPath></defs>
    <rect x="700" y="72" width="443" height="502" rx="37" fill="#dccdb3"/>`;
  if (spots?.length) {
    return `${frame}
    <g clip-path="url(#map)">
      <rect x="693" y="64" width="443" height="502" fill="${ink}"/>
      ${placedMap(spots, fork)}
    </g>`;
  }
  // The meeting page and the blank meeting link name no one cafe, so they keep a drawn map.
  return `${frame}
    <g clip-path="url(#map)">
      <rect x="693" y="64" width="443" height="502" fill="${ink}"/>
      <path d="M693 71H885L851 138 799 173 695 158ZM989 138L1136 93V239L1096 202 1010 188ZM702 459L738 465 745 516 708 560H693V488ZM1038 444L1097 465 1076 525 1019 513Z" fill="#28574a"/>
      <path d="M668 526Q747 565 823 536T971 529 1151 574" fill="none" stroke="#4b7b70" stroke-width="19"/>
      <path d="M668 526Q747 565 823 536T971 529 1151 574" fill="none" stroke="#73a292" stroke-width="2"/>
      <g fill="none" stroke="#50766a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${streets.map((d) => `<path d="${d}"/>`).join('')}</g>
      <path d="M690 375L775 380 844 373 911 387 980 410 1051 446 1169 477" fill="none" stroke="#8f9c80" stroke-width="4"/>
      <path d="M715 113H744m-14.5-14.5V127.5M1082 111h23m-11.5-11.5v23M1034 215h14m-7-7v14M758 236h14m-7-7v14" fill="none" stroke="#86a590" stroke-width="2" stroke-linecap="round"/>
      <circle cx="1020" cy="294" r="3" fill="#91af93"/><circle cx="1091" cy="347" r="3" fill="#91af93"/><circle cx="909" cy="475" r="3" fill="#91af93"/>
      ${routeMarkers(map)}
    </g>`;
}

function headline(text: string, y: number, color: string) {
  // Pretendard Hangul glyphs are about 0.86 em wide. Budget 1 em for other non-Latin glyphs.
  const units = Array.from(text).reduce((width, glyph) => width + (/\s/.test(glyph) ? 0.28 : /[A-Za-z0-9]/.test(glyph) ? 0.65 : /[가-힣]/.test(glyph) ? 0.88 : 1), 0);
  const size = Math.min(80, Math.floor(595 / units));
  return `<text x="70" y="${y}" font-size="${size}" font-weight="800" fill="${color}">${escapeMarkup(text)}</text>`;
}

export async function writeShareImage(output: string, page: SharePage, spots?: Venue[], fork?: string[]) {
  const { card } = page;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${imageWidth}" height="${imageHeight}">
    <rect width="1200" height="630" fill="${cream}"/>
    <rect x="31" y="31" width="1138" height="568" rx="54" fill="none" stroke="#ded2bc" stroke-width="2"/>
    ${shareMap(card.map, spots, fork)}
    <g font-family="Pretendard">
      <rect x="71" y="86" width="36" height="36" rx="11" fill="${ink}"/>
      <path d="M89 117c-3-5-11-12-11-17a11 11 0 1 1 22 0c0 5-8 12-11 17z" fill="${orange}"/>
      <path d="M84 97h8v4a4 4 0 0 1-8 0z" fill="${cream}"/>
      <path d="M92 98h2a2 2 0 0 1 0 4h-2" fill="none" stroke="${cream}" stroke-width="1.3"/>
      <text x="118" y="114" font-size="28" font-weight="800" fill="${ink}">${brand}</text>
      ${headline(card.headline[0], 273, ink)}
      ${headline(card.headline[1], 365, '#21604c')}
      <path d="M72 418h544" stroke="#d8c9af" stroke-width="2"/>
      <circle cx="83" cy="475" r="8" fill="${orange}"/>
      <text x="104" y="486" font-size="33" font-weight="500" fill="${ink}">${escapeMarkup(card.caption)}</text>
    </g>
  </svg>`;
  const png = new Resvg(svg, { font: fontOptions }).render().asPng();
  await writeFile(join(output, imagePath(page)), png);
}
