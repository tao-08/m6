/* =====================================================================
 *  assets/casino_dice.js — アビーカジノのチンチロ（どんぶりと3Dのサイコロ）
 * =====================================================================
 *  出目はサーバーが決める。ここは、かき混ぜて投げる操作と、渡された目で止まる動きだけ。casino.js から読み込む。
 *  投げた瞬間に止まるまでの動きをすべて計算し、最後に上を向く面に渡された目が来るよう、模様の向きを回しておく。
 *  サイコロ同士は水平方向の円として当てる。高さは8つの角が器にめり込まない所にする。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

const EDGE = 0.95;
const HALF = EDGE / 2;
const FLAT = 1.9; // 器の底の平らな半径
const RIM = 2.8;
const REACH = RIM - 0.6; // サイコロの中心が動ける半径
const NEAR = EDGE * 1.36; // サイコロ同士が当たる距離
const GRAVITY = 22;
const DT = 1 / 120;
const MAX_STEPS = 5 / DT;
const SWAP = 0.1; // 投げてから模様を入れ替えるまで（秒）。速く回っていて見えない
const UP = new THREE.Vector3(0, 1, 0);
// BoxGeometry の面の順（+x, -x, +y, -y, +z, -z）の目。向かい合う面の和は7
const FACES = [3, 4, 1, 6, 2, 5];
const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((a) => new THREE.Vector3(...a));
const CORNERS = [-HALF, HALF].flatMap((x) => [-HALF, HALF].flatMap((y) => [-HALF, HALF].map((z) => new THREE.Vector3(x, y, z))));

const rise = (r) => (r > FLAT ? 1.5 * (r - FLAT) ** 2 : 0);
const rand = (a, b) => a + Math.random() * (b - a);
const tmp = new THREE.Vector3();
const turn = new THREE.Quaternion();

/** 上を向いている面の番号 */
function topFace(q) {
  const up = UP.clone().applyQuaternion(q.clone().invert());
  return AXES.reduce((best, a, i) => (a.dot(up) > AXES[best].dot(up) ? i : best), 0);
}

/** この位置と向きで、器にめり込まない中心の高さ */
function support(d) {
  return Math.max(...CORNERS.map((c) => {
    tmp.copy(c).applyQuaternion(d.q);
    return rise(Math.hypot(d.p.x + tmp.x, d.p.z + tmp.z)) - tmp.y;
  }));
}

export function createDie(i) {
  const a = (i / 3) * Math.PI * 2 + 0.5;
  return {
    p: new THREE.Vector3(Math.cos(a) * 0.85, HALF, Math.sin(a) * 0.85), v: new THREE.Vector3(),
    q: new THREE.Quaternion().setFromAxisAngle(UP, i * 1.3), w: new THREE.Vector3(), ground: true, still: false,
  };
}

/** 1コマ進める。aim があれば、そこへ寄せながらかき混ぜる。hit(強さ) は当たったとき */
function step(dice, aim, hit) {
  dice.forEach((d, i) => {
    const r = Math.hypot(d.p.x, d.p.z) || 1e-6;
    if (aim) {
      const a = aim.phase + (i / 3) * Math.PI * 2;
      d.v.x += ((aim.x + Math.cos(a) * 0.8 - d.p.x) * 70 - d.v.x * 9) * DT;
      d.v.z += ((aim.z + Math.sin(a) * 0.8 - d.p.z) * 70 - d.v.z * 9) * DT;
      if (d.ground && Math.random() < aim.speed * 0.6 * DT) d.v.y = rand(1.5, 4);
    } else {
      const pull = d.still ? 0 : 2.5 * r + (d.ground && r > FLAT - 0.4 ? 14 : 0);
      d.v.x -= (d.p.x / r) * pull * DT;
      d.v.z -= (d.p.z / r) * pull * DT;
    }
    if (d.ground) {
      const drag = Math.exp(-(d.still ? 7 : 1.7) * DT);
      d.v.x *= drag;
      d.v.z *= drag;
    }
    d.v.y -= GRAVITY * DT;
    d.p.addScaledVector(d.v, DT);

    const out = Math.hypot(d.p.x, d.p.z);
    if (out > REACH) {
      const nx = d.p.x / out;
      const nz = d.p.z / out;
      const vn = d.v.x * nx + d.v.z * nz;
      d.p.x = nx * REACH;
      d.p.z = nz * REACH;
      if (vn > 0) {
        d.v.x -= 1.6 * vn * nx;
        d.v.z -= 1.6 * vn * nz;
        if (vn > 1) hit(vn / 8);
      }
    }
  });
  for (let i = 0; i < dice.length; i++) {
    for (let j = i + 1; j < dice.length; j++) {
      const [a, b] = [dice[i], dice[j]];
      const dx = b.p.x - a.p.x;
      const dz = b.p.z - a.p.z;
      const dist = Math.hypot(dx, dz) || 1e-6;
      if (dist >= NEAR) continue;
      const nx = dx / dist;
      const nz = dz / dist;
      const push = (NEAR - dist) / 2;
      a.p.x -= nx * push; a.p.z -= nz * push;
      b.p.x += nx * push; b.p.z += nz * push;
      const vn = (a.v.x - b.v.x) * nx + (a.v.z - b.v.z) * nz;
      if (vn <= 0) continue;
      a.v.x -= vn * 0.8 * nx; a.v.z -= vn * 0.8 * nz;
      b.v.x += vn * 0.8 * nx; b.v.z += vn * 0.8 * nz;
      if (vn > 1) hit(vn / 8);
    }
  }
  dice.forEach((d) => {
    const speed = Math.hypot(d.v.x, d.v.z);
    d.still = d.ground && speed < 1 && Math.hypot(d.p.x, d.p.z) < FLAT - 0.6;
    if (d.still) { // 遅くなったら、一番近い面で倒れる
      const face = AXES[topFace(d.q)].clone().applyQuaternion(d.q);
      d.q.slerp(turn.setFromUnitVectors(face, UP).multiply(d.q), 1 - Math.exp(-13 * DT));
      d.w.set(0, 0, 0);
    } else {
      if (d.ground) { // 滑らずに転がる向きへ寄せる
        const k = 1 - Math.exp(-12 * DT);
        d.w.x += (d.v.z / (EDGE * 0.6) - d.w.x) * k;
        d.w.z += (-d.v.x / (EDGE * 0.6) - d.w.z) * k;
        d.w.y *= Math.exp(-2 * DT);
      }
      const w = d.w.length();
      if (w > 1e-4) d.q.premultiply(turn.setFromAxisAngle(tmp.copy(d.w).divideScalar(w), w * DT));
    }
    d.q.normalize();
    const low = support(d);
    d.ground = d.p.y <= low + 0.02;
    if (d.p.y < low) {
      d.p.y = low;
      if (d.v.y < -1.5) {
        hit(-d.v.y / 10);
        d.v.y *= -0.4;
      } else d.v.y = 0;
    }
  });
}

/** dice を (vx, vz) の勢いで投げてから止まるまでの動き。faces は最後に上を向く面の番号 */
export function simulate(dice, vx, vz) {
  const speed = Math.hypot(vx, vz);
  const angle = speed > 0.5 ? Math.atan2(vz, vx) : rand(0, Math.PI * 2);
  const power = Math.min(10, Math.max(6, speed));
  dice.forEach((d) => {
    const a = angle + rand(-0.35, 0.35);
    d.v.set(Math.cos(a) * power * rand(0.85, 1.1), rand(3, 4.5), Math.sin(a) * power * rand(0.85, 1.1));
    d.w.set(rand(-1, 1), rand(-0.6, 0.6), rand(-1, 1)).normalize().multiplyScalar(rand(14, 20));
    d.still = false;
  });
  const frames = [];
  const hits = [];
  const calm = (d) => d.still && d.v.lengthSq() < 0.0004 && AXES[topFace(d.q)].clone().applyQuaternion(d.q).y > 0.99999;
  do {
    step(dice, null, (power2) => {
      const t = frames.length * DT;
      if (!hits.length || t - hits[hits.length - 1][0] > 0.04) hits.push([t, Math.min(1, power2)]);
    });
    frames.push(dice.map((d) => [d.p.clone(), d.q.clone()]));
  } while (frames.length < MAX_STEPS && !dice.every(calm));
  return { frames, hits, faces: dice.map((d) => topFace(d.q)) };
}

/** 面 face に目 value が来る、模様の向き */
export const paintTurn = (value, face) => new THREE.Quaternion().setFromUnitVectors(AXES[FACES.indexOf(value)], AXES[face]);
/** 今、上を向いている目 */
export const topValue = (q, paint) => FACES[topFace(q.clone().multiply(paint))];

/* ---------- 見た目 ---------- */
const PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function faceTexture(n) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fbf6ea';
  g.fillRect(0, 0, 256, 256);
  PIPS[n].forEach((k) => {
    const x = 128 + ((k % 3) - 1) * 62;
    const y = 128 + (Math.floor(k / 3) - 1) * 62;
    const r = n === 1 ? 46 : 24;
    const shade = g.createRadialGradient(x, y - r * 0.4, r * 0.1, x, y, r);
    shade.addColorStop(0, n === 1 ? '#8f0c1f' : '#08080c');
    shade.addColorStop(1, n === 1 ? '#e02340' : '#33333d');
    g.fillStyle = shade;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 角の丸い立方体 */
function roundedCube() {
  const geo = new THREE.BoxGeometry(EDGE, EDGE, EDGE, 16, 16, 16);
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const round = EDGE * 0.15;
  const inner = HALF - round;
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    c.copy(v).clampScalar(-inner, inner);
    v.sub(c).normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
    v.multiplyScalar(round).add(c);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}

/** canvas にどんぶりを描く。play(名前, 値) は効果音。WebGL が使えなければ例外になる */
export function createBowl(canvas, play, reduced) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(29.5, 1.15, 0.1, 40);
  camera.position.set(0, 9.6, 6.4);
  camera.lookAt(0, 0.1, 0.1);

  scene.add(new THREE.HemisphereLight('#fff6e0', '#3a2a50', 1.7));
  const sun = new THREE.DirectionalLight('#fff1d0', 2.6);
  sun.position.set(-3, 8, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5 });
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const inside = Array.from({ length: 25 }, (_, i) => new THREE.Vector2((RIM * i) / 24, rise((RIM * i) / 24)));
  const lip = rise(RIM);
  const glaze = new THREE.MeshStandardMaterial({ color: '#23406f', roughness: 0.32, metalness: 0.1, side: THREE.DoubleSide });
  const bowl = new THREE.Mesh(new THREE.LatheGeometry([...inside, new THREE.Vector2(RIM + 0.12, lip), new THREE.Vector2(RIM - 0.5, -0.5), new THREE.Vector2(1.4, -0.9)], 72), glaze);
  bowl.receiveShadow = true;
  const gold = new THREE.MeshStandardMaterial({ color: '#ffc93c', roughness: 0.3, metalness: 0.55 });
  const edge = new THREE.Mesh(new THREE.TorusGeometry(RIM + 0.05, 0.09, 12, 96), gold);
  edge.rotation.x = Math.PI / 2;
  edge.position.y = lip;
  const line = new THREE.Mesh(new THREE.RingGeometry(FLAT - 0.06, FLAT, 96), gold);
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.004;
  line.receiveShadow = true;
  scene.add(bowl, edge, line);

  const geo = roundedCube();
  const paints = FACES.map((n) => new THREE.MeshStandardMaterial({ map: faceTexture(n), roughness: 0.35 }));
  let dice = [0, 1, 2].map(createDie);
  const bodies = dice.map(() => {
    const body = new THREE.Group();
    const cube = new THREE.Mesh(geo, paints);
    cube.castShadow = true;
    cube.receiveShadow = true;
    body.add(cube);
    scene.add(body);
    return body;
  });

  function draw(poses = dice.map((d) => [d.p, d.q])) {
    poses.forEach(([p, q], i) => {
      bodies[i].position.copy(p);
      bodies[i].quaternion.copy(q);
    });
    renderer.render(scene, camera);
  }
  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  }).observe(canvas);

  /** 渡された目で止まるように投げる。止まったら解決する */
  function toss(values, vx = 0, vz = 0) {
    const { frames, hits, faces } = simulate(dice, vx, vz);
    const paint = () => values.forEach((n, i) => bodies[i].children[0].quaternion.copy(paintTurn(n, faces[i])));
    const last = frames.length - 1;
    if (reduced()) {
      paint();
      draw(frames[last]);
      return Promise.resolve();
    }
    const timers = hits.map(([t, power]) => setTimeout(() => play('dice', power), t * 1000));
    const t0 = performance.now();
    let over = false;
    let painted = false;
    const frame = () => {
      if (over) return;
      const t = (performance.now() - t0) / 1000;
      if (!painted && t >= SWAP) { paint(); painted = true; }
      draw(frames[Math.min(last, Math.floor(t / DT))]);
      requestAnimationFrame(frame);
    };
    frame();
    // 裏のタブでも必ず終わるよう、rAF ではなくタイマーで待つ
    return new Promise((resolve) => {
      setTimeout(() => {
        over = true;
        if (!painted) paint();
        timers.forEach(clearTimeout);
        draw(frames[last]);
        resolve();
      }, last * DT * 1000);
    });
  }

  /* ---------- かき混ぜる ---------- */
  let hold = null; // 投げるのを待っている間だけ { values, thrown, resolve, aim, id }
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(UP, -HALF);

  function point(e) {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
    const p = ray.ray.intersectPlane(plane, new THREE.Vector3()) ?? new THREE.Vector3();
    const r = Math.hypot(p.x, p.z);
    return r > 1.4 ? p.multiplyScalar(1.4 / r) : p;
  }

  function release() {
    if (!hold) return;
    const { values, thrown, resolve, aim } = hold;
    hold = null;
    canvas.classList.remove('is-ready');
    thrown();
    // 指を止めてから離したときは、勢いを残さない
    const live = aim && performance.now() - aim.at < 80;
    toss(values, live ? aim.vx : 0, live ? aim.vz : 0).then(resolve);
  }

  function stir() {
    const mine = hold;
    let before = performance.now();
    let sound = 0;
    let rest = 0;
    const frame = () => {
      if (!hold || hold !== mine) return;
      const t = performance.now();
      rest = Math.min(0.05, rest + (t - before) / 1000);
      before = t;
      const { aim } = hold;
      if (t - aim.at > 60) aim.speed *= 0.85;
      for (; rest >= DT; rest -= DT) {
        aim.phase += aim.speed * 0.9 * DT;
        step(dice, aim, (power) => {
          if (t - sound < 45 || power < 0.15) return;
          sound = t;
          play('dice', Math.min(0.7, power));
        });
      }
      draw();
      requestAnimationFrame(frame);
    };
    frame();
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!hold || hold.aim || e.button > 0) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const p = point(e);
    hold.id = e.pointerId;
    hold.aim = { x: p.x, z: p.z, vx: 0, vz: 0, speed: 0, phase: 0, at: performance.now() };
    stir();
  });
  canvas.addEventListener('pointermove', (e) => {
    const aim = hold?.aim;
    if (!aim || e.pointerId !== hold.id) return;
    const p = point(e);
    const t = performance.now();
    const sec = Math.max(0.004, (t - aim.at) / 1000);
    aim.vx += ((p.x - aim.x) / sec - aim.vx) * 0.4;
    aim.vz += ((p.z - aim.z) / sec - aim.vz) * 0.4;
    aim.speed = Math.min(14, Math.hypot(aim.vx, aim.vz));
    aim.x = p.x;
    aim.z = p.z;
    aim.at = t;
  });
  for (const type of ['pointerup', 'pointercancel']) {
    canvas.addEventListener(type, (e) => { if (hold?.aim && e.pointerId === hold.id) release(); });
  }

  return {
    toss,
    release,
    /** 利用者がかき混ぜて離すのを待って投げる。thrown() は離したとき */
    wait: (values, thrown) => new Promise((resolve) => {
      hold = { values, thrown, resolve, aim: null, id: null };
      canvas.classList.add('is-ready');
    }),
  };
}
