import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('README의 안내 문구 표가 가리키는 줄에 그 문구가 있다', () => {
  const readme = readFileSync('README.md', 'utf8');
  const section = readme.split('## 오류와 빈 결과 안내')[1]?.split('\n## ')[0] ?? '';
  const rows = [...section.matchAll(/^\| (.+?) \| (.+?) \| \[(.+?):(\d+)\]\((.+?)#L(\d+)\) \|$/gm)];
  assert.ok(rows.length >= 15, '표의 줄 수: ' + rows.length);
  for (const [, when, shown, file, line, target, anchor] of rows) {
    assert.equal(file, target, when);
    assert.equal(line, anchor, when);
    // A phrase with a value in the middle is checked up to the ellipsis that stands for the value.
    const fixed = shown.split('…')[0].trim();
    assert.ok(fixed.length >= 6, when);
    const source = readFileSync(file, 'utf8').split('\n')[Number(line) - 1] ?? '';
    assert.ok(source.includes(fixed), `${file}:${line}에 "${fixed}"가 없습니다. 지금 그 줄: ${source.trim()}`);
  }
});
