import assert from 'node:assert/strict';
import test from 'node:test';
import { collectionCron, weeklyCalendar } from '../scripts/calendar';

test('주간 수집 시각은 워크플로에서 읽고 화면과 README의 수요일 오전과 같다', () => {
  // 이 값이 바뀌면 홈의 "수요일 오전" 문구와 README의 갱신 방법도 함께 고친다.
  assert.deepEqual(collectionCron(), { minute: 17, hour: 1, day: 3 });
  assert.deepEqual(collectionCron("    - cron: '5 23 * * 0'\n"), { minute: 5, hour: 23, day: 0 });
  assert.throws(() => collectionCron('on: push'), /주간 수집 시각/);
});

test('달력 파일은 측정 주 다음 수집일부터 매주 되풀이하고 줄마다 75바이트를 넘지 않는다', () => {
  const site = 'https://kodaeung12.github.io/nearby-plan-b/';
  const file = weeklyCalendar('2026-12-20', site);
  assert.ok(file.endsWith('END:VCALENDAR\r\n'));
  const lines = file.split('\r\n');
  assert.ok(!file.replaceAll('\r\n', '').includes('\n'), '줄 끝은 모두 CRLF');
  for (const line of lines) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.ok(lines.includes('BEGIN:VCALENDAR') && lines.includes('VERSION:2.0') && lines.includes('BEGIN:VEVENT'));
  // 2026-12-20(일) 다음 수요일 01:17 UTC = 한국 시간 수요일 10:17
  assert.ok(lines.includes('DTSTART:20261223T011700Z'));
  assert.ok(lines.includes('RRULE:FREQ=WEEKLY;BYDAY=WE'));
  assert.ok(lines.includes('URL:' + site));
  const unfolded = file.replaceAll('\r\n ', '');
  assert.match(unfolded, /SUMMARY:여기 옆\\, 플랜B 새 주 AI 기록\r\n/);
  assert.match(unfolded, /DESCRIPTION:[^\r]*검토[^\r]*\r\n/);
  assert.equal(new Date('2026-12-23T01:17:00Z').getUTCDay(), 3);
  // 수집 요일이 측정 주의 요일과 같아도 같은 날이 아니라 다음 주부터다.
  assert.ok(weeklyCalendar('2026-12-20', site, { minute: 0, hour: 3, day: 0 }).includes('DTSTART:20261227T030000Z'));
  assert.ok(weeklyCalendar('2026-12-20', site, { minute: 0, hour: 3, day: 0 }).includes('BYDAY=SU'));
  assert.equal(weeklyCalendar('2026-12-20', site), file, '같은 입력이면 같은 파일');
});
