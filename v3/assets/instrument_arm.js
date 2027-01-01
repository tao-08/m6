/* =====================================================================
 *  assets/instrument_arm.js — 3D の楽器のアームをつかんで、音の高さを変える（楽器シミュレーターとギャラリー）
 * =====================================================================
 *  アームは2つの向きに動く。胴へ押す・引き上げる（音の高さが変わる）と、軸のまわりに回す（持ちやすい所や、使わない所へよける）。
 *  正面からは、アームの根元の側へなぞると引き上げて音が上がり、逆へなぞると押して音が下がる。
 *  回す軸は弦留めに付いていて、傾いている形もある（ビグスビー）。その形では、回すと先の高さも変わる。後ろへ回して押すと、音は逆に上がる。
 *  動かす頂点の範囲と軸は guitar_build.js の userData.arm、音の高さは instrument_bend.js の計算。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { ARMS, bendOf, flutterOf, settle } from './instrument_bend.js';

const PULL = 90;  // いっぱいまで引き上げる・押すのに動かす長さ（px）
const LONG_PULL = { bigsby: 200 }; // 少しずつ音を揺らす形は、長く引かせて、同じ距離で変わる量を小さくする
const START = 6;  // これだけ動いたら、押すか回すかを決める（px）
const TURN = [-2.7, 0.6]; // 回せる範囲（rad）。外へ回して後ろまでと、弦の側へ少し。出っ張りで止まる形（ビグスビー）は、代わりに userData.arm.turn
const STEPS = 400; // 離した後の揺れを、1秒にいくつの点で音に渡すか
const BINS = 14;
const WRAP_REACH = 0.008; // ビグスビーの棒の中心から、玉と巻いた弦が届く長さ（3D）

/** active = つかめる場面か（省くと、いつでも） */
export function createArm({ stage, canvas, camera, object, player, draw, active = () => true }) {
  let mesh = null, arm = null, rest = null; // rest = 動かす前の頂点
  let turned = 0, angle = 0; // 回した角度と、傾き（正 = 音が下がる向き）
  let hold = null, frame = 0;
  const [spin, tilt, v, n] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()];

  const within = (a) => { const [low, high] = arm.turn ?? TURN; return Math.min(high, Math.max(low, a)); };
  /** 今の楽器のアーム。替わっていたら、頂点を覚え直す */
  function find3d() {
    const now = object()?.children[0] ?? null;
    if (now === mesh) return arm;
    cancelAnimationFrame(frame); frame = 0; hold = null;
    mesh = now; angle = 0; arm = null;
    const data = now?.userData.arm;
    if (!data) { turned = 0; return null; }
    const { position, normal } = now.geometry.attributes, { strings } = now.userData, spans = [...data.spans, ...(ARMS[data.kind].tilt ? data.strings.map(({ from, to }, i) => ({ role: 'string', from, to, ...strings[i] })) : [])];
    rest = spans.map(({ from, to }) => ({ position: position.array.slice(from * 3, to * 3), normal: normal.array.slice(from * 3, to * 3) }));
    arm = { ...data, spans, spec: ARMS[data.kind], side: data.kind === 'side', hinge: new THREE.Vector3(data.kind === 'side' ? data.pin[0] : 0, data.y, data.z), pin: new THREE.Vector3(data.pin[0], data.pin[1], data.pin[2] ?? data.z), line: [] };
    arm.axis = new THREE.Vector3(0, -Math.sin(data.tilt), Math.cos(data.tilt)); // 回す軸
    // アームの芯の線。つかむ所を探すのに使う
    const points = spans.flatMap(({ role, from, to }) => (role === 'arm' ? Array.from({ length: to - from }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, from + i)) : []));
    const tip = points.reduce((a, b) => (b.distanceTo(arm.pin) > a.distanceTo(arm.pin) ? b : a)), way = tip.clone().sub(arm.pin), long = way.lengthSq(), bins = Array.from({ length: BINS }, () => []);
    for (const p of points) bins[Math.min(BINS - 1, Math.max(0, Math.floor(p.clone().sub(arm.pin).dot(way) / long * BINS)))].push(p);
    arm.line = bins.filter((list) => list.length).map((list) => list.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(list.length));
    const low = strings[0], unit = Math.hypot(low.nut[0] - low.low[0], low.nut[1] - low.low[1]); // 3Dでの弦長
    arm.rests = data.strings.map(({ peg }) => peg / unit + (arm.spec.tilt ? 0 : Math.max(0, low.low[1] - data.y) / unit)); // 鳴らない所の長さ（弦長を 1 として）
    turned = within(turned);
    if (turned) pose();
    return arm;
  }
  /** 傾きの回転。横へ動かす形は胴の面の中で、ほかは弦と直角の軸のまわりに傾く */
  const tiltBy = (a) => (arm.side ? tilt.setFromAxisAngle(n.set(0, 0, 1), a) : tilt.setFromAxisAngle(n.set(1, 0, 0), -a));
  /** アームの上の点が、回した角度と傾きでどこへ行くか */
  function carry(p, by = turned, a = angle) {
    spin.setFromAxisAngle(arm.axis, by);
    return p.sub(arm.pin).applyQuaternion(spin).add(arm.pin).sub(arm.hinge).applyQuaternion(tiltBy(a)).add(arm.hinge);
  }
  /** 頂点を、もとの形から置き直す */
  function pose() {
    const { position, normal } = mesh.geometry.attributes, still = new THREE.Quaternion(), part = new THREE.Quaternion();
    spin.setFromAxisAngle(arm.axis, turned); tiltBy(angle);
    const { sway } = arm, lean = sway ? new THREE.Quaternion().setFromAxisAngle(n.set(1, 0, 0), -angle * sway.turn) : null, foot = sway && new THREE.Vector3(0, sway.y, sway.z);
    const shiftOf = (p, by, about) => new THREE.Vector3(...p).sub(about).applyQuaternion(by).add(about).sub(v.fromArray(p)); // 点が動く分
    arm.spans.forEach(({ role, from, to, low, mid, nut }, k) => {
      const [ps, ns] = [rest[k].position, rest[k].normal], bottom = role === 'spring' ? Math.min(...Array.from({ length: to - from }, (_, i) => ps[i * 3 + 2])) : 0, high = role === 'spring' ? Math.max(...Array.from({ length: to - from }, (_, i) => ps[i * 3 + 2])) : 0;
      const [end, top] = role === 'rope' ? [shiftOf(low, tilt, arm.hinge), sway ? shiftOf(mid, lean, foot) : new THREE.Vector3()] : [];
      for (let i = from, j = 0; i < to; i++, j += 3) {
        v.fromArray(ps, j); n.fromArray(ns, j);
        if (role === 'sway') { // ブリッジは、足の先を支点に少しだけ傾く
          v.sub(foot).applyQuaternion(lean).add(foot); n.applyQuaternion(lean);
          position.setXYZ(i, v.x, v.y, v.z); normal.setXYZ(i, n.x, n.y, n.z);
          continue;
        }
        if (role === 'rope') { // 弦は、弦留めとブリッジの上の2か所で動き、ナットでは動かない
          const { y } = v, t = y > mid[1] ? Math.max(0, (nut[1] - y) / (nut[1] - mid[1])) : Math.max(0, (y - low[1]) / (mid[1] - low[1]));
          v.addScaledVector(top, t);
          if (y <= mid[1]) v.addScaledVector(end, 1 - t);
          position.setXYZ(i, v.x, v.y, v.z);
          continue;
        }
        if (role === 'arm') { v.sub(arm.pin).applyQuaternion(spin).add(arm.pin); n.applyQuaternion(spin); }
        const share = role === 'spring' ? (v.z - bottom) / (high - bottom || 1) : ['string', 'line'].includes(role) ? Math.min(1, Math.max(0, (nut[1] - v.y) / (nut[1] - low[1]))) : 1; // ばねの下の端とナットの所は動かない
        const [x, y, z] = [v.x, v.y, v.z];
        if (role === 'string' && (arm.kind === 'bigsby' || arm.kind === 'bar')) { // ビグスビーとムスタングは駒が動かない。駒より後ろだけ、棒に巻いた所と一緒に回る
          const w = Math.min(1, Math.max(0, (low[1] - y) / (low[1] - arm.y - WRAP_REACH)));
          v.sub(arm.hinge).applyQuaternion(tilt).add(arm.hinge);
          position.setXYZ(i, x + (v.x - x) * w, y + (v.y - y) * w, z + (v.z - z) * w);
          n.applyQuaternion(part.copy(still).slerp(tilt, w));
          normal.setXYZ(i, n.x, n.y, n.z);
          continue;
        }
        if (['string', 'line'].includes(role) && share < 1) v.fromArray(low); // 弦は、駒の所が動いた分だけ端が動く
        const [bx, by, bz] = [v.x, v.y, v.z];
        v.sub(arm.hinge).applyQuaternion(tilt).add(arm.hinge);
        position.setXYZ(i, x + (v.x - bx) * share, y + (v.y - by) * share, z + (v.z - bz) * share);
        n.applyQuaternion(share < 1 ? part.copy(still).slerp(tilt, share) : tilt);
        normal.setXYZ(i, n.x, n.y, n.z);
      }
    });
    position.needsUpdate = normal.needsUpdate = true;
  }
  const lengths = (i, scale) => ({ scale, rest: arm.rests[i] * scale });
  const ratios = (a) => { const sound = player.voice(); return sound.strings.map((string, i) => bendOf(arm.spec, string, lengths(i, sound.scale), a)); };

  /* ----- つかむ ----- */
  const usable = () => { const sound = player.voice(); return sound && !sound.acoustic && find3d() ? arm : null; };
  function eye() { // 楽器の中の点 → 画面の px
    mesh.updateWorldMatrix(true, false);
    const box = canvas.getBoundingClientRect();
    return (p) => { p.applyMatrix4(mesh.matrixWorld).project(camera); return { x: box.left + (p.x + 1) / 2 * box.width, y: box.top + (1 - p.y) / 2 * box.height }; };
  }
  const fromLine = (e, a, b) => { const [dx, dy] = [b.x - a.x, b.y - a.y], t = Math.min(1, Math.max(0, ((e.clientX - a.x) * dx + (e.clientY - a.y) * dy) / (dx * dx + dy * dy || 1))); return { far: Math.hypot(e.clientX - a.x - dx * t, e.clientY - a.y - dy * t), t }; };
  /** 画面の点がアームの上なら、つかんだ所 */
  function find(e) {
    if (!active() || !usable() || mesh.worldToLocal(v.copy(camera.position)).z <= 0) return null;
    const deep = (p) => p.applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
    const show = eye(), line = arm.line.map((p) => (deep(carry(p.clone())) < -camera.near ? show(carry(p.clone())) : null)); // カメラの後ろの点は使わない
    let best = null;
    for (let i = 1; i < line.length; i++) {
      if (!line[i - 1] || !line[i]) continue;
      const { far, t } = fromLine(e, line[i - 1], line[i]);
      if (!best || far < best.far) best = { far, at: arm.line[i - 1].clone().lerp(arm.line[i], t) };
    }
    return best && best.far <= (e.pointerType === 'touch' ? 16 : 9) ? best : null;
  }
  const dot = (a, b) => a.x * b.x + a.y * b.y, size = (a) => Math.hypot(a.x, a.y);
  /** つかんだ所が、画面でどちらへ動くか。turn = 1rad 回したとき、press = 押す向き（1px 分） */
  function ways(at) {
    const show = eye(), from = show(carry(at.clone())), step = 0.02;
    const move = (by, a) => { const to = show(carry(at.clone(), turned + by, angle + a)); return { x: (to.x - from.x) / step, y: (to.y - from.y) / step }; };
    const root = show(carry(arm.pin.clone())), inward = { x: root.x - from.x, y: root.y - from.y }, long = size(inward) || 1, tip = carry(at.clone());
    const lean = arm.side ? 1 : Math.max(-1, Math.min(1, (tip.y - arm.hinge.y) / (at.distanceTo(arm.pin) || 1))); // 後ろへ回してあると、押したときに逆へ傾く
    // 横から見ているときは、アームが実際に動く向き。正面からは上下の動きが見えないので、アームの根元の側へなぞると引き上げたことにする。長さは見る角度で変えない
    let press = move(0, step), k = 1 / (size(press) || 1);
    if (!arm.side && size(press) <= long * 0.75) { press = inward; k = -(lean || 1) / long; }
    press = { x: press.x * k, y: press.y * k };
    return { turn: arm.side ? { x: 0, y: 0 } : move(step, 0), press };
  }
  /** つかんだ所が指に最も近づく、回す角度。今の角度の近くから探すので、半周より大きく回しても指に付いてくる */
  function follow(at, e) {
    const show = eye(), away = (by) => { const p = show(carry(at.clone(), by)); return Math.hypot(p.x - e.clientX, p.y - e.clientY); };
    let best = turned, least = away(turned);
    for (let i = -40; i <= 40; i++) { const by = within(turned + i * 0.02), far = away(by); if (far < least - 0.01) [best, least] = [by, far]; }
    return best;
  }
  /** なぞった長さ（px、正 = 押す）と傾きの換算。引き上げるほうは範囲が狭いので、同じ割合では短すぎる */
  const reach = () => { const { down, up } = arm.spec, long = LONG_PULL[arm.kind] ?? PULL; return { down: down / long, up: up / Math.max(PULL, long * up / down) }; };
  const leanOf = (px) => px * reach()[px < 0 ? 'up' : 'down'];
  const pxOf = (a) => a / reach()[a < 0 ? 'up' : 'down'];
  const share = (d, way) => dot(d, way) / (size(way) ** 2 || 1);
  stage.addEventListener('pointerdown', (e) => {
    if (hold) { e.stopImmediatePropagation(); return; }
    if (e.button || e.shiftKey || e.target.closest('button')) return;
    const found = find(e);
    if (!found) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    cancelAnimationFrame(frame); frame = 0;
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY, ...ways(found.at), mode: '', at: found.at, from: pxOf(angle) };
  }, true);
  stage.addEventListener('pointermove', (e) => {
    if (!hold) { if (e.pointerType === 'mouse' && !e.buttons) stage.classList.toggle('is-arm', Boolean(find(e))); return; }
    e.stopImmediatePropagation();
    if (e.pointerId !== hold.id || !usable()) return;
    const d = { x: e.clientX - hold.x, y: e.clientY - hold.y };
    if (!hold.mode) {
      if (size(d) < START) return;
      const along = (way) => Math.abs(dot(d, way)) / (size(way) || Infinity);
      hold.mode = size(hold.turn) > 30 && along(hold.turn) > along(hold.press) ? 'turn' : 'press';
    }
    if (hold.mode === 'turn') turned = follow(hold.at, e);
    else {
      angle = Math.min(arm.spec.down, Math.max(-arm.spec.up, leanOf(hold.from + share(d, hold.press))));
      player.bend(ratios(angle));
    }
    pose(); draw();
  }, true);
  /** 離すと、ばねで戻る。行き過ぎて何度か揺れるのも音に出る */
  function release(e) {
    if (!hold) return;
    e.stopImmediatePropagation();
    if (e.pointerId !== hold.id) return;
    hold = null;
    if (!angle || !usable()) return;
    const sound = player.voice(), from = angle, way = flutterOf(arm.spec, sound.strings, { scale: sound.scale, rests: arm.rests.map((r) => r * sound.scale) });
    const until = Math.min(1.5, Math.log(Math.abs(from) / 1e-4) / way.decay), limit = (a) => Math.min(arm.spec.down, Math.max(-arm.spec.up, a)), list = Array.from({ length: Math.max(2, Math.ceil(until * STEPS)) }, (_, i) => ratios(limit(settle(way, from, i / STEPS))));
    player.bend(sound.strings.map((_, i) => Float32Array.from([...list.map((row) => row[i]), 1])), until);
    const began = performance.now();
    const step = () => {
      const t = (performance.now() - began) / 1000;
      angle = t < until ? limit(settle(way, from, t)) : 0;
      pose(); draw();
      frame = angle ? requestAnimationFrame(step) : 0;
    };
    frame = requestAnimationFrame(step);
  }
  stage.addEventListener('pointerup', release, true);
  stage.addEventListener('pointercancel', release, true);
  return { sync: find3d };
}
