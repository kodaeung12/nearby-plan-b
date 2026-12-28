// The text of the pull request the weekly workflow opens for a person to review.
// It compares the collected candidates with the published data and changes neither.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const named = (place) => place.counts.some((count) => count > 0);

// Weeks are YYYY-MM-DD, so the later one also sorts later as text. Anything else stops here:
// the workflow makes the branch name out of the candidate week.
export function isNewer(publishedWeek, candidateWeek) {
  for (const week of [publishedWeek, candidateWeek])
    if (typeof week !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(week))
      throw new Error(`주가 YYYY-MM-DD 꼴이 아닙니다: ${week}`);
  return candidateWeek > publishedWeek;
}

export function reviewNote(published, candidates) {
  const before = new Map(published.places.filter(named).map((place) => [place.id, place.name]));
  const after = new Map(candidates.places.filter(named).map((place) => [place.id, place.name]));
  const added = [...after].filter(([id]) => !before.has(id)).map(([, name]) => name);
  const dropped = [...before].filter(([id]) => !after.has(id)).map(([, name]) => name);
  const list = (names) => (names.length ? names.map((name) => `- ${name}`).join('\n') : '- 없음');
  return [
    `GenRank에서 ${candidates.week} 주 후보를 받았습니다. 게시본은 ${published.week} 주입니다.`,
    '',
    '이 PR은 검토할 후보 파일만 더합니다. `data/published.json`과 화면은 바뀌지 않습니다.',
    '',
    `| | 게시본 ${published.week} | 후보 ${candidates.week} |`,
    '| --- | ---: | ---: |',
    `| 성수 질문에서 4주 동안 언급된 매장 | ${before.size} | ${after.size} |`,
    '',
    `새로 들어온 매장 ${added.length}곳`,
    list(added),
    '',
    `빠진 매장 ${dropped.length}곳`,
    list(dropped),
    '',
    '검토 순서는 README의 "GenRank.com API v2와 갱신 방법"을 따릅니다.',
    '',
    '- [ ] 후보의 지점, 주소를 확인했습니다',
    '- [ ] `data/published.json`의 주차를 맞추고 전국 자료를 다시 만들었습니다',
    '- [ ] 기본 동선과 회귀 테스트, README의 수치를 확인했습니다',
    '',
  ].join('\n');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
  const published = read('../data/published.json');
  const candidates = read('../data/candidates.json');
  // `--newer` answers yes or no for the workflow. Without it the pull request text is written.
  process.stdout.write(
    process.argv.includes('--newer')
      ? (isNewer(published.week, candidates.week) ? 'yes' : 'no') + '\n'
      : reviewNote(published, candidates),
  );
}
