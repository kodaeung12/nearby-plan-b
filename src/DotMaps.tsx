import { useMemo } from 'react';
import { dotPath, miniMap, type MiniBox } from './dotMap';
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
    return { at: spots.map(map.project), ...neighbours(map, spots, around) };
    // The ids name the cafes, and a cafe's coordinates do not change while the page is open.
  }, [key, around]);
  const [here, ...stops] = view.at;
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
        </svg>
        <i className="here" style={{ left: percent(here[0], field.w), top: percent(here[1], field.h) }} />
        {stops.map(([x, y], i) => (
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
    return { at: shown.map(map.project), ...neighbours(map, shown, around) };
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
