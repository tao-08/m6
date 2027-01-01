/* =====================================================================
 *  assets/instrument_strings.js — 3D の楽器の弦に触れて弾き、弦を揺らす（楽器シミュレーターとギャラリー）
 * =====================================================================
 *  弾けるときだけ働く（player.strings）。胴の側は弦を弾く所で、なぞるとストロークになる。指板の側は、触れたフレットを押さえて鳴らす。
 *  弦の位置は guitar_build.js の userData.strings、揺れの大きさと減り方は instrument_voice.js の計算（sway）。
 *  目で追えない速さなので、見えるとおり、揺れる幅を薄い帯で描く。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

const POINTS = 40; // 帯の、弦に沿った点の数
const NEAR = 9;    // 外側の弦から、弾けることにする長さ（px）
const NEAR_TOUCH = 20; // 指のとき
const SHOW = 3;    // 揺れの幅を、画面で見えるように広げる倍率。計算どおり（1mm 前後）では、胴の全体を見ているときに見えない
const QUIET = 0.00006; // これより小さい揺れは描かない（m）

const ACROSS = [[-1, 0.8], [-0.55, 0.25], [0.55, 0.25], [1, 0.8]]; // 帯の横の [位置, 濃さ]。弦は折り返す両端に長くいるので、端ほど濃く見える
const BAND = () => new THREE.MeshBasicMaterial({ color: '#97948d', vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });

/** object = 今の楽器、player = instrument_play.js、draw = 描き直す。ring を createPlayer の onRing に渡す。onPoint(点か null, 触れているか) = 弦の上に手がある所（弾くピックの絵を合わせる）。
 *  beside() = 弦の横から始めたなぞりでも弾くか。弾き始めたら onGrab(指) を呼ぶ */
export function createStrings({ stage, canvas, camera, object, player, draw, onPoint, beside = () => false, onGrab }) {
  const ringing = new Map(); // 弦 → { mesh, sway, fret, from, clock }
  const touching = new Map(); // 指 → 前の位置
  const waiting = new Map(); // 弦の横に置いた指 → 前の位置
  let frame = 0;

  /* ----- 触れる ----- */
  /** 弦ごとの、画面での両端と奥行き。from・to = その両端が、駒 0 〜 ナット 1 のどこか（カメラより後ろの分は切り落とす）。全部が後ろなら null。裏を向いているときは空 */
  function lines() {
    const mesh = object()?.children[0], list = mesh?.userData.strings;
    if (!list?.length || !player.strings()) return [];
    mesh.updateWorldMatrix(true, false);
    if (mesh.worldToLocal(camera.position.clone()).z <= 0) return [];
    const box = canvas.getBoundingClientRect(), v = new THREE.Vector4();
    const show = (p) => { v.set(...p, 1).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix); return { x: box.left + (v.x / v.w + 1) / 2 * box.width, y: box.top + (1 - v.y / v.w) / 2 * box.height, w: v.w }; };
    const mix = (a, b, t) => a.map((n, i) => n + (b[i] - n) * t);
    return list.map(({ low, nut }) => {
      const [a, b] = [show(low), show(nut)], least = camera.near * 2, cut = (least - a.w) / (b.w - a.w || 1);
      if (a.w < least && b.w < least) return null;
      const from = a.w < least ? cut : 0, to = b.w < least ? cut : 1;
      return Object.assign([from ? show(mix(low, nut, from)) : a, to < 1 ? show(mix(low, nut, to)) : b], { from, to });
    });
  }
  /** 点と弦の位置関係。side = 弦のどちら側か（px）、t = 駒 0 〜 ナット 1（奥行きの分も直す） */
  function against(line, { x, y }) {
    const [a, b] = line, { from, to } = line;
    const [dx, dy] = [b.x - a.x, b.y - a.y], long = Math.hypot(dx, dy) || 1, s = ((x - a.x) * dx + (y - a.y) * dy) / long / long;
    return { side: ((x - a.x) * dy - (y - a.y) * dx) / long, t: from + (to - from) * s * a.w / (s * a.w + (1 - s) * b.w), s };
  }
  /** t の所を弾く。最後のフレットよりナットの側なら、そこを押さえる */
  function pluck(string, t) {
    const { frets, scale } = player.strings(), spot = 12 * Math.log2(1 / t);
    player.touch(string, spot < frets ? (t > 0.985 ? 0 : Math.ceil(spot)) : null, t * scale);
  }
  const inside = (t) => t > 0.01 && t <= 1;
  function find(point, touch) {
    const all = lines().flatMap((line, string) => (line ? [{ string, ...against(line, point) }] : [])).filter(({ s, t }) => s >= 0 && s <= 1 && inside(t));
    if (!all.length) return null;
    const best = all.reduce((a, b) => (Math.abs(b.side) < Math.abs(a.side) ? b : a)), within = all.some((v) => v.side > 0) && all.some((v) => v.side < 0);
    return within || Math.abs(best.side) <= (touch ? NEAR_TOUCH : NEAR) ? best : null;
  }
  stage.addEventListener('pointerdown', (e) => {
    if (e.button || e.shiftKey || e.target.closest('button')) return;
    const point = { x: e.clientX, y: e.clientY }, found = find(point, e.pointerType === 'touch');
    if (!found) { if (beside()) waiting.set(e.pointerId, point); return; }
    e.stopImmediatePropagation();
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    touching.set(e.pointerId, point);
    onPoint?.(point, true);
    pluck(found.string, found.t);
  }, true);
  stage.addEventListener('pointermove', (e) => {
    const early = waiting.get(e.pointerId), before = touching.get(e.pointerId) ?? early;
    if (!before) { if (e.pointerType === 'mouse' && !e.buttons) { const point = { x: e.clientX, y: e.clientY }, on = Boolean(find(point)); stage.classList.toggle('is-string', on); onPoint?.(on ? point : null, false); } return; }
    if (!early) e.stopImmediatePropagation();
    const point = { x: e.clientX, y: e.clientY }, crossed = [];
    lines().forEach((line, string) => {
      if (!line) return;
      const [a, b] = [against(line, before), against(line, point)];
      if (a.side * b.side >= 0) return;
      const share = a.side / (a.side - b.side), t = a.t + (b.t - a.t) * share;
      if (inside(t)) crossed.push({ string, t, share });
    });
    if (early) { // 弦に届いたら、そこから弾く
      if (!crossed.length) { waiting.set(e.pointerId, point); return; }
      e.stopImmediatePropagation();
      waiting.delete(e.pointerId);
      onGrab?.(e.pointerId);
    }
    touching.set(e.pointerId, point);
    onPoint?.(point, true);
    for (const { string, t } of crossed.sort((a, b) => a.share - b.share)) pluck(string, t); // またいだ順に弾く
  }, true);
  const lift = (e) => { waiting.delete(e.pointerId); if (!touching.delete(e.pointerId)) return; e.stopImmediatePropagation(); if (!touching.size) onPoint?.(null, false); };
  stage.addEventListener('pointerup', lift, true);
  stage.addEventListener('pointercancel', lift, true);

  /* ----- 揺らす ----- */
  function bandOf(owner, string) {
    const g = new THREE.BufferGeometry(), index = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS * ACROSS.length * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: POINTS }, () => ACROSS.flatMap(([, deep]) => [1, 1, 1, deep])).flat()), 4));
    for (let i = 0; i < POINTS - 1; i++) for (let j = 0; j < ACROSS.length - 1; j++) { const n = i * ACROSS.length + j, m = n + ACROSS.length; index.push(n, n + 1, m + 1, n, m + 1, m); }
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, BAND());
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    mesh.renderOrder = 6;
    mesh.userData.own = true;
    mesh.name = `ringing${string}`;
    owner.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(owner.matrix);
    owner.parent.add(mesh); // 透かした姿では、owner は隠れている
    return mesh;
  }
  function drop(string) {
    const note = ringing.get(string);
    if (!note) return;
    note.mesh.removeFromParent();
    note.mesh.geometry.dispose(); note.mesh.material.dispose();
    ringing.delete(string);
  }
  function step() {
    const owner = object()?.children[0];
    for (const [string, note] of [...ringing]) {
      const now = note.clock() - note.from, line = owner?.userData.strings?.[string];
      if (now < 0) continue;
      if (!line || note.owner !== owner || now > note.until) { drop(string); continue; }
      const { sway: { L, modes }, mesh } = note, at = mesh.geometry.attributes.position, size = modes.map(([k, high, decay]) => [k, high * Math.exp(-decay * now)]);
      const unit = Math.hypot(line.nut[0] - line.low[0], line.nut[1] - line.low[1]) / player.scale(), share = L / player.scale();
      let most = 0;
      for (let i = 0; i < POINTS; i++) {
        const s = i / (POINTS - 1), wide = Math.sqrt(size.reduce((sum, [k, high]) => sum + (high * Math.sin(k * s * L)) ** 2, 0)), t = s * share;
        most = Math.max(most, wide);
        const [x, y, z] = line.low.map((v, n) => v + (line.nut[n] - v) * t);
        ACROSS.forEach(([place], j) => at.setXYZ(i * ACROSS.length + j, x + place * wide * SHOW * unit, y, z));
      }
      at.needsUpdate = true;
      mesh.visible = true;
      if (most < QUIET) drop(string);
    }
    draw();
    frame = ringing.size ? requestAnimationFrame(step) : 0;
  }
  function ring(string, fret, sway, from, clock) {
    const owner = object()?.children[0];
    if (!sway) { const note = ringing.get(string); if (note) note.until = from - note.from; return; }
    drop(string);
    if (!owner?.userData.strings?.[string]) return;
    const mesh = bandOf(owner, string);
    mesh.visible = false;
    ringing.set(string, { mesh, owner, sway, from, clock, until: Infinity });
    if (!frame) frame = requestAnimationFrame(step);
  }
  /** 弦の上の点の、画面での場所。distance = 駒からの長さ（m）。見えていなければ null */
  function spot(string, distance) {
    const line = lines()[string];
    if (!line) return null;
    const [a, b] = line, t = (distance / player.scale() - line.from) / (line.to - line.from), s = t * b.w / (t * b.w + (1 - t) * a.w);
    return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
  }
  return { ring, spot, busy: () => Boolean(frame) };
}
