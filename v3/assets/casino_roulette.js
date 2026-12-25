/* =====================================================================
 *  assets/casino_roulette.js — アビーカジノのルーレット（盤とボールの描画）
 * =====================================================================
 *  出る数字はサーバーが決める。ここは渡された数字のポケットにボールを落として見せるだけ。casino.js の roulette() から使う。
 *  盤は反時計回り、ボールは時計回り。位置は時刻だけから計算する（コマ落ちや裏のタブでも進み方が変わらない）。
 *  角度は真上が 0、時計回りが正（rad）。長さは盤の半径を 1 とする。
 * ===================================================================== */
const casinoRoulette = (() => {
  'use strict';
  const canvas = document.querySelector('[data-wheel]');
  if (!canvas) return null;

  // ヨーロピアンルーレットの盤の並び
  const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];

  /* ---------- 動き ---------- */
  const TURN = Math.PI * 2;
  const STEP = TURN / WHEEL.length;
  const TRACK = 0.89; // ボールが回る縁
  const PIN = 0.8; // ひし形の突起
  const POCKET = 0.535;
  const PINS = 8;
  const SPIN = 1.7; // 盤の速さ（rad/秒）
  const T_TRACK = 3.4; // 縁を回る秒数
  const T_FALL = 0.5; // 縁から突起まで
  const T_HOP = 0.42; // 突起に当たってから盤に落ちるまで
  const COAST = 3; // ボールが収まってから盤が止まるまで
  const mod = (a, n) => ((a % n) + n) % n;

  /** 1回分の動き。start = 盤の今の角度。返す at(秒) = { rotor, ball, r, z } */
  function plan(number, start, rand = Math.random) {
    const target = WHEEL.indexOf(number) * STEP;
    // 盤に落ちてからポケットを飛び越えて収まる。最後は1つ戻ることもある
    const hops = [[3 + Math.floor(rand() * 4), 0.4, 0.16], [1 + Math.floor(rand() * 2), 0.27, 0.08], [rand() < 0.5 ? 1 : -1, 0.17, 0.035]];
    const skip = hops.reduce((s, [n]) => s + n, 0);
    const pin = T_TRACK + T_FALL;
    const fall = pin + T_HOP;
    const end = fall + hops.reduce((s, [, t]) => s + t, 0);

    const rotor = (t) => {
      if (t < 0.5) return start - SPIN * t * t; // 0.5 秒で全速
      if (t < end) return start - SPIN * (t - 0.25);
      const c = Math.min(t - end, COAST);
      return start - SPIN * (end - 0.25 + c - (c * c) / (2 * COAST));
    };
    // 落ちる角度から逆算し、流れが自然になる突起を選ぶ
    const land = rotor(fall) + target - skip * STEP;
    const hit = Math.round((land - 1.1) / (TURN / PINS)) * (TURN / PINS);

    // 縁の速さは 15 → 4 rad/秒。突起にちょうど着くように、最後から逆に数える
    const FAST = 15;
    const SLOW = 4;
    const track = (t) => hit - SLOW * (pin - t) - ((FAST - SLOW) * T_TRACK / 2.5) * Math.max(0, 1 - t / T_TRACK) ** 2.5;

    const at = (t) => {
      const angle = rotor(t);
      if (t < pin) {
        const u = Math.max(0, (t - T_TRACK) / T_FALL);
        return { rotor: angle, ball: track(t), r: TRACK - (TRACK - PIN) * u * u, z: 0 };
      }
      if (t < fall) {
        const u = (t - pin) / T_HOP;
        return { rotor: angle, ball: hit + (land - hit) * u, r: PIN + (POCKET + 0.05 - PIN) * u, z: 0.5 * u * (1 - u) };
      }
      let from = fall;
      let rel = target - skip * STEP;
      for (const [i, [n, sec, height]] of hops.entries()) {
        if (t < from + sec) {
          const u = (t - from) / sec;
          return { rotor: angle, ball: angle + rel + n * STEP * u, r: POCKET + 0.05 * (1 - (i + u) / hops.length), z: height * 4 * u * (1 - u) };
        }
        from += sec;
        rel += n * STEP;
      }
      return { rotor: angle, ball: angle + target, r: POCKET, z: 0 };
    };
    // 盤に落ちた音から、収まる音まで
    const taps = [fall];
    hops.forEach(([, sec]) => taps.push(taps.at(-1) + sec));
    return { at, end, pin, taps };
  }

  /* ---------- 描画 ---------- */
  const g = canvas.getContext('2d');
  const css = getComputedStyle(canvas);
  const color = (name) => css.getPropertyValue(`--casino-${name}`).trim();
  let reds = new Set();
  let layers = null; // [動かない鉢, 回る盤, つや]
  let round = null; // { at, end, t0, number }
  let rest = { rotor: 0, ball: null, r: POCKET, z: 0 };
  let won = null;
  let frameId = 0;

  function ring(c, r1, r2, fill) {
    c.beginPath();
    c.arc(0, 0, r1, 0, TURN);
    c.arc(0, 0, r2, 0, TURN, true);
    c.fillStyle = fill;
    c.fill();
  }
  function radial(c, r1, r2, stops) {
    const f = c.createRadialGradient(0, 0, r1, 0, 0, r2);
    stops.forEach(([at, v]) => f.addColorStop(at, v));
    return f;
  }
  /** 金属の輪。光の向きは左上 */
  function metal(c) {
    const f = c.createConicGradient(-2.4, 0, 0);
    ['#fff6c8', '#d99a1c', '#7a4300', '#e9b23a', '#fff0b0', '#b87310', '#7a4300', '#f2c04a', '#fff6c8'].forEach((v, i, a) => f.addColorStop(i / (a.length - 1), v));
    return f;
  }
  function layer(size, paint) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.translate(size / 2, size / 2);
    ctx.scale(size / 2, size / 2);
    paint(ctx);
    return c;
  }

  function paintBowl(c) {
    ring(c, 0.995, 0, '#2a0f06');
    ring(c, 0.985, 0.94, radial(c, 0.94, 0.985, [[0, '#4a1a0a'], [0.5, '#a4532a'], [1, '#3a1206']]));
    ring(c, 0.955, 0.94, metal(c));
    ring(c, 0.94, 0.74, radial(c, 0.74, 0.94, [[0, '#8a4220'], [0.5, '#6a2c13'], [0.62, '#3c1507'], [0.75, '#59230f'], [1, '#1d0902']]));
    for (let i = 0; i < PINS; i++) {
      c.save();
      c.rotate((i * TURN) / PINS);
      c.translate(0, -PIN);
      c.beginPath();
      // 縦向きと横向きを交互に置く
      const [w, h] = i % 2 ? [0.052, 0.02] : [0.02, 0.052];
      c.moveTo(0, -h);
      c.lineTo(w, 0);
      c.lineTo(0, h);
      c.lineTo(-w, 0);
      c.closePath();
      c.shadowColor = 'rgb(0 0 0 / .7)';
      c.shadowBlur = 6;
      const f = c.createLinearGradient(-w, -h, w, h);
      f.addColorStop(0, '#fff6c8');
      f.addColorStop(0.5, '#e9b23a');
      f.addColorStop(1, '#7a4300');
      c.fillStyle = f;
      c.fill();
      c.restore();
    }
  }

  function paintRotor(c) {
    ring(c, 0.745, 0, '#1a0a04');
    WHEEL.forEach((n, i) => {
      const a = i * STEP - Math.PI / 2;
      c.beginPath();
      c.arc(0, 0, 0.735, a - STEP / 2, a + STEP / 2);
      c.arc(0, 0, 0.45, a + STEP / 2, a - STEP / 2, true);
      c.closePath();
      c.fillStyle = color(n === 0 ? 'green' : reds.has(n) ? 'red' : 'black');
      c.fill();
    });
    // ポケットの奥行き
    ring(c, 0.6, 0.45, radial(c, 0.45, 0.6, [[0, 'rgb(0 0 0 / .65)'], [0.45, 'rgb(0 0 0 / .25)'], [0.9, 'rgb(0 0 0 / .5)'], [1, 'rgb(0 0 0 / .1)']]));
    c.strokeStyle = '#e9c45c';
    WHEEL.forEach((_, i) => {
      const a = (i + 0.5) * STEP;
      c.lineWidth = 0.009;
      c.beginPath();
      c.moveTo(Math.sin(a) * 0.45, -Math.cos(a) * 0.45);
      c.lineTo(Math.sin(a) * 0.735, -Math.cos(a) * 0.735);
      c.stroke();
    });
    ring(c, 0.747, 0.73, metal(c));
    ring(c, 0.605, 0.595, metal(c));
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    WHEEL.forEach((n, i) => {
      c.save();
      c.rotate(i * STEP);
      c.translate(0, -0.667);
      // 1 より小さい文字は描けないブラウザがあるので、大きく書いて縮める
      c.scale(0.01, 0.01);
      c.font = `800 ${8.6}px ${css.fontFamily}`;
      c.fillText(String(n), 0, 0.4);
      c.restore();
    });
    // 中央の円すいと、十字の取っ手
    ring(c, 0.46, 0, radial(c, 0, 0.46, [[0, '#c9793f'], [0.55, '#7a3517'], [1, '#33100a']]));
    ring(c, 0.462, 0.445, metal(c));
    c.lineCap = 'round';
    [[0.062, '#5a2f00'], [0.044, '#f3c552'], [0.014, '#fff6cf']].forEach(([w, v]) => {
      c.lineWidth = w;
      c.strokeStyle = v;
      c.beginPath();
      c.moveTo(-0.25, 0);
      c.lineTo(0.25, 0);
      c.moveTo(0, -0.25);
      c.lineTo(0, 0.25);
      c.stroke();
    });
    for (let i = 0; i < 4; i++) {
      c.save();
      c.rotate((i * TURN) / 4);
      c.translate(0, -0.26);
      ring(c, 0.042, 0, radial(c, 0, 0.042, [[0, '#fffbe0'], [0.5, '#eeb52f'], [1, '#7a4300']]));
      c.restore();
    }
    ring(c, 0.13, 0, metal(c));
    ring(c, 0.1, 0, radial(c, 0, 0.1, [[0, '#fffbe0'], [0.5, '#f0b931'], [1, '#8a4d00']]));
  }

  /** 光は部屋側にあるので、盤と一緒には回さない */
  function paintGloss(c) {
    const f = c.createLinearGradient(-0.7, -0.7, 0.6, 0.7);
    f.addColorStop(0, 'rgb(255 255 255 / .26)');
    f.addColorStop(0.4, 'rgb(255 255 255 / 0)');
    f.addColorStop(1, 'rgb(0 0 0 / .32)');
    ring(c, 0.985, 0, f);
  }

  function paintBall(size, { ball, r, z }, alpha) {
    const R = size / 2;
    const x = R + Math.sin(ball) * r * R;
    const y = R - Math.cos(ball) * r * R;
    const s = 0.036 * R * (1 + z * 1.6);
    g.globalAlpha = alpha * 0.55;
    g.fillStyle = '#000';
    g.beginPath();
    g.arc(x + (0.012 + z * 0.3) * R, y + (0.018 + z * 0.42) * R, s, 0, TURN);
    g.fill();
    g.globalAlpha = alpha;
    const lift = z * 0.25 * R;
    const f = g.createRadialGradient(x - s * 0.35, y - lift - s * 0.4, s * 0.05, x, y - lift, s);
    f.addColorStop(0, '#fff');
    f.addColorStop(0.55, '#ece8df');
    f.addColorStop(1, '#8d867a');
    g.fillStyle = f;
    g.beginPath();
    g.arc(x, y - lift, s, 0, TURN);
    g.fill();
    g.globalAlpha = 1;
  }

  function frame() {
    frameId = 0;
    const size = canvas.width;
    if (!layers || !canvas.clientWidth) return;
    const t = round ? (performance.now() - round.t0) / 1000 : 0;
    const now = round ? round.at(t) : rest;
    const [bowl, wheel, gloss] = layers;
    g.clearRect(0, 0, size, size);
    g.drawImage(bowl, 0, 0);
    g.save();
    g.translate(size / 2, size / 2);
    g.rotate(now.rotor);
    g.drawImage(wheel, -size / 2, -size / 2);
    if (won !== null) {
      const a = WHEEL.indexOf(won) * STEP - Math.PI / 2;
      g.beginPath();
      g.arc(0, 0, 0.735 * size / 2, a - STEP / 2, a + STEP / 2);
      g.arc(0, 0, 0.45 * size / 2, a + STEP / 2, a - STEP / 2, true);
      g.closePath();
      g.strokeStyle = '#fff3cf';
      g.lineWidth = size * 0.012;
      g.shadowColor = '#ffc93c';
      g.shadowBlur = size * 0.05;
      g.stroke();
    }
    g.restore();
    g.drawImage(gloss, 0, 0);
    if (now.ball !== null) {
      // 縁を速く回る間は、少し前の位置を薄く重ねて流れて見せる
      if (round && t < T_TRACK) for (let i = 6; i > 0; i--) if (t > i * 0.007) paintBall(size, round.at(t - i * 0.007), 0.1);
      paintBall(size, now, 1);
    }
    if (round && t >= round.end + COAST) { rest = now; round = null; }
    if (round) frameId = requestAnimationFrame(frame);
  }
  const redraw = () => { if (!frameId) frame(); };

  new ResizeObserver(() => {
    const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    if (!size) return;
    if (canvas.width !== size || !layers) {
      canvas.width = size;
      canvas.height = size;
      layers = [layer(size, paintBowl), layer(size, paintRotor), layer(size, paintGloss)];
    }
    redraw();
  }).observe(canvas);

  /** ボールを投げ入れ、number のポケットに収まったら解決する */
  function spin(number) {
    const start = mod((round ? round.at((performance.now() - round.t0) / 1000) : rest).rotor, TURN);
    const next = plan(number, start);
    won = null;
    // スマホでは「回す」が盤のずっと下にあるので、盤が見える所まで戻す
    canvas.scrollIntoView({ behavior: motion.reduced() ? 'auto' : 'smooth', block: 'nearest' });
    if (motion.reduced()) {
      round = null;
      rest = { rotor: start, ball: start + WHEEL.indexOf(number) * STEP, r: POCKET, z: 0 };
      won = number;
      redraw();
      return Promise.resolve();
    }
    round = { ...next, t0: performance.now() };
    casinoSlot.play('ballRoll', next.pin);
    setTimeout(() => casinoSlot.play('ballPin'), next.pin * 1000);
    next.taps.forEach((t, i) => setTimeout(() => casinoSlot.play('ballHop', 1 - i * 0.22), t * 1000));
    redraw();
    // 裏のタブでも必ず終わるよう、rAF ではなくタイマーで待つ
    return new Promise((resolve) => setTimeout(() => { won = number; redraw(); resolve(); }, next.end * 1000));
  }

  return { init: (redNumbers) => { reds = redNumbers; }, spin };
})();
