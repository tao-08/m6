/*
 * 組み立てモードの加工の動き: ラメ。クリアをスプレーで吹いてぬらし、乾く前に容器を振って粒を散らし、上からもう一度クリアを吹いて閉じ込める。書き方は instrument_effects.js
 *
 * スプレーで吹く様子は写真1枚、ラメの容器の形は写真3枚から。ぬれているうちに粒を振りかけるのは文章で確認。容器を振る様子の写真は無く、穴の開いたふたと振り方は推測
 */
import * as THREE from './toon/vendor/three.module.js';
import { sheet } from './instrument_effects.js';
import { MM } from './guitar_rules.js';
import { clamp, dissolve, facing, group, mix, noises, pixels, punch, reader, rod, smooth } from './instrument_fx_tools.js';

const SPRAY = 950; // クリアを吹き終わるまで
const SHAKE = 1180; // 振り始め
const SHOOK = 3050; // 振り終わり
const [COAT, COATED] = [3180, 3780]; // 粒を閉じ込めるクリアを吹く
const LENGTH = 4050;
const BEAT = 118; // 1振り
const GRAINS = 2300;
const LANES = 5; // 容器が左右に往復する回数

const can = () => group(
  rod(-190, -6, 32, 32, { color: '#e9eaec', roughness: 0.3, metalness: 0.2 }), rod(-150, -50, 32.5, 32.5, { color: '#7a4fb0', roughness: 0.4 }),
  rod(-6, 6, 32, 13, { color: '#c9ccd0', roughness: 0.28, metalness: 0.9 }), rod(6, 20, 8, 7, { color: '#f6f6f6', roughness: 0.5 }),
);
/** ふたが +y。中の粒は絵を貼る */
function jar(map) {
  const cap = { color: '#9da2a8', roughness: 0.34, metalness: 0.85 };
  const holes = [[0, 0], ...Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3) * 15, Math.sin(i * Math.PI / 3) * 15])];
  return group(
    rod(-62, -12, 27, 27, { map, roughness: 0.35, metalness: 0.5 }), rod(-64, 0, 30, 30, { color: '#ffffff', transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }),
    rod(0, 16, 32, 32, cap), ...holes.map(([x, z]) => { const hole = rod(16, 16.6, 3, 3, { color: '#17181b', roughness: 0.9 }); hole.position.set(x * MM, 0, z * MM); return hole; }),
  );
}
/** 容器の中の粒の絵 */
function grainsMap(tint) {
  const canvas = sheet({ width: 128, height: 64 });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = tint(0.1);
  ctx.fillRect(0, 0, 128, 64);
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = tint(Math.random());
    ctx.fillRect(Math.random() * 128, Math.random() * 64, 1.5, 1.5);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

export default {
  id: 'glitter',
  play(fx) {
    const { over: ctx, before, w, h, props } = fx;
    const body = fx.part('body');
    if (!body) return dissolve(fx);
    const side = facing(fx);
    const { min, max } = body.box;
    const face = side > 0 ? max.z : min.z;
    const mm = pixels(fx, [0, body.center.y, face]);
    const colorAt = reader(before, w, h);

    // 粒の色は、塗装の色を明るくしたもの
    const tones = [];
    for (let i = 0; i < 400 && tones.length < 30; i++) {
      const [r, g, b, a] = colorAt(...fx.project([mix(min.x, max.x, Math.random()), mix(min.y, max.y, Math.random()), face]));
      if (a > 240) tones.push([r, g, b]);
    }
    if (!tones.length) return dissolve(fx);
    const base = [0, 1, 2].map((i) => tones.map((c) => c[i]).sort((a, b) => a - b)[tones.length >> 1]);
    const tint = (k) => `rgb(${base.map((v) => Math.round(mix(v * 0.75 + 20, 255, k ** 1.6))).join(', ')})`;

    const map = grainsMap(tint);
    const [spray, shaker] = [group(can()), group(jar(map))];
    props.add(spray, shaker);

    // 容器の通り道。上から下へ、左右に往復しながら
    const pathAt = (k) => {
      const lane = k * LANES;
      const swing = 1 - Math.abs((lane % 2) - 1) * 2; // -1〜1
      return [mix(min.x, max.x, 0.5 + swing * 0.4), mix(max.y, min.y, mix(0.06, 0.94, k))];
    };
    const at = new THREE.Vector3();
    const shakeAt = (t) => {
      const k = clamp((t - SHAKE) / (SHOOK - SHAKE));
      const [x, y] = pathAt(k);
      const jolt = Math.sin((t - SHAKE) / BEAT * Math.PI * 2) * 13 * MM;
      return at.set(x + 14 * MM + jolt * 0.35, y + 34 * MM + jolt, face + side * (92 * MM + jolt * 0.6));
    };

    const grains = Array.from({ length: GRAINS }, (_, i) => {
      // 1振りごとに、まとまって出る
      const beat = (Math.floor(i / GRAINS * (SHOOK - SHAKE) / BEAT) + 0.5) * BEAT;
      const from = SHAKE + beat + (Math.random() - 0.5) * BEAT * 0.7;
      const [cx, cy] = pathAt(clamp((from - SHAKE) / (SHOOK - SHAKE)));
      const [far, turn] = [52 * MM * Math.random() ** 0.6, Math.random() * Math.PI * 2];
      const mouth = shakeAt(from).clone().add(new THREE.Vector3(0, -14 * MM, -side * 10 * MM));
      return {
        from, time: mix(130, 300, Math.random()), size: mix(0.7, 1.7, Math.random()) * mm, color: tint(Math.random()), blink: Math.random() * 6,
        start: fx.project(mouth.toArray()), stop: fx.project([cx + Math.cos(turn) * far, cy + Math.sin(turn) * far - 8 * MM, face]), miss: Math.random() < 0.22,
        dots: Array.from({ length: 16 }, () => [(Math.random() - 0.5) * 17 * mm, (Math.random() - 0.5) * 17 * mm, mix(0.8, 3, Math.random()) * mm]),
      };
    });

    const stuck = sheet({ width: w, height: h }); // 粒が付いた所
    const stuckCtx = stuck.getContext('2d');
    const wet = sheet({ width: w, height: h });
    const wetCtx = wet.getContext('2d');
    const sound = noises(fx.audio());
    for (const [from, to] of [[0, SPRAY], [COAT, COATED]]) sound.hiss({ length: (to - from) / 1000, freq: 5200, q: 0.5, loud: 0.05, at: from / 1000 });
    for (let t = SHAKE; t < SHOOK; t += BEAT) sound.hiss({ length: 0.07, freq: mix(6200, 7800, Math.random()), q: 1.6, loud: 0.05, at: t / 1000, attack: 0.012 });

    const [lowX, lowY] = [max.x + 0.16, min.y - 0.1];
    return {
      length: LENGTH,
      frame(t) {
        /* クリアを吹く */
        const second = t > SHOOK;
        const [from, to] = second ? [COAT, COATED] : [0, SPRAY];
        const k = clamp((t - from) / (to - from));
        const blowing = t >= from && t < to;
        const aimX = mix(min.x, max.x, 0.5 + Math.sin(k * Math.PI * 5 - Math.PI / 2) * 0.5);
        const aimY = mix(max.y, min.y, k);
        const [px, py] = fx.project([aimX, aimY, face]);
        if (blowing) {
          const r = 62 * mm;
          const g = wetCtx.createRadialGradient(px, py, 0, px, py, r);
          g.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
          g.addColorStop(1, 'rgba(255, 255, 255, 0)');
          wetCtx.fillStyle = g;
          wetCtx.fillRect(px - r, py - r, r * 2, r * 2);
        }
        const gone = Math.max(smooth((t - to) / 220), second ? 1 - smooth((t - SHOOK) / (COAT - SHOOK)) : 0);
        spray.visible = gone < 1;
        spray.position.set(aimX + 0.075 + gone * 0.3, aimY - 0.012 - gone * 0.3, face + side * 0.12);

        /* 容器を振る */
        const here = smooth((t - SPRAY - 40) / (SHAKE - SPRAY - 40));
        const bye = smooth((t - SHOOK) / 260);
        shaker.visible = here > 0 && bye < 1;
        shaker.position.copy(shakeAt(t)).lerp(new THREE.Vector3(lowX, lowY, face + side * 0.2), Math.max(1 - here, bye));
        shaker.rotation.set(side * -2.45, 0, 0.3 + Math.sin((t - SHAKE) / BEAT * Math.PI * 2) * 0.1);

        for (const p of grains) {
          if (p.done || t < p.from + p.time) continue;
          p.done = true;
          if (p.miss) continue;
          for (const [dx, dy, r] of p.dots) stuckCtx.fillRect(p.stop[0] + dx - r / 2, p.stop[1] + dy - r / 2, r, r);
        }
        fx.cover((pen) => {
          pen.drawImage(stuck, 0, 0);
          pen.globalAlpha = clamp((t - COATED) / (LENGTH - COATED));
          pen.fillStyle = '#000';
          pen.fillRect(0, 0, w, h);
          pen.globalAlpha = 1;
        });
        ctx.globalCompositeOperation = 'source-atop';
        ctx.globalAlpha = 0.85 * (1 - smooth((t - COATED) / (LENGTH - COATED)));
        ctx.drawImage(wet, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        if (spray.visible) punch(fx, spray);
        if (shaker.visible) punch(fx, shaker);

        if (blowing) { // 霧
          const [nx, ny] = fx.project([spray.position.x, spray.position.y + 14 * MM, spray.position.z]);
          for (let i = 0; i < 9; i++) {
            const q = (i + 1) / 9;
            const [x, y, r] = [mix(nx, px, q), mix(ny, py, q), mm * mix(5, 48, q)];
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, `rgba(226, 236, 244, ${mix(0.55, 0.22, q)})`);
            g.addColorStop(1, 'rgba(226, 236, 244, 0)');
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
          }
        }
        for (const p of grains) {
          const age = t - p.from;
          if (age < 0) continue;
          const q = age / p.time;
          let [x, y] = [mix(p.start[0], p.stop[0], Math.min(1, q)), mix(p.start[1], p.stop[1], Math.min(1, q) ** 1.3)];
          if (q > 1) {
            if (!p.miss) { // 付いた瞬間に光る
              if (age - p.time > 160) continue;
            } else { // 付かずに落ちる
              const fall = age - p.time;
              y += mm * (0.05 * fall + 0.00095 * fall * fall / 2);
              if (y > h) continue;
            }
          }
          const lit = 0.55 + 0.45 * Math.sin(p.blink + age / 28);
          const r = p.size * (0.7 + lit * 0.8);
          ctx.globalAlpha = 0.45 + 0.55 * lit;
          ctx.fillStyle = lit > 0.9 ? '#fff' : p.color;
          ctx.fillRect(x - r / 2, y - r / 2, r, r);
        }
        ctx.globalAlpha = 1;
      },
      end() { sound.stop(); map.dispose(); },
    };
  },
};
