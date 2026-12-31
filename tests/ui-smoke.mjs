import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
    await input.fill('홍대');
    await page.locator('.suggestions .hitList a').first().waitFor();
    await page.goBack();
    await page.locator('.suggestions').waitFor({ state: 'hidden' });
    assert.equal(page.url(), base.href, '자동완성 목록에서 뒤로 가면 홈에 머물러야 합니다.');
    await home.waitFor();
    await input.fill('부산 비비비당');
    await page.locator('.suggestions .hitList a', { hasText: '비비비당' }).first().click();
    await page.getByRole('button', { name: /출발지 바꾸기, 지금 비비비당/ }).waitFor();
    await cards.nth(1).waitFor();
    await page.goBack();
    await home.waitFor();
    assert.equal(await input.inputValue(), '부산 비비비당');
    await page.locator('.suggestions .hitList a', { hasText: '비비비당' }).first().waitFor();

    await input.fill('업소명없음');
    await page.locator('.suggestions .note', { hasText: '검색 결과가 없어요' }).waitFor();
    await input.fill('성수 투썸플레이스');
    await page.locator('.suggestions .hitList a', { hasText: '투썸플레이스' }).first().waitFor();
    const seongsu = await page.locator('.suggestions .hitList a small').allTextContents();
    assert.ok(
      seongsu.length > 0 && seongsu.every((label) => label.includes('성수동')),
      '성수 검색에 다른 동네가 섞였습니다.',
    );
    await input.fill('홍대 아지트');
    const linkIds = (links) =>
      links.evaluateAll((nodes) => nodes.map((a) => a.getAttribute('href')).sort());
    const hongdaeLinks = page.locator('.suggestions .hitList a');
    await hongdaeLinks.filter({ hasText: '잔다리로 99' }).waitFor();
    const nationalResult = await linkIds(hongdaeLinks);
    assert.equal(nationalResult.length, 3);
    await page.getByRole('button', { name: '검색어 지우기' }).click();
    await page.locator('.areaJumps').getByRole('button', { name: '홍대' }).click();
    await dialog.locator('input').fill('아지트');
    await dialog.locator('.hitList a', { hasText: '와우산로19길 18' }).first().waitFor();
    await dialog.locator('.hitList a', { hasText: '잔다리로 99' }).first().waitFor();
    assert.equal(page.url(), base.href);
    assert.deepEqual(await linkIds(dialog.locator('.hitList a')), nationalResult);
    await dialog.locator('.hitList a', { hasText: '잔다리로 99' }).click();
    await page.getByRole('button', { name: /출발지 바꾸기, 지금 아지트/ }).waitFor();
    await page.goBack();
    await dialog.locator('.hitList a', { hasText: '잔다리로 99' }).waitFor();
    assert.equal(await dialog.locator('input').inputValue(), '아지트');
    await page.goBack();
    await dialog.waitFor({ state: 'hidden' });
    await home.waitFor();
    assert.equal(page.url(), base.href);
    assert.equal(await input.inputValue(), '', '목록에서 돌아올 때 지운 검색어가 다시 나타났습니다.');

    const suggestions = page.locator('.homeFinder .suggestions');
    const clearSearch = page.getByRole('button', { name: '검색어 지우기' });
    const areaJumps = page.locator('.areaJumps');
    await input.fill('성남 스타벅스');
    const starbucks = suggestions.locator('.hitList a', { hasText: '스타벅스' });
    await starbucks.filter({ hasText: '분당구' }).first().waitFor();
    const moreStarbucks = suggestions.getByRole('button', { name: '더 보기', exact: true });
    while (await moreStarbucks.isVisible()) {
      const displayed = await starbucks.count();
      await moreStarbucks.click();
      await starbucks.nth(displayed).waitFor();
    }
    await suggestions.locator('.hitList a[aria-disabled="true"]').first().waitFor({ state: 'hidden' });
    for (const address of await suggestions.locator('.hitList a small').allTextContents()) {
      assert.match(address, /성남시/, `성남 스타벅스 검색에 다른 지역이 섞였습니다. ${address}`);
    }

    await clearSearch.click();
    await input.fill('서울시 강남구');
    const gangnamDistrict = suggestions.locator('.zones').getByRole('button', {
      name: '서울 강남구',
      exact: true,
    });
    await gangnamDistrict.waitFor();
    await clearSearch.click();
    await suggestions.waitFor({ state: 'hidden' });
    await input.fill('서울특별시 강남구');
    await gangnamDistrict.waitFor();
    await input.press('Enter');
    await dialog.locator('.hitList a').first().waitFor();
    assert.match(await dialog.locator('input').getAttribute('placeholder'), /서울 강남구/);
    await closeDialog();
    await clearSearch.click();

    await areaJumps.getByRole('button', { name: '부산', exact: true }).click();
    await dialog.locator('.zones').getByRole('button', { name: '부산 북구', exact: true }).click();
    await dialog.locator('input').fill('강남');
    await dialog
      .locator('.hitList a', { hasText: /^강남/ })
      .filter({ hasText: '부산 북구 팽나무로 1' })
      .waitFor();
    await closeDialog();
    await home.waitFor();

    await input.fill('강원 춘천시 온의동');
    const chuncheonLinks = suggestions.locator('.hitList a');
    const plusMinus = chuncheonLinks.filter({ hasText: /^플러스마이너스커피/ });
    const broadcast = plusMinus.filter({ hasText: '방송길 77' });
    await broadcast.waitFor();
    const moreChuncheon = suggestions.getByRole('button', { name: '더 보기', exact: true });
    const chuncheonFirstPage = await chuncheonLinks.count();
    await moreChuncheon.click();
    await chuncheonLinks.nth(chuncheonFirstPage).waitFor();
    const chumhon = plusMinus.filter({ hasText: '충혼길24번길 18' });
    await chumhon.waitFor();
    const broadcastHref = await broadcast.getAttribute('href');
    const chumhonHref = await chumhon.getAttribute('href');
    assert.ok(
      broadcastHref && chumhonHref && broadcastHref !== chumhonHref,
      '플러스마이너스커피 두 지점은 서로 다른 링크로 표시되어야 합니다.',
    );

    await clearSearch.click();
    await input.fill('강남');
    await gangnamDistrict.waitFor();
    await input.press('Escape');
    await suggestions.waitFor({ state: 'hidden' });
    await areaJumps.getByRole('button', { name: '성수', exact: true }).click();
    await closeDialog();
    await home.waitFor();
    assert.equal(page.url(), base.href);
    await suggestions.waitFor({ state: 'hidden' });
    assert.equal(await input.inputValue(), '강남');
    await clearSearch.click();

    await areaJumps.getByRole('button', { name: '전국', exact: true }).click();
    const gyeonggi = dialog.locator('.cities').getByRole('button', { name: '경기', exact: true });
    await gyeonggi.click();
    const lastDistrict = dialog
      .locator('.zones')
      .getByRole('button', { name: /^경기 / })
      .last();
    await lastDistrict.scrollIntoViewIfNeeded();
    const districtScroll = await dialog.evaluate((element) => element.scrollTop);
    assert.ok(districtScroll > 0, '경기 지역 목록이 마지막 항목까지 스크롤되어야 합니다.');
    await lastDistrict.click();
    await dialog.getByRole('button', { name: '이전 화면', exact: true }).click();
    await dialog
      .locator('.cities')
      .getByRole('button', { name: '경기', exact: true, pressed: true })
      .waitFor();
    await page.waitForFunction((expected) => {
      const list = document.querySelector('dialog[open]');
      return list && Math.abs(list.scrollTop - expected) <= 2;
    }, districtScroll);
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
    let districtRequests = 0;
    await page.route('**/korea/11215.json', (r) =>
      ++districtRequests === 1 ? r.abort() : r.continue(),
    );
    await dialog.getByRole('button', { name: '다시 시도하기' }).click();
    const nearest = dialog.locator('.hitList a');
    await nearest.nth(9).waitFor();
    assert.match(await nearest.first().innerText(), /대림창고/);
    const warning = dialog.locator('.nearWarning');
    await warning.waitFor();
    assert.match(await warning.innerText(), /1개 지역/);
    await nearest.first().click();
    await cards.nth(1).waitFor();
    await page.goBack();
    await nearest.nth(9).waitFor();
    await warning.waitFor();
    assert.doesNotMatch(await page.evaluate(() => JSON.stringify(history.state)), /37\.5417|127\.0564/);
    assert.equal(await page.evaluate(() => window.locationRequests), 2);
    await warning.getByRole('button', { name: '실패한 지역만 다시 불러오기' }).click();
    await warning.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => !document.querySelector('.aroundMe [role="status"]'));
    assert.equal(districtRequests, 2);
    assert.equal(
      await page.evaluate(() => window.locationRequests),
      2,
      '부분 실패 복구 중 위치를 다시 요청했습니다.',
    );
    assert.equal(await nearest.count(), 10);
    await page.unroute('**/korea/11215.json');
    await nearest.first().click();
    await cards.nth(1).waitFor();
    await page.goBack();
    await nearest.nth(9).waitFor();
    assert.equal(await warning.count(), 0);
    await page.goForward();
    await cards.nth(1).waitFor();
    await page.goBack();
    await nearest.nth(9).waitFor();
    assert.equal(await warning.count(), 0);
    assert.equal(await page.evaluate(() => window.locationRequests), 2);
    await closeDialog();
    await page.getByRole('link', { name: '성수동 예시로 체험하기' }).click();
    await page.getByRole('heading', { level: 1, name: /자리가 없다면/ }).waitFor();
    await cards.nth(1).waitFor();
    assert.equal(await cards.count(), 2);
    await assertNoOverflow(page, '홈');
    const exampleUrl = page.url();
    const exampleNames = await cards.locator('h3').allTextContents();
    async function backFromExampleDialog(fromMap = false) {
      await page.goBack();
      await dialog.waitFor({ state: 'hidden' });
      await page.waitForURL(exampleUrl);
      if (mobile && fromMap) {
        await page.getByRole('button', { name: '지도 보기', exact: true, pressed: true }).waitFor();
      }
      await selectCards();
      await cards.nth(1).waitFor();
      assert.deepEqual(await cards.locator('h3').allTextContents(), exampleNames);
    }

    await selectMap();
    await page.getByRole('button', { name: '지도 크게 보기', exact: true }).click();
    await dialog.getByRole('region', { name: '카페 위치 지도' }).waitFor();
    await backFromExampleDialog(true);
    await cards.first().getByRole('button', { name: '여기서 만나자', exact: true }).click();
    await dialog.getByRole('textbox', { name: '공유할 내용' }).waitFor();
    await backFromExampleDialog();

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

    await page.getByRole('button', { name: /출발지 바꾸기, 지금 대림창고/ }).click();
    const onion = new URL('seongsu/onion/', base);
    await page.getByRole('link', { name: /어니언 성수/ }).click();
    await page.waitForURL(onion.href);
    await page.getByRole('button', { name: /출발지 바꾸기, 지금 어니언 성수/ }).waitFor();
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

    await route.getByRole('button', { name: '동선 공유하기', exact: true }).click();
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
    await page.getByRole('button', { name: '다시 공유하기', exact: true }).click();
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
    // A slow district fetch used to drop the first click on the prerendered search button.
    const slowDistrict = '**/korea/11680.json';
    await page.route(slowDistrict, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1400));
      await route.continue();
    });
    await checkStatus(page, new URL('area/11680/', base));
    await page.locator('.findBar').click();
    await page.locator('.searchField input').fill('강릉');
    await page.unroute(slowDistrict);
    await page.locator('.zones button', { hasText: '강릉시' }).click();
    await dialog.locator('.hitList a').first().click();
    await page.waitForURL(new URL('area/51150/', base).href);
    await page.reload();
    await page.locator('.regionSelect', { hasText: '강릉' }).waitFor();
    await page.goBack();
    await page.locator('.regionSelect', { hasText: '강남구' }).waitFor();
    await assertNoOverflow(page, '지역 변경 후 복원');
    await dialog.locator('.hitList a').first().waitFor();
    await dialog.getByRole('button', { name: '이전 화면' }).click();
    await dialog.locator('.zones button', { hasText: '강릉시' }).waitFor();
    assert.equal(await dialog.locator('input').inputValue(), '강릉');
    await closeDialog();

    await checkStatus(page, new URL('area/51150/?from=51150-0c9b98c573', base));
    await page.getByRole('button', { name: /출발지 바꾸기, 지금 세이렌의별다방/ }).waitFor();
    assert.deepEqual(await cards.locator('h3').allTextContents(), ['쎄라비', '카페프랑']);
    assert.match(await cards.nth(1).locator('.meta').innerText(), /240m/);
    await checkStatus(page, new URL('area/51130/?from=51130-9e15e92aa5', base));
    await page.getByRole('button', { name: /출발지 바꾸기, 지금 티키타카/ }).waitFor();
    assert.equal(await cards.count(), 2);
    assert.doesNotMatch(await choices.innerText(), /업소명없음/);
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
    // Reloading while a sheet is open restores that same sheet.
    await dialog.getByRole('heading', { name: '저장한 카페', exact: true }).waitFor();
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

async function checkLoadFailure(viewport, mobile) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  try {
    await page.goto(base.href);
    let blocked = true;
    await context.route('**/korea/*.json', (r) => (blocked ? r.abort() : r.continue()));
    const field = page.getByRole('textbox', { name: '지역 또는 카페 이름 검색' });
    const failure = page.locator('.finder').getByRole('alert');
    const retry = page.getByRole('button', { name: '카페 정보를 다시 불러오기' });

    // The national index fails on the first keystroke.
    await field.fill('스타벅스');
    await failure.waitFor();
    assert.match(await failure.innerText(), /불러오지 못했어요/);
    await assertNoOverflow(page, '검색 색인 실패 안내');
    blocked = false;
    await retry.click();
    await page.locator('.hitList a').first().waitFor();
    assert.equal(await failure.count(), 0, '다시 불러온 뒤에는 실패 안내가 사라져야 합니다.');

    // A district list fails inside the dialog.
    blocked = true;
    await field.fill('');
    await page.locator('.areaJumps').getByRole('button', { name: '강남' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('alert').waitFor();
    assert.match(await dialog.getByRole('alert').innerText(), /불러오지 못했어요/);
    blocked = false;
    await dialog.getByRole('button', { name: '카페 정보를 다시 불러오기' }).click();
    await dialog.locator('.hitList a').first().waitFor();
    assert.equal(await dialog.getByRole('alert').count(), 0);
    console.log(`통과 불러오기 실패 안내 ${viewport.width}×${viewport.height}`);
  } catch (error) {
    console.error(`실패 불러오기 실패 안내 ${viewport.width}×${viewport.height} ${page.url()}`);
    throw error;
  } finally {
    await context.close();
  }
}

async function checkDiscoveries(viewport, mobile) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto(base.href);
    // On a phone the search field comes before the illustration, and the three ways to look are listed once.
    const field = await page.locator('.homeFinder .searchField').boundingBox();
    const scene = await page.locator('.illustratedFork').boundingBox();
    assert.ok(field.y + field.height <= scene.y, '검색 칸이 삽화보다 위에 있어야 합니다.');
    // The opening scene is drawn from the Seongsu example's coordinates: the full cafe, and a cafe each with its distance.
    assert.equal(await page.locator('.illustratedFork img').count(), 0);
    assert.match(await page.locator('.forkTag').innerText(), /^대림창고가\s*만석이라면$/);
    const callouts = await page.locator('.forkCallout').allInnerTexts();
    assert.equal(callouts.length, 2);
    assert.match(callouts[0], /^나\s*\d+m\s*\S+/);
    assert.match(callouts[1], /^친구\s*\d+m\s*\S+/);
    const tags = await page.locator('.forkTag, .forkCallout').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()));
    for (const [i, a] of tags.entries())
      for (const b of tags.slice(i + 1))
        assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, '장면의 이름표가 서로 겹치면 안 됩니다.');
    // The district's other cafes and the streets come after the first paint.
    await page.locator('.forkScene.mapped').waitFor();
    await page.waitForFunction(() => (document.querySelector('.forkScene .rest')?.getAttribute('d') || '').length > 200);
    assert.match(await page.locator('.forkScene').innerText(), /© OpenStreetMap/);
    assert.match(await page.locator('.illustratedFork figcaption a.sourceStamp').getAttribute('href'), /genrank\.com\/ko-kr\/q\//);
    // The example route under it shows each cafe's place, and no generated picture or its notice is left.
    assert.equal(await page.locator('.exampleRoute .spotMap').count(), 3);
    assert.doesNotMatch(await page.locator('footer').innerText(), /AI로 만든 예시/);
    assert.deepEqual(errors, [], '홈 장면을 그린 뒤에도 오류가 없어야 합니다.');
    await assertNoOverflow(page, '홈 장면');
    assert.deepEqual(await page.locator('.ways a b').allInnerTexts(), ['차례로 가기', '둘이 나눠 찾기', '모임 장소 찾기']);
    assert.match(await page.locator('.ways a').nth(2).getAttribute('href'), /together\/$/);
    const finding = page.locator('.finding');
    // The first screen states the finding with its weeks and the GenRank question; the section below gives the count behind it.
    const spread = page.locator('.welcome .spread');
    assert.match(await spread.innerText(), /^AI \d+곳이 말한 성수 카페 \d+곳 중 \d+곳은 AI 한 곳만 말했어요\s*GenRank · \d\d\.\d\d–\d\d\.\d\d$/);
    assert.match(await spread.getByRole('link').getAttribute('href'), /genrank\.com\/ko-kr\/q\//);
    assert.match(await finding.getByRole('heading', { level: 2 }).innerText(), /^AI 하나의 답만 보면 적어도 \d+곳이 빠져요$/);
    assert.match(await finding.innerText(), /GenRank가 AI \d+곳의 답을 4주 동안 모은 기록이에요\. 가장 많이 말한 \S+의 답에도 성수 카페 \d+곳 중 \d+곳뿐이에요[^]*전국 출발지 [\d,]+곳 중 [\d,]+곳에서는[^]*지역을 고르면 그 출발지부터 보여요[^]*한 주 전 답에 없던 곳/);
    assert.match(await finding.locator('.sourceStamp').getAttribute('href'), /genrank\.com\/ko-kr\/q\//);
    const calendar = finding.getByRole('link', { name: '달력에 넣기' });
    const file = await page.request.get(new URL(await calendar.getAttribute('href'), page.url()).href);
    assert.ok(file.ok(), '달력 파일 응답 상태: ' + file.status());
    assert.match(await file.text(), /BEGIN:VCALENDAR[^]*RRULE:FREQ=WEEKLY;BYDAY=WE[^]*END:VCALENDAR/);
    await page.locator('.areaJumps').getByRole('button', { name: '강남' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('heading', { name: /나눠 찾을 출발 카페/ }).waitFor();
    assert.match(await dialog.locator('.leadNote').innerText(), /여기서 나눠 찾으면 언급한 AI의 답엔 없던 두 곳이 나와요/);
    await assertNoOverflow(page, '답에 없던 두 곳 목록');
    assert.match(await dialog.locator('.sourceStamp').first().getAttribute('href'), /genrank\.com/);
    await dialog.locator('.hitList').first().getByRole('link').first().click();
    await page.waitForURL((url) => url.searchParams.get('split') === '1');
    await page.locator('.intro p', { hasText: /이 카페를 말한 AI \d+곳이 4주 동안 말하지 않은 두 곳이에요/ }).waitFor();
    console.log(`통과 답에 없던 두 곳 출발지 ${viewport.width}×${viewport.height}`);
  } catch (error) {
    console.error(`실패 답에 없던 두 곳 출발지 ${viewport.width}×${viewport.height} ${page.url()}`);
    throw error;
  } finally {
    await context.close();
  }
}

async function checkReturn(viewport, mobile) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  // A visitor who last opened 대림창고 when an older week was on screen and has one cafe saved.
  await context.addInitScript(() => {
    localStorage.setItem(
      'nearby-plan-b:last-start',
      JSON.stringify({ id: 'daelim', name: '대림창고', label: '서울 성수동', week: '2026-01-04', now: [] }),
    );
    localStorage.setItem('nearby-plan-b:bookmarks', JSON.stringify(['thousand']));
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  try {
    await page.goto(base.href);
    const note = page.locator('.weekNote');
    await note.getByRole('heading', { name: /주 자료가 올라왔어요/ }).waitFor();
    const rows = note.getByRole('listitem');
    assert.match(await rows.nth(0).innerText(), /지난번 출발지\s*대림창고[^]*(새로 언급했어요|지난번\(01\.04 주\)과 같아요)/);
    assert.match(await rows.nth(1).innerText(), /저장한 카페\s*따우전드 성수점/);
    for (const link of await note.locator('.weekSource').all()) {
      assert.match(await link.getAttribute('href'), /genrank\.com\/ko-kr\/q\//);
      assert.match(await link.innerText(), /^GenRank · \d\d\.\d\d–\d\d\.\d\d$/, '링크 옆에 측정 기간이 있어야 합니다.');
    }
    await assertNoOverflow(page, '다시 온 사람에게 보이는 주별 변화');
    await rows.nth(1).getByRole('button').click();
    await page.getByRole('dialog').getByRole('heading', { name: '따우전드 성수점' }).waitFor();
    assert.match(await page.getByRole('dialog').locator('.latestWeek').innerText(), /^가장 최근인 \d\d\.\d\d 주: .+/);
    console.log(`통과 다시 온 사람의 주별 변화 ${viewport.width}×${viewport.height}`);
  } catch (error) {
    console.error(`실패 다시 온 사람의 주별 변화 ${viewport.width}×${viewport.height} ${page.url()}`);
    throw error;
  } finally {
    await context.close();
  }
}

async function checkRemote(viewport, mobile) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    // 구례 카페흰구름가는길: the closest candidate is about 1.8 km away in a straight line.
    await page.goto(new URL('area/12730/?from=12730-0306079896', base).href);
    const lead = page.locator('.intro p', { hasText: '직선 1km 안에 등록된 다른 카페가 없어요' });
    await lead.waitFor();
    assert.match(await lead.innerText(), /가기 전에 실제 경로를 확인해 주세요\. 플랜 B까지 직선 1\.8km/);
    await assertNoOverflow(page, '근처에 다른 카페가 없는 출발지');
    // 울릉 그린빈카페 used to be sent to a harbour stall.
    await page.goto(new URL('area/47940/?from=47940-00a3a2902f', base).href);
    await page.locator('.cardList h3').first().waitFor();
    assert.doesNotMatch(await page.locator('main').innerText(), /가판대/);
    // A link that names a cafe the district does not have says so and opens the default start.
    await page.goto(new URL('area/11680/?from=11680-zzzzzzzz', base).href);
    const lost = page.locator('.staleNote', { hasText: '링크의 카페를 찾지 못했어요' });
    await lost.waitFor();
    assert.match(await lost.innerText(), /서울 강남구의 기본 출발지 .+에서 시작해요/);
    await assertNoOverflow(page, '찾지 못한 출발지 안내');
    await page.goto(new URL('area/11680/', base).href);
    await page.locator('.cardList h3').first().waitFor();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.staleNote').count(), 0, '맞는 주소에는 안내가 없어야 합니다.');
    // Outside the Seongsu example the cafe coordinates are drawn, so no generated picture or its notice is left.
    // Gangnam's default plan C is in the next district, whose list the browser has not fetched.
    await page.locator('.hero .dotMap .stop').nth(1).waitFor();
    assert.equal(await page.locator('.cardList .spotMap').count(), 2);
    assert.equal(await page.locator('img.street, .photo .sample').count(), 0, '성수 밖에는 예시 그림이 없어야 합니다.');
    assert.doesNotMatch(await page.locator('footer').innerText(), /AI로 만든 예시/);
    assert.deepEqual(errors, [], '첫 HTML과 브라우저가 그린 결과가 같아야 합니다.');
    await assertNoOverflow(page, '좌표로 그린 지도');
    // Dongdaemun's default plan lies on the district's edge. The first HTML draws its own cafes,
    // and the cafes across the border join them once that district's list has arrived.
    const border = new URL('area/11230/', base);
    const firstDots = (await (await page.request.get(border.href)).text()).match(/<path class="rest" d="([^"]*)"/)[1];
    await page.goto(border.href);
    await page.waitForFunction(
      (first) => (document.querySelector('.dotField .rest')?.getAttribute('d') || '').length > first,
      firstDots.length,
    );
    assert.deepEqual(errors, [], '옆 지역 카페를 더 그린 뒤에도 오류가 없어야 합니다.');
    // The legend's AI dots name the measured weeks and link to the GenRank question they come from.
    await page.goto(new URL('area/11440/', base).href);
    const stamp = page.locator('.dotMap figcaption a.sourceStamp');
    await stamp.waitFor();
    assert.match(await stamp.innerText(), /^GenRank · \d{2}\.\d{2}–\d{2}\.\d{2}$/);
    assert.match(await stamp.getAttribute('href'), /^https:\/\/www\.genrank\.com\/ko-kr\/q\//);
    assert.ok((await stamp.boundingBox()).height >= 44, '범례 링크의 높이');
    assert.ok((await page.locator('.dotMap figcaption').boundingBox()).height < 50, '범례는 휴대폰에서 한 줄이어야 합니다.');
    await assertNoOverflow(page, '범례의 출처 링크');
    // The Seongsu example is drawn the same way. Its district's list is not in the bundle,
    // so the district's other cafes join the drawing after the first paint.
    await page.goto(new URL('seongsu/daelim/', base).href);
    await page.locator('.hero .dotMap .stop').nth(1).waitFor();
    // Plan C's length is measured from B, not from the start, and its name tag says so.
    assert.match((await page.locator('.dotField .dotName').allInnerTexts()).join('|'), /B에서 260m/);
    assert.equal(await page.locator('.cardList .spotMap').count(), 2);
    await page.waitForFunction(() => (document.querySelector('.dotField .rest')?.getAttribute('d') || '').length > 200);
    assert.equal(await page.locator('img.street, .photo .sample').count(), 0, '성수 예시에도 만든 그림이 없어야 합니다.');
    assert.doesNotMatch(await page.locator('footer').innerText(), /AI로 만든 예시/);
    assert.deepEqual(errors, [], '성수 예시의 첫 HTML과 브라우저가 그린 결과가 같아야 합니다.');
    await assertNoOverflow(page, '성수 예시의 좌표로 그린 지도');
    // A Seongsu meeting page shows the map of the cafe alone, as a meeting page anywhere else does.
    await page.goto(new URL('meet/haerye/', base).href);
    await page.locator('.meet h1').waitFor();
    assert.equal(await page.locator('.photo, img.street').count(), 0);
    assert.doesNotMatch(await page.locator('footer').innerText(), /AI로 만든 예시/);
    console.log(`통과 외진 출발지 ${viewport.width}×${viewport.height}`);
  } catch (error) {
    console.error(`실패 외진 출발지 ${viewport.width}×${viewport.height} ${page.url()}`);
    throw error;
  } finally {
    await context.close();
  }
}

async function checkLastStops(viewport, mobile) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const rows = page.locator('.end .extra');
  const opened = async () => {
    await page.goto(new URL('area/11680/', base).href);
    for (const step of ['1', '2']) {
      await page.getByRole('button', { name: '여기도 만석' }).click();
      await page.waitForURL((url) => url.searchParams.get('step') === step);
    }
    await rows.first().waitFor();
  };
  try {
    // Gangnam's plan C stands in Seocho. Without Seocho's list the start's own choices stay.
    let blocked = true;
    await context.route('**/korea/11650.json', (r) => (blocked ? r.abort() : r.continue()));
    await opened();
    await page.waitForTimeout(500);
    assert.match(await rows.first().innerText(), /소르비[^]*직선 530m/);
    const count = await rows.count();
    blocked = false;
    await opened();
    await rows.first().filter({ hasText: '카페스테이' }).waitFor();
    assert.equal(await rows.count(), count, '옆 지역 목록을 받은 뒤에도 후보 수가 같아야 합니다.');
    assert.match(await rows.first().innerText(), /거리 기준[^]*직선 280m/);
    // The drawing and the list number the same cafes.
    assert.deepEqual(await page.locator('.dotField .order').allInnerTexts(), ['1', '2', '3']);
    assert.deepEqual(await page.locator('.end .extra .order').allInnerTexts(), ['1', '2', '3']);
    await assertNoOverflow(page, 'C 근처의 남은 후보');
    await rows.first().click();
    await page.getByRole('dialog').getByRole('heading', { name: '카페스테이', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log(`통과 C 근처의 남은 후보 ${viewport.width}×${viewport.height}`);
  } catch (error) {
    console.error(`실패 C 근처의 남은 후보 ${viewport.width}×${viewport.height} ${page.url()}`);
    throw error;
  } finally {
    await context.close();
  }
}

async function checkCafePage(viewport, mobile) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    // A cafe that several AI services named has its own address in the sitemap.
    const map = await (await page.request.get(new URL('sitemap.xml', base).href)).text();
    const listed = [...map.matchAll(/<loc>([^<]+\/cafe\/\d{5}-[0-9a-f]{10}\/)<\/loc>/g)].map((match) => match[1]);
    assert.ok(listed.length >= 100, '사이트맵의 카페 쪽 수: ' + listed.length);
    const target = new URL(new URL(listed[0]).pathname.replace(/^.*\/cafe\//, 'cafe/'), base);
    const response = await page.request.get(target.href);
    assert.equal(response.status(), 200);
    const html = await response.text();
    const title = html.match(/<title>([^<]+)<\/title>/)[1];
    assert.match(title, /만석일 때 갈 (근처 )?카페 \| 여기 옆, 플랜B$/);
    assert.match(html, /<meta name="description" content="[^"]+에 자리가 없을 때 갈 두 곳: [^"]+GenRank 기록에서 AI \d곳이[^"]+언급했어요/);
    assert.ok(html.includes(`<link rel="canonical" href="${listed[0]}" />`), '카페 쪽의 canonical은 자기 주소여야 합니다.');
    assert.match(html, /<meta property="og:image" content="[^"]+\/share\/cafe-\d{5}-[0-9a-f]{10}\.png" \/>/);
    assert.match(html, /<h1>/, '첫 HTML에 본문이 있어야 합니다.');
    await page.goto(target.href);
    const name = title.split(' 만석일 때')[0];
    await page.locator('.origin .change', { hasText: name }).waitFor();
    await page.locator('.cardList h3').first().waitFor();
    await page.waitForTimeout(500);
    assert.equal(await page.title(), title);
    assert.equal(new URL(page.url()).pathname, target.pathname);
    assert.equal(await page.locator('.staleNote').count(), 0);
    await assertNoOverflow(page, '카페 쪽');
    assert.deepEqual(errors, []);
    console.log(`통과 카페 쪽 ${viewport.width}×${viewport.height}`);
  } catch (error) {
    console.error(`실패 카페 쪽 ${viewport.width}×${viewport.height} ${page.url()}`);
    throw error;
  } finally {
    await context.close();
  }
}

async function checkStale(viewport, mobile) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const { week } = JSON.parse(readFileSync(new URL('../data/published.json', import.meta.url), 'utf8'));
  const published = Date.parse(week + 'T00:00:00+09:00');
  const day = 86400000;
  try {
    // Three days after the measured week, when the reviewed data normally goes up.
    await page.clock.setFixedTime(published + 3 * day);
    await page.goto(base.href);
    await page.locator('.welcome h1').waitFor();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.staleNote').count(), 0, '새 자료에는 오래됐다는 안내가 없어야 합니다.');
    // A month later with no update.
    for (const path of ['', 'seongsu/daelim/', 'meet/haerye/']) {
      await page.clock.setFixedTime(published + 30 * day);
      await page.goto(new URL(path, base).href);
      const note = page.locator('.staleNote');
      await note.waitFor();
      assert.match(await note.innerText(), new RegExp('AI 언급 기록이 ' + week.replaceAll('-', '\\.') + ' 주에서 멈춰 있어요'));
      assert.match(await note.getByRole('link').getAttribute('href'), /genrank\.com\/ko-kr\/q\//);
      await assertNoOverflow(page, '오래된 자료 안내 ' + path);
    }
    console.log(`통과 오래된 자료 안내 ${viewport.width}×${viewport.height}`);
  } catch (error) {
    console.error(`실패 오래된 자료 안내 ${viewport.width}×${viewport.height} ${page.url()}`);
    throw error;
  } finally {
    await context.close();
  }
}

try {
  await run({ width: 1440, height: 900 }, false);
  await run({ width: 360, height: 800 }, true);
  await checkLoadFailure({ width: 360, height: 800 }, true);
  await checkDiscoveries({ width: 360, height: 800 }, true);
  await checkReturn({ width: 360, height: 800 }, true);
  await checkStale({ width: 360, height: 800 }, true);
  await checkRemote({ width: 360, height: 800 }, true);
  await checkLastStops({ width: 360, height: 800 }, true);
  await checkCafePage({ width: 360, height: 800 }, true);
} finally {
  await browser.close();
}
