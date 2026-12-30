/* =====================================================================
 *  assets/pinball/view.js — ミッドナイトパークの 3D の見た目（three.js）
 * =====================================================================
 *  盤面の (x, y, z) → 画面の世界の (x - 250, z, y - 480)。
 *  スマホで軽くするための約束
 *    ・動かない形は材質ごとに 1 つにまとめる（merge）。影は最初の 1 回だけ作り、球の影は丸い絵で代用する
 *    ・床のランプ・飾りの電球・光のにじみは InstancedMesh で 1 回にまとめて描く
 *    ・光源は増やさない。光って見える所は自分で光る材質と、足し算の光の絵（glow）で出す
 * ===================================================================== */
import * as THREE from '../toon/vendor/three.module.js';
import * as L from './layout.js';
import * as art from './art.js';
import { MISSIONS, SHOTS } from './game.js';

const wx = (x) => x - L.W / 2;
const wz = (y) => y - L.H / 2;
const V = (x, y, z = 0) => new THREE.Vector3(wx(x), z, wz(y));
const TAU = Math.PI * 2;
const LEVELS = ['#ffffff', '#4dc3ff', '#ffd23f', '#ff4f4f'];

/** 形をまとめる（位置・向き・UV だけ） */
function merge(list) {
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const total = parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const a = new Float32Array(total * size);
    let at = 0;
    for (const g of parts) {
      if (g.attributes[name]) a.set(g.attributes[name].array, at);
      at += g.attributes.position.count * size;
    }
    out.setAttribute(name, new THREE.BufferAttribute(a, size));
  }
  return out;
}
const box = (w, h, d, x, y, z, turn = 0) => new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(wx(x), z, wz(y));
const tube = (r1, r2, h, x, y, z, n = 16) => new THREE.CylinderGeometry(r1, r2, h, n).translate(wx(x), z + h / 2, wz(y));
/** 2 点を結ぶ棒 */
function rod(a, b, r, n = 6) {
  const d = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(r, r, d.length(), n);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
/** 盤面の多角形を立ち上げる */
function slab(pts, z0, h) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(wx(x), -wz(y))));
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, z0, 0);
}

export function createView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0c0628');
  const camera = new THREE.PerspectiveCamera(34, 1, 50, 6000);
  const tex = (c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  };

  /* ---------- 映り込み（球と金属に使う） ---------- */
  {
    const room = new THREE.Scene();
    room.background = new THREE.Color('#1a0f3a');
    const panel = (color, k, w, h, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      room.add(m);
    };
    panel('#ffffff', 9, 6, 3, 0, 9, 3);
    panel('#ff5aa0', 5, 4, 6, -10, 3, 0);
    panel('#3fd0ff', 5, 4, 6, 10, 3, 0);
    panel('#ffcf5a', 4, 10, 2, 0, 4, -10);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(room, 0.03).texture;
    pmrem.dispose();
  }
  const hemi = new THREE.HemisphereLight('#a9b8ff', '#34114a', 1.1);
  const sun = new THREE.DirectionalLight('#fff0d8', 2.3);
  sun.position.set(-260, 700, 180);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 620, bottom: -620, near: 100, far: 1600 });
  sun.shadow.bias = -0.0008;
  scene.add(hemi, sun);

  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0, envMapIntensity: 0.7, ...o });
  const lit = (color, k = 1.5) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });
  const chrome = mat('#dfe6f5', { metalness: 1, roughness: 0.18, envMapIntensity: 1.3 });
  const gold = mat('#ffc247', { metalness: 0.9, roughness: 0.28, envMapIntensity: 1.1 });
  const add = (geo, material, shadow = true) => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = shadow;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };

  /* ---------- 床・枠・壁 ---------- */
  const floorTex = tex(art.floor());
  const floorMat = mat('#ffffff', { map: floorTex, emissiveMap: floorTex, emissive: '#ffffff', emissiveIntensity: 0.42, roughness: 0.28, envMapIntensity: 0.35 });
  const floor = add(new THREE.PlaneGeometry(L.W, L.H).rotateX(-Math.PI / 2), floorMat, false);
  floor.position.y = 0;

  const WALL_H = 26;
  const byKind = { outer: [], wall: [], guide: [], rubber: [], sling: [], post: [], gate: [] };
  const caps = { outer: [], wall: [], guide: [], rubber: [], sling: [], post: [], gate: [] };
  for (const wall of L.walls) {
    const w = { ...wall, y1: Math.min(956, wall.y1), y2: Math.min(956, wall.y2) }; // 手前の枠からはみ出さない
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    const turn = -Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
    const [x, y] = [(w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2];
    const thin = w.kind === 'gate' ? 1.5 : w.r;
    byKind[w.kind].push(box(len, WALL_H, thin * 2, x, y, WALL_H / 2, turn), tube(thin, thin, WALL_H, w.x1, w.y1, 0, 10), tube(thin, thin, WALL_H, w.x2, w.y2, 0, 10));
    caps[w.kind].push(box(len, 2, thin * 1.5, x, y, WALL_H + 1, turn));
  }
  const wallLook = {
    outer: [mat('#3b1550', { roughness: 0.35 }), '#ffcf5a'],
    wall: [mat('#22338f', { roughness: 0.25 }), '#4de3ff'],
    guide: [mat('#7a164f', { roughness: 0.25 }), '#ff5aa0'],
    rubber: [mat('#e9e4f5', { roughness: 0.7 }), '#ffffff'],
    sling: [mat('#ff3f7f', { roughness: 0.5 }), '#ff8ab5'],
    post: [gold, '#fff1b0'],
    gate: [chrome, '#ffffff'],
  };
  const neon = [];
  for (const [kind, [material, color]] of Object.entries(wallLook)) {
    add(merge(byKind[kind]), material);
    const m = lit(color, 1.15);
    neon.push([m, m.color.clone()]);
    add(merge(caps[kind]), m, false);
  }
  // 手前の化粧板。落ちた球はこの下に入る
  const apron = [[[14, 912], [150, 940], [172, 961], [14, 961]], [[454, 912], [318, 940], [296, 961], [454, 961]]];
  add(merge(apron.map((p) => slab(p, 26, 4))), mat('#b3164f', { roughness: 0.25, emissive: '#b3164f', emissiveIntensity: 0.25 }));
  add(merge(apron.map(([a, b, c]) => merge([rod(V(...a, 31), V(...b, 31), 2), rod(V(...b, 31), V(...c, 31), 2)]))), gold, false);
  // 台の外枠（木の箱）。角の三角は盤面の外なので一段高い花壇にする
  const wood = mat('#4a1230', { roughness: 0.3 });
  add(merge([
    box(16, 60, L.H + 30, 2, L.H / 2, 12), box(16, 60, L.H + 30, 500, L.H / 2, 12), box(L.W + 16, 60, 16, 251, 0, 12), box(L.W + 16, 60, 18, 251, L.H + 10, -8),
  ]), wood);
  add(merge([box(5, 4, L.H + 30, 2, L.H / 2, 43), box(5, 4, L.H + 30, 500, L.H / 2, 43), box(L.W + 8, 4, 5, 251, 0, 43)]), gold);
  const corner = (side) => {
    const pts = [[side ? 494 : 8, 4]];
    for (let i = 0; i <= 12; i++) {
      const a = side ? (Math.PI / 2) * (i / 12) : Math.PI / 2 + (Math.PI / 2) * (1 - i / 12);
      pts.push([L.ARC.x + (L.ARC.rx + 3) * Math.cos(a), L.ARC.y - (L.ARC.ry + 3) * Math.sin(a)]);
    }
    return slab(pts, 0, 24);
  };
  add(merge([corner(0), corner(1)]), mat('#155b45', { roughness: 0.9 }));
  add(merge(L.DECKS.map((d) => slab(d, 0, 24))), mat('#3a2a86', { roughness: 0.4 }));
  add(merge(L.SLINGS.map((s) => slab(s, 20, 5))), mat('#ff2f6f', { roughness: 0.2, transparent: true, opacity: 0.8 }), false);

  /* ---------- バンパー = サーカスのテント ---------- */
  const bumpers = L.BUMPERS.map((b) => {
    const g = new THREE.Group();
    g.position.copy(V(b.x, b.y));
    const base = new THREE.Mesh(new THREE.CylinderGeometry(b.r - 3, b.r, 20, 28).translate(0, 10, 0), mat('#f6f1ff', { roughness: 0.3 }));
    const ringMat = lit('#ffffff', 1.4);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(b.r + 1, 3, 8, 32).rotateX(Math.PI / 2).translate(0, 12, 0), ringMat);
    const roofMat = mat('#ffffff', { roughness: 0.45, emissive: '#ffffff', emissiveIntensity: 0.2 });
    const roof = new THREE.Group();
    roof.add(
      new THREE.Mesh(new THREE.CylinderGeometry(4, b.r + 4, 18, 24, 1, true).translate(0, 30, 0), roofMat),
      new THREE.Mesh(new THREE.ConeGeometry(4, 10, 12).translate(0, 43, 0), roofMat),
      new THREE.Mesh(new THREE.SphereGeometry(3, 10, 8).translate(0, 50, 0), gold),
    );
    g.add(base, ring, roof);
    if (b.r < 20) g.scale.y = 0.62; // 手前の小さいテントは、奥の道を隠さない高さにする
    g.traverse((m) => { m.castShadow = true; });
    scene.add(g);
    return { ringMat, roofMat, roof, hit: 0 };
  });
  const roofTex = LEVELS.map((c, i) => tex(art.stripes(['#e2325f', '#1d6ff2', '#ff9d1c', '#7a0f1f'][i], i === 3 ? '#ff6a4d' : '#fff6e0')));

  /* ---------- 坂（コースターのレール） ---------- */
  const railMats = [];
  L.rails.forEach((r, k) => {
    const color = k ? '#38e08a' : '#ff4a4a';
    const pts = r.pts.map((p) => V(p[0], p[1], p[2]));
    const across = pts.map((p, i) => { // レールの左右の向き（輪の中でも水平のまま）
      const a = pts[Math.max(0, i - 6)];
      const b = pts[Math.min(pts.length - 1, i + 6)];
      const v = new THREE.Vector3(-(b.z - a.z), 0, b.x - a.x);
      return v.lengthSq() > 1 ? v.normalize() : new THREE.Vector3(1, 0, 0);
    });
    const end = pts.length - 1;
    const parts = [];
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3(pts.filter((_, i) => i % 3 === 0 || i === end)
        .map((p, i) => p.clone().addScaledVector(across[Math.min(end, i * 3)], side * 13).add(new THREE.Vector3(0, 6, 0))));
      parts.push(new THREE.TubeGeometry(curve, 170, 2.1, 6));
    }
    for (let i = 14; i < pts.length; i += 3) {
      parts.push(rod(pts[i].clone().addScaledVector(across[i], -13), pts[i].clone().addScaledVector(across[i], 13), 1.2, 5));
    }
    const m = mat(color, { metalness: 0.5, roughness: 0.25, emissive: color, emissiveIntensity: 0.25 });
    railMats.push(m);
    add(merge(parts), m);
    // 支柱（盤面のじゃまにならない壁ぎわだけ）
    const poles = [];
    for (let i = 40; i < pts.length - 6; i += 9) {
      const [x, y] = r.pts[i];
      if (x < 60 || (y < 75 && x > 320)) poles.push(rod(new THREE.Vector3(pts[i].x, 0, pts[i].z), pts[i], 1.4, 6));
    }
    add(merge(poles), chrome, false);
    // 登りの板（透ける樹脂）
    const pos = [];
    const n = r.apex * 8 + 4;
    for (let i = 0; i < n; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const q = (p, v, s, h = 0) => [p.x + v.x * 15 * s, p.y + h, p.z + v.z * 15 * s];
      const quad = (A, B, C, D) => pos.push(...A, ...B, ...C, ...B, ...D, ...C);
      quad(q(a, across[i], -1), q(a, across[i], 1), q(b, across[i + 1], -1), q(b, across[i + 1], 1));
    }
    const sheet = new THREE.BufferGeometry();
    sheet.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sheet.computeVertexNormals();
    add(sheet, new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.42, side: THREE.DoubleSide, roughness: 0.1, emissive: color, emissiveIntensity: 0.25, depthWrite: false }), false);
  });

  /* ---------- 乗り物と建物 ---------- */
  const toys = {}; // 復旧すると明るくなる材質
  const toyMat = (key, color, k = 1) => {
    const m = mat(color, { emissive: color, emissiveIntensity: 0.05 });
    (toys[key] ||= []).push([m, k]);
    return m;
  };
  const board = (str, w, h, x, y, z, bg, fg, tilt = -0.5) => {
    const t = tex(art.sign(str, w, h, bg, fg));
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 3), [gold, gold, gold, gold,
      new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.75, roughness: 0.5 }), gold]);
    m.position.copy(V(x, y, z));
    m.rotation.x = tilt;
    scene.add(m);
    return m;
  };
  // メリーゴーランド（スピナーに合わせて回る）
  const carousel = new THREE.Group();
  carousel.position.copy(V(94, 312, 24));
  {
    const roof = new THREE.Mesh(new THREE.ConeGeometry(25, 14, 20).translate(0, 31, 0), toyMat('carousel', '#ffffff', 0.5));
    roof.material.map = tex(art.stripes('#ff5aa0', '#fff2c9', 10));
    const horses = [];
    const poles = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const [x, z] = [Math.cos(a) * 17, Math.sin(a) * 17];
      poles.push(new THREE.CylinderGeometry(0.8, 0.8, 24, 5).translate(x, 13, z));
      horses.push(new THREE.BoxGeometry(4, 5, 9).rotateY(-a).translate(x, 11 + (i % 2) * 4, z), new THREE.BoxGeometry(3, 6, 3).rotateY(-a).translate(x - Math.sin(a) * 5, 15 + (i % 2) * 4, z + Math.cos(a) * 5));
    }
    carousel.add(roof, new THREE.Mesh(new THREE.CylinderGeometry(23, 24, 4, 24), gold), new THREE.Mesh(merge(poles), gold), new THREE.Mesh(merge(horses), toyMat('carousel', '#fff6ff', 0.5)),
      new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 24, 12).translate(0, 13, 0), toyMat('carousel', '#ff9d3c')));
    carousel.traverse((m) => { m.castShadow = true; });
    scene.add(carousel);
  }
  // お化け屋敷
  {
    const wall = mat('#40306e', { roughness: 0.8 });
    add(merge([box(44, 34, 24, 382, 311, 41), box(14, 52, 14, 366, 306, 50), box(12, 42, 12, 400, 306, 45)]), wall);
    add(merge([new THREE.ConeGeometry(13, 24, 4).rotateY(Math.PI / 4).translate(wx(366), 88, wz(306)), new THREE.ConeGeometry(11, 20, 4).rotateY(Math.PI / 4).translate(wx(400), 76, wz(306)),
      new THREE.ConeGeometry(28, 18, 4).rotateY(Math.PI / 4).translate(wx(382), 66, wz(311))]), mat('#1d1240', { roughness: 0.5 }));
    const windows = toyMat('ghost', '#a6ff4d', 1.6);
    add(merge([box(5, 8, 1, 373, 323.5, 44), box(5, 8, 1, 391, 323.5, 44), box(5, 7, 1, 366, 313.5, 62), box(4, 6, 1, 400, 312.5, 56)]), windows, false);
    add(new THREE.TorusGeometry(15, 3, 8, 20, Math.PI).translate(wx(383), 6, wz(326)), toyMat('ghost', '#b04dff', 1.2), false);
  }
  // 射的の屋台
  {
    const awning = toyMat('gallery', '#ffffff', 0.5);
    awning.map = tex(art.stripes('#1fa2ff', '#ffffff', 8));
    add(box(46, 3, 20, 82, 346, 38).rotateX(0), awning);
    add(merge([box(3, 38, 3, 62, 352, 19), box(3, 38, 3, 102, 352, 19)]), gold);
  }
  // 入口の看板（台から台へ渡す）
  board('TICKET', 118, 18, L.MID, 322, 58, '#5a0f3c', '#ffe27a');
  add(merge([box(170, 4, 4, L.MID, 320, 47), box(4, 26, 4, 152, 320, 36), box(4, 26, 4, 316, 320, 36)]), gold);
  // 花壇の木とテント
  {
    const leaves = [];
    const trunks = [];
    for (const [x, y, s] of [[24, 24, 1], [48, 18, 0.8], [22, 56, 0.8], [78, 16, 0.7], [478, 24, 1], [454, 18, 0.8], [480, 58, 0.8], [424, 16, 0.7]]) {
      trunks.push(tube(2, 3, 12, x, y, 24, 6));
      leaves.push(new THREE.ConeGeometry(11 * s, 22 * s, 7).translate(wx(x), 42, wz(y)), new THREE.ConeGeometry(8 * s, 18 * s, 7).translate(wx(x), 54, wz(y)));
    }
    add(merge(trunks), mat('#5b3420'));
    add(merge(leaves), mat('#2fae6e', { roughness: 0.8 }));
  }

  // 観覧車（盤面の奥に立つ）
  const wheel = new THREE.Group();
  const WHEEL_R = 112;
  wheel.position.set(0, 112, -575);
  {
    const frame = [];
    for (const z of [-9, 9]) {
      for (const r of [WHEEL_R, WHEEL_R * 0.62]) frame.push(new THREE.TorusGeometry(r, 2.4, 6, 48).translate(0, 0, z));
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        frame.push(rod(new THREE.Vector3(0, 0, z), new THREE.Vector3(Math.cos(a) * WHEEL_R, Math.sin(a) * WHEEL_R, z), 1.4, 5));
      }
    }
    wheel.add(new THREE.Mesh(merge(frame), toyMat('wheel', '#ff66b0', 0.8)), new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 28, 16).rotateX(Math.PI / 2), gold));
    scene.add(wheel);
    const legs = [];
    for (const s of [-1, 1]) for (const z of [-20, 20]) legs.push(rod(new THREE.Vector3(s * 80, -90, -575 + z), new THREE.Vector3(0, 112, -575 + z), 4, 8));
    add(merge(legs), chrome, false);
  }
  const cabins = new THREE.InstancedMesh(new THREE.SphereGeometry(11, 12, 10), mat('#ffffff', { roughness: 0.3, emissive: '#ffffff', emissiveIntensity: 0.12 }), 12);
  scene.add(cabins);
  const skyMesh = new THREE.Mesh(new THREE.PlaneGeometry(1500, 750), new THREE.MeshBasicMaterial({ map: tex(art.sky()), toneMapped: false }));
  skyMesh.position.set(0, 130, -900);
  scene.add(skyMesh);

  /* ---------- 動く部品 ---------- */
  const targets = (list, color, face, letters) => list.map((t, i) => {
    const len = Math.hypot(t.x2 - t.x1, t.y2 - t.y1);
    const flat = Math.abs(t.y2 - t.y1) < 1;
    const m = new THREE.Mesh(new THREE.BoxGeometry(flat ? len : 7, 26, flat ? 7 : len), mat(color, { emissive: color, emissiveIntensity: 0.35, roughness: 0.3 }));
    m.position.copy(V((t.x1 + t.x2) / 2, (t.y1 + t.y2) / 2, 13));
    if (letters) {
      const top = new THREE.Mesh(new THREE.PlaneGeometry(24, 18), new THREE.MeshBasicMaterial({ map: tex(art.sign(letters[i], 24, 18, '#5a1200', '#ffe27a')) }));
      top.rotation.set(-Math.PI / 2, 0, 0);
      top.position.set(face * -14, 13.6, 0);
      m.add(top);
    }
    m.castShadow = false;
    scene.add(m);
    return m;
  });
  const drops = targets(L.DROPS, '#ff9d1c', 1, ['S', 'H', 'O', 'W']);
  const cellsMesh = targets(L.CELLS, '#59e04a', -1, ['⚡', '⚡', '⚡']);
  const gallery = targets([L.GALLERY], '#ff4f8b', 1)[0];
  {
    const c = new THREE.Mesh(new THREE.CircleGeometry(11, 24), new THREE.MeshBasicMaterial({ map: tex(art.sign('◎', 24, 24, '#ffffff', '#e2325f', '#e2325f')) }));
    c.position.set(0, 4, 4);
    gallery.add(c);
  }
  const marks = L.TARGETS.map((t, i) => { // LUCK と提灯の的
    const color = i < 4 ? '#19d3a2' : '#ff5a36';
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(t.x2 - t.x1, t.y2 - t.y1), 24, 7), mat(color, { emissive: color, emissiveIntensity: 0.35, roughness: 0.3 }));
    m.position.copy(V((t.x1 + t.x2) / 2, (t.y1 + t.y2) / 2, 12));
    m.rotation.y = -Math.atan2(t.y2 - t.y1, t.x2 - t.x1);
    scene.add(m);
    return m;
  });
  const spinners = L.SPINNERS.map((s) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(38, 22, 2), mat('#ffe27a', { metalness: 0.6, roughness: 0.25, emissive: '#ffb52e', emissiveIntensity: 0.3 }));
    m.position.copy(V((s.x1 + s.x2) / 2, s.y, 22));
    scene.add(m);
    return m;
  });

  const flippers = L.FLIPPERS.map((f) => {
    const s = new THREE.Shape();
    const r0 = L.FLIP_R + 1;
    const r1 = L.FLIP_R - 2.5;
    s.absarc(0, 0, r0, Math.PI / 2, -Math.PI / 2, false);
    s.lineTo(f.len, -r1);
    s.absarc(f.len, 0, r1, -Math.PI / 2, Math.PI / 2, false);
    s.lineTo(0, r0);
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 15, bevelEnabled: true, bevelSize: 1, bevelThickness: 1.5, bevelSegments: 2 }).rotateX(-Math.PI / 2).translate(0, 4, 0), mat('#fff6ea', { roughness: 0.35 }));
    const band = new THREE.Mesh(body.geometry.clone().scale(1.015, 0.42, 1.14).translate(0, 5, 0), mat('#ff2f55', { roughness: 0.55, emissive: '#ff2f55', emissiveIntensity: 0.25 }));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 4, 16).translate(0, 22, 0), gold);
    g.add(body, band, cap);
    g.position.copy(V(f.x, f.y));
    scene.add(g);
    return g;
  });

  const plunger = new THREE.Group();
  {
    const coil = [];
    for (let i = 0; i <= 90; i++) coil.push(new THREE.Vector3(Math.cos(i * 0.6) * 8, 12 + Math.sin(i * 0.6) * 8, 14 + i * 0.62));
    plunger.add(new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 6, 18).rotateX(Math.PI / 2).translate(0, 12, 8), mat('#ff3b4e', { roughness: 0.3 })),
      new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 160, 1.4, 5), chrome));
    plunger.position.copy(V(L.PLUNGER.x, L.PLUNGER.y + 6));
    scene.add(plunger);
  }

  const ghost = new THREE.Group();
  {
    const pts = [[0, 46], [9, 44], [15, 37], [18, 27], [19, 12], [21, 2]].map(([x, y]) => new THREE.Vector2(x, y));
    const skin = mat('#f2f4ff', { emissive: '#9fb4ff', emissiveIntensity: 0.7, transparent: true, opacity: 0.93, side: THREE.DoubleSide });
    const eye = new THREE.MeshBasicMaterial({ color: '#170a33' });
    ghost.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 22), skin));
    for (const x of [-6, 6]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(3.4, 10, 8), eye);
      e.scale.y = 1.4;
      e.position.set(x, 33, 14);
      ghost.add(e);
    }
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(3.6, 10, 8), eye);
    mouth.position.set(0, 23, 17);
    ghost.add(mouth);
    ghost.visible = false;
    scene.add(ghost);
  }

  /* ---------- 穴 ---------- */
  for (const [h, color] of [[L.BOOTH, '#ffd34d'], [L.HAUNT, '#b04dff'], ...Object.values(L.MIRRORS).map((m) => [m, '#4de3ff'])]) {
    const hole = new THREE.Mesh(new THREE.CircleGeometry(h.r - 2, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#030108' }));
    hole.position.copy(V(h.x, h.y, 0.6));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(h.r, 2.4, 8, 32).rotateX(Math.PI / 2), lit(color, 1.3));
    rim.position.copy(V(h.x, h.y, 1.5));
    scene.add(hole, rim);
  }

  /* ---------- 球 ---------- */
  const glowTex = tex(art.glow());
  const ballGeo = new THREE.SphereGeometry(L.BALL_R, 28, 20);
  const ballMat = mat('#ffffff', { metalness: 0.85, roughness: 0.12, envMapIntensity: 2.6, emissive: '#8fa3d8', emissiveIntensity: 0.35 });
  const auraMat = new THREE.SpriteMaterial({ map: glowTex, color: '#8fd8ff', transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false });
  const shadowMat = new THREE.MeshBasicMaterial({ map: glowTex, color: '#000000', transparent: true, opacity: 0.75, depthWrite: false });
  const balls = Array.from({ length: 8 }, () => {
    const ball = new THREE.Mesh(ballGeo, ballMat);
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(38, 38).rotateX(-Math.PI / 2), shadowMat);
    shade.renderOrder = 1;
    ball.scale.setScalar(1.12); // 小さい画面で見失わないよう、見た目だけ少し大きくする
    const aura = new THREE.Sprite(auraMat);
    aura.scale.setScalar(62);
    aura.position.y = -14; // 球の後ろに置き、金属の色を消さない
    ball.add(aura);
    scene.add(ball, shade);
    return { ball, shade };
  });

  /* ---------- ランプと光 ---------- */
  const lamps = [];
  const lamp = (x, y, r, color, on, z = 0.8) => lamps.push({ x, y, r, color: new THREE.Color(color), on, z, now: 0 });
  const on = (g, key) => g.mission !== null && g.mission.key === key; // その任務で狙う部品は点滅させる
  const blink = (t, speed = 7) => (Math.sin(t * speed) > 0 ? 1 : 0.12);
  L.LANES.forEach((l, i) => lamp(l.x, l.y, 9, '#ffe27a', (g, t) => (g.lanes[i] ? 1 : g.skill === i && g.waiting ? blink(t, 10) : 0)));
  const arrowRow = (key, x0, y0, x1, y1, color) => {
    for (let i = 0; i < 4; i++) {
      const k = i / 3;
      lamp(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, 8 - i, color, (g, t) => (g.laneShots[key] ? (Math.floor(t * 9) % 4 === i ? 1 : 0.35) : g.boost > 0 ? 0.8 * blink(t, 12) : g.comboLeft > 0 ? 0.3 * blink(t, 12) : 0.08));
    }
  };
  arrowRow('orbitL', 46, 462, 36, 408, '#4de3ff');
  arrowRow('rampL', 150, 492, 130, 424, '#ff5a5a');
  arrowRow('rampR', 318, 492, 338, 424, '#5dff9b');
  arrowRow('orbitR', 416, 456, 430, 408, '#4de3ff');
  MISSIONS.forEach((m, i) => {
    const [x, y] = art.iconAt(i);
    lamp(x, y, 16, '#ffd34d', (g, t) => (g.fixed[i] ? 0.55 : g.pick === i ? (g.mission ? blink(t, 9) * 0.8 : 0.35 + 0.3 * Math.sin(t * 4)) : 0));
  });
  [2, 3, 4, 5].forEach((n, i) => lamp(162 + i * 48, 782, 15, '#ff5ae0', (g, t) => (g.fieldX >= n ? (g.fieldX === n && g.fieldLeft < 6 ? blink(t) : 0.9) : 0)));
  L.DROPS.forEach((d, i) => lamp(76, (d.y1 + d.y2) / 2, 7, '#ff9d1c', (g) => (g.drops[i] ? 0.12 : 1)));
  L.CELLS.forEach((d, i) => lamp(396, (d.y1 + d.y2) / 2, 7, '#8dff7a', (g, t) => (on(g, 'plant') || (g.mission && g.power < 35) ? blink(t, 12) : g.cellsHit[i] ? 1 : 0.12)));
  L.STARS.forEach((s, i) => lamp(s.x, s.y, 13, '#ffe27a', (g, t) => (g.stars[i] ? 1 : 0.06 + 0.06 * Math.sin(t * 3 + i))));
  L.TARGETS.forEach((d, i) => {
    const [x, y] = i < 4 ? art.LUCK_AT[i] : art.LANTERN_AT[i - 4];
    const key = i < 4 ? 'lottery' : 'fireworks';
    lamp(x, y, 15, i < 4 ? '#5dffc8' : '#ff7a4d', (g, t) => (on(g, key) ? blink(t, 9) : g.targets[i] ? 1 : 0.08));
  });
  for (const m of Object.values(L.MIRRORS)) {
    lamp(m.x, m.y, 26, '#4de3ff', (g, t) => (g.lucky || on(g, 'mirror') ? blink(t, 12) : g.cool.mirrorLow > 0 ? 0 : 0.35));
  }
  lamp(...art.FRENZY_AT, 20, '#ff8a5a', (g, t) => (g.frenzy > 0 ? (g.frenzy < 5 ? blink(t, 12) : 1) : 0));
  for (let i = 0; i < 4; i++) { // 売り場への矢印。任務を始められるときに流れる
    lamp(L.MID, 512 - i * 26, 8 - i, '#ffd34d', (g, t) => (g.hurry > 0 || (!g.mission && !g.parade) ? (Math.floor(t * 7) % 4 === i ? 1 : 0.25) : 0.05));
  }
  lamp(30, 836, 10, '#ff2020', (g) => (g.kickback ? 1 : 0.05));
  lamp(438, 836, 10, '#ffb52e', (g) => (g.relaunch ? 1 : 0.05));
  lamp(66, 745, 8, '#8dff7a', (g, t) => (g.boost > 0 ? blink(t, 12) : 0.2));
  lamp(402, 745, 8, '#8dff7a', (g, t) => (g.boost > 0 ? blink(t, 12) : 0.2));
  lamp(L.BOOTH.x, L.BOOTH.y, 30, '#ffd34d', (g, t) => (g.hurry > 0 ? blink(t, 14) : !g.mission && !g.parade ? 0.45 + 0.35 * Math.sin(t * 5) : 0));
  lamp(L.HAUNT.x, L.HAUNT.y, 30, '#b04dff', (g, t) => (g.multi ? (g.multi.super ? blink(t, 14) : 0) : 0.3));
  for (let i = 0; i < 3; i++) lamp(369 + i * 14, 412, 5, '#d6b3ff', (g) => (g.haunt > i ? 1 : 0.1));
  for (let i = 0; i < 3; i++) lamp(68 + i * 14, 412, 5, '#ff8ab5', (g, t) => (g.hurry > 0 ? blink(t, 14) : g.galleryHits > i ? 1 : 0.1));
  lamp(L.MID, 830, 12, '#12b85a', (g, t) => (g.saveLeft > 0 ? (g.saveLeft < 4 ? blink(t, 12) : 0.9) : 0));
  // 飾りの電球（外周とレール）。任務・マルチボールで流れ方が変わる
  const chase = (n) => (g, t) => {
    if (g.blackout > 0) return 0;
    const fast = g.multi ? 16 : g.mission ? 8 : 3;
    return (n + Math.floor(t * fast)) % 3 === 0 ? 1 : 0.18;
  };
  const bulbColor = ['#ffcf5a', '#ff5aa0', '#4de3ff'];
  for (let i = 0; i <= 24; i++) {
    const a = Math.PI + (Math.PI * i) / 24;
    lamp(L.ARC.x + L.ARC.rx * Math.cos(a), L.ARC.y + L.ARC.ry * Math.sin(a), 3.6, bulbColor[i % 3], chase(i), 31);
  }
  for (let i = 0; i < 17; i++) {
    lamp(2, 230 + i * 43, 3.6, bulbColor[i % 3], chase(i), 47);
    lamp(500, 230 + i * 43, 3.6, bulbColor[i % 3], chase(i), 47);
  }
  L.rails.forEach((r, k) => {
    for (let s = r.apexS; s < r.length - 40; s += 34) {
      const [x, y, z] = L.railAt(r, s);
      lamp(x + (k ? 14 : 13), y, 3, k ? '#a8ffcf' : '#ffc0a8', (g, t) => ((g.isFixed('coaster') ? 0.7 : 0.12) + (Math.floor(t * 10 - s / 34) % 6 === 0 ? 0.4 : 0)), z + 9);
    }
  });
  const bulbs = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), lamps.length);
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), lamps.length);
  const M = new THREE.Matrix4();
  lamps.forEach((l, i) => {
    const p = V(l.x, l.y, l.z);
    bulbs.setMatrixAt(i, M.makeScale(l.r, 1, l.r).setPosition(p));
    halos.setMatrixAt(i, M.makeScale(l.r * 2.6, 1, l.r * 2.6).setPosition(p.x, p.y + 0.4, p.z));
    bulbs.setColorAt(i, l.color);
    halos.setColorAt(i, l.color);
  });
  bulbs.renderOrder = halos.renderOrder = 2;
  bulbs.frustumCulled = halos.frustumCulled = false;
  scene.add(bulbs, halos);

  // 当たったときの光（しばらくして消える）
  const flashes = Array.from({ length: 14 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    s.visible = false;
    scene.add(s);
    return { s, life: 0, size: 0 };
  });
  let nextFlash = 0;
  function flash(x, y, color, size = 90, z = 20) {
    const f = flashes[nextFlash = (nextFlash + 1) % flashes.length];
    f.s.position.copy(V(x, y, z));
    f.s.material.color.set(color);
    f.size = size;
    f.life = 1;
    f.s.visible = true;
  }

  // 火花と花火
  const N = 420;
  const spark = { pos: new Float32Array(N * 3), col: new Float32Array(N * 3), vel: new Float32Array(N * 3), life: new Float32Array(N), base: new Float32Array(N * 3), at: 0 };
  spark.pos.fill(-9999);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(spark.pos, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(spark.col, 3));
  const sparkPoints = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ size: 15, map: glowTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  sparkPoints.frustumCulled = false;
  scene.add(sparkPoints);
  const C = new THREE.Color();
  function burst(x, y, color, n = 12, speed = 160, z = 16) {
    C.set(color);
    for (let i = 0; i < n; i++) {
      const k = spark.at = (spark.at + 1) % N;
      const a = Math.random() * TAU;
      const b = Math.acos(Math.random() * 2 - 1);
      const v = speed * (0.4 + Math.random() * 0.6);
      spark.pos.set([wx(x), z, wz(y)], k * 3);
      spark.vel.set([Math.cos(a) * Math.sin(b) * v, Math.abs(Math.cos(b)) * v, Math.sin(a) * Math.sin(b) * v], k * 3);
      spark.base.set([C.r, C.g, C.b], k * 3);
      spark.life[k] = 1;
    }
  }
  const rockets = [];
  function fireworks(n) { for (let i = 0; i < n; i++) rockets.push(i * 0.28 + Math.random() * 0.2); }

  /* ---------- 大きさ ---------- */
  let shake = 0;
  let sway = 0;
  const home = new THREE.Vector3();
  const aim = new THREE.Vector3(0, 0, -8);
  let ratio = 1;
  function resize(width, height, dpr = ratio) {
    ratio = dpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.clearViewOffset();
    camera.aspect = width / height;
    // 台の四隅と観覧車の上が入るまで下がる
    const dir = new THREE.Vector3(0, Math.sin(0.99), Math.cos(0.99));
    const corners = [V(-6, 970, 0), V(508, 970, 0), V(-8, 0, 40), V(508, 0, 40)];
    const wheelTop = new THREE.Vector3(0, wheel.position.y + WHEEL_R + 4, wheel.position.z);
    const fits = (d) => {
      camera.position.copy(aim).addScaledVector(dir, d);
      camera.lookAt(aim);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      return corners.every((c) => { const p = c.clone().project(camera); return Math.abs(p.x) <= 1 && p.y >= -1 && p.y <= 0.86; }) && wheelTop.clone().project(camera).y <= 0.95;
    };
    let lo = 600;
    let hi = 5000;
    // 上に観覧車の分をあけるので、見る点を少しずつ奥へずらして一番近い位置を探す
    let best = [Infinity, 0];
    for (let z = -260; z <= 40; z += 20) {
      aim.set(0, 0, z);
      [lo, hi] = [500, 5000];
      while (hi - lo > 4) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
      if (hi < best[0]) best = [hi, z];
    }
    aim.z = best[1];
    fits(best[0]);
    // 横幅で決まったときに余る高さは、上の観覧車に回す（手前の端を画面の下端に合わせる）
    const low = Math.min(...corners.map((c) => c.clone().project(camera).y));
    camera.setViewOffset(width, height, 0, ((-0.985 - low) / 2) * height, width, height);
    home.copy(camera.position);
  }

  /** 盤面の点が画面のどこか（0〜1） */
  function project(x, y, z = 30) {
    const p = V(x, y, z).project(camera);
    return [(p.x + 1) / 2, (1 - p.y) / 2];
  }

  /* ---------- 毎フレーム ---------- */
  const dummy = new THREE.Object3D();
  let bumperShown = -1;
  let time = 0;
  function draw(g, dt, pull) {
    time += dt;
    const dark = g.blackout > 0 ? 0.12 : 1;
    hemi.intensity += (1.1 * dark - hemi.intensity) * Math.min(1, dt * 10);
    sun.intensity += (2.3 * dark - sun.intensity) * Math.min(1, dt * 10);
    floorMat.emissiveIntensity += (0.42 * dark - floorMat.emissiveIntensity) * Math.min(1, dt * 10);
    for (const [m, c] of neon) m.color.copy(c).multiplyScalar(dark < 1 ? 0.1 : g.multi ? 1 + 0.5 * Math.sin(time * 14) : 1);

    balls.forEach(({ ball, shade }, i) => {
      const b = g.balls[i];
      ball.visible = shade.visible = !!b && b.mode !== 'held';
      if (!ball.visible) return;
      ball.position.copy(V(b.x, b.y, b.z + L.BALL_R));
      if (b.mode === 'plunger') ball.position.z += pull * 34;
      shade.position.set(ball.position.x + 4, 1.2, ball.position.z + 2);
      shade.scale.setScalar(1 + b.z / 90);
    });
    g.flippers.forEach((f, i) => { flippers[i].rotation.y = -f.a; });
    plunger.position.z = wz(L.PLUNGER.y + 6) + pull * 34;
    drops.forEach((m, i) => { m.position.y += ((g.drops[i] ? 13 : -15) - m.position.y) * Math.min(1, dt * 22); });
    for (const m of [...cellsMesh, ...marks, gallery]) m.scale.lerp(ONE, Math.min(1, dt * 12));
    for (const m of spinners) m.rotation.x = g.spinAngle * TAU;
    carousel.rotation.y += dt * (0.25 + g.spin * 0.35 + (g.isFixed('carousel') ? 0.8 : 0));
    ghost.visible = g.ghostOn;
    if (g.ghostOn) {
      ghost.position.copy(V(g.ghostX, L.GHOST.y, 3 + Math.sin(time * 5) * 3));
      ghost.rotation.y = Math.cos(time * 1.3) * 0.5;
      ghost.scale.lerp(ONE, Math.min(1, dt * 8));
    }
    if (bumperShown !== g.bumperLv) {
      bumperShown = g.bumperLv;
      for (const b of bumpers) {
        b.roofMat.map = b.roofMat.emissiveMap = roofTex[bumperShown];
        b.roofMat.needsUpdate = true;
        b.ringMat.color.set(LEVELS[bumperShown]).multiplyScalar(1.3);
      }
    }
    for (const b of bumpers) {
      b.hit = Math.max(0, b.hit - dt * 6);
      b.roof.position.y = -b.hit * 9;
      b.roofMat.emissiveIntensity = (g.isFixed('circus') ? 0.55 : 0.2) * dark + b.hit * 1.6;
    }
    MISSIONS.forEach((m, i) => {
      const running = g.mission && g.mission.key === m.key;
      const k = dark < 1 ? 0 : g.fixed[i] || g.parade > 0 ? 0.9 : running ? 0.45 + 0.4 * Math.sin(time * 8) : 0.12;
      for (const [material, power] of toys[m.key] || []) material.emissiveIntensity = k * power;
      if (m.key === 'coaster') for (const r of railMats) r.emissiveIntensity = 0.1 + k * 0.3;
    });
    wheel.rotation.z += dt * (g.isFixed('wheel') || g.parade > 0 ? 0.5 : 0.12);
    for (let i = 0; i < 12; i++) {
      const a = wheel.rotation.z + (i / 12) * TAU;
      dummy.position.set(Math.cos(a) * WHEEL_R, wheel.position.y + Math.sin(a) * WHEEL_R - 12, wheel.position.z);
      dummy.updateMatrix();
      cabins.setMatrixAt(i, dummy.matrix);
      if (!cabins.userData.painted) cabins.setColorAt(i, C.setHSL(i / 12, 0.85, 0.6));
    }
    cabins.userData.painted = true;
    cabins.instanceMatrix.needsUpdate = true;

    lamps.forEach((l, i) => {
      const want = dark < 1 ? 0 : l.on(g, time);
      l.now += (want - l.now) * Math.min(1, dt * 18);
      bulbs.setColorAt(i, C.copy(l.color).multiplyScalar(l.now * (l.r > 14 ? 0.22 : l.r > 9 ? 0.45 : 0.8))); // 絵の上の大きいランプは、絵が透けるように弱める
      halos.setColorAt(i, C.copy(l.color).multiplyScalar(l.now * (l.r > 14 ? 0.32 : 0.6)));
    });
    bulbs.instanceColor.needsUpdate = halos.instanceColor.needsUpdate = true;

    for (const f of flashes) {
      if (!f.s.visible) continue;
      f.life -= dt * 4;
      f.s.visible = f.life > 0;
      f.s.scale.setScalar(f.size * (1.4 - f.life * 0.4));
      f.s.material.opacity = Math.max(0, f.life);
    }
    for (let i = rockets.length - 1; i >= 0; i--) {
      if ((rockets[i] -= dt) > 0) continue;
      rockets.splice(i, 1);
      const color = ['#ffd34d', '#ff5aa0', '#4de3ff', '#8dff7a', '#c08aff'][Math.floor(Math.random() * 5)];
      burst(60 + Math.random() * 380, -90 - Math.random() * 60, color, 34, 230, 150 + Math.random() * 90);
      shake = Math.max(shake, 0.12);
    }
    for (let k = 0; k < N; k++) {
      if (spark.life[k] <= 0) continue;
      spark.life[k] -= dt * 1.3;
      const j = k * 3;
      if (spark.life[k] <= 0) { spark.pos[j + 1] = -9999; continue; }
      spark.vel[j + 1] -= 260 * dt;
      for (let q = 0; q < 3; q++) {
        spark.pos[j + q] += spark.vel[j + q] * dt;
        spark.col[j + q] = spark.base[j + q] * spark.life[k];
      }
    }
    sparkGeo.attributes.position.needsUpdate = sparkGeo.attributes.color.needsUpdate = true;

    // カメラ: 球の左右にわずかについていき、強い当たりで揺れる
    const lead = g.balls.find((b) => b.mode === 'field' || b.mode === 'rail');
    sway += ((lead ? (lead.x - L.MID) * 0.05 : 0) - sway) * Math.min(1, dt * 2);
    shake = Math.max(0, shake - dt * 1.8);
    camera.position.set(home.x + sway + (Math.random() - 0.5) * shake * 14, home.y, home.z + (Math.random() - 0.5) * shake * 14);
    camera.lookAt(aim.x + sway * 0.3, 0, aim.z);
    renderer.render(scene, camera);
  }
  const ONE = new THREE.Vector3(1, 1, 1);

  /** 起きたことの見た目 */
  function react(e) {
    switch (e.type) {
      case 'bumper': {
        const b = L.BUMPERS[e.i];
        bumpers[e.i].hit = 1;
        flash(b.x, b.y, bumperShown > 0 ? LEVELS[bumperShown] : '#ff9ac0', 130, 30);
        burst(b.x, b.y, '#ffe27a', 7, 170, 30);
        shake = Math.max(shake, 0.12);
        break;
      }
      case 'sling': flash(e.i ? 363 : 105, 748, '#ff5aa0', 110); break;
      case 'drop': flash(50, L.DROPS[e.i].y1 + 14, '#ffb52e', 90); burst(48, L.DROPS[e.i].y1 + 14, '#ffd34d', 10); break;
      case 'cell': cellsMesh[e.i].scale.set(0.6, 1, 1); flash(424, L.CELLS[e.i].y1 + 15, '#8dff7a', 90); break;
      case 'target': {
        const t = L.TARGETS[e.i];
        const [x, y] = [(t.x1 + t.x2) / 2, (t.y1 + t.y2) / 2];
        marks[e.i].scale.set(1, 0.7, 0.5);
        flash(x, y, e.i < 4 ? '#5dffc8' : '#ff7a4d', 100);
        burst(x, y, '#ffe27a', 9);
        break;
      }
      case 'frenzy': case 'lottery': fireworks(6); break;
      case 'gallery': gallery.scale.set(1, 0.6, 1); flash(82, 364, '#ff5aa0', 100); burst(82, 366, '#ffffff', 12); break;
      case 'ghost': ghost.scale.set(1.5, 0.5, 1.5); flash(e.x, L.GHOST.y, '#b9c8ff', 170); burst(e.x, L.GHOST.y, '#d6e0ff', 26, 220); shake = 0.3; break;
      case 'hole': { const h = L.MIRRORS[e.key] || (e.key === 'booth' ? L.BOOTH : L.HAUNT); flash(h.x, h.y, L.MIRRORS[e.key] ? '#4de3ff' : e.key === 'booth' ? '#ffd34d' : '#b04dff', 150); break; }
      case 'eject': if (L.MIRRORS[e.from]) flash(L.MIRRORS[e.from].x, L.MIRRORS[e.from].y, '#4de3ff', 170); shake = Math.max(shake, 0.12); break;
      case 'star': flash(L.STARS[e.i].x, L.STARS[e.i].y, '#ffe27a', 90); burst(L.STARS[e.i].x, L.STARS[e.i].y, '#ffe27a', 8, 120, 8); break;
      case 'wish': fireworks(5); break;
      case 'lane': flash(L.LANES[e.i].x, L.LANES[e.i].y, '#ffe27a', 80); break;
      case 'kickback': flash(30, 880, '#ff5a5a', 180); burst(30, 890, '#ffb52e', 24, 260); shake = 0.35; break;
      case 'relaunch': flash(438, 880, '#ffb52e', 180); burst(438, 890, '#ffb52e', 24, 260); break;
      case 'launch': burst(L.PLUNGER.x, L.PLUNGER.y, '#ffd34d', 10); break;
      case 'complete': fireworks(7); shake = 0.3; break;
      case 'jackpot': fireworks(3); shake = 0.45; burst(L.MID, 500, '#ffd34d', 40, 340); break;
      case 'super': fireworks(12); shake = 0.8; burst(L.MID, 480, '#ffffff', 80, 420); break;
      case 'multi': fireworks(6); shake = 0.6; break;
      case 'parade': fireworks(26); shake = 0.8; break;
      case 'skill': case 'hurryGet': case 'extra': fireworks(3); break;
      case 'drain': shake = 0.35; break;
      default:
    }
  }

  return { draw, react, resize, project, setRatio: (r) => { ratio = r; }, get ratio() { return ratio; } };
}
