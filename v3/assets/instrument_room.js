/* =====================================================================
 *  assets/instrument_room.js — 演奏の画面（全画面）。ギターとアンプを置き、触れたほうに寄って操作の欄を出す
 * =====================================================================
 *  see = いま見ている所: home（全体）・guitar・amp・jacks（ジャックを選ぶ）・view（アンプだけを大きく見る）
 *  ギターの3Dは instrument_gallery.js の viewer、アンプの3Dは instrument_amp_front.js、線は instrument_cable.js、音と欄の中身は instrument_play.js。
 *  重ねる順は「アンプ → ギターと線 → ピック」。どれも、動いた時だけ描く。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { createPlayer, el } from './instrument_play.js';
import { createTurner } from './instrument_turn.js';
import { createArm } from './instrument_arm.js';
import { createStrings } from './instrument_strings.js';
import { createCable } from './instrument_cable.js';
import { pickArt } from './instrument_pick.js';
import { fretShares } from './instrument_neck.js';
import { SHAPE_NAMES, pickupChoices } from './face_instrument_meta.js';

const TIME = 420;       // 寄る・戻るの時間（ミリ秒）
const TAP = 8;          // これより動かなければ、押しただけ（px）
const FOLD = 60;        // これだけ下へ払うと、操作の欄を閉じる（px）
const PLUG_NEAR = 70;   // 離したプラグが刺さる近さ（px）
const LIVE = 1.8e6;     // 動いている間に描く画素の上限。止まったら細かく描き直す
const PICK_MM = 30;     // ピックの高さ（mm）
const ease = (t) => 1 - (1 - t) ** 3;
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const small = matchMedia('(max-width: 1023px)'); // 欄をタブで分ける画面（instrument_gallery.css と同じ）
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** root = 部屋の <dialog>、viewer = ギターの3D、voice・amps・photo = ファイルの URL */
export function createRoom({ root, viewer, voice, amps, pedals, photo, models, onClose }) {
  const stage = root.querySelector('[data-room-stage]'), backBtn = root.querySelector('[data-room-back]'), xrayBtn = root.querySelector('[data-room-xray]'), jackBtn = root.querySelector('[data-room-jack]'), viewBtn = root.querySelector('[data-room-view]');
  const holes = el('div', { class: 'room__holes' }), names = el('div', { class: 'room__names' }), pick = el('div', { class: 'room__pick' }), grip = el('button', { type: 'button', class: 'room__grip', 'aria-label': 'シールドのプラグ', hidden: true, tabindex: -1 });
  const cable = createCable({ moved: () => { if (!moving) redraw(false); } }), ampHost = el('div', { class: 'room__front' });
  viewer.add(cable.object);
  stage.append(ampHost, pick, holes, grip, names);

  const goBtns = [...root.querySelectorAll('[data-room-go]')], bar = root.querySelector('[data-room-bar]');
  let part = 'board'; // スマホで開いているギターの欄
  let chosen = null; // 開いた楽器（item はピックアップを替えた写し）
  let item = null, see = 'home', seeing = false, front = null, fronting = null, kind = '', body = null;
  let plugged = null, loose = null, hand = null, sung = 0; // 刺しているジャック、浮いているプラグの場所、弦の上の手の場所
  let [w, h] = [0, 0], from = null, now = null, began = 0, moving = 0, sharp = 0;
  const orbit = { yaw: 0, pitch: 0, zoom: 1 };
  const looks = { gloss: true, light: true };

  /* ----- 音とつながる所 ----- */
  const player = createPlayer({
    voice, amps, pedals,
    touchable: () => guitarSeen(), // ギターが見えていない間は、隠れている弦に触れない
    onFlow: (flow) => { if (viewer.flow(flow)) redraw(); },
    onTurn: () => { turner.sync(); redraw(); },
    onRing: (string, fret, sway, when, clock) => { strings.ring(string, fret, sway, when, clock); if (sway) strike(string, (when - clock()) * 1000); },
  });
  const turner = createTurner({ stage, canvas: viewer.canvas, camera: viewer.camera, object: viewer.shown, lefty: viewer.lefty, player, draw: () => redraw(), active: () => see === 'guitar' });
  const arm = createArm({ stage, canvas: viewer.canvas, camera: viewer.camera, object: viewer.shown, player, draw: () => redraw(), active: () => see === 'guitar' });
  const strings = createStrings({ stage, canvas: viewer.canvas, camera: viewer.camera, object: viewer.shown, player, draw: () => redraw(), onPoint: (point, down) => { hand = point && { ...point, down }; placePick(); }, beside: () => see === 'home', onGrab: (id) => { held.delete(id); tap = null; } });

  /* ----- 置き方 ----- */
  const wide = () => w > h;
  /** 操作の欄をよけた、3D に使える場所 */
  function free() {
    const panel = root.querySelector(`.room__panel[data-panel="${see}"]`), dock = root.querySelector('.room__dock'), base = stage.getBoundingClientRect();
    const box = panel?.offsetParent !== null && panel?.getBoundingClientRect(), low = dock?.offsetParent !== null && dock?.getBoundingClientRect().height ? dock.getBoundingClientRect().height + 20 : 0;
    if (!box || !box.width) return { x: 0, y: 0, w, h: h - low };
    // 指板の欄は画面いっぱいに広がる。場所が 0 だとカメラが無限に遠くなり、欄を替えてもギターが戻らないので、下限を付ける
    return wide() ? { x: 0, y: 0, w: box.left - base.left, h: h - low } : { x: 0, y: 0, w, h: Math.max(80, box.top - base.top) };
  }
  /** ギター全体を見せたまま欄を出す所（楽器・カスタム） */
  const carded = (at) => at === 'edit' || at === 'inst';
  const ampArea = (at = see) => {
    if (at === 'amp' || at === 'jacks' || at === 'pedal' || at === 'view') { const { x, y, w: fw, h: fh } = free(), top = 56; return { x: x + 8, y: y + top, w: fw - 16, h: Math.max(80, fh - top - (at === 'jacks' ? 72 : 8)) }; }
    return wide() ? { x: w * 0.05, y: 20, w: w * 0.4, h: h * 0.52 } : { x: 8, y: 60, w: w * 0.57 - 44, h: h * 0.23 }; // ネックの左
  };
  const dockHigh = () => root.querySelector('.room__dock')?.offsetHeight ?? 0;
  let lowAtHome = 0;
  /** 全体の画面のコードの列の高さ。ほかの画面では列の余白が変わるので、覚えた値を使う（使わないとシールドが張り直されて動く） */
  const homeDock = () => (see === 'home' ? (lowAtHome = dockHigh()) : lowAtHome || dockHigh());
  /** ギターのカメラの行き先。向きは、横長なら寝かせ、縦長なら立てる */
  function guitarShot(at = see) {
    const mesh = viewer.shown().children[0], { spots } = mesh.userData, { size } = viewer.shown().userData, half = Math.tan(THREE.MathUtils.degToRad(viewer.camera.fov / 2)), lying = wide();
    const shot = (area, along, across, y) => { const [aw, ah] = lying ? [along, across] : [across, along]; return { y, far: Math.max(aw / area.w, ah / area.h) * h / 2 / half + size.z / 2, x: area.x + area.w / 2, v: area.y + area.h / 2 }; };
    if (carded(at)) { const area = free(), top = 56; return { ...shot({ x: area.x + 8, y: area.y + top, w: area.w - 16, h: Math.max(80, area.h - top - 8) }, size.y, size.x, 0), yaw: 0, pitch: 0, zoom: 1 }; }
    if (at === 'guitar') { const area = free(); return { ...shot(area, 0.44, 0.38, viewer.shown().position.y + mesh.position.y + spots.bridge + 0.05), yaw: orbit.yaw, pitch: orbit.pitch, zoom: orbit.zoom }; }
    if (!lying) { // 弦を1本ずつ触れる太さで見せる。胴の下の端を、コードの列のすぐ上に置く。ネックの先は画面の外
      const across = Math.max(0.38, size.x * 1.08), low = homeDock(), px = Math.min(w / across, (h - low - 26) / (item.kind === 'ba' ? 0.72 : 0.66)); // 低い画面でも、上にアンプの場所を残す
      return { y: -size.y / 2, far: h / 2 / half / px + size.z / 2, x: w * 0.57, v: h - low - 26, yaw: 0, pitch: 0, zoom: 1 };
    }
    const base = kind ? (lying ? { x: w * 0.03, y: h * 0.38, w: w * 0.94, h: Math.min(h * 0.52, h * 0.62 - homeDock() - 14) } : { x: w * 0.04, y: h * 0.35, w: w * 0.92, h: h * 0.55 }) : { x: w * 0.04, y: 60, w: w * 0.92, h: h - 150 };
    return { ...shot(base, size.y, size.x, 0), yaw: 0, pitch: 0, zoom: 1 };
  }
  const mix = (a, b, t) => Object.fromEntries(Object.keys(b).map((k) => [k, a[k] + (b[k] - a[k]) * t]));
  function aim(camera) {
    const { y, far, x, v, yaw, pitch, zoom } = now, up = wide() ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), normal = new THREE.Vector3(0, 0, 1), side = new THREE.Vector3().crossVectors(up, normal);
    camera.aspect = w / h;
    camera.setViewOffset(w, h, w / 2 - x, h / 2 - v, w, h);
    camera.position.set(0, y, 0).addScaledVector(normal, Math.cos(yaw) * Math.cos(pitch) * far / zoom).addScaledVector(side, Math.sin(yaw) * Math.cos(pitch) * far / zoom).addScaledVector(up, Math.sin(pitch) * far / zoom);
    camera.up.copy(up);
    camera.lookAt(0, y, 0);
    camera.updateProjectionMatrix();
  }
  const guitarSeen = () => see === 'home' || see === 'guitar' || carded(see);
  const paint = (fine) => { const full = Math.min(window.devicePixelRatio || 1, 2); viewer.paint(w, h, fine ? full : Math.min(full, Math.max(1, Math.sqrt(LIVE / (w * h)))), looks, aim); };
  /** 描き直す。続けて動く間は粗く、止まったら細かく */
  function redraw(linked = true) {
    if (!root.open || !w || !now || !guitarSeen()) return;
    paint(false);
    clearTimeout(sharp);
    sharp = setTimeout(() => { if (root.open && guitarSeen() && !moving) paint(true); }, 160);
    if (linked) link();
    placePick();
  }
  function travel(time) {
    const t = Math.min(1, (time - began) / TIME);
    now = mix(from, guitarShot(), ease(t));
    moving = t < 1 ? requestAnimationFrame(travel) : 0;
    redraw();
    if (!moving && see === 'guitar') setTimeout(layNeck, 30); // 動き終わってから撮る
  }
  /** 見る所を替える。quick = 動かさない */
  function goTo(next, quick = false) {
    const was = see;
    if (next !== 'jacks' && (loose || !plugged) && kind && front) { loose = null; plugged ??= player.jacks()?.now ?? front.jacks()[0]; player.plug(plugged); fresh = false; }
    see = next;
    root.dataset.see = see; root.dataset.part = part;
    for (const b of goBtns) { const on = b.dataset.roomGo === see && (see !== 'guitar' || (small.matches ? b.dataset.roomPart === part : !b.dataset.roomPart)); b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); }
    jackBtn.hidden = see !== 'amp' || !kind || !front || front.jacks().length < 2;
    viewBtn.hidden = !['amp', 'view'].includes(see) || !kind || !front;
    viewBtn.classList.toggle('is-active', see === 'view'); viewBtn.setAttribute('aria-pressed', String(see === 'view'));
    xrayBtn.hidden = see !== 'guitar' || !viewer.wired(item);
    backBtn.setAttribute('aria-label', { home: '閉じる', view: '戻る' }[see] ?? '全体に戻る');
    backBtn.querySelector('.icon').textContent = see === 'home' ? 'close' : 'arrow_back';
    if (was !== see && see !== 'guitar') Object.assign(orbit, { yaw: 0, pitch: 0, zoom: 1 });
    if (was !== see) hand = null;
    const tabs = bar.querySelector('.tabs'), on = tabs.querySelector('.tab.is-active'); // 選んだタブは、端に隠れないように
    if (on) tabs.scrollLeft = clamp(tabs.scrollLeft, on.offsetLeft + on.offsetWidth - tabs.clientWidth, on.offsetLeft);
    const still = quick || calm.matches;
    cancelAnimationFrame(moving); moving = 0;
    if (still || !now) { now = guitarShot(); redraw(); if (see === 'guitar') setTimeout(layNeck, 30); } else { from = now; began = performance.now(); moving = requestAnimationFrame(travel); }
    placePedal();
    if (front && kind && see !== 'pedal') front.look({ home: 'home', guitar: 'home', edit: 'home', inst: 'home', amp: 'dials', jacks: 'jacks', view: 'whole' }[see], ampArea(), still ? 0 : TIME, link);
    drawHoles();
    link(); placePick();
    if (was !== see && see !== 'inst') root.querySelector(`.room__panel[data-panel="${see}"] .tabs .is-active`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  /* ----- エフェクター ----- */
  let pedalling = null, pedalFront = null, wanted = null;
  function placePedal() {
    if (!pedalFront || see !== 'pedal') return;
    const { x, y, w: aw, h: ah } = ampArea();
    Object.assign(pedalFront.node.style, { left: `${x}px`, top: `${y}px`, width: `${aw}px`, height: `${ah}px` });
  }
  /** state = 選んでいるエフェクター（無ければ null）。handlers = 踏んだとき・回したときに呼ぶ */
  async function showPedal(state, handlers) {
    wanted = state && { state, handlers };
    if (!state) { if (pedalFront) pedalFront.node.hidden = true; return; }
    pedalling ??= import('./instrument_pedal_front.js').then((m) => {
      pedalFront = m.createPedalFront({ stomp: () => wanted?.handlers.stomp(), turn: (name, value) => wanted?.handlers.turn(name, value) });
      stage.append(pedalFront.node);
      return pedalFront;
    }).catch((e) => { console.error(e); pedalling = null; return null; });
    const made = await pedalling;
    if (!made || !wanted) return;
    made.node.hidden = false;
    placePedal();
    made.show(wanted.state);
  }

  /* ----- シールド ----- */
  const local = ({ x, y, size }) => { const box = stage.getBoundingClientRect(); return { x: x - box.left, y: y - box.top, size }; };
  /**
   * 全体とギターの画面の線。ギターの3Dの中で、ジャックから胴の後ろへ回し、床を通って、奥に見えるアンプまで張る。
   * アンプは別の3Dなので、画面での場所と大きさから、ギターの3Dでの奥行きを逆算する。見る所を替えても張り方は変えない
   */
  function string3d() {
    const mesh = viewer.shown()?.children[0], jack = mesh?.userData.jack, spots = front.spotIn('home', ampArea('home'), plugged)?.map(local);
    if (!jack || !spots) { cable.hide(); return; }
    const lying = wide(), base = guitarShot('home'), half = Math.tan(THREE.MathUtils.degToRad(viewer.camera.fov / 2));
    cable.object.rotation.z = lying ? -Math.PI / 2 : 0; // 横長の画面では、ギターの右が画面の上
    cable.object.updateMatrixWorld();
    const turn = cable.object.quaternion.clone().invert(), eye = new THREE.Vector3(0, base.y, 0).applyQuaternion(turn);
    /** 画面の点を、カメラから far の所に置く */
    const put = (x, y, far) => { const mm = h / 2 / half / far; return new THREE.Vector3(eye.x + (x - base.x) / mm, eye.y - (y - base.v) / mm, base.far - far); };
    const deep = ({ size }) => h / 2 / half / size / 1000;
    mesh.updateWorldMatrix(true, false);
    const own = (p) => p.applyMatrix4(mesh.matrixWorld).applyQuaternion(turn);
    const at = own(new THREE.Vector3(...jack.at)), root2 = own(new THREE.Vector3(...jack.at).addScaledVector(new THREE.Vector3(...jack.way), cable.GRIP)), way = root2.clone().sub(at).normalize();
    // 胴の真ん中から見て外へ 11cm の所で、胴の後ろへ回す
    const out = new THREE.Vector2(jack.at[0], jack.at[1] - mesh.userData.spots.bridge).normalize().multiplyScalar(0.11), edge = own(new THREE.Vector3(jack.at[0] + out.x, jack.at[1] + out.y, 0));
    const far = deep(spots[0]), [hole, tail] = spots.map((v) => put(v.x, v.y, far)), foot = put(spots[0].x, floorAt(), far), [amp1, amp2] = [hole, tail.setZ(hole.z + cable.GRIP * 0.9)];
    const near = put(base.x, lying ? h * 0.93 : h - homeDock() - 4, base.far + 0.25), slope = (near.y - foot.y) / (near.z - foot.z), floor = (p) => foot.y + (Math.min(p.z, near.z) - foot.z) * slope; // 手前へ下がって見える床
    const back = -0.06, land = new THREE.Vector3(edge.x, 0, Math.min(near.z, -0.12)), path = [root2, root2.clone().addScaledVector(way, 0.03), edge, new THREE.Vector3(edge.x, edge.y - 0.12, back)];
    path.push(land.setY(Math.min(floor(land), edge.y - 0.2)));
    const long = land.z - foot.z, swing = clamp(long * 0.16, 0.12, 0.4), aside = lying ? 0.16 : -0.14, under = new THREE.Vector3(amp2.x + aside, 0, amp2.z + 0.22); // アンプの前へ斜めに垂れて、床に着く
    for (let i = 1; i < 16; i++) { const t = i / 16, p = land.clone().lerp(under, t); p.x += Math.sin(t * Math.PI * 2.1) * swing * Math.sin(t * Math.PI); path.push(p.setY(floor(p))); }
    path.push(under.setY(floor(under)), new THREE.Vector3(amp2.x + aside * 1.1, (amp2.y + under.y) / 2, amp2.z + 0.2), amp2);
    cable.lay({ ends: [{ at, way }, { at: amp1, way: amp2.clone().sub(amp1).normalize() }], path, pins: 3, floor, limit: (p, i) => { if (i < 40) p.z = Math.min(p.z, Math.max(back, -0.02 * i)); } });
    cable.trim(see === 'guitar' || carded(see) ? 0.42 : 1); // 寄ったときと編集の欄を開いたときはアンプを出さないので、そこへ上がる線も出さない
  }
  /** 全体の画面で、アンプが立っている床の高さ */
  const floorAt = () => { const area = ampArea('home'); return area.y + area.h - 4; };
  function link() {
    const on = Boolean(kind && front && (plugged || loose) && w);
    grip.hidden = !on || see !== 'jacks';
    if (!on || !guitarSeen()) cable.hide(); else if (plugged) string3d();
    // アンプだけを見ている間は、前に垂れる線も出さない
    const box = stage.getBoundingClientRect(), ends = front?.wire?.(on && !guitarSeen() && see !== 'view' ? plugged : null, on && loose && !guitarSeen() ? { x: loose.x + box.left, y: loose.y + box.top } : null)?.map(local);
    if (!on) return;
    if (!grip.hidden && ends) grip.style.translate = `${(ends[0].x + ends[1].x) / 2}px ${(ends[0].y + ends[1].y) / 2}px`;
    for (const hole of holes.children) { const spot = front.spot(hole.dataset.jack); if (spot) { const { x, y, size } = local(spot[0]); hole.style.translate = `${x}px ${y}px`; hole.style.setProperty('--hole', `${clamp(size * 17, 30, 72)}px`); } }
  }
  function drawHoles() {
    holes.replaceChildren(); names.replaceChildren();
    if (see !== 'jacks' || !front) return;
    const named = Object.fromEntries(player.jacks()?.list ?? []), button = (id, name, attrs, ...inner) => el('button', { type: 'button', class: name, 'data-jack': id, 'aria-pressed': String(id === plugged), on: { click: () => insert(id), pointerenter: () => mark(id), pointerleave: () => mark(null) }, ...attrs }, ...inner);
    holes.append(...front.jacks().map((id) => button(id, 'room__hole', { tabindex: -1, 'aria-hidden': 'true' })));
    names.append(...front.jacks().map((id) => button(id, 'room__name', {}, named[id] || id)));
  }
  /** プラグを浮かせて、ジャックを選んでもらう */
  function unplug() {
    loose = { x: 0, y: 0, size: 1 };
    goTo('jacks');
    const area = ampArea();
    const spots = front.jacks().map((id) => local(front.spotIn('jacks', area, id)[0])), x = area.x + area.w / 2, y = area.y + area.h * 0.8;
    const over = wide() && spots.some((at) => Math.abs(at.x - x) < 60 && y - at.y < area.h * 0.5); // 低い画面では先が差し込み口に届くので、横へよける
    loose = { x: over ? Math.max(...spots.map((at) => at.x)) + 110 : x, y, size: wide() ? 2 : 1.4 };
    link();
  }
  /** 刺す。手を離した所からジャックまで滑らせてから、音をつなぐ */
  function insert(id) {
    if (!loose && id === plugged) { goTo('amp'); return; }
    const start = loose ?? { ...local(front.spot(plugged)[0]) }, begin = performance.now();
    const done = () => { loose = null; plugged = id; player.plug(id); drawHoles(); link(); player.demo(); setTimeout(() => { if (root.open && see === 'jacks') goTo(fresh ? 'home' : 'amp'); fresh = false; }, 260); };
    if (calm.matches) { done(); return; }
    const slide = (time) => {
      if (!root.open) return;
      const t = Math.min(1, (time - begin) / 180), to = local(front.spot(id)[0]);
      loose = { x: start.x + (to.x - start.x) * ease(t), y: start.y + (to.y - start.y) * ease(t), size: start.size };
      link();
      if (t < 1) requestAnimationFrame(slide); else done();
    };
    requestAnimationFrame(slide);
  }
  let fresh = true; // 開いて最初の1回は、刺したら全体に戻る
  let drag = null;
  grip.addEventListener('pointerdown', (e) => { e.preventDefault(); grip.setPointerCapture(e.pointerId); const at = loose ?? local(front.spot(plugged)[0]); loose = { size: at.size, x: at.x, y: at.y }; const p = local({ x: e.clientX, y: e.clientY }); drag = { id: e.pointerId, dx: loose.x - p.x, dy: loose.y - p.y }; link(); });
  grip.addEventListener('pointermove', (e) => { if (drag?.id !== e.pointerId) return; const p = local({ x: e.clientX, y: e.clientY }); loose = { ...loose, x: p.x + drag.dx, y: p.y + drag.dy }; near(); link(); });
  /** プラグの先に近いジャック */
  const mark = (id) => { for (const node of [...holes.children, ...names.children]) node.classList.toggle('is-near', node.dataset.jack === id); };
  function near() {
    let best = null;
    for (const id of front.jacks()) { const { x, y } = local(front.spot(id)[0]), far = Math.hypot(x - loose.x, y - loose.y); if (far < PLUG_NEAR && (!best || far < best.far)) best = { id, far }; }
    mark(best?.id);
    return best?.id ?? null;
  }
  for (const type of ['pointerup', 'pointercancel']) grip.addEventListener(type, (e) => { if (drag?.id !== e.pointerId) return; drag = null; const id = near(); if (id) insert(id); });

  /* ----- アンプ ----- */
  /** 選んだアンプに合わせる。初めてのアンプは、ジャックが2つ以上なら先に選んでもらう */
  async function showAmp(next, values, turn) {
    if (!next) { kind = ''; plugged = loose = null; ampHost.hidden = true; link(); if (root.open && w) goTo(see === 'jacks' || see === 'view' ? 'amp' : see, true); return []; }
    fronting ??= import('./instrument_amp_front.js').then((m) => m.createAmpFront({ makeCable: createCable, label: (k, id) => player.dialOf(k, id), turn: (id, value) => front.onTurn(id, value) })).catch((e) => { console.error(e); return false; });
    const made = await fronting;
    if (!made || !root.open || player.jacks()?.kind !== next) return [];
    if (front !== made) { front = made; ampHost.append(front.node); }
    front.onTurn = turn;
    ampHost.hidden = false;
    const fresh2 = kind !== next;
    kind = next;
    if (fresh2) plugged = loose = null; // 前のアンプのジャックを引きずらない
    const solids = front.show(next, values, values.mode, false);
    if (fresh2) {
      const { decided, now: jack } = player.jacks(), ids = front.jacks();
      plugged = ids.includes(jack) ? jack : ids[0];
      goTo(see, true);
      if (!decided && ids.length > 1 && see !== 'inst') { plugged = null; unplug(); } // 機種を選んでいる間は、画面を移さない
    } else if (see === 'amp') goTo('amp', true); // チャンネルが替わると、寄るつまみも替わる
    return wide() || solids.length <= 4 ? solids : []; // 縦の画面でつまみが多いと指より小さくなるので、スライダーも出す
  }
  const hooks = {
    pick: (tool, mm) => { pick.replaceChildren(pickArt(tool, mm)); pick.classList.toggle('is-finger', tool === 'finger'); },
    pedal: showPedal, custom: () => (chosen.custom ??= {}), instrument: instrumentPanel, amp: showAmp, set: (values) => front?.set(values), photo, chosen: () => {}, neck: (board, count, last) => { const shares = fretShares(last); board.style.gridTemplateRows = `repeat(${count}, auto)`; rows = count; frets = last; board.style.gridTemplateColumns = shares.map((v) => `${(v * 100).toFixed(3)}fr`).join(' '); board.style.setProperty('--long', shares.reduce((sum, v) => sum + v, 0).toFixed(4)); boarding = board; },
  };

  /* ----- 楽器の欄 ----- */
  /** 機種・ピックアップ・切り替え。selector = 音の側で作るピックアップの切り替え */
  function instrumentPanel(selector) {
    const group = (title, inner) => el('section', { class: 'isim-group room__group' }, el('h2', { class: 'isim-group__title', text: title }), inner);
    const shelf = el('div', { class: 'room__shelf', role: 'group', 'aria-label': '機種' }, ...models().map(({ item: model, name, src }) => el('button', {
      type: 'button', class: 'room__amp', 'aria-pressed': String(model === chosen), on: { click: () => { if (model !== chosen || item !== chosen) { chosen = model; show(model); } } },
    }, src && el('img', { src, alt: '' }), el('span', { text: name }))));
    const parts = window.FaceParts.normalize(item.parts);
    const pickups = pickupChoices(parts, item.kind, window.FaceParts).map(([key, label, names]) => group(`${label}ピックアップ`, el('div', { class: 'room__choices' }, ...names.map((name, i) => name && el('button', {
      type: 'button', class: 'isim-variant', 'aria-pressed': String(i === (names[1] ? parts[key] : parts[key] || 0)), text: name,
      on: { click: () => { if (parts[key] !== i) show({ ...item, parts: { ...item.parts, [key]: i } }); } },
    })).filter(Boolean))));
    return [group('機種', shelf), ...pickups, selector && group('ピックアップの切り替え', selector)].filter(Boolean);
  }
  const fill = () => {
    body = player.panels(hooks);
    root.querySelector('[data-room-body]').replaceChildren(body);
    root.querySelector('.room__whole').textContent = item.kind === 'ba' ? 'ベース' : 'ギター';
    for (const b of goBtns) b.hidden = !body.querySelector(b.dataset.roomPart ? `[data-part="${b.dataset.roomPart}"]` : `[data-panel="${b.dataset.roomGo}"]`);
    if (!body.querySelector(`[data-part="${part}"]`)) part = 'board';
  };
  /** 欄を開いたまま、楽器を替える */
  function show(next) {
    const panel = () => root.querySelector('.room__panel[data-panel="inst"]'), top = panel()?.scrollTop ?? 0, left = panel()?.querySelector('.room__shelf').scrollLeft ?? 0;
    item = next; seeing = false;
    xrayBtn.classList.remove('is-active'); xrayBtn.setAttribute('aria-pressed', 'false');
    root.setAttribute('aria-label', chosen.name || SHAPE_NAMES[item.kind]?.[window.FaceParts.normalize(item.parts)[`${item.kind}Shape`]] || '演奏する');
    boarding?.classList.remove('is-photo'); boarding?.querySelector('canvas')?.remove(); necked = null;
    player.stop();
    viewer.show(item, false);
    player.set(window.FaceParts.normalize(item.parts), item.kind);
    fill();
    turner.sync(); arm.sync();
    goTo(see, true);
    if (panel()) { panel().scrollTop = top; panel().querySelector('.room__shelf').scrollLeft = left; }
    viewer.load(item).then(redraw);
  }

  /* ----- 押す指板 ----- */
  let boarding = null, necked = null, rows = 6, frets = 12; // 画像を敷く指板と、撮り終えた楽器
  /** 選んだ楽器の指板を撮って敷く。組み立て直すので、開いた直後ではなく、指板を見せるときに1度だけ */
  function layNeck() {
    if (!boarding?.offsetWidth || necked === item || !root.open) return; // ピックの欄などで隠れている間は撮らない
    necked = item;
    boarding.querySelector('canvas')?.remove();
    const image = viewer.neck(item, boarding.firstElementChild.offsetHeight / boarding.offsetWidth, frets);
    paint(true);
    if (!image) return;
    image.className = 'isim-board__photo';
    image.style.gridArea = `1 / 1 / ${rows + 1} / -1`;
    boarding.prepend(image);
    boarding.classList.add('is-photo');
  }

  /* ----- ピック ----- */
  /** 弦の上の手に合わせる。触れていない間は、弾く位置で待つ */
  function placePick() {
    const on = guitarSeen() && player.strings() && !moving, count = viewer.shown()?.children[0].userData.strings?.length;
    const rest = on && count && !hand && performance.now() > sung ? strings.spot(count >> 1, player.spotNow()) : null, at = hand ?? rest;
    pick.hidden = !on || !count;
    if (at) putPick(at, Boolean(hand));
  }
  function putPick({ x, y }, raw) {
    const box = stage.getBoundingClientRect(), size = clamp(h / 2 / Math.tan(THREE.MathUtils.degToRad(viewer.camera.fov / 2)) / (now.far / now.zoom) / 1000 * PICK_MM, 34, 84);
    pick.style.setProperty('--pick', `${size}px`);
    pick.classList.toggle('is-held', raw);
    pick.style.translate = `${x - box.left}px ${y - box.top}px`;
  }
  /** 自動で弾くとき（コードのボタンなど）も、弦の上をピックが通る */
  function strike(string, wait) {
    if (hand) return;
    sung = performance.now() + wait + 260;
    setTimeout(() => { const at = root.open && !hand && guitarSeen() && strings.spot(string, player.spotNow()); if (at) putPick(at, false); }, Math.max(0, wait));
    setTimeout(placePick, wait + 280);
  }

  /* ----- 触る ----- */
  // 弦・つまみ・アームは、先に instrument_strings.js・instrument_turn.js・instrument_arm.js が受け取る
  const held = new Map();
  let tap = null, apart = 0;
  const onGuitar = (x, y) => {
    const mesh = viewer.shown()?.children[0], box = stage.getBoundingClientRect();
    if (!mesh) return false;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x - box.left) / box.width * 2 - 1, 1 - (y - box.top) / box.height * 2), viewer.camera);
    return ray.intersectObject(mesh, false).length > 0;
  };
  stage.addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('button') || e.target.closest('.room__front, .room__pedal')) return;
    held.set(e.pointerId, [e.clientX, e.clientY]); apart = 0;
    tap = held.size === 1 ? { x: e.clientX, y: e.clientY } : null;
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    const was = held.get(e.pointerId);
    if (!was) return;
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP) tap = null;
    held.set(e.pointerId, [e.clientX, e.clientY]);
    if (see !== 'guitar') return;
    if (held.size > 1) { const [a, b] = [...held.values()], long = Math.hypot(a[0] - b[0], a[1] - b[1]); if (apart) orbit.zoom = clamp(orbit.zoom * long / apart, 0.6, 4); apart = long; }
    else if (!tap) { orbit.yaw = clamp(orbit.yaw - (e.clientX - was[0]) * 0.008, -3.2, 3.2); orbit.pitch = clamp(orbit.pitch + (e.clientY - was[1]) * 0.008, -1.2, 1.2); }
    if (!moving) { now = guitarShot(); redraw(); }
  });
  const lift = (e) => {
    if (!held.delete(e.pointerId)) return;
    apart = 0;
    if (tap && e.type === 'pointerup' && see === 'guitar' && !onGuitar(tap.x, tap.y)) goTo('home');
    else if (tap && e.type === 'pointerup' && see === 'home') { if (onGuitar(tap.x, tap.y)) goTo('guitar'); else if (kind && front?.covers(tap.x, tap.y)) goTo('amp'); }
    tap = null;
  };
  stage.addEventListener('pointerup', lift);
  stage.addEventListener('pointercancel', lift);
  stage.addEventListener('wheel', (e) => { if (see !== 'guitar') return; e.preventDefault(); orbit.zoom = clamp(orbit.zoom * (e.deltaY > 0 ? 0.9 : 1.12), 0.6, 4); now = guitarShot(); redraw(); }, { passive: false });
  for (const b of goBtns) b.addEventListener('click', () => {
    if (b.classList.contains('is-active')) return;
    part = b.dataset.roomPart ?? part;
    goTo(b.dataset.roomGo);
    root.querySelector(`.room__panel[data-panel="${see}"] [data-part="${part}"] .tabs .is-active`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  });
  bar.querySelector('.tabs').addEventListener('wheel', (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; e.preventDefault(); e.currentTarget.scrollLeft += e.deltaY; }, { passive: false }); // マウスでも横に送れる
  /* 操作の欄の上の端を、下へ払うと閉じる */
  let pull = null;
  const slip = (y) => root.style.setProperty('--slip', `${y}px`);
  bar.addEventListener('pointerdown', (e) => { if (!wide() && !e.button) pull = { id: e.pointerId, y: e.clientY, by: 0 }; });
  bar.addEventListener('pointermove', (e) => {
    if (pull?.id !== e.pointerId) return;
    pull.by = Math.max(0, e.clientY - pull.y);
    if (pull.by > TAP && !bar.hasPointerCapture(e.pointerId)) bar.setPointerCapture(e.pointerId); // 払い始めたら、下のボタンは押さない
    slip(pull.by > TAP ? pull.by : 0);
  });
  for (const type of ['pointerup', 'pointercancel']) bar.addEventListener(type, (e) => { if (pull?.id !== e.pointerId) return; const { by } = pull; pull = null; slip(0); if (type === 'pointerup' && by > FOLD) goTo('home'); });
  jackBtn.addEventListener('click', () => goTo('jacks'));
  viewBtn.addEventListener('click', () => goTo(see === 'view' ? 'amp' : 'view'));

  /* ----- 開く・閉じる ----- */
  /** 1つ戻る。まだ刺していなければ、はじめのジャックに刺す */
  function back() {
    if (see === 'home') { root.close(); return; }
    goTo(see === 'view' || (see === 'jacks' && !fresh) ? 'amp' : 'home');
  }
  backBtn.addEventListener('click', back);
  root.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || see === 'home') return; e.preventDefault(); back(); }); // cancel は、続けて押すと止められない
  root.addEventListener('cancel', (e) => { if (see === 'home') return; e.preventDefault(); back(); });
  xrayBtn.addEventListener('click', () => { seeing = !seeing; xrayBtn.classList.toggle('is-active', seeing); xrayBtn.setAttribute('aria-pressed', String(seeing)); viewer.show(item, seeing); turner.sync(); arm.sync(); redraw(); });
  root.addEventListener('close', () => {
    cancelAnimationFrame(moving); moving = 0; clearTimeout(sharp);
    player.set(null, '');
    cable.hide(); front?.wire(null, null);
    held.clear(); kind = ''; now = null; drag = loose = plugged = hand = null;
    body?.remove(); body = null;
    viewer.camera.clearViewOffset(); viewer.camera.up.set(0, 1, 0);
    viewer.hide();
    boarding?.classList.remove('is-photo'); boarding?.querySelector('canvas')?.remove(); boarding = necked = null;
    onClose?.(chosen);
  });
  new ResizeObserver(() => { if (!root.open) return; [w, h] = [stage.clientWidth, stage.clientHeight]; if (w && h && viewer.shown()) { if (loose && !drag) unplug(); else goTo(see, true); } }).observe(stage);

  return {
    isOpen: () => root.open,
    open(next, parts) {
      item = chosen = next; see = 'home'; fresh = true; seeing = false;
      xrayBtn.classList.remove('is-active'); xrayBtn.setAttribute('aria-pressed', 'false');
      viewer.show(item, false);
      root.showModal();
      [w, h] = [stage.clientWidth, stage.clientHeight];
      ampHost.after(viewer.canvas);
      ampHost.hidden = true;
      player.set(parts, item.kind);
      fill();
      turner.sync();
      arm.sync();
      goTo('home', true);
      viewer.load(item).then(redraw);
    },
  };
}
