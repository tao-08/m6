/* =====================================================================
 *  assets/train.js — 電車の運転ゲーム（train.php）
 * =====================================================================
 *  前半（走り・点数）は画面に触らない純粋な関数。node の tests/train.test.js から読んで確かめる。
 *  後半は画面（描画と操作）。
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
    tunnel: [3080, 3400], // 御所トンネル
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

  return { LINE, NOTCH_MIN, NOTCH_MAX, create, step, limitAt, nextLimit };
})();

if (typeof module !== 'undefined') module.exports = TrainSim;

if (typeof document !== 'undefined') (() => {
  'use strict';
  const app = document.getElementById('train-app');
  if (!app) return;
  const { LINE, NOTCH_MIN, NOTCH_MAX, create, step, limitAt, nextLimit } = TrainSim;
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
    $('.train-hud--speed').classList.toggle('is-over', state.v * 3.6 > limitAt(state.pos) + 1);
  }

  // ---- 眺め（奥行きのある描画。x = 線路の中心から右へ m、y = 地面からの高さ m、z = 前へ m） ----
  const EYE = 2.6;
  const FAR = 360;
  const SEG = 6;
  let W = 0;
  let H = 0;
  let bends = []; // z = i * SEG の位置の横ずれ（m）

  const bendAt = (z) => {
    const i = Math.max(0, z) / SEG;
    const k = Math.min(bends.length - 2, Math.floor(i));
    return bends[k] + (bends[k + 1] - bends[k]) * (i - k);
  };
  const P = (x, y, z) => {
    const d = Math.max(1.5, z);
    const f = W * 0.85;
    return [W / 2 + f * (x + bendAt(z)) / d, H * 0.42 + f * (EYE - y) / d];
  };
  const poly = (color, pts) => {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
    g.fill();
  };
  /** 線路に沿った帯（x1〜x2、高さ y） */
  const strip = (color, x1, x2, y, z1, z2) => {
    if (z2 <= 1.5 || z1 >= FAR) return;
    const a = [];
    const b = [];
    for (let z = Math.max(1.5, z1); ; z = Math.min(z + SEG, z2, FAR)) {
      a.push(P(x1, y, z));
      b.push(P(x2, y, z));
      if (z >= Math.min(z2, FAR)) break;
    }
    poly(color, [...a, ...b.reverse()]);
  };
  /** 正面を向いた四角（中心 x、下端 y） */
  const box = (color, x, y, z, w, h) => poly(color, [P(x - w / 2, y, z), P(x + w / 2, y, z), P(x + w / 2, y + h, z), P(x - w / 2, y + h, z)]);
  const textAt = (text, x, y, z, size, color) => {
    const px = W * 0.85 * size / z;
    if (px < 5) return;
    g.fillStyle = color;
    g.font = `900 ${px}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, ...P(x, y, z));
  };
  const rand = (n) => { const v = Math.sin(n * 91.7) * 43758.5; return v - Math.floor(v); };

  function sign(x, z, text, ring) {
    box('#666a70', x, 0, z, 0.1, 2.2);
    const [sx, sy] = P(x, 2.7, z);
    const r = W * 0.85 * 0.6 / z;
    g.fillStyle = '#fff';
    g.strokeStyle = ring;
    g.lineWidth = r * 0.25;
    g.beginPath();
    g.arc(sx, sy, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    textAt(text, x, 2.7, z, 0.6, '#14131a');
  }

  function station(name, from, to) {
    const z1 = from - state.pos;
    const z2 = to - state.pos;
    if (z2 <= 1.5 || z1 >= FAR) return;
    strip('#8d8a84', -2.2, -2.2, 0, z1, z2);
    poly('#77736d', [P(-2.2, 0, Math.max(1.5, z1)), P(-2.2, 1, Math.max(1.5, z1)), P(-2.2, 1, z2), P(-2.2, 0, z2)]);
    strip('#cfcbc2', -6.5, -2.2, 1, z1, z2);
    strip('#f2c230', -2.8, -2.55, 1.01, z1, z2);
    for (let s = to - 5; s > from; s -= 20) {
      const z = s - state.pos;
      if (z > 2 && z < FAR) {
        box('#5b6470', -5.5, 1, z, 0.25, 2.8);
        box('#3e4a5c', -4.6, 3.8, z, 3.6, 0.35);
      }
    }
    const zs = from + (to - from) * 0.75 - state.pos;
    if (zs > 3 && zs < FAR) {
      box('#fff', -4.4, 1.9, zs, 3, 1);
      box('#d90f0f', -4.4, 1.9, zs, 3, 0.16);
      textAt(name, -4.4, 2.47, zs, 0.6, '#14131a');
    }
  }

  function draw() {
    // 曲がり具合を積み上げる
    bends = [0];
    for (let i = 1, x = 0, dx = 0; i <= FAR / SEG + 1; i++) {
      dx = dx * 0.93 + curveAt(state.pos + i * SEG);
      x += dx * SEG;
      bends.push(x);
    }
    const [tunnelIn, tunnelOut] = LINE.tunnel;
    if (state.pos >= tunnelIn && state.pos < tunnelOut) {
      drawTunnel(tunnelOut - state.pos);
      drawCab();
      return;
    }
    const horizon = H * 0.42;
    const sky = g.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#5ea6e6');
    sky.addColorStop(1, '#d4ecfb');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, horizon + 1);
    // 遠くのビル。新宿に近いほど高い
    const near = Math.max(0, 1 - state.pos / 1200);
    for (let i = 0; i < 24; i++) {
      const h = H * (0.025 + rand(i) * 0.07 + (i % 5 === 2 ? near * 0.22 : 0));
      g.fillStyle = i % 2 ? '#8ea9c2' : '#a3bace';
      g.fillRect(i * W / 24, horizon - h, W / 28, h);
    }
    g.fillStyle = '#7bb661';
    g.fillRect(0, horizon, W, H - horizon);
    drawTrack(FAR);

    // 線路沿いの物は、遠い順に描く
    const things = [];
    const every = (gap, fn) => {
      for (let k = Math.ceil((state.pos + 2) / gap); k * gap < state.pos + FAR; k++) fn(k, k * gap - state.pos);
    };
    every(14, (k, z) => {
      const side = rand(k) < 0.5 ? -1 : 1;
      const s = k * 14;
      if (side < 0 && (s < 150 || s > LINE.stop - 190 || LINE.passing.some(([, at]) => Math.abs(s - at) < 110))) return; // ホームの側には置かない
      const gaien = s > 1900 && s < tunnelIn; // 神宮外苑のあたりは緑が多い
      const x = side * (9 + rand(k + 1) * 16);
      things.push([z, () => {
        if (rand(k + 2) < (gaien ? 0.92 : 0.3)) {
          box('#6b4f36', x, 0, z, 0.5, 1.6);
          poly('#3f7d45', [P(x - 2, 1.4, z), P(x + 2, 1.4, z), P(x, 6, z)]);
        } else {
          const w = 4 + rand(k + 3) * 3;
          const h = 3 + rand(k + 4) * (s < 800 ? 14 : 5);
          box(['#eadbc0', '#d9e2e8', '#e8c6b4', '#cfd8c2'][k % 4], x, 0, z, w, h);
          poly('#7a4a44', [P(x - w / 2 - 0.4, h, z), P(x + w / 2 + 0.4, h, z), P(x, h + 1.8, z)]);
          box('#51677c', x, 1, z, w * 0.5, 1);
        }
      }]);
    });
    every(40, (k, z) => things.push([z, () => {
      box('#6f747b', 3.2, 0, z, 0.22, 6.5);
      box('#6f747b', 2.2, 6, z, 2.1, 0.14);
    }]));
    const at = (s, fn) => {
      const z = s - state.pos;
      if (z > 2 && z < FAR) things.push([z, () => fn(z)]);
    };
    LINE.limits.slice(1).forEach(([from, limit], i) => {
      at(from, (z) => sign(2.9, z, String(limit), limit < LINE.limits[i][1] ? '#d90f0f' : '#2563eb'));
    });
    [600, 400, 200, 100].forEach((m) => at(LINE.stop - m, (z) => sign(2.9, z, String(m), '#f39a3d')));
    // 国立競技場
    at(1550, (z) => {
      box('#c9c4bb', 34, 0, z, 34, 9);
      box('#8b6f55', 34, 9, z, 40, 1.4);
      for (let i = -15; i <= 15; i += 5) box('#8d877d', 34 + i, 0, z, 0.8, 9);
    });
    // 御所トンネルの入口
    at(tunnelIn, (z) => {
      box('#8f8a80', 0, 0, z, 60, 9);
      box('#3f7d45', 0, 9, z, 60, 3);
      box('#15161a', 0, 0, z, 7, 5.6);
    });
    // 停止位置の目印。ぴったり止まると、運転席の少し先に見える
    at(LINE.stop + 5, (z) => {
      strip('#fff', -0.62, 0.62, 0.14, z, z + 0.3);
      box('#444', 1.8, 0, z, 0.1, 0.9);
      box('#d90f0f', 1.8, 0.9, z, 0.9, 0.9);
      textAt('停', 1.8, 1.36, z, 0.6, '#fff');
    });
    // 駅も物と一緒に遠い順。トンネルの手前では、入口の向こうを描かない
    const hidden = state.pos < tunnelIn ? tunnelIn - state.pos : Infinity;
    [[LINE.to, LINE.stop - 150, LINE.stop + 12], ...LINE.passing.map(([name, at]) => [name, at - 100, at + 100]), [LINE.from, -20, 120]]
      .forEach(([name, from, to]) => {
        if (to > state.pos) things.push([Math.max(0, from - state.pos), () => station(name, from, to)]);
      });
    things.sort((a, b) => b[0] - a[0]);
    things.forEach(([z, fn]) => { if (z <= hidden) fn(); });
    drawCab();
  }

  const curveAt = (s) => (s > 250 && s < 420 ? 0.012 : s > 1100 && s < 1350 ? -0.014 : s > 2450 && s < 2750 ? 0.016 : 0);

  function drawTrack(to) {
    strip('#9b9388', -2.1, 2.1, 0, 0, to);
    for (let s = Math.floor(state.pos / 0.9) * 0.9; s < state.pos + Math.min(70, to); s += 0.9) {
      const z = s - state.pos;
      if (z > 1.5) strip('#5d4a3a', -1.35, 1.35, 0.02, z, z + 0.3);
    }
    [-0.62, 0.55].forEach((x) => strip('#d8dde2', x, x + 0.07, 0.12, 0, to));
  }

  /** トンネルの中。out = 出口まで（m） */
  function drawTunnel(out) {
    g.fillStyle = '#15161a';
    g.fillRect(0, 0, W, H);
    if (out < FAR) box('#d4ecfb', 0, 0, out, 7, 5.6);
    drawTrack(Math.min(FAR, out));
    for (let s = Math.ceil((state.pos + 3) / 20) * 20; s < state.pos + Math.min(FAR, out); s += 20) {
      const z = s - state.pos;
      box('#34363d', -3.6, 0, z, 0.3, 5.6);
      box('#34363d', 3.6, 0, z, 0.3, 5.6);
      box('#34363d', 0, 5.4, z, 7.5, 0.3);
      box('#ffe9a8', -3.2, 3, z, 0.5, 0.25);
    }
  }

  function drawCab() {
    // 運転台
    poly('#232630', [[0, H], [0, H * 0.9], [W * 0.3, H * 0.86], [W * 0.7, H * 0.86], [W, H * 0.9], [W, H]]);
    g.fillStyle = '#232630';
    g.fillRect(0, 0, W * 0.015, H);
    g.fillRect(W * 0.985, 0, W * 0.015, H);
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    const d = Math.min(2, window.devicePixelRatio || 1);
    W = r.width;
    H = r.height;
    canvas.width = Math.round(W * d);
    canvas.height = Math.round(H * d);
    g.setTransform(d, 0, 0, d, 0, 0);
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
    await gameEnd.finish(r.overrun ? '通過' : '到着');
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
