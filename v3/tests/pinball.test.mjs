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

// 坂: 速い球は登りきって反対の内レーンへ、遅い球は入口へ戻る
for (const r of L.rails) {
  const g = new Game(rng);
  const x = (r.x1 + r.x2) / 2;
  field(g, x, 420, 0, -1100);
  run(g, 4, () => {});
  assert.strictEqual(seen(g, 'shot').filter((e) => e.key === r.key).length, 1, r.key);
  assert.strictEqual(seen(g, 'railEnd').length, 1, r.key);
  const h = new Game(rng);
  field(h, x, 420, 0, -420);
  run(h, 1.5);
  assert.strictEqual(seen(h, 'shot').length, 0);
}

// 任務: すべて成功させるとパレード（マルチボール）になり、終わると次の周へ
{
  const g = new Game(rng);
  for (let m = 0; m < MISSIONS.length; m++) {
    assert(g.startMission());
    const { key, goal } = g.mission;
    for (let i = 0; i < goal; i++) g.progress(key);
    assert.strictEqual(g.mission, null);
  }
  assert(g.parade > 0 && g.multi && g.fixed.every(Boolean));
  assert.strictEqual(g.extra, 2);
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
}

// 電力が切れると任務は失敗する。任務がなければ減らない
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

console.log('OK');
