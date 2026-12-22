import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const api = 'https://www.genrank.com/api/v2';
const slug = 'places-cafes--seoul-seongdong';
const services = new Map([
  ['anthropic/claude-haiku-5.5', 'Claude'],
  ['google/gemini-3.5-flash-lite', 'Gemini'],
  ['openai/gpt-6-luna', 'ChatGPT'],
  ['serpapi/google-ai-overview', '구글 AI 개요'],
  ['serpapi/naver-ai-mode', '네이버 AI탭'],
  ['serpapi/naver-ai-overview', '네이버 AI 브리핑'],
]);
const localWeek = '2026-12-20';

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

export function windowWeeks(week) {
  const date = new Date(week);
  expect(typeof week === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(week) &&
    date.getUTCDay() === 0 && date.toISOString().slice(0, 10) === week,
  '측정 주차가 올바른 일요일 날짜가 아닙니다.');
  return [3, 2, 1, 0].map(offset =>
    new Date(date.getTime() - offset * 604_800_000).toISOString().slice(0, 10));
}

export function latestCompletedWeek(payload) {
  expect(Array.isArray(payload?.runs), 'GenRank 실행 목록 형식이 다릅니다.');
  const completed = payload.runs
    .filter(run => run?.status === 'completed' && run.scope === 'regional' && run.language === 'ko')
    .map(run => windowWeeks(run.week_start)[3]);
  expect(completed.length, '한국 지역 측정을 완료한 주가 없습니다.');
  return completed.sort().at(-1);
}

function isLabel(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function responseMentions(result, week, names) {
  expect(Array.isArray(result.responses), '주차별 응답 목록이 없습니다.');
  const mentions = new Map();
  for (const response of result.responses) {
    const { model_id: model, week_start: responseWeek, status, entities } = response;
    expect(isLabel(model) && responseWeek === week && !mentions.has(model) &&
      ['ok', 'empty', 'failed'].includes(status) && Array.isArray(entities), '주차별 모델 응답 형식이 다릅니다.');
    const ids = new Set();
    for (const { id } of entities) {
      expect(status === 'ok' && names.has(id), '주차별 응답의 장소를 집계에서 확인할 수 없습니다.');
      ids.add(id);
    }
    mentions.set(model, { ids, status });
  }
  for (const model of services.keys()) {
    expect(mentions.get(model)?.status === 'ok', '현재 6개 서비스의 주차별 응답이 필요합니다.');
  }
  return mentions;
}

export function aggregate(week, results) {
  const weeks = windowWeeks(week);
  expect(Array.isArray(results) && results.length === weeks.length, '4주 원자료가 필요합니다.');
  const current = results.at(-1);
  const question = current?.question?.text;
  expect(isLabel(question) && isLabel(current.question.id) && isLabel(current.methodology_version),
    '질문 또는 측정 방법 버전이 없습니다.');
  for (const [index, result] of results.entries()) {
    expect(result?.week_start === weeks[index] && result.question?.slug === slug &&
      result.question.id === current.question.id && result.question.status === 'active' &&
      result.question.text === question, '요청한 질문 또는 측정 주가 원자료와 다릅니다.');
    // Historical versions can differ. Only dated mentions reconciled with the latest cells are used.
  }
  const panel = new Set(current.models?.map(model => model.model_id));
  expect(current.models?.length === services.size && [...services.keys()].every(id => panel.has(id)),
    '최신 주의 6개 서비스 구성이 달라졌습니다.');
  const { from_week: from, to_week: to, cells } = current.cells_4w ?? {};
  expect(from === weeks[0] && to === week && Array.isArray(cells), '최신 4주 집계 기간이 다릅니다.');

  expect(Array.isArray(current.entities) && current.entities.length > 0, '장소 목록이 없습니다.');
  const names = new Map();
  for (const { id, name } of current.entities) {
    expect(isLabel(id) && isLabel(name) && !names.has(id), '장소 이름 또는 ID가 잘못되었습니다.');
    names.set(id, name);
  }
  const history = results.map((result, index) => responseMentions(result, weeks[index], names));
  const countsByEntity = new Map([...names.keys()].map(id => [id, new Map()]));
  for (const { entity_id: id, model_id: model, trials, mentions } of cells) {
    const counts = countsByEntity.get(id);
    expect(counts && isLabel(model) && !counts.has(model) && Number.isInteger(trials) &&
      trials >= 0 && trials <= 4 && Number.isInteger(mentions) && mentions >= 0 && mentions <= trials,
    '장소별 4주 집계 형식이 다릅니다.');
    expect(!panel.has(model) || trials === 4, '현재 6개 서비스의 장소별 측정은 각각 4회여야 합니다.');
    expect(mentions === history.filter(row => row.get(model)?.ids.has(id)).length,
      '주차별 언급 횟수가 4주 집계와 다릅니다.');
    counts.set(model, mentions);
  }
  for (const row of history) {
    for (const [model, { ids }] of row) {
      for (const id of ids) {
        expect(countsByEntity.get(id).has(model), '주차별 언급에 대응하는 4주 집계가 없습니다.');
      }
    }
  }

  const stats = { total: names.size, solo: 0, strict: 0, common: 0 };
  const places = [];
  for (const [id, name] of names) {
    const byModel = countsByEntity.get(id);
    const counts = [...services.keys()].map(model => byModel.get(model));
    expect(counts.every(Number.isInteger), '장소별 6개 서비스 집계가 누락되었습니다.');
    const extra = [...byModel.entries()]
      .filter(([model]) => !panel.has(model))
      .reduce((sum, [, mentions]) => sum + mentions, 0);
    const weekly = history.map(row => [...services.keys()].map(model => Number(row.get(model).ids.has(id))));
    const active = counts.filter(count => count > 0).length;
    if (active === 1 && Math.max(...counts) >= 2) {
      stats.solo++;
      if (extra === 0) stats.strict++;
    }
    if (active >= 4) stats.common++;
    places.push({ id, name, counts, extra, weekly });
  }
  places.sort((a, b) => a.id.localeCompare(b.id));
  return { week, weeks, question, slug, models: [...services.values()], stats, places };
}

async function readLocal(week) {
  const folder = new URL('../../tmp/rethink/', import.meta.url);
  const names = windowWeeks(week).map(date => date === week ? 'regional-test.json' : `ss-${date}.json`);
  const payloads = await Promise.all(names.map(async name =>
    JSON.parse(await readFile(new URL(name, folder), 'utf8'))));
  const latest = payloads.at(-1);
  return [...payloads.slice(0, -1), latest.results.find(result => result.question.slug === slug)];
}

export async function readApi(key, { fetcher = fetch, pause = wait } = {}) {
  expect(key, 'GENRANK_API_KEY 환경 변수가 필요합니다.');
  let delay = 0;
  async function get(route, params) {
    if (delay) await pause(delay);
    const url = `${api}${route}?${new URLSearchParams({ language: 'ko', ...params })}`;
    let response;
    try {
      response = await fetcher(url, {
        headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new Error('GenRank API에 연결하지 못했습니다.');
    }
    expect(response.ok, `GenRank API 요청 실패 (HTTP ${response.status}).`);
    expect(!response.headers.has('X-GenRank-Stale'), 'GenRank에서 이전 캐시 응답을 반환했습니다.');
    const limit = Number(response.headers.get('X-RateLimit-Limit'));
    delay = limit >= 30 ? 2_150 : 6_100;
    return response.json().catch(() => { throw new Error('GenRank API 응답이 JSON이 아닙니다.'); });
  }
  const week = latestCompletedWeek(await get('/runs', { scope: 'regional' }));
  const results = [];
  for (const date of windowWeeks(week)) {
    results.push(await get(`/questions/${slug}/results`, { week: date }));
  }
  return { week, results };
}

async function main(args) {
  const local = args.length === 1 && args[0] === '--local';
  expect(local || args.length === 0, '사용법: node scripts/sync.mjs [--local]');
  const key = process.env.GENRANK_API_KEY?.trim();
  const { week, results } = local ? { week: localWeek, results: await readLocal(localWeek) } : await readApi(key);
  const body = `${JSON.stringify(aggregate(week, results), null, 2)}\n`;
  expect(!key || !body.includes(key), '집계에 인증 정보가 포함되어 저장을 중단했습니다.');
  const target = new URL(`../data/${local ? 'published' : 'candidates'}.json`, import.meta.url);
  const temporary = `${fileURLToPath(target)}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, body, { flag: 'wx' });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log(`${week} 주차 ${local ? '게시' : '검토 후보'} 집계를 생성했습니다.`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error instanceof TypeError || error instanceof SyntaxError || error.code
      ? '원자료를 읽거나 집계를 저장할 수 없습니다.' : error.message);
    process.exitCode = 1;
  });
}
