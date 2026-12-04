// 멀티 테스트: 로컬 PeerServer + 방장 + 참가자 2명 (팀전, 빈자리 AI)
// node tests/multi.test.js <html> <캡처폴더>   (PUPPETEER_PATH, peer·peerjs 설치 필요)
'use strict';
const path = require('path'), fs = require('fs'), http = require('http');
const PP = process.env.PUPPETEER_PATH || 'puppeteer-core';
const puppeteer = require(PP);
const NM = require.resolve(PP).slice(0, require.resolve(PP).indexOf('node_modules') + 12);
const { ExpressPeerServer } = require(NM + '/peer'); const express = require(NM + '/express');
const file = path.resolve(process.argv[2]), out = process.argv[3] || '.';
let fails = 0; const ok = (c, n, i) => { console.log('  ' + (c ? '✅ ' : '❌ ') + n + (i ? ' — ' + i : '')); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const app = express(); const psrv = app.listen(9123, '127.0.0.1'); app.use('/alk', ExpressPeerServer(psrv, { path: '/' })); const ps = psrv;
  const srv = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(fs.readFileSync(file)); }).listen(8123, '127.0.0.1');
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-features=WebRtcHideLocalIpsWithMdns', '--autoplay-policy=no-user-gesture-required'] });
  const PJ = fs.readFileSync(NM + '/peerjs/dist/peerjs.min.js', 'utf8');
  const errors = {};
  async function open(name, url, cid) {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport({ width: 1600, height: 1000 });
    await page.setRequestInterception(true);
    page.on('request', r => { const u = r.url(); if (u.includes('peerjs.min.js')) r.respond({ status: 200, contentType: 'application/javascript', body: PJ });
      else if (u.startsWith('http://localhost')) r.continue(); else r.abort(); });
    errors[name] = errors[name] || [];
    page.on('pageerror', e => errors[name].push(e.message));
    page.on('dialog', d => d.accept());
    await page.evaluateOnNewDocument((c) => { window.__autoplay = true; if (c) sessionStorage.setItem('alk_cid', c); }, cid || null);
    await page.goto(url, { waitUntil: 'load' }); await sleep(400);
    await page.evaluate(n => { document.getElementById('nameIn').value = n; }, name);
    return { page, ctx };
  }
  const base = 'http://localhost:8123/index.html?peerhost=localhost&peerport=9123&peerpath=/alk';
  const H = await open('방장', base);
  // 방 목록이 뜰 때까지 (빈 방 확인)
  let empty3 = false; for (let i = 0; i < 30 && !empty3; i++) { await sleep(300); empty3 = await H.page.evaluate(() => !!document.querySelector('.room.empty[data-room="3"]')); }
  ok(empty3, '방 목록 1~10번방 표시, 3번방 비었음');
  await H.page.screenshot({ path: out + '/multi_rooms.png' });
  await H.page.click('.room[data-room="3"]');
  let link = ''; for (let i = 0; i < 40 && !link; i++) { await sleep(200); link = await H.page.evaluate(() => window.__game.Net.peer && window.__game.Net.peer.open ? document.getElementById('lobbyLink').value : ''); }
  ok(!!link && link.includes('room=3'), '빈 방 눌러서 방장 되기 + 초대 링크', link.replace(/peerhost.*$/, '…'));
  await H.page.click('.seg[data-k="lmode"] button[data-v="team"]');
  const C1 = await open('철수', link), C2 = await open('영희', link);
  let open3 = false; for (let i = 0; i < 30 && !open3; i++) { await sleep(300); open3 = await C1.page.evaluate(() => !!document.querySelector('.room.open.invited[data-room="3"]')); }
  ok(open3, '참가자 화면: 3번방 "대기 중" 표시 + 초대받은 방 강조', await C1.page.evaluate(() => document.querySelector('.room[data-room="3"]').innerText.replace(/\n/g, ' ')));
  await C1.page.click('.room[data-room="3"]'); await sleep(800);
  for (let i = 0; i < 30; i++) { await sleep(300); if (await C2.page.evaluate(() => !!document.querySelector('.room.open[data-room="3"]'))) break; }
  await C2.page.click('.room[data-room="3"]');
  let slots = 0; for (let i = 0; i < 40 && slots < 3; i++) { await sleep(250); slots = await H.page.evaluate(() => window.__game.Net.lobby.slots.filter(Boolean).length); }
  ok(slots === 3, '참가자 2명 입장 (팀전 4자리 중 1자리 AI)', slots + '명');
  await C1.page.evaluate(() => { document.getElementById('lobbyChatIn').value = '안녕!'; document.getElementById('lobbyChatIn').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); });
  await sleep(500);
  ok(await C2.page.evaluate(() => document.getElementById('lobbyChat').textContent.includes('안녕!')), '채팅이 다른 참가자에게 전달');
  await H.page.screenshot({ path: out + '/multi_lobby.png' });
  const order0 = await H.page.evaluate(() => window.__game.Net.lobby.slots.map(x => x && x.name).join());
  await H.page.click('#btnSwap'); await sleep(400);
  const swapped = await C1.page.evaluate(() => window.__game.Net.lobby.slots.map(x => x && x.name).join());
  ok(swapped !== order0 && /^철수,방장/.test(swapped), '흑백 바꾸기 → 참가자 화면에도 반영', order0 + ' → ' + swapped);
  await H.page.click('#btnSwap'); await sleep(300);
  await H.page.click('.seg[data-k="lfirst"] button[data-v="1"]'); await H.page.click('.seg[data-k="lboard"] button[data-v="pillar"]'); await sleep(300);
  await H.page.click('#btnLobbyStart');
  await sleep(1500);
  const started = await Promise.all([H, C1, C2].map(x => x.page.evaluate(() => window.__game.mode === 'match' && !!window.__game.m)));
  ok(started.every(Boolean), '방장이 시작 → 전원 대국 화면');
  const firsts = await Promise.all([H, C1, C2].map(x => x.page.evaluate(() => window.__game.Rules.curOwner(window.__game.m))));
  ok(firsts.every(f => f === 1), '선공 옵션 "백 먼저" → 전원 백 선공', JSON.stringify(firsts));
  const bds = await Promise.all([H, C1, C2].map(x => x.page.evaluate(() => window.__game.m.board + ':' + window.__game.world.walls.filter(w => w.fixed).length)));
  ok(bds.every(b => b === 'pillar:4'), '판 옵션 "기둥" → 전원 같은 판', JSON.stringify(bds));
  if (process.env.DBG){ for (let k=0;k<6;k++){ await sleep(2000); for (const [nm,x] of [['H',H],['C1',C1],['C2',C2]]) console.log(nm, await x.page.evaluate(() => { const g=window.__game, m=g.m; return JSON.stringify({mode:g.mode, turn:m.turn, pend:!!m.pending, pick:m.picking&&{who:m.picking.who,done:m.picking.done}, shots:m.shots, players:m.players.map(p=>p.type+':'+(p.cid||'')), me:g.Net.myCid, q:g.Net.queue.length, ap:g.Net.applied, seq:g.Net.seq, ov:document.getElementById('overlay').className}); })); } console.log(JSON.stringify(errors)); process.exit(0); }
  // 몇 샷 진행
  const settled = async (p) => p.page.evaluate(() => window.__game.Net.settleNo);
  for (let i = 0; i < 60; i++) { await sleep(1000); if (await settled(H) >= 8) break; }
  await C1.page.screenshot({ path: out + '/multi_client.png' });
  const hl = await Promise.all([H, C1, C2].map(x => x.page.evaluate(() => window.__game.Net.hashLog)));
  const n0 = Math.min(hl[0].length, hl[1].length, hl[2].length) - 1; let same = 0, cmp = 0;
  for (let k = 1; k <= n0; k++) { cmp++; if (hl[0][k] === hl[1][k] && hl[0][k] === hl[2][k]) same++; }
  ok(cmp >= 5 && same === cmp, '매 샷 끝 해시가 전원 동일', same + '/' + cmp + '회');
  const mm = await Promise.all([C1, C2].map(x => x.page.evaluate(() => window.__game.Net.mismatches)));
  ok(mm[0] + mm[1] === 0, '보정(스냅샷) 필요했던 어긋남', (mm[0] + mm[1]) + '건');
  // 끊김 → AI 인계
  const c2cid = await C2.page.evaluate(() => window.__game.Net.myCid);
  const c2pi = await H.page.evaluate(c => window.__game.m.players.findIndex(p => p.cid === c), c2cid);
  await C2.ctx.close();
  let taken = false; const t0 = Date.now();
  for (let i = 0; i < 20 && !taken; i++) { await sleep(1000); taken = await H.page.evaluate(pi => window.__game.m.players[pi].type === 'ai' && window.__game.m.players[pi].dc, c2pi); }
  ok(taken, '참가자 끊김 → AI 인계', ((Date.now() - t0) / 1000).toFixed(1) + '초 만에');
  const s1 = await settled(H); for (let i = 0; i < 20; i++) { await sleep(1000); if (await settled(H) > s1 + 1 || await H.page.evaluate(() => window.__game.m.over)) break; }
  ok(await settled(H) > s1 || await H.page.evaluate(() => window.__game.m.over), '인계 후 경기 계속 진행');
  // 재접속 → 사람으로 복귀 + 상태 동기화
  const C2b = await open('영희', link, c2cid);
  for (let i = 0; i < 30; i++) { await sleep(300); if (await C2b.page.evaluate(() => !!document.querySelector('.room[data-room="3"]:not(.empty)') && !document.querySelector('.room[data-room="3"] small').textContent.includes('확인'))) break; }
  await C2b.page.evaluate(() => { window.__game && 0; }); await C2b.page.evaluate(() => { document.querySelector('.room[data-room="3"]').click(); });
  let back = false; for (let i = 0; i < 20 && !back; i++) { await sleep(500); back = await H.page.evaluate(pi => window.__game.m.players[pi].type === 'human' && !window.__game.m.players[pi].dc, c2pi); }
  ok(back, '재접속 → 다시 사람 차례로 복귀');
  await sleep(500);
  const hs = await Promise.all([H, C2b].map(x => x.page.evaluate(() => window.__game.Rules.matchHash(window.__game.m))));
  for (let i = 0; i < 30; i++) { const a = await settled(H); if (a > 0) break; await sleep(500); }
  // 재접속 뒤 다음 정착 해시 비교
  const sA = await settled(H); for (let i = 0; i < 40; i++) { await sleep(1000); if (await settled(H) >= sA + 2 || await H.page.evaluate(() => window.__game.m.over)) break; }
  const hA = await H.page.evaluate(() => window.__game.Net.hashLog), hB = await C2b.page.evaluate(() => window.__game.Net.hashLog);
  if (process.env.DBG2) console.log(JSON.stringify(hA.map((x,i)=>i+':'+x+(hB[i]!==undefined?(hB[i]===x?' =':' ≠'+hB[i]):''))), await C2b.page.evaluate(()=>JSON.stringify({mm:window.__game.Net.mismatches, hh:window.__game.Net.hostHashes}))); 
  let c2 = 0, s2 = 0; for (let k = 1; k < Math.min(hA.length, hB.length); k++) if (hB[k] !== undefined && hB[k] !== null) { c2++; if (hA[k] === hB[k]) s2++; }
  for (let i = 0; i < 20; i++) { const busy = await Promise.all([H, C2b].map(x => x.page.evaluate(() => !!window.__game.m.pending))); if (!busy[0] && !busy[1]) break; await sleep(500); }
  const fin = await Promise.all([H, C2b].map(x => x.page.evaluate(() => window.__game.Rules.matchHash(window.__game.m))));
  ok((c2 >= 1 ? s2 === c2 : fin[0] === fin[1]), '재접속한 참가자 상태 동기화 (스냅샷 직후 + 이후)', '이후 해시 ' + s2 + '/' + c2 + '회, 현재 ' + (fin[0] === fin[1] ? '일치' : '불일치') + ' (스냅샷 ' + (await C2b.page.evaluate(() => window.__game.Net.snaps)) + '번)');
  // 끝까지
  for (let i = 0; i < 150; i++) { await sleep(1000); if (await H.page.evaluate(() => window.__game.m.over)) break; }
  await sleep(4000);
  const overs = await Promise.all([H, C1, C2b].map(x => x.page.evaluate(() => [window.__game.m.over, window.__game.m.winner])));
  ok(overs.every(o => o[0]) && overs.every(o => o[1] === overs[0][1]), '경기 끝 + 전원 같은 승자', JSON.stringify(overs));
  await C1.page.screenshot({ path: out + '/multi_result.png' });
  const errCount = Object.values(errors).reduce((a, b) => a + b.length, 0);
  ok(errCount === 0, '콘솔(페이지) 오류', errCount + '건 ' + JSON.stringify(errors).slice(0, 300));
  console.log('\n결과: 정착 ' + (await settled(H)) + '회, 실패 ' + fails + '건');
  await browser.close(); srv.close(); ps.close && ps.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
