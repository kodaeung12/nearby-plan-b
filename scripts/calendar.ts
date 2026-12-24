import { readFileSync } from 'node:fs';

type Cron = { minute: number; hour: number; day: number };

// The weekly collection time comes from the workflow, so the calendar file follows it.
export function collectionCron(workflow = readFileSync('.github/workflows/sync.yml', 'utf8')): Cron {
  const found = workflow.match(/cron:\s*'(\d+) (\d+) \* \* (\d)'/);
  if (!found) throw new Error('워크플로에서 주간 수집 시각을 찾지 못했습니다.');
  const [minute, hour, day] = found.slice(1).map(Number);
  return { minute, hour, day };
}

const weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const text = (value: string) => value.replace(/[\\;,]/g, (mark) => '\\' + mark);
const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');

// RFC 5545 limits a line to 75 bytes. A Korean letter takes three, so lines are cut between letters.
function fold(line: string) {
  const parts: string[] = [];
  let current = '';
  for (const letter of line) {
    if (Buffer.byteLength(current + letter) > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = '';
    }
    current += letter;
  }
  return [...parts, current].map((part, index) => (index ? ' ' + part : part));
}

// A weekly event starting on the first collection day after the published week.
export function weeklyCalendar(week: string, siteUrl: string, cron = collectionCron()) {
  const first = new Date(week + 'T00:00:00Z');
  do first.setUTCDate(first.getUTCDate() + 1);
  while (first.getUTCDay() !== cron.day);
  first.setUTCHours(cron.hour, cron.minute);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//nearby-plan-b//weekly//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:weekly-ai-record@nearby-plan-b',
    'DTSTAMP:' + stamp(new Date(week + 'T00:00:00Z')),
    'DTSTART:' + stamp(first),
    'DURATION:PT15M',
    'RRULE:FREQ=WEEKLY;BYDAY=' + weekdays[cron.day],
    'SUMMARY:' + text('여기 옆, 플랜B 새 주 AI 기록'),
    'DESCRIPTION:' +
      text('GenRank 새 주 자료를 받는 날이에요. 검토가 끝나면 홈에서 지난번 출발지와 저장한 카페의 달라진 점을 볼 수 있어요.'),
    'URL:' + siteUrl,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.flatMap(fold).join('\r\n') + '\r\n';
}
