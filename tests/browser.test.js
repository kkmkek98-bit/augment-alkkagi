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
  await page.screenshot({ path: out + '/shot_menu.png' });
  await page.click('#btnPractice');
  await new Promise(r => setTimeout(r, 300));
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

  // 마지막 알 연출: 백 1개만 남기고 흑으로 쳐서 떨어뜨림
  await page.evaluate(() => { document.getElementById('btnReset').click(); document.getElementById('optFree').checked = false; });
  await new Promise(r => setTimeout(r, 300));
  await page.evaluate(() => { const g = window.__game, w = g.world, b = g.P.findStone(w, 3);
    w.stones.forEach(s => { if (s.owner === 1 && s.id !== 103) s.out = true; });
    const t = g.P.findStone(w, 103); t.x = b.x; t.y = b.y - 70; g.fireTest(3, -Math.PI / 2, 1); });
  const samples = [];
  for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 100));
    samples.push(await page.evaluate(() => { const c = window.__game.camera(); return { z: c.z, after: window.__game.cine ? window.__game.cine.after : null }; }));
    if (i === 6) await page.screenshot({ path: out + '/shot_finale_zoom.png' });
    if (i === 15) await page.screenshot({ path: out + '/shot_finale_banner.png' }); }
  await new Promise(r => setTimeout(r, 2500));
  const fin = { maxZoom: Math.max(...samples.map(s => s.z)), bannerShown: samples.some(s => s.after !== null && s.after > 1),
    endedClean: await page.evaluate(() => window.__game.cine === null && window.__game.camera().z === 1) };

  // 대국: 사람(흑) vs AI 보통 — 실제 마우스 샷 → AI 응수 → 시간 초과
  await page.evaluate(() => { document.getElementById('btnMenu').click(); });
  await page.click('.seg[data-k="opp"] button[data-v="normal"]'); await page.click('.seg[data-k="aug"] button[data-v="0"]'); await page.click('#btnStart');
  await new Promise(r => setTimeout(r, 400));
  await page.screenshot({ path: out + '/shot_match_start.png' });
  const p3 = await page.evaluate(() => { const g = window.__game, s = g.P.findStone(g.world, 4), p = g.w2s(s.x, s.y);
    const r = document.getElementById('board').getBoundingClientRect(); return { x: r.left + p.x * r.width / 1230, y: r.top + p.y * r.height / 930 }; });
  await page.mouse.move(p3.x, p3.y); await page.mouse.down(); await page.mouse.move(p3.x - 5, p3.y + 140, { steps: 5 }); await page.mouse.up();
  let aiShot = false;
  for (let i = 0; i < 80 && !aiShot; i++) { await new Promise(r => setTimeout(r, 100)); aiShot = await page.evaluate(() => window.__game.m.stats.shots[1] > 0 || window.__game.m.over); }
  await new Promise(r => setTimeout(r, 400));
  await page.screenshot({ path: out + '/shot_match_ai.png' });
  let backToHuman = false;
  for (let i = 0; i < 60 && !backToHuman; i++) { await new Promise(r => setTimeout(r, 100)); backToHuman = await page.evaluate(() => { const m = window.__game.m; return m.over || (m.turn === 0 && !m.pending); }); }
  const tBefore = await page.evaluate(() => window.__game.m.stats.shots[0]);
  await page.evaluate(() => { window.__game.setTurnTime(0.2); });
  await new Promise(r => setTimeout(r, 700));
  const timeoutFired = await page.evaluate(t => window.__game.m.over || window.__game.m.stats.shots[0] > t, tBefore);
  const match = { humanShot: await page.evaluate(() => window.__game.m.stats.shots[0]), aiShot, timeoutFired };

  // AI 대 AI 한 판 끝까지 (결과 화면까지)
  await page.evaluate(() => { const g = window.__game; g.startMatch({ opp: 'hard', color: 0, count: 5, chain: true, aug: false }); g.m.players[0] = { type: 'ai', level: 'normal' }; g.kick(); });
  let done = false, t0 = Date.now();
  while (!done && Date.now() - t0 < 150000) { await new Promise(r => setTimeout(r, 500)); done = await page.evaluate(() => !document.getElementById('overlay').classList.contains('hide') && document.getElementById('resultBox').style.display !== 'none'); }
  await page.screenshot({ path: out + '/shot_result.png' });
  const aiGame = { finished: done, secs: Math.round((Date.now() - t0) / 1000), shots: await page.evaluate(() => window.__game.m.shots) };
  await page.evaluate(() => document.getElementById('btnToMenu').click());

  // 증강: 선택 화면 → 카드 고르기 → 액티브 사용 (UI 클릭)
  await page.evaluate(() => document.getElementById('btnToMenu').click());
  await page.click('.seg[data-k="aug"] button[data-v="1"]'); await page.click('#btnStart');
  await new Promise(r => setTimeout(r, 500));
  await page.screenshot({ path: out + '/shot_pick.png' });
  const pickShown = await page.evaluate(() => document.getElementById('pickBox').style.display !== 'none');
  await page.click('.card .rf[data-r="0"]'); await new Promise(r => setTimeout(r, 150));
  await page.click('.card[data-i="1"]'); await new Promise(r => setTimeout(r, 400));
  const picked = await page.evaluate(() => window.__game.m.aug[0].list.length === 1 && window.__game.m.aug[1].list.length === 1 && !window.__game.m.picking);
  await page.evaluate(() => { const g = window.__game; g.Rules.grant(g.m, 0, 'wall'); g.Rules.grant(g.m, 0, 'tilt'); g.Rules.grant(g.m, 0, 'king'); g.renderAug(); });
  await page.click('.aug.act[data-k="wall"]'); await new Promise(r => setTimeout(r, 100));
  const edgePt = await page.evaluate(() => { const g = window.__game, p = g.w2s(210, 5); const r = document.getElementById('board').getBoundingClientRect(); return { x: r.left + p.x * r.width / 1230, y: r.top + p.y * r.height / 930 }; });
  await page.mouse.click(edgePt.x, edgePt.y); await new Promise(r => setTimeout(r, 300));
  const wallOk = await page.evaluate(() => window.__game.world.walls.length === 1);
  await page.click('.aug.act[data-k="king"]'); await new Promise(r => setTimeout(r, 100));
  const kp = await page.evaluate(() => { const g = window.__game, s = g.P.findStone(g.world, 2), p = g.w2s(s.x, s.y); const r = document.getElementById('board').getBoundingClientRect(); return { x: r.left + p.x * r.width / 1230, y: r.top + p.y * r.height / 930 }; });
  await page.mouse.click(kp.x, kp.y); await new Promise(r => setTimeout(r, 300));
  const kingOk = await page.evaluate(() => window.__game.P.findStone(window.__game.world, 2).r > 20);
  await page.click('.aug.act[data-k="tilt"]'); await new Promise(r => setTimeout(r, 100));
  await page.click('[data-dir="1"]'); await new Promise(r => setTimeout(r, 900));
  await page.screenshot({ path: out + '/shot_aug_effect.png' });
  let effDone = false; for (let i = 0; i < 60 && !effDone; i++) { await new Promise(r => setTimeout(r, 100)); effDone = await page.evaluate(() => !window.__game.m.pending && window.__game.m.turn === 0); }
  await page.screenshot({ path: out + '/shot_aug_panel.png' });
  const augUI = { pickShown, picked, wallOk, kingOk, effDone };
  await page.evaluate(() => document.getElementById('btnMenu').click());

  // 작은 창 대응
  await page.setViewport({ width: 1280, height: 720 });
  await new Promise(r => setTimeout(r, 1500));
  await page.screenshot({ path: out + '/shot_small.png' });

  console.log(JSON.stringify({ errors, firstShot: st, escCancelNoShot: st2 === pos2.steps, fps, finale: fin, match, aiGame, augUI }, null, 1));
  await browser.close();
  process.exit(errors.length || !Object.values(augUI).every(Boolean) || !match.aiShot || !match.timeoutFired || !aiGame.finished || fin.maxZoom < 1.5 || !fin.bannerShown || !fin.endedClean ? 1 : 0);
})();
