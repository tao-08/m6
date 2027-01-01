// ミッドナイトパークの物理とルール（assets/pinball/game.js）のテスト。node v3/tests/pinball.test.mjs
import assert from 'node:assert';
import { Game, STEP, MISSIONS, SHOTS, POWER_MAX } from '../assets/pinball/game.js';
import * as L from '../assets/pinball/layout.js';

let seed = 1;
const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const run = (g, sec, each) => { for (let i = 0; i < sec / STEP && !g.over; i++) { g.step(); if (each) each(); } };
const field = (g, x, y, vx, vy) => { g.balls = [{ mode: 'field', ...g.at(x, y, vx, vy) }]; return g.balls[0]; };
const seen = (g, type) => g.events.filter((e) => e.type === type);

// 打ち出した球は、どの強さでも盤面の外へ出ない
for (let k = 0; k <= 10; k++) {
  const g = new Game(rng);
  g.launch(k / 10);
  run(g, 12, () => { for (const b of g.balls) assert(b.x > 0 && b.x < L.W && b.y > 0, `外に出た ${b.x},${b.y}`); });
}

// 触らなければ必ず終わる。点数は 10 点単位（lib/pinball.php が確かめる）
for (let k = 0; k < 6; k++) {
  const g = new Game(rng);
  run(g, 600, () => { if (g.waiting) g.launch(rng()); });
  assert(g.over, '終わらない');
  assert.strictEqual(g.score % 10, 0);
}

// 坂: 速い球は登りきり、左は内レーン、右は賞品台へ。遅い球は入口へ戻る
for (const r of L.rails) {
  const g = new Game(rng);
  const x = (r.x1 + r.x2) / 2;
  field(g, x, 420, 0, -1100);
  run(g, 4, () => {});
  assert.strictEqual(seen(g, 'shot').filter((e) => e.key === r.key).length, 1, r.key);
  assert.strictEqual(seen(g, 'railEnd').length, 1, r.key);
  if (r.key === 'rampR') assert(g.ride && g.balls[0].mode === 'ride', '右の坂から賞品台へ');
  else assert(seen(g, 'roll').some((e) => e.key === 'inL'), '左の坂から内レーンへ戻る');
  const h = new Game(rng);
  field(h, x, 420, 0, -420);
  run(h, 1.5);
  assert.strictEqual(seen(h, 'shot').length, 0);
}

// 賞品台: フリッパーを押したところの賞品をもらい、上のレーンへ降りる。押さなくても終わる
for (const push of [true, false]) {
  const g = new Game(rng);
  const b = field(g, 240, 200, 0, 0);
  g.board(b);
  run(g, 0.5);
  const want = g.ride.list[g.ride.slot][0];
  if (push) g.flip(0, true);
  run(g, push ? 0.01 : 5);
  assert(!g.ride && b.mode === 'field' && b.y > 0);
  if (push) assert.strictEqual(seen(g, 'prize')[0].name, want);
}

// 左の周回は、強さによらず上の 3 レーンに落ちる
for (let v = 700; v <= 1800; v += 100) {
  const g = new Game(rng);
  field(g, 35, 430, 0, -v);
  run(g, 3, () => { if (seen(g, 'lane').length) g.over = true; });
  assert(seen(g, 'lane').length, `左の周回 ${v}`);
}

// 周回の効果。内レーンを通った直後は 2 倍
{
  const g = new Game(rng);
  g.shot('orbitL', 0, 0);
  assert.strictEqual(g.bonusX, 2);
  g.boost = 5;
  g.shot('orbitL', 0, 0);
  assert.strictEqual(g.bonusX, 4);
  const before = g.jackpot;
  g.shot('orbitR', 0, 0);
  assert.strictEqual(g.jackpot, before + 25000);
}

// 右の外レーン: POWER の 3 枚で点き、落ちた球を打ち直せる
{
  const g = new Game(rng);
  for (let i = 0; i < 3; i++) g.hitCell(i);
  assert(g.relaunch);
  field(g, 438, 880, 0, 200);
  run(g, 0.3);
  assert(g.waiting && !g.relaunch);
}

// ミッション: すべて成功させるとパレード（マルチボール）になり、終わると次の周へ
{
  const g = new Game(rng);
  for (let m = 0; m < MISSIONS.length; m++) {
    assert(g.startMission());
    const { key, goal } = g.mission;
    for (let i = 0; i < goal; i++) g.progress(key);
    assert.strictEqual(g.mission, null);
    if (m === MISSIONS.length / 2 - 1) { // 半分で一度パレード。復旧した分は残る
      assert(g.parade > 0 && g.multi);
      g.endParade();
      assert(g.lap === 0 && g.fixed.filter(Boolean).length === MISSIONS.length / 2);
    }
  }
  assert(g.parade > 0 && g.multi && g.fixed.every(Boolean));
  assert.strictEqual(g.extra, 3);
  assert(!g.startMission());
  g.endParade();
  assert(g.lap === 1 && !g.fixed.some(Boolean));
}

// マルチボール: 4 本の道でジャックポット、そろうとお化け屋敷でスーパー
{
  const g = new Game(rng);
  for (let i = 0; i < 3; i++) g.enterHaunt();
  assert(g.multi);
  for (const s of SHOTS) g.shot(s, 0, 0);
  assert.strictEqual(seen(g, 'jackpot').length, 4);
  g.enterHaunt();
  assert.strictEqual(seen(g, 'super').length, 1);
  // 2 球になったらスーパーは消えて、道が点き直す
  for (const s of SHOTS) g.shot(s, 0, 0);
  assert(g.multi.super);
  g.saveLeft = 0;
  g.pending = [{ t: 1 }];
  g.balls = [{}, {}];
  g.drain(g.balls[0]);
  assert(!g.multi.super && g.multi.lit.rampL);
  for (const s of SHOTS) g.shot(s, 0, 0);
  assert(!g.multi.super && g.multi.lit.rampL);
}

// LUCK をそろえると次のミラーハウスで抽選、提灯をそろえると花火タイム。鏡に入った球はもう片方から出る
{
  const g = new Game(rng);
  for (let i = 0; i < 4; i++) g.hitTarget(i);
  assert(g.lucky);
  const b = field(g, L.MIRRORS.mirrorLow.x, L.MIRRORS.mirrorLow.y, 0, 100);
  run(g, 0.65);
  assert(!g.lucky && b.mode === 'field' && b.y < 200, '鏡の出口');
  assert.strictEqual(seen(g, 'lottery').length, 1);
  g.frenzy = 0;
  for (let i = 4; i < 8; i++) g.hitTarget(i);
  assert(g.frenzy > 0);
}

// どの的も、正面から当たれば反応する
L.TARGETS.forEach((t, i) => {
  if (t.z) return; // 宙の的はコースターで点ける
  const g = new Game(rng);
  const [dx, dy] = [t.x2 - t.x1, t.y2 - t.y1];
  const len = Math.hypot(dx, dy);
  for (const s of [-1, 1]) field(g, (t.x1 + t.x2) / 2 - (dy / len) * 18 * s, (t.y1 + t.y2) / 2 + (dx / len) * 18 * s, (dy / len) * 400 * s, -(dx / len) * 400 * s), run(g, 0.05);
  assert(seen(g, 'target').some((e) => e.i === i), `的 ${i}`);
});

// 電力が切れるとミッションは失敗する。ミッションがなければ減らない
{
  const g = new Game(rng);
  g.launch(1);
  run(g, 1);
  assert.strictEqual(g.power, POWER_MAX);
  g.startMission();
  g.power = 0.01;
  run(g, 0.1);
  assert(g.mission === null && seen(g, 'fail').length === 1);
}

// スキルショット: 点滅中のレーンに最初に入ると 100,000 点。レーンの高さより下に戻ったら終わり
{
  const g = new Game(rng);
  g.skill = 1;
  field(g, L.LANES[1].x, 70, 0, 60);
  run(g, 0.4);
  assert.strictEqual(seen(g, 'skill')[0].n, 100000);
  const h = new Game(rng);
  h.skill = 1;
  field(h, 140, 100, 0, 200);
  run(h, 0.2);
  assert.strictEqual(h.skill, -1);
  for (const p of [0, 0.5, 1]) {
    const w = new Game(rng);
    w.launch(p);
    run(w, 4);
    assert(w.waiting || w.skill === -1, `打ち出し ${p} で点滅が残る`);
  }
}

// 回る板は左右で別々に回る
{
  const g = new Game(rng);
  const s = L.SPINNERS[1];
  field(g, (s.x1 + s.x2) / 2, s.y + 5, 0, -900);
  run(g, 0.2);
  assert(g.spin[1] > 0 && g.spin[0] === 0 && g.spinAngle[0] === 0);
}

// 赤いコースター（左の坂）で、その上の提灯が点く
{
  const g = new Game(rng);
  g.shot('rampR', 0, 0);
  assert.strictEqual(g.targets[4], false);
  g.shot('rampL', 0, 0);
  g.shot('rampL', 0, 0);
  assert.deepStrictEqual(g.targets.slice(4), [true, false, false, false]);
}

console.log('OK');
