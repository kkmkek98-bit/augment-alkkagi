// 물리 단위 테스트 — node tests/physics.test.js [html경로]
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(file, 'utf8');

let fails = 0, shotsTotal = 0;
function ok(cond, name, info) {
  if (cond) console.log('  ✅ ' + name + (info ? ' — ' + info : ''));
  else { fails++; console.log('  ❌ ' + name + (info ? ' — ' + info : '')); }
}

// 1. 문법 검사: 모든 <script> 블록 파싱
console.log('[1] 문법 검사');
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].filter(m => !/\ssrc=/.test(m[0]));
let parseErr = 0;
scripts.forEach((m, i) => { try { new vm.Script(m[1], { filename: 'script' + i }); } catch (e) { parseErr++; console.log('    ' + e.message); } });
ok(parseErr === 0, '스크립트 ' + scripts.length + '개 파싱', '오류 ' + parseErr + '건');

const physSrc = html.match(/<script id="physics">([\s\S]*?)<\/script>/)[1];
function loadPhys() { const ctx = {}; vm.createContext(ctx); vm.runInContext(physSrc + '\nthis.Phys=Phys;', ctx); return ctx.Phys; }
const P = loadPhys();
const R = P.STONE_R;

function runUntilSettled(wd, maxT, onStep) {
  const maxSteps = Math.round(maxT / P.CFG.dt);
  for (let i = 0; i < maxSteps; i++) { if (P.isSettled(wd)) return i; P.step(wd); if (onStep) onStep(wd); }
  return -1;
}

// 2-a. 정면 충돌
console.log('[2-a] 정면 충돌 (같은 질량)');
{
  const saved = { mu: P.CFG.mu, ld: P.CFG.linDrag };
  P.CFG.mu = 0; P.CFG.linDrag = 0;
  const wd = P.createWorld();
  const a = P.makeStone(1, 0, 210, 300), b = P.makeStone(2, 1, 210, 200);
  wd.stones.push(a, b);
  P.shoot(wd, { id: 1, dx: 0, dy: -10000, p: 1000 });
  const v0 = -a.vy, p0 = a.m * a.vy + b.m * b.vy;
  let hit = false;
  for (let i = 0; i < 2000 && !hit; i++) { P.step(wd); if (wd.events.some(e => e.type === 'hit')) hit = true; wd.events = []; }
  const p1 = a.m * a.vy + b.m * b.vy;
  const ratio = -b.vy / v0, keep = -a.vy / v0;
  ok(hit, '충돌 발생');
  ok(Math.abs(p1 - p0) < 1e-6 * Math.abs(p0), '운동량 보존', '오차 ' + Math.abs(p1 - p0).toExponential(2));
  ok(ratio > 0.9 && ratio <= 1, '맞은 알이 속도 대부분을 받음', (ratio * 100).toFixed(1) + '% (이론 ' + ((1 + P.CFG.e) / 2 * 100).toFixed(1) + '%)');
  ok(Math.abs(keep) < 0.1, '친 알은 거의 멈춤', (keep * 100).toFixed(1) + '%');
  ok(Math.abs(a.w) < 1e-9 && Math.abs(b.w) < 1e-9, '정면 충돌은 회전 없음');
  P.CFG.mu = saved.mu; P.CFG.linDrag = saved.ld;
}

// 2-b. 비스듬한 충돌 → 회전 발생
console.log('[2-b] 비스듬한 충돌 → 회전');
{
  const wd = P.createWorld();
  const a = P.makeStone(1, 0, 210, 300), b = P.makeStone(2, 1, 222, 200);
  wd.stones.push(a, b);
  P.shoot(wd, { id: 1, dx: 0, dy: -10000, p: 800 });
  let w = 0;
  for (let i = 0; i < 400; i++) { P.step(wd); if (wd.events.some(e => e.type === 'hit')) { w = Math.max(Math.abs(a.w), Math.abs(b.w)); break; } wd.events = []; }
  ok(w > 1 && w < 200, '회전이 생기되 과하지 않음', w.toFixed(1) + ' rad/s');
}

// 2-c. 가장자리: 중심 기준 판정
console.log('[2-c] 가장자리 판정 (중심 기준)');
{
  const wd = P.createWorld();
  const a = P.makeStone(1, 0, 2, 200); wd.stones.push(a);  // 반 이상 걸쳐 있지만 중심은 판 안
  P.step(wd); ok(!a.out, '반쯤 걸린 알은 버팀');
  const b = P.makeStone(2, 0, 30, 320); wd.stones.push(b);
  P.shoot(wd, { id: 2, dx: -10000, dy: 0, p: 300 });
  runUntilSettled(wd, 10); ok(b.out, '판 밖으로 나간 알은 낙하 처리');
}

// 2-d ~ 2-f. 터널링 / 겹침 / 정지 — 최대 힘 1,000샷
console.log('[2-d] 터널링·겹침·정지 — 최대 힘 1000샷 (무작위 배치)');
{
  const rnd = P.rng(4242);
  let tunnels = 0, overlapsEnd = 0, overlapsDuring = 0, notStopped = 0, ghost = 0, maxSettle = 0, hits = 0;
  for (let shot = 0; shot < 1000; shot++) {
    const wd = P.createWorld();
    const n = 6 + Math.floor(rnd() * 20);
    let id = 0, tries = 0;
    while (wd.stones.length < n && tries < 5000) {
      tries++;
      const x = 15 + rnd() * (P.BOARD_W - 30), y = 15 + rnd() * (P.BOARD_H - 30);
      if (wd.stones.every(s => (s.x - x) ** 2 + (s.y - y) ** 2 >= (2 * R + 0.5) ** 2)) wd.stones.push(P.makeStone(id++, id % 2, x, y));
    }
    // 가끔 일부러 딱 붙은 줄 (뉴턴 요람)
    if (shot % 10 === 0) { wd.stones.length = 0; for (let k = 0; k < 8; k++) wd.stones.push(P.makeStone(k, k % 2, 210, 400 - k * 2 * R)); }
    const sh = wd.stones[Math.floor(rnd() * wd.stones.length)];
    const ang = rnd() * Math.PI * 2;
    // 가장 가까운 알을 정조준하는 샷도 섞음
    let dx = Math.round(Math.cos(ang) * 10000), dy = Math.round(Math.sin(ang) * 10000);
    if (shot % 3 === 0) { let best = null, bd = 1e9; wd.stones.forEach(s => { if (s === sh) return; const d = (s.x - sh.x) ** 2 + (s.y - sh.y) ** 2; if (d < bd) { bd = d; best = s; } });
      if (best) { const L = Math.sqrt(bd); dx = Math.round((best.x - sh.x) / L * 10000); dy = Math.round((best.y - sh.y) / L * 10000); } }
    P.shoot(wd, { id: sh.id, dx, dy, p: 1000 });
    shotsTotal++;
    let prev = wd.stones.map(s => ({ x: s.x, y: s.y }));
    const steps = runUntilSettled(wd, 15, w => {
      const hitPairs = new Set();
      w.events.forEach(e => { if (e.type === 'hit') { hits++; hitPairs.add(Math.min(e.a, e.b) + ':' + Math.max(e.a, e.b)); } });
      w.events = [];
      const st = w.stones;
      for (let i = 0; i < st.length; i++) {
        const A = st[i];
        if (!A.out && (A.x < 0 || A.x > P.BOARD_W || A.y < 0 || A.y > P.BOARD_H)) ghost++;
        for (let j = i + 1; j < st.length; j++) {
          const B = st[j]; if (A.out || B.out) continue;
          const d = Math.hypot(A.x - B.x, A.y - B.y);
          if (d < A.r + B.r - 1e-3) overlapsDuring++;
          if (hitPairs.has(Math.min(A.id, B.id) + ':' + Math.max(A.id, B.id))) continue;
          // 이번 스텝 직선 이동 중 최소 거리 (충돌 없이 관통했는지)
          const px = prev[j].x - prev[i].x, py = prev[j].y - prev[i].y;
          const qx = (B.x - A.x) - px, qy = (B.y - A.y) - py;
          const qq = qx * qx + qy * qy; let t = qq > 0 ? -(px * qx + py * qy) / qq : 0; t = Math.max(0, Math.min(1, t));
          const md = Math.hypot(px + qx * t, py + qy * t);
          if (md < A.r + B.r - 0.05) tunnels++;
        }
      }
      prev = st.map(s => ({ x: s.x, y: s.y }));
    });
    if (steps < 0) notStopped++; else maxSettle = Math.max(maxSettle, steps * P.CFG.dt);
    const act = wd.stones.filter(s => !s.out);
    for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++)
      if (Math.hypot(act[i].x - act[j].x, act[i].y - act[j].y) < 2 * R - 1e-6) overlapsEnd++;
  }
  ok(tunnels === 0, '알끼리 관통', tunnels + '건 (충돌 ' + hits + '회 검사)');
  ok(ghost === 0, '경계 밖인데 낙하 안 된 알', ghost + '건');
  ok(overlapsDuring === 0, '진행 중 겹침 (허용 1µm)', overlapsDuring + '건');
  ok(overlapsEnd === 0, '시뮬 끝 겹친 쌍', overlapsEnd + '건');
  ok(notStopped === 0, '15초 안에 완전 정지', '미정지 ' + notStopped + '건, 최장 ' + maxSettle.toFixed(2) + '초');
}

// 2-g. 결정론
console.log('[2-g] 결정론 (같은 입력 2회 + 새 엔진 인스턴스)');
{
  const P2 = loadPhys();
  function playSeq(PP, seed) {
    const wd = PP.createWorld(); PP.setup1v1(wd, 8); const r = PP.rng(seed); const hashes = [];
    for (let k = 0; k < 40; k++) {
      const alive = wd.stones.filter(s => !s.out); if (!alive.length) break;
      const s = alive[Math.floor(r() * alive.length)];
      PP.shoot(wd, { id: s.id, dx: Math.round((r() * 2 - 1) * 10000) || 1, dy: Math.round((r() * 2 - 1) * 10000), p: 200 + Math.floor(r() * 801) });
      for (let i = 0; i < 240 * 15 && !PP.isSettled(wd); i++) PP.step(wd);
      wd.events = []; hashes.push(PP.hashWorld(wd));
    }
    return hashes;
  }
  let same = 0, total = 0;
  for (let seed = 1; seed <= 5; seed++) { const h1 = playSeq(P, seed), h2 = playSeq(P2, seed); total += h1.length; shotsTotal += h1.length * 2;
    for (let i = 0; i < h1.length; i++) if (h1[i] === h2[i]) same++; }
  ok(same === total, '샷마다 최종 위치 해시 일치', same + '/' + total);
}

// 2-h. 입력 검증
console.log('[2-h] 입력 검증');
{
  const wd = P.createWorld(); P.setup1v1(wd, 8);
  ok(P.shoot(wd, { id: 0, dx: 0, dy: 0, p: 500 }) === 'dir', '방향 0 거부');
  ok(P.shoot(wd, { id: 0, dx: 1, dy: 0, p: 5000 }) === 'power', '힘 범위 초과 거부');
  ok(P.shoot(wd, { id: 0, dx: 0.5, dy: 0, p: 500 }) === 'notint', '정수 아닌 입력 거부');
  ok(P.shoot(wd, { id: 999, dx: 1, dy: 0, p: 500 }) === 'stone', '없는 알 거부');
}

console.log('\n결과: 샷 ' + shotsTotal + '회, 실패 ' + fails + '건');
process.exit(fails ? 1 : 0);
