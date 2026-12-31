// スネアの音の計算の確認。node v3/tests/snare_sound.test.mjs
import assert from 'node:assert/strict';
import { SNARES, PARTS, soundOf } from '../assets/snare_sound.js';
import { J, zeros, strike, modelOf } from '../assets/snare_voice.js';

const hit = { how: 'head', force: 0.6, at: 0.3, seconds: 0.4 };
const energy = (w) => w.reduce((sum, v) => sum + v * v, 0);
const peak = (w) => w.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
const finite = (w) => w.every(Number.isFinite);

/* 計算の部品 */
assert.ok(Math.abs(J(0, 2.404826)) < 1e-5);
assert.ok(Math.abs(zeros(0, 6)[1] - 5.520078) < 1e-5);
assert.ok(Math.abs(zeros(1, 3, true)[0] - 1.841184) < 1e-5);

/* 部品の表。知らない値は標準になる */
for (const [kind, snare] of Object.entries(SNARES)) {
  assert.ok(PARTS.shell[snare.shell.material] && PARTS.hoop[snare.hoop.type] && PARTS.batter[snare.batter] && PARTS.reso[snare.reso] && PARTS.wires[snare.wires], kind);
}
assert.deepEqual(soundOf('lm402', { shell: '__proto__', hoop: 'x', wires: 'toString' }), soundOf('lm402'));
assert.equal(soundOf('lm402', { wires: 'off' }).wires, null);

/* 打面の一番低い音は、実測の報告（打面だけで 188Hz。Zhao・Rossing）の近く */
const low = modelOf(soundOf('carbonply')).heads[0][0];
assert.ok(low.m === 0 && low.f > 170 && low.f < 210, `${low.f}`);

/* すべての打ち方・機種で、数が壊れず、割れない */
for (const kind of Object.keys(SNARES)) {
  for (const how of ['head', 'rim', 'rimshot']) {
    for (const force of [0, 1]) {
      const wave = strike(soundOf(kind), { how, force, at: 1, seconds: 0.3 });
      assert.ok(finite(wave) && peak(wave) > 0.001 && peak(wave) < 1, `${kind} ${how} ${force} ${peak(wave)}`);
    }
  }
}

/* すべての部品で鳴る。強く打つほど大きい。響き線を外すと音が変わる */
for (const group of ['shell', 'hoop', 'batter', 'reso', 'wires']) {
  for (const key of Object.keys(PARTS[group])) assert.ok(finite(strike(soundOf('carbonply', { [group]: key }), { ...hit, seconds: 0.1 })), `${group} ${key}`);
}
const base = strike(soundOf('carbonply'), hit);
assert.ok(energy(strike(soundOf('carbonply'), { ...hit, force: 1 })) > energy(base) * 2);
assert.ok(Math.abs(energy(strike(soundOf('carbonply', { wires: 'off' }), hit)) / energy(base) - 1) > 0.1);

/* 胴の材料の差: ヘッドを打つとごく小さく、リムでは大きい（盛らない） */
const diff = (how, a, b) => {
  const [x, y] = [a, b].map((shell) => strike(soundOf('carbonply', { shell, wires: 'off' }), { ...hit, how }));
  return energy(x.map((v, i) => v - y[i])) / energy(x);
};
assert.ok(diff('head', 'maple', 'aluminum') < 0.01);
assert.ok(diff('rim', 'maple', 'aluminum') > 0.03);

console.log('snare_sound: OK');
