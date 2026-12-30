/*
 * =====================================================================
 *  assets/face_world.js — アビーコレクションの舞台と部屋（three.js）
 * =====================================================================
 *  人物は face_model.js、動きは face_pose.js、だれがどの部屋に出るかは face_rooms.js。
 *  WebGL のコンテキストは舞台（createStage）の1つだけ。部屋・見本・画像の書き出しは同じ舞台で描く。
 *  隠れている・画面の外では止める。prefers-reduced-motion では止まった姿にする。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { FaceParts, V, PI, DEG, lerp, clamp, builder, box, rod, cylinder } from './face_shapes.js';
import { createPerson, headPoint, shadowGeometry, shadowMaterial, SHADES, ROOM_SHADES, SUN } from './face_model.js';
import { pose, disposeProps, STRIDE, SEAT } from './face_pose.js';
import * as Items from './face_items.js';

const MOODS = ['smile', 'blink', 'sleep'];
/** 動きごとに追加で用意する表情 */
const EXTRA_MOODS = { vo: ['sing1', 'sing2', 'singShut'], picnic: ['sing1'] };
const material = new THREE.MeshLambertMaterial({ vertexColors: true });

/** 斜め上の1方向からの光。影の面は暖かい色の環境光だけが当たる（黒くしない） */
function lights(scene, shade, warm = false) {
  const level = SHADES[shade];
  scene.add(new THREE.AmbientLight(warm ? '#ffdfc4' : '#ffeee6', level.amb));
  const sun = new THREE.DirectionalLight(warm ? '#ffd9a8' : '#fbfdff', level.sun);
  sun.position.copy(SUN);
  scene.add(sun);
}

/* ----- 動かない物を組み立てる道具。色つきで1つの形にまとめる ----- */
function scenery() {
  const b = builder();
  const shadows = []; // [x, z, 半径, 高さ]
  return {
    shadows,
    add: (g, c) => b.add(g, c),
    box: (w, h, d, x, y, z, c) => b.add(box(w, h, d, V(x, y, z)), c),
    ball: (r, x, y, z, c, sy = 1) => b.add(new THREE.SphereGeometry(r, r < 0.1 ? 6 : 10, r < 0.1 ? 4 : 7).scale(1, sy, 1).translate(x, y, z), c),
    rod: (from, to, r, c) => b.add(rod(from, to, r), c),
    /** 持ち物などの形を置き場所へ移して取り込む（描画の回数を増やさない） */
    take(object, x, y, z, ry = 0, scale = 1) {
      object.position.set(x, y, z);
      object.rotation.y = ry;
      object.scale.setScalar(scale);
      object.updateMatrixWorld(true);
      object.traverse((m) => {
        if (!m.isMesh) return;
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(m.matrixWorld);
        const colors = g.attributes.color;
        const c = new THREE.Color();
        b.add(g, '#fff', { vertex: (i) => { c.setRGB(colors.getX(i), colors.getY(i), colors.getZ(i)); return '#' + c.getHexString(); } });
        m.geometry.dispose();
      });
    },
    build(cast) {
      const group = new THREE.Group();
      group.add(new THREE.Mesh(b.build(), material));
      if (cast && shadows.length) group.add(new THREE.Mesh(shadowGeometry(shadows, cast), shadowMaterial));
      return group;
    },
  };
}

/* =========================================================
 *  公園
 * ========================================================= */
/**
 * 置き場所。横長の画面と縦長の画面で、道の形と立つ場所を変える。
 * path = 自転車だけが通る道、walk = 歩く人が回る所（道の内側）。ほかの人と物は、どちらにもかからない所に置く
 */
const PARK = {
  wide: {
    elevation: 34, x: 6.7, z: [-5.4, 5.0],
    bench: [0, -4.1], swing: [-3.9, -4.6], slide: [3.6, -4.4], picnic: [0, 0.3], path: { rx: 5.3, rz: 2.9, cz: 0.3 }, walk: { rx: 3.9, rz: 1.95 },
    sleep: [[-5.0, 5.0], [5.0, 5.0]],
    spots: [[-1.1, 4.4], [1.1, 4.4], [-2.7, 4.5], [2.7, 4.5], [-6.4, 2.9], [6.4, 2.9], [-6.4, -2.4], [6.4, -2.4], [0, 5.2], [-6.6, 3.9], [6.6, 3.9], [-1.6, -3.7], [1.6, -3.7], [-1.9, 5.4], [1.9, 5.4], [6.6, -3.6]],
  },
  tall: {
    elevation: 42, x: 3.35, z: [-8.2, 6.6],
    // ブランコは左の奥、すべり台は右の手前。ピクニックは道の手前
    bench: [1.7, -2.1], swing: [-1.5, -7.2], slide: [0.8, -4.5], picnic: [0, 5.5], path: { rx: 2.75, rz: 2.4, cz: 1.3 }, walk: { rx: 1.6, rz: 1.3 }, bed: true,
    sleep: [[-2.2, -3.4], [2.2, -6.6]],
    spots: [[-2.7, 4.3], [2.7, 4.3], [-0.2, -2.1], [-1.4, -2.1], [-2.7, -2.0], [2.8, 5.9], [-2.8, 5.9], [0.3, -5.9], [-2.7, -5.2], [1.3, -7.6], [2.9, -5.6], [-1.6, -5.6], [2.9, -7.9], [1.5, -5.6], [-0.4, -8.6], [2.0, -8.7]],
  },
};
/** (x, z) が道か歩く所にかかるか */
const onLane = (layout, x, z, gap = 0.6) => [layout.path, { ...layout.path, ...layout.walk }].some(({ rx, rz, cz }) => {
  for (let a = 0; a < PI * 2; a += PI / 36) if (Math.hypot(Math.cos(a) * rx - x, cz + Math.sin(a) * rz - z) < gap) return true;
  return false;
});
const SWING = { top: 3.3, seat: 0.62, apart: 1.0, rope: 0.66 };
const PICNIC_SEATS = [[-0.65, -0.75, 0.35], [0.65, -0.75, -0.35], [-1.75, 0.25, 1.15], [1.75, 0.25, -1.15]];

function parkScene(layout, cast, picnic) {
  const s = scenery();
  s.add(new THREE.CircleGeometry(75, 40).rotateX(-PI / 2), '#a9d489');
  const { rx, rz, cz } = layout.path;
  s.add(new THREE.RingGeometry(0.9, 1.1, 56).rotateX(-PI / 2).scale(rx, 1, rz).translate(0, 0.003, cz), '#ecd9b0');
  const tree = (x, z, k) => {
    s.add(cylinder(0.11 * k, 0.15 * k, 0.9 * k, V(x, 0.45 * k, z), 8), '#9c6b45');
    s.ball(0.62 * k, x, 1.35 * k, z, '#6fb267');
    s.ball(0.42 * k, x - 0.42 * k, 1.1 * k, z + 0.1, '#7fc072');
    s.ball(0.42 * k, x + 0.42 * k, 1.15 * k, z + 0.1, '#62a65c');
    s.shadows.push([x, z, 0.4 * k, 1.5 * k]);
  };
  const back = layout.z[0];
  const x = layout.x;
  tree(-x * 0.82, back - 0.8, 1.5);
  tree(-x * 0.3, back - 2.0, 1.2);
  tree(x * 0.34, back - 1.8, 1.35);
  tree(x * 0.86, back - 0.4, 1.6);
  // まわり: 横と後ろに木。手前は、はじめの向きでじゃまにならない低い茂み
  const zc = (layout.z[0] + layout.z[1]) / 2;
  const rz2 = (layout.z[1] - layout.z[0]) / 2;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * PI * 2;
    const px = Math.cos(a) * (x + 4.5 + (i % 3) * 0.8);
    const pz = zc + Math.sin(a) * (rz2 + 4 + (i % 2) * 1.2);
    if (pz < back + 1) continue;
    if (Math.abs(px) > x + 3) tree(px, pz, 0.9 + (i % 3) * 0.2);
    else s.ball(0.55, px, 0.15, pz, i % 2 ? '#6fb267' : '#7fc072', 0.8);
  }
  for (let px = -14; px <= 14; px += 0.62) s.box(0.1, 0.55, 0.06, px, 0.27, back - 0.9, '#fffaf0');
  s.box(29, 0.07, 0.05, 0, 0.4, back - 0.92, '#fffaf0');
  // ベンチ（2人で座っても頭が重ならない長さ）
  const [bx, bz] = layout.bench;
  s.box(2.5, 0.08, 0.5, bx, SEAT - 0.04, bz, '#c98f5c');
  s.box(2.5, 0.2, 0.07, bx, SEAT + 0.3, bz - 0.3, '#b47c4d');
  for (const d of [-1.15, 0, 1.15]) { s.box(0.09, SEAT, 0.4, bx + d, SEAT / 2, bz, '#6b4a3a'); s.box(0.07, 0.5, 0.06, bx + d, SEAT + 0.15, bz - 0.3, '#6b4a3a'); }
  s.shadows.push([bx - 0.7, bz - 0.1, 0.45, 0.5], [bx + 0.7, bz - 0.1, 0.45, 0.5]);
  // ブランコの枠（座面と綱は揺らすので別）
  const [sx, sz] = layout.swing;
  const edge = SWING.apart * 2;
  for (const k of [-1, 1]) {
    for (const d of [-0.8, 0.8]) s.rod(V(sx + k * (edge + 0.1), 0, sz + d), V(sx + k * edge, SWING.top, sz), 0.07, '#e26a5a');
    s.shadows.push([sx + k * edge, sz, 0.3, 2.0]);
  }
  s.rod(V(sx - edge - 0.15, SWING.top, sz), V(sx + edge + 0.15, SWING.top, sz), 0.08, '#e26a5a');
  // すべり台（左が階段、右がすべる面）
  const [lx, lz] = layout.slide;
  for (const d of [-0.52, 0.52]) {
    s.rod(V(lx - 2.15, 0, lz + d), V(lx - 0.85, 1.4, lz + d), 0.055, '#5d8fd0');
    s.rod(V(lx - 0.85, 0, lz + d), V(lx - 0.85, 1.85, lz + d), 0.055, '#5d8fd0');
    s.rod(V(lx + 0.15, 0, lz + d), V(lx + 0.15, 1.85, lz + d), 0.055, '#5d8fd0');
    s.rod(V(lx - 0.85, 1.85, lz + d), V(lx + 0.15, 1.85, lz + d), 0.035, '#5d8fd0');
    s.rod(V(lx + 0.15, 1.48, lz + d), V(lx + 2.2, 0.38, lz + d), 0.06, '#e26a5a');
    s.rod(V(lx + 2.2, 0.38, lz + d), V(lx + 2.6, 0.34, lz + d), 0.06, '#e26a5a');
  }
  for (let i = 1; i <= 6; i++) s.box(0.24, 0.06, 1.04, lx - 2.15 + i * 0.19, i * 0.2, lz, '#8fb5e6');
  s.box(1.0, 0.1, 1.04, lx - 0.35, 1.35, lz, '#f0b43c');
  s.add(new THREE.BoxGeometry(Math.hypot(2.05, 1.18), 0.06, 0.96).rotateZ(-Math.atan2(1.18, 2.05)).translate(lx + 1.175, 0.8, lz), '#ffd45e');
  s.box(0.45, 0.06, 0.96, lx + 2.4, 0.21, lz, '#ffd45e');
  s.shadows.push([lx - 0.5, lz, 0.6, 1.5], [lx + 1.2, lz, 0.55, 0.6]);
  // ピクニックのシートと食べ物
  if (picnic) {
    const [px, pz] = layout.picnic;
    const cell = 0.4;
    for (let i = 0; i < 10; i++) {
      for (let j = 0; j < 6; j++) s.box(cell, 0.012, cell, px - 1.8 + i * cell, 0.012, pz - 1.0 + j * cell, (i + j) % 2 ? '#fff6ee' : '#e8857a');
    }
    s.box(0.42, 0.22, 0.3, px - 0.05, 0.13, pz - 0.02, '#b98350'); // かご
    s.add(new THREE.TorusGeometry(0.17, 0.022, 6, 14, PI).translate(px - 0.05, 0.24, pz - 0.02), '#8f6238');
    s.add(cylinder(0.075, 0.075, 0.32, V(px + 0.42, 0.18, pz + 0.05), 12), '#4f9a9a'); // 水とう
    s.add(cylinder(0.05, 0.075, 0.08, V(px + 0.42, 0.38, pz + 0.05), 12), '#f4efe2');
    for (const [dx, dz] of [[-0.55, 0.3], [-0.32, 0.45]]) s.take(Items.createOnigiri(), px + dx, 0.08, pz + dz, 0.3);
    s.add(cylinder(0.26, 0.26, 0.02, V(px + 0.2, 0.03, pz + 0.45), 16), '#fffdf8');
    for (const dx of [0.08, 0.32]) s.take(Items.createSandwich(), px + dx, 0.1, pz + 0.45, dx * 2);
  }
  if (layout.bed) { // 道のまん中の花だん
    s.add(cylinder(0.62, 0.66, 0.14, V(0, 0.07, cz), 24), '#c98f5c');
    s.add(cylinder(0.55, 0.55, 0.03, V(0, 0.15, cz), 24), '#6b4a3a');
    for (let i = 0; i < 22; i++) {
      const r = 0.48 * Math.sqrt((i + 0.5) / 22);
      const a = i * 2.4;
      s.ball(0.085, Math.cos(a) * r, 0.22 + (i % 3) * 0.03, cz + Math.sin(a) * r, ['#ff9db8', '#ffd45e', '#ffffff', '#e8706a'][i % 4]);
    }
  }
  // 花
  for (let i = 0; i < 70; i++) {
    const fx = (((i * 73) % 97) / 97) * (x * 2) - x;
    const fz = (((i * 41) % 89) / 89) * (layout.z[1] - layout.z[0]) + layout.z[0];
    const onPath = Math.abs(Math.hypot(fx / rx, (fz - cz) / rz) - 1) < 0.2;
    const onSheet = Math.abs(fx - layout.picnic[0]) < 2.6 && Math.abs(fz - layout.picnic[1]) < 1.4;
    if (onPath || onSheet) continue;
    s.ball(0.045, fx, 0.04, fz, ['#fff3a8', '#ffc2d4', '#ffffff', '#8cc473'][i % 4]);
  }
  return s.build(cast);
}

/** 空・雲・遠くの丘。低い角度で見たときの背景 */
function farScene() {
  const b = builder();
  const sky = new THREE.SphereGeometry(100, 24, 12);
  const low = '#e4f4f6';
  b.add(sky, low, { tint: (at) => FaceParts.mix(low, '#7cc3ee', clamp(at.y / 60, 0, 1)) });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * PI * 2;
    const r = 11 + ((i * 7) % 5) * 1.6;
    b.add(new THREE.SphereGeometry(r, 16, 8).scale(1.3, 0.42 + (i % 3) * 0.08, 0.7).rotateY(PI / 2 - a).translate(Math.cos(a) * 62, -1.2, Math.sin(a) * 62), ['#9ccf8c', '#8bc583', '#aed79a'][i % 3]);
  }
  for (let i = 0; i < 11; i++) {
    const a = i * 0.571 + 0.2;
    const y = 17 + ((i * 5) % 7) * 2.2;
    for (const [d, h, r] of [[-3.4, 0, 2.4], [0, 0.8, 3.4], [3.6, 0, 2.6]]) {
      b.add(new THREE.SphereGeometry(r, 12, 8).scale(1, 0.55, 0.6).translate(d, h, 0).rotateY(PI / 2 - a).translate(Math.cos(a) * 76, y, Math.sin(a) * 76), '#ffffff');
    }
  }
  const mesh = new THREE.Mesh(b.build(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.userData.far = true;
  return mesh;
}

/** ブランコの座面と綱。原点は上の棒 */
function swingSeat() {
  const b = builder();
  const length = SWING.top - SWING.seat;
  for (const k of [-SWING.rope, SWING.rope]) b.add(rod(V(k, 0, 0), V(k, -length, 0), 0.018), '#8d8f9c');
  b.add(box(SWING.rope * 2 + 0.08, 0.08, 0.34, V(0, -length, 0)), '#f0b43c');
  return new THREE.Mesh(b.build(), material);
}

/* =========================================================
 *  部屋
 * ========================================================= */
/** 部屋の共通部分。actors を動かし、画角を合わせる。level(x, z) = 床の高さ、keep(x, z) = 呼んだ人を立たせない所か */
function room({ background, shade, warm = false, points, elevation, around = false, level = () => 0, keep = () => false }) {
  const screen = [1, 1]; // 画面の大きさ（押した所の判定に使う）
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  lights(scene, shade, warm);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 160);
  const actors = [];
  const extras = []; // 動かない物と、まとめて捨てる物
  const down = new THREE.Raycaster();
  /** 固定の物。透ける物と、遠くの景色（userData.far）は除く */
  const solids = () => {
    const list = [];
    for (const o of extras) if (!o.userData.far) o.traverse((m) => { if (m.isMesh && !m.material.transparent) list.push(m); });
    return list;
  };
  const angle = elevation * DEG;

  /* 見る角度。外（around）はぐるりと回れる。室内は壁の裏が見えない範囲にする。下は地面の近くから見上げる所まで */
  const limits = around ? { yaw: Infinity, low: -25 * DEG, high: 72 * DEG } : { yaw: 35 * DEG, low: -25 * DEG, high: Math.min(72, elevation + 18) * DEG };
  const orbit = { yaw: 0, pitch: angle };
  const focus = { k: 1, x: 0, z: 0 }; // k = 近づく倍率、x・z = 見る点の、部屋の中心からのずれ
  const center = V();
  const target = V();
  const seen = { w: 1, h: 1 }; // 見る点の深さで画面に入る幅と高さ
  let dist = 30;

  const NEAR = 2.2; // 見る点にいちばん近づいたときの距離
  const p = V();
  /** 角度と距離でカメラを置く */
  function put(distance, yaw, pitch) {
    const flat = Math.cos(pitch) * distance;
    camera.position.set(target.x + Math.sin(yaw) * flat, Math.max(0.15, target.y + Math.sin(pitch) * distance), target.z + Math.cos(yaw) * flat);
    camera.lookAt(target);
    camera.far = distance + 130;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }
  /** 部屋の中心を見て、points が画面のどこに来るかを返す */
  function project(distance, yaw, pitch) {
    target.copy(center);
    put(distance, yaw, pitch);
    let x = 0;
    let low = Infinity;
    let high = -Infinity;
    for (const point of points) {
      p.copy(point).project(camera);
      x = Math.max(x, Math.abs(p.x));
      low = Math.min(low, p.y);
      high = Math.max(high, p.y);
    }
    return { x, low, high };
  }
  /** 外では、低い角度ほど近づいて広く写す（まわりの木にさえぎられない） */
  const lowness = () => (around ? 1 - clamp((orbit.pitch / DEG - 4) / 20, 0, 1) : 0);
  /** カメラが人や物の中にあるか */
  function inside() {
    const { x, y, z } = camera.position;
    if (y > 2.6) return false;
    if (actors.some((a) => { a.person.group.getWorldPosition(p); return Math.hypot(p.x - x, p.z - z) < 0.6 && y < p.y + 2; })) return true;
    down.set(V(x, 8, z), V(0, -1, 0));
    const hit = down.intersectObjects(solids(), false)[0];
    return !!hit && hit.point.y > y - 0.1;
  }
  /** いまの角度・倍率・見る点に置き直す */
  function place() {
    const low = lowness();
    const box = new THREE.Box3().setFromPoints(points);
    const base = lerp(dist, Math.min(dist, (box.max.z - box.min.z) / 2 + 3), low);
    focus.k = clamp(focus.k, 1, Math.max(1, base / NEAR));
    focus.x = clamp(focus.x, box.min.x - center.x, box.max.x - center.x);
    focus.z = clamp(focus.z, box.min.z - center.z, box.max.z - center.z);
    camera.clearViewOffset();
    camera.fov = lerp(26, 42, low);
    // 近づくほど、部屋の中心の高さから人の顔の下の高さへ見る点を下ろす
    const close = Math.max(low, clamp((focus.k - 1) / 1.5, 0, 1));
    const r = project(base, orbit.yaw, orbit.pitch);
    const offset = -(r.high + r.low) / 4 * screen[1] * (1 - close);
    target.set(center.x + focus.x, 0, center.z + focus.z);
    target.y = lerp(center.y, level(target.x, target.z) + 1, close);
    let distance = base / focus.k;
    orbit.pitch = Math.max(orbit.pitch, Math.asin(clamp((0.15 - target.y) / distance, -1, 0))); // 地面で止める
    put(distance, orbit.yaw, orbit.pitch);
    while (distance > 1.4 && inside()) { distance *= 0.9; put(distance, orbit.yaw, orbit.pitch); }
    camera.setViewOffset(screen[0], screen[1], 0, offset, screen[0], screen[1]);
    camera.updateMatrixWorld(true);
    seen.h = 2 * distance * Math.tan(camera.fov * DEG / 2);
    seen.w = seen.h * camera.aspect;
  }
  /** points がすべて画面に入る距離を探し、上下の余りをそろえる */
  function resize(width, height) {
    camera.aspect = width / height;
    camera.fov = 26;
    camera.clearViewOffset();
    new THREE.Box3().setFromPoints(points).getCenter(center);
    screen[0] = width;
    screen[1] = height;
    let near = 4;
    let far = 120;
    for (let i = 0; i < 24; i++) {
      const mid = (near + far) / 2;
      const r = project(mid, 0, angle);
      if (r.x > 0.98 || r.high - r.low > 1.96) near = mid;
      else far = mid;
    }
    dist = far;
    place();
  }
  /** 角度を変える（ラジアン） */
  function turn(yaw, pitch) {
    orbit.yaw = clamp(orbit.yaw + yaw, -limits.yaw, limits.yaw);
    orbit.pitch = clamp(orbit.pitch + pitch, limits.low, limits.high);
    place();
  }
  /** 見る点を地面に沿って動かす。dx・dy = 指の動き（画面の幅・高さを1とする） */
  function pan(dx, dy) {
    const right = -dx * seen.w;
    const ahead = (dy * seen.h) / Math.max(0.35, Math.sin(orbit.pitch));
    focus.x += Math.cos(orbit.yaw) * right - Math.sin(orbit.yaw) * ahead;
    focus.z += -Math.sin(orbit.yaw) * right - Math.cos(orbit.yaw) * ahead;
    place();
  }
  /** 画面の (px, py)（0〜1）へ近づく・離れる。離れるときは見る点を中心へ戻していく */
  function zoom(factor, px = 0.5, py = 0.5) {
    const before = focus.k;
    const old = seen.w;
    const from = { x: focus.x, z: focus.z };
    focus.k *= factor;
    place();
    if (focus.k > before) {
      const part = old / seen.w - 1;
      pan(-(px - 0.5) * part, -(py - 0.5) * part);
    } else if (before > 1) {
      const rest = (focus.k - 1) / (before - 1);
      focus.x = from.x * rest;
      focus.z = from.z * rest;
      place();
    }
  }
  /** 最初の角度と大きさに戻す */
  function recenter() {
    orbit.yaw = 0;
    orbit.pitch = angle;
    Object.assign(focus, { k: 1, x: 0, z: 0 });
    place();
  }
  const moved = () => orbit.yaw !== 0 || orbit.pitch !== angle || focus.k > 1.001 || Math.hypot(focus.x, focus.z) > 0.01;

  /** 人物を1人足す。place = {x, y, z, yaw, action, o} */
  function add(entry, place, parent = scene) {
    const person = createPerson(entry.parts, MOODS.concat((place.o?.sing ? EXTRA_MOODS.vo : EXTRA_MOODS[place.action]) || []), { shade });
    person.group.position.set(place.x || 0, place.y || 0, place.z || 0);
    person.group.rotation.y = place.yaw || 0;
    person.kit = view.kit; // ドラムの色。呼ばれた人も部屋の色でたたく
    parent.add(person.group);
    const actor = { person, entry, place, i: actors.length };
    actors.push(actor);
    return actor;
  }

  /** まばたきと、見下ろすカメラへの顔の向き */
  function act(actor, t, action, o = {}) {
    if (actor.called) return; // 呼ばれた人は after() で動かす
    const blink = (t + actor.i * 1.7) % 4.3 < 0.13;
    pose(actor.person, action, t + actor.i * 0.9, { lookUp: orbit.pitch * 0.45, mood: blink ? 'blink' : null, ...o });
    // 影は、人が向きを変えても同じ側へ伸びる
    actor.person.shadow.rotation.y = -actor.person.group.rotation.y;
  }

  /* ----- 呼んだ人。部屋の外から走って来て、手を振ってからポーズ。しばらくしたら部屋の過ごし方に混ざる ----- */
  const calls = [];
  const RUN = 3.2; // 1秒に進む距離
  const STAY = 15; // ポーズを続ける秒数
  const POSES = ['peace', 'hop', 'wave', 'cheer'];
  /** その場所に家具が無いか（固定の物の上に立たない） */
  function clear(x, z) {
    const solid = solids();
    return !keep(x, z) && [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].every(([dx, dz]) => {
      down.set(V(x + dx, 6, z + dz), V(0, -1, 0));
      const hit = down.intersectObjects(solid, false)[0];
      return !hit || hit.point.y < 0.15;
    });
  }
  const at = V();
  /** 画面の中央寄りで、下の操作ボタンにかからず、人や家具と重ならない立ち位置 */
  function freeSpot(skip) {
    const taken = actors.filter((a) => a !== skip).map((a) => (a.called ? a.called.to : a.person.group.getWorldPosition(V())));
    const box = new THREE.Box3().setFromPoints(points);
    // ほかの人の顔が画面のどこにあるか（手前の人に隠れる場所は避ける）
    const faces = taken.map((q) => ({ p: V(q.x, 1.3, q.z).project(camera), far: V(q.x, 1.3, q.z).distanceTo(camera.position) }));
    const hidden = (x, z) => {
      const me = V(x, 1.3, z);
      const far = me.distanceTo(camera.position);
      me.project(camera);
      return faces.filter((f) => f.far < far && Math.hypot((f.p.x - me.x) * screen[0] / screen[1], f.p.y - me.y) < 0.15).length;
    };
    let best = null;
    for (let z = box.max.z + 3; z >= box.min.z; z -= 0.3) { // 部屋の手前の空いた床も使う
      for (let x = box.min.x + 0.3; x <= box.max.x - 0.3; x += 0.3) {
        const feet = at.set(x, 0, z).project(camera);
        const fx = feet.x;
        const fy = feet.y;
        if (feet.z > 1 || Math.abs(fx) > 0.62 || fy < -0.66) continue; // これより下は撮影のボタン
        const top = at.set(x, 1.9, z).project(camera).y;
        if (top > 0.75) continue;
        const gap = Math.min(3, ...taken.map((q) => Math.hypot(q.x - x, q.z - z)));
        const score = Math.min(gap, 1.1) * 4 - Math.abs(fx) * 3.5 - Math.abs((fy + top) / 2 + 0.05) * 2 + z * 0.15 - hidden(x, z) * 3; // 手前ほど隠れにくい
        if (gap > 0.55 && (!best || score > best.score) && clear(x, z)) best = { x, z, score };
      }
    }
    return best ? V(best.x, 0, best.z) : null;
  }
  /** 画面の横の外（走って来る所・帰る所） */
  const edge = (to) => {
    const side = at.set(to.x, 0, to.z).project(camera).x < 0 ? -1 : 1;
    const far = new THREE.Box3().setFromPoints(points).max.x + 3;
    return V(to.x + Math.cos(orbit.yaw) * side * far, 0, to.z - Math.sin(orbit.yaw) * side * far);
  };
  const go = (actor, to, leaving) => {
    const from = actor.person.group.getWorldPosition(V());
    if (!leaving) from.setY(0);
    actor.called = { ...actor.called, from, to, start: null, wait: 0, leaving }; // start は次に描くときに決める
  };
  function remove(actor) {
    actors.splice(actors.indexOf(actor), 1);
    disposeProps(actor.person);
    actor.person.dispose();
  }
  /** entry を呼ぶ。same(entry) が当てはまる人が部屋にいれば、その人が来る。still = 動きを出さない。playInfo = {play, sing}。返り値は actor（置けなければ null） */
  function call(entry, same, still = false, playInfo = null) {
    let actor = actors.find((a) => same(a.entry));
    if (playInfo && view.music) return join(entry, actor, still, playInfo); // 立ち位置は楽器で決まる（freeSpot は重いので使わない）
    const to = freeSpot(actor);
    if (!to) return null;
    const stood = !actor;
    if (stood) {
      actor = add(entry, { x: edge(to).x, z: edge(to).z, action: playInfo?.play || 'run', o: playInfo?.sing ? { sing: true } : undefined, guest: true });
    } else {
      scene.attach(actor.person.group); // ブランコに乗っている人は降りる
      actor.person.group.position.y = 0;
      actor.person.group.rotation.set(0, actor.person.group.rotation.y, 0);
      if (actor.dog) actor.dog.visible = false;
      if (actor.leash) actor.leash.visible = false;
    }
    actor.called = { pose: playInfo?.play || POSES[calls.length % POSES.length], o: playInfo?.sing ? { sing: true } : {} };
    go(actor, to, false);
    actor.called.back = false;
    actor.called.still = still; // 動きを出さないときは、呼んだ姿のまま
    if (!stood) actor.called.wait = 0.5; // 立ち上がってから走る
    if (still) actor.called.start = -1e4;
    if (!calls.includes(actor)) calls.push(actor);
    return actor;
  }
  /** スタジオとライブ。楽器の場所へ入って、着いたらそのまま演奏する */
  function join(entry, actor, still, { play, sing }) {
    for (const other of replaced({ play, sing }, actor)) dismiss(other, still);
    const action = { action: play, o: { sing } };
    const stood = !actor;
    if (stood) actor = add(entry, { ...action, x: 0, z: 0, guest: true });
    else Object.assign(actor.place, action);
    const { group } = actor.person;
    if (stood) group.position.set(actor.place.x, 0, actor.place.z);
    view.welcome(actor);
    actor.place.guest = false;
    const to = view.home(actor).setY(0);
    if (stood) {
      const from = edge(to);
      group.position.set(from.x, level(from.x, from.z), from.z);
    } else scene.attach(group);
    actor.called = { pose: play, o: { sing } };
    go(actor, to, false);
    Object.assign(actor.called, { back: true, still });
    if (still) actor.called.start = -1e4;
    if (!calls.includes(actor)) calls.push(actor);
    return actor;
  }
  /** play（sing なら歌も）で入るときに帰る人。同じ楽器の人は帰る。ギターは2人まで */
  function replaced({ play, sing }, self) {
    const here = actors.filter((a) => a !== self && !a.called?.leaving);
    const out = here.filter((a) => (play !== 'gt' && a.place.action === play) || (sing && (a.place.action === 'vo' || a.place.o?.sing)));
    if (play === 'gt') {
      const guitars = here.filter((a) => a.place.action === 'gt' && !out.includes(a));
      out.push(...guitars.slice(0, Math.max(0, guitars.length - 1)));
    }
    return out;
  }
  function dismiss(actor, still = false) {
    const i = calls.indexOf(actor);
    if (i >= 0) calls.splice(i, 1);
    if (actor.dog) actor.dog.visible = false;
    if (actor.leash) actor.leash.visible = false;
    if (still) return remove(actor);
    scene.attach(actor.person.group); // ブランコなど部屋の子にいる人を切り離す
    actor.person.group.rotation.set(0, actor.person.group.rotation.y, 0);
    go(actor, edge(actor.person.group.position), true);
  }
  /** ポーズの後。呼ばれただけの人は部屋の居場所を決め（view.welcome）、そこへ移動する */
  function goBack(actor, t) {
    if (actor.place.guest) {
      view.welcome(actor);
      actor.place.guest = false;
    }
    const from = actor.person.group.getWorldPosition(V()).setY(0);
    // 動く居場所は、着くころの位置へ向かう
    let arrive = t;
    let to;
    for (let i = 0; i < 4; i++) {
      to = view.home(actor, arrive);
      arrive = t + Math.hypot(to.x - from.x, to.z - from.z) / RUN;
    }
    actor.called = { from, to, start: t, wait: 0, back: true };
  }
  function after(t) {
    for (const actor of [...actors]) {
      const c = actor.called;
      if (!c) continue;
      c.start ??= t;
      const { group } = actor.person;
      const length = c.from.distanceTo(c.to);
      const passed = t - c.start - c.wait;
      const moved = Math.min(length, Math.max(0, passed) * RUN);
      group.position.lerpVectors(c.from, c.to, length ? moved / length : 1);
      group.position.y = level(group.position.x, group.position.z); // ステージの上は高い
      const rest = passed - length / RUN;
      const running = passed >= 0 && rest < 0;
      group.rotation.y = running ? Math.atan2(c.to.x - c.from.x, c.to.z - c.from.z) : orbit.yaw;
      if (c.leaving && rest >= 0) { remove(actor); continue; }
      if (c.back && rest >= 0) { // 居場所に着いた。ここからは部屋の動き
        actor.called = null;
        view.resume(actor, t);
        continue;
      }
      const action = running ? 'run' : passed < 0 ? 'stand' : rest < 2 ? 'wave' : c.pose;
      // 脚の振りは進んだ距離に合わせる
      pose(actor.person, action, t + actor.i * 0.9, { lookUp: orbit.pitch * 0.45, phase: moved / (STRIDE * 1.5) * PI, ...(running || passed < 0 || rest < 2 ? {} : c.o) });
      if (view.stage && running && !c.leaving && rest < -1) cheerOn(actor, t); // 着く1秒前からは前を向く
      actor.person.shadow.rotation.y = -group.rotation.y;
      if (!c.leaving && !c.back && !c.still && rest >= 2 + STAY) goBack(actor, t);
    }
  }

  /** 手を振りながら、ステージのほうを見る */
  function cheerOn(actor, t) {
    const { bones, group } = actor.person;
    bones.armR.rotation.set(0, -0.5, 1.45);
    bones.foreR.rotation.set(0, 0, 1.0 + Math.sin(t * 8) * 0.3);
    const to = Math.atan2(view.stage.x - group.position.x, view.stage.z - group.position.z) - group.rotation.y;
    bones.head.rotation.y = clamp(Math.atan2(Math.sin(to), Math.cos(to)), -1.3, 1.3);
    actor.person.setMood('smile');
  }

  const head = V();
  const view = {
    scene, camera, actors, extras, add, act, resize, angle, orbit, focus, turn, pan, zoom, recenter, moved, call, dismiss, replaced, after, calls,
    /* 下の3つは、部屋に合わせて置き換える */
    welcome(actor) { // 呼ばれただけの人の居場所。何も無ければ、その場で手を振る
      const p = actor.person.group.position;
      Object.assign(actor.place, { x: p.x, z: p.z, yaw: 0, action: 'wave' });
    },
    home: ({ place }) => V(place.x || 0, place.y || 0, place.z || 0),
    resume(actor) {
      const { group } = actor.person;
      scene.add(group);
      group.position.copy(view.home(actor));
      group.rotation.set(0, actor.place.yaw || 0, 0);
    },
    /** 画面の中の位置（-1〜1）にいる人の entry */
    pick(x, y) {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(x, y), camera);
      let best = null;
      let near = Infinity;
      for (const a of actors) {
        a.person.bones.head.getWorldPosition(head);
        head.y += 0.3;
        const along = head.distanceTo(camera.position);
        // 指でも押せるように、画面の上で 30px 以内も当たりにする。重なるときは手前
        const at = head.clone().project(camera);
        const px = Math.hypot((at.x - x) * screen[0] / 2, (at.y - y) * screen[1] / 2);
        if ((ray.ray.distanceToPoint(head) < 0.62 || px < 30) && along < near) { near = along; best = a.entry; }
      }
      return best;
    },
    ready: () => Promise.all([...actors.map((a) => a.person.ready), actors.some((a) => a.place.action === 'duel') && Items.duelCardReady()]),
    dispose() {
      for (const a of actors) { disposeProps(a.person); a.person.dispose(); }
      for (const object of extras) Items.disposeItem(object);
    },
  };
  return view;
}

/** 楽器を持って呼ばれた人の立ち位置。パートの定位置が埋まっていれば、そのとなり */
function joinBand(view, actor, spots, origin) {
  const play = actor.place.action;
  const o = { sing: !!actor.place.o?.sing };
  const [x, z, yaw] = spots[o.sing && play === 'gt' ? 'vo' : play];
  const free = (px, pz) => view.actors.every((a) => a === actor || a.place.guest || a.called?.leaving || Math.hypot((a.place.x || 0) - px, (a.place.z || 0) - pz) > 0.7);
  const at = [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]
    .map(([dx, dz]) => [origin.x + x + dx, origin.z + z + dz])
    .find(([px, pz]) => free(px, pz));
  const stand = actor.person.group.position;
  const [px, pz] = at || [stand.x, stand.z];
  Object.assign(actor.place, { x: px, y: origin.y, z: pz, yaw, action: play, o });
}

const corners = (x, z0, z1, back = 2.3, front = 2.3) => [V(-x, 0, z1), V(x, 0, z1), V(-x, front, z1), V(x, front, z1), V(-x, 0, z0), V(x, 0, z0), V(-x, back, z0), V(x, back, z0)];

/** すべり台の1周（秒）と、その間の位置・動き */
const SLIDE_LOOP = 9;
function slideStep(actor, t, base, view) {
  const [lx, lz] = base;
  const g = actor.person.group;
  const u = t % SLIDE_LOOP;
  const seat = 0.34; // 座る姿勢のおしりの高さ
  let x;
  let y = 0;
  let z = lz;
  let yaw = PI / 2;
  let action;
  const o = {};
  if (u < 2.6) { // 階段を上る
    const k = u / 2.6;
    x = lerp(-2.3, -0.75, k);
    y = lerp(0, 1.4, clamp(k * 1.1, 0, 1));
    action = 'climb';
    o.phase = u * 6;
  } else if (u < 3.6) { // 上で手を振る
    x = lerp(-0.75, -0.3, clamp((u - 2.6) * 2, 0, 1));
    y = 1.4;
    yaw = 0;
    action = 'wave';
  } else if (u < 5.8) { // すべる
    const k = clamp((u - 4.2) / 1.5, 0, 1) ** 1.6;
    x = lerp(0.05, 2.35, k);
    y = lerp(1.4, 0.25, clamp((x - 0.15) / 2.05, 0, 1)) - seat;
    action = 'slide';
  } else if (u < 6.6) { // 下で跳ねる
    x = 2.7;
    yaw = 0.3;
    action = 'hop';
  } else { // 手前を通って階段へ戻る
    const k = (u - 6.6) / (SLIDE_LOOP - 6.6);
    x = lerp(2.7, -2.3, k);
    z = lz + Math.sin(k * PI) * 1.15;
    yaw = Math.atan2(-5, Math.cos(k * PI) * PI * 1.15);
    action = 'walk';
    o.phase = k * Math.hypot(5, 2.6) / STRIDE * PI;
  }
  g.position.set(lx + x, y, z);
  g.rotation.y = yaw;
  view.act(actor, t, action, o);
  if (action === 'slide') actor.person.bones.head.rotation.y = -0.75; // 顔をこちらへ
  actor.person.shadow.visible = y < 0.05;
}

const MOVERS = ['walk', 'leash', 'run', 'furoshiki', 'bicycle'];

/** people = [{parts, action, seat, like}…]（FaceRooms.parkPlan の結果） */
function parkRoom(people, tall) {
  const layout = PARK[tall ? 'tall' : 'wide'];
  const [z0, z1] = layout.z;
  const view = room({ background: '#cdebf7', shade: ROOM_SHADES.park, points: corners(layout.x, z0, z1, 3.5, 2.0), elevation: layout.elevation, around: true, keep: (x, z) => onLane(layout, x, z) });
  const picnic = people.filter((p) => p.action === 'picnic').length;
  const ground = parkScene(layout, SHADES[ROOM_SHADES.park].cast, picnic > 0);
  const far = farScene();
  view.scene.add(ground, far);
  view.extras.push(ground, far);

  const swings = [-1, 1].map((k) => {
    const pivot = new THREE.Group();
    pivot.position.set(layout.swing[0] + k * SWING.apart, SWING.top, layout.swing[1]);
    const seat = swingSeat();
    pivot.add(seat);
    view.scene.add(pivot);
    view.extras.push(seat);
    return pivot;
  });

  const movers = people.filter((p) => MOVERS.includes(p.action) && !p.bench);
  const bikes = movers.filter((p) => p.action === 'bicycle').length;
  const used = {};
  const next = (key) => (used[key] = (used[key] ?? -1) + 1);
  for (const entry of people) {
    const { action } = entry;
    const place = { action };
    let parent = view.scene;
    if (MOVERS.includes(action) && !entry.bench) {
      place.lap = next(action === 'bicycle' ? 'bike' : 'walker');
    } else if (action === 'swing') {
      const n = next('swing') % 2;
      parent = swings[n];
      Object.assign(place, { y: SWING.seat - SWING.top - 0.34, swing: n });
    } else if (action === 'slide') {
      place.slide = true;
    } else if (action === 'bench' || entry.bench) {
      const n = next('bench') % 2;
      Object.assign(place, { x: layout.bench[0] + (n ? 0.68 : -0.68), z: layout.bench[1] });
      if (action === 'bench') place.action = 'sit';
      else place.o = { seat: SEAT };
    } else if (action === 'picnic') {
      const [px, pz, yaw] = picnic === 1 ? [0, -0.75, 0] : PICNIC_SEATS[entry.seat % PICNIC_SEATS.length];
      Object.assign(place, { x: layout.picnic[0] + px, z: layout.picnic[1] + pz, yaw, o: { food: { 3: 'cake', 6: 'coffee', 7: 'ramen', 8: 'ice', 19: 'tea' }[entry.like], side: px > 0 ? -1 : 1 } });
    } else if (action === 'sleep') {
      const [x, z] = layout.sleep[next('sleep') % layout.sleep.length];
      Object.assign(place, { x, z });
    } else {
      const [x, z] = layout.spots[next('spot') % layout.spots.length];
      Object.assign(place, { x, z, yaw: -x * 0.07 });
    }
    const actor = view.add(entry, place, parent);
    if (action === 'leash') {
      actor.dog = Items.createDog();
      actor.leash = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: '#d2453f' }));
      view.scene.add(actor.dog, actor.leash);
      view.extras.push(actor.dog, actor.leash);
    }
  }

  const hand = V();
  const { path } = layout;
  const lanes = { bike: { ...path, count: bikes, speed: 1.6 }, walk: { ...path, ...layout.walk, count: movers.length - bikes, speed: 1 } };
  /** place の人が回る道 */
  const lane = (place) => {
    const { rx, rz, cz, count, speed } = lanes[place.action === 'bicycle' ? 'bike' : 'walk'];
    return {
      speed,
      along: (a) => ({ x: Math.cos(a) * rx, z: cz + Math.sin(a) * rz }),
      angle: (t) => place.lap * (PI * 2 / (place.count || count)) + t * 1.5 * speed / (rx + rz) + 0.5,
    };
  };
  /* 呼ばれた人は、空いている遊具かベンチ。どれも埋まっていれば道を歩く */
  view.welcome = (actor) => {
    const others = view.actors.filter((a) => a !== actor && !a.place.guest);
    const swing = [0, 1].find((n) => others.every((a) => a.place.swing !== n));
    const sitting = others.filter((a) => a.place.action === 'sit' || a.entry.bench);
    const bench = [-0.68, 0.68].find((dx) => sitting.every((a) => Math.abs(a.place.x - layout.bench[0] - dx) > 0.1));
    let place;
    if (swing !== undefined) place = { action: 'swing', x: 0, y: SWING.seat - SWING.top - 0.34, z: 0, swing };
    else if (others.every((a) => !a.place.slide)) place = { action: 'slide', slide: true };
    else if (bench !== undefined) place = { action: 'sit', x: layout.bench[0] + bench, z: layout.bench[1] };
    else {
      // 歩いている人のあいだに入る
      const count = Math.max(5, lanes.walk.count);
      place = { action: 'walk', lap: others.filter((a) => a.place.guestLap).length + 0.5, count, guestLap: true };
    }
    actor.place = place;
  };
  const still = view.home;
  view.home = (actor, t = 0) => {
    const { place } = actor;
    if (place.lap !== undefined) {
      const l = lane(place);
      const p = l.along(l.angle(t));
      return V(p.x, 0, p.z);
    }
    if (place.slide) return V(layout.slide[0] - 2.3, 0, layout.slide[1]); // 階段の下
    if (place.swing !== undefined) return V(swings[place.swing].position.x, 0, swings[place.swing].position.z);
    return still(actor);
  };
  const stand = view.resume;
  view.resume = (actor, t) => {
    const { place } = actor;
    const { group } = actor.person;
    if (place.swing !== undefined) {
      swings[place.swing].add(group);
      group.position.set(0, place.y, 0);
      group.rotation.set(0, 0, 0);
    } else stand(actor);
    if (place.slide) place.shift = -t; // 階段を上る所から始める
    if (actor.dog) actor.dog.visible = actor.leash.visible = true;
  };
  view.step = (t) => {
    for (const actor of view.actors) {
      if (actor.called) continue; // 呼ばれた人・帰る人は after() で動かす
      const { person, place } = actor;
      if (place.lap !== undefined) {
        const { speed, along, angle: turnAt } = lane(place);
        const angle = turnAt(t);
        const p = along(angle);
        const q = along(angle + 0.02);
        const yaw = Math.atan2(q.x - p.x, q.z - p.z);
        person.group.position.set(p.x, 0, p.z);
        person.group.rotation.y = yaw;
        const phase = t * 1.16 * speed / STRIDE * PI; // 進む速さに合わせて脚を振る
        view.act(actor, t, place.action, { phase });
        if (actor.dog) {
          const side = V(0.2, 0, 0.78).applyAxisAngle(V(0, 1, 0), yaw);
          actor.dog.position.copy(person.group.position).add(side);
          actor.dog.rotation.y = yaw;
          actor.dog.userData.walk(phase * 1.5);
          hand.copy(person.hand('R'));
          const collar = V(0, 0.33, 0.14).applyAxisAngle(V(0, 1, 0), yaw).add(actor.dog.position);
          actor.leash.position.copy(hand);
          actor.leash.scale.y = hand.distanceTo(collar);
          actor.leash.quaternion.setFromUnitVectors(V(0, 1, 0), collar.sub(hand).normalize());
        }
      } else if (place.slide) {
        slideStep(actor, t + (place.shift ?? 3.8), layout.slide, view);
      } else if (place.swing !== undefined) {
        const lean = Math.sin(t * 1.9 + place.swing * 1.7) * 0.42;
        swings[place.swing].rotation.x = lean;
        view.act(actor, t, 'swing', { lookUp: view.angle * 0.45 + lean * 0.5 });
        for (const s of ['L', 'R']) person.bones[`shin${s}`].rotation.x = 0.8 - lean * 1.6;
        person.shadow.visible = false;
      } else {
        view.act(actor, t, place.action, place.o);
      }
    }
  };
  return view;
}

/** 1組ぶんの立ち位置 [x, z, 向き]。画面に向かって左がベース、右がギター */
const BAND_SPOTS = { dr: [0, -1.5, 0], vo: [0, 1.25, 0], gt: [1.85, 0.3, -0.3], ba: [-1.85, 0.3, 0.3], key: [2.1, -1.55, -0.35] };
/** 床に置ける好きなもの [作る関数, 持ち上げる高さ]。スタジオとライブでは足元に置く */
const PLACED = { 2: [Items.createCat, 0], 3: [Items.createCake, 0.01], 4: [Items.createBundle, 0.2], 6: [Items.createCoffee, 0.07], 13: [Items.createBall, 0.13], 15: [Items.createBouquet, 0.14], 19: [Items.createTea, 0.06] };
function putLike(s, like, x, y, z) {
  if (!PLACED[like]) return;
  const [make, lift] = PLACED[like];
  s.take(make(), x, y + lift, z, -0.3);
}
/* 縦長の画面では、前後に広く並んで画面を使う */
const STUDIO_SPOTS = { dr: [0, -2.7, 0], key: [1.35, -1.2, -0.35], gt: [1.45, 1.3, -0.3], ba: [-1.45, 0.2, 0.3], vo: [-0.25, 2.4, 0] };
const PARTS0 = FaceParts.normalize({});

/** 部屋にいつもある機材。だれも使っていない楽器も置いておく */
function gear(s, o, spots, roles, look, ampX) {
  const [dx, dz] = spots.dr;
  if (!roles.has('dr')) s.take(Items.createDrums(look.kit), o.x + dx, o.y, o.z + dz);
  if (!roles.has('vo')) {
    const [vx, vz] = spots.vo;
    s.take(Items.createMicStand(), o.x + vx, o.y, o.z + vz + 0.53);
    s.take(Items.createMic(), o.x + vx, o.y + 0.98, o.z + vz + 0.47);
  }
  if (!roles.has('key')) {
    const [kx, kz, yaw] = spots.key;
    const keys = Items.createKeyboard(PARTS0);
    const { width } = keys.userData;
    for (const [mesh, y] of [[keys, 0.6], [Items.createStand(PARTS0.kbStand, width, 0.57), 0]]) {
      mesh.geometry.rotateY(yaw);
      s.take(mesh, o.x + kx, o.y + y, o.z + kz + 0.35);
    }
  }
  for (const role of ['gt', 'ba']) {
    const [x, z] = spots[role];
    const side = Math.sign(x);
    const ax = o.x + side * ampX;
    const az = o.z + z - 1.0;
    s.take(Items.createAmp(role === 'gt' ? 'stack' : 'bass'), ax, o.y, az, -side * 0.45);
    if (roles.has(role)) Items.cable(s, [o.x + x, o.z + z], [ax, az + 0.2], [o.x + x + side * 0.55, o.z + z + 0.2], o.y);
  }
}
/** 弾きながら歌う人か（真ん中のマイクでギターを持つ） */
const singsWithGuitar = (m) => m.role === 'vo' && m.play === 'gt';

/** 1部屋に1組。band = [{person: entry, role, play, sing}…]（FaceRooms.bands の1つ）、side = 何番目の部屋か（壁とドラムの色が変わる） */
function studioRoom({ band, side }, tall) {
  const look = Items.STUDIO_LOOKS[side % Items.STUDIO_LOOKS.length];
  const spots = tall ? STUDIO_SPOTS : BAND_SPOTS;
  const back = tall ? -3.6 : -2.7;
  const view = room({ background: '#d9cfe0', shade: ROOM_SHADES.studio, points: corners(tall ? 2.45 : 3.1, back, tall ? 3.1 : 2.3, 2.3, 1.9), elevation: tall ? 36 : 28 });
  const s = scenery();
  view.kit = look.kit;
  Items.buildStudio(s, look, back - 0.5, tall
    ? { door: -1.45, clock: -0.5, board: 0.45, speakers: [-2.35, 2.2] }
    : { door: -2.3, clock: -1.3, rack: -1.25, board: 1.0, stools: -3.35, speakers: [-3.2, 2.5] }, spots.dr);
  // 真ん中で弾きながら歌う人は、リードと別の一体型のアンプにつなぐ
  const front = band.some(singsWithGuitar);
  const [cx, cz] = tall ? [-2.05, 1.35] : [3.75, -1.0];
  if (front || !tall) s.take(Items.createAmp('clean'), cx, 0, cz, tall ? 0.45 : -0.4);
  if (front) Items.cable(s, [spots.vo[0], spots.vo[1]], [cx, cz + 0.2], tall ? [-1.3, 2.5] : [2.6, 1.5]);
  gear(s, { x: 0, y: 0, z: 0 }, spots, new Set(band.flatMap((m) => [m.role, ...(singsWithGuitar(m) ? [] : [m.play]), ...(m.sing ? ['vo'] : [])])), look, tall ? 2.15 : 2.75);
  for (const { person, role, play, sing } of band) {
    const [x, z, yaw] = spots[role];
    view.add(person, { x, z, yaw, action: play, o: { sing } });
    putLike(s, person.like, x + (x > 0 ? 0.62 : -0.62), 0, z + 0.45);
  }
  const fixed = s.build(0);
  view.scene.add(fixed);
  view.extras.push(fixed);
  view.step = (t) => { for (const a of view.actors) view.act(a, t, a.place.action, a.place.o); };
  view.music = true;
  view.welcome = (actor) => joinBand(view, actor, spots, { x: 0, y: 0, z: 0 });
  return view;
}

/** stage = {band: [{person, role, play, sing}…], crowd: [entry…]}（FaceRooms.stage の結果） */
function liveRoom({ band, crowd }, tall) {
  const top = tall ? 0.8 : 0.45;
  const center = tall ? { x: 0, z: -4.4 } : { x: -4.1, z: -0.3 };
  const cols = tall ? 4 : 5;
  const rows = Math.max(1, Math.ceil(crowd.length / cols));
  const seat = (i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = (col - (cols - 1) / 2) * (tall ? 1.55 : 1.3) + (row % 2 ? 0.3 : -0.3) + (tall ? 0 : 3.6);
    const z = (tall ? -0.4 : -2.4) + row * 1.65;
    return { x, z, yaw: tall ? (x < 0 ? 2.1 : -2.1) : -1.05 };
  };
  const half = tall ? 3.4 : 7.2;
  const front = tall ? Math.max(2.9, -0.4 + (rows - 1) * 1.65 + 0.5) : 3.2;
  const view = room({ background: '#3a3160', shade: ROOM_SHADES.live, points: corners(tall ? 3.15 : half, center.z - 2.2, front, 3.0 + top, 1.7), elevation: tall ? 40 : 30, level: (x, z) => (Math.abs(x - center.x) < 3.1 && z < center.z + 2.05 ? top : 0) });
  const s = scenery();
  s.add(new THREE.PlaneGeometry(140, 140).rotateX(-PI / 2), '#4b4266');
  s.box(6.2, top, 4.3, center.x, top / 2, center.z - 0.1, '#7a5a48');
  s.box(6.2, 0.07, 0.07, center.x, top, center.z + 2.05, '#f1c232');
  const wall = center.z - 2.4;
  s.box(100, 18, 0.2, 0, 9, wall, '#453a66');
  for (let x = -2.9; x <= 2.9; x += 0.58) s.box(0.3, 3.6, 0.1, center.x + x, top + 1.8, wall + 0.14, '#a4485a');
  s.rod(V(center.x - 3.1, top + 3.4, center.z - 0.6), V(center.x + 3.1, top + 3.4, center.z - 0.6), 0.05, '#2b2b36');
  const beams = builder();
  ['#ff8fb4', '#ffd45e', '#7fd4ff', '#b59bff'].forEach((c, i) => {
    const x = center.x - 2.4 + i * 1.6;
    s.add(cylinder(0.1, 0.16, 0.24, V(x, top + 3.25, center.z - 0.6), 10), '#2b2b36');
    s.ball(0.1, x, top + 3.12, center.z - 0.6, c);
    beams.add(new THREE.ConeGeometry(0.75, 3.1, 16, 1, true).translate(x, top + 1.57, center.z - 0.6), c);
    s.add(new THREE.CircleGeometry(0.75, 20).rotateX(-PI / 2).translate(x, top + 0.006, center.z - 0.6), '#c9a88a');
  });
  const beam = new THREE.Mesh(beams.build(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.19, depthWrite: false }));
  view.scene.add(beam);
  view.extras.push(beam);
  for (const { person, role, play, sing } of band) {
    const [x, z, yaw] = BAND_SPOTS[role];
    view.add(person, { x: center.x + x, y: top, z: center.z + z, yaw: yaw + (tall ? 0 : 0.2), action: play, o: { sing } });
    if (role === 'gt' || role === 'ba') s.take(Items.createAmp(role === 'gt' ? 'stack' : 'bass'), center.x + x * 1.42, top, center.z - 1.2, x < 0 ? 0.4 : -0.4);
    putLike(s, person.like, center.x + x + (x > 0 ? 0.62 : -0.62), top, center.z + z + 0.45);
  }
  if (band.some(singsWithGuitar)) {
    s.take(Items.createAmp('clean'), center.x - 1.4, top, center.z - 1.6, 0.25);
    Items.cable(s, [center.x, center.z + 1.25], [center.x - 1.4, center.z - 1.4], [center.x - 0.8, center.z + 0.5], top);
  }
  crowd.forEach((person, i) => {
    const p = seat(i);
    view.add(person, { ...p, action: ['hop', 'cheer', 'wave', 'hop', 'stand'][i % 5] });
    putLike(s, person.like, p.x + 0.45, 0, p.z + 0.4);
  });
  // 客が少ない日は、顔の無い影の観客を後ろ姿で足す（部員ではない）
  for (let i = crowd.length; i < cols * 3; i++) {
    const p = seat(i);
    const h = 0.92 + ((i * 7) % 5) * 0.05;
    const color = i % 2 ? '#211c38' : '#282142';
    s.add(cylinder(0.17, 0.27, h * 0.75, V(p.x, h * 0.375, p.z), 12), color);
    s.ball(0.3, p.x, h * 0.75 + 0.26, p.z, color);
    if (i % 3 === 0) s.rod(V(p.x + 0.18, h * 0.6, p.z), V(p.x + 0.38, h + 0.4, p.z - 0.1), 0.055, color);
  }
  // ステージの上の電球
  for (let x = -3; x <= 3; x += 0.5) s.ball(0.055, center.x + x, top + 3.55 + Math.abs(Math.sin(x * 2)) * 0.08, center.z - 0.6, ['#ffd45e', '#ff8fb4', '#7fd4ff'][Math.round(x * 2 + 6) % 3]);
  const fixed = s.build(0);
  view.scene.add(fixed);
  view.extras.push(fixed);
  view.step = (t) => { for (const a of view.actors) view.act(a, t * (1 + (a.i % 3) * 0.04), a.place.action, a.place.o); };
  view.music = true;
  view.stage = center;
  view.welcome = (actor) => joinBand(view, actor, BAND_SPOTS, { x: center.x, y: top, z: center.z });
  return view;
}

/* ----- シークレットルーム（夜の小さな部屋） ----- */
const SECRET = {
  wide: {
    half: 5.4, z: [-3.4, 3.7], elevation: 32,
    spots: [['sofa', 0, -2.3, 0], ['sofa', -1.35, -2.3, 0.1], ['sofa', 1.35, -2.3, -0.1], ['floor', -2.3, -0.4, 0.9], ['floor', 2.3, -0.4, -0.9], ['floor', -1.3, 1.1, 0.4], ['floor', 1.3, 1.1, -0.4], ['floor', 0, 2.2, 0],
      ['stand', -3.6, -1.7, 0.5], ['stand', 3.6, -1.7, -0.5], ['stand', -3.6, 1.3, 0.6], ['stand', 3.6, 1.3, -0.6],
      ['stand', -5.0, -1.0, 0.7], ['stand', 5.0, -1.0, -0.7], ['stand', -4.9, 2.4, 0.6], ['stand', 4.9, 2.4, -0.6], ['floor', -3.0, 2.7, 0.4], ['floor', 3.0, 2.7, -0.4], ['floor', -1.2, 3.4, 0.2], ['floor', 1.2, 3.4, -0.2]],
  },
  tall: {
    half: 2.9, z: [-4.2, 5.5], elevation: 44,
    spots: [['sofa', 0, -3.0, 0], ['sofa', -1.3, -3.0, 0.1], ['sofa', 1.3, -3.0, -0.1], ['floor', -1.6, -1.1, 0.8], ['floor', 1.6, -1.1, -0.8], ['floor', -1.5, 0.8, 0.5], ['floor', 1.5, 0.8, -0.5], ['floor', 0, 1.7, 0],
      ['stand', -2.1, 2.6, 0.4], ['stand', 2.1, 2.6, -0.4], ['stand', -0.8, 3.7, 0.1], ['stand', 0.9, 3.7, -0.1],
      ['stand', -2.3, -2.0, 0.6], ['stand', 2.3, -2.0, -0.6], ['floor', -0.5, -0.3, 0.2], ['floor', 0.9, 3.0, -0.3], ['stand', -2.2, 4.4, 0.3], ['stand', 2.2, 4.4, -0.3], ['floor', -0.9, 4.8, 0.2], ['floor', 0.6, 5.3, -0.2]],
  },
};
const SOFA = 0.42;
/** 好きなものから、座る場所に合う過ごし方を決める */
function secretAction(kind, like, i) {
  const calm = { 2: 'cat', 3: 'cake', 6: 'coffee', 7: 'ramen', 8: 'ice', 9: 'read', 10: 'phone', 11: 'camera', 12: 'game', 15: 'flower', 16: 'guitar', 17: 'twitter', 18: 'duel', 19: 'tea' }[like];
  if (kind === 'stand') return calm && calm !== 'cat' ? calm : ['wave', 'stand', 'camera'][i % 3];
  if (kind === 'sofa') return calm && calm !== 'cat' ? calm : 'sit';
  return calm || ['floor', 'picnic'][i % 2];
}

/** people = [entry…]。先頭が自分。self = 飾るギターの持ち主の parts */
function secretRoom(people, tall, self) {
  const layout = SECRET[tall ? 'tall' : 'wide'];
  const { half } = layout;
  const [z0, z1] = layout.z;
  const view = room({ background: '#231e38', shade: ROOM_SHADES.secret, warm: true, points: corners(half, z0, z1, 3.0, 2.0), elevation: layout.elevation });
  const s = scenery();
  s.add(new THREE.PlaneGeometry(140, 140).rotateX(-PI / 2), '#8a6350');
  const wall = z0 - 0.3;
  s.box(100, 18, 0.2, 0, 9, wall - 0.1, '#6e5a7c');
  // 夜空の窓
  const wy = 2.7;
  s.box(2.9, 1.9, 0.05, 0, wy, wall + 0.02, '#f4ead8');
  s.box(2.7, 1.7, 0.05, 0, wy, wall + 0.05, '#1f2a55');
  for (let i = 0; i < 22; i++) s.ball(0.022, -1.25 + ((i * 53) % 50) / 20, wy - 0.7 + ((i * 29) % 28) / 20, wall + 0.09, '#fff6c2');
  s.add(new THREE.CircleGeometry(0.24, 20).translate(0.75, wy + 0.4, wall + 0.092), '#ffe9a0');
  s.add(new THREE.CircleGeometry(0.21, 20).translate(0.66, wy + 0.45, wall + 0.094), '#1f2a55');
  s.box(0.06, 1.7, 0.03, 0, wy, wall + 0.1, '#f4ead8');
  // ラグ・ソファ・低いテーブル
  s.add(new THREE.CircleGeometry(2.6, 40).rotateX(-PI / 2).translate(0, 0.006, -0.2), '#c96f6a');
  s.add(new THREE.CircleGeometry(2.1, 40).rotateX(-PI / 2).translate(0, 0.008, -0.2), '#e3a48c');
  const sz = layout.spots[0][2];
  s.box(4.3, 0.2, 0.9, 0, SOFA - 0.12, sz - 0.05, '#5f8f8a');
  s.box(4.3, 0.75, 0.24, 0, 0.72, sz - 0.55, '#4f7d79');
  for (const k of [-1, 1]) s.box(0.28, 0.62, 1.0, k * 2.2, 0.36, sz - 0.1, '#4f7d79');
  const tz = -0.55;
  s.add(cylinder(0.72, 0.72, 0.08, V(0, 0.34, tz), 28), '#c98f5c');
  s.add(cylinder(0.12, 0.3, 0.32, V(0, 0.16, tz), 12), '#8f6238');
  s.take(Items.createCoffee(), -0.3, 0.45, tz + 0.15);
  s.take(Items.createOnigiri(), 0.15, 0.43, tz - 0.1);
  s.take(Items.createCake(), 0.32, 0.38, tz + 0.22, 0, 0.8);
  // 灯り
  const lx = half - 0.7;
  s.add(cylinder(0.24, 0.28, 0.05, V(lx, 0.03, z0 + 0.3), 16), '#3a3442');
  s.rod(V(lx, 0, z0 + 0.3), V(lx, 2.0, z0 + 0.3), 0.03, '#3a3442');
  s.add(new THREE.CylinderGeometry(0.24, 0.44, 0.45, 18, 1, true).translate(lx, 2.15, z0 + 0.3), '#ffdd9a');
  s.ball(0.14, lx, 2.05, z0 + 0.3, '#fff6c2');
  // 立てかけたギター（自分の楽器の色と形）
  const guitar = Items.createGuitar(self || people[0].parts);
  guitar.geometry.rotateZ(0.12);
  s.take(guitar, -half + 0.6, 0.34, z0 + 0.35, 0.3, 1.25);
  for (const k of [-1, 1]) s.rod(V(-half + 0.6 + k * 0.2, 0, z0 + 0.5), V(-half + 0.6, 0.45, z0 + 0.25), 0.02, '#3a3442');
  const fixed = s.build(0);
  view.scene.add(fixed);
  view.extras.push(fixed);
  const glow = new THREE.PointLight('#ffc070', 5, 8, 1.6);
  glow.position.set(lx, 1.9, z0 + 0.8);
  view.scene.add(glow);

  const placeAt = (i, like) => {
    const [kind, x, z, yaw] = layout.spots[i];
    const action = secretAction(kind, like, i);
    const o = {};
    if (kind === 'sofa') o.seat = SOFA;
    if (action === 'picnic') o.side = x > 0 ? -1 : 1;
    else if (kind === 'floor' && action !== 'floor' && action !== 'cat') o.seat = 0.04;
    return { x, z, yaw, action, o, spot: i };
  };
  people.forEach((person, i) => view.add(person, placeAt(i, person.like)));
  view.step = (t) => { for (const a of view.actors) view.act(a, t, a.place.action, a.place.o); };
  const basic = view.welcome;
  view.welcome = (actor) => {
    const taken = new Set(view.actors.map((a) => a.place.spot));
    const i = layout.spots.findIndex((_, n) => !taken.has(n));
    if (i < 0) basic(actor);
    else Object.assign(actor.place, placeAt(i, actor.entry.like));
  };
  return view;
}

/* ----- ラーメン屋 ----- */
const COUNTER = 0.68; // 丼を置く高さ
/**
 * 席。[x, z, 向き]。手前のカウンター → 奥のカウンター → テーブルの順に座る（少ない日は手前だけになる）。
 * 客はカウンターの向こうに座ってこちらを向くので、顔と丼が見える
 */
function ramenSeats(tall) {
  const xs = tall ? [-0.55, 0.55, -1.65, 1.65] : [-0.55, 0.55, -1.65, 1.65, -2.75, 2.75];
  const rows = [1.6, -0.7];
  const tables = tall ? [[-1.15, -2.9], [1.15, -2.9], [-1.15, -4.9], [1.15, -4.9]] : [[-1.9, -3.0], [1.9, -3.0]];
  const seats = rows.flatMap((z) => xs.map((x) => [x, z, 0]));
  seats.push(...tables.flatMap(([x, z]) => [[x - 0.62, z, 1.1], [x + 0.62, z, -1.1]]));
  return { rows, tables, seats: seats.slice(0, 16), perRow: xs.length, width: Math.abs(xs[xs.length - 1]) };
}

/** 店員。部員の顔とは違う作りの飾りの人 */
function shopkeeper() {
  const b = builder();
  b.add(cylinder(0.24, 0.3, 0.9, V(0, 0.45, 0), 14), '#f6f3ea');
  b.add(box(0.36, 0.5, 0.03, V(0, 0.34, 0.29)), '#2f4a6a');
  b.add(cylinder(0.3, 0.3, 0.52, V(0, 1.18, 0), 16), '#e9c39b');
  b.add(cylinder(0.31, 0.31, 0.16, V(0, 1.42, 0), 16), '#2f4a6a');
  for (const x of [-0.1, 0.1]) b.add(box(0.11, 0.025, 0.02, V(x, 1.24, 0.3)), '#2b2b30');
  b.add(box(0.26, 0.05, 0.03, V(0, 1.08, 0.3)), '#4a3326');
  for (const x of [-0.31, 0.31]) b.add(rod(V(x * 0.75, 0.82, 0), V(x, 0.62, 0.26), 0.065), '#f6f3ea');
  return new THREE.Mesh(b.build(), material);
}

/** people = [{parts, action}…] */
function ramenRoom(people, tall) {
  const layout = ramenSeats(tall);
  const used = layout.seats.slice(0, Math.max(2, Math.min(people.length, layout.seats.length)));
  const rows = layout.rows.slice(0, Math.ceil(used.length / layout.perRow));
  const tables = layout.tables.slice(0, Math.max(0, Math.ceil((used.length - layout.perRow * 2) / 2)));
  // 座っている席が入る大きさに寄せる
  const half = Math.max(tall ? 1.9 : 3.2, ...used.map(([x]) => Math.abs(x) + 0.7));
  const z0 = Math.min(...used.map(([, z]) => z)) - 1.1;
  const z1 = rows[0] + 1.2;
  const view = room({ background: '#3b2620', shade: ROOM_SHADES.ramen, warm: true, points: corners(half, z0, z1, 2.5, 1.1), elevation: tall ? 32 : 28 });
  const s = scenery();
  s.add(new THREE.PlaneGeometry(140, 140).rotateX(-PI / 2), '#8d6a4e');
  const wall = z0 - 0.4;
  s.box(100, 18, 0.2, 0, 9, wall - 0.1, '#e8d3ac');
  s.box(100, 0.8, 0.05, 0, 0.4, wall + 0.02, '#7a4a32');
  // のれんと提灯
  s.rod(V(-1.7, 2.75, wall + 0.2), V(1.7, 2.75, wall + 0.2), 0.04, '#5a3a28');
  for (let i = 0; i < 4; i++) {
    const x = -1.23 + i * 0.82;
    s.box(0.77, 0.75, 0.04, x, 2.36, wall + 0.18, '#b8362f');
    s.ball(0.1, x, 2.38, wall + 0.2, '#fff2d8');
  }
  for (const x of [-half + 0.25, half - 0.25]) {
    s.ball(0.3, x, 2.3, wall + 0.4, '#e0533a');
    for (const y of [2.03, 2.57]) s.add(cylinder(0.15, 0.15, 0.08, V(x, y, wall + 0.4), 14), '#2b2226');
  }
  // 厨房の寸胴
  const pots = [-half + 0.55, -half + 1.45].map((x) => [x, wall + 0.6]);
  for (const [x, z] of pots) {
    s.add(cylinder(0.4, 0.38, 0.9, V(x, 0.65, z), 20), '#aab0b8');
    s.add(cylinder(0.36, 0.36, 0.02, V(x, 1.11, z), 20), '#d9a24e');
    s.box(0.9, 0.2, 0.9, x, 0.1, z, '#4a4448');
  }
  const stool = (to, x, z) => {
    to.add(cylinder(0.25, 0.25, 0.09, V(x, SOFA - 0.06, z), 16), '#c0453b');
    to.add(cylinder(0.05, 0.14, SOFA - 0.1, V(x, (SOFA - 0.1) / 2, z), 8), '#4a3a34');
  };
  const glass = (x, z) => { s.add(cylinder(0.055, 0.045, 0.15, V(x, COUNTER + 0.075, z), 10), '#bfe4f2'); };
  const spice = (x, z) => {
    for (const [dx, c] of [[-0.08, '#c0453b'], [0.02, '#3a3430'], [0.12, '#e9dfc8']]) s.add(cylinder(0.04, 0.045, 0.14, V(x + dx, COUNTER + 0.07, z), 10), c);
  };
  // 横に長いカウンター
  const long = layout.width * 2 + 1.1;
  for (const z of rows) {
    s.box(long, COUNTER - 0.06, 0.3, 0, (COUNTER - 0.06) / 2, z + 0.62, '#8f5a36');
    s.box(long + 0.1, 0.08, 0.62, 0, COUNTER - 0.04, z + 0.52, '#d9a869');
    spice(0, z + 0.62);
  }
  for (const [x, z] of tables) {
    s.add(cylinder(0.5, 0.5, 0.07, V(x, COUNTER - 0.04, z), 24), '#d9a869');
    s.add(cylinder(0.08, 0.26, COUNTER - 0.08, V(x, (COUNTER - 0.08) / 2, z), 10), '#6b4a3a');
    spice(x, z - 0.2);
  }
  view.seats = layout.seats;
  const steam = []; // 湯気を出す場所
  people.forEach((person, i) => {
    const waiting = i >= layout.seats.length;
    const [x, z, yaw] = waiting ? [half - 0.3, z1, 0] : layout.seats[i];
    if (!waiting) stool(s, x, z);
    const action = waiting ? 'stand' : person.action;
    const o = waiting ? {} : { seat: SOFA, side: i % 2 ? -1 : 1, bowl: 1.55 };
    view.add(person, { x, z, yaw, action, o, spot: waiting ? undefined : i });
    if (waiting) return;
    /** 席の向きに合わせた、手前の位置 */
    const near = (dx, dz) => [x + dx * Math.cos(yaw) + dz * Math.sin(yaw), z - dx * Math.sin(yaw) + dz * Math.cos(yaw)];
    const eats = ['ramen', 'soup', 'gyoza'].includes(action);
    const [bx, bz] = near(-0.17, 0.4);
    if (action === 'talk') s.take(Items.createRamen(), bx, COUNTER, bz, 0, 1.55);
    if (eats || action === 'talk') steam.push([bx, bz]);
    glass(...near(0.4, 0.42));
  });
  const fixed = s.build(0);
  view.scene.add(fixed);
  view.extras.push(fixed);
  const chef = shopkeeper();
  const chefX = -half + 2.3;
  chef.position.set(chefX, 0, wall + 0.55);
  view.scene.add(chef);
  view.extras.push(chef);
  // 湯気（丼ごとに3つ、寸胴に3つ）。まとめて1回で描く
  const places = steam.map(([x, z]) => [x, COUNTER + 0.22, z, 0.55]).concat(pots.map(([x, z]) => [x, 1.2, z, 1]));
  const puffs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.2, depthWrite: false }), places.length * 3);
  view.scene.add(puffs);
  view.extras.push(puffs);
  const m = new THREE.Matrix4();
  view.step = (t) => {
    for (const a of view.actors) view.act(a, t * (1 + (a.i % 3) * 0.05), a.place.action, a.place.o);
    chef.position.x = chefX + Math.sin(t * 0.5) * 0.3;
    places.forEach(([x, y, z, size], i) => {
      for (let j = 0; j < 3; j++) {
        const f = (t * 0.45 + j / 3 + i * 0.17) % 1;
        const k = size * Math.sin(f * PI) * (0.6 + f * 0.5);
        m.makeScale(k, k, k).setPosition(x + Math.sin(f * 7 + i) * 0.06, y + f * 0.55 * (0.6 + size), z);
        puffs.setMatrixAt(i * 3 + j, m);
      }
    });
    puffs.instanceMatrix.needsUpdate = true;
  };
  const basic = view.welcome;
  view.welcome = (actor) => { // 空いている席（カウンターやテーブルがある所）で食べる
    const taken = new Set(view.actors.map((a) => a.place.spot));
    const i = layout.seats.findIndex(([, z], n) => !taken.has(n) && (rows.includes(z) || tables.some(([, tz]) => tz === z)));
    if (i < 0) { basic(actor); return; }
    const [x, z, yaw] = layout.seats[i];
    const seat = scenery();
    stool(seat, x, z);
    const mesh = seat.build(0);
    view.scene.add(mesh);
    view.extras.push(mesh);
    Object.assign(actor.place, { x, z, yaw, action: 'ramen', o: { seat: SOFA, side: i % 2 ? -1 : 1, bowl: 1.55 }, spot: i });
  };
  return view;
}

/** kind = park | studio | live | ramen | secret。data の形は各部屋の関数を参照 */
export function createRoom(kind, data, tall, self) {
  if (kind === 'park') return parkRoom(data, tall);
  if (kind === 'studio') return studioRoom(data, tall);
  if (kind === 'live') return liveRoom(data, tall);
  if (kind === 'ramen') return ramenRoom(data, tall);
  return secretRoom(data, tall, self);
}

/* =========================================================
 *  見る角度の操作
 * ========================================================= */
/**
 * el の上の指とマウスで部屋の見え方を変える。1本指と左ドラッグ = 回す、2本指と右ドラッグ = 見る点を動かす、2本指の開閉とホイール = 近づく・離れる。
 * view() = いまの部屋、changed() = 変えた後。free() が false の間は、ホイールをページのスクロールに使う
 */
export function orbitControls(el, view, changed, free = () => true) {
  const fingers = new Map();
  let travelled = 0;
  const own = (e) => e.target === el || e.target.tagName === 'CANVAS';
  const spread = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  el.addEventListener('pointerdown', (e) => {
    if (!view() || !own(e)) return;
    if (!fingers.size) travelled = 0;
    // 画面の端から始まる指は、戻る操作に残す
    if (e.pointerType === 'touch' && !fingers.size && (e.clientX < 24 || e.clientX > window.innerWidth - 24)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey });
  });
  el.addEventListener('pointermove', (e) => {
    const last = fingers.get(e.pointerId);
    if (!last || !view()) return;
    const rect = el.getBoundingClientRect();
    const before = fingers.size === 2 ? spread() : null;
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    travelled += Math.hypot(dx, dy);
    if (travelled < 8 && !before) return; // 押しただけのときは動かさない
    if (!el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { ...last, x: e.clientX, y: e.clientY });
    if (before) {
      travelled = 99;
      const after = spread();
      view().pan((after.x - before.x) / rect.width, (after.y - before.y) / rect.height);
      if (before.d > 0) view().zoom(after.d / before.d, (after.x - rect.left) / rect.width, (after.y - rect.top) / rect.height);
    } else if (last.pan) view().pan(dx / rect.width, dy / rect.height);
    else view().turn((-dx / rect.width) * PI, (dy / rect.height) * 1.6);
    changed();
  });
  for (const type of ['pointerup', 'pointercancel']) el.addEventListener(type, (e) => fingers.delete(e.pointerId));
  // 動かした後の click は、人を押したことにしない
  el.addEventListener('click', (e) => { if (travelled >= 8 && own(e)) e.stopImmediatePropagation(); }, true);
  el.addEventListener('contextmenu', (e) => { if (own(e)) e.preventDefault(); });
  el.addEventListener('wheel', (e) => {
    if (!view() || !own(e) || !(free() || e.ctrlKey)) return;
    e.preventDefault();
    const rect = el.getBoundingClientRect();
    view().zoom(Math.exp(-e.deltaY / 400), (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
    changed();
  }, { passive: false });
  el.addEventListener('keydown', (e) => {
    if (!view() || e.target !== el) return;
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (arrow && e.shiftKey) view().pan(-arrow[0] * 0.1, -arrow[1] * 0.1);
    else if (arrow) view().turn(arrow[0] * 0.2, -arrow[1] * 0.1);
    else if (e.key === '+' || e.key === ';') view().zoom(1.25);
    else if (e.key === '-') view().zoom(0.8);
    else if (e.key === 'Home') view().recenter();
    else return;
    e.preventDefault();
    changed();
  });
  return { zoom: (factor) => view()?.zoom(factor) };
}

/* =========================================================
 *  1人・1つを見せる
 * ========================================================= */
/** 画面や画像の切り抜き方 [中心の高さ, 縦の幅, 横の幅] */
const FRAMES = {
  stand: [1.02, 2.25, 1.35], portrait: [1.4, 1.5, 1.35], head: [1.42, 1.35, 1.3], face: [1.3, 0.8, 0.95], body: [0.68, 1.05, 1.0],
  keys: [0.95, 2.05, 1.9], strings: [0.68, 0.85, 1.1], board: [0.66, 0.62, 1.15],
  eyes: [1.34, 0.56, 0.74], nose: [1.17, 0.42, 0.55], mouth: [1.06, 0.42, 0.55],
  hair: [1.43, 1.56, 1.45], torso: [0.62, 0.72, 0.9], legs: [0.34, 0.72, 0.9], feet: [0.12, 0.34, 0.5],
};
function single(frame) {
  const scene = new THREE.Scene();
  lights(scene, ROOM_SHADES.preview);
  const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 60);
  let current = frame;
  let size = [1, 1];
  let tallHat = false; // 帽子をかぶっていると背が高くなる
  const resize = (width, height) => {
    size = [width, height];
    camera.aspect = width / height;
    let [y, h, w] = FRAMES[current];
    if (tallHat && (current === 'stand' || current === 'portrait' || current === 'hair')) { y += 0.11; h += 0.3; }
    const dist = Math.max(h, w / camera.aspect) / 2 / Math.tan(11 * DEG);
    camera.position.set(0, y + dist * 0.09, dist);
    camera.lookAt(0, y, 0);
    camera.updateProjectionMatrix();
  };
  return { scene, camera, resize, setFrame(next) { current = next; resize(...size); }, setHat(on) { if (on !== tallHat) { tallHat = on; resize(...size); } } };
}

/** 1人を映す。view.turn = 回す角度（ラジアン）、view.action = 姿勢の名前。setPerson(parts) で作り直す */
export function createPreview(frame = 'stand', detail = 1) {
  const view = single(frame);
  let person = null;
  let pending = null;
  view.turn = 0;
  view.action = 'stand';
  /** 絵の準備ができてから入れ替える（顔の無い一瞬を出さない） */
  view.setPerson = (parts) => {
    const next = createPerson(parts, ['blink', 'smile'], { shade: ROOM_SHADES.preview, detail });
    pending = next;
    return next.ready.then(() => {
      if (pending !== next) { next.dispose(); return false; }
      if (person) { disposeProps(person); person.dispose(); }
      person = next;
      view.scene.add(next.group);
      view.setHat(next.parts.hat > 0 && next.parts.hat < 5);
      return true;
    });
  };
  view.step = (t) => {
    if (!person) return;
    person.group.rotation.y = view.turn;
    pose(person, view.action, t, { mood: t % 4.3 < 0.13 ? 'blink' : null });
    person.shadow.rotation.y = -view.turn;
  };
  view.dispose = () => { pending = null; if (person) { disposeProps(person); person.dispose(); person = null; } };
  return view;
}

/** 好きなものの番号 → 見本の形（ギターはその人の楽器） */
const LIKE_ITEMS = [null, Items.createDog, Items.createCat, Items.createCake, Items.createBundle, Items.createBed, Items.createCoffee, Items.createRamen, Items.createIce, Items.createBook, Items.createPhone, Items.createCamera, Items.createConsole, Items.createBall, Items.createBicycle, Items.createBouquet, null, null, null, Items.createTea];
const LIKE_TURN = { 5: -0.3, 9: 0, 10: 2.7, 14: -1.25 };

/** 物を1つだけ映す。画面いっぱいに入る大きさに合わせる。kind = like | gt | ba | key | stand */
export function createThing(kind, parts, number) {
  const scene = new THREE.Scene();
  lights(scene, ROOM_SHADES.preview);
  const camera = new THREE.PerspectiveCamera(22, 1, 0.01, 60);
  let object;
  // 小さい見本なので、楽器の細かさは1で作る（2 は形を作るのに数倍かかり、見た目は変わらない）
  if (kind === 'like') object = number === 16 ? Items.createGuitar(parts) : LIKE_ITEMS[number]();
  else if (kind === 'gt') object = Items.createGuitar(parts);
  else if (kind === 'ba') object = Items.createBass(parts);
  else if (kind === 'stand') object = Items.createStand(number, 0.86, 0.6);
  else object = Items.createKeyboard(parts);
  const turn = new THREE.Group();
  turn.add(object);
  if (kind === 'like' && number !== 16) turn.rotation.set(0.15, LIKE_TURN[number] ?? -0.35, 0);
  else if (kind === 'key') turn.rotation.set(1.0, PI, 0);
  else if (kind === 'stand') turn.rotation.set(0.25, -0.6, 0);
  else if (kind === 'like') turn.rotation.set(0, -0.18, -0.75);
  else turn.rotation.set(0, -0.18, -0.3);
  scene.add(turn);
  turn.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(turn);
  const center = bounds.getCenter(V());
  const size = bounds.getSize(V());
  if (kind === 'gt' || kind === 'ba') { // 形を見分けられるように、胴とネックの根元までを映す
    size.y *= 0.62;
    size.x *= 0.72;
    center.y = bounds.min.y + size.y / 2;
    center.x -= bounds.getSize(V()).x * 0.1;
  }
  return {
    scene,
    camera,
    turn,
    resize(width, height) {
      camera.aspect = width / height;
      const dist = Math.max(size.y, size.x / camera.aspect) * 0.56 / Math.tan(11 * DEG) + size.z / 2;
      camera.position.set(center.x, center.y, center.z + dist);
      camera.lookAt(center);
      camera.updateProjectionMatrix();
    },
    step() {},
    dispose() { Items.disposeItem(object); },
  };
}

/* =========================================================
 *  舞台
 * ========================================================= */
/** WebGL が使えなければ null。opts.onLost = 途中で使えなくなったとき、opts.onResize(幅, 高さ) が true を返せば作り直しは呼ぶ側 */
/** 顔ごとの色で描き直して、顔の正面の点が見えているかを調べる */
function facePoints(view, width, height, renderer) {
  const w = Math.round(width / 2);
  const h = Math.round(height / 2);
  const target = new THREE.WebGLRenderTarget(w, h);
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const ids = new Map(view.actors.map((a, i) => [a.person.face, new THREE.MeshBasicMaterial({ polygonOffset: true, polygonOffsetFactor: -2 })]));
  [...ids.values()].forEach((m, i) => m.color.setRGB((i + 1) / 255, 0, 0));
  const changed = [];
  view.scene.updateMatrixWorld(true);
  view.scene.traverse((o) => {
    if (!o.isMesh && !o.isSprite) return;
    const material = ids.get(o) || (o.isSprite || o.material.transparent ? null : black);
    changed.push([o, o.material, o.visible]);
    if (material) o.material = material;
    else o.visible = false;
  });
  const background = view.scene.background;
  view.scene.background = new THREE.Color(0x000000);
  renderer.setRenderTarget(target);
  renderer.render(view.scene, view.camera);
  const pixels = new Uint8Array(w * h * 4);
  renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
  renderer.setRenderTarget(null);
  view.scene.background = background;
  for (const [o, material, visible] of changed) { o.material = material; o.visible = visible; }
  const at = V();
  const people = view.actors.map((a, i) => {
    const points = [];
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 8; col++) {
        at.copy(headPoint(a.person.parts.shape, lerp(82, 146, row / 4) * DEG, lerp(-44, 44, col / 7) * DEG, 0.004));
        a.person.face.localToWorld(at).project(view.camera);
        const x = (at.x + 1) / 2 * width;
        const y = (1 - at.y) / 2 * height;
        const px = Math.floor(x / 2);
        const py = h - 1 - Math.floor(y / 2);
        const ok = px >= 0 && px < w && py >= 0 && py < h && pixels[(py * w + px) * 4] === i + 1;
        points.push({ x, y, ok });
      }
    }
    return { entry: a.entry, points };
  });
  target.dispose();
  black.dispose();
  ids.forEach((m) => m.dispose());
  return people;
}

export function createStage(opts = {}) {
  let renderer;
  const canvas = document.createElement('canvas');
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch (e) {
    return null;
  }
  let ratio = Math.min(window.devicePixelRatio || 1, 2);
  let last = 0;
  let slow = 0;
  let frames = 0;
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  let view = null;
  let host = null;
  let raf = 0;
  let time = 0;
  let start = 0;
  let visible = true;
  let size = [1, 1];

  const render = () => {
    if (!view) return;
    view.step(time);
    view.after?.(time);
    renderer.render(view.scene, view.camera);
  };
  const fit = () => {
    if (!host || !view) return;
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    size = [w, h];
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    view.resize(w, h);
    render();
  };
  const frame = (now) => {
    start ||= now - time * 1000;
    time = (now - start) / 1000;
    if (!document.querySelector('dialog[open]')) render();
    if (last && now - last > 45) slow++;
    last = now;
    if (++frames === 90) {
      if (slow > 45 && ratio > 1) { ratio = Math.max(1, ratio - 0.5); fit(); }
      frames = slow = 0;
    }
    raf = requestAnimationFrame(frame);
  };
  const run = () => {
    const go = view && !media.matches && visible && !document.hidden;
    if (go && !raf) { start = 0; last = 0; raf = requestAnimationFrame(frame); }
    if (!go && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  const seen = new IntersectionObserver((list) => { visible = list[list.length - 1].isIntersecting; run(); });
  const resized = new ResizeObserver(() => {
    if (!host || !host.clientWidth || (host.clientWidth === size[0] && host.clientHeight === size[1])) return;
    if (opts.onResize?.(host.clientWidth, host.clientHeight) !== true) fit();
  });
  document.addEventListener('visibilitychange', run);
  media.addEventListener('change', () => { run(); render(); });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    cancelAnimationFrame(raf);
    raf = 0;
    view = null;
    opts.onLost?.();
  });

  return {
    canvas,
    render,
    get running() { return raf !== 0; },
    get still() { return media.matches; },
    /**
     * いま映っている画を長辺 long の画像にする。people = [{entry, points: [{x, y, ok}]}]。
     * 点は顔の正面に並べ、ok = その点で顔が見えている（顔ごとに色を分けて描き、隠れていないかを調べる）
     */
    shoot(long = 1600) {
      if (!view || !host) return null;
      const [w, h] = size;
      const k = long / Math.max(w, h);
      const width = Math.round(w * k);
      const height = Math.round(h * k);
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.render(view.scene, view.camera);
      const image = document.createElement('canvas');
      image.width = width;
      image.height = height;
      image.getContext('2d').drawImage(canvas, 0, 0);
      const people = facePoints(view, width, height, renderer);
      fit();
      return { image, people };
    },
    /** element の中に next を映す。null なら止める */
    show(element, next) {
      seen.disconnect();
      resized.disconnect();
      host = element;
      view = next;
      if (element && next) {
        element.prepend(canvas);
        visible = true;
        seen.observe(element);
        resized.observe(element);
        fit();
      }
      run();
    },
    /** next を width×height の画像にする（画面には出さない） */
    snapshot(next, width, height) {
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      next.resize(width, height);
      next.step(0.6);
      renderer.render(next.scene, next.camera);
      const out = document.createElement('canvas');
      out.width = width;
      out.height = height;
      out.getContext('2d').drawImage(canvas, 0, 0);
      fit();
      return out.toDataURL('image/png');
    },
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
  };
}
