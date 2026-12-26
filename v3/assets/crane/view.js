/* =====================================================================
 *  assets/crane/view.js — クレーンゲームの描画（three.js）。sim.js の状態を写すだけで、物理は持たない
 *  動かない部分は色つきで材質ごとに1つの形にまとめて、描画の回数を抑える
 *  爪・レールは金属、枠と看板は塗装のつや。映り込みは小さい部屋を一度だけ描いて作る（外部の画像は使わない）
 *  単位と座標は sim.js と同じ（x 右 / y 上 / z 手前）
 *  カメラは実機をのぞき込む視点。向き・高さ・近さを変えられて、アームを追う。
 *  ガラスより中には入れず、それより寄るときは画角を狭める。視界をふさぐ枠は隠す
 * ===================================================================== */
import * as THREE from '../toon/vendor/three.module.js';
import { prizeMesh, bevelBox, gloss, setEnvironment, THUMB_TURN } from './models.js';
import { W, D, HOLE, LIP, TOP, FINGER, FINGER_W } from './sim.js';

const BG = '#ffdf9e';
const RED = '#e2342d';
const WALL_H = 2.9;
const RAIL_Y = TOP + .68;
const FOV = 48;
const TAN = Math.tan((FOV * Math.PI) / 360);
const DEG = Math.PI / 180;
const AZ_MAX = 100 * DEG;
const EL = { min: 5 * DEG, max: 60 * DEG, start: 22 * DEG };
const NEAREST = 1.2;  // いちばん寄ったときの距離（景品1個が画面の高さの半分くらい）
const CENTER_Y = 1.35;
const LOOK_Y = 1.1;
const corners = (x, ys, z) => [-x, x].flatMap((i) => ys.flatMap((y) => [-z, z].map((k) => [i, y, k])));
/** 画面に収める範囲（注視点から見た位置）。台全体 / はじめの近さ（上のアームと景品の山） */
const WHOLE = corners(W + .15, [-.6 - CENTER_Y, 3.38 - CENTER_Y], D + .15);
const CLOSE_UP = corners(.95, [.1 - LOOK_Y, 2.65 - LOOK_Y], .6);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;

/** [形, 色, 位置] を1つの形にまとめる */
function merge(parts) {
  const out = { position: [], normal: [], uv: [], color: [] };
  const c = new THREE.Color();
  for (const [geo, color, [x, y, z] = [0, 0, 0]] of parts) {
    const g = geo.toNonIndexed();
    g.translate(x, y, z);
    c.set(color);
    out.position.push(...g.attributes.position.array);
    out.normal.push(...g.attributes.normal.array);
    out.uv.push(...g.attributes.uv.array);
    for (let i = 0; i < g.attributes.position.count; i++) out.color.push(c.r, c.g, c.b);
    g.dispose();
    geo.dispose();
  }
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(out)) g.setAttribute(name, new THREE.Float32BufferAttribute(a, name === 'uv' ? 2 : 3));
  return g;
}

const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const painted = () => new THREE.MeshLambertMaterial({ vertexColors: true });
const metallic = () => gloss({ vertexColors: true, metalness: .8, roughness: .3 }, 1);
const lacquer = () => gloss({ vertexColors: true, roughness: .28 }, .45);

/** 台（床・下の板・枠・看板・レール・電球）。parts は視界をふさぐときに隠すまとまり */
function cabinet() {
  const floor = '#f7e2bb';
  // 床は sim.js と同じ2枚。左手前に取り出し口の穴が開く
  const slabs = [[W - HOLE.x, D * 2, (HOLE.x + W) / 2, 0], [HOLE.x + W, HOLE.z + D, (HOLE.x - W) / 2, (HOLE.z - D) / 2]];
  const paint = [
    // 下の板
    [bevelBox(W * 2 + .24, .52, .06, .02), RED, [0, -.36, D + .04]],
    ...[-1, 1].map((k) => [bevelBox(.06, .52, D * 2 + .1, .02), RED, [k * (W + .04), -.36, 0]]),
    [bevelBox(W * 2 + .24, .07, .07, .025), '#ffc21f', [0, -.07, D + .05]],
    // 取り出し口のふた
    [bevelBox(HOLE.x + W - .1, .34, .03, .012), '#5a2430', [(HOLE.x - W) / 2, -.37, D + .075]],
    // 囲いのふち
    [bevelBox(.05, .045, D - HOLE.z, .018), RED, [HOLE.x, LIP, (HOLE.z + D) / 2]],
    [bevelBox(HOLE.x + W, .045, .05, .018), RED, [(HOLE.x - W) / 2, LIP, HOLE.z]],
  ];

  const red = lacquer();
  const steel = metallic();
  const parts = [];
  const part = (samples, ...meshes) => {
    const group = new THREE.Group();
    group.add(...meshes);
    parts.push({ group, samples: samples.map((v) => new THREE.Vector3(...v)) });
  };
  const along = (from, to) => Array.from({ length: 9 }, (_, i) => from.map((v, k) => mix(v, to[k], i / 8)));
  // 四隅の柱
  for (const i of [-1, 1]) {
    for (const k of [-1, 1]) {
      const [x, z] = [i * (W + .07), k * (D + .07)];
      part(along([x, 0, z], [x, 2.9, z]), new THREE.Mesh(merge([[bevelBox(.12, 3.65, .12, .04), RED, [x, 1.2, z]]]), red));
    }
  }
  // 上の枠。手前は看板と電球、左右はレールも一緒
  const bulb = new THREE.SphereGeometry(.047, 10, 8);
  const bulbs = Array.from({ length: 13 }, (_, i) => [bulb.clone(), i % 2 ? '#fffdf0' : '#ffe45c', [(i - 6) * .26, 3.18, D + .17]]);
  bulb.dispose();
  for (const i of [-1, 1]) {
    const x = i * (W + .07);
    part(along([x, 2.98, -D], [x, 2.98, D]),
      new THREE.Mesh(merge([[bevelBox(.08, .1, D * 2 + .2, .025), RED, [x, 2.98, 0]]]), red),
      new THREE.Mesh(merge([[bevelBox(.07, .07, D * 2, .025), '#d3d9e4', [i * (W - .04), RAIL_Y, 0]]]), steel));
  }
  part(along([-W, 2.98, -D - .07], [W, 2.98, -D - .07]), new THREE.Mesh(merge([[bevelBox(W * 2 + .2, .1, .08, .025), RED, [0, 2.98, -D - .07]]]), red));
  part([...along([-W, 2.98, D + .07], [W, 2.98, D + .07]), ...along([-W, 3.25, D + .1], [W, 3.25, D + .1])],
    new THREE.Mesh(merge([
      [bevelBox(W * 2 + .2, .1, .08, .025), RED, [0, 2.98, D + .07]],
      [bevelBox(W * 2 + .3, .34, .14, .05), RED, [0, 3.18, D + .07]],
      [bevelBox(W * 2 + .14, .22, .03, .012), '#a3171f', [0, 3.18, D + .14]],
    ]), red),
    new THREE.Mesh(merge(bulbs), new THREE.MeshBasicMaterial({ vertexColors: true })));

  const bed = new THREE.Mesh(merge(slabs.map(([w, d, x, z]) => [box(w, .1, d), floor, [x, -.05, z]])), painted());
  bed.receiveShadow = true;

  // 壁ぎわの床を少し暗くして、奥行きを出す
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
  [[0, 0, 22, 0], [128, 0, 106, 0], [0, 0, 0, 28], [0, 128, 0, 116]].forEach((line) => {
    const g = c.createLinearGradient(...line);
    g.addColorStop(0, 'rgba(120,55,30,.34)');
    g.addColorStop(1, 'rgba(120,55,30,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const shade = merge(slabs.map(([w, d, x, z]) => [new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), '#fff', [x, .002, z]]));
  const { position, uv } = shade.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (position.getX(i) + W) / (W * 2), (D - position.getZ(i)) / (D * 2));
  const dim = new THREE.Mesh(shade, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }));

  return { meshes: [bed, dim, new THREE.Mesh(merge(paint), red), ...parts.map((p) => p.group)], parts };
}

/** 奥と左右の壁。内向きの片面なので、横から見るときは手前の壁が消える */
function walls() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff1cf';
  c.fillRect(0, 0, 128, 128);
  c.fillStyle = '#ffe09a';
  [[32, 32], [96, 96]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 15, 0, 7); c.fill(); });
  c.fillStyle = '#ffc3ad';
  [[96, 32], [32, 96]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const plane = (width, turnY) => {
    const g = new THREE.PlaneGeometry(width, WALL_H, 1, 8);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width / .6, uv.getY(i) * WALL_H / .6);
    g.rotateY(turnY);
    return g;
  };
  const g = merge([
    [plane(W * 2, 0), '#fff', [0, WALL_H / 2, -D]],
    [plane(D * 2, Math.PI / 2), '#fff', [-W, WALL_H / 2, 0]],
    [plane(D * 2, -Math.PI / 2), '#fff', [W, WALL_H / 2, 0]],
  ]);
  // 照明の色に濁らないように光を当てず、下の方と横の壁の暗さは色で付ける
  const { position, normal, color } = g.attributes;
  for (let i = 0; i < color.count; i++) {
    const k = (.74 + .26 * Math.min(1, position.getY(i) / .8)) * (Math.abs(normal.getX(i)) > .5 ? .9 : 1);
    color.setXYZ(i, k, k, k);
  }
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, vertexColors: true }));
}

/** 爪1本。原点は付け根。3本とも同じ形を向きだけ変えて使う */
function fingerShape() {
  const r = FINGER[0][0];
  const steel = '#dce2ee';
  const parts = FINGER_W.map((half, k) => {
    const [ax, ay] = FINGER[k];
    const [bx, by] = FINGER[k + 1];
    const g = bevelBox(Math.hypot(bx - ax, by - ay) + .02, .036, half * 2, .014);
    g.rotateZ(Math.atan2(by - ay, bx - ax));
    return [g, k === 2 ? RED : steel, [(ax + bx) / 2 - r, (ay + by) / 2, 0]];
  });
  // 付け根と曲がり目の軸
  FINGER.slice(0, 3).forEach(([x, y], k) => {
    parts.push([new THREE.CylinderGeometry(.028, .028, FINGER_W[Math.max(0, k - 1)] * 2 + .016, 12).rotateX(Math.PI / 2), steel, [x - r, y, 0]]);
  });
  return merge(parts);
}

/** 映り込みの元になる小さい部屋（天井の明かりと細い照明）。一度描いたら捨てる */
function environment(renderer) {
  const room = new THREE.Scene();
  const panel = (w, h, d, color, x, y, z, side = THREE.FrontSide) => {
    const m = new THREE.Mesh(box(w, h, d), new THREE.MeshBasicMaterial({ side }));
    m.material.color.setRGB(...color);
    m.position.set(x, y, z);
    room.add(m);
  };
  panel(12, 10, 12, [.55, .4, .3], 0, 0, 0, THREE.BackSide);
  panel(11, .1, 11, [.12, .07, .06], 0, -4.8, 0);
  panel(7, .1, 7, [3.2, 2.9, 2.4], 0, 4.8, 0);
  panel(.1, 7, 1.4, [2.6, 2.4, 2.2], -5.8, .5, 1);
  panel(.1, 7, 1, [1.6, 1.7, 2.2], 5.8, .5, -2);
  panel(8, 1.1, .1, [2.2, 2, 1.8], 0, 1.8, 5.8);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(room, .03);
  pmrem.dispose();
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return texture;
}

export function createView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  setEnvironment(environment(renderer));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  const camera = new THREE.PerspectiveCamera(FOV, 1, .08, 40);

  const hemi = () => new THREE.HemisphereLight('#fff6ea', '#77506a', 1.6);
  const sunlight = () => {
    const l = new THREE.DirectionalLight('#fff0d0', 2.1);
    l.position.set(-1.7, 4.2, 2.6);
    return l;
  };
  const sun = sunlight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -2.3, right: 2.3, top: 2.1, bottom: -2.1, near: 2, far: 8.5 });
  sun.shadow.radius = 4;
  sun.shadow.bias = -.0005;
  sun.shadow.normalBias = .02;
  const stand = cabinet();
  scene.add(hemi(), sun, ...stand.meshes, walls());

  // 取り出し口の暗い穴と、透ける囲い
  const pit = new THREE.Mesh(
    box(HOLE.x + W, .5, D - HOLE.z),
    new THREE.MeshBasicMaterial({ color: '#3a1f28', side: THREE.BackSide }),
  );
  pit.position.set((HOLE.x - W) / 2, -.351, (HOLE.z + D) / 2);
  const glass = gloss({ color: '#ffffff', roughness: .08, transparent: true, opacity: .35, depthWrite: false, side: THREE.DoubleSide }, .8);
  const lip = new THREE.Mesh(merge([
    [new THREE.PlaneGeometry(D - HOLE.z, LIP).rotateY(Math.PI / 2), '#fff', [HOLE.x, LIP / 2, (HOLE.z + D) / 2]],
    [new THREE.PlaneGeometry(HOLE.x + W, LIP), '#fff', [(HOLE.x - W) / 2, LIP / 2, HOLE.z]],
  ]), glass);
  scene.add(pit, lip);

  // ---------- アーム ----------
  const rail = new THREE.Mesh(bevelBox(W * 2 - .08, .06, .1, .022), gloss({ color: '#d3d9e4', metalness: .8, roughness: .3 }, 1));
  const carriage = new THREE.Mesh(bevelBox(.3, .16, .26, .045), gloss({ color: RED, roughness: .28 }, .45));
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, 1, 8), gloss({ color: '#767f91', metalness: .8, roughness: .35 }, 1));
  const hub = new THREE.Mesh(merge([
    [new THREE.LatheGeometry([[0, -.055], [.1, -.055], [.115, -.04], [.115, .035], [.1, .05], [0, .05]].map(([x, y]) => new THREE.Vector2(x, y)), 24), '#dce2ee'],
    [new THREE.CylinderGeometry(.119, .119, .022, 24), '#ffffff', [0, .056, 0]],
    [new THREE.SphereGeometry(.095, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), RED, [0, .065, 0]],
  ]), metallic());
  hub.castShadow = true;
  const shape = fingerShape();
  const metal = metallic();
  const fingers = [0, 1, 2].map((i) => {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(shape, metal);
    mesh.rotation.y = -((i * Math.PI * 2) / 3 + Math.PI / 6);
    mesh.castShadow = true;
    group.add(mesh);
    return group;
  });
  scene.add(rail, carriage, cable, hub, ...fingers);

  // ---------- 狙いの目印（奥行きが分かるように、真下の物の上に輪を出す） ----------
  const mark = (geo, opacity) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity, depthTest: false, depthWrite: false }));
  const ring = mark(new THREE.RingGeometry(.085, .13, 28).rotateX(-Math.PI / 2), .95);
  const beam = mark(new THREE.CylinderGeometry(.012, .012, 1, 6), .3);
  ring.renderOrder = beam.renderOrder = 2;
  scene.add(ring, beam);
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);

  const meshes = new Map(); // sim の景品 → mesh

  function attach(sim) {
    meshes.forEach((m) => scene.remove(m));
    meshes.clear();
    sim.prizes.forEach((p) => {
      const m = prizeMesh(p.id);
      meshes.set(p, m);
      scene.add(m);
    });
    snap = true;
    sync(sim, 0);
  }

  // ---------- カメラ ----------
  // az = 正面からの向き、el = 見下ろす角度、near = はじめの距離に対する倍率の対数（負が近い）
  const goal = { az: 0, el: EL.start, near: 0, x: 0, y: LOOK_Y, z: 0 };
  const cur = { ...goal };
  let snap = true;
  let rate = 20; // 目標に近づく速さ
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const axes = (az, el) => {
    const [s, c, se, ce] = [Math.sin(az), Math.cos(az), Math.sin(el), Math.cos(el)];
    return { dir: [s * ce, se, c * ce], right: [c, 0, -s], up: [-s * se, ce, -c * se] };
  };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  /** 点がすべて画面に入る距離 */
  function fit(points, az, el) {
    const { dir, right, up } = axes(az, el);
    return Math.max(...points.map((p) => dot(p, dir) + Math.max(Math.abs(dot(p, right)) / (TAN * camera.aspect), Math.abs(dot(p, up)) / TAN)));
  }

  /** いまの向きでの、はじめの距離と近さの範囲 */
  function range({ az, el }) {
    const base = fit(CLOSE_UP, az, el);
    return { base, min: Math.log(NEAREST / base), max: Math.max(0, Math.log(fit(WHOLE, az, el) / base)) };
  }

  /** near が 寄り / 引き のどこまで来ているか（0〜1） */
  function amount() {
    const { min, max } = range(goal);
    return { zin: clamp(goal.near / min || 0, 0, 1), zout: clamp(goal.near / max || 0, 0, 1) };
  }

  /** 注視点の目標。アームを追い、下ろしている間は少しアームの高さへ寄る。引くほど台の中央へ */
  function follow(sim) {
    const { zin, zout } = amount();
    const rest = mix(LOOK_Y, .55, zin);
    const claw = sim.pos.y - .4;
    const lean = sim.phase === 'aim' || sim.phase === 'open' ? 0 : claw < rest ? mix(.35, 1, zin) : zin * .8;
    goal.x = clamp(sim.pos.x * mix(.65, 1, zin), -1.2, 1.2) * (1 - zout);
    goal.z = clamp(sim.pos.z * mix(.3, 1, zin), -.8, .8) * (1 - zout);
    goal.y = mix(mix(rest, claw, lean), CENTER_Y, zout);
  }

  const settled = () => Object.keys(goal).every((k) => Math.abs(goal[k] - cur[k]) < .002);
  const eye = new THREE.Vector3();
  const seen = new THREE.Vector3();

  function place() {
    const { base, min, max } = range(cur);
    const want = base * Math.exp(clamp(cur.near, min, max));
    const { dir } = axes(cur.az, cur.el);
    // ガラス（と上の枠）より中には入らない。それより寄るときは画角を狭める
    const out = [[cur.x, dir[0], W + .25], [cur.z, dir[2], D + .25]]
      .map(([at, v, edge]) => (Math.abs(v) < 1e-6 ? Infinity : (edge - at * Math.sign(v)) / Math.abs(v)));
    const dist = Math.max(want, Math.min(...out, (3.05 - cur.y) / dir[1]));
    camera.position.set(cur.x + dir[0] * dist, cur.y + dir[1] * dist, cur.z + dir[2] * dist);
    camera.lookAt(cur.x, cur.y, cur.z);
    camera.fov = (2 * Math.atan((TAN * want) / dist)) / DEG;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // 注視点より手前で画面の中ほどに来る枠と、レンズのすぐ前の枠は隠す
    const far = cur.near > max * .5; // 引いて台全体を見ているときは隠さない
    stand.parts.forEach(({ group, samples }) => {
      group.visible = far || !samples.some((v) => {
        const depth = -eye.copy(v).applyMatrix4(camera.matrixWorldInverse).z;
        if (camera.position.distanceTo(v) < .9) return true;
        if (depth <= 0 || depth > dist - .2) return false;
        seen.copy(v).project(camera);
        return Math.abs(seen.x) < .62 && Math.abs(seen.y) < .6;
      });
    });
  }

  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    place();
  }

  /** 指やホイールの分だけ向きを変える（ラジアン） */
  function orbit(az, el) {
    rate = 20;
    goal.az = clamp(goal.az + az, -AZ_MAX, AZ_MAX);
    goal.el = clamp(goal.el + el, EL.min, EL.max);
  }

  /** ratio 倍に拡大する。もう変えられなければ false */
  function zoomBy(ratio) {
    const { min, max } = range(goal);
    const from = clamp(goal.near, min, max);
    const to = clamp(from - Math.log(ratio), min, max);
    rate = 20;
    goal.near = to;
    return Math.abs(to - from) > 1e-4;
  }

  /** 正面 / 右横へなめらかに回る */
  function preset(side) {
    rate = 9;
    goal.az = side ? Math.PI / 2 : 0;
    goal.el = EL.start;
  }

  function reset() {
    preset(false);
    goal.near = 0;
  }

  function sync(sim, dt) {
    follow(sim);
    if (snap || reduced.matches) Object.assign(cur, goal);
    else if (!settled()) {
      const k = 1 - Math.exp(-rate * dt);
      // 追いかけるほうはゆっくり（行き過ぎない）
      const slow = 1 - Math.exp(-5 * dt);
      for (const key of Object.keys(goal)) cur[key] += (goal[key] - cur[key]) * ('xyz'.includes(key) ? slow : k);
      if (settled()) Object.assign(cur, goal);
    }
    snap = false;
    place();

    const left = new Set(sim.prizes);
    meshes.forEach((m, p) => {
      if (!left.has(p)) {
        scene.remove(m);
        meshes.delete(p);
        return;
      }
      const t = p.body.translation();
      const q = p.body.rotation();
      m.position.set(t.x, t.y, t.z);
      m.quaternion.set(q.x, q.y, q.z, q.w);
      m.visible = t.y > -.45; // 穴の底より下は描かない
    });

    const { x, y, z } = sim.pos;
    hub.position.set(x, y, z);
    sim.fingers.forEach((body, i) => {
      const t = body.translation();
      const q = body.rotation();
      fingers[i].position.set(t.x, t.y, t.z);
      fingers[i].quaternion.set(q.x, q.y, q.z, q.w);
    });
    rail.position.set(0, RAIL_Y, z);
    carriage.position.set(x, RAIL_Y - .08, z);
    const from = RAIL_Y - .16;
    const to = y + .12;
    cable.position.set(x, (from + to) / 2, z);
    cable.scale.y = Math.max(.01, from - to);

    ring.visible = beam.visible = sim.phase === 'aim';
    if (ring.visible) {
      scene.updateMatrixWorld();
      ray.set(new THREE.Vector3(x, y, z), down);
      const hit = ray.intersectObjects([...meshes.values()], false)[0];
      const floor = hit ? Math.max(0, hit.point.y) : 0;
      ring.position.set(x, floor + .012, z);
      // 寄ったときに目印が大きくなりすぎないように
      const size = clamp(camera.position.distanceTo(ring.position) / 3.5, .5, 1);
      ring.scale.setScalar(size);
      beam.scale.x = beam.scale.z = size;
      const h = Math.max(.01, y - .1 - floor);
      beam.position.set(x, floor + h / 2, z);
      beam.scale.y = h;
    }
  }

  const render = () => renderer.render(scene, camera);

  // ---------- 取った景品の小さい絵 ----------
  const thumbs = {};
  function thumb(id) {
    if (thumbs[id]) return thumbs[id];
    const alone = new THREE.Scene();
    const mesh = prizeMesh(id);
    mesh.rotation.y = THUMB_TURN[id] ?? 0;
    mesh.geometry.computeBoundingSphere();
    const { radius } = mesh.geometry.boundingSphere;
    const center = mesh.geometry.boundingSphere.center.clone().applyEuler(mesh.rotation);
    const eye = new THREE.PerspectiveCamera(30, 1, .1, 20);
    const d = (radius / Math.sin((15 * Math.PI) / 180)) * 1.12; // 端に触れないように余白
    eye.position.set(center.x, center.y + d * .35, center.z + d * .94);
    eye.lookAt(center);
    alone.add(hemi(), sunlight(), mesh);

    // 同じ renderer を一時的に小さくして描き、すぐに戻す
    const size = renderer.getSize(new THREE.Vector2());
    const ratio = renderer.getPixelRatio();
    renderer.setPixelRatio(1);
    renderer.setSize(128, 128, false);
    renderer.setClearColor(0x000000, 0);
    renderer.render(alone, eye);
    thumbs[id] = canvas.toDataURL();
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.x, size.y, false);
    render();
    return thumbs[id];
  }

  /** 遅い端末向けに画質を下げる。下げる余地がなければ false */
  function degrade() {
    if (renderer.getPixelRatio() > 1) {
      renderer.setPixelRatio(1);
      resize();
    } else if (sun.castShadow) {
      sun.castShadow = false;
    } else return false;
    return true;
  }

  resize();

  return {
    orbit,
    zoomBy,
    preset,
    reset,
    attach,
    sync,
    render,
    resize,
    thumb,
    degrade,
    get az() { return goal.az; },
    get moving() { return !settled(); },
  };
}
