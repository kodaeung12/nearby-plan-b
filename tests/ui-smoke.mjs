import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const input = process.argv[2];
if (!input) {
  console.error('사용법: node tests/ui-smoke.mjs <사이트 URL>');
  process.exit(1);
}

const base = new URL(input);
base.pathname = base.pathname.replace(/\/?$/, '/');
base.search = '';
base.hash = '';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
);

async function assertNoOverflow(page, label) {
  const dimensions = await page.evaluate(() => ({
    visible: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  assert.ok(
    dimensions.content <= dimensions.visible + 1,
    `${label}의 가로 넘침: 표시 ${dimensions.visible}px, 콘텐츠 ${dimensions.content}px`,
  );
}

function internalUrl(text, relativePrefix) {
  const prefix = new URL(relativePrefix, base);
  const link = text.split(/\s+/).find((word) => word.startsWith(prefix.href));
  assert.ok(link, `공유 문구에 ${prefix.href} 아래 페이지의 URL이 있어야 합니다.`);
  return new URL(link);
}

async function checkStatus(page, url) {
  const response = await page.goto(url.href);
  assert.ok(response?.ok(), `${url.href} 응답 상태: ${response?.status()}`);
}

async function run(viewport, mobile) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const choices = page.getByRole('region', { name: '대안 카페' });
  const cards = choices.getByRole('article');
  const titleIn = (card) => card.getByRole('heading', { level: 3 });
  const dialog = page.getByRole('dialog');

  async function closeDialog() {
    await dialog.getByRole('button', { name: '닫기', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
  }

  const selectMap = async () => {
    if (mobile) await page.getByRole('button', { name: '지도 보기', exact: true }).click();
  };
  const selectCards = async () => {
    if (mobile) await page.getByRole('button', { name: '카페 목록', exact: true }).click();
  };

  try {
    await checkStatus(page, base);
    await page.getByRole('heading', { level: 1, name: /자리가 없다면/ }).waitFor();
    await cards.nth(1).waitFor();
    assert.equal(await cards.count(), 2);
    await assertNoOverflow(page, '홈');

    await page.getByRole('button', { name: /출발지 변경, 현재 대림창고/ }).click();
    const onion = new URL('seongsu/onion/', base);
    await page.getByRole('link', { name: /어니언 성수/ }).click();
    await page.waitForURL(onion.href);
    await page.getByRole('button', { name: /출발지 변경, 현재 어니언 성수/ }).waitFor();
    const originalNames = await cards.getByRole('heading', { level: 3 }).allTextContents();

    await choices.getByRole('button', { name: '다른 조합 보기' }).click();
    await page.waitForURL((url) => url.pathname === onion.pathname && url.searchParams.has('pair'));
    const changedNames = await cards.getByRole('heading', { level: 3 }).allTextContents();
    assert.equal(changedNames.length, 2);
    assert.notDeepEqual(changedNames, originalNames, '다른 조합을 누르면 후보가 달라져야 합니다.');

    await choices.getByRole('button', { name: '여기도 만석' }).click();
    await page.waitForURL((url) => url.searchParams.get('step') === '1');
    await page.getByRole('heading', { level: 1, name: /만석인가요/ }).waitFor();
    assert.equal(await cards.count(), 1);
    assert.equal(await titleIn(cards.first()).textContent(), changedNames[1]);

    await choices.getByRole('button', { name: '여기도 만석' }).click();
    await page.waitForURL((url) => url.searchParams.get('step') === '2');
    await choices.getByRole('link', { name: '주변 카페 검색' }).waitFor();
    assert.equal(await cards.count(), 0);
    await choices.getByRole('button', { name: '이전으로' }).click();
    await page.waitForURL((url) => url.searchParams.get('step') === '1');
    await titleIn(cards.first()).waitFor();

    await selectMap();
    const route = page.getByRole('region', { name: '카페 동선', exact: true });
    const map = route.getByRole('region', { name: '성수 카페 위치 지도' });
    await map.getByRole('button', { name: '지도 확대', exact: true }).click();
    await map.getByRole('button', { name: '지도 원래대로', exact: true }).click();
    await map.getByRole('button', { name: '지도 크게 보기', exact: true }).click();
    await dialog.getByRole('region', { name: '성수 카페 위치 지도' }).waitFor();
    await closeDialog();
    await assertNoOverflow(page, '지도');

    await route.getByRole('button', { name: '동선 공유', exact: true }).click();
    const routeText = await dialog.getByRole('textbox', { name: '공유할 내용' }).inputValue();
    const sharedRoute = internalUrl(routeText, 'seongsu/onion/');
    assert.equal(sharedRoute.href, page.url());
    assert.equal(sharedRoute.searchParams.get('step'), '1');
    await closeDialog();

    await checkStatus(page, sharedRoute);
    await page.getByRole('heading', { level: 1, name: /만석인가요/ }).waitFor();
    assert.equal(await cards.count(), 1);
    assert.equal(await titleIn(cards.first()).textContent(), changedNames[1]);
    await choices.getByRole('button', { name: '이전으로' }).click();
    await page.waitForURL((url) => !url.searchParams.has('step'));
    await cards.nth(1).waitFor();
    assert.deepEqual(await cards.getByRole('heading', { level: 3 }).allTextContents(), changedNames);

    await selectCards();
    const first = cards.first();
    await first.getByRole('button', { name: / 저장$/ }).click();
    await first.getByRole('button', { name: / 저장 취소$/, pressed: true }).waitFor();
    await page.reload();
    await first.getByRole('button', { name: / 저장 취소$/, pressed: true }).waitFor();
    await page.getByRole('button', { name: /^저장한 카페/ }).click();
    await dialog
      .getByRole('button', { name: new RegExp('^' + changedNames[0]) })
      .first()
      .waitFor();
    await dialog.getByRole('button', { name: / 저장 취소$/, pressed: true }).click();
    await dialog.getByRole('heading', { name: '아직 저장한 카페가 없어요' }).waitFor();
    await closeDialog();

    await first.getByRole('button', { name: '여기서 만나자', exact: true }).click();
    const meetingText = await dialog.getByRole('textbox', { name: '공유할 내용' }).inputValue();
    const meeting = internalUrl(meetingText, 'meet/');
    assert.ok(
      meeting.pathname.slice(base.pathname.length).split('/')[1],
      '약속 장소 경로에 장소 식별자가 필요합니다.',
    );
    assert.match(meetingText, /서울 성동구/);
    await closeDialog();

    await checkStatus(page, meeting);
    await page.getByRole('heading', { level: 1, name: changedNames[0], exact: true }).waitFor();
    const meetingMap = page.getByRole('link', { name: '네이버 지도 열기' });
    const href = await meetingMap.getAttribute('href');
    assert.equal(new URL(href).hostname, 'map.naver.com');
    await page.getByRole('button', { name: '다시 공유', exact: true }).click();
    const repeated = await dialog.getByRole('textbox', { name: '공유할 내용' }).inputValue();
    assert.equal(internalUrl(repeated, 'meet/').href, meeting.href);
    await closeDialog();
    await assertNoOverflow(page, '약속 장소');
    assert.deepEqual(errors, [], '페이지 실행 오류가 발생했습니다.');
    console.log(`통과 ${mobile ? '모바일' : '데스크톱'} ${viewport.width}×${viewport.height}`);
  } catch (error) {
    console.error(`실패 ${viewport.width}×${viewport.height} ${page.url()}`);
    if (errors.length) console.error('페이지 실행 오류', errors);
    throw error;
  } finally {
    await context.close();
  }
}

try {
  await run({ width: 1440, height: 900 }, false);
  await run({ width: 360, height: 800 }, true);
} finally {
  await browser.close();
}
