/*
 * 組み立てモードの加工の動き: エイジド加工。何種類かの刃物で塗装を剥ぎ取る。書き方は instrument_effects.js
 *
 * はげる所（変える前と後で色が大きく違う所）を探し、広さに合う刃物を当てて順にこする。
 *   ピック = 点のような欠け、カッター = 細い傷、のみ = 縁、スクレーパー = 広い所
 * 刃物の形は写真から（歯科用のピック1枚、カッター3枚、のみ1枚、スクレーパー3枚）。寸法と使う順は推測
 */
import * as THREE from './toon/vendor/three.module.js';
import { sheet } from './instrument_effects.js';
import { MM } from './guitar_rules.js';
import { STEEL, box, clamp, dissolve, facing, group, mix, noises, pick, pixels, plate, punch, reader, rod, smooth, trace } from './instrument_fx_tools.js';

const HAFT = { color: '#4a2418', roughness: 0.35, metalness: 0 };
const GRIP = { color: '#1c2238', roughness: 0.6, metalness: 0 };
const CAST = { color: '#7d8a80', roughness: 0.45, metalness: 0.6 };

/** 刃先が原点、柄が +y、刃の幅が x */
const MODELS = {
  pick: () => {
    const hook = rod(0, 13, 0.3, 1.1, STEEL);
    const shaft = group(rod(0, 55, 1.1, 3.4, STEEL), rod(55, 64, 5.2, 5.2, { color: '#d9d9d6', roughness: 0.5 }), rod(64, 150, 5.6, 5.0, GRIP));
    shaft.position.y = 12.6 * MM;
    shaft.rotation.x = 0.75; // 先だけが曲がっている
    return group(hook, shaft);
  },
  cutter: () => group(
    plate([[-9, 0], [9, 7], [9, 34], [-9, 34]], 0.7, STEEL),
    plate([[-11, 24], [11, 24], [15, 40], [15, 165], [8, 176], [-8, 176], [-13, 165], [-13, 40]], 15, CAST),
    box([7, 14, 3], { color: '#3b3f42', roughness: 0.5, metalness: 0.4 }, [0, 66, 8.5]),
  ),
  chisel: () => group(
    plate([[-10, 0], [10, 0], [10, 95], [-10, 95]], 3.5, STEEL),
    rod(90, 120, 6, 4.5, STEEL),
    rod(118, 130, 9, 10.5, { color: '#b9a06a', roughness: 0.35, metalness: 0.85 }),
    rod(130, 205, 10.5, 14, HAFT), rod(205, 222, 14, 11, HAFT),
  ),
  scraper: () => group(plate([[-56, 0], [56, 0], [56, 62], [-56, 62]], 0.9, { color: '#aeb2b6', roughness: 0.34, metalness: 0.85 })),
};
/** reach = こする長さ、wide = 刃の幅（mm）、lean = 面から柄までの角度、time = 1回のミリ秒、freq = こする音の高さ */
const TOOLS = {
  pick: { reach: 9, wide: 13, lean: 2.0, time: 230, freq: 5200 },
  cutter: { reach: 42, wide: 18, lean: 2.45, time: 300, freq: 4200 },
  chisel: { reach: 46, wide: 21, lean: 2.6, time: 340, freq: 2300 },
  scraper: { reach: 74, wide: 104, lean: 0.95, time: 480, freq: 1500 },
};
/** 加工の番号（gtAge・baAge）ごとの、使う順と回数 */
const PLANS = {
  2: [['pick', 4], ['cutter', 6]],
  3: [['pick', 2], ['cutter', 3], ['chisel', 5], ['scraper', 3]],
  4: [['pick', 2], ['cutter', 2], ['chisel', 4], ['scraper', 6]],
};
const SWAP = 170; // 持ち替え
const LAST = 260; // 残りを見せきるまで
const STEP = 5 * MM; // はげる所を調べる間隔

/** 胴の上で、色が大きく変わる点 [{ x, y, px, py }] */
function wornPoints(fx, side, body) {
  const alpha = reader(fx.changed().mask, fx.w, fx.h);
  const { min, max } = body.box;
  const z = side > 0 ? max.z : min.z;
  const list = [];
  for (let x = min.x; x <= max.x; x += STEP) {
    for (let y = min.y; y <= max.y; y += STEP) {
      const [px, py] = fx.project([x, y, z]);
      if (alpha(px, py)[3] > 150) list.push({ x, y, px, py });
    }
  }
  return list;
}

/** はげる点をいちばん多く通る当て方を、順に選ぶ */
function strokesFor(points, plan) {
  const left = new Set(points);
  const strokes = [];
  // 広い所を先に割り当てて、残りの細かい所を小さい刃物に回す。見せる順は plan のまま
  for (const [name, count] of plan.toReversed()) {
    const { reach, wide } = TOOLS[name];
    const [long, half] = [reach * MM, wide * MM / 2];
    const own = [];
    for (let n = 0; n < count && left.size; n++) {
      let best = null;
      const pool = [...left];
      for (let tries = 0; tries < 26; tries++) {
        const at = pick(pool);
        for (let a = 0; a < 6; a++) {
          const angle = (a / 6 + Math.random() / 6) * Math.PI * 2;
          const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
          const hit = pool.filter((p) => {
            const [dx, dy] = [p.x - at.x, p.y - at.y];
            const along = dx * ux + dy * uy;
            return along > -0.004 && along < long && Math.abs(dy * ux - dx * uy) < half;
          });
          if (!best || hit.length > best.hit.length) best = { at, ux, uy, hit };
        }
      }
      for (const p of best.hit) left.delete(p);
      own.push({ ...best, name });
    }
    strokes.unshift(...own.sort((a, b) => b.at.y - a.at.y));
  }
  return strokes;
}

export default {
  id: 'aged',
  play(fx) {
    const { over: ctx, before, w, h, props } = fx;
    const plan = PLANS[fx.to[`${fx.pre}Age`]];
    const body = fx.part('body');
    const side = facing(fx);
    const points = body && plan ? wornPoints(fx, side, body) : [];
    if (points.length < 6) return dissolve(fx);

    const colorAt = reader(before, w, h);
    const { mask } = fx.changed();
    const opened = sheet({ width: w, height: h }); // 刃が通った所
    const openedCtx = opened.getContext('2d');
    const shown = sheet({ width: w, height: h });
    const shownCtx = shown.getContext('2d');
    const mm = pixels(fx, [0, body.center.y, side > 0 ? body.box.max.z : body.box.min.z]);
    const sound = noises(fx.audio());

    // 胴の面の高さ。くぼんだ所でも刃が浮かないように、当てる所ごとに測る
    const solid = new THREE.Mesh(body.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const ray = new THREE.Raycaster();
    const edge = side > 0 ? body.box.max.z : body.box.min.z;
    const heightAt = (x, y) => {
      ray.set(new THREE.Vector3(x, y, side), new THREE.Vector3(0, 0, -side));
      return ray.intersectObject(solid)[0]?.point.z ?? edge;
    };

    let clock = 60;
    let last = null;
    const strokes = strokesFor(points, plan).map((s) => {
      const tool = TOOLS[s.name];
      if (last !== s.name) clock += SWAP;
      const from = clock;
      clock += tool.time;
      const fresh = last !== s.name;
      last = s.name;
      const end = { x: s.at.x + s.ux * tool.reach * MM, y: s.at.y + s.uy * tool.reach * MM };
      return { ...s, tool, from, fresh, end, z0: heightAt(s.at.x, s.at.y), z1: heightAt(end.x, end.y) };
    });
    solid.material.dispose();

    const models = Object.fromEntries(plan.map(([name]) => {
      const inner = MODELS[name]();
      inner.rotation.x = TOOLS[name].lean;
      const holder = group(inner);
      holder.visible = false;
      props.add(holder);
      return [name, holder];
    }));
    const away = new THREE.Vector3(body.box.max.x + 0.1, body.box.min.y - 0.05, side * 0.3); // 持ち替えるときに置く所
    const axis = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    /** 刃を (x, y) に、進む向き (ux, uy) で当てる。lift = 面から浮かせる高さ */
    const place = (holder, s, k, lift) => {
      const up = new THREE.Vector3(0, 0, side);
      const ahead = new THREE.Vector3(s.ux, s.uy, 0);
      axis.makeBasis(new THREE.Vector3().crossVectors(ahead, up), ahead, up);
      holder.quaternion.setFromRotationMatrix(axis);
      holder.position.set(mix(s.at.x, s.end.x, k), mix(s.at.y, s.end.y, k), mix(s.z0, s.z1, k) + side * (0.4 * MM + lift));
    };

    const chips = [];
    const chipFrom = (p, s, t) => {
      const [r, g, b, a] = colorAt(p.px, p.py);
      if (a < 200 || chips.length > 260) return;
      const [ox, oy] = fx.project([p.x, p.y, 0]);
      const [ex, ey] = fx.project([p.x + s.ux * 0.02, p.y + s.uy * 0.02, 0]);
      const len = Math.hypot(ex - ox, ey - oy) || 1;
      const fine = s.name === 'pick' || s.name === 'cutter';
      const size = mm * (fine ? mix(0.8, 2.4, Math.random()) : mix(1.2, 5.5, Math.random() ** 2));
      const push = mm * mix(0.05, 0.26, Math.random());
      const sides = 4 + Math.floor(Math.random() * 3);
      chips.push({
        t, x: p.px, y: p.py, vx: (ex - ox) / len * push + (Math.random() - 0.5) * mm * 0.09, vy: (ey - oy) / len * push - mm * mix(0.02, 0.2, Math.random()),
        spin: (Math.random() - 0.5) * 0.02, flip: mix(0.006, 0.02, Math.random()), phase: Math.random() * 6,
        shape: Array.from({ length: sides }, (_, i) => { const at = (i + Math.random() * 0.7) / sides * Math.PI * 2; const far = size * mix(0.45, 1, Math.random()); return [Math.cos(at) * far * 1.4, Math.sin(at) * far * 0.8]; }),
        front: `rgb(${r}, ${g}, ${b})`, back: `rgb(${mix(r, 214, 0.55)}, ${mix(g, 200, 0.55)}, ${mix(b, 176, 0.55)})`,
      });
    };
    const drawChips = (t) => {
      const fall = mm * 0.00095;
      for (const c of chips) {
        const age = t - c.t;
        const y = c.y + c.vy * age + fall * age * age / 2;
        if (age < 0 || y > h + 20) continue;
        const face = Math.cos(c.phase + age * c.flip);
        ctx.save();
        ctx.translate(c.x + c.vx * age, y);
        ctx.rotate(c.phase + c.spin * age);
        ctx.scale(1, Math.max(0.12, Math.abs(face)));
        ctx.fillStyle = face > 0 ? c.front : c.back;
        trace(ctx, c.shape);
        ctx.fill();
        ctx.restore();
      }
    };

    /** 刃が (along, across) にあるときの、画面の点。along = こする向きの割合、across = 刃の幅の -1〜1 */
    const spotAt = (s, along, across) => {
      const half = s.tool.wide * MM / 2 * across;
      return fx.project([mix(s.at.x, s.end.x, along) - s.uy * half, mix(s.at.y, s.end.y, along) + s.ux * half, mix(s.z0, s.z1, along)]);
    };
    const sweep = (s, from, to, t) => {
      // 刃の幅を細い筋に分け、筋ごとに始まりと終わりをずらして、四角い跡にしない
      s.teeth ||= Array.from({ length: 9 }, () => [Math.random() * 0.22, mix(0.72, 1, Math.random())]);
      s.teeth.forEach(([start, stop], i) => {
        const [a, b] = [Math.max(start, from - 0.06), Math.min(stop, to)];
        if (b <= a) return;
        const [left, right] = [i / 4.5 - 1.02, (i + 1) / 4.5 - 0.98];
        trace(openedCtx, [spotAt(s, a, left), spotAt(s, a, right), spotAt(s, b, right), spotAt(s, b, left)]);
        openedCtx.fill();
      });
      for (const p of s.hit) {
        const along = ((p.x - s.at.x) * s.ux + (p.y - s.at.y) * s.uy) / (s.tool.reach * MM);
        if (p.gone || along > to) continue;
        p.gone = true;
        if (Math.random() < 0.75) chipFrom(p, s, t);
      }
    };

    const total = clock + LAST;
    return {
      length: total,
      frame(t) {
        for (const holder of Object.values(models)) holder.visible = false;
        let now = null;
        for (const s of strokes) {
          const k = clamp((t - s.from) / s.tool.time);
          // 1回の内訳: 近づく 25%、こする 55%、離れる 20%
          const rub = smooth((k - 0.25) / 0.55);
          if (rub > (s.done || 0)) {
            if (!s.done) sound.hiss({ length: s.tool.time * 0.6 / 1000, freq: s.tool.freq * mix(0.85, 1.15, Math.random()), q: 1.1, loud: s.name === 'scraper' ? 0.09 : 0.055 });
            sweep(s, s.done || 0, rub, t);
            s.done = rub;
          }
          if (!now && t < s.from + s.tool.time) now = { s, k, rub };
        }
        const fade = clamp((t - (total - LAST)) / LAST);
        // 刃が通った所のうち、はげる所だけを開ける
        shownCtx.globalCompositeOperation = 'copy';
        shownCtx.drawImage(opened, 0, 0);
        shownCtx.globalCompositeOperation = 'destination-in';
        shownCtx.drawImage(mask, 0, 0, w, h);
        fx.cover((pen) => {
          pen.drawImage(shown, 0, 0);
          pen.globalAlpha = fade;
          pen.fillStyle = '#000';
          pen.fillRect(0, 0, w, h);
          pen.globalAlpha = 1;
        });
        if (now) {
          const { s, k, rub } = now;
          const holder = models[s.name];
          holder.visible = true;
          const lift = 26 * MM * (1 - smooth(k / 0.25)) + 26 * MM * smooth((k - 0.8) / 0.2);
          place(holder, s, rub, lift);
          if (s.name === 'pick') holder.rotateY(Math.sin(k * 40) * 0.12); // こじる
          if (k <= 0) { // 前の所から、または持ち替えて運ぶ
            const prev = strokes[strokes.indexOf(s) - 1];
            const near = clamp((t - (s.from - SWAP)) / SWAP);
            if (s.fresh) holder.position.lerpVectors(away, holder.position.clone(), smooth(near));
            else if (prev) turn.copy(holder.quaternion);
          }
          const [sx, sy] = fx.project([holder.position.x, holder.position.y, mix(s.z0, s.z1, rub)]);
          const r = mm * (s.name === 'scraper' ? 46 : 16);
          const shade = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
          shade.addColorStop(0, 'rgba(0, 0, 0, 0.3)');
          shade.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillStyle = shade;
          ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
          ctx.globalCompositeOperation = 'source-over';
          punch(fx, holder);
        }
        drawChips(t);
      },
      end() { sound.stop(); },
    };
  },
};
