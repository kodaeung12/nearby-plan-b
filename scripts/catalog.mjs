// Join the 4-week observations to the public store register within each question's region.
// Only a unique normalized name + branch is eligible. Never geocode a missing match by its town centre.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const [source = 'tmp/geo/cafes.jsonl', observations = 'tmp/region-weekly.json', out = 'public/korea'] =
  process.argv.slice(2);
const rows = readFileSync(source, 'utf8')
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s));
const questions = JSON.parse(readFileSync(observations, 'utf8'));
const snapshot = JSON.parse(readFileSync('data/published.json', 'utf8'));
assert.equal(questions.length, 75);
const provinces = {
  경기도: '경기',
  충청남도: '충남',
  충청북도: '충북',
  경상남도: '경남',
  경상북도: '경북',
  전라남도: '전남',
};
const region = (s) => provinces[s] || s.slice(0, 2);
const province = (r) =>
  r.province.startsWith('전남광주')
    ? r.districtName.endsWith('구')
      ? '광주'
      : '전남'
    : region(r.province);
const fold = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z가-힣0-9]/g, '');
const compact = (s) => fold(s).replace(/^카페(?=.{3})/, '');
const uniform = (s) =>
  s
    .split(' ')
    .map((v, i) => (i === 0 ? region(v) : v))
    .join(' ');
const drop =
  /스터디카페|독서실|키즈카페|만화카페|보드게임|룸카페|펫카페|무인|코인노래|pc방|피시방|노래방|세탁|모텔|편의점|동물병원|방탈출|사주카페|고시원|스크린골프|테이크아웃전문/i;
const known = new Map([
  ['성수이로 78', 'daelim'],
  ['아차산로9길 8', 'onion'],
  ['뚝섬로15길 29-1', 'brook'],
  ['연무장길 28-20', 'haerye'],
  ['연무장1길 7', 'thousand'],
  ['연무장5가길 22-1', 'brewing'],
  ['성수이로18길 37', 'standard'],
  ['성수이로 65', 'farben'],
]);
const labels = new Map(),
  seen = new Set();
for (const r of rows) {
  const { name, branch, district: code } = r;
  const city = province(r);
  const district = city === '세종' ? '' : r.districtName;
  const label = (city + ' ' + district).trim();
  if (!labels.has(code))
    labels.set(code, { code, city, label, aliases: [], count: 0, ai: 0, start: '', list: [] });
  const addr = r.addr.replace(r.province, city);
  const title = name + (branch && !fold(name).endsWith(fold(branch)) ? ' ' + branch : '');
  const norm = fold(title);
  if (!norm || drop.test(norm) || /[<>{}]/.test(title) || /\*{2,}/.test(title)) continue;
  if (code === '11200' && known.has(addr.replace('서울 성동구 ', ''))) continue;
  const dupe = norm + '|' + addr;
  if (seen.has(dupe)) continue;
  seen.add(dupe);
  const id = code + '-' + createHash('sha256').update(r.id).digest('hex').slice(0, 10);
  const dong =
    r.dong || r.jibun.replace(r.province, '').replace(r.districtName, '').trim().split(' ')[0] || '';
  const entry = {
    id,
    label,
    code,
    name: title,
    raw: name,
    branch,
    lat: +r.lat.toFixed(6),
    lon: +r.lon.toFixed(6),
    addr,
    dong,
    cat: r.category,
  };
  labels.get(code).list.push(entry);
}
const meta = { week: snapshot.week, questions: {}, areas: [] };
const assignments = [];
for (const q of questions.sort((a, b) => b.label.length - a.label.length)) {
  assert.deepEqual(q.models, snapshot.models);
  assert.equal(q.week, snapshot.week);
  const qLabel = uniform(q.label),
    zones = [...labels.values()].filter((z) => z.label === qLabel || z.label.startsWith(qLabel + ' '));
  assert(zones.length, 'Unknown region ' + qLabel);
  meta.questions[q.slug] = q.question;
  const names = new Map();
  for (const z of zones) {
    const alias = q.question.split(' 카페')[0];
    if (!z.aliases.includes(alias)) z.aliases.push(alias);
    for (const c of z.list) {
      const variants = [c.name, c.name.replace(/본점$/, '')];
      if (c.branch && c.branch.endsWith('점')) variants.push(c.name.slice(0, -1));
      for (const opt of variants) {
        const k = compact(opt);
        if (k.length < 2) continue;
        if (!names.has(k)) names.set(k, new Set());
        names.get(k).add(c);
      }
    }
  }
  const matched = new Map();
  for (const p of q.places) {
    const clean = p.name.replace(/\s*\([^(가-힣]*\)$/, '');
    const exact = names.get(compact(clean));
    if (!exact || exact.size !== 1) continue;
    const c = [...exact][0];
    if (!matched.has(c)) matched.set(c, []);
    matched.get(c).push(p);
  }
  for (const [c, ps] of matched) {
    if (ps.length !== 1 || c.ai) continue;
    const p = ps[0];
    if (!p.counts.some(Boolean) || p.counts.length !== 6) continue;
    if (p.weekly)
      assert(
        p.weekly.length === 4 &&
          p.counts.every((v, i) => v === p.weekly.reduce((s, row) => s + row[i], 0)),
        p.id,
      );
    c.ai = [q.slug, p.id, p.name, p.counts, p.extra, p.weekly ?? null];
    c.active = p.counts.filter(Boolean).length;
    c.times = Math.max(...p.counts);
    c.strict = c.active === 1 && c.times >= 2 && !p.extra;
    assignments.push([q.slug, p.name, c.name, c.addr, c.strict]);
  }
}
mkdirSync(out, { recursive: true });
const search = {},
  all = new Set();
const metric = (a, b) => Math.hypot((a.lat - b.lat) * 111000, (a.lon - b.lon) * 90000);
for (const z of labels.values()) {
  const { list, ...area } = z;
  const shops = list.filter((x) => x.cat === '카페' || x.ai);
  assert(shops.length >= 3, area.label);
  const ai = shops.filter((c) => c.ai),
    strict = ai.filter((c) => c.strict);
  const score = (c) => {
    const nearby = strict.filter((s) => s !== c && s.addr !== c.addr && metric(c, s) < 1400);
    const local = ai.filter((s) => s !== c && s.addr !== c.addr && metric(c, s) < 1200).length;
    return (
      Math.min(2, nearby.length) * 45 + Math.min(4, local) * 4 + (c.active || 0) * 7 + (c.times || 0)
    );
  };
  const scores = new Map(ai.map((c) => [c, score(c)]));
  const density = (c) => shops.filter((s) => s.addr !== c.addr && metric(c, s) < 540).length;
  const first =
    ai.filter((c) => density(c) >= 2).sort((a, b) => scores.get(b) - scores.get(a))[0] ||
    shops.slice(0, 160).sort((a, b) => density(b) - density(a))[0];
  area.start = area.code === '11200' ? 'daelim' : first.id;
  area.count = shops.length;
  area.ai = ai.length;
  area.strict = strict.length;
  shops.sort((a, b) => (scores.get(b) || 0) - (scores.get(a) || 0) || a.id.localeCompare(b.id));
  search[area.code] = shops.map((c) => [c.id.slice(6), c.name, c.dong]);
  const entries = shops.map((c) => {
    assert(!all.has(c.id));
    all.add(c.id);
    return [c.id.slice(6), c.name, c.addr, c.lat, c.lon, c.dong, c.cat, ...(c.ai ? [c.ai] : [])];
  });
  writeFileSync(join(out, area.code + '.json'), JSON.stringify(entries) + '\n');
  meta.areas.push(area);
}
assert.equal(meta.areas.length, 256);
meta.areas.sort((a, b) => a.label.localeCompare(b.label, 'ko'));
// The whole index is only the input of scripts/build-search.ts, so it stays out of the published folder.
writeFileSync('data/search.json', JSON.stringify(search) + '\n');
writeFileSync('data/areas.json', JSON.stringify(meta, null, 2) + '\n');
console.log(
  'Areas, venues, AI, one-service repeats, questions with matches:',
  meta.areas.length,
  all.size,
  assignments.length,
  assignments.filter((a) => a[4]).length,
  new Set(assignments.map((a) => a[0])).size,
);
console.log(
  'Missing questions',
  questions.filter((q) => !assignments.some((a) => a[0] === q.slug)).map((q) => q.label),
);
