/* =====================================================================
 *  assets/instrument_turn.js — 3D の楽器のつまみを回し、ピックアップの切り替えを動かす（楽器シミュレーターとギャラリー）
 * =====================================================================
 *  つまみは楽器の1つの形の一部なので、その頂点だけを軸のまわりに回す（範囲は guitar_build.js の userData.knobs）。
 *  つまみの役目と位置は instrument_play.js が持つ。並びは同じ。
 *  大きく見えているときは円を描くように、小さいときは上か右へ動かすと上がる。
 *  切り替え（userData.levers）は、レバーなら溝に沿って、棒なら倒す向きへ動かす。押すだけなら次の位置へ進む。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { MM } from './guitar_rules.js';

const SWEEP = 300 * Math.PI / 180; // 端から端までに回る角度。CTS の 450G（ギターの定番のポット）の軸は 300° 回る
const PULL = 160; // 小さいつまみを、端から端まで回すのに動かす長さ（px）
const STEP = 24; // 切り替えを1段動かす長さ（px）。大きく見えていれば、実際の間隔
const ROUND = 26; // これより大きく見えていれば（半径 px）、円を描いて回す

/** つまみを回している間の吹き出し。同じ物の全部のつまみを並べ、回しているものを目立たせる。rows = [{ name, value, held }] */
export function listTip(tip, rows) {
  tip.classList.add('isim-turn--list');
  tip.classList.toggle('is-wide', rows.length > 6);
  tip.replaceChildren(...rows.map(({ name, value, held }) => {
    const [row, key, now] = ['span', 'span', 'span'].map((tag) => document.createElement(tag));
    row.className = held ? 'is-held' : '';
    key.textContent = name; now.textContent = value;
    row.append(key, now);
    return row;
  }));
  tip.hidden = false;
}
/** 吹き出しを、つまみの上に出す。(x, y) = 置きたい下の端（box の中の px）。はみ出すなら、中へ寄せる */
export function placeTip(tip, box, x, y) {
  const half = tip.offsetWidth / 2 + 6;
  tip.style.left = `${Math.min(box.width - half, Math.max(half, x))}px`;
  tip.style.top = `${Math.max(tip.offsetHeight + 6, y)}px`;
}

/** active = つまみを回せるときか（省くと、いつでも）、object = 今の楽器（buildInstrument の形。無ければ null）、lefty = 左利きか、draw = 描き直す */
export function createTurner({ stage, canvas, camera, object, lefty, player, draw, active = () => true }) {
  const label = document.createElement('div');
  label.className = 'isim-turn';
  label.hidden = true;
  stage.append(label);
  let hold = null, angles = [], turnedMesh = null, levers = []; // hold = つかんでいるつまみ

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
  /* ----- 切り替え ----- */
  /** 切り替えの、形の中での置き方。{ foot 動く軸, axis 倒れている向き, way 動かす向き（ネックの側が正）, step 1段の長さ, pose(k) = 位置 k（1 ネック側の端 〜 -1 駒側の端）での [ずれ, 向き] } */
  function poseOf(lever, count) {
    const { kind, x, y, low, axis } = lever;
    if (kind === 'blade') { // 溝の端まで。倒れ方は guitar_build.js の描き方と同じ
      const { dir, along, slot } = lever, most = slot / 2 - 3.2 * MM, at = (v) => new THREE.Vector3(dir[0] * (0.1 + v / slot * 0.9), dir[1] * (0.1 + v / slot * 0.9), 1).normalize();
      return { foot: [x, y, low + MM], axis: at(along), way: dir, step: 2 * most / Math.max(1, count - 1), pose: (k) => [k * most - along, at(k * most)] };
    }
    if (kind === 'slide') return { foot: [x, y, low], axis: new THREE.Vector3(0, 0, 1), way: [0, 1], step: 3.2 * MM, pose: (k) => [k * 3.2 * MM, new THREE.Vector3(0, 0, 1)] };
    const long = Math.hypot(axis.x, axis.y);
    return { foot: [x, y, low - 1.5 * MM], axis, way: [axis.x / long, axis.y / long], step: 0, pose: (k) => [0, new THREE.Vector3(axis.x * k, axis.y * k, axis.z).normalize()] };
  }
  /** 動く部分の頂点を、もとの形から置き直す */
  function shift(mesh, lever, k) {
    const { from, to } = lever.at, { position, normal } = mesh.geometry.attributes, [slide, axis] = lever.pose(k), spin = new THREE.Quaternion().setFromUnitVectors(lever.axis, axis);
    lever.base ||= { position: Array.from({ length: to - from }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, from + i)), normal: Array.from({ length: to - from }, (_, i) => new THREE.Vector3().fromBufferAttribute(normal, from + i)) };
    const foot = new THREE.Vector3(...lever.foot), v = new THREE.Vector3();
    for (let i = from; i < to; i++) {
      v.copy(lever.base.position[i - from]).sub(foot).applyQuaternion(spin).add(foot);
      position.setXYZ(i, v.x + lever.way[0] * slide, v.y + lever.way[1] * slide, v.z);
      v.copy(lever.base.normal[i - from]).applyQuaternion(spin);
      normal.setXYZ(i, v.x, v.y, v.z);
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
  /** 今の楽器の、動かせる切り替え。1つ目の棒かレバーがピックアップを選ぶ。小さい切り替えは TRBX のアクティブとパッシブだけ */
  function usable(mesh, state) {
    const all = mesh.userData.levers || [], main = all.find((v) => v.kind === 'blade' || v.kind === 'toggle');
    return [
      ...(main && state.names.length > 1 ? [{ role: 'pick', at: main }] : []),
      ...all.filter((v) => v.kind === 'slide').slice(0, state.pickups).map((at, n) => ({ role: 'slide', n, at })),
      ...(state.eq ? all.filter((v) => v.kind === 'mini').slice(0, 1).map((at) => ({ role: 'mode', at })) : []),
    ].map((v) => ({ ...v, ...poseOf(v.at, state.names.length), k: null }));
  }
  /** 切り替えの位置。1 〜 -1 */
  const placeOf = (lever, state) => (lever.role === 'pick' ? 1 - 2 * state.now / (state.names.length - 1) : lever.role === 'mode' ? (state.on ? 1 : -1) : Number(state.used.includes(lever.n)));
  function syncLevers(mesh) {
    const state = player.switches();
    if (!state) return;
    if (!levers.length) levers = usable(mesh, state);
    if (!state.live) return;
    for (const lever of levers) {
      const k = placeOf(lever, state);
      if (k !== lever.k) { shift(mesh, lever, k); lever.k = k; }
    }
  }
  const lineTo = (e, [ax, ay], [bx, by]) => { const [dx, dy] = [bx - ax, by - ay], t = Math.min(1, Math.max(0, ((e.clientX - ax) * dx + (e.clientY - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(e.clientX - ax - dx * t, e.clientY - ay - dy * t); };
  /** つまみの絵を、今の位置に合わせる。楽器を組み立て直した後にも呼ぶ */
  function sync() {
    const mesh = meshNow();
    if (!mesh?.userData.knobs) return;
    if (turnedMesh !== mesh) { turnedMesh = mesh; levers = []; angles = mesh.userData.knobs.map(() => 0); }
    const list = player.knobs();
    mesh.userData.knobs.forEach((_, n) => {
      const knob = list[n], angle = knob ? (knob.rest - knob.value) * SWEEP * (lefty() ? -1 : 1) : 0; // 時計回りに上がる。左利きは鏡像なので逆に回す
      if (Math.abs(angle - angles[n]) < 1e-4) return;
      rotate(mesh, n, angle - angles[n]);
      angles[n] = angle;
    });
    syncLevers(mesh);
  }
  /** 画面の点に最も近いつまみ { n, cx, cy, r } か切り替え { lever, cx, cy, r, way 動かす向き, step 1段の px }。裏を向いているときは無し */
  function find(e) {
    const mesh = meshNow(), list = player.knobs();
    if (!mesh?.userData.knobs || !active()) return null;
    mesh.updateWorldMatrix(true, false);
    const box = canvas.getBoundingClientRect(), at = new THREE.Vector3();
    if (mesh.worldToLocal(at.copy(camera.position)).z <= 0) return null;
    const ahead = (x, y, z) => at.set(x, y, z).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z < -camera.near; // カメラの後ろの点は、画面では反対側に大きく広がって写る
    const show = (x, y, z) => { at.set(x, y, z).applyMatrix4(mesh.matrixWorld).project(camera); return [box.left + (at.x + 1) / 2 * box.width, box.top + (1 - at.y) / 2 * box.height]; };
    let best = null;
    mesh.userData.knobs.forEach(({ x, y, z, r }, n) => {
      if (!list[n]?.label || ![[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([dx, dy]) => ahead(x + dx, y + dy, z))) return;
      const [cx, cy] = show(x, y, z), wide = Math.max(...[[r, 0], [0, r]].map(([dx, dy]) => { const [px, py] = show(x + dx, y + dy, z); return Math.hypot(px - cx, py - cy); }));
      const far = Math.hypot(e.clientX - cx, e.clientY - cy);
      if (far <= Math.max(wide * 1.15, e.pointerType === 'touch' ? 18 : 10) && (!best || far < best.far)) best = { n, cx, cy, r: wide, far, spot: [x, y, z], size: r };
    });
    if (turnedMesh === mesh && player.switches()) for (const lever of levers) {
      if (!ahead(...lever.foot)) continue;
      const [x, y, z] = lever.foot, slide = lever.k === null ? 0 : lever.pose(lever.k)[0], axis = lever.k === null ? lever.axis : lever.pose(lever.k)[1], long = lever.at.high - z;
      const [bx, by] = [x + lever.way[0] * slide, y + lever.way[1] * slide], foot = show(bx, by, z), tip = show(bx + axis.x * long, by + axis.y * long, z + axis.z * long), far = lineTo(e, foot, tip);
      const [ox, oy] = show(bx + lever.way[0] * 0.01, by + lever.way[1] * 0.01, z), px = Math.hypot(ox - foot[0], oy - foot[1]);
      if (far <= Math.max(px * 0.5, e.pointerType === 'touch' ? 18 : 9) && (!best || far < best.far)) best = { lever, cx: tip[0], cy: tip[1], r: 8, far, spot: [bx, by, lever.at.high], size: 0.006, way: [(ox - foot[0]) / (px || 1), (oy - foot[1]) / (px || 1)], step: Math.max(STEP, lever.step * px * 100) };
    }
    return best && seen(mesh, best, e, box) ? best : null;
  }
  /** 指の下に、つまみが見えているか。胴の陰にあるものと、横から見たときの何も無い所は、つかまない */
  const ray = new THREE.Raycaster();
  function seen(mesh, { spot, size, far }, e, box) {
    const [x, y, z] = spot, reach = size * 1.6 + 0.004;
    const meets = (px, py) => { ray.setFromCamera(new THREE.Vector2(px, py), camera); const [hit] = ray.intersectObject(mesh, false); return hit && mesh.worldToLocal(hit.point); };
    const near = (p) => p && Math.hypot(p.x - x, p.y - y) <= reach && Math.abs(p.z - z) <= 0.035;
    if (near(meets((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2))) return true;
    if (far > (e.pointerType === 'touch' ? 18 : 10)) return false;
    const at = mesh.localToWorld(new THREE.Vector3(x, y, z)).project(camera); // すぐ横に触れたときは、つまみ自体が見えていればつかむ
    return near(meets(at.x, at.y));
  }
  function tell() {
    const box = stage.getBoundingClientRect();
    if (hold.lever) {
      const { names, now, on } = player.switches();
      label.classList.remove('isim-turn--list', 'is-wide');
      label.textContent = hold.lever.role === 'mode' ? (on ? 'アクティブ' : 'パッシブ') : names[now];
      label.hidden = false;
    } else listTip(label, player.knobs().flatMap((knob, n) => (knob.label ? [{ name: knob.label, value: Math.round(knob.value * 10), held: n === hold.n }] : [])));
    placeTip(label, box, hold.cx - box.left, hold.cy - box.top - hold.r - 14);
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
    hold = { ...found, id: e.pointerId, x: e.clientX, y: e.clientY, value: found.lever ? player.switches().now : player.knobs()[found.n].value, moved: false };
    tell();
  }, true);
  stage.addEventListener('pointermove', (e) => {
    if (!hold) { if (e.pointerType === 'mouse' && !e.buttons) stage.classList.toggle('is-knob', Boolean(find(e))); return; }
    e.stopImmediatePropagation();
    if (e.pointerId !== hold.id) return;
    if (hold.lever) { hold.moved ||= Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 6; flickBy(((e.clientX - hold.x) * hold.way[0] + (e.clientY - hold.y) * hold.way[1]) / hold.step); return; }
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
  /** 切り替えを、つかんだ所から steps 段動かす（ネックの側が正） */
  function flickBy(steps) {
    const { role, n } = hold.lever, state = player.switches(), far = Math.abs(steps) >= 0.5;
    if (role === 'pick') {
      const next = Math.min(state.names.length - 1, Math.max(0, hold.value - Math.round(steps)));
      if (next !== state.now) { player.flick(next); }
    } else if (role === 'mode') {
      if (far && steps > 0 !== state.on) player.flickMode();
    } else if (far && steps > 0 !== state.used.includes(n)) slide(n);
    sync(); draw(); tell();
  }
  /** ムスタングの、ピックアップごとの切り替え */
  const slide = (n) => { const { used } = player.switches(); player.flickUsed(used.includes(n) ? used.filter((i) => i !== n) : [...used, n].sort()); };
  /** 押しただけのとき。次の位置へ進み、端まで行ったら戻る */
  function tap({ role, n }) {
    const { now, names } = player.switches();
    if (role === 'pick') player.flick((now + 1) % names.length); else if (role === 'mode') player.flickMode(); else slide(n);
    sync(); draw();
  }
  const release = (e) => {
    if (!hold) return;
    e.stopImmediatePropagation();
    if (e.pointerId !== hold.id) return;
    const { n, value, moved, lever } = hold;
    hold = null;
    label.hidden = true;
    if (lever) { if (!moved && e.type === 'pointerup') tap(lever); return; }
    if (moved) player.turn(player.knobs()[n].name, value, true);
  };
  stage.addEventListener('pointerup', release, true);
  stage.addEventListener('pointercancel', release, true);
  return { sync };
}
