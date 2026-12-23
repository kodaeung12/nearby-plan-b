import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  createGenRankReader,
  hasCurrentServices,
  latestCompletedWeek,
  modelService,
  serviceCounts,
  services,
  windowWeeks,
} from './sync.mjs';

const category = 'places-cafes';
const batchSize = 18;

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

const isText = (value) => typeof value === 'string' && value.trim().length > 0;
const isSlug = (value) => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value);
const questionSlug = (slug) => `${category}--${slug}`;
const shortName = (name) => name.replace(/광역시$|특별자치[도시]$|특별시$/u, '');

function publishedCafes(regions) {
  expect(Array.isArray(regions), 'GenRank 지역 목록이 없습니다.');
  const byId = new Map(regions.map((region) => [region.id, region]));
  const selected = regions.filter((region) =>
    region.leaves?.some((leaf) => leaf.key === category && leaf.published === true),
  );
  expect(
    selected.length > 0 && new Set(selected.map((region) => region.slug)).size === selected.length,
    '공개 카페 질문이 없거나 지역 식별자가 중복됩니다.',
  );
  return selected.map((region) => {
    const parent = region.parent_id && byId.get(region.parent_id);
    expect(
      isSlug(region.slug) &&
        isText(region.id) &&
        isText(region.name_ko) &&
        (!region.parent_id || isText(parent?.name_ko)),
      'GenRank 지역 목록의 식별자 또는 지역명이 잘못됐습니다.',
    );
    const label = parent ? `${shortName(parent.name_ko)} ${region.name_ko}` : shortName(region.name_ko);
    return { slug: region.slug, id: region.id, label };
  });
}

function summarize(week, region, result) {
  const from = windowWeeks(week)[0];
  const { slug, id, label } = region;
  const question = result?.question;
  expect(
    result?.week_start === week &&
      question?.slug === questionSlug(slug) &&
      question.region_id === id &&
      question.status === 'active' &&
      isText(question.id) &&
      isText(question.text),
    `${slug} 질문 또는 기준 주차가 다릅니다.`,
  );
  expect(hasCurrentServices(result.models), `${slug} 측정 서비스 구성이 다릅니다.`);
  const cells = result.cells_4w?.cells;
  expect(
    result.cells_4w?.from_week === from && result.cells_4w?.to_week === week && Array.isArray(cells),
    `${slug} 4주 집계 기간이 다릅니다.`,
  );
  expect(
    Array.isArray(result.entities) && result.entities.length > 0,
    `${slug} 장소 목록이 비어 있습니다.`,
  );
  const byEntity = new Map();
  for (const entity of result.entities) {
    expect(
      isText(entity.id) && isText(entity.name) && !byEntity.has(entity.id),
      `${slug} 장소 이름 또는 식별자가 잘못됐습니다.`,
    );
    byEntity.set(entity.id, new Map());
  }
  for (const { entity_id: entityId, model_id: model, trials, mentions } of cells) {
    const counts = byEntity.get(entityId);
    expect(
      counts &&
        isText(model) &&
        !counts.has(model) &&
        Number.isInteger(trials) &&
        trials >= 0 &&
        trials <= 4 &&
        Number.isInteger(mentions) &&
        mentions >= 0 &&
        mentions <= trials,
      `${slug} 장소별 4주 집계가 잘못됐습니다.`,
    );
    counts.set(model, { trials, mentions });
  }
  const places = result.entities.map(({ id: entityId, name }) => {
    const { counts, extra } = serviceCounts(byEntity.get(entityId));
    return { id: entityId, name, counts, extra };
  });
  places.sort((a, b) => a.id.localeCompare(b.id));
  return { slug, label, question: question.text, week, models: [...services.values()], places };
}

function weeklyMentions(question, result, week) {
  if (
    result?.week_start !== week ||
    result.question?.id !== question.id ||
    result.question?.slug !== question.slug ||
    result.question?.status !== 'active' ||
    result.question?.text !== question.text ||
    !Array.isArray(result.responses)
  ) {
    return undefined;
  }
  const byModel = new Map();
  for (const { model_id: model, week_start: measuredWeek, status, entities } of result.responses) {
    const service = modelService(model);
    const identity = service ?? model;
    if (
      !isText(model) ||
      measuredWeek !== week ||
      byModel.has(identity) ||
      !Array.isArray(entities) ||
      entities.some((entity) => !isText(entity?.id)) ||
      !['ok', 'empty', 'failed'].includes(status) ||
      (status !== 'ok' && (service || entities.length > 0))
    )
      return undefined;
    byModel.set(identity, new Set(entities.map(({ id }) => id)));
  }
  return [...services.keys()].every((model) => byModel.has(model)) ? byModel : undefined;
}

export function aggregateRegions(week, regions, results, history) {
  const weeks = windowWeeks(week);
  const byQuestion = new Map(results.map((result) => [result.question?.slug, result]));
  expect(byQuestion.size === results.length, 'GenRank 최신 질문 결과에 중복이 있습니다.');
  const byWeek = new Map(
    history?.map((result) => [`${result.question?.slug}/${result.week_start}`, result]),
  );
  expect(!history || byWeek.size === history.length, 'GenRank 주차별 질문 결과에 중복이 있습니다.');
  const omitted = [];
  const summaries = publishedCafes(regions).map((region) => {
    const result = byQuestion.get(questionSlug(region.slug));
    const summary = summarize(week, region, result);
    if (!history) return summary;
    const { question } = result;
    const mentions = weeks.map((date) =>
      weeklyMentions(question, date === week ? result : byWeek.get(`${question.slug}/${date}`), date),
    );
    if (mentions.some((row) => !row)) {
      const missing = weeks.filter((_, index) => !mentions[index]).join(', ');
      omitted.push({
        slug: region.slug,
        count: summary.places.length,
        reason: `주차별 응답 확인 불가 (${missing})`,
      });
      return summary;
    }
    let mismatches = 0;
    for (const place of summary.places) {
      const weekly = mentions.map((row) =>
        [...services.keys()].map((model) => Number(row.get(model).has(place.id))),
      );
      const extra = mentions.reduce(
        (sum, row) =>
          sum + [...row].filter(([model, ids]) => !services.has(model) && ids.has(place.id)).length,
        0,
      );
      if (
        extra === place.extra &&
        place.counts.every((count, model) => count === weekly.reduce((sum, row) => sum + row[model], 0))
      ) {
        place.weekly = weekly;
      } else {
        mismatches++;
      }
    }
    if (mismatches)
      omitted.push({
        slug: region.slug,
        count: mismatches,
        reason: '주차별 응답을 합산한 횟수가 4주 집계와 다름',
      });
    return summary;
  });
  return { summaries, omitted };
}

function compact(result) {
  expect(
    Array.isArray(result.responses) && result.responses.every((row) => Array.isArray(row.entities)),
    'GenRank 모델별 응답 목록이 잘못됐습니다.',
  );
  const responses = result.responses.map(({ model_id, week_start, status, entities }) => ({
    model_id,
    week_start,
    status,
    entities: entities.map(({ id }) => ({ id })),
  }));
  return { question: result.question, week_start: result.week_start, responses };
}

async function loadCurrent(get, week) {
  const { regions } = await get('/regions');
  const questions = publishedCafes(regions).map(({ slug }) => questionSlug(slug));
  const results = [];
  for (let offset = 0; offset < questions.length; offset += batchSize) {
    const slugs = questions.slice(offset, offset + batchSize);
    const payload = await get('/questions/results', { slugs: slugs.join(',') }, slugs.length);
    const batch = payload.results;
    expect(
      Array.isArray(batch) &&
        batch.length === slugs.length &&
        batch.every((result) => slugs.includes(result.question?.slug) && result.week_start === week),
      `${week} 기준 최신 카페 질문의 일부를 찾지 못했습니다.`,
    );
    for (const result of batch) {
      results.push({
        ...compact(result),
        models: result.models,
        entities: result.entities,
        cells_4w: result.cells_4w,
      });
    }
  }
  return { regions, results };
}

async function readHistory(target) {
  const body = await readFile(target, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  return body
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

async function loadHistory(get, week, summaries, target) {
  const weeks = windowWeeks(week).slice(0, -1);
  const history = await readHistory(target);
  const keys = new Set(history.map((row) => `${row.question.slug}/${row.week_start}`));
  for (const { slug } of summaries) {
    const question = questionSlug(slug);
    for (const date of weeks) {
      if (keys.has(`${question}/${date}`)) continue;
      const result = compact(await get(`/questions/${question}/results`, { week: date }));
      expect(
        result.week_start === date && result.question?.slug === question,
        `${slug}의 ${date} 응답이 요청과 다릅니다.`,
      );
      await appendFile(target, `${JSON.stringify(result)}\n`);
      history.push(result);
    }
  }
  return history;
}

async function save(target, value, key) {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  expect(!key || !text.includes(key), '집계에 인증 정보가 포함되어 저장을 중단합니다.');
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, text, { flag: 'wx' });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function getKey() {
  if (process.env.GENRANK_API_KEY?.trim()) return process.env.GENRANK_API_KEY.trim();
  const env = await readFile(new URL('../.env.local', import.meta.url), 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  return env
    .match(/^\uFEFF?[\t ]*GENRANK_API_KEY[\t ]*=[\t ]*(.*?)[\t ]*$/mu)?.[1]
    .replace(/^["']|["']$/gu, '');
}

async function main(args) {
  const flags = new Set(args.filter((arg) => arg.startsWith('--')));
  const positionals = args.filter((arg) => !arg.startsWith('--'));
  expect(
    [...flags].every((flag) => ['--weekly', '--cached'].includes(flag)) && positionals.length <= 1,
    '사용법은 node scripts/regions.mjs [YYYY-MM-DD] [--weekly] [--cached] 입니다.',
  );
  const weekly = flags.has('--weekly');
  const cached = flags.has('--cached');
  expect(!cached || positionals.length === 1, '--cached에는 캐시의 기준 주차가 필요합니다.');
  const key = await getKey();
  const get = cached ? undefined : createGenRankReader(key);
  const week = positionals[0] ?? latestCompletedWeek(await get('/runs', { scope: 'regional' }));
  windowWeeks(week);
  const tmp = fileURLToPath(new URL('../tmp/', import.meta.url));
  await mkdir(tmp, { recursive: true });
  const currentPath = resolve(tmp, `region-current-${week}.json`);
  const historyPath = resolve(tmp, `region-history-${week}.ndjson`);
  const { regions, results } = cached
    ? JSON.parse(await readFile(currentPath, 'utf8'))
    : await loadCurrent(get, week);
  const { summaries } = aggregateRegions(week, regions, results);
  if (!cached) await save(currentPath, { regions, results }, key);
  if (!weekly) {
    await save(resolve(tmp, 'region-results.json'), summaries, key);
    console.log(`${week} 기준 ${summaries.length}개 지역의 4주 집계를 저장했습니다.`);
    return;
  }
  const history = cached
    ? await readHistory(historyPath)
    : await loadHistory(get, week, summaries, historyPath);
  const { summaries: withWeekly, omitted } = aggregateRegions(week, regions, results, history);
  await save(resolve(tmp, 'region-weekly.json'), withWeekly, key);
  const placeCount = withWeekly.reduce(
    (count, region) => count + region.places.filter((place) => place.weekly).length,
    0,
  );
  console.log(
    `${week} 기준 ${withWeekly.length}개 지역에서 ${placeCount}개 장소의 주차별 언급을 확인했습니다.`,
  );
  for (const row of omitted) console.log(`${row.slug} ${row.count}개 장소 ${row.reason}`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(
      error instanceof TypeError || error instanceof SyntaxError || error.code
        ? 'GenRank 자료를 읽거나 집계를 저장할 수 없습니다.'
        : error.message,
    );
    process.exitCode = 1;
  });
}
