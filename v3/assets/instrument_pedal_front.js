/* =====================================================================
 *  assets/instrument_pedal_front.js — 演奏の画面に出すエフェクター（3D）
 * =====================================================================
 *  形は pedal_model.js（中の基板は作らない軽い形）。つまみは上下か左右になぞって回し、踏む面を押すとオンとオフが替わる。
 *  描くのは、見た目が変わったときと、踏んだ動きの間だけ。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { createPedal, lightStudio } from './pedal_model.js';
import { listTip, placeTip } from './instrument_turn.js';

const DRAG = 180; // つまみを端から端まで回すのに、なぞる長さ（px）

/** stomp() = 踏んだ、turn(名前, 値) = つまみを回した */
export function createPedalFront({ stomp, turn }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, 0.02, 5), node = document.createElement('div');
  node.className = 'room__pedal';
  const tip = document.createElement('div');
  tip.className = 'isim-turn';
  tip.hidden = true;
  node.append(renderer.domElement, tip);
  renderer.toneMapping = THREE.NeutralToneMapping;
  lightStudio(renderer, scene);
  let names = {}; // つまみの名前（欄のスライダーと同じ）
  let pedal = null, kind = '', frame = 0, last = 0, held = null;

  function draw() {
    const [w, h] = [node.clientWidth, node.clientHeight];
    if (!pedal || !w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), far = Math.max(0.15 / 2 / half, 0.1 / 2 / half / camera.aspect);
    camera.position.set(0, 1, 0.62).normalize().multiplyScalar(far).add(new THREE.Vector3(0, 0.035, 0.066));
    camera.lookAt(0, 0.035, 0.066);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  function step(time) {
    const busy = pedal?.tick(Math.min(0.05, (time - last) / 1000));
    last = time;
    draw();
    frame = busy ? requestAnimationFrame(step) : 0;
  }
  /** つまみを回している間の吹き出し */
  function tell(value) {
    const box = node.getBoundingClientRect();
    listTip(tip, Object.entries(pedal.knobs).map(([name, knob]) => ({ name: names[name], value: Math.round((name === held.name ? value : knob.value) * 10), held: name === held.name })));
    placeTip(tip, box, held.x - box.left, held.y - box.top - 40);
  }
  const move = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); } };

  function touched(e) {
    const box = renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2), camera);
    return pedal?.touch(ray.ray);
  }
  node.addEventListener('pointerdown', (e) => {
    const name = touched(e);
    if (e.button || !name) return;
    if (name === 'pedal') { stomp(); return; }
    node.setPointerCapture(e.pointerId);
    held = { id: e.pointerId, name, x: e.clientX, y: e.clientY, value: pedal.knobs[name].value };
    tell(held.value);
  });
  node.addEventListener('pointermove', (e) => {
    if (held?.id !== e.pointerId) return;
    const value = Math.min(1, Math.max(0, held.value + (e.clientX - held.x - (e.clientY - held.y)) / DRAG));
    turn(held.name, value);
    tell(value);
  });
  for (const type of ['pointerup', 'pointercancel']) node.addEventListener(type, () => { held = null; tip.hidden = true; });
  new ResizeObserver(draw).observe(node);

  return {
    node,
    /** state = { kind, on, knobs: { level, tone, drive }, names: 同じ役目ごとの名前 } */
    show(state) {
      names = state.names;
      if (kind !== state.kind) {
        pedal?.dispose();
        kind = state.kind;
        pedal = createPedal(kind, { inside: false });
        pedal.setOn(state.on, true);
        scene.add(pedal.object);
      }
      for (const [name, value] of Object.entries(state.knobs)) pedal.setKnob(name, value);
      pedal.setOn(state.on);
      move();
    },
  };
}
