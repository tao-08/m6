/*
 * 組み立てモードの加工の動き: ウェザーチェック。オーブンで温めてから冷凍庫で冷やし、塗装にひびを入れる。書き方は instrument_effects.js
 *
 * 楽器は動かさず、箱が後ろから来て包む。楽器は fx.cover() の絵のまま箱の中に見え、扉の枠だけを抜いて手前に出す。
 * 温めている間は陽炎で絵を揺らし、出したあとは湯気を立てる（どちらも演出。写真は見ていない）。温めてから冷やす順と、ガラス窓の箱の形は推測（楽器を入れている写真は見つかっていない）。ひびの出方は写真3枚を見て、線ごとに一気に走らせる
 */
import * as THREE from './toon/vendor/three.module.js';
import { sheet } from './instrument_effects.js';
import { MM } from './guitar_rules.js';
import { box, clamp, dissolve, facing, group, mix, noises, pixels, punch, reader, smooth, trace } from './instrument_fx_tools.js';

const LENGTH = 5700;
/** 箱ごとの、来る・閉まる・開く・去る時刻 */
const OVEN = { come: 0, shut: 480, open: 1700, leave: 1960 };
const COLD = { come: 2780, shut: 3240, open: 4320, leave: 4600 };
const [MOVE, SWING] = [420, 260];
const [CRACK, CRACKED] = [3750, 5350]; // ひびが走り始めてから、出そろうまで
const LAST = 260;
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

/** 前の開いた箱と、右側に蝶番のある扉。w・h = 中の広さ（mm） */
function cabinet(kind, w, h) {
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
    box([bar, tall, 20], shell, [-bar / 2, 0, 10]), box([bar, tall, 20], shell, [-full + bar / 2, 0, 10]),
    box([full - bar * 2, bar, 20], shell, [-full / 2, tall / 2 - bar / 2, 10]), box([full - bar * 2, bar, 20], shell, [-full / 2, -tall / 2 + bar / 2, 10]),
    box([9, Math.min(200, h * 0.5), 9], { color: '#5b6066', roughness: 0.3, metalness: 0.8 }, [-full + bar * 0.5, 0, 38]),
    ...[-1, 1].map((n) => box([9, 9, 22], { color: '#5b6066', roughness: 0.3, metalness: 0.8 }, [-full + bar * 0.5, n * Math.min(90, h * 0.22), 28])),
  );
  door.position.set(full / 2 * MM, 0, FRONT * MM);
  root.add(door);
  const pane = [[-bar, -1], [-bar, 1], [-full + bar, 1], [-full + bar, -1]].map(([x, n]) => new THREE.Vector3(x * MM, n * (tall / 2 - bar) * MM, 10 * MM));
  return { root, door, lamps, pane };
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
    const mm = pixels(fx, body.center.toArray());

    // ネックが付いていれば、ヘッドまで入る高さにする
    const whole = body.box.clone();
    const neck = fx.part('neck');
    if (neck && seen(...fx.project([0, mix(body.box.max.y, neck.box.max.y, 0.4), neck.center.z]))[3] > 200) whole.union(neck.box);
    const [inW, inH] = [(whole.max.x - whole.min.x) / MM + 56, (whole.max.y - whole.min.y) / MM + 30];
    const centre = whole.getCenter(new THREE.Vector3());
    const make = (kind, times) => {
      const unit = cabinet(kind, inW, inH);
      unit.root.rotation.y = side > 0 ? 0 : Math.PI;
      unit.root.visible = false;
      props.add(unit.root);
      return { ...unit, times };
    };
    const oven = make('oven', OVEN);
    const cold = make('cold', COLD);

    const lines = sheet({ width: w, height: h }); // ひびの線。細くて差が薄いので、重ねてはっきりさせる
    for (let i = 0; i < 2; i++) lines.getContext('2d').drawImage(fx.changed().mask, 0, 0, w, h);
    const frost = frostOf(w, h, mm);
    const opened = sheet({ width: w, height: h });
    const openedCtx = opened.getContext('2d');
    const rows = Math.max(14, Math.round((whole.max.y - whole.min.y) / MM / 11)); // ひびの間隔（約1cm）の帯ごとに走らせる
    const [, top] = fx.project([0, whole.max.y, 0]);
    const [, bottom] = fx.project([0, whole.min.y, 0]);
    const tall = (bottom - top) * 1.1 / rows;
    const runs = Array.from({ length: rows }, (_, i) => ({
      y: top - (bottom - top) * 0.05 + tall * i, x: mix(0.25, 0.75, Math.random()) * w, from: mix(CRACK, CRACKED - 330, Math.random() ** 0.8), time: mix(90, 330, Math.random()),
    }));
    const puffs = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), size: mix(26, 64, Math.random()), t: Math.random(), drift: Math.random() - 0.5 }));

    const heat = sheet({ width: w, height: h }); // 陽炎で揺らす前の絵
    const heatCtx = heat.getContext('2d');
    const streaks = Array.from({ length: 9 }, (_, i) => ({ x: (i + Math.random()) / 9, wide: mix(9, 24, Math.random()), pace: mix(0.0016, 0.0032, Math.random()), phase: Math.random() * 6 }));
    // 湯気の出る所。楽器の絵がある点だけを選ぶ
    const steam = [];
    for (let i = 0; i < 900 && steam.length < 34; i++) {
      const [x, y] = fx.project([mix(whole.min.x, whole.max.x, Math.random()), mix(whole.min.y, whole.max.y, Math.random()), centre.z]);
      if (seen(x, y)[3] > 200) steam.push({ x, y, from: OVEN.open + 40 + Math.random() * 620, time: mix(950, 1500, Math.random()), size: mix(6, 11, Math.random()), sway: Math.random() * 6, rise: mix(120, 230, Math.random()) });
    }

    const sound = noises(fx.audio());
    sound.hiss({ length: 1.1, freq: 4200, q: 0.5, loud: 0.03, at: OVEN.open / 1000, attack: 0.12 });
    for (const { shut, open } of [OVEN, COLD]) for (const t of [shut + SWING, open]) sound.hiss({ length: 0.09, freq: 260, q: 1.4, loud: 0.12, at: t / 1000, attack: 0.004 });
    sound.hiss({ length: (OVEN.open - OVEN.shut) / 1000, freq: 170, q: 2, loud: 0.05, at: OVEN.shut / 1000 });
    sound.hiss({ length: 1, freq: 3200, q: 0.5, loud: 0.025, at: COLD.open / 1000 });
    for (const { from } of runs) for (let n = 0; n < 2; n++) sound.ping({ length: 0.035, freq: mix(2600, 5200, Math.random()), loud: 0.035, at: (from + n * 60 * Math.random()) / 1000 });

    /** 箱の動き。後ろの遠くから来て、扉を閉め、開けて戻る。返り値 = 扉の閉まり具合 */
    const move = ({ root, door, times: { come, shut, open, leave } }, t) => {
      root.visible = t >= come && t < leave + MOVE;
      if (!root.visible) return 0;
      const near = smooth((t - come) / MOVE) * (1 - smooth((t - leave) / MOVE));
      const closed = smooth((t - shut) / SWING) * (1 - smooth((t - open) / SWING));
      root.position.set(centre.x, centre.y, centre.z - side * (1 - near) * 2.4);
      root.scale.setScalar(mix(0.25, 1, near)); // 遠くにあるうちは、楽器の後ろに隠れる
      door.rotation.y = (1 - closed) * 1.95;
      return closed;
    };
    /** 扉の窓。中の色を少し付けて、斜めの照り返しを重ねる */
    const glass = ({ root, door, pane }, tint, shine) => {
      root.updateMatrix();
      door.updateMatrix();
      const quad = pane.map((v) => fx.project(v.clone().applyMatrix4(door.matrix).applyMatrix4(root.matrix).toArray()));
      ctx.save();
      trace(ctx, quad);
      ctx.clip();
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
        const hot = smooth((t - OVEN.shut - 150) / 650) * (1 - smooth((t - OVEN.open) / 700));
        const icy = smooth((t - COLD.shut - 100) / 800) * (1 - smooth((t - COLD.leave - 150) / 850));
        const shutOven = move(oven, t);
        const shutCold = move(cold, t);
        oven.lamps[0].parent.traverse((o) => { if (oven.lamps.includes(o)) o.material.emissiveIntensity = hot * 2.4; });

        for (const r of runs) {
          const k = (t - r.from) / r.time;
          if (k <= 0) continue;
          const reach = w * 0.8 * Math.min(1, k);
          openedCtx.fillRect(r.x - reach, r.y - 1, reach * 2, tall + 2);
        }
        openedCtx.globalCompositeOperation = 'destination-in'; // ひびの線だけを開ける
        openedCtx.drawImage(lines, 0, 0);
        openedCtx.globalCompositeOperation = 'source-over';
        fx.cover((pen) => {
          pen.drawImage(opened, 0, 0);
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
        }
        if (oven.root.visible) { if (shutOven > 0.05) glass(oven, `rgba(255, 120, 40, ${(0.05 + hot * 0.13) * shutOven})`, 0.22 * shutOven); punch(fx, oven.door); }
        if (cold.root.visible) { if (shutCold > 0.05) glass(cold, `rgba(214, 236, 250, ${0.08 + icy * 0.16})`, 0.3 * shutCold); punch(fx, cold.door); }

        drawSteam(t);

        // 冷気。扉を開けると、足元へ流れ出る
        const cloud = smooth((t - COLD.open) / 200) * (1 - smooth((t - COLD.leave - 100) / 900));
        if (cloud > 0) {
          const age = (t - COLD.open) / 1000;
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
      end() { sound.stop(); },
    };
  },
};
