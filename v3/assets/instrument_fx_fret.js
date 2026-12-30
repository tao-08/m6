/*
 * 組み立てモードの加工の動き: フレットを打ち、すり合わせる。書き方は instrument_effects.js
 * 手順は写真から（tundraman.com の製作記録と StewMac の解説）: 指板より強く曲げた長めの線を溝に載せる → 両端、中央の順に打つ →
 * 指板にテープを貼る → 頭に青いペンで印 → 平らな台に貼った紙やすりで、印が消えるまで高さをそろえる → テープを剥がす
 */
import * as THREE from './toon/vendor/three.module.js';
import { WHOLE, board, camera, cord, cues, during, fretHammer, lerp, paint, sander, smooth, sounds, steel } from './instrument_fx_bench.js';

const SLOW = [560, 420]; // はじめの2本は、3回打つのを見せる
const QUICK = 105;
const TAPE = 420;
const INK = 380;
const LEVEL = 1300;
const OVER = 3.5; // 指板の端から出る長さ（mm）
const BOW = 2.6; // 打つ前の線の、中央の浮き（mm）

export default {
  id: 'fret',
  holds: ['fret'],
  play(fx) {
    const { MM } = fx;
    const desk = board(fx);
    if (!desk) return null;
    const { rig, surface, tall } = desk;
    const frets = desk.frets.toReversed(); // ナットの側から
    const slots = desk.slots().toReversed();
    for (const { piece } of frets) piece.mesh.visible = false;
    const starts = [];
    let clock = 80;
    frets.forEach((_, i) => { starts.push(clock); clock += SLOW[i] ?? QUICK; });
    const hitEnd = clock;
    const [taped, inked] = [hitEnd + 80 + TAPE, hitEnd + 80 + TAPE + INK];
    const levelled = inked + 160 + LEVEL;
    const bared = levelled + 120 + TAPE;
    const length = bared + 420;

    const wires = [0, 1].map(() => cord(rig, steel(), 17, 8));
    const hammer = fretHammer(rig);
    const points = Array.from({ length: 17 }, () => new THREE.Vector3());
    /** 曲げた線。left・mid・right = その所が沈んだ割合 */
    const bend = (wire, { y, half }, [left, mid, right], high, over) => {
      points.forEach((v, i) => {
        const q = i / 16 * 2 - 1;
        const x = q * (half + over * MM);
        const down = q < 0 ? lerp(mid, left, q * q) : lerp(mid, right, q * q);
        v.set(x, y, surface(x) + tall * 0.35 + (BOW * (1 - q * q) * (1 - mid) + 1.1 * (1 - down) + high) * MM);
      });
      wire.draw(points, 1.3 * MM);
    };

    // テープ・青い印
    const sheet = paint('#ddd6c4', 0.9, 0, { transparent: true, opacity: 0.86, depthWrite: false });
    const edges = [...frets.map((f) => f.y), -16 * MM];
    const tapes = frets.map(({ y, half }, i) => {
      const low = edges[i + 1];
      const tape = desk.strip((y + low) / 2, half * 1.01, Math.max(0.001, y - low - 3.4 * MM), 0.32 * MM, sheet);
      tape.visible = false;
      return tape;
    });
    const ink = paint('#2447b8', 0.5);
    const marks = frets.map(({ y, half }) => {
      const mark = desk.strip(y, half * 0.97, 1.5 * MM, tall + 0.05 * MM, ink);
      mark.visible = false;
      return mark;
    });
    const pen = new THREE.Group();
    rig.add(pen);
    const part = (g, material) => { const m = new THREE.Mesh(g, material); m.renderOrder = 4; pen.add(m); };
    const tube = (r1, r2, long, z) => new THREE.CylinderGeometry(r2 * MM, r1 * MM, long * MM, 20).rotateX(Math.PI / 2).translate(0, 0, (z + long / 2) * MM);
    part(tube(1.2, 2.2, 5, 0), ink);
    part(tube(4, 6, 7, 5), paint('#eceef2', 0.4));
    part(tube(7.5, 7.5, 95, 12), paint('#f2f3f6', 0.35));
    part(tube(7.7, 7.7, 12, 107), ink);
    pen.rotation.set(-0.35, 0.6, 0);

    const half = desk.widthAt(0);
    const beam = sander(rig, { long: 0.22, half: half * 0.8, crown: desk.crown * half * half * 0.64, high: 52, humped: true });
    const noise = sounds(fx);
    const cue = cues([
      ...frets.flatMap((_, i) => (SLOW[i] ? [0.4, 0.62, 0.86] : [0.6]).map((k, n) => [starts[i] + (SLOW[i] ?? QUICK) * k, () => noise.tap(2500 + i * 26 + n * 140, 170 + i * 3, 0.42)])),
      [hitEnd + 80, () => noise.rub(TAPE / 1000, 1200, 0.05)],
      ...[0, 1, 2, 3].map((i) => [inked + 160 + LEVEL * i / 4, () => noise.rub(LEVEL / 4000, 3400, 0.13)]),
      [levelled + 120, () => noise.rub(TAPE / 1000, 900, 0.07)],
    ]);

    const [head, foot] = [desk.toBody(frets[0].y), desk.toBody(frets.at(-1).y)];
    const near = { w: 0.13, h: 0.2, yaw: -0.5, pitch: -0.42 };
    const wide = { y: (head + foot) / 2, w: 0.3, h: 0.6, yaw: -0.55, pitch: -0.22 };
    const shot = camera(fx, [
      [0, { ...near, y: head }], [starts[2] - 60, { ...near, y: head - 0.012 }], [hitEnd, { ...near, y: foot + 0.02, w: 0.17, h: 0.27 }],
      [taped, wide], [levelled, { ...wide, yaw: -0.35 }], [bared, { ...wide, yaw: 0, pitch: 0 }], [length, WHOLE],
    ]);
    const spot = new THREE.Vector3();
    const { over: pencil } = fx;
    return {
      length,
      view: shot.view,
      frame(t) {
        cue(t);
        shot.move(t);
        hammer.object.visible = false;
        for (const wire of wires) wire.mesh.visible = false;
        frets.forEach((f, i) => {
          const long = SLOW[i] ?? QUICK;
          const k = (t - starts[i]) / long;
          const done = k >= 0.97;
          f.piece.mesh.visible = done;
          slots[i].visible = !done;
          if (k < -0.35 || done) return;
          const beats = SLOW[i] ? [[0.4, -0.82], [0.62, 0.82], [0.86, 0]] : [[0.6, 0.1]];
          const down = (at) => smooth((k - at) * long / 24 + 1);
          const sunk = SLOW[i] ? [down(0.4), down(0.86), down(0.62)] : [down(0.6), down(0.6), down(0.6)];
          bend(wires[i % 2], f, sunk, 22 * (1 - smooth((k + 0.35) / 0.6)), OVER * (1 - smooth((k - 0.86) * 9)));
          if (k < 0) return;
          const next = beats.find(([b]) => k <= b) || beats.at(-1);
          const before = beats[beats.indexOf(next) - 1] || next;
          const across = lerp(before[1], next[1], smooth((k - before[0]) / Math.max(0.01, next[0] - before[0]) * 1.6)) * f.half;
          const close = Math.min(...beats.map(([b]) => Math.abs(k - b))) * long;
          hammer.object.visible = true;
          const y = SLOW[i] ? f.y : lerp(frets[Math.max(0, i - 1)].y, f.y, smooth(k * 1.9));
          hammer.pose(spot.set(across, y, surface(across) + tall + (1.1 * (1 - sunk[1]) + (SLOW[i] ? BOW * (1 - sunk[1]) * (1 - (across / f.half) ** 2) : 0)) * MM), Math.min(0.3, (close / 90) ** 1.5 * 0.3), -0.2);
        });
        // テープを貼る・剥がす
        const n = frets.length;
        const on = during(t, hitEnd + 80, TAPE) * (n + 1);
        const off = during(t, levelled + 120, TAPE) * (n + 1);
        tapes.forEach((tape, i) => {
          tape.visible = on > i && off < i + 1;
          tape.position.z = off > i ? (off - i) * 30 * MM : 0;
          tape.scale.x = Math.min(1, on - i);
        });
        // 印を付ける
        const drawn = during(t, taped, INK) * n;
        pen.visible = t > taped - 40 && t < inked + 40;
        const p = Math.min(n - 1, Math.floor(drawn));
        const stroke = ((drawn % 1) * 2 - 1) * (p % 2 ? -1 : 1) * frets[p].half;
        pen.position.set(stroke, frets[p].y, surface(stroke) + tall + 0.2 * MM);
        // 高さをそろえる。台が2度通った所から、印が消える
        const s = during(t, inked + 160, LEVEL);
        beam.visible = t > inked && t < levelled + 180;
        const y = desk.length * (0.5 + 0.34 * Math.cos(s * Math.PI * 4));
        beam.position.set(0, y, tall + ((1 - smooth(during(t, inked, 160))) * 45 + smooth(during(t, levelled, 180)) * 70) * MM);
        marks.forEach((mark, i) => {
          const q = frets[i].y / desk.length;
          mark.visible = drawn > i && s < 0.55 + 0.4 * (1 - q) ;
          mark.scale.x = s > 0.3 ? 1 - 0.55 * smooth((s - 0.3) * 2 - q * 0.3) : 1;
        });
        // 仕上がったフレットに、光が走る
        pencil.clearRect(0, 0, fx.w, fx.h);
        const shine = during(t, levelled + 200, TAPE + 260);
        if (shine > 0 && shine < 1) frets.forEach((f, i) => {
          const glow = 1 - Math.abs(shine * (n + 4) - 2 - i) / 2.2;
          if (glow <= 0) return;
          rig.localToWorld(spot.set(f.half * 0.35, f.y, surface(f.half * 0.35) + tall));
          fx.props.worldToLocal(spot);
          const [x, yy] = fx.project(spot.toArray());
          const r = fx.h * 0.035 * glow;
          const light = pencil.createRadialGradient(x, yy, 0, x, yy, r);
          light.addColorStop(0, `rgba(255,255,255,${0.9 * glow})`);
          light.addColorStop(1, 'rgba(255,255,255,0)');
          pencil.fillStyle = light;
          pencil.fillRect(x - r, yy - r * 0.22, r * 2, r * 0.44);
          pencil.fillRect(x - r * 0.22, yy - r, r * 0.44, r * 2);
        });
      },
      end() { noise.stop(); },
    };
  },
};
