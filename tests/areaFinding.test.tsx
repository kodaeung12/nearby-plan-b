import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import catalog from '../data/areas.json';
import { areaPage, measured } from '../scripts/page-meta';
import { AreaFinding } from '../src/PlanProof';
import { areas, areaByCode, areaSpread, dataset, origins, registerArea, spreadLimit } from '../src/places';

type Raw = [string, string, string, number, number, string, string, [string, string, string, number[], number]?];
const raw = new Map<string, Raw[]>();
for (const { code } of areas) {
  const rows = JSON.parse(readFileSync(new URL(`../public/korea/${code}.json`, import.meta.url), 'utf8'));
  raw.set(code, rows);
  registerArea(code, rows);
}
// Counted again from the published rows: the question with the most recorded cafes, and how many only one service named.
function recount(code: string) {
  const tally = new Map<string, number[]>();
  for (const [, , , , , , , record] of raw.get(code)!) {
    const services = record ? record[3].filter((weeks) => weeks > 0).length : 0;
    if (services) tally.set(record![0], [...(tally.get(record![0]) || []), services]);
  }
  const [most] = [...tally].sort((a, b) => b[1].length - a[1].length);
  return { questions: tally.size, slug: most?.[0], named: most?.[1].length || 0, solo: most?.[1].filter((n) => n === 1).length || 0 };
}
const markup = (code: string) => renderToStaticMarkup(<AreaFinding start={areaByCode.get(code)!.start} />);
const text = (code: string) => markup(code).replace(/<[^>]+>/g, '');

test('지역의 발견 문장은 게시본에서 센 수와 같고 주차와 그 질문의 GenRank 링크를 단다', () => {
  const questions: Record<string, string> = catalog.questions;
  let shown = 0;
  for (const zone of areas) {
    const { questions: asked, slug, named, solo } = recount(zone.code);
    const spread = areaSpread(zone.code);
    const meta = areaPage(zone).description;
    if (zone.code === '11200' || named < spreadLimit || !solo) {
      assert.equal(spread, undefined, zone.label);
      assert.equal(markup(zone.code), '', zone.label);
      assert.doesNotMatch(meta, /만 말했어요|두 곳 이상이 말한/, zone.label);
      continue;
    }
    shown++;
    const question = questions[slug];
    const lead = asked > 1 ? `‘${question}’` : 'AI';
    const share = solo === named ? 'AI 6곳 가운데 두 곳 이상이 말한 곳은 없어요' : `${solo}곳은 AI 6곳 중 한 곳만 말했어요`;
    assert.equal(text(zone.code), `${lead} 기록이 있는 ${zone.label} 카페 ${named}곳 중 ${share} GenRank · ${measured}`);
    assert.ok(markup(zone.code).includes(`href="https://www.genrank.com/ko-kr/q/places-cafes--${slug}"`), zone.label);
    assert.ok(markup(zone.code).includes(`원본 질문 ‘${question}’, GenRank · ${measured}"`), zone.label);
    assert.ok(meta.includes(solo === named
      ? ` 중 2026.${measured}에 AI 6곳 가운데 두 곳 이상이 말한 곳은 없어요.`
      : ` ${solo}곳은 2026.${measured}에 AI 6곳 중 한 곳만 말했어요.`), meta);
  }
  assert.equal(dataset.models.length, 6);
  // 2026-12-20 게시본
  if (dataset.week === '2026-12-20') assert.equal(shown, 98);
});

test('기록된 카페마다 AI 한 곳만 말한 지역은 두 곳 이상이 말한 곳이 없다고 쓴다', () => {
  assert.equal(text('11440'), `AI 기록이 있는 서울 마포구 카페 25곳 중 AI 6곳 가운데 두 곳 이상이 말한 곳은 없어요 GenRank · ${measured}`);
  assert.ok(areaPage(areaByCode.get('11440')!).description.includes(` 이 카페들 중 2026.${measured}에 AI 6곳 가운데 두 곳 이상이 말한 곳은 없어요.`));
});

test('질문이 둘인 지역은 기록이 많은 질문만 세고 그 질문을 적는다', () => {
  assert.equal(text('30170'), `‘둔산 카페 추천해 줘’ 기록이 있는 대전 서구 카페 20곳 중 13곳은 AI 6곳 중 한 곳만 말했어요 GenRank · ${measured}`);
  assert.ok(areaPage(areaByCode.get('30170')!).description.includes(`‘둔산 카페 추천해 줘’ 기록 20곳 중 13곳은 2026.${measured}에 AI 6곳 중 한 곳만 말했어요.`));
});

test('기록이 다섯 곳보다 적거나 없는 지역과 성수에는 발견 문장이 없다', () => {
  assert.equal(spreadLimit, 5);
  assert.equal(recount('12300').named, 4); // 광주 북구
  for (const code of ['12300', '47940', '11200']) assert.equal(markup(code), '', code);
  for (const start of origins) assert.equal(renderToStaticMarkup(<AreaFinding start={start} />), '');
});
