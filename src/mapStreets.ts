import { mercator, pixels, screenPoint, type Camera, type MapSize, type Point } from './mapProjection';

type Bounds = [left: number, top: number, right: number, bottom: number];

type Streets = typeof import('../data/streets.json');
const xy = ([lon, lat]: number[]) => mercator({ lon, lat });
function prepare(streets: Streets) {
  const polygons = [streets.buildings, streets.parks, streets.water].map((rows) =>
    rows.map((row) => row.map(xy)),
  );
  const roads = streets.roads.map(({ kind, points }) => ({ kind, points: points.map(xy) }));
  return {
    polygons,
    paths: roads.filter(({ kind }) => kind === 'path'),
    services: roads.filter(({ kind }) => kind === 'service'),
    residential: roads.filter(({ kind }) => kind === 'residential'),
    main: roads.filter(({ kind }) => kind === 'primary' || kind === 'secondary'),
    rail: roads.filter(({ kind }) => kind === 'rail'),
  };
}
type Geometry = ReturnType<typeof prepare>;
let geometry: Geometry | undefined;
let request: Promise<void> | undefined;

// The street data is only fetched once a map or the home page's scene is on screen, never with the first load.
export function loadLocalStreets() {
  request ??= import('../data/streets.json')
    .then((file) => {
      geometry = prepare(file.default);
    })
    .catch((error) => {
      request = undefined;
      throw error;
    });
  return request;
}
const northWest = mercator({ lat: 37.553, lon: 127.038 });
const southEast = mercator({ lat: 37.535, lon: 127.071 });

const labels: Array<[number, number, string, number]> = [
  [127.05598, 37.5446, '성수역', 1],
  [127.04736, 37.5472, '뚝섬역', 1],
  [127.04451, 37.54354, '서울숲역', 2],
  [127.05067, 37.54615, '아차산로', 0],
  [127.0598, 37.5436, '아차산로', 0],
  [127.05672, 37.54292, '성수이로', 0],
  [127.0547, 37.54295, '연무장길', 0],
  [127.05003, 37.54253, '성수일로', 0],
  [127.04913, 37.54005, '뚝섬로', 0],
  [127.0598, 37.5402, '뚝섬로', 0],
  [127.0574, 37.54025, '성수동2가', 3],
  [127.0505, 37.54151, '성수동1가', 3],
  [127.05248, 37.54524, '연무장5길', 0],
  [127.05478, 37.54719, '아차산로7길', 0],
  [127.06188, 37.54122, '성수이로18길', 0],
  [127.0616, 37.54308, '성수이로20길', 0],
  [127.0636, 37.54002, '영동대교북단', 3],
  [127.0628, 37.54515, '성수2가3동', 3],
  [127.05501, 37.53936, '성덕정길', 0],
  [127.0577, 37.53914, '성수이로', 0],
  [127.0493, 37.5458, '성수일로', 0],
  [127.058, 37.5459, '성수이로', 0],
  [127.04714, 37.5421, '서울숲길', 0],
];

export function hasLocalStreets(camera: Camera, size: MapSize) {
  const [left, top] = screenPoint(northWest, camera, size);
  const [right, bottom] = screenPoint(southEast, camera, size);
  return left <= 0 && top <= 0 && right >= size.w && bottom >= size.h;
}

export function drawLocalStreets(
  canvas: HTMLCanvasElement,
  camera: Camera,
  size: MapSize,
  reserved: Bounds[],
  journal = false,
) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const ctx = context;
  const { w, h } = size;
  const dp = Math.min(3, window.devicePixelRatio || 1);
  const width = Math.round(w * dp);
  const height = Math.round(h * dp);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.setTransform(dp, 0, 0, dp, 0, 0);
  ctx.fillStyle = journal ? '#f4f0e6' : '#f2f3ee';
  ctx.fillRect(0, 0, w, h);
  if (!geometry) return;
  const { polygons, paths, services, residential, main, rail } = geometry;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  function draw(points: Point[]) {
    points.forEach((point, index) => {
      const [x, y] = screenPoint(point, camera, size);
      if (index) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
  }

  polygons.forEach((rows, index) => {
    ctx.fillStyle = [
      journal ? '#e8e1d4' : '#e5e8e2',
      journal ? '#cbd9c1' : '#c1e2cc',
      journal ? '#c8dce3' : '#badff3',
    ][index];
    ctx.beginPath();
    for (const row of rows) {
      draw(row);
      ctx.closePath();
    }
    ctx.fill('evenodd');
  });

  const detail = (pixels(camera.zoom) / pixels(17)) ** 0.53;
  function stroke(rows: Geometry['paths'], weight: number, color: string) {
    ctx.beginPath();
    ctx.lineWidth = weight * detail;
    ctx.strokeStyle = color;
    rows.forEach(({ points }) => draw(points));
    ctx.stroke();
  }
  stroke(paths, 2, journal ? '#fffdf7' : '#ffffff');
  stroke(services, 3.8, journal ? '#fffdf7' : '#ffffff');
  stroke(residential, 7, journal ? '#fffdf7' : '#ffffff');
  stroke(main, 14, journal ? '#dbd1c1' : '#dee0d7');
  stroke(main, 12.5, journal ? '#fffdf7' : '#ffffff');
  stroke(rail, 4.6, journal ? '#92baa0' : '#88c8a5');

  const taken = [...reserved];
  for (const [lon, lat, label, type] of labels) {
    if (!type && camera.zoom < (journal ? 15.7 : 16.55)) continue;
    const [x, y] = screenPoint(mercator({ lon, lat }), camera, size);
    ctx.font =
      (type === 3 ? '700 15px' : type ? '700 13px' : '500 11px') + ' "Pretendard Variable",sans-serif';
    const half = ctx.measureText(label).width / 2 + 2;
    const station = type === 1 || type === 2;
    const left = x + (station ? Math.min(-31, 9 - half) : -half);
    const right = x + (station ? 9 : 0) + half;
    const top = y - 13;
    const bottom = y + 13;
    if (
      left < 0 ||
      right > w ||
      y < 20 ||
      y > h - 20 ||
      taken.some(([l, t, r, b]) => left < r && right > l && top < b && bottom > t)
    )
      continue;

    ctx.save();
    ctx.translate(x, y);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (station) {
      ctx.fillStyle = type === 1 ? '#37a357' : '#94b0d2';
      ctx.beginPath();
      ctx.arc(-22, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(type === 1 ? '2' : '숲', -22, 1);
      ctx.translate(9, 0);
    }
    ctx.strokeStyle = journal ? '#fffcf5' : '#f7f9f5';
    ctx.lineWidth = 3;
    ctx.strokeText(label, 0, 0);
    ctx.fillStyle =
      type === 3
        ? journal
          ? '#a89c88'
          : '#95a69b'
        : type
          ? journal
            ? '#628574'
            : '#679c8e'
          : journal
            ? '#998b78'
            : '#808e84';
    ctx.fillText(label, 0, 0);
    ctx.restore();
    taken.push([left, top, right, bottom]);
  }
}
