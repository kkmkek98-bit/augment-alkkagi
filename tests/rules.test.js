// 규칙 + AI 테스트 — node tests/rules.test.js [html]
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(file, 'utf8');
const src = html.match(/<script id="physics">([\s\S]*?)<\/script>/)[1] + '\n' + html.match(/<script id="rules">([\s\S]*?)<\/script>/)[1];
const ctx = {}; vm.createContext(ctx); vm.runInContext(src + '\nthis.Phys=Phys;this.Rules=Rules;', ctx);
const { Phys: P, Rules: R } = ctx;
let fails = 0, shots = 0, games = 0;
function ok(c, n, i) { console.log('  ' + (c ? '✅ ' : '❌ ') + n + (i ? ' — ' + i : '')); if (!c) fails++; }
function clear(m, keep) { m.wd.stones.forEach(s => { if (!keep.includes(s.id)) s.out = true; }); }
function put(m, id, x, y) { const s = P.findStone(m.wd, id); s.x = x; s.y = y; s.out = false; return s; }
const UP = { dx: 0, dy: -10000 }, DOWN = { dx: 0, dy: 10000 };

console.log('[3] 규칙 테스트');
{ // 차례 아닌 알 / 상대 알 거부
  const m = R.newMatch({ count: 8, seed: 1, augments: false });
  ok(R.canShoot(m, { id: 100, ...UP, p: 500 }) === 'notyours', '상대 알 튕기기 거부');
  ok(R.canShoot(m, { id: 0, ...UP, p: 5000 }) === 'power', '힘 범위 검증');
  R.shoot(m, { id: 0, ...UP, p: 300 });
  ok(R.canShoot(m, { id: 1, ...UP, p: 300 }) === 'moving', '움직이는 중 발사 거부');
}
{ // v10: 상대 알 1개만 → 한 번 더 없음
  const m = R.newMatch({ count: 8, seed: 1, augments: false }); clear(m, [0, 1, 100, 101]);
  put(m, 0, 210, 120); put(m, 100, 210, 60); put(m, 1, 60, 400); put(m, 101, 360, 60);
  const r = R.runShot(m, { id: 0, ...UP, p: 1000 }); shots++;
  ok(r.lostOpp === 1 && r.lostMe === 0 && !r.extra && m.turn === 1, '상대 알 1개만 떨어뜨리면 차례 넘어감 (v10)', JSON.stringify(r));
}
{ // v10: 한 샷에 상대 알 2개 → 한 번 더
  let found = false;
  for (let dx = -2; dx <= 2 && !found; dx += 1) for (let p = 600; p <= 1000 && !found; p += 100) {
    const m = R.newMatch({ count: 8, seed: 1, augments: false }); clear(m, [0, 1, 100, 101, 102]);
    put(m, 0, 210 + dx, 100); put(m, 100, 198.5, 30); put(m, 101, 221.5, 30); put(m, 1, 60, 400); put(m, 102, 380, 300);
    const r = R.runShot(m, { id: 0, ...UP, p }); shots++;
    if (r.lostOpp >= 2 && r.lostMe === 0) { found = true; ok(r.extra && m.turn === 0, '한 샷에 2개 이상 떨어뜨리면 한 번 더 (v10)', 'lostOpp=' + r.lostOpp); }
  }
  if (!found) ok(false, '2개 동시 낙하 상황 재현');
}
{ // 연속 턴 옵션 끔
  const m = R.newMatch({ count: 8, seed: 1, chain: false, augments: false }); clear(m, [0, 1, 100, 101]);
  put(m, 0, 210, 140); put(m, 100, 210, 80); put(m, 101, 210, 56); put(m, 1, 60, 400); put(m, 102, 380, 300); P.findStone(m.wd, 102).out = false;
  R.runShot(m, { id: 0, ...UP, p: 900 }); shots++;
  ok(m.turn === 1, '연속 턴 끄면 차례 넘어감');
}
{ // 자살: 내 알만 떨어짐 → 턴 넘어감, 게임 계속
  const m = R.newMatch({ count: 8, seed: 1, augments: false }); clear(m, [0, 1, 100]);
  put(m, 0, 210, 420); put(m, 1, 60, 300); put(m, 100, 210, 60);
  const r = R.runShot(m, { id: 0, ...DOWN, p: 800 }); shots++;
  ok(r.lostMe === 1 && !m.over && m.turn === 1, '자살하면 내 알 잃고 차례 넘어감');
}
{ // 마지막 내 알 자살 → 패배
  const m = R.newMatch({ count: 8, seed: 1, augments: false }); clear(m, [0, 100]);
  put(m, 0, 210, 420); put(m, 100, 210, 60);
  R.runShot(m, { id: 0, ...DOWN, p: 800 }); shots++;
  ok(m.over && m.winner === 1 && m.reason === 'suicide', '마지막 알 자살은 패배');
}
{ // 상대 마지막 알 → 승리
  const m = R.newMatch({ count: 8, seed: 1, augments: false }); clear(m, [0, 1, 100]);
  put(m, 0, 210, 120); put(m, 100, 210, 60); put(m, 1, 60, 400);
  R.runShot(m, { id: 0, ...UP, p: 1000 }); shots++;
  ok(m.over && m.winner === 0 && m.reason === 'wipe', '상대 알 전멸이면 승리');
}
{ // 동시 낙하: 마지막 알끼리 → 튕긴 사람 패배
  const m = R.newMatch({ count: 8, seed: 1, augments: false }); clear(m, [0, 100]);
  put(m, 0, 210, 60); put(m, 100, 210, 35);
  let r, found = false;
  // 비스듬히 맞혀서 두 알이 함께 위쪽 가장자리 밖으로 나가는 상황 탐색
  for (let off = 8; off <= 20 && !found; off += 2) for (let p = 400; p <= 1000 && !found; p += 50) {
    const m2 = R.newMatch({ count: 8, seed: 1, augments: false }); clear(m2, [0, 100]); put(m2, 0, 210, 70); put(m2, 100, 210 + off, 30);
    r = R.runShot(m2, { id: 0, ...UP, p }); shots++;
    if (r.lostOpp === 1 && r.lostMe === 1) { found = true; ok(m2.over && m2.winner === 1 && m2.reason === 'simul', '동시 낙하 시 마지막에 튕긴 사람 패배', 'off=' + off + 'mm p=' + p); }
  }
  if (!found) ok(false, '동시 낙하 상황 재현');
}
{ // 타임아웃 입력: 결정론 + 내 알 + 약함
  const m = R.newMatch({ count: 8, seed: 99, augments: false });
  const a = R.timeoutInput(m), b = R.timeoutInput(m);
  ok(JSON.stringify(a) === JSON.stringify(b) && P.findStone(m.wd, a.id).owner === 0 && a.p <= 300 && !R.canShoot(m, a), '시간 초과 랜덤 튕김: 같은 시드 같은 결과, 내 알, 약하게', JSON.stringify(a));
}

{ // 선공 옵션
  const a = R.newMatch({ count: 5, seed: 1, augments: false, first: 1 }), b = R.newMatch({ mode: 'team', count: 5, seed: 1, augments: false, first: 1, players: [{type:'ai'},{type:'ai'},{type:'ai'},{type:'ai'}] }), c = R.newMatch({ count: 5, seed: 1, augments: false });
  ok(a.turn === 1 && R.curOwner(a) === 1 && b.turn === 1 && R.curOwner(b) === 1 && c.turn === 0, '선공 옵션: 백 먼저 (1대1·팀전), 기본은 흑');
}
console.log('[4] AI 대전 (난이도별 1판씩 끝까지 + 강약 비교 2판)');
function play(l0, l1, seed, count) {
  const m = R.newMatch({ count: count || 8, seed, augments: false, players: [{ type: 'ai', level: l0 }, { type: 'ai', level: l1 }] });
  let n = 0, err = null;
  while (!m.over && n < 300) {
    const c = R.aiChoose(m, m.players[m.turn].level);
    const r = R.runShot(m, c.inp); n++; shots++;
    if (r.err) { err = r.err; break; }
  }
  games++;
  return { m, n, err };
}
const t0 = Date.now();
for (const [lv, seed] of [['easy', 11], ['normal', 12], ['hard', 13]]) {
  const g = play(lv, lv, seed, 5);
  ok(g.m.over && !g.err, lv + ' vs ' + lv + ' 끝까지 진행 (소프트락 0)', g.n + '샷, 승자 ' + (g.m.winner === 0 ? '흑' : '백') + ' (' + g.m.reason + ')');
}
let hardWins = 0, cmpShots = 0;
for (const seed of [21, 22]) { const a = play('hard', 'easy', seed, 5); const b = play('easy', 'hard', seed + 100, 5);
  hardWins += (a.m.winner === 0) + (b.m.winner === 1); cmpShots += a.n + b.n; }
ok(hardWins >= 3, '어려움이 쉬움을 이김', '4판 중 ' + hardWins + '승');
{ const g = play('normal', 'normal', 31, 4); ok(g.m.over && !g.err, '알 4개 옵션 끝까지', g.n + '샷'); }
{ const g = play('normal', 'normal', 32, 6); ok(g.m.over && !g.err, '알 6개 옵션 끝까지', g.n + '샷'); }
{ // AI 결정론: 같은 상황 같은 선택
  const m = R.newMatch({ count: 8, seed: 5, augments: false }); const a = R.aiChoose(m, 'hard'), b = R.aiChoose(m, 'hard');
  ok(JSON.stringify(a.inp) === JSON.stringify(b.inp) && !R.canShoot(m, a.inp), 'AI 입력 유효 + 같은 시드 같은 선택');
}
{ // AI 생각 시간 (어려움)
  const m = R.newMatch({ count: 10, seed: 6, augments: false }); const s = Date.now(); R.aiChoose(m, 'hard'); const ms = Date.now() - s;
  ok(ms < 400, '어려움 AI 계산 시간', ms + 'ms (node)');
}
console.log('\n결과: ' + games + '판, ' + shots + '샷, 실패 ' + fails + '건 (' + ((Date.now() - t0) / 1000).toFixed(1) + '초)');
process.exit(fails ? 1 : 0);
