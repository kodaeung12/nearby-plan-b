import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Coffee, Crosshair, Minus, Plus } from 'lucide-react';

import { drawLocalStreets, loadLocalStreets } from '../mapStreets';
import { fitCamera, mercator, pixels, screenPoint, type MapSize, type Point } from '../mapProjection';
import { distanceText, type Stop, type Route } from './engine';
export const who = (i: number) => (i ? '친구 ' + i : '나');
export const lines = ['#bc532b', '#34679b', '#18725e', '#8c478a', '#89611b'];
type Rect = [number, number, number, number];
const clip = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
export function MeetingMap({
  pts,
  route,
  edit,
  showPlace,
}: {
  pts: Stop[];
  route?: Route;
  edit: (i: number) => void;
  showPlace: () => void;
}) {
  const el = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<MapSize>({ w: 665, h: 410 });
  const [zoom, setZoom] = useState(0),
    [offset, setOffset] = useState<Point>([0, 0]);
  const drag = useRef<{ id: number; x: number; y: number; at: Point } | null>(null);
  const distance = distanceText;
  const { w, h } = size,
    compact = w < 500;
  const positions = route ? [...pts, route.stop] : pts;
  const coords = positions.map(mercator);
  const banner = compact ? 44 : 54;
  const camera = fitCamera(coords, { w, h: h - banner });
  camera.center[1] -= (banner / 2 - 16 - (compact ? 9 : 0)) / pixels(camera.zoom);
  const base = camera.zoom;
  camera.zoom = clip(base + zoom, 11, 19);
  const scale = pixels(camera.zoom);
  const bounds = [mercator({ lat: 37.553, lon: 127.038 }), mercator({ lat: 37.535, lon: 127.071 })];
  const constrain = (v: Point): Point =>
    v.map((n, i) => {
      const from = bounds[0][i] - camera.center[i],
        to = bounds[1][i] - camera.center[i];
      return clip(n, Math.min(0, from), Math.max(0, to));
    }) as Point;
  const center = camera.center.map((v, i) => v + offset[i]) as Point;
  const actual = { ...camera, center };
  const xy = coords.map((q) => screenPoint(q, actual, size));
  const [cx, cy] = xy[xy.length - 1];
  const reset = () => {
    setZoom(0);
    setOffset([0, 0]);
  };
  useEffect(() => {
    const box = el.current!;
    const ob = new ResizeObserver(() => setSize({ w: box.clientWidth, h: box.clientHeight }));
    ob.observe(box);
    return () => ob.disconnect();
  }, []);
  const signature = positions.map((v) => v.id).join('|');
  useEffect(reset, [signature]);
  const pins = pts.map((p, i) =>
    pts.findIndex((q) => q.id === p.id) === i ? pts.filter((q) => q.id === p.id).length : 0,
  );
  const radius = compact ? 14 : 18;
  const taken: Rect[] = compact
    ? [
        [w - 55, h - 157, w, h],
        [w - 127, h - 15, w, h],
        [0, h - 30, 95, h],
      ]
    : [
        [w - 55, h - 157, w, h],
        [w - 146, h - 20, w, h],
        [0, h - 43, 119, h],
      ];
  taken.push([w / 2 - (compact ? 158 : 184), 0, w / 2 + (compact ? 158 : 184), compact ? 50 : 71]);
  taken.push([0, 0, 50, 76]);
  const overlap = (rect: Rect, pad = 3) =>
    taken.some(
      (b) =>
        b[0] < rect[2] + pad && b[2] > rect[0] - pad && b[1] < rect[3] + pad && b[3] > rect[1] - pad,
    );
  function placeLabel(index: number, width: number, height: number, isDestination = false) {
    const [x, y] = xy[index];
    if (x < 0 || x > w || y < 0 || y > h) return;
    const d = width / 2 + (isDestination ? 18 : radius + 5),
      v = height / 2 + (isDestination ? 16 : radius + 2);
    const options = isDestination
      ? [
          [0, -v],
          [0, v],
          [-d, 0],
          [d, 0],
        ]
      : [
          [0, v],
          [0, -v],
          [x < cx ? -d : d, 0],
          [x < cx ? d : -d, 0],
          [-d, -9],
          [d, -9],
          [-d, 9],
          [d, 9],
        ];
    // Slide captions along the edge of their marker when the map is crowded.
    for (const direction of [-1, 1]) {
      for (const slide of [0.22, -0.22, 0.41, -0.41]) options.push([width * slide, direction * v]);
      for (const dy of [-height * 0.75, height * 0.75]) options.push([direction * d, dy]);
    }
    if (!isDestination)
      for (const gap of [8, 15, 22]) {
        for (const side of [-1, 1]) {
          for (const frac of [0, 0.25, -0.25, 0.46, -0.46])
            options.push([frac * width, side * (v + gap)]);
          options.push([side * d, height + gap], [side * d, -height - gap]);
        }
      }
    let best = Infinity,
      position;
    for (const [n, [dx, dy]] of options.entries()) {
      const l = clip(x + dx - width / 2, 6, w - 6 - width),
        t = y + dy - height / 2;
      const rect: Rect = [l, t, l + width, t + height];
      if (t < 5 || t + height > h - 5 || overlap(rect)) continue;
      let cost = n >= 20 ? 12 : 0;
      xy.forEach(([px, py], j) => {
        const margin = j === pts.length ? 10 : radius + 1;
        if (px > l - margin && px < l + width + margin && py > t - margin && py < t + height + margin)
          cost += 50;
        if (route && j < pts.length && pins[j]) {
          for (let k = 1; k < 36; k++) {
            const u = px + ((cx - px) * k) / 36,
              a = py + ((cy - py) * k) / 36;
            if (u > l && u < l + width && a > t && a < t + height) {
              cost += 3;
              break;
            }
          }
        }
      });
      if (cost < best) {
        best = cost;
        position = { left: l, top: t, width, height };
      }
      if (best === 0) break;
    }
    if (!position || (!isDestination && best >= 50)) return;
    const { left, top } = position;
    taken.push([left, top, left + width, top + height]);
    return position;
  }
  const title =
    route &&
    placeLabel(
      pts.length,
      Math.min(compact ? 155 : 211, 54 + route.stop.name.length * (compact ? 14 : 16)),
      compact ? 33 : 38,
      true,
    );
  const tags = pts.map((v, i) => {
    if (!pins[i]) return;
    const tag = placeLabel(
      i,
      Math.min(compact ? 118 : 165, (route ? 65 : 20) + v.name.length * (compact ? 11 : 13)),
      compact ? 24 : 28,
    );
    // On the narrowest screens the pin already identifies the person.
    if (!tag && route) return placeLabel(i, 54, 22);
    return tag;
  });
  const covers = xy.map(([x, y]): Rect => [x - radius, y - radius, x + radius, y + radius]);
  const [streets, setStreets] = useState(false);
  useEffect(() => {
    let mounted = true;
    loadLocalStreets().then(
      () => {
        if (mounted) setStreets(true);
      },
      () => {},
    );
    return () => {
      mounted = false;
    };
  }, []);
  useEffect(() => {
    if (canvas.current) drawLocalStreets(canvas.current, actual, size, [...taken, ...covers], true);
  }, [signature, zoom, offset, size, streets]);
  function move(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    setOffset(constrain([d.at[0] - (e.clientX - d.x) / scale, d.at[1] - (e.clientY - d.y) / scale]));
  }
  return (
    <div ref={el} className="town" role="group" aria-label="성수동 약속 지도">
      <div
        className="drag"
        tabIndex={0}
        role="application"
        aria-label="방향키로 지도 이동, 홈 키로 되돌리기"
        style={{ touchAction: zoom > 0 ? 'none' : 'pan-y' }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: offset };
        }}
        onPointerMove={move}
        onLostPointerCapture={() => (drag.current = null)}
        onKeyDown={(e) => {
          if (e.key === 'Home') {
            e.preventDefault();
            reset();
            return;
          }
          const direction: Record<string, Point> = {
            ArrowRight: [1, 0],
            ArrowLeft: [-1, 0],
            ArrowUp: [0, -1],
            ArrowDown: [0, 1],
          };
          const step = direction[e.key];
          if (!step) return;
          e.preventDefault();
          setOffset(constrain([offset[0] + (step[0] * 60) / scale, offset[1] + (step[1] * 60) / scale]));
        }}
      >
        <canvas ref={canvas} />
        <svg className="paths" width={w} height={h} aria-hidden="true">
          {route &&
            pts.map(
              (_, i) =>
                pins[i] > 0 && (
                  <g key={i}>
                    {['white', lines[i]].map((s, k) => (
                      <line
                        key={s}
                        x1={xy[i][0]}
                        y1={xy[i][1]}
                        x2={cx}
                        y2={cy}
                        stroke={s}
                        strokeWidth={k ? 2.8 : 5.5}
                        strokeLinecap="round"
                        strokeDasharray={k ? '5 6' : undefined}
                        opacity={k ? 1 : 0.84}
                      />
                    ))}
                  </g>
                ),
            )}
        </svg>
      </div>
      <a className="osm" target="_blank" rel="noreferrer" href="https://www.openstreetmap.org/copyright">
        © OpenStreetMap contributors
      </a>
      {pts.map(
        (p, i) =>
          pins[i] > 0 && (
            <div key={i}>
              <button
                className="pin"
                style={{ left: xy[i][0], top: xy[i][1], backgroundColor: lines[i] }}
                aria-label={who(i) + ' 위치 바꾸기'}
                onClick={() => edit(i)}
              >
                {i || '나'}
                {pins[i] > 1 && <strong>{pins[i]}명</strong>}
              </button>
              {tags[i] && (
                <button className="tagPin" style={tags[i]} onClick={() => edit(i)}>
                  {tags[i].width !== 54 && <b>{p.name}</b>}
                  {route && <span>{distance(route.dist[i])}</span>}
                </button>
              )}
            </div>
          ),
      )}
      {route && (
        <>
          <span className="dotPin" style={{ left: cx, top: cy }} />
          {title && (
            <button className="goal" style={title} title="추천 카페 위치 확인" onClick={showPlace}>
              <Coffee size={17} />
              <b>
                {compact
                  ? route.stop.name.replace('클래식 해례커피 성수본점', '해례커피 성수점')
                  : route.stop.name}
              </b>
            </button>
          )}
        </>
      )}
      <div className="compass" aria-hidden="true">
        N
        <svg viewBox="0 0 20 28" width="18">
          <path fill="currentColor" d="M10 0L1 27l9-6z" />
          <path fill="none" stroke="currentColor" strokeWidth="1.2" d="M10 2L19 27l-9-6Z" />
        </svg>
      </div>
      <div className="controls">
        <button
          aria-label="지도 확대"
          disabled={zoom >= 2 || camera.zoom >= 19}
          onClick={() => setZoom(zoom + 0.5)}
        >
          <Plus size={19} />
        </button>
        <button aria-label="지도 축소" disabled={zoom <= -1} onClick={() => setZoom(zoom - 0.5)}>
          <Minus size={19} />
        </button>
        <button aria-label="지도 맞추기" onClick={reset}>
          <Crosshair size={18} />
        </button>
      </div>
      <span className="legend">
        <i />
        직선거리 기준
      </span>
    </div>
  );
}
