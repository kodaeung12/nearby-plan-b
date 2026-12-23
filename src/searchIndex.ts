import catalog from '../data/areas.json';
import { hasCafeName } from './cafeName';
import type { Area } from './places';

type Directory = Record<string, [token: string, name: string, dong: string][]>;
type SearchArea = Pick<Area, 'code' | 'city' | 'label' | 'aliases'>;
type Hit = { id: string; name: string; label: string };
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

function areaTerms(areas: readonly SearchArea[]) {
  const codesByTerm = new Map<string, Set<string>>();
  for (const area of areas) {
    for (const term of [area.city, area.label, ...area.label.split(/\s+/), ...area.aliases].map(
      normalize,
    )) {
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

function matchCafe(query: CafeQuery, fields: CafeSearchFields, exactOnly: boolean) {
  const { codes, scope, remaining, joined, last } = query;
  if (codes && !codes.has(fields.code)) return null;
  if (scope && !inNeighborhood(scope, fields.code, fields.neighborhood)) return null;
  const { cafe } = fields;
  if (cafe === query.needle || (joined && cafe === joined)) return 'exact';
  if (exactOnly && cafe !== last) return null;
  const allParts = remaining.every(
    (key) => cafe.includes(key) || fields.neighborhood.includes(key) || fields.address.includes(key),
  );
  if (cafe === last && allParts) return 'exact';
  if (exactOnly) return null;
  return allParts || fields.cityCafe.includes(query.needle) ? 'partial' : null;
}

export function matchCafeQuery(query: CafeQuery, fields: CafeSearchFields) {
  return query.needle ? matchCafe(query, fields, false) : 'partial';
}

export async function buildSearchIndex(data: Directory, areas: SearchArea[]) {
  const index = [];
  let started = performance.now();
  for (const area of areas) {
    const rows = [];
    for (const [token, name, dong] of data[area.code] ?? []) {
      if (!hasCafeName(name)) continue;
      rows.push({ token, name, dong, search: createCafeSearchFields(area, name, dong) });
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

export function searchIndex(raw: string, city: string, directory: SearchIndex | undefined): Hit[] {
  if (!directory) return [];
  const query = parseCafeQuery(raw, indexedTerms.get(directory));
  if (!query.needle) return [];
  const matches: Hit[] = [];
  const exact: Hit[] = [];
  for (const { area, rows } of directory) {
    if ((city && area.city !== city) || (query.scope && query.scope.code !== area.code)) continue;
    if (query.codes && !query.codes.has(area.code)) continue;
    for (const row of rows) {
      // Once the page is full, only an exact match can change the results.
      const full = matches.length + exact.length >= limit;
      const match = matchCafe(query, row.search, full);
      if (!match) continue;
      const hit = {
        id: area.code + '-' + row.token,
        name: row.name,
        label: area.label + ' ' + row.dong,
      };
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
