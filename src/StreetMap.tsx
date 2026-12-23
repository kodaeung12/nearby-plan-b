import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Coffee, LocateFixed, Maximize2, Minimize2 } from 'lucide-react';
import { drawLocalStreets, hasLocalStreets } from './mapStreets';
import {
  distanceLabel,
  fitCamera,
  limitZoom,
  mercator,
  moveCamera,
  screenPoint,
  visibleTiles,
  type Camera,
  type Coordinate,
  type MapSize,
  type Point,
} from './mapProjection';

type Spot = Coordinate & { id: string; name: string; short: string };
type Focus = { id: string; seq: number };
type Bounds = [left: number, top: number, right: number, bottom: number];
type PointerSession = { points: Map<number, Point>; start: Point; moved: boolean };
type Props = {
  spots: Spot[];
  step: number;
  active: string;
  onSelect: (id: string) => void;
  focus?: Focus;
  full?: boolean;
  onFull: () => void;
  onReset?: () => void;
};

const colors = ['#213e39', '#eb552a', '#146e54'];

function layout(points: Point[], spots: Spot[], labels: string[], { w, h }: MapSize, active: string) {
  const compact = points.some(([x, y], i) =>
    points.some(([a, b], j) => i < j && Math.hypot(x - a, y - b) < 51),
  );
  const hit = compact ? 15 : 21;
  const reserved: Bounds[] = [
    [w - 57, 0, w, 58],
    [w - 57, h - 70, w, h],
    [0, h - 21, w, h],
    ...points.map(([x, y]): Bounds => [x - hit, y - (compact ? 32 : 46), x + hit, y + 1]),
  ];
  function reserve(x: number, y: number, r: number, t: number) {
    if (x - r < 4 || x + r > w - 4 || y - t < 4 || y + t > h - 4) return false;
    if (
      reserved.some(
        ([left, top, right, bottom]) =>
          x - r < right + 2 && x + r > left - 2 && y - t < bottom + 2 && y + t > top - 2,
      )
    )
      return false;
    reserved.push([x - r, y - t, x + r, y + t]);
    return true;
  }

  const names: Array<{ left: number; top: number; maxWidth: number } | null> = points.map(() => null);
  const indices = points
    .map((_, i) => i)
    .sort((i, j) => Number(spots[j].id === active) - Number(spots[i].id === active));
  for (const i of indices) {
    const [x, y] = points[i];
    const maxWidth = Math.min(218, w - 12);
    const width = [...spots[i].short].reduce(
      (sum, char) => sum + (char.charCodeAt(0) > 127 ? 14 : 8),
      24,
    );
    const r = Math.min(maxWidth, width) / 2;
    const above = compact ? -50 : -64;
    const side = hit + r + 7;
    for (const [dx, dy] of [
      [0, above],
      [0, 21],
      [-side, -21],
      [side, -21],
      [-28, above],
      [28, above],
      [-32, 21],
      [32, 21],
      [-side, above],
      [side, above],
      [0, above - 28],
      [0, 49],
    ]) {
      const center = Math.max(r + 5, Math.min(w - r - 5, x + dx));
      if (Math.abs(center - x) > side + 1) continue;
      if (reserve(center, y + dy, r, 14)) {
        names[i] = { left: 20 + center - x, top: 42 + dy - 13, maxWidth };
        break;
      }
    }
  }

  const distances = points.map(([x, y], i) => {
    if (!i) return null;
    const [a, b] = points[i - 1];
    const length = Math.hypot(x - a, y - b);
    if (length < 82) return null;
    for (const offset of [0, 17, -17, 30, -30, 43, -43]) {
      for (const ratio of [0.5, 0.39, 0.61]) {
        const left = a + (x - a) * ratio + (offset * (y - b)) / length;
        const top = b + (y - b) * ratio - (offset * (x - a)) / length;
        if (reserve(left, top, labels[i].length * 3.4 + 9, 11)) return { left, top };
      }
    }
    return null;
  });
  return { names, distances, compact, reserved };
}

function RasterMap({ camera, size, place }: { camera: Camera; size: MapSize; place: Spot }) {
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const tiles = visibleTiles(camera, size);
  const hasFailure = tiles.some(({ id }) => unavailable.includes(id));
  return (
    <>
      <div className="mapTiles" aria-hidden>
        {tiles.map(({ id, left, top, edge, url }) => (
          <img
            key={id}
            src={url}
            alt=""
            draggable={false}
            referrerPolicy="strict-origin-when-cross-origin"
            decoding="async"
            style={{
              left,
              top,
              width: edge,
              height: edge,
              visibility: unavailable.includes(id) ? 'hidden' : undefined,
            }}
            onLoad={() =>
              setUnavailable((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : prev))
            }
            onError={() =>
              setUnavailable((prev) => (prev.includes(id) ? prev : [...prev.slice(-99), id]))
            }
          />
        ))}
      </div>
      {hasFailure && (
        <p className="mapUnavailable" role="status">
          지도 배경을 모두 불러오지 못했어요.
          <span>
            {place.short} · {place.lat.toFixed(5)}, {place.lon.toFixed(5)}
          </span>
        </p>
      )}
    </>
  );
}

const midpoint = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const separation = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function StreetMap({
  spots,
  step,
  active,
  focus,
  onSelect,
  onFull,
  onReset,
  full = false,
}: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const animation = useRef(0);
  const handledFocus = useRef<Focus>(undefined);
  const gesture = useRef<PointerSession>({ points: new Map(), start: [0, 0], moved: false });
  const [size, setSize] = useState<MapSize>({ w: 0, h: 0 });
  const [view, setView] = useState<{ key: string; camera: Camera }>();
  const [, redrawLabels] = useState(0);
  const { w, h } = size;
  const key = JSON.stringify(spots.map(({ id, lat, lon }) => [id, lat, lon]));
  const coords = spots.map(mercator);
  const home = fitCamera(coords, size);
  const camera = view?.key === key ? view.camera : home;
  const currentCamera = useRef(camera);
  currentCamera.current = camera;

  const points = coords.map((point) => screenPoint(point, camera, size));
  const labels = spots.map((spot, i) => (i ? distanceLabel(spots[i - 1], spot) : ''));
  const { names, distances, compact, reserved } = layout(points, spots, labels, size, active);
  const ready = w > 0 && h > 0;
  const local = ready && hasLocalStreets(camera, size);
  const focusedSpot = spots.find((spot) => spot.id === active) ?? spots[0];

  const changeCamera = useCallback(
    (next: Camera) => {
      currentCamera.current = next;
      setView({ key, camera: next });
    },
    [key],
  );

  const cancelMotion = useCallback(() => {
    cancelAnimationFrame(animation.current);
    animation.current = 0;
  }, []);

  useEffect(() => {
    const element = wrap.current;
    if (!element) return;
    let mounted = true;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: Math.round(width), h: Math.round(height) });
    });
    observer.observe(element);
    void document.fonts?.ready.then(() => {
      if (mounted) redrawLabels((previous) => previous + 1);
    });
    return () => {
      mounted = false;
      observer.disconnect();
    };
  }, []);

  useEffect(() => cancelMotion, [key, cancelMotion]);

  const location = spots.find((spot) => spot.id === focus?.id);
  const focusLat = location?.lat;
  const focusLon = location?.lon;
  const focusId = focus?.id;
  const focusSeq = focus?.seq;
  const homeZoom = home.zoom;
  useEffect(() => {
    if (focusId === undefined && handledFocus.current) {
      cancelMotion();
      handledFocus.current = undefined;
      setView(undefined);
      return;
    }
    if (
      !ready ||
      focusId === undefined ||
      focusSeq === undefined ||
      focusLat === undefined ||
      focusLon === undefined
    )
      return;
    if (handledFocus.current?.seq === focusSeq && handledFocus.current.id === focusId) return;
    handledFocus.current = { id: focusId, seq: focusSeq };
    const initial = currentCamera.current;
    const center = mercator({ lat: focusLat, lon: focusLon });
    const zoom = limitZoom(Math.max(initial.zoom, homeZoom + 0.45, 17.35));
    cancelMotion();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      changeCamera({ center, zoom });
      return;
    }
    const start = performance.now();
    function frame(now: number) {
      const progress = Math.min(1, (now - start) / 310);
      const ease = 1 - (1 - progress) ** 3;
      changeCamera({
        center: [
          initial.center[0] + (center[0] - initial.center[0]) * ease,
          initial.center[1] + (center[1] - initial.center[1]) * ease,
        ],
        zoom: initial.zoom + (zoom - initial.zoom) * ease,
      });
      animation.current = progress < 1 ? requestAnimationFrame(frame) : 0;
    }
    animation.current = requestAnimationFrame(frame);
  }, [ready, focusId, focusSeq, focusLat, focusLon, homeZoom, changeCamera, cancelMotion]);

  useEffect(() => {
    const element = wrap.current;
    if (!element || !w || !h) return;
    function wheel(event: WheelEvent) {
      if (!event.deltaY) return;
      event.preventDefault();
      cancelMotion();
      const rect = element!.getBoundingClientRect();
      const anchor: Point = [event.clientX - rect.left, event.clientY - rect.top];
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? h : 1);
      const previous = currentCamera.current;
      const zoom = previous.zoom - Math.max(-1.25, Math.min(1.25, delta / 270));
      changeCamera(moveCamera(previous, { w, h }, anchor, anchor, zoom));
    }
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [w, h, changeCamera, cancelMotion]);

  useEffect(() => {
    if (local && canvas.current) drawLocalStreets(canvas.current, camera, size, reserved);
  });

  function pointerPosition(event: PointerEvent<HTMLDivElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const session = gesture.current;
    const at = pointerPosition(event);
    cancelMotion();
    if (!session.points.size) {
      session.start = at;
      session.moved = false;
    }
    session.points.set(event.pointerId, at);
    if (session.points.size > 1) beginDrag(event.currentTarget, session);
  }

  function beginDrag(element: HTMLDivElement, session: PointerSession) {
    session.moved = true;
    element.dataset.dragging = '';
    for (const pointer of session.points.keys()) element.setPointerCapture(pointer);
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const element = event.currentTarget;
    const session = gesture.current;
    const before = session.points.get(event.pointerId);
    if (!before) return;
    const after = pointerPosition(event);
    if (session.points.size > 1) {
      const [a, b] = session.points.keys();
      const other = session.points.get(event.pointerId === a ? b : a)!;
      const previous = currentCamera.current;
      if (event.pointerId === a || event.pointerId === b) {
        const ratio = Math.max(1, separation(after, other)) / Math.max(1, separation(before, other));
        const zoom = previous.zoom + Math.log2(ratio);
        changeCamera(moveCamera(previous, size, midpoint(before, other), midpoint(after, other), zoom));
      }
    } else if (session.moved || separation(session.start, after) > 5) {
      if (!session.moved) beginDrag(element, session);
      changeCamera(moveCamera(currentCamera.current, size, before, after));
    } else {
      return;
    }
    session.points.set(event.pointerId, after);
  }

  function pointerEnd(event: PointerEvent<HTMLDivElement>) {
    const session = gesture.current;
    session.points.delete(event.pointerId);
    if (!session.points.size) delete event.currentTarget.dataset.dragging;
  }

  function reset() {
    cancelMotion();
    currentCamera.current = home;
    setView(undefined);
    onReset?.();
  }

  return (
    <div
      ref={wrap}
      className={'map' + (full ? ' fullMap' : '')}
      role="region"
      aria-label="카페 위치 지도"
      aria-keyshortcuts="= - ArrowUp ArrowDown ArrowLeft ArrowRight"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || !ready) return;
        const offset: Record<string, Point> = {
          ArrowUp: [0, 60],
          ArrowDown: [0, -60],
          ArrowLeft: [60, 0],
          ArrowRight: [-60, 0],
        };
        const zoom =
          event.key === '+' || event.key === '='
            ? 0.6
            : event.key === '-' || event.key === '_'
              ? -0.6
              : 0;
        const shift = offset[event.key];
        if (!zoom && !shift) return;
        event.preventDefault();
        cancelMotion();
        const center: Point = [w / 2, h / 2];
        const previous = currentCamera.current;
        changeCamera(
          moveCamera(
            previous,
            size,
            center,
            shift ? [center[0] + shift[0], center[1] + shift[1]] : center,
            previous.zoom + zoom,
          ),
        );
      }}
    >
      <div
        className="pan"
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerEnd}
        onPointerCancel={pointerEnd}
        onLostPointerCapture={(event) => {
          if (event.target === event.currentTarget) pointerEnd(event);
        }}
        onPointerLeave={(event) => {
          if (!gesture.current.moved) pointerEnd(event);
        }}
        onClickCapture={(event) => {
          if (gesture.current.moved && event.detail !== 0) event.stopPropagation();
        }}
      >
        {local && <canvas aria-hidden ref={canvas} />}
        {ready && !local && <RasterMap camera={camera} size={size} place={focusedSpot} />}
        {ready && (
          <svg aria-hidden className="mapLines" width={w} height={h}>
            {points.slice(1).map(([x, y], i) => {
              const [a, b] = points[i];
              return (
                <g key={spots[i + 1].id}>
                  <line x1={a} y1={b} x2={x} y2={y} stroke="#fffdfa" strokeWidth={6} />
                  <line
                    x1={a}
                    y1={b}
                    x2={x}
                    y2={y}
                    stroke={colors[step + i + 1]}
                    strokeWidth={3.5}
                    strokeDasharray="6 7"
                  />
                </g>
              );
            })}
          </svg>
        )}
        {ready &&
          points.map(([x, y], i) => {
            if (x < -22 || x > w + 22 || y < 0 || y > h + 44) return null;
            const spot = spots[i];
            const number = i ? i + step : 0;
            return (
              <button
                key={spot.id}
                type="button"
                className={
                  'pin pin' +
                  number +
                  (active === spot.id ? ' focused' : '') +
                  (compact ? ' compact' : '')
                }
                style={{ left: x, top: y }}
                aria-label={spot.name + ' 자세히 보기'}
                onClick={() => onSelect(spot.id)}
              >
                {names[i] && (
                  <span className="pinName" style={names[i]}>
                    {spot.short}
                  </span>
                )}
                <span className="marker">{number || <Coffee strokeWidth={2.6} size={18} />}</span>
              </button>
            );
          })}
        {ready &&
          distances.map(
            (style, i) =>
              style && (
                <span key={spots[i].id} className="measure" style={style}>
                  {labels[i]}
                </span>
              ),
          )}
      </div>
      <button
        type="button"
        className="mapExpand"
        aria-label={full ? '확대 지도 닫기' : '지도 크게 보기'}
        onClick={onFull}
      >
        {full ? <Minimize2 /> : <Maximize2 />}
      </button>
      <div className="tools">
        <button
          type="button"
          onClick={reset}
          title="모든 장소가 보이도록 맞추기"
          aria-label="지도 원래대로"
        >
          <LocateFixed />
        </button>
      </div>
      <span className="mapCredit">
        {spots.length > 1 && '직선거리 · '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          © OpenStreetMap contributors
        </a>
      </span>
    </div>
  );
}
