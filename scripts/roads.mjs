import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [outputPath, ...sourcePaths] = process.argv.slice(2);
if (!outputPath || !sourcePaths.length) {
  console.error('Usage: node scripts/roads.mjs data/streets.json tmp/seongsu.osm [tmp/relation.osm ...]');
  process.exit(1);
}

const bounds = [
  [0, 127.038, 1],
  [0, 127.071, -1],
  [1, 37.535, 1],
  [1, 37.553, -1],
];
const nodes = new Map();
const ways = new Map();
const relations = new Map();

// Read the node, way and relation elements used by the OSM 0.6 map export.
function attributes(text) {
  return Object.fromEntries(Array.from(text.matchAll(/([\w:]+)="([^"]*)"/g), ([, key, value]) => [
    key,
    value.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/gi, (entity) => {
      const predefined = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
      if (entity in predefined) return predefined[entity];
      const numeric = entity.slice(2, -1);
      return String.fromCodePoint(numeric[0] === 'x' ? parseInt(numeric.slice(1), 16) : Number(numeric));
    }),
  ]));
}

for (const sourcePath of sourcePaths) {
  const xml = readFileSync(resolve(sourcePath), 'utf8');
  if (!/<osm\s[^>]*version="0\.6"/.test(xml) || !xml.includes('</osm>')) {
    throw new Error(`${sourcePath} is not a complete OSM 0.6 XML export`);
  }
  for (const [, opening] of xml.matchAll(/<node\s+([^>]+)>/g)) {
    const { id, lon, lat } = attributes(opening);
    nodes.set(id, [Number(lon), Number(lat)]);
  }
  for (const [, type, opening, children] of xml.matchAll(/<(way|relation)\s+(?![^>]*\/>)([^>]+)>([\s\S]*?)<\/\1>/g)) {
    const { id } = attributes(opening);
    const members = [];
    const tags = {};
    for (const [, child, opening] of children.matchAll(/<(nd|member|tag)\s+([^>]+)\/>/g)) {
      const fields = attributes(opening);
      if (child === 'tag') tags[fields.k] = fields.v;
      else members.push(fields);
    }
    (type === 'way' ? ways : relations).set(id, { tags, members });
  }
}

function samePoint(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

function roundedPoints(points) {
  const cleaned = [];
  for (const point of points) {
    const rounded = point.map((coordinate) => Number(coordinate.toFixed(6)));
    if (!cleaned.length || !samePoint(cleaned.at(-1), rounded)) cleaned.push(rounded);
  }
  return cleaned;
}

function inside(point, [axis, edge, direction]) {
  return (point[axis] - edge) * direction >= 0;
}

function intersection(start, end, [axis, edge]) {
  const progress = (edge - start[axis]) / (end[axis] - start[axis]);
  const other = 1 - axis;
  const result = [];
  result[axis] = edge;
  result[other] = start[other] + (end[other] - start[other]) * progress;
  return result;
}

function clipLine(points) {
  const lines = [];
  let current = [];
  for (let index = 1; index < points.length; index++) {
    let start = points[index - 1];
    let end = points[index];
    for (const boundary of bounds) {
      if (!inside(start, boundary) && !inside(end, boundary)) {
        start = undefined;
        break;
      }
      if (!inside(start, boundary)) start = intersection(start, end, boundary);
      if (!inside(end, boundary)) end = intersection(start, end, boundary);
    }
    if (!start || (current.length && !samePoint(current.at(-1), start))) {
      if (current.length > 1) lines.push(current);
      current = [];
    }
    if (start) {
      if (!current.length) current.push(start);
      current.push(end);
    }
  }
  if (current.length > 1) lines.push(current);
  return lines.map(roundedPoints).filter((line) => line.length > 1);
}

function clipRing(points) {
  if (points.length < 4 || !samePoint(points[0], points.at(-1))) return [];
  let ring = points.slice(0, -1);
  for (const boundary of bounds) {
    const clipped = [];
    let previous = ring.at(-1);
    for (const point of ring) {
      const wasInside = inside(previous, boundary);
      const isInside = inside(point, boundary);
      if (wasInside !== isInside) clipped.push(intersection(previous, point, boundary));
      if (isInside) clipped.push(point);
      previous = point;
    }
    ring = clipped;
  }
  if (!ring.length) return [];
  return roundedPoints([...ring, ring[0]]);
}

function polygonArea(points) {
  const [originX, originY] = points[0];
  let sum = 0;
  for (let index = 1; index < points.length; index++) {
    const [x1, y1] = points[index - 1];
    const [x2, y2] = points[index];
    sum += (x1 - originX) * (y2 - originY) - (x2 - originX) * (y1 - originY);
  }
  return Math.abs(sum) * 88_300 * 111_200 / 2;
}

function roadKind(tags) {
  if (['rail', 'light_rail', 'subway', 'tram', 'monorail'].includes(tags.railway) &&
      (!tags.tunnel || tags.tunnel === 'no') && tags.location !== 'underground') return 'rail';

  const highway = tags.highway?.replace(/_link$/, '');
  if (['motorway', 'trunk', 'primary'].includes(highway)) return 'primary';
  if (['secondary', 'tertiary'].includes(highway)) return 'secondary';
  if (['residential', 'unclassified', 'living_street'].includes(highway)) return 'residential';
  if (highway === 'service' && !['driveway', 'parking_aisle'].includes(tags.service)) return 'service';
  if (['pedestrian', 'cycleway', 'footway', 'path', 'steps', 'track'].includes(highway)) return 'path';
  return undefined;
}

function areaKind(tags) {
  if ((tags.natural === 'water' || tags.waterway === 'riverbank') && tags.water !== 'wastewater') return 'water';
  if (['park', 'garden', 'nature_reserve', 'recreation_ground'].includes(tags.leisure) ||
      ['village_green', 'recreation_ground'].includes(tags.landuse)) return 'parks';
  if (tags.building && tags.building !== 'no') return 'buildings';
  return undefined;
}

function pointsFor(refs) {
  const points = refs.map((ref) => nodes.get(ref));
  return points.every(Boolean) ? points : [];
}

function outerRings(relation) {
  const pending = relation.members
    .filter(({ type, role }) => type === 'way' && ['', 'outer'].includes(role))
    .map(({ ref }) => ways.get(ref)?.members.map((member) => member.ref))
    .filter((refs) => refs?.length > 1);
  const rings = [];
  while (pending.length) {
    const ring = pending.shift();
    while (ring[0] !== ring.at(-1)) {
      const end = ring.at(-1);
      const next = pending.findIndex((refs) => refs[0] === end || refs.at(-1) === end);
      if (next < 0) break;
      const [part] = pending.splice(next, 1);
      if (part[0] !== end) part.reverse();
      ring.push(...part.slice(1));
    }
    if (ring[0] === ring.at(-1)) rings.push(ring);
  }
  return rings;
}

const streets = { roads: [], parks: [], water: [], buildings: [] };
const areaKeys = new Set();
function addArea(kind, points) {
  const ring = clipRing(points);
  const minimumArea = { parks: 45, water: 20, buildings: 500 }[kind];
  if (ring.length < 4 || polygonArea(ring) < minimumArea) return;
  const key = JSON.stringify(ring);
  if (areaKeys.has(key)) return;
  areaKeys.add(key);
  streets[kind].push(ring);
}

for (const { tags, members } of ways.values()) {
  const geometry = pointsFor(members.map(({ ref }) => ref));
  const kind = roadKind(tags);
  if (kind && tags.area !== 'yes') {
    const name = tags['name:ko'] || tags.name;
    for (const points of clipLine(geometry)) {
      streets.roads.push(name ? { kind, name, points } : { kind, points });
    }
  }
  const area = areaKind(tags);
  if (area && tags.area !== 'no') addArea(area, geometry);
}

for (const relation of relations.values()) {
  if (relation.tags.type !== 'multipolygon') continue;
  const kind = areaKind(relation.tags);
  if (!kind) continue;
  for (const ring of outerRings(relation)) addArea(kind, pointsFor(ring));
}

if (Object.values(streets).some((layer) => layer.length === 0)) {
  throw new Error('The OSM export is missing at least one map layer');
}
writeFileSync(resolve(outputPath), `${JSON.stringify(streets)}\n`);
console.log(Object.fromEntries(Object.entries(streets).map(([name, items]) => [name, items.length])));
