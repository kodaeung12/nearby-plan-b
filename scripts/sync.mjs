import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const api = 'https://www.genrank.com/api/v2';
const slug = 'places-cafes--seoul-seongdong';
export const services = new Map([
  ['anthropic/claude', 'Claude'],
  ['google/gemini', 'Gemini'],
  ['openai/gpt', 'ChatGPT'],
  ['serpapi/google-ai-overview', '구글 AI 개요'],
  ['serpapi/naver-ai-mode', '네이버 AI탭'],
  ['serpapi/naver-ai-overview', '네이버 AI 브리핑'],
]);

export function modelService(model) {
  if (typeof model !== 'string') return undefined;
  return [...services.keys()].find(service => model === service || model.startsWith(`${service}-`));
}

export function hasCurrentServices(models) {
  const panel = new Set(models?.map(model => modelService(model.model_id)));
  return models?.length === services.size && [...services.keys()].every(service => panel.has(service));
}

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
  const byService = new Map();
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
    const service = modelService(model);
    if (service) {
      expect(!byService.has(service) && status === 'ok', '현재 6개 서비스의 주차별 응답이 필요합니다.');
      byService.set(service, ids);
    }
  }
  expect(byService.size === services.size, '현재 6개 서비스의 주차별 응답이 필요합니다.');
  return { mentions, byService };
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
  expect(hasCurrentServices(current.models),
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
    expect(mentions === history.filter(row => row.mentions.get(model)?.ids.has(id)).length,
      '주차별 언급 횟수가 4주 집계와 다릅니다.');
    counts.set(model, { trials, mentions });
  }
  for (const row of history) {
    for (const [model, { ids }] of row.mentions) {
      for (const id of ids) {
        expect(countsByEntity.get(id).has(model), '주차별 언급에 대응하는 4주 집계가 없습니다.');
      }
    }
  }

  const stats = { total: names.size, solo: 0, strict: 0, common: 0 };
  const places = [];
  for (const [id, name] of names) {
    const byModel = countsByEntity.get(id);
    const { counts, extra } = serviceCounts(byModel);
    const weekly = history.map(row => [...services.keys()].map(service => Number(row.byService.get(service).has(id))));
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

export function serviceCounts(byModel) {
  const grouped = new Map();
  let extra = 0;
  for (const [model, { trials, mentions }] of byModel) {
    const service = modelService(model);
    if (!service) {
      extra += mentions;
      continue;
    }
    const group = grouped.get(service) ?? { trials: 0, mentions: 0 };
    group.trials += trials;
    group.mentions += mentions;
    grouped.set(service, group);
  }
  expect(grouped.size === services.size, '장소별 6개 서비스 집계가 누락되었습니다.');
  const counts = [...services.keys()].map(service => {
    const group = grouped.get(service);
    expect(group.trials === 4, '현재 6개 서비스의 장소별 측정은 각각 4회여야 합니다.');
    return group.mentions;
  });
  return { counts, extra };
}

export async function readLocal(folder) {
  const read = async name => JSON.parse(await readFile(resolve(folder, name), 'utf8'));
  const latest = await read('regional-test.json');
  const current = latest.results?.find(result => result.question?.slug === slug);
  expect(current, '오프라인 원자료에 성동구 카페 질문이 없습니다.');
  const week = current.week_start;
  const previous = await Promise.all(windowWeeks(week).slice(0, -1).map(date => read(`ss-${date}.json`)));
  return { week, results: [...previous, current] };
}

export function createGenRankReader(key, { fetcher = fetch, pause = wait } = {}) {
  expect(key, 'GENRANK_API_KEY 환경 변수가 필요합니다.');
  let notBefore = 0;
  let gap = 6_100;
  return async (route, params = {}, cost = 1) => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      if (notBefore > Date.now()) await pause(notBefore - Date.now());
      const startedAt = Date.now();
      const url = `${api}${route}?${new URLSearchParams({ language: 'ko', ...params })}`;
      const response = await fetcher(url, {
        headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(30_000),
      }).catch(() => undefined);
      const limit = Number(response?.headers.get('X-RateLimit-Limit'));
      if (limit > 0) gap = Math.ceil(60_000 / limit) + 150;
      notBefore = startedAt + gap;
      if (!response || response.status >= 500) {
        if (attempt < 3) continue;
        throw new Error('GenRank API에 연결하지 못했습니다.');
      }
      if (response.status === 429 || response.headers.get('X-RateLimit-Remaining') === '0') {
        const reset = Number(response.headers.get('X-RateLimit-Reset')) * 1_000 || Date.now() + 60_000;
        const retryAfter = response.headers.get('Retry-After');
        const retry = Number.isFinite(Number(retryAfter)) ? Date.now() + Number(retryAfter) * 1_000 : Date.parse(retryAfter);
        notBefore = Math.max(notBefore, reset + 350, (retry || 0) + 350);
      }
      if (response.status === 429 && attempt < 3 && ['X-Quota-Remaining', 'X-Quota-Month-Remaining'].every(header => {
        const remaining = response.headers.get(header);
        return remaining === null || Number(remaining) >= cost;
      })) continue;
      expect(response.ok, `GenRank API 요청이 실패했습니다 (HTTP ${response.status}).`);
      expect(!response.headers.has('X-GenRank-Stale'), 'GenRank가 이전 캐시 응답을 반환했습니다.');
      const body = await response.text();
      expect(!body.includes(key), 'GenRank 응답에 인증 정보가 포함되어 저장을 중단합니다.');
      return JSON.parse(body);
    }
  };
}

export async function readApi(key, options) {
  const get = createGenRankReader(key, options);
  const week = latestCompletedWeek(await get('/runs', { scope: 'regional' }));
  const results = [];
  for (const date of windowWeeks(week)) {
    results.push(await get(`/questions/${slug}/results`, { week: date }));
  }
  return { week, results };
}

async function main(args) {
  const local = args.length === 2 && args[0] === '--local' && !args[1].startsWith('--');
  expect(local || args.length === 0, '사용법은 node scripts/sync.mjs [--local <폴더>] 입니다.');
  const key = process.env.GENRANK_API_KEY?.trim();
  const { week, results } = local ? await readLocal(args[1]) : await readApi(key);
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
