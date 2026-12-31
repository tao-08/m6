/*
 * 組み立てモードの加工の動きが分け合う道具: 3D の部品づくり、前に出した道具の抜き、音
 * fx.cover() の絵は 3D の上に重なるので、道具（fx.props）は punch() で抜かないと絵の下に隠れる
 */
import * as THREE from './toon/vendor/three.module.js';
import { MM } from './guitar_rules.js';

export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const smooth = (t) => { const k = clamp(t); return k * k * (3 - 2 * k); };
export const mix = (a, b, k) => a + (b - a) * k;
export const pick = (list) => list[Math.floor(Math.random() * list.length)];

/* ----- 3D の部品。寸法は mm。punch() が輪郭を凸な形として抜くので、くぼんだ形は凸な部品に分けて作る ----- */
export const STEEL = { color: '#c9ccd0', roughness: 0.28, metalness: 0.9 };
const made = (geometry, look) => {
  geometry.scale(MM, MM, MM);
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial(look));
};
/** 箱。at = 中心 */
export const box = ([w, h, d], look, [x, y, z] = [0, 0, 0]) => made(new THREE.BoxGeometry(w, h, d).translate(x, y, z), look);
/** y 向きの丸棒。from〜to の高さで、太さが r0 から r1 に変わる */
export const rod = (from, to, r0, r1, look) => made(new THREE.CylinderGeometry(r1, r0, to - from, 20).translate(0, (from + to) / 2, 0), look);
/** 輪郭 [[x, y], …] を z 向きに厚くした板 */
export const plate = (points, thick, look) => made(new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2), look);
export const group = (...parts) => new THREE.Group().add(...parts);

/** 見ている側。1 = 表、-1 = 裏。近いほうが大きく写ることから決める */
export function facing({ project }) {
  const span = (z) => { const [a, b] = [project([0, 0, z]), project([0.05, 0, z])]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  return span(0.1) > span(-0.1) ? 1 : -1;
}
/** at の近くでの、1mm の画面の長さ */
export function pixels({ project }, [x, y, z]) {
  const [a, b] = [project([x, y - 0.02, z]), project([x, y + 0.02, z])];
  return Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.04 * MM;
}

const cornersOf = (geometry) => {
  const { position } = geometry.attributes;
  const seen = new Map();
  for (let i = 0; i < position.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(position, i);
    seen.set(v.toArray().map((n) => Math.round(n * 1e6)).join(), v);
  }
  return [...seen.values()];
};
const hullOf = (points) => {
  const sorted = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1 && (out.at(-1)[0] - out.at(-2)[0]) * (p[1] - out.at(-2)[1]) <= (out.at(-1)[1] - out.at(-2)[1]) * (p[0] - out.at(-2)[0])) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.toReversed())];
};
/** ctx の、道具（object の中の部品）が写る所を透明にして、下の 3D を見せる */
export function punch(fx, object, ctx = fx.over) {
  fx.props.updateMatrixWorld(true);
  const back = new THREE.Matrix4().copy(fx.props.matrixWorld).invert();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000';
  object.traverseVisible((mesh) => {
    if (!mesh.isMesh) return;
    const toInner = new THREE.Matrix4().multiplyMatrices(back, mesh.matrixWorld);
    const v = new THREE.Vector3();
    const hull = hullOf((mesh.userData.corners ||= cornersOf(mesh.geometry)).map((p) => fx.project(v.copy(p).applyMatrix4(toInner).toArray())));
    trace(ctx, hull);
    ctx.fill();
  });
  ctx.globalCompositeOperation = 'source-over';
}
export function trace(ctx, points) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

/** 絵の色を読む。(x, y) は画面の点。外なら透明 */
export function reader(image, w, h) {
  const ctx = Object.assign(document.createElement('canvas'), { width: Math.ceil(w / 2), height: Math.ceil(h / 2) }).getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height);
  const { data, width, height } = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  return (x, y) => {
    const [px, py] = [Math.floor(x / 2), Math.floor(y / 2)];
    if (px < 0 || py < 0 || px >= width || py >= height) return [0, 0, 0, 0];
    const at = (py * width + px) * 4;
    return [data[at], data[at + 1], data[at + 2], data[at + 3]];
  };
}

/** 道具を見せられない向き（真横など）のとき。変える前の絵を薄くして入れ替える */
export const dissolve = ({ over: ctx, before }) => ({
  length: 320,
  frame(t, k) {
    ctx.globalCompositeOperation = 'copy';
    ctx.globalAlpha = 1 - k;
    ctx.drawImage(before, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  },
});

/**
 * 音。hiss = こする音・吹く音（雑音を freq のあたりだけ通す）、ping = 短い高い音。at = 今から何秒あと。
 * 途中で飛ばしたら stop() で止める。audio が null なら何もしない
 */
export function noises(audio) {
  if (!audio) return { hiss() {}, ping() {}, stop() {} };
  const out = audio.createGain();
  out.gain.value = 2.5; // 画面ごとに全部の音を同じ倍率で上げる（音どうしの差は変えない）
  out.connect(audio.destination);
  const buffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const shape = (length, loud, at, attack) => {
    const from = audio.currentTime + at;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, from);
    gain.gain.exponentialRampToValueAtTime(loud, from + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, from + length);
    gain.connect(out);
    return [gain, from];
  };
  return {
    hiss({ length, freq, q = 0.8, loud = 0.05, at = 0, attack = length * 0.2 }) {
      const [gain, from] = shape(length, loud, at, attack);
      const filter = Object.assign(audio.createBiquadFilter(), { type: 'bandpass' });
      filter.frequency.value = freq;
      filter.Q.value = q;
      const source = Object.assign(audio.createBufferSource(), { buffer, loop: true });
      source.connect(filter).connect(gain);
      source.start(from, Math.random());
      source.stop(from + length);
    },
    ping({ length = 0.06, freq, loud = 0.04, at = 0 }) {
      const [gain, from] = shape(length, loud, at, 0.002);
      const source = audio.createOscillator();
      source.frequency.setValueAtTime(freq, from);
      source.frequency.exponentialRampToValueAtTime(freq * 0.6, from + length);
      source.connect(gain);
      source.start(from);
      source.stop(from + length);
    },
    stop() { out.disconnect(); },
  };
}
