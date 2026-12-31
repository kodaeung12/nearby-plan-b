import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { ExternalLink } from 'lucide-react';
import { ext } from './Details';
import { districtsIn, dotPath, miniMap, nameSpots, nameWidth, spanToHold, spread, type Ground, type MiniBox } from './dotMap';
import type { Point } from './mapProjection';
import { afterBoth, areaCode, cafesAround, dataset, lastGround, listsToFetch, loadArea, place, questionLink, span, unvisited, type Key, type Plan, type Venue } from './places';

// The districts whose lists were fetched for a drawing after the page came up.
// The first HTML is drawn from the starting cafe's district alone, because that is all the browser holds when it
// takes the page over. A frame that reaches over a border then asks for the district across it and draws again.
const fetched = new Set<string>();
const watchers = new Set<() => void>();
let fetches = 0;
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};
// `beyond` is false where only the cafe's own district is worth a download, as on the home page.
export function useDistricts(ground: Ground, around: Key, beyond = true) {
  return useLists([...listsToFetch(around), ...(beyond ? districtsIn(ground, areaCode(around)) : [])].join());
}

// Asks for these districts' lists and gives back the ones that have come.
function useLists(codes: string) {
  useSyncExternalStore(watch, () => fetches, () => 0);
  useEffect(() => {
    // A visitor who asked the browser to save data keeps the lighter drawing.
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    for (const code of codes ? codes.split(',') : []) {
      if (fetched.has(code)) continue;
      loadArea(import.meta.env.BASE_URL, code).then(
        () => {
          fetched.add(code);
          fetches++;
          watchers.forEach((watcher) => watcher());
        },
        // The drawing is an extra. Without the other district it stays as it was.
        () => {},
      );
    }
  }, [codes]);
  return codes ? codes.split(',').filter((code) => fetched.has(code)) : [];
}

// The cafes to offer once B and C are both full, nearest to C first. C may stand in or beside another district,
// so that list is asked for as soon as B is full. Until it comes, or if it does not, the start's own choices stay.
export function useLastStops(plan: Plan) {
  const { start, step } = plan;
  const pair = plan.pair.join();
  const codes = useMemo(() => {
    const ground = step ? lastGround(plan) : undefined;
    return ground ? districtsIn(ground, areaCode(start)).join() : '';
  }, [start, pair, step > 0]);
  const come = useLists(codes).join();
  return useMemo(
    () => (step < 2 ? [] : come === codes ? afterBoth(plan, codes ? codes.split(',') : []) : unvisited(plan)),
    [start, pair, step, codes, come],
  );
}

// The other registered cafes inside the frame: the ones an AI service named in the four weeks, and the rest.
export function neighbours(
  map: Pick<ReturnType<typeof miniMap>, 'project' | 'inside'>,
  shown: Venue[],
  around: Key,
  districts: string[],
) {
  const skip = new Set(shown.map((v) => v.id));
  const near = cafesAround(around, districts)
    .filter((id) => !skip.has(id))
    .map(place);
  const within = near.filter((v) => map.inside(map.project(v)));
  const path = (rows: Venue[]) => dotPath(rows.map(map.project));
  const said = within.filter((v) => v.active > 0);
  // The GenRank question most of the drawn records were matched to, for the link beside the legend.
  const tally = new Map<string, number>();
  for (const v of said) if (v.slug) tally.set(v.slug, (tally.get(v.slug) || 0) + 1);
  const [slug] = [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] || [];
  return {
    said: path(said),
    rest: path(within.filter((v) => !v.active)),
    record: said.find((v) => v.slug === slug),
  };
}

const field: MiniBox = { w: 300, h: 76, pad: 14, span: 250 };
// Once B and C are both full, the drawing widens to hold this many of the closest cafes, up to this many metres
// above and below C.
const heldNear = 3;
const heldReach = 600;
// The four measured weeks, written as the home page writes them, so the legend stays on one line on a phone.
export const measured = dataset.weeks[0].slice(5).replace('-', '.') + '–' + dataset.week.slice(5).replace('-', '.');
const percent = (value: number, whole: number) => ((value / whole) * 100).toFixed(2) + '%';
// Half the width of the start mark and of a lettered pin on a phone, in drawing units, with a little air.
const pinRadii = [9, 12.5, 12.5];
// The same for the start mark and the numbers of the closest offers round a cafe drawn alone.
const orderRadii = [9, 11.5, 11.5, 11.5];

// The frame round a cafe drawn alone, and the closest offers it holds.
function alone(spot: Venue, next: Key[]) {
  const near = next.slice(0, heldNear).map(place);
  const map = miniMap([spot], { ...field, span: near.length ? spanToHold(spot, near, field, heldReach) : field.span });
  return { map, near: near.filter((v) => map.inside(map.project(v))) };
}
// The offers the drawing numbers, in that order, so the list can carry the same numbers.
export const numbered = (spot: Key, next: Key[]) => alone(place(spot), next).near.map((v) => v.id);
// A drawing unit is at least this many pixels: the frame on a 320px-wide phone. A name is 12px type in a 16px line.
const narrowest = 0.9;
const nameBox = (text: string) => ({ w: (nameWidth(text) + 10) / narrowest, h: 16 / narrowest });
const shifted = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]) >= 1;

// What the two colours of dots are, with the measured weeks and the GenRank question the AI records come from.
export function DotLegend({ dots }: { dots: ReturnType<typeof neighbours> }) {
  return (
    <figcaption>
      {dots.said && (
        <span>
          <i className="said" />
          AI가 말한 카페
        </span>
      )}
      {dots.record && (
        <a
          className="sourceStamp"
          href={questionLink(dots.record)}
          {...ext}
          aria-label={'점으로 찍은 AI 언급 기록의 원본 질문, GenRank · ' + measured}
        >
          GenRank · {measured}
          <ExternalLink size={12} />
        </a>
      )}
      {dots.rest && (
        <span>
          <i />그 밖의 카페
        </span>
      )}
    </figcaption>
  );
}

// Where the cafe on screen and its two alternatives sit among the district's other cafes.
// Drawn from the same coordinates as the list, so each district and each start has its own.
export function AreaMap({
  spots,
  labels,
  around,
  split,
  bare,
  next = [],
}: {
  spots: Venue[];
  labels: string[];
  around: Key;
  split?: boolean;
  // The card beside the drawing already names both cafes by the same marks, so a pin keeps only its length.
  bare?: boolean;
  // The cafes offered round a cafe drawn alone, nearest first.
  next?: Key[];
}) {
  const key = spots.map((v) => v.id).join();
  const held = spots.length === 1 ? next.slice(0, heldNear).join() : '';
  const view = useMemo(() => {
    const lone = spots.length === 1 ? alone(spots[0], held ? held.split(',') : []) : undefined;
    const map = lone ? lone.map : miniMap(spots, field);
    const at = spots.map(map.project);
    const nearAt = lone ? lone.near.map(map.project) : [];
    const order = spread([at[0], ...nearAt], orderRadii, field).slice(1);
    // Cafes next door to each other would hide one another's pins, so those pins step aside.
    const pins = spread(at, pinRadii, field);
    // Each pin's cafe and the straight-line length of the dotted leg that ends at it.
    // The second leg of a one-after-the-other plan starts at B, and its length says so.
    const texts = spots.slice(1).map((v, i) => [
      bare ? '' : v.short,
      (split || !i ? '' : 'B에서 ') + span((split || !i ? spots[0] : spots[i]).id, v.id),
    ]);
    const names = nameSpots(pins, pinRadii, texts.map((text) => nameBox(text.join(' ').trim())), field);
    return { map, at, pins, texts, names, nearAt, order };
    // The ids name the cafes, and a cafe's coordinates do not change while the page is open.
  }, [key, split, bare, held]);
  const districts = useDistricts(view.map.bounds, around).join();
  const dots = useMemo(
    () => neighbours(view.map, spots, around, districts ? districts.split(',') : []),
    [view, around, districts],
  );
  const [here, ...stops] = view.at;
  const pins = view.pins.slice(1);
  return (
    <figure className="street dotMap">
      <div className="dotField" aria-hidden="true">
        <svg viewBox={`0 0 ${field.w} ${field.h}`}>
          {dots.rest && <path className="rest" d={dots.rest} />}
          {dots.said && <path className="said" d={dots.said} />}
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
          {view.nearAt.map(
            ([x, y], i) =>
              shifted([x, y], view.order[i]) && (
                <path className="orderLead" key={i} d={`M${x} ${y}L${view.order[i][0]} ${view.order[i][1]}`} />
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
        {view.order.map(([x, y], i) => (
          <b className="order" key={i} style={{ left: percent(x, field.w), top: percent(y, field.h) }}>
            {i + 1}
          </b>
        ))}
        {view.names.map(
          (name, i) =>
            name && (
              <span
                className={'dotName hold-' + name.hold}
                key={i}
                style={{
                  top: percent((name.rect[1] + name.rect[3]) / 2, field.h),
                  ...(name.hold === 'end'
                    ? { right: percent(field.w - name.rect[2], field.w) }
                    : { left: percent(name.hold === 'start' ? name.rect[0] : (name.rect[0] + name.rect[2]) / 2, field.w) }),
                }}
              >
                {view.texts[i][0] && view.texts[i][0] + ' '}
                <small>{view.texts[i][1]}</small>
              </span>
            ),
        )}
      </div>
      <DotLegend dots={dots} />
    </figure>
  );
}

const tile: MiniBox = { w: 100, h: 100, pad: 28, span: 220 };

// One cafe among its neighbours, with the dotted straight line from where the visitor comes from.
export function SpotTile({ to, from, around = to.id, beyond }: { to: Venue; from?: Venue; around?: Key; beyond?: boolean }) {
  const view = useMemo(() => {
    const shown = from ? [to, from] : [to];
    // The frame is fitted to the leg and its mirror image, so the cafe stays in the middle, clear of the corner badge.
    const mirror = from && { lat: 2 * to.lat - from.lat, lon: 2 * to.lon - from.lon };
    const map = miniMap(mirror ? [...shown, mirror] : shown, tile);
    return { map, shown, at: spread(shown.map(map.project), [7.5, 5.5], tile) };
  }, [to.id, from?.id]);
  const districts = useDistricts(view.map.bounds, around, beyond).join();
  const dots = useMemo(
    () => neighbours(view.map, view.shown, around, districts ? districts.split(',') : []),
    [view, around, districts],
  );
  const [[x, y], origin] = view.at;
  return (
    <svg className="spotMap" viewBox={`0 0 ${tile.w} ${tile.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {dots.rest && <path className="rest" d={dots.rest} />}
      {dots.said && <path className="said" d={dots.said} />}
      {origin && <path className="leg" d={`M${origin[0]} ${origin[1]}L${x} ${y}`} />}
      {origin && <circle className="from" cx={origin[0]} cy={origin[1]} r="3.8" />}
      <circle className="to" cx={x} cy={y} r="6" />
    </svg>
  );
}
