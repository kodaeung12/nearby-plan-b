export type Point = [x: number, y: number];
export type Coordinate = { lat: number; lon: number };
export type MapSize = { w: number; h: number };
export type Camera = { center: Point; zoom: number };

export const tileSize = 256;
const minZoom = 5;
const maxZoom = 19;
const maxLatitude = 85.05112878;
const radians = Math.PI / 180;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const pixels = (zoom: number) => tileSize * 2 ** zoom;
export const limitZoom = (zoom: number) => clamp(zoom, minZoom, maxZoom);

export function mercator({ lat, lon }: Coordinate): Point {
  const latitude = clamp(lat, -maxLatitude, maxLatitude) * radians;
  return [(lon + 180) / 360, (1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2];
}

export function screenPoint([x, y]: Point, { center, zoom }: Camera, { w, h }: MapSize): Point {
  const scale = pixels(zoom);
  return [(x - center[0]) * scale + w / 2, (y - center[1]) * scale + h / 2];
}

export function fitCamera(points: Point[], { w, h }: MapSize, rightInset = 0): Camera {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs),
    right = Math.max(...xs);
  const top = Math.min(...ys),
    bottom = Math.max(...ys);
  const rightPadding = rightInset + 24;
  const horizontalPadding = Math.max(w < 480 ? 125 : 170, rightPadding + 42);
  const fit = Math.min(
    Math.max(w - horizontalPadding, w / 2) / Math.max(right - left, 1e-8),
    Math.max(h - 150, h / 2) / Math.max(bottom - top, 1e-8),
  );
  const zoom = limitZoom(Math.min(points.length === 1 ? 16.7 : 17.6, Math.log2(fit / tileSize)));
  const scale = pixels(zoom);
  // Only move the route left when its rightmost pin would reach a control.
  const sideMargin = (w - (right - left) * scale) / 2;
  const xOffset = Math.max(12, rightPadding - sideMargin);
  return { center: [(left + right) / 2 + xOffset / scale, (top + bottom) / 2 - 16 / scale], zoom };
}

export function moveCamera(
  camera: Camera,
  size: MapSize,
  from: Point,
  to: Point,
  targetZoom = camera.zoom,
): Camera {
  const zoom = limitZoom(targetZoom);
  const previousScale = pixels(camera.zoom);
  const nextScale = pixels(zoom);
  const middle: Point = [size.w / 2, size.h / 2];
  const center = middle.map((origin, axis) =>
    clamp(
      camera.center[axis] + (from[axis] - origin) / previousScale - (to[axis] - origin) / nextScale,
      0,
      1,
    ),
  ) as Point;
  return { center, zoom };
}

export function distanceLabel(a: Coordinate, b: Coordinate) {
  const lat = Math.sin(((a.lat - b.lat) * radians) / 2);
  const lon = Math.sin(((a.lon - b.lon) * radians) / 2);
  const chord = lat ** 2 + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * lon ** 2;
  const metres = 12_742_000 * Math.asin(Math.sqrt(clamp(chord, 0, 1)));
  if (metres < 10) return Math.round(metres) + 'm';
  if (metres < 1000) return Math.round(metres / 10) * 10 + 'm';
  return Number((metres / 1000).toFixed(1)) + 'km';
}

export type Tile = {
  id: string;
  url: string;
  left: number;
  top: number;
  edge: number;
};

export function visibleTiles(camera: Camera, size: MapSize): Tile[] {
  const zoom = Math.round(camera.zoom);
  const columns = 2 ** zoom;
  const edge = pixels(camera.zoom) / columns;
  const [left, top] = screenPoint([0, 0], camera, size);
  const tiles: Tile[] = [];
  for (let y = Math.max(0, Math.floor(-top / edge)); y < Math.min(columns, (size.h - top) / edge); y++) {
    for (
      let x = Math.max(0, Math.floor(-left / edge));
      x < Math.min(columns, (size.w - left) / edge);
      x++
    ) {
      const id = `${zoom}/${x}/${y}`;
      tiles.push({
        id,
        url: `https://tile.openstreetmap.org/${id}.png`,
        left: left + x * edge,
        top: top + y * edge,
        edge: edge + 0.25,
      });
    }
  }
  return tiles;
}
