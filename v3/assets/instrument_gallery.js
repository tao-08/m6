/* ギャラリー（instrument_gallery.php）。楽器を画像にして、横にゆっくり流す。触っている間は止まる */
import * as THREE from './toon/vendor/three.module.js';
import * as Items from './face_items.js';
import { paint } from './face_shapes.js';
import { toonSkins } from './instrument_surface.js';
import { buildInstrument } from './instrument_build.js';

const root = document.getElementById('igal');
const track = root.querySelector('.igal__track');
const items = JSON.parse(root.dataset.items);
const originals = [...track.children];

/* ----- 画像にする（canvas は画面に出さず、1本ずつ描く） ----- */
function createShooter() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch (e) {
    console.error(e);
    return null;
  }
  renderer.setSize(360, 480, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#b8b4c8', 1.2));
  const light = new THREE.DirectionalLight('#fffaf0', 1.3);
  light.position.set(1.5, 1.8, 2.5);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(34, 3 / 4, 0.05, 20);
  // 木目・加工・柄はシミュレーターと同じ描き方。ステッカーは保存しないので、透明の板を渡す
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  blank.needsUpdate = true;
  const dress = toonSkins(paint, { front: { value: blank }, back: { value: blank } });
  return (item) => {
    const p = { ...window.FaceParts.normalize(item.parts), skins: true, screws: Boolean(item.parts.screws) };
    const obj = buildInstrument(item.kind, p, 2);
    dress(obj);
    scene.add(obj);
    const { size } = obj.userData;
    const d = Math.max(size.y / 0.57, size.x / 0.43, 0.8) + size.z / 2;
    camera.position.set(d * 0.12, d * 0.06, d);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');
    scene.remove(obj);
    Items.disposeItem(obj);
    return url;
  };
}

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
    return copy;
  });
  track.append(...copies);
  loop = width;
}

function step(now) {
  const dt = last === null ? 0 : Math.min(now - last, 100);
  last = now;
  if (loop) {
    if (held || now < resumeAt || root.matches(':focus-visible')) {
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

const shoot = createShooter();
let i = 0;
(function next() {
  if (!shoot || i >= items.length) return;
  const url = shoot(items[i]);
  originals[i].querySelector('img').src = url;
  if (copies[i]) copies[i].querySelector('img').src = url;
  i += 1;
  requestAnimationFrame(next);
})();
