/*
 * =====================================================================
 *  assets/face.js — アビーコレクション（face.php）の画面
 * =====================================================================
 *  部屋・作った顔・作成画面の切り替えと、api_face.php とのやり取り。
 *  顔は整数だけの parts で持ち、絵はここで作る（3D が使えない端末では SVG の顔）。
 *  名前などの利用者の文字は textContent だけで出す。
 *  共通の apiPost（app.js）・askYesNo / flashToast（app_ui.js）・名簿の候補（app_form.js の setupSuggest）を使う。
 * ===================================================================== */
const FaceParts = window.FaceParts;
const Rooms = window.FaceRooms;
const app = document.getElementById('face-app');
const config = JSON.parse(document.getElementById('face-config').textContent);
const $ = (selector, root = app) => root.querySelector(selector);
const memberNames = new Map(config.members);
const memberIds = new Map(config.members.map(([id, name]) => [name, id]));

/** 要素を作る。props の text は textContent、ほかは属性 */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'text') node.textContent = value;
    else if (key === 'on') for (const [type, fn] of Object.entries(value)) node.addEventListener(type, fn);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter(Boolean));
  return node;
}
/** アイコン（lib/icon_names.php にある名前を使う） */
const icon = (name) => el('span', { class: 'icon', 'aria-hidden': 'true', text: name });
const iconButton = (name, label, onClick, { on, ...props } = {}) => el('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, on: on || { click: onClick }, ...props }, icon(name));

const api = (action, body = {}) => apiPost('api_face', { action, ...body }, '処理できませんでした');
function showError(message) {
  const box = $('[data-error]');
  box.textContent = message || '';
  box.hidden = !message;
}

/* =========================================================
 *  3D の舞台（使えなければ SVG の顔で一覧と作成だけ）
 * ========================================================= */
let world = null;
let stage = null;
try {
  world = await import('./face_world.js');
  stage = world.createStage({
    onLost: () => noStage(),
    onResize: (width, height) => {
      if (screen !== 'room' || !roomView || camera?.open || tallOf(width, height) === roomTall) return false;
      showRoom();
      return true;
    },
  });
} catch (e) {
  console.error(e);
}
if (!stage) noStage();

function noStage() {
  stage = null;
  app.classList.add('is-flat');
  showError('この端末では3Dを表示できません');
}

const svgUrl = (parts) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(flatFace(parts));
/** 3D が使えないときの顔。部品の SVG の後ろに肌と髪の丸を敷く */
function flatFace(parts) {
  const skin = FaceParts.COLORS.skin[parts.skin];
  const hair = FaceParts.COLORS.hairColor[parts.hairColor];
  const face = FaceParts.render(parts, { size: 240 });
  return face.replace(/(<svg[^>]*>)/, `$1<circle cx="120" cy="120" r="78" fill="${hair}"/><ellipse cx="120" cy="140" rx="64" ry="62" fill="${skin}"/>`);
}

/* ----- 画像を1枚ずつ作る。同じ絵は使い回す ----- */
const pictures = new Map();
let queue = Promise.resolve();
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));
const makers = new Map(); // frame ごとの1人を映す場所

function maker(frame) {
  if (!makers.has(frame)) makers.set(frame, world.createPreview(frame, frame === 'portrait' || frame === 'stand' ? 2 : 1));
  return makers.get(frame);
}
/**
 * img に絵を入れる。kind = 切り抜き方（head face body portrait …）か 'thing:種類'。
 * stale() が true になった順番待ちは作らない
 */
function picture(img, key, kind, parts, { width = 144, height = 144, number = 0, stale } = {}) {
  if (!stage) { img.src = svgUrl(parts); return; }
  const full = `${kind}|${key}`;
  if (pictures.has(full)) { img.src = pictures.get(full); return; }
  queue = queue.then(async () => {
    if (!stage || stale?.()) return;
    if (!pictures.has(full)) {
      if (kind.startsWith('thing:')) {
        const view = world.createThing(kind.slice(6), parts, number);
        pictures.set(full, stage.snapshot(view, width, height));
        view.dispose();
      } else {
        const view = maker(kind);
        await view.setPerson(parts);
        if (!stage) return;
        pictures.set(full, stage.snapshot(view, width, height));
      }
      if (pictures.size > 300) pictures.delete(pictures.keys().next().value);
      await pause();
    }
    img.src = pictures.get(full);
  }).catch((e) => console.error(e));
}

const fileName = (name) => `${name.replace(/[\\/:*?"<>|]/g, '_') || '顔'}.png`;

/** 画像を渡す。共有できる端末は共有の画面、できなければ画像を出して長押しか保存ボタンで残す */
async function givePicture(url, name) {
  const bytes = Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0));
  const file = new File([bytes], fileName(name), { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const box = $('[data-picture]');
  $('img', box).src = url;
  const link = $('a', box);
  link.href = url;
  link.download = fileName(name);
  box.showModal();
}
/** 1人の全身の画像を保存する */
async function savePng(parts, name) {
  if (!stage) return;
  const view = maker('stand');
  await view.setPerson(parts);
  await givePicture(stage.snapshot(view, 900, 1350), name);
}

/* =========================================================
 *  画面の切り替え
 * ========================================================= */
let screen = 'room';
let room = 'park';
function setScreen(next) {
  screen = next;
  for (const name of ['room', 'mine', 'editor']) motion.show($(`[data-screen="${name}"]`), name === next, { y: 12 });
  $('[data-bar]').hidden = next === 'editor';
  document.documentElement.classList.toggle('face-editing', next === 'editor');
  if (next !== 'room') {
    roomView?.dispose();
    roomView = null;
    if (stage) motion.settle(stage.canvas); // 部屋を出す途中で離れたときに、隠れたままにしない
    stage?.show(null, null);
  }
}
function setRoomTab(name) {
  for (const tab of app.querySelectorAll('[data-room]')) {
    tab.classList.toggle('is-active', tab.dataset.room === name);
    tab.setAttribute('aria-pressed', String(tab.dataset.room === name));
    if (tab.dataset.room === name) tab.parentElement.scrollLeft = tab.offsetLeft - (tab.parentElement.clientWidth - tab.offsetWidth) / 2;
  }
}
async function openRoom(name) {
  if (screen === 'editor' && !(await leaveEditor())) return;
  const order = [...app.querySelectorAll('[data-room]')].map((tab) => tab.dataset.room);
  const dir = screen === 'room' ? Math.sign(order.indexOf(name) - order.indexOf(room)) : 0;
  room = name;
  page = 0;
  studioSide = 0;
  setRoomTab(name);
  showError('');
  if (name === 'mine') await showMine();
  else await showRoom(dir);
}

/* =========================================================
 *  部屋
 * ========================================================= */
let index = null;      // api rooms の返事
let roomView = null;
let roomTall = false;
let page = 0;
let studioSide = 0;    // 0 = Ast、1 = Bst…
let ticket = 0;        // 後から始めた描き直しを勝たせる
const tallOf = (width, height) => width < height * 1.1;

async function loadIndex() {
  index = await api('rooms');
  $('[data-room="secret"]').hidden = !index.secret;
  if (!index.secret && room === 'secret') { room = 'park'; setRoomTab(room); }
}

const nameOf = (face) => (face.member !== null ? memberNames.get(face.member) || face.name : face.name);

/** その部屋に出る人と、ページの数。顔の中身はこの後で取り出す */
function lineup() {
  const { date, members, others } = index;
  const fans = members.filter((m) => index.ramen.includes(Rooms.versionOf(m.faces, date, m.m))).map((m) => m.m);
  const rooms = Rooms.assign(members.map((m) => m.m), date, others.map((o) => o.name), fans);
  const keys = Rooms.pageOf(rooms[room], Rooms.CAPS[room] ?? Infinity, page); // スタジオは全員を組に分けて、部屋を増やす
  const byKey = new Map([...members.map((m) => [m.m, m]), ...others.map((o) => [o.name, o])]);
  return {
    page: keys.page,
    pages: keys.pages,
    people: keys.items.map((key) => {
      const person = byKey.get(key);
      return { key, id: Rooms.versionOf(person.faces, date, key), ...Rooms.partFor(person.role) };
    }),
  };
}

async function fetchFaces(ids) {
  if (!ids.length) return new Map();
  const { faces } = await api('faces', { ids });
  return new Map(faces.map((f) => [f.id, f]));
}

const likesOf = (parts) => [parts.like1, parts.like2, parts.like3];

/** 部屋に渡すデータと、選べる人の一覧 */
async function roomData() {
  const { date } = index;
  if (room === 'secret') {
    const secret = await api('secret');
    const picked = Rooms.secretPage(secret.ids.map((id) => ({ id })), secret.self, Rooms.CAPS.secret, page);
    const faces = await fetchFaces(picked.items.map((f) => f.id));
    const entries = picked.items.filter((f) => faces.has(f.id)).map(({ id }) => {
      const face = faces.get(id);
      const parts = FaceParts.normalize(face.parts);
      return { face, parts, like: Rooms.likeOf(likesOf(parts), date, id) };
    });
    const self = faces.get(secret.self);
    return { data: entries, entries, page: picked.page, pages: picked.pages, self: self ? FaceParts.normalize(self.parts) : null, noSelf: secret.ids.length > 0 && !self };
  }
  const { people, page: now, pages } = lineup();
  // スタジオは1部屋に1組。見ている部屋だけを描く
  const bands = room === 'studio' ? Rooms.bands(people) : [];
  studioSide = Math.max(0, Math.min(studioSide, bands.length - 1));
  const shown = room === 'studio' ? (bands[studioSide] || []).map(({ person, ...part }) => ({ ...person, ...part })) : people;
  const faces = await fetchFaces(shown.map((p) => p.id));
  const entries = shown.filter((p) => faces.has(p.id)).map((p) => {
    const face = faces.get(p.id);
    const parts = FaceParts.normalize(face.parts);
    return { face, parts, key: p.key, role: p.role, play: p.play, sing: p.sing, likes: likesOf(parts), like: Rooms.likeOf(likesOf(parts), date, p.key) };
  });
  let data = entries;
  if (room === 'park') {
    const plan = Rooms.parkPlan(entries, date);
    data = entries.map((entry, i) => Object.assign(entry, plan[i]));
  } else if (room === 'ramen') {
    const actions = Rooms.ramenPlan(entries.map((e) => e.like));
    data = entries.map((entry, i) => Object.assign(entry, { action: actions[i] }));
  } else if (room === 'studio') {
    data = { band: entries.map((entry) => ({ person: entry, role: entry.role, play: entry.play, sing: entry.sing })), side: studioSide };
  } else if (room === 'live') {
    const { band, crowd } = Rooms.stage(entries.map((entry) => ({ entry, role: entry.role, play: entry.play, sing: entry.sing })));
    data = { band: band.map((m) => ({ person: m.person.entry, role: m.role, play: m.play, sing: m.sing })), crowd: crowd.map((m) => m.entry) };
  }
  return { data, entries, page: now, pages, sides: bands.length };
}

/** dir = 流れる向き（1 = 右のタブへ、-1 = 左のタブへ、0 = 向きなし） */
async function showRoom(dir = 0) {
  const now = ++ticket;
  setScreen('room');
  if (dir && roomView) motion.slide(stage.canvas, { x: -dir * 40, out: true });
  const box = $('[data-stage="room"]');
  try {
    if (!index) await loadIndex();
    const result = await roomData();
    if (now !== ticket || screen !== 'room') return;
    page = result.page;
    $('[data-act="camera"]').hidden = !stage;
    $('[data-act="call"]').hidden = !stage;
    const empty = !index.members.length && !index.others.length && room !== 'secret';
    $('[data-empty]').hidden = !empty;
    $('[data-act="next"]').hidden = result.pages < 2;
    $('[data-sides]').hidden = !(result.sides > 1);
    showSides(result.sides || 0);
    $('[data-act="self"]').hidden = !result.noSelf;
    $('[data-people]').replaceChildren(...result.entries.map((entry) => el('li', {}, el('button', {
      type: 'button', class: 'btn btn--ghost btn--sm', text: nameOf(entry.face), on: { click: () => openDetail(entry.face) },
    }))));
    if (!stage) return;
    roomTall = tallOf(box.clientWidth, box.clientHeight);
    const next = world.createRoom(room, result.data, roomTall, result.self);
    await next.ready();
    if (now !== ticket || screen !== 'room' || !stage) { next.dispose(); return; }
    const old = roomView;
    roomView = next;
    stage.show(box, next);
    old?.dispose();
    motion.settle(stage.canvas);
    if (dir) motion.slide(stage.canvas, { x: dir * 40 });
    else if (!old) motion.slide(stage.canvas);
    bindView(box);
    viewChanged();
    app.dataset.shown = room;
  } catch (e) {
    if (now !== ticket) return;
    if (stage) motion.settle(stage.canvas);
    showError(e.message);
  }
}

/* ----- 見る角度 ----- */
let controlled = false;
const pageScrolls = () => document.documentElement.scrollHeight > window.innerHeight + 60; // 少しのはみ出しは数えない
function viewChanged() {
  $('[data-act="recenter"]').hidden = !roomView?.moved();
  if (stage && !stage.running) stage.render();
}
// ページがスクロールする大きさのときは、縦の指はスクロールに残す。部屋を開いたときだけでなく、指を置くたびに見直す
function syncTouch(box) {
  box.style.touchAction = pageScrolls() ? 'pan-y' : 'none';
}
function bindView(box) {
  syncTouch(box);
  if (controlled) return;
  controlled = true;
  box.addEventListener('pointerdown', () => syncTouch(box), true);
  world.orbitControls(box, () => (screen === 'room' && !camera?.open ? roomView : null), viewChanged, () => !pageScrolls());
}

/* ----- 写真 ----- */
let camera = null;
async function ensureCamera() {
  if (!roomView || !stage) return null;
  const { createCamera } = await import('./face_camera.js');
  camera ??= createCamera({
    app, el, icon, api, stage, world, givePicture, nameOf, memberNames,
    onClose: viewChanged,
    view: () => roomView,
    index: () => index,
    room: () => room,
    secret: () => room === 'secret',
    back: () => $('[data-stage="room"]'),
  });
  return camera;
}
async function openCamera() {
  const c = await ensureCamera();
  if (c) c.start();
}
async function openCall() {
  const c = await ensureCamera();
  if (c) c.openCall();
}

/** スタジオの部屋の切り替え */
function showSides(count) {
  const box = $('[data-sides]');
  if (box.querySelectorAll('.tab').length !== count) {
    box.querySelectorAll('.tab').forEach((tab) => tab.remove()); // 滑る丸（.tabs__glide）は残す
    box.prepend(...Array.from({ length: count }, (_, i) => el('button', {
      type: 'button', class: 'tab', 'data-side': i, text: Rooms.studioName(i), on: { click: () => { const dir = Math.sign(i - studioSide); studioSide = i; showRoom(dir); } },
    })));
  }
  box.querySelectorAll('.tab').forEach((tab, i) => {
    tab.classList.toggle('is-active', i === studioSide);
    tab.setAttribute('aria-pressed', String(i === studioSide));
    if (i === studioSide && !box.hidden) box.scrollLeft = tab.offsetLeft - (box.clientWidth - tab.offsetWidth) / 2;
  });
}

$('[data-stage="room"]').addEventListener('click', (e) => {
  if (!roomView || e.target !== stage?.canvas) return;
  const rect = stage.canvas.getBoundingClientRect();
  const entry = roomView.pick((e.clientX - rect.left) / rect.width * 2 - 1, 1 - (e.clientY - rect.top) / rect.height * 2);
  if (entry) openDetail(entry.face);
});

/* =========================================================
 *  作った顔と、顔の詳しい画面
 * ========================================================= */
/* サムネイルは見えている分だけ作り、離れたら画像を手放す */
const lazy = new WeakMap(); // img → { face, shown }
const watcher = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    const state = lazy.get(target);
    if (!state || state.shown === isIntersecting) continue;
    state.shown = isIntersecting;
    if (!isIntersecting) { target.removeAttribute('src'); continue; }
    picture(target, JSON.stringify(state.face.parts), 'portrait', FaceParts.normalize(state.face.parts), {
      width: 240, height: 280, stale: () => !state.shown || !target.isConnected,
    });
  }
}, { rootMargin: '300px' });
function forget(list) {
  for (const img of list.querySelectorAll('img')) watcher.unobserve(img);
  list.replaceChildren();
}

/** 顔の1枚。actions があれば下に並べる */
function card(face, { label, sub, onOpen, actions = [] }) {
  const img = el('img', { alt: '', width: 120, height: 140 });
  lazy.set(img, { face, shown: false });
  watcher.observe(img);
  const body = [img, el('span', { class: 'face-card__name', text: label }), sub ? el('span', { class: 'face-card__nick', text: sub }) : null].filter(Boolean);
  return el('li', { class: 'face-card', 'data-face': face.id },
    onOpen ? el('button', { type: 'button', class: 'face-card__open', on: { click: onOpen } }, ...body) : el('div', { class: 'face-card__open' }, ...body),
    face.private && el('span', { class: 'face-card__lock', role: 'img', 'aria-label': '非公開' }, icon('lock')),
    actions.length ? el('div', { class: 'face-card__actions' }, ...actions) : null);
}

let mineState = { ticket: 0, offset: 0, total: 0, busy: false, q: '' };

async function showMine() {
  const now = ++ticket;
  setScreen('mine');
  forget($('[data-mine]'));
  mineState = { ticket: now, offset: 0, total: 0, busy: false, q: $('[data-q]').value.trim() };
  await moreMine();
}

async function moreMine() {
  const state = mineState;
  if (state.busy || state.ticket !== ticket || screen !== 'mine') return;
  state.busy = true;
  try {
    const { faces, total, count, max } = await api('mine', { offset: state.offset, q: state.q });
    if (state !== mineState || state.ticket !== ticket) return;
    state.offset += faces.length;
    state.total = total;
    $('[data-count]').textContent = `${count} / ${max}`;
    $('[data-mine]').append(...faces.map((face) => card(face, { label: nameOf(face), sub: face.nickname, onOpen: () => openDetail(face) })));
    $('[data-act="more"]').hidden = !faces.length || state.offset >= total;
  } catch (e) {
    showError(e.message);
  } finally {
    state.busy = false;
  }
}
new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) moreMine(); }, { rootMargin: '200px' }).observe($('[data-act="more"]'));
let typing = 0;
$('[data-q]').addEventListener('input', () => {
  clearTimeout(typing);
  typing = setTimeout(showMine, 250);
});

const detail = $('[data-detail]');
let detailFace = null;

let versions = { offset: 0, busy: false };

function setTitle(face) {
  $('[data-title]').replaceChildren(el('span', { text: nameOf(face) }), ...(face.nickname ? [el('span', { class: 'face-detail__nick', text: face.nickname })] : []));
}

/** その人の版。押した顔を先頭に出し、残りは少しずつ足す */
async function openDetail(face) {
  detailFace = face;
  versions = { offset: 0, busy: false };
  setTitle(face);
  forget($('[data-versions]'));
  $('[data-act="more-versions"]').hidden = true;
  if (!detail.open) detail.showModal();
  try {
    const { face: latest } = await api('face', { id: face.id }).catch(() => ({ face: null }));
    if (detailFace !== face) return;
    if (latest) { setTitle(latest); $('[data-versions]').append(versionCard(latest)); }
    // 非公開の顔は、その1つだけを出す
    if (latest && latest.private) return;
    await moreVersions();
    if (detailFace === face && !$('[data-versions]').children.length) detail.close();
  } catch (e) {
    detail.close();
    showError(e.message);
  }
}

async function moreVersions() {
  const face = detailFace;
  const state = versions;
  if (state.busy) return;
  state.busy = true;
  try {
    const { faces, total } = await api('versions', { offset: state.offset, ...(face.member !== null ? { member: face.member } : { name: face.name }) });
    if (state !== versions) return;
    state.offset += faces.length;
    $('[data-versions]').append(...faces.filter((f) => f.id !== face.id).map(versionCard));
    $('[data-act="more-versions"]').hidden = !faces.length || state.offset >= total;
  } finally {
    state.busy = false;
  }
}

function versionCard(face) {
  const parts = FaceParts.normalize(face.parts);
  const canDelete = face.mine || (!face.private && (config.admin || (config.me !== null && face.member === config.me)));
  const run = async (task) => {
    try {
      await task();
    } catch (e) {
      detail.close();
      showError(e.message);
    }
  };
  return card(face, {
    label: face.author,
    sub: face.nickname,
    actions: [
      iconButton('content_copy', 'コピーして作る', () => { detail.close(); startEditor({ parts, member: face.member, name: face.member === null ? face.name : null }); }),
      face.mine && iconButton('edit', '編集', () => { detail.close(); startEditor({ parts, id: face.id, member: face.member, name: face.member === null ? face.name : null, private: face.private, nickname: face.nickname }); }),
      face.mine && iconButton(face.private ? 'lock' : 'lock_open', '非公開', () => run(async () => {
        const { face: saved } = await api('privacy', { id: face.id, private: !face.private });
        await refresh();
        openDetail(saved);
      }), { 'aria-pressed': String(face.private) }),
      stage && iconButton('download', '画像を保存', () => savePng(parts, nameOf(face))),
      canDelete && iconButton('delete', '削除', () => run(async () => {
        if (!(await askYesNo('この顔を削除しますか？'))) return;
        await api('delete', { id: face.id });
        await refresh();
        openDetail(detailFace);
        if (detailFace.id === face.id) detail.close();
      })),
    ].filter(Boolean),
  });
}

/** 保存や削除のあと、今の画面を作り直す */
async function refresh() {
  await loadIndex();
  if (screen === 'mine') await showMine();
  else if (screen === 'room') await showRoom();
}

/* =========================================================
 *  作成画面
 * ========================================================= */
const LIKES = ['なし', '犬の散歩', '猫', 'ケーキ', '風呂敷', '寝る', 'コーヒー', 'ラーメン', 'アイス', '読書', 'スマホ', 'カメラ', 'ゲーム機', 'サッカー', '自転車', '花', 'ギター', 'ツイッター', 'デュエルマスターズ', '紅茶'];
import { INSTRUMENTS, INSTRUMENT_COLOR_NAMES, PICKGUARD_COLORS, PICKGUARD_NAMES, PICKGUARD_ORDER, METALS, NECK_SWATCHES, NECK_NAMES, NECK_ORDER, INLAY_NAMES, INLAY_SWATCHES, INLAY_COLOR_NAMES, BIND_SWATCHES, BIND_NAMES, guardChoices, neckChoices, headChoices, GRAIN_NAMES, GRAIN_ORDER, GRAIN_DEPTH_NAMES, instrumentColorSwatches, instrumentColorOrder } from './face_instrument_meta.js';

/** 調整の項目 [キーの後ろ, 名前] */
const ADJUST = { Y: '上下', Gap: '間隔', Size: '大きさ', Rot: '角度', Stretch: '縦横', X: '左右' };
const adjust = (pre, ...names) => names.map((n) => ({ type: 'step', key: pre + n, title: ADJUST[n] }));
const thumbs = (key, title, frame) => ({ type: 'thumbs', key, title, frame });
const colors = (key, title, list) => ({ type: 'colors', key, title, list: list || FaceParts.COLORS[key] });

const GLASSES_NAMES = ['黒', '茶', '赤', '青', '金', 'グレー', 'シルバー', 'クリア'];
const HAT_COLOR_NAMES = ['黒', '白', 'グレー', 'ベージュ', '茶', '赤', 'ピンク', 'オレンジ', '黄', '緑', '青', '紺', '紫'];
const SHOE_COLOR_NAMES = ['茶', '黒', '白', 'グレー', 'ベージュ', '赤', 'ピンク', '黄', '緑', '青', '紺', '紫'];
const WEARS = [['top', '上'], ['bottom', '下'], ['shoe', '靴']];
/** 種類ごとに見出しを付けて並べる。only = その見出しに出す番号 */
const kinds = (key, frame, list) => list.map(([title, only]) => ({ ...thumbs(key, title, frame), only }));
const WEAR_GROUPS = {
  top: () => [colors('topColor', '色'), ...kinds('top', 'torso', [['Tシャツ', [0, 10, 11, 4, 8, 26, 27]], ['シャツ', [2, 6, 9, 24, 20]], ['ニット', [12, 13, 14, 15, 7, 25]], ['スウェット', [1, 5]], ['ジャケット', [3, 16, 23, 22, 21]], ['ワンピース', FaceParts.DRESSES]])],
  bottom: () => [colors('bottomColor', '色'), ...kinds('bottom', 'legs', [['パンツ', [0, 1, 2, 12, 9]], ['スカート', [6, 7, 8, 3, 4, 5, 11, 10]]])],
  shoe: () => [thumbs('shoe', '形', 'feet'), { ...colors('shoeColor', '色'), names: SHOE_COLOR_NAMES }],
};
const CATEGORIES = [
  ['shape', '輪郭', () => [thumbs('shape', '形', 'face'), colors('skin', '肌')]],
  ['hair', '髪', () => [
    { type: 'styles', title: '髪型' }, colors('hairColor', '色'),
    ...(FaceParts.dyeable(edit.parts) ? [{ type: 'dye', title: '染め方' }, ...(edit.parts.dye ? [colors('dyeColor', '2色目', FaceParts.COLORS.hairColor)] : [])] : []),
    thumbs('hairFront', '前髪', 'hair'), thumbs('hairBack', '後ろ髪', 'hair'),
  ]],
  ['brow', '眉', () => [thumbs('brow', '形', 'eyes'), colors('browColor', '色'), ...adjust('brow', 'Y', 'Gap', 'Size', 'Rot', 'Stretch')]],
  ['eye', '目', () => [thumbs('eye', '形', 'eyes'), colors('eyeColor', '色'), ...adjust('eye', 'Y', 'Gap', 'Size', 'Rot', 'Stretch')]],
  ['nose', '鼻', () => [thumbs('nose', '形', 'nose'), ...adjust('nose', 'Y', 'Size')]],
  ['mouth', '口', () => [thumbs('mouth', '形', 'mouth'), colors('mouthColor', '色'), ...adjust('mouth', 'Y', 'Size', 'Stretch')]],
  ['beard', 'ひげ', () => [thumbs('beard', '形', 'face'), colors('beardColor', '色'), ...adjust('beard', 'Y', 'Size')]],
  ['glasses', 'めがね', () => [
    thumbs('glasses', '形', 'face'),
    ...(edit.parts.glasses ? [
      { type: 'lens', title: 'レンズ' },
      { ...colors('glassesColor', '色', edit.parts.glasses === FaceParts.RIMLESS ? FaceParts.COLORS.glassesColor.slice(0, FaceParts.CLEAR) : FaceParts.COLORS.glassesColor), names: GLASSES_NAMES },
      ...adjust('glasses', 'Y', 'Size'),
    ] : []),
  ]],
  ['mole', 'ほくろ', () => [thumbs('mole', '形', 'face'), ...adjust('mole', 'X', 'Y', 'Size')]],
  ['cheek', 'ほお', () => [thumbs('cheek', '形', 'face')]],
  ['clothes', '服', () => {
    // ワンピースのときは、下を選ばない
    const list = WEARS.filter(([id]) => id !== 'bottom' || !FaceParts.DRESSES.includes(edit.parts.top));
    if (!list.some(([id]) => id === wear)) wear = 'top';
    return [{ type: 'sub', list, on: wear, pick: (id) => { wear = id; } }, ...WEAR_GROUPS[wear]()];
  }],
  ['hat', '帽子', () => [thumbs('hat', '帽子', 'hair'), ...(edit.parts.hat ? [{ ...colors('hatColor', '色'), names: HAT_COLOR_NAMES }] : [])]],
  ['like', '好きなもの', () => [{ type: 'likes', title: '好きなもの' }]],
  ['instrument', '楽器', () => instrumentGroups()],
];

let edit = null;   // 作成中の状態
let category = 'shape';
let instrument = 'gt';
let wear = 'top';
let turnTo = null; // 次に描くとき、項目を流す向き。from = 何番目の枠から（切り替えのタブは動かさない）
let fineOpen = false;
let preview = null;
let generation = 0;
let dragging = false;
let closeUp = false; // 金具やピックガードを選ぶ間は楽器に寄る

const allowed = (key) => !(key === 'gtArm' && !FaceParts.armBridge(edit.parts.gtShape)) && !((key === 'gtArm' || key === 'gtLine') && edit.parts.gtShape === FaceParts.ACOUSTIC) && !(key === 'baLine' && edit.parts.baShape === FaceParts.VIOLIN)
  && !(key.endsWith('FHole') && !FaceParts.F_HOLES[`${key.slice(0, 2)}Shape`].includes(edit.parts[`${key.slice(0, 2)}Shape`]));

function instrumentGroups() {
  const pre = instrument;
  const names = INSTRUMENT_COLOR_NAMES;
  const colorList = (key) => FaceParts.INSTRUMENT_COLORS.slice(0, FaceParts.FIELDS[key][1] + 1);
  const isBody = pre !== 'kb';
  const swatch = (key, title) => {
    const raw = colorList(key);
    return { ...colors(key, title, instrumentColorSwatches(raw, isBody)), names, order: instrumentColorOrder(raw.length) };
  };
  const tabs = { type: 'sub', list: INSTRUMENTS, on: instrument, pick: (id) => { instrument = id; } };
  if (pre === 'kb') {
    return [tabs, thumbs('kbShape', 'シェイプ', 'thing:key'), swatch('kbColor', '色'), {
      type: 'fine',
      groups: [swatch('kbPanel', 'パネル'), thumbs('kbStand', 'スタンド', 'thing:stand')],
    }];
  }
  const toggle = (name, title) => allowed(pre + name) && { type: 'toggle', key: pre + name, title };
  const maple = FaceParts.NECK_WOODS[0];
  const necks = neckChoices(FaceParts, edit.parts[`${pre}Wood`], maple, false, edit.parts[`${pre}Color`]);
  const heads = headChoices(FaceParts, edit.parts, pre, necks.list[edit.parts[`${pre}Wood`]] || maple);
  const guard = guardChoices(FaceParts, pre, edit.parts[`${pre}Shape`]);
  const noHead = pre === 'gt' && FaceParts.HEADLESS_GT.includes(edit.parts.gtShape);
  return [tabs, thumbs(`${pre}Shape`, 'シェイプ', `thing:${pre}`), swatch(`${pre}Color`, '色'), {
    type: 'fine',
    groups: [
      { type: 'thumbs', key: `${pre}Grain`, title: '木目', frame: `thing:${pre}`, close: true, only: GRAIN_ORDER, names: GRAIN_ORDER.map((i) => GRAIN_NAMES[i]) },
      edit.parts[`${pre}Grain`] && { type: 'thumbs', key: `${pre}GrainDepth`, title: '木目の濃さ', frame: `thing:${pre}`, close: true, only: [0, 1, 2], names: GRAIN_DEPTH_NAMES },
      ...(edit.parts[`${pre}Grain`] && !noHead ? [toggle('GrainBody', 'ボディの木目'), toggle('GrainHead', 'ヘッドの木目')] : []),
      guard.order.length > 0 && { type: 'thumbs', key: `${pre}Guard`, title: 'ピックガード', frame: `thing:${pre}`, close: true, current: guard.modelOf(edit.parts[`${pre}Guard`]), only: guard.order, names: guard.order.map((i) => guard.names[i]) },
      guard.order.length > 0 && { ...colors(`${pre}GuardColor`, 'ピックガードの色', PICKGUARD_COLORS), names: PICKGUARD_NAMES, order: PICKGUARD_ORDER, close: true },
      { ...colors(`${pre}Neck`, '指板', NECK_SWATCHES), names: NECK_NAMES, order: NECK_ORDER },
      { type: 'thumbs', key: `${pre}Inlay`, title: 'インレイ', frame: `thing:${pre}`, names: INLAY_NAMES, only: INLAY_NAMES.map((_, i) => i) },
      edit.parts[`${pre}Inlay`] && { ...colors(`${pre}InlayColor`, 'インレイの色', INLAY_SWATCHES), names: INLAY_COLOR_NAMES },
      { ...colors(`${pre}Wood`, 'ネック', necks.list), names: necks.names, order: necks.order },
      !noHead && { ...colors(`${pre}Head`, 'ヘッド', heads.list), names: heads.names, order: heads.order },
      // 「なし」の見本は斜めの線
      { ...colors(`${pre}Bind`, 'バインディング', BIND_SWATCHES), names: BIND_NAMES, close: true },
      ...(edit.parts[`${pre}Bind`] && !noHead ? [toggle('BindBody', 'ボディのバインディング'), toggle('BindHead', 'ヘッドのバインディング')] : []),
      { ...colors(`${pre}Metal`, 'パーツの色', METALS.map((m) => m[0])), names: METALS.map((m) => m[1]), close: true },
      toggle('Line', 'ライン'), toggle('FHole', 'f字孔'), pre === 'gt' && toggle('Arm', [12, 23, 24].includes(edit.parts.gtShape) ? 'ビグスビー' : 'アーム') && {
        ...toggle('Arm', [12, 23, 24].includes(edit.parts.gtShape) ? 'ビグスビー' : 'アーム'), on: FaceParts.hasArm(edit.parts), value: FaceParts.armBridge(edit.parts.gtShape),
      },
    ].filter(Boolean),
  }];
}

/** 項目を変える。楽器の形を変えたら、自分で変えていない項目はその形に合う値にする */
function setParts(changes, user = true) {
  edit.history.push({ ...edit.parts });
  if (edit.history.length > 50) edit.history.shift();
  const parts = { ...edit.parts, ...changes };
  for (const pre of ['gt', 'ba']) {
    if (changes[`${pre}Shape`] === undefined) continue;
    for (const [name, value] of Object.entries(FaceParts.SHAPE_DEFAULTS[pre][changes[`${pre}Shape`]])) {
      if (!edit.touched.has(pre + name)) parts[pre + name] = value;
    }
  }
  if (changes.hat !== undefined && !edit.touched.has('hatColor')) parts.hatColor = FaceParts.HAT_DEFAULTS[changes.hat];
  FaceParts.settleGuard(parts, edit.parts, changes, edit.touched);
  if (user) for (const key of Object.keys(changes)) edit.touched[FaceParts.carries(key, changes[key]) ? 'add' : 'delete'](key);
  edit.parts = FaceParts.normalize(parts);
  edit.dirty = true;
  update();
}

/** その形の初期値と違う楽器の項目は、自分で選んだものとして扱う */
function touchedOf(parts) {
  const touched = new Set();
  for (const pre of ['gt', 'ba']) {
    for (const [name, value] of Object.entries(FaceParts.SHAPE_DEFAULTS[pre][parts[`${pre}Shape`]])) if (parts[pre + name] !== (name === 'GuardColor' ? FaceParts.guardColorOf(pre, parts[`${pre}Shape`], parts[`${pre}Guard`]) : value) && FaceParts.carries(pre + name, parts[pre + name])) touched.add(pre + name);
  }
  return touched;
}

function startEditor({ parts, id = null, member, name = null, private: hidden = false, nickname = null }) {
  const full = FaceParts.normalize(parts || FaceParts.random());
  const other = member === null && name !== null;
  edit = { id, parts: full, private: hidden, dirty: false, history: [], touched: parts ? touchedOf(full) : new Set(), other, busy: false, fixed: id !== null };
  ticket++;
  detail.open && detail.close();
  showError('');
  setScreen('editor');
  const chosen = member === undefined ? config.me : member;
  $('[data-member]').value = chosen !== null && chosen !== undefined ? memberNames.get(chosen) || '' : '';
  $('[data-name]').value = name || '';
  $('[data-nickname]').value = nickname || '';
  $('[data-who-fixed]').textContent = id !== null ? (other ? name : memberNames.get(member) || '') : '';
  $('[data-who-fixed]').hidden = id === null;
  $('[data-act="other"]').hidden = id !== null;
  showWho();
  showWhoLabel();
  category = 'shape';
  if (stage) {
    preview?.dispose();
    const view = preview = world.createPreview('stand', 2);
    const step = view.step;
    view.step = (t) => {
      if (!dragging) view.turn = Math.abs(view.turn) < 0.01 ? 0 : view.turn * 0.88;
      step(t);
    };
    stage.show($('[data-stage="preview"]'), preview);
  }
  update();
}

function showWho() {
  $('[data-who-member]').hidden = edit.fixed || edit.other;
  $('[data-who-other]').hidden = edit.fixed || !edit.other;
  $('[data-act="other"]').setAttribute('aria-pressed', String(edit.other));
}

function showWhoLabel() {
  $('[data-who-label]').textContent = (edit.fixed && edit.other) || edit.other ? $('[data-name]').value : $('[data-member]').value;
}

/** 画面を今の状態に合わせる */
function update() {
  $('[data-act="undo"]').disabled = !edit.history.length;
  const lock = $('[data-act="private"]');
  lock.setAttribute('aria-pressed', String(edit.private));
  lock.replaceChildren(icon(edit.private ? 'lock' : 'lock_open'));
  renderPanel();
  showPreview();
}

function showPreview() {
  const stageBox = $('[data-stage="preview"]');
  if (!stage) {
    let img = $('img', stageBox);
    if (!img) stageBox.append((img = el('img', { alt: '', class: 'face-flat' })));
    img.src = svgUrl(edit.parts);
    return;
  }
  const playing = category === 'instrument';
  preview.action = playing ? (instrument === 'kb' ? 'key' : instrument) : 'stand';
  preview.setFrame(!playing ? 'stand' : instrument === 'kb' ? (closeUp ? 'board' : 'keys') : closeUp ? 'strings' : 'stand');
  preview.setPerson(edit.parts).then((done) => { if (done) stage?.render(); });
}

function renderCats() {
  $('[data-cats]').replaceChildren(el('div', { class: 'tabs face-cats__tabs' }, ...CATEGORIES.map(([id, title]) => el('button', {
    type: 'button', role: 'tab', class: `tab${id === category ? ' is-active' : ''}`, 'aria-selected': String(id === category), 'data-cat': id, text: title,
    on: { click: () => { turnTo = { dir: Math.sign(CATEGORIES.findIndex((c) => c[0] === id) - CATEGORIES.findIndex((c) => c[0] === category)), from: 0 }; category = id; closeUp = false; if (preview) preview.turn = 0; update(); } },
  }))));
}

const DYES = ['なし', 'インナー', '毛先', '根元'];
const LENSES = ['透明', '薄い色', '黒'];
/** 染め方を選んだときの2色目。根元は黒、ほかは金。もとの色が金に近ければ桃色 */
function dyeDefault(kind) {
  if (kind === 3 && edit.parts.hairColor !== 0) return 0;
  return [3, 4, 11, 16].includes(edit.parts.hairColor) ? 9 : 4;
}
/** 髪の見本。帽子は外して写す */
function hairThumb(changes) {
  const img = el('img', { alt: '', width: 64, height: 64 });
  const changed = FaceParts.normalize({ ...edit.parts, hat: 0, ...changes });
  const stale = ((now) => () => now !== generation)(generation);
  picture(img, JSON.stringify(Object.entries(changed).filter(([k]) => !/^(like|gt|ba|kb)/.test(k))), 'hair', changed, { stale });
  return img;
}

/** 見本の1つ。key の値を v にした絵 */
function thumb(group, value) {
  const img = el('img', { alt: '', width: 64, height: 64 });
  // 輪郭が隠れないように。顔の部品と髪の見本は、帽子を外して写す
  const bare = group.key === 'shape' ? { hairFront: 0, hairBack: 0, beard: 0, glasses: 0, hat: 0 }
    : /^(hair|eye|brow|nose|mouth|glasses)/.test(group.key) ? { hat: 0 } : {};
  const changed = FaceParts.normalize(FaceParts.settleGuard({ ...edit.parts, ...bare, [group.key]: value }, edit.parts, { [group.key]: value }, edit.touched));
  const stale = ((now) => () => now !== generation)(generation);
  if (group.frame.startsWith('thing:')) {
    const kind = group.frame.slice(6);
    const pre = kind === 'key' || kind === 'stand' ? 'kb' : kind;
    // 形の見本は、その形を選んだときの見た目で出す
    if (group.key.endsWith('Shape') && pre !== 'kb') {
      for (const [name, v] of Object.entries(FaceParts.SHAPE_DEFAULTS[pre][value])) if (!edit.touched.has(pre + name)) changed[pre + name] = v;
    }
    const used = Object.entries(changed).filter(([k]) => k.startsWith(pre));
    if (stage) picture(img, JSON.stringify([used, group.key, value]), group.frame, changed, { number: value, stale });
    else return el('span', { text: String(value + 1) });
  } else {
    const used = Object.entries(changed).filter(([k]) => !/^(like|gt|ba|kb)/.test(k));
    picture(img, JSON.stringify(used), group.frame, changed, { stale });
  }
  return img;
}

/* 位置と大きさの調整。押し続けると続けて変わる */
const held = { wait: 0, run: 0, repeated: false };
function nudge(key, delta) {
  const [min, max] = FaceParts.FIELDS[key];
  const value = edit.parts[key] + delta;
  if (value >= min && value <= max) setParts({ [key]: value });
}
function holdStart(key, delta) {
  holdStop();
  held.repeated = false;
  held.wait = setTimeout(() => {
    held.run = setInterval(() => { held.repeated = true; if (edit) nudge(key, delta); }, 110);
  }, 400);
}
function holdStop() {
  clearTimeout(held.wait);
  clearInterval(held.run);
}
window.addEventListener('pointerup', holdStop);
window.addEventListener('pointercancel', holdStop);

function renderGroup(group) {
  const { parts } = edit;
  if (group.type === 'sub') {
    return el('div', { class: 'tabs tabs--filter face-sub' }, ...group.list.map(([id, title]) => el('button', {
      type: 'button', class: `tab${id === group.on ? ' is-active' : ''}`, 'aria-pressed': String(id === group.on), 'data-focus': `sub-${id}`, text: title,
      on: { click: () => { turnTo = { dir: Math.sign(group.list.findIndex((t) => t[0] === id) - group.list.findIndex((t) => t[0] === group.on)), from: 1 }; group.pick(id); closeUp = false; update(); } },
    })));
  }
  if (group.type === 'fine') {
    const box = el('details', { class: 'card togglecard face-fine', open: fineOpen },
      el('summary', {}, el('span', { class: 'togglecard__title', text: '細かいカスタマイズ' }), el('span', { class: 'icon togglecard__chevron', 'aria-hidden': 'true', text: 'expand_more' })),
      fineOpen ? el('div', { class: 'face-fine__body' }, ...group.groups.map(renderGroup)) : null);
    box.addEventListener('toggle', () => {
      if (box.open === fineOpen) return;
      fineOpen = box.open;
      closeUp = false;
      update();
    });
    return box;
  }
  const head = el('h3', { class: 'face-group__title', text: group.title });
  const pressed = (key, value, body, label, extra = {}) => el('button', {
    type: 'button', 'aria-pressed': String(parts[key] === value), 'aria-label': label, title: label, 'data-focus': `${key}-${value}`, 'data-key': key, 'data-value': value,
    on: { click: () => { closeUp = !!group.close; setParts({ [key]: value }); } }, ...extra,
  }, body);
  const range = (key) => Array.from({ length: (group.list ? group.list.length : FaceParts.FIELDS[key][1] + 1) }, (_, i) => i).filter((i) => !FaceParts.HIDDEN_SHAPES[key]?.includes(i));
  if (group.type === 'thumbs') {
    return el('section', { class: 'face-group' }, head, el('div', { class: `face-options${group.frame.startsWith('thing:') || group.key === 'shape' ? ' face-options--inst' : ''}` },
      ...(group.only || range(group.key)).map((v, at) => pressed(group.key, v, thumb(group, v), group.names ? group.names[at] : `${group.title} ${at + 1}`, { class: 'face-option', ...(group.current !== undefined && { 'aria-pressed': String(group.current === v) }) }))));
  }
  if (group.type === 'styles') {
    return el('section', { class: 'face-group' }, head, el('div', { class: 'face-options' }, ...FaceParts.HAIR_STYLES.map(([hairFront, hairBack], i) => el('button', {
      type: 'button', class: 'face-option', 'aria-label': `髪型 ${i + 1}`, title: `髪型 ${i + 1}`, 'data-focus': `style-${i}`, 'data-style': i,
      'aria-pressed': String(parts.hairFront === hairFront && parts.hairBack === hairBack),
      on: { click: () => setParts({ hairFront, hairBack }) },
    }, hairThumb({ hairFront, hairBack })))));
  }
  if (group.type === 'dye') {
    return el('section', { class: 'face-group' }, head, el('div', { class: 'face-options' }, ...DYES.map((label, dye) => el('button', {
      type: 'button', class: 'face-option', 'aria-pressed': String(parts.dye === dye), 'data-focus': `dye-${dye}`, 'data-key': 'dye', 'data-value': dye,
      on: { click: () => setParts(dye && !parts.dye ? { dye, dyeColor: dyeDefault(dye) } : { dye }) },
    }, hairThumb({ dye, dyeColor: parts.dye ? parts.dyeColor : dyeDefault(dye) }), el('span', { text: label })))));
  }
  if (group.type === 'lens') {
    return el('section', { class: 'face-group' }, head, el('div', { class: 'face-options' }, ...LENSES.map((label, lens) => {
      const img = el('img', { alt: '', width: 64, height: 64 });
      const changed = FaceParts.normalize({ ...parts, hat: 0, lens });
      const stale = ((now) => () => now !== generation)(generation);
      picture(img, JSON.stringify(Object.entries(changed).filter(([k]) => !/^(like|gt|ba|kb)/.test(k))), 'face', changed, { stale });
      return el('button', {
        type: 'button', class: 'face-option', 'aria-pressed': String(parts.lens === lens), 'data-focus': `lens-${lens}`, 'data-key': 'lens', 'data-value': lens,
        on: { click: () => setParts({ lens }) },
      }, img, el('span', { text: label }));
    })));
  }
  if (group.type === 'colors') {
    const order = group.order || group.list.map((_, v) => v);
    return el('section', { class: 'face-group' }, head, el('div', { class: 'face-swatches' },
      ...order.map((v) => {
        const dot = el('span', { class: 'face-swatch__dot' });
        dot.style.background = group.list[v];
        return pressed(group.key, v, dot, group.names?.[v] || `${group.title} ${v + 1}`, { class: 'face-swatch' });
      })));
  }
  if (group.type === 'toggle') {
    const on = group.on ?? parts[group.key] === 1;
    return el('section', { class: 'face-group face-group--row' }, el('label', { class: 'face-toggle' },
      el('span', { text: group.title }),
      el('input', { type: 'checkbox', role: 'switch', 'data-focus': group.key, 'data-key': group.key, checked: on, on: { change: (e) => { closeUp = true; setParts({ [group.key]: e.target.checked ? (group.value ?? 1) : 0 }); } } })));
  }
  if (group.type === 'step') {
    const [min, max] = FaceParts.FIELDS[group.key];
    const value = parts[group.key];
    const button = (name, label, delta, symbol) => iconButton(symbol, `${group.title}${label}`, () => nudge(group.key, delta), {
      disabled: value + delta < min || value + delta > max, 'data-focus': `${group.key}${name}`, 'data-step': `${group.key}${name}`,
      on: {
        pointerdown: () => holdStart(group.key, delta),
        contextmenu: (e) => e.preventDefault(),
        click: () => { if (!held.repeated) nudge(group.key, delta); },
      },
    });
    return el('div', { class: 'face-step' }, el('span', { class: 'face-step__title', text: group.title }),
      button('down', 'を小さく', -1, 'remove'), el('output', { text: String(value) }), button('up', 'を大きく', 1, 'add'));
  }
  if (group.type === 'likes') {
    const chosen = [parts.like1, parts.like2, parts.like3].filter(Boolean);
    const toggle = (n) => {
      const next = chosen.includes(n) ? chosen.filter((v) => v !== n) : [...chosen, n].slice(-3);
      setParts({ like1: next[0] || 0, like2: next[1] || 0, like3: next[2] || 0 });
    };
    const options = LIKES.slice(1).map((label, i) => {
      const n = i + 1;
      const img = el('img', { alt: '', width: 64, height: 64 });
      const stale = ((now) => () => now !== generation)(generation);
      if (n === 18) { img.src = 'assets/duel_masters.jpg'; img.style.objectFit = 'contain'; }
      else if (n === 17) img.src = "data:image/svg+xml;charset=utf-8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='-4 -4 32 32'><path fill='%231d9bf0' d='M23.953 4.57a10 10 0 01-2.825.775 4.958 4.958 0 002.163-2.723c-.951.555-2.005.959-3.127 1.184a4.92 4.92 0 00-8.384 4.482C7.69 8.095 4.067 6.13 1.64 3.162a4.822 4.822 0 00-.666 2.475c0 1.71.87 3.213 2.188 4.096a4.904 4.904 0 01-2.228-.616v.06a4.923 4.923 0 003.946 4.827 4.996 4.996 0 01-2.212.085 4.936 4.936 0 004.604 3.417 9.867 9.867 0 01-6.102 2.105c-.39 0-.779-.023-1.17-.067a13.995 13.995 0 007.557 2.209c9.053 0 13.998-7.496 13.998-13.985 0-.21 0-.42-.015-.63A9.935 9.935 0 0024 4.59z'/></svg>";
      else if (stage) picture(img, n === 16 ? JSON.stringify(Object.entries(parts).filter(([k]) => k.startsWith('gt'))) : String(n), 'thing:like', parts, { number: n, stale });
      return el('button', {
        type: 'button', class: 'face-option face-option--like', 'aria-pressed': String(chosen.includes(n)), 'data-focus': `like-${n}`, 'data-like': n, on: { click: () => toggle(n) },
      }, (stage || n === 17 || n === 18) ? img : null, el('span', { text: label }));
    });
    options.push(el('button', { type: 'button', class: 'face-option face-option--like', 'data-act': 'request' }, icon('add_circle'), el('span', { text: 'リクエスト' })));
    return el('section', { class: 'face-group' }, el('div', { class: 'face-options face-options--like' }, ...options));
  }
  return null;
}

function renderPanel() {
  generation++;
  const panel = $('[data-panel]');
  const focus = panel.contains(document.activeElement) ? document.activeElement.dataset.focus || (document.activeElement.tagName === 'SUMMARY' ? 'summary' : null) : null;
  const scroll = panel.scrollTop;
  const changed = !$('[data-cats]').firstChild || $('[data-cats] .is-active')?.dataset.cat !== category;
  if (changed) {
    renderCats();
    const active = $('[data-cats] .is-active');
    active.parentElement.scrollLeft = active.offsetLeft - (active.parentElement.clientWidth - active.offsetWidth) / 2;
  }
  const groups = CATEGORIES.find((c) => c[0] === category)[2]();
  panel.replaceChildren(...groups.map(renderGroup).filter(Boolean));
  panel.scrollTop = changed ? 0 : scroll;
  if (turnTo?.dir) motion.slide([...panel.children].slice(turnTo.from), { x: turnTo.dir * 28, stagger: 30 });
  turnTo = null;
  if (focus) (focus === 'summary' ? $('summary', panel) : $(`[data-focus="${focus}"]`, panel))?.focus({ preventScroll: true });
}

async function leaveEditor() {
  if (edit?.dirty && !(await askYesNo('保存せずに戻りますか？'))) return false;
  edit = null;
  document.documentElement.classList.remove('face-editing');
  generation++;
  preview?.dispose();
  preview = null;
  stage?.show(null, null);
  return true;
}

const saveDialog = $('[data-save]');
function askSave() {
  $('[data-save-error]').hidden = true;
  saveDialog.showModal();
}
function saveError(message) {
  const box = $('[data-save-error]');
  box.textContent = message;
  box.hidden = false;
}
async function save() {
  if (edit.busy) return;
  const body = { parts: edit.parts, private: edit.private, nickname: $('[data-nickname]').value.trim() };
  if (edit.id !== null) body.id = edit.id;
  else if (edit.other) {
    const name = $('[data-name]').value.trim();
    if (!name) return saveError('名前を入力してください');
    if (memberIds.has(name)) return saveError('メンバーの名前です。「メンバー以外」を外して選んでください');
    body.name = name;
  } else {
    const id = memberIds.get($('[data-member]').value.trim());
    if (id === undefined) return saveError('メンバーを選んでください');
    body.member = id;
  }
  $('[data-save-error]').hidden = true;
  edit.busy = true;
  const button = $('[data-act="save"]');
  button.disabled = true;
  const current = edit;
  try {
    const { face } = await api('save', body);
    current.id = face.id;
    current.dirty = false;
    current.fixed = true;
    saveDialog.close();
    flashToast('保存しました');
    if (edit !== current) return;
    await loadIndex();
    edit = null;
    document.documentElement.classList.remove('face-editing');
    preview?.dispose();
    preview = null;
    stage?.show(null, null);
    if (face.private) { room = 'mine'; setRoomTab(room); await showMine(); }
    else if (room === 'mine') await showMine();
    else await showRoom();
    openDetail(face);
  } catch (e) {
    saveError(e.message);
  } finally {
    current.busy = false;
    button.disabled = false;
  }
}

$('[data-save-form]').addEventListener('submit', (e) => {
  e.preventDefault();
  if (edit) save();
});
for (const field of ['[data-nickname]', '[data-name]', '[data-member]']) {
  $(field).addEventListener('input', () => { if (edit) { edit.dirty = true; showWhoLabel(); } });
}

/* ----- 向きを変える（指・マウス・矢印キー）。離すと正面へ戻る ----- */
const previewBox = $('[data-stage="preview"]');
previewBox.tabIndex = 0;
previewBox.setAttribute('role', 'img');
previewBox.setAttribute('aria-label', 'プレビュー');
let lastX = 0;
previewBox.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; previewBox.setPointerCapture(e.pointerId); });
previewBox.addEventListener('pointermove', (e) => {
  if (!dragging || !preview) return;
  preview.turn += (e.clientX - lastX) * 0.012;
  lastX = e.clientX;
  if (!stage?.running) stage?.render();
});
const release = () => {
  dragging = false;
  if (preview && !stage?.running) { preview.turn = 0; stage?.render(); }
};
previewBox.addEventListener('pointerup', release);
previewBox.addEventListener('pointercancel', release);
previewBox.addEventListener('keydown', (e) => {
  if (!preview || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
  e.preventDefault();
  dragging = true;
  preview.turn += e.key === 'ArrowLeft' ? -0.4 : 0.4;
  if (!stage?.running) stage?.render();
});
previewBox.addEventListener('keyup', release);
previewBox.addEventListener('blur', release);

/* =========================================================
 *  好きなもののリクエスト
 * ========================================================= */
const request = $('[data-request]');
const requestForm = $('[data-request-form]');
requestForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = $('[type="submit"]', requestForm);
  if (button.disabled) return;
  const error = $('[data-request-error]');
  error.hidden = true;
  button.disabled = true;
  try {
    await api('request', { text: requestForm.elements.text.value });
    requestForm.reset();
    request.close();
    flashToast('リクエストを送信しました');
  } catch (err) {
    error.textContent = err.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
});

/* =========================================================
 *  ボタン
 * ========================================================= */
const ACTS = {
  new: async () => { if (screen !== 'editor') startEditor({}); },
  close: async () => {
    if (!(await leaveEditor())) return;
    showError('');
    if (room === 'mine') await showMine();
    else await showRoom();
  },
  next: () => { page++; showRoom(1); },
  camera: () => openCamera(),
  call: () => openCall(),
  recenter: () => { roomView?.recenter(); viewChanged(); },
  more: moreMine,
  'more-versions': () => moreVersions().catch((e) => showError(e.message)),
  self: () => startEditor({ member: config.me }),
  other: () => { edit.other = !edit.other; showWho(); showWhoLabel(); $(edit.other ? '[data-name]' : '[data-member]').focus(); },
  undo: () => {
    const last = edit.history.pop();
    if (!last) return;
    edit.parts = last;
    edit.dirty = true;
    update();
  },
  random: () => { setParts(FaceParts.random(), false); edit.touched.clear(); },
  private: () => { edit.private = !edit.private; edit.dirty = true; update(); },
  png: () => savePng(edit.parts, (edit.other ? $('[data-name]').value : $('[data-member]').value) || '顔'),
  'ask-save': askSave,
  'save-close': () => saveDialog.close(),
  'detail-close': () => detail.close(),
  'picture-close': () => $('[data-picture]').close(),
  request: () => { $('[data-request-error]').hidden = true; request.showModal(); },
  'request-close': () => request.close(),
};
app.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-room]');
  if (tab) { openRoom(tab.dataset.room); return; }
  const act = e.target.closest('[data-act]');
  if (act && !act.disabled) ACTS[act.dataset.act]?.();
});
window.addEventListener('beforeunload', (e) => { if (edit?.dirty) e.preventDefault(); });
// 戻るボタンで前の人の画面が出ないように、読み直す
window.addEventListener('pageshow', (e) => { if (e.persisted) window.location.reload(); });

if (!stage) $('[data-act="png"]').hidden = true;
/** 確認用（描画の回数と三角形の数） */
window.faceDebug = { info: () => stage?.info(), running: () => !!stage?.running };
showRoom();
