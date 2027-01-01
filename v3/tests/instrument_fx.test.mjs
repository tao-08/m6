/* 組み立てモードの弦張りの動き（弦とペグの対応・差し込み口・音の高さ）。node v3/tests/instrument_fx.test.mjs */
import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.FaceParts = require('../assets/face_parts.js');
const stub = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => stub()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };
const { createGuitar, createBass } = await import('../assets/face_items.js');
const { slice } = await import('../assets/instrument_stage.js');
const { boreOf, stringsOf, buttonsOf, spindlesOf } = await import('../assets/instrument_fx_tune.js');
const { clusters, sounds } = await import('../assets/instrument_fx_bench.js');
const { postsOf } = await import('../assets/instrument_fx_peg.js');

for (const [pre, create, wanted] of [['gt', createGuitar, [6]], ['ba', createBass, [4, 5]]]) {
  for (let shape = 0; shape <= FaceParts.FIELDS[`${pre}Shape`][1]; shape++) {
    const parts = FaceParts.normalize({ [`${pre}Shape`]: shape });
    if (parts[`${pre}Shape`] !== shape) continue;
    const { geometry } = create({ ...parts, real: true, making: true, screws: true }, 3);
    const strings = stringsOf(slice(geometry, (name) => name === 'string'));
    assert.ok(wanted.includes(strings.length), `${pre}${shape}: 弦が ${strings.length} 本`);
    const bore = boreOf(slice(geometry, (name) => name === 'jack'));
    if (pre === 'gt' && shape === FaceParts.ACOUSTIC) assert.equal(bore, null, 'アコギに差し込み口がある');
    else assert.ok(bore && Math.abs(bore.way.length() - 1) < 1e-6 && bore.way.z > -0.5, `${pre}${shape}: 差し込み口が見つからない`);
    const pegs = slice(geometry, (name) => name === 'peg');
    if (!pegs.index.count) continue; // ヘッドの無い形
    assert.equal(postsOf(clusters(pegs)).posts.length, strings.length, `${pre}${shape}: ペグの差し込みが弦の数と合わない`); // つまみだけが別に飛ばない
    assert.ok(postsOf(clusters(pegs)).posts.every(({ back }) => back.every(({ center, size }) => Math.abs(center.x) > 1 / 920 || size.y < 20 / 920)), `${pre}${shape}: ロッドカバーがペグと一緒に動く`);
    const buttons = buttonsOf(pegs, strings.map(({ path }) => path.at(-1)));
    assert.equal(buttons && new Set(buttons.map(({ faces }) => faces[0])).size, strings.length, `${pre}${shape}: つまみが弦と1つずつ対にならない`);
    const spindles = spindlesOf(pegs, strings.map(({ path }) => path.at(-1)), 1 / 920);
    assert.equal(spindles && new Set(spindles.map(({ faces }) => faces[0])).size, strings.length, `${pre}${shape}: 弦を巻く軸が弦と1つずつ対にならない`);
    assert.ok(!spindles.some(({ faces }) => buttons.some((button) => button.faces.includes(faces[0]))), `${pre}${shape}: つまみを軸と取り違えた`);
  }
}
console.log('  ok   弦張り: どの形も弦の本数が合い、つまみと軸が1つずつ対になり、差し込み口が見つかる');

const RATE = 48000;
let wave;
const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} });
const node = () => ({ connect: (to) => to, gain: param(), frequency: param(), Q: param(), playbackRate: param(), start() {}, stop() {} });
const noise = sounds({ audio: () => ({
  sampleRate: RATE, currentTime: 0, destination: {}, createDynamicsCompressor: node, createGain: node, createBiquadFilter: node, createOscillator: node, createBufferSource: node,
  createBuffer: (channels, n) => { wave = new Float32Array(n); return { getChannelData: () => wave }; },
}) });
for (const hz of [30.87, 41.2, 82.41, 146.83, 329.63]) {
  noise.pluck(hz, { seconds: 3.4 });
  const alike = (lag) => { let sum = 0; for (let i = RATE / 2; i < RATE; i++) sum += wave[i] * wave[i + lag]; return sum; };
  let best = [-Infinity, 0];
  for (let lag = Math.floor(RATE / hz * 0.9); lag < RATE / hz * 1.1; lag++) { const v = alike(lag); if (v > best[0]) best = [v, lag]; }
  const [a, b, c] = [-1, 0, 1].map((d) => alike(best[1] + d));
  const cents = 1200 * Math.log2(RATE / (best[1] + (a - c) / (2 * (a - 2 * b + c))) / hz);
  assert.ok(Math.abs(cents) < 3, `${hz}Hz が ${cents.toFixed(1)} セントずれる`);
}
const mute = sounds({ audio: () => null });
mute.pluck(110); mute.tap(1000, 400, 0.1); mute.rub(0.1, 1000, 0.1); mute.stop();
console.log('  ok   弦張り: 音の高さが合い、消音では鳴らさない');
