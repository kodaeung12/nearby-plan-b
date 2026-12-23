import fs from 'node:fs';
import { build } from 'esbuild';
import { renderToString } from 'react-dom/server';
import { Together } from '../src/together/Together';
const js = (
  await build({
    entryPoints: ['src/together/client.tsx'],
    bundle: true,
    write: false,
    minify: true,
    platform: 'browser',
    target: 'es2020',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
).outputFiles[0].text;
const read = (p: string) => fs.readFileSync(p, 'utf8');
const b64 = (p: string) => fs.readFileSync(p).toString('base64');

const data = renderToString(<Together />);
const css = read('src/together/together.css')
  .replace('LATTE_IMAGE', 'data:image/webp;base64,' + b64('public/menu.webp'))
  .replace(
    'FONT_URL',
    'data:font/woff2;base64,' +
      b64(
        (fs.existsSync('node_modules/pretendard') ? '' : '../../') +
          'node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2',
      ),
  );
const title = 'Plan B. 성수 커피 산책 · 여기 옆, 플랜B';
const desc =
  '성수동에서 친구와 만날 다음 카페를 고르세요. GenRank.com 4주 기록을 바탕으로 내 거리 한도 안에서 가장 먼 사람과 일행 전체의 이동거리를 비교합니다.';
const html =
  '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' +
  title +
  '</title><meta name="description" content="' +
  desc +
  '"><meta property="og:title" content="' +
  title +
  '"><meta property="og:description" content="' +
  desc +
  '"><meta name="theme-color" content="#faf6ee"><style>' +
  css +
  '</style></head><body><div id="app">' +
  data +
  '</div><script>' +
  js.replaceAll('</script', '<\\/script') +
  '</script><!--\n' +
  read('public/third-party.txt').replaceAll('--', '—') +
  '\nOpenStreetMap contributors, ODbL 1.0. https://www.openstreetmap.org/copyright · https://github.com/kodaeung12/nearby-plan-b/blob/main/data/streets.json\n--></body></html>';
fs.mkdirSync('public/together', { recursive: true });
fs.writeFileSync('public/together/index.html', html);
