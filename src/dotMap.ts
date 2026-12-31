import areaBounds from './areaBounds.json';
import { mercator, type Coordinate, type Point } from './mapProjection';

export type MiniBox = { w: number; h: number; pad: number; span?: number };
export type Ground = { south: number; west: number; north: number; east: number };

const equator = 40_075_017;
// Never -0, which would print as "-0" in a path.
const tenth = (value: number) => Math.round(value * 10) / 10 || 0;
export const latitude = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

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
    // The ground under the whole frame, padding included.
    bounds: {
      north: latitude(cy - h / 2 / scale),
      south: latitude(cy + h / 2 / scale),
      west: (cx - w / 2 / scale) * 360 - 180,
      east: (cx + w / 2 / scale) * 360 - 180,
    } as Ground,
  };
}

// The least ground width for a drawing round one cafe that also holds these others, with room for a whole dot.
// A cafe that would take the frame past `reach` metres above and below the middle is left outside, and widens nothing.
export function spanToHold(middle: Coordinate, others: Coordinate[], box: MiniBox, reach: number) {
  const { w, h, pad, span = 150 } = box;
  const { project } = miniMap([middle], box);
  const edge = 5;
  const most = (reach * (h - 2 * pad)) / (h / 2);
  const needed = others
    .map(project)
    .map(([x, y]) => span * Math.max(Math.abs(x - w / 2) / (w / 2 - edge), Math.abs(y - h / 2) / (h / 2 - edge)));
  return Math.max(span, ...needed.filter((value) => value <= most));
}

// The other districts whose cafes may fall on this ground. Each district's box is the box round its own cafes.
export function districtsIn({ south, west, north, east }: Ground, own: string) {
  return Object.entries(areaBounds)
    .filter(([code, [s, w, n, e]]) => code !== own && s <= north && n >= south && w <= east && e >= west)
    .map(([code]) => code);
}

// Moves pins that would cover each other apart, by the least that leaves each its own radius.
// The first point is the start and is never moved. The frame is `w` by `h` and a pin stays whole inside it.
export function spread(points: Point[], radii: number[], { w, h }: { w: number; h: number }): Point[] {
  const at = points.map(([x, y]) => [x, y]);
  const pinned = points.map(() => false);
  for (let round = 0; round < 60; round++) {
    let moved = false;
    for (let i = 0; i < at.length; i++) {
      for (let j = i + 1; j < at.length; j++) {
        const need = radii[i] + radii[j];
        let dx = at[j][0] - at[i][0],
          dy = at[j][1] - at[i][1];
        if (Math.hypot(dx, dy) >= need - 0.05) continue;
        moved = true;
        // Two cafes on one spot, or a pin held by the frame's edge, have no way out along their own line.
        if (Math.hypot(dx, dy) < 0.5 || pinned[i] || pinned[j]) dx += (dx < 0 || (!dx && j % 2 === 0) ? -1 : 1) * 2;
        const gap = Math.hypot(dx, dy);
        const push = need - Math.min(gap, need);
        const share = i === 0 ? 1 : 0.5;
        at[j][0] += (dx / gap) * push * share;
        at[j][1] += (dy / gap) * push * share;
        if (i !== 0) {
          at[i][0] -= (dx / gap) * push * (1 - share);
          at[i][1] -= (dy / gap) * push * (1 - share);
        }
      }
    }
    for (let k = 1; k < at.length; k++) {
      const x = Math.min(w - radii[k], Math.max(radii[k], at[k][0]));
      const y = Math.min(h - radii[k], Math.max(radii[k], at[k][1]));
      pinned[k] = x !== at[k][0] || y !== at[k][1];
      at[k] = [x, y];
    }
    if (!moved) break;
  }
  return at.map(([x, y], k) => (k ? [tenth(x), tenth(y)] : points[0])) as Point[];
}

// One zero-length stroke per cafe. With a round line cap each shows as a dot, in far less markup than a circle each.
export function dotPath(points: Point[]) {
  return [...new Set(points.map(([x, y]) => `M${x} ${y}h0`))].join('');
}

export type Box = [left: number, top: number, right: number, bottom: number];
const crosses = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

// The width of a name set in 12px bold, in pixels. Counted from the letters, a little over what the browser draws,
// so the place worked out here holds in the first HTML before any text is measured.
export function nameWidth(text: string) {
  return Array.from(text).reduce(
    (sum, glyph) => sum + (/[가-힣]/.test(glyph) ? 11 : /\s/.test(glyph) ? 3.5 : /[A-Z…]/.test(glyph) ? 9 : /[a-z0-9.,·'&-]/.test(glyph) ? 7.5 : 12),
    0,
  );
}

// Where the name of each alternative goes: beside its pin on the side away from the start if there is room,
// else the other side, under or over. A name stays whole inside the frame, off every mark and off the other name.
// A name with no such place is left out. `marks` and `radii` begin with the start, `sizes` with the first alternative.
export function nameSpots(marks: Point[], radii: number[], sizes: { w: number; h: number }[], { w, h }: { w: number; h: number }) {
  const gap = 2;
  const pins = marks.map(([x, y], i): Box => [x - radii[i], y - radii[i], x + radii[i], y + radii[i]]);
  const taken: Box[] = [];
  return sizes.map((size, n) => {
    const i = n + 1;
    const [x, y] = marks[i];
    const r = radii[i];
    const right: Box = [x + r + gap, y - size.h / 2, x + r + gap + size.w, y + size.h / 2];
    const left: Box = [x - r - gap - size.w, y - size.h / 2, x - r - gap, y + size.h / 2];
    // Under or over a pin the name slides along to stay in the frame.
    const from = Math.min(w - size.w, Math.max(0, x - size.w / 2));
    const under: Box = [from, y + r + gap, from + size.w, y + r + gap + size.h];
    const over: Box = [from, y - r - gap - size.h, from + size.w, y - r - gap];
    const sides = x >= marks[0][0] ? [right, left, under, over] : [left, right, under, over];
    const rect = sides.find(
      (side) =>
        side[0] >= 0 && side[1] >= 0 && side[2] <= w && side[3] <= h &&
        !pins.some((pin) => crosses(side, pin)) &&
        !taken.some((other) => crosses(side, other)),
    );
    if (!rect) return undefined;
    taken.push(rect);
    // The drawn name may be narrower than counted, so it is held by the edge nearest its pin.
    const hold = rect === right || (rect !== left && from === 0) ? 'start' : rect === left || from === w - size.w ? 'end' : 'middle';
    return { rect, hold: hold as 'start' | 'end' | 'middle' };
  });
}
