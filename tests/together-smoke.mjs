import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import snapshot from '../data/published.json' with { type: 'json' };
const { week } = snapshot;
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
);
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (v) => {
    if (v.type() === 'error') errors.push(v.text());
  });
  page.setDefaultTimeout(4000);
  const destination = () => page.locator('.destination').innerText();
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  const reset = () => press('예시로 되돌리기');
  const entry = new URL(process.argv[2] || new URL('../public/together/index.html', import.meta.url));
  const publicRoot = new URL(process.argv[3] || 'https://kodaeung12.github.io/nearby-plan-b/');
  const assertPublicLinks = async () => {
    assert.equal(
      await page.getByRole('link', { name: '전국 카페 찾기 화면으로 돌아가기' }).getAttribute('href'),
      publicRoot.href,
    );
    await press('여기서 만나자');
    const message = await page.locator('textarea').inputValue();
    const meeting = new URL(message.match(/^약속 장소 (.+)$/m)[1]);
    assert.equal(meeting.origin, publicRoot.origin);
    assert.ok(meeting.pathname.startsWith(publicRoot.pathname + 'meet/'));
    await press('닫기');
  };
  if (entry.protocol === 'file:') {
    const html = await readFile(entry, 'utf8');
    await page.route('http://127.0.0.1:4173/**', (route) => route.fulfill({ contentType: 'text/html', body: html }));
    for (const alias of ['together', 'together/index.html', 'together/']) {
      await page.goto('http://127.0.0.1:4173/nearby-plan-b/' + alias);
      await assertPublicLinks();
    }
    await page.unroute('http://127.0.0.1:4173/**');
  }
  await page.goto(entry.href);
  await assertPublicLinks();
  assert.match(await page.locator('.rationale .sourceNote').innerText(), /출처: GenRank\.com/);
  assert.equal(
    await page.locator('.rationale .sourceNote a').getAttribute('href'),
    `https://www.genrank.com/ko-kr/q/${snapshot.slug}`,
  );
  const sourceText = await page.locator('.rationale .sourceNote').innerText();
  assert.ok(sourceText.includes(snapshot.weeks[0].replaceAll('-', '.')));
  assert.ok(sourceText.includes(week.replaceAll('-', '.')));
  const defaultUrl = page.url();
  const withOrigin = new URL(defaultUrl);
  withOrigin.searchParams.set('from', 'onion');
  await page.goto(withOrigin.href);
  await page.getByRole('button', { name: '나 · 만석 어니언 성수', exact: true }).waitFor();
  if (week === '2026-12-20') {
    withOrigin.searchParams.set('from', '11200-abf56de04f');
    await page.goto(withOrigin.href);
    await page.getByRole('button', { name: '나 · 만석 라에비뉴', exact: true }).waitFor();
  }
  withOrigin.searchParams.set('from', '11200-unknown');
  await page.goto(withOrigin.href);
  await page.getByRole('button', { name: '나 · 만석 대림창고', exact: true }).waitFor();
  await page.goto(defaultUrl);
  // The one h1 names the page, the cafe is a heading under it, and the trail lists the site and this page.
  await page.getByRole('heading', { level: 1, name: '성수동 모임 데모', exact: true }).waitFor();
  assert.equal(await page.locator('h1').count(), 1);
  assert.equal(await page.locator('h2 .destination').count(), 1);
  const trail = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  assert.equal(trail['@type'], 'BreadcrumbList');
  assert.deepEqual(
    trail.itemListElement.map((v) => v.item),
    [publicRoot.href, publicRoot.href + 'together/'],
  );
  for (const width of [320, 850, 1024, 1440, 1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.waitForFunction(() => document.querySelector('canvas').width > 100);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const actions = await page.locator('.quickGroups').boundingBox();
    assert.ok(actions && actions.y + actions.height <= 844);
  }
  // On a phone nothing that takes a tap is smaller than 44px: on the three tabs, in the dialogs, with a
  // cafe taken out as full and with no candidate left.
  await page.setViewportSize({ width: 375, height: 812 });
  const noSmall = async (where, root = 'body') => {
    const small = await page.evaluate(
      (root) =>
        [...document.querySelector(root).querySelectorAll('a[href], button, input, textarea')]
          .map((v) => [v, v.getBoundingClientRect()])
          .filter(([, r]) => r.width > 0 && (r.width < 44 || r.height < 44))
          .map(([v, r]) => `${v.className || v.tagName} ${Math.round(r.width)}x${Math.round(r.height)}`),
      root,
    );
    assert.deepEqual(small, [], where + '에 44px보다 작은 누름 대상이 있습니다.');
  };
  const tabs = async (state) => {
    for (const tab of ['카페 비교', 'AI 추천 기록', '약속 지도']) {
      await press(tab);
      await page.waitForFunction(() => document.querySelectorAll('h1').length === 1);
      await noSmall(state + tab + ' 탭');
    }
  };
  await tabs('');
  for (const open of ['선정 기준', '저장한 약속', '여기서 만나자', '여기도 만석']) {
    await press(open);
    await noSmall(open + ' 대화상자', 'dialog[open]');
    await press('닫기');
  }
  await page.locator('.goal').click();
  await noSmall('카페 대화상자', 'dialog[open]');
  await press('닫기');
  await press('여기도 만석');
  await press('아직 이동 전');
  await page.locator('.restore').waitFor();
  await tabs('만석으로 뺀 뒤 ');
  await page.locator('#limit').fill('100');
  await page.locator('.empty .wide').waitFor();
  await noSmall('후보가 없는 화면');
  await page.goto(defaultUrl);
  await page.setViewportSize({ width: 390, height: 844 });
  await press('선정 기준');
  assert.match(await page.locator('dialog').innerText(), /직선거리/);
  await press('닫기');
  if (week === '2026-12-20') {
    await page.setViewportSize({ width: 320, height: 844 });
    const names = new Set();
    for (let i = 0; i < 6; i++) {
      await page.waitForFunction(() => document.querySelectorAll('.tagPin span').length === 3);
      names.add(await destination());
      assert.ok(await page.locator('.goal').isVisible());
      await press('다음 카페');
    }
    assert.equal(names.size, 6);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForFunction(() => document.querySelectorAll('.tagPin').length === 3);
      assert.equal(await destination(), '라에비뉴');

      assert.match(await page.locator('.insight').innerText(), /473m 더 가면 친구 2의 이동 거리가 406m 줄어요/);
      await press('여러 AI 언급 최장 거리 646m');
      assert.equal(await destination(), '삼옥');
      await press('한 AI만 언급 최장 거리 588m');
      assert.equal(await destination(), '라에비뉴');
      await page.locator('.insight').click();
      const details = await page.locator('dialog').innerText();
      assert.match(details, /58m/);
      assert.match(details, /406m/);
      await press('파벤 고르기');
      assert.equal(await destination(), '파벤');
      await press('먼 친구 배려 추천으로 돌아가기');
      await press('다음 카페');
      assert.equal(await destination(), '차백도 성수점');
      assert.match(await page.locator('.goal').innerText(), /차백도/);
      await press('이전 카페');
      assert.equal(await destination(), '라에비뉴');
      await press('지도 확대');
      await press('지도 맞추기');
      await page.locator('.goal').click();
      assert.match(await page.locator('dialog').innerText(), /라에비뉴/);
      await press('닫기');
      await page.locator('.pin').first().click();
      await page.getByLabel('위치 검색').waitFor();
      await press('닫기');
      await page.locator('.offer').first().click();
      assert.equal(await destination(), '차백도 성수점');
      await press('현재 약속 저장');
      await press('먼 친구 배려 추천으로 돌아가기');
      await press('총거리 최소');
      assert.equal(await destination(), '브루잉 세레모니');
      await press('내게 가까운 곳');
      assert.equal(await destination(), '파벤');
      await press('먼 친구 배려');
      await press('카페 비교');
      assert.equal(await page.locator('.optTable button').count(), 6);
      await press('AI 추천 기록');
      assert.equal(await page.locator('.matrix svg').count(), 2);
      await page.locator('.aiButtons button').last().click();
      assert.equal(await destination(), '삼옥');
      await page.locator('.evidence').click();
      await page.locator('.aiButtons button').first().click();
      assert.equal(await destination(), '라에비뉴');
      await press('여기서 만나자');
      const msg = await page.locator('textarea').inputValue();
      assert.match(msg, /라에비뉴/);
      assert.match(msg, /https:\/\/map.naver.com/);
      assert.match(msg, /\/meet\/\?id=11200-abf56de04f/);
      assert.doesNotMatch(msg, /대림창고|성수역|뚝섬역/);
      await press('닫기');
      await page.locator('#limit').press('Home');
      assert.ok(await page.locator('.empty').isVisible());
      await press('거리 범위 넓히기');
      assert.equal(await destination(), '파벤');
      await reset();
      await press('친구 추가');
      await page.getByLabel('위치 검색').fill('서울숲역');
      await page.locator('.choice').first().click();
      assert.equal(await page.locator('.person').count(), 4);
      await press('친구 추가');
      await page.getByLabel('위치 검색').fill('파벤');
      await page.locator('.choice').first().click();
      assert.equal(await page.locator('.person').count(), 5);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await page.locator('.person').last().click();
      await press('이 친구 제외하기');
      await page.locator('.person').last().click();
      await press('이 친구 제외하기');
      assert.equal(await page.locator('.person').count(), 3);
      for (const move of ['아직 이동 전', '나만 도착', '모두 도착']) {
        await reset();
        await press('여기도 만석');
        await press(move);
        assert.notEqual(await destination(), '라에비뉴');
        const origins = await page.locator('.person b').allInnerTexts();
        assert.equal(
          origins.filter((x) => x === '라에비뉴').length,
          move === '아직 이동 전' ? 0 : move === '나만 도착' ? 1 : 3,
        );
        if (move === '아직 이동 전') {
          await page.locator('.restore').click();
          assert.equal(await destination(), '라에비뉴');
        }
      }
      await page.reload();
      await press('저장한 약속');
      await press('저장한 조건으로 다시 찾기');
      assert.equal(await destination(), '차백도 성수점');
      await reset();
      console.log(width, '지도, 거리, 추천, 저장, 만석 처리 확인');
    }
  }
  // Three days after the measured week there is no notice. A month later with no update there is one.
  const published = Date.parse(week + 'T00:00:00+09:00');
  await page.clock.setFixedTime(published + 3 * 86400000);
  await page.reload();
  await page.locator('.destination').waitFor();
  assert.equal(await page.locator('.staleNote').count(), 0, '새 자료에는 오래됐다는 안내가 없어야 합니다.');
  await page.clock.setFixedTime(published + 30 * 86400000);
  await page.reload();
  const note = page.locator('.staleNote');
  await note.waitFor();
  assert.match(await note.innerText(), new RegExp('AI 언급 기록이 ' + week.replaceAll('-', '\\.') + ' 주에서 멈춰 있어요'));
  assert.match(await note.getByRole('link').getAttribute('href'), /genrank\.com\/ko-kr\/q\//);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  assert.deepEqual(errors, []);
  console.log('플랜B 화면과 주요 동작 확인 완료', week);
} finally {
  await browser.close();
}
