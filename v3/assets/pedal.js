/* =====================================================================
 *  assets/pedal.js — エフェクターを見る画面（pedal.php）
 * =====================================================================
 *  つまみを押して動かすと回り、ペダルを押すとランプが入れ替わる。中が見えるときは、部品を押すと名前と値が出る。
 *  ほかの所を押して動かすと向きが変わり、2本指かホイールで拡大する。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { createPedal } from './pedal_model.js';
import { snareRoom } from './snare_model.js';

const FOV = 24, TURN = 170; // つまみを端から端まで回すのに動かす距離（px）
const NEAR = 20; // 部品に触れたとみなす距離（px）
const { PI } = Math;
/** 見る所ごとの、最初の向き。at は見つめる点、fit は入れたい半径（m） */
const START = {
  out: { yaw: -0.48, pitch: 0.78, at: [0, 0.027, 0.064], fit: 0.079 },
  clear: { yaw: -0.48, pitch: 0.92, at: [0, 0.027, 0.064], fit: 0.079 },
  under: { yaw: PI, pitch: -1.42, at: [0, 0.01, 0.062], fit: 0.07 },
  board: { yaw: 0, pitch: 1.25, at: [0, 0.01, 0.062], fit: 0.064 },
};
const root = document.getElementById('pedal'), stage = root.querySelector('[data-stage]'), label = root.querySelector('[data-name]');
const picked = (name) => root.querySelector(`[name="${name}"]:checked`).value;
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }), canvas = renderer.domElement;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05; // 塗装の色が白く抜けない変換
  canvas.setAttribute('role', 'img');
  stage.prepend(canvas);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.03, 5);
  scene.environment = snareRoom(renderer);
  for (const side of [1, -1]) { const lamp = new THREE.DirectionalLight('#fff6ea', 1); lamp.position.set(1.6 * side, 2.4, 3.2 * side); scene.add(lamp); }
  const near = new THREE.DirectionalLight('#ffffff', 0.7); scene.add(near, near.target); // 見ている側から。裏面が暗くならないように
  // 選んだ部品の枠
  const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: '#0a6cff', depthTest: false, transparent: true }));
  const glow = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#2f8bff', depthTest: false, transparent: true, opacity: 0.3 })); glow.renderOrder = 4; frame.add(glow);
  frame.renderOrder = 5; frame.visible = false;

  let pedal = null, queued = 0, last = 0, goal = null, hush = 0;
  const view = { ...START.out, at: new THREE.Vector3(...START.out.at), zoom: 1 }, held = new Map(), ray = new THREE.Raycaster(), spot = new THREE.Vector2();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  function say(text) { clearTimeout(hush); label.textContent = text; label.hidden = !text; }
  function choose(part) {
    say(part?.title ?? '');
    frame.visible = Boolean(part);
    if (!part) return;
    pedal.board.object.add(frame);
    part.box.getCenter(frame.position); part.box.getSize(frame.scale).addScalar(0.5);
  }
  function show() {
    const old = pedal, values = old && Object.entries(old.knobs).map(([name, k]) => [name, k.value]), lit = old?.on;
    choose(null); frame.removeFromParent(); old?.dispose();
    pedal = createPedal(picked('kind'));
    for (const [name, v] of values ?? []) pedal.knobs[name].turn(v);
    if (lit) pedal.stomp(true);
    scene.add(pedal.object); pedal.show(picked('view'));
    canvas.setAttribute('aria-label', root.querySelector('[name="kind"]:checked').parentElement.textContent.trim());
    draw();
  }
  function place() {
    const flat = Math.cos(view.pitch), half = Math.tan(FOV / 2 * PI / 180);
    const far = (view.fit / half / Math.min(1, camera.aspect * 1.4) + 0.03) / view.zoom;
    camera.position.set(Math.sin(view.yaw) * flat, Math.sin(view.pitch), Math.cos(view.yaw) * flat).multiplyScalar(far).add(view.at);
    camera.lookAt(view.at); camera.updateMatrixWorld();
    near.position.copy(camera.position); near.target.position.copy(view.at);
  }
  /** 見る所の最初の向きへ戻す */
  function aim(atOnce = false) {
    const { at, ...rest } = START[picked('view')], to = { ...rest, at: new THREE.Vector3(...at), zoom: 1 };
    to.yaw = view.yaw + Math.atan2(Math.sin(to.yaw - view.yaw), Math.cos(to.yaw - view.yaw)); // 近い方へ回る
    if (atOnce || calm.matches) { Object.assign(view, to); goal = null; } else goal = to;
    draw();
  }
  function glide(dt) {
    if (!goal) return false;
    const k = 1 - Math.exp(-dt * 9); let left = 0;
    for (const name of ['yaw', 'pitch', 'zoom', 'fit']) { view[name] += (goal[name] - view[name]) * k; left += Math.abs(goal[name] - view[name]); }
    view.at.lerp(goal.at, k);
    if (left < 0.003) goal = null;
    return true;
  }
  function paint(now) {
    queued = 0;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016), dips = pedal.tick(dt), moved = glide(dt);
    place(); renderer.render(scene, camera);
    last = dips || moved ? now : 0;
    if (last) draw();
  }
  function draw() { if (!queued && pedal) queued = requestAnimationFrame(paint); }
  new ResizeObserver(() => {
    const [w, h] = [stage.clientWidth, stage.clientHeight];
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix(); draw();
  }).observe(stage);

  function rayAt(e) {
    const box = canvas.getBoundingClientRect();
    place(); pedal.object.updateMatrixWorld(true);
    ray.setFromCamera(spot.set((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2), camera);
    return ray.ray;
  }
  /** つまみ・ペダル。裏面と基板では触れない */
  const touched = (e) => (['out', 'clear'].includes(picked('view')) ? pedal.touch(rayAt(e)) : null);
  /** 押した所の部品。小さい部品は、近くを押しても選べる */
  function partAt(e) {
    const hit = pedal.part(rayAt(e)), box = canvas.getBoundingClientRect(), { matrixWorld } = pedal.board.object, middle = new THREE.Vector3(); let best = NEAR, found = null;
    if (hit) return hit;
    for (const part of pedal.board.parts) {
      const p = part.box.getCenter(middle).applyMatrix4(matrixWorld).project(camera), far = Math.hypot((p.x + 1) / 2 * box.width + box.left - e.clientX, (1 - p.y) / 2 * box.height + box.top - e.clientY);
      if (far < best) { best = far; found = part; }
    }
    return found;
  }
  function press(e) {
    if (picked('view') !== 'out') { const part = partAt(e); if (part || picked('view') !== 'clear') { choose(part); draw(); return; } }
    if (touched(e) === 'pedal') { pedal.stomp(calm.matches); draw(); }
  }

  let grab = null, tap = null; // つかんだつまみと、動かさずに離すかもしれない指
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || (e.pointerType === 'mouse' && e.button)) return;
    stage.setPointerCapture(e.pointerId); goal = null;
    const name = held.size ? null : touched(e), knob = pedal.knobs[name];
    if (knob && !grab) { choose(null); grab = { id: e.pointerId, knob, x: e.clientX, y: e.clientY, from: knob.value }; return; }
    held.set(e.pointerId, [e.clientX, e.clientY]);
    tap = held.size === 1 ? [e.clientX, e.clientY] : null;
  });
  const spread = () => { const [a, b] = [...held.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  stage.addEventListener('pointermove', (e) => {
    if (grab?.id === e.pointerId) { // 右か上へ動かすと右に回る
      grab.knob.turn(grab.from + (e.clientX - grab.x - (e.clientY - grab.y)) / TURN); say(`${grab.knob.label} ${Math.round(grab.knob.value * 100)}%`); draw(); return;
    }
    const from = held.get(e.pointerId);
    if (!from) return;
    if (tap && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) > 6) tap = null;
    const before = held.size === 2 ? spread() : 0;
    held.set(e.pointerId, [e.clientX, e.clientY]);
    if (tap) return;
    if (held.size === 2) view.zoom = clamp(view.zoom * spread() / (before || 1), 0.7, 5);
    else if (held.size === 1) { view.yaw -= (e.clientX - from[0]) * 0.008; view.pitch = clamp(view.pitch + (e.clientY - from[1]) * 0.008, -1.5, 1.5); }
    draw();
  });
  for (const type of ['pointerup', 'pointercancel']) stage.addEventListener(type, (e) => {
    held.delete(e.pointerId);
    if (grab?.id === e.pointerId) { grab = null; hush = setTimeout(() => say(''), 1200); }
    if (tap && type === 'pointerup') press(e);
    tap = null;
  });
  stage.addEventListener('wheel', (e) => { e.preventDefault(); goal = null; view.zoom = clamp(view.zoom * Math.exp(-e.deltaY * 0.001), 0.7, 5); draw(); }, { passive: false });
  root.querySelector('[data-reset]').addEventListener('click', () => aim());
  root.addEventListener('change', (e) => {
    if (e.target.name === 'kind') show();
    if (e.target.name === 'view') { choose(null); pedal.show(e.target.value); aim(); }
  });
  aim(true); show();
}
try { start(); } catch (error) {
  console.error(error);
  const note = document.createElement('p'); note.className = 'pedal__error'; note.textContent = '3D を表示できません'; stage.append(note);
}
