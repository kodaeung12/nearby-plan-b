import { latitude, miniMap, type Ground } from './dotMap';
import { mercator, tileSize, type Camera, type Coordinate, type Point } from './mapProjection';

export type Rect = [left: number, top: number, right: number, bottom: number];

// The home page's opening scene: the cafe that is full and the two cafes its visitors split up for.
// One drawing unit is about 1.1px on a 360px-wide phone, where the labels take the most room.
export const sceneBox = { w: 300, h: 164 };
// A name card with its distance, the start's label, and the gap each keeps from its mark.
const card = { w: 102, h: 43, gap: 9 };
const tag = { w: 102, h: 43, gap: 9 };
// "대림창고가 만석이라면": the scene supposes the cafe is full and does not report its seats.
export const ifFull = (name: string) => {
  const last = name.charCodeAt(name.length - 1) - 0xac00;
  return [name + (last >= 0 && last < 11172 && last % 28 ? '이' : '가'), '만석이라면'];
};
const markRadius = 8;
const side = 53;

const tenth = (value: number) => Math.round(value * 10) / 10 || 0;
const overlap = (a: Rect, b: Rect) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const around = ([x, y]: Point, r: number): Rect => [x - r, y - r, x + r, y + r];
function label([x, y]: Point, { w, h, gap }: typeof card, below: boolean): Rect {
  const top = below ? y + gap : y - gap - h;
  return [x - w / 2, top, x + w / 2, top + h];
}

export function forkScene(start: Coordinate, stops: Coordinate[]) {
  const spots = [start, ...stops];
  // A label goes above its cafe, and the start's under it. The frame keeps room for whichever falls at its edge.
  const north = Math.max(...spots.map((spot) => spot.lat));
  const south = Math.min(...spots.map((spot) => spot.lat));
  const above = start.lat === north && stops.length > 0 ? tag : card;
  const under = start.lat === south ? tag : card;
  const room = { top: above.h + above.gap + 1, bottom: under.h + under.gap + 1 };
  const inner = { w: sceneBox.w - 2 * side, h: sceneBox.h - room.top - room.bottom, pad: 0 };
  const map = miniMap(spots, inner);
  const project = (spot: Coordinate): Point => {
    const [x, y] = map.project(spot);
    return [tenth(x + side), tenth(y + room.top)];
  };
  const at = spots.map(project);

  const marks = at.map((point) => around(point, markRadius));
  const taken: Rect[] = [];
  const fits = (rect: Rect, own: number) =>
    rect[1] >= 0 &&
    rect[3] <= sceneBox.h &&
    !marks.some((mark, i) => i !== own && overlap(rect, mark)) &&
    !taken.some((other) => overlap(rect, other));
  // The start's label is settled first, then each cafe's card finds the side that is still free.
  const settle = (i: number, size: typeof card, preferBelow: boolean) => {
    const below = fits(label(at[i], size, preferBelow), i) || !fits(label(at[i], size, !preferBelow), i)
      ? preferBelow
      : !preferBelow;
    taken.push(label(at[i], size, below));
    return below;
  };
  const startBelow = settle(0, tag, start.lat !== north || stops.length === 0);
  const below = stops.map((stop, i) => settle(i + 1, card, stop.lat === south && start.lat !== south));

  // The ground under the whole frame, the labels' room included.
  const perLon = inner.w / (map.bounds.east - map.bounds.west);
  const west = map.bounds.west - side / perLon;
  const east = map.bounds.east + side / perLon;
  const y = (lat: number) => mercator({ lat, lon: 0 })[1];
  const perUnit = (y(map.bounds.south) - y(map.bounds.north)) / inner.h;
  const top = y(map.bounds.north) - room.top * perUnit;
  const bottom = y(map.bounds.south) + room.bottom * perUnit;
  const bounds: Ground = { north: latitude(top), south: latitude(bottom), west, east };

  return {
    at,
    startBelow,
    below,
    project,
    inside: ([px, py]: Point) => px >= 0 && px <= sceneBox.w && py >= 0 && py <= sceneBox.h,
    perMetre: map.perMetre,
    bounds,
    // The camera that lays the street drawing under a frame `width` pixels wide.
    camera(width: number): Camera {
      const [left] = mercator({ lat: 0, lon: west });
      const [right] = mercator({ lat: 0, lon: east });
      return { center: [(left + right) / 2, (top + bottom) / 2], zoom: Math.log2(width / (right - left) / tileSize) };
    },
  };
}

// Where the marks and the labels lie, in drawing units. The start comes first in both lists.
export function sceneRects({ at, startBelow, below }: Pick<ReturnType<typeof forkScene>, 'at' | 'startBelow' | 'below'>) {
  return {
    marks: at.map((point) => around(point, markRadius)),
    labels: at.map((point, i) => (i ? label(point, card, below[i - 1]) : label(point, tag, startBelow))),
  };
}
