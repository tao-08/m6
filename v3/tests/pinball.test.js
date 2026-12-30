// アビスダイバーの盤面とルール（assets/pinball_core.js）のテスト。node v3/tests/pinball.test.js
'use strict';
const assert = require('assert');
const P = require('../assets/pinball_core.js');

let seed = 1;
const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const run = (t, sec) => { for (let i = 0; i < sec / P.STEP; i++) t.step(); };

// 打ち出した球は盤面の外へ出ない（どの強さでも）
for (let k = 0; k <= 20; k++) {
  const t = new P.Table(rng);
  t.launch(k / 20);
  for (let i = 0; i < 480 * 20; i++) {
    t.step();
    for (const b of t.balls) assert(b.x > 0 && b.x < P.W && b.y > 0, `球が外に出た: ${b.x},${b.y}`);
  }
  assert(t.events.some((e) => e.type === 'launch'));
}

// 何もしなければ 3 球で終わる（どこかに引っかかり続けない）
{
  const t = new P.Table(rng);
  for (let i = 0; i < 480 * 600 && !t.over; i++) {
    if (t.waiting) t.launch(rng());
    t.step();
  }
  assert(t.over, '終わらない');
  assert(t.score % 50 === 0);
}

// 任務: 潜航口で始まり、目標に届くと倍率と番号が進む。5 つ成功で 3 球
{
  const t = new P.Table(rng);
  for (let m = 0; m < 5; m++) {
    assert(t.startMission());
    const { key, goal } = t.mission;
    for (let i = 0; i < goal; i++) t.progress(key);
    assert.strictEqual(t.mission, null);
    assert.strictEqual(t.done, m + 1);
  }
  assert.strictEqual(t.round, 1);
  assert.strictEqual(t.balls.length, 3);
  assert.strictEqual(t.mult, 3);
}

// 燃料が切れると任務は失敗し、任務を始められない。補給で戻る
{
  const t = new P.Table(rng);
  t.startMission();
  t.launch(0.5);
  t.fuel = 0.001;
  run(t, 0.1);
  assert(t.dark && t.mission === null && !t.startMission());
  t.refuel(10);
  assert(!t.dark && t.startMission());
}

console.log('OK');
