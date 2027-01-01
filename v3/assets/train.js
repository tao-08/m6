/* =====================================================================
 *  assets/train.js — 電車の運転ゲーム（train.php）
 * =====================================================================
 *  前半（走り・点数）は画面に触らない純粋な関数。node の tests/train.test.js から読んで確かめる。
 *  後半は画面の操作と表示。眺めの描画は assets/train_view3d.js（描けない端末は train_view.js）。
 *  途中の停車駅では、客扱いで停まっている間に次の区間へ替え、そのまま続ける。点数は区間ごとに出して足す。
 *  ノッチ: -9 = 非常、-8〜-1 = ブレーキ、0 = 切、1〜5 = 加速
 * ===================================================================== */
const TrainSim = (() => {
  'use strict';
  // 位置は新宿からの m（中野の側は負）。定速・警笛の位置は、遊ぶために決めたもの
  // limits は [ここから, km/h, 標識]。快速は、前面展望の映像に写った標識の数字と位置（位置は映像の秒数から割り出したもの）。
  //   100 は制限のない所の最高速度で、標識は「解除」になる。標識: 省略 = 数字と区間の長さ、数 = その長さ、0 = 数字だけ、null = 標識なし
  // trains のうち快速が追い抜く各駅停車（'ne' と 'e'）は、平日 10:03 中野発の時刻表に合わせて 2 本
  // 路線ごとに、途中の停車駅で分けた区間（legs）を順に走る。路線を足すときは、ここと眺めの両方に足す
  const LINES = [{
    id: 'chuo',
    name: '中央線快速',
    color: '#f07c24',
    depart: 10 * 3600 + 3 * 60, // 平日 10:03 中野発
    legs: [{
      from: '中野',
      to: '新宿',
      start: -4340,
      stop: 0,
      seconds: 222,
      limits: [[-4340, 80], [-4225, 80, 0], [-3960, 100, null], [-1050, 85], [-885, 100], [-675, 85, 0], [-440, 60, 0], [-340, 45, 0]],
      passing: [['東中野', -2668], ['大久保', -1294]],
      tunnel: null,
      pass: [[-3300, 85], [-1500, 80]],
      checks: [],
      horns: [-3000, -560],
      meets: [],
      trains: [['orange', 'nr', -3950, -3180, -19, 0], ['yellow', 'ne', -3300, -2780, 14, 15], ['yellow', 'nw', -3120, -2760, -14, 16], ['orange', 'nr', -1760, -1180, -17, 0], ['green', 'ny2', -1010, -960, 11, 0], ['blue', 'nf', -850, -770, 9, 0], ['blue', 'nw', -640, -420, -10, 60]],
    }, {
      from: '新宿',
      to: '四ツ谷',
      start: 0,
      stop: 3700,         // 停止位置
      seconds: 232,       // 到着までの時間（秒）
      limits: [[0, 45], [290, 45, 0], [400, 100, null], [700, 60], [1195, 100], [1385, 85], [1620, 100], [2930, 60], [3045, 100], [3385, 60, 0], [3590, 100]],
      passing: [['代々木', 700], ['千駄ヶ谷', 1700], ['信濃町', 2400]],
      tunnel: [3040, 3420], // 御所トンネル
      pass: [[1000, 55], [2300, 85]], // 定速ポイント [位置, km/h]
      checks: [],            // 指差し喚呼をする信号の位置（今は使わない。位置を入れてボタンを出せば戻る）
      horns: [900, 2850],    // 警笛を鳴らす位置
      meets: [1250],         // 対向の電車が現れる位置（眺めだけ）
      // ほかの線路の電車（眺めだけ）。[色, 線路, 現れる位置, 手前の端の最初の位置, 秒速（向かってくるのは負）, 駅に停まっている秒]
      trains: [['yellow', 'w', 1330, 1800, -15, 0]],
    }, {
      from: '四ツ谷',
      to: '御茶ノ水',
      start: 3700,
      stop: 7820,
      seconds: 250,
      limits: [[3700, 60], [3712, 60], [4068, 100], [5550, 85], [5681, 100], [5735, 60], [6146, 100], [6755, 65], [6888, 100], [6907, 60, 413], [7300, 50], [7562, 100]],
      passing: [['市ケ谷', 4417], ['飯田橋', 5710], ['水道橋', 6632]],
      tunnel: [6954, 7024],
      pass: [[4700, 85], [6300, 70]],
      checks: [],
      horns: [4260, 6780],
      meets: [4880, 6150],
      trains: [['yellow', 'e', 4060, 4320, 14, 6], ['yellow', 'w', 5180, 5511, -14, 22], ['yellow', 'w', 6560, 7040, -14, 0]],
    }, {
      from: '御茶ノ水',
      to: '神田',
      start: 7820,
      stop: 9020,
      seconds: 100,
      limits: [[7820, 100], [8055, 50], [8110, 100], [8430, 60], [8710, 100]],
      passing: [],
      tunnel: [7956, 7994],
      pass: [[8650, 55]],
      checks: [],
      horns: [8700],
      meets: [8120],
      trains: [['green', 'y2', 8480, 9300, -13, 0], ['blue', 'k1', 8640, 8850, 16, 45]],
    }, {
      from: '神田',
      to: '東京',
      start: 9020,
      stop: 10250,           // 1 番線。車止めの約 46m 手前
      seconds: 90,
      limits: [[9020, 100], [9790, 70, 0], [9900, 60, 0], [9955, 70, 0]],
      passing: [],
      tunnel: null,
      pass: [[9500, 70]],
      checks: [],
      horns: [9860],
      meets: [9200],
      trains: [['blue', 'k1', 9021, 8850, 15, 4], ['green', 'y2', 9330, 10040, -13, 0], ['orange', 't2', 9600, 10042, -9, 600]],
    }],
  }, {
    // 西行き。位置は、新宿からの m に - を付けたもの（新宿へ近づくと増える）。景色は快速と同じ場所を反対の向きに見る
    id: 'local',
    name: '中央線各駅停車',
    color: '#f2c21a',
    back: true,
    legs: [{
      from: '秋葉原',
      to: '御茶ノ水',
      start: -8377,
      stop: -7632,
      seconds: 80,
      limits: [[-8377, 45], [-8290, 60], [-8020, 45]],
      passing: [],
      tunnel: null,
      pass: [[-8060, 50]],
      checks: [],
      horns: [-8150],
      meets: [],
      trains: [['yellow', 'e', -8376, -8260, -13, 0], ['orange', 'm', -8050, -7650, -12, 0]],
    }, {
      from: '御茶ノ水',
      to: '水道橋',
      start: -7632,
      stop: -6531,
      seconds: 90,
      limits: [[-7632, 45], [-7440, 70], [-7060, 60], [-6860, 75]],
      passing: [],
      tunnel: null,
      pass: [[-6800, 65]],
      checks: [],
      horns: [-7100],
      meets: [-7400],
      trains: [['orange', 'r', -7560, -7630, 17, 0], ['yellow', 'e', -6980, -6580, -14, 0]],
    }, {
      from: '水道橋',
      to: '飯田橋',
      start: -6531,
      stop: -5514,
      seconds: 85,
      limits: [[-6531, 60], [-6330, 80], [-5960, 60]],
      passing: [],
      tunnel: null,
      pass: [[-6060, 70]],
      checks: [],
      horns: [-6240],
      meets: [-6440],
      trains: [['orange', 'r', -6130, -6190, 21, 0], ['yellow', 'e', -5960, -5560, -14, 0]],
    }, {
      from: '飯田橋',
      to: '市ケ谷',
      start: -5514,
      stop: -4320,
      seconds: 90,
      limits: [[-5514, 65], [-5320, 85], [-4560, 65]],
      passing: [],
      tunnel: null,
      pass: [[-4960, 80]],
      checks: [],
      horns: [-4700],
      meets: [-5200],
      trains: [['yellow', 'e', -5380, -4900, -17, 0], ['orange', 'r', -4940, -5010, 23, 0]],
    }, {
      from: '市ケ谷',
      to: '四ツ谷',
      start: -4320,
      stop: -3485,
      seconds: 80,
      limits: [[-4320, 65], [-4080, 55], [-3740, 45]],
      passing: [],
      tunnel: null,
      pass: [[-3900, 50]],
      checks: [],
      horns: [-3980],
      meets: [-4200],
      trains: [['orange', 'r', -4040, -4110, 16, 0], ['yellow', 'e', -3800, -3540, -12, 6]],
    }, {
      from: '四ツ谷',
      to: '信濃町',
      start: -3485,
      stop: -2302,
      seconds: 95,
      limits: [[-3485, 50], [-3330, 70], [-2960, 75], [-2640, 60]],
      passing: [],
      tunnel: [-3420, -3040],
      pass: [[-2800, 65]],
      checks: [],
      horns: [-3440],
      meets: [-2700],
      trains: [['yellow', 'e', -3300, -2700, -14, 0]],
    }, {
      from: '信濃町',
      to: '千駄ケ谷',
      start: -2302,
      stop: -1605,
      seconds: 67,
      limits: [[-2302, 70], [-1860, 60]],
      passing: [],
      tunnel: null,
      pass: [[-2000, 60]],
      checks: [],
      horns: [-2060],
      meets: [-2150],
      trains: [],
    }, {
      from: '千駄ケ谷',
      to: '代々木',
      start: -1605,
      stop: -572,
      seconds: 90,
      limits: [[-1605, 70], [-1150, 60], [-900, 50]],
      passing: [],
      tunnel: null,
      pass: [[-1000, 55]],
      checks: [],
      horns: [-1240],
      meets: [-1300],
      trains: [['yellow', 'e', -1250, -900, -13, 0]],
    }, {
      from: '代々木',
      to: '新宿',
      start: -572,
      stop: 110,
      seconds: 76,
      limits: [[-572, 55], [-330, 45]],
      passing: [],
      tunnel: null,
      pass: [[-300, 40]],
      checks: [],
      horns: [-420],
      meets: [],
      trains: [],
    }],
  }];
  LINES.forEach((l) => l.legs.forEach((leg) => { leg.back = !!l.back; }));
  const LINE = LINES[0].legs.find((l) => l.start === 0);
  const NOTCH_MIN = -9;
  const NOTCH_MAX = 5;
  const OVERRUN_M = 40; // これを超えて過ぎたら、そこで終了
  const SHORT_M = 5;    // 手前この距離より内側で止まったら到着

  const REACH = 150;    // 喚呼と警笛ができる手前の距離
  const GAUGE_M = 100;  // 停止位置の目盛りを出し始める距離
  const GAUGE_CM = 1;   // これより近いと、cm の目盛りに切り替える
  const GAUGE_SPAN = 30; // cm より手前の目盛りで、◀ から上に映る長さ(m)

  /**
   * 停止位置の目盛りの縮尺。自分の ◀ は固定で、目盛りが上から流れてくる。
   * span = ◀ から上の長さ(px)。left = 停止位置まで(m、負は超過)。
   * 縮尺は固定で、◀ から上が 30m。停止位置の前後 1m だけは 100cm に替える
   */
  function gaugeScale(left, span) {
    const cm = Math.abs(left) < GAUGE_CM + 0.005;
    return cm ? { cm, px: span, minor: 0.1, major: 0.2 } : { cm, px: span / GAUGE_SPAN, minor: 1, major: 5 };
  }
  const create = (door = 0, line = LINE) => ({ line, t: 0, pos: line.start, v: 0, notch: -4, brake: 0.6, eb: false, over: 0, shock: false, done: null,
    door, kept: 0, early: false, bonus: 0, life: 100, ats: false, jolt: 0, used: new Set(), events: [] });

  /** 持ち点（life）を増減して、画面に出すできごとを積む。bonus = false は点数の集計が別にあるもの */
  function give(s, text, pts, bonus = true) {
    if (bonus) s.bonus += pts;
    s.life = Math.max(0, Math.min(100, s.life + pts));
    s.events.push({ text, pts });
  }

  /** 手前の範囲にある、まだ済んでいない喚呼・警笛の位置 */
  function ahead(s, kind) {
    const at = (s.line[kind] || []).find((p) => p > s.pos && p - s.pos <= REACH && !s.used.has(kind + p));
    return at === undefined ? null : at;
  }
  function act(s, kind) {
    const at = ahead(s, kind);
    if (at === null || s.done) return false;
    s.used.add(kind + at);
    give(s, kind === 'checks' ? '喚呼よし' : 'ファーン', 10);
    return true;
  }
  const limitAt = (pos, line = LINE) => line.limits.reduce((v, [from, limit]) => (pos >= from ? limit : v), line.limits[0][1]);
  /** 300m 以内で制限が下がるなら [残り m, km/h] */
  const nextLimit = (pos, line = LINE) => {
    const next = line.limits.find(([from]) => from > pos);
    return next && next[0] - pos <= 300 && next[1] < limitAt(pos, line) ? [next[0] - pos, next[1]] : null;
  };

  /** 次に通過する駅 [駅名, 位置]。なければ undefined */
  const nextPass = (pos, line = LINE) => (line.passing || []).find(([, at]) => at > pos);

  /** dt 秒だけ進める。止まって（または行き過ぎて）終わったら s.done に結果を入れる */
  function step(s, dt) {
    if (s.done) return s;
    if (s.door > 0) { // ドアが閉まって知らせ灯がつくまでは、出発できない
      s.door = Math.max(0, s.door - dt);
      if (s.notch > 0 && !s.early) { s.early = true; give(s, '戸閉め前', -20); }
      return s;
    }
    s.t += dt;
    if (s.ats && s.v * 3.6 <= limitAt(s.pos, s.line) - 10) s.ats = false;
    if (!s.ats && s.v * 3.6 > limitAt(s.pos, s.line) + 10) { s.ats = true; give(s, '非常停止装置', -50); }
    if (s.ats) s.notch = -8;
    if (s.notch === NOTCH_MIN) s.eb = s.eb || s.v > 0;
    // ブレーキは少し遅れて効く
    const target = s.notch === NOTCH_MIN ? 1.5 : Math.max(0, -s.notch) * 0.14;
    s.brake += (target - s.brake) * Math.min(1, dt / 0.4);
    const kmh = s.v * 3.6;
    const power = s.notch > 0 ? s.notch * 0.19 * Math.min(1, 45 / Math.max(45, kmh)) : 0;
    const drag = s.v > 0 ? 0.015 + s.v * s.v * 0.00008 : 0;
    const was = s.v;
    s.v = Math.max(0, s.v + (power - s.brake - drag) * dt);
    s.pos += (was + s.v) / 2 * dt;
    if (s.v * 3.6 > limitAt(s.pos, s.line) + 1) {
      const sec = Math.floor(s.over);
      s.over += dt;
      if (Math.floor(s.over) > sec) give(s, '速度超過', -5, false);
    }
    // 急なブレーキは乗客がよろける
    s.jolt = Math.max(0, s.jolt - dt);
    if (!s.ats && s.jolt === 0 && s.brake > 0.95 && s.v > 8) { s.jolt = 6; give(s, '乗客「おっと！」', -10); }
    const before = s.pos - (was + s.v) / 2 * dt;
    (s.line.pass || []).forEach(([at, v]) => {
      if (before < at && s.pos >= at) {
        const ok = Math.abs(s.v * 3.6 - v) <= 2;
        if (ok) s.kept += 1;
        give(s, ok ? '定速ちょうど' : '定速ならず', ok ? 50 : 0);
      }
    });
    (s.line.horns || []).forEach((at) => { if (before < at && s.pos >= at && !s.used.has(`horns${at}`)) give(s, '警笛なし', -10); });

    const past = s.pos - s.line.stop;
    if (s.life === 0) s.done = score(s, true);
    else if (past > OVERRUN_M) s.done = score(s, true);
    else if (s.v === 0 && past >= -SHORT_M && s.notch <= 0) {
      s.shock = was > 0 && s.brake > 0.5; // ブレーキを残したまま止まると揺れる
      s.done = score(s, false);
    }
    return s;
  }

  function score(s, overrun) {
    const error = s.pos - s.line.stop;
    const late = Math.round(s.t - s.line.seconds);
    const stop = Math.round(Math.max(0, 500 - Math.max(0, Math.abs(error) - 0.5) * 50));
    const time = Math.round(Math.max(0, 300 - Math.max(0, Math.abs(late) - 3) * 10));
    const ride = Math.max(0, 200 - (s.shock ? 100 : 0) - (s.eb ? 100 : 0));
    const penalty = Math.round(s.over) * 20;
    const total = overrun ? 0 : Math.max(0, stop + time + ride - penalty + s.bonus);
    return { overrun, dropped: s.life === 0, error, late, stop, time, ride, penalty, bonus: s.bonus, shock: s.shock, eb: s.eb, over: s.over, total };
  }

  return { LINES, LINE, NOTCH_MIN, NOTCH_MAX, OVERRUN_M, GAUGE_M, create, step, limitAt, nextLimit, nextPass, ahead, act, gaugeScale };
})();

if (typeof module !== 'undefined') module.exports = TrainSim;

if (typeof document !== 'undefined') (() => {
  'use strict';
  const app = document.getElementById('train-app');
  if (!app) return;
  const { LINES, NOTCH_MIN, NOTCH_MAX, GAUGE_M, create, step, limitAt, nextLimit, nextPass, ahead, act, gaugeScale } = TrainSim;
  const $ = (q) => app.querySelector(q);
  let canvas = $('[data-view]');
  const lever = $('[data-lever]');
  let line = LINES[0]; // 選んでいる路線
  let first = 0;       // 選んだ範囲の、最初の区間
  let final = line.legs.length - 1; // 〃 最後の区間
  let leg = 0;         // 走っている区間
  let shown = 0;       // 眺めが持っている区間
  let done = [];       // 走り終えた区間の結果（先頭が first の区間）
  let state = create(0, line.legs[0]);
  let running = false;
  let last = 0;
  const sound = trainSound($('[data-act=mute]'));

  const stage = $('.train-stage');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let weather = 'day'; // 今は晴れの昼だけ（ボタンは hidden。外せば戻る）
  let combo = 0;
  try { combo = Number(localStorage.getItem('train-combo')) || 0; } catch { /* 保存できない端末では続けて数えない */ }

  // ---- ハンドル（上がブレーキ、下が加速） ----
  const notches = [];
  for (let n = NOTCH_MIN; n <= NOTCH_MAX; n++) notches.push(n);
  const label = (n) => (n === NOTCH_MIN ? '非常' : n < 0 ? `B${-n}` : n > 0 ? `P${n}` : '切');
  const cells = notches.map((n) => {
    const c = document.createElement('i');
    c.textContent = label(n);
    c.className = n === NOTCH_MIN ? 'is-eb' : n < 0 ? 'is-brake' : n > 0 ? 'is-power' : 'is-n';
    lever.append(c);
    return c;
  });
  lever.setAttribute('aria-valuemin', NOTCH_MIN);
  lever.setAttribute('aria-valuemax', NOTCH_MAX);

  function setNotch(n) {
    state.notch = Math.max(NOTCH_MIN, Math.min(NOTCH_MAX, n));
    cells.forEach((c, i) => c.classList.toggle('is-on', notches[i] === state.notch));
    lever.setAttribute('aria-valuenow', state.notch);
    lever.setAttribute('aria-valuetext', label(state.notch));
  }

  const drag = (e) => {
    const r = lever.getBoundingClientRect();
    const at = turned() ? (r.right - e.clientX) / r.width : (e.clientY - r.top) / r.height;
    setNotch(notches[Math.max(0, Math.min(notches.length - 1, Math.floor(at * notches.length)))]);
  };
  lever.addEventListener('pointerdown', (e) => { lever.setPointerCapture(e.pointerId); drag(e); });
  lever.addEventListener('pointermove', (e) => { if (lever.hasPointerCapture(e.pointerId)) drag(e); });
  app.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => setNotch(state.notch + Number(b.dataset.step))));
  $('[data-act=neutral]').addEventListener('click', () => setNotch(0));
  document.addEventListener('keydown', (e) => {
    const act = { ArrowUp: () => setNotch(state.notch - 1), ArrowDown: () => setNotch(state.notch + 1), ArrowRight: () => setNotch(0) }[e.key];
    if (!act || !running || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    act();
  });

  // ---- 喚呼・警笛・天候・大画面 ----
  app.querySelectorAll('[data-do]').forEach((b) => b.addEventListener('click', () => {
    if (!running) return;
    act(state, b.dataset.do);
    if (b.dataset.do === 'horns') sound.event('horn');
  }));
  app.querySelectorAll('[data-weather]').forEach((b) => b.addEventListener('click', () => {
    weather = b.dataset.weather;
    stage.dataset.sky = weather;
    app.querySelectorAll('[data-weather]').forEach((o) => o.classList.toggle('is-on', o === b));
  }));
  const big = () => app.classList.contains('is-big');
  const turned = () => big() && window.matchMedia('(orientation: portrait)').matches;
  async function setBig(on) {
    app.classList.toggle('is-big', on);
    document.body.classList.toggle('train-lock', on);
    try {
      if (on) { await document.documentElement.requestFullscreen(); await screen.orientation.lock('landscape'); }
      else if (document.fullscreenElement) await document.exitFullscreen();
    } catch { /* 全画面や向きの固定ができない端末は、CSS で回して大きくする */ }
    resize();
  }
  app.querySelectorAll('[data-act=big]').forEach((b) => b.addEventListener('click', () => setBig(!big())));
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && big()) setBig(false); });
  window.addEventListener('resize', () => resize());

  function pop({ text, pts }) {
    const e = document.createElement('p');
    e.textContent = pts ? `${text} ${pts > 0 ? '+' : '−'}${Math.abs(pts)}` : text;
    e.className = pts > 0 ? 'is-good' : pts < 0 ? 'is-bad' : '';
    $('[data-pops]').append(e);
    setTimeout(() => e.remove(), 1600);
  }

  /** ブレーキで前にのめる動き。細かい振動は画面酔いするので入れない */
  let lean = 0;
  function shake() {
    if (still.matches) return;
    const goal = state.v > 0.3 ? state.brake * 4 - Math.max(0, state.notch) * 0.5 : 0;
    lean += (goal - lean) * 0.04;
    canvas.style.transform = `translateY(${lean.toFixed(2)}px) scale(1.02)`;
  }

  // ---- 速度計 ----
  const deg = (kmh) => -135 + Math.min(140, kmh) / 140 * 270;
  let dial = '<circle cx="50" cy="50" r="48" class="face"/>';
  for (let k = 0; k <= 140; k += 10) {
    dial += `<line x1="50" y1="6" x2="50" y2="${k % 20 ? 10 : 13}" class="tick" transform="rotate(${deg(k)} 50 50)"/>`;
    if (k % 40 === 0) {
      const a = deg(k) * Math.PI / 180;
      dial += `<text x="${50 + Math.sin(a) * 30}" y="${53 - Math.cos(a) * 30}">${k}</text>`;
    }
  }
  dial += '<path d="M50 14 45 3h10z" class="mark" data-mark /><line x1="50" y1="58" x2="50" y2="12" class="needle" data-needle /><circle cx="50" cy="50" r="4" class="hub"/><text x="50" y="80" class="now" data-speed></text>';
  $('[data-dial]').innerHTML = dial;

  /** 目標の残り。喚呼・警笛・定速の 済んだ数 / 全部の数 */
  function tasks() {
    const done = (k) => [...state.used].filter((u) => u.startsWith(k)).length;
    const rows = [['👉', done('checks'), (state.line.checks || []).length], ['警笛', done('horns'), (state.line.horns || []).length], ['🎯', state.kept, (state.line.pass || []).length]];
    const text = rows.filter((r) => r[2]).map(([i, n, all]) => `<li class="${n === all ? 'is-done' : ''}"><span>${i}</span>${n}/${all}</li>`).join('');
    if ($('[data-tasks]').innerHTML !== text) $('[data-tasks]').innerHTML = text;
  }

  // ---- 表示 ----
  let base = 0;        // いまの区間の出発の時刻（秒）
  const DWELL = 30;    // 途中の駅で停まる時間（秒）。遅れて着いても、客扱いに REST 秒はかける
  const REST = 20;
  const clock = (sec) => {
    const s = Math.floor(base + sec);
    return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
  };

  /** 路線を選ぶ札。押した路線の眺めに替える */
  const terminal = (l) => l.legs[l.legs.length - 1];
  $('[data-lines]').replaceChildren(...LINES.map((l) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'train-line';
    b.style.setProperty('--line', l.color);
    b.append(document.createElement('i'), ...[
      ['small', l.name], ['b', `${l.legs[0].from} → ${terminal(l).to}`], ['span', `${((terminal(l).stop - l.legs[0].start) / 1000).toFixed(1)} km`],
    ].map(([tag, text]) => { const e = document.createElement(tag); e.textContent = text; return e; }));
    b.addEventListener('click', () => {
      if (l === line) return;
      line = l;
      marks();
      stations();
      reset();
      load();
    });
    return b;
  }));
  const marks = () => [...$('[data-lines]').children].forEach((b, i) => {
    b.classList.toggle('is-on', LINES[i] === line);
    b.setAttribute('aria-pressed', LINES[i] === line);
  });

  /** 出発駅と到着駅。値は区間の番号（出発駅はその区間の from、到着駅は to） */
  const [boardAt, leaveAt] = [$('[data-from]'), $('[data-to]')];
  function stations() {
    first = 0;
    final = line.legs.length - 1;
    [[boardAt, 'from', first], [leaveAt, 'to', final]].forEach(([select, key, value]) => {
      select.replaceChildren(...line.legs.map((l, i) => { const o = document.createElement('option'); o.value = i; o.textContent = l[key]; return o; }));
      select.value = value;
    });
    [boardAt, leaveAt].forEach((select) => select.dispatchEvent(new Event('change', { bubbles: true }))); // プルダウンの表示（app_form.js）も合わせる
  }
  /** 出発駅より手前の駅は、到着駅に選べない */
  function reach() {
    line.legs.forEach((l, i) => { leaveAt.options[i].disabled = i < first; });
  }
  boardAt.addEventListener('change', () => {
    first = Number(boardAt.value);
    reach();
    if (final < first) {
      leaveAt.value = first;
      leaveAt.dispatchEvent(new Event('change', { bubbles: true }));
    }
    place(first);
  });
  leaveAt.addEventListener('change', () => { final = Number(leaveAt.value); });

  const away = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);
  const sum = (key) => done.reduce((n, r) => n + r[key], 0);

  const JUST_M = 0.5; // ぴったりの幅。この中は目盛りが緑、超えて行き過ぎたら数字が赤

  /** 「前置き 数字 単位」を書く。over のときは数字だけ赤くする */
  function distance(el, head, text, over) {
    const [value, unit] = text.split(' ');
    const n = document.createElement('span');
    n.textContent = value;
    n.className = over ? 'train-over' : '';
    el.replaceChildren(head, n, ` ${unit}`);
  }

  function hud() {
    const left = state.line.stop - state.pos;
    const now = state.t - state.door; // 出発の時刻を 0 とした秒
    $('[data-clock]').textContent = clock(now);
    const by = nextPass(state.pos, state.line);
    $('[data-by]').hidden = !by;
    if (by) {
      $('[data-by-name]').textContent = by[0].replace('ヶ', 'ケ');
      $('[data-by-dist]').textContent = away(by[1] - state.pos);
    }
    distance($('[data-dist]'), '', Math.abs(left) < 10 ? `${left.toFixed(1)} m` : away(left), left < -JUST_M);
    const next = nextLimit(state.pos, state.line);
    $('[data-next]').hidden = !next;
    if (next) $('[data-next]').textContent = `制限 ${next[1]} まで ${Math.round(next[0] / 10) * 10}m`;
    const kmh = Math.floor(state.v * 3.6);
    $('[data-speed]').textContent = kmh;
    $('[data-speed-text]').textContent = kmh;
    $('[data-needle]').setAttribute('transform', `rotate(${deg(state.v * 3.6)} 50 50)`);
    $('[data-mark]').setAttribute('transform', `rotate(${deg(limitAt(state.pos, state.line))} 50 50)`);
    $('[data-limit]').textContent = limitAt(state.pos, state.line);
    const eta = Math.ceil(state.line.seconds - now);
    $('[data-eta-label]').textContent = eta < 0 ? '遅れ' : '到着まで';
    $('[data-eta]').textContent = `${Math.abs(eta)} 秒`;
    $('.train-eta').classList.toggle('is-late', eta < 0);
    $('[data-points]').textContent = sum('total') + state.bonus;
    tasks();
    gauge(left);
    $('[data-life]').style.width = `${state.life}%`;
    const door = $('[data-door]');
    door.hidden = !(running && (state.door > 0 || state.t < 1.5));
    door.textContent = state.door > 5 ? `発車まで ${Math.ceil(state.door)} 秒` : state.door > 1 ? 'ドアが閉まります' : state.door > 0 ? 'ドア閉' : '● 出発進行';
    door.classList.toggle('is-go', state.door === 0);
    ['checks', 'horns'].forEach((k) => $(`[data-do=${k}]`).classList.toggle('is-on', running && ahead(state, k) !== null));
    const pass = (state.line.pass || []).find(([at]) => at > state.pos && at - state.pos <= 300);
    $('[data-pass]').hidden = !pass;
    if (pass) $('[data-pass]').textContent = `定速 ${pass[1]} まで ${Math.round((pass[0] - state.pos) / 10) * 10}m`;
    const horn = ahead(state, 'horns');
    $('[data-horn]').hidden = horn === null;
    stage.classList.toggle('is-ats', state.ats);
    $('.train-dash').classList.toggle('is-over', state.v * 3.6 > limitAt(state.pos, state.line) + 1);
  }

  /** 停止位置まで GAUGE_M を切ったら、縦の目盛りを出す。◀（自分）は固定で、停止線が上から来る */
  function gauge(left) {
    const box = $('[data-gauge]');
    box.hidden = left > GAUGE_M;
    if (box.hidden) return;
    const gap = Math.abs(left);
    const text = gap < 1 ? `${Math.round(gap * 100)} cm` : `${gap.toFixed(gap < 10 ? 2 : 1)} m`;
    distance($('[data-gap]'), left < 0 ? '超過 ' : 'あと ', text, left < -JUST_M);
    box.classList.toggle('is-just', gap <= JUST_M);

    const svg = $('[data-scale]');
    const [w, h] = [svg.clientWidth, svg.clientHeight];
    if (!h) return;
    const me = Math.round(h * 0.8); // ◀ の高さ。下の 2 割は行き過ぎた分
    const { cm, px, minor, major } = gaugeScale(left, me - 6);
    const y = (rest) => me - (left - rest) * px; // rest = 目盛りの場所から停止位置までの m
    let out = '';
    const every = Math.round(major / minor);
    for (let i = Math.ceil((left - me / px) / minor); i <= Math.floor((left + (h - me) / px) / minor); i++) {
      if (i === 0) continue;
      const long = i % every === 0;
      const at = y(i * minor).toFixed(1);
      const m = Math.abs(i * minor);
      out += `<line x1="${w - (long ? 40 : 28)}" x2="${w - 18}" y1="${at}" y2="${at}" class="${long ? 'is-long' : ''}"/>`;
      if (long && at > 7 && at < h - 7) out += `<text x="${w - 44}" y="${at}">${cm ? `${Math.round(m * 100)}cm` : `${Math.round(m)}m`}</text>`;
    }
    if (y(0) >= 0) { // 停止線は見える所まで来てから。行き過ぎて外れたら下の端に残す
      const stop = Math.max(3, Math.min(h - 3, y(0))).toFixed(1);
      out += `<line x1="4" x2="${w - 16}" y1="${stop}" y2="${stop}" class="stop"/>`;
    }
    out += `<path d="M${w - 16} ${me}l14 -9v18z" class="me"/>`;
    svg.innerHTML = out;
  }

  // ---- 眺め。立体（train_view3d.js）を使い、描けない端末では平面（train_view.js）にする ----
  let view = null; // 読み込みが終わるまでは null
  const draw = () => view?.draw(state.pos, base + state.t - state.door);

  function resize() {
    // clientWidth は、回した大画面でも縦横が入れ替わらない
    view?.size(canvas.clientWidth, canvas.clientHeight);
    draw();
  }

  function ready(v) {
    view = v;
    view.load(leg);
    shown = leg;
    $('[data-act=start]').disabled = false;
    resize();
  }

  function flat() {
    // 一度立体で使った canvas は 2d で使えないので、取り替える
    const fresh = canvas.cloneNode();
    canvas.replaceWith(fresh);
    canvas = fresh;
    const g = canvas.getContext('2d');
    let v = null;
    ready({
      load(n) {
        v = trainView(g, line.legs[n]);
        v.size(canvas.clientWidth, canvas.clientHeight);
      },
      size(w, h) {
        const d = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(w * d);
        canvas.height = Math.round(h * d);
        g.setTransform(d, 0, 0, d, 0, 0);
        v.size(w, h);
      },
      draw: (pos, sec) => v.draw(pos, sec),
    });
  }

  // ---- 画質。0 = 高、1 = 中。遅い端末では眺めが自分で下げる（2 = 影なし、3 = 光の計算なし）----
  // 自分で選んだ画質はずっと、遅くて下がった画質は 1 週間覚えておく
  function savedGrade() {
    try { const [g, until] = JSON.parse(localStorage.getItem('train-grade') || '[0,0]'); return Date.now() < until ? g : 0; } catch { return 0; }
  }
  function saveGrade(g, chosen) {
    try { localStorage.setItem('train-grade', JSON.stringify([g, chosen ? 8e15 : Date.now() + 7 * 864e5])); } catch { /* 保存できない端末では毎回いちばん良い絵から */ }
  }
  function showGrade(g) {
    app.querySelectorAll('[data-grade]').forEach((b) => { const on = (b.dataset.grade === '0') === (g === 0); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on); });
  }
  app.querySelectorAll('[data-grade]').forEach((b) => b.addEventListener('click', () => {
    const g = Number(b.dataset.grade);
    saveGrade(g, true);
    if (!view || !view.quality || view.grade() >= 3) { location.reload(); return; } // 光の計算をやめたあとは、読み込み直して戻す
    view.quality(g);
    showGrade(g);
  }));
  showGrade(savedGrade());

  async function load() {
    $('[data-act=start]').disabled = true;
    if (view) { // 別の路線の眺めは、新しい canvas に作る
      const [old, fresh] = [view, canvas.cloneNode()];
      canvas.replaceWith(fresh);
      canvas = fresh;
      old.dispose?.();
    }
    view = null;
    const want = line;
    const mine = canvas;
    try {
      const v = await trainView3d(canvas, want.legs, new URL(canvas.dataset.three, document.baseURI).href, { back: want.back, rapid: LINES[0].legs, sign: canvas.dataset.sign, lite: savedGrade() >= 3, onGrade: (g) => { saveGrade(g, false); showGrade(g); } });
      if (savedGrade() < 3) v.quality(savedGrade());
      if (want !== line) return; // 読み込みの間に別の路線を選んだ
      // 描画の機能が途中で失われたら、平面に替える
      canvas.addEventListener('webglcontextlost', () => { if (canvas === mine) flat(); }, { once: true });
      ready(v);
    } catch {
      if (want === line) flat();
    }
  }

  // ---- 進行 ----
  function frame(now) {
    if (!running) return;
    let dt = Math.min(0.1, (now - last) / 1000); // タブを離れている間は進めない
    last = now;
    const ats = state.ats;
    for (; dt > 0 && !state.done; dt -= 0.02) step(state, Math.min(0.02, dt));
    if (ats !== state.ats || state.ats) setNotch(state.notch);
    state.events.splice(0).forEach(pop);
    sound.frame(state, state.line);
    shake();
    hud();
    draw();
    if (state.done) finish(state.done);
    else requestAnimationFrame(frame);
  }

  /** n 番目の区間を始める。at は、前の区間から続けて走るときの今の位置 */
  function place(n, door = 0, at = null) {
    leg = n;
    state = create(door, line.legs[n]);
    if (at !== null) state.pos = at;
    // 出発は定刻。遅れて着いたときは、客扱いを済ませてから
    base = line.legs.slice(first, n).reduce((sec, l, i) => sec + Math.max(l.seconds + DWELL, done[i].at + REST), line.depart ?? 10 * 3600);
    if (n > first) state.life = Math.max(50, done[n - first - 1].life);
    $('[data-station]').textContent = state.line.to;
    $('[data-due]').textContent = clock(state.line.seconds);
    lean = 0;
    canvas.style.transform = '';
    setNotch(state.notch);
    if (at === null) show();
    hud();
    draw();
  }

  /** 眺めを、いまの区間のものにする */
  function show() {
    if (shown === leg) return;
    shown = leg;
    view?.load(leg);
  }

  function run() {
    sound.start();
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }

  const gapText = (r) => (Math.abs(r.error) < 0.005 ? '0.00 m' : `${Math.abs(r.error).toFixed(2)} m ${r.error > 0 ? '超過' : '手前'}`);
  const lateText = (r) => (r.late === 0 ? '定刻' : `${Math.abs(r.late)}秒${r.late > 0 ? '遅れ' : '早着'}`);

  async function finish(r) {
    running = false;
    sound.event(r.overrun ? 'halt' : 'arrive');
    canvas.style.transform = r.shock && !still.matches ? 'translateY(14px) scale(1.04)' : '';
    setTimeout(() => { canvas.style.transform = ''; }, 250);
    const just = !r.overrun && Math.abs(r.error) <= 0.5;
    combo = just ? combo + 1 : 0;
    try { localStorage.setItem('train-combo', combo); } catch { /* 上と同じ */ }
    r.chain = just ? Math.min(200, (combo - 1) * 50) : 0;
    r.total += r.chain;
    r.life = state.life;
    r.at = state.t;
    if (just) pop({ text: Math.abs(r.error) <= 0.05 ? '神停車！！' : 'ぴったり！', pts: 0 });
    if (!r.overrun && leg < final) { // 途中の駅。停まったまま客扱いをして、続けて走る
      done.push(r);
      const next = leg + 1;
      const early = line.legs[leg].seconds + DWELL - r.at;
      gameEnd.cutin('draw', `${state.line.to} ${r.total}点`, `${gapText(r)}・${lateText(r)}`);
      place(next, Math.max(REST, early), state.pos);
      run();
      // 帯が引いてから、停まっている間に眺めを入れ替える（同じ景色なので見た目は変わらない）
      setTimeout(() => { if (leg === next) show(); }, 1500);
      return;
    }
    $('[data-desk]').hidden = true;
    await gameEnd.finish(r.dropped ? '運転打ち切り' : r.overrun ? '通過' : Math.abs(r.error) <= 0.05 ? '神停車' : just ? 'ぴったり' : '到着');
    if (state.done !== r) return;
    done.push(r);
    const rows = done.flatMap((d, i) => [[line.legs[first + i].to, d.dropped ? '打ち切り' : d.overrun ? '通過' : gapText(d)], ['', d.overrun ? '' : lateText(d)]]).filter(([k, v]) => k || v);
    const shocks = done.filter((d) => d.shock).length;
    if (shocks) rows.push(['衝撃', `${shocks}回`]);
    if (done.some((d) => d.eb)) rows.push(['非常ブレーキ', '使用']);
    if (sum('penalty')) rows.push(['速度超過', `−${sum('penalty')}点`]);
    if (sum('bonus')) rows.push(['走行中', `${sum('bonus') > 0 ? '+' : '−'}${Math.abs(sum('bonus'))}点`]);
    if (sum('chain')) rows.push(['連続ぴったり', `+${sum('chain')}点`]);
    const total = sum('total');
    $('[data-score]').textContent = `${total}点`;
    $('[data-detail]').replaceChildren(...rows.flatMap(([k, v]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = k;
      dd.textContent = v;
      return [dt, dd];
    }));
    // 途中の駅より先で失敗したら、その駅からやり直せる
    $('[data-act=resume]').hidden = !(r.overrun && leg > first);
    $('[data-act=resume]').textContent = `${state.line.from}から`;
    $('[data-result]').hidden = false;
    const each = r.overrun ? 0 : total / (final - first + 1);
    gameEnd.result(each >= 800 ? 'win' : each >= 500 ? 'draw' : 'lose', `${total}点`);
    $('[data-result]').scrollIntoView({ block: 'nearest' });
  }

  /** 結果を閉じて、運転席に戻す */
  function clear() {
    gameEnd.clear();
    sound.stop();
    running = false;
    $('[data-pops]').replaceChildren();
    $('[data-result]').hidden = true;
    $('[data-desk]').hidden = false;
  }

  function reset() {
    clear();
    done = [];
    place(first);
    $('[data-start]').hidden = false;
  }

  $('[data-act=start]').addEventListener('click', () => {
    place(first, 2.5);
    $('[data-start]').hidden = true;
    run();
  });
  $('[data-act=resume]').addEventListener('click', () => {
    clear();
    done.pop();
    place(leg, 2.5);
    app.scrollIntoView({ block: 'start' });
    run();
  });
  $('[data-act=again]').addEventListener('click', () => { reset(); app.scrollIntoView({ block: 'start' }); });
  new ResizeObserver(resize).observe(stage);
  marks();
  stations();
  reset();
  load();
})();
