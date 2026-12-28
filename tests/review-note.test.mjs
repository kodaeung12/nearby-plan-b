import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isNewer, reviewNote } from '../scripts/review-note.mjs';

const place = (id, name, counts) => ({ id, name, counts, extra: 0, weekly: [] });

test('검토 PR 글은 게시본과 후보의 주, 새로 들어온 매장과 빠진 매장을 적는다', () => {
  const published = {
    week: '2026-12-20',
    places: [place('a', '가', [1, 0]), place('b', '나', [0, 2]), place('z', '표 밖만', [0, 0])],
  };
  const candidates = {
    week: '2026-12-27',
    places: [place('a', '가', [1, 0]), place('c', '다', [3, 0]), place('d', '라', [0, 1])],
  };
  const note = reviewNote(published, candidates);
  assert.match(note, /^GenRank에서 2026-12-27 주 후보를 받았습니다\. 게시본은 2026-12-20 주입니다\./);
  assert.match(note, /\| 성수 질문에서 4주 동안 언급된 매장 \| 2 \| 3 \|/);
  assert.match(note, /새로 들어온 매장 2곳\n- 다\n- 라\n/);
  assert.match(note, /빠진 매장 1곳\n- 나\n/);
  assert.match(note, /`data\/published\.json`과 화면은 바뀌지 않습니다/);
  assert.doesNotMatch(note, /표 밖만/);
});

test('달라진 매장이 없으면 없음이라고 적는다', () => {
  const same = { week: '2026-12-20', places: [place('a', '가', [1])] };
  const note = reviewNote(same, { ...same, week: '2026-12-27' });
  assert.match(note, /새로 들어온 매장 0곳\n- 없음\n/);
  assert.match(note, /빠진 매장 0곳\n- 없음\n/);
});

test('후보의 주가 게시본보다 뒤일 때만 새롭다고 본다', () => {
  assert.equal(isNewer('2026-12-20', '2026-12-27'), true);
  assert.equal(isNewer('2026-12-27', '2027-01-03'), true, '해가 바뀌어도');
  assert.equal(isNewer('2026-12-20', '2026-12-20'), false, '같은 주');
  assert.equal(isNewer('2026-12-20', '2026-12-13'), false, '게시본보다 앞선 주');
  // 날짜 꼴이 아니면 견주지 않고 멈춘다. 이 값이 브랜치 이름이 된다.
  for (const week of ['', '2026-12-7', '20261227', '2026-12-27; rm -rf .', undefined])
    assert.throws(() => isNewer('2026-12-20', week), /주/, String(week));
  assert.throws(() => isNewer('main', '2026-12-27'), /주/);
});

test('주간 워크플로는 후보를 올린 뒤 검토 PR을 열고 게시본을 직접 고치지 않는다', () => {
  const workflow = readFileSync(new URL('../.github/workflows/sync.yml', import.meta.url), 'utf8');
  const upload = workflow.indexOf('Upload review candidates');
  const open = workflow.indexOf('Open a draft pull request for review');
  assert.ok(upload > 0 && open > upload, '산출물을 올린 뒤에 PR을 엽니다.');
  assert.match(workflow, /pull-requests: write/);
  assert.match(workflow, /gh pr create --draft/);
  assert.match(workflow, /node scripts\/review-note\.mjs/);
  // Only a newer week opens a pull request. An older or equal one does not.
  assert.match(workflow, /node scripts\/review-note\.mjs --newer/);
  assert.doesNotMatch(workflow, /"\$week" != "\$published"|"\$week" = "\$published"/);
  // The published data is only read to compare weeks. No step writes or stages it.
  assert.doesNotMatch(workflow, /(cp|mv|git add)[^\n]*published\.json/);
  assert.doesNotMatch(workflow, /uses: (?!actions\/)/, '새 외부 액션을 쓰지 않습니다.');
});

test('API 키를 쓰는 수집 job에는 쓰기 권한이 없고, PR을 여는 job에는 키가 없다', () => {
  const workflow = readFileSync(new URL('../.github/workflows/sync.yml', import.meta.url), 'utf8');
  const [top, jobs] = workflow.split(/^jobs:\n/m);
  assert.match(top, /^permissions:\n  contents: read\n/m);
  // Each job starts at a two-space key and runs to the next one.
  const starts = [...jobs.matchAll(/^  ([a-z-]+):\n/gm)];
  const job = Object.fromEntries(
    starts.map((start, index) => [start[1], jobs.slice(start.index, starts[index + 1]?.index)]),
  );
  assert.deepEqual(Object.keys(job), ['collect', 'review']);
  assert.match(job.collect, /secrets\.GENRANK_API_KEY/);
  assert.match(job.collect, /permissions:\n      contents: read\n/);
  assert.doesNotMatch(job.collect, /write|github\.token|GITHUB_TOKEN|git push|gh pr/);
  assert.match(job.collect, /uses: actions\/upload-artifact@/);

  assert.match(job.review, /needs: collect\n/);
  assert.match(job.review, /permissions:\n(      #[^\n]*\n)*      contents: write\n      pull-requests: write\n/);
  assert.doesNotMatch(job.review, /secrets\./);
  assert.match(job.review, /uses: actions\/download-artifact@/);
  // Both jobs name the same artifact, and the second one reads the files where the first one wrote them.
  const names = [...workflow.matchAll(/name: (genrank-review-candidates)\n/g)];
  assert.equal(names.length, 2);
  assert.ok(job.review.indexOf('download-artifact') < job.review.indexOf('gh pr create'));
  for (const text of Object.values(job)) assert.match(text, /persist-credentials: false/);
});
