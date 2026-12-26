/* =====================================================================
 *  assets/billiards_table.js — ビリヤードの 3D の台と操作（billiards.js と billiards_vs.js が使う）
 *  球の動きはサーバーが計算する。ここは狙う向き・強さ・手球の位置を決めて、返ってきたコマを再生する
 *  台の座標（横 2000 × 縦 1000）の 100 を 1 とし、中心を原点に置く（x → x、y → z）
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { createSound } from './billiards_sound.js';

const W = 2000;
const H = 1000;
const R = 24;
const BR = R / 100;
const HEAD_X = 500;
const POCKETS = [[0, 0, 62], [1000, 0, 46], [2000, 0, 62], [0, 1000, 62], [1000, 1000, 46], [2000, 1000, 62]];
const COLORS = ['#f7f5ee', '#f2c200', '#1d4ed8', '#d21f1f', '#6b21a8', '#ea6a00', '#127a43', '#7f1d1d', '#111111', '#f2c200'];
const GUIDE_BOUNCES = 2;
const SOUNDS = ['ball', 'cushion', 'pocket']; // lib/billiards.php の BL_SOUND_* の順

const wx = (x) => (x - W / 2) / 100;
const wz = (y) => (y - H / 2) / 100;

/** 番号と帯を描いた球の模様 */
function ballTexture(n) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = n === 9 ? '#f7f5ee' : COLORS[n];
  g.fillRect(0, 0, 512, 256);
  if (n === 9) {
    g.fillStyle = COLORS[9];
    g.fillRect(0, 64, 512, 128);
  }
  if (n) {
    [128, 384].forEach((x) => {
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(x, 128, 44, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#111';
      g.font = 'bold 56px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(n, x, 131);
    });
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function buildTable(scene) {
  const add = (geo, color, x, y, z, opt = {}) => {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: .8, ...opt }));
    m.position.set(x, y, z);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  add(box(21.3, .6, 11.3), '#14764a', 0, -.3, 0, { roughness: .95 });
  add(box(.04, .005, 10), '#9ccfb5', wx(HEAD_X), .003, 0);
  // クッション: ポケットの所は空ける
  const rubber = '#0f5c39';
  [-1, 1].forEach((s) => {
    [-1, 1].forEach((side) => add(box(8.9, .34, .4), rubber, side * 4.95, .17, s * 5.2));
    add(box(.4, .34, 8.9), rubber, s * 10.2, .17, 0);
  });
  // 木の枠と脚
  const wood = { roughness: .45, metalness: .05 };
  [-1, 1].forEach((s) => {
    add(box(22.8, .5, .7), '#5b3418', 0, .1, s * 5.75, wood);
    add(box(.7, .5, 10.8), '#5b3418', s * 11.05, .1, 0, wood);
    [-1, 1].forEach((t) => add(box(1, 4.4, 1), '#3b2210', s * 9.8, -2.8, t * 4.6, wood));
  });
  add(box(22.8, .8, 12.2), '#3b2210', 0, -.95, 0, wood);
  POCKETS.forEach(([x, y, r]) => add(new THREE.CylinderGeometry(r / 100, r / 100, .02, 28), '#050506', wx(x), .006, wz(y), { roughness: 1 }));
  add(new THREE.PlaneGeometry(90, 90), '#1b1f26', 0, -5, 0).rotation.x = -Math.PI / 2;

  scene.add(new THREE.HemisphereLight('#ffffff', '#30343c', 1.5));
  const sun = new THREE.DirectionalLight('#fff4e0', 1.8);
  sun.position.set(3, 14, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 8, bottom: -8 });
  scene.add(sun);
}

/**
 * root（.bl-app）の中の台を動かす。onShoot({angle, power, cue}) は「打つ」を押したとき
 * onGuide(on) はガイドの切り替えを押したとき
 */
window.BilliardsTable = (root, onShoot, onGuide) => {
  const $ = (sel) => root.querySelector(sel);
  const canvas = $('[data-canvas]');
  const wrap = canvas.parentElement;
  const controls = $('[data-controls]');
  const power = $('[data-power]');
  const shootBtn = $('[data-act="shoot"]');
  const guideBtn = $('[data-act="guide"]');
  const fullBtn = $('[data-act="full"]');
  const note = $('[data-note]');
  const soundBtn = $('[data-act="sound"]');
  const sfx = createSound();

  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch {
    note.textContent = '3D を表示できません';
  }
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#101418');
  const camera = new THREE.PerspectiveCamera(40, 1, .1, 200);
  buildTable(scene);
  if (renderer) {
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
  }

  const sphere = new THREE.SphereGeometry(BR, 32, 24);
  const meshes = COLORS.map((_, n) => {
    const m = new THREE.Mesh(sphere, new THREE.MeshStandardMaterial({ map: ballTexture(n), roughness: .12, metalness: .08 }));
    m.castShadow = true;
    m.visible = false;
    m.rotation.set(0, -Math.PI / 2, -.9, 'ZYX'); // 番号を、真上と手前の両方から読める向きに
    scene.add(m);
    return m;
  });
  const flat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const ring = (r, mat) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(r, r + .05, 40), mat);
    m.rotation.x = -Math.PI / 2;
    scene.add(m);
    return m;
  };
  const ghost = ring(BR - .05, flat('#ffffff', .9));
  const targetRing = ring(BR + .1, flat('#ffd54a'));
  const handRing = ring(BR * 2.2, flat('#ffffff', .7));
  const lineGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const lines = Array.from({ length: 6 }, (_, i) => {
    const m = new THREE.Mesh(lineGeo, flat(i < 3 ? '#ffffff' : '#ffd54a', .75));
    scene.add(m);
    return m;
  });
  const stick = new THREE.Group();
  [[.035, .06, 5, 2.8, '#d9b47a'], [.06, .08, 2.2, 6.4, '#3b2210'], [.034, .034, .14, .27, '#2b6cb0']].forEach(([a, b, len, at, color]) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(a, b, len, 16), new THREE.MeshStandardMaterial({ color, roughness: .4 }));
    m.rotation.z = -Math.PI / 2; // 細い側を手球へ
    m.position.x = -at;
    m.castShadow = true;
    stick.add(m);
  });
  scene.add(stick);

  let balls = Array(10).fill(null);
  let hand = 0;
  let aiming = false; // 自分が打てる
  let angle = 0;
  let cue = null;     // 手球の位置
  let drag = null;    // {type: 'aim' | 'cue', x}
  let guide = false;
  let view = 'aim';   // 'aim'（手球の後ろ）| 'top'（真上）
  let active = false; // 対局中
  let small = false;  // 対局中でも全画面にしない
  let playing = 0;    // 再生の番号。増やすと前の再生は終わる
  let finishPlay = null;
  let rolling = false;
  let noteTimer = 0;
  let queued = 0;
  let snap = true;    // 次の描画は、カメラを滑らせずに置く

  const look = new THREE.Vector3();
  const lowest = (list) => list.findIndex((p, i) => i > 0 && p);

  function request() {
    if (renderer && !queued) queued = requestAnimationFrame(render);
  }

  function placeCamera() {
    const aspect = camera.aspect;
    const at = new THREE.Vector3();
    const to = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const shooting = view === 'aim' && aiming && cue && !rolling;
    if (shooting) {
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      camera.fov = aspect < 1 ? 58 : 42;
      at.set(wx(cue[0]) - dx * 5.2, 3.4, wz(cue[1]) - dz * 5.2);
      to.set(wx(cue[0]) + dx * 3, 0, wz(cue[1]) + dz * 3);
    } else {
      // 台の全体が入る高さ。縦長の画面は台を縦に（ブレイクする側を下に）する
      camera.fov = 40;
      const [vert, horiz] = aspect < 1 ? [23.6, 12.8] : [13.4, 23.6];
      const tan = Math.tan(THREE.MathUtils.degToRad(20));
      const dist = Math.max(vert / 2 / tan, horiz / 2 / tan / aspect);
      up.set(aspect < 1 ? 1 : 0, 0, aspect < 1 ? 0 : -1);
      at.set(0, dist, 0);
    }
    camera.updateProjectionMatrix();
    // 向きも位置と一緒に滑らせる
    const next = new THREE.Object3D();
    next.isCamera = true;
    next.up.copy(up);
    next.position.copy(at);
    next.lookAt(to);
    const k = snap || drag ? 1 : .18;
    snap = false;
    camera.position.lerp(at, k);
    camera.quaternion.slerp(next.quaternion, k);
    look.copy(to);
    return camera.position.distanceTo(at) > .01 || camera.quaternion.angleTo(next.quaternion) > .003;
  }

  function segment(mesh, a, b) {
    const dx = wx(b[0]) - wx(a[0]);
    const dz = wz(b[1]) - wz(a[1]);
    mesh.visible = true;
    mesh.position.set((wx(a[0]) + wx(b[0])) / 2, .02, (wz(a[1]) + wz(b[1])) / 2);
    mesh.scale.set(Math.hypot(dx, dz), 1, .055);
    mesh.rotation.y = -Math.atan2(dz, dx);
  }

  /** from から dir へ進んで、最初にクッションか球に当たる所まで */
  function cast(from, dir, skip) {
    const [dx, dy] = dir;
    const tx = dx > 0 ? (W - R - from[0]) / dx : dx < 0 ? (R - from[0]) / dx : Infinity;
    const ty = dy > 0 ? (H - R - from[1]) / dy : dy < 0 ? (R - from[1]) / dy : Infinity;
    let dist = Math.min(tx, ty);
    let hit = -1;
    balls.forEach((p, i) => {
      if (!p || skip.includes(i)) return;
      const along = (p[0] - from[0]) * dx + (p[1] - from[1]) * dy;
      const off2 = (p[0] - from[0]) ** 2 + (p[1] - from[1]) ** 2 - along ** 2;
      if (along <= 0 || off2 >= 4 * R * R) return;
      const d = along - Math.sqrt(4 * R * R - off2);
      if (d < dist) { dist = d; hit = i; }
    });
    dist = Math.max(0, dist);
    const end = [from[0] + dx * dist, from[1] + dy * dist];
    // クッションの跳ね返り方は lib/billiards.php と同じ比率
    let out = tx < ty ? [-dx * .78, dy * .96] : [dx * .96, -dy * .78];
    const len = Math.hypot(...out);
    out = [out[0] / len, out[1] / len];
    const pocket = POCKETS.some(([px, py, r]) => Math.hypot(px - end[0], py - end[1]) < r + R);
    return { end, hit, out, pocket };
  }

  function drawGuide() {
    lines.forEach((l) => { l.visible = false; });
    ghost.visible = false;
    let from = cue;
    let dir = [Math.cos(angle), Math.sin(angle)];
    const max = guide ? GUIDE_BOUNCES : 0;
    for (let i = 0; i <= max; i++) {
      const c = cast(from, dir, [0]);
      segment(lines[i], from, c.end);
      if (c.hit > 0) {
        const p = balls[c.hit];
        ghost.visible = true;
        ghost.position.set(wx(c.end[0]), .025, wz(c.end[1]));
        const n = [(p[0] - c.end[0]) / (2 * R), (p[1] - c.end[1]) / (2 * R)];
        if (!guide) {
          segment(lines[3], p, [p[0] + n[0] * R * 6, p[1] + n[1] * R * 6]);
          return;
        }
        const o = cast(p, n, [0, c.hit]);
        segment(lines[3], p, o.end);
        if (o.hit < 0 && !o.pocket) segment(lines[4], o.end, cast(o.end, o.out, [0, c.hit]).end);
        return;
      }
      if (c.pocket) return;
      from = c.end;
      dir = c.out;
    }
  }

  function render() {
    queued = 0;
    balls.forEach((p, i) => {
      const at = i === 0 && aiming && cue ? cue : p;
      meshes[i].visible = !!at;
      if (at) meshes[i].position.set(wx(at[0]), BR, wz(at[1]));
    });
    const on = aiming && !!cue && !rolling;
    const target = lowest(balls);
    targetRing.visible = on && target > 0;
    if (targetRing.visible) targetRing.position.set(wx(balls[target][0]), .015, wz(balls[target][1]));
    handRing.visible = on && !!hand;
    stick.visible = on;
    if (on) {
      handRing.position.set(wx(cue[0]), .015, wz(cue[1]));
      const back = .1 + Number(power.value) * 1.4; // 強いほど深く引く
      stick.position.set(wx(cue[0]) - Math.cos(angle) * back, BR + .06, wz(cue[1]) - Math.sin(angle) * back);
      stick.rotation.set(0, -angle, -.07, 'YZX');
      drawGuide();
    } else {
      lines.forEach((l) => { l.visible = false; });
      ghost.visible = false;
    }
    const moving = placeCamera();
    renderer.render(scene, camera);
    if (moving) request();
  }

  /** 画面の位置 → 台の上の座標（高さ = 球の中心） */
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BR);
  function cast3d(e) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1), camera);
    const p = ray.ray.intersectPlane(plane, new THREE.Vector3());
    return p ? [p.x * 100 + W / 2, p.z * 100 + H / 2] : null;
  }

  function canPlace([x, y]) {
    if (x < R || x > W - R || y < R || y > H - R || (hand === 2 && x > HEAD_X)) return false;
    if (POCKETS.some(([px, py, r]) => Math.hypot(px - x, py - y) < r)) return false;
    return balls.every((p, i) => !i || !p || Math.hypot(p[0] - x, p[1] - y) >= 2 * R);
  }

  function move(e) {
    if (drag.type === 'aim' && view === 'aim') { // 手球の後ろの視点は、横になぞって向きを変える
      angle += (e.clientX - drag.x) * (e.shiftKey ? .0008 : .004);
      drag.x = e.clientX;
    } else {
      const p = cast3d(e);
      if (!p) return;
      if (drag.type === 'cue') {
        if (canPlace(p)) cue = p;
      } else if (Math.hypot(p[0] - cue[0], p[1] - cue[1]) > R) {
        angle = Math.atan2(p[1] - cue[1], p[0] - cue[0]);
      }
    }
    request();
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!aiming) return;
    e.preventDefault();
    const p = cast3d(e);
    const onCue = hand && p && Math.hypot(p[0] - cue[0], p[1] - cue[1]) < R * 3.5;
    drag = { type: onCue ? 'cue' : 'aim', x: e.clientX };
    canvas.setPointerCapture(e.pointerId);
    if (onCue || view === 'top') move(e);
  });
  canvas.addEventListener('pointermove', (e) => { if (drag && aiming) move(e); });
  ['pointerup', 'pointercancel'].forEach((type) => canvas.addEventListener(type, () => { drag = null; }));
  canvas.addEventListener('keydown', (e) => {
    if (!aiming) return;
    const step = e.shiftKey ? .002 : .02;
    if (e.key === 'ArrowLeft') angle -= step;
    else if (e.key === 'ArrowRight') angle += step;
    else if (e.key === 'Enter' || e.key === ' ') shoot();
    else return;
    e.preventDefault();
    request();
  });
  power.addEventListener('input', request);

  function setAiming(value) {
    aiming = value;
    drag = null;
    shootBtn.disabled = !value;
  }

  function shoot() {
    if (!aiming) return;
    const shot = { angle: Math.atan2(Math.sin(angle), Math.cos(angle)), power: Number(power.value), cue: hand ? cue : null };
    if (cue) balls[0] = cue;
    setAiming(false);
    request();
    onShoot(shot);
  }
  shootBtn.addEventListener('click', shoot);

  function applyFull() {
    const full = active && !small;
    root.classList.toggle('is-full', full);
    document.documentElement.classList.toggle('bl-lock', full);
    fullBtn.hidden = !active;
    fullBtn.querySelector('.icon').textContent = full ? 'fullscreen_exit' : 'fullscreen';
    fullBtn.title = full ? '全画面を終了' : '全画面';
    fullBtn.setAttribute('aria-label', fullBtn.title);
    snap = true;
    request();
  }
  fullBtn.addEventListener('click', () => { small = !small; applyFull(); });
  $('[data-act="camera"]').addEventListener('click', () => { view = view === 'aim' ? 'top' : 'aim'; request(); });

  function paintSound() {
    soundBtn.setAttribute('aria-pressed', String(sfx.on));
    soundBtn.querySelector('.icon').textContent = sfx.on ? 'volume_up' : 'volume_off';
  }
  soundBtn.addEventListener('click', () => { sfx.toggle(); paintSound(); });
  paintSound();

  function setGuide(on) {
    guide = on;
    guideBtn.setAttribute('aria-pressed', String(on));
    request();
  }
  guideBtn.addEventListener('click', () => { setGuide(!guide); onGuide?.(guide); });

  function stopPlay() {
    playing++;
    rolling = false;
    finishPlay?.();
    finishPlay = null;
  }

  new ResizeObserver(() => {
    if (!renderer || !wrap.clientWidth || !wrap.clientHeight) return;
    renderer.setSize(wrap.clientWidth, wrap.clientHeight, false);
    camera.aspect = wrap.clientWidth / wrap.clientHeight;
    snap = true;
    request();
  }).observe(wrap);

  /** 球が動いた分だけ転がす */
  const axis = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  function roll(next) {
    next.forEach((p, i) => {
      const prev = balls[i];
      if (!p || !prev) return;
      const dx = (p[0] - prev[0]) / 100;
      const dz = (p[1] - prev[1]) / 100;
      const d = Math.hypot(dx, dz);
      if (d < .0001) return;
      meshes[i].quaternion.premultiply(turn.setFromAxisAngle(axis.set(dz / d, 0, -dx / d), d / BR));
    });
    balls = next;
  }

  return {
    /** 台の上に短く知らせる */
    say(text) {
      clearTimeout(noteTimer);
      note.textContent = text;
      if (text) noteTimer = setTimeout(() => { note.textContent = ''; }, 1600);
    },
    /** ガイドの有無。fixed なら切り替えのボタンを出さない（対戦は部屋のルール） */
    guide(on, fixed = false) {
      guideBtn.hidden = fixed;
      if (on !== guide || fixed) setGuide(on);
    },
    /** 対局中は全画面にする */
    active(value) {
      if (value === active) return;
      active = value;
      if (!value) small = false;
      applyFull();
    },
    /** 打てる状態かを含めて、今の盤を映す。同じ盤なら狙いは変えない */
    set(nextBalls, nextHand, canShoot) {
      stopPlay();
      const same = aiming && canShoot && JSON.stringify(nextBalls) === JSON.stringify(balls) && nextHand === hand;
      balls = nextBalls.slice();
      hand = nextHand;
      controls.hidden = !canShoot;
      if (!same) {
        cue = balls[0] ? balls[0].slice() : null;
        const target = lowest(balls);
        if (cue && target > 0) angle = Math.atan2(balls[target][1] - cue[1], balls[target][0] - cue[0]);
        setAiming(canShoot && !!cue); // 同じ盤の描き直しでは、ドラッグを切らない
      }
      request();
    },
    /** 効果音（billiards_sound.js の名前） */
    sound: sfx.play,
    /** 一打 {frames, sounds, power} を再生する（1 秒 60 コマ、コマ = [x0, y0, x1, y1, …]）。途中で set されたらそこで終わる */
    play({ frames, sounds = [], power: strength = .5 }) {
      stopPlay();
      setAiming(false);
      rolling = true;
      const id = playing;
      const start = performance.now();
      let heard = 0;
      sfx.play('cue', strength);
      return new Promise((done) => {
        finishPlay = done;
        const step = (now) => {
          if (id !== playing) return;
          const at = Math.max(0, (now - start) * .06);
          const i = Math.min(frames.length - 1, Math.floor(at));
          for (; heard < sounds.length && sounds[heard][0] <= at; heard++) {
            // 裏のタブから戻ったときに、たまった音を一度に鳴らさない
            if (at - sounds[heard][0] < 12) sfx.play(SOUNDS[sounds[heard][1]], Math.sqrt(sounds[heard][2] / 100));
          }
          const a = frames[i];
          const b = frames[Math.min(frames.length - 1, i + 1)];
          const t = Math.min(1, at - i);
          roll(Array.from({ length: 10 }, (_, n) => (a[n * 2] < 0 ? null
            : b[n * 2] < 0 ? [a[n * 2], a[n * 2 + 1]]
              : [a[n * 2] + (b[n * 2] - a[n * 2]) * t, a[n * 2 + 1] + (b[n * 2 + 1] - a[n * 2 + 1]) * t])));
          request();
          if (at < frames.length - 1) requestAnimationFrame(step);
          else { rolling = false; finishPlay = null; done(); }
        };
        requestAnimationFrame(step);
      });
    },
  };
};
