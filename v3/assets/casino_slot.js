/* =====================================================================
 *  assets/casino_slot.js — アビーカジノのスロット（リールの描画・コイン）と、カジノの効果音
 * =====================================================================
 *  当たりと払い戻しはサーバーが決める。ここは渡された絵柄で止めて見せるだけ。casino.js の slot() から使う。
 *  リールの位置はコマ単位の実数で、時刻だけから計算する（コマ落ちや裏のタブでも進み方が変わらない）。
 * ===================================================================== */
const casinoSlot = (() => {
  'use strict';
  const root = document.querySelector('.casino-slot');
  if (!root) return null;

  const SPEED = 44; // 全速（コマ/秒）
  const ANGLE = 0.5; // 1コマ分の円筒の角度
  const SNAP = 10; // 止まる位置に着くときの速さ（コマ/秒）。残った勢いで行き過ぎて戻る
  const SWING = 34; // 行き過ぎて戻る揺れの速さ（rad/秒）
  const DAMP = 16; // 揺れが収まる速さ
  const SETTLE = 300; // 揺れが収まるまで（ms）
  const mod = (a, n) => ((a % n) + n) % n;
  const now = () => performance.now();

  /* ---------- 帯 ---------- */
  /** 絵柄を weight の数だけ帯の全体に散らす。shift はリールごとのずれ */
  function makeStrip(symbols, shift) {
    const strip = symbols.flatMap((s, j) => Array.from({ length: s.weight }, (_, k) => ({ id: s.id, at: (k + ((j * 0.37 + shift) % 1)) / s.weight })))
      .sort((a, b) => a.at - b.at).map((x) => x.id);
    const n = strip.length;
    const clash = (i) => strip[i] === strip[mod(i + 1, n)] || strip[i] === strip[mod(i - 1, n)];
    for (let i = 0; i < n; i++) {
      if (strip[i] !== strip[(i + 1) % n]) continue;
      const a = (i + 1) % n;
      for (let d = Math.floor(n / 2), tried = 0; tried < n; d++, tried++) {
        const b = mod(a + d, n);
        [strip[a], strip[b]] = [strip[b], strip[a]];
        if (!clash(a) && !clash(b)) break;
        [strip[a], strip[b]] = [strip[b], strip[a]];
      }
    }
    return strip;
  }

  /* ---------- 止まり方 ---------- */
  /** from より先で一番近い、絵柄 id が中央に来る位置 */
  function nextStop(strip, id, from) {
    const n = strip.length;
    return Math.min(...strip.flatMap((x, k) => (x === id ? [k + n * Math.ceil((from - k) / n)] : [])));
  }

  /** 残り D コマを全速から snap まで落として目標に着き、残った勢いで少し行き過ぎて戻る。
   *  curve が大きいほど早めに遅くなる。hit は着く時間、ms は揺れが収まるまでの時間 */
  function easing(target, D, snap = SNAP, curve = 1) {
    const drop = (SPEED - snap) / (curve + 1);
    const T = D / (snap + drop);
    const at = (ms) => {
      const s = ms / 1000;
      if (s < T) return target - D + snap * s + T * drop * (1 - (1 - s / T) ** (curve + 1));
      const over = s - T;
      return target + (snap / SWING) * Math.exp(-DAMP * over) * Math.sin(SWING * over);
    };
    return { hit: T * 1000, ms: T * 1000 + SETTLE, at };
  }

  /** 回し始め。少し逆へ引いてから加速する */
  function spinning(p0, startAt) {
    return (t) => {
      const s = (t - startAt) / 1000;
      if (s <= 0) return p0;
      if (s < 0.04) return p0 - 0.08 * Math.sin((s / 0.04) * Math.PI / 2);
      if (s < 0.14) return p0 - 0.08 + (SPEED / 0.1) * (s - 0.04) ** 2 / 2;
      return p0 - 0.08 + SPEED * 0.05 + SPEED * (s - 0.14);
    };
  }

  /* ---------- 音 ---------- */
  const KEY = 'casino_sound';
  let on = true;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* 保存できない */ }
  const VOLUME = 0.35;
  let audio = null;
  let out;
  let hiss;
  let loop = null;

  // ブラウザは操作があるまで音を出させないので、最初に触れたときに用意する
  function unlock() {
    if (!on || document.hidden) return;
    if (!audio) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      audio = new Context();
      const comp = audio.createDynamicsCompressor();
      const boost = audio.createGain();
      boost.gain.value = 2.5; // 画面ごとに全部の音を同じ倍率で上げる（音どうしの差は変えない）
      comp.connect(boost).connect(audio.destination);
      out = audio.createGain();
      out.gain.value = VOLUME;
      out.connect(comp);
      hiss = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const data = hiss.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
  }
  for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, unlock, true);
  document.addEventListener('visibilitychange', () => {
    if (!audio) return;
    if (document.hidden) audio.suspend().catch(() => {});
    else unlock();
  });
  const audible = () => on && audio && !document.hidden;

  function setSound(value) {
    on = value;
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* 保存できない */ }
    if (on) unlock();
    // 途中で止めると、残りの音が次に入れたときに鳴るので、音量だけ 0 にする
    if (audio) out.gain.value = on ? VOLUME : 0;
  }

  /** 立ち上がって減っていく音量を付けて鳴らす */
  function envelope(node, t, dur, vol) {
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(gain).connect(out);
    node.start(t);
    node.stop(t + dur);
  }
  function tone(type, from, to, delay, dur, vol) {
    const t = audio.currentTime + delay;
    const osc = audio.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    envelope(osc, t, dur, vol);
  }
  function filtered(type, freq) {
    const src = audio.createBufferSource();
    src.buffer = hiss;
    src.loop = true;
    const filter = audio.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    src.connect(filter);
    return [src, filter];
  }
  function noise(type, freq, delay, dur, vol) {
    const t = audio.currentTime + delay;
    const [src, filter] = filtered(type, freq);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    filter.connect(gain).connect(out);
    src.start(t);
    src.stop(t + dur);
  }
  /** ベルは整数でない倍音を重ねる */
  function bell(freq, delay, dur, vol) {
    [[1, 1], [2.76, 0.4], [5.4, 0.15]].forEach(([mult, v]) => tone('sine', freq * mult, freq * mult, delay, dur / Math.sqrt(mult), vol * v));
  }

  const sounds = {
    lever() {
      for (let i = 0; i < 6; i++) noise('bandpass', 2600, i * 0.025, 0.02, 0.5);
      tone('sine', 140, 70, 0.02, 0.18, 0.5);
    },
    tick(loud) { noise('bandpass', 1800, 0, loud ? 0.035 : 0.015, loud ? 0.7 : 0.12); },
    stop() {
      noise('lowpass', 900, 0, 0.07, 0.7);
      tone('sine', 120, 55, 0, 0.16, 0.8);
    },
    reach(sec) {
      for (let t = 0, i = 0; t < sec; t += 0.18, i++) tone('triangle', 440 * 2 ** (i / 12), 440 * 2 ** (i / 12), t, 0.14, 0.18);
    },
    win(count) {
      const notes = [1047, 1319, 1568, 2093];
      for (let i = 0; i < count; i++) bell(notes[i % 4], i * 0.11, 0.7, 0.2);
    },
    /** 支払いの「ちゃりーん」 */
    pay() {
      bell(2637, 0, 0.35, 0.16);
      bell(3520, 0.09, 0.9, 0.18);
    },
    coins(sec) {
      for (let t = 0; t < sec; t += 0.09) bell(2400 + Math.random() * 600, t, 0.12, 0.07);
    },
    /** ボールが縁を転がる音。遅くなるほど低く小さく、うなりもゆっくりになる */
    ballRoll(sec) {
      const t = audio.currentTime;
      const [src, filter] = filtered('bandpass', 1500);
      filter.Q.value = 1.4;
      filter.frequency.setValueAtTime(1500, t);
      filter.frequency.exponentialRampToValueAtTime(520, t + sec);
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.5, t + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.12, t + sec);
      gain.gain.linearRampToValueAtTime(0, t + sec + 0.03);
      const sway = audio.createGain();
      const lfo = audio.createOscillator();
      const depth = audio.createGain();
      depth.gain.value = 0.35;
      lfo.frequency.setValueAtTime(4.8, t);
      lfo.frequency.linearRampToValueAtTime(1.3, t + sec);
      lfo.connect(depth).connect(sway.gain);
      filter.connect(sway).connect(gain).connect(out);
      [src, lfo].forEach((node) => { node.start(t); node.stop(t + sec + 0.05); });
    },
    dice(vol) {
      noise('bandpass', 4200, 0, 0.025, 0.8 * vol);
      tone('triangle', 1900 + Math.random() * 500, 1500, 0, 0.05, 0.4 * vol);
    },
    lose() {
      [392, 370, 349, 262].forEach((f, i) => tone('triangle', f, i === 3 ? f * 0.8 : f, i * 0.16, i === 3 ? 0.6 : 0.18, 0.28));
    },
    bust() {
      tone('sawtooth', 330, 70, 0, 0.55, 0.22);
      noise('lowpass', 500, 0, 0.3, 0.9);
    },
    ballPin() {
      noise('bandpass', 3600, 0, 0.04, 0.9);
      tone('sine', 2100, 1800, 0, 0.09, 0.3);
    },
    ballHop(vol) {
      noise('bandpass', 2400, 0, 0.03, 0.9 * vol);
      tone('triangle', 980, 720, 0, 0.06, 0.45 * vol);
    },
    fanfare() {
      [[523, 0, 0.16], [523, 0.18, 0.16], [523, 0.36, 0.16], [698, 0.54, 0.5], [622, 1.08, 0.3], [784, 1.42, 1.1]].forEach(([f, t, d]) => {
        [1, 1.26, 1.5].forEach((m) => tone('sawtooth', f * m, f * m, t, d, 0.07));
      });
    },
  };
  const play = (name, arg) => { if (audible()) sounds[name](arg); };

  function startLoop() {
    stopLoop();
    if (!audible()) return;
    const [src, filter] = filtered('bandpass', 420);
    const gain = audio.createGain();
    gain.gain.value = 0.12;
    filter.connect(gain).connect(out);
    src.start();
    loop = src;
  }
  function stopLoop() {
    loop?.stop();
    loop = null;
  }

  /* ---------- 描画 ---------- */
  const reels = [...root.querySelectorAll('[data-reel]')].map((canvas) => ({ canvas, g: canvas.getContext('2d'), strip: [], p: 0, move: null, fx: null, cell: 0 }));
  const images = new Map();
  const sprites = new Map();
  let frameId = 0;
  let lastTick = 0;
  let reach = false;

  function sprite(id, s) {
    const key = `${id} ${s}`;
    if (sprites.has(key)) return sprites.get(key);
    const { img, name, state } = images.get(id);
    const sharp = document.createElement('canvas');
    sharp.width = s;
    sharp.height = s;
    const g = sharp.getContext('2d');
    if (state === 'ok') g.drawImage(img, 0, 0, s, s);
    else if (state === 'error') {
      g.font = `bold ${Math.round(s / 4)}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#2a1500';
      g.fillText(name, s / 2, s / 2, s);
    }
    // ぶれた絵は先に作る（毎フレーム filter をかけると重い）
    const blur = document.createElement('canvas');
    blur.width = s;
    blur.height = Math.round(s * 2);
    const b = blur.getContext('2d');
    b.globalAlpha = 0.09;
    for (let i = 0; i < 32; i++) b.drawImage(sharp, 0, (blur.height - s) * (i / 31));
    const made = { sharp, blur };
    sprites.set(key, made);
    return made;
  }

  function glow(g, x, y, r, turn) {
    const light = g.createRadialGradient(x, y, 0, x, y, r);
    light.addColorStop(0, 'rgb(255 214 80 / .95)');
    light.addColorStop(1, 'rgb(255 180 30 / 0)');
    g.fillStyle = light;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    if (turn === null) return;
    g.fillStyle = 'rgb(230 150 0 / .45)';
    for (let i = 0; i < 10; i++) {
      const a = turn + (i * Math.PI) / 5;
      g.beginPath();
      g.moveTo(x, y);
      g.arc(x, y, r, a, a + Math.PI / 12);
      g.fill();
    }
  }

  function draw(reel, t) {
    const { g, canvas, strip } = reel;
    const { width: w, height: h } = canvas;
    if (!w || !h || !strip.length) return;
    const p = reel.move ? reel.move(t) : reel.p;
    const speed = reel.move ? Math.abs(p - reel.move(t - 16)) / 0.016 : 0;
    const mix = Math.min(1, speed / 24);
    const rowH = h / 3;
    const R = rowH / ANGLE;
    const s = Math.max(1, Math.round(Math.min(w * 0.86, rowH * 0.9)));
    const fx = reel.fx && t < reel.fx.until ? reel.fx : null;
    const still = motion.reduced();
    const sec = fx ? (t - fx.t0) / 1000 : 0;
    const y = (d) => h / 2 + R * Math.sin(d * ANGLE);
    g.globalAlpha = 1;
    g.fillStyle = '#f7efdc';
    g.fillRect(0, 0, w, h);
    if (fx && fx.type !== 'pop') {
      g.save();
      g.beginPath();
      g.rect(0, rowH * 0.8, w, rowH * 1.4);
      g.clip();
      glow(g, w / 2, h / 2, Math.max(w, rowH) * 0.72, fx.type === 'win' && !still ? sec * 1.5 : null);
      g.restore();
    }
    for (let i = Math.round(p) - 2; i <= Math.round(p) + 2; i++) {
      const d = p - i;
      const id = strip[mod(i, strip.length)];
      let zoom = 1;
      if (fx && !still && Math.abs(d) < 0.5) {
        if (fx.type === 'win') zoom += 0.15 * Math.abs(Math.sin(sec * Math.PI * 2));
        else if (fx.type === 'pop') zoom += 0.15 * Math.abs(Math.sin((sec / 0.45) * Math.PI));
      }
      if (fx?.type === 'pop' && Math.abs(d) < 0.5) glow(g, w / 2, y(d), rowH * 0.6, null);
      const { sharp, blur } = sprite(id, s);
      g.save();
      g.translate(w / 2, y(d));
      g.scale(zoom, zoom * Math.cos(d * ANGLE));
      if (mix < 1) { g.globalAlpha = 1 - mix; g.drawImage(sharp, -s / 2, -s / 2); }
      if (mix > 0) { g.globalAlpha = mix; g.drawImage(blur, -s / 2, -blur.height / 2); }
      g.restore();
      g.fillStyle = 'rgb(90 60 20 / .25)';
      g.fillRect(0, y(d + 0.5), w, Math.max(1, h / 300));
    }
    const shade = g.createLinearGradient(0, 0, 0, h);
    [[0, 0.75], [0.3, 0.28], [0.4, 0], [0.6, 0], [0.7, 0.28], [1, 0.75]].forEach(([at, a]) => shade.addColorStop(at, `rgb(40 20 5 / ${a})`));
    g.fillStyle = shade;
    g.fillRect(0, 0, w, h);
    if (fx?.type === 'win') {
      g.fillStyle = 'rgb(20 5 10 / .45)';
      g.fillRect(0, 0, w, rowH * 0.85);
      g.fillRect(0, rowH * 2.15, w, rowH * 0.85);
    }
  }

  function frame() {
    frameId = 0;
    const t = now();
    let busy = false;
    reels.forEach((reel) => {
      draw(reel, t);
      if (reel.move) {
        busy = true;
        const cell = Math.floor(reel.move(t));
        // 全速では鳴りすぎるので間引く
        if (cell !== reel.cell && t - lastTick > 70) { lastTick = t; play('tick', reach); }
        reel.cell = cell;
      }
      if (reel.fx && t < reel.fx.until && !motion.reduced()) busy = true;
    });
    if (busy) frameId = requestAnimationFrame(frame);
  }
  const redraw = () => { if (!frameId) frame(); };

  const resize = new ResizeObserver(() => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    reels.forEach(({ canvas }) => {
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
    });
    redraw();
  });
  document.addEventListener('visibilitychange', redraw);

  /* ---------- コイン ---------- */
  const coin = new Image();
  coin.src = root.dataset.coin;
  let coins = null;

  function clearCoins() {
    if (!coins) return;
    cancelAnimationFrame(coins.id);
    clearTimeout(coins.timer);
    coins.canvas.remove();
    coins = null;
  }

  function burst(count, rain, from = root) {
    clearCoins();
    const box = from.getBoundingClientRect();
    if (!box.width || motion.reduced()) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'casino-coins';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const g = canvas.getContext('2d');
    const rand = (a, b) => a + Math.random() * (b - a);
    const list = Array.from({ length: count }, (_, i) => {
      const fall = rain && i % 2 === 1;
      return {
        x: fall ? rand(0, W) : box.left + box.width * rand(0.3, 0.7), y: fall ? -30 : box.top + box.height * 0.25,
        vx: fall ? rand(-40, 40) : rand(-260, 260), vy: fall ? rand(50, 250) : rand(-900, -450),
        at: rand(0, fall ? 1.6 : 0.6), r: rand(10, 16), phase: rand(0, 6), spin: rand(6, 14),
      };
    });
    const t0 = now();
    coins = { canvas, id: 0, timer: setTimeout(clearCoins, 4500) };
    const step = () => {
      const t = (now() - t0) / 1000;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      let left = false;
      list.forEach((c) => {
        const s = t - c.at;
        const y = c.y + c.vy * s + 700 * s * s;
        if (s < 0) { left = true; return; }
        if (y > H + 30) return;
        left = true;
        const sx = Math.max(0.12, Math.abs(Math.cos(c.phase + c.spin * s)));
        if (coin.complete && coin.naturalWidth) g.drawImage(coin, c.x + c.vx * s - c.r * sx, y - c.r, c.r * 2 * sx, c.r * 2);
      });
      if (left) coins.id = requestAnimationFrame(step);
      else clearCoins();
    };
    step();
  }

  /* ---------- 進行 ---------- */
  const sign = root.querySelector('[data-slot-top]');
  const lever = root.querySelector('.casino-lever');
  let winTimer = 0;

  function reset() {
    clearTimeout(winTimer);
    clearCoins();
    reach = false;
    root.classList.remove('is-reach', 'is-win', 'is-big');
    sign.textContent = 'ABBEY SLOTS';
    reels.forEach((reel) => { reel.fx = null; });
  }

  function land(reel, target) {
    reel.move = null;
    reel.p = mod(target, reel.strip.length);
    redraw();
  }

  const after = (ms, fn) => new Promise((resolve) => setTimeout(() => { fn(); resolve(); }, ms));

  /** 回し始める。stop(絵柄) で左から止める。cancel() は回す前の絵柄に戻す */
  function spin() {
    reset();
    const still = motion.reduced();
    const before = reels.map((reel) => reel.p);
    const spunAt = now();
    play('lever');
    if (!still) {
      lever.classList.add('is-pulled');
      setTimeout(() => lever.classList.remove('is-pulled'), 260);
      reels.forEach((reel, i) => { reel.move = spinning(reel.p, spunAt + i * 40); });
      startLoop();
      redraw();
    }
    return {
      async stop(ids) {
        if (still) {
          reels.forEach((reel, i) => { reel.p = nextStop(reel.strip, ids[i], 0); });
          play('stop');
          redraw();
          return;
        }
        const t = now();
        const tease = ids[0] === ids[1];
        let from = Math.max(t, spunAt + 900);
        const done = reels.map((reel, i) => {
          const slow = tease && i === 2;
          if (slow) from += 500;
          const run = reel.move;
          const D = slow ? 40 : 2.2;
          const target = nextStop(reel.strip, ids[i], run(from) + D);
          // 残りが D コマになるまで全速で回してから、止め始める
          const start = from + ((target - D - run(from)) / SPEED) * 1000;
          const ease = slow ? easing(target, D, 6, 3) : easing(target, D);
          reel.move = (at) => (at < start ? run(at) : ease.at(at - start));
          from = start + 380;
          const end = start + ease.ms;
          after(start + ease.hit - t, () => play('stop'));
          return { end, promise: after(end - t, () => land(reel, target)) };
        });
        if (tease) {
          done[1].promise.then(() => {
            reach = true;
            root.classList.add('is-reach');
            sign.textContent = 'REACH';
            reels.slice(0, 2).forEach((reel) => { reel.fx = { type: 'glow', t0: now(), until: Infinity }; });
            play('reach', (done[2].end - now()) / 1000);
            redraw();
          });
        }
        await Promise.all(done.map((x) => x.promise));
        stopLoop();
        reach = false;
        root.classList.remove('is-reach');
        if (tease) sign.textContent = 'ABBEY SLOTS';
        reels.forEach((reel) => { reel.fx = null; });
        redraw();
      },
      async cancel() {
        if (still) return;
        const t = now();
        await Promise.all(reels.map((reel, i) => {
          const n = reel.strip.length;
          const target = before[i] + n * Math.ceil((reel.move(t) + 3 - before[i]) / n);
          // 速く回っている間なので、残り3コマまで飛ばしても見えない
          const ease = easing(target, 3);
          reel.move = (at) => ease.at(at - t);
          after(ease.hit, () => play('stop'));
          return after(ease.ms, () => land(reel, target));
        }));
        stopLoop();
      },
    };
  }

  /** 倍率の段: 0 = 小、1 = 中、2 = 大 */
  const tier = (rate) => (rate >= 150 ? 2 : rate >= 50 ? 1 : 0);

  function celebrate(ids, payout, bet) {
    if (!payout) return;
    const t = now();
    const still = motion.reduced();
    if (new Set(ids).size > 1) { // チェリー2つ
      reels.forEach((reel, i) => { if (ids[i] === 'cherry') reel.fx = { type: 'pop', t0: t, until: still ? Infinity : t + 900 }; });
      play('win', 2);
      redraw();
      return;
    }
    const rate = payout / bet;
    const level = tier(rate);
    const ms = level === 2 ? 6000 : 3500;
    reels.forEach((reel) => { reel.fx = { type: 'win', t0: t, until: still ? Infinity : t + ms }; });
    root.classList.add('is-win');
    root.classList.toggle('is-big', level === 2);
    sign.textContent = rate >= 777 ? 'JACKPOT' : level === 2 ? 'BIG WIN' : 'WIN';
    winTimer = setTimeout(() => { root.classList.remove('is-win', 'is-big'); redraw(); }, ms);
    if (rate >= 777) play('fanfare');
    else play('win', [4, 8, 12][level]);
    burst([20, 50, 120][level], level === 2);
    redraw();
  }

  /** el の中で 0 から払い戻しまで数え上げる */
  function countUp(el, payout, bet) {
    if (motion.reduced()) return Promise.resolve();
    const ms = [600, 1200, 2500][tier(payout / bet)];
    const box = mkEl('span', '', '');
    box.setAttribute('aria-hidden', 'true'); // 途中の数は読み上げさせない
    el.replaceChildren(box);
    play('coins', ms / 1000);
    const t0 = now();
    let over = false;
    const step = () => {
      if (over) return;
      const rest = 1 - Math.min(1, (now() - t0) / ms);
      box.replaceChildren(...abbyText(`払い戻し ${Math.round(payout * (1 - rest ** 3)).toLocaleString('ja-JP')} アビー`));
      requestAnimationFrame(step);
    };
    step();
    return after(ms, () => { over = true; });
  }

  /** symbols: [{id, name, img, weight}] */
  function init(symbols) {
    symbols.forEach(({ id, name, img }) => {
      const entry = { img: new Image(), name, state: 'loading' };
      const settle = (state) => () => {
        entry.state = state;
        [...sprites.keys()].filter((k) => k.startsWith(`${id} `)).forEach((k) => sprites.delete(k));
        redraw();
      };
      entry.img.onload = settle('ok');
      entry.img.onerror = settle('error');
      entry.img.src = img;
      images.set(id, entry);
    });
    reels.forEach((reel, i) => {
      reel.strip = makeStrip(symbols, i / 3);
      reel.p = nextStop(reel.strip, reel.canvas.dataset.id, 0);
      resize.observe(reel.canvas);
    });
  }

  return { init, spin, celebrate, countUp, burst, play, soundOn: () => on, setSound };
})();
