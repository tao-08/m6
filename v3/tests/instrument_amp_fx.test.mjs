/* アンプのリバーブ・揺れ・コーラス・ブライト。実行: node v3/tests/instrument_amp_fx.test.mjs */
import assert from 'node:assert/strict';
import { AIR, AMPS, airOf, createAmp, createProcessor, createVolume, jcChorus, jcClock, jcSway, springs, twinSway, voxSway } from '../assets/instrument_amp.js';

const RATE = 48000, FINE = RATE * 2, sine = (f, i, rate = RATE) => Math.sin(2 * Math.PI * f * i / rate);
const near = (got, want, part, what) => assert.ok(Math.abs(got - want) <= part * Math.abs(want), `${what}: ${got}（図は ${want}）`);
const play = (kind, knobs, { f = 440, size = 0.03, seconds = 0.3, stop = seconds } = {}) => {
  const n = RATE * seconds | 0, left = new Float32Array(n), right = new Float32Array(n);
  createProcessor(kind, knobs, RATE).process(Float32Array.from({ length: n }, (_, i) => (i < stop * RATE ? size * sine(f, i) : 0)), left, right);
  return { left, right };
};
const level = (w, from = 0, to = w.length) => Math.sqrt(w.subarray(from * RATE | 0, to * RATE | 0).reduce((s, v) => s + v * v, 0) / ((to - from) * RATE));
/** 短い区切りごとの大きさと高さのずれ（セント） */
const follow = (w, f, from) => {
  const n = Math.round(RATE / f * Math.ceil(f / 60)), sizes = [], cents = [];
  let last = null;
  for (let s = from * RATE | 0; s + n < w.length; s += n) {
    let [c, q] = [0, 0];
    for (let i = s; i < s + n; i++) { c += w[i] * Math.cos(2 * Math.PI * f * i / RATE); q += w[i] * sine(f, i); }
    const at = Math.atan2(q, c); sizes.push(Math.hypot(c, q));
    if (last !== null) { let d = at - last; d -= 2 * Math.PI * Math.round(d / 2 / Math.PI); cents.push(1200 * Math.log2(1 - d / (2 * Math.PI * n / RATE * f))); }
    last = at;
  }
  return { db: 20 * Math.log10(Math.max(...sizes) / Math.min(...sizes)), cents: Math.max(...cents) - Math.min(...cents) };
};
/** 周期（秒）と幅 */
const wave = (read, run, seconds) => {
  const w = []; for (let i = 0; i < FINE * seconds; i++) { run(); if (i > FINE * seconds / 3) w.push(read()); }
  let [top, low] = [-Infinity, Infinity]; for (const v of w) { top = Math.max(top, v); low = Math.min(low, v); }
  const ups = []; for (let i = 1; i < w.length; i++) if (w[i - 1] <= (top + low) / 2 && w[i] > (top + low) / 2) ups.push(i);
  return { period: (ups.at(-1) - ups[0]) / (ups.length - 1) / FINE, swing: top - low };
};
createAmp('fender', {}, FINE);

/* JC-120 のコーラス: 図に書いてある、発振の周期と大きさ、時計の速さ、1kHz の大きさ */
{
  const at = (knobs, seconds) => { const s = jcSway(FINE); s.turn(knobs); return wave(() => s.ramp, () => s.run(), seconds); };
  const [chorus, slow, fast] = [at({ sway: 2 }, 6), at({ sway: 1, speed: 0, depth: 1 }, 3), at({ sway: 1, speed: 1, depth: 1 }, 2)];
  near(chorus.period, 1.2, 0.15, 'コーラスの周期'); near(chorus.swing, 10, 0.1, 'コーラスの大きさ');
  near(slow.period, 0.5, 0.1, 'ビブラートの遅い側'); near(slow.swing, 10, 0.1, 'ビブラートの大きさ'); near(fast.period, 0.12, 0.25, 'ビブラートの速い側'); near(fast.swing, 13, 0.05, 'ビブラートの大きさ');
  assert.ok(1e6 / jcClock(12.5) < 2.5 && 1e6 / jcClock(12.5) > 1.5, '時計の速い側（図は 2.5μs）'); near(1e6 / jcClock(2.7), 12, 0.12, '時計の遅い側');
  const unit = jcChorus(FINE); let [top, late] = [0, []]; unit.sway.turn({ sway: 2 });
  for (let i = 0; i < FINE * 1.2; i++) { const y = unit.run(0.3465 * sine(1000, i, FINE)); if (i > FINE / 10) { top = Math.max(top, y); late.push(unit.delay); } }
  near(top * 2, 9.79, 0.15, 'コーラスの出口（Vpp）');
  assert.ok(late.reduce((m, v) => Math.min(m, v), 1) < 1.5e-3 && late.reduce((m, v) => Math.max(m, v), 0) > 5e-3, '遅れの幅');
  const same = play('jc', {}), two = play('jc', { sway: 2 }, { seconds: 1.6 });
  assert.deepEqual(same.left, same.right, 'コーラスなしなのに左右が違う');
  assert.ok(follow(two.right, 440, 0.2).cents > 20 && follow(two.right, 440, 0.2).cents > 1.5 * follow(two.left, 440, 0.2).cents, '右だけが揺れる');
  console.log('  ok   JC-120 のコーラス: 周期・電圧・時計の速さが図と合い、右だけが揺れる');
}

/* 2つのスピーカーの音は、空気の中で混ざる: 反対側は遅れて小さく、高い音ほど左右に分かれる */
{
  const far = (f) => { const air = airOf(FINE); let [own, other] = [0, 0]; for (let i = 0; i < FINE * 0.4; i++) { air.run(sine(f, i, FINE), 0); if (i > FINE * 0.2) { own += air.left ** 2; other += air.right ** 2; } } return 10 * Math.log10(own / other); };
  const [low, high] = [far(100), far(4000)];
  near(low, 6, 0.1, '低い音の左右の差（dB）'); assert.ok(high > 15, `高い音の左右の差 ${high}`);
  const air = airOf(FINE); for (let i = 0; i < FINE * 0.1; i++) air.run(0, 0);
  let first = 0; for (let i = 0; !first; i++) { air.run(i ? 0 : 1, 0); if (Math.abs(air.right) > 1e-6) first = i; } near(first / FINE, 0.198 / 343, 0.03, '遅れ');
  const n = RATE * 0.4, x = Float32Array.from({ length: n }, (_, i) => 0.03 * sine(440, i)), [a, b] = [new Float32Array(n), new Float32Array(n)], p = createProcessor('jc', {}, RATE);
  let jump = 0; for (let s = 0; s < n; s += 128) { if (s === 128 * 60) p.turn({ sway: 2 }); if (s === 128 * 110) p.turn({ sway: 0 }); p.process(x.subarray(s, s + 128), a.subarray(s, s + 128), b.subarray(s, s + 128)); }
  const steep = (w, from, to) => { let m = 0; for (let i = from; i < to; i++) m = Math.max(m, Math.abs(w[i] - 2 * w[i - 1] + w[i - 2])); return m; };
  for (const w of [a, b]) jump = Math.max(jump, steep(w, 128 * 58, n) / steep(w, 128 * 40, 128 * 58));
  assert.ok(jump < 3, `切り替えで音が飛ぶ ${jump}`); assert.deepEqual(a.subarray(128 * 135), b.subarray(128 * 135), '切った後も左右が違う');
  console.log('  ok   2つのスピーカーの音は、遅れて混ざり、高い音ほど左右に分かれる');
}

/* Twin と AC30 の揺れ */
{
  const s = twinSway(FINE); s.turn({ speed: 0.5, depth: 1 }); let [sum, n] = [new Float64Array(8), 0];
  for (let i = 0; i < FINE * 3; i++) { s.run(); if (i > FINE) { n++; for (let q = 1; q < 8; q++) sum[q] += s.circuit.x[q]; } }
  near(sum[2] / n, 300, 0.1, 'V5 の板'); near(sum[3] / n, 2, 0.15, 'V5 のカソード'); near(sum[6] / n, 380, 0.1, 'ネオン管の側の板');
  for (const [make, low, high] of [[(k) => { const t = twinSway(FINE); t.turn({ ...k, depth: 1 }); return [() => t.ohm, () => t.run()]; }, 3, 13], [(k) => { const v = voxSway(FINE, 215); v.turn(k); return [() => v.one, () => v.run()]; }, 4, 11]]) {
    const [slow, fast] = [0, 1].map((speed) => 1 / wave(...make({ speed }), 3).period);
    assert.ok(slow > low && fast < high && fast > 1.5 * slow, `揺れの速さ ${slow}〜${fast}Hz`);
  }
  const twin = [0, 0.5, 1].map((depth) => follow(play('fender', { depth }, { seconds: 0.8 }).left, 440, 0.2).db);
  assert.ok(twin[0] < 0.3 && twin[1] > 1 && twin[2] > 6, `INTENSITY ${twin}`);
  const [off, vib, trem] = [0, 1, 2].map((sway) => follow(play('vox', { jack: 'vib1', sway }, { seconds: 0.8, f: 330 }).left, 330, 0.2));
  assert.ok(off.db < 0.3 && off.cents < 2 && vib.cents > 40 && trem.db > vib.db + 3 && trem.cents < vib.cents, `AC30 ${JSON.stringify([off, vib, trem])}`);
  console.log('  ok   Twin・AC30 の揺れ: 電圧が図と合い、Twin と TREM は大きさ、VIB は高さが主に揺れる');
}

/* バネ: 片道の時間、鳴り終わるまで、高い音ほど遅い */
{
  const s = springs(RATE, { times: [33e-3, 41e-3], decay: 3.4 }), h = new Float32Array(RATE * 2); for (let i = 0; i < h.length; i++) h[i] = s.run(i ? 0 : 1);
  assert.ok(level(h, 0, 0.02) < 1e-3 * level(h, 0.03, 0.06), '着くのが早すぎる');
  near(60 / (20 * Math.log10(level(h, 0.4, 0.6) / level(h, 1.4, 1.6))), 3.4, 0.15, '鳴り終わるまでの秒');
  const one = springs(RATE, { times: [33e-3], decay: 0.05 }), arrive = (f) => { let [sum, all] = [0, 0]; for (let i = 0; i < RATE * 0.25; i++) { const y = one.run(i < RATE * 0.01 ? Math.sin(Math.PI * i / RATE / 0.01) ** 2 * sine(f, i) : 0) ** 2; sum += y * i; all += y; } for (let i = 0; i < RATE; i++) one.run(0); return sum / all / RATE - 0.005; };
  const [low, mid, high] = [400, 2000, 3400].map(arrive);
  assert.ok(low < mid && mid < high && high > 1.2 * low, `高い音ほど遅く着く ${[low, mid, high]}`); near(mid, 33e-3, 0.15, '2kHz の片道');
  for (const kind of ['fender', 'jc']) {
    const tail = [0, 0.5, 1].map((reverb) => level(play(kind, { reverb }, { size: 0.1, seconds: 0.6, stop: 0.3 }).left, 0.4, 0.6));
    assert.ok(tail[0] < 0.02 * tail[1] && tail[1] < tail[2], `${kind}: 残響のつまみ ${tail}`);
  }
  console.log('  ok   バネの残響: 片道の時間と長さが公表値と合い、高い音ほど遅れて着く');
}

/* ブライト: 音量が低いほど高い音が増え、低い音は変わらない */
for (const [kind, knobs] of [['fender', { gain: 0.3 }], ['fender', { jack: 'normal1', gain: 0.3 }], ['jc', { master: 0.3 }], ['jc', { jack: 'ch1high', master: 0.3 }], ['svt', { gain: 0.3 }], ['svt', { jack: 'normal2', gain: 0.3 }]]) {
  const up = (f, k = knobs) => { const at = (bright) => level(play(kind, { ...k, bright }, { f, size: 0.002, seconds: 0.2 }).left, 0.1, 0.2); return 20 * Math.log10(at(1) / at(0)); };
  assert.ok(up(4000) > 4 && Math.abs(up(100)) < 1, `${kind} ${knobs.jack ?? ''}: 4kHz ${up(4000)} dB、100Hz ${up(100)} dB`);
  assert.ok(Math.abs(up(4000, { ...knobs, gain: 1, master: 1 })) < 1.5, `${kind}: 最大でも効いている`);
}
console.log('  ok   ブライト: 音量を絞ったときだけ高い音が増える');

/* 全部を最大にしても発振せず、切り替えても壊れない。つまみは、効くジャックにだけ書いてある */
for (const [kind, jack] of [['fender'], ['jc'], ['vox', 'vib1']]) {
  const p = createProcessor(kind, { ...(jack && { jack }), gain: 1, master: 1, reverb: 1, depth: 1, speed: 1, sway: 1, bright: 1 }, RATE), n = RATE / 4, loud = Float32Array.from({ length: n }, (_, i) => 0.6 * sine(110, i)), [a, b] = [new Float32Array(n), new Float32Array(n)];
  for (const sway of [1, 2, 0]) { p.turn({ sway: AMPS[kind].switches.sway ? sway : 1 }); p.process(loud, a, b); assert.ok(a.every((v) => Math.abs(v) < 40) && b.every((v) => Math.abs(v) < 40), `${kind}: 音が壊れる`); }
}
for (const [kind, amp] of Object.entries(AMPS)) for (const id of Object.keys(amp.switches ?? {})) assert.ok(id in amp.knobs && Object.values(amp.jacks).some((j) => j.knobs.includes(id)), `${kind} ${id}`);
assert.ok(!AMPS.fender.jacks.normal1.knobs.includes('reverb') && !AMPS.jc.jacks.ch1high.knobs.includes('sway'));
{
  const volume = createVolume(RATE); let top = 0; for (let i = 0; i < RATE / 4; i++) { volume(0.2 * sine(200, i), 5 * sine(200, i)); top = Math.max(top, Math.abs(volume.right)); } assert.ok(top < 0.82, `右の音が割れる ${top}`);
}
console.log('  ok   最大でも発振せず、左右とも割れない');
