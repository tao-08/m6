/* ギャラリー（instrument_gallery.php）。楽器をリアルモードの画像にして、横にゆっくり流す。触っている間は止まる。
 * 押すと、回して見られるプレビューを開く */
import * as THREE from './toon/vendor/three.module.js';
import * as Items from './face_items.js';
import { createReal } from './instrument_real.js';
import { buildInstrument } from './instrument_build.js';
import { createStickerView } from './instrument_stickers.js';

const root = document.getElementById('igal');
const track = root.querySelector('.igal__track');
const items = JSON.parse(root.dataset.items);
const originals = [...track.children];

/* ----- 3D（canvas は1つ。画像づくりとプレビューで使い回す） ----- */
function createViewer() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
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

  const build = (item, detail) => {
    const p = { ...window.FaceParts.normalize(item.parts), lefty: Boolean(item.parts.lefty), real: true, skins: true, screws: true };
    const obj = buildInstrument(item.kind, p, detail);
    look.dress(obj);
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
  const draw = (yaw, pitch, dist, aspect) => {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const flat = Math.cos(pitch) * dist;
    camera.position.set(Math.sin(yaw) * flat, Math.sin(pitch) * dist, Math.cos(yaw) * flat);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  };

  return {
    canvas: renderer.domElement,
    /** 楽器のステッカーの画像を読み込む。描く前に呼ぶ */
    load: (item) => stickers.load(item.stickers),
    /** 一覧の画像を作る。プレビュー中の楽器は隠して描き、呼んだ側で描き直す */
    shoot(item) {
      if (shown) shown.visible = false;
      const obj = build(item, 2);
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
    show(item) {
      shown = build(item, 3);
      shownStickers = item.stickers;
      shownLefty = Boolean(item.parts.lefty);
    },
    hide() {
      if (shown) drop(shown);
      shown = null;
    },
    /** プレビューを描く。zoom が大きいほど近い */
    render(yaw, pitch, zoom, looks, width, height) {
      if (!shown || !width || !height) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      stickers.set(shownStickers, shownLefty); // 一覧の画像を作ると入れ替わる
      look.set(scene, looks);
      draw(yaw, pitch, fit(shown, width / height) / zoom, width / height);
    },
  };
}

const viewer = createViewer();

/* ----- プレビュー ----- */
const dialog = document.getElementById('igal-view');
const stage = dialog.querySelector('[data-view-stage]');
const view = { yaw: 0.25, pitch: 0.1, zoom: 1 };
const looks = { gloss: true, light: true }; // 光沢と照明（切り替えは全画面の間だけ出る）
let viewing = null; // プレビュー中の楽器
const redraw = () => { if (dialog.open) viewer.render(view.yaw, view.pitch, view.zoom, looks, stage.clientWidth, stage.clientHeight); };
const zoomBy = (rate) => { view.zoom = Math.max(0.6, Math.min(3, view.zoom * rate)); };

track.addEventListener('click', (e) => {
  const node = e.target.closest('.igal__item');
  if (!node || !viewer) return;
  const item = items[[...track.children].indexOf(node) % items.length];
  viewing = item;
  dialog.querySelector('.modal__title').textContent = item.name;
  dialog.querySelector('[data-view-memo]').textContent = item.memo;
  Object.assign(view, { yaw: 0.25, pitch: item.kind === 'kb' ? 0.45 : 0.1, zoom: 1 });
  stage.append(viewer.canvas);
  viewer.show(item);
  window.openSheet('igal-view');
  redraw();
  viewer.load(item).then(redraw);
});
dialog.addEventListener('close', () => {
  setFull(false);
  viewer?.hide();
});
// シミュレーターに読み込ませる（このタブの中だけ。元の投稿は変わらない）
dialog.querySelector('[data-view-copy]').addEventListener('click', () => {
  try { sessionStorage.setItem('isim-copy', JSON.stringify({ kind: viewing.kind, parts: viewing.parts, stickers: viewing.stickers })); } catch { /* 使えない環境では何も読み込まれない */ }
});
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

const pointers = new Map();
stage.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button')) return; // つかむとボタンのクリックが届かない
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
  if (other) { // 2本指は拡大・縮小
    const before = Math.hypot(prev.x - other.x, prev.y - other.y);
    if (before > 0) zoomBy(Math.hypot(e.clientX - other.x, e.clientY - other.y) / before);
  } else {
    view.yaw -= (e.clientX - prev.x) * 0.01;
    view.pitch = Math.max(-1.2, Math.min(1.2, view.pitch + (e.clientY - prev.y) * 0.01));
  }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  redraw();
});
const lift = (e) => pointers.delete(e.pointerId);
stage.addEventListener('pointerup', lift);
stage.addEventListener('pointercancel', lift);
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoomBy(e.deltaY > 0 ? 0.89 : 1.12);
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
    if (held || dialog.open || now < resumeAt || root.matches(':focus-within')) {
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

let i = 0;
(async function next() {
  if (!viewer || i >= items.length) return;
  await viewer.load(items[i]);
  const url = viewer.shoot(items[i]);
  redraw();
  originals[i].querySelector('img').src = url;
  if (copies[i]) copies[i].querySelector('img').src = url;
  i += 1;
  requestAnimationFrame(next);
})();
