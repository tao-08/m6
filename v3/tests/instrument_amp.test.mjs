/* 楽器の音のアンプ（回路の計算）。node v3/tests/instrument_amp.test.mjs */
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const { AMPS, TUBES, Circuit, triode, pentode, toneStack, boxed, svtMiddle, svtDriver, gainStage, createAmp, createProcessor, createVolume, jcPreamp, POINTS } = await import('../assets/instrument_amp.js');

const RATE = 48000;
const near = (a, b, rate, text) => assert.ok(Math.abs(a / b - 1) < rate, `${text}: ${a} と ${b}`);
/** f の成分の大きさ（後ろ半分） */
const level = (w, f) => { let [c, s] = [0, 0]; for (let i = w.length >> 1; i < w.length; i++) { c += w[i] * Math.cos(2 * Math.PI * f * i / RATE); s += w[i] * Math.sin(2 * Math.PI * f * i / RATE); } return Math.hypot(c, s) * 4 / w.length; };
/** 倍音の割合（歪み） */
const bent = (w, f) => Math.hypot(...[2, 3, 4, 5, 6, 7].map((n) => level(w, f * n))) / level(w, f);
const peak = (w, from = 0) => w.subarray(from).reduce((a, v) => Math.max(a, Math.abs(v)), 0);
function play(kind, knobs, volts, { seconds = 0.4, f = 220, stop = 1 } = {}) {
  const n = Math.round(seconds * RATE), input = new Float32Array(n), out = new Float32Array(n);
  for (let i = 0; i < n * stop; i++) input[i] = volts * Math.sin(2 * Math.PI * f * i / RATE);
  createProcessor(kind, knobs, RATE).process(input, out);
  return out;
}

/* 回路を解く道具: 抵抗とコンデンサは公式の値、真空管は表の値に近い */
const rc = new Circuit(1, [['V', 1, 10e3, 0, 'in'], ['C', 1, 0, 10e-9]], RATE * 4);
const cut = 1 / (2 * Math.PI * 10e3 * 10e-9);
let top = 0;
for (let i = 0; i < 19200; i++) { rc.source('in').v = Math.sin(2 * Math.PI * cut * i / (RATE * 4)); rc.step(); if (i > 9600) top = Math.max(top, Math.abs(rc.node(1))); }
near(top, Math.SQRT1_2, 0.02, '抵抗とコンデンサの切れ目');
const out = [0, 0, 0];
near(triode(TUBES['12AX7'], -2, 250, out)[0], 1.2e-3, 0.25, '12AX7 の電流（データシートは 1.2mA）');
assert.ok(out[1] > 0 && out[2] > 0, '真空管の傾き');
for (const [name, grid, ma] of [['6L6GC', -14, 72], ['EL34', -13.5, 100], ['EL84', -7.3, 48], ['6550', -14, 140]]) near(pentode(TUBES[name], grid, 250, 250), ma / 1000, 0.2, `${name} の電流`);
console.log('  ok   アンプ: 回路と真空管の式が公式・データシートの値と合う');

/* トーン回路: つまみを上げた帯域が大きくなる */
const gainAt = (knobs, f) => {
  const t = toneStack(RATE * 2, AMPS.marshall.tone); t.knobs({ bass: knobs[0], mid: knobs[1], treble: knobs[2] });
  let top = 0;
  for (let i = 0; i < 19200; i++) { const v = t.run(Math.sin(2 * Math.PI * f * i / (RATE * 2))); if (i > 9600) top = Math.max(top, Math.abs(v)); }
  return top;
};
assert.ok(gainAt([1, 0.5, 0.5], 80) > 1.5 * gainAt([0, 0.5, 0.5], 80), '低音が効かない');
assert.ok(gainAt([0.5, 1, 0.5], 500) > 1.3 * gainAt([0.5, 0, 0.5], 500), '中音が効かない');
assert.ok(gainAt([0.5, 0.5, 1], 5000) > 1.5 * gainAt([0.5, 0.5, 0], 5000), '高音が効かない');
console.log('  ok   アンプ: 低音・中音・高音のつまみが効く');

/* すべてのアンプ: 無音は無音、どのつまみでも割れ続けたり発振したりしない */
for (const [kind, amp] of Object.entries(AMPS)) {
  assert.ok(peak(play(kind, {}, 0), RATE * 0.1) < 1e-3, `${kind}: 無音なのに音が出る`); // 鳴らし始めの小さい揺れは除く
  for (const knobs of [{}, { gain: 1, master: 1, bass: 1, mid: 1, treble: 1, presence: 1, drive: 1 }, ...(amp.orange ? [{ gain: 1, bass: 1, treble: 1, fac: 1, drive: 1 }] : []), ...(amp.chips ? [Object.fromEntries(Object.keys(amp.knobs).map((id) => [id, 1]))] : [])]) {
    const w = play(kind, knobs, amp.bass ? 0.9 : 0.6, { seconds: 1.5, stop: 0.2 });
    assert.ok(w.every(Number.isFinite), `${kind}: 数でない値`);
    assert.ok(peak(w) < (knobs.gain ? 25 : 2.5), `${kind}: 大きさ ${peak(w)}`);
    assert.ok(peak(w, RATE * 1.2) < 0.02 * peak(w), `${kind}: 音を止めても鳴り続ける`); // 振り切った後の戻りで、少しの間は揺れてよい
  }
}
console.log(`  ok   アンプ: ${Object.keys(AMPS).length} 台とも、無音で静かで、最大でも発振しない`);

/* 歪み: 小さい音はきれい。ゲインと入力を上げると歪む。アンプで量が違う */
const thd = (kind, knobs, volts) => bent(play(kind, knobs, volts), 220);
assert.ok(thd('marshall', { gain: 0.3 }, 0.02) < 0.05, '小さい音が歪む');
assert.ok(thd('marshall', {}, 0.15) > 0.2, 'JCM800 が歪まない');
assert.ok(thd('fender', {}, 0.15) < 0.05, 'Twin の最初の設定が歪む');
assert.ok(thd('fender', { gain: 1, master: 1 }, 0.5) > 0.2, 'Twin を上げても歪まない');
assert.ok(thd('jc', {}, 0.15) < 0.02, 'JC が歪む');
console.log('  ok   アンプ: ゲインで歪みが増え、アンプごとに歪み方が違う');

/* JCM2000: 4つのモードで歪みの量が違い、どれも無音で静かで、最大でも発振しない。CLASSIC の側では、V1 のもう片側の電流が動かない */
{
  const bend = (mode) => thd('dsl', { mode }, 0.05), [clean, crunch, one, two] = ['clean', 'crunch', 'lead1', 'lead2'].map(bend);
  assert.ok(clean < 0.05 && clean < crunch && crunch < one && one > 0.2 && two > 0.2, `JCM2000 の歪み ${clean} ${crunch} ${one} ${two}`);
  const low = (mode) => level(play('dsl', { mode, gain: 0.2 }, 0.002), 220);
  assert.ok(low('lead2') > 1.5 * low('lead1'), 'リード2 がリード1 より大きく増幅しない');
  for (const mode of Object.keys(AMPS.dsl.modes)) {
    assert.ok(peak(play('dsl', { mode }, 0), RATE * 0.1) < 1e-3, `${mode}: 無音なのに音が出る`);
    const w = play('dsl', { mode, gain: 1, master: 1, bass: 1, mid: 1, treble: 1, presence: 1 }, 0.6, { seconds: 1.5, stop: 0.2 });
    assert.ok(w.every(Number.isFinite) && peak(w) < 25 && peak(w, RATE * 1.2) < 0.02 * peak(w), `${mode}: 音を止めても鳴り続ける`);
    const amp = createAmp('dsl', { mode }, RATE * 2), [, ...rest] = amp.probe(0);
    assert.equal(rest.length, 11, `${mode}: 絵に渡す値の数`);
    near(rest[8] / 2, 45e-3, 0.05, `${mode}: 出力管1本の電流（Marshall の指示は 45mA）`);
    for (let i = 0; i < RATE / 10; i++) amp.run(0.3 * Math.sin(2 * Math.PI * 220 * i / RATE / 2));
    assert.equal(Math.abs(amp.probe(0)[2] - rest[1]) < 1e-9, !mode.startsWith('lead'), `${mode}: V1 のもう片側`);
  }
  console.log('  ok   アンプ: JCM2000 の4つのモードで歪み方が違い、発振しない');
}

/* 和音は混ぜてから歪むので、元に無い高さの音ができる */
const chord = new Float32Array(RATE / 2), mixed = new Float32Array(RATE / 2);
for (let i = 0; i < chord.length; i++) chord[i] = 0.15 * (Math.sin(2 * Math.PI * 300 * i / RATE) + Math.sin(2 * Math.PI * 400 * i / RATE));
const apart = (kind) => { createProcessor(kind, {}, RATE).process(chord, mixed); return level(mixed, 100) / level(mixed, 300); };
const [dirty, clean] = [apart('marshall'), apart('jc')];
assert.ok(dirty > 0.01 && dirty > 5 * clean, `2つの音の差の高さが出ない ${dirty} ${clean}`);
console.log('  ok   アンプ: 和音を歪ませると、実物と同じく差の音が出る');

/* 出力段は大きい音で電源の電圧が下がる */
const tube = createAmp('marshall', { gain: 1, master: 1 }, RATE * 2);
const before = tube.power.supply;
for (let i = 0; i < RATE / 2; i++) tube.run(0.5 * Math.sin(2 * Math.PI * 110 * i / (RATE * 2)));
assert.ok(tube.power.supply < before - 5, `電源が下がらない: ${before} → ${tube.power.supply}`);
console.log('  ok   アンプ: 大きい音で電源の電圧が下がる');

/* 箱: 密閉は空気のばねで共振が上がる。背面開放は裏の音が回り込むので、低い音の出方が変わる */
near(boxed({ fs: 75, q: 4, vas: 45, size: [0.536, 0.536, 0.426], count: 2 }, 'closed').fs, 75 * Math.SQRT2, 0.001, '密閉の共振');
assert.equal(boxed({ fs: 75, q: 4, vas: 45, size: [0.536, 0.536, 0.426], count: 2 }, 'open').fs, 75);
for (const kind of Object.keys(AMPS)) {
  const at = (back, f) => level(play(kind, { back }, 0.02, { f }), f);
  const widest = Math.max(...[40, 80, 120, 200, 300].map((f) => Math.abs(20 * Math.log10(at('closed', f) / at('open', f)))));
  assert.ok(widest > 2, `${kind}: 箱の違いが出ない ${widest} dB`);
}
console.log('  ok   アンプ: 密閉と背面開放で、低い音の出方が違う');

/* SVT の中音: 回路図の電圧と合い、800Hz だけが上下する */
{
  const at = (mid, f) => {
    const m = svtMiddle(RATE * 2), out = new Float32Array(RATE / 5); m.turn({ mid });
    for (let i = 0; i < RATE / 2.5; i++) { const y = m.run(0.02 * Math.sin(2 * Math.PI * f * i / RATE / 2)); if (i % 2 === 0) out[i / 2] = y; }
    return 20 * Math.log10(level(out, f) / 0.02);
  };
  const x = svtMiddle(RATE).circuit.x;
  near(x[3], 20, 0.1, 'SVT のカソード（図は 20V）'); near(x[2], 180, 0.1, 'SVT の板（図は 180V）'); near(x[9], 135, 0.1, 'SVT のフォロワ（図は 135V）');
  assert.ok(at(1, 800) > 15 && at(0, 800) < -12 && Math.abs(at(0.5, 800)) < 2, 'SVT の中音のつまみ');
  assert.ok(Math.abs(at(1, 60)) < 3, 'SVT の中音が低い音まで動かす');
  console.log('  ok   アンプ: SVT の中音はコイルの回路で、電圧が図と合う');
}

/* 低い音の出っ張り: 初めのつまみで、120Hz が 2.5kHz より大きくならない（ギター） */
for (const kind of Object.keys(AMPS).filter((k) => !AMPS[k].bass)) {
  const at = (f) => level(play(kind, {}, 0.02, { f }), f);
  assert.ok(at(120) < 2 * at(2500), `${kind}: 低い音が出すぎ ${at(120) / at(2500)}`);
}
console.log('  ok   アンプ: 低い音が出すぎない');

/* プレゼンス（JCM800・JCM2000・Bassman）は高い音を増やし、AC30 のカットは減らす。低い音はほとんど変わらない */
for (const [kind, id, want] of [['marshall', 'presence', 1], ['dsl', 'presence', 1], ['bassman', 'presence', 1], ['vox', 'cut', -1]]) {
  const at = (x, f) => level(play(kind, { [id]: x, gain: 0.2, ...(kind === 'dsl' && { mode: 'crunch' }) }, 0.001, { f }), f), db = (f) => 20 * Math.log10(at(1, f) / at(0, f));
  assert.ok(want * db(4000) > 2 && Math.abs(db(110)) < 1, `${kind} の ${id}: 4kHz ${db(4000)} dB、110Hz ${db(110)} dB`);
}
console.log('  ok   アンプ: プレゼンスとカットが、高い音だけに効く');

/* OR120: 音が無いときの電圧が回路図の値と合う。F.A.C. は段ごとに低い音を減らし、H.F. ドライブは高い音を増やす */
{
  const [front, driver] = createAmp('orange', {}, RATE * 2).circuits;
  near(front.x[3], 170, 0.12, 'OR120 の1段目の板'); near(driver.x[4], 87, 0.15, 'OR120 の V2 の板'); near(driver.x[6], 275, 0.1, 'OR120 の位相反転の板');
  const at = (knobs, f) => 20 * Math.log10(level(play('orange', { gain: 0.3, fac: 0, drive: 0, ...knobs }, 0.001, { f }), f)), low = [0, 0.2, 0.4, 0.6, 0.8, 1].map((fac) => at({ fac }, 110));
  assert.ok(low.every((v, i) => !i || v < low[i - 1]) && low[0] - low[5] > 10 && at({}, 4000) - at({ fac: 1 }, 4000) < 3, `F.A.C.: ${low}`);
  assert.ok(at({ drive: 1 }, 4000) - at({}, 4000) > 6 && Math.abs(at({ drive: 1 }, 110) - at({}, 110)) < 1, 'H.F. ドライブ');
  for (const [id, f] of [['bass', 80], ['treble', 4000]]) assert.ok(at({ [id]: 1 }, f) - at({ [id]: 0 }, f) > 10, `OR120 の ${id}`);
  console.log('  ok   アンプ: OR120 の電圧が図と合い、F.A.C. と H.F. ドライブが効く');
}

/* HA3500: EQ・コントゥアー・コンプ・出力が、公表の仕様と合う。値は回路図のままで、仕様に合わせて動かしていない */
{
  const rate = RATE * 2, flat = { gain: 0, solid: 0.5, comp: 0, master: 0.5 };
  const measure = (knobs, f, volts = 0.001, seconds = 0.3) => {
    const amp = createAmp('hartke', { ...flat, ...knobs }, rate), out = new Float32Array(rate * seconds / 2);
    let top = 0;
    for (let i = 0; i < rate * seconds; i++) { amp.run(volts * Math.sin(2 * Math.PI * f * i / rate)); if (i % 2 === 0) out[i / 2] = amp.chips.volts; if (i > rate * seconds / 2) top = Math.max(top, Math.abs(amp.chips.volts)); }
    return { amp, top, db: 20 * Math.log10(level(out, f)) };
  };
  const turned = (id, x, f) => measure({ [id]: x }, f).db - measure({}, f).db;
  [[1, 30], [3, 125], [5, 500], [6, 1000], [8, 3000], [10, 8000]].forEach(([n, f]) => { const [up, down] = [turned(`eq${n}`, 1, f), turned(`eq${n}`, 0, f)]; assert.ok(Math.abs(up - 15) < 2.5 && Math.abs(down + 15) < 2.5, `EQ ${f}Hz（公表は ±15dB）: ${up} ${down}`); });
  assert.ok(turned('eq6', 1, 125) < 2.5 && turned('eq6', 1, 8000) < 2.5, '1kHz の EQ が、離れた高さまで動かす');
  for (const [id, f] of [['treble', 10000], ['bass', 30]]) assert.ok(Math.abs(turned(id, 1, f) - 18) < 2 && Math.abs(turned(id, 0, f) + 18) < 2, `コントゥアーの ${id}（公表は ±18dB）`);
  const squeeze = (comp, volts) => measure({ comp, solid: 0.2, master: 0.2 }, 200, volts, 0.8).amp.chips.parts.comp.db;
  assert.ok(squeeze(0, 1) > -0.5 && squeeze(1, 0.003) > -0.5 && squeeze(1, 1) < -20 && squeeze(0.5, 1) < -5 && squeeze(0.5, 1) > squeeze(1, 1) + 5, 'コンプの効き方');
  assert.ok(Math.abs(squeeze(1, 1) - squeeze(1, 0.1) + 18) < 3, 'コンプ最大で、入力が 20dB 増えても出口がほぼ同じ');
  const full = measure({ gain: 1, solid: 1, master: 1 }, 200, 0.3, 0.8);
  assert.ok(full.top > 52 && full.top < 68, `8Ω で 240W（山は 62V）: ${full.top}`);
  console.log('  ok   アンプ: HA3500 の EQ・コントゥアー・コンプ・出力が、公表の仕様と合う');
}

/* 入力のジャック: どれも静かで、最大でも発振しない。2つ組の低いほうは、図の抵抗で決まる分だけ小さい。中の絵に渡す値の数は、どのジャックでも同じ */
for (const [kind, amp] of Object.entries(AMPS)) {
  assert.ok(amp.jacks[amp.jack], `${kind}: 初めのジャック`);
  const wide = createAmp(kind, {}, RATE * 2).probe(0).length;
  for (const [jack, { name, knobs, ohm }] of Object.entries(amp.jacks)) {
    assert.ok(name && ohm > 5e4 && knobs.every((id) => id in amp.knobs), `${kind} ${jack}`);
    assert.equal(createAmp(kind, { jack }, RATE * 2).probe(0).length, wide, `${kind} ${jack}: 絵に渡す値の数`);
    if (jack === amp.jack) continue;
    const w = play(kind, { jack, ...Object.fromEntries(knobs.filter((id) => !id.startsWith('eq') && id !== 'reverb').map((id) => [id, 1])) }, amp.bass ? 0.9 : 0.6, { seconds: 1, stop: 0.2 });
    assert.ok(w.every(Number.isFinite) && peak(w) < 25 && peak(w, RATE * 0.8) < 0.03 * peak(w), `${kind} ${jack}: 音を止めても鳴り続ける`);
    assert.ok(peak(play(kind, { jack }, 0, { seconds: 0.2 }), RATE * 0.1) < 1e-3, `${kind} ${jack}: 無音なのに音が出る`);
  }
}
{
  const at = (kind, jack, f = 1000, more = {}) => 20 * Math.log10(level(play(kind, { jack, ...more }, 0.002, { f, seconds: 0.2 }), f));
  for (const [kind, high, low, want] of [['fender', 'vibrato1', 'vibrato2', 6], ['fender', 'normal1', 'normal2', 6], ['bassman', 'bright1', 'bright2', 6], ['vox', 'brilliant1', 'brilliant2', 6], ['vox', 'normal1', 'normal2', 6], ['jc', 'ch1high', 'ch1low', 10], ['jc', 'ch2high', 'ch2low', 10], ['hartke', 'passive', 'active', 10.5]]) assert.ok(Math.abs(at(kind, high) - at(kind, low) - want) < 0.7, `${kind}: ${high} と ${low} の差が ${want}dB でない`);
  assert.ok(at('marshall', 'high') - at('marshall', 'low') > 20, 'JCM800 の LOW は、増幅が1段少ない');
  assert.ok(at('bassman', 'bright1', 4000) - at('bassman', 'normal1', 4000) > 3 && Math.abs(at('bassman', 'bright1', 100) - at('bassman', 'normal1', 100)) < 0.5, 'Bassman の BRIGHT は高い音だけ大きい');
  const lean = (jack) => at('vox', jack, 80) - at('vox', jack, 1000);
  assert.ok(lean('vib1') < lean('normal1') - 8, 'AC30 の VIB-TREM は低い音が減る');
  // 音が無いときの電圧が、図の値と合う
  const volts = (kind, jack, at, node) => createAmp(kind, { jack }, RATE * 2).circuits[at].x[node];
  for (const [kind, jack, at, node, want] of [['fender', 'normal1', 0, 2, 260], ['fender', 'vibrato1', 1, 3, 2], ['fender', 'vibrato1', 2, 2, 280], ['bassman', 'bright1', 0, 3, 2.5], ['svt', 'normal2', 0, 3, 1.75], ['svt', 'normal2', 1, 2, 230], ['svt', 'normal2', 1, 3, 2.2]]) near(volts(kind, jack, at, node), want, 0.12, `${kind} ${jack} の電圧`);
  // JC の CH1: つまみ最大・1kHz・入力 69.3mVpp で、出口が図の 9.79Vpp と合う
  const rate = RATE * 2, p = jcPreamp(rate, AMPS.jc.tone, { one: true }); p.knobs({ bass: 1, mid: 1, treble: 1, master: 1 });
  let [low, high] = [Infinity, -Infinity];
  for (let i = 0; i < rate / 2; i++) { const v = p.run(0.0693 / 2 * Math.sin(2 * Math.PI * 1000 * i / rate)); if (i > rate / 4) { low = Math.min(low, v); high = Math.max(high, v); } }
  near(high - low, 9.79, 0.1, 'JC の CH1 の出口');
  console.log('  ok   アンプ: ジャックごとに回路が変わり、電圧と大きさが図と合う');
}

/* 計算の中心（C のファイル）を直したら、作り直して埋め込んである */
{
  const file = (name) => readFileSync(new URL(`../assets/${name}`, import.meta.url)), mark = createHash('sha256').update(file('instrument_amp.c')).digest('hex').slice(0, 16);
  assert.ok(String(file('instrument_amp.js')).includes(`/*CORE ${mark}*/`), 'instrument_amp.c を直したら php v3/tests/build_amp.php を実行する');
  console.log('  ok   アンプ: 計算の中心は、C のファイルと同じ版');
}

/* 聞く音量: 最大のつまみでも端末の上限を超えない。小さい音は、少し遅れるだけで変わらない */
{
  const loud = play('fender', { gain: 1, master: 1 }, 0.6), turn = createVolume(RATE), quiet = createVolume(RATE), late = Math.round(RATE * 0.004) - 1;
  assert.ok(peak(loud) > 1.5 && peak(loud.map((v) => turn(v))) < 0.82, '大きい音が上限を超える');
  const small = loud.map((v) => v * 0.1), out = small.map((v) => quiet(v));
  for (let i = late; i < out.length; i += 7) assert.ok(Math.abs(out[i] - small[i - late]) < 1e-6, '小さい音まで変わる');
  console.log('  ok   アンプ: つまみを最大にしても、端末の上限を超えて割れない');
}

/* つまみを回しても、波が途切れない（一度に動かすと、波の折れは 700 倍になった） */
{
  const p = createProcessor('fender', {}, RATE), input = new Float32Array(RATE / 2), out = new Float32Array(RATE / 2);
  for (let i = 0; i < input.length; i++) input[i] = 0.2 * Math.sin(2 * Math.PI * 100 * i / RATE);
  const bend = (w, from, to) => { let top = 0; for (let i = from; i < to; i++) top = Math.max(top, Math.abs(w[i] - 2 * w[i - 1] + w[i - 2])); return top; };
  p.process(input, out);
  const calm = bend(out, RATE / 4, RATE / 2);
  p.turn({ gain: 0.6, mid: 0.9 }); p.process(input, out);
  assert.ok(bend(out, 2, RATE / 4) < 60 * calm, `つまみで音が途切れる ${bend(out, 2, RATE / 4) / calm}`);
  console.log('  ok   アンプ: つまみを回しても音が途切れない');
}

/* 直結の真空管: 音が無いときの電圧が、回路図に書いてある値と合う */
{
  const { head, halves } = svtDriver(RATE);
  near(head.x[2], 207, 0.1, 'SVT の1段目の板'); near(head.x[6], 280, 0.1, 'SVT の位相反転の板'); near(head.x[7], 95, 0.15, 'SVT の位相反転のカソード'); near(halves[0].c.x[2], 159, 0.1, 'SVT の 12BH7 の板'); near(halves[0].c.x[6], -47, 0.1, 'SVT の出力管のグリッド');
  for (const [kind, volts] of [['marshall', 170], ['bassman', 180]]) {
    const { circuit } = gainStage(RATE, { ...AMPS[kind].stages.at(-1), tone: AMPS[kind].tone });
    near(circuit.x[2], volts, 0.12, `${kind} のフォロワのグリッド`);
  }
  console.log('  ok   アンプ: フォロワと SVT の出力管の手前の電圧が、図と合う');
}

/* JCM800: 音が無いときの電圧が、1981年4月の図の表（100W・MV）と合う。ハムバッカーのコードは、鳴り始めて2秒後の大きさでも歪んでいる */
{
  const [first, second, third, last] = createAmp('marshall', {}, RATE * 2).circuits.map((c) => c.x);
  for (const [got, want, name] of [[first[2], 210, '1段目の板'], [first[3], 1.75, '1段目のカソード'], [second[2], 250, '2段目の板'], [second[3], 2.6, '2段目のカソード'], [third[2], 165, '3段目の板'], [third[7], 167, 'フォロワのカソード'], [last[8], 220, '位相反転の板'], [last[9], 210, '位相反転の板'], [last[13], -42, '出力管のグリッド']]) near(got, want, 0.06, `JCM800 の${name}`);
  assert.ok(thd('marshall', {}, 0.07) > 0.18, 'JCM800: 弱まったコードで歪まない');
  console.log('  ok   アンプ: JCM800 の電圧が図と合い、音が弱まっても歪みが残る');
}

/* 初めのジャックとは別の真空管を通る列の分。入力1つと、真空管の電流 */
const ASIDE = { fender: 3, marshall: 1, vox: 7, svt: 3, bassman: 2, jc: 3 };
/* アンプの中の絵に渡す波形: 真空管の数だけ電流が並び、出力管の2つの側は交代で流れる。見ていても音は変わらない */
for (const [kind, tubes] of [['fender', 5], ['marshall', 6], ['vox', 5], ['svt', 11], ['bassman', 5], ['jc', 4], ['dsl', 8], ['orange', 4], ['hartke', 5]]) {
  const shots = [], n = RATE / 4, input = Float32Array.from({ length: n }, (_, i) => 0.4 * Math.sin(2 * Math.PI * 110 * i / RATE));
  const [seen, plain] = [new Float32Array(n), new Float32Array(n)], p = createProcessor(kind, {}, RATE);
  let calm = null;
  p.watch(0.017, (shot, rest) => { shots.push(shot); calm = rest; });
  p.process(input, seen); createProcessor(kind, {}, RATE).process(input, plain);
  assert.deepEqual(seen, plain, `${kind}: 絵を見ると音が変わる`);
  const base = tubes + 4, wide = base + (ASIDE[kind] ?? 0), shot = shots.at(-1), ch = (c) => Array.from({ length: POINTS }, (_, i) => shot[i * wide + c]);
  assert.equal(shot.length, wide * POINTS, `${kind}: 絵に渡す値の数`); assert.equal(calm.length, wide);
  assert.ok(shot.every(Number.isFinite), `${kind}: 絵に渡す値が壊れている`);
  const [a, b] = [ch(base - 3), ch(base - 2)], mean = (w) => w.reduce((x, y) => x + y) / POINTS, [ma, mb] = [mean(a), mean(b)];
  assert.ok(a.every((v) => v >= 0) && b.every((v) => v >= 0) && a.reduce((x, v, i) => x + (v - ma) * (b[i] - mb), 0) < 0, `${kind}: 押す側と引く側が交代しない`);
}
console.log('  ok   アンプ: 中の絵に渡す電流が、真空管の数と合い、交代で流れる');

/* 別の列のジャック: 挿した列の値だけが動き、初めの列の手前とほかの列は、音が無いときのまま */
for (const [kind, jack, base, from, to, idle] of [['fender', 'normal1', 9, 9, 12, [0, 1, 2]], ['marshall', 'low', 10, 10, 11, [0, 1]], ['vox', 'normal1', 9, 9, 11, [0, 1]], ['vox', 'vib1', 9, 11, 16, [0, 1]], ['svt', 'normal2', 15, 15, 18, [0, 1]], ['bassman', 'bright1', 9, 9, 11, [0, 1]], ['jc', 'ch1high', 8, 8, 11, [0, 1, 2]]]) {
  const shots = [], n = RATE / 4, p = createProcessor(kind, { jack }, RATE);
  p.watch(0.017, (shot) => shots.push(shot));
  p.process(Float32Array.from({ length: n }, (_, i) => 0.2 * Math.sin(2 * Math.PI * 110 * i / RATE)), new Float32Array(n));
  const wide = base + ASIDE[kind], swing = (c) => { const w = Array.from({ length: POINTS }, (_, i) => shots.at(-1)[i * wide + c]); return Math.max(...w) - Math.min(...w); };
  for (let c = base; c < wide; c++) assert.equal(swing(c) > 1e-7, c >= from && c < to, `${kind} ${jack}: ${c} 番の動き ${swing(c)}`);
  for (const c of idle) assert.ok(swing(c) < 1e-7, `${kind} ${jack}: 挿していない列の ${c} 番が動く ${swing(c)}`);
}
console.log('  ok   アンプ: 中の絵は、挿したジャックの列だけが動く');

/* JC の手前の回路: つまみ最大・1kHz で、図に書いてある大きさ（入力 69.3mVpp）と 4dB 以内で合う。FET が真ん中あたりの電圧で動く */
{
  const rate = RATE * 2, p = jcPreamp(rate, AMPS.jc.tone), far = (a, b) => Math.abs(20 * Math.log10(a / b));
  assert.ok(p.front.x[4] > 8 && p.front.x[4] < 18 && p.back.x[7] > 5 && p.back.x[7] < 14, 'JC の FET の電圧');
  p.knobs({ bass: 1, mid: 1, treble: 1, master: 1, gain: 0 });
  const spots = [['front', 4, 0.693], ['front', 15, 0.0693], ['back', 7, 0.693]], edge = spots.map(() => [Infinity, -Infinity]);
  for (let i = 0; i < rate / 2; i++) {
    p.run(0.0693 / 2 * Math.sin(2 * Math.PI * 1000 * i / rate));
    if (i > rate / 4) spots.forEach(([side, node], q) => { const v = p[side].x[node]; edge[q] = [Math.min(edge[q][0], v), Math.max(edge[q][1], v)]; });
  }
  spots.forEach(([side, node, want], q) => assert.ok(far(edge[q][1] - edge[q][0], want) < 4, `JC の ${side} ${node}: ${edge[q][1] - edge[q][0]} と ${want}`));
  console.log('  ok   アンプ: JC の手前の回路が、図に書いてある大きさと合う');
}
