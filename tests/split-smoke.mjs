import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const input = process.argv[2];
assert.ok(input, '사용법: node tests/split-smoke.mjs <사이트 URL>');
const base = new URL(input);
base.pathname = base.pathname.replace(/\/?$/, '/');
base.search = '';
base.hash = '';

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
);

async function load(page, url) {
  const response = await page.goto(url.href);
  assert.ok(response?.ok(), `${url.href} 응답 상태: ${response?.status()}`);
}

async function noOverflow(page, label) {
  const { clientWidth, scrollWidth } = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  assert.ok(scrollWidth <= clientWidth + 1, `${label} 가로 넘침: ${scrollWidth}px / ${clientWidth}px`);
}

function sharedUrl(text, prefix) {
  const expected = new URL(prefix, base);
  const word = text.split(/\s+/).find((part) => part.startsWith(expected.href));
  assert.ok(word, `공유 문구에 ${expected.href} 링크가 있어야 합니다.`);
  return new URL(word);
}

async function checkMap(page, mobile) {
  if (mobile) await page.getByRole('button', { name: '지도 보기', exact: true }).click();
  const map = page.locator('.map').filter({ visible: true });
  const lines = map.locator('.mapLines > g > line:first-child');
  await lines.nth(1).waitFor();
  const branches = await lines.evaluateAll((nodes) => nodes.map((line) => ({
    start: [line.x1.baseVal.value, line.y1.baseVal.value],
    end: [line.x2.baseVal.value, line.y2.baseVal.value],
  })));
  assert.equal(branches.length, 2);
  assert.deepEqual(branches[0].start, branches[1].start, '두 직선은 동일한 출발지에서 시작해야 합니다.');
  assert.notDeepEqual(branches[0].end, branches[1].end, '각 직선은 서로 다른 카페에 도착해야 합니다.');

  const points = [branches[0].start, branches[0].end, branches[1].end];
  for (let i = 0; i < points.length; i++) {
    const pin = await map.locator(`.pin${i}`).evaluate((node) => [
      Number.parseFloat(node.style.left), Number.parseFloat(node.style.top),
    ]);
    assert.ok(pin.every((value, axis) => Math.abs(value - points[i][axis]) < 0.1));
  }
  await noOverflow(page, '분담 지도');
  if (mobile) {
    for (let i = 0; i < 4 && !await map.locator('.pin.compact').count(); i++) {
      await map.getByRole('button', { name: '지도 축소' }).click();
    }
    await map.locator('.pin.compact .friendMarker').waitFor();
    for (const marker of [map.locator('.friendMarker'), page.locator('.friendDot')]) {
      assert.ok(await marker.evaluate(el => {
        // Measure the two letters, excluding the decorative tip below the circle.
        const text = document.createRange();
        text.selectNodeContents(el);
        const rect = text.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return el.textContent === '친구' && text.getClientRects().length === 1 &&
          rect.left >= box.left && rect.right <= box.right &&
          rect.top >= box.top && rect.bottom <= box.bottom;
      }), '친구 표시는 한 줄 안에 들어가야 합니다.');
    }
  }
  if (mobile) await page.getByRole('button', { name: '카페 목록', exact: true }).click();
}

async function run(viewport, mobile) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  // The branch geometry is independent of the external map tiles.
  await context.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
  }));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  const scout = page.getByRole('region', { name: '둘이 나눠 찾는 카페' });
  const modes = page.getByRole('group', { name: '카페 찾는 방법' });
  const dialog = page.getByRole('dialog');
  const shareText = dialog.getByRole('textbox', { name: '공유할 내용' });
  const serial = page.getByRole('region', { name: '대안 카페' });
  const serialCards = serial.getByRole('article');

  async function checkRoles(expected) {
    const cards = scout.locator('.half');
    await cards.nth(1).waitFor();
    assert.equal(await cards.count(), 2);
    assert.deepEqual(await cards.locator('.photo > span').allTextContents(), ['나', '친구']);
    assert.deepEqual(await cards.getByRole('heading', { level: 3 }).allTextContents(), expected);
    await modes.getByRole('button', { name: '둘이 나눠 찾기', pressed: true }).waitFor();
  }

  async function readShare(button) {
    await scout.getByRole('button', { name: button, exact: true }).click();
    await shareText.waitFor();
    if (button === '친구 몫 보내기') {
      const stop = await scout.locator('.half h3').nth(1).textContent();
      const qr = dialog.getByRole('img', { name: stop + ' 담당 지도 QR 코드' });
      await qr.waitFor();
      const size = await qr.boundingBox();
      assert.ok(size && size.width >= 130 && Math.abs(size.height - size.width) < 1, 'QR은 스캔 가능한 정사각형이어야 합니다.');
      assert.equal(await dialog.locator('.friendPass strong').innerText(), stop);
    }
    await noOverflow(page, button);
    return shareText.inputValue();
  }

  try {
    await load(page, base);
    const demo = page.getByRole('link', { name: '대림창고에서 둘이 나눠 찾기 체험' });
    await demo.waitFor();
    await noOverflow(page, '홈');
    await demo.click();
    const seongsu = new URL('seongsu/daelim/', base);
    await page.waitForURL((url) => url.pathname === seongsu.pathname && url.searchParams.get('split') === '1');
    const pair = ['브루잉 세레모니', '클래식 해례커피 성수본점'];
    const pairIds = 'brewing,haerye';
    await checkRoles(pair);
    assert.equal(new URL(page.url()).searchParams.get('pair'), pairIds);
    await page.locator('.study summary').click();
    const data = page.locator('.study meter');
    assert.equal(await data.count(), 2);
    assert.ok(await data.evaluateAll(rows => rows.every(m => m.max >= m.value && m.value > 0)));
    await noOverflow(page, '분담 목록');
    await checkMap(page, mobile);

    await scout.getByRole('button', { name: '역할 바꾸기' }).click();
    await page.waitForURL((url) => url.searchParams.get('split') === '2');
    await checkRoles([pair[1], pair[0]]);
    const invite = await readShare('친구 몫 보내기');
    assert.ok(invite.includes(`나는 ${pair[1]}, 너는 ${pair[0]}`));
    const friend = sharedUrl(invite, 'seongsu/daelim/');
    assert.equal(friend.searchParams.get('split'), '1');
    assert.equal(friend.searchParams.get('pair'), pairIds);
    assert.equal(friend.searchParams.has('step'), false);
    await load(page, friend);
    await checkRoles(pair);
    await checkMap(page, mobile);

    const join = await readShare('자리 잡았어');
    assert.ok(join.includes(pair[0]));
    const meeting = sharedUrl(join, 'meet/');
    assert.equal(meeting.pathname, new URL('meet/brewing/', base).pathname);
    await load(page, meeting);
    await page.getByRole('heading', { name: pair[0], level: 1 }).waitFor();
    await noOverflow(page, '합류 장소');

    const district = new URL('area/51720/', base);
    await load(page, district);
    await page.getByRole('button', { name: /출발지 바꾸기, 지금 배쓰하우스/ }).waitFor();
    await modes.getByRole('button', { name: '차례로 가기', pressed: true }).waitFor();
    await serialCards.nth(1).waitFor();
    assert.equal(page.url(), district.href);
    const original = await serialCards.getByRole('heading', { level: 3 }).allTextContents();

    await modes.getByRole('button', { name: '둘이 나눠 찾기', pressed: false }).click();
    await page.waitForURL((url) => url.pathname === district.pathname && url.searchParams.get('split') === '1');
    await checkRoles(['길다방', '돌다실']);
    await noOverflow(page, '전국 지역 분담 목록');
    const nationalSplit = page.url();
    await load(page, new URL(nationalSplit));
    await checkRoles(['길다방', '돌다실']);
    await modes.getByRole('button', { name: '차례로 가기', pressed: false }).click();
    await serialCards.nth(1).waitFor();
    const serialUrl = new URL(page.url());
    assert.equal(serialUrl.pathname, district.pathname);
    assert.equal(serialUrl.searchParams.has('split'), false);
    assert.deepEqual(await serialCards.getByRole('heading', { level: 3 }).allTextContents(), original);

    await serial.getByRole('button', { name: '여기도 만석' }).click();
    await page.waitForURL((url) => url.searchParams.get('step') === '1');
    await serialCards.nth(1).waitFor({ state: 'hidden' });
    assert.deepEqual(await serialCards.getByRole('heading', { level: 3 }).allTextContents(), original.slice(1));
    const stepOne = page.url();
    await serial.getByRole('button', { name: '여기도 만석' }).click();
    await page.waitForURL((url) => url.searchParams.get('step') === '2');
    await serial.getByRole('link', { name: '주변 카페 검색' }).waitFor();
    const stepTwo = page.url();
    await page.goBack();
    await page.waitForURL(stepOne);
    await serialCards.first().waitFor();
    assert.deepEqual(await serialCards.getByRole('heading', { level: 3 }).allTextContents(), original.slice(1));
    await page.goForward();
    await page.waitForURL(stepTwo);
    await serial.getByRole('link', { name: '주변 카페 검색' }).waitFor();
    assert.equal(await serialCards.count(), 0);
    await noOverflow(page, '전국 지역 순차 탐색');

    const anotherStart = '51720-83e2bc253d';
    const fromUrl = new URL(district);
    fromUrl.searchParams.set('from', anotherStart);
    await load(page, fromUrl);
    await page.getByRole('button', { name: /출발지 바꾸기, 지금 길다방/ }).waitFor();
    await modes.getByRole('button', { name: '둘이 나눠 찾기', pressed: false }).click();
    await scout.locator('.half').nth(1).waitFor();
    const selected = new URL(page.url());
    assert.equal(selected.pathname, district.pathname);
    assert.equal(selected.searchParams.get('from'), anotherStart);
    assert.equal(selected.searchParams.get('split'), '1');
    const names = await scout.getByRole('heading', { level: 3 }).allTextContents();
    const districtInvite = sharedUrl(await readShare('친구 몫 보내기'), 'area/51720/');
    assert.equal(districtInvite.searchParams.get('from'), anotherStart);
    assert.equal(districtInvite.searchParams.get('pair'), selected.searchParams.get('pair'));
    assert.equal(districtInvite.searchParams.get('split'), '2');
    await load(page, districtInvite);
    await checkRoles([names[1], names[0]]);
    const districtMeeting = sharedUrl(await readShare('자리 잡았어'), 'meet/');
    assert.equal(districtMeeting.pathname, new URL('meet/', base).pathname);
    assert.equal(districtMeeting.searchParams.get('id'), selected.searchParams.get('pair').split(',')[1]);
    await load(page, districtMeeting);
    await page.getByRole('heading', { name: names[1], level: 1 }).waitFor();
    await noOverflow(page, '전국 지역 합류 장소');
    for (const id of ['daelim', 'onion', 'brook']) {
      await load(page, new URL('meet/?id=' + id, base));
      const save = page.locator('.meetName .save');
      const badge = page.locator('.bookmarks b');
      const title = await page.locator('.meetName h1').innerText();
      await save.click();
      assert.equal(await badge.innerText(), '1');
      await page.reload();
      await page.locator('.meetName .save[aria-pressed=true]').waitFor();
      assert.equal(await badge.innerText(), '1');
      await page.locator('.bookmarks').click();
      const saved = dialog.locator('.savedItem');
      await saved.waitFor();
      assert.equal(await saved.count(), 1);
      assert.ok((await saved.innerText()).includes(title));
      await saved.locator('.save').click();
      await badge.waitFor({ state: 'detached' });
      await dialog.getByText('아직 저장한 카페가 없어요').waitFor();
      await noOverflow(page, '약속 장소 저장');
    }
    assert.deepEqual(errors, [], '분담 과정에서 발생한 JavaScript 오류');
  } finally {
    await context.close();
  }
}

try {
  await run({ width: 1440, height: 900 }, false);
  await run({ width: 375, height: 812 }, true);
  console.log('데스크톱·모바일 둘이 나눠 찾기 스모크 테스트 통과');
} finally {
  await browser.close();
}
