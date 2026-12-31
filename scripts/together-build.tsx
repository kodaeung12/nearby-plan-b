import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';
import { renderToString } from 'react-dom/server';
import { Together } from '../src/together/Together';
import { base, brand, escapeMarkup, metadata, publishedSite, site, togetherPage } from './page-meta';

const require = createRequire(import.meta.url);
const font = require.resolve('pretendard/dist/web/variable/woff2/PretendardVariable.woff2');
// The hosted page loads the same per-range pieces as the main site instead of the whole 2 MB file.
const subsetCss = require.resolve('pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css');
const subsetFonts = join(dirname(subsetCss), 'woff2-dynamic-subset');
const fontFace = /@font-face \{[^}]*FONT_URL[^}]*\}/;

async function subsetFaces() {
  const faces = (await readFile(subsetCss, 'utf8'))
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replaceAll("'Pretendard Variable'", 'P')
    .replaceAll('./woff2-dynamic-subset/', 'fonts/')
    .replace(/\s+/g, ' ')
    .trim();
  if (!faces.includes('fonts/PretendardVariable.subset.0.woff2')) throw Error('Pretendard subset CSS changed.');
  return faces;
}

export async function writeTogether(directory: string, mode: 'standalone' | 'hosted') {
  const hosted = mode === 'hosted';
  const siteUrl = hosted ? site : publishedSite;
  const [{ outputFiles }, stylesheet, license] = await Promise.all([
    build({
      entryPoints: ['src/together/client.tsx'],
      bundle: true,
      write: false,
      minify: true,
      platform: 'browser',
      target: 'es2020',
      jsx: 'automatic',
      define: {
        'process.env.NODE_ENV': '"production"',
        __TOGETHER_SITE_URL__: JSON.stringify(siteUrl.href),
      },
    }),
    readFile('src/together/together.css', 'utf8'),
    readFile('public/third-party.txt', 'utf8'),
  ]);
  const js = outputFiles[0].text;
  if (!fontFace.test(stylesheet)) throw Error('together.css has no FONT_URL rule.');
  const css = hosted
    ? stylesheet.replace(fontFace, await subsetFaces())
    : stylesheet.replace('FONT_URL', 'data:font/woff2;base64,' + (await readFile(font)).toString('base64'));
  const assets = escapeMarkup(base + togetherPage.path);
  const icon = hosted
    ? escapeMarkup(base + 'mark.svg')
    : 'data:image/svg+xml;base64,' + (await readFile('public/mark.svg')).toString('base64');
  const boardCss = css.replace('MARK_URL', icon);
  // Only what the page itself states: the site and this page under it.
  const trail = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: brand, item: siteUrl.href },
      {
        '@type': 'ListItem',
        position: 2,
        name: togetherPage.title.replace(' | ' + brand, ''),
        item: new URL(togetherPage.path, siteUrl).href,
      },
    ],
  };
  const styles = hosted ? `<link rel="stylesheet" href="${assets}board.css" />` : `<style>${boardCss}</style>`;
  const script = hosted ? `<script defer src="${assets}board.js"></script>` : `<script>${js.replaceAll('</script', '<\\/script')}</script>`;
  const html = `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    ${metadata(togetherPage, trail, siteUrl)}
    <meta name="theme-color" content="#faf6ee" />
    <link rel="icon" type="image/svg+xml" href="${icon}" />
    ${styles}
  </head>
  <body>
    <div id="app">${renderToString(<Together siteUrl={siteUrl.href} />)}</div>
    ${script}
    <!--
${license.replaceAll('--', '—')}
OpenStreetMap contributors, ODbL 1.0. https://www.openstreetmap.org/copyright · https://github.com/kodaeung12/nearby-plan-b/blob/main/data/streets.json
    -->
  </body>
</html>`;

  await mkdir(directory, { recursive: true });
  if (hosted) {
    await Promise.all([
      writeFile(join(directory, 'board.css'), boardCss),
      writeFile(join(directory, 'board.js'), js),
      cp(subsetFonts, join(directory, 'fonts'), { recursive: true }),
    ]);
  }
  await writeFile(join(directory, 'index.html'), html);
}
