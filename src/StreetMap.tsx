import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Coffee, LocateFixed, Maximize2, Minimize2, Minus, Plus } from 'lucide-react';
import { drawLocalStreets, hasLocalStreets, loadLocalStreets } from './mapStreets';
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
type ControlLayout = { bounds: Bounds[]; rightInset: number };
type Props = {
  spots: Spot[];
  step: number;
  split?: boolean;
  active: string;
  onSelect: (id: string) => void;
  focus?: Focus;
  full?: boolean;
  onFull: () => void;
  onReset?: () => void;
};

const colors = ['#213e39', '#eb552a', '#146e54'];
const zoomStep = 0.6;

function overlaps([left, top, right, bottom]: Bounds, [l, t, r, b]: Bounds) {
  return left < r && right > l && top < b && bottom > t;
}

function layout(
  points: Point[],
  spots: Spot[],
  labels: string[],
  { w, h }: MapSize,
  active: string,
  controls: Bounds[],
  split: boolean,
) {
  const compact = points.some(([x, y], i) =>
    points.some(([a, b], j) => i < j && Math.hypot(x - a, y - b) < 51),
  );
  const hit = compact ? 15 : 21;
  const pinBounds = points.map(([x, y]): Bounds => [x - hit, y - (compact ? 32 : 46), x + hit, y + 1]);
  const visible = pinBounds.map((bounds) => !controls.some((control) => overlaps(bounds, control)));
  const reserved = [...controls, ...pinBounds.filter((_, i) => visible[i])];
  function reserve(x: number, y: number, r: number, t: number) {
    if (x - r < 4 || x + r > w - 4 || y - t < 4 || y + t > h - 4) return false;
    const bounds: Bounds = [x - r - 2, y - t - 2, x + r + 2, y + t + 2];
    if (reserved.some((other) => overlaps(bounds, other))) return false;
    reserved.push([x - r, y - t, x + r, y + t]);
    return true;
  }

  const names: Array<{ left: number; top: number; maxWidth: number } | null> = points.map(() => null);
  const indices = points
    .map((_, i) => i)
    .sort((i, j) => Number(spots[j].id === active) - Number(spots[i].id === active));
  for (const i of indices) {
    if (!visible[i]) continue;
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
    const [a, b] = points[split ? 0 : i - 1];
    const length = Math.hypot(x - a, y - b);
    if (length < 44) return null;
    for (const offset of [0, 17, -17, 30, -30, 43, -43]) {
      for (const ratio of [0.5, 0.39, 0.61]) {
        const left = a + (x - a) * ratio + (offset * (y - b)) / length;
        const top = b + (y - b) * ratio - (offset * (x - a)) / length;
        if (reserve(left, top, labels[i].length * 3.4 + 9, 11)) return { left, top };
      }
    }
    return null;
  });
  return { names, distances, compact, reserved, visible };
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
  split = false,
  active,
  focus,
  onSelect,
  onFull,
  onReset,
  full = false,
}: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const pan = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const expand = useRef<HTMLButtonElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const credit = useRef<HTMLSpanElement>(null);
  const animation = useRef(0);
  const handledFocus = useRef<Focus>(undefined);
  const gesture = useRef<PointerSession>({ points: new Map(), start: [0, 0], moved: false });
  const [size, setSize] = useState<MapSize>({ w: 0, h: 0 });
  const [controls, setControls] = useState<ControlLayout>({ bounds: [], rightInset: 0 });
  const [view, setView] = useState<{ key: string; camera: Camera }>();
  const [, redrawLabels] = useState(0);
  const { w, h } = size;
  const key = JSON.stringify(spots.map(({ id, lat, lon }) => [id, lat, lon]));
  const coords = spots.map(mercator);
  const home = fitCamera(coords, size, controls.rightInset);
  const camera = view?.key === key ? view.camera : home;
  const currentCamera = useRef(camera);
  currentCamera.current = camera;

  const points = coords.map((point) => screenPoint(point, camera, size));
  const labels = spots.map((spot, i) => (i ? distanceLabel(spots[split ? 0 : i - 1], spot) : ''));
  const { names, distances, compact, reserved, visible } = layout(
    points,
    spots,
    labels,
    size,
    active,
    controls.bounds,
    split,
  );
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
    const tools = toolbar.current;
    const button = expand.current;
    const attribution = credit.current;
    if (!element || !tools || !button || !attribution) return;
    let mounted = true;
    const observer = new ResizeObserver(() => {
      const { left, top, width, height } = element.getBoundingClientRect();
      const padding = 4;
      const bounds = [button, tools, attribution].map((control): Bounds => {
        const rect = control.getBoundingClientRect();
        return [
          rect.left - left - padding,
          rect.top - top - padding,
          rect.right - left + padding,
          rect.bottom - top + padding,
        ];
      });
      const rightInset = width - Math.min(bounds[0][0], bounds[1][0]);
      setSize({ w: Math.round(width), h: Math.round(height) });
      setControls({ bounds, rightInset });
    });
    [element, button, tools, attribution].forEach((target) => observer.observe(target));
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
    const element = pan.current;
    if (full || !element || !w || !h) return;
    const surface = element;
    const contacts = new Set<number>();
    let previous: { center: Point; distance: number } | undefined;

    function readPinch(event: TouchEvent) {
      const [a, b] = Array.from(event.touches).filter((touch) => contacts.has(touch.identifier));
      if (!a || !b) return;
      const { left, top } = surface.getBoundingClientRect();
      const first: Point = [a.clientX - left, a.clientY - top];
      const second: Point = [b.clientX - left, b.clientY - top];
      return { center: midpoint(first, second), distance: Math.max(1, separation(first, second)) };
    }

    function touchStart(event: TouchEvent) {
      for (const touch of Array.from(event.changedTouches)) contacts.add(touch.identifier);
      previous = readPinch(event);
      if (!previous) return;
      cancelMotion();
      if (event.cancelable) event.preventDefault();
    }

    function touchMove(event: TouchEvent) {
      const next = readPinch(event);
      if (!next) return;
      if (event.cancelable) event.preventDefault();
      if (previous) {
        const camera = currentCamera.current;
        const zoom = camera.zoom + Math.log2(next.distance / previous.distance);
        changeCamera(moveCamera(camera, { w, h }, previous.center, next.center, zoom));
      }
      previous = next;
    }

    function touchEnd(event: TouchEvent) {
      for (const touch of Array.from(event.changedTouches)) contacts.delete(touch.identifier);
      previous = readPinch(event);
    }

    // Let the browser scroll on a one-finger swipe and cancel only the map's two-finger gesture.
    surface.addEventListener('touchstart', touchStart, { passive: false });
    surface.addEventListener('touchmove', touchMove, { passive: false });
    surface.addEventListener('touchend', touchEnd);
    surface.addEventListener('touchcancel', touchEnd);
    return () => {
      surface.removeEventListener('touchstart', touchStart);
      surface.removeEventListener('touchmove', touchMove);
      surface.removeEventListener('touchend', touchEnd);
      surface.removeEventListener('touchcancel', touchEnd);
    };
  }, [full, w, h, changeCamera, cancelMotion]);

  useEffect(() => {
    if (!local) return;
    let mounted = true;
    loadLocalStreets().then(
      () => {
        if (mounted) redrawLabels((previous) => previous + 1);
      },
      () => {},
    );
    return () => {
      mounted = false;
    };
  }, [local]);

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
    if (!full && event.pointerType === 'touch') {
      session.moved = false;
      return;
    }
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

  function zoomAtCenter(step: number) {
    cancelMotion();
    const center: Point = [w / 2, h / 2];
    const previous = currentCamera.current;
    changeCamera(moveCamera(previous, size, center, center, previous.zoom + step));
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
            ? zoomStep
            : event.key === '-' || event.key === '_'
              ? -zoomStep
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
        ref={pan}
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
              const [a, b] = points[split ? 0 : i];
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
            if (!visible[i] || x < -22 || x > w + 22 || y < 0 || y > h + 44) return null;
            const spot = spots[i];
            const number = i ? i + step : 0;
            const mark = number ? (split ? (number === 1 ? '나' : '친구') : number === 1 ? 'B' : 'C') : '';
            // What the pin shows is said first, so the words a visitor reads on it are in the name that is spoken.
            // A name the pin already shows whole is not said twice.
            const short = names[i] ? spot.short : '';
            const shown = [short, mark].filter(Boolean).join(' ');
            const full = spot.name + ' 자세히 보기';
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
                aria-label={
                  !mark && full.includes(short.replace('…', ''))
                    ? full
                    : shown.startsWith(spot.name)
                      ? shown + ' 자세히 보기'
                      : shown + ', ' + full
                }
                onClick={() => onSelect(spot.id)}
              >
                {names[i] && (
                  <span className="pinName" style={names[i]}>
                    {spot.short}
                  </span>
                )}{' '}
                <span className={split && number === 2 ? 'marker friendMarker' : 'marker'}>
                  {mark || <Coffee strokeWidth={2.6} size={18} />}
                </span>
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
        ref={expand}
        type="button"
        className="mapExpand"
        aria-label={full ? '확대 지도 닫기' : '지도 크게 보기'}
        onClick={onFull}
      >
        {full ? <Minimize2 /> : <Maximize2 />}
      </button>
      <div ref={toolbar} className="tools">
        <button
          type="button"
          className="mapZoom"
          aria-label="지도 확대"
          onClick={() => zoomAtCenter(zoomStep)}
          disabled={!ready || camera.zoom === limitZoom(camera.zoom + zoomStep)}
        >
          <Plus />
        </button>
        <button
          type="button"
          className="mapZoom"
          aria-label="지도 축소"
          onClick={() => zoomAtCenter(-zoomStep)}
          disabled={!ready || camera.zoom === limitZoom(camera.zoom - zoomStep)}
        >
          <Minus />
        </button>
        <button
          type="button"
          onClick={reset}
          title="모든 장소가 보이도록 맞추기"
          aria-label="지도 원래대로"
        >
          <LocateFixed />
        </button>
      </div>
      <span ref={credit} className="mapCredit">
        {spots.length > 1 && '직선거리 · '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          © OpenStreetMap contributors
        </a>
      </span>
    </div>
  );
}
