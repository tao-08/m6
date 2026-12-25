/* =====================================================================
 *  assets/crane/view.js — クレーンゲームの描画（three.js）。sim.js の状態を写すだけで、物理は持たない
 *  動かない部分は色つきで1つの形にまとめて、描画の回数を抑える
 *  単位と座標は sim.js と同じ（x 右 / y 上 / z 手前）
 * ===================================================================== */
import * as THREE from '../toon/vendor/three.module.js';
import { prizeMesh } from './models.js';
import { W, D, HOLE, LIP, TOP, FINGER, FINGER_W } from './sim.js';

const BG = '#ffdf9e';
const RED = '#e2342d';
const WALL_H = 2.9;
const RAIL_Y = TOP + .68;
const FOV = 34;
const ELEVATION = .26;      // カメラの見下ろす角度
const LOOK_Y = 1.35;
const TURN_SEC = .35;
/** 画面に収める範囲（台全体） */
const FIT = [-1, 1].flatMap((i) => [-.6, 3.38].flatMap((y) => [-1, 1].map((k) => [i * (W + .15), y, k * (D + .15)])));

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

/** 台（床・枠・看板・下の板） */
function cabinet() {
  const floor = '#fff3d6';
  const parts = [
    // 床は sim.js と同じ2枚。左手前に取り出し口の穴が開く
    [box(W - HOLE.x, .1, D * 2), floor, [(HOLE.x + W) / 2, -.05, 0]],
    [box(HOLE.x + W, .1, HOLE.z + D), floor, [(HOLE.x - W) / 2, -.05, (HOLE.z - D) / 2]],
    // 下の板
    [box(W * 2 + .24, .52, .05), RED, [0, -.36, D + .04]],
    ...[-1, 1].map((k) => [box(.05, .52, D * 2 + .1), RED, [k * (W + .04), -.36, 0]]),
    [box(W * 2 + .24, .07, .07), '#ffd23f', [0, -.07, D + .05]],
    // 取り出し口のふた
    [box(HOLE.x + W - .1, .34, .02), '#5a2430', [(HOLE.x - W) / 2, -.37, D + .075]],
    // 囲いのふち
    [box(.05, .04, D - HOLE.z), RED, [HOLE.x, LIP, (HOLE.z + D) / 2]],
    [box(HOLE.x + W, .04, .05), RED, [(HOLE.x - W) / 2, LIP, HOLE.z]],
    // 看板
    [box(W * 2 + .3, .34, .14), RED, [0, 3.18, D + .07]],
    // アームのレール（左右）
    ...[-1, 1].map((k) => [box(.07, .07, D * 2), '#b9bfc9', [k * (W - .04), RAIL_Y, 0]]),
  ];
  for (const i of [-1, 1]) {
    parts.push([box(.08, .1, D * 2 + .2), RED, [i * (W + .07), 2.98, 0]]);
    parts.push([box(W * 2 + .2, .1, .08), RED, [0, 2.98, i * (D + .07)]]);
    for (const k of [-1, 1]) parts.push([box(.12, 3.65, .12), RED, [i * (W + .07), 1.2, k * (D + .07)]]);
  }
  const bulb = new THREE.SphereGeometry(.045, 8, 6);
  for (let i = 0; i < 13; i++) parts.push([bulb.clone(), i % 2 ? '#fff8d8' : '#ffd23f', [(i - 6) * .26, 3.18, D + .15]]);
  bulb.dispose();
  const mesh = new THREE.Mesh(merge(parts), painted());
  mesh.receiveShadow = true;
  return mesh;
}

/** 奥と左右の壁。内向きの片面なので、横から見るときは手前の壁が消える */
function walls() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = '#ffeec6';
  c.fillRect(0, 0, 128, 128);
  c.fillStyle = '#ffdc8f';
  [[32, 32], [96, 96]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 15, 0, 7); c.fill(); });
  c.fillStyle = '#ffc3ad';
  [[96, 32], [32, 96]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const plane = (width, turnY) => {
    const g = new THREE.PlaneGeometry(width, WALL_H);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width / .6, uv.getY(i) * WALL_H / .6);
    g.rotateY(turnY);
    return g;
  };
  return new THREE.Mesh(merge([
    [plane(W * 2, 0), '#fff', [0, WALL_H / 2, -D]],
    [plane(D * 2, Math.PI / 2), '#fff', [-W, WALL_H / 2, 0]],
    [plane(D * 2, -Math.PI / 2), '#fff', [W, WALL_H / 2, 0]],
  ]), new THREE.MeshLambertMaterial({ map }));
}

/** 爪1本。原点は付け根。3本とも同じ形を向きだけ変えて使う */
function fingerShape() {
  const r = FINGER[0][0];
  const parts = FINGER_W.map((half, k) => {
    const [ax, ay] = FINGER[k];
    const [bx, by] = FINGER[k + 1];
    const g = box(Math.hypot(bx - ax, by - ay) + .02, .032, half * 2);
    g.rotateZ(Math.atan2(by - ay, bx - ax));
    return [g, k === 2 ? RED : '#dfe3ea', [(ax + bx) / 2 - r, (ay + by) / 2, 0]];
  });
  parts.push([new THREE.SphereGeometry(.035, 10, 8), '#dfe3ea']);
  return merge(parts);
}

export function createView(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  const camera = new THREE.PerspectiveCamera(FOV, 1, .5, 40);

  const hemi = () => new THREE.HemisphereLight('#ffffff', '#d9a878', 2.1);
  const sunlight = () => {
    const l = new THREE.DirectionalLight('#fff4e0', 1.5);
    l.position.set(1.3, 4.6, 2.2);
    return l;
  };
  const sun = sunlight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -2.3, right: 2.3, top: 2.1, bottom: -2.1, near: 2, far: 8.5 });
  sun.shadow.bias = -.0005;
  sun.shadow.normalBias = .02;
  scene.add(hemi(), sun, cabinet(), walls());

  // 取り出し口の暗い穴と、透ける囲い
  const pit = new THREE.Mesh(
    box(HOLE.x + W, .5, D - HOLE.z),
    new THREE.MeshBasicMaterial({ color: '#3a1f28', side: THREE.BackSide }),
  );
  pit.position.set((HOLE.x - W) / 2, -.351, (HOLE.z + D) / 2);
  const glass = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: .4, depthWrite: false, side: THREE.DoubleSide });
  const lip = new THREE.Mesh(merge([
    [new THREE.PlaneGeometry(D - HOLE.z, LIP).rotateY(Math.PI / 2), '#fff', [HOLE.x, LIP / 2, (HOLE.z + D) / 2]],
    [new THREE.PlaneGeometry(HOLE.x + W, LIP), '#fff', [(HOLE.x - W) / 2, LIP / 2, HOLE.z]],
  ]), glass);
  scene.add(pit, lip);

  // ---------- アーム ----------
  const steel = new THREE.MeshLambertMaterial({ color: '#b9bfc9' });
  const rail = new THREE.Mesh(box(W * 2 - .08, .06, .1), steel);
  const carriage = new THREE.Mesh(box(.3, .16, .26), new THREE.MeshLambertMaterial({ color: RED }));
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, 1, 6), new THREE.MeshLambertMaterial({ color: '#5d6472' }));
  const hub = new THREE.Mesh(merge([
    [new THREE.CylinderGeometry(.115, .115, .1, 20), '#dfe3ea'],
    [new THREE.CylinderGeometry(.118, .118, .025, 20), '#ffffff', [0, .06, 0]],
    [new THREE.SphereGeometry(.095, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), RED, [0, .07, 0]],
  ]), painted());
  hub.castShadow = true;
  const shape = fingerShape();
  const metal = painted();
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
    sync(sim, 0);
  }

  // ---------- カメラ ----------
  let side = false;
  let turned = 0; // 0 = 正面、1 = 横
  let dist = [8, 8];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const axes = (az) => {
    const [s, c, se, ce] = [Math.sin(az), Math.cos(az), Math.sin(ELEVATION), Math.cos(ELEVATION)];
    return { dir: [s * ce, se, c * ce], right: [c, 0, -s], up: [-s * se, ce, -c * se] };
  };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  /** 台の角がすべて画面に入る距離 */
  function fit(az) {
    const { dir, right, up } = axes(az);
    const tanV = Math.tan((FOV * Math.PI) / 360);
    const tanH = tanV * camera.aspect;
    return Math.max(...FIT.map(([x, y, z]) => {
      const p = [x, y - LOOK_Y, z];
      return dot(p, dir) + Math.max(Math.abs(dot(p, right)) / tanH, Math.abs(dot(p, up)) / tanV);
    }));
  }

  function place() {
    const e = turned * turned * (3 - 2 * turned);
    const { dir } = axes(e * Math.PI / 2);
    const d = dist[0] + (dist[1] - dist[0]) * e;
    camera.position.set(dir[0] * d, LOOK_Y + dir[1] * d, dir[2] * d);
    camera.lookAt(0, LOOK_Y, 0);
  }

  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dist = [fit(0), fit(Math.PI / 2)];
    place();
  }

  function sync(sim, dt) {
    const goal = side ? 1 : 0;
    if (turned !== goal) {
      const step = reduced.matches ? 1 : dt / TURN_SEC;
      turned = goal > turned ? Math.min(1, turned + step) : Math.max(0, turned - step);
      place();
    }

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
    mesh.geometry.computeBoundingSphere();
    const { center, radius } = mesh.geometry.boundingSphere;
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
    attach,
    sync,
    render,
    resize,
    thumb,
    degrade,
    setSide(v) { side = !!v; },
    get side() { return side; },
    set side(v) { side = !!v; },
    get moving() { return turned !== (side ? 1 : 0); },
  };
}
