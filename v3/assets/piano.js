/* =====================================================================
 *  assets/piano.js — ピアノのレッスン（piano.php）
 * =====================================================================
 *  前半は DOM を使わない「曲・区切り・テンポ・判定」。node でもそのまま動く（tests/piano.test.js）。
 *  後半は画面と音の合成。時計は AudioContext の currentTime だけを使う。
 * ===================================================================== */
(function () {
  'use strict';

  /* ===================================================================
   *  1. 曲と判定（DOM なし）
   * =================================================================== */
  const ODE_2 = 'E4/2 E4/2 F4/2 G4/2 | G4/2 F4/2 E4/2 D4/2 | C4/2 C4/2 D4/2 E4/2 | D4/3 C4/1 C4/4';
  // score は公開楽譜と照合済み。bar・beat は unit 単位、bpm は beat の目標の速さ
  const SONGS = [
    {
      id: 'ode', title: '歓喜の歌', composer: 'ベートーヴェン', bar: 8, beat: 2, bpm: 108, range: [55, 67],
      score: ['E4/2 E4/2 F4/2 G4/2 | G4/2 F4/2 E4/2 D4/2 | C4/2 C4/2 D4/2 E4/2 | E4/3 D4/1 D4/4',
        ODE_2,
        'D4/2 D4/2 E4/2 C4/2 | D4/2 E4/1 F4/1 E4/2 C4/2 | D4/2 E4/1 F4/1 E4/2 D4/2 | C4/2 D4/2 G3/4',
        ODE_2].join(' | '),
    },
    {
      id: 'menuet', title: 'メヌエット ト長調', composer: 'ペツォールト', bar: 6, beat: 2, bpm: 104, range: [65, 79],
      score: ['D5/2 G4/1 A4/1 B4/1 C5/1 | D5/2 G4/2 G4/2 | E5/2 C5/1 D5/1 E5/1 F#5/1 | G5/2 G4/2 G4/2',
        'C5/2 D5/1 C5/1 B4/1 A4/1 | B4/2 C5/1 B4/1 A4/1 G4/1 | F#4/2 G4/1 A4/1 B4/1 G4/1 | A4/6',
        'D5/2 G4/1 A4/1 B4/1 C5/1 | D5/2 G4/2 G4/2 | E5/2 C5/1 D5/1 E5/1 F#5/1 | G5/2 G4/2 G4/2',
        'C5/2 D5/1 C5/1 B4/1 A4/1 | B4/2 C5/1 B4/1 A4/1 G4/1 | A4/2 B4/1 A4/1 G4/1 F#4/1 | G4/6'].join(' | '),
    },
    {
      id: 'elise', title: 'エリーゼのために', composer: 'ベートーヴェン', bar: 6, beat: 2, bpm: 120, range: [60, 76],
      parts: [9, 8, 10, 8], // 区切りが小節の途中になるので、音の数で分ける
      score: 'r/4 E5/1 D#5/1 | E5/1 D#5/1 E5/1 B4/1 D5/1 C5/1 | A4/2 r/1 C4/1 E4/1 A4/1 | B4/2 r/1 E4/1 G#4/1 B4/1 | C5/2 r/1 E4/1 E5/1 D#5/1 | E5/1 D#5/1 E5/1 B4/1 D5/1 C5/1 | A4/2 r/1 C4/1 E4/1 A4/1 | B4/2 r/1 E4/1 C5/1 B4/1 | A4/4 r/2',
    },
  ];
  const SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const NAMES = ['ド', 'ド♯', 'レ', 'レ♯', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'ラ♯', 'シ'];
  const RATES = [null, 0.5, 0.75, 1]; // 段階 0（練習）にはテンポが無い

  /** 音符の並び。at・len は曲頭からの unit */
  function parse(song) {
    const notes = [];
    let at = 0;
    for (const token of song.score.split(/[\s|]+/)) {
      const [name, len] = token.split('/');
      const m = /^([A-G])(#?)(\d)$/.exec(name);
      if (m) notes.push({ midi: (Number(m[3]) + 1) * 12 + SEMITONE[m[1]] + (m[2] ? 1 : 0), at, len: Number(len) });
      at += Number(len);
    }
    return notes;
  }

  /** 区切り（0〜3 か 'all'）。start は最初の音がある小節の頭、end は最後の音の終わり */
  function section(song, index) {
    let notes = parse(song);
    if (index !== 'all') {
      if (song.parts) {
        const from = song.parts.slice(0, index).reduce((a, b) => a + b, 0);
        notes = notes.slice(from, from + song.parts[index]);
      } else {
        notes = notes.filter((n) => Math.floor(n.at / (song.bar * 4)) === index);
      }
    }
    const last = notes[notes.length - 1];
    return { notes, start: Math.floor(notes[0].at / song.bar) * song.bar, end: last.at + last.len };
  }

  /** 段階 1〜3 の 1 unit の秒数 */
  const unitSec = (song, stage) => 60 / (song.bpm * RATES[stage]) / song.beat;

  /** notes・presses は [{midi, t}]（秒） */
  function judge(notes, presses) {
    const EPS = 1e-9;
    const nearest = (list, x, window, used) => {
      let best = -1;
      list.forEach((y, i) => {
        if (y.midi !== x.midi || (used && used.has(i)) || Math.abs(y.t - x.t) > window + EPS) return;
        if (best < 0 || Math.abs(y.t - x.t) < Math.abs(list[best].t - x.t)) best = i;
      });
      return best;
    };
    // 一定の遅れ（Bluetooth イヤホンなど）は責めない
    const diffs = [];
    for (const p of presses) {
      const i = nearest(notes, p, 0.35);
      if (i >= 0) diffs.push(p.t - notes[i].t);
    }
    diffs.sort((a, b) => a - b);
    const mid = diffs.length >> 1;
    const median = !diffs.length ? 0 : diffs.length % 2 ? diffs[mid] : (diffs[mid - 1] + diffs[mid]) / 2;
    const lag = Math.min(0.25, Math.max(0, median));
    const shifted = presses.map((p) => ({ midi: p.midi, t: p.t - lag }));

    const used = new Set();
    const hit = notes.map(() => false);
    notes.map((n, i) => i).sort((a, b) => notes[a].t - notes[b].t).forEach((i) => {
      const k = nearest(shifted, notes[i], 0.18, used);
      if (k >= 0) { used.add(k); hit[i] = true; }
    });
    const count = used.size;
    // 押した数でも割るので、でたらめな連打は通らない
    return { hit, count, passed: notes.length > 0 && count / Math.max(notes.length, presses.length) >= 0.8 };
  }

  const Engine = { SONGS, parse, section, unitSec, judge };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;

  /* ===================================================================
   *  2. 画面
   * =================================================================== */
  if (typeof document === 'undefined') return;
  const app = document.getElementById('piano-app');
  if (!app) return;

  const $ = (sel) => app.querySelector(sel);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const STORE = 'piano.v1';
  const AHEAD = 0.2; // 音を先に予約しておく秒数
  const WHITE_CODES = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'];
  const BLACK_CODES = ['KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP']; // 左の白鍵の右上

  const list = $('[data-view="list"]');
  const view = $('[data-view="play"]');
  const strip = $('[data-strip]');
  const keysBox = $('[data-keys]');
  const phaseEl = $('[data-phase]');
  const countEl = $('[data-count]');
  const resultEl = $('[data-result]');
  const passedEl = $('[data-passed]');
  const goBtn = $('[data-act="go"]');
  const againBtn = $('[data-act="again"]');
  const nextBtn = $('[data-act="next"]');
  const secTabs = [...app.querySelectorAll('[data-sec]')];
  const stageTabs = [...app.querySelectorAll('[data-stage]')];

  let song = null;
  let sec = 0;       // 0〜3 か 'all'
  let stage = 0;     // 0 = 練習
  let part = null;   // section() の結果
  let chips = [];    // 帯の音
  let keys = {};     // midi => ボタン
  let codes = {};    // e.code => midi
  let idx = 0;       // 練習で次に弾く音
  let relight = 0;
  let run = null;    // 手本と自分の番の再生中だけ
  const held = new Map(); // 指・キーごとの押している音

  /* ---------- 保存 ---------- */
  let saved = {};
  try {
    const v = JSON.parse(localStorage.getItem(STORE));
    if (v && typeof v === 'object') saved = v;
  } catch (err) { /* 読めなければ最初から */ }
  const isDone = (id, s, st) => !!(saved[id] && saved[id][s + '-' + st] === 1);
  function markDone() {
    if (!saved[song.id] || typeof saved[song.id] !== 'object') saved[song.id] = {};
    saved[song.id][sec + '-' + stage] = 1;
    try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch (err) { /* 今回の表示には反映される */ }
    showTabs();
  }

  /* ---------- 音 ---------- */
  let ac = null;
  let master = null;
  function wake() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createDynamicsCompressor();
      const boost = ac.createGain();
      boost.gain.value = 1.5; // 画面ごとに全部の音を同じ倍率で上げる（音どうしの差は変えない）
      master.connect(boost).connect(ac.destination);
    }
    if (ac.state !== 'running') ac.resume();
  }
  /** 減衰するピアノ風の音。戻り値を呼ぶと指を離したように消える */
  function voice(out, at, midi) {
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const decay = 3 * Math.pow(2, (60 - midi) / 24); // 低い音ほど長く残る
    const env = ac.createGain();
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(0.22, at + 0.005);
    env.gain.exponentialRampToValueAtTime(0.001, at + decay);
    const tail = ac.createGain(); // 離したときの消え方は減衰と分ける（途中の値で跳ねないように）
    env.connect(tail);
    tail.connect(out);
    const oscs = [['triangle', 1, 0.8], ['sine', 2, 0.3], ['sine', 3, 0.12]].map(([type, ratio, vol]) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type;
      o.frequency.value = freq * ratio;
      g.gain.value = vol;
      o.connect(g);
      g.connect(env);
      o.start(at);
      o.stop(at + decay);
      return o;
    });
    return (t) => {
      tail.gain.setValueAtTime(1, t);
      tail.gain.linearRampToValueAtTime(0, t + 0.12);
      oscs.forEach((o) => o.stop(t + 0.13));
    };
  }
  function click(out, at, high) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'square';
    o.frequency.value = high ? 1760 : 1320;
    g.gain.setValueAtTime(0.07, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    o.connect(g);
    g.connect(out);
    o.start(at);
    o.stop(at + 0.05);
  }
  /** 入力イベントが起きた時点の AudioContext の時刻 */
  function inputTime(e) {
    const age = (performance.now() - e.timeStamp) / 1000;
    return ac.currentTime - (age > 0 && age < 0.5 ? age : 0);
  }

  /* ---------- 表示 ---------- */
  function showList() {
    const box = $('[data-songs]');
    box.replaceChildren(...SONGS.map((s) => {
      let n = 0;
      for (const p of [0, 1, 2, 3, 'all']) for (let st = 0; st < 4; st++) if (isDone(s.id, p, st)) n++;
      const card = el('button', 'card piano-song');
      card.type = 'button';
      card.dataset.song = s.id;
      const bar = el('span', 'piano-bar');
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-label', '進み具合');
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', '20');
      bar.setAttribute('aria-valuenow', String(n));
      bar.append(el('span'));
      bar.firstChild.style.width = n * 5 + '%';
      card.append(el('b', '', s.title), el('span', 'muted small', s.composer), bar);
      return card;
    }));
  }

  function showTabs() {
    const select = (tab, on) => {
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-pressed', String(on));
    };
    secTabs.forEach((t) => select(t, t.dataset.sec === String(sec)));
    stageTabs.forEach((t) => {
      select(t, Number(t.dataset.stage) === stage);
      t.querySelector('.icon').hidden = !isDone(song.id, sec, Number(t.dataset.stage));
    });
  }

  function showGo() {
    goBtn.hidden = stage === 0;
    const icon = el('span', 'icon', run ? 'stop' : 'play_arrow');
    icon.setAttribute('aria-hidden', 'true');
    goBtn.replaceChildren(icon, run ? '停止' : '開始');
  }

  /** 帯の i 番目を今の音にする。帯の中だけを横に動かす（回転中も狂わないように offset* で測る） */
  function mark(i) {
    chips.forEach((c, k) => c.classList.toggle('is-now', k === i));
    const c = chips[i];
    if (c) strip.scrollLeft = c.offsetLeft - (strip.clientWidth - c.offsetWidth) / 2;
  }

  function light(midi) {
    for (const [m, k] of Object.entries(keys)) k.classList.toggle('is-lit', Number(m) === midi);
  }

  function say(phase, count) {
    if (phaseEl.textContent !== phase) phaseEl.textContent = phase; // 同じ言葉を読み上げ直さない
    countEl.textContent = count || '';
  }

  /** 次へ の行き先。全部終わりなら null */
  function following() {
    if (stage < 3) return [sec, stage + 1];
    if (sec === 'all') return null;
    return [sec < 3 ? sec + 1 : 'all', 0];
  }

  function showEnd(passed, text) {
    resultEl.textContent = text;
    passedEl.hidden = !passed;
    againBtn.hidden = false;
    nextBtn.hidden = !passed || !following();
  }

  /* ---------- 進行 ---------- */
  /** 予約済みの音ごと止める */
  function stopRun() {
    if (!run) return;
    cancelAnimationFrame(run.raf);
    run.gain.disconnect();
    run = null;
  }

  /** 選んでいる区切りと段階の待機に戻る */
  function reset() {
    stopRun();
    clearTimeout(relight);
    part = section(song, sec);
    idx = 0;
    say('');
    resultEl.textContent = '';
    passedEl.hidden = againBtn.hidden = nextBtn.hidden = true;
    const [low, high] = song.range;
    const barOf = (n) => Math.floor(n.at / song.bar);
    strip.replaceChildren();
    chips = part.notes.map((n, i) => {
      const c = el('span', 'piano-note', NAMES[n.midi % 12]);
      c.style.setProperty('--y', (high - n.midi) / (high - low)); // 高い音ほど上に置く（同じ音名の高い・低いを見分ける）
      if (i && barOf(n) !== barOf(part.notes[i - 1])) strip.append(el('span', 'piano-barline'));
      strip.append(c);
      return c;
    });
    strip.scrollLeft = 0;
    showTabs();
    showGo();
    light(stage === 0 ? part.notes[0].midi : null);
    if (stage === 0) mark(0);
  }

  function start() {
    reset();
    wake();
    const unit = unitSec(song, stage);
    const bar = song.bar * unit;
    const beat = song.beat * unit;
    const demoAt = bar; // 時刻はすべて t0 からの秒
    const count2At = demoAt + Math.ceil((part.end - part.start) / song.bar) * bar;
    const userAt = count2At + bar;
    const notes = part.notes.map((n) => ({ midi: n.midi, t: (n.at - part.start) * unit, dur: n.len * unit }));
    const finishAt = userAt + notes[notes.length - 1].t + 0.7;
    const events = notes.map((n) => ({ t: demoAt + n.t, midi: n.midi, dur: n.dur }));
    for (let i = 0; i * beat < finishAt; i++) events.push({ t: i * beat, high: i % (song.bar / song.beat) === 0 });
    events.sort((a, b) => a.t - b.t);
    const gain = ac.createGain();
    gain.connect(master);
    run = { gain, events, next: 0, t0: ac.currentTime + 0.1, beat, demoAt, count2At, userAt, finishAt, notes, presses: [], raf: 0, now: -1 };
    showGo();
    frame();
  }

  function frame() {
    const r = run;
    while (r.next < r.events.length && r.t0 + r.events[r.next].t < ac.currentTime + AHEAD) {
      const ev = r.events[r.next++];
      if (ev.midi === undefined) click(r.gain, r.t0 + ev.t, ev.high);
      else voice(r.gain, r.t0 + ev.t, ev.midi)(r.t0 + ev.t + ev.dur * 0.95);
    }
    const h = ac.currentTime - r.t0 - (ac.outputLatency || 0); // いま耳に届いている時刻
    if (h >= r.finishAt) { finish(); return; }
    const demo = h >= r.demoAt && h < r.count2At;
    const user = h >= r.userAt;
    const t = h - (user ? r.userAt : r.demoAt);
    let now = -1;
    if (demo || user) while (now + 1 < r.notes.length && r.notes[now + 1].t <= t) now++;
    if (demo) say('手本');
    else if (user) say('自分の番');
    else say('カウント', Math.max(1, Math.floor((h - (h < r.demoAt ? 0 : r.count2At)) / r.beat) + 1));
    // 同じ音が続いても光り直すように、少し早めに消す
    const n = demo && r.notes[now];
    light(n && t < n.t + n.dur * 0.85 ? n.midi : null);
    if (now !== r.now) { r.now = now; mark(now); }
    r.raf = requestAnimationFrame(frame);
  }

  function finish() {
    const { notes, presses } = run;
    stopRun();
    const res = judge(notes, presses);
    say('');
    light(null);
    mark(-1);
    chips.forEach((c, i) => c.classList.add(res.hit[i] ? 'is-hit' : 'is-miss'));
    strip.scrollLeft = 0;
    showGo();
    goBtn.hidden = true;
    if (res.passed) markDone();
    showEnd(res.passed, `弾けた音 ${res.count} / ${notes.length}`);
  }

  /** 鍵を押したときの判定（音はすでに鳴っている） */
  function played(midi, e) {
    if (run) {
      const t = inputTime(e) - (ac.outputLatency || 0) - run.t0 - run.userAt;
      if (t >= -0.2) run.presses.push({ midi, t });
      return;
    }
    if (stage !== 0 || idx >= part.notes.length) return;
    if (midi !== part.notes[idx].midi) {
      const k = keys[midi];
      k.classList.add('is-wrong');
      setTimeout(() => k.classList.remove('is-wrong'), 200);
      return;
    }
    idx++;
    clearTimeout(relight);
    light(null);
    if (idx === part.notes.length) {
      mark(-1);
      markDone();
      showEnd(true, '');
      return;
    }
    mark(idx);
    relight = setTimeout(() => light(part.notes[idx].midi), 100); // 一度消して、同じ音でも光り直しがわかるように
  }

  /* ---------- 鍵盤 ---------- */
  function press(source, midi, e) {
    if (held.has(source)) return;
    wake();
    held.set(source, { midi, release: voice(master, ac.currentTime, midi), at: ac.currentTime });
    keys[midi].classList.add('is-down');
    played(midi, e);
  }
  function release(source) {
    const h = held.get(source);
    if (!h) return;
    held.delete(source);
    wake(); // iPhone は指を離したときだけ音を再開できる（別のアプリから戻った後）
    h.release(Math.max(ac.currentTime, h.at + 0.15)); // 軽く叩いても音が聞こえる長さは残す
    if (![...held.values()].some((o) => o.midi === h.midi)) keys[h.midi].classList.remove('is-down');
  }
  const releaseAll = () => [...held.keys()].forEach(release);

  function buildKeys() {
    keys = {};
    codes = {};
    keysBox.replaceChildren();
    const isBlack = (m) => NAMES[m % 12].endsWith('♯');
    let total = 0;
    for (let m = song.range[0]; m <= song.range[1]; m++) if (!isBlack(m)) total++;
    keysBox.style.setProperty('--n', total);
    let white = 0;
    for (let midi = song.range[0]; midi <= song.range[1]; midi++) {
      const black = isBlack(midi);
      const code = black ? BLACK_CODES[white - 1] : WHITE_CODES[white];
      const key = el('button', 'piano-key' + (black ? ' piano-key--black' : ''));
      key.type = 'button';
      key.setAttribute('aria-label', NAMES[midi % 12]);
      key.append(el('span', '', NAMES[midi % 12]));
      if (code) {
        codes[code] = midi;
        key.append(el('kbd', '', code === 'Semicolon' ? ';' : code.slice(3)));
      }
      if (black) key.style.setProperty('--i', white);
      else white++;
      keys[midi] = key;
      keysBox.append(key);

      key.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        key.setPointerCapture(e.pointerId); // 鍵の外で指やマウスを離しても音が残らないように
        press('p' + e.pointerId, midi, e);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        key.addEventListener(type, (e) => release('p' + e.pointerId));
      }
      // 読み上げの操作（click だけが来る）
      key.addEventListener('click', (e) => {
        if (e.detail !== 0) return;
        press('click' + midi, midi, e);
        setTimeout(() => release('click' + midi), 300);
      });
      key.addEventListener('keydown', (e) => {
        if (e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
        e.preventDefault(); // click を発生させない（二重に鳴らさない）
        if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) press(e.code, midi, e);
      });
      key.addEventListener('keyup', (e) => { if (e.code === 'Space') e.preventDefault(); }); // Firefox は keyup で click を出す
    }
  }
  keysBox.addEventListener('contextmenu', (e) => e.preventDefault());
  keysBox.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); // 長押しの拡大鏡を出さない

  document.addEventListener('keydown', (e) => {
    if (view.hidden || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.target.isContentEditable || e.target.closest?.('input, textarea, select, dialog') || document.querySelector('dialog[open]')) return;
    const midi = codes[e.code];
    if (midi === undefined) return;
    e.preventDefault();
    press(e.code, midi, e);
  });
  document.addEventListener('keyup', (e) => release(e.code));
  window.addEventListener('blur', releaseAll);

  /* ---------- 画面の切り替え ---------- */
  function open(id) {
    song = SONGS.find((s) => s.id === id);
    sec = 0;
    stage = 0;
    wake(); // 指の端末は pointerdown では音を出し始められないので、ここで起こす
    list.hidden = true;
    view.hidden = false;
    document.documentElement.classList.add('piano-lock'); // 効くのはスマホの全画面だけ（piano.css）
    window.scrollTo(0, 0);
    $('[data-title]').textContent = song.title;
    buildKeys();
    reset();
    $('[data-act="back"]').focus({ preventScroll: true });
  }
  function back() {
    stopRun();
    clearTimeout(relight);
    releaseAll();
    view.hidden = true;
    list.hidden = false;
    document.documentElement.classList.remove('piano-lock');
    showList();
    $(`[data-song="${song.id}"]`).focus({ preventScroll: true });
  }

  app.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const { act, sec: s, stage: st } = btn.dataset;
    if (btn.dataset.song) open(btn.dataset.song);
    else if (s !== undefined) { sec = s === 'all' ? 'all' : Number(s); reset(); }
    else if (st !== undefined) { stage = Number(st); wake(); reset(); }
    else if (act === 'back') back();
    else if (act === 'go') { if (run) reset(); else start(); }
    else if (act === 'again') { if (stage === 0) reset(); else start(); }
    else if (act === 'next') { [sec, stage] = following(); reset(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    releaseAll();
    if (run) reset();
  });
  // 向きが変わったら、赤い丸を置き直させる（大きさが同じだと app_ui.js は気づかない）
  window.matchMedia('(orientation: portrait)').addEventListener('change', () => {
    app.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-turned'));
  });

  showList();
})();
