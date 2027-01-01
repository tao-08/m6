// node v3/tests/train_sound.test.js — 電車の運転で、いつ何を鳴らすか（assets/train_sound.js）
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { cues, clip, covered, COVERS, SOON } = require('../assets/train_sound.js');
const { LINES, create, step } = require('../assets/train.js');

// 眺めの橋の位置と、ずれていないこと
const seen = ['train_view3d.js', 'train_view3d_east.js', 'train_view3d_tokyo.js', 'train_view3d_nakano.js'].flatMap((f) => {
  const src = fs.readFileSync(path.join(__dirname, '../assets', f), 'utf8');
  return JSON.parse(src.match(/const COVERS = (\[\[.*?\]\]);/)[1]).map(([a, b]) => [a, b]);
});
assert.deepStrictEqual(COVERS, seen, '橋の位置は眺めと同じ');

const first = LINES[0].legs.find((l) => l.start === 0);
assert(covered(first, 3200), 'トンネルは響く');
assert(!covered(first, 100), '外は響かない');
const local = LINES.find((l) => l.back).legs;
assert(covered(local[0], -7570) && covered(local[0], -5600), '各駅停車は、快速と同じ橋を反対から通る');
assert(!covered(local[0], -2850), '中野の側の橋とは混ざらない');
const lid = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/train_view3d_yoyogi.js'), 'utf8').match(/const COVER = (\[.*?\]);/)[1]);
const last = local[local.length - 1];
assert(covered(last, -lid[1]) && covered(last, -lid[0]) && !covered(last, -lid[1] - 1) && !covered(last, -lid[0] + 1), '新宿の手前の覆いは眺めと同じ');

// 1区間を走ると、放送は1回ずつ、ドアが閉まる音は1回、継ぎ目は 25m ごと
LINES.forEach((l) => l.legs.forEach((leg) => {
  const s = create(2.5, leg);
  const memo = {};
  const count = {};
  for (let i = 0; i < 30000 && !s.done && s.pos < leg.stop - 10; i++) {
    s.notch = s.v * 3.6 < 40 ? 5 : 0;
    step(s, 0.02);
    cues(memo, s).forEach((c) => {
      count[c] = (count[c] || 0) + 1;
      if (c === 'soon') assert(leg.stop - s.pos <= SOON);
    });
  }
  assert.strictEqual(count.doorClose, 1);
  assert.strictEqual(count.next, 1);
  assert.strictEqual(count.soon, 1);
  assert(Math.abs(count.joint - (leg.stop - leg.start) / 25) <= 3, `継ぎ目 ${count.joint}`);
}));

// どの停車駅にも、放送の音声が2本ある
LINES.forEach((l) => l.legs.forEach((leg) => ['next', 'soon'].forEach((kind) => {
  const file = path.join(__dirname, '../assets/train_sound', `${clip(kind, leg)}.mp3`);
  assert(fs.existsSync(file), `${leg.to} の ${kind} がある`);
})));

// ブレーキは強めた瞬間だけ
const memo = {};
const s = { line: first, pos: 100, v: 10, notch: 0, door: 0 };
cues(memo, s);
const brake = (notch) => { s.notch = notch; return cues(memo, s).includes('brake'); };
assert(brake(-2), '強めた');
assert(!brake(-2), '同じ');
assert(!brake(-1), 'ゆるめた');
assert(brake(-4), 'また強めた');
console.log('ok');
