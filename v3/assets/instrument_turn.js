/* =====================================================================
 *  assets/instrument_turn.js — 3D の楽器のつまみを、つかんで回す（楽器シミュレーターとギャラリー）
 * =====================================================================
 *  つまみは楽器の1つの形の一部なので、その頂点だけを軸のまわりに回す（範囲は guitar_build.js の userData.knobs）。
 *  つまみの役目と位置は instrument_play.js が持つ。並びは同じ。
 *  大きく見えているときは円を描くように、小さいときは上か右へ動かすと上がる。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

const SWEEP = 300 * Math.PI / 180; // 端から端までに回る角度。CTS の 450G（ギターの定番のポット）の軸は 300° 回る
const PULL = 160; // 小さいつまみを、端から端まで回すのに動かす長さ（px）
const ROUND = 26; // これより大きく見えていれば（半径 px）、円を描いて回す

/** object = 今の楽器（buildInstrument の形。無ければ null）、lefty = 左利きか、draw = 描き直す */
export function createTurner({ stage, canvas, camera, object, lefty, player, draw }) {
  const label = document.createElement('div');
  label.className = 'isim-turn';
  label.hidden = true;
  stage.append(label);
  let hold = null, angles = [], turnedMesh = null; // hold = つかんでいるつまみ

  const meshNow = () => object()?.children[0];
  /** 頂点を軸のまわりに回す */
  function rotate(mesh, n, by) {
    const { x, y, from, to } = mesh.userData.knobs[n], [c, s] = [Math.cos(by), Math.sin(by)];
    const { position, normal } = mesh.geometry.attributes;
    for (let i = from; i < to; i++) {
      const [px, py, nx, ny] = [position.getX(i) - x, position.getY(i) - y, normal.getX(i), normal.getY(i)];
      position.setXY(i, x + px * c - py * s, y + px * s + py * c);
      normal.setXY(i, nx * c - ny * s, nx * s + ny * c);
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
  /** つまみの絵を、今の位置に合わせる。楽器を組み立て直した後にも呼ぶ */
  function sync() {
    const mesh = meshNow();
    if (!mesh?.userData.knobs) return;
    if (turnedMesh !== mesh) { turnedMesh = mesh; angles = mesh.userData.knobs.map(() => 0); }
    const list = player.knobs();
    mesh.userData.knobs.forEach((_, n) => {
      const knob = list[n], angle = knob ? (knob.rest - knob.value) * SWEEP * (lefty() ? -1 : 1) : 0; // 時計回りに上がる。左利きは鏡像なので逆に回す
      if (Math.abs(angle - angles[n]) < 1e-4) return;
      rotate(mesh, n, angle - angles[n]);
      angles[n] = angle;
    });
  }
  /** 画面の点に最も近いつまみ { n, cx, cy, r }。裏を向いているときは無し */
  function find(e) {
    const mesh = meshNow(), list = player.knobs();
    if (!list.length || !mesh?.userData.knobs) return null;
    mesh.updateWorldMatrix(true, false);
    const box = canvas.getBoundingClientRect(), at = new THREE.Vector3();
    if (mesh.worldToLocal(at.copy(camera.position)).z <= 0) return null;
    const show = (x, y, z) => { at.set(x, y, z).applyMatrix4(mesh.matrixWorld).project(camera); return [box.left + (at.x + 1) / 2 * box.width, box.top + (1 - at.y) / 2 * box.height]; };
    let best = null;
    mesh.userData.knobs.forEach(({ x, y, z, r }, n) => {
      if (!list[n]?.label) return;
      const [cx, cy] = show(x, y, z), wide = Math.max(...[[r, 0], [0, r]].map(([dx, dy]) => { const [px, py] = show(x + dx, y + dy, z); return Math.hypot(px - cx, py - cy); }));
      const far = Math.hypot(e.clientX - cx, e.clientY - cy);
      if (far <= Math.max(wide * 1.15, e.pointerType === 'touch' ? 18 : 10) && (!best || far < best.far)) best = { n, cx, cy, r: wide, far };
    });
    return best;
  }
  function tell() {
    const knob = player.knobs()[hold.n], box = stage.getBoundingClientRect();
    label.textContent = `${knob.label} ${Math.round(knob.value * 10)}`;
    label.hidden = false;
    const half = label.offsetWidth / 2 + 6;
    label.style.left = `${Math.min(box.width - half, Math.max(half, hold.cx - box.left))}px`;
    label.style.top = `${Math.max(34, hold.cy - box.top - hold.r - 14)}px`;
  }
  // つかめたときは、回転や移動の処理へ渡さない
  stage.addEventListener('pointerdown', (e) => {
    if (hold) { e.stopImmediatePropagation(); return; }
    if (e.button || e.shiftKey || e.target.closest('button')) return;
    const found = find(e);
    if (!found) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    hold = { ...found, id: e.pointerId, x: e.clientX, y: e.clientY, value: player.knobs()[found.n].value, moved: false };
    tell();
  }, true);
  stage.addEventListener('pointermove', (e) => {
    if (!hold) { if (e.pointerType === 'mouse' && !e.buttons) stage.classList.toggle('is-knob', Boolean(find(e))); return; }
    e.stopImmediatePropagation();
    if (e.pointerId !== hold.id) return;
    const [dx, dy] = [e.clientX - hold.x, e.clientY - hold.y];
    let by = (dx - dy) / PULL;
    if (hold.r >= ROUND) { // 画面で時計回りなら正
      const [ax, ay, bx, by2] = [hold.x - hold.cx, hold.y - hold.cy, e.clientX - hold.cx, e.clientY - hold.cy];
      by = Math.min(Math.hypot(ax, ay), Math.hypot(bx, by2)) < 8 ? 0 : Math.atan2(ax * by2 - ay * bx, ax * bx + ay * by2) / SWEEP;
    }
    Object.assign(hold, { x: e.clientX, y: e.clientY, value: Math.min(1, Math.max(0, hold.value + by)), moved: hold.moved || Boolean(by) });
    player.turn(player.knobs()[hold.n].name, hold.value);
    sync(); draw(); tell();
  }, true);
  const release = (e) => {
    if (!hold) return;
    e.stopImmediatePropagation();
    if (e.pointerId !== hold.id) return;
    const { n, value, moved } = hold;
    hold = null;
    label.hidden = true;
    if (moved) player.turn(player.knobs()[n].name, value, true);
  };
  stage.addEventListener('pointerup', release, true);
  stage.addEventListener('pointercancel', release, true);
  return { sync };
}
