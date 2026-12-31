/* =====================================================================
 *  assets/instrument_amp_3d.js — アンプの中の3D
 * =====================================================================
 *  位置と信号の道は平面の絵と同じ表を使う（instrument_amp_2203.js・instrument_amp_dsl.js の SPACE）。x = 裏から見て右、z = 手前が裏のパネル、y = 上（1 = 約 29mm）。
 *  シャーシは透かしてあり、上に真空管とトランス、下に基板がぶら下がる。写真に写らない向きの寸法は推定
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

const MM = 0.0342, SIDES = ['#ffd84a', '#58c4ff'];

const metal = (color, roughness = 0.4) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.75 });
const matte = (color, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, roughness });
const clear = (color, opacity, more = {}) => new THREE.MeshStandardMaterial({ color, opacity, transparent: true, depthWrite: false, roughness: 0.2, side: THREE.DoubleSide, ...more });
const lit = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
/** 線の中を流れる光の粒 */
const flowing = (color, dots) => new THREE.ShaderMaterial({
  uniforms: { level: { value: 0 }, shift: { value: 0 }, dots: { value: dots }, tint: { value: new THREE.Color(color) } },
  transparent: true, depthWrite: false,
  vertexShader: 'varying float along; void main() { along = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float level, shift, dots; uniform vec3 tint; varying float along;
    void main() {
      float dot = smoothstep(0.62, 0.2, abs(fract(along * dots - shift) - 0.5) * 2.0);
      gl_FragColor = vec4(mix(tint, vec3(1.0), dot * 0.35), dot * (0.1 + 0.9 * level));
      #include <colorspace_fragment>
    }`,
});

/** 映り込み用の、明るい板だけの部屋 */
function studio(renderer) {
  const room = new THREE.Scene(), light = (x, y, z, w, h, power) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  room.background = new THREE.Color(0.12, 0.13, 0.14);
  light(0, 8, 2, 10, 5, 5); light(-9, 2, 5, 3, 8, 3); light(9, 1, 4, 3, 8, 2.4); light(0, -8, 3, 10, 4, 2.6);
  const pmrem = new THREE.PMREMGenerator(renderer), { texture } = pmrem.fromScene(room, 0.03);
  room.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  pmrem.dispose();
  return texture;
}
function label(words) {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  canvas.width = 256; canvas.height = 64;
  g.font = '700 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 9; g.strokeStyle = '#10151a'; g.strokeText(words, 128, 34); g.fillStyle = '#fff'; g.fillText(words, 128, 34);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, depthWrite: false, toneMapped: false }));
  sprite.scale.set(2.5, 0.625, 1); sprite.renderOrder = 20;
  return sprite;
}

/**
 * space = { px: 1 に当たる写真の px, mid: 真ん中の px, walls: [左, 右, 裏, 表], deep: シャーシの高さ, valves: [{ at, size, cells: [[番号, 側, 使わないか]], name }], boards: [{ at: [左, 上, 右, 下], y, color, clear }],
 *   iron: [{ kind: bell（丸い覆いのトランス）・block（鉄の箱のトランス）・can（円筒）・box, at, size: [幅, 奥行き, 高さ] mm, along: 鉄心の向き, color, name, under: シャーシの中に付く }],
 *   lamps: [{ at, size: [幅, 奥行き] mm, y, tall: 厚み mm, color, round, ch, side, tube, name, wave: 平面で波形を置く所 }]（光る部品。ch が無ければ光らない）,
 *   parts: [{ x, y, w, h, color, bar, under }], pots: [px…], potY, roads, height: 点の高さ, wires: 線の色, build: 残りの物を置く関数, strip: 下に並べる波形 }
 * whole = instrument_amp_whole.js の createWhole が返す物。あれば、アンプ全体の中の実物の位置に置き、箱のスピーカーまで描く
 * 毎コマの値を受け取る parts（instrument_amp_view.js の parts と同じ形）と、描く関数を返す。WebGL が使えなければ例外
 */
export function createInside(space, whole = null) {
  const X = (px) => (px - space.mid[0]) / space.px, Z = (py) => (space.mid[1] - py) / space.px, DEEP = space.deep;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1.5, 1, whole ? 500 : 120), parts = [];
  scene.environment = studio(renderer);
  const sun = new THREE.DirectionalLight('#fff4e2', 1.4); sun.position.set(-6, 10, 9); scene.add(sun);
  let pivot = null; // 今作っている物の入れ物
  const host = (x, z) => pivot || (whole ? whole.zone(x, z) : scene);
  if (whole) scene.add(whole.root);
  const add = (geometry, material, x = 0, y = 0, z = 0, order = 0) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.renderOrder = order; host(x, z).add(mesh); return mesh; };
  const box = (w, h, d, material, x, y, z, order) => add(new THREE.BoxGeometry(w, h, d), material, x, y, z, order);
  const rod = (r, h, material, x, y, z, axis = 'y', order = 0) => { const mesh = add(new THREE.CylinderGeometry(r, r, h, 24), material, x, y, z, order); if (axis === 'x') mesh.rotation.z = Math.PI / 2; if (axis === 'z') mesh.rotation.x = Math.PI / 2; return mesh; };

  /* ----- シャーシ（透かす） ----- */
  const steel = clear('#c9c7ae', 0.16, { metalness: 0.4 }), gold = clear(space.panel || '#d6a63f', 0.2, { metalness: 0.5 });
  const [left, right, rear, face] = [X(space.walls[0]), X(space.walls[1]), Z(space.walls[2]), Z(space.walls[3])], wide = right - left;
  for (const { area: [x0, y0, x1, y1], group } of whole?.zones || [{ area: [space.walls[0], space.walls[2], space.walls[1], space.walls[3]], group: scene }]) {
    const [w, d, x, z] = [X(x1) - X(x0), Z(y0) - Z(y1), (X(x0) + X(x1)) / 2, (Z(y0) + Z(y1)) / 2];
    pivot = group;
    box(w, 0.05, d, steel, x, -0.03, z, 5);
    if (!whole) { box(w, DEEP, 0.05, gold, x, -DEEP / 2, z + d / 2, 6); box(w, DEEP, 0.05, gold, x, -DEEP / 2, z - d / 2, 4); for (const s of [-1, 1]) box(0.05, DEEP, d, steel, x + s * w / 2, -DEEP / 2, z, 5); }
    const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, DEEP, d)), new THREE.LineBasicMaterial({ color: '#e6d9a8', transparent: true, opacity: 0.6 }));
    frame.position.set(x, -DEEP / 2, z); group.add(frame);
    pivot = null;
  }

  /* ----- 上: トランスとコンデンサ ----- */
  const bell = metal('#a9aca6', 0.38), iron = metal('#34373b', 0.6), blue = matte('#2765b8', 0.35), black = matte('#17181b', 0.45);
  const transformer = (x, z, w, h, d, along) => { // along = 鉄心の積み重ねの向き
    const core = along === 'x' ? [w * 0.4, h, d] : [w, h, d * 0.42], cup = along === 'x' ? [w, h * 0.84, d * 0.8] : [w * 0.76, h * 0.84, d];
    box(...core, iron, x, h / 2, z);
    const shape = new THREE.Shape(), [a, b, r] = [(along === 'x' ? cup[2] : cup[0]) / 2, cup[1] / 2, 0.22];
    shape.moveTo(-a + r, -b).lineTo(a - r, -b).quadraticCurveTo(a, -b, a, -b + r).lineTo(a, b - r).quadraticCurveTo(a, b, a - r, b).lineTo(-a + r, b).quadraticCurveTo(-a, b, -a, b - r).lineTo(-a, -b + r).quadraticCurveTo(-a, -b, -a + r, -b);
    const long = along === 'x' ? cup[0] : cup[2], solid = new THREE.ExtrudeGeometry(shape, { depth: long - 0.24, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 3 });
    solid.translate(0, 0, -(long - 0.24) / 2);
    const mesh = add(solid, bell, x, h * 0.48, z);
    if (along === 'x') mesh.rotation.y = Math.PI / 2;
  };
  /** 上に鉄の箱、下（シャーシの中）に巻き線が出るトランス */
  const block = (x, z, w, h, d, coil) => { box(w, h, d, iron, x, h / 2, z); box(w * 0.8, 0.62, d * 0.8, bell, x, h + 0.3, z); box(w * 0.68, 0.75, d * 0.8, matte(coil, 0.5), x, -0.42, z); };
  const can = (x, z, r, h, color, under = 0) => { const y = under ? under - h / 2 : h / 2; rod(r, h, matte(color, 0.35), x, y, z); rod(r * 0.86, 0.03, metal('#b9bcc0', 0.4), x, under ? under - h - 0.01 : h + 0.01, z); };

  /* ----- 真空管 ----- */
  const glass = clear('#d5e8f2', 0.13, { roughness: 0.03, metalness: 0, side: THREE.FrontSide }), silver = new THREE.MeshStandardMaterial({ color: '#c3c8ce', roughness: 0.15, metalness: 0.95, transparent: true, opacity: 0.85 }), plate = metal('#6d7178', 0.55), mica = clear('#e8e4d2', 0.35), hot = new THREE.MeshBasicMaterial({ color: '#ff7a24', toneMapped: false });
  const ball = new THREE.SphereGeometry(1, 6, 5), spot = new THREE.Matrix4();
  /** まん中のカソードから、左右の板へ飛ぶ電子。gap = 板までの距離 */
  function cell(ch, x, y, z, gap, h, d, side, dark) {
    for (const s of [-1, 1]) { box(0.04, h, d, plate, x + s * gap, y, z); box(gap * 0.5, h, 0.03, plate, x + s * gap * 0.76, y, z - d / 2); }
    rod(gap * 0.13, h * 1.04, dark ? plate : hot, x, y, z);
    for (const s of [-1, 1]) for (const f of [-1, 1]) rod(0.012, h * 1.06, metal('#c8b27a'), x + s * gap * 0.32, y, z + f * d * 0.32); // グリッドの支え
    if (dark) return; // 信号の来ない半分
    const rows = Math.round(h / 0.17), each = 3, count = rows * 2 * each, bits = new THREE.InstancedMesh(ball, lit(SIDES[side]), count), haze = box(gap * 1.96, h, d * 0.9, lit(SIDES[side]), x, y, z, 3);
    bits.frustumCulled = false; bits.renderOrder = 4; host(x, z).add(bits);
    let phase = 0;
    parts.push({ ch, tube: true, show(level, _, dt) {
      phase = (phase + dt * 4.2 * level) % 1;
      bits.material.opacity = Math.min(1, level * 1.6); haze.material.opacity = 0.2 * level;
      const r = gap * (0.05 + 0.05 * level);
      for (let i = 0; i < count; i++) {
        const row = Math.floor(i / (2 * each)), s = i % 2 ? 1 : -1, t = (phase + (i >> 1) % each / each + row * 0.37) % 1;
        spot.makeScale(r, r, r).setPosition(x + s * gap * (0.16 + 0.8 * t), y - h / 2 + h * (row + 0.5) / rows, z + d * 0.28 * Math.sin(row * 2.4 + i));
        bits.setMatrixAt(i, spot);
      }
      bits.instanceMatrix.needsUpdate = true;
    } });
  }
  function bottle(x, z, [wideMm, tallMm, baseMm]) {
    const r = wideMm * MM / 2, foot = baseMm * MM, h = tallMm * MM, tip = baseMm ? 0 : 0.12, line = [];
    if (foot) { rod(r * 0.95, foot, black, x, foot / 2, z); rod(r * 0.97, 0.05, metal('#c9ccd0', 0.3), x, foot, z); }
    line.push([r, 0]); line.push([r, h - tip - r * 0.8]);
    for (let i = 1; i <= 8; i++) { const a = i / 8 * Math.PI / 2; line.push([Math.cos(a) * r, h - tip - r * 0.8 + Math.sin(a) * r * 0.8]); }
    if (tip) line.push([0.06, h - 0.05], [0, h]); 
    const points = line.map(([a, b]) => new THREE.Vector2(Math.max(0, a), b)), shell = add(new THREE.LatheGeometry(points, 28), glass, x, foot, z, 8);
    shell.scale.y = 1;
    const cap = points.slice(1).map((v) => new THREE.Vector2(v.x * 0.97, v.y - 0.01)); cap.unshift(new THREE.Vector2(r * 0.97, cap[0].y - h * 0.05));
    add(new THREE.LatheGeometry(cap, 28), silver, x, foot, z, 7);
    return { r, foot, h: h - tip - r * 0.8 - h * 0.05 };
  }
  space.valves.forEach(({ at: [px, py], size, cells, name: own, foot: stand }, i) => {
    const x = X(px), z = Z(py), name = label(own || `V${i + 1}`), small = !size[2] && cells.length > 1;
    if (whole?.lie) { // 裏の壁から横に出る
      pivot = new THREE.Group();
      pivot.applyMatrix4(new THREE.Matrix4().makeTranslation(x, -DEEP / 2, rear).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)).multiply(new THREE.Matrix4().makeTranslation(-x, 0, -z)));
      whole.zone(x, z).add(pivot);
    }
    if (stand !== undefined) { // シャーシの中の基板に立ち、開いた側へ伸びる
      pivot = new THREE.Group();
      pivot.applyMatrix4(new THREE.Matrix4().makeTranslation(x, stand, z).multiply(new THREE.Matrix4().makeRotationX(Math.PI)).multiply(new THREE.Matrix4().makeTranslation(-x, 0, -z)));
      (whole ? whole.zone(x, z) : scene).add(pivot);
    }
    const { r, foot, h } = bottle(x, z, size);
    cells.forEach(([ch, side, dark], half) => (small ? cell(ch, x + (half ? 1 : -1) * r * 0.46, h * 0.52, z, r * 0.34, h * 0.68, r * 0.9, side, dark) : cell(ch, x, foot + h * 0.52, z, r * 0.62, h * 0.7, r * 1.1, side, dark)));
    for (const y of [0.15, 0.89]) rod(r * 0.9, 0.02, mica, x, foot + h * y, z, 'y', 2);
    name.scale.multiplyScalar(Math.max(1, wide / 19)); name.position.set(x, foot + size[1] * MM + 0.48, z); if (whole) name.scale.multiplyScalar(0.8); host(x, z).add(name);
    // 足（シャーシの裏）
    const wideFoot = size[2] ? 0.5 : 0.36, brown = matte(space.socket);
    rod(wideFoot, 0.16, brown, x, -0.12, z);
    for (let n = 0; n < (size[2] ? 8 : 9); n++) { const a = (n + 0.5) / (size[2] ? 8 : 9.6) * 2 * Math.PI; rod(0.03, 0.18, metal('#dadbd4', 0.3), x + Math.cos(a) * wideFoot * 0.7, -0.26, z - Math.sin(a) * wideFoot * 0.7); }
    pivot = null;
  });

  /* ----- 下: 基板と部品（下向きに付く） ----- */
  for (const { at: [x0, y0, x1, y1], y, color, clear: thin } of space.boards) box((x1 - x0) / space.px, 0.05, (y1 - y0) / space.px, thin ? clear(color, thin) : matte(color, 0.5), X((x0 + x1) / 2), y, Z((y0 + y1) / 2));
  const pin = metal('#d8dad6', 0.3);
  // bar = 抵抗のような筒（帯つき）。ほかは箱
  for (const { x: px, y: py, w, h, color, bar, tall, under } of space.parts) {
    const [a, b, x, z] = [w / space.px, h / space.px, X(px), Z(py)];
    if (bar) {
      const y = under - a / 2 - 0.02;
      if (a > b) { // 横向き
        const y0 = under - b / 2 - 0.02;
        rod(b / 2, a, matte(color, 0.4), x, y0, z, 'x'); rod(0.013, a + 0.14, pin, x, y0, z, 'x');
        if (bar !== 'plain') for (const [at, c] of [[-0.28, '#e8c04a'], [-0.05, '#1b1512'], [0.18, '#e08a35']]) rod(b / 2 + 0.004, a * 0.08, matte(c, 0.4), x + a * at, y0, z, 'x');
        continue;
      }
      rod(a / 2, b, matte(color, 0.4), x, y, z, 'z'); rod(0.013, b + 0.14, pin, x, y, z, 'z');
      if (bar !== 'plain') for (const [at, c] of [[0.28, '#e8c04a'], [0.05, '#1b1512'], [-0.18, '#e08a35']]) rod(a / 2 + 0.004, b * 0.08, matte(c, 0.4), x, y, z + b * at, 'z');
    } else box(a, tall, b, matte(color, 0.45), x, under - tall / 2, z);
  }
  /* つまみ */
  const pot = metal('#b4b6ae', 0.35), knob = matte('#121316', 0.35);
  if (!whole) for (const px of space.pots) { rod(space.potSize, 0.4, pot, X(px), space.potY, face + 0.5, 'z'); rod(0.1, 0.5, pot, X(px), space.potY, face, 'z'); rod(0.3, 0.42, knob, X(px), space.potY, face - 0.3, 'z'); }
  /* トランスとコンデンサ（表から） */
  for (const { kind, at: [px, py], size, along = 'x', color, under } of space.iron || []) {
    const [x, z, w, d, h] = [X(px), Z(py), ...size.map((v) => v * MM)], up = under ? -0.05 : 0;
    if (kind === 'can') { if (under) can(x, z, w / 2, h, color || '#25307a', up); else { rod(w / 2, h, matte(color || '#2765b8', 0.35), x, h / 2, z); rod(w * 0.43, 0.04, black, x, h + 0.01, z); } }
    else if (kind === 'bell' && !under) transformer(x, z, w, h, d, along);
    else if (kind === 'box') box(w, h, d, color ? metal(color, 0.45) : iron, x, under ? up - h / 2 : h / 2, z);
    else { box(w, h, d * (under ? 0.5 : 1), iron, x, under ? up - h / 2 : h / 2, z); if (under) box(w * 0.68, h * 0.8, d, matte(color || '#d9b04a', 0.5), x, up - h / 2, z); }
  }
  /* 光る部品（トランジスタ・IC・ダイオード） */
  for (const { at: [px, py], size, y = -0.4, tall = 5, color = '#1b1c1f', ch, side = 0, tube = true, round } of space.lamps || []) {
    const [x, z, w, d, h] = [X(px), Z(py), size[0] * MM, size[1] * MM, tall * MM], make = (material, grow, order) => { const mesh = round ? rod(0.5, h + grow, material, x, y - h / 2, z, 'y', order) : box(w + grow, h + grow, d + grow, material, x, y - h / 2, z, order); if (round) mesh.scale.set(w + grow, 1, d + grow); return mesh; };
    make(round ? metal(color, 0.35) : matte(color, 0.4), 0, 0);
    if (ch === undefined) continue;
    const glow = make(lit(SIDES[side]), 0.06, 4);
    parts.push({ ch, tube, show(level) { glow.material.opacity = 0.85 * Math.min(1, level); } });
  }
  space.build?.({ X, Z, box, rod, can, transformer, block, matte, metal, black, iron, bell, rear, face, ring: (px, py) => { const ring = add(new THREE.TorusGeometry(0.2, 0.06, 8, 20), black, X(px), -0.03, Z(py)); ring.rotation.x = Math.PI / 2; } });

  /* ----- 信号の線 ----- */
  function road({ ch, color, side = 0, oneway = false, tube = true, when, other, thick = 1 }, points) {
    pivot = whole ? whole.root : scene;
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal'), long = curve.getLength(), steps = Math.max(12, Math.round(long * 9)), r = (color === 'shield' ? 0.06 : 0.036) * thick;
    add(new THREE.TubeGeometry(curve, steps, r, 7), matte(space.wires[color], 0.5));
    const mesh = add(new THREE.TubeGeometry(curve, steps, r * 1.35, 7), flowing(SIDES[side], Math.max(2, Math.round(long / 0.42 / thick))), 0, 0, 0, 3), { uniforms } = mesh.material;
    let phase = 0;
    parts.push({ ch, tube, when, other, show(level, swing, dt) {
      const size = Math.min(1, (oneway ? level : Math.abs(swing)) * 1.6);
      phase = oneway ? (phase + dt * 4.3 * level) % 1 : swing * 0.72;
      uniforms.level.value = size; uniforms.shift.value = phase;
    } });
    pivot = null;
  }
  const point = (p) => (whole ? whole.point(p) : p);
  for (const line of space.roads) road(line, line.points.map((p) => new THREE.Vector3(X(p[0]), p[2] ?? space.height(p), Z(p[1]))).map(point));
  /* ----- スピーカー ----- */
  const paper = new THREE.MeshStandardMaterial({ color: '#4d4238', roughness: 0.9, side: THREE.DoubleSide, ...(whole && { transparent: true, opacity: 0.55, depthWrite: false }) }), copper = new THREE.MeshStandardMaterial({ color: '#c4622d', roughness: 0.5, side: THREE.DoubleSide }), rimmed = metal('#868a90', 0.4);
  /** at = 枠の中心より少し後ろ、k = 大きさ（枠の半径 1.45 のとき 1）、tilt = 上を向く角度。客席側が +z */
  function speaker(at, k, tilt = 0) {
    const cone = new THREE.Group(), all = pivot = new THREE.Group();
    const lathe = (list, material) => { const m = new THREE.Mesh(new THREE.LatheGeometry(list.map(([a, b]) => new THREE.Vector2(a, b)), 40), material); m.rotation.x = Math.PI / 2; return m; };
    cone.add(lathe([[0, 0.28], [0.3, 0.2], [0.42, 0], [1.35, 0.75]], paper), lathe([[0.4, -0.5], [0.4, 0.05]], copper));
    all.add(cone); all.position.copy(at); all.rotation.x = -tilt; all.scale.setScalar(k); (whole ? whole.root : scene).add(all);
    rod(0.8, 0.55, iron, 0, 0, -0.75, 'z');
    add(new THREE.TorusGeometry(1.45, 0.08, 10, 44), rimmed, 0, 0, 0.78);
    for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2; add(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(Math.cos(a) * 0.7, Math.sin(a) * 0.7, -0.6), new THREE.Vector3(Math.cos(a) * 1.45, Math.sin(a) * 1.45, 0.78)), 1, 0.07, 6), rimmed); }
    const glow = rod(0.46, 0.5, lit(SIDES[0]), 0, 0, -0.2, 'z', 4); // 電流が流れるコイル
    parts.push({ ch: space.cone, tube: false, show(level, swing) { cone.position.z = swing * 0.24; glow.material.opacity = 0.8 * Math.min(1, level); } });
    pivot = null;
  }
  const cable = { ch: space.cone, color: 'cable', tube: false }, jack = [X(space.jack), -1];
  space.wires.cable ||= '#23252a';
  if (whole) {
    const out = point(new THREE.Vector3(...jack, rear - 0.02)), hub = whole.plug || whole.speakers.reduce((sum, { at }) => sum.add(at), new THREE.Vector3()).divideScalar(whole.speakers.length).setZ(whole.speakers[0].at.z * 0.35);
    // ヘッドの裏から箱の裏へ（一体型は、箱の中をまっすぐ下へ）
    const back = whole.plug ? hub.z - 2.4 : hub.z;
    road({ ...cable, thick: 3 }, [out, new THREE.Vector3(out.x * 0.9, out.y - (whole.plug ? 0.4 : 1), whole.plug ? back : (out.z + hub.z) / 2), new THREE.Vector3((out.x + hub.x) / 2, (out.y + hub.y) / 2, back), new THREE.Vector3(hub.x, hub.y + 0.6, back + 0.3), hub]);
    for (const { at, r, tilt } of whole.speakers) {
      const k = r / 1.53, end = new THREE.Vector3(0, 0, -1.02 * k).applyAxisAngle(new THREE.Vector3(1, 0, 0), -tilt).add(at);
      speaker(at, k, tilt);
      road({ ...cable, thick: 2.4 }, [hub, hub.clone().lerp(end, 0.45).setZ(Math.min(hub.z + 1.5, end.z - 1)), end.clone().add(new THREE.Vector3(0, 0, -1)), end]);
    }
  } else { // 箱は別。大きさは縮めてある
    const away = right + 1.7;
    road({ ...cable, thick: 1.7 }, [[jack[0], -1, rear + 0.1], [X(space.jack + 15), -1.3, rear + 0.7], [(jack[0] + right) / 2, -1.7, rear + 0.9], [right - 0.6, -1.5, rear + 0.6], [away, -0.4, 1.4], [away, 1.0, 0.2]].map((p) => new THREE.Vector3(...p)));
    speaker(new THREE.Vector3(away, 1.9, 0), 1);
  }

  /* ----- 見る向き。1本指・ドラッグ = 回す、2本指・ホイール = 拡大 ----- */
  const canvas = renderer.domElement, from = whole ? whole.centre : new THREE.Vector3(0.95, 0.55, 0), target = from.clone(), view = whole ? { yaw: 0.42, pitch: 0.14, zoom: 1 } : { yaw: -0.3, pitch: -0.52, zoom: 1 };
  // 全体は、近づくほどヘッドの方を向く
  canvas.className = whole ? 'isim-amp3d is-whole' : 'isim-amp3d'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'アンプの中を流れる電流');
  let [w, h] = [0, 0];
  function draw() {
    const [cw, ch] = [canvas.clientWidth, canvas.clientHeight];
    if (!cw || !ch) return;
    if (cw !== w || ch !== h) { [w, h] = [cw, ch]; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(cw, ch, false); camera.aspect = cw / ch; camera.updateProjectionMatrix(); }
    const lens = Math.tan(Math.PI / 12), fit = whole ? Math.max(whole.size.y * 0.56 / lens, Math.hypot(whole.size.x, whole.size.z) * 0.54 / lens / camera.aspect) + whole.size.z / 2 : Math.max(wide * 0.64 / lens / camera.aspect, wide * 1.1);
    if (whole) target.lerpVectors(from, whole.head, Math.min(1, Math.max(0, (view.zoom - 1) / 1.4)));
    const far = fit / view.zoom, flat = Math.cos(view.pitch) * far;
    camera.position.set(Math.sin(view.yaw) * flat, Math.sin(view.pitch) * far, Math.cos(view.yaw) * flat).add(target);
    camera.lookAt(target);
    renderer.render(scene, camera);
  }
  const held = new Map();
  let apart = 0;
  const zoom = (by) => { view.zoom = Math.max(0.7, Math.min(whole ? 9 : 5, view.zoom * by)); draw(); };
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); held.set(e.pointerId, [e.clientX, e.clientY]); apart = 0; });
  canvas.addEventListener('pointermove', (e) => {
    const was = held.get(e.pointerId);
    if (!was) return;
    held.set(e.pointerId, [e.clientX, e.clientY]);
    if (held.size === 1) {
      view.yaw -= (e.clientX - was[0]) * 0.008; view.pitch = Math.max(-1.5, Math.min(1.5, view.pitch + (e.clientY - was[1]) * 0.008));
      draw();
    } else {
      const [a, b] = [...held.values()], now = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (apart) zoom(now / apart);
      apart = now;
    }
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => { held.delete(e.pointerId); apart = 0; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  new ResizeObserver(draw).observe(canvas);
  return { node: canvas, parts, draw, view, strip: space.strip, turn: whole?.turn, setMode: whole?.setMode };
}
