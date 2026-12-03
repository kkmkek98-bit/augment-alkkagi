// 증강 테스트 — node tests/augment.test.js [html] [--balance]
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(file, 'utf8');
const src = html.match(/<script id="physics">([\s\S]*?)<\/script>/)[1] + '\n' + html.match(/<script id="rules">([\s\S]*?)<\/script>/)[1];
function load() { const ctx = {}; vm.createContext(ctx); vm.runInContext(src + '\nthis.Phys=Phys;this.Rules=Rules;', ctx); return ctx; }
const { Phys: P, Rules: R } = load();
let fails = 0, shots = 0, games = 0;
function ok(c, n, i) { console.log('  ' + (c ? '✅ ' : '❌ ') + n + (i ? ' — ' + i : '')); if (!c) fails++; }
function M(extra) { return R.newMatch(Object.assign({ count: 8, seed: 3, augments: false }, extra || {})); }  // 기능 확인은 8개 배치로
function give(m, o, k) { R.grant(m, o, k); }
function clear(m, keep) { m.wd.stones.forEach(s => { if (!keep.includes(s.id)) s.out = true; }); }
function put(m, id, x, y) { const s = P.findStone(m.wd, id); s.x = x; s.y = y; s.out = false; s.vx = s.vy = 0; return s; }
const UP = { dx: 0, dy: -10000 };
const st = (m, id) => P.findStone(m.wd, id);

console.log('[5-a] 증강 선택 흐름');
{
  const m = R.newMatch({ count: 5, seed: 11 });
  const pk = m.picking;
  ok(pk && pk.offers[0].length === 3 && pk.offers[1].length === 3 && new Set(pk.offers[0]).size === 3, '시작 시 각자 3장', pk.offers[0].map(k => R.DEFS[k].tier[0] + ':' + k).join(','));
  // 카드마다 등급 운: 여러 시드에서 섞인 등급이 나오는지, 사람마다 다른지
  let mixed = 0, differ = 0, tiers = { silver: 0, gold: 0, prism: 0 };
  for (let sd = 1; sd <= 60; sd++) { const q = R.newMatch({ count: 5, seed: sd }).picking; const t0 = q.offers[0].map(k => R.DEFS[k].tier), t1 = q.offers[1].map(k => R.DEFS[k].tier);
    if (new Set(t0).size > 1) mixed++; if (t0.join() !== t1.join()) differ++; t0.concat(t1).forEach(t => tiers[t]++); }
  ok(mixed > 20 && differ > 30, '카드마다·사람마다 등급이 다르게 뜸', '60판 중 섞임 ' + mixed + ', 사람별 다름 ' + differ + ' · 비율 실버 ' + tiers.silver + '/골드 ' + tiers.gold + '/프리즘 ' + tiers.prism);
  ok(R.canShoot(m, { id: 0, ...UP, p: 500 }) === 'picking', '고르는 중엔 발사 불가');
  let sameTier = true; for (let sd = 1; sd <= 30; sd++) { const q = R.newMatch({ count: 5, seed: sd }); for (let i = 0; i < 3; i++) { const t0 = R.DEFS[q.picking.offers[0][i]].tier; const old = q.picking.offers[0][i];
      if (!R.refreshCard(q, 0, i) && (R.DEFS[q.picking.offers[0][i]].tier !== t0 || q.picking.offers[0][i] === old)) sameTier = false; } }
  ok(sameTier, '새로고침은 같은 등급 안에서 다른 카드로 (30판×3장)');
  const before = pk.offers[0][1]; ok(!R.refreshCard(m, 0, 1) && pk.offers[0][1] !== before && R.refreshCard(m, 0, 1) === 'no', '카드마다 새로고침 1회');
  R.pick(m, 0, 0); R.aiPick(m, 1);
  ok(!m.picking && m.aug[0].list.length === 1 && m.aug[1].list.length === 1, '둘 다 고르면 대국 시작');
  // 역전 증강: 알 2개 남은 사람만, 각자 한 번씩
  const m2 = R.newMatch({ count: 5, seed: 12 }); R.aiPick(m2, 0); R.aiPick(m2, 1);
  clear(m2, [0, 1, 2, 100, 101, 102]); put(m2, 0, 210, 120); put(m2, 100, 210, 60); put(m2, 101, 60, 60); put(m2, 102, 360, 60); put(m2, 1, 60, 420); put(m2, 2, 360, 420);
  R.runShot(m2, { id: 0, ...UP, p: 1000 }); shots++;
  ok(m2.picking && m2.picking.round === 2 && m2.picking.who.join() === '1' && m2.picking.done[0], '백 알 2개 남음 → 백만 역전 증강', 'who=' + (m2.picking && m2.picking.who));
  R.aiPick(m2, 1); ok(!m2.picking && m2.aug[1].list.length === 2 && m2.aug[0].list.length === 1, '백 증강 2개, 흑 1개');
  // 흑도 나중에 2개 남으면 받음, 백은 다시 안 받음
  P.findStone(m2.wd, 1).out = true; P.findStone(m2.wd, 2).out = true; put(m2, 0, 210, 400); put(m2, 1, 60, 420); put(m2, 2, 120, 420); P.findStone(m2.wd, 0).out = true;
  m2.turn = 1; const w = m2.wd.stones.find(s => s.owner === 1 && !s.out); put(m2, w.id, 300, 300);
  R.runShot(m2, { id: w.id, dx: 1, dy: 0, p: 20 }); shots++;
  ok(m2.picking && m2.picking.who.join() === '0', '이기던 흑도 2개 남으면 역전 증강', 'who=' + (m2.picking && m2.picking.who));
  R.aiPick(m2, 0); ok(m2.aug[0].list.length === 2 && m2.aug[1].list.length === 2, '각자 한 번씩만 (최대 2개)');
}

console.log('[5-b] 실버 (수치)');
{
  const m = M(); give(m, 0, 'heavy'); give(m, 0, 'big'); give(m, 1, 'small'); give(m, 0, 'slick');
  const a = st(m, 0), b = st(m, 100);
  ok(Math.abs(a.m - 5.75) < 1e-9 && Math.abs(a.r - 11.88) < 1e-9 && Math.abs(b.r - 10.12) < 1e-9 && Math.abs(a.fric - 0.9) < 1e-9, '질량·지름·마찰 반영', 'm=' + a.m + ' r=' + a.r.toFixed(2) + '/' + b.r.toFixed(2));
  give(m, 0, 'strong'); ok(Math.abs(R.maxVMul(m, 0, {}) - 1.1) < 1e-9, '강한 손가락 최대 힘 +10%');
  give(m, 0, 'timeplus'); ok(R.turnTimeFor(m) === 30, '여유 +10초');
  give(m, 0, 'absorb'); give(m, 0, 'springy'); ok(Math.abs(a.eMod + 0.05) < 1e-9, '반발 보정 합산');
}

console.log('[5-c] 골드');
{ // 쇠구슬: 샷 중 2배, 끝나면 복구
  const m = M(); give(m, 0, 'iron'); clear(m, [0, 1, 100, 101]); put(m, 0, 210, 300); put(m, 100, 210, 200); put(m, 1, 60, 420); put(m, 101, 360, 40);
  R.useAug(m, 0, 'iron'); R.shoot(m, { id: 0, ...UP, p: 600 }); const during = st(m, 0).m;
  P.step(m.wd); for (let i = 0; i < 4000 && !P.isSettled(m.wd); i++) P.step(m.wd); R.settle(m); shots++;
  ok(Math.abs(during - 10) < 1e-9 && Math.abs(st(m, 0).m - 5) < 1e-9 && m.aug[0].list[0].uses === 1, '쇠구슬 2배 → 복구, 1회 차감', during + '→' + st(m, 0).m);
}
{ // 관통샷: 첫 충돌 반발 1.0 (마찰 끄고 정면)
  const sv = [P.CFG.mu, P.CFG.linDrag]; P.CFG.mu = 0; P.CFG.linDrag = 0;
  const m = M(); give(m, 0, 'pierce'); clear(m, [0, 100]); put(m, 0, 210, 300); put(m, 100, 210, 200);
  R.useAug(m, 0, 'pierce'); R.shoot(m, { id: 0, ...UP, p: 500 }); const v0 = -st(m, 0).vy;
  for (let i = 0; i < 400 && st(m, 100).vy === 0; i++) P.step(m.wd);
  ok(Math.abs(-st(m, 100).vy / v0 - 1) < 1e-6 && Math.abs(st(m, 0).vy) < 1e-6, '관통샷: 운동량 100% 전달', (-st(m, 100).vy / v0 * 100).toFixed(1) + '%');
  P.CFG.mu = sv[0]; P.CFG.linDrag = sv[1];
}
{ // 벽: 가장자리로 쏜 알이 안 떨어짐 + 2턴 뒤 사라짐
  const m = M(); give(m, 0, 'wall'); clear(m, [0, 1, 100]); put(m, 0, 210, 120); put(m, 1, 60, 420); put(m, 100, 360, 300);
  ok(!R.useAug(m, 0, 'wall', { edge: 'top', pos: 210 }), '벽 설치');
  const r = R.runShot(m, { id: 0, ...UP, p: 1000 }); shots++;
  ok(!st(m, 0).out && st(m, 0).y >= st(m, 0).r - 0.01, '벽에 막혀 안 떨어짐', 'y=' + st(m, 0).y.toFixed(1) + 'mm');
  R.runShot(m, { id: 100, dx: 1, dy: 0, p: 50 }); shots++;
  ok(m.wd.walls.length === 0, '2턴 뒤 벽 사라짐', 'turnNo=' + m.turnNo);
}
{ // 끈끈이: 같은 샷이 덜 감
  function dist(withZone) { const m = M(); give(m, 0, 'sticky'); clear(m, [0, 100]); put(m, 0, 210, 400); put(m, 100, 30, 30);
    if (withZone) R.useAug(m, 0, 'sticky', { x: 210, y: 330 }); R.runShot(m, { id: 0, ...UP, p: 600 }); shots++; return 400 - st(m, 0).y; }
  const d0 = dist(false), d1 = dist(true); ok(d1 < d0 * 0.8, '끈끈이 구역에서 덜 미끄러짐', d0.toFixed(0) + 'mm → ' + d1.toFixed(0) + 'mm');
}
{ // 얼음·닻: 적용 후 다음 내 차례에 복구
  const m = M(); give(m, 0, 'ice'); give(m, 0, 'anchor');
  R.useAug(m, 0, 'ice', { id: 100 }); R.useAug(m, 0, 'anchor', { id: 0 });
  ok(Math.abs(st(m, 100).fric - 0.1) < 1e-9 && Math.abs(st(m, 0).m - 15) < 1e-9, '얼음 마찰 0.1 · 닻 질량 3배');
  ok(R.useAug(m, 0, 'ice', { id: 101 }) === 'used', '횟수 소진 거부');
  R.runShot(m, { id: 3, dx: 1, dy: 0, p: 30 }); R.runShot(m, { id: 103, dx: 1, dy: 0, p: 30 }); shots += 2;
  ok(Math.abs(st(m, 100).fric - 1) < 1e-9 && Math.abs(st(m, 0).m - 5) < 1e-9, '다음 내 차례에 원래대로', 'turnNo=' + m.turnNo);
}
{ // 낙하 방지·수호 결계
  const m = M(); give(m, 0, 'safety'); clear(m, [0, 1, 100]); put(m, 0, 210, 420); put(m, 1, 60, 300); put(m, 100, 210, 60);
  R.runShot(m, { id: 0, dx: 0, dy: 10000, p: 700 }); shots++;
  ok(!st(m, 0).out && m.wd.saves[0] === 0, '낙하 방지: 1번 튕겨 돌아옴');
  const m2 = M(); give(m2, 0, 'guardian'); ok(m2.wd.saves[0] === 2, '수호 결계 2회');
}
{ // 증원·부활·재배치·바꿔치기·왕알·축소
  const m = M(); give(m, 0, 'reinforce'); ok(R.alive(m, 0) === 9, '증원 +1');
  st(m, 1).out = true; st(m, 2).out = true; give(m, 0, 'revive'); ok(R.alive(m, 0) === 9, '부활 +2 (8−2+2+1)');
  const ok1 = !overlapAny(m); ok(ok1, '추가된 알 겹침 없음');
  give(m, 0, 'relocate'); ok(R.useAug(m, 0, 'relocate', { id: 0, x: 210, y: 100 }) === 'place', '재배치: 상대 진영 거부');
  ok(!R.useAug(m, 0, 'relocate', { id: 0, x: 210, y: 300 }) && st(m, 0).x === 210, '재배치: 내 진영 허용');
  give(m, 0, 'swap'); const ax = st(m, 100).x, bx = st(m, 107).x; R.useAug(m, 0, 'swap', { a: 100, b: 107 });
  ok(st(m, 100).x === bx && st(m, 107).x === ax, '바꿔치기');
  give(m, 0, 'king'); R.useAug(m, 0, 'king', { id: 4 }); ok(Math.abs(st(m, 4).r - 22) < 1e-9 && !overlapAny(m), '왕알 2배 + 겹침 해소');
  give(m, 0, 'shrink'); ok(Math.abs(st(m, 103).r - 9.35) < 1e-9, '축소 저주 −15%');
}
function overlapAny(m) { const a = m.wd.stones.filter(s => !s.out); for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (Math.hypot(a[i].x - a[j].x, a[i].y - a[j].y) < a[i].r + a[j].r - 1e-6) return true; return false; }
{ // 시간 도둑·거울·두 번·3연타
  const m = M(); give(m, 0, 'timethief'); give(m, 0, 'mirror'); give(m, 0, 'triple');
  R.useAug(m, 0, 'timethief'); R.useAug(m, 0, 'mirror'); R.useAug(m, 0, 'triple');
  for (let k = 0; k < 3; k++) { R.runShot(m, { id: k, dx: 1, dy: 0, p: 30 }); shots++; }
  ok(m.turn === 1, '3연타: 세 번 튕긴 뒤 차례 넘어감');
  ok(R.turnTimeFor(m) === 10, '시간 도둑: 상대 20→10초');
  R.shoot(m, { id: 104, dx: 5000, dy: 0, p: 300 }); ok(st(m, 104).vx < 0, '거울: 상대 다음 튕김 좌우 반전'); shots++;
}
{ // 커브·자석: 경로가 휨
  function endX(k) { const m = M(); clear(m, [0, 100]); put(m, 0, 210, 380); put(m, 100, 280, 230);
    if (k) { give(m, 0, k); R.useAug(m, 0, k, { dir: 1 }); } R.runShot(m, { id: 0, ...UP, p: 1000 }); shots++; return st(m, 0).x; }
  const x0 = endX(null), xc = endX('curve'), xm = endX('magnet');
  ok(Math.abs(xc - x0) > 20, '커브샷: 크게 휨', (xc - x0).toFixed(0) + 'mm');
  ok(xm - x0 > 5, '자석: 상대 알 쪽으로 끌림', (xm - x0).toFixed(0) + 'mm');
}

console.log('[5-d] 프리즘');
{ // 폭탄
  const m = M(); give(m, 0, 'bomb'); R.useAug(m, 0, 'bomb'); const evs = []; put(m, 3, P.findStone(m.wd, 103).x, 200);
  R.shoot(m, { id: 3, ...UP, p: 1000 }); for (let i = 0; i < 4000 && !P.isSettled(m.wd); i++) { P.step(m.wd); evs.push(...m.wd.events); m.wd.events = []; } R.settle(m); shots++;
  ok(evs.some(e => e.type === 'boom'), '폭탄: 첫 충돌에서 폭발', R.alive(m, 1) + '개 남음');
}
for (const [k, args] of [['tilt', { dir: 1 }], ['vortex', {}], ['shock', {}]]) {
  const m = M(); give(m, 0, k); const xs = m.wd.stones.map(s => s.x);
  ok(!R.useAug(m, 0, k, args) && m.pending && m.pending.effect, k + ' 발동');
  const r = R.runEffect(m); const moved = m.wd.stones.filter((s, i) => Math.abs(s.x - xs[i]) > 1).length;
  ok(!r.err && m.turn === 0 && !overlapAny(m), k + ': 끝나고 멈춤, 차례 유지', moved + '개 이동, 낙하 ' + (16 - R.alive(m, 0) - R.alive(m, 1)) + '개');
}
{ // 밸런스 가드: 시작 배치에서 판 효과 한 번으로 상대 전멸 불가 (8개 기준)
  let worst = 0, wname = '';
  for (const [k, args] of [['tilt', { dir: 0 }], ['tilt', { dir: 1 }], ['tilt', { dir: 2 }], ['tilt', { dir: 3 }], ['vortex', {}], ['shock', {}], ['collapse', {}]]) {
    for (const who of [0, 1]) { const m = M(); m.turn = who; give(m, who, k); R.useAug(m, who, k, args); R.runEffect(m);
      const lost = 8 - R.alive(m, 1 - who); if (lost > worst) { worst = lost; wname = k + JSON.stringify(args) + ' by ' + who; } }
  }
  ok(worst <= 3, '판 효과 한 번으로 상대 알 최대 손실', worst + '개 (' + wname + ')');
}
{ const m = M(); give(m, 0, 'collapse'); put(m, 100, 210, 20); R.useAug(m, 0, 'collapse'); R.runEffect(m);
  ok(m.wd.bounds.y0 === 25 && st(m, 100).out && R.alive(m, 0) === 8, '판 무너뜨리기: 상대 쪽 25mm, 그 위 알 낙하'); }
{ const m = M(); give(m, 1, 'unyielding'); clear(m, [0, 1, 100, 101]); put(m, 0, 210, 120); put(m, 101, 210, 60); put(m, 100, 60, 60); put(m, 1, 60, 420);
  R.runShot(m, { id: 0, ...UP, p: 1000 }); shots++;
  ok(Math.abs(st(m, 100).m - 15) < 1e-9 && Math.abs(st(m, 100).r - 14.3) < 1e-9, '불굴: 마지막 알 질량 3배·크기 1.3배'); }

console.log('[5-e] 증강 극한: 모든 증강을 양쪽에게 주고 1판 (AI 어려움 vs 보통)');
function playFull(seed, opt, lv) {
  const m = R.newMatch(Object.assign({ count: 5, seed, players: [{ type: 'ai', level: lv[0] }, { type: 'ai', level: lv[1] }] }, opt));
  let n = 0, err = null, hashes = [], effects = 0;
  const step = () => {
    if (m.picking) { R.aiPick(m, 0); R.aiPick(m, 1); return; }
    const lvl = m.players[m.turn].level, acts = R.aiAugments(m, lvl);
    for (const a of acts) { if (R.useAug(m, m.turn, a.key, a.args)) continue; if (m.pending && m.pending.effect) { effects++; const r = R.runEffect(m); if (r.err) err = r.err; hashes.push(P.hashWorld(m.wd)); return; } }
    if (m.over) return;
    const c = R.aiChoose(m, lvl); const r = R.runShot(m, c.inp); n++; shots++;
    if (r.err) err = r.err; hashes.push(P.hashWorld(m.wd));
  };
  let guard = 0; while (!m.over && !err && guard++ < 400) step();
  games++;
  return { m, n, err, hashes, effects, guard };
}
{
  const all = Object.keys(R.DEFS);
  const opt = { augments: false };
  const run = () => { const m0 = R.newMatch({ count: 8, seed: 77, augments: false, players: [{ type: 'ai', level: 'hard' }, { type: 'ai', level: 'normal' }] });
    all.forEach(k => { R.grant(m0, 0, k); R.grant(m0, 1, k); }); return m0; };
  const play = (m) => { let n = 0, err = null, h = [], guard = 0, eff = 0;
    while (!m.over && !err && guard++ < 400) { const lvl = m.players[m.turn].level, acts = R.aiAugments(m, lvl); let did = false;
      for (const a of acts) { if (R.useAug(m, m.turn, a.key, a.args)) continue; if (m.pending && m.pending.effect) { eff++; const r = R.runEffect(m); if (r.err) err = r.err; h.push(P.hashWorld(m.wd)); did = true; break; } }
      if (did || m.over) continue; const c = R.aiChoose(m, lvl); const r = R.runShot(m, c.inp); n++; shots++; if (r.err) err = r.err; h.push(P.hashWorld(m.wd)); }
    return { n, err, h, eff, over: m.over, m }; };
  const a = play(run()), b = play(run()); games += 2;
  const used = Object.keys(a.m.stats.augUsed[0]).length + Object.keys(a.m.stats.augUsed[1]).length;
  ok(a.over && !a.err, '끝까지 진행, 소프트락 0', a.n + '샷 + 효과 ' + a.eff + '회, 사용된 액티브 ' + used + '종, 승자 ' + (a.m.winner ? '백' : '흑'));
  ok(!overlapAny(a.m), '끝난 뒤 겹침 0');
  ok(a.h.join() === b.h.join(), '증강 포함 결정론 (같은 시드 2회 해시 일치)', a.h.length + '/' + b.h.length + '개');
}

if (process.argv.includes('--balance')) {
  console.log('[6] 밸런스 (AI 보통 vs 보통, 알 5개, 조건별 4판)');
  for (const [label, opt] of [['증강 없음', { augments: false }], ['기본 (카드별 등급 운)', {}], ['실버만', { forceTier: 'silver' }], ['전부 프리즘', { forceTier: 'prism' }]]) {
    let tot = 0, first = 0, fast = 0, eff = 0, cb = 0, cbWin = 0;
    for (let i = 0; i < 4; i++) { const g = playFull(500 + i * 13, opt, ['normal', 'normal']);
      if (!g.m.over || g.err) ok(false, label + ' 진행 오류', g.err);
      tot += g.n; eff += g.effects; if (g.m.winner === 0) first++; if (g.n <= 2) fast++;
      const c = g.m.comeback; if (c[0] !== c[1]) { cb++; if (c[g.m.winner]) cbWin++; } }
    console.log('  📊 ' + label + ': 평균 ' + (tot / 4).toFixed(1) + '샷/판, 선공(흑) 승 ' + first + '/4, 2샷 이하로 끝난 판 ' + fast + ', 판 효과 ' + eff + '회' + (opt.augments === false ? '' : ', 한쪽만 역전 증강 받은 판 ' + cb + ' 중 받은 쪽 승 ' + cbWin));
  }
}
console.log('\n결과: ' + games + '판, ' + shots + '샷, 실패 ' + fails + '건');
process.exit(fails ? 1 : 0);
