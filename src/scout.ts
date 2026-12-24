import { isOrigin, meetPath, originPath, place, planUrl, readPlan, span, type Plan } from './places';
import { splitFacts, splitOptions } from './split';

export type Scout = 1 | 2;
export type RoutePlan = Plan & { scout?: Scout };

export function splitPlan(start: string, scout: Scout = 1, index = 0): RoutePlan | null {
  const pair = splitOptions(start)[index];
  return pair ? { start, pair, scout, step: 0 } : null;
}

// The split plan for a start whose own AI services named neither of its two candidates.
// scripts/split-study.ts counts the same starts as splitOutside.
export function unseenSplit(start: string): RoutePlan | null {
  if (!isOrigin(start) || !place(start).active) return null;
  const plan = splitPlan(start);
  return plan && splitFacts(start, plan.pair).outside ? plan : null;
}

export function readRoute(start: string, search: string): RoutePlan {
  const query = new URLSearchParams(search);
  const role = query.get('split');
  const pair = query.get('pair');
  if ((role === '1' || role === '2') && !query.has('step') && pair) {
    // The two branches are ordered by their own distance from A, not the serial B→C order.
    const known = splitOptions(start).find((p) => p.join() === pair);
    if (known) return { start, pair: known, scout: role === '1' ? 1 : 2, step: 0 };
  }
  return readPlan(start, search);
}

export function scoutPath(route: RoutePlan) {
  const origin = originPath(route.start);
  const params = new URLSearchParams({ pair: route.pair.join(), split: String(route.scout ?? 1) });
  return origin + (origin.includes('?') ? '&' : '?') + params;
}

export function routeUrl(base: string, route: RoutePlan) {
  return route.scout ? new URL(scoutPath(route), base).href : planUrl(base, route);
}

export function assignments(route: RoutePlan) {
  const [a, b] = route.pair;
  const mine = route.scout === 2 ? b : a;
  const friend = route.scout === 2 ? a : b;
  return { mine: place(mine), friend: place(friend) };
}

export function invite(base: string, route: RoutePlan) {
  const { mine, friend } = assignments(route);
  const url = routeUrl(base, { ...route, scout: route.scout === 1 ? 2 : 1 });
  const title = '한 곳씩 나눠서 확인하자';
  const content = [
    place(route.start).name + ' 앞에서 한 곳씩 나눠서 확인하자!',
    '나는 ' + mine.name + ', 너는 ' + friend.name + ' 쪽으로 가볼래?',
    '네가 확인할 곳 · ' + friend.fullAddr,
    '먼저 자리를 잡으면 서로 알려주자.',
    '',
    '네 쪽 지도와 합류 안내 ' + url,
  ].join('\n');
  return { title, content, url };
}

export function joinHere(base: string, route: RoutePlan) {
  const { mine, friend } = assignments(route);
  const url = new URL(meetPath(mine.id), base).href;
  const title = mine.name + '에 자리 잡았어!';
  const content = [
    title + ' 여기로 와.',
    mine.fullAddr,
    friend.name + '에서 직선 ' + span(friend.id, mine.id),
    '지도 열기 ' + mine.mapUrl,
    '',
    '약속 장소 ' + url,
  ].join('\n');
  return { title, content, url };
}
