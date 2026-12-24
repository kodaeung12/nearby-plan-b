import { dataset, genrank, meetPath, origins, picks, place } from '../places';
import ward from '../../public/korea/11200.json';
export type Stop = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  addr: string;
  map: string;
  station?: boolean;
  weeks?: number[][];
  counts?: number[];
  extra?: number;
  sourceName?: string;
};
export const stations: Stop[] = [
  ['s2', '성수역', 37.5446, 127.05598],
  ['t2', '뚝섬역', 37.5472, 127.04736],
  ['sf', '서울숲역', 37.54354, 127.04451],
].map(([id, name, lat, lon]) => ({
  id: String(id),
  name: String(name),
  lat: +lat,
  lon: +lon,
  station: true,
  addr: '역 중심 기준',
  map: '',
}));
type RecordRow = [
  string,
  string,
  string,
  number,
  number,
  string,
  string,
  [string, string, string, number[], number, number[][]]?,
];
const byEntity = new Map(dataset.places.map((t) => [t.id, t]));
const catalog: Stop[] = (ward as unknown as RecordRow[])
  .filter((r) => r[5].startsWith('성수') && r[1].trim() && r[1] !== '업소명없음')
  .map(([id, name, addr, lat, lon, , , e]) => {
    const h = e ? byEntity.get(e[1]) : undefined;
    return {
      id,
      name,
      addr,
      lat,
      lon,
      map: 'https://map.naver.com/p/search/' + encodeURIComponent(name + ' ' + addr),
      counts: h?.counts,
      weeks: h?.weekly,
      extra: h?.extra,
      sourceName: h?.name,
    };
  });
export const cafes: Stop[] = [
  ...[...origins, ...picks].map((id) => {
    const v = place(id);
    return {
      id,
      name: v.name,
      addr: v.fullAddr,
      lat: v.lat,
      lon: v.lon,
      map: v.mapUrl,
      counts: v.item.counts,
      weeks: v.item.weekly,
      extra: v.item.extra,
      sourceName: v.item.name,
    };
  }),
  ...catalog,
];
export const all = cafes.concat(stations);
const catalogCode = '11200-';
export function resolveOrigin(id: string | null) {
  const token = id?.startsWith(catalogCode) ? id.slice(catalogCode.length) : id;
  return (token !== id ? catalog : cafes).find((s) => s.id === token);
}

export function meetingPath(stop: Stop) {
  if (origins.some((id) => id === stop.id)) return `meet/?id=${stop.id}`;
  return meetPath(catalog.some((s) => s.id === stop.id) ? catalogCode + stop.id : stop.id);
}
export const { week, weeks, models } = dataset;
export { genrank };
export function repeated(s: Stop) {
  return s.extra === 0 && (s.weeks?.filter((row) => row.some((n) => n > 0)).length ?? 0) >= 2;
}
export const qualified = cafes.filter((s) => repeated(s) && s.counts!.filter(Boolean).length === 1);
export const shared = cafes.filter((s) => repeated(s) && s.counts!.filter(Boolean).length >= 2);
export function meters(a: Stop, b: Stop) {
  const r = Math.PI / 180;
  return Math.round(
    12742000 *
      Math.asin(
        Math.sqrt(
          Math.sin(((a.lat - b.lat) * r) / 2) ** 2 +
            Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((a.lon - b.lon) * r) / 2) ** 2,
        ),
      ),
  );
}
export function routes(people: Stop[], skip: string[] = [], pool = qualified) {
  return pool
    .filter((s) => s.id !== people[0].id && !skip.includes(s.id))
    .map((stop) => {
      const dist = people.map((p) => meters(p, stop));
      return { stop, dist, worst: Math.max(...dist), total: dist.reduce((a, b) => a + b, 0) };
    })
    .sort(
      (a, b) =>
        a.worst - b.worst ||
        a.total - b.total ||
        a.dist[0] - b.dist[0] ||
        a.stop.id.localeCompare(b.stop.id),
    );
}
export type Route = ReturnType<typeof routes>[number];
export function routeChange(before: Route, after: Route) {
  const longest = before.dist.indexOf(before.worst);
  const sameLongestFriend =
    longest > 0 &&
    before.dist.lastIndexOf(before.worst) === longest &&
    after.dist.indexOf(after.worst) === longest &&
    after.dist.lastIndexOf(after.worst) === longest;
  return {
    own: after.dist[0] - before.dist[0],
    longest: after.worst - before.worst,
    friend: sameLongestFriend ? longest : null,
  };
}
export const closest = (rs: Route[]) =>
  [...rs].sort((a, b) => a.dist[0] - b.dist[0] || a.worst - b.worst || a.total - b.total)[0];
export function select(rs: Route[], mode: number): Route | undefined {
  if (mode === 2) return closest(rs);
  if (mode === 1) return [...rs].sort((a, b) => a.total - b.total || a.worst - b.worst)[0];
  return rs[0];
}
// Show the largest personal saving for at most 50 m more on the longest leg.
export function compromise(rs: Route[], chosen: Route) {
  return closest(
    rs.filter(
      (v) =>
        v.worst <= chosen.worst + 50 &&
        v.worst > chosen.worst &&
        v.dist[0] < chosen.dist[0] &&
        v.total < chosen.total,
    ),
  );
}
export const initial = ['daelim', 's2', 't2'];
export function scenario() {
  let compared = 0,
    shorter = 0,
    lessSum = 0,
    both = 0,
    soloWins = 0,
    sharedWins = 0,
    onlySolo = 0,
    onlyShared = 0;
  for (const cafe of cafes) {
    const group = [cafe, stations[0], stations[1]];
    const list = routes(group).filter((r) => r.dist[0] <= 600);
    const overlap = routes(group, [], shared).filter((r) => r.dist[0] <= 600);
    if (list.length && overlap.length) {
      both++;
      if (list[0].worst < overlap[0].worst) soloWins++;
      if (list[0].worst > overlap[0].worst) sharedWins++;
    } else if (list.length) onlySolo++;
    else if (overlap.length) onlyShared++;
    if (list.length < 2) continue;
    const near = closest(list);
    compared++;
    if (list[0].worst < near.worst) shorter++;
    if (list[0].total < near.total) lessSum++;
  }
  return { compared, shorter, lessSum, both, soloWins, sharedWins, onlySolo, onlyShared };
}

// The same rule as the main pages: a kilometre or more is written in km with one decimal.
export const distanceText = (metres: number) =>
  metres >= 1000 ? (metres / 1000).toFixed(1) + 'km' : metres.toLocaleString('ko-KR') + 'm';
