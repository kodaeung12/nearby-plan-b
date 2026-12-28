import { useMemo } from 'react';
import { dotPath, miniMap, spread, type MiniBox } from './dotMap';
import type { Point } from './mapProjection';
import { cafesAround, place, type Key, type Venue } from './places';

// The other registered cafes inside the frame: the ones an AI service named in the four weeks, and the rest.
// They are looked up by the page's starting cafe. An alternative may sit in the next district, whose list
// the browser has not fetched, and the first HTML has to match what the browser draws.
function neighbours(map: ReturnType<typeof miniMap>, shown: Venue[], around: Key) {
  const skip = new Set(shown.map((v) => v.id));
  const near = cafesAround(around)
    .filter((id) => !skip.has(id))
    .map(place);
  const path = (rows: Venue[]) => dotPath(rows.map(map.project).filter(map.inside));
  return { said: path(near.filter((v) => v.active > 0)), rest: path(near.filter((v) => !v.active)) };
}

const field: MiniBox = { w: 300, h: 76, pad: 14, span: 250 };
const percent = (value: number, whole: number) => ((value / whole) * 100).toFixed(2) + '%';
// Half the width of the start mark and of a lettered pin on a phone, in drawing units, with a little air.
const pinRadii = [9, 12.5, 12.5];
const shifted = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]) >= 1;

// Where the cafe on screen and its two alternatives sit among the district's other cafes.
// Drawn from the same coordinates as the list, so each district and each start has its own.
export function AreaMap({
  spots,
  labels,
  around,
  split,
}: {
  spots: Venue[];
  labels: string[];
  around: Key;
  split?: boolean;
}) {
  const key = spots.map((v) => v.id).join();
  const view = useMemo(() => {
    const map = miniMap(spots, field);
    const at = spots.map(map.project);
    // Cafes next door to each other would hide one another's pins, so those pins step aside.
    return { at, pins: spread(at, pinRadii, field), ...neighbours(map, spots, around) };
    // The ids name the cafes, and a cafe's coordinates do not change while the page is open.
  }, [key, around]);
  const [here, ...stops] = view.at;
  const pins = view.pins.slice(1);
  return (
    <figure className="street dotMap" aria-hidden="true">
      <div className="dotField">
        <svg viewBox={`0 0 ${field.w} ${field.h}`}>
          {view.rest && <path className="rest" d={view.rest} />}
          {view.said && <path className="said" d={view.said} />}
          {stops.map(([x, y], i) => {
            const [fx, fy] = split || !i ? here : stops[i - 1];
            return <path className={'leg leg' + i} key={i} d={`M${fx} ${fy}L${x} ${y}`} />;
          })}
          {stops.map(
            ([x, y], i) =>
              shifted([x, y], pins[i]) && (
                // A pin that stepped aside keeps a thin line to where its cafe is.
                <g key={i}>
                  <path className={'lead leg' + i} d={`M${x} ${y}L${pins[i][0]} ${pins[i][1]}`} />
                  <path className={'spotAt leg' + i} d={`M${x} ${y}h0`} />
                </g>
              ),
          )}
        </svg>
        <i className="here" style={{ left: percent(here[0], field.w), top: percent(here[1], field.h) }} />
        {pins.map(([x, y], i) => (
          <b
            className={'stop stop' + i}
            key={i}
            style={{ left: percent(x, field.w), top: percent(y, field.h) }}
          >
            {labels[i]}
          </b>
        ))}
      </div>
      <figcaption>
        <span>
          <i className="said" />
          AI가 말한 카페
        </span>
        <span>
          <i />그 밖의 카페
        </span>
      </figcaption>
    </figure>
  );
}

const tile: MiniBox = { w: 100, h: 100, pad: 28, span: 220 };

// One cafe among its neighbours, with the dotted straight line from where the visitor comes from.
export function SpotTile({ to, from, around = to.id }: { to: Venue; from?: Venue; around?: Key }) {
  const view = useMemo(() => {
    const shown = from ? [to, from] : [to];
    // The frame is fitted to the leg and its mirror image, so the cafe stays in the middle, clear of the corner badge.
    const mirror = from && { lat: 2 * to.lat - from.lat, lon: 2 * to.lon - from.lon };
    const map = miniMap(mirror ? [...shown, mirror] : shown, tile);
    return { at: spread(shown.map(map.project), [7.5, 5.5], tile), ...neighbours(map, shown, around) };
  }, [to.id, from?.id, around]);
  const [[x, y], origin] = view.at;
  return (
    <svg className="spotMap" viewBox={`0 0 ${tile.w} ${tile.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {view.rest && <path className="rest" d={view.rest} />}
      {view.said && <path className="said" d={view.said} />}
      {origin && <path className="leg" d={`M${origin[0]} ${origin[1]}L${x} ${y}`} />}
      {origin && <circle className="from" cx={origin[0]} cy={origin[1]} r="3.8" />}
      <circle className="to" cx={x} cy={y} r="6" />
    </svg>
  );
}
