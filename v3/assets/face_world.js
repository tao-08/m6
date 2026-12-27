/*
 * =====================================================================
 *  assets/face_world.js — 顔メーカーの部屋（three.js）。試作は公園だけ
 * =====================================================================
 *  人物は face_model.js、だれがどの部屋に出るかは face_rooms.js。
 *  WebGL のコンテキストは1つ。隠れている・画面の外では止める。prefers-reduced-motion では止まった姿にする。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { builder, createPerson, createDog, pose, shadowGeometry, shadowMaterial, SHADES, SUN, STRIDE, SEAT } from './face_model.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PI = Math.PI;

/** 斜め上の1方向からの光。影の面は暖かい色の環境光だけが当たる（黒くしない） */
export function lights(scene, shade = 'soft') {
  const level = SHADES[shade];
  if (!level.sun) { // 影なし
    scene.add(new THREE.HemisphereLight('#ffffff', '#e8d5c6', 2.45));
    const flat = new THREE.DirectionalLight('#fff6ea', 0.8);
    flat.position.set(-2, 4, 5);
    scene.add(flat);
    return;
  }
  scene.add(new THREE.AmbientLight('#ffeee6', level.amb));
  const sun = new THREE.DirectionalLight('#fbfdff', level.sun);
  sun.position.copy(SUN);
  scene.add(sun);
}

/** 公園の置き場所。横長の画面と縦長の画面で、道の形と立つ場所を変える。休む場所は道の内側で、たがいに重ならない */
const LAYOUTS = {
  wide: {
    half: 7.3, elevation: 30, target: [0, 0.2, 0.2], rx: 6.1, rz: 4.3, back: -5.8,
    bench: [0, -2.0], swing: [-3.6, -2.3], slide: [3.6, -2.3],
    spots: { sit: [[-0.75, -2.0], [0.75, -2.0]], cake: [[-2.4, 0.7]], guitar: [[2.5, 0.5]], ice: [[-4.3, 0.1]], wave: [[4.3, -0.1]], sleep: [[-0.2, 1.5]], floor: [[0, 0]] },
  },
  tall: {
    half: 3.65, elevation: 38, target: [0, 0.1, 0.4], rx: 3.05, rz: 6.2, back: -9.2,
    bench: [0, -3.6], swing: [-1.7, -7.6], slide: [1.7, -7.6],
    spots: { sit: [[-0.75, -3.6], [0.75, -3.6]], cake: [[-1.55, -1.2]], guitar: [[1.55, -1.3]], ice: [[0.2, 0.3]], wave: [[-1.4, 2.0]], sleep: [[0.3, 3.8]], floor: [[0, 0]] },
  },
};

/** 公園の動かない物。色つきで1つの形にまとめる */
function parkScene(layout, cast) {
  const ground = builder();
  const b = builder();
  const at = (g, x, y, z) => g.translate(x, y, z);
  const box = (w, h, d, x, y, z, c) => b.add(at(new THREE.BoxGeometry(w, h, d), x, y, z), c);
  const ball = (r, x, y, z, c, sy = 1) => b.add(at(new THREE.SphereGeometry(r, r < 0.1 ? 6 : 12, r < 0.1 ? 4 : 9).scale(1, sy, 1), x, y, z), c);
  /** a から b への丸い棒 */
  const rod = (from, to, r, c) => {
    const g = new THREE.CylinderGeometry(r, r, from.distanceTo(to), 8);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), to.clone().sub(from).normalize()));
    b.add(at(g, (from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2), c);
  };
  const shadows = []; // [x, z, 半径, 高さ]
  ground.add(new THREE.CircleGeometry(40, 48).rotateX(-PI / 2), '#a9d489');
  ground.add(at(new THREE.RingGeometry(0.88, 1.12, 64).rotateX(-PI / 2).scale(layout.rx, 1, layout.rz), 0, 0.002, 0), '#ecd9b0');
  const tree = (x, z, s) => {
    b.add(at(new THREE.CylinderGeometry(0.11 * s, 0.15 * s, 0.9 * s, 10), x, 0.45 * s, z), '#9c6b45');
    ball(0.62 * s, x, 1.35 * s, z, '#6fb267');
    ball(0.42 * s, x - 0.42 * s, 1.1 * s, z + 0.1, '#7fc072');
    ball(0.42 * s, x + 0.42 * s, 1.15 * s, z + 0.1, '#62a65c');
    shadows.push([x, z, 0.4 * s, 1.5 * s]);
  };
  const back = layout.back;
  tree(-5.6, back - 0.4, 1.5);
  tree(-2.2, back - 1.6, 1.2);
  tree(2.5, back - 1.4, 1.35);
  tree(5.8, back + 0.2, 1.6);
  for (let x = -10; x <= 10; x += 0.62) box(0.1, 0.55, 0.06, x, 0.27, back - 0.5, '#fffaf0');
  box(21, 0.07, 0.05, 0, 0.4, back - 0.52, '#fffaf0');
  // ベンチ（2人で座っても頭が重ならない長さ）
  const [bx, bz] = layout.bench;
  box(2.5, 0.08, 0.5, bx, SEAT - 0.04, bz, '#c98f5c');
  box(2.5, 0.2, 0.07, bx, SEAT + 0.3, bz - 0.3, '#b47c4d');
  for (const x of [-1.15, 0, 1.15]) { box(0.09, SEAT, 0.4, bx + x, SEAT / 2, bz, '#6b4a3a'); box(0.07, 0.5, 0.06, bx + x, SEAT + 0.15, bz - 0.3, '#6b4a3a'); }
  shadows.push([bx - 0.7, bz - 0.1, 0.45, 0.5], [bx + 0.7, bz - 0.1, 0.45, 0.5]);
  // ブランコ
  const [sx, sz] = layout.swing;
  for (const k of [-1, 1]) {
    for (const d of [-0.45, 0.45]) rod(V(sx + k * 0.95, 0, sz + d), V(sx + k * 0.85, 1.9, sz), 0.05, '#e26a5a');
    shadows.push([sx + k * 0.9, sz, 0.25, 1.2]);
  }
  rod(V(sx - 0.95, 1.9, sz), V(sx + 0.95, 1.9, sz), 0.06, '#e26a5a');
  for (const x of [-0.4, 0.4]) {
    for (const k of [-0.18, 0.18]) rod(V(sx + x + k, 1.9, sz), V(sx + x + k, 0.5, sz), 0.014, '#8d8f9c');
    box(0.46, 0.06, 0.24, sx + x, 0.48, sz, '#f0b43c');
  }
  // すべり台（左が階段、右がすべる面）
  const [lx, lz] = layout.slide;
  for (const d of [-0.25, 0.25]) {
    rod(V(lx - 0.95, 0, lz + d), V(lx - 0.45, 1.25, lz + d), 0.04, '#5d8fd0');
    rod(V(lx - 0.1, 0, lz + d), V(lx - 0.1, 1.2, lz + d), 0.045, '#5d8fd0');
    rod(V(lx - 0.45, 1.25, lz + d), V(lx - 0.45, 1.6, lz + d), 0.03, '#5d8fd0');
    rod(V(lx + 0.05, 1.24, lz + d), V(lx + 1.05, 0.28, lz + d), 0.045, '#e26a5a');
  }
  for (let i = 1; i < 5; i++) rod(V(lx - 0.95 + i * 0.1, i * 0.25, lz - 0.25), V(lx - 0.95 + i * 0.1, i * 0.25, lz + 0.25), 0.028, '#5d8fd0');
  box(0.55, 0.08, 0.55, lx - 0.22, 1.22, lz, '#f0b43c');
  b.add(at(new THREE.BoxGeometry(1.4, 0.05, 0.44).rotateZ(-0.765), lx + 0.55, 0.73, lz), '#ffd45e');
  box(0.35, 0.05, 0.44, lx + 1.18, 0.23, lz, '#ffd45e');
  shadows.push([lx - 0.4, lz, 0.4, 1.3], [lx + 0.6, lz, 0.4, 0.5]);
  // 花と草
  for (let i = 0; i < 60; i++) {
    const x = ((i * 73) % 97) / 97 * 16 - 8;
    const z = ((i * 41) % 89) / 89 * 13 - 6;
    if (Math.abs(Math.hypot(x / layout.rx, z / layout.rz) - 1) < 0.2) continue;
    ball(0.045, x, 0.04, z, ['#fff3a8', '#ffc2d4', '#ffffff', '#8cc473'][i % 4]);
  }
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(ground.build(), material), new THREE.Mesh(b.build(), material));
  // 動かない物の影は1つの形に焼き込む。接地の丸は影なしでは付けない
  if (cast) group.add(new THREE.Mesh(shadowGeometry(shadows, cast), shadowMaterial));
  return {
    group,
    dispose() { group.children.forEach((m) => m.geometry.dispose()); material.dispose(); },
  };
}

/**
 * 公園を作る。people = [{parts, action: walk|leash|sit|sleep|guitar|cake|ice|wave|floor}…]
 * 返り値: {ready, info(), step(秒), dispose()}。opts.manual なら自分では動かさない
 */
export function createPark(canvas, people, opts = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#cdebf7');
  lights(scene, opts.shade);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const tall = height > width;
  const layout = LAYOUTS[tall ? 'tall' : 'wide'];
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  const target = V(...layout.target);
  const dist = layout.half / (Math.tan(15 * PI / 180) * camera.aspect);
  const elevation = layout.elevation * PI / 180;
  camera.position.set(0, target.y + Math.sin(elevation) * dist, target.z + Math.cos(elevation) * dist);
  camera.lookAt(target);
  camera.far = dist + 60;
  camera.updateProjectionMatrix();

  const ground = parkScene(layout, SHADES[opts.shade || 'soft'].cast);
  scene.add(ground.group);

  const used = {};
  let walkers = 0;
  const actors = people.map((entry, i) => {
    const person = createPerson(entry.parts, ['smile', 'blink', 'sleep'], opts);
    scene.add(person.group);
    const actor = { person, action: entry.action, i };
    if (entry.action === 'walk' || entry.action === 'leash') {
      actor.lap = walkers++;
      if (entry.action === 'leash') {
        actor.dog = createDog(opts);
        actor.leash = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: '#d2453f' }));
        scene.add(actor.dog.group, actor.leash);
      }
    } else {
      const list = layout.spots[entry.action] || layout.spots.floor;
      const n = used[entry.action] = (used[entry.action] ?? -1) + 1;
      const [x, z] = list[n % list.length];
      person.group.position.set(x, 0, z);
      person.group.rotation.y = entry.action === 'sleep' || entry.action === 'sit' ? 0 : -x * 0.1;
    }
    return actor;
  });

  let time = 0;
  const speed = 0.75;
  const hand = V();
  /** 道（楕円）の上の位置と向き */
  const onPath = (angle) => ({ x: Math.cos(angle) * layout.rx, z: Math.sin(angle) * layout.rz });
  function step(t) {
    time = t;
    for (const a of actors) {
      const { person } = a;
      let phase;
      if (a.lap !== undefined) {
        const angle = a.lap * (PI * 2 / Math.max(1, walkers)) + t * speed * 2 / (layout.rx + layout.rz) + 0.5;
        const p = onPath(angle);
        const next = onPath(angle + 0.02);
        const yaw = Math.atan2(next.x - p.x, next.z - p.z);
        person.group.position.set(p.x, 0, p.z);
        person.group.rotation.y = yaw;
        // 進んだ距離に合わせて脚を振る（すべらないように）
        a.dist = (a.dist || 0) + (a.last ? Math.hypot(p.x - a.last.x, p.z - a.last.z) : 0);
        a.last = p;
        phase = a.dist / STRIDE * PI;
      }
      // 影は、人や犬が向きを変えても同じ側へ伸びる
      person.shadow.rotation.y = -person.group.rotation.y;
      const blink = (t + a.i * 1.7) % 4.3 < 0.13;
      pose(person, a.action, t + a.i * 0.9, { phase, mood: blink ? 'blink' : null, lookUp: elevation * 0.45 });
      if (a.dog) {
        const yaw = person.group.rotation.y;
        const side = V(0.7, 0, 0.22).applyAxisAngle(V(0, 1, 0), yaw);
        a.dog.group.position.copy(person.group.position).add(side);
        a.dog.group.rotation.y = yaw;
        a.dog.shadow.rotation.y = -yaw;
        a.dog.walk(phase * 1.5);
        hand.copy(person.hand('R'));
        const collar = V(0, 0.33, 0.14).applyAxisAngle(V(0, 1, 0), yaw).add(a.dog.group.position);
        a.leash.position.copy(hand);
        a.leash.scale.y = hand.distanceTo(collar);
        a.leash.quaternion.setFromUnitVectors(V(0, 1, 0), collar.sub(hand).normalize());
      }
    }
    renderer.render(scene, camera);
  }

  let raf = 0;
  let start = 0;
  let visible = true;
  const frame = (now) => { start ||= now - time * 1000; step((now - start) / 1000); raf = requestAnimationFrame(frame); };
  const run = () => {
    const go = !opts.manual && !still && visible && !document.hidden;
    if (go && !raf) { start = 0; raf = requestAnimationFrame(frame); }
    if (!go && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  const seen = new IntersectionObserver((list) => { visible = list[0].isIntersecting; run(); });
  seen.observe(canvas);
  document.addEventListener('visibilitychange', run);
  const lost = (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; opts.onLost?.(); };
  canvas.addEventListener('webglcontextlost', lost);

  const ready = Promise.all(actors.map((a) => a.person.ready)).then(() => { step(time); run(); });
  return {
    ready,
    step,
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
    dispose() {
      cancelAnimationFrame(raf);
      seen.disconnect();
      document.removeEventListener('visibilitychange', run);
      canvas.removeEventListener('webglcontextlost', lost);
      actors.forEach((a) => a.person.dispose());
      ground.dispose();
      renderer.dispose();
    },
  };
}
