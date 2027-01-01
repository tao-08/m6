/* ギャラリー（instrument_gallery.php）と「サウンドシミュレーター」（instrument_play.php）。楽器をリアルモードの画像にして、横にゆっくり流す。触っている間は止まる。
 * 押すと、回して見られるプレビューを開く */
import * as THREE from './toon/vendor/three.module.js';
import * as Items from './face_items.js';
import { createReal } from './instrument_real.js';
import { buildInstrument } from './instrument_build.js';
import { isStringless, takeOff } from './instrument_stage.js';
import { windingOf } from './instrument_sound.js';
import { xray } from './instrument_xray.js';
import { createRoom } from './instrument_room.js';
import { createPlayer } from './instrument_play.js';
import { createTurner } from './instrument_turn.js';
import { createArm } from './instrument_arm.js';
import { createStrings } from './instrument_strings.js';
import { slimOf, shootNeck } from './instrument_neck.js';
import { SHAPE_NAMES } from './face_instrument_meta.js';
import { createStickerView } from './instrument_stickers.js';

const root = document.getElementById('igal');
const track = root.querySelector('.igal__track');
const items = JSON.parse(root.dataset.items);
const originals = [...track.children];
// 「サウンドシミュレーター」の代表的な機種は番号だけで届く。中身は、その形の標準
for (const item of items) if (item.preset !== undefined) item.parts = Object.fromEntries([['Shape', item.preset], ...Object.entries(window.FaceParts.SHAPE_DEFAULTS[item.kind]?.[item.preset] || {})].map(([key, v]) => [item.kind + key, v]).concat(Object.entries(item.parts || {})));
/** 機種名。ジャズマスターとジャガーは形が同じで、ピックガードの番号で分かれる（1 はジャガー）。ピックガードが無ければ分けられない */
const shapeName = (item) => {
  const p = window.FaceParts.normalize(item.parts);
  if (item.kind === 'gt' && p.gtShape === 3 && p.gtGuard) return p.gtGuard === 1 ? 'Jaguar' : 'Jazzmaster';
  return SHAPE_NAMES[item.kind]?.[p[`${item.kind}Shape`]] ?? '';
};
document.querySelectorAll('[data-shape]').forEach((el) => { el.textContent = shapeName(items[el.dataset.shape]); });

/* ----- 3D（canvas は1つ。画像づくりとプレビューで使い回す） ----- */
function createViewer() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true, preserveDrawingBuffer: true });
  } catch (e) {
    console.error(e);
    return null;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const stickers = createStickerView();
  const look = createReal(renderer, stickers.uniforms);
  scene.add(...look.lights);
  scene.environment = look.environment;
  const camera = new THREE.PerspectiveCamera(34, 3 / 4, 0.05, 30);
  let shown = null; // プレビューに出している楽器
  let shownStickers = [];
  let shownLefty = false;
  const extra = []; // 楽器のほかに置いた物。画像を撮る間は隠す
  let kind = null; // プレビューに出している楽器の種類
  const origin = new THREE.Vector3();

  let glow = null; // 中の配線を見ているとき、電流を光らせる関数

  const build = (item, detail, inside = false, more = {}) => {
    const p = { ...window.FaceParts.normalize(item.parts), lefty: Boolean(item.parts.lefty), real: true, skins: true, screws: true, making: inside, flow: inside, ...more };
    const obj = buildInstrument(item.kind, p, detail);
    look.dress(obj);
    glow = inside ? xray(obj, item.kind, p) : glow;
    if (item.kind !== 'kb' && !inside) takeOff(obj, item.kind, p);
    scene.add(obj);
    return obj;
  };
  const drop = (obj) => {
    scene.remove(obj);
    Items.disposeItem(obj);
  };
  /** 全体が収まる距離 */
  const fit = (obj, aspect) => {
    const { size } = obj.userData;
    return Math.max(size.y / 0.57, size.x / (0.57 * aspect), 0.8) + size.z / 2;
  };
  const draw = (yaw, pitch, dist, aspect, target = origin) => {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const flat = Math.cos(pitch) * dist;
    camera.position.set(Math.sin(yaw) * flat, Math.sin(pitch) * dist, Math.cos(yaw) * flat).add(target);
    camera.lookAt(target);
    renderer.render(scene, camera);
  };

  /* 移動と拡大縮小は楽器シミュレーター（instrument_sim.js）と同じ動き。view.zoom は全体が収まる距離に対する倍率 */
  const FAR = 4;
  const zoomTo = (view, dist, base) => {
    view.zoom = base / Math.max(kind === 'kb' ? 0.55 : 0.2, Math.min(Math.max(FAR, base), dist));
  };
  /** 見る点を、視線に沿って楽器の厚みの中央の面へ戻す（見た目は変わらない。次に傾けたときに楽器が飛ばないように） */
  const settle = (view, base) => {
    if (kind === 'kb') return; // 鍵盤は寝かせて置くので、この面には無い
    const { yaw, pitch, target } = view;
    const ahead = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    if (Math.abs(ahead.z) < 0.3) return;
    const by = -target.z / ahead.z;
    if (Math.abs(by) < 1e-6) return;
    target.addScaledVector(ahead, by);
    zoomTo(view, base / view.zoom + by, base);
  };

  return {
    /** rate が 1 より大きいと遠ざかる */
    zoomBy(view, rate, width, height) {
      if (!shown) return;
      const base = fit(shown, width / height);
      zoomTo(view, base / view.zoom * rate, base);
    },
    /** 画面上の移動量（px）だけ、楽器が指について動くようにカメラを平行移動する */
    pan(view, dx, dy, width, height) {
      if (!shown || !height) return;
      const base = fit(shown, width / height);
      const perPx = 2 * (base / view.zoom) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / height;
      camera.updateMatrix();
      view.target.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0), -dx * perPx)
        .addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1), dy * perPx)
        .clampLength(0, shown.userData.fit * 0.6);
      settle(view, base);
    },
    canvas: renderer.domElement,
    camera,
    /** 楽器と同じ所に物を足す（演奏の画面のシールド） */
    add: (object) => { scene.add(object); extra.push(object); },
    shown: () => shown,
    /** 画面の点が、楽器の上か */
    hits(x, y) {
      const mesh = shown?.children[0], box = renderer.domElement.getBoundingClientRect();
      if (!mesh) return false;
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((x - box.left) / box.width * 2 - 1, 1 - (y - box.top) / box.height * 2), camera);
      return ray.intersectObject(mesh, false).length > 0;
    },
    lefty: () => shownLefty,
    /** 楽器のステッカーの画像を読み込む。描く前に呼ぶ */
    load: (item) => stickers.load(item.stickers),
    /** 一覧の画像を作る。プレビュー中の楽器は隠して描き、呼んだ側で描き直す */
    shoot(item) {
      if (shown) shown.visible = false;
      const obj = build(item, item.parts[`${item.kind}Off`] ? 3 : 2); // 部品の無い所の穴は、細かい形だけにある
      stickers.set(item.stickers, Boolean(item.parts.lefty));
      look.set(scene, { gloss: true, light: true }); // 一覧の画像はプレビューの切り替えに関係なく同じ見た目
      renderer.setPixelRatio(1);
      renderer.setSize(360, 480, false);
      draw(0.12, item.kind === 'kb' ? 0.45 : 0.06, fit(obj, 3 / 4), 3 / 4);
      const url = renderer.domElement.toDataURL('image/png');
      drop(obj);
      if (shown) shown.visible = true;
      return url;
    },
    /** 操作の指板に使う、ナットから frets フレットまでの画像（canvas）。shape = 画面での1段の高さ ÷ 指板の幅。呼んだ側で描き直す。弦の無い楽器は null */
    neck(item, shape, frets) {
      if (shown) shown.visible = false;
      const obj = build(item, 3, false, { board: slimOf(item.kind, shape) });
      look.set(scene, { gloss: false, light: true }); // 照り返しで、フレットや弦が読みにくくならないように
      const seen = extra.filter((v) => v.visible);
      for (const v of seen) v.visible = false;
      const image = shootNeck({ renderer, scene, mesh: obj.children[0], lefty: Boolean(item.parts.lefty), frets });
      for (const v of seen) v.visible = true;
      drop(obj);
      if (shown) shown.visible = true;
      return image;
    },
    /** inside = 胴やピックガードを透かして、中の配線を見せる */
    show(item, inside = false) {
      this.hide();
      kind = item.kind;
      shown = build(item, 3, inside);
      shownStickers = item.stickers;
      shownLefty = Boolean(item.parts.lefty);
    },
    hide() {
      if (shown) drop(shown);
      shown = null;
      glow = null;
    },
    /** 中に電装のある楽器か */
    wired: (item) => item.kind !== 'kb' && Boolean(windingOf(window.FaceParts.normalize(item.parts), item.kind)),
    /** カメラを aim(camera) で決めて描く（演奏の画面）。ratio = 1px に描く細かさ */
    paint(width, height, ratio, looks, aim) {
      if (!shown || !width || !height) return;
      const [wide, high] = [width, height].map((v) => Math.floor(v * ratio));
      if (renderer.domElement.width !== wide || renderer.domElement.height !== high) { renderer.setPixelRatio(ratio); renderer.setSize(width, height, false); } // 大きさを決め直すと重いので、変わったときだけ
      stickers.set(shownStickers, shownLefty);
      look.set(scene, looks);
      aim(camera);
      renderer.render(scene, camera);
    },
    /** 電流を光らせる。配線を見ていなければ false */
    flow(now) { glow?.(now); return Boolean(glow); },
    /** プレビューを描く */
    render({ yaw, pitch, zoom, target }, looks, width, height) {
      if (!shown || !width || !height) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2), [wide, high] = [width, height].map((v) => Math.floor(v * ratio));
      if (renderer.domElement.width !== wide || renderer.domElement.height !== high) { renderer.setPixelRatio(ratio); renderer.setSize(width, height, false); } // 弾いている間は何度も描くので、大きさは変わったときだけ決め直す
      stickers.set(shownStickers, shownLefty); // 一覧の画像を作ると入れ替わる
      look.set(scene, looks);
      draw(yaw, pitch, fit(shown, width / height) / zoom, width / height, target);
    },
  };
}

const viewer = createViewer();

/* ----- プレビュー ----- */
const dialog = document.getElementById('igal-view');
const stage = dialog.querySelector('[data-view-stage]');
const view = { yaw: 0.25, pitch: 0.1, zoom: 1, target: new THREE.Vector3() };
const resetBtn = stage.querySelector('[data-view-reset]');
const looks = { gloss: true, light: true }; // 光沢と照明（切り替えは全画面の間だけ出る）
let viewing = null; // プレビュー中の楽器
const homePitch = () => (viewing?.kind === 'kb' ? 0.45 : 0.1);
const resetView = () => {
  Object.assign(view, { yaw: 0.25, pitch: homePitch(), zoom: 1 });
  view.target.set(0, 0, 0);
};
const redraw = () => {
  if (!dialog.open) return;
  viewer.render(view, looks, stage.clientWidth, stage.clientHeight);
  resetBtn.hidden = Math.abs(view.yaw - 0.25) <= 0.01 && Math.abs(view.pitch - homePitch()) <= 0.01
    && Math.abs(view.zoom - 1) <= 0.03 && view.target.length() <= 0.01;
};
const zoomBy = (rate) => viewer.zoomBy(view, rate, stage.clientWidth, stage.clientHeight);
const pan = (dx, dy) => viewer.pan(view, dx, dy, stage.clientWidth, stage.clientHeight);

/* マイギャラリーのメモと公開（自動保存）。保存できたら一覧にも映す */
const memoForm = document.getElementById('isim-memo');
let stale = false; // 管理者が所有者か公開を変えた（一覧の名前・並びは読み直して直す）
if (memoForm) {
  let sent = null;
  memoForm.querySelector('[type="checkbox"][name="exhibit"]')?.addEventListener('change', (e) => {
    // 他人の楽器は非公開にすると管理者が戻せないので確かめる
    if (viewing?.by && viewing.by !== Number(root.dataset.me) && !e.target.checked && !window.confirm('非公開にしますか？')) e.target.checked = true;
  });
  memoForm.autoformHooks = {
    begin: () => { sent = { i: items.indexOf(viewing), memo: memoForm.elements.memo.value.trim(), exhibit: Boolean(memoForm.querySelector('[type="checkbox"][name="exhibit"]')?.checked), showMaker: memoForm.querySelector('[type="checkbox"][name="show_maker"]')?.checked, ...window.suggestOwner(memoForm) }; },
    after: () => {
      const item = items[sent.i];
      item.memo = sent.memo;
      if (item.by && ((sent.holder !== undefined && (String(item.holder ?? '') !== sent.holder || (item.ownerName ?? '') !== sent.ownerName)) || (sent.showMaker !== undefined && sent.showMaker !== item.showMaker) || !sent.exhibit)) stale = true;
      if (sent.holder !== undefined) Object.assign(item, { holder: sent.holder, ownerName: sent.ownerName, showMaker: sent.showMaker });
      document.querySelectorAll(`[data-memo="${sent.i}"]`).forEach((el) => { el.textContent = sent.memo; });
      if (item.exhibit !== undefined) {
        item.exhibit = sent.exhibit;
        document.querySelectorAll(`[data-state="${sent.i}"]`).forEach((el) => {
          el.setAttribute('aria-label', sent.exhibit ? '公開' : '非公開');
          el.querySelector('.icon').textContent = sent.exhibit ? 'lock_open' : 'lock';
        });
      }
      return false;
    },
  };
}
async function fillMemo(item) {
  await window.autoform?.flush(memoForm, { force: true }); // 前の保存が終わる前に欄を入れ替えない
  memoForm.elements.kind.value = item.kind;
  memoForm.elements.parts.value = JSON.stringify(item.parts);
  if (memoForm.elements.by) memoForm.elements.by.value = item.by;
  memoForm.elements.memo.value = item.memo;
  const maker = memoForm.querySelector('[type="checkbox"][name="show_maker"]');
  if (maker) maker.checked = item.showMaker !== false;
  if (memoForm.elements.owner) {
    const input = memoForm.querySelector('[data-suggest-id]');
    window.fillSuggestId(input, item.holder, item.ownerName);
    // 所有者を決めていなければ制作者が所有者。表示だけで、送る値は空のまま（非公開の制作者は本人にだけ出す）
    const own = !item.by || item.by === Number(root.dataset.me);
    if (!item.holder && !item.ownerName) input.value = item.maker ?? (own ? root.dataset.meName : '');
  }
  const exhibit = memoForm.querySelector('[type="checkbox"][name="exhibit"]');
  if (exhibit) exhibit.checked = Boolean(item.exhibit);
  window.autoform?.resync(memoForm);
}

/* ----- 操作の切り替え（楽器シミュレーターと同じ）。ビューは回す・拡大・移動だけ。プレイは弦・つまみ・切り替え・アームに触れる（楽器の上をなぞっても回らない） ----- */
const hears = 'voice' in root.dataset; // 音を出してよい人か（lib/instrument_modules.php の instrument_sound_open）
const MODES = { view: ['ビュー', 'visibility'], play: ['プレイ', 'touch_app'] };
const modeBtn = dialog.querySelector('[data-view-mode]');
const modePop = dialog.querySelector('[data-view-pop]');
let playing = false;
let popTimer = 0;
let player = null, turner = null, arm = null, strings = null; // 音、3D のつまみと切り替え、アーム、弦
const pointers = new Map(); // 回転・移動・拡大縮小に使っている指
if (viewer && hears) {
  player = createPlayer({
    voice: root.dataset.voice, amps: root.dataset.amps,
    touchable: () => playing,
    onFlow: (flow) => { if (viewer.flow(flow)) redraw(); },
    onTurn: () => { turner.sync(); redraw(); },
    onRing: (...note) => strings.ring(...note),
  });
  const touched = { stage, canvas: viewer.canvas, camera: viewer.camera, object: viewer.shown, player, draw: () => redraw() };
  turner = createTurner({ ...touched, lefty: viewer.lefty, active: () => playing });
  arm = createArm({ ...touched, active: () => playing });
  strings = createStrings({ ...touched, beside: () => playing && !pointers.size, onGrab: (id) => { pointers.delete(id); } });
}
function setMode(next) {
  playing = next === 'play';
  if (playing) player.warm();
  const [name, icon] = MODES[next];
  modeBtn.setAttribute('aria-label', `モード: ${name}`);
  modeBtn.title = `モード: ${name}`;
  modeBtn.querySelector('.icon').textContent = icon;
  modePop.textContent = name;
  clearTimeout(popTimer);
  modePop.hidden = true;
}
modeBtn.addEventListener('click', () => {
  setMode(playing ? 'view' : 'play');
  modePop.hidden = false;
  popTimer = setTimeout(() => { modePop.hidden = true; }, 1200);
});

/* ----- 演奏する。全画面の部屋（instrument_room.js）を開く ----- */
const xrayBtn = dialog.querySelector('[data-view-xray]');
let seeing = false;
const showView = () => {
  xrayBtn.hidden = !hears || !viewer.wired(viewing);
  const on = seeing && !xrayBtn.hidden;
  xrayBtn.classList.toggle('is-active', on);
  xrayBtn.setAttribute('aria-pressed', String(on));
  viewer.show(viewing, on);
  turner?.sync();
  arm?.sync();
};
xrayBtn.addEventListener('click', () => { seeing = !seeing; showView(); redraw(); }); // 切り替えても視点（場所・ズーム）は動かさない
const playBtn = dialog.querySelector('[data-view-play]');
const roomNode = document.getElementById('igal-room');
let returning = false; // 部屋を閉じたら、プレビューに戻るか
const room = viewer && roomNode && createRoom({
  root: roomNode, viewer, voice: root.dataset.voice, amps: root.dataset.amps, pedals: root.dataset.pedals, photo: (kind) => roomNode.querySelector(`[data-photo="${kind}"]`)?.dataset.src,
  models: () => items.flatMap((item, i) => (item.kind === 'kb' || isStringless(window.FaceParts.normalize(item.parts), item.kind) ? [] : [{ item, name: item.name || shapeName(item), src: document.querySelector(`img[data-shot="${i}"]`)?.getAttribute('src') }])),
  onClose: (item) => { if (returning) openItem(item); returning = false; },
});
const play = (item) => {
  viewing = item;
  roomNode.setAttribute('aria-label', item.name || shapeName(item));
  room.open(item, window.FaceParts.normalize(item.parts));
};
playBtn.addEventListener('click', () => { returning = true; const item = viewing; dialog.addEventListener('close', () => play(item), { once: true }); dialog.close(); });

const openPreview = (e) => {
  const node = e.target.closest('[data-index]');
  if (!node || !viewer) return;
  const item = items[node.dataset.index];
  if (room && 'play' in root.dataset) play(item); else openItem(item);
};
const memberLink = dialog.querySelector('[data-view-member]');
dialog.querySelector('.modal__title').after(memberLink); // 見出しの横に置く
async function openItem(item) {
  if (memoForm) await fillMemo(item); // 前の楽器の保存が終わってから viewing を替える
  viewing = item;
  dialog.querySelector('.modal__title').textContent = item.name || shapeName(item);
  memberLink.hidden = !item.member;
  if (item.member) memberLink.href = `member?id=${item.member}`;
  const memo = dialog.querySelector('[data-view-memo]');
  if (memo) memo.textContent = item.memo;
  dialog.querySelector('[data-view-maker]').textContent = item.maker ? `制作者: ${item.maker}` : '';
  const disown = dialog.querySelector('[data-view-disown]');
  disown.hidden = !item.held;
  disown.elements.kind.value = item.kind;
  disown.elements.parts.value = JSON.stringify(item.parts);
  const parts = window.FaceParts.normalize(item.parts);
  const stringed = item.kind !== 'kb' && !isStringless(parts, item.kind);
  playBtn.hidden = !room || !stringed;
  modeBtn.hidden = !player || !stringed;
  setMode('view');
  player?.set(parts, stringed ? item.kind : '');
  resetView();
  stage.append(viewer.canvas);
  showView();
  window.openSheet('igal-view');
  redraw();
  viewer.load(item).then(redraw);
}
track.addEventListener('click', openPreview);
document.getElementById('igal-list').addEventListener('click', openPreview);
dialog.addEventListener('close', () => {
  setFull(false);
  pointers.clear();
  lastPinch = 0;
  pinched = false;
  player?.set(null, '');
  viewer?.hide();
  if (memoForm) window.autoform?.flush(memoForm, { force: true }).then(() => { if (stale && !returning && !dialog.open) location.reload(); });
});
resetBtn.addEventListener('click', () => { resetView(); redraw(); });
// シミュレーターに読み込ませる（このタブの中だけ。元の投稿は変わらない）
const copy = async (e) => {
  const link = e.currentTarget;
  const { kind, parts, stickers } = viewing;
  try { sessionStorage.setItem('isim-copy', JSON.stringify({ kind, parts, stickers, mine: link.hasAttribute('data-mine') && !viewing.owned })); } catch { /* 使えない環境では何も読み込まれない */ }
  if (!memoForm) return;
  e.preventDefault(); // 書きかけのメモを保存してから移る
  await window.autoform?.flush(memoForm, { force: true });
  location.href = link.href;
};
for (const link of document.querySelectorAll('[data-view-copy]')) link.addEventListener('click', copy);
new ResizeObserver(redraw).observe(stage);

/* ----- 全画面 ----- */
// 楽器シミュレーターと同じで、画面いっぱいに広げるのは CSS（iPhone は要素の全画面表示ができない）。できる端末ではブラウザのバーも隠す
const fullBtn = stage.querySelector('[data-view-full]');
const isFull = () => stage.classList.contains('is-full');
function setFull(on) {
  if (isFull() === on) return;
  stage.classList.toggle('is-full', on);
  const label = on ? '全画面を終了' : '全画面';
  fullBtn.setAttribute('aria-pressed', String(on));
  fullBtn.setAttribute('aria-label', label);
  fullBtn.title = label;
  fullBtn.querySelector('.icon').textContent = on ? 'fullscreen_exit' : 'fullscreen';
  if (on) stage.requestFullscreen?.().catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
fullBtn.addEventListener('click', () => setFull(!isFull()));
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) setFull(false); });
// 全画面の間の Esc と戻る操作は、モーダルを閉じずに全画面だけを終える
const leaveFull = (e) => {
  if (!isFull()) return;
  e.preventDefault();
  setFull(false);
};
dialog.addEventListener('cancel', leaveFull);
dialog.addEventListener('keydown', (e) => { if (e.key === 'Escape') leaveFull(e); });

stage.querySelector('[data-view-looks]').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-look]');
  if (!btn) return;
  const on = !looks[btn.dataset.look];
  looks[btn.dataset.look] = on;
  btn.classList.toggle('is-active', on);
  btn.setAttribute('aria-pressed', String(on));
  redraw();
});

/* ----- 回転・移動・拡大縮小 ----- */
// 回転: 1本指・左ドラッグ。移動: 2本指・右ドラッグ・ホイールボタンのドラッグ・Shift+ドラッグ。拡大縮小: ピンチ・ホイール
let lastPinch = 0;
let pinched = false; // 2本指にしたら、全部の指が離れるまで回転させない
const spread = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
stage.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button')) return; // つかむとボタンのクリックが届かない
  const still = playing && Boolean(player.strings()) && Math.cos(view.yaw) > 0 && viewer.hits(e.clientX, e.clientY);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button === 1 || e.button === 2 || e.shiftKey, still });
  stage.setPointerCapture(e.pointerId);
  if (pointers.size > 1) pinched = true;
  if (pointers.size === 2) lastPinch = spread();
});
stage.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const dx = e.clientX - prev.x;
  const dy = e.clientY - prev.y;
  pointers.set(e.pointerId, { ...prev, x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const d = spread();
    if (lastPinch > 0 && d > 0) zoomBy(lastPinch / d);
    lastPinch = d;
    pan(dx / 2, dy / 2); // 動いたのは片方の指なので、2本の中点の移動はその半分
  } else if (prev.pan) {
    pan(dx, dy);
  } else if (!pinched && !prev.still) {
    view.yaw -= dx * 0.01;
    view.target.applyAxisAngle(new THREE.Vector3(0, 1, 0), -dx * 0.01); // 移動したあとも、横回転の軸は楽器の中心のまま
    view.pitch = Math.max(-1.2, Math.min(1.2, view.pitch + dy * 0.01));
  }
  redraw();
});
const lift = (e) => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) lastPinch = 0;
  if (!pointers.size) pinched = false;
};
stage.addEventListener('pointerup', lift);
stage.addEventListener('pointercancel', lift);
stage.addEventListener('contextmenu', (e) => e.preventDefault()); // 右ドラッグと長押しでメニューを出さない
stage.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); }); // ホイールボタンの自動スクロールを止める
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoomBy(e.deltaY > 0 ? 1.12 : 0.89);
  redraw();
}, { passive: false });

/* ----- 流す ----- */
let copies = [];
let loop = 0; // 1周の幅。0 = 画面に収まるので流さない
let pos = 0;
let last = null;
let held = false;
let resumeAt = 0;
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** 画面より長いときは同じ並びを足して、切れ目なく回す */
function layout() {
  copies.forEach((node) => node.remove());
  copies = [];
  loop = 0;
  const width = originals.reduce((sum, node) => sum + node.offsetWidth, 0);
  if (width <= root.clientWidth || still.matches) return;
  copies = originals.map((node) => {
    const copy = node.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    copy.querySelector('button').tabIndex = -1;
    return copy;
  });
  track.append(...copies);
  loop = width;
}

function step(now) {
  const dt = last === null ? 0 : Math.min(now - last, 100);
  last = now;
  if (loop) {
    if (held || dialog.open || room?.isOpen() || now < resumeAt || root.matches(':focus-within')) {
      pos = root.scrollLeft % loop; // 手で送った位置から続ける
    } else {
      pos = (pos + dt * 0.04) % loop;
      root.scrollLeft = pos;
    }
  }
  requestAnimationFrame(step);
}

const hold = () => { held = true; };
const release = () => { held = false; resumeAt = performance.now() + 1500; };
root.addEventListener('pointerdown', hold);
addEventListener('pointerup', release);
addEventListener('pointercancel', release);
root.addEventListener('touchstart', hold, { passive: true });
root.addEventListener('touchend', release);
root.addEventListener('wheel', () => { resumeAt = performance.now() + 1500; }, { passive: true });
root.addEventListener('mouseenter', hold);
root.addEventListener('mouseleave', release);
new ResizeObserver(layout).observe(root);
still.addEventListener('change', layout);
requestAnimationFrame(step);

/* 絵は、サーバーに残してあれば HTML にもう入っている。無い楽器だけを描いて、描いた絵を残してもらう（lib/instrument_shot.php） */
const waiting = items.flatMap((item, i) => (item.shot ? [] : [i]));
let drawing = false;
async function next() {
  if (!viewer || drawing || !waiting.length) return;
  if (room?.isOpen()) { setTimeout(next, 500); return; } // 演奏の画面と canvas を取り合わない
  drawing = true;
  const i = waiting.shift();
  await viewer.load(items[i]);
  const url = viewer.shoot(items[i]);
  redraw();
  document.querySelectorAll(`img[data-shot="${i}"]`).forEach((img) => { img.src = url; });
  if (items[i].save) keep(items[i].save, url);
  drawing = false;
  requestAnimationFrame(next);
}
function keep(key, url) {
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const body = new FormData();
  body.append('key', key);
  body.append('image', new Blob([bytes], { type: 'image/png' }), 'shot.png');
  fetch('api_instrument_shot.php', { method: 'POST', headers: { 'X-CSRF-Token': csrfToken() }, body }).catch(() => {}); // 残せなくても、次に開いた人が描く
}
// 残してある絵が読めなければ、ここで描く
items.forEach((item, i) => {
  const img = item.shot && document.querySelector(`img[data-shot="${i}"]`);
  if (!img) return;
  const lost = () => { waiting.push(i); next(); };
  if (img.complete && !img.naturalWidth) lost(); else img.addEventListener('error', lost, { once: true });
});
next();
