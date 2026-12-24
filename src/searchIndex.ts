import catalog from '../data/areas.json';
import { hasCafeName } from './cafeName';
import type { Area } from './places';

type Directory = Record<string, [token: string, name: string, dong: string][]>;
type SearchArea = Pick<Area, 'code' | 'city' | 'label' | 'aliases'>;
type Hit = { id: string; name: string; label: string; needsAddress?: true };
const limit = 45;

export const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[^0-9a-z가-힣]/gi, '')
    .toLowerCase();

type Neighborhood = { code: string; dongs: ReadonlySet<string> };
const neighborhoods = new Map<string, Neighborhood>([
  [
    '홍대',
    {
      code: '11440',
      dongs: new Set(['서교동', '동교동', '연남동', '상수동']),
    },
  ],
  [
    '성수',
    {
      code: '11200',
      dongs: new Set(['성수동', '성수동1가', '성수동2가']),
    },
  ],
]);

export function regionAreaCode(region: string) {
  return neighborhoods.get(region)?.code ?? region;
}

function inNeighborhood(region: Neighborhood, code: string, dong: string) {
  return region.code === code && region.dongs.has(dong);
}

export function matchesRegion(region: string, code: string, dong: string) {
  const neighborhood = neighborhoods.get(region);
  return neighborhood ? inNeighborhood(neighborhood, code, normalize(dong)) : region === code;
}

const formalCityNames: Readonly<Record<string, readonly string[]>> = {
  서울: ['서울시', '서울특별시'],
  부산: ['부산시', '부산광역시'],
  대구: ['대구시', '대구광역시'],
  인천: ['인천시', '인천광역시'],
  광주: ['광주광역시'],
  대전: ['대전시', '대전광역시'],
  울산: ['울산시', '울산광역시'],
  세종: ['세종시', '세종특별자치시'],
  경기: ['경기도'],
  강원: ['강원도', '강원특별자치도'],
  충북: ['충청북도'],
  충남: ['충청남도'],
  전북: ['전라북도', '전북특별자치도'],
  전남: ['전라남도'],
  경북: ['경상북도'],
  경남: ['경상남도'],
  제주: ['제주도', '제주특별자치도'],
};

function areaTerms(areas: readonly SearchArea[]) {
  const codesByTerm = new Map<string, Set<string>>();
  for (const area of areas) {
    const labelParts = area.label.split(/\s+/);
    const shortParts = labelParts.slice(1).map((part) => part.replace(/^(.{2,})[시군구]$/, '$1'));
    const terms = [
      area.city,
      ...(formalCityNames[area.city] ?? []),
      area.label,
      ...labelParts,
      ...shortParts,
      ...area.aliases,
    ];
    for (const term of terms.map(normalize).filter(Boolean)) {
      const codes = codesByTerm.get(term) ?? new Set<string>();
      codes.add(area.code);
      codesByTerm.set(term, codes);
    }
  }
  return codesByTerm;
}

const catalogTerms = areaTerms(catalog.areas);

export function createCafeSearchFields(area: SearchArea, name: string, dong: string, address = '') {
  const cafe = normalize(name);
  return {
    code: area.code,
    cafe,
    neighborhood: normalize(dong),
    address: normalize(address),
    cityCafe: normalize(area.city) + cafe,
  };
}

export function parseCafeQuery(raw: string, codesByTerm = catalogTerms) {
  const parts = raw.trim().split(/\s+/).map(normalize).filter(Boolean);
  let consumed = 0;
  let codes: Set<string> | undefined;
  let scope: Neighborhood | undefined;
  for (const part of parts) {
    const neighborhood = neighborhoods.get(part);
    if (neighborhood && (!codes || codes.has(neighborhood.code))) {
      scope = neighborhood;
      consumed++;
      break;
    }
    const next = codesByTerm.get(part);
    if (!next) break;
    const combined = codes ? new Set([...next].filter((code) => codes?.has(code))) : next;
    if (!combined.size) break;
    codes = combined;
    consumed++;
  }
  const remaining = parts.slice(consumed);
  return {
    needle: parts.join(''),
    remaining,
    joined: remaining.join(''),
    last: remaining.at(-1),
    codes,
    scope,
  };
}

type CafeQuery = ReturnType<typeof parseCafeQuery>;
type CafeSearchFields = ReturnType<typeof createCafeSearchFields>;

function matchCafe(
  query: CafeQuery,
  fields: CafeSearchFields,
  exactOnly: boolean,
  allowNameFallback: boolean,
) {
  const { codes, scope, remaining, joined, last } = query;
  const { cafe } = fields;
  const nameFallback = allowNameFallback && joined !== query.needle && cafe.includes(query.needle);
  if (nameFallback && cafe === query.needle) return 'exact';
  if (
    (codes && !codes.has(fields.code)) ||
    (scope && !inNeighborhood(scope, fields.code, fields.neighborhood))
  ) {
    return nameFallback && !exactOnly ? 'partial' : null;
  }
  if (cafe === query.needle || (joined && cafe === joined)) return 'exact';
  if (exactOnly && cafe !== last) return null;
  const allParts = remaining.every(
    (key) => cafe.includes(key) || fields.neighborhood.includes(key) || fields.address.includes(key),
  );
  if (cafe === last && allParts) return 'exact';
  if (exactOnly) return null;
  return allParts || nameFallback || fields.cityCafe.includes(query.needle) ? 'partial' : null;
}

// Enable the name fallback after an explicit area filter has scoped the candidate.
export function matchCafeQuery(query: CafeQuery, fields: CafeSearchFields, allowNameFallback = false) {
  return query.needle ? matchCafe(query, fields, false, allowNameFallback) : 'partial';
}

export async function buildSearchIndex(data: Directory, areas: SearchArea[]) {
  const index = [];
  let started = performance.now();
  for (const area of areas) {
    const rows = [];
    const byNameAndDong = new Map<string, { needsAddress: boolean }>();
    for (const [token, name, dong] of data[area.code] ?? []) {
      if (!hasCafeName(name)) continue;
      const key = name + '\0' + dong;
      const prior = byNameAndDong.get(key);
      const row = {
        token,
        name,
        dong,
        search: createCafeSearchFields(area, name, dong),
        needsAddress: !!prior,
      };
      if (prior) prior.needsAddress = true;
      else byNameAndDong.set(key, row);
      rows.push(row);
    }
    index.push({ area, rows });
    // Let the browser handle input between batches on slower phones.
    if (performance.now() - started >= 10) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      started = performance.now();
    }
  }
  indexedTerms.set(index, areaTerms(areas));
  return index;
}

export type SearchIndex = Awaited<ReturnType<typeof buildSearchIndex>>;
const indexedTerms = new WeakMap<object, typeof catalogTerms>();

// The index is published in one file per shard. Scripts split it with the same two digits.
export const searchShard = (code: string) => code.slice(0, 2);

function inScope(query: CafeQuery, city: string, area: SearchArea) {
  if (city) return area.city === city;
  if (query.scope) return query.scope.code === area.code;
  return !query.codes || query.codes.has(area.code);
}

// The shards that searchIndex reads for this query. The others cannot change the result.
export function searchShards(raw: string, city: string, areas: readonly SearchArea[] = catalog.areas) {
  const query = parseCafeQuery(raw, areas === catalog.areas ? catalogTerms : areaTerms(areas));
  if (!query.needle) return [];
  const codes = areas.filter((area) => inScope(query, city, area)).map(({ code }) => searchShard(code));
  return [...new Set(codes)].sort();
}

export function searchIndex(raw: string, city: string, directory: SearchIndex | undefined): Hit[] {
  if (!directory) return [];
  const query = parseCafeQuery(raw, indexedTerms.get(directory));
  if (!query.needle) return [];
  const matches: Hit[] = [];
  const exact: Hit[] = [];
  for (const { area, rows } of directory) {
    if (!inScope(query, city, area)) continue;
    for (const row of rows) {
      // Once the page is full, only an exact match can change the results.
      const full = matches.length + exact.length >= limit;
      const match = matchCafe(query, row.search, full, !!city);
      if (!match) continue;
      const hit: Hit = {
        id: area.code + '-' + row.token,
        name: row.name,
        label: area.label + ' ' + row.dong,
      };
      if (row.needsAddress) hit.needsAddress = true;
      if (match === 'exact') {
        exact.push(hit);
        if (exact.length >= limit) return exact;
      } else {
        matches.push(hit);
      }
    }
  }
  return [...exact, ...matches].slice(0, limit);
}
