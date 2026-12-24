import { dataset, distance, isOrigin, options, place, type Venue } from './places';

type Pair = [string, string];

const nearbyRadius = 1400;
const minimumSeparation = 15;

function reportedModels(venue: Venue) {
  return dataset.models.filter((_, index) => venue.item.counts[index] > 0);
}

function sameDestination(a: Venue, b: Venue) {
  const address = (value: string) => value.normalize('NFKC').replace(/\s+/g, '');
  return (
    a.id === b.id ||
    (!!a.entity && a.entity === b.entity) ||
    (!!a.location && a.location === b.location) ||
    (!!a.fullAddr && address(a.fullAddr) === address(b.fullAddr))
  );
}

function assess(start: Venue, pair: Pair, sourceModels: string[]) {
  if (!Array.isArray(pair) || pair.length !== 2 || !isOrigin(pair[0]) || !isOrigin(pair[1])) return;
  const destinations = [place(pair[0]), place(pair[1])] as const;
  const legs: [number, number] = [distance(start.id, pair[0]), distance(start.id, pair[1])];
  const reunion = distance(pair[0], pair[1]);
  if (
    ![...legs, reunion].every((leg) => Number.isFinite(leg) && leg >= minimumSeparation) ||
    sameDestination(start, destinations[0]) ||
    sameDestination(start, destinations[1]) ||
    sameDestination(...destinations)
  ) return;

  const models = destinations.map(reportedModels);
  const [first, second] = models;
  const qualified = destinations.filter((venue, index) => venue.qualified && models[index].length === 1).length;
  const distinct = qualified === 2 && first[0] !== second[0];
  const outside =
    !!start.slug &&
    start.item.extra === 0 &&
    sourceModels.length > 0 &&
    destinations.every((venue) => venue.slug === start.slug && venue.item.extra === 0) &&
    first.length > 0 &&
    second.length > 0 &&
    [...first, ...second].every((model) => !sourceModels.includes(model));

  return {
    facts: {
      legs,
      reunion,
      serial: Math.min(...legs) + reunion,
      parallel: Math.max(...legs),
      distinct,
      outside,
      sourceModels,
    },
    qualified,
    mentioned: Number(first.length > 0) + Number(second.length > 0),
  };
}

export function splitFacts(start: string, pair: Pair) {
  if (!isOrigin(start)) throw new RangeError('출발지를 확인해 주세요.');
  const source = place(start);
  const result = assess(source, pair, reportedModels(source));
  if (!result) throw new RangeError('서로 다른 두 후보를 확인해 주세요.');
  return result.facts;
}

const compareId = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

export function splitOptions(start: string): Pair[] {
  if (!isOrigin(start)) return [];
  const source = place(start);
  const sourceModels = reportedModels(source);
  const seen = new Set<string>();
  const ranked = [];
  for (const pair of options(start)) {
    const result = assess(source, pair, sourceModels);
    if (!result) continue;
    const { legs } = result.facts;
    const [a, b] = pair;
    const order = legs[0] - legs[1] || compareId(a, b);
    const closerFirst: Pair = order <= 0 ? [a, b] : [b, a];
    const key = closerFirst.join();
    if (seen.has(key)) continue;
    seen.add(key);
    ranked.push({ pair: closerFirst, ...result });
  }
  return ranked.sort((a, b) =>
    Number(a.facts.parallel > nearbyRadius) - Number(b.facts.parallel > nearbyRadius) ||
    Number(b.facts.distinct) - Number(a.facts.distinct) ||
    Number(b.facts.outside) - Number(a.facts.outside) ||
    b.qualified - a.qualified ||
    b.mentioned - a.mentioned ||
    a.facts.parallel - b.facts.parallel ||
    a.facts.reunion - b.facts.reunion ||
    compareId(a.pair[0], b.pair[0]) ||
    compareId(a.pair[1], b.pair[1]),
  ).map(({ pair }) => pair);
}
