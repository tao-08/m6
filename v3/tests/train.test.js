// node v3/tests/train.test.js — 電車の運転の走りと点数（assets/train.js）
const assert = require('assert');
const { LINE, create, step, limitAt } = require('../assets/train.js');

// 手本の運転: 制限より少し下を保ち、減速度に合わせて止める
function drive({ brakeAt = 0.6, ease = true } = {}) {
  const s = create();
  while (!s.done && s.t < 600) {
    const left = LINE.stop - s.pos;
    // 先の制限に間に合う速さ（km/h）
    const limit = Math.min(limitAt(s.pos), ...LINE.limits.filter(([from]) => from > s.pos).map(([from, v]) => Math.sqrt((v / 3.6) ** 2 + 0.8 * (from - s.pos)) * 3.6)) - 3;
    const need = s.v * s.v / (2 * Math.max(0.3, left - s.v * 0.4)); // 要る減速度
    if (need > brakeAt || left < 30) s.notch = -Math.max(1, Math.min(8, Math.round(need / 0.14)));
    else if (s.v * 3.6 > limit + 1) s.notch = -6;
    else s.notch = s.v * 3.6 < limit - 2 ? 5 : 0;
    if (ease && left < 2 && s.v < 1) s.notch = -2;
    if (s.v === 0 && left > 5) s.notch = 1;
    step(s, 0.02);
  }
  return s.done;
}

const good = drive();
assert(good && !good.overrun, '手本の運転で到着できる');
assert(Math.abs(good.error) < 3, `停止位置 ${good.error}`);
assert(Math.abs(good.late) < 12, `時刻 ${good.late}`);
assert(good.total >= 700, `点数 ${good.total}`);
assert.strictEqual(good.penalty, 0);

// 止めなければ通過
const through = create();
through.notch = 5;
while (!through.done && through.t < 600) step(through, 0.02);
assert(through.done.overrun);
assert.strictEqual(through.done.total, 0);
assert(through.done.penalty > 0, '速度超過を数える');

// 手前で止まっただけでは終わらず、加速し直せる
const short = create();
short.notch = 3;
while (short.pos < 100) step(short, 0.02);
short.notch = -8;
while (short.v > 0) step(short, 0.02);
assert.strictEqual(short.done, null);

console.log('ok', JSON.stringify(good));
