import assert from 'node:assert/strict';
import { createDie, simulate, paintTurn, topValue } from '../assets/casino_dice.js';

// node v3/tests/casino_dice.test.mjs
// どう投げても、器の底で平らに止まり、離れていて、渡された目が上を向く
let dice = [0, 1, 2].map(createDie);
let longest = 0;
for (let n = 0; n < 200; n++) {
  const speed = (n % 5) * 5;
  const { frames, faces } = simulate(dice, Math.cos(n) * speed, Math.sin(n) * speed);
  const last = frames.at(-1);
  longest = Math.max(longest, frames.length / 120);
  last.forEach(([p, q], i) => {
    const want = 1 + ((n + i * 2) % 6);
    assert.equal(topValue(q, paintTurn(want, faces[i])), want, `${n}回目の目`);
    assert.ok(Math.abs(p.y - 0.475) < 0.05, `${n}回目の高さ ${p.y}`);
    assert.ok(Math.hypot(p.x, p.z) < 1.9, `${n}回目の位置`);
    last.slice(i + 1).forEach(([o]) => assert.ok(Math.hypot(p.x - o.x, p.z - o.z) > 1.2, `${n}回目の重なり`));
  });
}
assert.ok(longest < 5, `止まるまで ${longest}秒`);
console.log(`ok - サイコロが渡された目で止まる（最長 ${longest.toFixed(1)}秒）`);
