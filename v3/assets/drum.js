/* =====================================================================
 *  assets/drum.js — ドラム（drum.php）
 * =====================================================================
 *  前半は DOM を使わない「レッスン・時刻・判定・記録」。node でもそのまま動く（tests/drum.test.js）。
 *  後半は画面（ドラムセット・音の合成・レッスンの進行）。時計は AudioContext の currentTime だけを使う。
 * ===================================================================== */
(function () {
  'use strict';

  /* ===================================================================
   *  1. レッスンと判定（DOM なし）
   * =================================================================== */
  // 譜面表の行の順。[id, 名前]
  const PIECES = [['CR', 'クラッシュ'], ['RD', 'ライド'], ['HH', 'ハイハット'], ['HO', 'オープン'], ['SD', 'スネア'], ['T1', 'ハイタム'], ['T2', 'ロータム'], ['FT', 'フロア'], ['BD', 'バス']];
  const H8 = 'x.x.x.x.x.x.x.x.';
  const S24 = '....x.......x...';
  const K13 = 'x.......x.......';
  // grid は 1 小節 16 マス
  const LESSONS = [
    { id: 'hihat8', name: 'ハイハットの8分', bpm: 90, grid: { HH: H8 } },
    { id: 'kick-snare', name: 'バスドラムとスネア', bpm: 90, grid: { SD: S24, BD: K13 } },
    { id: 'beat8', name: '基本の8ビート', bpm: 90, grid: { HH: H8, SD: S24, BD: K13 } },
    { id: 'beat8-plus', name: '8ビートの応用', bpm: 95, grid: { HH: H8, SD: S24, BD: 'x.....x.x.......' } },
    { id: 'four-floor', name: '4つ打ち', bpm: 115, grid: { HH: '..x...x...x...x.', SD: S24, BD: 'x...x...x...x...' } },
    { id: 'open-hat', name: 'ハイハットの開閉', bpm: 90, grid: { HH: 'x.x.x.x.x.x.x...', HO: '..............x.', SD: S24, BD: K13 } },
    { id: 'beat16', name: '16ビート', bpm: 75, grid: { HH: 'xxxxxxxxxxxxxxxx', SD: S24, BD: 'x.....x.x.x.....' } },
    { id: 'tom-fill', name: 'タム回し', bpm: 80, grid: { SD: 'xxxx............', T1: '....xxxx........', T2: '........xxxx....', FT: '............xxxx' } },
  ];
  const RATES = [0.6, 0.8, 1]; // ゆっくり・少し速く・目標
  const WINDOW = 0.12;
  const BIAS = 0.035;
  const EPS = 1e-9; // 境界ちょうどが小数の誤差で外れないように

  /** 開始を 0 とした秒。カウント 1 小節 → 手本 2 小節 → カウント 1 小節 → 自分の番 2 小節 */
  function timing(lesson, stage) {
    const bpm = lesson.bpm * RATES[stage];
    const beat = 60 / bpm;
    const bar = beat * 4;
    return { bpm: Math.round(bpm), beat, step: beat / 4, bar, demo: bar, count2: bar * 3, turn: bar * 4, end: bar * 6 };
  }

  /** from から 2 小節分のノーツ [{ t, piece, step }]。時刻の順 */
  function notes(lesson, tm, from) {
    const out = [];
    for (let bar = 0; bar < 2; bar++) {
      for (let step = 0; step < 16; step++) {
        for (const [piece] of PIECES) {
          if (lesson.grid[piece] && lesson.grid[piece][step] === 'x') out.push({ t: from + bar * tm.bar + step * tm.step, piece, step });
        }
      }
    }
    return out;
  }

  /** 予約する音 [{ t, piece }] か [{ t, click: 'high' | 'low' | 'soft' }]。時刻の順 */
  function events(lesson, tm) {
    const out = notes(lesson, tm, tm.demo);
    for (let i = 0; i < 4; i++) {
      out.push({ t: i * tm.beat, click: i ? 'low' : 'high' }, { t: tm.count2 + i * tm.beat, click: i ? 'low' : 'high' });
    }
    for (let i = 0; i < 8; i++) out.push({ t: tm.turn + i * tm.beat, click: 'soft' });
    return out.sort((a, b) => a.t - b.t);
  }

  /** 時刻 t の状態: who = 'demo' | 'turn'、count = カウントの 1〜4（演奏中は 0）、col = 譜面の現在位置（無ければ -1） */
  function phaseAt(tm, t) {
    const who = t < tm.count2 - EPS ? 'demo' : 'turn';
    const from = who === 'demo' ? tm.demo : tm.turn;
    if (t < from - EPS) return { who, count: Math.min(4, Math.max(1, Math.floor((t - (from - tm.bar)) / tm.beat + EPS) + 1)), col: -1 };
    return { who, count: 0, col: t < from + tm.bar * 2 - EPS ? Math.floor((t - from) / tm.step + EPS) % 16 : -1 };
  }

  /** 自分の番の打として数える時刻か。最初は許容幅の分だけ早くてよく、最後のマスの許容幅まで */
  const inTurn = (tm, t) => t >= tm.turn - WINDOW - EPS && t <= tm.end - tm.step + WINDOW + EPS;

  /**
   * 同じ太鼓のノーツと打を時刻の順を保って対応付ける（どちらも昇順）。
   * 対応の数が最も多く、その中でずれの合計が最も小さいもの。戻り値はノーツごとのずれ（対応なしは null）
   */
  function match(want, got) {
    const table = [];
    for (let i = 0; i <= want.length; i++) {
      table.push([]);
      for (let j = 0; j <= got.length; j++) {
        let best = { n: 0, err: 0, from: null };
        const take = (n, err, from) => { if (!best.from || n > best.n || (n === best.n && err < best.err)) best = { n, err, from }; };
        if (i && j) {
          const d = Math.abs(got[j - 1] - want[i - 1]);
          const p = table[i - 1][j - 1];
          if (d <= WINDOW + EPS) take(p.n + 1, p.err + d, 'pair');
        }
        if (i) take(table[i - 1][j].n, table[i - 1][j].err, 'want');
        if (j) take(table[i][j - 1].n, table[i][j - 1].err, 'got');
        table[i].push(best);
      }
    }
    const out = new Array(want.length).fill(null);
    for (let i = want.length, j = got.length; i || j;) {
      const from = table[i][j].from;
      if (from === 'pair') { out[i - 1] = got[j - 1] - want[i - 1]; i--; j--; } else if (from === 'want') i--; else j--;
    }
    return out;
  }

  /**
   * 判定。expected = notes() の戻り値、hits = [{ t, piece }]。
   * cells[piece][step] = 2 小節とも合えば true。bias = 'early' | 'late' | ''
   */
  function judge(expected, hits) {
    let matched = 0;
    let sum = 0;
    const cells = {};
    for (const [piece] of PIECES) {
      const want = expected.filter((n) => n.piece === piece);
      if (!want.length) continue;
      const got = hits.filter((h) => h.piece === piece).map((h) => h.t).sort((a, b) => a - b);
      cells[piece] = {};
      match(want.map((n) => n.t), got).forEach((d, i) => {
        const step = want[i].step;
        cells[piece][step] = cells[piece][step] !== false && d !== null;
        if (d !== null) { matched++; sum += d; }
      });
    }
    const total = expected.length;
    const extra = hits.length - matched;
    const mean = matched ? sum / matched : 0;
    return {
      total, matched, extra, mean, cells,
      pass: matched * 5 >= total * 4 && extra * 5 <= total, // 80% 以上合い、余分な打は 20% 以下
      bias: mean > BIAS + EPS ? 'late' : mean < -BIAS - EPS ? 'early' : '',
    };
  }

  /** 次の段階。目標まで済んだら次のレッスン。最後は null */
  function nextStep(lesson, stage) {
    if (stage < RATES.length - 1) return { lesson, stage: stage + 1 };
    return lesson < LESSONS.length - 1 ? { lesson: lesson + 1, stage: 0 } : null;
  }

  /** 保存した記録 { レッスンの id: 合格した一番速い段階 }。壊れた値は捨てる */
  function readProgress(text) {
    const out = {};
    let data = null;
    try { data = JSON.parse(text); } catch (e) { return out; }
    if (!data || typeof data !== 'object') return out;
    for (const { id } of LESSONS) {
      if (Number.isInteger(data[id]) && data[id] >= 0 && data[id] < RATES.length) out[id] = data[id];
    }
    return out;
  }

  /* ---------- 音の遅れの補正 ---------- */
  const OFFSET_MIN = -100;
  const OFFSET_MAX = 400;
  /** ms を -100〜400 の 5 刻みにそろえる。数でなければ 0 */
  function cleanOffset(v) {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    if (typeof n !== 'number' || !Number.isFinite(n)) return 0;
    return Math.round(Math.min(OFFSET_MAX, Math.max(OFFSET_MIN, n)) / 5) * 5;
  }

  /**
   * 測定: クリック（first から period 秒おきに count 回）と叩いた時刻の差の中央値を ms で返す。
   * クリック 1 回につき最初の 1 打だけ数える。4 打未満は null
   */
  function measureOffset(taps, first, period, count) {
    const seen = new Map();
    for (const tap of taps) {
      const d = tap - first;
      const i = Math.round((d - 0.15) / period);
      if (i >= 0 && i < count && !seen.has(i)) seen.set(i, d - i * period);
    }
    if (seen.size < 4) return null;
    const list = [...seen.values()].sort((a, b) => a - b);
    const mid = list.length >> 1;
    const median = list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
    return cleanOffset(median * 1000);
  }

  const Engine = { PIECES, LESSONS, RATES, WINDOW, timing, notes, events, phaseAt, inTurn, judge, nextStep, readProgress, cleanOffset, measureOffset };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;

  /* ===================================================================
   *  2. 画面
   * =================================================================== */
  if (typeof document === 'undefined') return;
  const app = document.getElementById('drum-app');
  if (!app) return;

  const $ = (sel) => app.querySelector(sel);
  const KEYS = { KeyA: 'CR', KeyS: 'HO', KeyD: 'HH', KeyF: 'SD', Space: 'BD', KeyJ: 'T1', KeyK: 'T2', KeyL: 'FT', Semicolon: 'RD' };
  const AHEAD = 0.2; // 音を先に予約しておく秒数
  const CLICKS = 10;
  const CLICK_PERIOD = 0.6;
  const OFFSET_KEY = 'drum.offset.v1';
  const PROGRESS_KEY = 'drum.lesson.v1';

  const kit = $('.drum-kit');
  const panel = $('.drum-lesson');
  const select = $('[data-lesson]');
  const scoreBox = $('[data-score]');
  const statusEl = $('[data-status]');
  const bpmEl = $('[data-bpm]');
  const btn = (act) => $(`[data-act="${act}"]`);
  const pieceEls = {};
  kit.querySelectorAll('[data-piece]').forEach((el) => { pieceEls[el.dataset.piece] = el; });
  const dlg = document.getElementById('drum-settings');
  const slider = dlg.querySelector('input[type="range"]');
  const offsetOut = dlg.querySelector('output');
  const measureBtn = dlg.querySelector('[data-set="measure"]');
  const tapBtn = dlg.querySelector('[data-set="tap"]');
  const measureMsg = dlg.querySelector('[data-set="msg"]');

  let mode = 'free';
  let lessonIndex = 0;
  let stage = 0;
  let run = null; // { lesson, tm, events, next, flash, hits, startAt, out, col, raf }
  let offset = 0;
  let progress = {};
  try {
    offset = cleanOffset(localStorage.getItem(OFFSET_KEY));
    progress = readProgress(localStorage.getItem(PROGRESS_KEY));
  } catch (err) { /* 読めなければ初期値 */ }
  function save(key, value) {
    try { localStorage.setItem(key, value); } catch (err) { /* 今回は反映される */ }
  }

  /* ---------- 音 ---------- */
  let ac = null;
  let noise = null;
  let master = null;
  // 録音の音: Naked Drums（Wilkinson Audio、CC BY 4.0）を加工。作者名は設定画面に出す（消さない）
  // 値は音量。読み終わるまでと、読めなかったときは下の合成音で鳴らす
  const LEVEL = { BD: 1, SD: 0.8, T1: 0.75, T2: 0.75, FT: 0.85, HH: 0.35, HO: 0.35, CR: 0.5, RD: 0.35 };
  const samples = {};
  async function loadSamples() {
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const decoder = new Offline(1, 1, 44100); // 最初に叩く前でも変換できる
    const urls = JSON.parse(app.dataset.samples);
    await Promise.all(Object.keys(urls).map(async (piece) => {
      try {
        const res = await fetch(urls[piece]);
        if (!res.ok) return;
        const bytes = await res.arrayBuffer();
        samples[piece] = await new Promise((ok, ng) => { decoder.decodeAudioData(bytes, ok, ng); });
      } catch (e) { /* 合成音で鳴らす */ }
    }));
  }
  loadSamples();
  // レッスンの伴奏（「目標」だけ）。速さごとに、カウントから最後までの 6 小節を切り出した mp3
  const backings = {}; // bpm → Promise<{ buffer, lead } | null>
  function loadBacking(bpm) {
    backings[bpm] = backings[bpm] || (async () => {
      try {
        const res = await fetch(JSON.parse(app.dataset.backings)[bpm]);
        if (!res.ok) throw new Error(String(res.status));
        const bytes = await res.arrayBuffer();
        const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const buffer = await new Promise((ok, ng) => { new Offline(1, 1, 44100).decodeAudioData(bytes, ok, ng); });
        // 頭の無音の長さはブラウザの mp3 の読み方で変わるので、1 拍目の音を探す
        const lead = buffer.getChannelData(0).findIndex((v) => Math.abs(v) > 0.02) / buffer.sampleRate;
        return { buffer, lead };
      } catch (e) {
        delete backings[bpm]; // 次の開始でもう一度読む
        return null;
      }
    })();
    return backings[bpm];
  }
  let openHats = []; // 鳴っているオープンハイハット [{ node, at }]
  function wake() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); // ノイズは 1 回だけ作って使い回す
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      master = ac.createDynamicsCompressor(); // 重ねて叩いても音割れしないように
      const boost = ac.createGain();
      boost.gain.value = 1.5; // 画面ごとに全部の音を同じ倍率で上げる（音どうしの差は変えない）
      master.connect(boost).connect(ac.destination);
    }
    if (ac.state !== 'running') ac.resume();
  }
  function gainTo(out, vol = 1) {
    const g = ac.createGain();
    g.gain.value = vol;
    g.connect(out);
    return g;
  }
  /** 減衰する音量のつまみ */
  function env(out, at, vol, dur) {
    const a = gainTo(out);
    a.gain.setValueAtTime(vol, at);
    a.gain.exponentialRampToValueAtTime(0.001, at + dur);
    return a;
  }
  function osc(to, at, dur, type, freq) {
    const s = ac.createOscillator();
    s.type = type;
    s.frequency.setValueAtTime(freq, at);
    s.connect(to);
    s.start(at);
    s.stop(at + dur);
    return s;
  }
  function tone(out, at, type, freq, vol, dur, endFreq, bend = dur * 0.7) {
    const s = osc(env(out, at, vol, dur), at, dur, type, freq);
    if (endFreq) s.frequency.exponentialRampToValueAtTime(endFreq, at + bend);
  }
  function filter(out, type, freq) {
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.connect(out);
    return f;
  }
  function hiss(out, at, highpass, vol, dur) {
    const s = ac.createBufferSource();
    s.buffer = noise;
    s.connect(filter(env(out, at, vol, dur), 'highpass', highpass));
    s.start(at);
    s.stop(at + dur);
  }
  /** 倍音の合わない矩形波を重ねた金属音 */
  function metal(out, at, pitch, highpass, vol, dur) {
    const to = filter(filter(env(out, at, vol, dur), 'highpass', highpass), 'bandpass', highpass * 1.4);
    for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) osc(to, at, dur, 'square', f * pitch);
  }
  function tom(out, at, freq) {
    tone(out, at, 'sine', freq * 1.5, 0.8, 0.55, freq, 0.12);
    tone(out, at, 'triangle', freq * 2.3, 0.12, 0.15, freq * 1.5);
    hiss(out, at, 3000, 0.08, 0.03);
  }
  // 録音が使えないときの合成音
  const SOUND = {
    BD(out, at) {
      tone(out, at, 'sine', 160, 1.2, 0.4, 45, 0.12);
      tone(out, at, 'triangle', 900, 0.35, 0.025, 120);
    },
    SD(out, at) {
      tone(out, at, 'triangle', 200, 0.5, 0.13, 160);
      tone(out, at, 'sine', 330, 0.25, 0.09);
      hiss(out, at, 1800, 0.55, 0.22); // スナッピー
    },
    T1: (out, at) => tom(out, at, 220),
    T2: (out, at) => tom(out, at, 165),
    FT: (out, at) => tom(out, at, 105),
    HH(out, at) {
      metal(out, at, 1, 7000, 0.5, 0.06);
      hiss(out, at, 8000, 0.25, 0.05);
    },
    HO(out, at) {
      metal(out, at, 1, 7000, 0.45, 0.7);
      hiss(out, at, 7500, 0.22, 0.55);
    },
    CR(out, at) {
      metal(out, at, 1.45, 4000, 0.5, 1.8);
      hiss(out, at, 3500, 0.35, 1.5);
    },
    RD(out, at) {
      tone(out, at, 'triangle', 3150, 0.14, 0.35); // 粒
      tone(out, at, 'sine', 5230, 0.07, 0.2);
      metal(out, at, 1.7, 5500, 0.2, 1.3);
      hiss(out, at, 9000, 0.05, 0.6);
    },
  };
  /** 手本も自分の演奏もこれで鳴らす */
  function play(piece, at, out = master) {
    if (piece === 'HH' || piece === 'HO') { // 次のハイハットで、前のオープンの余韻を止める
      openHats = openHats.filter((h) => h.at + 1.5 > at);
      openHats.forEach((h) => { if (h.at < at) h.node.gain.setTargetAtTime(0, at, 0.012); });
    }
    if (piece === 'HO') {
      out = gainTo(out);
      openHats.push({ node: out, at });
    }
    if (!samples[piece]) { SOUND[piece](out, at); return; }
    const s = ac.createBufferSource();
    s.buffer = samples[piece];
    s.connect(gainTo(out, LEVEL[piece]));
    s.start(at);
  }
  const CLICK = { high: [1760, 0.2], low: [1320, 0.2], soft: [1320, 0.05] };
  const click = (out, at, kind) => tone(out, at, 'square', CLICK[kind][0], CLICK[kind][1], 0.05);

  /* ---------- 時刻 ---------- */
  /** 入力イベントが起きた時点の AudioContext の時刻 */
  function inputTime(e) {
    const age = (performance.now() - e.timeStamp) / 1000;
    return ac.currentTime - (age > 0 && age < 0.5 ? age : 0);
  }
  /** AudioContext の時刻 → レッスンの時刻（耳に届くまでの遅れと補正値を引く） */
  const lessonTime = (ctxTime) => ctxTime - run.startAt - (ac.outputLatency || 0) - offset / 1000;

  /* ---------- 叩く ---------- */
  function flash(piece) {
    const el = pieceEls[piece];
    el.classList.remove('is-hit');
    el.getBoundingClientRect(); // 連打でも動きをやり直す
    el.classList.add('is-hit');
  }
  function hit(piece, e) {
    wake();
    play(piece, ac.currentTime);
    flash(piece);
    if (!run) return;
    const t = lessonTime(inputTime(e));
    if (inTurn(run.tm, t)) run.hits.push({ t, piece });
  }

  /* ---------- レッスン ---------- */
  const lessonNow = () => LESSONS[lessonIndex];
  const SONG_VOLUME = 0.35; // ドラムが埋もれないように
  const backingBoxLesson = $('[data-lesson-backing]');
  const useBacking = () => stage === RATES.length - 1 && backingBoxLesson.firstElementChild.checked;
  let loading = null; // 伴奏の読み込みを待っている開始の印

  function renderLessons() {
    select.replaceChildren(...LESSONS.map((l, i) => new Option((progress[l.id] === RATES.length - 1 ? '✓ ' : '') + l.name, String(i))));
    select.value = String(lessonIndex);
  }
  function renderScore() {
    const grid = lessonNow().grid;
    scoreBox.replaceChildren(...PIECES.filter(([id]) => grid[id]).map(([id, name]) => {
      const line = document.createElement('div');
      line.className = 'drum-line';
      line.dataset.row = id;
      const label = document.createElement('span');
      label.className = 'drum-line__name';
      label.textContent = name;
      line.append(label);
      for (let s = 0; s < 16; s++) {
        const cell = document.createElement('span');
        cell.className = 'drum-cell' + (grid[id][s] === 'x' ? ' is-note' : '');
        line.append(cell);
      }
      return line;
    }));
  }
  function setStatus(text, sub = '', turn = false) {
    const small = document.createElement('small');
    small.textContent = sub;
    statusEl.replaceChildren(text, small);
    statusEl.classList.toggle('is-turn', turn);
  }
  function buttons(...show) {
    for (const act of ['start', 'stop', 'again', 'next']) btn(act).hidden = !show.includes(act);
  }
  /** 予約済みの音ごと止める */
  function halt() {
    if (!run) return;
    cancelAnimationFrame(run.raf);
    run.out.disconnect();
    if (run.song) run.song.gain.setTargetAtTime(0, ac.currentTime, 0.04); // いきなり切るとプチッと鳴る
    run = null;
  }
  /** 止めて最初の状態に戻す */
  function reset() {
    halt();
    loading = null;
    renderScore();
    bpmEl.textContent = 'BPM ' + timing(lessonNow(), stage).bpm;
    app.querySelectorAll('[data-stage]').forEach((el) => {
      const on = Number(el.dataset.stage) === stage;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-pressed', String(on));
    });
    backingBoxLesson.hidden = stage !== RATES.length - 1;
    if (mode === 'lesson' && useBacking()) loadBacking(lessonNow().bpm); // 開始を待たせない
    setStatus('');
    buttons('start');
  }
  function setLesson(index, nextStage) {
    lessonIndex = index;
    stage = nextStage;
    select.value = String(index);
    reset();
    layout();
  }

  async function start() {
    reset();
    wake(); // iOS は操作の中でしか音を始められないので、読み込みを待つ前に呼ぶ
    const lesson = lessonNow();
    let backing = null;
    if (useBacking()) {
      const me = loading = {};
      setStatus('', '読み込み中');
      buttons('stop');
      backing = await loadBacking(lesson.bpm);
      if (loading !== me) return; // 待つ間に止めた・切り替えた
      loading = null;
      if (!backing) {
        reset();
        setStatus('', '伴奏を読み込めませんでした');
        return;
      }
    }
    const tm = timing(lesson, stage);
    run = { lesson, tm, events: events(lesson, tm), next: 0, flash: 0, hits: [], startAt: ac.currentTime + 0.15, out: gainTo(master), col: -1, raf: 0 };
    if (backing) {
      const s = ac.createBufferSource();
      s.buffer = backing.buffer;
      run.song = ac.createGain();
      run.song.gain.value = SONG_VOLUME;
      s.connect(run.song).connect(ac.destination);
      s.start(run.startAt, backing.lead);
    }
    buttons('stop');
    frame();
  }
  function frame() {
    const { tm, events: list } = run;
    while (run.next < list.length && run.startAt + list[run.next].t < ac.currentTime + AHEAD) {
      const ev = list[run.next++];
      if (ev.piece) play(ev.piece, run.startAt + ev.t, run.out);
      else click(run.out, run.startAt + ev.t, ev.click);
    }
    // 手本は聞こえる時刻に光らせる
    const heard = ac.currentTime - run.startAt - (ac.outputLatency || 0);
    for (; run.flash < list.length && list[run.flash].t <= heard; run.flash++) {
      if (list[run.flash].piece) flash(list[run.flash].piece);
    }
    const now = lessonTime(ac.currentTime);
    if (now >= tm.end + 0.05) { finish(); return; }
    // 手本の間は聞こえる時刻、自分の番は判定と同じ時刻で進める
    const p = phaseAt(tm, heard < tm.count2 ? heard : now);
    setStatus(p.who === 'demo' ? '手本' : 'あなたの番', p.count ? String(p.count) : '', p.who === 'turn');
    if (p.col !== run.col) {
      run.col = p.col;
      scoreBox.querySelectorAll('.drum-line').forEach((line) => {
        line.querySelectorAll('.drum-cell').forEach((cell, i) => cell.classList.toggle('is-now', i === p.col));
      });
    }
    run.raf = requestAnimationFrame(frame);
  }
  function finish() {
    const { lesson, tm, hits } = run;
    const result = judge(notes(lesson, tm, tm.turn), hits);
    halt();
    scoreBox.querySelectorAll('.drum-line').forEach((line) => {
      line.querySelectorAll('.drum-cell').forEach((cell, step) => {
        cell.classList.remove('is-now');
        const ok = result.cells[line.dataset.row][step];
        if (ok === undefined) return;
        cell.classList.remove('is-note');
        cell.classList.add(ok ? 'is-ok' : 'is-ng');
        cell.textContent = ok ? '✓' : '✕';
        cell.setAttribute('aria-label', ok ? '成功' : '失敗');
        cell.setAttribute('role', 'img');
      });
    });
    const sub = result.extra * 5 > result.total ? '叩いた数が多すぎます' : result.bias === 'early' ? '少し早い' : result.bias === 'late' ? '少し遅い' : '';
    setStatus(result.pass ? 'できました' : '', sub);
    if (result.pass) {
      progress[lesson.id] = Math.max(stage, progress[lesson.id] || 0);
      save(PROGRESS_KEY, JSON.stringify(progress));
      renderLessons();
    }
    if (result.pass && nextStep(lessonIndex, stage)) buttons('again', 'next');
    else buttons('again');
  }

  /* ---------- 伴奏（個人演奏） ---------- */
  const backingBox = $('[data-backing]');
  const song = backingBox.querySelector('audio');
  song.volume = SONG_VOLUME;
  function syncSong() {
    const label = song.paused ? '伴奏を再生' : '伴奏を停止';
    const b = btn('backing');
    b.querySelector('.icon').textContent = song.paused ? 'play_arrow' : 'stop';
    b.setAttribute('aria-label', label);
    b.title = label;
  }
  function stopSong() {
    song.pause();
    song.currentTime = 0;
  }
  ['play', 'pause', 'ended'].forEach((type) => song.addEventListener(type, syncSong));

  function setMode(next) {
    mode = next;
    stopSong();
    backingBox.hidden = mode !== 'free';
    app.querySelectorAll('[data-mode]').forEach((el) => {
      const on = el.dataset.mode === mode;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-pressed', String(on));
    });
    reset();
    panel.hidden = mode !== 'lesson';
    layout();
  }

  /** 下のナビに隠れない高さにする。余りはドラムセットが埋める */
  function layout() {
    const nav = document.querySelector('.nav');
    const navH = nav && getComputedStyle(nav).position === 'fixed' ? nav.offsetHeight : 0; // スマホの下のナビ
    const top = app.getBoundingClientRect().top + window.scrollY;
    app.style.height = Math.max(320, window.innerHeight - top - navH - 10) + 'px';
  }

  /* ---------- 入力 ---------- */
  const pieceOf = (e) => e.target.closest('[data-piece]');
  kit.addEventListener('pointerdown', (e) => {
    const el = pieceOf(e);
    if (el && e.button === 0) { e.preventDefault(); hit(el.dataset.piece, e); }
  });
  kit.addEventListener('click', (e) => { const el = pieceOf(e); if (el && e.detail === 0) hit(el.dataset.piece, e); }); // 読み上げの操作
  kit.addEventListener('contextmenu', (e) => e.preventDefault());
  kit.addEventListener('touchstart', (e) => { if (pieceOf(e)) e.preventDefault(); }, { passive: false }); // 長押しの拡大鏡・スクロールを止める
  // iOS は指を離した時に音を使えるようになる
  document.addEventListener('pointerup', () => { if (ac && ac.state !== 'running') ac.resume(); });

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const t = e.target instanceof Element ? e.target : document.body;
    if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    const focused = t.closest('[data-piece]');
    const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
    const piece = enter && focused ? focused.dataset.piece : KEYS[e.code];
    if (!piece) return;
    if (measuring) { e.preventDefault(); if (!e.repeat) tap(e); return; }
    if (document.querySelector('dialog[open]')) return;
    if (e.code === 'Space') {
      if (!focused && t.closest('button, a[href], summary, [role="button"], [role="tab"]')) return; // 本来の動作
      e.preventDefault(); // 押し続けてもスクロールさせない
    }
    if (!e.repeat) hit(piece, e);
  });

  app.addEventListener('click', (e) => {
    const el = e.target.closest('button');
    if (!el) return;
    if (e.detail) el.blur(); // マウスで押したあと、すぐ Space で叩けるように
    if (el.dataset.mode) { if (el.dataset.mode !== mode) setMode(el.dataset.mode); return; }
    if (el.dataset.stage) { setLesson(lessonIndex, Number(el.dataset.stage)); return; }
    const act = el.dataset.act;
    if (act === 'start' || act === 'again') start();
    else if (act === 'stop') reset();
    else if (act === 'backing') {
      if (song.paused) song.play().catch(syncSong);
      else stopSong();
    }
    else if (act === 'next') {
      const n = nextStep(lessonIndex, stage);
      setLesson(n.lesson, n.stage);
    } else if (act === 'settings') {
      reset();
      stopSong();
      showOffset();
      measureMsg.textContent = '';
      dlg.showModal();
    }
  });
  backingBoxLesson.addEventListener('change', () => { reset(); });
  let byPointer = false;
  select.addEventListener('pointerdown', () => { byPointer = true; });
  select.addEventListener('keydown', () => { byPointer = false; });
  select.addEventListener('change', () => {
    setLesson(Number(select.value), 0);
    if (byPointer) select.blur();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    stopSong();
    if (run || loading) reset();
    stopMeasure();
  });
  window.addEventListener('pagehide', () => { if (run) reset(); });

  /* ---------- 設定（音の遅れの補正） ---------- */
  let measuring = null; // { gain, first, taps, timer }

  function showOffset() {
    slider.value = String(offset);
    offsetOut.textContent = offset + ' ms';
  }
  function setOffset(v) {
    offset = cleanOffset(v);
    showOffset();
    save(OFFSET_KEY, String(offset));
  }
  function stopMeasure() {
    if (!measuring) return;
    clearTimeout(measuring.timer);
    measuring.gain.disconnect();
    measuring = null;
    tapBtn.hidden = true;
    measureBtn.hidden = false;
    measureMsg.textContent = '';
  }
  function measure() {
    wake();
    const gain = gainTo(master);
    const first = ac.currentTime + 1;
    for (let i = 0; i < CLICKS; i++) click(gain, first + i * CLICK_PERIOD, 'low');
    measuring = { gain, first, taps: [], timer: 0 };
    measuring.timer = setTimeout(() => {
      const ms = measureOffset(measuring.taps, measuring.first, CLICK_PERIOD, CLICKS);
      stopMeasure();
      if (ms === null) measureMsg.textContent = '測定できませんでした';
      else setOffset(ms);
    }, (1 + CLICKS * CLICK_PERIOD) * 1000);
    measureBtn.hidden = true;
    tapBtn.hidden = false;
    tapBtn.focus();
    measureMsg.textContent = 'クリック音に合わせて叩く';
  }
  function tap(e) {
    if (measuring) measuring.taps.push(inputTime(e) - (ac.outputLatency || 0));
  }
  // 触れた瞬間に数える。キーは上の keydown、読み上げの操作は click
  tapBtn.addEventListener('pointerdown', (e) => { if (e.button === 0) { e.preventDefault(); tap(e); } });
  tapBtn.addEventListener('click', (e) => { if (e.detail === 0) tap(e); });
  tapBtn.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
    e.preventDefault(); // click を発生させない
    if (!e.repeat) tap(e);
  });
  tapBtn.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  measureBtn.addEventListener('click', measure);
  slider.addEventListener('input', () => setOffset(slider.value));
  dlg.querySelector('[data-set="close"]').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', stopMeasure);

  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', layout);
  renderLessons();
  setMode('free');
  if (document.fonts) document.fonts.ready.then(layout); // 文字が読まれると上の高さが変わる
})();
