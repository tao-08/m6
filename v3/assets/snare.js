/* =====================================================================
 *  assets/snare.js — スネアを叩く画面（snare.php）。押した所を読んで、揺らして、鳴らす
 * =====================================================================
 *  打面を押すと叩く。フープを押すとリムだけを叩く。
 *  スネアの外か胴を押して動かすと向きが変わり、2本指かホイールで拡大する。
 *  音は snare_play.js。読み込めなくても、見るだけはできる。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { createSnare, snareRoom } from './snare_model.js';

const FOV = 26;
const START = { yaw: 0.35, pitch: 0.82, zoom: 1 };
const root = document.getElementById('snare'), stage = root.querySelector('[data-stage]'), force = root.querySelector('[data-force]'), wires = root.querySelector('[data-wires]');
const picked = (name) => root.querySelector(`[name="${name}"]:checked`).value;
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

let player = null;
import('./snare_play.js').then(({ createSnarePlayer }) => { player = createSnarePlayer({ voice: root.dataset.voice }); tune(); }).catch((error) => console.error(error));
const tune = () => player?.set(picked('kind'), wires.getAttribute('aria-pressed') === 'true' ? {} : { wires: 'off' });

function start() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }), canvas = renderer.domElement;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  canvas.setAttribute('role', 'img');
  stage.prepend(canvas);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 10);
  scene.environment = snareRoom(renderer);
  for (const side of [1, -1]) { const lamp = new THREE.DirectionalLight('#fff6ea', 1); lamp.position.set(1.6 * side, 2.4, 3.2 * side); scene.add(lamp); }

  // 当たった所に出る輪
  const mark = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#e0483e', transparent: true, depthWrite: false }));
  mark.visible = false; mark.renderOrder = 5; scene.add(mark);
  let snare = null, age = 1, frame = 0, last = 0;
  const view = { ...START }, held = new Map(), ray = new THREE.Raycaster(), spot = new THREE.Vector2(), middle = new THREE.Vector3();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  function show() {
    snare?.dispose();
    snare = createSnare(picked('kind'));
    scene.add(snare.object);
    canvas.setAttribute('aria-label', root.querySelector('[name="kind"]:checked').parentElement.textContent.trim());
    middle.set(0, snare.size.y / 2, 0);
    draw();
  }
  function place() {
    const flat = Math.cos(view.pitch), half = Math.tan(FOV / 2 * Math.PI / 180);
    const far = (0.232 / half / Math.min(1, camera.aspect) + 0.06) / view.zoom;
    camera.position.set(Math.sin(view.yaw) * flat, Math.sin(view.pitch), Math.cos(view.yaw) * flat).multiplyScalar(far).add(middle);
    camera.lookAt(middle); camera.updateMatrixWorld();
  }
  function paint(now) {
    frame = 0;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016), sway = snare.tick(dt);
    age += dt * 3.4;
    mark.visible = age < 1;
    if (mark.visible) { mark.scale.setScalar(0.012 + 0.03 * age); mark.material.opacity = 0.8 * (1 - age); }
    place(); renderer.render(scene, camera);
    last = sway || age < 1 ? now : 0;
    if (last) draw();
  }
  function draw() { if (!frame && snare) frame = requestAnimationFrame(paint); }
  new ResizeObserver(() => {
    const [w, h] = [stage.clientWidth, stage.clientHeight];
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix(); draw();
  }).observe(stage);

  function touched(e) {
    const box = canvas.getBoundingClientRect();
    place();
    ray.setFromCamera(spot.set((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2), camera);
    return snare.touch(ray.ray);
  }
  function strike(at, how, point) {
    const power = Number(force.value);
    player?.hit({ at, force: power, how });
    if (!calm.matches) { if (how !== 'rim') snare.shake(power); mark.position.copy(point).y += 0.002; age = 0; }
    draw();
  }

  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || (e.pointerType === 'mouse' && e.button)) return;
    const hit = touched(e);
    // 叩いた指では回さない。両手（2本指）でも続けて叩ける
    if (hit && ![...held.values()].length) { strike(hit.at, hit.how === 'rim' ? 'rim' : picked('how'), hit.point); return; }
    held.set(e.pointerId, [e.clientX, e.clientY]); stage.setPointerCapture(e.pointerId);
  });
  const spread = () => { const [a, b] = [...held.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  stage.addEventListener('pointermove', (e) => {
    const from = held.get(e.pointerId);
    if (!from) return;
    const before = held.size === 2 ? spread() : 0;
    held.set(e.pointerId, [e.clientX, e.clientY]);
    if (held.size === 2) view.zoom = clamp(view.zoom * spread() / (before || 1), 0.7, 4);
    else { view.yaw -= (e.clientX - from[0]) * 0.008; view.pitch = clamp(view.pitch + (e.clientY - from[1]) * 0.008, -1.5, 1.5); }
    draw();
  });
  for (const name of ['pointerup', 'pointercancel']) stage.addEventListener(name, (e) => held.delete(e.pointerId));
  stage.addEventListener('wheel', (e) => { e.preventDefault(); view.zoom = clamp(view.zoom * Math.exp(-e.deltaY * 0.001), 0.7, 4); draw(); }, { passive: false });
  root.querySelector('[data-reset]').addEventListener('click', () => { Object.assign(view, START); draw(); });
  // キーボード: スペースで打面の中心寄りを叩く
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat || e.target.closest('input[type="text"], textarea, button, a')) return;
    e.preventDefault(); strike(0.2, picked('how'), snare.head.center.clone().add(new THREE.Vector3(0.035, 0, 0)));
  });
  root.addEventListener('change', (e) => { if (e.target.name === 'kind') { show(); tune(); } });
  wires.addEventListener('click', () => { wires.setAttribute('aria-pressed', String(wires.getAttribute('aria-pressed') !== 'true')); tune(); });
  addEventListener('pagehide', () => player?.stop());
  show();
}
try { start(); } catch (error) {
  console.error(error);
  const note = document.createElement('p'); note.className = 'snare__error'; note.textContent = '3D を表示できません'; stage.append(note);
}
