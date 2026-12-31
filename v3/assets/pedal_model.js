/* =====================================================================
 *  assets/pedal_model.js — エフェクター（BOSS OD-3・BD-2）の実物の3D。ケース・つまみ・中の部品
 * =====================================================================
 *  createPedal(kind) の kind は 'od3' か 'bd2'。基板は pedal_board.js。
 *  外形の幅 73・奥行き 129・高さ 59mm は公表値（つまみとジャックの出っ張りを含む）。
 *  上から見た並びは公式の写真から、横の高さは斜めの写真（Thomann、2機種 20枚）にカメラを合わせて読んだ。
 *  中の寸法はすべて mm。つまみの側が z = 0、手前（踏む側）が +z、入力のジャックが +x、床が y = 0。できあがりは 1 = 1m。
 *  推定: 電池・スイッチの場所、中の線の通り道、つまみの小基板の高さ。
 *  メーカーのロゴは入れない（guitar_head_data.js の HEAD_LOGOS と同じ扱い）。明かりと映り込みは lightStudio() が場面に置く。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { crease, loft, frameLine, brick, spin, fluted, cord, canvas, texture } from './amp_panel.js';
import { createBoard, heap, turnedBody, BOARD } from './pedal_board.js';

const { PI, sin, cos, hypot, min, max } = Math;
const RAD = PI / 180;
const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const turned = (axis, angle) => new THREE.Matrix4()[`makeRotation${axis}`](angle);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const KINDS = {
  od3: { paint: '#f0b806', shade: '#c98a00', ink: '#17130c', dials: { level: 'LEVEL', tone: 'TONE', drive: 'DRIVE' }, wire: ['#4aa06a', '#3a6fc4', '#c23b34', '#8a5a3a', '#e9e6de'] },
  bd2: { paint: '#1264b8', shade: '#0c3f82', ink: '#e2a21c', dials: { level: 'LEVEL', tone: 'TONE', drive: 'GAIN' }, wire: ['#5fae62', '#7a4b9e', '#c23b34', '#8a5a3a', '#e9e6de'] },
};
export const PEDAL_KINDS = Object.keys(KINDS);
/** 入力の抵抗（Ω）。つないだギターの負荷になる。どちらも公表値 */
export const PEDAL_INPUT = { od3: 1e6, bd2: 1e6 };
/** つまみの場所 [x, z] と形。回る範囲は、印の点の位置から 300度 */
const DIALS = { level: [-16.3, 16.2, 'lobed'], tone: [0, 28.4, 'ribbed'], drive: [16.3, 16.2, 'lobed'] };
const SWEEP = 300;

/* ----- ケースの横の形 [z, y] ----- */
const PANEL = [[0, 39.6], [41.4, 38.6]], LID = [[42.6, 57.4], [121.4, 53.2]], W = 66.4;
const slope = ([[z0, y0], [z1, y1]]) => (z) => y0 + (y1 - y0) * (z - z0) / (z1 - z0);
const panelY = slope(PANEL), lidY = slope(LID);
/** 角を丸めた輪郭。points = [[z, y, 丸み], ...] */
function soften(points) {
  const out = [];
  points.forEach(([x, y, r = 0], i) => {
    if (!r) { out.push([x, y]); return; }
    const [a, b] = [points.at(i - 1), points[(i + 1) % points.length]], way = (p) => { const m = hypot(p[0] - x, p[1] - y); return [(p[0] - x) / m, (p[1] - y) / m]; };
    const [u, v] = [way(a), way(b)];
    for (let k = 0; k <= 5; k++) { const t = k / 5, p = r * (1 - t) ** 2, q = r * t ** 2; out.push([x + u[0] * p + v[0] * q, y + u[1] * p + v[1] * q]); }
  });
  return out;
}
/** 横の形を幅 wide に伸ばす。両端は e だけ丸める */
function slab(points, wide, e) {
  const line = soften(points), area = line.reduce((n, [x, y], i) => { const [a, b] = line[(i + 1) % line.length]; return n + x * b - a * y; }, 0);
  const ends = [0, 0.3, 0.62, 1].map((t) => t * PI / 2), half = wide / 2;
  return loft(area > 0 ? line : line.reverse(), [], [...ends.map((a) => ({ z: () => -half + e * (1 - cos(a)), inset: e * (1 - sin(a)) })), ...ends.map((a) => ({ z: () => half - e * (1 - sin(a)), inset: e * (1 - cos(a)) }))]).applyMatrix4(turned('Y', -PI / 2));
}
/** 条件に合う三角形だけを残す */
function keep(geo, test) {
  const { array } = geo.attributes.position, out = [];
  for (let i = 0; i < array.length; i += 9) if (test(array[i + 1], array[i + 4], array[i + 7])) out.push(...array.slice(i, i + 9));
  return crease(out);
}
/** 上から見た四角の筒（穴の開いた枠）。y0〜y1 */
const collar = (w, z0, z1, r, hole, y0, y1) => loft(frameLine(-w / 2, -z1, w / 2, -z0, r), [frameLine(-w / 2 + hole, -z1 + hole, w / 2 - hole, -z0 - hole, max(0.5, r - 1))], [{ z: () => y0, inset: 0 }, { z: () => y1, inset: 0 }]).applyMatrix4(turned('X', -PI / 2));

/* ----- 印字 ----- */
/** 機種名の文字。幅と線は大文字の高さを 100 としたとき */
const LETTERS = {
  O: [120, 'M38-93H82Q113-93 113-50Q113-7 82-7H38Q7-7 7-50Q7-93 38-93Z'], v: [88, 'M5-72 44-8 83-72'], e: [86, 'M10-40H78Q78-66 52-66H34Q8-66 8-37Q8-7 34-7H78'],
  r: [54, 'M8 0V-38Q8-66 34-66H54'], D: [112, 'M4-93H70Q105-93 105-50Q105-7 70-7H12V-72'], i: [22, 'M11 0V-73M11-100V-86'], l: [22, 'M11 0V-100'],
  B: [100, 'M4-93H70Q90-93 90-73Q90-53 70-53H12M70-53Q95-53 95-30Q95-7 70-7H12V-74'], u: [80, 'M8-73V-32Q8-7 32-7H72V-73'], s: [76, 'M70-66H24Q8-66 8-52Q8-38 24-38H54Q70-38 70-22Q70-7 54-7H6'],
  2: [92, 'M6-93H62Q84-93 84-72Q84-52 62-52H32Q8-52 8-30V-7H88'], 3: [90, 'M6-93H60Q82-93 82-73Q82-53 60-53H28M60-53Q86-53 86-30Q86-7 60-7H4'], '-': [54, 'M6-42H48'],
};
/** x0〜x1 に収まる幅で書く。z = 文字の下の端、tall = 大文字の高さ */
function title(g, words, x0, x1, z, tall, color) {
  const gap = 14, long = [...words].reduce((n, c) => n + LETTERS[c][0] + gap, -gap), sx = (x1 - x0) / long, sy = tall / 100;
  let x = 0;
  g.strokeStyle = color; g.lineJoin = 'round'; g.lineCap = 'butt';
  for (const c of words) { g.save(); g.translate(x0 + x * sx, z); g.scale(sx, sy); g.lineWidth = 15; g.stroke(new Path2D(LETTERS[c][1])); g.restore(); x += LETTERS[c][0] + gap; }
}
const INK = 14; // 1mm あたりの点
function sheet(w, h, draw) {
  const c = canvas(Math.round(w * INK), Math.round(h * INK)), g = c.getContext('2d');
  g.scale(INK, INK); g.translate(w / 2, 0); draw(g);
  return texture(c);
}
function words(g, text, x, z, tall, color, align = 'center', weight = 600) {
  g.fillStyle = color; g.font = `${weight} ${tall / 0.72}px "Helvetica Neue", Arial, "Liberation Sans", sans-serif`; g.textAlign = align; g.fillText(text, x, z);
}
const panelArt = ({ ink, dials }) => sheet(W, 41, (g) => {
  words(g, 'CHECK', 0, 5.2, 2.1, ink); words(g, dials.tone, 0, 20, 2.55, ink); words(g, dials.level, -16.3, 33.6, 2.9, ink); words(g, dials.drive, 16.3, 33.6, 2.9, ink);
  g.fillStyle = ink;
  for (const x of [-16.3, 16.3]) for (const a of [0, 150, 210]) { g.beginPath(); g.arc(x + 11.4 * sin(a * RAD), 16.2 - 11.4 * cos(a * RAD), 0.82, 0, 2 * PI); g.fill(); }
});
function lidArt({ ink }, kind) {
  return sheet(W, 80, (g) => {
    const arrow = (x) => { g.strokeStyle = ink; g.lineWidth = 0.85; g.lineCap = 'butt'; g.lineJoin = 'miter'; g.beginPath(); g.moveTo(x + 0.5, 6.2); g.lineTo(x + 5.3, 6.2); g.moveTo(x + 2.9, 3.7); g.lineTo(x + 0.55, 6.2); g.lineTo(x + 2.9, 8.7); g.stroke(); };
    arrow(-30.2); words(g, 'OUTPUT', -23.7, 7.7, 2.9, ink, 'left'); arrow(24.8); words(g, 'INPUT', 24.2, 7.7, 2.9, ink, 'right');
    if (kind === 'od3') { title(g, 'OverDrive', -28, 27.8, 27.2, 5.6, ink); title(g, 'OD-3', 13.4, 27.8, 32.4, 3.2, ink); }
    else { title(g, 'Blues', -25.6, 1.5, 20.4, 5.7, ink); title(g, 'Driver', -8, 25.5, 27.6, 5.7, ink); title(g, 'BD-2', 12.2, 25.5, 32.6, 3.2, ink); }
  });
}
/** 旋盤で削ったふた。細かい輪の溝が、光を扇の形に伸ばす。色の絵はごく薄いむらだけで、扇の光は材質（異方性）が作る */
function spunArt() {
  const n = 256, c = canvas(n, n), g = c.getContext('2d'); let seed = 11; const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#d9d9d9'; g.fillRect(0, 0, n, n); g.lineWidth = 0.8;
  for (let r = 1; r < 182; r += 0.8) { const v = Math.floor(190 + next() * 65); g.strokeStyle = `rgba(${v},${v},${v},.5)`; g.beginPath(); g.arc(n / 2, n / 2, r, 0, 2 * PI); g.stroke(); }
  return texture(c);
}
/** 溝の向き。赤と緑 = 光を伸ばす向き（中心から外へ）、青 = 強さ */
function grooveArt() {
  const n = 128, c = canvas(n, n), g = c.getContext('2d');
  for (let i = 0; i < 128; i++) { const a = i / 128 * 2 * PI; g.fillStyle = `rgb(${Math.round(127.5 + 127.5 * cos(a))},${Math.round(127.5 - 127.5 * sin(a))},255)`; g.beginPath(); g.moveTo(n / 2, n / 2); g.arc(n / 2, n / 2, n, a - 0.03, a + 0.055); g.fill(); }
  return texture(c, { color: false });
}
/** 樹脂のざらざら */
function grainArt() {
  const n = 256, c = canvas(n, n), g = c.getContext('2d'); let seed = 7; const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#808080'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 5200; i++) { const v = Math.floor(60 + next() * 150); g.fillStyle = `rgba(${v},${v},${v},.7)`; g.beginPath(); g.arc(next() * n, next() * n, 0.8 + next() * 1.4, 0, 2 * PI); g.fill(); }
  const t = texture(c, { color: false }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.05, 0.05); return t;
}

/* ----- つまみ。原点がパネルの面、+z が上。真上（-z の側）を指す向きで作る ----- */
const KNOBS = {
  // 山が 10 ある胴と、下の広い皿
  lobed: () => ({ tall: 15.34, face: 5.15, body: [spin([[9.6, 0.6], [9.6, 1.8], [9.1, 2.6], [7.8, 3.6]], 48), fluted([[8, 3, 0.5], [7.7, 6, 1.2], [7.5, 14.7, 1.1], [7.3, 15.2, 1.05], [7.1, 15.36, 1], [5.6, 15.5, 0.05], [5.1, 15.3, 0]], 10, 2.2, 12)], line: brick(0.9, 0.5, 12, 0.1).applyMatrix4(at(0, 7.25, 8.8).multiply(turned('X', 0.035))), top: brick(0.9, 2.1, 0.24, 0.05).translate(0, 6.3, 15.42) }),
  // 細い溝の胴。皿は無い
  ribbed: () => ({ tall: 15, face: 5.35, body: [fluted([[6.8, 0.7, 0.45], [6.5, 13.2, 0.45], [6.5, 13.3, 0], [6.5, 14.7, 0], [6.3, 15.05, 0], [5.6, 15.15, 0], [5.3, 14.95, 0]], 24, 1, 6)], line: brick(0.8, 0.35, 13, 0.1).applyMatrix4(at(0, 6.55, 7.6).multiply(turned('X', 0.03))), top: brick(0.8, 1, 0.24, 0.05).translate(0, 5.8, 15.1) }),
};

/** 六角ナット。平らな面と、角を斜めに落とした縁。far = 角までの半径、bore = 穴の半径 */
function nut(far, bore, z0, z1) {
  const n = 6, cut = 0.55, out = [], tri = (...p) => out.push(...p.flat()), flat = far * cos(PI / n) - 0.1;
  const at6 = (k, r, z) => [r * cos(k * PI / 3), r * sin(k * PI / 3), z], ring = (k, r, z) => [r * cos(k * PI / 18), r * sin(k * PI / 18), z];
  for (let k = 0; k < n; k++) {
    // 側面。角の所だけ、丸い面取りで低くなる
    for (let i = 0; i < 6; i++) {
      const edge = (t) => { const [a, b] = [at6(k, far, 0), at6(k + 1, far, 0)]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
      const [p, q] = [edge(i / 6), edge((i + 1) / 6)], top = ([x, y]) => z1 - (hypot(x, y) - flat) * cut, rim = ([x, y]) => { const m = hypot(x, y); return [x / m * flat, y / m * flat, z1]; };
      tri([...p, z0], [...q, z0], [...q, top(q)]); tri([...p, z0], [...q, top(q)], [...p, top(p)]); tri([...p, top(p)], [...q, top(q)], rim(q)); tri([...p, top(p)], rim(q), rim(p));
    }
  }
  for (let k = 0; k < 36; k++) { tri(ring(k, flat, z1), ring(k + 1, flat, z1), ring(k + 1, bore, z1)); tri(ring(k, flat, z1), ring(k + 1, bore, z1), ring(k, bore, z1)); }
  return crease(out);
}

/** 撮影台。白い床と壁、斜め上の明かり（真上は外し、上から見たときに塗装が白く抜けないように）、金属に黒い筋を写す板。明かりは近くに置き、平らな面にも明るさの差を出す */
export function lightStudio(renderer, scene) {
  const room = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
  const card = (w, h, x, y, z, light) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.material.color.setScalar(light); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  room.add(new THREE.Mesh(new THREE.SphereGeometry(9, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide,
    vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 p; void main() { float y = normalize(p).y; float v = mix(0.95, 0.75, smoothstep(-0.6, 0.0, y)); v = mix(v, 0.26, smoothstep(0.02, 0.45, y)); gl_FragColor = vec4(vec3(v), 1.0); }' })));
  for (const s of [-1, 1]) { card(3.4, 1.8, s * 0.8, 6, s * 3.6, 3.2); card(1.3, 5, s * 5.4, 3, s * 3.6, 4.2); card(0.7, 5, s * 2.2, 2.4, -s * 6.2, 3); card(2.4, 8, s * 6.6, -0.6, -s * 1.7, 0.015); card(2, 8, -s * 1.9, -0.6, -s * 6.6, 0.015); card(1.4, 1.6, s * 3, -5.6, s * 1.6, 0.03); }
  scene.environment = pmrem.fromScene(room, 0, 0.1, 20).texture;
  room.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); pmrem.dispose();
  for (const s of [-1, 1]) {
    const lamp = new THREE.PointLight('#fff8ee', 0.2); lamp.position.set(0.22 * s, 0.34, 0.06 + 0.24 * s); scene.add(lamp);
    const floor = new THREE.PointLight('#ffffff', 0.018); floor.position.set(0.2 * s, -0.04, 0.06 + 0.16 * s); scene.add(floor);
  }
}

/** 同じ親と材質の形を1つにまとめ、描く回数を減らす */
function gather(group) {
  const piles = new Map();
  for (const o of [...group.children]) if (o.isMesh) { if (!piles.has(o.material)) piles.set(o.material, []); piles.get(o.material).push(o); }
  for (const [material, list] of piles) {
    if (list.length < 2) continue;
    const geos = list.map((o) => (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry)), geo = new THREE.BufferGeometry(), total = geos.reduce((n, g) => n + g.attributes.position.count, 0);
    for (const [key, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      const all = new Float32Array(total * size); let i = 0;
      for (const g of geos) { if (g.attributes[key]) all.set(g.attributes[key].array, i); i += g.attributes.position.count * size; }
      geo.setAttribute(key, new THREE.BufferAttribute(all, size));
    }
    const mesh = new THREE.Mesh(geo, material); mesh.name = list[0].name; group.add(mesh);
    for (const o of list) { o.removeFromParent(); o.geometry.dispose(); }
  }
}

/**
 * エフェクター1台。ほかの場面にもそのまま置ける（カメラや画面の処理は持たない）。
 * inside: false で、中の部品と基板を作らない軽い形になる（show は 'out' だけ、board は null）。
 * object.userData.jacks = { in, out }。それぞれ { at: プラグを挿す穴の口, way: 外向きの向き }（object の座標、1 = 1m）。
 * つまみのメッシュは userData.knob = 名前、踏む面のメッシュは userData.stomp = true。
 * 動かす物は setKnob(名前, 0〜1) と setOn(オンか, 動きを省くか)。踏んだ動きは tick(dt) が true の間だけ続く。
 */
export function createPedal(kind, { inside = true } = {}) {
  const spec = KINDS[kind], object = new THREE.Group(), inner = new THREE.Group(), made = [];
  inner.scale.setScalar(0.001); object.add(inner);
  const std = (o, Type = THREE.MeshStandardMaterial) => { const m = new Type(o); made.push(m); return m; };
  const paint = std({ color: spec.paint, roughness: 0.42, metalness: 0.2, envMapIntensity: 0.8, clearcoat: 0.6, clearcoatRoughness: 0.24, side: THREE.DoubleSide }, THREE.MeshPhysicalMaterial);
  const shade = paint.clone(); shade.color.set(spec.shade); shade.envMapIntensity = 0.45; made.push(shade); // ペダルの陰になる段
  const bare = std({ color: '#a4a7ab', roughness: 0.5, metalness: 0.7, side: THREE.DoubleSide }), black = std({ color: '#0b0b0d', roughness: 0.2 }), rubber = std({ color: '#17181a', roughness: 0.72, bumpMap: grainArt(), bumpScale: 0.6 });
  const white = std({ color: '#efeee8', roughness: 0.45 }), nickel = std({ color: '#d8d5ce', roughness: 0.1, metalness: 1 }), steel = std({ color: '#53545a', roughness: 0.22, metalness: 1 }), hole = std({ color: '#030303', roughness: 1 }), dull = std({ color: '#26272a', roughness: 0.6 });
  const face = std({ map: spunArt(), color: '#f2cda4', roughness: 0.34, metalness: 1, anisotropy: 0.92, anisotropyMap: grooveArt() }, THREE.MeshPhysicalMaterial), lens = std({ color: '#7a0c08', roughness: 0.15, emissive: '#ff2212', emissiveIntensity: 0 });
  const teal = std({ color: '#128073', roughness: 0.45 }), tan = std({ color: '#b06a2c', roughness: 0.6 });

  const groups = {}; for (const name of ['base', 'lid', 'plate', 'fittings', 'inside', 'board']) { groups[name] = new THREE.Group(); groups[name].name = name; inner.add(groups[name]); }
  const put = (group, geo, material, name, matrix) => { if (group === 'inside' && !inside) return null; if (matrix) geo.applyMatrix4(matrix); const mesh = new THREE.Mesh(geo, material); mesh.name = name; (groups[group] ?? group).add(mesh); return mesh; };

  /* ケース。底は開いていて、裏の蓋で閉じる */
  const FLOOR = 2.6, base = slab([[0, FLOOR], [0, PANEL[0][1], 1.6], [41.4, PANEL[1][1], 1], [43.4, 35], [124.4, 19.2, 1.6], [124.4, FLOOR]], W, 1.6);
  put('base', keep(base, (a, b, c) => max(a, b, c) > FLOOR + 0.1), paint, 'case');
  // ペダルの下の、一段せまい台
  put('base', slab([[40, 30], [40, 41.5], [117.5, 26.4, 1], [119.5, 18]], W - 4, 1), shade, 'step');
  // 底の縁と、四隅のネジの柱
  put('base', collar(W - 0.4, 0.2, 124.2, 2, 3, FLOOR, FLOOR + 16), bare, 'wall');
  for (const x of [-1, 1]) for (const z of [4.6, 119.8]) { put('base', spin([[1.3, 0], [3.4, 0], [3.4, 15], [1.3, 15], [1.3, 0]], 20), bare, 'post', at(x * 28.6, FLOOR + 0.3, z).multiply(turned('X', -PI / 2))); put('base', spin([[1.4, 0], [0, 0]], 12), hole, 'post hole', at(x * 28.6, FLOOR + 0.5, z).multiply(turned('X', PI / 2)).multiply(at(0, 0, 0))); }

  /* 裏の蓋。ゴムの板と4本のネジ */
  put('plate', loft(frameLine(-W / 2 + 0.6, -123.6, W / 2 - 0.6, -0.8, 2.4), [], [{ z: () => 1.6, inset: 0 }, { z: () => FLOOR, inset: 0 }]).applyMatrix4(turned('X', -PI / 2)), bare, 'cover');
  put('plate', loft(frameLine(-W / 2 + 2.6, -114.4, W / 2 - 2.6, -10, 1.5), [], [{ z: () => 0, inset: 0.4 }, { z: () => 0.4, inset: 0 }, { z: () => 1.7, inset: 0 }]).applyMatrix4(turned('X', -PI / 2)), rubber, 'sole');
  for (const x of [-1, 1]) for (const z of [4.6, 119.8]) { put('plate', spin([[0, 1.5], [1.6, 1.3], [2.8, 0.2], [2.9, 0]].reverse(), 18), steel, 'cover screw', at(x * 28.6, 1.6, z).multiply(turned('X', PI / 2))); for (const a of [0, PI / 2]) put('plate', brick(2.6, 0.5, 0.3, 0.05), hole, 'cross', at(x * 28.6, 0.1, z).multiply(turned('Y', a)).multiply(turned('X', PI / 2))); }

  /* 踏むペダル。後ろのネジを軸に、少しだけ沈む */
  const hinge = new THREE.Group(), PIVOT = [51.4, 47.6]; hinge.position.set(0, PIVOT[0], PIVOT[1]); hinge.name = 'hinge'; groups.lid.add(hinge);
  const onLid = at(0, -PIVOT[0], -PIVOT[1]), tilt = Math.atan((LID[0][1] - LID[1][1]) / (LID[1][0] - LID[0][0]));
  const pad = [77.2, 116.2], recess = 0.7;
  put(hinge, slab([[42.6, 46.4, 1.2], [LID[0][0], LID[0][1], 1.8], [LID[1][0], LID[1][1], 1.6], [122.6, 31]], W, 1.7), paint, 'pedal', onLid);
  /** 面 yOf に沿った板。x は幅の半分、z0〜z1 */
  const flat = (half, z0, z1, yOf, lift) => {
    const g = new THREE.BufferGeometry(), [a, b] = [yOf(z0) + lift, yOf(z1) + lift];
    g.setAttribute('position', new THREE.Float32BufferAttribute([-half, a, z0, -half, b, z1, half, b, z1, half, a, z0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 1, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); return g;
  };
  const decal = (map) => std({ map, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  put(hinge, flat(W / 2, 42.6, 122.6, lidY, 0.04), decal(lidArt(spec, kind)), 'lid print', onLid);
  const lay = (z, y) => at(0, y, z).multiply(turned('X', tilt - PI / 2)), long = pad[1] - pad[0], midPad = (pad[0] + pad[1]) / 2;
  put(hinge, loft(frameLine(-30.7, -long / 2 - 0.5, 30.7, long / 2 + 0.5, 1.2), [], [{ z: () => 0, inset: 0 }, { z: () => 0.06, inset: 0 }]), hole, 'pad gap', onLid.clone().multiply(lay(midPad, lidY(midPad))));
  put(hinge, loft(frameLine(-30.1, -long / 2, 30.1, long / 2, 1.2), [], [{ z: () => 0, inset: 0 }, { z: () => 1.2 - recess * 0.5, inset: 0 }, { z: () => 1.5, inset: 0.35 }]), rubber, 'pad', onLid.clone().multiply(lay(midPad, lidY(midPad))));
  { const g = hinge.children.at(-1).geometry, { position, uv } = g.attributes; for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i), position.getZ(i)); }
  // 手で回す前のネジ（電池の蓋の留めネジ）
  put(hinge, fluted([[4.9, 0, 0.35], [4.9, 5.6, 0.35], [4.5, 6.2, 0.1], [0.01, 6.2, 0]], 36), black, 'thumb screw', onLid.clone().multiply(at(0, 38.8, 122.3)));
  put('base', spin([[4, 0], [4, 1.4], [3.4, 2], [0, 2]], 24), black, 'thumb nut', at(0, 26.6, 117.4));
  for (const x of [-1, 1]) { put(hinge, spin([[2.9, 0], [2.9, 0.9], [2.7, 1.5], [2.1, 2.1], [1.2, 2.45], [0, 2.55]], 28), steel, 'pivot screw', onLid.clone().multiply(at(x * W / 2, PIVOT[0], PIVOT[1])).multiply(turned('Y', x * PI / 2))); for (const a of [0, PI / 2]) put(hinge, brick(3.3, 1, 0.5, 0.05), hole, 'cross', onLid.clone().multiply(at(x * (W / 2 + 2.32), PIVOT[0], PIVOT[1])).multiply(turned('Y', x * PI / 2)).multiply(turned('Z', a))); }

  /* パネル。印字・ランプ・つまみ */
  put('base', flat(W / 2, 0, 41, panelY, 0.04), decal(panelArt(spec)), 'panel print');
  put('fittings', spin([[1.5, -1], [1.5, 0.8], [1.2, 1.6], [0.6, 2], [0, 2.1]], 20), lens, 'lamp', at(0, panelY(7.6), 7.6).multiply(turned('X', -PI / 2)));
  const knobs = {}, lean = Math.atan((PANEL[0][1] - PANEL[1][1]) / 41.4);
  for (const [name, [x, z, shape]] of Object.entries(DIALS)) {
    const seat = new THREE.Group(), turnable = new THREE.Group(), { tall, face: r, body, line, top } = KNOBS[shape]();
    seat.applyMatrix4(at(x, panelY(z), z).multiply(turned('X', lean - PI / 2))); seat.add(turnable); groups.fittings.add(seat); seat.name = name;
    for (const g of body) put(turnable, g, black, 'knob');
    put(turnable, line, white, 'pointer'); put(turnable, top, white, 'pointer');
    const cap = spin([[r, tall - 0.2], [r, tall], [r - 0.3, tall + 0.12], [0, tall + 0.12]], 40), { position, uv } = cap.attributes; for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / r / 2 + 0.5, position.getY(i) / r / 2 + 0.5);
    put(turnable, cap, face, 'cap');
    if (shape === 'ribbed') put(seat, spin([[6.1, 0], [6.1, 0.55], [5.7, 0.7], [3, 0.7]], 32), nickel, 'collar');
    const box = new THREE.Box3(V(x - 9.6, panelY(z), z - 9.6), V(x + 9.6, panelY(z) + tall + 0.5, z + 9.6)); if (shape === 'ribbed') box.expandByVector(V(-2.6, 0, -2.6));
    knobs[name] = { label: spec.dials[name], value: 0.5, box, turn(v) { this.value = min(1, max(0, v)); turnable.rotation.z = (0.5 - this.value) * SWEEP * RAD; } };
    // 中のつまみの本体
    put('inside', brick(9.8, 10.4, kind === 'bd2' && name === 'drive' ? 11 : 6.6, 0.4).translate(0, 0, kind === 'bd2' && name === 'drive' ? -8.4 : -6.2), teal, 'pot', at(x, panelY(z), z).multiply(turned('X', lean - PI / 2)));
    put('inside', spin([[3.4, -3], [3.4, 0]], 16), nickel, 'pot neck', at(x, panelY(z), z).multiply(turned('X', lean - PI / 2)));
  }

  /* ジャック。六角の留め具だけが外へ出る */
  const JACK = [27.8, 47];
  for (const x of [-1, 1]) {
    const out = at(x * (W / 2), ...JACK).multiply(turned('Y', x * PI / 2));
    put('fittings', spin([[6.5, 0], [6.5, 0.5], [6.3, 0.65], [4, 0.65]], 36), nickel, 'washer', out); put('fittings', nut(6.7, 3.9, 0.65, 2.3), nickel, 'nut', out);
    put('fittings', spin([[4.5, 2.2], [4.5, 2.5], [4.25, 2.62], [4.5, 2.74], [4.5, 3], [4.2, 3.3], [3.85, 3.3], [3.45, 2.9], [3.3, 2.2], [3.3, 0.3]], 36), nickel, 'sleeve', out); put('fittings', spin([[3.3, 0.4], [0, 0.4]], 20), hole, 'jack hole', out);
    put('inside', brick(17, 13, 20, 0.6), dull, 'jack body', at(x * (W / 2 - 13.4), JACK[0], JACK[1]).multiply(turned('Y', PI / 2)));
    for (const z of [-4, 0, 4]) put('inside', brick(5, 0.5, 2.2, 0.05), nickel, 'jack lug', at(x * (W / 2 - 25), JACK[0] - 3, JACK[1] + z));
  }
  // 後ろの電源の穴
  put('fittings', loft(frameLine(-6.6, -3.9, 6.6, 6.1, 0.6), [], [{ z: () => 0, inset: 0 }, { z: () => 0.12, inset: 0 }]), dull, 'dc window', at(0.4, 9.6, -0.02).multiply(turned('Y', PI)));
  put('fittings', turnedBody([[0, 3.2, '#050505'], [0.05, 0, '#050505']], 20).applyMatrix4(turned('Y', PI / 2)), hole, 'dc hole', at(0.4, 10.4, -0.2));
  put('fittings', spin([[1, 0], [0.9, 0.5], [0, 0.7]], 14), nickel, 'dc pin', at(0.4, 10.4, -0.2).multiply(turned('Y', PI)));

  /* 中。電池・スイッチ・つまみの小さい基板・線 */
  let board = null;
  if (inside) {
  put('inside', brick(48.5, 17.5, 26.2, 1.6), std({ color: '#1c1d20', roughness: 0.4 }), 'battery', at(-8, 32.4, 91).multiply(turned('X', 0.18)).multiply(turned('Y', PI / 2)).multiply(turned('Z', 0)));
  put('inside', brick(8, 17.8, 26.5, 1.4), std({ color: '#b87a3a', roughness: 0.35, metalness: 0.6 }), 'battery end', at(-8, 36, 71).multiply(turned('X', 0.18)).multiply(turned('Y', PI / 2)));
  put('inside', brick(12, 5, 12, 0.6), dull, 'switch', at(20, 32, 74).multiply(turned('X', 0.18))); put('inside', spin([[3, 0], [3, 3.4], [2.4, 4], [0, 4]], 18), white, 'switch button', at(20, 34.4, 74.4).multiply(turned('X', 0.18 - PI / 2)));
  board = createBoard(kind); const BOARD_AT = V(0, 7.4, 5.8); board.object.position.copy(BOARD_AT); groups.board.add(board.object);
  const small = (w, h, x, y, z, angle) => { const m = at(x, y, z).multiply(turned('Y', angle)); put('inside', brick(w, h, 1.6, 0.1), tan, 'small board', m); return (u) => V(u, -h / 2 + 1.4, 0).applyMatrix4(m); };
  const lines = heap(), from = (name, i) => board.pad(name, i).add(BOARD_AT);
  const wire = (color, points, r = 0.62) => { const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal'); lines.add('plastic', cord(curve.getPoints(22).map((p) => p.toArray()), r, false, 6), color); };
  const left = small(kind === 'od3' ? 36 : 30, 12.6, -10, 26, 34.4, 0), right = small(kind === 'od3' ? 21 : 18, 12.6, 19, 26, 25.4, 0);
  const strap = (name, target, count) => { for (let i = 0; i < count; i++) { const a = from(name, i), b = target((i - (count - 1) / 2) * 1.5); const mid = a.clone().lerp(b, 0.5); wire(i ? '#dedbd4' : '#d8655c', [a, a.clone().add(V(0, 3.4, 0)), V(mid.x, max(16.5, mid.y - 2), mid.z), b.clone().add(V(0, -2.4, 1.6)), b], 0.74); } };
  if (kind === 'od3') { strap('CNA', left, 3); strap('CNB', right, 2); } else { strap('CN2', left, 3); strap('CN1', right, 4); }
  const out = V(-W / 2 + 26, JACK[0] - 3, JACK[1]), into = V(W / 2 - 26, JACK[0] - 3, JACK[1]), run = (color, name, to, via, r) => { const a = from(name); wire(color, [a, a.clone().add(V(0, 5, 0)), ...via, to], r); }, w = spec.wire;
  const ends = kind === 'od3' ? { out: 'OUT', input: 'IN', earth: 'GND', plus: 'BAT+', minus: 'BAT-', sw: 'SW1', led: ['LED+', 'LED-'] } : { out: 'TP5', input: 'TP3', earth: 'TP4', plus: 'TP1', minus: 'TP2', sw: 'TP8', led: ['TP6', 'TP7'] };
  run(w[4], ends.out, out, [V(-8, 19, 30)]); run('#e0b21e', ends.input, into, [V(18, 20, 38)], 1.2); run('#b9bab6', ends.earth, into.clone().add(V(0, 0, 4)), [V(23, 19, 40)]);
  run(w[2], ends.plus, V(-4, 33, 66.5), [V(-4, 20, 40), V(-3, 26, 58)]); run(w[3], ends.minus, V(into.x, into.y, into.z - 4), [V(2, 20, 34)]); run(w[1], ends.sw, V(17, 30.4, 70), [V(-27, 20, 34), V(-2, 21, 58)]);
  ends.led.forEach((name, i) => run(i ? w[0] : '#dd6a2c', name, V(i ? 1.3 : -1.3, panelY(7.6) - 3, 7.6), [V(-20 + i * 3, 24, 14)]));
  const wires = lines.build('wires'); groups.inside.add(wires);
  }

  /* ----- 見せ方 ----- */
  let on = false, dip = 0, goal = 0, push = 0;
  const shell = [paint, shade, bare];
  function light() { lens.emissiveIntensity = on ? 0.55 : 0; lens.color.set(on ? '#e8180c' : '#7a0c08'); }
  // 触ったときの目印と、プラグを挿す所
  const mark = (group, key, value) => group.traverse((o) => { if (o.isMesh) o.userData[key] = value; });
  if (!inside) { for (const o of [...Object.values(groups), hinge]) gather(o); groups.fittings.traverse((o) => { if (o.isGroup && o !== groups.fittings) gather(o); }); }
  mark(hinge, 'stomp', true);
  for (const name of Object.keys(DIALS)) mark(groups.fittings.children.find((o) => o.name === name && o.isGroup), 'knob', name);
  const jack = (x) => ({ at: V(x * (W / 2 + 3.3), ...JACK).multiplyScalar(0.001), way: V(x, 0, 0) });
  object.userData.jacks = { in: jack(1), out: jack(-1) };
  const api = {
    object, knobs, board, groups, size: V(0.073, 0.059, 0.129),
    /** 踏む。ランプが入れ替わり、ペダルが沈んで戻る */
    stomp(still = false) { on = !on; light(); if (!still) push = 1; return on; },
    get on() { return on; },
    setOn(to, still = false) { if (Boolean(to) !== on) this.stomp(still); },
    setKnob(name, value) { knobs[name]?.turn(value); },
    /** 'out' 外観・'clear' 透かす・'under' 裏の蓋を外す・'board' 基板だけ */
    show(mode) {
      const clear = mode === 'clear', only = mode === 'board';
      for (const m of shell) { m.transparent = clear; m.opacity = clear ? (m !== bare ? 0.17 : 0.1) : 1; m.depthWrite = !clear; m.needsUpdate = true; }
      for (const name of ['base', 'lid', 'fittings']) groups[name].visible = !only;
      groups.plate.visible = mode === 'out'; groups.inside.visible = clear || mode === 'under'; groups.board.visible = mode !== 'out';
      for (const m of [rubber, hole]) { m.transparent = clear; m.opacity = clear ? 0.22 : 1; m.depthWrite = !clear; m.needsUpdate = true; }
    },
    tick(dt) {
      if (!push && dip < 0.001) { dip = 0; return false; }
      goal = push > 0.5 ? 1 : 0; push = max(0, push - dt * 4.5); dip += (goal - dip) * (1 - Math.exp(-dt * 26)); hinge.rotation.x = dip * 1.6 * RAD;
      return true;
    },
    /** 光線（外の座標）がつまみか、踏む所に当たるか */
    touch(ray) {
      const inside = ray.clone().applyMatrix4(inner.matrixWorld.clone().invert()), spot = V(0, 0, 0); let best = null, far = Infinity;
      for (const [name, { box }] of Object.entries(knobs)) if (inside.intersectBox(box, spot)) { const d = spot.distanceTo(inside.origin); if (d < far) { far = d; best = name; } }
      const lid = new THREE.Box3(V(-W / 2, 34, 43), V(W / 2, 58, 129));
      if (inside.intersectBox(lid, spot) && spot.distanceTo(inside.origin) < far) best = 'pedal';
      return best;
    },
    /** 光線（外の座標）が最初に当たる基板の部品 */
    part(ray) { return board && board.pick(ray.clone().applyMatrix4(board.object.matrixWorld.clone().invert())); },
    dispose() { object.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); for (const v of Object.values(o.material)) if (v?.isTexture) v.dispose(); o.material.dispose(); if (o.isInstancedMesh) o.dispose(); } }); object.removeFromParent(); },
  };
  for (const k of Object.values(knobs)) k.turn(0.5);
  light(); api.show('out'); object.updateMatrixWorld(true);
  return api;
}
