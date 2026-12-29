// What a result page found, as the one sentence under its heading.
// The screen stresses the middle part. The message a visitor sends carries the same words without the stress.
export type Result = {
  // No other registered cafe within the limit.
  lonely: boolean;
  limitKm: number;
  split: boolean;
  // Split up: the AI services that named the start named neither cafe, or each cafe has its own service.
  outside: boolean;
  distinct: boolean;
  distant: boolean;
  // One after the other: both cafes were named again and again by one service each.
  strict: boolean;
  unseen: boolean;
  // How many AI services named each of the two in the four weeks, B first. 0 is a cafe with no AI record.
  named: number[];
  near: boolean;
  // How many AI services named the start, and how many are measured.
  speakers: number;
  models: number;
};
export type Finding = { parts: [before: string, stressed: string, after: string]; onScreen: string; ai: boolean; counted?: boolean };

const one = (text: string, ai = false, onScreen = ''): Finding => ({ parts: [text, '', ''], onScreen, ai });

export function finding(r: Result): Finding {
  if (r.lonely)
    return { parts: ['직선 ' + r.limitKm + 'km ', '안에 등록된 다른 카페가 없어요.', ' 가기 전에 실제 경로를 확인해 주세요.'], onScreen: '', ai: false };
  const missed = '이 카페를 말한 AI ' + r.speakers + '곳이 4주 동안 ';
  if (r.split) {
    if (r.outside) return { parts: [missed, '말하지 않은 두 곳', '이에요.'], onScreen: '', ai: true };
    if (r.distinct) return { parts: ['서로 다른 AI가 ', '각자 반복해서', ' 언급한 두 곳이에요.'], onScreen: '', ai: true };
    return one('각자 한 곳씩 확인하고 먼저 자리를 잡은 쪽으로 모여요.');
  }
  if (r.distant) return one('거리가 있는 후보도 넣었어요. 가기 전에 실제 경로를 확인해 주세요.');
  if (r.strict && r.unseen) return { parts: [missed, '말하지 않은 두 곳', '을 찾았어요.'], onScreen: '', ai: true };
  if (r.strict)
    return {
      parts: ['AI ' + r.models + '곳 중 ', '딱 한 곳만', ' 여러 번 언급한 ' + (r.near ? '근처 ' : '') + '카페를 찾아봤어요.'],
      onScreen: '',
      ai: true,
    };
  // What was counted at this start: the services that named B and C. A cafe none of them named is said to be picked by distance.
  const said = r.named.map((n, i) => ({ n, plan: '플랜 ' + 'BC'[i] })).filter((v) => v.n > 0);
  const rest = r.named.flatMap((n, i) => (n ? [] : ['플랜 ' + 'BC'[i]]));
  if (said.length)
    return {
      parts: [
        '4주 동안 ',
        said.map((v, i) => (i ? '' : 'AI ') + v.n + '곳이 ' + v.plan + '를').join(', '),
        ' 언급했어요.' + (rest.length ? ' ' + rest[0] + '는 거리 기준으로 골랐어요.' : ''),
      ],
      onScreen: ' 카페를 누르면 지도가 이동해요.',
      ai: true,
      counted: true,
    };
  return one('두 곳 모두 AI 언급 기록이 없어 거리 기준으로 골랐어요.');
}

export const sentence = (found: Finding) => found.parts.join('');

// `mark` is who goes there when the two split up, and stands in for the label the message has no plan letter for.
export type Stop = { mark: string; label: string; name: string; away: string };

// The message behind "이 결과 보내기": the start, the finding, both cafes with their straight-line distance,
// the measured weeks with the GenRank question when the finding is about AI answers, and the page.
export function resultText({
  head,
  found,
  stops,
  source,
  url,
}: {
  head: string;
  found: Finding;
  stops: Stop[];
  source?: { weeks: string; link: string };
  url: string;
}) {
  return [
    head,
    sentence(found),
    ...stops.map((stop) => (stop.label || stop.mark) + ' ' + stop.name + ' · ' + stop.away),
    ...(found.ai && source ? ['GenRank 4주 집계 ' + source.weeks + ' ' + source.link] : []),
    '',
    '여기 옆, 플랜B ' + url,
  ].join('\n');
}
