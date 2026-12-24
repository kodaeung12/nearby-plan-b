// Split the national search index by the first two digits of the district code,
// so a search that names a region only downloads that region's cafes.
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

type Rows = [token: string, name: string, dong: string][];

export function splitSearch(search: Record<string, Rows>) {
  const shards: Record<string, Record<string, Rows>> = {};
  for (const [code, rows] of Object.entries(search)) (shards[code.slice(0, 2)] ??= {})[code] = rows;
  return shards;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  // The whole index lives outside public/, so only the shards are served and deployed.
  const dir = new URL('../public/korea/', import.meta.url);
  const whole = new URL('../data/search.json', import.meta.url);
  const shards = splitSearch(JSON.parse(readFileSync(whole, 'utf8')));
  for (const file of readdirSync(dir)) if (/^search-\d\d\.json$/.test(file)) rmSync(new URL(file, dir));
  for (const [shard, rows] of Object.entries(shards))
    writeFileSync(new URL(`search-${shard}.json`, dir), JSON.stringify(rows) + '\n');
  console.log('Search index shards:', Object.keys(shards).length);
}
