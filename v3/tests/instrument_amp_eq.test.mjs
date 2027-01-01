/* EQ のつまみを、回路図・実機の測定と比べる。実行: node v3/tests/instrument_amp_eq.test.mjs */
import assert from 'node:assert/strict';
import { AMPS, createAmp, jcPreamp, toneStack } from '../assets/instrument_amp.js';

const RATE = 96000, LONG = 2 ** 15;
createAmp('jc', {}, RATE);
/** 小さい音の周波数特性（dB） */
const response = (run, freqs, size = 1, settle = 0.05) => {
  let rest = 0; for (let i = 0; i < settle * RATE; i++) rest = run(0);
  const hit = Float64Array.from({ length: LONG }, (_, i) => run(i ? 0 : size) - rest);
  return freqs.map((f) => { let [c, q] = [0, 0]; for (let i = 0; i < LONG; i++) { const w = 2 * Math.PI * f * i / RATE; c += hit[i] * Math.cos(w); q += hit[i] * Math.sin(w); } return 20 * Math.log10(Math.hypot(c, q) / size); });
};
const tone = (kind, knobs, freqs) => { const s = toneStack(RATE, { ...AMPS[kind].tone, ...(kind === 'jc' && { src: 14e3 }) }); s.knobs({ bass: 0.5, mid: 0.5, treble: 0.5, ...knobs }); return response((v) => s.run(v), freqs); };

/* JC-120: SEND 端子の測定（https://ameblo.jp/pt8/entry-10370437940.html の画面から読み取り。1.25kHz を基準にした dB） */
{
  const freqs = [63, 125, 315, 500, 800, 1250, 2000, 5000, 8000];
  for (const [knobs, real] of [
    [{ treble: 0.5, mid: 0.5, bass: 0.5 }, [-0.5, -1.7, -4, -5, -3, 0, 3.8, 6.5, 7.2]],
    [{ treble: 0, mid: 1, bass: 0 }, [-6.1, -5.6, -1.6, -0.8, -0.1, 0, 0.4, 0.8, 0.4]],
    [{ treble: 0, mid: 1, bass: 0.4 }, [-0.8, -0.1, 1, 0.6, 0.3, 0, 0.2, 0.5, 0.1]],
  ]) {
    const p = jcPreamp(RATE, AMPS.jc.tone); p.knobs({ gain: 0, master: 0.2, bright: 0, ...knobs });
    const got = response((v) => p.run(v), freqs, 0.01, 3);
    got.forEach((v, i) => assert.ok(Math.abs(v - got[5] - real[i]) < 4, `JC ${JSON.stringify(knobs)} ${freqs[i]}Hz: ${v - got[5]}（測定は ${real[i]}）`));
  }
  // 中音の効く広さは、ほかのつまみで変わる（無響室の測定: 高音・低音が3以下なら広い範囲、4以上なら 700Hz あたり。kitalab.net の 2023_ASJkansai_kitamura_poster.pdf）
  const all = Array.from({ length: 41 }, (_, i) => 50 * 10 ** (i / 20)), wide = (x) => { const [a, b] = [1, 0].map((mid) => tone('jc', { bass: x, treble: x, mid }, all)), up = a.map((v, i) => v - b[i]), top = Math.max(...up); return { share: up.filter((v) => v > top / 2).length / all.length, at: all[up.indexOf(top)] }; };
  const [low, half] = [wide(0.2), wide(0.5)];
  assert.ok(low.share > 1.8 * half.share && half.at > 400 && half.at < 900, `中音の広さ ${JSON.stringify([low, half])}`);
  console.log('  ok   JC-120 の EQ が実機の測定と 4dB 以内で合い、中音の効く広さが高音・低音で変わる');
}

/* AC30: 低音を最大にすると、つまみが 10kΩ を短絡して中音がさらに減る（回路図のつなぎ方） */
{
  const scoop = (bass) => Math.min(...tone('vox', { bass }, [500, 700, 1000, 1400])), [half, full] = [scoop(0.5), scoop(1)];
  assert.ok(half > -24 && full < half - 5, `AC30 の中音の谷 ${half} ${full}`);
  console.log('  ok   AC30 は、低音を最大にすると中音の谷が深くなる');
}
