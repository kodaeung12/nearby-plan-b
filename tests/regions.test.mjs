import assert from 'node:assert/strict';
import test from 'node:test';
import { aggregateRegions } from '../scripts/regions.mjs';

const weeks = ['2026-11-29', '2026-12-06', '2026-12-13', '2026-12-20'];
const week = weeks.at(-1);
const models = [
  'anthropic/claude-haiku-5.5',
  'google/gemini-3.5-flash-lite',
  'openai/gpt-6-luna',
  'serpapi/google-ai-overview',
  'serpapi/naver-ai-mode',
  'serpapi/naver-ai-overview',
];

function fixture() {
  const regions = [
    { id: 'seoul', slug: 'seoul', name_ko: '서울특별시', leaves: [] },
    { id: 'mapo', slug: 'seoul-mapo', name_ko: '마포구', parent_id: 'seoul',
      leaves: [{ key: 'places-cafes', published: true }] },
    { id: 'excluded', slug: 'seoul-jongno', name_ko: '종로구', parent_id: 'seoul',
      leaves: [{ key: 'places-cafes', published: false }] },
  ];
  const question = {
    id: 'question',
    slug: 'places-cafes--seoul-mapo',
    region_id: 'mapo',
    status: 'active',
    text: '마포 카페 추천해 줘',
  };
  const entities = [{ id: 'a', name: '첫 카페' }, { id: 'b', name: '둘째 카페' }];
  const extra = 'serpapi/bing-copilot';
  const history = weeks.map((week_start, index) => ({
    week_start,
    question,
    responses: [...models, ...(index === 0 ? [extra] : [])].map(model_id => ({
      model_id, week_start, status: 'ok',
      entities: model_id === models[0] && index < 2 || model_id === extra ? [entities[0], entities[0]] : [],
      response_text: '응답 원문',
    })),
  }));
  const current = {
    ...history.pop(),
    models: [...models].reverse().map(model_id => ({ model_id })),
    entities,
    cells_4w: {
      from_week: weeks[0],
      to_week: week,
      cells: entities.flatMap(({ id }) => [...models, extra].map(model_id => ({
        entity_id: id,
        model_id,
        trials: model_id === extra ? 1 : 4,
        mentions: id === 'a' ? (model_id === models[0] ? 2 : Number(model_id === extra)) : 0,
      }))),
    },
  };
  return { regions, current, history };
}

test('공개 지역의 전체 장소를 표시 서비스 순서대로 집계한다', () => {
  const { regions, current } = fixture();
  const { summaries, omitted } = aggregateRegions(week, regions, [current]);
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].slug, 'seoul-mapo');
  assert.equal(summaries[0].label, '서울 마포구');
  assert.equal(summaries[0].models[0], 'Claude');
  assert.deepEqual(summaries[0].places, [
    { id: 'a', name: '첫 카페', counts: [2, 0, 0, 0, 0, 0], extra: 1 },
    { id: 'b', name: '둘째 카페', counts: [0, 0, 0, 0, 0, 0], extra: 0 },
  ]);
  assert.deepEqual(omitted, []);
});

test('주차별 기록이 집계와 일치하는 장소에만 주차별 언급을 채운다', () => {
  const { regions, current, history } = fixture();
  const expected = [[1, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]];
  const reconciled = aggregateRegions(week, regions, [current], history);
  assert.deepEqual(reconciled.summaries[0].places[0].weekly, expected);
  assert.doesNotMatch(JSON.stringify(reconciled), /응답 원문|response_text/u);

  history[0].responses[0].entities = [];
  const partial = aggregateRegions(week, regions, [current], history);
  assert.equal(partial.summaries[0].places[0].weekly, undefined);
  assert.equal(partial.summaries[0].places[1].weekly.length, 4);
  assert.equal(partial.omitted[0].count, 1);

  const incomplete = aggregateRegions(week, regions, [current], history.slice(1));
  assert.equal(incomplete.omitted[0].count, 2);
  assert.match(incomplete.omitted[0].reason, /2026-11-29/u);
});

test('다른 기준 주차나 불완전한 4주 측정을 거부한다', () => {
  const { regions, current } = fixture();
  assert.throws(() => aggregateRegions(weeks[2], regions, [current]), /주차/u);
  current.cells_4w.cells[0].trials = 3;
  assert.throws(() => aggregateRegions(week, regions, [current]), /4회/u);
});
