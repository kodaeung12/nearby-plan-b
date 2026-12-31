import assert from 'node:assert/strict';
import test from 'node:test';
import { finding, resultText, sentence } from '../src/finding';

// The weeks each of the six services named a cafe in, for the services listed.
const by = (...services: number[]) => [0, 1, 2, 3, 4, 5].map((i) => (services.includes(i) ? i + 1 : 0));
const plain = { lonely: false, limitKm: 1, split: false, outside: false, distinct: false, distant: false, strict: false, unseen: false, named: [[], []], near: true, speakers: 2, models: 6 };

test('the finding is the sentence the result page already opens with, for each kind of result', () => {
  assert.equal(sentence(finding({ ...plain, strict: true, unseen: true })), '이 카페를 말한 AI 2곳이 4주 동안 말하지 않은 두 곳을 찾았어요.');
  assert.equal(sentence(finding({ ...plain, split: true, outside: true })), '이 카페를 말한 AI 2곳이 4주 동안 말하지 않은 두 곳이에요.');
  assert.equal(sentence(finding({ ...plain, split: true, distinct: true })), '서로 다른 AI가 각자 반복해서 언급한 두 곳이에요.');
  assert.equal(sentence(finding({ ...plain, split: true })), '각자 한 곳씩 확인하고 먼저 자리를 잡은 쪽으로 모여요.');
  assert.equal(sentence(finding({ ...plain, strict: true })), 'AI 6곳 중 딱 한 곳만 여러 번 언급한 근처 카페를 찾아봤어요.');
  assert.equal(sentence(finding({ ...plain, strict: true, near: false })), 'AI 6곳 중 딱 한 곳만 여러 번 언급한 카페를 찾아봤어요.');
  assert.equal(sentence(finding({ ...plain, distant: true, strict: true })), '거리가 있는 후보도 넣었어요. 가기 전에 실제 경로를 확인해 주세요.');
  assert.equal(sentence(finding(plain)), '두 곳 모두 AI 언급 기록이 없어 거리 기준으로 골랐어요.');
  assert.equal(sentence(finding({ ...plain, lonely: true, strict: true })), '직선 1km 안에 등록된 다른 카페가 없어요. 가기 전에 실제 경로를 확인해 주세요.');
});

test('what the screen alone can act on stays out of the sentence that is sent', () => {
  const found = finding({ ...plain, named: [by(0, 1, 2), by(3)] });
  assert.equal(sentence(found), '4주 동안 AI 3곳이 플랜 B를, 1곳이 플랜 C를 언급했어요.');
  assert.equal(found.onScreen, ' 카페를 누르면 지도가 이동해요.');
});

test('a result with an AI record opens with how many AI services named B and C, and says which one was picked by distance', () => {
  assert.deepEqual(finding({ ...plain, named: [by(0, 1, 2), by(3)] }).parts, ['4주 동안 ', 'AI 3곳이 플랜 B를, 1곳이 플랜 C를', ' 언급했어요.']);
  assert.equal(sentence(finding({ ...plain, named: [by(0, 4), []] })), '4주 동안 AI 2곳이 플랜 B를 언급했어요. 플랜 C는 거리 기준으로 골랐어요.');
  assert.equal(sentence(finding({ ...plain, named: [[], by(3)] })), '4주 동안 AI 1곳이 플랜 C를 언급했어요. 플랜 B는 거리 기준으로 골랐어요.');
  // The count is the finding only where nothing stronger was found.
  assert.equal(finding({ ...plain, named: [by(0, 4), []] }).counted, true);
  assert.ok(!finding({ ...plain, strict: true, named: [by(3), by(3)] }).counted);
  assert.ok(!finding({ ...plain, distant: true, named: [by(3), by(3)] }).counted);
  assert.ok(!finding({ ...plain, split: true, named: [by(3), by(3)] }).counted);
  assert.ok(!finding(plain).counted);
});

test('the same AI services behind both cafes are counted once, and a partial overlap keeps a count for each', () => {
  assert.equal(sentence(finding({ ...plain, named: [by(3), by(3)] })), '4주 동안 같은 AI 1곳이 플랜 B와 C를 모두 언급했어요.');
  // How many weeks each service named them in does not matter.
  const twice = finding({ ...plain, named: [[1, 0, 0, 4, 0, 0], [3, 0, 0, 1, 0, 0]] });
  assert.deepEqual(twice.parts, ['4주 동안 ', '같은 AI 2곳이 플랜 B와 C를 모두', ' 언급했어요.']);
  assert.equal(twice.counted, true);
  assert.equal(sentence(finding({ ...plain, named: [by(0, 1), by(0, 2)] })), '4주 동안 AI 2곳이 플랜 B를, 2곳이 플랜 C를 언급했어요.');
  assert.equal(sentence(finding({ ...plain, named: [by(1), by(2)] })), '4주 동안 AI 1곳이 플랜 B를, 1곳이 플랜 C를 언급했어요.');
  assert.equal(sentence(finding({ ...plain, named: [by(), by()] })), '두 곳 모두 AI 언급 기록이 없어 거리 기준으로 골랐어요.');
});

test('only a finding about AI answers is marked as one, so the weeks and the GenRank link go beside it', () => {
  assert.equal(finding({ ...plain, strict: true }).ai, true);
  assert.equal(finding({ ...plain, named: [[], by(0, 4)] }).ai, true);
  assert.equal(finding({ ...plain, split: true, outside: true }).ai, true);
  assert.equal(finding(plain).ai, false);
  assert.equal(finding({ ...plain, split: true }).ai, false);
  assert.equal(finding({ ...plain, lonely: true, strict: true }).ai, false);
});

const stops = [
  { mark: 'B', label: '플랜 B', name: '브루잉 세레모니', away: '직선 210m' },
  { mark: 'C', label: '플랜 C', name: '해례커피', away: '플랜 B에서 직선 390m' },
];

test('the message names the start, the finding, both cafes with their straight-line distance, the source and the page', () => {
  const text = resultText({
    head: '대림창고 갤러리에 자리가 없다면?',
    found: finding({ ...plain, strict: true, unseen: true }),
    stops,
    sources: [{ weeks: '11.29–12.20', plan: '', link: 'https://www.genrank.com/ko-kr/q/x' }],
    url: 'https://example.com/seongsu/daelim/',
  });
  assert.equal(
    text,
    [
      '대림창고 갤러리에 자리가 없다면?',
      '이 카페를 말한 AI 2곳이 4주 동안 말하지 않은 두 곳을 찾았어요.',
      '플랜 B 브루잉 세레모니 · 직선 210m',
      '플랜 C 해례커피 · 플랜 B에서 직선 390m',
      'GenRank 4주 집계 11.29–12.20 https://www.genrank.com/ko-kr/q/x',
      '',
      '여기 옆, 플랜B https://example.com/seongsu/daelim/',
    ].join('\n'),
  );
});

test('cafes named under two GenRank questions carry both links, each with its plan', () => {
  const text = resultText({
    head: '그레이그리스트밀에 자리가 없다면?',
    found: finding({ ...plain, named: [by(3), by(0, 4)] }),
    stops,
    sources: [
      { weeks: '11.29–12.20', plan: '플랜 B ', link: 'https://www.genrank.com/ko-kr/q/x' },
      { weeks: '11.29–12.20', plan: '플랜 C ', link: 'https://www.genrank.com/ko-kr/q/y' },
    ],
    url: 'https://example.com/a/',
  });
  assert.deepEqual(text.split('\n').slice(4, 6), [
    '플랜 B GenRank 4주 집계 11.29–12.20 https://www.genrank.com/ko-kr/q/x',
    '플랜 C GenRank 4주 집계 11.29–12.20 https://www.genrank.com/ko-kr/q/y',
  ]);
});

test('a split result says who goes to which cafe, as the page marks them', () => {
  const text = resultText({
    head: '대림창고 갤러리 앞에서 나눠 찾기',
    found: finding({ ...plain, split: true }),
    stops: [
      { mark: '나', label: '', name: '브루잉 세레모니', away: '직선 210m' },
      { mark: '친구', label: '', name: '클래식 해례커피 성수본점', away: '직선 390m' },
    ],
    url: 'https://example.com/seongsu/daelim/',
  });
  assert.deepEqual(text.split('\n').slice(2, 4), [
    '나 브루잉 세레모니 · 직선 210m',
    '친구 클래식 해례커피 성수본점 · 직선 390m',
  ]);
});

test('a finding that is not about AI answers carries no GenRank line, and no walking time or seat is ever claimed', () => {
  const text = resultText({
    head: '대림창고 갤러리에 자리가 없다면?',
    found: finding(plain),
    stops,
    sources: [{ weeks: '11.29–12.20', plan: '', link: 'https://www.genrank.com/ko-kr/q/x' }],
    url: 'https://example.com/a/',
  });
  assert.ok(!text.includes('GenRank'));
  assert.ok(!/도보|분 거리|자리 있/.test(text));
});
