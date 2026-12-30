/* =====================================================================
 *  assets/instrument_amp_front.js — 弾く欄に出す、アンプの実物の3D。つまみを画面の中で回す
 * =====================================================================
 *  形は amp_panel.js、光と映り込みは楽器の3D（instrument_real.js）と同じ。値は持たず、回したら turn(名前, 0〜1) を呼ぶ。
 *  大きく見えているつまみは円を描くように、小さいときは上か右へ動かすと上がる（instrument_turn.js と同じ）。
 *  EQ のスライダーは、上下にそのまま動く。
 *  つまみの無い所は、横に動かすと向きが変わる。2本指か Ctrl + ホイールで拡大。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { createAmpPanel } from './amp_panel.js';
import { createReal } from './instrument_real.js';

const PULL = 160; // 小さいつまみを、端から端まで回すのに動かす長さ（px）
const ROUND = 26; // これより大きく見えていれば（半径 px）、円を描いて回す
const REACH = 0.011; // つまみの半径（m）。つかめる広さの目安
const SLIM = 0.0055; // EQ のスライダー。9mm おきに並ぶ
const EDGE = 0.026; // 寄せたとき、端のつまみの外に残す幅（m）
const FOV = 24;
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

/**
 * label(アンプ, id) = つまみの名前（無ければ回せない）、turn(名前, 値) = 回したとき。WebGL が使えなければ例外
 *  node  画面に置く要素
 *  show(kind, values, mode, whole)  アンプと値を合わせる。whole = 全体を見る（false はつまみに寄せる）。3Dで回せるつまみの名前を返す
 *  set(values)  値だけを合わせる
 */
export function createAmpFront({ label: nameOf, turn }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const canvas = renderer.domElement, node = document.createElement('div'), label = document.createElement('div');
  node.className = 'isim-front'; label.className = 'isim-turn'; label.hidden = true;
  canvas.setAttribute('role', 'img');
  node.append(canvas, label);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 2, 0.01, 20), real = createReal(renderer, { front: { value: null }, back: { value: null } });
  scene.environment = real.environment; scene.environmentIntensity = 0.75;
  for (const lamp of real.lights) { lamp.intensity = 1.35; scene.add(lamp, lamp.target); }

  let amp = null, kind = '', mode = null, whole = false, values = {}, hold = null, apart = 0, [w, h] = [0, 0];
  const view = { yaw: 0, pitch: 0, zoom: 1 }, held = new Map();
  const right = new THREE.Vector3(), at = new THREE.Vector3(), way = new THREE.Vector3();
  const usable = () => [...Object.entries(amp.knobs), ...Object.entries(amp.sliders).map(([id, slider]) => [id, { ...slider, axis: amp.panel.normal, slides: true }])].filter(([id, knob]) => knob && nameOf(kind, id));
  /** つまみの真ん中。スライダーは、今の値の高さ */
  const middle = (id, knob, out) => { out.copy(knob.at).addScaledVector(knob.axis, 0.008); return knob.slides ? out.addScaledVector(knob.up, knob.reach * (2 * (values[id] ?? 0.5) - 1)) : out; };

  /** 今の見方の { 真ん中, 手前, 上, 幅, 高さ, 奥行き } */
  function frame() {
    if (whole) return { center: new THREE.Vector3(0, amp.size.y / 2, 0), normal: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0), width: amp.size.x * 1.12, height: amp.size.y * 1.2, deep: Math.hypot(amp.size.x, amp.size.z) / 2 };
    const { center, normal, up, height } = amp.panel;
    right.crossVectors(up, normal);
    const spots = usable().map(([, knob]) => way.copy(knob.at).sub(center).dot(right)), [from, to] = [Math.min(...spots), Math.max(...spots)];
    return { center: center.clone().addScaledVector(right, (from + to) / 2), normal, up, width: to - from + EDGE * 2, height: height * 1.1, deep: 0 };
  }
  function draw() {
    const [cw, ch] = [canvas.clientWidth, canvas.clientHeight];
    if (!cw || !ch || !amp) return;
    if (cw !== w || ch !== h) { [w, h] = [cw, ch]; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(cw, ch, false); camera.aspect = cw / ch; camera.updateProjectionMatrix(); }
    const { center, normal, up, width, height, deep } = frame(), half = Math.tan(FOV / 2 * Math.PI / 180);
    const far = (Math.max(height, width / camera.aspect) / 2 / half + deep) / view.zoom, flat = Math.cos(view.pitch);
    right.crossVectors(up, normal);
    camera.position.copy(center).addScaledVector(normal, Math.cos(view.yaw) * flat * far).addScaledVector(right, Math.sin(view.yaw) * flat * far).addScaledVector(up, Math.sin(view.pitch) * far);
    camera.up.copy(up);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
  }
  function rest() { Object.assign(view, whole ? { yaw: -0.45, pitch: 0.16, zoom: 1 } : { yaw: 0, pitch: amp.panel.normal.y > 0.9 ? -0.3 : 0.2, zoom: 1 }); }

  /** 画面の点に最も近いつまみ。裏を向いているときと、小さすぎるときは無し */
  function find(e) {
    if (!amp) return null;
    const box = canvas.getBoundingClientRect();
    const show = (v) => { v.project(camera); return [box.left + (v.x + 1) / 2 * box.width, box.top + (1 - v.y) / 2 * box.height]; };
    let best = null;
    for (const [id, knob] of usable()) {
      if (way.copy(camera.position).sub(knob.at).normalize().dot(knob.axis) < 0.25) continue;
      const [cx, cy] = show(middle(id, knob, at)), [ux, uy] = show(middle(id, knob, at).addScaledVector(right.crossVectors(knob.up, knob.axis), knob.slides ? SLIM : REACH));
      const r = Math.hypot(ux - cx, uy - cy), far = Math.hypot(e.clientX - cx, e.clientY - cy);
      if (r > (knob.slides ? 2.5 : 5) && far <= Math.max(r * 1.2, e.pointerType === 'touch' ? 18 : 8) && (!best || far < best.far)) best = { name: id, knob, cx, cy, r, far };
    }
    return best;
  }
  function tell() {
    const box = node.getBoundingClientRect();
    const db = Math.round(hold.value * 30 - 15);
    label.textContent = `${nameOf(kind, hold.name)} ${hold.knob.slides ? `${db > 0 ? '+' : ''}${db}dB` : Math.round(hold.value * 10)}`;
    label.hidden = false;
    const half = label.offsetWidth / 2 + 6;
    label.style.left = `${clamp(hold.cx - box.left, half, box.width - half)}px`;
    label.style.top = `${Math.max(34, hold.cy - box.top - hold.r - 10)}px`;
  }
  const zoom = (by) => { view.zoom = clamp(view.zoom * by, 0.6, 5); draw(); };

  // つまみの上から始めたときだけ、ページを動かさない
  canvas.addEventListener('touchstart', (e) => { if (e.touches.length > 1 || find({ clientX: e.touches[0].clientX, clientY: e.touches[0].clientY, pointerType: 'touch' })) e.preventDefault(); }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button || hold) return;
    canvas.setPointerCapture(e.pointerId);
    const found = !held.size && find(e);
    if (found) { hold = { ...found, long: found.r / SLIM * found.knob.reach * 2, id: e.pointerId, x: e.clientX, y: e.clientY, value: values[found.name] ?? 0 }; tell(); return; }
    held.set(e.pointerId, [e.clientX, e.clientY]); apart = 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (hold) {
      if (e.pointerId !== hold.id) return;
      const [dx, dy] = [e.clientX - hold.x, e.clientY - hold.y];
      let by = (dx - dy) / PULL;
      if (hold.knob.slides) by = -dy / hold.long;
      else if (hold.r >= ROUND) { // 画面で時計回りなら正
        const [ax, ay, bx, by2] = [hold.x - hold.cx, hold.y - hold.cy, e.clientX - hold.cx, e.clientY - hold.cy];
        by = Math.min(Math.hypot(ax, ay), Math.hypot(bx, by2)) < 8 ? 0 : Math.atan2(ax * by2 - ay * bx, ax * bx + ay * by2) / hold.knob.sweep;
      }
      Object.assign(hold, { x: e.clientX, y: e.clientY, value: clamp(hold.value + by, 0, 1) });
      values = { ...values, [hold.name]: hold.value };
      hold.knob.turn(hold.value);
      turn(hold.name, hold.value);
      draw(); tell();
      return;
    }
    const was = held.get(e.pointerId);
    if (!was) { if (e.pointerType === 'mouse') canvas.classList.toggle('is-knob', Boolean(find(e))); return; }
    held.set(e.pointerId, [e.clientX, e.clientY]);
    if (held.size > 1) {
      const [a, b] = [...held.values()], now = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (apart) zoom(now / apart);
      apart = now;
      return;
    }
    const most = whole ? Infinity : 1;
    view.yaw = clamp(view.yaw - (e.clientX - was[0]) * 0.008, -most, most);
    view.pitch = clamp(view.pitch + (e.clientY - was[1]) * 0.008, whole ? -0.2 : -1, whole ? 1.4 : 1);
    draw();
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => { held.delete(e.pointerId); apart = 0; if (hold?.id === e.pointerId) { hold = null; label.hidden = true; } });
  canvas.addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.005)); } }, { passive: false });
  new ResizeObserver(draw).observe(canvas);

  const set = (next) => { values = { ...next }; for (const [id, knob] of usable()) knob.turn(values[id]); draw(); };
  return {
    node, set,
    show(nextKind, nextValues, nextMode, nextWhole) {
      const fresh = kind !== nextKind || whole !== nextWhole;
      if (kind !== nextKind) {
        if (amp) { scene.remove(amp.object); amp.dispose(); }
        amp = createAmpPanel(nextKind); kind = nextKind; mode = null; scene.add(amp.object);
      }
      if (mode !== nextMode && nextMode) amp.setMode(mode = nextMode);
      whole = nextWhole;
      node.classList.toggle('is-whole', whole);
      if (fresh) rest();
      set(nextValues);
      return usable().map(([id]) => id);
    },
  };
}
