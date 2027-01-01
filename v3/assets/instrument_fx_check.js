/*
 * 組み立てモードの加工の動き: ウェザーチェック。オーブンで温めてから冷凍庫で冷やし、塗装にひびを入れる。書き方は instrument_effects.js
 *
 * オーブンと冷凍庫は横に並ぶ。楽器は fx.cover() の絵のまま真ん中に置き、並んだ2台のほうを動かして、オーブンに入れる → 手前に出す → 隣の冷凍庫に入れる、と見せる。扉の枠だけを絵から抜いて手前に出す。
 * 温めている間は陽炎で絵を揺らし、出したあとは湯気を立てる（どちらも演出。写真は見ていない）。温めてから冷やす順と、ガラス窓の箱の形は推測（楽器を入れている写真は見つかっていない）。冷凍庫から出すと、ひびが3回に分けて一気に走り、霜が割れて落ちる（冷えた所から出したときに割れるのは StewMac の説明による。割れる速さと霜のかけらは演出）
 */
import * as THREE from './toon/vendor/three.module.js';
import { sheet } from './instrument_effects.js';
import { MM } from './guitar_rules.js';
import { box, clamp, dissolve, facing, group, mix, noises, pixels, punch, reader, smooth, trace } from './instrument_fx_tools.js';

const LENGTH = 3650;
/** 並んだ2台の動き [始まり, 終わり]。どれも手前に出した楽器の後ろで横へ動き、in で楽器を包み、out で離れる */
const PATH = { come: [0, 380], ovenIn: [320, 580], ovenOut: [1200, 1460], next: [1290, 1660], coldIn: [1520, 1780], coldOut: [2500, 2760], leave: [3000, 3380] };
/** 扉の動き始め。初めの扉は、オーブンが開いていて冷凍庫が閉まっている */
const OVEN = { shut: 520, open: 1090, close: 1660 };
const COLD = { open: 1120, shut: 1740, reopen: 2380 };
const SWING = 180;
const FROZEN = 2260; // 凍りつく
/** ひびが走る [時刻, 始まる所 x, y（胴の中の 0〜1）, 届く広さ]。1回目が大きく、続けて2回 */
const SNAPS = [[2800, 0.3, 0.3, 0.55], [2900, 0.72, 0.62, 0.6], [3010, 0.45, 0.8, 1.5]];
const RUN = 70; // 1回のひびが走りきるまで
const LAST = 200;
const AWAY = 900; // 楽器を箱の外に出したときの、箱との奥行きの差（mm）。2台が並んで見えるだけ離す
const WALL = 34; // 壁の厚み（mm）
const [BACK, FRONT] = [-120, 62]; // 奥行き

const LOOKS = {
  oven: {
    shell: { color: '#b4b8bc', roughness: 0.32, metalness: 0.85 }, inside: { color: '#3a3634', roughness: 0.6, metalness: 0.5 },
    lamp: { color: '#2a1008', roughness: 0.6, emissive: '#ff5a1c', emissiveIntensity: 0 },
  },
  cold: {
    shell: { color: '#d9e0e5', roughness: 0.35, metalness: 0.05 }, inside: { color: '#cfdde6', roughness: 0.7, metalness: 0 },
    lamp: { color: '#dff2ff', roughness: 0.5, emissive: '#a9dcff', emissiveIntensity: 0.9 },
  },
};

/** 前の開いた箱と扉。w・h = 中の広さ（mm）、hinge = 蝶番の側（1 = 右、-1 = 左） */
function cabinet(kind, w, h, hinge) {
  const { shell, inside, lamp } = LOOKS[kind];
  const deep = FRONT - BACK;
  const mid = (FRONT + BACK) / 2;
  const root = group(box([w, h, 8], inside, [0, 0, BACK - 4]));
  for (const n of [-1, 1]) {
    root.add(
      box([WALL - 4, h + WALL * 2, deep], shell, [n * (w / 2 + WALL / 2 + 2), 0, mid]), box([4, h, deep - 2], inside, [n * (w / 2 + 2), 0, mid]),
      box([w, WALL - 4, deep], shell, [0, n * (h / 2 + WALL / 2 + 2), mid]), box([w, 4, deep - 2], inside, [0, n * (h / 2 + 2), mid]),
    );
  }
  const lamps = kind === 'oven'
    ? [-0.42, -0.2, 0.2, 0.42].flatMap((at) => [box([7, h * 0.9, 7], lamp, [at * w, 0, BACK + 14])])
    : [-1, 1].map((n) => box([5, h * 0.92, 8], lamp, [n * (w / 2 - 4), 0, BACK + 60]));
  root.add(...lamps);
  if (kind === 'cold') for (let i = 0; i < 9; i++) root.add(box([w * 0.86, 5, 6], { color: '#b9ccd8', roughness: 0.4, metalness: 0.4 }, [0, (i / 8 - 0.5) * h * 0.86, BACK + 6])); // 冷やす管
  const door = new THREE.Group();
  const [full, tall, bar] = [w + WALL * 2, h + WALL * 2, WALL + 6];
  door.add(
    box([bar, tall, 20], shell, [-hinge * bar / 2, 0, 10]), box([bar, tall, 20], shell, [hinge * (-full + bar / 2), 0, 10]),
    box([full - bar * 2, bar, 20], shell, [-hinge * full / 2, tall / 2 - bar / 2, 10]), box([full - bar * 2, bar, 20], shell, [-hinge * full / 2, -tall / 2 + bar / 2, 10]),
    box([9, Math.min(200, h * 0.5), 9], { color: '#5b6066', roughness: 0.3, metalness: 0.8 }, [hinge * (-full + bar * 0.5), 0, 38]),
    ...[-1, 1].map((n) => box([9, 9, 22], { color: '#5b6066', roughness: 0.3, metalness: 0.8 }, [hinge * (-full + bar * 0.5), n * Math.min(90, h * 0.22), 28])),
  );
  door.position.set(hinge * full / 2 * MM, 0, FRONT * MM);
  root.add(door);
  const pane = [[-bar, -1], [-bar, 1], [-full + bar, 1], [-full + bar, -1]].map(([x, n]) => new THREE.Vector3(hinge * x * MM, n * (tall / 2 - bar) * MM, 10 * MM));
  return { root, door, lamps, pane, hinge };
}

/** 霜。細い針が枝分かれしながら広がる */
function frostOf(w, h, mm) {
  const canvas = sheet({ width: Math.ceil(w / 2), height: Math.ceil(h / 2) });
  const ctx = canvas.getContext('2d');
  ctx.scale(0.5, 0.5);
  ctx.strokeStyle = '#fff';
  for (let i = 0; i < 1100; i++) {
    let [x, y, angle] = [Math.random() * w, Math.random() * h, Math.random() * Math.PI * 2];
    ctx.globalAlpha = mix(0.2, 0.75, Math.random());
    ctx.lineWidth = Math.max(1, mm * 0.45);
    ctx.beginPath();
    for (let n = 0; n < 6; n++) {
      const step = mm * mix(3, 7, Math.random());
      ctx.moveTo(x, y);
      x += Math.cos(angle) * step;
      y += Math.sin(angle) * step;
      ctx.lineTo(x, y);
      for (const s of [-1, 1]) {
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(angle + s) * step * 0.7, y + Math.sin(angle + s) * step * 0.7);
      }
      angle += (Math.random() - 0.5) * 0.5;
    }
    ctx.stroke();
  }
  return canvas;
}

/** 変える前と後を比べた、ひびの線。{ lines 抜く所, dark 霜の上に見せる暗い色, lit 光る線, points 線の上の点, flash 光らせる強さ }。細い線は fx.changed() の半分の大きさだと消えるので、そのままの大きさで比べる */
function cracksOf(fx) {
  const { before, w, h } = fx;
  fx.changed(); // 変えた後の姿を画面に描かせる
  const [a, b] = [before, fx.over.canvas.previousElementSibling].map((image) => { // over のすぐ下が 3D の画面
    const pen = sheet({ width: w, height: h }).getContext('2d', { willReadFrequently: true });
    pen.drawImage(image, 0, 0);
    return pen.getImageData(0, 0, w, h);
  });
  // 加工で塗装全体の色も少し変わるので、まわりの平均の変わり方を引いて、線だけを残す
  const CELL = 12;
  const [across, down] = [Math.ceil(w / CELL), Math.ceil(h / CELL)];
  const sums = new Float32Array(across * down * 4); // マスごとの [赤, 緑, 青の差の合計, 点の数]
  const cellOf = (x, y) => (Math.floor(y / CELL) * across + Math.floor(x / CELL)) * 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (a.data[i + 3] <= 200) continue;
    const cell = cellOf(x, y);
    for (let c = 0; c < 3; c++) sums[cell + c] += b.data[i + c] - a.data[i + c];
    sums[cell + 3]++;
  }
  let [light, count] = [0, 0]; // 胴の明るさの平均
  for (let i = 0; i < a.data.length; i += 4) if (a.data[i + 3] > 200) { light += a.data[i] * 0.3 + a.data[i + 1] * 0.59 + a.data[i + 2] * 0.11; count++; }
  const flash = clamp((185 - light / Math.max(1, count)) / 50); // 白い胴では、白く光らせると線が消える
  const means = new Float32Array(sums.length);
  for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) { // まわりの9マスでならす
    const total = [0, 0, 0, 0];
    for (let q = Math.max(0, y - 1); q <= Math.min(down - 1, y + 1); q++) for (let p = Math.max(0, x - 1); p <= Math.min(across - 1, x + 1); p++) for (let c = 0; c < 4; c++) total[c] += sums[(q * across + p) * 4 + c];
    for (let c = 0; c < 3; c++) means[(y * across + x) * 4 + c] = total[3] ? total[c] / total[3] : 0;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const cell = cellOf(x, y);
    let far = 0;
    for (let c = 0; c < 3; c++) far += Math.abs(b.data[i + c] - a.data[i + c] - means[cell + c]);
    [b.data[i], b.data[i + 1], b.data[i + 2]] = [29, 42, 56];
    b.data[i + 3] = a.data[i + 3] > 200 ? clamp(8 * (far - 16), 0, 255) : 0; // 16 までは艶の差
  }
  const lines = sheet({ width: w, height: h });
  lines.getContext('2d').putImageData(b, 0, 0);
  const dark = sheet({ width: w, height: h });
  const pen = dark.getContext('2d');
  const thick = Math.max(1, w / 900); // 引いて見ても分かる太さにする
  for (const x of [-thick / 2, thick / 2]) pen.drawImage(lines, x, 0);
  const lit = sheet({ width: w, height: h }); // 走った瞬間に光る線
  const glow = lit.getContext('2d');
  glow.drawImage(dark, 0, 0);
  glow.globalCompositeOperation = 'source-in';
  glow.fillStyle = '#fff';
  glow.fillRect(0, 0, w, h);
  const points = []; // 霜のかけらが飛ぶ所
  for (let i = 0; i < 4000 && points.length < 90; i++) {
    const [x, y] = [Math.floor(Math.random() * w), Math.floor(Math.random() * h)];
    if (b.data[(y * w + x) * 4 + 3] > 60) points.push([x, y]);
  }
  return { lines, dark, lit, points, flash };
}

export default {
  id: 'check',
  play(fx) {
    const { over: ctx, before, w, h, props } = fx;
    const body = fx.part('body');
    if (!body) return dissolve(fx);
    const side = facing(fx);
    const at = (x, z) => fx.project([x, body.center.y, z]);
    const [o, along, deep] = [at(0, 0), at(0.05, 0), at(0, 0.05)];
    if (Math.abs(deep[0] - o[0]) > 0.6 * Math.abs(along[0] - o[0])) return dissolve(fx); // 横から見ると、箱の壁が楽器を隠す
    const seen = reader(before, w, h);
    const { lines, dark, lit, points, flash: shine } = cracksOf(fx); // 箱を足す前に比べる（足すと、箱も「変わった所」になる）
    const mm = pixels(fx, body.center.toArray());

    // ネックが付いていれば、ヘッドまで入る高さにする
    const whole = body.box.clone();
    const neck = fx.part('neck');
    if (neck && seen(...fx.project([0, mix(body.box.max.y, neck.box.max.y, 0.4), neck.center.z]))[3] > 200) whole.union(neck.box);
    const [inW, inH] = [(whole.max.x - whole.min.x) / MM + 56, (whole.max.y - whole.min.y) / MM + 30];
    const centre = whole.getCenter(new THREE.Vector3());
    const wide = (inW + WALL * 2 + 8) * MM; // 隣の箱との、中心どうしの間
    const pair = new THREE.Group();
    pair.rotation.y = side > 0 ? 0 : Math.PI;
    props.add(pair);
    const make = (kind, n) => { // 扉は外側に蝶番を付け、2台の間をふさがない
      const unit = cabinet(kind, inW, inH, n * 2 - 1);
      unit.root.position.x = wide * n;
      pair.add(unit.root);
      return unit;
    };
    const oven = make('oven', 0);
    const cold = make('cold', 1);
    const off = w / 2 / (Math.abs(along[0] - o[0]) / 0.05) * 2.4 + wide; // 画面の外に出るまでの距離

    const frost = frostOf(w, h, mm);
    const [, top] = fx.project([0, whole.max.y, 0]);
    const [, bottom] = fx.project([0, whole.min.y, 0]);
    const puffs = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), size: mix(26, 64, Math.random()), t: Math.random(), drift: Math.random() - 0.5 }));

    const heat = sheet({ width: w, height: h }); // 陽炎で揺らす前の絵
    const heatCtx = heat.getContext('2d');
    const streaks = Array.from({ length: 9 }, (_, i) => ({ x: (i + Math.random()) / 9, wide: mix(9, 24, Math.random()), pace: mix(0.0016, 0.0032, Math.random()), phase: Math.random() * 6 }));
    // 湯気の出る所。楽器の絵がある点だけを選ぶ
    const steam = [];
    for (let i = 0; i < 900 && steam.length < 34; i++) {
      const [x, y] = fx.project([mix(whole.min.x, whole.max.x, Math.random()), mix(whole.min.y, whole.max.y, Math.random()), centre.z]);
      if (seen(x, y)[3] > 200) steam.push({ x, y, from: OVEN.open + 40 + Math.random() * 300, time: mix(520, 820, Math.random()), size: mix(6, 11, Math.random()), sway: Math.random() * 6, rise: mix(120, 230, Math.random()) });
    }

    const sound = noises(fx.audio());
    sound.hiss({ length: 0.8, freq: 4200, q: 0.5, loud: 0.03, at: OVEN.open / 1000, attack: 0.12 });
    for (const t of [OVEN.shut + SWING, OVEN.open, COLD.shut + SWING, COLD.reopen]) sound.hiss({ length: 0.09, freq: 260, q: 1.4, loud: 0.12, at: t / 1000, attack: 0.004 });
    sound.hiss({ length: (OVEN.open - OVEN.shut) / 1000, freq: 170, q: 2, loud: 0.05, at: OVEN.shut / 1000 });
    sound.hiss({ length: 1, freq: 3200, q: 0.5, loud: 0.025, at: COLD.reopen / 1000 });
    SNAPS.forEach(([t], i) => { // パリッ。鋭い音に、細かい割れの音が続く
      const loud = i ? 0.7 : 1;
      sound.hiss({ length: 0.045, freq: 3600, q: 0.5, loud: 0.34 * loud, at: t / 1000, attack: 0.001 });
      sound.hiss({ length: 0.09, freq: 1300, q: 0.9, loud: 0.16 * loud, at: t / 1000, attack: 0.001 });
      for (let n = 0; n < 7; n++) sound.ping({ length: 0.03, freq: mix(2800, 7200, Math.random()), loud: 0.06 * loud, at: (t + Math.random() * 120) / 1000 });
    });

    // ひびが走った所だけの絵を作る
    const [zoneX, zoneY] = [fx.project([side > 0 ? body.box.min.x : body.box.max.x, 0, centre.z])[0], fx.project([0, body.box.max.y, centre.z])[1]];
    const [zoneW, zoneH] = [fx.project([side > 0 ? body.box.max.x : body.box.min.x, 0, centre.z])[0] - zoneX, fx.project([0, body.box.min.y, centre.z])[1] - zoneY];
    const snaps = SNAPS.map(([from, x, y, far]) => ({ from, x: zoneX + zoneW * x, y: zoneY + zoneH * y, far: far * zoneH, ragged: Array.from({ length: 28 }, () => mix(0.72, 1.1, Math.random())) }));
    const piece = sheet({ width: w, height: h });
    const partCtx = piece.getContext('2d');
    const reached = (image, list, t) => {
      partCtx.globalCompositeOperation = 'copy';
      partCtx.fillStyle = 'transparent';
      partCtx.fillRect(0, 0, w, h);
      partCtx.globalCompositeOperation = 'source-over';
      partCtx.fillStyle = '#000';
      for (const snap of list) {
        const k = clamp((t - snap.from) / RUN) ** 0.6;
        if (k <= 0) continue;
        trace(partCtx, snap.ragged.map((n, i) => { const a = i / snap.ragged.length * Math.PI * 2; return [snap.x + Math.cos(a) * snap.far * k * n, snap.y + Math.sin(a) * snap.far * k * n]; }));
        partCtx.fill();
      }
      partCtx.globalCompositeOperation = 'source-in';
      partCtx.drawImage(image, 0, 0);
      return piece;
    };
    /** 霜のかけら。割れた線からはじけて落ちる */
    const shards = points.map(([x, y]) => {
      const { from } = snaps.reduce((a, b) => (Math.hypot(x - a.x, y - a.y) / a.far <= Math.min(1, Math.hypot(x - b.x, y - b.y) / b.far) ? a : b));
      const a = Math.random() * Math.PI * 2;
      const size = mix(1.6, 5, Math.random() ** 2) * mm;
      return { x, y, from: from + Math.random() * 40, vx: Math.cos(a) * mix(0.05, 0.26, Math.random()) * mm, vy: (Math.sin(a) * 0.16 - 0.12) * mm, spin: (Math.random() - 0.5) * 0.03, turn: a, time: mix(320, 620, Math.random()), shape: [0, 2.2, 4.1].map((b) => [Math.cos(b + Math.random()) * size, Math.sin(b + Math.random()) * size]) };
    });
    const drawShards = (t) => {
      for (const p of shards) {
        const age = t - p.from;
        if (age <= 0 || age >= p.time) continue;
        const [x, y, a] = [p.x + p.vx * age, p.y + p.vy * age + 0.0009 * mm * age * age, p.turn + p.spin * age];
        trace(ctx, p.shape.map(([dx, dy]) => [x + dx * Math.cos(a) - dy * Math.sin(a), y + dx * Math.sin(a) + dy * Math.cos(a)]));
        ctx.globalAlpha = 1 - (age / p.time) ** 3;
        ctx.fillStyle = Math.sin(a * 2) > 0.3 ? '#ffffff' : '#c9dfec';
        ctx.fill();
        ctx.strokeStyle = 'rgba(96, 124, 146, 0.55)';
        ctx.lineWidth = Math.max(0.5, mm * 0.3);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };
    /** 割れた衝撃で、画面をわずかに揺らす */
    const screens = [ctx.canvas, ctx.canvas.previousElementSibling];
    const jolt = (t) => {
      const hit = SNAPS.reduce((sum, [from], i) => (t < from ? sum : sum + (i ? 0.6 : 1) * Math.exp(-(t - from) / 38)), 0);
      const at = hit > 0.03 ? `translate(${(hit * 3.2 * Math.cos(t * 0.13)).toFixed(2)}px, ${(hit * 2.4 * Math.sin(t * 0.17)).toFixed(2)}px)` : '';
      for (const { style } of screens) style.transform = at;
    };

    const part = (t, [from, to]) => smooth((t - from) / (to - from));
    const swing = (t, from) => smooth((t - from) / SWING);
    /** 2台を並べたまま動かす */
    const move = (t) => {
      const inside = part(t, PATH.ovenIn) - part(t, PATH.ovenOut) + part(t, PATH.coldIn) - part(t, PATH.coldOut);
      const along = off * (1 - part(t, PATH.come)) - wide / 2 * (1 - part(t, PATH.ovenIn)) - wide * part(t, PATH.next) - off * part(t, PATH.leave);
      pair.position.set(centre.x + side * along, centre.y, centre.z - side * (1 - inside) * AWAY * MM);
      pair.visible = t < PATH.leave[1];
      return inside;
    };
    /** 扉を回す。closed = 閉まり具合 */
    const turn = ({ door, hinge }, closed) => { door.rotation.y = hinge * (1 - closed) * 1.95; return closed; };
    /** 扉の窓。中の色を少し付けて、斜めの照り返しを重ねる */
    const glass = ({ root, door, pane }, tint, shine, front) => {
      pair.updateMatrix();
      root.updateMatrix();
      door.updateMatrix();
      const quad = pane.map((v) => fx.project(v.clone().applyMatrix4(door.matrix).applyMatrix4(root.matrix).applyMatrix4(pair.matrix).toArray()));
      ctx.save();
      trace(ctx, quad);
      ctx.clip();
      if (!front) ctx.globalCompositeOperation = 'destination-over'; // 楽器の後ろの扉
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, w, h);
      const [[ax, ay], , [bx, by]] = quad;
      const g = ctx.createLinearGradient(ax, ay, bx, by);
      for (const [k, a] of [[0.2, 0], [0.3, shine], [0.38, shine * 0.3], [0.42, shine * 0.8], [0.5, 0]]) g.addColorStop(k, `rgba(255, 255, 255, ${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    };
    const wash = (color, alpha, mode = 'source-atop') => { // 楽器の絵の上だけに塗る
      if (alpha <= 0) return;
      ctx.globalCompositeOperation = mode;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    };

    /** 陽炎。絵を細い横の帯に分け、上へ流れる波で左右にずらす。下に残した元の絵が、ずれたすき間を埋める */
    const shimmer = (t, power) => {
      if (power <= 0) return;
      heatCtx.globalCompositeOperation = 'copy';
      heatCtx.drawImage(ctx.canvas, 0, 0);
      const band = Math.max(2, Math.round(h / 260));
      for (let y = 0; y < h; y += band) {
        const at = y / mm;
        const shift = mm * power * (2.1 * Math.sin(at * 0.11 + t * 0.013) + 1.2 * Math.sin(at * 0.27 + t * 0.021 + 1.7));
        ctx.drawImage(heat, 0, y, w, band, shift, y, w, band);
      }
    };
    /** 熱い空気の、ゆらゆら立ちのぼる明るい筋 */
    const plumes = (t, power) => {
      if (power <= 0) return;
      const [left] = fx.project([whole.min.x, centre.y, whole.max.z]);
      const [right] = fx.project([whole.max.x, centre.y, whole.max.z]);
      ctx.lineCap = 'round';
      for (const p of streaks) {
        const x = mix(left, right, p.x * 1.1 - 0.05);
        const g = ctx.createLinearGradient(0, bottom, 0, top);
        for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(255, 214, 160, ${0.2 * power * Math.sin(i / 8 * Math.PI) * Math.max(0, Math.sin(i * 1.5 - t * p.pace * 2 + p.phase))})`);
        ctx.strokeStyle = g;
        for (const thick of [1, 0.6, 0.3]) {
          ctx.lineWidth = p.wide * mm * thick;
          ctx.beginPath();
          for (let i = 0; i <= 24; i++) {
            const y = mix(bottom, top, i / 24);
            ctx.lineTo(x + mm * 7 * Math.sin(i * 0.55 - t * p.pace * 3 + p.phase), y);
          }
          ctx.stroke();
        }
      }
    };
    /** ふちのぼけた丸。湯気はこれを何枚も重ねて描く */
    const softOf = (rgb) => {
      const soft = sheet({ width: 64, height: 64 });
      const pen = soft.getContext('2d');
      const g = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
      for (const [k, a] of [[0, 1], [0.3, 0.7], [0.65, 0.2], [1, 0]]) g.addColorStop(k, `rgba(${rgb}, ${a})`);
      pen.fillStyle = g;
      pen.fillRect(0, 0, 64, 64);
      return soft;
    };
    const [pale, grey] = [softOf('248, 251, 253'), softOf('158, 172, 184')]; // 楽器の上は白、明るい背景の上は灰色
    /** 湯気。1筋ずつ、くねりながら立ちのぼり、上へ行くほど広がって消える */
    const drawSteam = (t) => {
      for (const p of steam) {
        const k = (t - p.from) / p.time;
        if (k <= 0 || k >= 1) continue;
        for (let i = 0; i < 16; i++) {
          const up = k * 1.25 - i * 0.045; // 0 = 出た所、1 = のぼりきった所
          if (up <= 0 || up >= 1) continue;
          const x = p.x + mm * up * 24 * Math.sin(p.sway + up * 6 - t * 0.0016);
          const y = p.y - mm * p.rise * up;
          const [rx, ry] = [mm * p.size * (0.7 + up * 2.2), mm * p.size * (1.3 + up * 2.6)];
          ctx.globalAlpha = 0.17 * Math.sin(Math.PI * k) * (1 - up) ** 0.7 * Math.min(1, up * 8);
          ctx.drawImage(seen(x, y)[3] > 128 ? pale : grey, x - rx, y - ry, rx * 2, ry * 2);
        }
      }
      ctx.globalAlpha = 1;
    };

    return {
      length: LENGTH,
      frame(t) {
        const hot = smooth((t - OVEN.shut - 60) / 380) * (1 - smooth((t - OVEN.open) / 420));
        const icy = smooth((t - COLD.shut - 80) / (FROZEN - COLD.shut - 80)) * (1 - smooth((t - SNAPS[0][0] - 30) / 420)); // 霜は割れるまで残る
        const inside = move(t);
        const shutOven = turn(oven, swing(t, OVEN.shut) - swing(t, OVEN.open) + swing(t, OVEN.close));
        const shutCold = turn(cold, 1 - swing(t, COLD.open) + swing(t, COLD.shut) - swing(t, COLD.reopen));
        for (const { material } of oven.lamps) material.emissiveIntensity = hot * 2.4;

        fx.cover((pen) => {
          if (t > SNAPS[0][0]) pen.drawImage(reached(lines, snaps, t), 0, 0); // ひびの線だけを、変えた後の姿にする
          pen.globalAlpha = clamp((t - (LENGTH - LAST)) / LAST);
          pen.fillStyle = '#000';
          pen.fillRect(0, 0, w, h);
          pen.globalAlpha = 1;
        });
        wash('#ff6a1e', hot * 0.34);
        wash('#cfe9ff', icy * 0.4);
        shimmer(t, hot);
        plumes(t, hot * shutOven);
        if (icy > 0) {
          ctx.globalCompositeOperation = 'source-atop';
          ctx.globalAlpha = icy;
          ctx.drawImage(frost, 0, 0, w, h);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          if (t > SNAPS[0][0]) {
            ctx.globalAlpha = 0.9 * icy;
            ctx.drawImage(reached(dark, snaps, t), 0, 0);
            ctx.globalAlpha = 1;
          }
        }
        const using = inside > 0.4 && (t < PATH.next[0] ? oven : cold); // 楽器が入っている箱。扉が手前に来るのはこれだけ
        for (const [unit, shut, tint, shine] of [[oven, shutOven, `rgba(255, 120, 40, ${(0.05 + hot * 0.13) * shutOven})`, 0.22], [cold, shutCold, `rgba(214, 236, 250, ${0.08 + icy * 0.16})`, 0.3]]) {
          if (shut > 0.05) glass(unit, tint, shine * shut, unit === using);
          if (unit === using) punch(fx, unit.door);
        }

        drawSteam(t);
        for (const snap of snaps) { // 走った瞬間の光
          const flash = t < snap.from ? 0 : 1 - (t - snap.from) / 170;
          if (flash <= 0) continue;
          ctx.globalAlpha = flash * shine;
          ctx.drawImage(reached(lit, [snap], t), 0, 0);
          ctx.globalAlpha = 1;
        }
        drawShards(t);
        jolt(t);

        // 冷気。扉を開けると、足元へ流れ出る
        const cloud = smooth((t - COLD.reopen) / 160) * (1 - smooth((t - COLD.reopen - 280) / 520));
        if (cloud > 0) {
          const age = (t - COLD.reopen) / 700;
          for (const p of puffs) {
            const [x, y] = [mix(0.5, p.x, 0.75) * w + p.drift * age * mm * 90, mix(top, bottom, 0.35 + p.y * 0.6) + age * age * mm * 95 * (0.4 + p.t)];
            const r = p.size * mm * (0.8 + age * 0.5);
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, `rgba(226, 240, 250, ${0.4 * cloud})`);
            g.addColorStop(1, 'rgba(226, 240, 250, 0)');
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
          }
        }
      },
      end() { sound.stop(); for (const { style } of screens) style.transform = ''; },
    };
  },
};
