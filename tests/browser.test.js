// 브라우저 테스트: 콘솔 오류, 실제 마우스 조작 샷, FPS, 캡처
// node tests/browser.test.js <html> <출력폴더>
'use strict';
const path = require('path');
const puppeteer = require(process.env.PUPPETEER_PATH || 'puppeteer-core');
const file = path.resolve(process.argv[2]); const out = process.argv[3] || '.';
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1600, height: 1000 });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + file, { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 800));
  await page.screenshot({ path: out + '/shot_start.png' });

  // 실제 마우스로 흑돌(id 3)을 아래로 당겨 위로 발사
  const pos = await page.evaluate(() => { const g = window.__game, s = g.P.findStone(g.world, 3), p = g.w2s(s.x, s.y);
    const r = document.getElementById('board').getBoundingClientRect(); return { x: r.left + p.x * r.width / 1230, y: r.top + p.y * r.height / 930 }; });
  await page.mouse.move(pos.x, pos.y); await page.mouse.down();
  await page.mouse.move(pos.x + 10, pos.y + 60, { steps: 5 });
  await page.mouse.move(pos.x + 14, pos.y + 150, { steps: 5 });
  await page.screenshot({ path: out + '/shot_aim.png' });
  await page.mouse.up();
  await new Promise(r => setTimeout(r, 250));
  await page.screenshot({ path: out + '/shot_moving.png' });
  await new Promise(r => setTimeout(r, 2500));
  const st = await page.evaluate(() => { const w = window.__game.world; return { settled: window.__game.P.isSettled(w), moved: w.steps, out: w.stones.filter(s => s.out).length }; });
  await page.screenshot({ path: out + '/shot_after.png' });

  // 우클릭 취소 확인
  const pos2 = await page.evaluate(() => { const g = window.__game, s = g.P.findStone(g.world, 104), p = g.w2s(s.x, s.y);
    const r = document.getElementById('board').getBoundingClientRect(); return { x: r.left + p.x * r.width / 1230, y: r.top + p.y * r.height / 930, steps: g.world.steps }; });
  await page.mouse.move(pos2.x, pos2.y); await page.mouse.down();
  await page.mouse.move(pos2.x, pos2.y - 120, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await new Promise(r => setTimeout(r, 400));
  const st2 = await page.evaluate(() => window.__game.world.steps);

  // FPS (강한 샷 연속 중 측정)
  const fps = await page.evaluate(() => new Promise(res => {
    const g = window.__game; document.getElementById('optFree').checked = true;
    g.fireTest(104, Math.PI / 2, 1); let n = 0; const t0 = performance.now();
    function f() { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / 2); } requestAnimationFrame(f); }));

  // 작은 창 대응
  await page.setViewport({ width: 1280, height: 720 });
  await new Promise(r => setTimeout(r, 1500));
  await page.screenshot({ path: out + '/shot_small.png' });

  console.log(JSON.stringify({ errors, firstShot: st, escCancelNoShot: st2 === pos2.steps, fps }, null, 1));
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})();
