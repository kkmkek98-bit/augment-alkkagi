// 팀전·난전·직렬화 테스트 — node tests/modes.test.js [html]
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(file, 'utf8');
const src = html.match(/<script id="physics">([\s\S]*?)<\/script>/)[1] + '\n' + html.match(/<script id="rules">([\s\S]*?)<\/script>/)[1];
const ctx = {}; vm.createContext(ctx); vm.runInContext(src + '\nthis.Phys=Phys;this.Rules=Rules;', ctx);
const { Phys: P, Rules: R } = ctx;
let fails = 0, shots = 0, games = 0;
function ok(c, n, i) { console.log('  ' + (c ? '✅ ' : '❌ ') + n + (i ? ' — ' + i : '')); if (!c) fails++; }
function overlap(m) { const a = m.wd.stones.filter(s => !s.out); for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (Math.hypot(a[i].x - a[j].x, a[i].y - a[j].y) < a[i].r + a[j].r - 1e-6) return true; return false; }
function inside(m) { return m.wd.stones.every(s => s.x > s.r && s.x < 420 - s.r && s.y > s.r && s.y < 450 - s.r); }
function play(m, maxSteps) {
  let n = 0, err = null, order = [], guard = 0;
  while (!m.over && !err && guard++ < (maxSteps || 500)) {
    if (m.picking) { m.picking.who.forEach(pi => R.aiPick(m, pi)); continue; }
    const pi = m.turn, lvl = m.players[pi].level || 'normal';
    const acts = R.aiAugments(m, lvl); let eff = false;
    for (const a of acts) { if (R.useAug(m, pi, a.key, a.args)) continue; if (m.pending && m.pending.effect) { const r = R.runEffect(m); if (r.err) err = r.err; eff = true; break; } }
    if (eff || m.over) continue;
    order.push(pi);
    const c = R.aiChoose(m, lvl); const r = R.runShot(m, c.inp); n++; shots++;
    if (r.err) err = r.err;
    if (overlap(m)) err = 'overlap';
  }
  games++;
  return { n, err, order };
}
const AI = l => ({ type: 'ai', level: l });

console.log('[7-a] 팀전 2대2');
{
  const m = R.newMatch({ mode: 'team', seed: 5, augments: false, chain: false, players: [AI('normal'), AI('normal'), AI('hard'), AI('easy')] });
  ok(m.nO === 2 && m.players.map(p => p.owner).join() === '0,1,0,1' && R.alive(m, 0) === 5 && R.alive(m, 1) === 5, '팀이 같은 색 알 5개 공유, 순서 A1·B1·A2·B2');
  const g = play(m);
  const seq = g.order.slice(0, 8).join('');
  ok(m.over && !g.err, '끝까지 진행 (소프트락 0)', g.n + '샷, 승리 ' + (m.winner ? '백팀' : '흑팀') + ', 순서 ' + seq + '…');
  ok(/^(0123)+/.test(g.order.slice(0, 4).join('')), '차례 A1→B1→A2→B2 (연속 턴 끔)');
}
{ // 팀 패시브 공유
  const m = R.newMatch({ mode: 'team', seed: 6, augments: false, players: [AI('normal'), AI('normal'), AI('normal'), AI('normal')] });
  R.grant(m, 2, 'heavy'); ok(P.findStone(m.wd, 0).m > 5.7 && P.findStone(m.wd, 100).m === 5, '팀원(A2)의 묵직한 알이 팀 알 전체에 적용');
  }
{ const m = R.newMatch({ mode: 'team', seed: 7, players: [AI('normal'), AI('hard'), AI('normal'), AI('hard')] });
  ok(m.picking && m.picking.who.length === 4, '팀전 증강: 4명 각자 선택'); const g = play(m); ok(m.over && !g.err, '팀전 + 증강 끝까지', g.n + '샷'); }

console.log('[7-b] 난전 3~6인');
for (const n of [3, 4, 5, 6]) {
  const players = []; for (let i = 0; i < n; i++) players.push(AI(['easy', 'normal', 'hard'][i % 3]));
  const m = R.newMatch({ mode: 'ffa', seed: 40 + n, augments: n % 2 === 0, players });
  ok(m.nO === n && m.count === R.ffaCount(n) && !overlap(m) && inside(m), n + '인: 색 ' + n + '개, 1인 ' + m.count + '개, 겹침·판 밖 없음');
  const g = play(m, 800);
  const elimOk = m.eliminated.filter(Boolean).length === n - 1;
  ok(m.over && !g.err && elimOk, n + '인 끝까지 (탈락 ' + (n - 1) + '명, 승자 1명)', g.n + '샷' + (m.augOn ? ' · 증강 켬' : ''));
  // 탈락자 차례 건너뛰기 확인: 탈락 후 순서에 그 사람이 없어야 함 (간접: 마지막 10샷 중 탈락자 없음)
}
{ // 난전 탈락 → 차례 건너뜀
  const m = R.newMatch({ mode: 'ffa', seed: 9, augments: false, players: [AI('normal'), AI('normal'), AI('normal')] });
  m.wd.stones.forEach(s => { if (s.owner === 1) s.out = true; });
  const s0 = m.wd.stones.find(s => s.owner === 0); R.runShot(m, { id: s0.id, dx: 1, dy: 0, p: 20 }); shots++;
  ok(m.eliminated[1] && m.turn === 2 && !m.over, '난전: 탈락한 색은 차례 건너뜀', 'turn=' + m.turn);
}

console.log('[7-c] 직렬화 (멀티 스냅샷 보정용)');
{
  const m = R.newMatch({ mode: 'ffa', seed: 77, players: [AI('normal'), AI('normal'), AI('normal'), AI('normal')] });
  m.picking.who.forEach(pi => R.aiPick(m, pi));
  for (let i = 0; i < 6; i++) { if (m.picking) m.picking.who.forEach(pi => R.aiPick(m, pi)); if (m.over) break; const c = R.aiChoose(m, 'normal'); R.runShot(m, c.inp); shots++; }
  if (m.picking) m.picking.who.forEach(pi => R.aiPick(m, pi));
  const copy = R.deserialize(R.serialize(m));
  ok(R.matchHash(copy) === R.matchHash(m), '직렬화 후 해시 동일', R.matchHash(m));
  const c1 = R.aiChoose(m, 'normal'), c2 = R.aiChoose(copy, 'normal');
  const r1 = R.runShot(m, c1.inp), r2 = R.runShot(copy, c2.inp); shots += 2;
  ok(!r1.err && !r2.err && m.shots === 7, '이어 친 샷 정상', 'shots=' + m.shots);
  ok(R.matchHash(copy) === R.matchHash(m), '복원한 상태에서 이어서 쳐도 결과 동일', R.matchHash(m));
}
console.log('[7-d] 판 모양 (v14)');
{
  const inB = m => { const b = m.wd.bounds; return m.wd.stones.every(s => s.x - s.r >= b.x0 && s.x + s.r <= b.x1 && s.y - s.r >= b.y0 && s.y + s.r <= b.y1); };
  const inHole = m => m.wd.stones.some(s => (m.wd.holes || []).some(h => Math.hypot(s.x - h.x, s.y - h.y) < h.r + s.r));
  for (const bd of Object.keys(R.BOARDS)) {
    for (const cfg of [{ mode: '1v1', players: [AI('easy'), AI('easy')] }, { mode: 'ffa', players: [AI('easy'), AI('easy'), AI('easy'), AI('easy'), AI('easy'), AI('easy')] }]) {
      const m = R.newMatch(Object.assign({ board: bd, seed: 11, augments: false }, cfg));
      ok(m.board === bd && inB(m) && !overlap(m) && !inHole(m), R.BOARDS[bd].name + ' ' + cfg.players.length + '인 배치: 판 안·겹침 없음·구멍 밖');
    }
    const m = R.newMatch({ board: bd, seed: 21, players: [AI('normal'), AI('normal')] });
    const g = play(m, 300); ok(m.over && !g.err, R.BOARDS[bd].name + ' AI 1판 끝까지 (증강 켬)', g.n + '샷' + (g.err ? ' err=' + g.err : ''));
  }
  // 구멍: 굴러 들어가면 낙하
  let m = R.newMatch({ board: 'hole', seed: 3, augments: false, players: [AI('easy'), AI('easy')] });
  let s0 = m.wd.stones.find(s => s.owner === m.players[m.turn].owner && s.x > 150 && s.x < 270) || m.wd.stones.find(s => s.owner === m.players[m.turn].owner);
  const h = m.wd.holes[0], L = Math.hypot(h.x - s0.x, h.y - s0.y);
  R.runShot(m, { id: s0.id, dx: Math.round((h.x - s0.x) / L * 10000), dy: Math.round((h.y - s0.y) / L * 10000), p: 800 }); shots++;
  ok(P.findStone(m.wd, s0.id).out, '구멍 판: 구멍으로 굴러간 알은 떨어짐');
  // 기둥: 정면으로 맞으면 튕겨 나옴 (기둥 통과 X)
  m = R.newMatch({ board: 'pillar', seed: 3, augments: false, players: [AI('easy'), AI('easy')] });
  const st = m.wd.stones.find(s => s.owner === m.players[m.turn].owner); st.x = 210; st.y = 330;
  R.runShot(m, { id: st.id, dx: 0, dy: -10000, p: 700 }); shots++;
  ok(!st.out && st.y > 225 + 70, '기둥 판: 기둥에 막혀 반대편으로 못 넘어감', 'y=' + st.y.toFixed(1));
  // 직렬화에 판 정보 유지
  const c = R.deserialize(R.serialize(m)); ok(c.board === 'pillar' && c.wd.walls.filter(w => w.fixed).length === 4 && R.matchHash(c) === R.matchHash(m), '판 정보 직렬화 유지');
  m = R.newMatch({ board: 'narrow', seed: 3, augments: false, players: [AI('easy'), AI('easy')] });
  const sn = m.wd.stones.filter(s => s.owner === m.players[m.turn].owner).sort((a, b) => b.x - a.x)[0]; R.runShot(m, { id: sn.id, dx: 10000, dy: 0, p: 1000 }); shots++;
  ok(P.findStone(m.wd, sn.id).out, '좁은 판: 옆 경계(x 345mm) 넘으면 낙하');
}
console.log('\n결과: ' + games + '판, ' + shots + '샷, 실패 ' + fails + '건');
process.exit(fails ? 1 : 0);
