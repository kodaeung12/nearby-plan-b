import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { aggregate, createGenRankReader, latestCompletedWeek, readApi, readLocal, windowWeeks } from '../scripts/sync.mjs';

const week = '2026-12-20';
const weeks = ['2026-11-29', '2026-12-06', '2026-12-13', week];
const slug = 'places-cafes--seoul-seongdong';
const modelIds = [
  'anthropic/claude-haiku-5.5', 'google/gemini-3.5-flash-lite', 'openai/gpt-6-luna',
  'serpapi/google-ai-overview', 'serpapi/naver-ai-mode', 'serpapi/naver-ai-overview',
];
const extra = 'serpapi/google-ai-mode';

function fixture() {
  const entities = [
    { id: 'a', name: '한곳' }, { id: 'b', name: '두곳' }, { id: 'c', name: '세곳' },
  ];
  const mentioned = (id, model, index) =>
    (id === 'a' && model === modelIds[0] && index < 2) ||
    (id === 'b' && ((model === modelIds[1] && index < 3) || (model === extra && index === 0))) ||
    (id === 'c' && modelIds.slice(0, 4).includes(model) && index === 0);
  return weeks.map((weekStart, index) => ({
    week_start: weekStart,
    methodology_version: index ? '7.2' : '4.3',
    question: { id: 'question', slug, text: '성수 카페 추천해 줘', status: 'active' },
    models: modelIds.map(model_id => ({ model_id })),
    responses: [...modelIds, ...(index === 0 ? [extra] : [])].map(model_id => ({
      model_id, week_start: weekStart, status: 'ok', response_text: '정제 전 응답',
      entities: entities.filter(({ id }) => mentioned(id, model_id, index)),
    })),
    entities,
    cells_4w: {
      from_week: weeks[0], to_week: week,
      cells: entities.flatMap(({ id }) => [...modelIds, extra].map(model_id => ({
        entity_id: id, model_id, trials: model_id === extra ? 1 : 4,
        mentions: weeks.filter((_, i) => mentioned(id, model_id, i)).length,
      }))),
    },
  }));
}

test('집계는 현재 6개 서비스 언급과 추가 모델 언급을 보존하며 응답 원문은 제외한다', () => {
  const result = aggregate(week, fixture());
  assert.deepEqual(result.stats, { total: 3, solo: 2, strict: 1, common: 1 });
  assert.deepEqual(result.weeks, weeks);
  assert.deepEqual(result.places[0], {
    id: 'a', name: '한곳', counts: [2, 0, 0, 0, 0, 0], extra: 0,
    weekly: [[1, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]],
  });
  assert.equal(result.places[1].extra, 1);
  assert.doesNotMatch(JSON.stringify(result), /response_text|정제 전 응답/);
});

test('잘못된 주차, 측정 횟수, 누락 응답, 집계 불일치를 검출한다', () => {
  for (const [alter, message] of [
    [source => { source[0].week_start = week; }, /측정 주/],
    [source => { source[3].cells_4w.cells[0].trials = 3; }, /4회/],
    [source => { source[1].responses.pop(); }, /6개 서비스의 주차별 응답/],
    [source => { source[3].cells_4w.cells[0].mentions = 3; }, /언급 횟수/],
    [source => { source[3].cells_4w.cells.pop(); source[3].cells_4w.cells.pop(); }, /집계가 누락/],
  ]) {
    const source = fixture();
    alter(source);
    assert.throws(() => aggregate(week, source), message);
  }
});

test('측정 기간 중 모델 버전이 변경되어도 같은 서비스로 집계한다', () => {
  const original = fixture();
  const source = fixture();
  const [oldModel] = modelIds;
  const newModel = 'anthropic/claude-sonnet-6.1';
  for (const result of source.slice(2)) {
    result.models[0].model_id = newModel;
    result.responses[0].model_id = newModel;
  }
  const cells = source.at(-1).cells_4w.cells;
  const replacementCells = cells.filter(cell => cell.model_id === oldModel).map(cell => {
    cell.trials = 2;
    return { ...cell, model_id: newModel, mentions: 0 };
  });
  cells.push(...replacementCells);
  assert.deepEqual(aggregate(week, source), aggregate(week, original));

  source[2].responses.push({ ...source[2].responses[0], model_id: oldModel });
  assert.throws(() => aggregate(week, source), /6개 서비스의 주차별 응답/);
});

test('지정한 폴더의 최신 질문에서 오프라인 측정 주차를 읽는다', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'nearby-genrank-'));
  try {
    const results = fixture();
    await Promise.all(results.slice(0, -1).map(result =>
      writeFile(join(folder, `ss-${result.week_start}.json`), JSON.stringify(result))));
    await writeFile(join(folder, 'regional-test.json'), JSON.stringify({ results: [results.at(-1)] }));
    assert.deepEqual(await readLocal(folder), { week, results });
  } finally {
    await rm(folder, { recursive: true });
  }
});

test('최신 한국 지역 완료 주부터 4주를 요청한다', async () => {
  const run = (week_start, status, scope = 'regional', language = 'ko') =>
    ({ week_start, status, scope, language });
  const payload = { runs: [
    run('2026-12-27', 'running'), run('2026-12-27', 'completed', 'national'),
    run('2026-12-27', 'completed', 'regional', 'en'), run('2026-12-13', 'completed'),
    run(week, 'completed'), run('2026-12-06', 'completed'),
  ] };
  assert.equal(latestCompletedWeek(payload), week);
  assert.throws(() => windowWeeks('2026-02-31'), /일요일 날짜/);
  const urls = [];
  const source = fixture();
  const actual = await readApi('test-key', {
    pause: async () => {},
    fetcher: async (url, options) => {
      urls.push(url);
      assert.equal(options.headers.Authorization, 'Bearer test-key');
      assert.equal(options.redirect, 'error');
      return Response.json(urls.length === 1 ? payload : source[urls.length - 2]);
    },
  });
  assert.deepEqual(urls, [
    'https://www.genrank.com/api/v2/runs?language=ko&scope=regional',
    ...weeks.map(date => `https://www.genrank.com/api/v2/questions/${slug}/results?language=ko&week=${date}`),
  ]);
  assert.deepEqual(actual, { week, results: source });
});

test('남은 할당량으로 묶음 요청을 처리할 수 없으면 재시도하지 않는다', async () => {
  let requests = 0;
  const get = createGenRankReader('test-key', {
    pause: async () => {},
    fetcher: async () => {
      requests++;
      return Response.json({}, { status: 429, headers: { 'X-Quota-Remaining': '2' } });
    },
  });
  await assert.rejects(get('/questions/results', { slugs: 'first,second,third' }, 3), /HTTP 429/u);
  assert.equal(requests, 1);
});

test('게시본의 주차별 수와 4주 집계가 일치한다', async () => {
  const published = JSON.parse(await readFile(new URL('../data/published.json', import.meta.url), 'utf8'));
  assert.deepEqual(published.weeks, weeks);
  assert.deepEqual(published.stats, { total: 95, solo: 23, strict: 21, common: 3 });
  assert.equal(published.places.length, published.stats.total);
  for (const place of published.places) {
    assert.deepEqual(Object.keys(place), ['id', 'name', 'counts', 'extra', 'weekly']);
    assert.equal(place.weekly.length, 4);
    assert.equal(place.counts.length, 6);
    for (const row of place.weekly) {
      assert.equal(row.length, 6);
      assert.ok(row.every(binary => binary === 0 || binary === 1));
    }
    assert.deepEqual(place.counts, place.counts.map((_, i) =>
      place.weekly.reduce((sum, row) => sum + row[i], 0)));
  }
});
