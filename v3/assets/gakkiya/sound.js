// 8ビット風の効果音と BGM。音源ファイルは使わず、Web Audio で作る。
const KEY = 'gakkiya_sound';
let on = true;
try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* 保存できない */ }

let ctx = null, master, bgm, hiss;

// ブラウザは操作があるまで音を出させないので、最初に触れたときに用意する
function unlock() {
  if (!on || document.hidden) return;
  if (!ctx) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    ctx = new Context();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    bgm = ctx.createGain();
    bgm.gain.value = rate ? 0.5 : 0;
    bgm.connect(master);
    hiss = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() < 0.5 ? -1 : 1;
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, unlock, true);
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend().catch(() => {});
  else unlock();
});

export const isOn = () => on;
export function setOn(value) {
  on = value;
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* 保存できない */ }
  if (on) unlock();
  else ctx?.suspend().catch(() => {});
}

// ---------- 音の部品 ----------
function envelope(node, out, t, dur, vol) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t);
  gain.gain.setValueAtTime(vol, t + dur * 0.6);
  gain.gain.linearRampToValueAtTime(0, t + dur);
  node.connect(gain).connect(out);
  node.start(t);
  node.stop(t + dur);
}
function tone(out, type, from, to, t, dur, vol) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  envelope(osc, out, t, dur, vol);
}
function noise(out, t, dur, vol, rate = 1) {
  const src = ctx.createBufferSource();
  src.buffer = hiss;
  src.loop = true;
  src.playbackRate.value = rate;
  envelope(src, out, t, dur, vol);
}
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// ---------- 効果音 ----------
const run = (notes, gap, vol = 0.3) => (t, v) => notes.forEach((n, i) => tone(master, 'square', hz(n), hz(n), t + i * gap, i === notes.length - 1 ? gap * 3 : gap, vol * v));
const SOUNDS = {
  count: run([69], 0.05),
  go: run([81], 0.14),
  tick: run([88], 0.02, 0.2),
  pick: run([72, 79], 0.04, 0.22),
  coin: run([83, 88], 0.07),
  bonus: run([79, 84, 88, 91, 96], 0.06),
  crown: run([72, 76, 79, 84], 0.06),
  notice: run([84, 79, 84, 88], 0.08, 0.25),
  win: run([72, 72, 72, 77, 81, 79, 84], 0.12),
  lose: run([72, 71, 69, 67], 0.16),
  dash: (t, v) => { noise(master, t, 0.12, 0.12 * v, 0.5); tone(master, 'square', 220, 660, t, 0.12, 0.12 * v); },
  toss: (t, v) => tone(master, 'square', 400, 1100, t, 0.12, 0.2 * v),
  hit: (t, v) => { noise(master, t, 0.16, 0.3 * v, 0.3); tone(master, 'square', 330, 70, t, 0.18, 0.3 * v); },
  hurt: (t, v) => { noise(master, t, 0.25, 0.3 * v, 0.15); tone(master, 'square', 500, 50, t, 0.35, 0.35 * v); },
};
const playedAt = {};
export function play(name, vol = 1) {
  if (!on || ctx?.state !== 'running') return;
  if (ctx.currentTime - (playedAt[name] ?? -1) < 0.06) return; // 同時に重なって割れるのを防ぐ
  playedAt[name] = ctx.currentTime;
  SOUNDS[name](ctx.currentTime, vol);
}

// ---------- BGM（8分音符。. は休み、- は伸ばす） ----------
const LEAD = `
  E5 G5 . G5 C6 . B5 G5 | A5 . E5 . C5 E5 A5 - | F5 A5 . A5 C6 . A5 F5 | G5 - D5 . G5 A5 B5 -
  | E5 G5 . G5 C6 . B5 G5 | A5 . C6 . E6 D6 C6 - | A5 C6 . A5 F5 . A5 C6 | B5 D6 . B5 G5 - - .
  | C6 - A5 . C6 - A5 . | D6 - B5 . D6 - B5 . | E6 D6 B5 G5 E5 G5 B5 - | C6 B5 A5 E5 A5 - - .
  | F5 A5 C6 A5 F5 A5 C6 - | G5 B5 D6 B5 G5 B5 D6 - | E6 . E6 . D6 C6 . G5 | C6 - - . G5 A5 B5 .`.replaceAll('|', '').trim().split(/\s+/);
const CHORDS = 'C Am F G C Am F G F G Em Am F G C C'.split(' ');
const TRIADS = { C: [48, 52, 55], Am: [45, 48, 52], F: [41, 45, 48], G: [43, 47, 50], Em: [40, 43, 47] };
const midi = (name) => ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 })[name[0]] + 12 * (Number(name[1]) + 1);

let step = 0, nextAt = 0, rate = 0;
function schedule(t, len) {
  const beat = step % 8, chord = TRIADS[CHORDS[Math.floor(step / 8)]], note = LEAD[step];
  if (note.length > 1) {
    let hold = 1;
    while (LEAD[step + hold] === '-') hold++;
    tone(bgm, 'square', hz(midi(note)), hz(midi(note)), t, len * (hold - 0.15), 0.16);
  }
  const root = hz(chord[0] + (beat % 2 ? 12 : 0));
  tone(bgm, 'triangle', root, root, t, len * 0.85, 0.45);
  for (const half of [0, 1]) {
    const f = hz(chord[(step * 2 + half) % 3] + 24);
    tone(bgm, 'square', f, f, t + half * len / 2, len * 0.4, 0.05);
  }
  if (beat % 4 === 0) tone(bgm, 'triangle', 160, 45, t, 0.1, 0.6);
  else if (beat % 4 === 2) noise(bgm, t, 0.09, 0.14, 0.4);
  else noise(bgm, t, 0.03, 0.07);
  step = (step + 1) % LEAD.length;
}
setInterval(() => {
  if (!rate || !on || ctx?.state !== 'running') return;
  if (nextAt < ctx.currentTime) nextAt = ctx.currentTime + 0.05;
  while (nextAt < ctx.currentTime + 0.25) {
    const len = 60 / 150 / 2 / rate;
    schedule(nextAt, len);
    nextAt += len;
  }
}, 80);

/** speed: 0 で止める、1 が普通の速さ */
export function music(speed) {
  if (speed === rate) return;
  rate = speed;
  bgm?.gain.setTargetAtTime(rate ? 0.5 : 0, ctx.currentTime, 0.02);
}
export function rewind() { step = 0; }
