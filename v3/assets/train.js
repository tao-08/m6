/* =====================================================================
 *  assets/train.js — 電車の運転ゲーム（train.php）
 * =====================================================================
 *  前半（走り・点数）は画面に触らない純粋な関数。node の tests/train.test.js から読んで確かめる。
 *  後半は画面の操作と表示。眺めの描画は assets/train_view.js。
 *  ノッチ: -9 = 非常、-8〜-1 = ブレーキ、0 = 切、1〜5 = 加速
 * ===================================================================== */
const TrainSim = (() => {
  'use strict';
  // 駅の位置は新宿からのキロ程。制限速度とトンネルの位置は、遊ぶために決めたもの
  const LINE = {
    from: '新宿',
    to: '四ツ谷',
    stop: 3700,         // 出発した位置から停止位置まで（m）
    seconds: 215,       // 到着までの時間（秒）
    limits: [[0, 60], [500, 95], [2300, 75], [2900, 95], [3050, 65]], // [ここから, km/h]
    passing: [['代々木', 700], ['千駄ヶ谷', 1700], ['信濃町', 2400]],
    tunnel: [3040, 3420], // 御所トンネル
  };
  const NOTCH_MIN = -9;
  const NOTCH_MAX = 5;
  const OVERRUN_M = 40; // これを超えて過ぎたら、そこで終了
  const SHORT_M = 5;    // 手前この距離より内側で止まったら到着

  const create = () => ({ t: 0, pos: 0, v: 0, notch: -4, brake: 0.6, eb: false, over: 0, shock: false, done: null });
  const limitAt = (pos) => LINE.limits.reduce((v, [from, limit]) => (pos >= from ? limit : v), LINE.limits[0][1]);
  /** 300m 以内で制限が下がるなら [残り m, km/h] */
  const nextLimit = (pos) => {
    const next = LINE.limits.find(([from]) => from > pos);
    return next && next[0] - pos <= 300 && next[1] < limitAt(pos) ? [next[0] - pos, next[1]] : null;
  };

  /** dt 秒だけ進める。止まって（または行き過ぎて）終わったら s.done に結果を入れる */
  function step(s, dt) {
    if (s.done) return s;
    s.t += dt;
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
    if (s.v * 3.6 > limitAt(s.pos) + 1) s.over += dt;

    const past = s.pos - LINE.stop;
    if (past > OVERRUN_M) s.done = score(s, true);
    else if (s.v === 0 && past >= -SHORT_M && s.notch <= 0) {
      s.shock = was > 0 && s.brake > 0.5; // ブレーキを残したまま止まると揺れる
      s.done = score(s, false);
    }
    return s;
  }

  function score(s, overrun) {
    const error = s.pos - LINE.stop;
    const late = Math.round(s.t - LINE.seconds);
    const stop = Math.round(Math.max(0, 500 - Math.max(0, Math.abs(error) - 0.5) * 50));
    const time = Math.round(Math.max(0, 300 - Math.max(0, Math.abs(late) - 3) * 10));
    const ride = Math.max(0, 200 - (s.shock ? 100 : 0) - (s.eb ? 100 : 0));
    const penalty = Math.round(s.over) * 20;
    const total = overrun ? 0 : Math.max(0, stop + time + ride - penalty);
    return { overrun, error, late, stop, time, ride, penalty, shock: s.shock, eb: s.eb, over: s.over, total };
  }

  return { LINE, NOTCH_MIN, NOTCH_MAX, OVERRUN_M, create, step, limitAt, nextLimit };
})();

if (typeof module !== 'undefined') module.exports = TrainSim;

if (typeof document !== 'undefined') (() => {
  'use strict';
  const app = document.getElementById('train-app');
  if (!app) return;
  const { LINE, NOTCH_MIN, NOTCH_MAX, OVERRUN_M, create, step, limitAt, nextLimit } = TrainSim;
  const $ = (q) => app.querySelector(q);
  const canvas = $('[data-view]');
  const g = canvas.getContext('2d');
  const lever = $('[data-lever]');
  let state = create();
  let running = false;
  let last = 0;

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
    setNotch(notches[Math.max(0, Math.min(notches.length - 1, Math.floor((e.clientY - r.top) / r.height * notches.length)))]);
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

  // ---- 表示 ----
  const BASE = 10 * 3600; // 出発は 10:00:00
  const clock = (sec) => {
    const s = Math.floor(BASE + sec);
    return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');
  };
  $('[data-route]').textContent = `${LINE.from} → ${LINE.to}`;
  $('[data-due]').textContent = clock(LINE.seconds);

  function hud() {
    const left = LINE.stop - state.pos;
    $('[data-clock]').textContent = clock(state.t);
    $('[data-dist]').textContent = Math.abs(left) < 10 ? `${left.toFixed(1)} m` : left < 1000 ? `${Math.round(left)} m` : `${(left / 1000).toFixed(1)} km`;
    const next = nextLimit(state.pos);
    $('[data-next]').hidden = !next;
    if (next) $('[data-next]').textContent = `${Math.round(next[0] / 10) * 10}m先 ${next[1]}`;
    $('[data-speed]').textContent = Math.floor(state.v * 3.6);
    $('[data-limit]').textContent = limitAt(state.pos);
    gauge(left);
    $('.train-hud--speed').classList.toggle('is-over', state.v * 3.6 > limitAt(state.pos) + 1);
  }

  /** 停止位置まで 100m を切ったら、cm 単位の目盛りを出す。近いほど大きく動く */
  function gauge(left) {
    const box = $('[data-gauge]');
    box.hidden = left > 100;
    $('.train-hud--dist').hidden = !box.hidden;
    if (box.hidden) return;
    const gap = Math.abs(left);
    const text = gap < 1 ? `${Math.round(gap * 100)} cm` : `${gap.toFixed(gap < 10 ? 2 : 1)} m`;
    $('[data-gap]').textContent = `${left < 0 ? '超過' : 'あと'} ${text}`;
    $('[data-me]').style.left = `${left > 0 ? 80 - Math.sqrt(Math.min(1, left / 100)) * 80 : 80 + Math.sqrt(Math.min(1, -left / OVERRUN_M)) * 20}%`;
    box.classList.toggle('is-just', gap <= 0.5);
  }

  const view = trainView(g, LINE);
  const draw = () => view.draw(state.pos, state.t);

  function resize() {
    const r = canvas.getBoundingClientRect();
    const d = Math.min(2, window.devicePixelRatio || 1);
    W = r.width;
    H = r.height;
    canvas.width = Math.round(W * d);
    canvas.height = Math.round(H * d);
    g.setTransform(d, 0, 0, d, 0, 0);
    view.size(W, H);
    draw();
  }

  // ---- 進行 ----
  function frame(now) {
    if (!running) return;
    let dt = Math.min(0.1, (now - last) / 1000); // タブを離れている間は進めない
    last = now;
    for (; dt > 0 && !state.done; dt -= 0.02) step(state, Math.min(0.02, dt));
    hud();
    draw();
    if (state.done) finish(state.done);
    else requestAnimationFrame(frame);
  }

  async function finish(r) {
    running = false;
    $('[data-desk]').hidden = true;
    await gameEnd.finish(r.overrun ? '通過' : Math.abs(r.error) <= 0.5 ? 'ぴったり' : '到着');
    if (state.done !== r) return;
    const sec = r.late === 0 ? '定刻' : `${Math.abs(r.late)}秒${r.late > 0 ? '遅れ' : '早着'}`;
    const where = Math.abs(r.error) < 0.005 ? '0.00 m' : `${Math.abs(r.error).toFixed(2)} m ${r.error > 0 ? '超過' : '手前'}`;
    const rows = [['停止位置', where], ['時刻', sec]];
    if (r.shock) rows.push(['衝撃', 'あり']);
    if (r.eb) rows.push(['非常ブレーキ', '使用']);
    if (r.penalty) rows.push(['速度超過', `−${r.penalty}点`]);
    $('[data-score]').textContent = `${r.total}点`;
    $('[data-detail]').replaceChildren(...rows.flatMap(([k, v]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = k;
      dd.textContent = v;
      return [dt, dd];
    }));
    $('[data-result]').hidden = false;
    gameEnd.result(r.total >= 800 ? 'win' : r.total >= 500 ? 'draw' : 'lose', `${r.total}点`);
    $('[data-result]').scrollIntoView({ block: 'nearest' });
  }

  function reset() {
    gameEnd.clear();
    state = create();
    running = false;
    $('[data-result]').hidden = true;
    $('[data-desk]').hidden = false;
    $('[data-start]').hidden = false;
    setNotch(state.notch);
    hud();
    draw();
  }

  $('[data-act=start]').addEventListener('click', () => {
    $('[data-start]').hidden = true;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  });
  $('[data-act=again]').addEventListener('click', () => { reset(); app.scrollIntoView({ block: 'start' }); });
  new ResizeObserver(resize).observe(canvas);
  reset();
})();
