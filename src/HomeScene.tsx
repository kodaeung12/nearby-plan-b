import { useEffect, useMemo, useRef, useState } from 'react';
import { DotLegend, neighbours, useDistricts } from './DotMaps';
import { forkScene, ifFull, sceneBox, sceneRects } from './forkScene';
import { drawLocalStreets, hasLocalStreets, loadLocalStreets } from './mapStreets';
import { span, type Venue } from './places';

const percent = (value: number, whole: number) => ((value / whole) * 100).toFixed(2) + '%';
const spot = ([x, y]: readonly number[]) => ({ left: percent(x, sceneBox.w), top: percent(y, sceneBox.h) });

// The home page's opening scene, drawn from the coordinates of the Seongsu example: the cafe that is full,
// the two cafes its two visitors split up for, and the straight-line distance to each.
export function ForkScene({ start, team, href }: { start: Venue; team: Venue[]; href: string }) {
  const key = [start, ...team].map((v) => v.id).join();
  // The ids name the cafes, and a cafe's coordinates do not change while the page is open.
  const scene = useMemo(() => forkScene(start, team), [key]);
  const districts = useDistricts(scene.bounds, start.id).join();
  const dots = useMemo(
    () => neighbours(scene, [start, ...team], start.id, districts ? districts.split(',') : []),
    [scene, districts],
  );
  const frame = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // The streets come after the first paint, so the first HTML and the home page's first download stay small.
  const [streets, setStreets] = useState(false);
  useEffect(() => {
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    let alive = true;
    const draw = () => {
      const box = frame.current;
      if (!alive || !box || !canvas.current || !box.clientWidth) return;
      const size = { w: box.clientWidth, h: box.clientHeight };
      const camera = scene.camera(size.w);
      if (!hasLocalStreets(camera, size)) return;
      const scale = size.w / sceneBox.w;
      const { labels, marks } = sceneRects(scene);
      // Street names keep off the cafes and their labels.
      const kept = [...labels, ...marks].map(
        (rect) => rect.map((value) => value * scale) as [number, number, number, number],
      );
      drawLocalStreets(canvas.current, camera, size, kept, true);
      setStreets(true);
    };
    const resized = new ResizeObserver(draw);
    loadLocalStreets().then(
      () => {
        if (alive && frame.current) resized.observe(frame.current);
      },
      // The scene reads without its streets.
      () => {},
    );
    return () => {
      alive = false;
      resized.disconnect();
    };
  }, [scene]);
  const [here, ...stops] = scene.at;
  return (
    <figure className="illustratedFork dotMap">
      <a
        className="forkDemo"
        href={href}
        aria-label={
          start.short + '에서 둘이 나눠 찾기 체험 · ' +
          team.map((v, i) => (i ? '친구는 ' : '나는 ') + v.short + ' 직선 ' + span(start.id, v.id)).join(', ')
        }
      >
        <span className={'forkScene' + (streets ? ' mapped' : '')} ref={frame} aria-hidden="true">
          <canvas ref={canvas} />
          <svg viewBox={`0 0 ${sceneBox.w} ${sceneBox.h}`}>
            {dots.rest && <path className="rest" d={dots.rest} />}
            {dots.said && <path className="said" d={dots.said} />}
            {stops.map(([x, y], i) => (
              <path className={'leg flag' + i} key={i} d={`M${here[0]} ${here[1]}L${x} ${y}`} />
            ))}
          </svg>
          {streets && <small className="forkCredit">© OpenStreetMap</small>}
          <i className="here" style={spot(here)} />
          {stops.map((at, i) => (
            <i className={'forkSpot flag' + i} key={i} style={spot(at)} />
          ))}
          <span className={'forkTag' + (scene.startBelow ? ' under' : '')} style={spot(here)}>
            <b>{ifFull(start.short)[0]}</b>
            {ifFull(start.short)[1]}
          </span>
          {team.map((v, i) => (
            <span
              className={'forkCallout flag' + i + (scene.below[i] ? ' under' : '') + ['', ' east', ' west'].at(scene.lean[i])}
              key={v.id}
              style={spot(stops[i])}
            >
              <span>
                <b>{i ? '친구' : '나'}</b>
                {span(start.id, v.id)}
              </span>
              <small>{v.short}</small>
            </span>
          ))}
        </span>
      </a>
      <DotLegend dots={dots} />
    </figure>
  );
}
