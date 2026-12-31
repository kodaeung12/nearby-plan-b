import catalog from '../data/areas.json';
import snapshot from '../data/published.json';
import neighborCafes from './neighborCafes.json';
import { hasCafeName } from './cafeName';
export const dataset = snapshot;
export const genrank = 'https://www.genrank.com/ko-kr/q/' + dataset.slug;
export const origins = ['daelim', 'onion', 'brook'] as const;
export const picks = ['haerye', 'thousand', 'brewing', 'standard', 'farben'] as const;
export type Origin = string;
export type Pick = string;
export type Key = string;
export const verifiedDate = '2026.12.23';
export const storeDate = '2026.09.30';
export const registerSource = 'https://www.data.go.kr/data/15083033/fileData.do';
export const areas = catalog.areas;
export const areaByCode = new Map(areas.map((a) => [a.code, a]));
const isPresetOrigin = (s: unknown): boolean => origins.some((x) => x === s);
export const isLocal = (s: unknown): boolean => isPresetOrigin(s) || picks.some((x) => x === s);
export const areaCode = (id: string) => (isLocal(id) ? '11200' : id.slice(0, 5));
const registered = new Map<string, Venue>();
const groups = new Map<string, string[]>();
const requests = new Map<string, Promise<void>>();
function isNamedVenue(id: string) {
  const venue = registered.get(id);
  return !!venue && hasCafeName(venue.name);
}
export const isOrigin = (s: unknown): s is string =>
  typeof s === 'string' && (isLocal(s) || isNamedVenue(s));
export const isPick = (s: unknown): s is string =>
  typeof s === 'string' && (picks.some((x) => x === s) || isNamedVenue(s));
export const isKey = (s: unknown): s is string => isOrigin(s) || isPick(s);
export const validCode = (s: string) => areaByCode.has(s);
export const tokenCode = (s: string) =>
  /^\d{5}-[0-9a-f]{10}$/.test(s) && validCode(areaCode(s)) ? areaCode(s) : '';
export type Area = (typeof areas)[number];
type Meta = {
  entity: string;
  name: string;
  short: string;
  addr: string;
  lat: number;
  lon: number;
  desc: string;
  feature: string;
  ref: string;
  picture: number;
  location: string;
};
const info: Record<Key, Meta> = {
  daelim: {
    entity: '9aa11f2c-e847-4978-afe4-29caa3cf8650',
    name: '대림창고',
    short: '대림창고',
    addr: '성수이로 78',
    lat: 37.5417,
    lon: 127.0564,
    desc: '붉은 벽돌 창고를 개조한 갤러리 카페',
    feature: '갤러리 카페',
    picture: 3,
    ref: 'https://map.naver.com/p/entry/place/37910590',
    location: '37910590',
  },
  onion: {
    entity: '294ce034-8b14-44e8-a002-3ace4b88fbec',
    name: '어니언 성수',
    short: '어니언 성수',
    addr: '아차산로9길 8',
    lat: 37.5446909,
    lon: 127.0581051,
    desc: '오래된 공장에 자리 잡은 베이커리 카페',
    feature: '베이커리',
    picture: 2,
    ref: 'https://www.onionkr.com/artfinger/offline.html?cate_no=26',
    location: '38561949',
  },
  brook: {
    entity: '22f281b6-d271-49c6-8e26-ca9032f4cffc',
    name: '브루크 성수',
    short: '브루크 성수',
    addr: '뚝섬로15길 29-1',
    lat: 37.5391941,
    lon: 127.061911,
    desc: '티라미수와 아인슈페너를 맛볼 수 있는 카페',
    feature: '티라미수',
    picture: 0,
    ref: 'https://map.naver.com/p/entry/place/1085945481',
    location: '1085945481',
  },
  haerye: {
    entity: '7e148697-9e1e-4ef9-8517-68685d4e35ae',
    name: '클래식 해례커피 성수본점',
    short: '해례커피',
    addr: '연무장길 28-20',
    lat: 37.54285017790419,
    lon: 127.05221104826033,
    desc: '연무장길 안쪽에서 해례 라테 한 잔 어때요?',
    feature: '시그니처 라테',
    picture: 0,
    ref: 'https://haeryecoffee.com/location',
    location: '1870682567',
  },
  thousand: {
    entity: 'c256f861-869b-4a45-b99a-0b70cf47ab45',
    name: '따우전드 성수점',
    short: '따우전드',
    addr: '연무장1길 7',
    lat: 37.54464,
    lon: 127.05032,
    desc: '미국식 파이를 나눠 먹고 싶을 때 들러보세요.',
    feature: '아메리칸 파이',
    picture: 1,
    ref: 'https://thousandpie.com/',
    location: '1119830792',
  },
  brewing: {
    entity: 'eb79fe15-d04a-4176-a33e-de2c4d8b2d9c',
    name: '브루잉 세레모니',
    short: '브루잉 세레모니',
    addr: '연무장5가길 22-1',
    lat: 37.5432867,
    lon: 127.0551776,
    desc: '커피를 내리는 과정까지 즐길 수 있는 곳이에요.',
    feature: '브루잉 커피',
    picture: 2,
    ref: 'https://map.naver.com/p/entry/place/1613470297',
    location: '1613470297',
  },
  standard: {
    entity: '80ff46db-4b96-4c30-8b0b-204678d4c2b1',
    name: '스탠다드브레드 성수',
    short: '스탠다드브레드',
    addr: '성수이로18길 37',
    lat: 37.5416005,
    lon: 127.0612036,
    desc: '식빵이나 수플레 토스트를 곁들이기 좋아요.',
    feature: '베이커리',
    picture: 2,
    ref: 'https://litt.ly/standardbread_official',
    location: '1720159258',
  },
  farben: {
    entity: '82f120a3-0ae6-490d-b5eb-5438a6611e6d',
    name: '파벤',
    short: '파벤',
    addr: '성수이로 65',
    lat: 37.5410259,
    lon: 127.0555175,
    desc: '파벤치오와 호지차 밀크가 궁금하다면 여기예요.',
    feature: '파벤치오',
    picture: 3,
    ref: 'https://map.naver.com/p/entry/place/1825800661',
    location: '1825800661',
  },
};
export type Venue = Meta & {
  id: string;
  item: (typeof dataset.places)[number];
  active: number;
  count: number;
  model: string;
  qualified: boolean;
  mapUrl: string;
  areaLabel: string;
  fullAddr: string;
  slug: string;
  question: string;
  dong: string;
};
export function place(id: Key): Venue {
  const national = registered.get(id);
  if (national) return national;
  if (!isLocal(id)) throw Error('등록되지 않은 장소예요.');
  const v = info[id];
  const item = dataset.places.find((r) => r.id === v.entity);
  if (!item) throw new Error('등록 장소와 게시본을 대조해 주세요. ' + id);
  const active = item.counts.filter((n) => n > 0).length;
  const count = Math.max(...item.counts);
  const model = dataset.models[item.counts.indexOf(count)];
  const qualified = active === 1 && count >= 2 && item.extra === 0;
  const mapUrl = 'https://map.naver.com/p/entry/place/' + v.location;
  return {
    ...v,
    id,
    item,
    active,
    count,
    model,
    qualified,
    mapUrl,
    areaLabel: '서울 성수동',
    fullAddr: '서울 성동구 ' + v.addr,
    slug: dataset.slug,
    question: dataset.question,
    dong: '성수동',
  };
}

type Evidence = [string, string, string, number[], number, number[][] | null];
type Row = [string, string, string, number, number, string, string, Evidence?];
const questions: Record<string, string> = catalog.questions;
export const questionCount = Object.keys(questions).length;
function registerVenue(zone: Area, [token, name, addr, lat, lon, dong, cat, e]: Row) {
  const id = zone.code + '-' + token;
  if (!tokenCode(id) || !Number.isFinite(lat) || !Number.isFinite(lon))
    throw Error('주소를 확인할 수 없어요.');
  const [slug, entity, sourceName, counts, extra, weekly] = e || ['', '', '', [], 0, null];
  const active = counts.filter(Boolean).length;
  const count = active ? Math.max(...counts) : 0;
  const model = dataset.models[counts.indexOf(count)] || '';
  const qualified = active === 1 && count >= 2 && !extra;
  const short = name.length > 8 ? name.slice(0, 7) + '…' : name;
  const mapUrl = 'https://map.naver.com/p/search/' + encodeURIComponent(name + ' ' + addr);
  const picture =
    cat === '빵/도넛' ? 2 : cat === '카페' ? (parseInt(token[0], 16) % 2 === 0 ? 0 : 3) : 1;
  registered.set(id, {
    id,
    name,
    addr,
    fullAddr: addr,
    lat,
    lon,
    dong,
    short,
    entity,
    areaLabel: zone.label,
    item: { id: entity, name: sourceName, counts, extra, weekly: weekly || [] },
    active,
    count,
    model,
    qualified,
    mapUrl,
    picture,
    location: '',
    ref: mapUrl,
    feature: dong || cat,
    desc: zone.label + ' · ' + cat,
    slug: slug ? 'places-cafes--' + slug : '',
    question: questions[slug] || '',
  });
  return id;
}

const neighborhood = new Map<string, string[]>();
for (const [code, row, neighboringCodes] of neighborCafes as unknown as [string, Row, string[]][]) {
  const zone = areaByCode.get(code);
  if (!zone) throw Error('지역 정보가 맞지 않아요.');
  const id = registerVenue(zone, row);
  for (const neighbor of neighboringCodes) {
    const ids = neighborhood.get(neighbor) || [];
    ids.push(id);
    neighborhood.set(neighbor, ids);
  }
}

// Every registered cafe a drawing of this cafe's surroundings may show: its district's, the recorded ones just over
// the border, and all of any other district named, as far as that district's list has been fetched.
// A preset Seongsu cafe comes with the bundle and its district's list does not, so that list is asked for by code
// like a neighbour's. The first HTML is then drawn from what the browser holds when it takes the page over.
export function cafesAround(id: Key, districts: readonly string[] = []) {
  const code = areaCode(id);
  const own = isLocal(id) ? [] : areaVenues(code);
  return [...new Set([...own, ...(neighborhood.get(code) || []), ...districts.flatMap(areaVenues)])];
}
export const listsToFetch = (id: Key) => (isLocal(id) ? [areaCode(id)] : []);
export function registerArea(code: string, rows: Row[]) {
  if (groups.has(code)) return;
  const zone = areaByCode.get(code);
  if (!zone || !Array.isArray(rows) || rows.length !== zone.count)
    throw Error('지역 정보가 맞지 않아요.');
  groups.set(
    code,
    rows.map((row) => registerVenue(zone, row)),
  );
}
export function areaVenues(code: string) {
  return groups.get(code) || [];
}
export function loadArea(base: string, code: string): Promise<void> {
  if (groups.has(code)) return Promise.resolve();
  if (!validCode(code)) return Promise.reject(Error('지역을 확인해 주세요.'));
  const existing = requests.get(code);
  if (existing) return existing;
  const request = fetch(base + 'korea/' + code + '.json')
    .then((r) => {
      if (!r.ok) throw Error('지역을 불러오지 못했어요.');
      return r.json();
    })
    .then((rows) => registerArea(code, rows))
    .finally(() => requests.delete(code));
  requests.set(code, request);
  return request;
}
// AI services that named a cafe in the latest week, against the week before it.
export type WeekChange = { now: string[]; gained: string[]; lost: string[] };
export const sinceChange = (before: string[], now: string[]): WeekChange => ({
  now,
  gained: now.filter((model) => !before.includes(model)),
  lost: before.filter((model) => !now.includes(model)),
});
export function weekChange(v: Venue): WeekChange | undefined {
  const rows = v.item.weekly;
  if (!v.active || rows.length !== dataset.weeks.length) return;
  const named = (row: number[]) => dataset.models.filter((_, index) => row[index] > 0);
  return sinceChange(named(rows[rows.length - 2]), named(rows[rows.length - 1]));
}
export function changeText({ now, gained, lost }: WeekChange, before = '한 주 전') {
  const same = before + '과 같아요';
  const count = now.length ? '지금 AI ' + now.length + '곳' : '이 주엔 언급이 없어요';
  if (gained.length && lost.length)
    return gained.join(', ') + '가 새로 언급했고 ' + lost.join(', ') + ' 답에서 빠졌어요 · ' + count;
  if (gained.length) return gained.join(', ') + '가 새로 언급했어요 · ' + count;
  if (lost.length) return lost.join(', ') + ' 답에서 빠졌어요 · ' + count;
  return (now.length ? now.join(', ') + ' 언급' : count) + ' · ' + same;
}
// The Seongsu question as a whole: cafes named in the latest week, and how many of them the week before lacked.
export function weekNews() {
  const named = (row: number[]) => row.some((count) => count > 0);
  const last = dataset.weeks.length - 1;
  const latest = dataset.places.filter((item) => named(item.weekly[last]));
  const before = dataset.places.filter((item) => named(item.weekly[last - 1]));
  return {
    now: latest.length,
    fresh: latest.filter((item) => !before.includes(item)).length,
    gone: before.filter((item) => !latest.includes(item)).length,
  };
}
// How little the services agree on the Seongsu question over the four weeks:
// cafes any of the six named, cafes only one of the six named, how many of those a service
// outside the six also named, and the longest single list.
export function answerSpread() {
  const services = (counts: number[]) => counts.filter((count) => count > 0).length;
  const named = dataset.places.filter((item) => services(item.counts) > 0);
  const perService = dataset.models.map((_, index) => named.filter((item) => item.counts[index] > 0).length);
  const widest = Math.max(...perService);
  const solo = named.filter((item) => services(item.counts) === 1);
  return {
    named: named.length,
    solo: solo.length,
    soloOutside: solo.filter((item) => item.extra > 0).length,
    widest,
    widestModel: dataset.models[perService.indexOf(widest)],
  };
}
// The same count for one district outside Seongsu, over the cafes of its list that carry a GenRank record. Its question
// named more cafes than the store register could match, so these are the recorded ones and not every cafe named.
// Five districts have two questions. A cafe found under the neighbourhood's was not looked up under the city's, so the
// two do not add up, and only the question with the most cafes is counted.
// Under `spreadLimit` cafes there is too little to tell. The district's rows have to be registered before this is called.
export const spreadLimit = 5;
export function areaSpread(code: string) {
  if (code === areaCode(origins[0])) return;
  const byQuestion = new Map<string, Venue[]>();
  for (const venue of areaVenues(code).map(place)) {
    if (!venue.active || !venue.slug) continue;
    byQuestion.set(venue.slug, [...(byQuestion.get(venue.slug) || []), venue]);
  }
  const [most] = [...byQuestion.values()].sort((a, b) => b.length - a.length || a[0].slug.localeCompare(b[0].slug));
  if (!most || most.length < spreadLimit) return;
  const solo = most.filter((venue) => venue.active === 1).length;
  if (!solo) return;
  const { areaLabel, question } = most[0];
  return { label: areaLabel, question, link: questionLink(most[0]), named: most.length, solo, several: byQuestion.size > 1 };
}
export const weekLabel = (week: string = dataset.week) => week.slice(5).replace('-', '.') + ' 주';
// The home page offers the last start again. Only the place ID, its public name and area,
// and which AI services named it in the week on screen are kept.
export const lastStartKey = 'nearby-plan-b:last-start';
export type LastStart = { id: string; name: string; label: string; week?: string; now?: string[] };
export function lastStart(id: Origin): LastStart {
  const venue = place(id);
  const change = weekChange(venue);
  return {
    id,
    name: venue.name,
    label: venue.areaLabel,
    ...(change && { week: dataset.week, now: change.now }),
  };
}
export function readLastStart(raw: string | null): LastStart | undefined {
  try {
    const { id, name, label, week, now } = JSON.parse(raw || 'null') ?? {};
    const text = (value: unknown): value is string =>
      typeof value === 'string' && value.length > 0 && value.length <= 80;
    if (typeof id !== 'string' || !(isPresetOrigin(id) || tokenCode(id)) || !text(name) || !text(label)) return;
    const seen =
      typeof week === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(week) &&
      Array.isArray(now) &&
      now.every((model) => dataset.models.includes(model));
    return { id, name, label, ...(seen && { week, now }) };
  } catch {
    return;
  }
}
export const questionLink = (v: Venue) =>
  v.slug ? 'https://www.genrank.com/ko-kr/q/' + v.slug : 'https://www.genrank.com/ko-kr/';
export const meetPath = (id: string) =>
  picks.some((pick) => pick === id) ? 'meet/' + id + '/' : 'meet/?id=' + id;
export const originPath = (id: string) =>
  isPresetOrigin(id)
    ? 'seongsu/' + id + '/'
    : 'area/' + areaCode(id) + '/' + (areaByCode.get(areaCode(id))?.start === id ? '' : '?from=' + id);
// A cafe that several AI services named has a page of its own at this address (see scripts/page-meta.ts).
// Links made in the app keep using originPath, so an address shared earlier never changes.
export const cafePath = (id: string) => 'cafe/' + id + '/';
export function fromUrl(base: string) {
  const [kind, part] = location.pathname.slice(base.length).split('/');
  const params = new URLSearchParams(location.search);
  const code = kind === 'area' ? part : '';
  if (code && areaByCode.has(code)) {
    const from = params.get('from') || '';
    const manual = code === '11200' && picks.some((id) => id === from);
    const national = tokenCode(from) === code && isOrigin(from) && areaVenues(code).includes(from);
    return manual || national ? from : areaByCode.get(code)!.start;
  }
  if (kind === 'cafe' && tokenCode(part) && isOrigin(part)) return part;
  return kind === 'seongsu' && isPresetOrigin(part) ? part : 'daelim';
}
// A link whose ?from= names a cafe this district does not have opens the district's default start.
// The screen says so instead of showing another cafe without a word.
export function lostStart(base: string) {
  const [kind, code] = location.pathname.slice(base.length).split('/');
  const from = new URLSearchParams(location.search).get('from');
  return kind === 'area' && areaByCode.has(code) && !!from && fromUrl(base) !== from;
}
export function distance(a: Key, b: Key) {
  const x = place(a),
    y = place(b),
    d = Math.PI / 180;
  return (
    12742000 *
    Math.asin(
      Math.sqrt(
        Math.sin(((x.lat - y.lat) * d) / 2) ** 2 +
          Math.cos(x.lat * d) * Math.cos(y.lat * d) * Math.sin(((x.lon - y.lon) * d) / 2) ** 2,
      ),
    )
  );
}
export const metres = (value: number) => {
  // 995 m rounds up to a full kilometre, so it uses the same unit as 1,000 m.
  const rounded = Math.max(1, Math.round(value / 10)) * 10;
  return rounded >= 1000 ? (value / 1000).toFixed(1) + 'km' : rounded + 'm';
};
export const span = (a: Key, b: Key) => metres(distance(a, b));
export const dateLabel = dataset.week.replaceAll('-', '.');
// A new week is normally published within ten days of its date. Past three weeks the screens say the record is old.
export const staleAfterDays = 21;
export const isStale = (now: number, week: string = dataset.week) =>
  Math.floor((now - Date.parse(week + 'T00:00:00+09:00')) / 86400000) > staleAfterDays;
export const areaMap = (key: Key) =>
  'https://map.naver.com/p/search/' + encodeURIComponent(place(key).fullAddr + ' 주변 카페');
export type Plan = { start: Origin; pair: [Pick, Pick]; step: number };
export function routeTotal(start: Key, pair: Pick[]) {
  return pair.reduce((sum, x, i) => sum + distance(i ? pair[i - 1] : start, x), 0);
}
// A stop farther than this in a straight line is not called "nearby" on screen.
// The 1.4 km below is how far the search looks, not how far counts as close.
export const nearLimit = 500;
export function farLegs(current: Key, left: readonly Pick[]) {
  return left
    .map((to, i) => ({ from: i ? left[i - 1] : current, to }))
    .map((leg) => ({ ...leg, metres: distance(leg.from, leg.to) }))
    .filter((leg) => leg.metres > nearLimit);
}
const combinations = new Map<string, [string, string][]>();
const nearbyRadius = 1400;

function nearbyVenues(start: string, pool: readonly string[], includeIneligible = false) {
  const origin = place(start);
  return pool
    .filter((id) => id !== start && (includeIneligible || isOrigin(id)))
    .map((id) => ({ id, d: distance(start, id), v: place(id) }))
    .filter(({ v, d }) => d >= 15 && v.fullAddr !== origin.fullAddr && v.name !== origin.name)
    .sort((a, b) => a.d - b.d);
}

type NearbyVenue = ReturnType<typeof nearbyVenues>[number];
const evidenceRank = (v: Venue) => (v.qualified ? 0 : v.active ? 1 : 2);
const comparePriority = (a: NearbyVenue, b: NearbyVenue) =>
  Number(a.d > nearbyRadius) - Number(b.d > nearbyRadius) || evidenceRank(a.v) - evidenceRank(b.v);

function canPair(a: NearbyVenue, b: NearbyVenue, leg: number) {
  return a.v.addr !== b.v.addr && a.v.name !== b.v.name && leg >= 15;
}

function candidatePairs(shortlist: NearbyVenue[], distanceOrder = false) {
  const pairs: [string, string][] = [];
  for (let i = 0; i < shortlist.length - 1; i++) {
    const a = shortlist[i];
    for (let j = i + 1; j < shortlist.length; j++) {
      const b = shortlist[j];
      if (!canPair(a, b, distance(a.id, b.id))) continue;
      pairs.push(distanceOrder && a.d > b.d ? [b.id, a.id] : [a.id, b.id]);
    }
  }
  return pairs;
}

function nearbyCandidates(start: string, includeIneligible = false) {
  const code = areaCode(start);
  const pool = areaVenues(code);
  const adjacent = [...picks, ...(neighborhood.get(code) || [])].filter(
    (id) => distance(start, id) <= nearbyRadius,
  );
  const nearest = nearbyVenues(start, [...pool, ...adjacent], includeIneligible);
  // Rural areas may need more distance to show two alternatives.
  const limit = Math.max(nearbyRadius, nearest[2]?.d || 0);
  const ranked = nearest.filter((x) => x.d <= limit).sort((a, b) => comparePriority(a, b) || a.d - b.d);
  return { nearest, ranked };
}

const closest = new Map<string, { id: string; metres: number } | undefined>();
// The closest cafe in a straight line, whatever its AI record. The plan B and C rule does not use this.
export function nearestCafe(start: Origin) {
  if (!isOrigin(start) || !groups.has(areaCode(start))) return;
  if (!closest.has(start)) {
    const [first] = nearbyCandidates(start).nearest;
    closest.set(start, first && { id: first.id, metres: first.d });
  }
  return closest.get(start);
}

// Past this even the closest candidate is too far to call a choice nearby, and the screen says so.
export const lonelyLimit = 1000;
export function lonelyStart(start: Origin) {
  const first = nearestCafe(start);
  return first && first.metres > lonelyLimit ? first : undefined;
}

function shortlistPairs(ranked: NearbyVenue[], nearest: NearbyVenue[]) {
  const pairs = candidatePairs(ranked.slice(0, 7));
  if (!pairs.length && ranked.length) {
    const first = ranked[0];
    const second = nearest.find((candidate) =>
      canPair(first, candidate, distance(first.id, candidate.id)),
    );
    if (second) pairs.push([first.id, second.id]);
  }
  return pairs;
}

function preferredPair(ranked: NearbyVenue[]): [string, string] | undefined {
  for (const first of ranked) {
    let second: NearbyVenue | undefined;
    let shortestLeg = Infinity;
    for (const candidate of ranked) {
      if (second && comparePriority(candidate, second) > 0) break;
      const leg = distance(first.id, candidate.id);
      if (leg < shortestLeg && canPair(first, candidate, leg)) {
        second = candidate;
        shortestLeg = leg;
      }
    }
    if (second) return [first.id, second.id];
  }
}

function nearby(start: string) {
  const prior = combinations.get(start);
  if (prior) return prior;
  if (!isOrigin(start) || !groups.has(areaCode(start))) return [];
  const { ranked, nearest } = nearbyCandidates(start);
  const pairs = shortlistPairs(ranked, nearest);
  const preferred = preferredPair(ranked);
  if (preferred) {
    const index = pairs.findIndex(([a, b]) => a === preferred[0] && b === preferred[1]);
    if (index >= 0) pairs.splice(index, 1);
    pairs.unshift(preferred);
  }
  combinations.set(start, pairs);
  return pairs;
}

function legacyNearbyPair(start: string, pair: string) {
  const [first, second, ...rest] = pair.split(',');
  if (!first || !second || rest.length || !isOrigin(first) || !isOrigin(second)) return;
  // Retain the exact shortlist used by shared routes before the distance from B was used.
  const previousCandidates = nearbyCandidates(start, true);
  const previous = shortlistPairs(previousCandidates.ranked, previousCandidates.nearest).find(
    (choice) => choice.join() === pair,
  );
  if (previous || isLocal(start)) return previous;

  // Previously shared routes saved the nearer venue first and used distance discounts.
  const nearest = nearbyVenues(start, areaVenues(areaCode(start)), true);
  const limit = Math.max(nearbyRadius, nearest[2]?.d || 0);
  const score = ({ d, v }: NearbyVenue) => d - (v.qualified ? 1300 : v.active ? 650 : 0) - v.count * 20;
  const shortlist = nearest.filter((x) => x.d <= limit).sort((a, b) => score(a) - score(b));
  const choices = candidatePairs(shortlist.slice(0, 7), true);
  if (!choices.length && nearest.length > 1) {
    const first = nearest[0];
    const second = nearest.find((b) => first.v.addr !== b.v.addr && distance(first.id, b.id) > 15);
    if (second) choices.push([first.id, second.id]);
  }
  return choices.find((choice) => choice.join() === pair);
}
export function options(start: Origin) {
  if (!isPresetOrigin(start)) return nearby(start);
  // Within this radius, a repeat mention matters more than a few metres.
  const venues = picks.filter((id) => place(id).qualified && distance(start, id) <= 680);
  const ranked = venues.sort(
    (a, b) => place(b).count - place(a).count || distance(start, a) - distance(start, b),
  );
  const pairs: [Pick, Pick][] = [];
  for (let i = 0; i < ranked.length; i++) {
    for (let j = i + 1; j < ranked.length; j++) {
      let [a, b] = [ranked[i], ranked[j]];
      if (distance(a, b) > 800) continue;
      if (distance(start, a) > distance(start, b)) [a, b] = [b, a];
      pairs.push([a, b]);
    }
  }
  return pairs;
}
export function planFor(start: Origin): Plan {
  const pair = options(start)[0];
  if (!pair) throw new Error('두 곳을 확인한 출발지만 게시할 수 있어요.');
  return { start, pair, step: 0 };
}
export function readPlan(start: Origin, search: string): Plan {
  const q = new URLSearchParams(search);
  const choices = options(start);
  const requested = q.get('pair');
  const pair =
    choices.find((r) => r.join() === requested) ||
    (requested && !isPresetOrigin(start) ? legacyNearbyPair(start, requested) : undefined);
  if (requested !== null && !pair) return planFor(start);
  return {
    start,
    pair: pair || choices[0],
    step: q.get('step') === '1' ? 1 : q.get('step') === '2' ? 2 : 0,
  };
}
export function nextPair(p: Plan) {
  const choices = options(p.start);
  const idx = choices.findIndex((r) => r.join() === p.pair.join());
  return { ...p, pair: choices[(idx + 1) % choices.length], step: 0 };
}
export function describe(p: Plan) {
  const current = p.step ? p.pair[p.step - 1] : p.start;
  const left = p.pair.slice(p.step);
  return {
    current,
    left,
    spots: [current, ...left].map(place),
    total: routeTotal(current, left),
    reverse: routeTotal(current, [...left].reverse()),
  };
}
// What is left to try once B and C are both full: the start's other choices, nearest to C first.
export function unvisited(p: Plan) {
  const last = p.pair[1];
  return [...new Set(options(p.start).flat())]
    .filter((id) => !p.pair.includes(id))
    .sort((a, b) => distance(last, a) - distance(last, b));
}
// Those choices were picked by their distance from the start, so cafes right beside C can be missing from them.
// Every cafe round C that is known so far, nearest first, without the three already asked.
// Another cafe in B's building still counts, as it does among the start's own choices.
function aroundLast(p: Plan, districts: readonly string[]) {
  const [start, first] = [p.start, p.pair[0]].map(place);
  const pool = [...unvisited(p), ...picks, ...areaVenues(areaCode(p.start)), ...cafesAround(p.start, districts)];
  return nearbyVenues(p.pair[1], [...new Set(pool)]).filter(
    ({ v }) =>
      v.id !== first.id && v.name !== first.name &&
      v.name !== start.name && v.fullAddr !== start.fullAddr && distance(start.id, v.id) >= 15,
  );
}
const closestShown = 3;
const lastCount = (p: Plan) => Math.max(closestShown, unvisited(p).length);
// The ground a cafe must stand on to be nearer to C than the ones the start's own district offers.
// Only the districts that reach into it can change the list, so only their lists are worth a download.
// The hand-checked Seongsu starts keep their own choices.
export function lastGround(p: Plan) {
  if (isPresetOrigin(p.start)) return;
  const known = aroundLast(p, []);
  const reach = (known[lastCount(p) - 1]?.d ?? nearbyRadius) * 1.01;
  const { lat, lon } = place(p.pair[1]);
  const north = reach / 111195;
  const east = north / Math.cos((lat * Math.PI) / 180);
  return { south: lat - north, north: lat + north, west: lon - east, east: lon + east };
}
// The closest cafes to C come first in the choice, then the start's choices an AI service named, then the next closest.
// As many as before, so the list keeps its height when it is drawn again.
export function afterBoth(p: Plan, districts: readonly string[]) {
  if (isPresetOrigin(p.start)) return unvisited(p);
  const near = aroundLast(p, districts).map(({ id }) => id);
  const said = unvisited(p).filter((id) => place(id).active && near.includes(id));
  const chosen = new Set([...near.slice(0, closestShown), ...said, ...near]);
  const kept = new Set([...chosen].slice(0, lastCount(p)));
  return near.filter((id) => kept.has(id));
}
export function sourceUrl(id: Key) {
  return place(id).mapUrl;
}
export function shareText(key: Key, url: string) {
  const v = place(key);
  return (
    v.name + '에서 만날까?\n' + v.fullAddr + '\n지도 열기 ' + v.mapUrl + '\n\n여기 옆, 플랜B ' + url
  );
}
export function planUrl(base: string, p: Plan) {
  const u = new URL(originPath(p.start), base);
  u.searchParams.set('pair', p.pair.join());
  if (p.step) u.searchParams.set('step', String(p.step));
  return u.href;
}
