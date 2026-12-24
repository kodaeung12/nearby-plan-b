import { readFileSync, writeFileSync } from 'node:fs';
import { areas, areaVenues, dataset, isOrigin, options, origins, picks, place, registerArea } from '../src/places';
import { splitFacts, splitOptions } from '../src/split';

// Run with npx tsx scripts/split-study.ts from the project root.
for (const { code } of areas) {
  const source = new URL(`../public/korea/${code}.json`, import.meta.url);
  registerArea(code, JSON.parse(readFileSync(source, 'utf8')));
}

function summarize(starts: string[]) {
  const summary = {
    starts: starts.length,
    paired: 0,
    soloStarts: 0,
    serialDistinct: 0,
    splitDistinct: 0,
    serialOutside: 0,
    splitOutside: 0,
    gainedOutside: 0,
    lostOutside: 0,
    serialWithin1400: 0,
    splitWithin1400: 0,
  };
  for (const start of starts) {
    const serial = options(start)[0];
    const split = splitOptions(start)[0];
    if (!serial || !split) continue;
    const baseline = splitFacts(start, serial);
    const result = splitFacts(start, split);
    summary.paired++;
    // Named by exactly one of the services in the table over the four weeks.
    summary.soloStarts += Number(place(start).active === 1);
    summary.serialDistinct += Number(baseline.distinct);
    summary.splitDistinct += Number(result.distinct);
    summary.serialOutside += Number(baseline.outside);
    summary.splitOutside += Number(result.outside);
    summary.gainedOutside += Number(!baseline.outside && result.outside);
    summary.lostOutside += Number(baseline.outside && !result.outside);
    summary.serialWithin1400 += Number(baseline.parallel <= 1400);
    summary.splitWithin1400 += Number(result.parallel <= 1400);
  }
  return summary;
}

const mentioned = [...new Set([...origins, ...picks, ...areas.flatMap(({ code }) => areaVenues(code))])]
  .filter((id) => isOrigin(id) && place(id).active > 0);

const results = {
  areaDefaults: summarize(areas.map(({ start }) => start)),
  eligibleMentionedStarts: summarize(mentioned),
};
console.table(results);
if (process.argv.includes('--write')) {
  const report = { week: dataset.week, ...results.eligibleMentionedStarts };
  writeFileSync(new URL('../src/splitStudy.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
}
