/* =====================================================================
 *  assets/instrument_tape.js — 計算できた所から、弦の音を流す（instrument_play.js が使う）
 * =====================================================================
 *  5秒分の計算を待つと、押してから鳴るまでが遅れる。出だしだけで鳴らし始め、流している間に、続きの入った全体へ差し替える。
 *  差し替えは標本の単位で合わせるので、つなぎ目は残らない。同じファイルを、画面と AudioWorklet の両方で読む。
 * ===================================================================== */
export const FADE = 0.03; // 出だしだけの音の終わりを消す長さ（秒）
const HUSH = 0.012, GONE = 0.1; // 弦を止めたときの消え方と、消えたことにする時間（秒）
const LEAN = 0.008; // アームの倍率が届く速さ（秒）
const SWELL = 0.005; // 差し替えが遅れたときに、音を戻す長さ（秒）

/** 弦ごとに音を1つ流す。rate = 音の標本の数（1秒あたり）、out = 出す側の数 */
export function createReel(rate, out) {
  let notes = [];
  let nudges = []; // 浮いた台の揺れ { list: 弦ごとの効き方, tilt: 傾きの並び, seconds, when }
  const speeds = []; // 弦 → { now, to, curve, from, seconds }
  const speedOf = (string) => (speeds[string] ??= { now: 1, to: 1, curve: null });
  return {
    /** when = 鳴らす時刻（秒）。過ぎていれば、すぐ鳴らす。loud = 音の大きさの倍率 */
    play(id, string, wave, when = 0, loud = 1) { notes.push({ id, string, wave, when, loud, at: 0, on: false, gain: 1, end: Infinity }); },
    /** 続きの入った全体に差し替える */
    more(id, wave) {
      const note = notes.find((n) => n.id === id);
      if (!note) return;
      note.gain = Math.min(1, Math.max(0, (note.wave.length - note.at) / (FADE * rate))); // 消えかけていたら、そこから戻す
      note.wave = wave;
    },
    stop(id, when = 0) { const note = notes.find((n) => n.id === id); if (note) note.end = Math.min(note.end, when); },
    /** list = 弦ごとの倍率。seconds があれば、弦ごとの倍率の並びを、その時間をかけてたどる */
    bend(list, seconds, time) {
      list.forEach((v, string) => { // 数でない倍率が1つでも入ると、出る音が壊れて、以後は何も鳴らなくなる
        const s = speedOf(string), curve = seconds > 0 && v.every(Number.isFinite), to = curve || seconds ? v[v.length - 1] : v;
        if (Number.isFinite(to)) Object.assign(s, curve ? { curve: v, from: time, seconds, to } : { to, curve: null });
      });
    },
    /** 弾いた反動で台が揺れ、鳴っている弦すべての高さが動く。アームの動きに重ねる */
    nudge(list, tilt, seconds, when = 0) { if (list.every(Number.isFinite) && tilt.every(Number.isFinite) && seconds > 0) nudges.push({ list, tilt, seconds, when }); },
    /** 鳴らし始める音は、アームの今の位置から */
    fill(into, time) {
      const n = into.length, tall = n / out;
      speeds.forEach((s) => {
        if (s.curve) {
          const x = (time - s.from) / s.seconds * (s.curve.length - 1), i = Math.floor(x);
          if (i >= s.curve.length - 1) { s.now = s.to; s.curve = null; } else s.now = s.curve[i] + (s.curve[i + 1] - s.curve[i]) * (x - i);
        } else s.now = s.to + (s.now - s.to) * Math.exp(-tall / LEAN);
      });
      nudges = nudges.filter((v) => time < v.when + v.seconds);
      const tilts = nudges.map(({ tilt, seconds, when }) => { const x = Math.max(0, (time - when) / seconds * (tilt.length - 1)), i = Math.floor(x); return tilt[i] + ((tilt[i + 1] ?? 0) - tilt[i]) * (x - i); });
      notes = notes.filter((note) => {
        if (note.when >= time + tall) return note.end > note.when;
        let i = 0;
        if (!note.on) { note.on = true; i = Math.max(0, Math.ceil((note.when - time) * out)); }
        const { wave } = note, step = speedOf(note.string).now * nudges.reduce((all, { list }, j) => all + (list[note.string] ?? 0) * tilts[j], 1) * rate / out, last = wave.length - 1;
        for (; i < n; i++, note.at += step) {
          if (note.at >= last) continue; // 続きを待つ間も進める
          const k = Math.floor(note.at), part = note.at - k, late = time + i / out - note.end;
          if (note.gain < 1) note.gain = Math.min(1, note.gain + 1 / (SWELL * out));
          into[i] += (wave[k] + (wave[k + 1] - wave[k]) * part) * note.loud * note.gain * (late > 0 ? Math.exp(-late / HUSH) : 1);
        }
        return note.at < 6 * rate && time + tall < note.end + GONE;
      });
    },
  };
}

if (typeof AudioWorkletProcessor !== 'undefined') {
  registerProcessor('isim-tape', class extends AudioWorkletProcessor {
    constructor({ processorOptions: { rate } }) {
      super();
      const reel = createReel(rate, sampleRate);
      this.reel = reel;
      this.port.onmessage = ({ data: [name, ...rest] }) => { if (name === 'bend') reel.bend(...rest, currentTime); else reel[name](...rest); };
    }
    process(_, [[out]]) { this.reel.fill(out, currentTime); return true; }
  });
}

/** 画面の側。使えない端末では null。into = 音を送る先 */
export async function createTape(ac, rate, into) {
  if (!ac.audioWorklet) return null;
  try {
    await ac.audioWorklet.addModule(import.meta.url);
    const node = new AudioWorkletNode(ac, 'isim-tape', { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { rate } });
    node.connect(into);
    const send = (...message) => node.port.postMessage(message);
    return { play: (...a) => send('play', ...a), more: (...a) => send('more', ...a), stop: (...a) => send('stop', ...a), bend: (...a) => send('bend', ...a), nudge: (...a) => send('nudge', ...a) };
  } catch { return null; }
}
