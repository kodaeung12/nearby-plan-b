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

async function checkInlineGestures(page) {
  const surface = page.locator('.map .pan');
  await surface.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const rect = await surface.boundingBox();
  const x = Math.round(rect.x + rect.width / 4);
  const y = Math.round(rect.y + rect.height * 0.65);
  const pin = surface.locator('.pin0');
  const origin = await pin.getAttribute('style');
  const cdp = await page.context().newCDPSession(page);
  try {
    const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const spread = (dx) => [
      { x: x - dx, y, id: 1 },
      { x: x + dx, y, id: 2 },
    ];
    await touch('touchStart', spread(28));
    for (const dx of [33, 38, 43]) await touch('touchMove', spread(dx));
    await touch('touchEnd', []);
    await page.waitForFunction(
      (old) => document.querySelector('.map .pin0')?.getAttribute('style') !== old,
      origin,
    );
    assert.equal(
      await page.evaluate(() => window.scrollY),
      0,
      '두 손가락 확대 시 페이지가 움직였습니다.',
    );
    const zoomed = await pin.getAttribute('style');
    await touch('touchStart', [{ x, y, id: 1 }]);
    for (let shift = 15; shift <= 120; shift += 15) {
      await touch('touchMove', [{ x, y: y - shift, id: 1 }]);
    }
    await touch('touchEnd', []);
    await page.waitForFunction(() => window.scrollY > 25);
    assert.equal(
      await pin.getAttribute('style'),
      zoomed,
      '한 손가락으로 스크롤할 때 지도가 움직였습니다.',
    );
  } finally {
    await cdp.detach();
  }
}

async function run(viewport, mobile) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  // Interaction tests are independent of external tile servers.
  await context.route('https://tile.openstreetmap.org/**', (r) =>
    r.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
    }),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(30000);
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
    const home = page.getByRole('heading', { level: 1, name: /만석이라면/ });
    await home.waitFor();
    assert.equal(await cards.count(), 0, '첫 화면에서는 출발지를 대신 고르지 않습니다.');
    await assertNoOverflow(page, '첫 카페 검색');
    const input = page.locator('.homeFinder input');
    await input.fill('부산 비비비당');
    await page.locator('.suggestions .hitList a', { hasText: '비비비당' }).first().click();
    await page.getByRole('button', { name: /출발지 변경, 현재 비비비당/ }).waitFor();
    await cards.nth(1).waitFor();
    await page.goBack();
    await home.waitFor();

    await page.locator('.areaJumps').getByRole('button', { name: '홍대' }).click();
    await dialog.locator('input').fill('아지트');
    await dialog.locator('.hitList a', { hasText: '와우산로19길 18' }).first().waitFor();
    await dialog.locator('.hitList a', { hasText: '잔다리로 99' }).first().waitFor();
    assert.equal(page.url(), base.href);
    await closeDialog();

    // Fake location in this browser context only. No real GPS or OS permission prompt.
    await page.evaluate(() => {
      window.locationRequests = 0;
      Object.defineProperty(navigator, 'geolocation', {
        value: {
          getCurrentPosition(success, failure) {
            window.locationRequests++;
            if (window.locationRequests === 1) failure({ code: 1 });
            else success({ coords: { latitude: 37.5417, longitude: 127.0564 } });
          },
        },
      });
    });
    await page.getByRole('button', { name: '내 주변 카페 찾기' }).click();
    await dialog.getByRole('alert').waitFor();
    await dialog.getByRole('button', { name: '이름이나 지역으로 찾기' }).click();
    await dialog.getByRole('button', { name: '이전 화면' }).click();
    await dialog.getByRole('alert').waitFor();
    assert.equal(await page.evaluate(() => window.locationRequests), 1);
    await dialog.getByRole('button', { name: '다시 시도' }).click();
    const nearest = dialog.locator('.hitList a');
    await nearest.nth(9).waitFor();
    assert.match(await nearest.first().innerText(), /대림창고/);
    await closeDialog();
    await page.getByRole('link', { name: '성수동 예시로 체험하기' }).click();
    await page.getByRole('heading', { level: 1, name: /자리가 없다면/ }).waitFor();
    await cards.nth(1).waitFor();
    assert.equal(await cards.count(), 2);
    await assertNoOverflow(page, '홈');
    if (!mobile) {
      await page.setViewportSize({ width: 1024, height: 740 });
      await page.waitForFunction(
        () => Number(document.querySelector('.mapLines')?.getAttribute('width')) < 480,
      );
      await page.locator('.route .pin0').waitFor();
      assert.equal(
        await page.locator('.route .pin').count(),
        3,
        '좁은 데스크톱에서도 출발지와 두 후보가 보여야 합니다.',
      );
      await page.setViewportSize(viewport);
    }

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
    await choices.getByRole('button', { name: '처음부터 다시 보기' }).click();
    await cards.nth(1).waitFor();
    assert.deepEqual(await cards.getByRole('heading', { level: 3 }).allTextContents(), changedNames);
    await choices.getByRole('button', { name: '여기도 만석' }).click();
    await page.waitForURL((url) => url.searchParams.get('step') === '1');
    await titleIn(cards.first()).waitFor();

    await selectMap();
    const route = page.getByRole('region', { name: '카페 동선', exact: true });
    const map = route.getByRole('region', { name: '카페 위치 지도' });
    const marker = map.locator('.pin0');
    await marker.waitFor();
    const before = await marker.getAttribute('style');
    await map.hover();
    await page.mouse.wheel(0, -90);
    await page.waitForFunction(
      (old) => document.querySelector('.map .pin0')?.getAttribute('style') !== old,
      before,
    );
    const resetMap = map.getByRole('button', { name: '지도 원래대로', exact: true });
    await resetMap.click();
    const plus = map.getByRole('button', { name: '지도 확대', exact: true });
    const minus = map.getByRole('button', { name: '지도 축소', exact: true });
    if (mobile) {
      const length = () =>
        map
          .locator('.mapLines line')
          .first()
          .evaluate((line) => line.getTotalLength());
      const initial = await length();
      await plus.tap();
      assert.ok((await length()) > initial, '모바일 확대 버튼');
      await minus.tap();
      assert.ok(Math.abs((await length()) - initial) < 1, '모바일 축소 버튼');
    } else {
      assert.equal(await plus.isVisible(), false);
      assert.equal(await minus.isVisible(), false);
    }
    await map.getByRole('button', { name: '지도 크게 보기', exact: true }).click();
    await dialog.getByRole('region', { name: '카페 위치 지도' }).waitFor();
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
    if (mobile) await checkInlineGestures(page);
    await page.getByRole('button', { name: '다시 공유', exact: true }).click();
    const repeated = await dialog.getByRole('textbox', { name: '공유할 내용' }).inputValue();
    assert.equal(internalUrl(repeated, 'meet/').href, meeting.href);
    await closeDialog();
    await assertNoOverflow(page, '약속 장소');
    assert.doesNotMatch(await page.locator('.mapCredit').innerText(), /직선거리/);
    await checkStatus(page, base);
    await page.locator('.areaJumps').getByRole('button', { name: '전국' }).click();
    await dialog.getByRole('button', { name: '부산 해운대구', exact: true }).click();
    await dialog
      .getByRole('link', { name: /비비비당/ })
      .first()
      .click();
    await page.waitForURL(new URL('area/26350/', base).href);
    await cards.nth(1).waitFor();
    await assertNoOverflow(page, '해운대');
    const selectedName = await titleIn(cards.nth(1)).innerText();
    await cards.nth(1).locator('h3 button').click();
    await page.locator('.inspect').waitFor();
    assert.equal(await page.locator('.inspectName strong').innerText(), selectedName);
    await resetMap.click();
    await page.locator('.route .pin1').click();
    await page.locator('.route .pin1.focused').waitFor();
    assert.equal(await page.locator('dialog').count(), 0);
    await selectCards();
    await first.locator('.actions .primary').click();
    const nextMeeting = internalUrl(await dialog.locator('textarea').inputValue(), 'meet/');
    assert.match(nextMeeting.searchParams.get('id'), /^26350-/);
    const expected = await titleIn(first).textContent();
    await checkStatus(page, nextMeeting);
    await page.getByRole('heading', { level: 1, name: expected, exact: true }).waitFor();
    await assertNoOverflow(page, '전국 약속 페이지');
    await checkStatus(page, new URL('area/11680/', base));
    await page.locator('.findBar').click();
    await page.locator('.searchField input').fill('강릉');
    await page.locator('.zones button', { hasText: '강릉시' }).click();
    await dialog.locator('.hitList a').first().click();
    await page.waitForURL(new URL('area/51150/', base).href);
    await page.reload();
    await page.locator('.regionSelect', { hasText: '강릉' }).waitFor();
    await page.goBack();
    await page.locator('.regionSelect', { hasText: '강남구' }).waitFor();
    await assertNoOverflow(page, '지역 변경 후 복원');
    const savedIds = ['haerye', nextMeeting.searchParams.get('id')];
    await page.evaluate(
      (ids) => localStorage.setItem('nearby-plan-b:bookmarks', JSON.stringify(ids)),
      savedIds,
    );
    // A failed regional request must not count an unavailable cafe or discard its bookmark.
    await page.route('**/korea/26350.json', (r) => r.abort(), { times: 1 });
    await checkStatus(page, base);
    const badge = page.locator('.bookmarks b');
    await badge.waitFor();
    assert.equal(await badge.innerText(), '1');
    await page.locator('.bookmarks').click();
    await dialog.locator('.savedItem').first().waitFor();
    assert.equal(await dialog.locator('.savedItem').count(), 1);
    await page.reload();
    await page.locator('.bookmarks b', { hasText: '2' }).waitFor();
    await page.locator('.bookmarks').click();
    await dialog.locator('.savedItem').nth(1).waitFor();
    assert.equal(await dialog.locator('.savedItem').count(), 2);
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
