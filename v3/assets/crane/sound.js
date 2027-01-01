// クレーンゲームの効果音（BGM はなし）。音源ファイルは使わず、Web Audio で作る。音が使えない端末では何もしない
const KEY = 'crane_sound';

/** ctx の上に音の部品を組む（OfflineAudioContext でも鳴らせる） */
export function build(ctx) {
  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  master.gain.value = .6;
  comp.threshold.value = -16;
  comp.ratio.value = 6;
  const boost = ctx.createGain();
  boost.gain.value = 2; // 画面ごとに全部の音を同じ倍率で上げる（音どうしの差は変えない）
  master.connect(comp).connect(boost).connect(ctx.destination);

  const hiss = ctx.createBuffer(1, Math.ceil(ctx.sampleRate / 2), ctx.sampleRate);
  const data = hiss.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  /** すぐ立ち上がって減っていく音量を付けて鳴らし、終わったら外す */
  function envelope(src, t, dur, vol, filter) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + .006);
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
  function tone(t, from, to, dur, vol, type = 'triangle') {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    envelope(osc, t, dur, vol);
  }
  function noise(t, dur, vol, type, freq) {
    const src = ctx.createBufferSource();
    src.buffer = hiss;
    envelope(src, t, dur, vol, [type, freq]);
  }
  const notes = (t, list, gap, vol, last = gap * 3) => list.forEach((f, i) => tone(t + i * gap, f, f, i === list.length - 1 ? last : gap * 1.6, vol));
  const thud = (t, vol) => { tone(t, 150, 62, .13, .5 * vol, 'sine'); noise(t, .07, .35 * vol, 'lowpass', 420); };
  const clack = (t, a, b) => [a, b].forEach((f, i) => { noise(t + i * .07, .03, .3, 'bandpass', f * 2); tone(t + i * .07, f, f * .9, .05, .16); });
  /** シャッターのガラガラ。板が当たる音を、高さを変えながら並べる */
  const rattle = (t, from, to) => Array.from({ length: 7 }, (_, i) => noise(t + i * .036, .03, .16, 'bandpass', from + ((to - from) * i) / 6));
  const chute = (t) => { tone(t, 880, 260, .26, .2, 'sine'); thud(t + .27, .7); };

  const SOUNDS = {
    press: (t) => { tone(t, 620, 330, .09, .3, 'sine'); noise(t, .025, .15, 'bandpass', 2200); },
    close: (t) => clack(t, 900, 700),
    open: (t) => clack(t, 650, 950),
    thud,
    shutterClose: (t) => { rattle(t, 1500, 700); thud(t + .27, .4); },
    shutterOpen: (t) => rattle(t, 700, 1600),
    win: (t) => { chute(t); notes(t + .42, [523.3, 659.3, 784, 1046.5], .09, .26, .4); },
    gold: (t) => {
      chute(t);
      notes(t + .42, [523.3, 659.3, 784, 1046.5, 1318.5, 1568], .08, .24, .6);
      [2093, 2637, 3136, 2637, 3136].forEach((f, i) => tone(t + .9 + i * .07, f, f, .18, .07, 'sine'));
    },
    miss: (t) => { tone(t, 392, 392, .18, .2, 'sine'); tone(t + .17, 329.6, 311, .34, .18, 'sine'); },
    fanfare: (t) => {
      notes(t, [523.3, 523.3, 523.3, 659.3, 784, 1046.5], .11, .24, .7);
      [130.8, 196].forEach((f) => tone(t + .55, f, f, .7, .2));
      tone(t + .55, 784, 784, .7, .12);
    },
  };

  /** モーターのうなり。[高さ, 音量, 揺れの幅] */
  const HUMS = { move: [92, .13, 0], down: [72, .13, 0], up: [100, .13, 2.5], carry: [84, .14, 4] };

  function hum(kind, t) {
    const [freq, level, wobble] = HUMS[kind];
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + .06);
    filter.connect(gain).connect(master);
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 9;
    depth.gain.value = wobble;
    lfo.connect(depth);
    const oscs = [['triangle', 1], ['sawtooth', 2.01]].map(([type, k]) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq * k;
      depth.connect(osc.frequency);
      osc.connect(filter);
      osc.start(t);
      return [osc, k];
    });
    lfo.start(t);
    let pitch = 1;
    return {
      kind,
      /** rate = 速さに合わせた高さの倍率 */
      tune(rate, now) {
        if (Math.abs(rate - pitch) < .02) return;
        pitch = rate;
        oscs.forEach(([osc, k]) => osc.frequency.setTargetAtTime(freq * k * rate, now, .05));
      },
      stop(now) {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(0, now + .06);
        oscs[0][0].onended = () => gain.disconnect();
        [lfo, ...oscs.map(([o]) => o)].forEach((o) => o.stop(now + .08));
      },
    };
  }

  return { play: (name, t, vol = 1) => SOUNDS[name](t, vol), hum, names: Object.keys(SOUNDS) };
}

/** 画面で使う側。最初に触れたときに用意し、隠れている間は止める */
export function createSound() {
  let on = true;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* 保存できない */ }
  let ctx = null;
  let kit = null;
  let loop = null;
  const playedAt = {};

  function unlock() {
    if (!on || document.hidden) return;
    try {
      if (!ctx) {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        ctx = new Context();
        kit = build(ctx);
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch { kit = null; }
  }
  const ready = () => on && kit && !document.hidden && ctx.state === 'running';
  const safe = (run) => { try { run(); } catch { /* 音が出せなくても遊べる */ } };

  function stop() {
    if (loop) safe(() => loop.stop(ctx.currentTime));
    loop = null;
  }
  function rest() {
    stop();
    if (ctx) safe(() => ctx.suspend().catch(() => {}));
  }

  for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(type, unlock, true);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) rest();
    else if (ctx) unlock();
  });
  addEventListener('pagehide', rest);

  return {
    get on() { return on; },
    set(value) {
      on = value;
      try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* 保存できない */ }
      if (on) unlock();
      else rest();
    },
    /** 同じ音は gap 秒あけて鳴らす */
    play(name, vol = 1, gap = .06) {
      if (!ready() || ctx.currentTime - (playedAt[name] ?? -9) < gap) return;
      playedAt[name] = ctx.currentTime;
      safe(() => kit.play(name, ctx.currentTime, vol));
    },
    /** kind = null で止める */
    hum(kind, rate = 1) {
      if (loop && (loop.kind !== kind || !ready())) stop();
      if (!kind || !ready()) return;
      safe(() => {
        loop ??= kit.hum(kind, ctx.currentTime);
        loop.tune(rate, ctx.currentTime);
      });
    },
  };
}
