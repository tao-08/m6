/* =====================================================================
 *  assets/pinball/sound.js — ミッドナイトパークの音（WebAudio で作る。音源ファイルは無い）
 *  play(event) = 効果音、music(state) = 遊園地のワルツ（場面で速さと厚みが変わる）
 * ===================================================================== */
export function createSound() {
  let ctx = null;
  let master = null;
  let noise = null;
  let muted = localStorage.getItem('pinball.muted') === '1';

  function unlock() {
    if (!ctx && window.AudioContext) {
      ctx = new AudioContext();
      const comp = ctx.createDynamicsCompressor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.9;
      const boost = ctx.createGain();
      boost.gain.value = 2; // 画面ごとに全部の音を同じ倍率で上げる（音どうしの差は変えない）
      master.connect(comp).connect(boost).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx && ctx.state !== 'running') ctx.resume();
  }
  const ready = () => ctx && !muted && ctx.state === 'running';

  function tone(from, to, sec, type = 'sine', vol = 0.12, delay = 0) {
    if (!ready()) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + sec);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + sec + 0.02);
  }
  function hit(freq, sec, vol, delay = 0) { // 乾いた打撃（ソレノイドやゴム）
    if (!ready()) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = noise;
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 1.4;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    s.connect(f).connect(g).connect(master);
    s.start(t);
    s.stop(t + sec);
  }
  const bell = (f, delay = 0, vol = 0.12) => { tone(f, f, 0.5, 'sine', vol, delay); tone(f * 2.76, f * 2.7, 0.22, 'sine', vol * 0.4, delay); };
  const run = (list, gap = 0.08, vol = 0.12) => list.forEach((f, i) => bell(f, i * gap, vol));

  const SOUNDS = {
    flip: () => { hit(900, 0.05, 0.5); tone(120, 60, 0.05, 'square', 0.1); },
    launch: (e) => { hit(500, 0.12, 0.5); tone(100, 500 + 500 * e.power, 0.35, 'sawtooth', 0.07); },
    bumper: (e) => { hit(1500, 0.06, 0.4); bell([523, 587, 659, 784, 880, 1047, 1175][e.i], 0, 0.14); },
    sling: () => { hit(1100, 0.06, 0.45); tone(420, 160, 0.08, 'triangle', 0.14); },
    wall: (e) => hit(2200, 0.03, Math.min(0.22, e.v / 4500)),
    drop: (e) => { hit(700, 0.08, 0.5); bell(660 + e.i * 90, 0.02, 0.1); },
    cell: () => tone(260, 1040, 0.2, 'sawtooth', 0.06),
    gallery: () => { hit(2600, 0.05, 0.5); bell(1319); },
    target: (e) => { hit(1800, 0.06, 0.5); bell(988 + (e.i % 4) * 110, 0.02, 0.1); },
    lucky: () => run([1319, 1047, 1319, 1568], 0.08),
    lottery: () => run([784, 880, 988, 1047, 1175, 1319, 1568, 2093], 0.06, 0.15),
    frenzy: () => run([1047, 1568, 1047, 1568, 2093], 0.08, 0.15),
    lane: () => bell(1047, 0, 0.09),
    lanes: () => run([784, 988, 1175, 1568]),
    tick: () => hit(3200, 0.02, 0.16),
    rail: () => { hit(420, 0.25, 0.3); tone(180, 620, 0.5, 'triangle', 0.08); },
    railEnd: () => hit(600, 0.1, 0.35),
    star: (e) => bell(1175 + e.i * 120, 0, 0.09),
    wish: () => run([1175, 1397, 1760, 2349, 2794], 0.07, 0.14),
    combo: (e) => run([523, 659, 784, 1047].map((f) => f * (1 + Math.min(6, e.n) * 0.12)), 0.05),
    hole: () => tone(520, 90, 0.4, 'sine', 0.18),
    eject: () => { hit(380, 0.12, 0.6); tone(110, 500, 0.12, 'square', 0.07); },
    gain: (e) => run(e.double ? [659, 988, 1319, 1976] : [659, 988], 0.07, 0.1),
    stopper: () => { hit(800, 0.08, 0.5); bell(784, 0.02, 0.08); },
    ride: () => run([523, 659, 784], 0.1),
    rideTick: () => bell(1047, 0, 0.06),
    prize: () => run([1047, 1319, 1568, 2093], 0.07, 0.15),
    charge: () => tone(260, 1040, 0.3, 'sawtooth', 0.06),
    relaunch: () => { hit(300, 0.2, 0.6); run([523, 784], 0.07); },
    relaunchLit: () => run([784, 1047], 0.08),
    kickback: () => { hit(300, 0.2, 0.8); run([392, 784], 0.07); },
    mission: () => run([392, 523, 659, 523, 784], 0.1),
    step: () => bell(1568, 0.05, 0.07),
    complete: () => run([523, 659, 784, 1047, 784, 1047, 1319, 1568], 0.09, 0.15),
    fail: () => { tone(300, 40, 1.4, 'sawtooth', 0.12); hit(200, 0.4, 0.5); },
    field: () => run([880, 1109, 1319]),
    mystery: () => run([440, 622, 880, 1245], 0.07),
    hurry: () => run([988, 988, 988], 0.12),
    hurryGet: () => run([1047, 1319, 1568, 2093], 0.06),
    skill: () => run([784, 1047, 1319, 1568, 2093], 0.06),
    jackpot: () => { hit(180, 0.4, 0.8); run([1047, 1319, 1568, 2093, 1568, 2093], 0.07, 0.17); },
    super: () => { hit(140, 0.6, 1); run([523, 784, 1047, 1319, 1568, 2093, 2637, 3136], 0.07, 0.18); },
    multi: () => { tone(80, 900, 1.1, 'sawtooth', 0.1); run([440, 523, 659, 880], 0.16); },
    parade: () => run([523, 523, 784, 784, 1047, 1319, 1568, 2093], 0.11, 0.17),
    extra: () => run([1319, 1568, 2093], 0.13, 0.16),
    save: () => run([659, 880], 0.1),
    drain: () => { tone(400, 45, 1, 'triangle', 0.2); hit(160, 0.3, 0.5); },
    ghost: () => { tone(900, 300, 0.35, 'sine', 0.16); tone(930, 280, 0.35, 'triangle', 0.08, 0.04); },
  };

  /* ---------- 曲（3 拍子。低音 → 和音・和音、上に手回しオルガンのような旋律） ---------- */
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);
  const CHORDS = [[45, 57, 60, 64], [45, 57, 60, 64], [50, 57, 62, 65], [45, 57, 60, 64], [52, 56, 59, 64], [52, 56, 62, 64], [45, 57, 60, 64], [52, 56, 59, 62]];
  const TUNE = [76, 0, 72, 69, 0, 72, 77, 76, 74, 72, 0, 0, 71, 0, 74, 80, 0, 77, 76, 0, 72, 71, 68, 0];
  let next = 0;
  let beat = 0;
  function music(mode) { // 'off' | 'calm' | 'mission' | 'multi'
    if (!ready() || mode === 'off') { next = 0; return; }
    const sec = { calm: 0.36, mission: 0.27, multi: 0.2 }[mode];
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
    while (next < ctx.currentTime + 0.2) {
      const d = next - ctx.currentTime;
      const [bass, ...chord] = CHORDS[Math.floor(beat / 3) % CHORDS.length];
      if (beat % 3 === 0) tone(hz(bass), hz(bass), sec * 1.2, 'triangle', 0.09, d);
      else for (const n of chord) tone(hz(n), hz(n), sec * 0.5, 'square', 0.011, d);
      const n = TUNE[beat % TUNE.length];
      if (n && (mode !== 'calm' || Math.floor(beat / 24) % 2 === 0)) {
        tone(hz(n), hz(n), sec * 0.95, 'triangle', 0.035, d);
        if (mode === 'multi') tone(hz(n + 12), hz(n + 12), sec * 0.6, 'square', 0.01, d);
      }
      beat++;
      next += sec;
    }
  }

  return {
    unlock,
    music,
    play: (e) => { if (SOUNDS[e.type]) SOUNDS[e.type](e); },
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      localStorage.setItem('pinball.muted', muted ? '1' : '0');
      if (master) master.gain.value = muted ? 0 : 0.9;
    },
    suspend: () => ctx && ctx.suspend(),
  };
}
