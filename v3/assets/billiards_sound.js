// ビリヤードの効果音。音源ファイルは使わず、Web Audio で作る。音が使えない端末では何もしない
const KEY = 'billiards_sound';

/** ctx の上に音を組む。v は強さ 0〜1 */
function build(ctx) {
  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  master.gain.value = .8;
  comp.threshold.value = -14;
  comp.ratio.value = 6;
  const boost = ctx.createGain();
  boost.gain.value = 3.5; // 画面ごとに全部の音を同じ倍率で上げる（音どうしの差は変えない）
  master.connect(comp).connect(boost).connect(ctx.destination);
  const hiss = ctx.createBuffer(1, Math.ceil(ctx.sampleRate / 4), ctx.sampleRate);
  const data = hiss.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  /** すぐ立ち上がって減っていく音量を付けて鳴らし、終わったら外す */
  function play(src, t, dur, vol, filter) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0002, vol), t + .002);
    gain.gain.exponentialRampToValueAtTime(.0001, t + dur);
    let tail = src;
    if (filter) {
      const f = ctx.createBiquadFilter();
      [f.type, f.frequency.value] = filter;
      tail = src.connect(f);
    }
    tail.connect(gain).connect(master);
    src.onended = () => gain.disconnect();
    src.start(t);
    src.stop(t + dur + .02);
  }
  function tone(t, from, to, dur, vol, type = 'sine') {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    play(osc, t, dur, vol);
  }
  function noise(t, dur, vol, type, freq) {
    const src = ctx.createBufferSource();
    src.buffer = hiss;
    play(src, t, dur, vol, [type, freq]);
  }
  const notes = (t, list, gap, vol) => list.forEach((f, i) => tone(t + i * gap, f, f, i === list.length - 1 ? .5 : gap * 1.8, vol, 'triangle'));

  return {
    // 球と球: 硬くて高い音。強いほど明るい
    ball: (t, v) => {
      const f = 2100 + v * 700 + Math.random() * 160;
      tone(t, f, f * .92, .035 + v * .03, .5 * v);
      tone(t, f * 2.3, f * 2.2, .018, .22 * v);
      noise(t, .012, .4 * v, 'highpass', 3000);
    },
    // クッション: 鈍くて低い音
    cushion: (t, v) => { tone(t, 170, 80, .11, .55 * v); noise(t, .05, .3 * v, 'lowpass', 600); },
    // ポケット: 落ちて転がる音
    pocket: (t, v) => {
      const k = .5 + v * .5;
      tone(t, 210, 70, .16, .6 * k);
      noise(t, .09, .4 * k, 'lowpass', 800);
      [.13, .2, .26].forEach((d, i) => tone(t + d, 900 - i * 120, 700 - i * 120, .04, .16 * k / (i + 1), 'triangle'));
    },
    // キューで突く: 乾いた短い音
    cue: (t, v) => { tone(t, 900, 420, .04, .3 + .4 * v, 'triangle'); noise(t, .02, .25 + .4 * v, 'bandpass', 1800); },
    turn: (t) => notes(t, [659.3, 880], .09, .2),
    other: (t) => notes(t, [440, 392], .09, .13),
    foul: (t) => { tone(t, 220, 196, .16, .2, 'triangle'); tone(t + .18, 165, 147, .28, .2, 'triangle'); },
    win: (t) => notes(t, [523.3, 659.3, 784, 1046.5, 1318.5], .1, .24),
    lose: (t) => notes(t, [392, 349.2, 311.1, 261.6], .16, .18),
  };
}

export function createSound() {
  let on = true;
  let ctx = null;
  let sounds = null;
  try { on = localStorage.getItem(KEY) !== '0'; } catch { /* 保存できない設定 */ }

  // 音は、画面を押したあとでないと鳴らせない
  function unlock() {
    if (!on) return;
    try {
      ctx ??= new AudioContext();
      sounds ??= build(ctx);
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch { /* 音が使えない端末 */ }
  }
  ['pointerup', 'keydown'].forEach((type) => document.addEventListener(type, unlock));

  return {
    get on() { return on; },
    toggle() {
      on = !on;
      try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* 同上 */ }
      unlock();
    },
    play(kind, v = 1) {
      if (on && sounds && ctx.state === 'running' && !document.hidden) sounds[kind](ctx.currentTime, Math.min(1, v));
    },
  };
}
