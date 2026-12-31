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
const EXTRA = ['reverb', 'speed', 'depth']; // 寄せるときに数えないつまみ。入れると、よく使うつまみが小さくなる。スライダーも残す
const EDGE = 0.026; // 寄せたとき、端のつまみの外に残す幅（m）
const FOV = 24;
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

/**
 * label(アンプ, id) = つまみの名前（無ければ回せない）、turn(名前, 値) = 回したとき。WebGL が使えなければ例外
 *  node  画面に置く要素
 *  show(kind, values, mode, whole)  アンプと値を合わせる。whole = 全体を見る（false はつまみに寄せる）。3Dで回せるつまみの名前を返す
 *  set(values)  値だけを合わせる
 *  見せ方を画面が決めるとき（演奏の画面）は、show の後に look(名前, 場所) を呼ぶ。look・spot・covers・wire の説明は下
 *  makeCable = instrument_cable.js の createCable（シールドを出す画面だけ渡す）
 */
export function createAmpFront({ label: nameOf, turn, makeCable = null }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const canvas = renderer.domElement, node = document.createElement('div'), label = document.createElement('div');
  node.className = 'isim-front'; label.className = 'isim-turn'; label.hidden = true;
  canvas.setAttribute('role', 'img');
  node.append(canvas, label);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 2, 0.01, 60), real = createReal(renderer, { front: { value: null }, back: { value: null } });
  scene.environment = real.environment; scene.environmentIntensity = 0.75;
  for (const lamp of real.lights) { lamp.intensity = 1.35; scene.add(lamp, lamp.target); }

  const cable = makeCable?.({ moved: () => { if (!turning) paint(); } });
  if (cable) scene.add(cable.object);

  let shot = null, goal = null, began = 0, turning = 0; // 演奏の画面での、今のカメラと行き先
  let amp = null, kind = '', mode = null, whole = false, values = {}, hold = null, apart = 0, [w, h] = [0, 0];
  const view = { yaw: 0, pitch: 0, zoom: 1, x: 0, y: 0 }, held = new Map();
  const right = new THREE.Vector3(), at = new THREE.Vector3(), way = new THREE.Vector3();
  const usable = () => [...Object.entries(amp.knobs), ...Object.entries(amp.sliders).map(([id, slider]) => [id, { ...slider, axis: amp.panel.normal, slides: true }]), ...Object.entries(amp.toggles)].filter(([id, knob]) => knob && nameOf(kind, id));
  /** つまみの真ん中。スライダーは、今の値の高さ */
  const middle = (id, knob, out) => { out.copy(knob.at).addScaledVector(knob.axis, 0.008); return knob.slides ? out.addScaledVector(knob.up, knob.reach * (2 * (values[id] ?? 0.5) - 1)) : out; };

  /** 演奏の画面で、アンプだけを見ているか。つまみは回さず、カメラだけを動かす */
  const gazing = () => goal?.name === 'whole';

  /** 今の見方の { 真ん中, 手前, 上, 幅, 高さ, 奥行き } */
  function frame() {
    if (whole) return { center: new THREE.Vector3(0, amp.size.y / 2, 0), normal: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0), width: amp.size.x * 1.12, height: amp.size.y * 1.2, deep: Math.hypot(amp.size.x, amp.size.z) / 2 };
    const { center, normal, up, height } = amp.panel;
    right.crossVectors(up, normal);
    const spots = usable().filter(([id]) => !EXTRA.includes(id)).map(([, knob]) => way.copy(knob.at).sub(center).dot(right)), [from, to] = [Math.min(...spots), Math.max(...spots)];
    return { center: center.clone().addScaledVector(right, (from + to) / 2), normal, up, width: to - from + EDGE * 2, height: height * 1.1, deep: 0 };
  }
  /**
   * 演奏の画面のカメラ。home = 斜めから全体、whole = 正面から全体で、指で回せる、dials = 使うチャンネルのつまみ、jacks = 差し込み口。area = 収める場所 { x, y, w, h }（canvas の中の px）
   * 返す物は { 真ん中, 向き, 距離, 画面の中の場所 }。途中の形も同じ項目を混ぜて作る
   */
  function aim({ name, area }) {
    let center, normal, up, width, height, deep = 0, yaw = view.yaw, pitch = view.pitch;
    if (name === 'home') {
      [center, normal, up] = [new THREE.Vector3(0, amp.size.y / 2, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)];
      [width, height, deep] = [amp.size.x * 1.15, amp.size.y * 1.12, amp.size.z / 2]; [yaw, pitch] = [-0.3, amp.panel.normal.y > 0.9 ? 0.42 : 0.14];
    } else if (name === 'whole') {
      [center, normal, up] = [new THREE.Vector3(0, amp.size.y / 2, amp.size.z / 2), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)];
      [width, height, deep] = [amp.size.x * 1.06, amp.size.y * 1.12, Math.hypot(amp.size.x, amp.size.z) / 2]; // deep は、どこまで寄っても箱の中に入らない距離
    } else if (name === 'jacks') {
      const list = Object.values(amp.jacks), box = new THREE.Box3().setFromPoints(list.map(({ at: spot }) => spot)), size = box.getSize(new THREE.Vector3());
      ({ normal, up } = amp.panel); center = box.getCenter(new THREE.Vector3());
      right.crossVectors(up, normal);
      width = Math.abs(size.dot(right)) + 0.11; height = Math.abs(size.dot(up)) + 0.09; [yaw, pitch] = [0, normal.y > 0.9 ? -0.2 : 0.12];
    } else ({ center, normal, up, width, height } = frame());
    const half = Math.tan(FOV / 2 * Math.PI / 180), flat = Math.max(height / area.h, width / area.w) * h / 2 / half, far = name === 'whole' ? flat / view.zoom + deep : (flat + deep) / (name === 'dials' ? view.zoom : 1), side = new THREE.Vector3().crossVectors(up, normal);
    const out = new THREE.Vector3().addScaledVector(normal, Math.cos(yaw) * Math.cos(pitch)).addScaledVector(side, Math.sin(yaw) * Math.cos(pitch)).addScaledVector(up, Math.sin(pitch));
    const spin = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(out, new THREE.Vector3(), up));
    return { center: center.clone(), spin, far, x: area.x + area.w / 2 + (name === 'whole' ? view.x : 0), y: area.y + area.h / 2 + (name === 'whole' ? view.y : 0) };
  }
  /** 行き先へ動かして描く。t = 進み具合 0〜1 */
  function film(t) {
    const to = aim(goal), from = goal.from;
    shot = t >= 1 || !from ? to : { center: from.center.clone().lerp(to.center, t), spin: from.spin.clone().slerp(to.spin, t), far: from.far + (to.far - from.far) * t, x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    camera.position.set(0, 0, 1).applyQuaternion(shot.spin).multiplyScalar(shot.far).add(shot.center);
    camera.quaternion.copy(shot.spin);
    depth();
    camera.setViewOffset(w, h, w / 2 - shot.x, h / 2 - shot.y, w, h); camera.updateMatrixWorld(); // 描く前に、画面の場所を立体の場所へ直すのに使う
    camera.updateMatrixWorld();
    paint();
    goal.moved?.();
  }
  /** 描く奥行きを、アンプの前後だけに絞る。広いままだと、スマホで印字の板と下の黒い板の前後が決まらず、縞になる。シールドは手前の床へ 2m ほど伸びる */
  function depth() {
    const far = camera.position.distanceTo(way.set(0, amp.size.y / 2, amp.size.z / 2)), reach = amp.size.length() / 2;
    camera.near = Math.max(0.01, far - reach - (gazing() || !cable ? 0.1 : 2)); camera.far = far + reach + 2;
  }
  const paint = () => renderer.render(scene, camera);
  const ease = (t) => 1 - (1 - t) ** 3;
  function travel(now) {
    const t = Math.min(1, (now - began) / goal.time);
    turning = t < 1 ? requestAnimationFrame(travel) : 0;
    film(ease(t));
  }
  /** モデルの中の点の、画面での場所と、1mm の長さ（px） */
  function onScreen(point) {
    const box = canvas.getBoundingClientRect(), v = point.clone().applyMatrix4(camera.matrixWorldInverse), size = h / 2 / Math.tan(FOV / 2 * Math.PI / 180) / -v.z / 1000;
    v.applyMatrix4(camera.projectionMatrix);
    return { x: box.left + (v.x + 1) / 2 * box.width, y: box.top + (1 - v.y) / 2 * box.height, size };
  }
  function draw() {
    const [cw, ch] = [canvas.clientWidth, canvas.clientHeight];
    if (!cw || !ch || !amp) return;
    if (cw !== w || ch !== h) { [w, h] = [cw, ch]; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(cw, ch, false); camera.aspect = cw / ch; camera.updateProjectionMatrix(); }
    if (goal) { if (!turning) film(1); return; }
    const { center, normal, up, width, height, deep } = frame(), half = Math.tan(FOV / 2 * Math.PI / 180);
    const far = (Math.max(height, width / camera.aspect) / 2 / half + deep) / view.zoom, flat = Math.cos(view.pitch);
    right.crossVectors(up, normal);
    camera.position.copy(center).addScaledVector(normal, Math.cos(view.yaw) * flat * far).addScaledVector(right, Math.sin(view.yaw) * flat * far).addScaledVector(up, Math.sin(view.pitch) * far);
    camera.up.copy(up);
    camera.lookAt(center);
    depth(); camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
  }
  function rest() { Object.assign(view, { x: 0, y: 0 }, gazing() ? { yaw: -0.3, pitch: amp.panel.normal.y > 0.9 ? 0.35 : 0.14, zoom: 1 } : whole ? { yaw: -0.45, pitch: 0.16, zoom: 1 } : { yaw: 0, pitch: amp.panel.normal.y > 0.9 ? -0.3 : 0.2, zoom: 1 }); }

  /** 画面の点に最も近いつまみ。裏を向いているときと、小さすぎるときは無し */
  function find(e) {
    if (!amp || gazing()) return null;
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
  /** アンプだけを見ているときの拡大。画面の (x, y) を動かさずに by 倍し、(dx, dy) ずらす。アンプが画面から出ない所まで */
  function reach(by, x, y, dx = 0, dy = 0) {
    const { area } = goal, box = canvas.getBoundingClientRect(), was = view.zoom, [px, py] = [x - box.left - area.x - area.w / 2, y - box.top - area.y - area.h / 2];
    view.zoom = clamp(was * by, 0.6, 5);
    const k = view.zoom / was, room = Math.max(0, view.zoom - 1) / 2;
    view.x = clamp(px - (px - view.x) * k + dx, -area.w * room, area.w * room);
    view.y = clamp(py - (py - view.y) * k + dy, -area.h * room, area.h * room);
    draw();
  }

  // つまみの上から始めたときだけ、ページを動かさない
  canvas.addEventListener('touchstart', (e) => { if (e.touches.length > 1 || find({ clientX: e.touches[0].clientX, clientY: e.touches[0].clientY, pointerType: 'touch' })) e.preventDefault(); }, { passive: false });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button || hold) return;
    canvas.setPointerCapture(e.pointerId);
    const found = !held.size && find(e);
    if (found?.knob.toggle) { // スイッチは押すたびに入と切が替わる
      const value = values[found.name] ? 0 : 1;
      values = { ...values, [found.name]: value };
      found.knob.turn(value); draw(); turn(found.name, value);
      return;
    }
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
      if (apart && gazing()) reach(now / apart, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (e.clientX - was[0]) / 2, (e.clientY - was[1]) / 2);
      else if (apart) zoom(now / apart);
      apart = now;
      return;
    }
    const round = whole || gazing(), most = round ? Infinity : 1;
    view.yaw = clamp(view.yaw - (e.clientX - was[0]) * 0.008, -most, most);
    view.pitch = clamp(view.pitch + (e.clientY - was[1]) * 0.008, round ? -0.2 : -1, round ? 1.4 : 1);
    draw();
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => { held.delete(e.pointerId); apart = 0; if (hold?.id === e.pointerId) { hold = null; label.hidden = true; } });
  canvas.addEventListener('wheel', (e) => { if (gazing()) { e.preventDefault(); reach(Math.exp(-e.deltaY * (e.ctrlKey ? 0.005 : 0.0015)), e.clientX, e.clientY); } else if (e.ctrlKey) { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.005)); } }, { passive: false });
  new ResizeObserver(draw).observe(canvas);

  const set = (next) => { values = { ...next }; for (const [id, knob] of usable()) knob.turn(values[id]); draw(); };
  return {
    node, set,
    /** 演奏の画面で、見る所を替える。time = 動く時間（ミリ秒。0 ならすぐ）、moved = 描くたびに呼ぶ */
    look(name, area, time, moved) {
      const fresh = goal?.name !== name;
      goal = { name, area, time, moved, from: time ? shot : null };
      if (fresh) { rest(); if (name === 'dials') view.zoom = 1; }
      cancelAnimationFrame(turning); turning = 0;
      if (!w) draw(); // 大きさがまだ決まっていない
      if (!w || !amp) return;
      if (time && goal.from) { began = performance.now(); turning = requestAnimationFrame(travel); } else film(1);
    },
    /** 差し込み口の画面での場所。[穴, プラグの根元] */
    spot(id) { const jack = amp?.jacks[id]; return jack ? [onScreen(jack.at), onScreen(jack.at.clone().addScaledVector(jack.axis, 0.06))] : null; },
    /** 見る所を name にしたときの、差し込み口の場所。動いている途中でも行き先で答える */
    spotIn(name, area, id) {
      if (!amp || !w) return null;
      const now = [camera.position.clone(), camera.quaternion.clone(), camera.view && { ...camera.view }], to = aim({ name, area });
      camera.position.set(0, 0, 1).applyQuaternion(to.spin).multiplyScalar(to.far).add(to.center); camera.quaternion.copy(to.spin);
      camera.setViewOffset(w, h, w / 2 - to.x, h / 2 - to.y, w, h); camera.updateMatrixWorld();
      const spots = this.spot(id);
      camera.position.copy(now[0]); camera.quaternion.copy(now[1]);
      if (now[2]?.enabled) camera.setViewOffset(w, h, now[2].offsetX, now[2].offsetY, w, h); else camera.clearViewOffset();
      camera.updateMatrixWorld();
      return spots;
    },
    /**
     * アンプの画面のシールド。id = 刺しているジャック、loose = 手に持っているプラグの画面の場所 { x, y }。どちらも null なら隠す
     * プラグの [穴の側, 線の根元] の画面での場所を返す
     */
    wire(id, loose) {
      const jack = amp?.jacks[id] ?? Object.values(amp?.jacks ?? {})[0];
      if (!cable || !jack || !w || (!id && !loose)) { if (cable?.object.visible) { cable.hide(); if (!turning) paint(); } return null; }
      let spot = jack.at, back = jack.axis;
      if (loose) { // 差し込み口の面から少し浮いた面の上で動かす。下の箱がヘッドより出ているアンプでは、プラグの先が箱に埋まらない所まで浮かせる
        back = jack.axis.clone().multiplyScalar(0.55).addScaledVector(jack.up, -0.83).normalize(); // 斜めに持つ。先が見えて、どこへ刺すか分かる
        const float = jack.axis.z > 0.5 ? Math.max(0.03, (amp.size.z + 0.012 - jack.at.z + back.z * 0.033) / jack.axis.z) : 0.03;
        const box = canvas.getBoundingClientRect(), ray = new THREE.Raycaster(), plane = new THREE.Plane().setFromNormalAndCoplanarPoint(jack.axis, jack.at.clone().addScaledVector(jack.axis, float));
        ray.setFromCamera(new THREE.Vector2((loose.x - box.left) / box.width * 2 - 1, 1 - (loose.y - box.top) / box.height * 2), camera);
        spot = ray.ray.intersectPlane(plane, new THREE.Vector3()) ?? jack.at;
      }
      const root = spot.clone().addScaledVector(back, cable.GRIP), lead = root.clone().addScaledVector(back, 0.03), side = lead.x + 0.12;
      const behind = jack.up.z > 0.5, sign = behind ? -1 : 1, front = behind ? Math.min(0, lead.z) - 0.05 : Math.max(amp.size.z, lead.z) + 0.05; // 天板にあって後ろから読むパネルでは、後ろへ垂らす。前へ垂らすと、差し込み口が隠れる
      const box = new THREE.Box3(new THREE.Vector3(-amp.size.x / 2 - 0.006, 0, 0), new THREE.Vector3(amp.size.x / 2 + 0.006, amp.size.y + 0.006, amp.size.z + 0.006));
      const path = [root, lead, new THREE.Vector3(lead.x, lead.y, front), new THREE.Vector3(lead.x, 0.005, front + 0.02 * sign), new THREE.Vector3(side, 0.005, front + 0.35 * sign), new THREE.Vector3(side - 0.25, 0.005, front + 0.8 * sign), new THREE.Vector3(side + 0.3, 0.005, front + 1.5 * sign)];
      cable.lay({ ends: [{ at: spot, way: back, loose: Boolean(loose) }, null], path, floor: () => 0, box, behind });
      if (!turning) paint();
      return [onScreen(spot), onScreen(root)];
    },
    jacks: () => Object.keys(amp?.jacks ?? {}),
    /** 画面の点がアンプの上か */
    covers(x, y) {
      if (!amp || !w) return false;
      const spots = [-1, 1].flatMap((sx) => [0, 1].flatMap((sy) => [0, 1].map((sz) => onScreen(new THREE.Vector3(sx * amp.size.x / 2, sy * amp.size.y, sz * amp.size.z)))));
      return x > Math.min(...spots.map((v) => v.x)) && x < Math.max(...spots.map((v) => v.x)) && y > Math.min(...spots.map((v) => v.y)) && y < Math.max(...spots.map((v) => v.y));
    },
    show(nextKind, nextValues, nextMode, nextWhole) {
      const fresh = kind !== nextKind || whole !== nextWhole;
      if (kind !== nextKind) {
        if (amp) { scene.remove(amp.object); amp.dispose(); }
        amp = createAmpPanel(nextKind); kind = nextKind; mode = null; scene.add(amp.object);
      }
      if (mode !== nextMode && nextMode) amp.setMode(mode = nextMode);
      amp.setJack(nextValues.jack);
      whole = nextWhole;
      node.classList.toggle('is-whole', whole);
      if (fresh) rest();
      set(nextValues);
      return usable().filter(([id, knob]) => !knob.toggle && !EXTRA.includes(id)).map(([id]) => id);
    },
  };
}
