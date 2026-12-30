// node v3/tests/train.test.js — 電車の運転の走りと点数（assets/train.js）
const assert = require('assert');
const { LINES, LINE, create, step, limitAt, ahead, act } = require('../assets/train.js');

// 手本の運転: 制限より少し下を保ち、減速度に合わせて止める
function drive({ brakeAt = 0.6, ease = true, leg = LINE } = {}) {
  const s = create(0, leg);
  while (!s.done && s.t < 600) {
    const left = leg.stop - s.pos;
    // 先の制限に間に合う速さ（km/h）
    const limit = Math.min(limitAt(s.pos, leg), ...leg.limits.filter(([from]) => from > s.pos).map(([from, v]) => Math.sqrt((v / 3.6) ** 2 + 0.8 * (from - s.pos)) * 3.6)) - 3;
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
LINES.forEach((l) => l.legs.forEach((leg, i) => {
  if (i) assert.strictEqual(leg.start, l.legs[i - 1].stop, '区間がつながっている');
  const r = drive({ leg });
  console.log(leg.to, JSON.stringify(r));
  assert(r && !r.overrun && Math.abs(r.error) < 3 && Math.abs(r.late) < 12 && r.penalty === 0 && r.total >= 700, `${leg.to} に手本の運転で到着できる`);
}));
assert(good && !good.overrun, '手本の運転で到着できる');
assert(Math.abs(good.error) < 3, `停止位置 ${good.error}`);
assert(Math.abs(good.late) < 12, `時刻 ${good.late}`);
assert(good.total >= 700, `点数 ${good.total}`);
assert.strictEqual(good.penalty, 0);

// 加速し続けると非常停止装置が働き、持ち点が尽きて打ち切り
const through = create();
let tripped = false;
while (!through.done && through.t < 900) {
  if (!through.ats) through.notch = 5;
  step(through, 0.02);
  tripped = tripped || through.ats;
}
assert(tripped, '非常停止装置が働く');
assert.strictEqual(through.done.total, 0);
assert(through.done.penalty > 0, '速度超過を数える');

// 出発の合図より前の加速は減点で、動かない
const door = create(2.5);
door.notch = 5;
step(door, 1);
assert.strictEqual(door.pos, 0);
assert.strictEqual(door.bonus, -20);

// 客扱いで停まっている間は、時間も位置も進まない
const rest = create(20, LINES[0].legs[LINES[0].legs.indexOf(LINE) + 1]);
for (let i = 0; i < 19 * 50; i++) step(rest, 0.02);
assert(rest.door > 0 && rest.t === 0 && rest.pos === 3700 && rest.life === 100);

// 喚呼は手前の範囲で 1 回だけ（今の区間では使わないので、ここで位置を入れる）
LINE.checks.push(500);
const call = create();
assert.strictEqual(act(call, 'checks'), false);
call.pos = LINE.checks[0] - 100;
assert.strictEqual(ahead(call, 'checks'), LINE.checks[0]);
assert.strictEqual(act(call, 'checks'), true);
assert.strictEqual(act(call, 'checks'), false);
assert.strictEqual(call.bonus, 10);

// 手前で止まっただけでは終わらず、加速し直せる
const short = create();
short.notch = 3;
while (short.pos < 100) step(short, 0.02);
short.notch = -8;
while (short.v > 0) step(short, 0.02);
assert.strictEqual(short.done, null);

// 次に通過する駅は、過ぎたら次へ移り、停車駅の前ではなくなる
const { nextPass } = require('../assets/train.js');
assert.strictEqual(nextPass(0)[0], '代々木');
assert.strictEqual(nextPass(700)[0], '千駄ヶ谷');
assert.strictEqual(nextPass(2400), undefined);

// 駅名標。停まる駅と通過する駅は、画像に絵があり、となりの駅も分かる
const sign = require('../assets/train_view3d_sign.js');
LINES.forEach((l) => l.legs.forEach((leg) => {
  const line = l.back ? 'JB' : 'JC';
  [[leg.from, line], [leg.to, line], ...leg.passing.map(([n]) => [n, 'JB'])].forEach(([name, code]) => {
    assert(sign.around(name, code) && sign.spot(name, code, true, true), `${name} の ${code} の駅名標`);
  });
}));
Object.entries(sign.FACES).forEach(([line, names]) => names.forEach((n) => assert(sign.around(n, line), `${n} が ${line} の並びにある`)));
// 画像は、並びから決まる大きさと同じ（駅を足したら tools/train_sign/make.js で作り直す）
const webp = require('node:fs').readFileSync(`${__dirname}/../assets/train_sign.webp`);
assert.strictEqual(webp.toString('latin1', 12, 16), 'VP8L');
const bits = webp.readUInt32LE(21);
assert.deepStrictEqual([(bits & 0x3fff) + 1, (bits >>> 14 & 0x3fff) + 1], sign.IMAGE);
assert.deepStrictEqual(sign.around('四ツ谷', 'JC').map(([n]) => n), ['新宿', '四ツ谷', '御茶ノ水']);
assert.deepStrictEqual(sign.around('千駄ヶ谷', 'JB').map(([n]) => n), ['代々木', '千駄ケ谷', '信濃町']);

// 停止位置の目盛り: 停止線は近づくほど ◀ に寄り、目盛りは広がる
const { gaugeScale, GAUGE_M } = require('../assets/train.js');
let prev = { offset: Infinity, px: 0 };
for (const d of [GAUGE_M, 50, 10, 2, 0.5]) {
  const { px, minor, major } = gaugeScale(d, 200);
  assert(d * px < prev.offset && px > prev.px, `目盛り ${d}m`);
  assert(minor * px >= 4 && major >= minor, `刻み ${d}m`);
  prev = { offset: d * px, px };
}
assert.strictEqual(Math.round(GAUGE_M * gaugeScale(GAUGE_M, 200).px), 200);
assert.strictEqual(gaugeScale(0, 200).px, gaugeScale(-0.5, 200).px);

// 画面側も読み込みで止まらない（宣言していない変数などを見つける。DOM は何でも受ける身代わり）
const fs = require('node:fs');
const fake = () => new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : (k in t && k !== 'name' && k !== 'length' ? t[k] : (t[k] = fake()))),
  apply: () => fake(),
  construct: () => fake(),
});
const env = {
  document: fake(), window: fake(), localStorage: fake(), screen: fake(), gameEnd: fake(),
  trainView: () => ({ load() {}, size() {}, draw() {} }), trainView3d: () => new Promise(() => {}), URL, requestAnimationFrame() {}, setTimeout() {}, trainSound: fake(),
  ResizeObserver: class { constructor(cb) { cb(); } observe() {} },
};
new Function(...Object.keys(env), fs.readFileSync(`${__dirname}/../assets/train.js`, 'utf8'))(...Object.values(env));

// 立体で描けない端末の平面の眺めも、どの区間でも作れて描ける
const flat = new Function('g', 'LINE', `${fs.readFileSync(`${__dirname}/../assets/train_view.js`, 'utf8')}; return trainView(g, LINE);`);
LINES.forEach((l) => l.legs.forEach((leg) => {
  const v = flat(fake(), leg);
  v.size(640, 400);
  [leg.start, (leg.start + leg.stop) / 2, leg.stop - 60].forEach((pos) => v.draw(pos, 36000));
}));

console.log('ok', JSON.stringify(good));
