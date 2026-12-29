import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

// The screens speak in one voice: short 해요체. This reads every Korean string and JSX text of the screens and of the
// prerendered titles and descriptions, and fails on a 합니다체 ending, a bare ~하세요 order or a heading with a full stop.
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(`${dir}/${entry.name}`) : /\.tsx?$/.test(entry.name) ? [`${dir}/${entry.name}`] : [],
  );
const sources = [...files('src'), 'scripts/page-meta.ts', 'scripts/prerender.tsx', 'scripts/links.tsx', 'scripts/together-build.tsx', 'scripts/calendar.ts'];

const formal = /(습니다|입니다|합니다|됩니다|십시오)/;
// "~해 주세요" asks and "~해 보세요" suggests. Any other ~세요 gives an order.
const order = /(?<![주보])세요/;

// Text that keeps its wording, each with the reason.
const kept = new Map([
  ['Vite에서 생성한 HTML에서 정적 페이지의 삽입 위치를 찾지 못했습니다.', '빌드가 멈출 때 터미널에만 나온다'],
  ['Vite에서 생성한 HTML에서 스크립트를 뺀 정적 페이지를 만들지 못했습니다.', '빌드가 멈출 때 터미널에만 나온다'],
  ['개, 사이트맵, robots.txt, 달력 파일, 404 페이지를 생성했습니다.', '빌드가 끝날 때 터미널에만 나온다'],
  ['워크플로에서 주간 수집 시각을 찾지 못했습니다.', '빌드가 멈출 때 터미널에만 나온다'],
  ['사이트맵 날짜 형식을 확인하세요.', '빌드가 멈출 때 터미널에만 나온다'],
]);

type Found = { where: string; text: string; heading: boolean };
function strings(file: string): Found[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const found: Found[] = [];
  const visit = (node: ts.Node) => {
    const text =
      ts.isJsxText(node) || ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)
        ? node.text.replace(/\s+/g, ' ').trim()
        : '';
    if (/[가-힣]/.test(text)) {
      // The element a text belongs to, through the fragments and conditions a heading is put together from.
      let host: ts.Node = node.parent;
      while (host && !ts.isJsxElement(host) && !ts.isJsxAttribute(host) && !ts.isCallExpression(host)) host = host.parent;
      const tag = ts.isJsxText(node) && host && ts.isJsxElement(host) ? host.openingElement.tagName.getText() : '';
      found.push({
        where: `${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`,
        text,
        heading: /^h[1-4]$/.test(tag),
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

test('화면 문구는 해요체로 쓰고 합니다체와 ~하세요를 섞지 않는다', () => {
  const all = sources.flatMap(strings);
  assert.ok(all.length > 700, '읽은 문구 수: ' + all.length);
  const mixed = all.filter(({ text }) => !kept.has(text) && (formal.test(text) || order.test(text)));
  assert.deepEqual(mixed.map(({ where, text }) => `${where} ${text}`), []);
  for (const text of kept.keys()) assert.ok(all.some((found) => found.text === text), '예외 목록에만 남은 문구: ' + text);
});

test('제목은 마침표로 끝내지 않는다', () => {
  const closed = sources.flatMap(strings).filter(({ heading, text }) => heading && /[.。]$/.test(text));
  assert.deepEqual(closed.map(({ where, text }) => `${where} ${text}`), []);
});
