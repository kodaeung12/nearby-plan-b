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

export async function buildSearchIndex(data: Directory, areas: SearchArea[]) {
  const index = [];
  let started = performance.now();
  for (const area of areas) {
    const prefix = normalize(area.label) + area.aliases.map(normalize).join('|');
    const rows = (data[area.code] ?? []).map(([token, name, dong]) => ({
      token,
      name,
      dong,
      cafe: normalize(name),
      neighborhood: normalize(dong),
      cityCafe: normalize(area.city + name),
    }));
    index.push({ area, prefix, rows });
    // Let the browser handle input between batches on slower phones.
    if (performance.now() - started >= 10) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      started = performance.now();
    }
  }
  return index;
}

export type SearchIndex = Awaited<ReturnType<typeof buildSearchIndex>>;

export function searchIndex(raw: string, city: string, directory: SearchIndex | undefined): Hit[] {
  const needle = normalize(raw);
  if (!needle || !directory) return [];
  const parts = raw.trim().split(/\s+/).map(normalize).filter(Boolean);
  const last = parts.at(-1);
  const matches: Hit[] = [];
  const exact: Hit[] = [];
  for (const { area, prefix, rows } of directory) {
    if (city && area.city !== city) continue;
    const remaining = parts.filter((part) => !prefix.includes(part));
    for (const row of rows) {
      const { cafe } = row;
      // Once the page is full, only an exact match can change the results.
      const full = matches.length + exact.length >= limit;
      if (full && cafe !== needle && cafe !== last) continue;
      const allParts = remaining.every((key) => cafe.includes(key) || row.neighborhood.includes(key));
      const isExact = cafe === needle || (cafe === last && allParts);
      if (!isExact && (full || (!allParts && !row.cityCafe.includes(needle)))) continue;
      const hit = {
        id: area.code + '-' + row.token,
        name: row.name,
        label: area.label + ' ' + row.dong,
      };
      if (isExact) {
        exact.push(hit);
        if (exact.length >= limit) return exact;
      } else {
        matches.push(hit);
      }
    }
  }
  return [...exact, ...matches].slice(0, limit);
}
