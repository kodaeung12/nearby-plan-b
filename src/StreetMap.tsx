import { useEffect, useState, useRef, type PointerEvent } from 'react';
import { Maximize2, Minimize2, Plus, Minus, LocateFixed, Coffee } from 'lucide-react';
import streets from '../data/streets.json';
import { type Venue, type Key, span } from './places';
type XY = [number, number];
const ground = (lon: number, lat: number): XY => [(lon - 127.05) * 88180, (37.545 - lat) * 111195];
const xy = (p: number[]) => ground(p[0], p[1]);
const lines = [...streets.roads.map((r) => ({ ...r, pts: r.points.map(xy) }))];
const polys = [streets.buildings, streets.parks, streets.water].map((list) =>
  list.map((row) => row.map(xy)),
);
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
const colors = ['#213e39', '#eb552a', '#146e54'];
// Reserve marker hit areas and controls before placing names and optional distances.
function layout(points: XY[], spots: Venue[], w: number, h: number) {
  const compact = points.some(([x, y], i) =>
    points.some(([a, b], j) => i !== j && Math.hypot(x - a, y - b) < 51),
  );
  const hit = compact ? 15 : 21;
  const reserved = [
    [w - 57, 0, w, 58],
    [w - 57, h - 150, w, h],
    [0, h - 21, w, h],
    ...points.map(([x, y]) => [x - hit, y - (compact ? 31 : 46), x + hit, y + 1]),
  ];
  function tryPosition(x: number, y: number, r: number, t: number) {
    if (x - r < 3 || x + r > w - 3 || y - t < 3 || y + t > h - 3) return false;
    if (
      reserved.some(
        ([l, top, right, btm]) =>
          x - r < right + 2 && x + r > l - 2 && y - t < btm + 2 && y + t > top - 2,
      )
    )
      return false;
    reserved.push([x - r, y - t, x + r, y + t]);
    return true;
  }
  const names = points.map(([x, y], i) => {
    const r = Math.ceil(spots[i].short.length * 6.9 + 12);
    const clamp = (a: number) => Math.max(r + 5, Math.min(w - r - 5, a));
    const top = compact ? -49 : -64;
    const side = hit + r + 5;
    for (const [dx, dy] of [
      [0, top],
      [0, 21],
      [-side, -21],
      [side, -21],
      [-28, top],
      [28, top],
      [-32, 21],
      [32, 21],
      [-side, top],
      [side, top],
    ]) {
      const center = clamp(x + dx);
      if (Math.abs(center - x) > side + 1) continue;
      if (tryPosition(center, y + dy, r, 14)) return { left: 20 + center - x, top: 42 + dy - 13 };
    }
    return null;
  });
  const distances = points.map(([x, y], i) => {
    if (!i) return null;
    const [a, b] = points[i - 1],
      len = Math.hypot(x - a, y - b);
    if (len < 87) return null;
    for (const offset of [0, 17, -17, 30, -30]) {
      for (const ratio of [0.5, 0.39, 0.61]) {
        const mx = a + (x - a) * ratio + (offset * (y - b)) / len;
        const my = b + (y - b) * ratio - (offset * (x - a)) / len;
        if (tryPosition(mx, my, 25, 11)) return { left: mx, top: my };
      }
    }
    return null;
  });
  return { names, distances, compact };
}
type Props = {
  spots: Venue[];
  step: number;
  active: Key;
  onSelect: (id: Key) => void;
  full?: boolean;
  onFull: () => void;
};
export function StreetMap({ spots, step, active, onSelect, onFull, full = false }: Props) {
  const wrap = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 }),
    [view, setView] = useState({ z: 1, x: 0, y: 0 });
  const drag = useRef<{ id: number; x: number; y: number; ox: number; oy: number } | null>(null);
  const { w, h } = size;
  const coords = spots.map((p) => ground(p.lon, p.lat));
  const xs = coords.map((c) => c[0]),
    ys = coords.map((c) => c[1]);
  const mid = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const sm = w < 480;
  const scale =
    Math.min(
      Math.max(125, w - (sm ? 140 : 198)) / Math.max(245, Math.max(...xs) - Math.min(...xs)),
      Math.max(90, h - (sm ? 158 : 183)) / Math.max(145, Math.max(...ys) - Math.min(...ys)),
      spots.length === 1 ? 0.76 : 1.5,
    ) * view.z;
  const project = ([x, y]: XY): XY => [
    (x - mid[0] - view.x) * scale + w / 2 - 6,
    (y - mid[1] - view.y) * scale + h / 2 + 20,
  ];
  const points = coords.map(project);
  const { names, distances, compact } = layout(points, spots, w, h);
  const key = spots.map((v) => v.id).join();
  useEffect(() => {
    const ob = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setSize({ w: Math.round(width), h: Math.round(height) });
    });
    ob.observe(wrap.current!);
    return () => ob.disconnect();
  }, []);
  function reset() {
    setView({ z: 1, x: 0, y: 0 });
  }
  useEffect(reset, [key]);
  function zoom(by: number) {
    setView((v) => ({ ...v, z: Math.min(2.8, Math.max(0.8, v.z * by)) }));
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    setView((v) => ({
      ...v,
      x: Math.min(430, Math.max(-430, d.ox - (e.clientX - d.x) / scale)),
      y: Math.min(350, Math.max(-350, d.oy - (e.clientY - d.y) / scale)),
    }));
  }
  useEffect(() => {
    if (!canvas.current || !w || !h) return;
    const ctx = canvas.current.getContext('2d');
    if (!ctx) return;
    const dp = Math.min(3, window.devicePixelRatio || 1);
    canvas.current.width = w * dp;
    canvas.current.height = h * dp;
    ctx.scale(dp, dp);
    ctx.fillStyle = '#f1efe7';
    ctx.fillRect(0, 0, w, h);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const draw = (pts: XY[]) => {
      let on = false;
      for (const point of pts) {
        const [x, y] = project(point);
        if (on) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        on = true;
      }
    };
    polys.forEach((rows, i) => {
      ctx.fillStyle = ['#e6e2d8', '#c8dfbb', '#b6dce9'][i];
      ctx.beginPath();
      for (const line of rows) {
        draw(line);
        ctx.closePath();
      }
      ctx.fill('evenodd');
    });
    const detail = Math.pow(scale, 0.53);
    const stroke = (path: typeof lines, width: number, c: string) => {
      ctx.beginPath();
      ctx.lineWidth = width * detail;
      ctx.strokeStyle = c;
      for (const row of path) draw(row.pts);
      ctx.stroke();
    };
    const main = lines.filter((r) => r.kind === 'primary' || r.kind === 'secondary');
    stroke(
      lines.filter((r) => r.kind === 'path'),
      2,
      '#fffef9',
    );
    stroke(
      lines.filter((r) => r.kind === 'service'),
      3.8,
      '#fffefb',
    );
    stroke(
      lines.filter((r) => r.kind === 'residential'),
      7,
      '#fffefb',
    );
    stroke(main, 14, '#e5dfd1');
    stroke(main, 12.5, '#fffcf2');
    stroke(
      lines.filter((r) => r.kind === 'rail'),
      4.6,
      '#84c998',
    );
    const taken: number[][] = points.map(([x, y]) => [x - 46, y - 77, x + 46, y + 11]);
    for (const [lon, lat, label, t] of labels) {
      const [x, y] = project(ground(lon, lat));
      const r = label.length * (t === 3 ? 7 : 5.6) + (t === 1 ? 13 : 0);
      if (
        x < r ||
        x > w - r ||
        y < 20 ||
        y > h - 20 ||
        taken.some(([l, b, a, d]) => x - r < a && x + r > l && y - 10 < d && y + 10 > b)
      )
        continue;
      if (t === 0 && view.z < 0.95) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font =
        (t === 3 ? '700 15px' : t ? '700 13px' : '500 11px') + ' "Pretendard Variable",sans-serif';
      if (t === 1 || t === 2) {
        ctx.fillStyle = t === 1 ? '#37a357' : '#dbaa38';
        ctx.beginPath();
        ctx.arc(-22, 0, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillText(t === 1 ? '2' : '숲', -22, 1);
        ctx.translate(9, 0);
      }
      ctx.strokeStyle = '#faf9ef';
      ctx.lineWidth = 3;
      ctx.strokeText(label, 0, 0);
      ctx.fillStyle = t === 3 ? '#a7a293' : t ? '#41824e' : '#9a988d';
      ctx.fillText(label, 0, 0);
      ctx.restore();
      taken.push([x - r, y - 13, x + r, y + 13]);
    }
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1],
        [bx, by] = points[i];
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#fffdfa';
      ctx.stroke();
      ctx.setLineDash([6, 7]);
      ctx.strokeStyle = colors[step + i];
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [key, w, h, view, step]);
  return (
    <div
      ref={wrap}
      className={'map' + (full ? ' fullMap' : '')}
      role="region"
      aria-label="성수 카페 위치 지도"
    >
      <div
        className="pan"
        onPointerDown={(e) => {
          if (e.isPrimary && (e.pointerType !== 'touch' || full || view.z > 1)) {
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: view.x, oy: view.y };
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        style={{ touchAction: full || view.z > 1 ? 'none' : 'pan-y' }}
      >
        <canvas aria-hidden ref={canvas} />
      </div>
      {w > 0 &&
        points.map(([x, y], i) => {
          const p = spots[i],
            n = i === 0 ? 0 : i + step;
          return (
            <button
              key={p.id}
              className={
                'pin pin' + n + (active === p.id ? ' focused' : '') + (compact ? ' compact' : '')
              }
              style={{ left: x, top: y }}
              aria-label={p.name + ' 자세히 보기'}
              onClick={() => onSelect(p.id)}
            >
              {names[i] && (
                <span className="pinName" style={names[i]}>
                  {p.short}
                </span>
              )}
              <span className="marker">{n ? n : <Coffee strokeWidth={2.6} size={18} />}</span>
            </button>
          );
        })}
      {w > 0 &&
        distances.map(
          (style, i) =>
            style && (
              <span key={i} className="measure" style={style}>
                {span(spots[i - 1].id, spots[i].id)}
              </span>
            ),
        )}
      <button
        className="mapExpand"
        aria-label={full ? '확대 지도 닫기' : '지도 크게 보기'}
        onClick={onFull}
      >
        {full ? <Minimize2 /> : <Maximize2 />}
      </button>
      <div className="tools">
        <button onClick={reset} title="모든 장소가 보이도록 맞추기" aria-label="지도 원래대로">
          <LocateFixed />
        </button>
        <button onClick={() => zoom(1.3)} disabled={view.z >= 2.8} aria-label="지도 확대">
          <Plus />
        </button>
        <button onClick={() => zoom(1 / 1.3)} disabled={view.z <= 0.8} aria-label="지도 축소">
          <Minus />
        </button>
      </div>
      <span className="mapCredit">
        직선거리 ·{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          © OpenStreetMap contributors
        </a>
      </span>
    </div>
  );
}
