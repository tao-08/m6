/* エフェクターの音（回路の計算）。node v3/tests/instrument_pedal.test.mjs */
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const { Net, PEDALS, createPedal, createProcessor } = await import('../assets/instrument_pedal.js');

const RATE = 48000, FAST = RATE * 2;
const near = (a, b, by, text) => assert.ok(Math.abs(a - b) < by, `${text}: ${a} と ${b}`);
const db = (v) => 20 * Math.log10(v);
/** 小さい音の、f での倍率（dB）。look = 途中の網の出口を見るとき */
function gain(kind, knobs, f, look) {
  const pedal = createPedal(kind, knobs, FAST), warm = Math.round(FAST * 0.3), n = Math.round(Math.round(0.1 * f + 1) * FAST / f), size = 1e-5;
  let [c, s, seen, sent] = [0, 0, 0, 0];
  if (look) { const net = pedal.nets[look], run = net.run.bind(net); net.run = (u) => { sent = u; return (seen = run(u)); }; }
  for (let i = 0; i < warm + n; i++) {
    const w = 2 * Math.PI * f * i / FAST, y = pedal.run(size * Math.sin(w)), v = look ? seen : y;
    if (i >= warm) { c += v * Math.cos(w); s += v * Math.sin(w); }
  }
  return db(Math.hypot(c, s) * 2 / n / size);
}
const play = (kind, knobs, volts, f = 220, { on = true, seconds = 0.5, stop = 1 } = {}) => {
  const n = Math.round(RATE * seconds), input = new Float32Array(n).map((_, i) => (i < n * stop ? volts * Math.sin(2 * Math.PI * f * i / RATE) : 0)), out = new Float32Array(n);
  createProcessor(kind, knobs, RATE, on).process(input, out);
  return out;
};
const peak = (w, from = 0) => w.subarray(Math.round(from)).reduce((a, v) => Math.max(a, Math.abs(v)), 0);
const level = (w, f) => { let [c, s] = [0, 0]; for (let i = w.length >> 1; i < w.length; i++) { c += w[i] * Math.cos(2 * Math.PI * f * i / RATE); s += w[i] * Math.sin(2 * Math.PI * f * i / RATE); } return Math.hypot(c, s) * 4 / w.length; };
const bent = (w, f) => Math.hypot(...[2, 3, 4, 5, 6, 7].map((n) => level(w, f * n))) / level(w, f);

/* C を直したら作り直してある */
const file = (name) => readFileSync(new URL(`../assets/${name}`, import.meta.url));
assert.ok(String(file('instrument_pedal.js')).includes(`/*CORE ${createHash('sha256').update(file('instrument_pedal.c')).digest('hex').slice(0, 16)}*/`), 'instrument_pedal.c を直したら php v3/tests/build_amp.php を実行する');

/* 解く道具: 抵抗とコンデンサの切れ目は公式どおり */
const rc = new Net(FAST, 1, [['V', 1, 10e3], ['C', 1, 0, 10e-9]]), cut = 1 / (2 * Math.PI * 10e3 * 10e-9);
let top = 0;
for (let i = 0; i < 9600; i++) { const y = rc.run(Math.sin(2 * Math.PI * cut * i / FAST)); if (i > 4800) top = Math.max(top, Math.abs(y)); }
near(top, Math.SQRT1_2, 0.02, '抵抗とコンデンサの切れ目');

/* 音が無いときの電圧: 増幅の出口は、電源の真ん中あたりに落ち着く */
near(createPedal('od3', {}, FAST).nets.first.rest, 2.5, 0.1, 'OD-3 の増幅1の出口（5V の真ん中）');
const { v } = createPedal('bd2', {}, FAST).nets.second;
near(8 - v[4] + v[5], 4.07, 0.02, 'BD-2 の増幅2の出口（ngspice は 4.07V）'); // 8V からベース、ベースから出口

/* 同じ回路を ngspice で解いた答え（2026-12-31、つまみは真ん中。部品の特性は同じ値）と合う */
for (const [kind, drive, list] of [
  ['od3', 0.5, [[121.1, 21.1], [982, 26.1], [3964, 21.2]]], ['od3', 1, [[121.1, 34.5], [982, 37.4], [3964, 31.9]]],
  ['bd2', 0.5, [[121.1, 17.5], [982, 21.0], [3964, 20.4]]], ['bd2', 1, [[121.1, 39.7], [982, 41.7], [3964, 38.8]]],
]) for (const [f, want] of list) near(gain(kind, { drive }, f), want, 0.4, `${kind} DRIVE ${drive} ${f}Hz（dB）`);
/* OD-3 を組んで測った人の値: DRIVE で増幅1は 16〜43dB（1kHz、PedalPCB forum「This Week on the Breadboard: Boss OD-3」）。増幅1の入口の抵抗の網で 6dB 下がる分を足して比べる */
const enter = gain('od3', {}, 1000, 'enter');
near(gain('od3', { drive: 0 }, 1000, 'first') - enter + 6.2, 16, 2, 'OD-3 の増幅1（DRIVE 最小）');
near(gain('od3', { drive: 1 }, 1000, 'first') - enter + 6.2, 43, 2, 'OD-3 の増幅1（DRIVE 最大）');
console.log('  ok   ペダル: 特性が ngspice と、公開されている測定に合う');
/* 回路から出る個性（つまみは真ん中）。音に合わせて部品の値を動かして通すのは禁止 */
const over = (kind, f) => gain(kind, {}, 1000) - gain(kind, {}, f);
assert.ok(over('od3', 110) > 5 && over('od3', 4500) > 5, 'OD-3: 中音が前に出ない');
assert.ok(over('bd2', 4500) < 2, 'BD-2: 高い音が残らない');
const pick = (kind) => bent(play(kind, {}, 0.1), 220) / bent(play(kind, {}, 0.02), 220);
assert.ok(pick('bd2') > 20 && pick('od3') < 5, `弾く強さによる歪みの変わり方: BD-2 ${pick('bd2')} 倍、OD-3 ${pick('od3')} 倍`);
console.log('  ok   ペダル: OD-3 は中音が前に出て、BD-2 は弾く強さで歪みが変わる');

for (const kind of Object.keys(PEDALS)) {
  /* つまみが効く */
  assert.ok(gain(kind, { tone: 1 }, 5000) - gain(kind, { tone: 0 }, 5000) > 8, `${kind}: TONE で高い音が変わらない`);
  near(gain(kind, { tone: 1 }, 150), gain(kind, { tone: 0 }, 150), 1.5, `${kind}: TONE で低い音は変わらない`);
  assert.ok(peak(play(kind, { level: 0 }, 0.3), RATE * 0.25) < 0.01, `${kind}: LEVEL 0 で音が出る`);
  assert.ok(peak(play(kind, { level: 1 }, 0.1), RATE * 0.25) > 2 * peak(play(kind, { level: 0.3 }, 0.1), RATE * 0.25), `${kind}: LEVEL が効かない`);
  /* 歪み: 弱い音はきれい、強く弾くか DRIVE を上げると歪む */
  assert.ok(bent(play(kind, { drive: 0 }, 0.003), 220) < 0.03, `${kind}: 小さい音が歪む`);
  assert.ok(bent(play(kind, { drive: 1 }, 0.2), 220) > 0.2, `${kind}: 上げても歪まない`);
  assert.ok(bent(play(kind, { drive: 0.2 }, 0.3), 220) > 2 * bent(play(kind, { drive: 0.2 }, 0.01), 220), `${kind}: 弾く強さで歪みが変わらない`);
  /* 踏んでいない間は、そのまま通す */
  const past = play(kind, { drive: 1 }, 0.3, 220, { on: false });
  near(peak(past, RATE * 0.1) / 0.3, 0.96, 0.03, `${kind}: 踏んでいないときの大きさ`);
  assert.ok(bent(past, 220) < 1e-3, `${kind}: 踏んでいないのに歪む`);
  /* 無音は無音。音を止めたら止まる */
  assert.ok(peak(play(kind, { drive: 1, level: 1, tone: 1 }, 0)) < 1e-3, `${kind}: 無音なのに音が出る`);
  assert.ok(peak(play(kind, { drive: 1, level: 1, tone: 1 }, 1, 220, { seconds: 1.5, stop: 0.2 }), RATE * 1.2) < 0.02, `${kind}: 音を止めても鳴り続ける`);
  /* 強い音と速い動きでも、解が合う（60Hz → 12kHz。前は高い音の DRIVE 最大で合わなくなり、雑音が出た） */
  for (const drive of [0, 1]) for (const volts of [0.3, 3]) {
    const pedal = createPedal(kind, { drive, level: 1, tone: 1 }, FAST), nets = Object.values(pedal.nets), before = nets.reduce((a, n) => a + n.stuck, 0);
    let [turn, most] = [0, 0];
    for (let i = 0; i < FAST / 2; i++) { turn += 2 * Math.PI * 60 * 200 ** (i / (FAST / 2)) / FAST; const y = pedal.run(volts * Math.sin(turn)); most = Math.max(most, Number.isFinite(y) ? Math.abs(y) : Infinity); }
    const stuck = nets.reduce((a, n) => a + n.stuck, 0) - before;
    assert.ok(stuck === 0, `${kind} DRIVE ${drive} ${volts}V: 解が合わない所が ${stuck} コマ`);
    assert.ok(most < 3.6, `${kind}: 電源より大きい ${most}V`);
  }
}
console.log('  ok   ペダル: つまみ・歪み・踏んでいないとき・無音・強い音');

/* JC-120 につなぐ: 歪みを切ったペダルのボリュームを上げると、歪まずに音が大きくなる。電圧は、実測のコードの山（0.5V）と演奏画面の倍率。アンプの音量は 1 */
{
  const { AMPS, knobsAt, createProcessor: createAmp } = await import('../assets/instrument_amp.js');
  assert.match(String(file('instrument_play.js')), /VOLTS = \{ gt: 0\.75,/, 'ギターの電圧は実測（sound-au.com）に合わせた値');
  const through = (level, volts) => { const y = level === null ? play('bd2', {}, volts, 220, { on: false }) : play('bd2', { drive: 0, level }, volts), z = new Float32Array(y.length); createAmp('jc', { ...knobsAt('jc'), master: 0.1 }, RATE).process(y, z); return z; };
  assert.ok(AMPS.jc && bent(through(null, 0.5), 220) < 0.02, `JC: ペダルなしのコードで歪む ${bent(through(null, 0.5), 220)}`);
  for (const level of [0.5, 0.7]) assert.ok(bent(through(level, 0.2), 220) < 0.03, `JC: ボリューム ${level * 10} の単音で歪む ${bent(through(level, 0.2), 220)}`);
  assert.ok(level(through(0.7, 0.2), 220) > 1.8 * level(through(0.5, 0.2), 220), 'JC: ボリュームを上げても音が大きくならない');
  /* 図の印字: 1kHz、音量と EQ は最大で、HIGH の 69.3mVpp がスピーカーで 61.8Vpp（892倍）。CH1 も CH2 も同じ */
  const { createAmp: build } = await import('../assets/instrument_amp.js');
  for (const jack of ['ch1high', 'ch2high']) {
    const amp = build('jc', { ...knobsAt('jc'), jack, master: 1, bass: 1, mid: 1, treble: 1 }, FAST), at = amp.probe(0).length;
    let most = 0;
    for (let i = 0; i < FAST * 0.4; i++) { amp.run(0.0005 * Math.sin(2 * Math.PI * 1000 * i / FAST)); if (i > FAST * 0.2) most = Math.max(most, Math.abs(amp.volts())); }
    assert.ok(at > 0 && Math.abs(most / 0.0005 / 892 - 1) < 0.06, `JC ${jack}: 増幅が図の印字と違う ${most / 0.0005}`);
  }
  console.log('  ok   ペダル: JC-120 では、ボリュームを上げると歪まずに大きくなる');
}
