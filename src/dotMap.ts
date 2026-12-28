import { mercator, type Coordinate, type Point } from './mapProjection';

export type MiniBox = { w: number; h: number; pad: number; span?: number };

const equator = 40_075_017;
const tenth = (value: number) => Math.round(value * 10) / 10;

// A small north-up drawing fitted to a few cafes. It uses the same projection as the street map,
// and one scale both ways, so a straight-line distance keeps its proportion.
// `span` is the least ground width in metres the padded frame shows, for cafes that are next door to each other.
export function miniMap(focus: Coordinate[], { w, h, pad, span = 150 }: MiniBox) {
  const points = focus.map(mercator);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs),
    right = Math.max(...xs);
  const top = Math.min(...ys),
    bottom = Math.max(...ys);
  const metre = 1 / (equator * Math.cos((focus[0].lat * Math.PI) / 180));
  const least = span * metre;
  const scale = Math.min(
    (w - 2 * pad) / Math.max(right - left, least),
    (h - 2 * pad) / Math.max(bottom - top, least),
  );
  const cx = (left + right) / 2,
    cy = (top + bottom) / 2;
  return {
    project(coordinate: Coordinate): Point {
      const [x, y] = mercator(coordinate);
      return [tenth((x - cx) * scale + w / 2), tenth((y - cy) * scale + h / 2)];
    },
    inside: ([x, y]: Point) => x >= 0 && x <= w && y >= 0 && y <= h,
    // Drawing units for one metre on the ground.
    perMetre: scale * metre,
  };
}

// One zero-length stroke per cafe. With a round line cap each shows as a dot, in far less markup than a circle each.
export function dotPath(points: Point[]) {
  return [...new Set(points.map(([x, y]) => `M${x} ${y}h0`))].join('');
}
