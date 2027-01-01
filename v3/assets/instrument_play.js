/* =====================================================================
 *  assets/instrument_play.js — 楽器の音を鳴らす所（楽器シミュレーターのプレイと、ギャラリーの「演奏する」）
 * =====================================================================
 *  楽器 → 数字は instrument_sound.js、数字 → 波形は instrument_voice.js（Worker）。ここは再生と、押す所だけを持つ。
 *  鳴らす道具（AudioContext）は、最初に押したときに作る。計算した音は、楽器か設定が変わるまで使い回す。
 * ===================================================================== */
import { knobName } from './guitar_wiring.js';
import { BODY_WOOD_NAMES, CURVE_NAMES, DENSE_NAMES, GAUGE_NAMES, POT_NAMES, TURNS_NAMES, WIRE_NAMES, soundOf, windingOf, stringTypeNames, standardBodyWood, isAcoustic, toneOf, withTone } from './instrument_sound.js';
import { AMPS, backOf, knobsAt } from './instrument_amp.js';
import { handsOf, netOf, restOf, rewind, evenOf } from './instrument_voice.js';
import { createBoard } from './instrument_circuit.js';
import { createAmpView } from './instrument_amp_view.js';
import { pickArt } from './instrument_pick.js';
import { FADE, createTape } from './instrument_tape.js';

const RATE = 44100;
const FRETS = 12; // 楽器シミュレーターの指板で押せるフレットの数（0 は開放弦）。演奏の画面は楽器のフレットすべて
const MARKS = { 3: '•', 5: '•', 7: '•', 9: '•', 12: '••', 15: '•', 17: '•', 19: '•', 21: '•', 24: '••' };
const KEEP = 80; // 使い回す音の数
const SECONDS = 5; // 1音の長さ（秒）
const REST = 0.1; // 続きの計算を始めるまで待つ時間（秒）
const CREW = Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 2)); // 計算する Worker の数。1つは出だしだけを受け持ち、続きの計算に待たされない
// コード。低い弦からのフレット。null は弾かない
const CHORDS = { C: [null, 3, 2, 0, 1, 0], D: [null, null, 0, 2, 3, 2], E: [0, 2, 2, 1, 0, 0], G: [3, 2, 0, 0, 0, 3], Am: [null, 0, 2, 2, 1, 0], Em: [0, 2, 2, 0, 0, 0] };
const MODES = { clean: 'クリーン', crunch: 'クランチ', lead1: 'リード1', lead2: 'リード2' };
const KNOBS = { gain: 'ゲイン', bass: 'ベース', mid: 'ミドル', treble: 'トレブル', master: 'ボリューム', presence: 'プレゼンス', cut: 'カット', fac: 'F.A.C.', drive: 'H.F. ドライブ', solid: 'SOLID', comp: 'コンプ', reverb: 'リバーブ', speed: 'スピード', depth: 'デプス', ...Object.fromEntries(['30Hz', '64Hz', '125Hz', '250Hz', '500Hz', '1kHz', '2kHz', '3kHz', '5kHz', '8kHz'].map((name, i) => [`eq${i + 1}`, name])) };
const SWITCHES = { bright: 'ブライト', sway: '揺れ' }; // 段で切り替わるもの（AMPS の switches）
const STEPS = { BRIGHT: 'ブライト', BRI: 'ブライト', VIB: 'ビブラート', TREM: 'トレモロ', CHORUS: 'コーラス' }; // 印字 → 名前。無いものは印字のまま
const dialName = (kind, id) => AMPS[kind].labels?.[id] ?? KNOBS[id];
// チャンネルごとに別のつまみがあるアンプ。[差し込み口の名前からチャンネルを読む形, 別になるつまみ（null はすべて）]
const SIDES = { fender: [/^\D+/, null], jc: [/^ch\d/, null], svt: [/\d$/, null], vox: [/^\D+/, ['gain']], bassman: [/^\D+/, ['gain']] };
const VOLTS = { gt: 0.75, ba: 1.8 }; // 鳴らしている音の大きさ → ピックアップの電圧。ギターは実測（sound-au.com の guitar-voltage.htm の Samick。1弦と6弦を、ピックアップ3つで弾いた電圧の合計）に合わせた。もう1本の Maton は抵抗が 2kΩ と低く、普通のハムバッカーと違うので外した。ベースは推定
const PEDAL_LOAD = 1e6; // エフェクターの入力の抵抗（Ω）。オフでもバッファを通る（pedal_model.js の PEDAL_INPUT）
const PEDALS = [['', 'なし'], ['od3', 'OD-3'], ['bd2', 'BD-2']];
const STRUM = 0.028; // 隣の弦へ移る時間（秒）
// 続けて弾く弦の、1本だけ弾くときに対する大きさ。ギターは、VOLTS と同じ実測で、E のコードが1弦と6弦の平均の約2倍になる値。ほかは前に置いた値のまま（推定）
const SWEPT = { gt: 0.85, ba: 0.54, ac: 0.54 };
const TOOLS = { finger: '指', nylon: 'ナイロン', celluloid: 'セルロイド', tortex: 'トーテックス', ultem: 'ウルテム' }; // ピックは柔らかい順
const SLOTS = ['フロント', 'センター', 'リア'];
const SPOTS = { gt: [0.03, 0.12, 0.25], ba: [0.04, 0.15, 0.3], ac: [0.04, 0.14, 0.26] }; // 弾く位置 [最小, 最初, 最大]。駒から m

/** 要素を作る */
export const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) node.addEventListener(ev, fn);
    else if (k === 'text') node.textContent = v;
    else if (k === 'class') node.className = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c) node.append(c);
  return node;
};

/** つまみの名前。鳴り方が変わらないつまみは null */
function labelOf(sound, name, on) {
  if (name[0] === 'R') return name === 'RV' ? 'プリセットボリューム' : 'プリセットトーン'; // ジャズマスターの、上の角の回路
  if (!sound.eq && (name[0] === 'B' || name[0] === 'M')) return null; // スティングレイ。回路の値がわからない
  return knobName(sound.knobs, name, { eq: sound.eq, on, master: sound.master });
}
/** onTurn = つまみの位置が変わったとき（3D のつまみの絵を合わせる）、voice = instrument_voice.js の URL、amps = instrument_amp.js の URL、onFlow = 鳴っている間の電流（instrument_xray.js の光らせる関数に渡す）、touchable() = 3D の弦に触れて弾けるか（省くと、弾く欄が開いている間）、onRing(弦, フレット, 揺れ, いつから, 今の時刻を返す関数) = 弦が鳴り始めたとき。揺れが null なら止めたとき */
export function createPlayer({ voice, amps, pedals = '', onFlow, onTurn, onRing, touchable = null }) {
  let sound = null, specKey = '';
  let picks = 0, at = null, force = 1;
  let held = null, live = false; // 押さえているコード、鳴らしたことがあるか（切り替えの絵は、鳴らしてから音に合わせる）
  let flicked = {}; // そのほかの切り替えの位置（sound.switches の id ごと）
  let turns = {}, on = true; // 楽器のつまみの位置（sound.knobs の役目ごと）と、TRBX のアクティブ
  const chosen = { gt: 'fender', ba: 'svt' }, turned = {}; // 使うアンプ（'' はなし）、アンプごとのつまみ
  let kind = null, mm = 0.73; // 弾く物。null は、ベースなら指、ほかはピック
  let ac = null, input = null, cab = null, line = null, amp = null, ready = null;
  let crew = [], jobs = [], broken = false, last = 0;
  let slow = 0; // 1音の全体の計算にかかる時間（秒）
  let tape = null; // 出だしから流す所（使えない端末では、全体を待って鳴らす）
  const cache = new Map();   // 弦・フレット・設定 → { head, full, live }。head = 出だし、full = 全体の Promise（やめたら null）
  const ringing = new Map(); // 弦 → 鳴っている音
  let rates = []; // アームで変わった、弦ごとの高さの倍率
  let strumTurn = 0, struck = { string: -1, at: -1 }; // struck = 前に弾いた弦と時刻
  const inside = createAmpView(); // アンプの中の絵
  const pedal = { kind: '', on: true, knobs: { level: 0.5, tone: 0.5, drive: 0.5 } }; // ギターとアンプの間のエフェクター（演奏の画面）
  let stompbox = null, loading = null; // その音を作る AudioWorklet
  let room = null, plug = () => {}; // 演奏の画面から渡される関数（ほかの画面では null）と、ジャックに刺す関数
  let front = null, fronting = null, whole = false; // アンプの実物の3D（開いたときに読み込む。使えない環境では false）と、全体を見ているか
  let looking = false, how = 'flat'; // アンプの中を見ているか、どう見るか
  const circuit = createBoard((flow) => { if (sound?.choices[picks]) onFlow?.({ ...flow, used: usedNow() }); }, (key, value, done) => {
    if (flicked.rhythm) { turn(key === 'volume' ? 'RV' : 'RT', value, done); return; }
    const names = { low: ['B'], mid: ['M'], high: ['T'] }[key] ?? drawnKnobs(key === 'volume' ? 'V' : 'T');
    names.forEach((name, i) => turn(name, value, done && i === names.length - 1));
    onTurn?.();
  });
  /** 回路の絵のつまみに当たる、使っているピックアップのつまみ */
  const drawnKnobs = (kind) => { const own = [...new Set(sound.choices[picks].map((i) => `${kind}${sound.pickups.length < 2 ? Number(sound.pickups[i].slot > 0) : Math.min(i, 1)}`))].filter((name) => sound.knobs.includes(name)); return own.length ? own : [kind].filter((name) => sound.knobs.includes(name)); };

  const usedNow = () => (flicked.rhythm ? [0] : sound.choices[picks]); // 鳴らすピックアップの番号
  const thin = () => sound.thins[picks] ?? null; // コンデンサ越しにつながるピックアップ
  const tool = () => kind ?? (sound.bass ? 'finger' : 'celluloid');
  const spots = () => SPOTS[sound.acoustic ? 'ac' : sound.pre];
  const fail = () => { broken = true; for (const { job } of crew) job?.done(null); for (const job of jobs) job.done(null); jobs = []; update(); };

  /* ----- 計算 ----- */
  function start() {
    if (crew.length || broken) return;
    try { crew = Array.from({ length: CREW }, () => ({ worker: new Worker(voice, { type: 'module' }), spec: null, job: null })); } catch { fail(); return; }
    for (const mate of crew) {
      mate.worker.onerror = fail;
      mate.worker.onmessage = ({ data }) => {
        const { job } = mate;
        mate.job = null;
        if (!job.head) { const took = (performance.now() - job.from) / 1000; slow = slow ? slow + (took - slow) * 0.3 : took; }
        job.done(data);
        share();
      };
    }
  }
  /** 急ぐ順。押された音の出だし、鳴っている音の続き、先回りの出だし、先回りの続き */
  const rankOf = ({ head, entry }) => (head ? 0 : 1) + (entry.live ? 0 : 2);
  /** 手の空いた Worker に渡す。続きは少し待ち、その間に弾かれた弦の出だしを先に済ませる */
  function share() {
    crew.forEach((mate, i) => {
      if (mate.job || broken) return;
      const job = jobs.filter(({ head, after }) => head || (i > 0 && performance.now() >= after)).reduce((a, b) => (a && rankOf(a) <= rankOf(b) ? a : b), null);
      if (!job) return;
      jobs.splice(jobs.indexOf(job), 1);
      mate.job = job;
      if (mate.spec !== job.spec) { mate.spec = job.spec; mate.worker.postMessage({ spec: job.spec }); }
      job.from = performance.now();
      mate.worker.postMessage({ id: ++last, rate: RATE, note: job.note });
    });
  }
  /** 出だしの長さ（秒）。全部の弦を続けて弾いても、流し終わる前に続きの計算が間に合うようにする */
  const headOf = () => Math.min(2.5, Math.max(0.4, 0.1 + REST + 1.6 * slow * sound.count / (CREW - 1)));
  /** live = 今すぐ鳴らす音か（先回りの計算なら false） */
  function wave(string, fret, live) {
    const load = loadOf(), key = `${string}:${fret}:${at}:${load}`;
    if (!cache.has(key)) {
      if (cache.size >= KEEP) cache.delete(cache.keys().next().value);
      start();
      const entry = { live }, note = { string, fret, picks: sound.choices[picks], thin: thin(), turns: { ...turns }, on, set: flicked, flip: picks === sound.flip, force, tool: { kind: tool(), mm }, at: at ?? spots()[1], load };
      const ask = (head, extra) => new Promise((done) => { if (broken) done(null); else jobs.push({ head, entry, done, after: performance.now() + REST * 1000, spec: sound, note: { ...note, ...extra } }); });
      entry.head = ask(true, { seconds: headOf(), fading: FADE });
      entry.full = ask(false, { seconds: SECONDS });
      cache.set(key, entry);
    }
    const entry = cache.get(key);
    entry.live ||= live;
    share();
    setTimeout(share, REST * 1000 + 1);
    return entry;
  }
  /** 計算した音を捨てる。鳴らしている音の続きだけは残す */
  function forget() {
    cache.clear();
    jobs = jobs.filter((job) => { if (!job.entry.live) job.done(null); return job.entry.live; });
  }
  /** 開放弦を先に計算し、鳴らす道具も用意しておき、最初の1音を待たせない */
  const warm = () => { if (!sound) return; for (let i = 0; i < sound.count; i++) wave(i, 0, false); if (view || touchable?.()) prepare(); };

  /* ----- 再生 ----- */
  const wake = () => { if (!live) { live = true; onTurn?.(); } };
  function prepare() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { fail(); return false; }
    if (!ac) {
      ac = new AC({ latencyHint: 'balanced' }); // アンプの計算が一瞬遅れても途切れないように、少し先まで作っておく
      const filter = (type, frequency, Q, gain = 0) => { const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.Q.value = Q; f.gain.value = gain; return f; };
      const out = ac.createDynamicsCompressor(), trim = ac.createGain(); // 全部の弦を最も強く弾いても、最大を超えて割れないように
      out.threshold.value = -12; out.ratio.value = 20; out.attack.value = 0; out.knee.value = 20; out.release.value = 0.15;
      trim.gain.value = 0.8; // 圧縮の後に自動で上がる分を戻す
      out.connect(trim).connect(ac.destination);
      input = ac.createGain();
      input.gain.value = 0.5;
      cab = ac.createGain(); line = ac.createGain();
      // アンプのスピーカー。低すぎる音と 5kHz より上は出ない
      const chain = [filter('highpass', 70, 0.8), filter('peaking', 2600, 0.8, 4), filter('lowpass', 4800, 0.8), filter('lowpass', 5200, 0.7)];
      input.connect(line).connect(out);
      input.connect(cab);
      chain.reduce((from, to) => from.connect(to), cab).connect(out);
      cab.chain = chain;
      // アンプの回路は AudioWorklet で解く。使えない端末では、上の簡単なスピーカーの音にする
      const circuits = ac.audioWorklet ? ac.audioWorklet.addModule(amps).then(() => {
        amp = new AudioWorkletNode(ac, 'isim-amp', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }); // JC-120 のコーラスは左右で音が違う
        amp.connect(out);
        amp.port.onmessage = ({ data }) => inside.take(data);
        route();
      }).catch(() => {}) : null;
      ready = Promise.all([circuits, createTape(ac, RATE, input).then((made) => { tape = made; if (rates.length) tape?.bend(rates); })]);
      route();
    }
    return true;
  }
  function open() {
    if (!prepare()) return false;
    if (ac.state !== 'running') ac.resume();
    return true;
  }
  // ゲインと音量は、チャンネルごとに別のつまみ（JCM2000）
  const sideOf = (kind) => (AMPS[kind].modes ? `${kind} ${/^lead/.test(turned[kind]?.mode ?? AMPS[kind].mode) ? 'lead' : 'clean'}` : kind);
  const jackOf = (kind) => turned[kind]?.jack ?? AMPS[kind].jack;
  /** つまみの値をしまう所。チャンネルごとに別のつまみなら、チャンネルの名前を付ける */
  const placeOf = (kind, id) => { const [way, own] = SIDES[kind] ?? []; if (way && (!own || own.includes(id))) return `${kind} ${jackOf(kind)?.match(way)?.[0] ?? ''}`; return id === 'gain' || id === 'master' ? sideOf(kind) : kind; };
  const knobsOf = (kind) => ({ ...knobsAt(kind, turned[kind]?.mode), ...turned[kind], ...turned[sideOf(kind)], ...(SIDES[kind] && turned[placeOf(kind, 'gain')]) });
  /** 選んだ差し込み口で、つまみが効くか */
  const works = (kind, id) => (AMPS[kind].jacks?.[jackOf(kind)]?.knobs?.includes(id) ?? true) && !(AMPS[kind].switches?.sway && (id === 'speed' || id === 'depth') && !swings(kind));
  /** 速さと深さが効く揺れか。JC のコーラスは、速さも深さも決まっている */
  const swings = (kind) => { const now = knobsOf(kind).sway; return now > 0 && !(kind === 'jc' && now === 2); };
  /** 差し込み口の抵抗（Ω）。ピックアップの負荷になる */
  const loadOf = () => { if (pedal.kind && sound && !sound.acoustic) return PEDAL_LOAD; const kind = sound && !sound.acoustic ? chosen[sound.pre] : ''; return kind ? AMPS[kind].jacks?.[jackOf(kind)]?.ohm : undefined; };
  const tell = (kind) => amp?.port.postMessage({ kind, knobs: knobsOf(kind), scale: VOLTS[sound.pre], watch: looking ? inside.span(kind) : 0 });
  const tellPedal = () => stompbox?.port.postMessage({ kind: pedal.kind, knobs: pedal.knobs, on: pedal.on, scale: VOLTS[sound.pre] });
  /** エフェクターの音は、選ばれてから読み込む */
  function plugPedal() {
    if (!open() || !ac.audioWorklet) return;
    loading ??= ac.audioWorklet.addModule(pedals).then(() => {
      stompbox = new AudioWorkletNode(ac, 'isim-pedal', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      route();
    }).catch(() => { loading = null; });
    route();
  }
  function route() {
    if (!ac) return;
    const kind = sound && !sound.acoustic ? chosen[sound.pre] : '', through = kind !== '';
    const stomped = Boolean(stompbox && pedal.kind && sound && !sound.acoustic), source = stomped ? stompbox : input;
    input.disconnect();
    stompbox?.disconnect();
    if (stomped) { input.connect(stompbox); tellPedal(); }
    source.connect(line);
    source.connect(cab);
    if (amp && through) {
      source.connect(amp);
      tell(kind);
    }
    const even = !sound || sound.acoustic || sound.bass ? 1 : evenOf(sound.pickups);
    cab.gain.value = through && !amp ? even : 0;
    line.gain.value = through ? 0 : sound?.bass ? 1.3 : even; // ベースの低い音は、同じ大きさでも小さく聞こえる
    cab.chain[0].frequency.value = sound?.bass ? 38 : 70;
  }
  function hush(string, when = ac.currentTime) {
    const note = ringing.get(string);
    if (!note) return;
    note.entry.live = false;
    note.stop(when);
    circuit.stop(string, when);
    onRing?.(string, 0, null, when, () => ac.currentTime);
    ringing.delete(string);
  }
  /** 音の道具が無い端末で、全体を1つの音として鳴らす */
  function spin(string, samples, when, loud) {
    const buffer = ac.createBuffer(1, samples.length, RATE), source = ac.createBufferSource(), gain = ac.createGain();
    buffer.copyToChannel(samples, 0);
    source.buffer = buffer;
    source.playbackRate.value = rates[string] ?? 1;
    gain.gain.value = loud;
    source.connect(gain).connect(input);
    source.start(when);
    return { source, stop: (at) => { gain.gain.setTargetAtTime(0, at, 0.012); source.stop(at + 0.1); } };
  }
  /** sung = 出だし（tape の無い端末では全体） */
  function sing(string, fret, entry, { wave: samples, flow, sway, kick }, when, loud = 1) {
    const now = () => ac.currentTime, id = ++last;
    hush(string, when); // 同じ弦の前の音は、弾いたときに止まる
    entry.live = true;
    const note = { entry, ...(tape ? { stop: (at) => tape.stop(id, at) } : spin(string, samples, when, loud)) };
    ringing.set(string, note);
    tape?.play(id, string, samples, when, loud);
    if (kick) tape?.nudge(sound.float.slopes, kick.tilt.map((v) => v * loud), kick.seconds, when);
    onRing?.(string, fret, sway, when, now);
    if (flow) circuit.play(string, flow, when, now);
    if (tape) entry.full.then((sung) => {
      if (!sung || ringing.get(string) !== note) return;
      tape.more(id, sung.wave);
      if (sung.flow) circuit.play(string, sung.flow, when, now);
    });
  }
  /** 鳴らし始められる所まで計算する */
  const sungOf = async (string, fret) => {
    const entry = wave(string, fret, true);
    await ready;
    return { entry, sung: await (tape ? entry.head : entry.full) };
  };
  async function play(string, fret) {
    if (!sound || !open()) return;
    wake();
    const at = ac.currentTime, loud = string !== struck.string && at - struck.at < STRUM * 2 ? SWEPT[sound.pre] : 1; // 弦をなでて弾いたときも、コードと同じ
    struck = { string, at };
    const turn = strumTurn, { entry, sung } = await sungOf(string, fret);
    if (sung && turn === strumTurn) sing(string, fret, entry, sung, ac.currentTime, loud);
  }
  /** アームで音の高さを変える（instrument_arm.js）。list = 弦ごとの倍率。seconds を渡すと、弦ごとに倍率の並びを受け取り、その時間をかけて動かす */
  function bend(list, seconds = 0) {
    rates = seconds ? list.map((curve) => curve[curve.length - 1]) : list;
    tape?.bend(list, seconds);
    for (const [string, { source }] of ringing) {
      if (!source) continue;
      const rate = source.playbackRate, now = ac.currentTime;
      rate.cancelScheduledValues(now);
      if (seconds) rate.setValueCurveAtTime(list[string], now, seconds); else rate.setTargetAtTime(list[string], now, 0.008);
    }
  }
  /** 低い弦から順に弾く。frets の null の弦は止める */
  async function strum(frets, gap = STRUM) {
    if (!sound || !open()) return;
    wake();
    const turn = ++strumTurn;
    const list = await Promise.all(frets.map((fret, i) => (fret === null ? null : sungOf(i, fret))));
    if (turn !== strumTurn) return; // 計算の間に別の音を頼まれた
    const now = ac.currentTime + 0.01;
    let n = 0;
    list.forEach((one, i) => { if (one?.sung) sing(i, frets[i], one.entry, one.sung, now + gap * n++, gap < STRUM * 2 ? SWEPT[sound.pre] : 1); else hush(i, now); });
  }
  /** どのタブからでも鳴らせる、今の楽器の1音。ギターは E のコード、ベースは開放弦を順に */
  const demo = () => { if (sound) strum(sound.bass ? Array(sound.count).fill(0) : CHORDS.E, sound.bass ? 0.45 : STRUM); };
  function stop() { strumTurn++; if (ac) for (const string of [...ringing.keys()]) hush(string); }

  let built = null; // set に渡された楽器の項目（カスタムの欄が書き換える）
  /** 弦・木材・ピックアップの中身。見た目は変わらず音だけ変わる。値は項目の gtTone・baTone の1つの数 */
  function customPanel() {
    const box = el('div', { class: 'room__custom' });
    const { parts: base, pre } = built, key = `${pre}Tone`, store = room.custom(); // 入か切と、設定した値。切の間は、楽器のもとの音で鳴る
    store.value ??= base[key] ?? 0;
    const mine = () => ({ ...base, [key]: store.value });
    const apply = () => set(store.on ? mine() : base, pre);
    const flip = (on) => { store.on = on; apply(); fill(); demo(); };
    const fill = () => {
      const parts = mine(), winding = windingOf(parts, pre), types = stringTypeNames(parts, pre);
      box.classList.toggle('is-off', !store.on); // 切の間は項目を灰色にする。押すと入になるので、押せなくはしない
      const body = isAcoustic(parts, pre) ? 'サイド・バックの木材' : 'ボディの木材';
      /** fits = 選べる番号かどうか、now = 今の番号（どちらも、制限のある項目だけ） */
      const group = (title, name, names, order, standard = 0, { fits, now } = {}) => {
        const chosen = toneOf(parts[key], name) || standard, current = now ?? (names[chosen] ? chosen : standard);
        return el('section', { class: 'isim-group' }, el('h2', { class: 'isim-group__title', text: title }),
          el('div', { class: 'room__choices' }, ...order.map((i) => el('button', {
            type: 'button', class: 'isim-variant', 'aria-pressed': String(i === current), ...(fits && !fits[i] && { disabled: '' }), text: names[i],
            on: { click: () => {
              store.value = withTone(parts[key], name, i === standard ? 0 : i);
              flip(true); // 選んだ音がすぐ聞こえるように、入にする
            } },
          }))));
      };
      box.replaceChildren(switcher('', 'カスタムのオンとオフ', [['オン', true], ['オフ', false]].map(([text, on]) => [text, on === Boolean(store.on), () => flip(on)]), () => {}),
        group('弦の種類', 'Type', types, types.map((_, i) => i)), group('弦の太さ', 'Gauge', GAUGE_NAMES, [1, 0, 2]),
        group(body, 'Body', BODY_WOOD_NAMES, [1, 2, 3, 4, 5, 6, 7], standardBodyWood(parts, pre)), group(`${body}の重さ`, 'Dense', DENSE_NAMES, [1, 0, 2]),
        group('ネックの木材の重さ', 'NeckDense', DENSE_NAMES, [1, 0, 2]), ...(winding ? [
          group('ピックアップの巻き数', 'Turns', TURNS_NAMES, [1, 2, 3, 0, 4, 5, 6, 7], 0, winding),
          group('巻き線の太さ', 'Wire', WIRE_NAMES, winding.wire ? [1, 2, 3] : [0, 1, 2, 3], winding.wire),
          group('トーンの抵抗', 'Pot', POT_NAMES, [1, 2, 3], winding.pot),
          group('トーンの効き方', 'Curve', CURVE_NAMES, [0, 1]),
        ] : []));
    };
    if (store.on) apply();
    fill();
    return box;
  }
  /** 楽器が変わったとき。parts = 今の項目、pre = 'gt'・'ba'（ほかは音なし） */
  function set(parts, pre) {
    built = { parts, pre };
    const next = pre === 'gt' || pre === 'ba' ? soundOf(parts, pre) : null;
    const key = JSON.stringify(next);
    if (key === specKey) return;
    const kept = sound && next && sound.pre === next.pre && JSON.stringify(sound.choices) === JSON.stringify(next.choices);
    if (sound && (!next || sound.pre !== next.pre || sound.acoustic !== next.acoustic)) { stop(); at = null; kind = null; held = null; }
    if (!kept) { circuit.reset(); live = false; }
    const ids = (list) => list?.map((v) => v.id).join();
    if (next && (next.knobs.join() !== sound?.knobs.join() || ids(next.switches) !== ids(sound?.switches))) { turns = restOf(next); flicked = Object.fromEntries(next.switches.map((v) => [v.id, v.rest])); }
    specKey = key; sound = next;
    if (rates.length) tape?.bend(rates.map(() => 1));
    rates = [];
    if (!kept) picks = sound?.start ?? 0;
    forget();
    route();
  }

  /* ----- 画面 ----- */
  let view = null, boardKey = '', sliders = new Map(), pickTabs = null, modeTabs = null, place = null;
  let setTabs = new Map(); // そのほかの切り替えの、画面のタブ
  const board = el('div', { class: 'isim-board', role: 'group', 'aria-label': '指板' });
  const cellAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.isim-board__cell');
  const touching = new Map(); // 指 → 今いるマス
  const hit = (cell) => { hold(null); play(Number(cell.dataset.string), Number(cell.dataset.fret)); cell.classList.remove('is-hit'); void cell.offsetWidth; cell.classList.add('is-hit'); };
  board.addEventListener('pointerdown', (e) => {
    const cell = e.target.closest('.isim-board__cell');
    if (!cell || e.button) return;
    if (cell.hasPointerCapture?.(e.pointerId)) cell.releasePointerCapture(e.pointerId); // なぞって隣の弦へ移れるように
    touching.set(e.pointerId, cell);
    hit(cell);
  });
  board.addEventListener('pointermove', (e) => {
    if (!touching.has(e.pointerId)) return;
    const cell = cellAt(e);
    if (!cell || cell === touching.get(e.pointerId) || !board.contains(cell)) return;
    touching.set(e.pointerId, cell);
    hit(cell);
  });
  for (const name of ['pointerup', 'pointercancel']) window.addEventListener(name, (e) => touching.delete(e.pointerId));
  board.addEventListener('click', (e) => { if (e.detail === 0) { const cell = e.target.closest('.isim-board__cell'); if (cell) hit(cell); } }); // キーボードの Enter・Space
  board.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[e.key];
    const now = e.target.closest('.isim-board__cell');
    if (!step || !now) return;
    const to = board.querySelector(`[data-string="${Number(now.dataset.string) + step[0]}"][data-fret="${Number(now.dataset.fret) + step[1]}"]`);
    e.preventDefault();
    if (!to) return;
    now.tabIndex = -1; to.tabIndex = 0; to.focus();
  });
  /* 演奏の画面の指板は横に長いので、下のつまみで見るフレットを動かす（instrument_gallery.css） */
  const scroller = el('div', { class: 'room__scroll' }, board);
  const range = el('input', { type: 'range', class: 'room__range', min: 0, max: 1000, value: 0, 'aria-label': '表示するフレット' });
  const hidden = () => scroller.scrollWidth - scroller.clientWidth;
  const send = () => { scroller.scrollLeft = range.value / 1000 * hidden(); };
  range.addEventListener('input', send); // キーボード
  /* 指の操作は自分で読む。縦画面は指板ごと90度回していて、そのままの input は指を追わない */
  const track = el('div', { class: 'room__track' }, range);
  const drag = (e) => {
    const r = track.getBoundingClientRect(), tall = r.height > r.width, knob = Math.min(r.width, r.height) / 4;
    const t = ((tall ? e.clientY - r.top : e.clientX - r.left) - knob) / ((tall ? r.height : r.width) - knob * 2);
    range.value = Math.round(Math.min(1, Math.max(0, t)) * 1000);
    send();
  };
  track.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); track.setPointerCapture(e.pointerId); drag(e); });
  track.addEventListener('pointermove', (e) => { if (track.hasPointerCapture(e.pointerId)) drag(e); });
  scroller.addEventListener('scroll', () => { const at = hidden() > 0 ? scroller.scrollLeft / hidden() * 1000 : 0; if (Math.abs(range.value - at) > 5) range.value = at; }, { passive: true });
  function drawBoard() {
    const frets = room ? sound.frets : FRETS, key = `${Boolean(room)}:${sound.pre}:${sound.count}:${sound.acoustic}:${frets}`;
    if (key === boardKey) { room?.neck(board, sound.count, frets); return; }
    boardKey = key;
    const cells = [];
    for (let s = sound.count - 1; s >= 0; s--) for (let f = 0; f <= frets; f++) { // 上が高い弦（TAB譜と同じ）
      const cell = el('button', { type: 'button', class: 'isim-board__cell', 'data-string': s, 'data-fret': f, tabindex: s === 0 && f === 0 ? 0 : -1, 'aria-label': `${sound.count - s}弦 ${f ? `${f}フレット` : '開放'}` });
      cell.style.setProperty('--gauge', `${Math.max(1, sound.strings[s].gauge / (sound.bass ? 26 : 13)).toFixed(1)}px`);
      cells.push(cell);
    }
    for (let f = 0; f <= frets; f++) cells.push(el('span', { class: 'isim-board__mark', 'aria-hidden': 'true', text: MARKS[f] ? (room ? f : MARKS[f]) : '' })); // 演奏の画面は指板に印が写るので、番号を出す
    board.replaceChildren(...cells);
    room?.neck(board, sound.count, frets);
  }
  /** 回路の絵。つまみを回している間も値を変える */
  function showCircuit() {
    const chosen = usedNow();
    if (!chosen.length) return;
    const hands = flicked.rhythm ? { volume: turns.RV, tone: turns.RT } : handsOf(sound, chosen, turns, on), mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;
    const { parallel } = hands, volume = parallel && !sound.eq ? mean(parallel.map((one) => one.volume)) : hands.volume, tone = mean(parallel && parallel[0].tone !== null ? parallel.map((one) => one.tone) : [hands.tone].flat()); // 絵のつまみは1組なので、使うピックアップの平均
    circuit.show(netOf(sound, chosen.map((i) => rewind(sound.pickups[i].kind, sound.wind)), { tone, volume, eq: hands.eq, thin: thin() === null ? null : chosen.indexOf(thin()) }), { tone, volume, eq: hands.eq });
  }
  const drawCircuit = () => { circuit.draw(sound.pickups.map(({ kind: id }, i) => { const { turns, wire } = rewind(id, sound.wind); return { on: usedNow().includes(i), thin: thin() === i, turns, wire }; }), { active: sound.active && (!sound.eq || on), late: sound.late, eq: sound.eq && on }); showCircuit(); };
  const changed = () => { forget(); warm(); };
  const slider = (label, min, max, value, step, apply) => {
    const range = el('input', { type: 'range', min, max, step, value });
    range.addEventListener('change', () => { apply(Number(range.value)); changed(); });
    return el('label', { class: 'isim-slide' }, el('span', { text: label }), range);
  };
  /** 押したらすぐ鳴らす切り替え。list = [名前, 選択中か, 選んだときの処理] */
  const switcher = (name, label, list, after = changed) => el('div', { class: `tabs isim-picks ${name}`, role: 'group', 'aria-label': label }, ...list.map(([text, on, apply]) => el('button', {
    type: 'button', class: on ? 'tab is-active' : 'tab', 'aria-pressed': String(on), text,
    on: { click: (e) => { apply(); for (const tab of e.currentTarget.parentNode.querySelectorAll('.tab')) { const now = tab === e.currentTarget; tab.classList.toggle('is-active', now); tab.setAttribute('aria-pressed', String(now)); } after(); demo(); } },
  })));
  const nameOf = (choice, at) => (!choice.length ? 'なし' : at === sound.flip ? `${choice.map((i) => SLOTS[sound.pickups[i].slot]).join('＋')}の逆相` : choice.length > 1 ? choice.map((i) => SLOTS[sound.pickups[i].slot] + (sound.thins[at] === i ? 'の高音' : '')).join('＋') : SLOTS[sound.pickups[choice[0]].slot]);
  function build() {
    if (!sound) return [el('p', { class: 'muted small', text: '弦を付けると音を鳴らせます。' })];
    if (broken) return [el('p', { class: 'muted small', text: 'この端末では音を再生できません。' })];
    drawBoard();
    const electric = !sound.acoustic && sound.pickups.length > 0, [near, mid, far] = spots();
    const tabs = electric && sound.choices.length > 1 && switcher('', 'ピックアップの切り替え', sound.choices.map((choice, i) => [nameOf(choice, i), i === picks, () => { picks = i; drawCircuit(); onTurn?.(); }]));
    pickTabs = tabs || null;
    if (electric) drawCircuit();
    sliders = new Map();
    const knobs = electric ? (flicked.rhythm ? ['RV', 'RT'] : sound.knobs).filter((name) => labelOf(sound, name, on)).map((name) => {
      const apply = (v) => { turns[name] = v; }, node = slider(labelOf(sound, name, on), 0, 1, turns[name], 0.01, apply);
      node.lastChild.addEventListener('input', (e) => { apply(Number(e.target.value)); showCircuit(); onTurn?.(); });
      sliders.set(name, node);
      return node;
    }) : [];
    const hands = el('div', { class: 'isim-hands', role: 'group', 'aria-label': '弾く物' }, ...Object.entries(TOOLS).map(([id, text]) => el('button', { type: 'button', class: 'isim-hand', 'data-hand': id, 'aria-pressed': String(id === tool()), on: { click: () => {
      kind = id; thick.hidden = id === 'finger';
      for (const b of hands.children) b.setAttribute('aria-pressed', String(b.dataset.hand === id));
      changed(); demo(); room?.pick(tool(), mm);
    } } }, el('span', { class: 'isim-hand__art' }, pickArt(id, mm)), el('span', { text }))));
    const size = el('span', { text: `${mm.toFixed(2)} mm` });
    const thick = slider('ピックの厚さ', 0.4, 2, mm, 0.01, (v) => { mm = v; });
    thick.firstChild.append(' ', size);
    thick.lastChild.addEventListener('input', (e) => { size.textContent = `${Number(e.target.value).toFixed(2)} mm`; for (const id of ['nylon', 'tortex']) hands.querySelector(`[data-hand="${id}"] .isim-hand__art`).replaceChildren(pickArt(id, Number(e.target.value))); room?.pick(tool(), Number(e.target.value)); });
    thick.hidden = tool() === 'finger';
    place = slider('弾く位置', near, far, at ?? mid, 0.005, (v) => { at = v; });
    const swap = () => { if (!sound.eq) return; for (const name of ['B', 'M']) sliders.get(name).hidden = !on; sliders.get('T').firstChild.textContent = labelOf(sound, 'T', on); }; // 高音のつまみは、パッシブではトーンになる
    if (electric) swap();
    const mode = electric && sound.eq && switcher('', 'アクティブとパッシブの切り替え', [['アクティブ', true], ['パッシブ', false]].map(([text, next]) => [text, next === on, () => { on = next; swap(); circuit.reset(); drawCircuit(); onTurn?.(); }]));
    modeTabs = mode || null;
    const more = electric ? sound.switches.map((v) => switcher('', v.label, v.names.map((text, i) => [text, i === flicked[v.id], () => { flicked = { ...flicked, [v.id]: i }; onTurn?.(); }]), () => { changed(); if (v.id === 'rhythm') { circuit.reset(); update(); } })) : [];
    setTabs = new Map(sound.switches.map((v, i) => [v.id, more[i]]));
    const chords = !sound.bass && el('div', { class: 'isim-chords', role: 'group', 'aria-label': 'コード' }, ...Object.entries(CHORDS).map(([name, frets]) => el('button', { type: 'button', class: 'isim-variant', text: name, 'data-chord': name, 'aria-pressed': String(held === frets), on: { click: () => { hold(frets); strum(frets); } } })));
    const dials = el('div', { class: 'isim-dials' }, thick, place, slider('弾く強さ', 0.4, 2, force, 0.1, (v) => { force = v; }), ...knobs), amp = electric && ampPanel();
    if (!room) return [el('section', { class: 'isim-group isim-play' }, board, chords, electric && circuit.node, tabs, mode, ...more, hands, dials, amp)];
    room.pick(tool(), mm);
    const panel = (name, ...list) => el('section', { class: 'room__panel', 'data-panel': name }, ...list);
    // スマホは1つずつ、PC はすべて見せる（instrument_gallery.css）
    const part = (id, ...list) => el('div', { class: 'room__part', 'data-part': id }, ...list);
    const guitar = panel('guitar', part('board', el('div', { class: 'room__board' }, scroller, track)), part('pick', hands, el('div', { class: 'isim-dials' }, ...[...dials.children].slice(0, 3))), electric && part('knobs', mode, ...more, dials, circuit.node));
    return [
      el('div', { class: 'room__dock' }, chords || el('button', { type: 'button', class: 'isim-variant', text: '開放弦を弾く', on: { click: demo } })),
      guitar,
      amp && panel('amp', amp),
      electric && pedals && panel('pedal', pedalPanel()),
      panel('inst', ...room.instrument(tabs)),
      panel('edit', customPanel()),
    ].filter(Boolean);
  }
  /** アンプの選択とつまみ。つまみは回している間も音が変わる */
  function ampPanel() {
    const pre = sound.pre, list = Object.entries(AMPS).filter(([, a]) => a.bass === sound.bass);
    const dials = el('div', { class: 'isim-dials' }), box = el('div'), ways = el('div'), modes = el('div'), flips = el('div', { class: 'isim-flips' }), face = el('div', { class: 'isim-face' });
    const ranges = new Map(); // つまみのスライダー。3Dで回せるものは隠し、キーで選んだときだけ出す
    const turn = (id, value) => { const kind = chosen[pre], own = placeOf(kind, id); turned[own] = { ...turned[own], [id]: value }; tell(kind); if (looking) inside.turn(knobsOf(kind)); };
    /** 3D のつまみやスイッチを動かしたとき。欄の表示も合わせる */
    const turned3d = (id, value) => { turn(id, value); if (ranges.has(id)) ranges.get(id).value = value; if (id in SWITCHES) fill(); };
    /** 実物の3Dを、選んだアンプと値に合わせる */
    const pose = async () => {
      const kind = chosen[pre];
      if (room) { const now = kind && knobsOf(kind), solids = await room.amp(kind, now, turned3d); for (const [id, range] of ranges) range.parentNode.classList.toggle('is-solid', solids.includes(id)); return; }
      face.hidden = !kind || front === false;
      if (face.hidden) return;
      fronting ??= import('./instrument_amp_front.js').then((m) => m.createAmpFront({ label: dialOf, turn: (id, value) => front.onTurn(id, value) })).catch(() => false);
      front = await fronting;
      if (!front) { face.hidden = true; return; }
      if (kind !== chosen[pre]) return;
      front.onTurn = turned3d;
      const now = knobsOf(kind), solids = front.show(kind, now, now.mode, whole);
      if (front.node.parentNode !== face) face.prepend(front.node);
      for (const [id, range] of ranges) range.parentNode.classList.toggle('is-solid', solids.includes(id));
    };
    if (!room) face.append(switcher('', 'アンプの見え方', [['つまみ', false], ['全体', true]].map(([text, on]) => [text, on === whole, () => { whole = on; pose(); }]), () => {}));
    const eye = el('button', { type: 'button', class: 'isim-variant', 'aria-pressed': String(looking), text: 'アンプの中', on: { click: () => { looking = !looking; eye.setAttribute('aria-pressed', String(looking)); fill(); if (chosen[pre]) tell(chosen[pre]); if (looking) demo(); } } });
    const fill = () => {
      const kind = chosen[pre];
      face.hidden = dials.hidden = box.hidden = flips.hidden = eye.hidden = !kind; modes.hidden = true;
      inside.node.toggleAttribute('hidden', !kind || !looking);
      ways.hidden = !looking;
      if (!kind) { if (room) pose(); return; }
      const views = [['平面', 'flat'], ['3D', 'inside'], ['スケルトン', 'whole']], look = () => inside.draw(kind, how, knobsOf(kind).mode, knobsOf(kind));
      if (looking) look();
      ways.replaceChildren(switcher('', 'アンプの中の見え方', views.map(([text, id]) => [text, id === how, () => { how = id; look(); }]), () => {}));
      modes.hidden = !AMPS[kind].modes;
      if (AMPS[kind].modes) modes.replaceChildren(switcher('', 'チャンネル', Object.entries(MODES).map(([id, text]) => [text, id === knobsOf(kind).mode, () => { turned[kind] = { ...turned[kind], mode: id }; tell(kind); fill(); }]), () => {}));
      const flags = Object.entries(AMPS[kind].switches ?? {}).filter(([id]) => works(kind, id));
      flips.hidden = !flags.length;
      flips.replaceChildren(...flags.map(([id, marks]) => switcher('', SWITCHES[id], (marks.length > 1 ? marks : ['', ...marks]).map((mark, i) => [mark ? STEPS[mark] ?? mark : '切', i === knobsOf(kind)[id], () => { turn(id, i); (room ?? front)?.set(knobsOf(kind)); if (id === 'sway') fillDials(kind); }]), () => {})));
      const back = turned[kind]?.back ?? backOf(kind);
      box.replaceChildren(switcher('', 'スピーカーの箱', [['open', '背面開放'], ['closed', '密閉'], ...(backOf(kind) === 'ported' ? [['ported', 'バスレフ']] : [])].map(([id, text]) => [text, id === back, () => { turned[kind] = { ...turned[kind], back: id }; tell(kind); }]), () => {}));
      fillDials(kind);
    };
    const fillDials = (kind) => {
      const now = knobsOf(kind);
      ranges.clear();
      dials.replaceChildren(...Object.entries(KNOBS).filter(([id]) => id in now && works(kind, id) && !(id === 'mid' && AMPS[kind].noMid)).map(([id]) => {
        const range = el('input', { type: 'range', min: 0, max: 1, step: id === 'fac' ? 0.2 : 0.05, value: now[id] });
        range.addEventListener('input', () => { turn(id, Number(range.value)); (room ?? front)?.set(knobsOf(kind)); });
        ranges.set(id, range);
        return el('label', { class: 'isim-slide' }, el('span', { text: dialName(kind, id) }), range);
      }));
      pose();
    };
    /** ジャックに刺す */
    plug = (jack) => { const kind = chosen[pre]; if (!kind) return; turned[kind] = { ...turned[kind], jack }; tell(kind); forget(); warm(); fill(); };
    const all = [['', 'なし'], ...list.map(([id, a]) => [id, a.name])], pick = (id) => { chosen[pre] = id; forget(); route(); fill(); };
    const shelf = room && el('div', { class: 'room__shelf', role: 'group', 'aria-label': 'アンプ' }, ...all.map(([id, text]) => el('button', { type: 'button', class: 'room__amp', 'aria-pressed': String(id === chosen[pre]), on: { click: (e) => {
      if (id === chosen[pre]) return;
      for (const b of shelf.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      pick(id); room.chosen();
    } } }, id && el('img', { src: room.photo(id), alt: '', width: 96, height: 96 }), el('span', { text }))));
    fill();
    return el('div', { class: 'isim-amp' },
      shelf || switcher('isim-amps', 'アンプ', all.map(([id, text]) => [text, id === chosen[pre], () => pick(id)]), () => {}),
      modes,
      flips,
      face,
      eye,
      ways,
      inside.node,
      dials,
      box);
  }
  /** エフェクターの選択と、オン・オフとつまみ */
  function pedalPanel() {
    const dials = el('div', { class: 'isim-dials' }), ways = el('div'), ranges = {};
    const names = () => ({ level: 'ボリューム', tone: 'トーン', drive: pedal.kind === 'bd2' ? 'ゲイン' : 'ドライブ' });
    const show = () => { if (pedal.kind) room.pedal({ ...pedal, names: names() }, { stomp: () => flip(!pedal.on), turn: (name, value) => { set(name, value); ranges[name].value = value; } }); else room.pedal(null); };
    const set = (name, value) => { pedal.knobs[name] = value; tellPedal(); show(); };
    const flip = (next) => { pedal.on = next; tellPedal(); fill(); };
    const fill = () => {
      dials.hidden = ways.hidden = !pedal.kind;
      if (!pedal.kind) { show(); return; }
      ways.replaceChildren(switcher('', 'エフェクターのオンとオフ', [['オン', true], ['オフ', false]].map(([text, next]) => [text, next === pedal.on, () => flip(next)]), () => {}));
      dials.replaceChildren(...Object.entries(names()).map(([name, text]) => {
        ranges[name] = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: pedal.knobs[name], on: { input: () => set(name, Number(ranges[name].value)) } });
        return el('label', { class: 'isim-slide' }, el('span', { text }), ranges[name]);
      }));
      show();
    };
    const pick = switcher('', 'エフェクター', PEDALS.map(([id, text]) => [text, id === pedal.kind, () => { pedal.kind = id; forget(); if (id) plugPedal(); else route(); warm(); fill(); demo(); }]), () => {});
    fill();
    return el('div', { class: 'isim-amp' }, pick, ways, dials);
  }
  /**
   * 演奏の画面（instrument_room.js）の欄。コードの列と、ギター・アンプの操作の欄に分ける。hooks:
   *  instrument(ピックアップの切り替え) → 楽器の欄の中身、pick(弾く物, 厚さ)、amp(アンプ, つまみ, 回したとき) → 3Dで回せるつまみの名前、set(つまみ)、chosen() アンプを替えたとき、photo(アンプ) → 画像の URL、neck(指板) 指板に実物の画像を敷く
   */
  function panels(hooks) { room = hooks; view = el('div', { class: 'room__panels' }, ...build()); warm(); return view; }
  /** 今のアンプの差し込み口。{ kind, now, list: [[名前, 印字]] }。アンプを使わないときは null */
  const jacks = () => { const kind = sound && !sound.acoustic && sound.pickups.length ? chosen[sound.pre] : ''; return kind ? { kind, now: jackOf(kind), decided: Boolean(turned[kind]?.jack), list: Object.entries(AMPS[kind].jacks ?? {}).map(([id, { name }]) => [id, name]) } : null; };
  function update() { if (view?.isConnected) view.replaceChildren(...build()); }

  /** 楽器のつまみ。胴のつまみと同じ並び。rest = 組み立てたときの向きに当たる位置 */
  const knobs = () => { const rest = sound ? restOf(sound) : {}; return (sound?.knobs ?? []).map((name) => ({ name, label: flicked.rhythm || (sound.eq && !on && 'BM'.includes(name)) ? null : labelOf(sound, name, on), value: turns[name], rest: rest[name] })); };
  /** 3D の、上の角の回路のローラー（ネックに近い順。スイッチに近い方が音量）。回路が無い楽器は空 */
  const rollers = () => (sound?.switches.some((v) => v.id === 'rhythm') ? ['RV', 'RT'].map((name) => ({ name, label: labelOf(sound, name, on), value: turns[name], rest: 1 })) : []);
  /** 3D のつまみを回したとき。done = 手を離した（音を作り直して鳴らす） */
  function turn(name, value, done = false) {
    turns[name] = value;
    const range = sliders.get(name)?.lastChild;
    if (range) range.value = value;
    if (view?.isConnected) showCircuit();
    if (done) { changed(); demo(); }
  }

  /* ----- 3D の切り替えと弦 ----- */
  /** コードを押さえる。null は開放弦 */
  function hold(frets) { held = frets; for (const b of view?.querySelectorAll('[data-chord]') ?? []) b.setAttribute('aria-pressed', String(CHORDS[b.dataset.chord] === frets)); }
  /** 切り替えの今の位置。sets = そのほかの切り替え（sound.switches）と今の位置、flip = 逆相か、used = 使っているピックアップの番号、eq = アクティブとパッシブの切り替えがあるか、live = 鳴らしたか */
  const switches = () => (sound && !sound.acoustic && sound.pickups.length ? { live, names: sound.choices.map(nameOf), now: picks, used: sound.choices[picks], pickups: sound.pickups.length, eq: sound.eq, on, flip: picks === sound.flip, sets: sound.switches.map((v) => ({ ...v, value: flicked[v.id] })) } : null);
  /** 3D の切り替えを動かしたとき。画面のタブを押したのと同じ */
  const flick = (index) => { if (!sound || index === picks || !sound.choices[index]) return; if (pickTabs?.isConnected) pickTabs.children[index].click(); else { picks = index; changed(); onTurn?.(); demo(); } };
  const flickUsed = (used, flip = false) => flick(sound.choices.findIndex((choice, i) => choice.join() === used.join() && (i === sound.flip) === flip));
  const flickSet = (id, value) => { if (flicked[id] === value) return; const tabs = setTabs.get(id); if (tabs?.isConnected) tabs.children[value].click(); else { flicked = { ...flicked, [id]: value }; changed(); onTurn?.(); demo(); } };
  const flickMode = () => { if (modeTabs?.isConnected) modeTabs.children[on ? 1 : 0].click(); else { on = !on; changed(); onTurn?.(); demo(); } };
  /** 3D の弦に触れたとき。fret = 押さえた所（null は胴の側）、distance = 駒からの長さ（m）。胴の側では、触れた所を弾く */
  function touch(string, fret, distance) {
    if (!sound) return;
    if (fret === null) {
      const [near, , far] = spots();
      at = Math.round(Math.min(far, Math.max(near, distance)) * 100) / 100;
      if (place) place.lastChild.value = at;
      if (held && held[string] === null) return;
    } else hold(null);
    play(string, fret ?? held?.[string] ?? 0);
  }
  const strings = () => (sound && (touchable ? touchable() : view?.isConnected) ? { frets: sound.frets, scale: sound.scale } : null);

  /** つまみの名前。選んだ差し込み口で効かないつまみは無し */
  const dialOf = (kind, id) => (works(kind, id) ? dialName(kind, id) ?? SWITCHES[id] : undefined);
  return { set, warm, panels, jacks, dialOf, plug: (jack) => plug(jack), spotNow: () => at ?? spots()[1], demo, stop, knobs, rollers, turn, switches, flick, flickUsed, flickMode, flickSet, touch, strings, bend, voice: () => sound, scale: () => sound.scale };
}
