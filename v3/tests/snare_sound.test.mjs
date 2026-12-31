// スネアの音の計算の確認。node v3/tests/snare_sound.test.mjs
import assert from 'node:assert/strict';
import { SNARES, PARTS, TURNS, soundOf } from '../assets/snare_sound.js';
import { SNARE_AIR } from '../assets/snare_air.js';
import { studio } from '../assets/snare_room.js';
import { J, zeros, hankelSlope, strike, hear, modelOf, useAir } from '../assets/snare_voice.js';
useAir(SNARE_AIR);

const hit = { how: 'head', force: 0.6, at: 0.3, seconds: 0.4 };
const energy = (w) => w.reduce((sum, v) => sum + v * v, 0);
const peak = (w) => w.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
const finite = (w) => w.every(Number.isFinite);

/* 計算の部品 */
assert.ok(Math.abs(J(0, 2.404826)) < 1e-5);
assert.ok(Math.abs(zeros(0, 6)[1] - 5.520078) < 1e-5);
assert.ok(Math.abs(zeros(1, 3, true)[0] - 1.841184) < 1e-5);
assert.ok(Math.abs(hankelSlope(3, 40) / Math.sqrt(2 / Math.PI / 40) - 1) < 0.01);
assert.ok(Math.abs(hankelSlope(1, 0.05) / (2 / Math.PI / 0.0025) - 1) < 0.01);

/* 部品の表。知らない値は標準になる */
for (const [kind, snare] of Object.entries(SNARES)) {
  assert.ok(PARTS.shell[snare.shell.material] && PARTS.hoop[snare.hoop.type] && PARTS.batter[snare.batter] && PARTS.reso[snare.reso] && PARTS.wires[snare.wires], kind);
}
assert.deepEqual(soundOf('lm402', { shell: '__proto__', hoop: 'x', wires: 'toString' }), soundOf('lm402'));
assert.equal(soundOf('lm402', { wires: 'off' }).wires, null);

/* 打面だけの一番低い音。張り 5400N/m（低めの調律）で、実測の報告（188Hz。Zhao・Rossing）の近く */
const loose = soundOf('lm402', { batter: 'coated', hoops: { reso: false } });
loose.batter.tension = 5400;
const alone = modelOf(loose).heads[0][0];
assert.ok(alone.m === 0 && alone.f > 170 && alone.f < 205, `${alone.f}`);

/* ボルトとストレイナー。締めると高くなり、1本だけ緩めると対の振動がずれる。標準の回転数は、省いたときと同じ音 */
const all = (n) => Array(10).fill(n), one = all(TURNS.batter);
one[0] = 0;
const low = (tune) => modelOf(soundOf('lm402', { tune })).heads[0].filter((q) => q.m === 1).slice(0, 2).map((q) => q.f);
assert.ok(low({ batter: all(2.5) })[0] > low({})[0] * 1.2 && low({ batter: all(0.7) })[0] < low({})[0] * 0.8);
assert.ok(low({ batter: one })[1] - low({ batter: one })[0] > (low({})[1] - low({})[0]) * 2);
assert.deepEqual(low({ batter: all(TURNS.batter), reso: all(TURNS.reso) }), low({}));
assert.deepEqual(soundOf('lm402', { strain: 'x', tune: { batter: 'x' } }), soundOf('lm402'));
assert.equal(peak(strike(soundOf('lm402', { hoops: { batter: false } }), hit)), 0);
for (const parts of [{ tune: { batter: all(0), reso: all(0) } }, { tune: { batter: all(4), reso: all(4) } }, { hoops: { reso: false } }, { strain: 0 }, { strain: 1 }]) {
  const wave = strike(soundOf('lm402', parts), { how: 'rimshot', force: 1, at: 0.1, seconds: 0.2 });
  assert.ok(finite(wave) && peak(wave) > 0.05 && peak(wave) < 1, JSON.stringify(parts));
}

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
const quick = (wave) => wave.reduce((sum, v, i) => sum + (i ? (v - wave[i - 1]) ** 2 : 0), 0); // 高い音ほど重く数える
const later = (wave) => quick(wave.map((v, i) => (i ? v - wave[i - 1] : 0)).slice(2205, 8820)); // 打った瞬間のスティックの音を除いた、0.05〜0.2秒。倍音が混ざらないように、さらに高い音を重く数える
assert.ok(later(base) > later(strike(soundOf('carbonply', { wires: 'off' }), hit)) * 4); // スナッピーのざわつきは、6dB 以上の差になる

/* スナッピーを標準より強く張ると、打った瞬間の高い音が増え、その後は早く収まる。緩めても、標準より早くは収まらない */
const some = [0.1, 0.25, 0.4].map((at) => ({ ...hit, at, seconds: 0.8 })); // 線は打つ所で跳ね方が変わるので、3か所の平均を比べる
const pulled = (strain) => some.map((one) => strike(soundOf('lm402', { strain }), one)).map((w) => [quick(w.slice(0, 1323)), quick(w.slice(6615, 11025))]).reduce((a, b) => a.map((v, i) => v + b[i]));
const rattle = ([hitting, after]) => after / hitting, ways = [0.1, 0.5, 0.8, 1].map(pulled);
const [slack, usual, firm, tight] = ways.map(rattle);
assert.ok(slack > usual * 0.9 && usual > firm * 1.5 && usual > tight * 1.5, `${slack} ${usual} ${firm} ${tight}`);
assert.ok(ways[3][0] > ways[1][0] * 1.3, `${ways[3][0]} ${ways[1][0]}`);

/* どの締め具合でも、鳴り続けて大きくならない */
for (const [batter, reso] of [[0, 0], [0.3, 4], [4, 0.5], [4, 4]]) {
  const wave = strike(soundOf('lm402', { wires: 'off', tune: { batter: all(batter), reso: all(reso) } }), { force: 1, at: 0, seconds: 0.5 });
  assert.ok(finite(wave) && energy(wave.slice(-4410)) < energy(wave.slice(0, 4410)) / 10, `${batter} ${reso}`);
}

/* 胴の材料の差: ヘッドを打つと 1dB より小さい（盛らない） */
const loud = (shell) => 10 * Math.log10(energy(strike(soundOf('carbonply', { shell, wires: 'off' }), hit)));
assert.ok(Math.abs(loud('maple') - loud('brass')) < 1);

/* 部屋の反射: 吸音したスタジオなので、直接の音より小さく、0.1秒でほぼ消える。足しても長さは同じで、左右が違う */
const room = studio(44100), all4 = room.flatMap(({ up, down }) => [up, down]);
assert.ok(all4.every(finite) && energy(room[0].up) + energy(room[0].down) < 0.5);
assert.ok(energy(room[0].down.slice(4410)) < energy(room[0].down) / 1000);
const [left, right] = hear(soundOf('lm402'), hit, 44100, room), dry = strike(soundOf('lm402'), hit);
assert.ok(finite(left) && left.length === dry.length && left.some((v, i) => v !== right[i]));
assert.ok(energy(left) > energy(dry) * 0.6 && energy(left) < energy(dry) * 1.7);

/* 外の空気の表: 一番低い振動は、上下のヘッドで打ち消し合って、片面だけより逃げにくい */
const lowest = modelOf(soundOf('lm402'));
assert.ok(lowest.cross[0][2] > lowest.heads[0][0].resist * 0.2 && lowest.cross[0][2] < lowest.heads[0][0].resist);

/* スナッピーの計算の細かさ: 計算の刻みを半分にしても、音の減り方が変わらない */
const level = (rate) => { const w = strike(soundOf('lm402'), { ...hit, seconds: 0.5 }, rate); return [0, 0.05, 0.1].map((t) => 10 * Math.log10(energy(w.slice(t * rate, (t + 0.05) * rate)) / rate)); };
const [coarse, fine] = [44100, 88200].map(level);
assert.ok(coarse.every((v, i) => Math.abs(v - fine[i]) < 2.5), `${coarse} ${fine}`);

console.log('snare_sound: OK');
