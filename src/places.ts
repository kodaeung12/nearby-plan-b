import snapshot from '../data/published.json';
export const dataset = snapshot;
export const genrank = 'https://www.genrank.com/ko-kr/q/' + dataset.slug;
export const origins = ['daelim', 'onion', 'brook'] as const;
export const picks = ['haerye', 'thousand', 'brewing', 'standard', 'farben'] as const;
export type Origin = (typeof origins)[number];
export type Pick = (typeof picks)[number];
export type Key = Origin | Pick;
export const isOrigin = (s: unknown): s is Origin => origins.some((x) => x === s);
export const isPick = (s: unknown): s is Pick => picks.some((x) => x === s);
export const isKey = (s: unknown): s is Key => isOrigin(s) || isPick(s);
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
    ref: 'https://korean.visitseoul.net/restaurants/daelimchanggo/KOPf8jiyc',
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
    ref: 'https://www.diningcode.com/profile.php?rid=EP5163KKaXvW',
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
    ref: 'https://www.tabling.co.kr/place/677cd6ee66de5f069891dd4b',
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
    ref: 'https://www.diningcode.com/profile.php?rid=6hLq1O7C3j6W',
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
    ref: 'https://www.tabling.co.kr/place/677cd76366de5f069892a996',
    location: '1825800661',
  },
};
export function place(id: Key) {
  const v = info[id];
  const item = dataset.places.find((r) => r.id === v.entity);
  if (!item) throw new Error('등록 장소와 게시본을 대조하세요. ' + id);
  const active = item.counts.filter((n) => n > 0).length;
  const count = Math.max(...item.counts);
  const model = dataset.models[item.counts.indexOf(count)];
  const qualified = active === 1 && count >= 2 && item.extra === 0;
  const mapUrl = 'https://map.naver.com/p/entry/place/' + v.location;
  return { ...v, id, item, active, count, model, qualified, mapUrl };
}
export type Venue = ReturnType<typeof place>;
export function distance(a: Key, b: Key) {
  const x = info[a],
    y = info[b],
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
export const metres = (value: number) => Math.round(value / 10) * 10 + 'm';
export const span = (a: Key, b: Key) => metres(distance(a, b));
export const dateLabel = dataset.week.replaceAll('-', '.');
export const areaMap = (key: Key) =>
  'https://map.naver.com/p/search/' +
  encodeURIComponent('서울 성동구 ' + place(key).addr + ' 주변 카페');
export type Plan = { start: Origin; pair: [Pick, Pick]; step: number };
export function routeTotal(start: Key, pair: Pick[]) {
  return pair.reduce((sum, x, i) => sum + distance(i ? pair[i - 1] : start, x), 0);
}
export function options(start: Origin) {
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
  const pair = choices.find((r) => r.join(',') === q.get('pair'));
  if (q.has('pair') && !pair) return planFor(start);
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
export function sourceUrl(id: Key) {
  return 'https://daejeon.ferrorium.com/p/cafe/' + info[id].location;
}
export function shareText(key: Key, url: string) {
  const v = place(key);
  return (
    v.name +
    '에서 만날까?\n서울 성동구 ' +
    v.addr +
    '\n지도 열기 ' +
    v.mapUrl +
    '\n\n여기 옆, 플랜B ' +
    url
  );
}
export function planUrl(base: string, p: Plan) {
  const u = new URL('seongsu/' + p.start + '/', base);
  u.searchParams.set('pair', p.pair.join());
  if (p.step) u.searchParams.set('step', String(p.step));
  return u.href;
}
