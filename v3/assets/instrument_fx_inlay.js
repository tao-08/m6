/*
 * 組み立てモードの加工の動き: 指板にインレイを埋め込む。書き方は instrument_effects.js
 * 手順は写真から: 穴を掘る → 接着剤 → 貝を載せて小さな真ちゅうのハンマーで打つ（frets.com）→ 少し出た分を、指板の丸みに合わせた台で研ぐ。
 * 実物も、フレットを打つ前の、溝だけの指板に埋める
 */
import * as THREE from './toon/vendor/three.module.js';
import { WHOLE, board, brassHammer, camera, clamp, cues, during, group, lerp, mesh, outlineOf, paint, sander, smooth, sounds, steel, turned } from './instrument_fx_bench.js';

const CUT = 130; // 穴1つ
const SET = 210; // 貝1つ。最初の1つはゆっくり
const FIRST = 420;
const SAND = 1000;
const PROUD = 0.9; // 打った後に残る高さ（mm）。研いでそろえる

/** ドリルの刃。先が原点、軸は +z。ねじれた2本の溝 */
function drill(parent, MM) {
  const body = group(parent);
  const [long, radius] = [52, 3.1];
  const g = new THREE.CylinderGeometry(radius * MM, radius * MM, long * MM, 20, 60).rotateX(Math.PI / 2).translate(0, 0, (long / 2 + 1.6) * MM);
  const at = g.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const deep = 1 - 0.34 * Math.max(0, Math.cos(2 * (Math.atan2(y, x) - z / MM * 0.36))) ** 2;
    at.setXY(i, x * deep, y * deep);
  }
  g.computeVertexNormals();
  mesh(g, steel('#a9adb5'), body);
  mesh(turned([[0, 0], [3, 1.7]]), steel('#a9adb5'), body);
  mesh(turned([[3.2, 50], [7, 54], [9, 58], [9, 80], [13, 84], [13, 140], [11, 144], [0, 144]]), paint('#2c2d31', 0.4, 0.5), body);
  return body;
}

export default {
  id: 'inlay',
  holds: ['inlay'],
  play(fx) {
    const { MM } = fx;
    const pieces = fx.pieces('inlay');
    const desk = pieces.length ? board(fx) : null;
    if (!desk) return null;
    const { rig, surface } = desk;
    const base = rig.position;
    desk.slots();
    const slope = rig.rotation.x;
    const lift = (mm) => [0, -Math.sin(slope) * mm * MM, Math.cos(slope) * mm * MM]; // 指板の面から離れる向き
    const at = (center, mm) => new THREE.Vector3(...center.toArray().map((v, i) => v + lift(mm)[i]));

    // 穴・接着剤・貝の厚み
    const { color } = pieces[0].mesh.geometry.attributes; // 厚みは、貝や樹脂と同じ色を少し暗くする
    const own = new THREE.Color('#cfc8b8');
    if (color) own.fromBufferAttribute(color, pieces[0].mesh.geometry.index.array[0]);
    const dark = 0.3 * own.r + 0.59 * own.g + 0.11 * own.b < 0.12; // 黒いインレイは、接着剤と研いだ粉も黒くする
    const [hole, glue, shell] = [paint('#1a0f0a', 1), paint(dark ? '#141110' : '#efe6d2', dark ? 0.2 : 0.35), paint('#cfc8b8', 0.4)];
    shell.color.copy(own).multiplyScalar(0.72);
    const wood = paint(window.FaceParts.BOARD_COLORS[fx.from[`${fx.pre}Neck`]] || '#7a4a2c', 1);
    const spots = pieces.map(({ mesh: piece, center }) => {
      const shape = outlineOf(piece.geometry).translate(-center.x, -center.y, -center.z);
      const copy = (material, mm, size) => {
        const m = mesh(shape, material, fx.props);
        m.position.copy(at(center, mm));
        m.scale.set(size, size, 1);
        m.visible = false;
        return m;
      };
      shape.computeBoundingBox();
      const size = shape.boundingBox.getSize(new THREE.Vector3());
      const grow = 1 + 0.9 * MM / Math.max(size.x, size.y); // 穴は貝より少しだけ大きい
      piece.visible = false;
      return { piece, center, size, grow, hole: copy(hole, -0.08, grow), glue: copy(glue, -0.04, 0.5), sides: [0.25, 0.5, 0.75, 1].map((mm) => ({ mm, mesh: copy(shell, 0, 1) })) };
    });

    const tools = group(fx.props);
    tools.rotation.x = slope;
    const bit = drill(tools, MM);
    const hammer = brassHammer(tools);
    const inTools = (v) => v.clone().applyEuler(new THREE.Euler(-slope, 0, 0));
    const chips = Array.from({ length: 26 }, () => ({ way: Math.random() * Math.PI * 2, far: 2 + Math.random() * 6, high: 2 + Math.random() * 5, late: Math.random() }));
    const crumbs = chips.map(() => mesh(new THREE.BoxGeometry(1.8 * MM, 0.8 * MM, 0.5 * MM), wood, tools));

    const half = desk.widthAt(0);
    const block = sander(rig, { long: 0.17, half, crown: desk.crown * half * half, wood: '#a9713f' });
    const dust = mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: dark ? '#3d332d' : '#cbb79a', transparent: true, opacity: 0, depthWrite: false }), rig);

    const n = spots.length;
    const cutEnd = 150 + CUT * n;
    const setAt = (i) => cutEnd + 150 + (i ? FIRST + SET * (i - 1) : 0);
    const setEnd = setAt(n);
    const sandEnd = setEnd + 200 + SAND;
    const length = sandEnd + 350;
    const noise = sounds(fx);
    const cue = cues([
      ...spots.map((_, i) => [150 + CUT * i, () => noise.rub(0.12, 1500, 0.1)]),
      ...spots.flatMap((_, i) => (i ? [0.72] : [0.5, 0.8]).map((k) => [setAt(i) + (i ? SET : FIRST) * k, () => noise.tap(1900, 240, 0.38)])),
      ...[0, 1, 2].map((i) => [setEnd + 200 + SAND * i / 3, () => noise.rub(SAND / 3000, 2300, 0.14)]),
    ]);

    const [head, foot] = [spots[0].center.y, spots.at(-1).center.y];
    const near = { w: 0.12, h: 0.21, yaw: -0.55, pitch: -0.32 };
    const shot = camera(fx, [
      [0, { ...near, y: head - 0.02, w: 0.16, h: 0.28 }], [cutEnd, { ...near, y: foot + 0.02, w: 0.16, h: 0.28 }],
      [setAt(0) + 60, { ...near, y: head }], [setAt(1), { ...near, y: head - 0.02 }], [setEnd - SET, { ...near, y: foot + 0.01 }],
      [setEnd + 250, { y: (head + foot) / 2, w: 0.3, h: 0.62, yaw: -0.5, pitch: -0.2 }], [sandEnd - 200, { y: (head + foot) / 2, w: 0.3, h: 0.62, yaw: -0.35, pitch: -0.1 }],
      [length, WHOLE],
    ]);
    const v = new THREE.Vector3();
    return {
      length,
      view: shot.view,
      frame(t) {
        cue(t);
        shot.move(t);
        // 掘る
        const now = Math.floor((t - 150) / CUT);
        bit.visible = t < cutEnd + 60;
        crumbs.forEach((crumb) => { crumb.visible = bit.visible && now >= 0; });
        if (bit.visible) {
          const i = Math.max(0, Math.min(n - 1, now));
          const k = clamp((t - 150) / CUT - i);
          const from = inTools(spots[Math.max(0, i - 1)].center);
          const to = inTools(spots[i].center);
          const round = spots[i].size.x > 9 * MM ? 0.32 : 0; // 大きい形は、刃を回して広げる
          v.lerpVectors(from, to, smooth(k * 2.5));
          bit.position.set(v.x + Math.cos(t / 9) * round * spots[i].size.x * smooth(k * 3 - 1), v.y + Math.sin(t / 9) * round * spots[i].size.y * smooth(k * 3 - 1), v.z + (now >= n ? 30 * (t - cutEnd) / 60 : 9 * Math.max(0, 1 - k * 2.6) - 1.2 * smooth(k * 3 - 1)) * MM);
          bit.rotation.z = -t / 14;
          chips.forEach(({ way, far, high, late }, c) => {
            const q = (k + late) % 1;
            crumbs[c].position.set(to.x + Math.cos(way) * (2 + far * q) * MM, to.y + Math.sin(way) * (2 + far * q) * MM, to.z + high * 4 * q * (1 - q) * MM + 0.3 * MM);
            crumbs[c].rotation.set(way * 3 + q * 5, q * 4, way);
          });
        }
        // 接着剤 → 貝 → 打つ
        hammer.object.visible = false;
        spots.forEach((spot, i) => {
          const long = i ? SET : FIRST;
          const k = (t - setAt(i)) / long;
          const beats = i ? [0.72] : [0.5, 0.8];
          spot.hole.visible = t > 150 + CUT * (i + 0.5);
          spot.glue.visible = k > -0.4 && k < 0.45;
          spot.glue.scale.setScalar(lerp(0.2, 0.62, smooth((k + 0.4) * 3)));
          spot.piece.visible = k > 0;
          const hit = beats.filter((b) => k >= b).length / beats.length;
          const level = smooth(during(t, setEnd + 200, SAND * 0.8));
          const high = k < beats[0] - 0.18 ? lerp(26, 1.6, smooth(k / (beats[0] - 0.18))) : lerp(1.6, PROUD, hit) * (1 - level);
          spot.piece.position.set(...lift(high));
          for (const { mm, mesh: side } of spot.sides) { side.visible = spot.piece.visible && high > 0.05 && (high > 1.7 || mm < high); side.position.copy(at(spot.center, high - mm)); }
          spot.hole.scale.setScalar(lerp(spot.grow, 1, level));
          if (k > 0.1 && k < 1.02 || i === n - 1 && k >= 1.02 && k < 1.6) {
            hammer.object.visible = true;
            const close = Math.min(...beats.map((b) => Math.abs(k - b))) * long; // 打つ瞬間までのミリ秒
            hammer.pose(inTools(at(spot.center, high)), Math.min(0.34, (close / 95) ** 1.5 * 0.34) + (k > 1.02 ? (k - 1) * 1.5 : 0), -0.25);
          }
        });
        // 研ぐ
        const s = during(t, setEnd + 60, SAND + 140);
        block.visible = s > 0 && t < sandEnd + 160;
        const y = desk.length * (0.5 + 0.36 * Math.cos(s * Math.PI * 3));
        const away = (1 - smooth(s * 8)) * 40 + smooth(during(t, sandEnd, 160)) * 60;
        block.position.set(0, y, (PROUD * (1 - s) + 0.1 + away) * MM);
        dust.material.opacity = 0.32 * Math.sin(Math.PI * during(t, setEnd + 200, SAND + 300));
        dust.scale.set(half * 1.9, desk.length, 1);
        dust.position.set(0, desk.length / 2, surface(half * 0.5) + 0.35 * MM);
      },
      end() { noise.stop(); },
    };
  },
};
