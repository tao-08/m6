// 人物と楽器の見た目だけを持つ。試合の計算は読むだけで、何も書き戻さない。
import * as THREE from './vendor/three.module.js';

const { Vector3: V3, Quaternion, Matrix4, Euler, MathUtils } = THREE;
const { clamp, lerp, smoothstep } = MathUtils;
const v = (x = 0, y = 0, z = 0) => new V3(x, y, z);
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

// ---------- 骨 ----------
// [名前, 親, 立ち姿での位置]
const BONES = [
  ['hips', null, v(0, 0.66, 0)], ['spine', 'hips', v(0, 0.76, 0)], ['chest', 'spine', v(0, 0.9, 0)],
  ['neck', 'chest', v(0, 1.075, 0)], ['head', 'neck', v(0, 1.115, 0)],
  ['armL', 'chest', v(0.15, 1.02, 0)], ['foreL', 'armL', v(0.215, 0.81, 0)], ['handL', 'foreL', v(0.248, 0.6, 0)],
  ['armR', 'chest', v(-0.15, 1.02, 0)], ['foreR', 'armR', v(-0.215, 0.81, 0)], ['handR', 'foreR', v(-0.248, 0.6, 0)],
  ['legL', 'hips', v(0.082, 0.64, 0)], ['shinL', 'legL', v(0.09, 0.37, 0.006)], ['footL', 'shinL', v(0.095, 0.1, 0)],
  ['legR', 'hips', v(-0.082, 0.64, 0)], ['shinR', 'legR', v(-0.09, 0.37, 0.006)], ['footR', 'shinR', v(-0.095, 0.1, 0)],
  ['hairA', 'head', v(0, 1.45, -0.2)], ['hairB', 'hairA', v(0, 1.25, -0.29)],
  ['cord', 'chest', v(0, 1.04, 0.1)],
  ['gear', 'chest', v(0, 0.9, 0)],
];
const B = Object.fromEntries(BONES.map(([n], i) => [n, i]));
const bonePos = (n) => BONES[B[n]][2];
const HEAD = v(0, 1.33, 0.005);
const DROP = HEAD.y - 1.375; // 頭に付く小物の高さ合わせ

// ---------- 形の道具 ----------
// 複数の部品を1つの geometry にまとめる。描画回数を増やさないため
function createBuilder() {
  const pos = [], nor = [], onor = [], col = [], uv = [], si = [], sw = [], fx = [], idx = [];
  const white = [8 / 1024, 1 - 8 / 1024];
  function add(geo, o = {}) {
    if (o.matrix) geo.applyMatrix4(o.matrix);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const p = geo.attributes.position, n = geo.attributes.normal, t = geo.attributes.uv;
    const base = pos.length / 3;
    const c = new THREE.Color(o.color ?? '#ffffff');
    const gloss = o.gloss ?? (o.color && SKINS.includes(o.color) ? -1 : 0);
    // 同じ位置の法線を平均しておくと、角で輪郭線が割れない
    const smooth = new Map();
    const key = (i) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    for (let i = 0; i < p.count; i++) {
      const k = key(i);
      if (!smooth.has(k)) smooth.set(k, v());
      smooth.get(k).add(v(n.getX(i), n.getY(i), n.getZ(i)));
    }
    const at = v();
    for (let i = 0; i < p.count; i++) {
      at.fromBufferAttribute(p, i);
      pos.push(at.x, at.y, at.z);
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      const s = smooth.get(key(i)).normalize();
      onor.push(s.x, s.y, s.z);
      const cc = o.colorAt ? new THREE.Color(o.colorAt(at)) : c;
      col.push(cc.r, cc.g, cc.b);
      if (o.rect) {
        const [x, y, w, h] = o.rect;
        uv.push((x + t.getX(i) * w) / 1024, 1 - (y + (1 - t.getY(i)) * h) / 1024);
      } else uv.push(...white);
      const bone = typeof o.bone === 'function' ? o.bone(at, i) : o.bone ?? 0;
      if (typeof bone === 'number') { si.push(bone, 0, 0, 0); sw.push(1, 0, 0, 0); }
      else { si.push(bone[0], bone[1], 0, 0); sw.push(1 - bone[2], bone[2], 0, 0); }
      // x: 輪郭線の太さ、y: 1=髪 2=金属、z: 頭の中心からの高さ(髪の光の帯)
      fx.push(o.outlineAt ? o.outlineAt(at) : o.outline ?? 1, gloss, at.y - HEAD.y);
    }
    if (geo.index) for (const i of geo.index.array) idx.push(base + i);
    else for (let i = 0; i < p.count; i++) idx.push(base + i);
    geo.dispose();
  }
  function build() {
    const g = new THREE.BufferGeometry();
    const set = (name, data, n, Type = THREE.Float32BufferAttribute) => g.setAttribute(name, new Type(data, n));
    set('position', pos, 3); set('normal', nor, 3); set('onormal', onor, 3); set('color', col, 3); set('uv', uv, 2);
    set('skinIndex', si, 4, THREE.Uint16BufferAttribute); set('skinWeight', sw, 4); set('fx', fx, 3);
    g.setIndex(idx);
    return g;
  }
  return { add, build, count: () => pos.length / 3 };
}

// 断面(楕円)を並べてつないだ管。rings: {p, rx, rz}。out は断面の「厚み」の向き
function loft(rings, sides = 8, out = v(0, 0, 1), caps = [true, true]) {
  const pos = [], uv = [], idx = [];
  const t = v(), side = v(), front = v();
  rings.forEach((r, i) => {
    t.subVectors(rings[Math.min(i + 1, rings.length - 1)].p, rings[Math.max(i - 1, 0)].p).normalize();
    side.crossVectors(t, r.out || out).normalize();
    front.crossVectors(side, t);
    for (let k = 0; k <= sides; k++) {
      const a = (k % sides) / sides * Math.PI * 2;
      const c = Math.cos(a) * r.rx, s = Math.sin(a) * r.rz;
      pos.push(r.p.x + side.x * c + front.x * s, r.p.y + side.y * c + front.y * s, r.p.z + side.z * c + front.z * s);
      uv.push(k / sides, 1 - i / (rings.length - 1));
    }
  });
  const w = sides + 1;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * w + k;
      idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
    }
  }
  // 両端をふさぐ
  for (const [i, flip] of [[0, false], [rings.length - 1, true]]) {
    if (!caps[flip ? 1 : 0]) continue;
    const c = pos.length / 3, p = rings[i].p;
    pos.push(p.x, p.y, p.z);
    uv.push(0.5, i ? 0 : 1);
    for (let k = 0; k < sides; k++) {
      const a = i * w + k;
      idx.push(...(flip ? [c, a + 1, a] : [c, a, a + 1]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // 継ぎ目の2列は法線をそろえないと縦筋が出る
  const n = g.attributes.normal;
  for (let i = 0; i < rings.length; i++) {
    const a = i * w, b = a + sides;
    const s = v().fromBufferAttribute(n, a).add(v().fromBufferAttribute(n, b)).normalize();
    n.setXYZ(a, s.x, s.y, s.z); n.setXYZ(b, s.x, s.y, s.z);
  }
  return g;
}

// uv の格子を関数で曲げた面。f(u, v) が点を返す
function surface(nu, nv, f) {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv);
  const p = g.attributes.position, t = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const q = f(t.getX(i), t.getY(i));
    p.setXYZ(i, q.x, q.y, q.z);
  }
  g.computeVertexNormals();
  return g;
}

const mat = (p, r = v(), s = v(1, 1, 1)) => new Matrix4().compose(p, new Quaternion().setFromEuler(new Euler(r.x, r.y, r.z)), s);
const ball = (c, rx, ry, rz, ws = 8, hs = 6) => new THREE.SphereGeometry(1, ws, hs).applyMatrix4(mat(c, v(), v(rx, ry, rz)));
const cyl = (a, b, ra, rb = ra, sides = 6, open = false) => {
  const d = v().subVectors(b, a), g = new THREE.CylinderGeometry(rb, ra, d.length(), sides, 1, open);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(v(0, 1, 0), d.normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
};
const block = (c, sx, sy, sz, r) => new THREE.BoxGeometry(sx, sy, sz).applyMatrix4(mat(c, r));

// ---------- 頭 ----------
// 方位 az(0が正面)、仰角 el の頭の表面。頭の中心からの相対
function headPoint(az, el, scale = 1) {
  const ce = Math.cos(el);
  let x = Math.sin(az) * ce * 0.215, y = Math.sin(el) * 0.21, z = Math.cos(az) * ce * 0.205;
  if (el < 0) {
    const k = -Math.sin(el);
    x *= 1 - 0.3 * k ** 1.8; // あご先へ絞る
    if (z > 0) z *= 1 - 0.04 * k * k;
  }
  const da = Math.atan2(Math.sin(az), Math.cos(az));
  z += 0.014 * Math.exp(-((da / 0.09) ** 2 + ((el + 0.34) / 0.08) ** 2)); // 鼻
  return v(x, y, z).multiplyScalar(scale);
}
const onHead = (az, el, scale = 1) => headPoint(az, el, scale).add(HEAD);

// 髪の生え際。方位ごとの一番低い仰角
const HAIRLINE = [[0, 0.55], [0.7, 0.45], [1.25, 0.12], [1.7, -0.02], [2.3, -0.55], [Math.PI, -0.62]];
function table(t, x) {
  let i = 1;
  while (i < t.length - 1 && t[i][0] < x) i++;
  const [x0, y0] = t[i - 1], [x1, y1] = t[i];
  return lerp(y0, y1, clamp((x - x0) / (x1 - x0), 0, 1));
}
function shell(add, scale, line, o, top = 0, cols = 26, rows = 8) {
  add(surface(cols, rows, (u, w) => {
    const az = (u - 0.5) * Math.PI * 2;
    const low = table(line, Math.abs(az));
    const el = lerp(low, Math.PI / 2, w);
    const q = onHead(az, el, w === 0 ? 1.012 : Math.max(scale, 1.03));
    q.y += top * w * w;
    return q;
  }), o);
}

// 先細りの曲がった髪の束。points は根元から毛先
function strand(add, points, width, o, thick = width * 0.6, segs = 6) {
  const curve = new THREE.CatmullRomCurve3(points);
  const rings = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, p = curve.getPoint(t);
    const s = i === segs ? 0.04 : Math.sin(Math.PI * (0.22 + 0.7 * t)) * (1 - t * 0.35);
    rings.push({ p, rx: width * s, rz: thick * s, out: v().subVectors(p, HEAD).normalize() });
  }
  add(loft(rings, 5), { gloss: 1, bone: B.head, outline: 0.8, ...o });
}
// 頭の表面に沿った束。[方位, 仰角, 浮かせ量]
const lock = (add, path, width, o, thick, segs) => strand(add, path.map(([a, e, l]) => onHead(a, e, 1 + l)), width, o, thick, segs);

// 毎回同じ形になる、ばらつきの値
const jitter = (i) => { const x = Math.sin(i * 91.7 + 3.1) * 4375.85; return x - Math.floor(x); };
const tone = (color, k) => '#' + new THREE.Color(color).multiplyScalar(k).getHexString();

// つむじから流れる後ろ髪を1層ぶん作る。毛先の長さと向きをそろえない
function mane(add, color, { from, to, count, spread, width, lift, flip = 0, seed }) {
  for (let i = 0; i < count; i++) {
    const r = jitter(seed + i), r2 = jitter(seed + i + 40);
    const a = Math.PI + (i / (count - 1) - 0.5) * 2 * spread + (r - 0.5) * 0.22;
    const root = Math.PI + (a - Math.PI) * 0.35 + 0.25;
    const end = to + (r2 - 0.5) * 0.3;
    const bend = a + (r2 - 0.5) * 0.35;
    lock(add, [
      [root, from, 0.02], [lerp(root, a, 0.65), lerp(from, end, 0.35), lift], [a + 0.08, lerp(from, end, 0.72), lift * 1.05], [bend + 0.1, end, lift * 0.75 + flip * (0.4 + r)],
    ], width * (0.8 + r * 0.45), { color: tone(color, 0.9 + r2 * 0.22) }, width * 0.55, 6);
  }
}

// ---------- 胴 ----------
// [高さ, 横の半径, 前後の半径, 前後のずれ]。胸は前へ、腰はくびれる
const TORSO = [[0.57, 0.126, 0.096, 0], [0.62, 0.126, 0.096, 0], [0.68, 0.114, 0.088, 0], [0.73, 0.106, 0.082, -0.002], [0.78, 0.101, 0.079, -0.004], [0.85, 0.116, 0.091, 0.002], [0.92, 0.138, 0.105, 0.008], [0.975, 0.151, 0.104, 0.005], [1.025, 0.149, 0.093, 0], [1.058, 0.128, 0.08, -0.002], [1.082, 0.092, 0.067, -0.002], [1.1, 0.052, 0.048, 0]];
const column = (i) => TORSO.map((r) => [r[0], r[i]]);
const RX = column(1), RZ = column(2), ZO = column(3);
function torsoBone(p) {
  if (p.y < 0.66) {
    // 裾は太ももに少し引かれる。脚を上げても突き抜けにくくする
    const w = 0.55 * smoothstep(0.66 - p.y, 0, 0.07) * smoothstep(Math.abs(p.x), 0.01, 0.08);
    return [B.hips, p.x > 0 ? B.legL : B.legR, w];
  }
  if (p.y < 0.76) return [B.hips, B.spine, smoothstep(p.y, 0.68, 0.76)];
  return [B.spine, B.chest, smoothstep(p.y, 0.76, 0.94)];
}
// 胴の表面の点。a は正面が0、背中がπ。fit は太さ(数か高さの関数)
function onTorso(y, a, fit, lift = 0.004) {
  const k = typeof fit === 'function' ? fit(y) : fit;
  return v(Math.sin(a) * (table(RX, y) * k + lift), y, Math.cos(a) * (table(RZ, y) * k + lift) + table(ZO, y));
}
function torsoPatch(add, y0, y1, a0, a1, fit, o, nu = 10, nv = 8) {
  add(surface(nu, nv, (u, w) => onTorso(lerp(y0, y1, w), lerp(a0, a1, u), fit, 0.005)), { bone: torsoBone, outline: 0, ...o });
}
// 服のしわ。表面に沿った細い影の線
function crease(add, fit, color, points) {
  const rings = points.map(([y, a], i) => {
    const p = onTorso(y, a, fit, 0.001);
    const w = i === 0 || i === points.length - 1 ? 0.0008 : 0.0042;
    return { p, rx: w, rz: 0.0025, out: v(p.x, 0, p.z).normalize() };
  });
  add(loft(rings, 4), { color, bone: torsoBone, outline: 0 });
}

// ---------- 10人の見た目 ----------
// 名前は settings.js の AVATARS。body は服の型で、5人目からは最初の4人の型を使い回す
const LOOKS = [
  { hair: '#2a2730', iris: ['#5b3416', '#c98a3c'], brow: '#1d1a22', pants: '#2b2b35', shoe: '#33323f', sole: '#f1ece2', puff: 1.1 },
  { hair: '#4d2c20', iris: ['#1f5a3a', '#78c678'], brow: '#3a2018', pants: '#2c3150', shoe: '#f3efe8', sole: '#c9b79a', puff: 1.07 },
  { hair: '#c3c6d2', iris: ['#4a2f6e', '#b08be0'], brow: '#8d90a0', pants: '#77706a', shoe: '#2d2a33', sole: '#e8e0cf', puff: 1.16 },
  { hair: '#d9bd84', iris: ['#7a2733', '#e0786a'], brow: '#9a7a48', pants: '#5d6675', shoe: '#6b4128', sole: '#2e2420', puff: 1.02 },
  { body: 1, hair: '#e88fb4', iris: ['#1f5f7a', '#6fd0dc'], brow: '#b0607f', pants: '#4a3558', shoe: '#fbe3ea', sole: '#b98aa0', puff: 1.07 },
  { body: 3, hair: '#c43d2c', iris: ['#4a3a10', '#e0b23c'], brow: '#7c2418', pants: '#33383f', shoe: '#2b2b30', sole: '#d8d2c4', puff: 1.02 },
  { body: 2, hair: '#2f3f6e', iris: ['#2a3f8a', '#86a8f0'], brow: '#232f54', pants: '#e6dfd0', shoe: '#8a5a3c', sole: '#f1ece2', puff: 1.16 },
  { body: 0, hair: '#30231f', iris: ['#3c2a1c', '#a8743c'], brow: '#241a16', pants: '#5a5f45', shoe: '#f3efe8', sole: '#3a3a40', puff: 1.1, skin: '#c78e66' },
  { body: 2, alien: true, hair: '#8fd39a', iris: ['#111111', '#333333'], brow: '#8fd39a', pants: '#b9c0cf', shoe: '#7d86a0', sole: '#e6ecf5', puff: 1.08, skin: '#9fe0a8' },
  { body: 2, hair: '#f1efea', iris: ['#4a4038', '#9a8a70'], brow: '#f4f2ee', pants: '#cfc4a8', shoe: '#8a6a44', sole: '#5a4028', puff: 1.12, skin: '#f0cba8' },
];
const SKIN = '#ffe2c6', SKINS = [SKIN, ...LOOKS.map((l) => l.skin)], INK = '#2b2036';

// ---------- 絵 ----------
function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}
function texture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function line(g, color, width, draw) {
  g.strokeStyle = color; g.lineWidth = width; g.lineCap = g.lineJoin = 'round';
  g.beginPath(); draw(); g.stroke();
}
function oval(g, color, x, y, rx, ry) {
  g.fillStyle = color;
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
}

// 表情4つを 2x2 に並べる。first=0 は通常・まばたき・力み・被弾、4 は勝ち・負け・引き分け
function faceTexture(look, first = 0) {
  const L = LOOKS[look];
  const [c, g] = canvas(1024);
  for (let cell = 0; cell < 4; cell++) {
    const face = first + cell;
    g.save();
    g.translate((cell % 2) * 512, Math.floor(cell / 2) * 512);
    for (const s of [-1, 1]) {
      const x = 256 + s * 92, y = 284;
      const blush = g.createRadialGradient(x + s * 40, 352, 2, x + s * 40, 352, 42);
      blush.addColorStop(0, 'rgba(255,110,110,0.45)'); blush.addColorStop(1, 'rgba(255,110,110,0)');
      g.fillStyle = blush; g.fillRect(x + s * 40 - 45, 310, 90, 85);
      const hard = face === 2;
      // 眉。仙人は太く垂れる
      if (!L.alien) line(g, L.brow, look === 9 ? 24 : 11, () => {
        const inner = hard ? 222 : face === 3 || face === 5 ? 188 : face === 4 || face === 6 ? 192 : 206;
        const outer = hard ? 196 : face === 3 || face === 5 ? 218 : face === 4 || face === 6 ? 192 : 204;
        g.moveTo(x - s * 36, inner); g.quadraticCurveTo(x, (inner + outer) / 2 - 12, x + s * 40, outer);
      });
      if (face === 1) {
        line(g, INK, 13, () => { g.moveTo(x - 42, y + 6); g.quadraticCurveTo(x, y + 30, x + 42, y + 6); });
        continue;
      }
      if (face === 4) {
        line(g, INK, 15, () => { g.moveTo(x - 42, y + 22); g.quadraticCurveTo(x, y - 30, x + 42, y + 22); });
        continue;
      }
      if (face === 5) {
        line(g, INK, 13, () => { g.moveTo(x - s * 40, y + 4); g.quadraticCurveTo(x, y + 26, x + s * 44, y + 20); });
        line(g, INK, 6, () => { g.moveTo(x + s * 38, y + 22); g.lineTo(x + s * 54, y + 34); });
        continue;
      }
      if (face === 3) {
        line(g, INK, 14, () => { g.moveTo(x + s * 34, y - 30); g.lineTo(x - s * 24, y); g.lineTo(x + s * 34, y + 28); });
        continue;
      }
      if (L.alien) {
        // 白目のない、つり上がった大きな目
        g.save(); g.translate(x + s * 8, y - 6); g.rotate(-s * (hard ? 0.62 : 0.42));
        oval(g, INK, 0, 0, 70, hard ? 34 : 50); oval(g, '#0d0a18', 0, 0, 62, hard ? 27 : 43);
        g.restore();
        oval(g, 'rgba(120,150,255,0.35)', x + s * 6, y + 20, 26, 11);
        oval(g, '#ffffff', x - 12, y - 24, 13, 15); oval(g, '#ffffff', x + 20, y + 12, 6, 7);
        continue;
      }
      const top = hard ? y - 30 : y - 52;
      g.save();
      g.beginPath();
      g.moveTo(x - 43, y - 6); g.quadraticCurveTo(x - 38, top - 4, x, top - 2); g.quadraticCurveTo(x + 40, top, x + 44, y - 8);
      g.quadraticCurveTo(x + 40, y + 52, x, y + 54); g.quadraticCurveTo(x - 40, y + 52, x - 43, y - 6);
      g.clip();
      g.fillStyle = '#fffdfa'; g.fillRect(x - 60, y - 70, 120, 140);
      const iris = g.createLinearGradient(0, y - 40, 0, y + 48);
      iris.addColorStop(0, L.iris[0]); iris.addColorStop(1, L.iris[1]);
      oval(g, INK, x - s * 3, y + 6, 33, 47);
      oval(g, iris, x - s * 3, y + 8, 28, 42);
      oval(g, INK, x - s * 3, y + 4, 13, 21);
      oval(g, 'rgba(255,255,255,0.35)', x - s * 3, y + 34, 17, 9);
      oval(g, '#ffffff', x - 16, y - 14, 12, 14);
      oval(g, '#ffffff', x + 13, y + 28, 6, 7);
      g.fillStyle = 'rgba(60,30,70,0.28)'; g.fillRect(x - 60, top - 10, 120, 24);
      g.restore();
      // 上まつげと二重
      line(g, INK, 14, () => { g.moveTo(x - s * 44, y - 10); g.quadraticCurveTo(x - s * 36, top - 2, x, top - 2); g.quadraticCurveTo(x + s * 36, top, x + s * 48, y - 14); });
      line(g, INK, 7, () => { g.moveTo(x + s * 40, y - 28); g.lineTo(x + s * 58, y - 34); });
      line(g, '#b4705c', 5, () => { g.moveTo(x - s * 26, top - 16); g.quadraticCurveTo(x + s * 6, top - 26, x + s * 36, top - 10); });
      line(g, INK, 5, () => { g.moveTo(x - s * 6, y + 57); g.quadraticCurveTo(x + s * 18, y + 57, x + s * 32, y + 46); });
    }
    if (face === 4) {
      g.fillStyle = '#8c2f3a';
      g.beginPath(); g.moveTo(214, 384); g.quadraticCurveTo(256, 392, 298, 384); g.quadraticCurveTo(256, 458, 214, 384); g.fill();
      oval(g, '#f08a86', 256, 414, 18, 8);
    } else if (face === 5) {
      line(g, '#8c3b40', 8, () => { g.moveTo(236, 404); g.quadraticCurveTo(256, 386, 276, 404); });
    } else if (face === 6) {
      oval(g, '#8c2f3a', 256, 402, 13, 16);
    } else if (face === 2) {
      g.fillStyle = '#8c2f3a';
      g.beginPath(); g.moveTo(226, 390); g.quadraticCurveTo(256, 378, 286, 390); g.quadraticCurveTo(256, 438, 226, 390); g.fill();
      line(g, '#6b2532', 6, () => { g.moveTo(226, 390); g.quadraticCurveTo(256, 378, 286, 390); });
    } else if (face === 3) {
      line(g, '#8c3b40', 8, () => { g.moveTo(224, 402); g.quadraticCurveTo(240, 384, 256, 398); g.quadraticCurveTo(272, 412, 288, 394); });
    } else {
      line(g, '#9c4a48', 8, () => { g.moveTo(232, 394); g.quadraticCurveTo(256, look % 2 ? 418 : 408, 280, 394); });
    }
    g.restore();
  }
  const t = texture(c);
  t.repeat.set(0.5, 0.5);
  return t;
}

// 服の模様と木目。左上は白のまま残し、色だけの部品がそこを参照する
const PRINT = [16, 80, 480, 480], WOOD = [512, 0, 512, 512], PATTERN = [0, 576, 512, 448];
function atlasTexture(look, team) {
  const [c, g] = canvas(1024), kind = LOOKS[look].body ?? look;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 1024, 1024);
  g.save();
  g.translate(0, 64);
  // 縮小時に隣の白がにじまないよう、下地は参照範囲より広く塗る
  g.fillStyle = team; g.fillRect(0, 0, 512, 512);
  if (look === 0) {
    // 音叉と円
    line(g, '#fff8ea', 26, () => g.arc(256, 250, 205, 0, Math.PI * 2));
    line(g, '#2b2036', 10, () => g.arc(256, 250, 170, 0.3, Math.PI * 1.6));
    line(g, '#fff8ea', 44, () => { g.moveTo(190, 110); g.lineTo(190, 270); g.arc(256, 270, 66, Math.PI, 0, true); g.lineTo(322, 110); });
    line(g, '#fff8ea', 44, () => { g.moveTo(256, 340); g.lineTo(256, 440); });
  } else if (look === 1) {
    g.font = '900 330px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 36; g.lineJoin = 'round'; g.strokeStyle = '#2b2036'; g.strokeText('08', 256, 290);
    g.fillStyle = '#fff8ea'; g.fillText('08', 256, 290);
    line(g, '#fff8ea', 22, () => { g.moveTo(60, 80); g.quadraticCurveTo(256, 30, 452, 80); });
  } else if (look === 2) {
    // 波形の帯
    for (const [y, color] of [[200, '#fff8ea'], [300, '#2b2036']]) {
      line(g, color, 34, () => {
        g.moveTo(20, y);
        for (let x = 20; x <= 492; x += 8) g.lineTo(x, y + Math.sin(x / 26) * 55 * Math.sin((x - 20) / 472 * Math.PI));
      });
    }
  } else if (look === 4) {
    // 大きな星と小さな星
    const star = (x, y, r, color) => {
      g.fillStyle = color; g.beginPath();
      for (let i = 0; i < 10; i++) g.lineTo(x + Math.sin(i * Math.PI / 5) * r * (i % 2 ? 0.48 : 1), y - Math.cos(i * Math.PI / 5) * r * (i % 2 ? 0.48 : 1));
      g.fill();
    };
    star(256, 262, 200, '#2b2036'); star(256, 262, 170, '#fff8ea'); star(420, 100, 60, '#fff8ea'); star(92, 410, 48, '#fff8ea');
  } else if (look === 5) {
    // 稲妻
    g.lineJoin = 'round'; g.lineWidth = 34; g.strokeStyle = '#2b2036'; g.fillStyle = '#fff8ea';
    g.beginPath(); for (const [x, y] of [[300, 40], [140, 280], [236, 280], [196, 470], [376, 210], [276, 210]]) g.lineTo(x, y);
    g.closePath(); g.stroke(); g.fill();
  } else if (look === 6) {
    // 三日月と音符
    g.fillStyle = '#fff8ea'; g.beginPath(); g.arc(236, 256, 180, 0.9, Math.PI * 1.9 - 0.35); g.arc(300, 214, 150, Math.PI * 1.62, 1.18, true); g.fill();
    oval(g, '#2b2036', 330, 330, 34, 26); line(g, '#2b2036', 18, () => { g.moveTo(356, 326); g.lineTo(356, 190); g.quadraticCurveTo(400, 214, 398, 262); });
  } else if (look === 7) {
    // レコード
    oval(g, '#2b2036', 256, 256, 200, 200);
    for (const r of [170, 140, 112]) line(g, 'rgba(255,248,234,0.45)', 7, () => g.arc(256, 256, r, 0, Math.PI * 2));
    oval(g, '#fff8ea', 256, 256, 80, 80); oval(g, '#2b2036', 256, 256, 16, 16);
  } else if (look === 8) {
    // 円盤と光
    g.fillStyle = 'rgba(255,248,234,0.55)'; g.beginPath(); g.moveTo(190, 270); g.lineTo(322, 270); g.lineTo(420, 470); g.lineTo(92, 470); g.fill();
    oval(g, '#2b2036', 256, 190, 100, 92); oval(g, '#9fe0ff', 256, 190, 80, 72);
    oval(g, '#2b2036', 256, 250, 222, 66); oval(g, '#fff8ea', 256, 246, 200, 48);
    for (let i = -2; i <= 2; i++) oval(g, '#2b2036', 256 + i * 72, 252 - Math.abs(i) * 4, 15, 13);
  } else if (look === 9) {
    line(g, '#fff8ea', 26, () => g.arc(256, 256, 205, 0.25, Math.PI * 2 - 0.1));
    g.font = '900 270px "Yu Mincho", "Hiragino Mincho ProN", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff8ea'; g.fillText('仙', 256, 268);
  } else {
    // 開いた輪と三本線
    line(g, '#fff8ea', 38, () => g.arc(256, 260, 160, 0.7, Math.PI * 2 + 0.1));
    for (let i = 0; i < 3; i++) line(g, '#2b2036', 30, () => { g.moveTo(180 + i * 76, 190 + (i % 2) * 40); g.lineTo(180 + i * 76, 330 + (i % 2) * 40); });
  }
  g.restore();
  g.save();
  g.translate(WOOD[0], WOOD[1]);
  g.fillStyle = '#b8672c'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 46; i++) {
    const x = (i * 97) % 512, w = 2 + (i % 5) * 2;
    line(g, i % 3 ? 'rgba(92,40,12,0.5)' : 'rgba(255,196,120,0.45)', w, () => {
      g.moveTo(x, -10); g.bezierCurveTo(x + 30 * Math.sin(i), 170, x - 30 * Math.cos(i), 340, x + 12 * Math.sin(i * 3), 522);
    });
  }
  const burst = g.createRadialGradient(256, 256, 130, 256, 256, 330);
  burst.addColorStop(0, 'rgba(60,20,10,0)'); burst.addColorStop(1, 'rgba(60,20,10,0.8)');
  g.fillStyle = burst; g.fillRect(0, 0, 512, 512);
  g.restore();
  g.save();
  g.translate(PATTERN[0], PATTERN[1]);
  if (kind === 1) {
    g.fillStyle = '#f6f1e6'; g.fillRect(0, 0, 512, 448);
    g.fillStyle = team; g.fillRect(0, 40, 512, 60); g.fillRect(0, 130, 512, 26);
    g.fillStyle = '#2c3150';
    for (let x = 0; x < 512; x += 64) { g.beginPath(); g.moveTo(x + 32, 190); g.lineTo(x + 56, 240); g.lineTo(x + 32, 290); g.lineTo(x + 8, 240); g.fill(); }
  } else if (kind === 3) {
    g.fillStyle = LOOKS[look].pants; g.fillRect(0, 0, 512, 448);
    for (const [y, w, h] of [[120, 190, 55], [280, 150, 40]]) {
      oval(g, '#e8c6a8', 256, y, w, h);
      for (let i = -5; i <= 5; i++) line(g, '#dfe4ec', 7, () => { g.moveTo(256 - w, y + i * h / 6); g.quadraticCurveTo(256, y + i * h / 4, 256 + w, y + i * h / 7); });
    }
  }
  g.restore();
  return texture(c);
}

// ---------- 材質 ----------
// 光は画面に対して固定する。肩越し視点で常に見える背中が影に沈まないようにするため
// glow は x=ための強さ、y=時刻。fx.y が 3 の面だけが光る
function toon(gradient, extra, glow = { value: new THREE.Vector2() }) {
  const m = new THREE.MeshToonMaterial({ gradientMap: gradient, ...extra });
  m.onBeforeCompile = (s) => {
    s.uniforms.glow = glow;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 fx;\nvarying vec3 vFx;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFx = fx;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFx;\nuniform vec2 glow;')
      .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', `
        const vec3 key = normalize(vec3(-0.45, 0.55, 0.7));
        vec3 eye = normalize(vViewPosition);
        vec3 outgoingLight = diffuseColor.rgb * texture2D(gradientMap, vec2(dot(normal, key) * 0.5 + 0.5, 0.5)).rgb;
        outgoingLight += diffuseColor.rgb * 0.22 * smoothstep(0.66, 0.74, 1.0 - abs(dot(normal, eye))) * step(0.0, normal.y + 0.3);
        if (vFx.y > 2.5) {
          outgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.6 + 0.16, glow.x);
          outgoingLight += step(0.999, glow.x) * step(0.7, sin(vViewPosition.x * 150.0 + vViewPosition.y * 110.0 + glow.y * 28.0)) * 0.6;
        } else if (vFx.y < -0.5) outgoingLight = mix(outgoingLight, diffuseColor.rgb * vec3(1.0, 0.97, 0.95), 0.55);
        else if (vFx.y > 1.5) {
          outgoingLight += (diffuseColor.rgb * 0.6 + 0.12) * step(0.9, dot(normal, normalize(key + eye)));
        } else if (vFx.y > 0.5) {
          float h = vFx.z - 0.115 + 0.006 * sin(atan(normal.x, normal.z) * 11.0) - normal.y * 0.02;
          float band = smoothstep(0.02, 0.008, abs(h)) * smoothstep(0.45, 0.85, normal.z);
          outgoingLight += (diffuseColor.rgb * 0.45 + 0.035) * band;
        }`);
  };
  return m;
}
function outlineMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: '#2a1c3a', side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 onormal;\nattribute vec3 fx;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = onormal;')
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        float far = -(modelViewMatrix * vec4(transformed, 1.0)).z;
        transformed += normalize(objectNormal) * fx.x * clamp(far * 0.0036 / projectionMatrix[1][1], 0.0025, 0.01);`);
  };
  return m;
}

// ---------- 体 ----------
function buildBody(add, look, team) {
  const L = LOOKS[look], puff = L.puff, kind = L.body ?? look, flesh = L.skin ?? SKIN;
  const cloth = team, white = '#f6f2ea';
  const dark = tone(team, 0.55), shade = tone(team, 0.72);

  // 胴。裾の上をたるませ、裾は絞る
  const hem = kind === 2 ? 0.585 : 0.605;
  const slack = kind === 3 ? 0.02 : 0.08;
  const fit = (y) => puff * (1 + slack * Math.exp(-(((y - hem - 0.062) / 0.028) ** 2))) * (y < hem + 0.034 ? 0.99 : 1);
  const ys = [0, 0.016, 0.033, 0.047, 0.062, 0.08, 0.105, 0.13].map((d) => hem + d).concat([0.775, 0.815, 0.85, 0.885, 0.92, 0.95, 0.978, 1.003, 1.027, 1.045, 1.06, 1.073, 1.084, 1.096]);
  add(loft(ys.map((y) => ({ p: v(0, y, table(ZO, y)), rx: table(RX, y) * fit(y), rz: table(RZ, y) * fit(y) })), 20), { color: cloth, bone: torsoBone });
  if (kind !== 3) torsoPatch(add, hem, hem + 0.033, -Math.PI, Math.PI, fit, { color: dark }, 28, 2);
  torsoPatch(add, 0.73, kind === 0 ? 0.945 : 0.995, Math.PI - 1.1, Math.PI + 1.1, fit, { rect: PRINT }, 14, 10);
  // わき腹と腰に寄るしわ
  for (const s of [-1, 1]) {
    crease(add, fit, shade, [[0.825, s * 2.55], [0.785, s * 2.1], [0.76, s * 1.65], [0.755, s * 1.2]]);
    crease(add, fit, shade, [[0.72, s * 2.9], [0.705, s * 2.45], [0.685, s * 2.05]]);
    crease(add, fit, shade, [[0.775, s * 0.95], [0.735, s * 0.6], [0.715, s * 0.25]]);
    crease(add, fit, shade, [[0.99, s * 1.5], [0.945, s * 1.25], [0.89, s * 1.15]]);
  }
  // ズボンの腰。上着の内側に収め、隠れる上面は作らない
  const wide = kind === 2 ? 1.06 : 1;
  add(loft([[0.555, 0.045, 0.036], [0.585, 0.088, 0.066], [0.645, 0.086, 0.064]].map(([y, rx, rz]) => ({ p: v(0, y, 0), rx: rx * wide, rz: rz * wide })), 16, undefined, [true, false]), { color: L.pants, bone: B.hips });
  // 首
  add(cyl(v(0, 1.06, -0.002), v(0, 1.16, 0.004), 0.058, 0.054, 14, true), { color: flesh, bone: B.neck });

  for (const [s, S] of [[1, 'L'], [-1, 'R']]) {
    // 腕。肘は広い幅で曲げ、折れ目の輪郭線は細くする
    const elbow = (p) => (p.y > 0.93 ? [B.chest, B['arm' + S], smoothstep(1.06 - p.y, 0, 0.11)] : [B['arm' + S], B['fore' + S], smoothstep(0.875 - p.y, 0, 0.13)]);
    const joint = (at) => (p) => smoothstep(Math.abs(p.y - at), 0.025, 0.08);
    const arm = (list, color, o) => add(loft(list.map(([x, y, r]) => ({ p: v(s * x, y, 0), rx: r, rz: r })), 10), { color, bone: elbow, outlineAt: joint(0.81), ...o });
    const top = [[0.09, 1.045, 0.038], [0.118, 1.043, 0.058], [0.145, 1.032, 0.066], [0.165, 1.008, 0.065], [0.174, 0.975, 0.058]];
    if (kind === 3) {
      arm([[0.09, 1.045, 0.036], [0.12, 1.042, 0.054], [0.148, 1.028, 0.06], [0.166, 1.0, 0.056], [0.175, 0.97, 0.051]], white);
      arm([[0.166, 0.99, 0.042], [0.183, 0.935, 0.041], [0.198, 0.875, 0.038], [0.208, 0.84, 0.035], [0.215, 0.81, 0.034], [0.221, 0.78, 0.036], [0.228, 0.73, 0.038], [0.24, 0.66, 0.032], [0.249, 0.59, 0.028]], flesh);
      arm([[0.24, 0.655, 0.037], [0.244, 0.627, 0.038], [0.248, 0.598, 0.036]], s > 0 ? '#2b2036' : cloth);
    } else {
      const big = kind === 2 ? 1.2 : 1;
      const sleeve = [[0.187, 0.92, 0.052], [0.199, 0.875, 0.049], [0.208, 0.84, 0.047], [0.215, 0.81, 0.047], [0.221, 0.78, 0.047], [0.229, 0.735, 0.048], [0.236, 0.695, 0.052], [0.241, 0.667, 0.056], [0.244, 0.648, 0.05], [0.247, 0.632, 0.039]];
      arm([...top, ...sleeve.map(([x, y, r]) => [x, y, r * big])], kind === 1 ? white : cloth);
      arm([[0.245, 0.65, 0.04 * big], [0.248, 0.62, 0.039 * big], [0.25, 0.598, 0.034]], kind === 1 ? cloth : dark);
    }
    // 手(親指と、まとめて丸めた指)
    const w = bonePos('hand' + S), H = { color: flesh, bone: B['hand' + S], outline: 0.6 };
    const at = (x, y, z) => v(w.x + s * x, w.y + y, w.z + z);
    add(loft([{ p: at(0, 0.012, 0), rx: 0.024, rz: 0.028 }, { p: at(0, -0.028, 0.002), rx: 0.029, rz: 0.042 }, { p: at(-0.004, -0.063, 0.002), rx: 0.029, rz: 0.044 }, { p: at(-0.023, -0.085, 0.002), rx: 0.021, rz: 0.04 }, { p: at(-0.039, -0.069, 0.002), rx: 0.012, rz: 0.032 }], 9), H);
    add(loft([{ p: at(-0.004, -0.008, 0.026), rx: 0.019, rz: 0.019 }, { p: at(-0.019, -0.036, 0.05), rx: 0.017, rz: 0.017 }, { p: at(-0.036, -0.054, 0.046), rx: 0.012, rz: 0.012 }], 8), H);

    // 脚。上の端は上着の中なのでふさがない
    const knee = (p) => (p.y > 0.52 ? [B.hips, B['leg' + S], smoothstep(0.66 - p.y, 0, 0.1)] : [B['leg' + S], B['shin' + S], smoothstep(0.435 - p.y, 0, 0.13)]);
    const AXIS = [[0.09, 0.095], [0.37, 0.09], [0.53, 0.08], [0.61, 0.066], [0.66, 0.056]];
    const leg = (list, o) => add(loft(list.map(([y, r]) => ({ p: v(s * table(AXIS, y), y, 0), rx: r, rz: r })), 10, undefined, [true, list[0][0] < 0.62]), { bone: knee, outlineAt: joint(0.37), ...o });
    if (kind === 1) {
      leg([[0.645, 0.052], [0.6, 0.064], [0.53, 0.07], [0.455, 0.069], [0.435, 0.072]], { color: L.pants });
      leg([[0.455, 0.053], [0.41, 0.045], [0.37, 0.045], [0.33, 0.046], [0.29, 0.047]], { color: flesh });
      leg([[0.31, 0.054], [0.27, 0.056], [0.23, 0.053], [0.16, 0.044], [0.09, 0.039]], { rect: PATTERN });
    } else {
      const k = kind === 2 ? [0.054, 0.069, 0.075, 0.072, 0.072, 0.073, 0.076, 0.08, 0.082, 0.062] : kind === 0 ? [0.05, 0.061, 0.06, 0.054, 0.05, 0.049, 0.05, 0.049, 0.044, 0.041] : [0.05, 0.062, 0.062, 0.056, 0.052, 0.051, 0.053, 0.052, 0.05, 0.049];
      leg([0.645, 0.6, 0.53, 0.46, 0.4, 0.37, 0.33, 0.26, kind === 3 ? 0.2 : 0.17, kind === 3 ? 0.17 : 0.09].map((y, i) => [y, k[i]]), { color: L.pants });
      if (kind === 3) add(surface(8, 8, (u, t) => {
        const y = lerp(0.29, 0.48, t), a = (u - 0.5) * 2, r = table([[0.33, 0.054], [0.37, 0.052], [0.4, 0.053], [0.46, 0.057], [0.53, 0.063]], y);
        return v(s * table(AXIS, y) + Math.sin(a) * r, y, Math.cos(a) * r);
      }), { rect: PATTERN, bone: knee, outline: 0 });
    }

    // 靴。靴底を別の色で作る
    const thick = kind === 2 ? 0.058 : 0.032;
    const sx = s * 0.097, foot = { bone: B['foot' + S] };
    const shoe = (list, o) => add(loft(list.map(([z, y, rx, ry]) => ({ p: v(sx, y, z), rx: rx * 1.14, rz: ry, out: v(0, 1, 0) })), 11), { ...foot, ...o });
    shoe([[-0.072, thick / 2, 0.038, thick / 2], [-0.055, thick / 2, 0.058, thick / 2], [0.045, thick / 2, 0.064, thick / 2], [0.12, thick / 2 + 0.002, 0.058, thick / 2], [0.155, thick / 2 + 0.008, 0.03, thick * 0.3]], { color: L.sole });
    shoe([[-0.068, thick + 0.028, 0.032, 0.031], [-0.048, thick + 0.043, 0.052, 0.047], [0.01, thick + 0.047, 0.056, 0.05], [0.055, thick + 0.036, 0.056, 0.039], [0.095, thick + 0.022, 0.053, 0.027], [0.128, thick + 0.018, 0.046, 0.023], [0.148, thick + 0.012, 0.022, 0.013]], { color: L.shoe });
    const boot = kind === 3 ? 0.23 : kind === 0 ? 0.18 : thick + 0.09;
    add(loft([[thick + 0.03, 0.057, 0.062], [thick + 0.075, 0.05, 0.054], [boot, kind === 3 ? 0.059 : 0.049, kind === 3 ? 0.061 : 0.052]].map(([y, rx, rz]) => ({ p: v(sx, y, -0.006), rx, rz })), 10), { ...foot, color: L.shoe, bone: kind === 3 ? knee : B['foot' + S] });
    // かかとの当て布と靴ひも。背後から見える差し色
    add(block(v(sx, thick + 0.05, -0.07), 0.04, 0.056, 0.018, v(0.1, 0, 0)), { ...foot, color: cloth, outline: 0 });
    add(cyl(v(sx - 0.029, thick + 0.084, 0.038), v(sx + 0.029, thick + 0.07, 0.068), 0.008), { ...foot, color: kind === 1 ? cloth : white, outline: 0 });
    if (kind === 3) add(cyl(v(sx, 0.2, -0.006), v(sx, 0.235, -0.006), 0.064, 0.065, 14), { bone: knee, color: '#3a2a20' });
  }

  // 服の飾り
  const chest = { bone: B.chest };
  if (kind === 0) {
    // 背中に垂れたフード
    add(loft([[1.093, -0.068, 0.082, 0.02], [1.07, -0.105, 0.114, 0.038], [1.043, -0.124, 0.118, 0.045], [1.012, -0.132, 0.11, 0.046], [0.978, -0.13, 0.086, 0.036], [0.95, -0.122, 0.055, 0.022], [0.93, -0.114, 0.018, 0.01]].map(([y, z, rx, rz]) => ({ p: v(0, y, z), rx, rz })), 18), { ...chest, color: cloth });
    add(new THREE.TorusGeometry(0.076, 0.022, 7, 20), { ...chest, color: dark, matrix: mat(v(0, 1.074, -0.012), v(Math.PI / 2 - 0.12, 0, 0), v(1, 1.02, 1)) });
    for (const s of [-1, 1]) {
      add(cyl(v(s * 0.035, 1.045, 0.102), v(s * 0.045, 0.9, 0.125), 0.006, 0.006, 5), { color: white, bone: (p) => [B.chest, B.cord, smoothstep(1.04 - p.y, 0, 0.08)], outline: 0 });
    }
    // 首のヘッドホン
    if (look === 0) add(new THREE.TorusGeometry(0.09, 0.013, 6, 22, Math.PI * 1.45), { ...chest, color: '#3a3a4a', matrix: mat(v(0, 1.085, 0.005), v(-Math.PI / 2 + 0.2, 0, -Math.PI * 0.225), v(1, 1, 1)) });
    if (look === 0) for (const s of [-1, 1]) {
      add(cyl(v(s * 0.064, 1.062, 0.078), v(s * 0.106, 1.06, 0.088), 0.038, 0.038, 14), { ...chest, color: '#3a3a4a', gloss: 2 });
      add(cyl(v(s * 0.102, 1.06, 0.087), v(s * 0.116, 1.06, 0.09), 0.023, 0.023, 10), { ...chest, color: white });
    }
  } else if (kind === 1) {
    add(new THREE.TorusGeometry(0.066, 0.018, 7, 20), { ...chest, color: white, matrix: mat(v(0, 1.08, 0), v(Math.PI / 2 - 0.15, 0, 0)) });
    torsoPatch(add, 0.64, 1.07, -0.035, 0.035, (y) => fit(y) * 1.015, { color: white }, 1, 16);
    torsoPatch(add, hem + 0.012, hem + 0.022, -Math.PI, Math.PI, (y) => fit(y) * 1.015, { color: white }, 28, 1);
  } else if (look === 9) {
    // 合わせた襟、縄の帯、ひざ下までの衣
    for (const s of [-1, 1]) add(surface(2, 14, (u, w) => onTorso(lerp(0.88, 1.08, w), s * lerp(0.1, 0.62, w) + (u - 0.5) * 0.16, (y) => fit(y) * 1.02, 0.004)), { color: white, bone: torsoBone, outline: 0 });
    add(new THREE.TorusGeometry(0.07, 0.018, 7, 20), { ...chest, color: white, matrix: mat(v(0, 1.078, -0.004), v(Math.PI / 2 - 0.15, 0, 0)) });
    const skirt = (p) => [B.hips, p.x > 0 ? B.legL : B.legR, 0.8 * smoothstep(0.66 - p.y, 0, 0.2) * smoothstep(Math.abs(p.x), 0, 0.09)];
    add(loft([[0.7, 0.122, 0.096], [0.64, 0.142, 0.115], [0.55, 0.162, 0.138], [0.44, 0.18, 0.16], [0.34, 0.194, 0.176], [0.325, 0.186, 0.168]].map(([y, rx, rz]) => ({ p: v(0, y, 0), rx, rz })), 22), { color: cloth, bone: skirt });
    add(loft([[0.362, 0.194, 0.176], [0.335, 0.2, 0.182]].map(([y, rx, rz]) => ({ p: v(0, y, 0), rx, rz })), 22, undefined, [false, false]), { color: dark, bone: skirt, outline: 0 });
    add(new THREE.TorusGeometry(0.122, 0.014, 7, 26), { color: '#d9b45f', bone: B.hips, matrix: mat(v(0, 0.7, 0), v(Math.PI / 2, 0, 0), v(1.02, 0.82, 1)) });
    for (const x of [-0.02, 0.025]) add(cyl(v(x, 0.7, -0.112), v(x * 2.2, 0.53, -0.158), 0.01, 0.012, 6), { color: '#d9b45f', bone: B.hips, outline: 0.6 });
  } else if (kind === 2) {
    add(new THREE.TorusGeometry(0.074, 0.028, 8, 22), { ...chest, color: cloth, matrix: mat(v(0, 1.075, 0), v(Math.PI / 2 - 0.1, 0, 0)) });
  } else {
    torsoPatch(add, 0.61, 1.08, -0.3, 0.3, (y) => fit(y) * 1.012, { color: white }, 5, 18);
    for (const s of [-1, 1]) torsoPatch(add, 0.61, 1.075, s * 0.3, s * 0.42, (y) => fit(y) * 1.03, { color: dark }, 2, 18);
    add(new THREE.TorusGeometry(0.07, 0.02, 7, 20), { ...chest, color: dark, matrix: mat(v(0, 1.075, -0.004), v(Math.PI / 2 - 0.15, 0, 0)) });
    torsoPatch(add, 0.605, 0.636, -Math.PI, Math.PI, (y) => fit(y) * 1.02, { color: '#3a2a20' }, 28, 1);
  }
}

// ---------- 頭と髪 ----------
function buildHead(add, look) {
  const L = LOOKS[look], flesh = L.skin ?? SKIN;
  const head = { bone: B.head };
  add(surface(28, 20, (u, w) => onHead((u - 0.5) * Math.PI * 2, (w - 0.5) * Math.PI)), { ...head, color: flesh });
  for (const s of L.alien ? [] : [-1, 1]) {
    add(new THREE.TorusGeometry(0.028, 0.012, 6, 14), { ...head, color: flesh, matrix: mat(v(s * 0.205, 1.335 + DROP, 0.005), v(0, s * 1.3, 0), v(1, 1.3, 1)) });
    add(ball(v(s * 0.207, 1.335 + DROP, 0.003), 0.008, 0.024, 0.018, 6, 4), { ...head, color: L.skin ? tone(L.skin, 0.8) : '#f0b99c', outline: 0 });
  }
  const color = L.hair, hair = { color };
  const cap = { color, gloss: 1, bone: B.head };
  const PI = Math.PI;

  if (look === 0) {
    shell(add, 1.07, HAIRLINE, cap);
    // 前髪
    for (const [a, tip, w] of [[-0.62, 0.2, 0.045], [-0.3, 0.27, 0.05], [-0.04, 0.17, 0.052], [0.24, 0.3, 0.048], [0.52, 0.18, 0.046], [0.82, 0.12, 0.04]]) {
      lock(add, [[a * 0.5 + 0.15, 1.15, 0.05], [a * 0.9 + 0.08, 0.7, 0.15], [a, tip + 0.12, 0.13], [a - 0.14, tip - 0.06, 0.1]], w, hair);
    }
    // 横
    for (const s of [-1, 1]) {
      lock(add, [[s * 1.0, 0.75, 0.08], [s * 1.15, 0.25, 0.14], [s * 1.2, -0.25, 0.1], [s * 1.05, -0.45, 0.1]], 0.045, hair);
      lock(add, [[s * 1.8, 0.8, 0.08], [s * 2.0, 0.3, 0.16], [s * 2.05, -0.15, 0.13], [s * 1.9, -0.42, 0.24]], 0.055, hair);
    }
    // 後ろ。大小3層をつむじから流し、襟足は外へはねる
    mane(add, color, { from: 0.45, to: -0.82, count: 11, spread: 1.45, width: 0.032, lift: 0.1, flip: 0.16, seed: 1 });
    mane(add, color, { from: 1.05, to: -0.32, count: 8, spread: 1.75, width: 0.05, lift: 0.15, flip: 0.06, seed: 20 });
    mane(add, color, { from: 1.4, to: 0.2, count: 7, spread: 1.6, width: 0.052, lift: 0.18, flip: 0.04, seed: 60 });
    // つむじ
    for (const [a, to, lift] of [[0.6, 1.6, 0.3], [2.4, 3.3, 0.34], [-1.2, -2.2, 0.26]]) lock(add, [[a, 1.45, 0.04], [(a + to) / 2, 1.25, 0.2], [to, 1.0, lift]], 0.036, hair);
  } else if (look === 1) {
    shell(add, 1.065, HAIRLINE, cap);
    for (const [a, tip] of [[-0.66, 0.1], [-0.36, 0.24], [-0.1, 0.22], [0.16, 0.24], [0.42, 0.2], [0.68, 0.08]]) {
      lock(add, [[a * 0.3, 1.2, 0.05], [a * 0.75, 0.75, 0.14], [a, tip + 0.12, 0.12], [a + 0.05, tip - 0.04, 0.08]], 0.044, hair);
    }
    for (const s of [-1, 1]) {
      lock(add, [[s * 0.95, 0.65, 0.08], [s * 1.1, 0.15, 0.13], [s * 1.12, -0.4, 0.08], [s * 1.0, -0.78, 0.14]], 0.032, hair);
    }
    // 結び目へ引っ張られた髪の流れ。太さと色を散らして束に見せる
    for (let i = 0; i < 15; i++) {
      const a = PI + (i - 7) * 0.27, r = jitter(i + 5);
      const low = table(HAIRLINE, Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))) + 0.06;
      lock(add, [[a, low, 0.02], [lerp(a, PI, 0.25), lerp(low, 0.62, 0.35), 0.11 + r * 0.03], [lerp(a, PI, 0.65), lerp(low, 0.62, 0.72), 0.12], [PI, 0.62, 0.08]], 0.034 + r * 0.014, { color: tone(color, 0.88 + jitter(i + 30) * 0.3) }, 0.022, 6);
    }
    for (const s of [-1, 1]) lock(add, [[s * 0.9, 0.9, 0.05], [s * 1.9, 0.9, 0.09], [s * 2.9, 0.66, 0.08]], 0.05, hair, 0.026, 5);
    // うなじの後れ毛
    for (const [a, len] of [[-0.6, 0.3], [-0.25, 0.2], [0.2, 0.34], [0.55, 0.22]]) lock(add, [[PI + a, -0.45, 0.02], [PI + a * 1.1, -0.7, 0.08], [PI + a * 0.9, -0.55 - len, 0.1]], 0.022, hair, 0.012, 4);
    const tie = onHead(PI, 0.82, 1.14);
    add(new THREE.TorusGeometry(0.046, 0.026, 8, 18), { color: '#fff4dc', bone: B.head, matrix: mat(v(tie.x, tie.y + 0.012, tie.z - 0.05), v(-0.75, 0, 0)) });
    // ポニーテール。垂らして首の下まで届かせ、背後からも見えるようにする
    const tail = (p) => (p.y > 1.37 + DROP ? [B.head, B.hairA, smoothstep(tie.y - p.y, 0, 0.1)] : [B.hairA, B.hairB, smoothstep(1.37 + DROP - p.y, 0, 0.14)]);
    const T = (x, y, z) => v(x, tie.y + y, z);
    for (const [x, len, z, w, k] of [[0, 0.6, -0.3, 0.062, 1.2], [0.045, 0.49, -0.278, 0.048, 1.4], [-0.05, 0.54, -0.284, 0.048, 1.1], [0.015, 0.44, -0.34, 0.046, 1.3], [-0.022, 0.35, -0.325, 0.042, 1.45], [0.07, 0.34, -0.3, 0.032, 1.05], [-0.075, 0.39, -0.292, 0.032, 1.3]]) {
      strand(add, [T(x * 0.2, 0, tie.z - 0.04), T(x * 0.7, -0.004, tie.z - 0.105), T(x * 1.2, -len * 0.27, z), T(x * 1.4, -len * 0.61, z + 0.02), T(x * 2.1, -len * 0.9, z - 0.02)], w, { color: tone(color, k), bone: tail }, w * 0.68, 9);
    }
  } else if (look === 2) {
    const rim = [[0, 0.46], [1.3, 0.34], [2.2, 0.14], [PI, 0.05]];
    const edge = (a) => table(rim, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))));
    // 帽子の下に残る地の髪。縁より上は作らない
    add(surface(32, 4, (u, w) => {
      const a = (u - 0.5) * PI * 2, low = Math.min(table(HAIRLINE, Math.abs(a)), edge(a));
      return onHead(a, lerp(low, edge(a) + 0.04, w), w === 0 ? 1.012 : 1.04);
    }), cap);
    for (const [a, tip] of [[-0.62, 0.13], [-0.36, 0.2], [-0.09, 0.15], [0.19, 0.21], [0.46, 0.17], [0.72, 0.1]]) {
      lock(add, [[a * 0.85, edge(a) + 0.05, 0.02], [a * 0.95, edge(a) - 0.08, 0.1], [a + 0.04, tip + 0.06, 0.09], [a + 0.1, tip - 0.06, 0.06]], 0.042, hair, 0.022);
    }
    // 肩までの髪。縁の下から出て、毛先は内へ巻く
    const soft = (p) => (p.y > 1.34 + DROP ? B.head : [B.head, B.hairA, smoothstep(1.34 + DROP - p.y, 0, 0.14) * 0.6]);
    const bob = [1.15, 1.5, 1.85, 2.2, 2.55, 2.9, PI + 0.1];
    [...bob, ...bob.slice(0, -1).map((a) => -a)].forEach((a, i) => {
      const e = edge(a), r = jitter(i + 9);
      strand(add, [onHead(a, e + 0.06, 1.02), onHead(a, e - 0.25, 1.15), v(Math.sin(a) * 0.233, 1.22 + DROP, Math.cos(a) * 0.21), v(Math.sin(a) * 0.188, 1.14 + DROP - r * 0.025, Math.cos(a) * 0.165)], 0.056 + r * 0.012, { color: tone(color, 0.93 + jitter(i + 70) * 0.12), bone: soft }, 0.036, 7);
    });
    // ニット帽。編み目の縦筋は形と色で入れる
    const knit = '#453f62';
    const rib = (p) => (Math.round((Math.atan2(p.x, p.z) / (PI * 2) + 0.5) * 48) % 2);
    add(surface(48, 7, (u, w) => {
      const a = (u - 0.5) * PI * 2;
      const q = onHead(a, lerp(edge(a), PI / 2, w), 1.16 + (Math.round(u * 48) % 2 ? 0.012 : -0.004) * (1 - w * w));
      q.y += 0.018 * w * w;
      return q;
    }), { color: knit, colorAt: (p) => (rib(p) ? '#514a72' : knit), bone: B.head });
    // 折り返し。縁の厚みを作る
    add(loft(Array.from({ length: 33 }, (_, i) => {
      const a = (i / 32 - 0.5) * PI * 2, e = edge(a) + 0.065;
      return { p: onHead(a, e, 1.17), rx: 0.032, rz: 0.019, out: headPoint(a, e).normalize() };
    }), 7, undefined, [false, false]), { color: '#efe6d2', colorAt: (p) => (rib(p) ? '#ddd2bb' : '#f3ecda'), bone: B.head, outline: 0.7 });
    // 丸眼鏡
    const frame = { color: '#4a3a52', bone: B.head, outline: 0 };
    for (const s of [-1, 1]) {
      add(new THREE.TorusGeometry(0.055, 0.0055, 5, 24), { ...frame, matrix: mat(v(s * 0.082, 1.34 + DROP, 0.226), v(0, s * 0.2, 0)) });
      add(cyl(v(s * 0.134, 1.345 + DROP, 0.215), v(s * 0.218, 1.35 + DROP, 0.03), 0.0045, 0.0045, 4), frame);
    }
    add(cyl(v(-0.03, 1.35 + DROP, 0.232), v(0.03, 1.35 + DROP, 0.232), 0.0045, 0.0045, 4), frame);
  } else if (look === 4) {
    shell(add, 1.065, HAIRLINE, cap);
    // 前髪は片側へ流す
    for (const [a, tip, w] of [[-0.7, 0.06, 0.044], [-0.42, 0.18, 0.05], [-0.14, 0.16, 0.052], [0.14, 0.24, 0.05], [0.4, 0.3, 0.046], [0.68, 0.12, 0.044]]) {
      lock(add, [[0.3 + a * 0.3, 1.2, 0.05], [0.12 + a * 0.75, 0.75, 0.15], [a, tip + 0.12, 0.13], [a - 0.16, tip - 0.04, 0.08]], w, hair);
    }
    for (const s of [-1, 1]) {
      lock(add, [[s * 0.95, 0.65, 0.08], [s * 1.1, 0.15, 0.13], [s * 1.12, -0.4, 0.09], [s * 0.95, -0.72, 0.12]], 0.034, hair);
      // 後ろの真ん中で分け、左右の結び目へ集める
      const at = s * 2.05, up = 0.42;
      for (let i = 0; i < 8; i++) {
        const e = 1.35 - i * 0.26, r = jitter(i + (s > 0 ? 3 : 50));
        lock(add, [[s * (PI - 0.03), e, 0.04], [s * 2.75, lerp(e, up, 0.35), 0.1 + r * 0.02], [s * 2.35, lerp(e, up, 0.75), 0.12], [at, up, 0.09]], 0.036 + r * 0.01, { color: tone(color, 0.88 + r * 0.24) }, 0.024, 6);
      }
      const tie = onHead(at, up, 1.17), tail = (p) => [B.head, B.hairA, smoothstep(tie.y - p.y, 0.02, 0.3) * 0.8];
      add(new THREE.TorusGeometry(0.04, 0.022, 8, 16), { color: '#fff4dc', bone: B.head, matrix: mat(tie, v(0.3, s * 1.1, 0)) });
      const T = (x, y, z) => v(tie.x + s * x, tie.y + y, tie.z + z);
      for (const [x, len, z, w, k] of [[0.1, 0.5, -0.03, 0.062, 1], [0.15, 0.42, 0.01, 0.046, 1.14], [0.06, 0.44, -0.07, 0.046, 0.9], [0.12, 0.34, -0.08, 0.042, 1.18], [0.17, 0.32, -0.03, 0.034, 0.94]]) {
        strand(add, [T(0, 0, 0), T(0.07, 0.03, z * 0.4), T(x * 1.15, -len * 0.3, z), T(x, -len * 0.68, z * 1.2), T(x * 1.25, -len, z)], w, { color: tone(color, k), bone: tail }, w * 0.7, 9);
      }
    }
  } else if (look === 5) {
    shell(add, 1.065, HAIRLINE, cap);
    // ヘアバンドから上を、後ろへ逆立てる
    const band = [[0, 0.5], [1.3, 0.34], [2.2, 0.08], [PI, -0.02]], edge = (a) => table(band, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2 + 0.1, r = jitter(i + 11), e = edge(a) + 0.16;
      lock(add, [[a, e, 0.02], [a + 0.05, e + 0.22, 0.2], [a + 0.12 * (r - 0.5), e + 0.4, 0.5 + r * 0.16]], 0.056 + r * 0.01, { color: tone(color, 0.86 + r * 0.26) }, 0.05, 6);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2, r = jitter(i + 31);
      lock(add, [[a, 0.85, 0.05], [a, 1.02, 0.28], [a + PI * 0.04, 1.14, 0.62 + r * 0.16]], 0.056, { color: tone(color, 0.94 + r * 0.24) }, 0.054, 6);
    }
    lock(add, [[PI, 1.3, 0.04], [PI, 1.45, 0.3], [PI, 1.35, 0.72]], 0.056, hair, 0.056, 6);
    // 前に落ちた1束と、もみあげ、えりあし
    lock(add, [[0.2, 0.62, 0.04], [0.26, 0.42, 0.16], [0.12, 0.12, 0.13]], 0.034, hair);
    for (const s of [-1, 1]) lock(add, [[s * 1.3, 0.35, 0.05], [s * 1.35, 0.02, 0.1], [s * 1.25, -0.35, 0.05]], 0.034, hair, 0.02);
    mane(add, color, { from: 0.0, to: -0.68, count: 8, spread: 1.1, width: 0.036, lift: 0.08, flip: 0.12, seed: 90 });
    add(loft(Array.from({ length: 33 }, (_, i) => {
      const a = (i / 32 - 0.5) * PI * 2, e = edge(a);
      return { p: onHead(a, e, 1.1), rx: 0.03, rz: 0.013, out: headPoint(a, e).normalize() };
    }), 7, undefined, [false, false]), { color: '#f3ecda', bone: B.head, outline: 0.7 });
    // 結び目の端
    for (const [x, len] of [[0.05, 0.17], [-0.035, 0.13]]) {
      const k = onHead(PI, -0.02, 1.13);
      strand(add, [k, v(k.x + x, k.y - 0.03, k.z - 0.06), v(k.x + x * 1.6, k.y - len, k.z - 0.05)], 0.034, { color: '#f3ecda', gloss: 0, bone: (p) => [B.head, B.hairA, smoothstep(k.y - p.y, 0, 0.15) * 0.7] }, 0.01, 5);
    }
  } else if (look === 6) {
    shell(add, 1.07, HAIRLINE, cap);
    // まっすぐ切りそろえた前髪
    for (let i = 0; i < 8; i++) {
      const a = (i - 3.5) * 0.2;
      lock(add, [[a * 0.4, 1.2, 0.05], [a * 0.85, 0.75, 0.13], [a, 0.36, 0.13], [a, 0.13 + jitter(i) * 0.03, 0.1]], 0.046, { color: tone(color, 0.95 + jitter(i + 5) * 0.16) }, 0.03);
    }
    // あごの高さで切った横の髪
    for (const s of [-1, 1]) for (const a of [0.95, 1.2]) {
      strand(add, [onHead(s * a, 0.7, 1.08), onHead(s * a, 0.1, 1.16), v(s * 0.212, 1.27, Math.cos(a) * 0.2), v(s * 0.2, 1.15, Math.cos(a) * 0.19)], 0.044, hair, 0.026, 6);
    }
    // 背中の中ほどまで届く直毛
    const fall = (p) => (p.y > 1.26 ? [B.head, B.hairA, smoothstep(1.4 - p.y, 0, 0.16) * 0.6] : [B.hairA, B.hairB, smoothstep(1.26 - p.y, 0, 0.2)]);
    for (const [n, spread, z, w, low] of [[11, 1.35, 0, 0.062, 0.8], [8, 1.0, -0.028, 0.06, 0.86]]) for (let i = 0; i < n; i++) {
      const a = PI + (i / (n - 1) - 0.5) * 2 * spread, r = jitter(i + n * 7), x = Math.sin(a), c = Math.cos(a);
      strand(add, [onHead(PI + (a - PI) * 0.6, 1.15, 1.08), onHead(a, 0.45, 1.13 - z), v(x * 0.235, 1.26, c * 0.225 + z), v(x * 0.2, 1.05, c * 0.13 - 0.1 + z), v(x * 0.17, low + r * 0.05, c * 0.1 - 0.12 + z)], w, { color: tone(color, 0.86 + r * 0.26), bone: fall }, w * 0.5, 9);
    }
    // 髪留め
    const pin = onHead(0.86, 0.42, 1.17);
    for (const [y, z] of [[0.014, 0.6], [-0.014, -0.6]]) add(block(v(pin.x, pin.y + y, pin.z), 0.062, 0.013, 0.014, v(0, 0.86, z)), { color: '#ffd34d', bone: B.head, outline: 0.5 });
  } else if (look === 7) {
    shell(add, 1.035, HAIRLINE, cap);
    const rim = [[0, 0.52], [1.3, 0.36], [2.2, 0.12], [PI, 0.06]], edge = (a) => table(rim, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))));
    // 帽子の下から出る、短く巻いた髪
    for (let i = 0; i < 15; i++) {
      const a = 1.0 + (i / 14) * (PI * 2 - 2.0), r = jitter(i + 13), e = edge(a);
      lock(add, [[a, e + 0.04, 0.04], [a + 0.05, e - 0.2, 0.13], [a - 0.05, e - 0.42 - r * 0.1, 0.09], [a + 0.12, e - 0.5 - r * 0.12, 0.15]], 0.042 + r * 0.01, { color: tone(color, 1 + r * 0.5) }, 0.032, 6);
    }
    for (const [a, tip] of [[-0.42, 0.3], [-0.14, 0.24], [0.16, 0.32], [0.42, 0.26]]) lock(add, [[a, 0.6, 0.03], [a + 0.05, 0.42, 0.14], [a + 0.12, tip, 0.09]], 0.036, hair, 0.024, 5);
    // つばを後ろにかぶった帽子
    const cloth = '#3f7a5c', brim = '#f3ecda', band = (p) => Math.abs(Math.atan2(p.x, p.z));
    add(surface(36, 9, (u, w) => {
      const a = (u - 0.5) * PI * 2, q = onHead(a, lerp(edge(a), PI / 2, w), 1.15);
      q.y += 0.03 * w * w;
      return q;
    }), { color: cloth, colorAt: (p) => (band(p) < 0.75 ? brim : cloth), bone: B.head });
    add(ball(v(0, HEAD.y + 0.275, 0.005), 0.02, 0.012, 0.02), { color: brim, bone: B.head });
    add(loft([[-0.2, 0.012, 0.15], [-0.25, 0.008, 0.155], [-0.3, -0.004, 0.14], [-0.34, -0.018, 0.105], [-0.365, -0.028, 0.05]].map(([z, y, rx]) => ({ p: v(0, HEAD.y + y + 0.01, z), rx, rz: 0.012, out: v(0, 1, 0) })), 16), { color: brim, bone: B.head });
    for (const s of [-1, 1]) add(new THREE.TorusGeometry(0.018, 0.005, 6, 14), { color: '#ffd34d', gloss: 2, bone: B.head, outline: 0.4, matrix: mat(v(s * 0.216, 1.27 + DROP, 0.004), v(0, s * 1.3, 0)) });
  } else if (look === 8) {
    // 上と後ろへふくらんだ頭
    add(surface(30, 14, (u, w) => {
      const a = (u - 0.5) * PI * 2, e = lerp(lerp(0.42, -0.35, (1 - Math.cos(a)) / 2), PI / 2, w), k = Math.sin(Math.min(1, w * 1.6) * PI / 2);
      const q = headPoint(a, e, 1.012 + 0.13 * k);
      return v(q.x, q.y * (1 + 0.22 * k), q.z - 0.03 * k).add(HEAD);
    }), { ...head, color: flesh });
    // 頭の斑点
    for (const [a, e, k] of [[PI - 0.3, 0.75, 0.034], [PI + 0.35, 0.5, 0.026], [PI + 0.05, 0.28, 0.02], [PI - 0.75, 0.4, 0.024], [2.0, 0.9, 0.022], [-1.9, 0.8, 0.028]]) {
      const n = headPoint(a, e, 1.142), c = v(n.x, n.y * 1.22, n.z - 0.03), g = new THREE.SphereGeometry(1, 10, 6);
      g.applyQuaternion(new Quaternion()).applyMatrix4(new Matrix4().compose(c.clone().add(HEAD), new Quaternion().setFromUnitVectors(v(0, 1, 0), c.normalize()), v(k, 0.006, k)));
      add(g, { ...head, color: tone(L.skin, 0.74), outline: 0 });
    }
    for (const s of [-1, 1]) {
      const root = v(s * 0.07, HEAD.y + 0.27, -0.01), tip = v(s * 0.17, HEAD.y + 0.47, -0.05);
      strand(add, [root, v(s * 0.075, HEAD.y + 0.36, -0.02), v(s * 0.11, HEAD.y + 0.44, -0.035), tip], 0.022, { color: tone(L.skin, 0.86), gloss: 0 }, 0.022, 7);
      add(ball(tip, 0.036, 0.036, 0.036, 12, 9), { color: '#ffe14d', gloss: 2, bone: B.head });
      // とがった耳
      strand(add, [onHead(s * 1.5, 0.02, 0.98), onHead(s * 1.62, 0.12, 1.2), onHead(s * 1.75, 0.28, 1.5)], 0.05, { color: flesh, gloss: -1 }, 0.02, 5);
    }
  } else if (look === 9) {
    // 額を広く出し、頭の上のまげへ引き上げる
    const line = [[0, 0.78], [0.7, 0.62], [1.25, 0.2], [1.7, -0.02], [2.3, -0.55], [PI, -0.62]];
    shell(add, 1.06, line, cap);
    const knot = onHead(PI, 1.32, 1.1);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * PI * 2, r = jitter(i + 21), low = table(line, Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))) + 0.05;
      const q = onHead(a, lerp(low, PI / 2, 0.45), 1.12);
      strand(add, [onHead(a, low, 1.02), q, onHead(a, lerp(low, PI / 2, 0.8), 1.12), knot], 0.05, { color: tone(color, 0.86 + r * 0.14) }, 0.024, 6);
    }
    add(ball(v(knot.x, knot.y + 0.055, knot.z), 0.066, 0.06, 0.066, 14, 10), { color, gloss: 1, bone: B.head });
    add(new THREE.TorusGeometry(0.046, 0.013, 7, 16), { color: '#8c3b40', bone: B.head, matrix: mat(v(knot.x, knot.y + 0.008, knot.z), v(PI / 2, 0, 0)) });
    add(cyl(v(-0.13, knot.y + 0.045, knot.z - 0.01), v(0.13, knot.y + 0.075, knot.z - 0.01), 0.009, 0.007, 6), { color: '#8a5a30', bone: B.head, outline: 0.7 });
    // 背中へ流れる髪
    const fall = (p) => (p.y > 1.26 ? [B.head, B.hairA, smoothstep(1.4 - p.y, 0, 0.16) * 0.6] : [B.hairA, B.hairB, smoothstep(1.26 - p.y, 0, 0.2)]);
    for (let i = 0; i < 12; i++) {
      const a = PI + (i / 11 - 0.5) * 2.7, r = jitter(i + 77), x = Math.sin(a), c = Math.cos(a);
      strand(add, [onHead(a, 0.35, 1.05), onHead(a, -0.1, 1.13), v(x * 0.225, 1.2, c * 0.2), v(x * 0.2, 1.02, c * 0.13 - 0.09), v(x * 0.16 + (r - 0.5) * 0.04, 0.82 + r * 0.1, c * 0.1 - 0.13)], 0.056, { color: tone(color, 0.84 + r * 0.16), bone: fall }, 0.03, 9);
    }
    // 口ひげと、胸まで届くあごひげ
    const beard = (p) => [B.head, B.chest, smoothstep(1.16 - p.y, 0, 0.22) * 0.85];
    for (const s of [-1, 1]) {
      strand(add, [v(s * 0.012, 1.246, 0.222), v(s * 0.06, 1.24, 0.222), v(s * 0.1, 1.19, 0.2), v(s * 0.112, 1.09, 0.185)], 0.03, { color: '#ffffff', bone: beard }, 0.02, 7);
      strand(add, [onHead(s * 1.28, 0.0, 1.03), onHead(s * 1.2, -0.35, 1.07), onHead(s * 0.85, -0.75, 1.1), v(s * 0.06, 1.06, 0.18)], 0.05, { color: tone(color, 0.94), bone: beard }, 0.03, 7);
    }
    for (let i = 0; i < 9; i++) {
      const u = (i - 4) / 4, r = jitter(i + 61);
      strand(add, [v(u * 0.085, 1.175 + Math.abs(u) * 0.03, 0.19 - Math.abs(u) * 0.045), v(u * 0.1, 1.1, 0.205 - Math.abs(u) * 0.03), v(u * 0.08, 0.99, 0.2), v(u * 0.035, 0.87 + Math.abs(u) * 0.05 + r * 0.03, 0.19)], 0.046, { color: tone(color, 0.88 + r * 0.14), bone: beard }, 0.03, 8);
    }
  } else {
    // 横は刈り上げ。生え際は肌の色へなじませる
    const skin = new THREE.Color(SKIN), buzz = new THREE.Color('#9d7d58'), mixed = new THREE.Color(), rel = v();
    shell(add, 1.03, HAIRLINE, {
      bone: B.head, outline: 0, gloss: -1,
      colorAt: (p) => {
        rel.subVectors(p, HEAD);
        const el = Math.asin(clamp(rel.y / 0.215, -1, 1)), az = Math.abs(Math.atan2(rel.x, rel.z));
        return mixed.lerpColors(skin, buzz, smoothstep(el - table(HAIRLINE, az), 0.02, 0.42));
      },
    }, 0, 26, 11);
    shell(add, 1.07, [[0, 0.58], [1.0, 0.62], [1.7, 0.7], [2.5, 0.3], [PI, -0.22]], cap);
    // 丸い房と、その上を回る渦の毛先で、ふんわりした輪郭を作る
    const tuft = (a, e, size, turn, i) => {
      const c = onHead(a, e, 1.1), n = v().subVectors(c, HEAD).normalize();
      const t1 = v().crossVectors(n, v(0, 1, 0.01)).normalize(), t2 = v().crossVectors(t1, n);
      const k = 0.94 + jitter(i) * 0.14;
      const puffBall = new THREE.SphereGeometry(1, 9, 7);
      puffBall.applyMatrix4(new Matrix4().makeBasis(t1, n, v().crossVectors(t1, n)).scale(v(size, size * 0.68, size)).setPosition(c));
      add(puffBall, { color: tone(color, k), gloss: 1, bone: B.head, outline: 0.7 });
      const at = (ang, r, h) => c.clone().addScaledVector(t1, Math.cos(ang) * r * turn).addScaledVector(t2, Math.sin(ang) * r).addScaledVector(n, h);
      const s0 = jitter(i + 13) * 6.28;
      strand(add, [at(s0, size * 0.15, size * 0.66), at(s0 + 1.7, size * 0.6, size * 0.62), at(s0 + 3.4, size * 0.93, size * 0.4), at(s0 + 4.9, size * 1.3, size * 0.34)], size * 0.3, { color: tone(color, k * 1.05) }, size * 0.22, 6);
    };
    [[-0.72, 0.93, 0.066], [-0.02, 0.88, 0.07], [0.7, 0.93, 0.066], [-1.45, 1.05, 0.06], [1.45, 1.05, 0.06], [-0.6, 1.38, 0.074], [0.8, 1.38, 0.074], [PI, 1.36, 0.078], [-2.2, 1.0, 0.072], [2.2, 1.0, 0.072], [PI, 0.85, 0.074], [-2.65, 0.42, 0.064], [2.65, 0.42, 0.064], [PI, 0.34, 0.066], [-2.75, -0.02, 0.05], [2.75, -0.02, 0.05]].forEach(([a, e, size], i) => tuft(a, e, size, i % 2 ? 1 : -1, i));
    add(new THREE.TorusGeometry(0.014, 0.004, 4, 10), { color: '#ffd45e', bone: B.head, gloss: 2, outline: 0, matrix: mat(v(-0.213, 1.29 + DROP, 0.008), v(0, 1.57, 0)) });
  }
}

// ---------- 楽器 ----------
// 楽器ごとの置き方と握る位置(すべて楽器の座標系。z がネックの向き、y が表)
const GEAR = {
  guitar: { pos: v(-0.21, 0.76, 0.1), neck: v(0.34, 0.36, 0.86), face: v(-0.75, 0.62, 0.2), twist: -0.42, fret: 0.25, strum: -0.035, strings: 6, len: 0.44, body: 1 },
  bass: { pos: v(-0.21, 0.74, 0.07), neck: v(0.34, 0.38, 0.85), face: v(-0.75, 0.62, 0.2), twist: -0.5, fret: 0.27, strum: -0.02, strings: 4, len: 0.52, body: 1.12 },
  drum: { pos: v(0, 0.8, 0.3), neck: v(0, -0.28, 0.96), face: v(0, 0.96, 0.28), twist: 0, strings: 0 },
  keys: { pos: v(-0.13, 0.79, 0.205), neck: v(0.93, 0.32, -0.02), face: v(-0.05, 0.62, 0.78), twist: -0.12, fret: 0.3, strum: -0.09 },
};
function gearBasis(G) {
  const z = G.neck.clone().normalize();
  const y = G.face.clone().addScaledVector(z, -G.face.dot(z)).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(v().crossVectors(y, z), y, z));
}

// 左右非対称の胴。[x, z] を順にたどる(x は上側が正)
function bodyShape(k) {
  const s = new THREE.Shape();
  const P = (x, z) => [x * k, -z * k]; // ExtrudeGeometry は XY 平面なので、後で寝かせる
  s.moveTo(...P(0, -0.17));
  s.bezierCurveTo(...P(0.09, -0.185), ...P(0.17, -0.12), ...P(0.135, -0.045));
  s.bezierCurveTo(...P(0.1, 0.005), ...P(0.09, 0.02), ...P(0.115, 0.075));
  s.bezierCurveTo(...P(0.14, 0.14), ...P(0.12, 0.185), ...P(0.092, 0.19));
  s.bezierCurveTo(...P(0.075, 0.14), ...P(0.055, 0.105), ...P(0.02, 0.105));
  s.bezierCurveTo(...P(-0.02, 0.105), ...P(-0.05, 0.1), ...P(-0.07, 0.135));
  s.bezierCurveTo(...P(-0.11, 0.13), ...P(-0.095, 0.05), ...P(-0.085, 0.01));
  s.bezierCurveTo(...P(-0.08, -0.03), ...P(-0.14, -0.055), ...P(-0.13, -0.11));
  s.bezierCurveTo(...P(-0.12, -0.165), ...P(-0.06, -0.16), ...P(0, -0.17));
  return s;
}

function buildGear(add, weapon, team, pose) {
  const G = GEAR[weapon];
  const M = new Matrix4().compose(pose.pos, pose.quat, v(1, 1, 1));
  const g = (geo, o) => add(geo, { bone: B.gear, outline: 0.7, ...o, matrix: M });
  const metal = '#cfd4de', black = '#2a2433', ivory = '#f4ecd8';
  if (weapon === 'drum') {
    const R = 0.165;
    const lathe = (pts) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 20);
    g(lathe([[0.02, -0.074], [R * 0.96, -0.072], [R * 0.93, -0.02], [R * 0.93, 0.02], [R * 0.96, 0.052]]), { color: '#8a3f24' });
    g(cyl(v(0, -0.012, 0), v(0, 0.012, 0), R * 0.945, R * 0.945, 20, true), { color: team, outline: 0 });
    g(lathe([[R * 0.96, 0.052], [R * 0.9, 0.058], [0.001, 0.058]]), { color: '#fbf7ee', outline: 0 });
    for (const y of [-0.068, 0.058]) g(new THREE.TorusGeometry(R * 0.975, 0.011, 4, 20).rotateX(Math.PI / 2).translate(0, y, 0), { color: metal, gloss: 2 });
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) / 8 * Math.PI * 2, x = Math.cos(a) * R, z = Math.sin(a) * R;
      g(cyl(v(x, -0.067, z), v(x, 0.055, z), 0.006, 0.006, 4), { color: metal, gloss: 2, outline: 0 });
      g(ball(v(x, 0, z), 0.012, 0.022, 0.012, 5, 4), { color: metal, gloss: 2, outline: 0 });
    }
    return;
  }
  if (weapon === 'keys') return buildKeys(g, team, pose);
  const k = G.body, len = G.len, top = 0.031;
  const flatten = (geo, y) => geo.rotateX(-Math.PI / 2).translate(0, y, 0);
  const wood = new THREE.ExtrudeGeometry(bodyShape(k), { depth: 0.042, bevelThickness: 0.009, bevelSize: 0.008, bevelSegments: 1, curveSegments: 5 });
  flatten(wood, -0.021);
  // 表と裏は木目、側面はチーム色
  const p = wood.attributes.position, uv = wood.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, clamp(p.getX(i) / (0.34 * k) + 0.5, 0, 1), clamp(p.getZ(i) / (0.4 * k) + 0.5, 0, 1));
  g(wood, { rect: WOOD });
  g(flatten(new THREE.ExtrudeGeometry(bodyShape(k * 1.035), { depth: 0.016, bevelEnabled: false, curveSegments: 5 }), -0.008), { color: team, outline: 0 });
  const guard = new THREE.Shape();
  guard.moveTo(-0.01, -0.11); guard.quadraticCurveTo(0.09, -0.08, 0.075, 0.02); guard.quadraticCurveTo(0.055, 0.075, 0.09, 0.14);
  guard.quadraticCurveTo(0.02, 0.07, -0.05, 0.085); guard.quadraticCurveTo(-0.045, -0.02, -0.075, -0.05); guard.quadraticCurveTo(-0.06, -0.1, -0.01, -0.11);
  g(flatten(new THREE.ExtrudeGeometry(guard, { depth: 0.006, bevelEnabled: false, curveSegments: 4 }).scale(-k, -k, 1), top - 0.001), { color: ivory, outline: 0 });
  for (const z of [-0.045, 0.035]) g(block(v(0, top + 0.012, z), 0.085, 0.014, 0.034), { color: black, gloss: 2, outline: 0 });
  g(block(v(0, top + 0.012, -0.11 * k), 0.075, 0.016, 0.026), { color: metal, gloss: 2, outline: 0 });
  for (const [x, z] of [[-0.075, -0.08], [-0.09, -0.12], [-0.045, -0.135]]) g(cyl(v(x * k, top, z * k), v(x * k, top + 0.022, z * k), 0.015, 0.012, 8), { color: metal, gloss: 2, outline: 0 });
  // ネックと指板
  g(block(v(0, 0.012, 0.08 + len / 2 - 0.04), 0.048, 0.03, len - 0.08), { color: '#d99a55' });
  g(block(v(0, 0.031, 0.04 + len / 2), 0.044, 0.01, len - 0.02), { color: '#4a2a22', outline: 0 });
  for (let i = 1; i <= 8; i++) {
    const z = 0.05 + (len - 0.02) * (1 - 0.88 ** i) / (1 - 0.88 ** 9);
    g(block(v(0, 0.0375, z), 0.044, 0.004, 0.005), { color: metal, outline: 0 });
    if (i % 2) g(block(v(0, 0.0368, z - 0.014), 0.009, 0.002, 0.009), { color: ivory, outline: 0 });
  }
  // ヘッドと糸巻き
  const headLen = weapon === 'bass' ? 0.13 : 0.1;
  g(loft([[0, 0.022], [headLen * 0.25, 0.028], [headLen * 0.85, 0.036], [headLen * 1.2, 0.006]].map(([z, w], i) => ({ p: v(i > 1 ? 0.008 : 0, 0.012, len + 0.02 + z), rx: w, rz: 0.011 })), 8, v(0, 1, 0)), { color: '#f1e3c4' });
  g(block(v(0.004, 0.027, len + 0.02 + headLen * 0.55), 0.016, 0.004, headLen * 0.6), { color: team, outline: 0 });
  const peg = weapon === 'bass' ? 0.016 : 0.01;
  for (let i = 0; i < G.strings; i++) {
    const x = (i / (G.strings - 1) - 0.5) * 0.032;
    g(cyl(v(x * 1.3, top + 0.022, -0.11 * k), v(x, 0.04, len + 0.03), weapon === 'bass' ? 0.0028 : 0.0018, undefined, 3, true), { color: ivory, outline: 0 });
    const side = i < G.strings / 2 ? -1 : 1, z = len + 0.05 + (i % (G.strings / 2)) * (headLen - 0.04) / (G.strings / 2 - 1 || 1);
    g(cyl(v(side * 0.028, 0.012, z), v(side * 0.05, 0.012, z), 0.006, 0.006, 4), { color: metal, outline: 0 });
    g(ball(v(side * 0.052, 0.012, z), peg, peg * 0.6, peg, 6, 4), { color: metal, gloss: 2, outline: 0.5 });
  }
}

// 鍵盤の胴。[x, z]。x は奥の辺が正、z はネック側が正。右端(-z)を張り出させる
function keysShape() {
  const s = new THREE.Shape(), P = (x, z) => [x, -z];
  s.moveTo(...P(-0.088, 0.17));
  s.lineTo(...P(-0.088, -0.24));
  s.quadraticCurveTo(...P(-0.09, -0.29), ...P(-0.04, -0.292));
  s.lineTo(...P(0.085, -0.3));
  s.quadraticCurveTo(...P(0.15, -0.3), ...P(0.142, -0.24));
  s.quadraticCurveTo(...P(0.096, -0.19), ...P(0.096, -0.12));
  s.lineTo(...P(0.096, 0.15));
  s.quadraticCurveTo(...P(0.092, 0.2), ...P(0.038, 0.222));
  s.lineTo(...P(-0.042, 0.222));
  s.quadraticCurveTo(...P(-0.086, 0.218), ...P(-0.088, 0.17));
  return s;
}

function buildKeys(g, team, pose) {
  const black = '#2a2433', ivory = '#fffaf0', metal = '#cfd4de', top = 0.023;
  const lit = { color: tone(team, 1.15), gloss: 3, outline: 0 };
  const flatten = (geo, y) => geo.rotateX(-Math.PI / 2).translate(0, y, 0);
  g(flatten(new THREE.ExtrudeGeometry(keysShape(), { depth: 0.03, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 4 }), -0.015), { color: black });
  // 縁。胴より一回り大きい板を中ほどに挟む
  const rim = flatten(new THREE.ExtrudeGeometry(keysShape(), { depth: 0.018, bevelEnabled: false, curveSegments: 4 }), -0.009);
  g(rim.translate(0, 0, 0.035).scale(1.16, 1, 1.045).translate(0, 0, -0.035), lit);
  // 白鍵14。低い音がネック側。黒鍵は C D の後ろに2つ、F G A の後ろに3つ
  const w = 0.029, low = 0.176;
  for (let i = 0; i < 14; i++) {
    g(block(v(-0.026, top + 0.006, low - (i + 0.5) * w), 0.108, 0.012, w - 0.004), { color: ivory, gloss: -1, outline: 0 });
    if ([0, 1, 3, 4, 5].includes(i % 7)) g(block(v(-0.001, top + 0.017, low - (i + 1) * w), 0.058, 0.014, 0.017), { color: black, outline: 0 });
  }
  g(block(v(0.036, top + 0.012, -0.027), 0.01, 0.01, 0.41), { color: team, outline: 0 });
  // 液晶とつまみ
  g(block(v(0.07, top + 0.003, 0.085), 0.038, 0.008, 0.084), { color: metal, outline: 0 });
  g(block(v(0.07, top + 0.007, 0.085), 0.028, 0.004, 0.072), { color: '#8ff0d8', gloss: 3, outline: 0 });
  for (const z of [-0.02, -0.065, -0.11]) {
    g(cyl(v(0.069, top, z), v(0.069, top + 0.022, z), 0.014, 0.012, 8), { color: metal, gloss: 2, outline: 0 });
    g(block(v(0.076, top + 0.023, z), 0.011, 0.003, 0.004), { color: black, outline: 0 });
  }
  // 裏の光る帯。ゲームの後ろ視点から見える
  for (const [x, z, sx, sz] of [[0.02, -0.25, 0.19, 0.018], [0.055, -0.02, 0.016, 0.36], [-0.05, -0.02, 0.016, 0.36]]) g(block(v(x, -top - 0.001, z), sx, 0.005, sz), lit);
  // 銃口。楽器が傾いていても世界の前を向ける
  const aim = v(0, 0, 1).applyQuaternion(pose.quat.clone().invert());
  const root = v(0.096, 0.004, -0.25), tip = root.clone().addScaledVector(aim, 0.085);
  g(cyl(root, tip, 0.038, 0.032, 10), { color: metal, gloss: 2 });
  const face = (geo, at) => geo.applyQuaternion(new Quaternion().setFromUnitVectors(v(0, 0, 1), aim)).translate(at.x, at.y, at.z);
  g(face(new THREE.TorusGeometry(0.032, 0.011, 6, 16), tip), { ...lit, outline: 0.7 });
  g(face(new THREE.CircleGeometry(0.03, 12), tip.clone().addScaledVector(aim, 0.002)), lit);
  // 左手で握る短いネック。先は丸い握り玉で、ギターのヘッドと形を変える
  g(block(v(0, 0.002, 0.29), 0.05, 0.034, 0.15), { color: '#f4f1ea' });
  for (const [z, color] of [[0.243, team], [0.344, team]]) g(block(v(0, 0.002, z), 0.056, 0.04, 0.012), { color, outline: 0 });
  for (const z of [0.265, 0.285]) g(cyl(v(0, 0.019, z), v(0, 0.026, z), 0.008, 0.008, 8), lit);
  g(cyl(v(0.006, 0.019, 0.318), v(0.03, 0.019, 0.318), 0.012, 0.012, 10), { color: black, gloss: 2, outline: 0 });
  g(ball(v(0, 0.002, 0.374), 0.036, 0.028, 0.03, 10, 8), { color: black });
  g(new THREE.TorusGeometry(0.031, 0.007, 5, 14).translate(0, 0.002, 0.37), lit);
}

// 体に掛けるストラップ。背中を斜めに横切る
function buildStrap(add, weapon, team, pose, puff) {
  const color = '#3b2c44';
  const ribbon = (pts) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const rings = Array.from({ length: 17 }, (_, i) => {
      const p = curve.getPoint(i / 16);
      return { p, rx: 0.017, rz: 0.006, out: v(p.x * 0.6, 0, p.z).normalize() };
    });
    add(loft(rings, 6), { color, bone: (p) => torsoBone(p), outline: 0.5 });
    for (const i of [5, 11]) add(ball(rings[i].p.clone().addScaledVector(rings[i].out, 0.007), 0.01, 0.01, 0.01, 6, 4), { color: team, bone: torsoBone(rings[i].p), outline: 0 });
  };
  const on = (y, a) => onTorso(y, a, puff * 1.02, 0.014);
  if (weapon === 'drum') {
    for (const s of [-1, 1]) {
      ribbon([on(0.76, Math.PI - s * 0.85), on(0.96, Math.PI - s * 0.95), v(s * 0.095, 1.09, -0.02), on(1.04, s * 0.7), on(0.93, s * 0.55), v(s * 0.1, 0.84, 0.18)]);
    }
    return [v(0.1, 0.84, 0.18), v(-0.1, 0.84, 0.18)];
  }
  const onGear = (x, y, z) => v(x, y, z).applyQuaternion(pose.quat).add(pose.pos);
  const keys = weapon === 'keys', k = GEAR[weapon].body;
  const end = keys ? onGear(0.02, -0.015, -0.29) : onGear(0, 0, -0.17 * k);
  const horn = keys ? onGear(0.08, -0.015, 0.18) : onGear(0.1 * k, 0, 0.14 * k);
  // 背中の模様を隠さないよう、下と脇へ寄せて回す
  ribbon([end, on(0.69, Math.PI + 0.9), on(0.715, Math.PI + 0.15), on(0.775, Math.PI - 0.6), on(0.91, Math.PI - 0.98), on(1.02, Math.PI - 0.75), v(0.1, 1.085, -0.01), on(1.0, 0.55), on(0.93, keys ? 0.45 : -0.1), horn]);
  return [end, horn];
}

// ドラムの手の構え。左手の値で [手首の位置, 指の向き, 親指の向き]
const DRUM_POSE = {
  slam: [[0.22, 0.75, 0.37], [0.1, -0.9, -0.4], [0.1, -0.4, 0.9]],
  windup: [[0.31, 1.2, -0.02], [0.2, 0.3, -0.9], [-0.2, 0.75, -0.6]],
  // 連打。strike はスティックの先がスネアの面に触れる位置
  strike: [[0.19, 0.957, 0.12], [0.1, -0.85, -0.5], [0.45, -0.4, 0.8]],
  top: [[0.37, 1.13, 0.08], [0.1, -0.5, 0.85], [-0.35, 0.85, 0.4]],
  cheer: [[0.22, 1.4, 0.2], [-0.45, 0.9, 0], [0.9, 0.45, 0]],
  lose: [[0.27, 0.62, 0.02], [0, -0.6, -0.8], [0, -0.8, 0.6]],
};
// 持ち手に依らない腕の構え。書き方は DRUM_POSE と同じ
const ARM_UP = [[0.38, 1.4, 0.08], [-0.45, 0.9, 0], [1, 0.4, 0.3]];
const ARM_HANG = [[0.31, 0.62, 0.02], [0, -1, 0], [0, 0, 1]];

// 演出中の楽器の置き方。show は勝ちと引き分けで正面に絵を見せる構え、lose はだらりと下げた構え。null は試合中のまま
const stringed = {
  show: { pos: v(-0.11, 0.78, 0.18), neck: v(0.86, 0.34, 0.22), face: v(-0.15, 0.1, 1) },
  lose: { pos: v(-0.11, 0.74, 0.18), neck: v(0.75, -0.45, 0.3), face: v(-0.15, 0.1, 1) },
};
const MOOD_GEAR = {
  guitar: stringed,
  bass: stringed,
  drum: { show: null, lose: { pos: v(0, 0.75, 0.3), neck: v(0, -0.56, 0.83), face: v(0, 0.83, 0.56) } },
  keys: { show: null, lose: { pos: v(-0.13, 0.73, 0.215), neck: v(0.72, 0.69, -0.02), face: v(-0.3, 0.33, 0.88) } },
};

// ---------- 組み立て ----------
export function createCharacter({ look, team, weapon, colors }) {
  const color = colors[team];
  const G = GEAR[weapon];
  const pose = { pos: G.pos.clone(), quat: gearBasis(G) };

  const bones = BONES.map(([name]) => Object.assign(new THREE.Bone(), { name }));
  BONES.forEach(([name, parent, at], i) => {
    const b = bones[i];
    if (!parent) b.position.copy(at);
    else { bones[B[parent]].add(b); b.position.subVectors(at, bonePos(parent)); }
  });
  const bone = Object.fromEntries(bones.map((b) => [b.name, b]));
  bone.gear.position.subVectors(pose.pos, bonePos('chest'));
  bone.gear.quaternion.copy(pose.quat);

  const builder = createBuilder();
  buildBody(builder.add, look, color);
  buildHead(builder.add, look);
  buildGear(builder.add, weapon, color, pose);
  const strapFrom = builder.count();
  const ties = buildStrap(builder.add, weapon, color, pose, LOOKS[look].puff);
  const strapTo = builder.count();
  if (weapon === 'drum') {
    for (const S of ['L', 'R']) {
      const w = bonePos('hand' + S), x = w.x - (S === 'L' ? 0.016 : -0.016), y = w.y - 0.05;
      builder.add(cyl(v(x, y, -0.04), v(x, y, 0.23), 0.011, 0.007, 6), { color: '#e8c088', bone: B['hand' + S], outline: 0.6 });
      builder.add(ball(v(x, y, 0.235), 0.012, 0.012, 0.018, 6, 4), { color: '#e8c088', bone: B['hand' + S], outline: 0.6 });
    }
  }
  const geometry = builder.build();
  // 演出で楽器を動かしてもストラップが離れないよう、楽器側の端だけ追従する変形を持たせる
  const moods = ['show', 'lose'].map((key) => {
    const m = MOOD_GEAR[weapon][key] ?? G;
    return { pos: m.pos, quat: gearBasis(m) };
  });
  {
    const p = geometry.attributes.position, at = v(), to = v();
    geometry.morphAttributes.position = moods.map((m) => {
      const delta = new Float32Array(p.count * 3), turn = m.quat.clone().multiply(pose.quat.clone().invert());
      for (let i = strapFrom; i < strapTo; i++) {
        at.fromBufferAttribute(p, i);
        const w = 1 - smoothstep(Math.min(...ties.map((t) => t.distanceTo(at))), 0.02, 0.3);
        to.subVectors(at, pose.pos).applyQuaternion(turn).add(m.pos).sub(at).multiplyScalar(w).toArray(delta, i * 3);
      }
      return new THREE.BufferAttribute(delta, 3);
    });
    geometry.morphTargetsRelative = true;
  }

  // 3段の影。影の段にも色味を残す(値は線形色空間)
  const steps = [[150, 122, 172], [150, 122, 172], [214, 196, 214], [255, 250, 244], [255, 250, 244]];
  const gradient = new THREE.DataTexture(new Uint8Array([0, 1, 1, 2, 3, 3].flatMap((i) => [...steps[Math.min(i + (i > 1), 4)], 255])), 6, 1);
  gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
  gradient.needsUpdate = true;

  const atlas = atlasTexture(look, color);
  const faceMap = faceTexture(look), moodMap = faceTexture(look, 4);
  const glow = { value: new THREE.Vector2() };
  const bodyMat = toon(gradient, { vertexColors: true, map: atlas }, glow);
  const faceMat = toon(gradient, { map: faceMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const lineMat = outlineMaterial();

  const root = new THREE.Group();
  const body = new THREE.Group();
  const mesh = new THREE.SkinnedMesh(geometry, bodyMat);
  const outline = new THREE.SkinnedMesh(geometry, lineMat);
  body.add(bone.hips, mesh, outline);
  root.add(body);
  body.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  mesh.bind(skeleton);
  outline.bind(skeleton);
  // 姿勢で立ち姿の外へ出るので、視錐台の判定は大きめの球で済ませる
  for (const m of [mesh, outline]) m.boundingSphere = new THREE.Sphere(v(0, 0.85, 0), 1.3);

  const faceGeo = surface(20, 16, (u, w) => onHead(lerp(-1.3, 1.3, u), lerp(-1.15, 0.5, w), 1.005).sub(bonePos('head')));
  {
    const p = faceGeo.attributes.position, t = faceGeo.attributes.uv;
    const fx = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) fx[i * 3 + 1] = -1;
    // 正面から投影して貼る。横から見ても目鼻がずれない
    for (let i = 0; i < p.count; i++) t.setXY(i, p.getX(i) / 0.44 + 0.5, (p.getY(i) + bonePos('head').y - HEAD.y + 0.22) / 0.44);
    faceGeo.setAttribute('fx', new THREE.BufferAttribute(fx, 3));
  }
  bone.head.add(new THREE.Mesh(faceGeo, faceMat));
  moodMap.offset.set(0, 0.5);

  const moundGeo = new THREE.SphereGeometry(1, 14, 8);
  const moundMat = new THREE.MeshLambertMaterial({ color, transparent: true });
  const mound = new THREE.Mesh(moundGeo, moundMat);
  mound.scale.set(0.45, 0.14, 0.45);
  root.add(mound);
  const shadowGeo = new THREE.RingGeometry(0.0001, 0.35, 36, 6).rotateX(-Math.PI / 2);
  {
    const p = shadowGeo.attributes.position, c = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) c[i * 4 + 3] = 1 - smoothstep(Math.hypot(p.getX(i), p.getZ(i)), 0.14, 0.35);
    shadowGeo.setAttribute('color', new THREE.BufferAttribute(c, 4));
  }
  const shadowMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.32, depthWrite: false });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  const object = new THREE.Group();
  object.add(root, shadow);
  // ---------- 動き ----------
  const anim = {
    time: look * 1.7, phase: 0, run: 0, air: 0, land: 0, grounded: true, sinceShot: 99, shots: 0, sinceHurt: 99, flinch: 0,
    dive: 0, pop: 0, popV: 0, blink: 1 + look * 0.6, x: 0, z: 0, yaw: 0,
    swayX: 0, swayXV: 0, swayZ: 0, swayZV: 0, tipX: 0, tipXV: 0,
    combo: 0, wound: false, slam: false,
    win: 0, lose: 0, draw: 0, moodT: 0,
  };
  // 演出中は、試合の値の代わりにこの静かな状態を使う
  const rest = { yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, grounded: true, submerged: false, sinceShot: 99, sinceHurt: 99, charge: 0, windup: 0 };
  const cheer = [[0, 0, 0], [0, 0, 0], [1, 0.3, 0.3]], scratch = [[0, 0, 0], [0.35, 0.93, 0], [0, 0, 1]];
  if (weapon === 'drum') scratch[2] = [-0.5, 0.85, -0.2];
  const toeIn = new Quaternion(), shoulderY = bone.armL.position.y;
  const target = v(), pole = v(), tmp = v(), dir = v(), elbow = v(), q = new Quaternion(), qWorld = new Quaternion(), inv = new Matrix4(), basis = new Matrix4();
  const hx = v(), hy = v(), hz = v(), footAt = [v(), v()];
  const bind = (a, b) => v().subVectors(bonePos(b), bonePos(a));
  const limbs = Object.fromEntries(['L', 'R'].flatMap((S) => [['arm' + S, ['arm' + S, 'fore' + S, 'hand' + S]], ['leg' + S, ['leg' + S, 'shin' + S, 'foot' + S]]]).map(([key, [a, b, c]]) => {
    const u = bind(a, b), l = bind(b, c);
    return [key, { upper: bone[a], lower: bone[b], end: bone[c], a: u.length(), b: l.length(), u: u.normalize(), l: l.normalize() }];
  }));

  // 2本の骨で先端を target(世界座標)へ届かせる。pole は肘や膝を向ける向き
  function reach(limb, to, toward, endQuat) {
    const { upper, lower, end, a, b } = limb;
    inv.copy(upper.parent.matrixWorld).invert();
    dir.copy(to).applyMatrix4(inv).sub(upper.position);
    const d = clamp(dir.length(), Math.abs(a - b) + 1e-3, a + b - 1e-4);
    dir.normalize();
    pole.copy(toward).transformDirection(inv);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const cos = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    elbow.copy(dir).multiplyScalar(a * cos).addScaledVector(pole, a * Math.sqrt(1 - cos * cos));
    upper.quaternion.setFromUnitVectors(limb.u, tmp.copy(elbow).normalize());
    tmp.copy(dir).multiplyScalar(d).sub(elbow).normalize().applyQuaternion(q.copy(upper.quaternion).invert());
    lower.quaternion.setFromUnitVectors(limb.l, tmp);
    upper.updateWorldMatrix(false, true);
    lower.getWorldQuaternion(qWorld).invert();
    end.quaternion.copy(qWorld.multiply(endQuat));
  }

  // 手の向きを、指の向きと親指の向き(世界座標)から作る
  function handQuat(out, fingers, thumb) {
    hy.copy(fingers).negate().normalize();
    hz.copy(thumb).addScaledVector(hy, -hy.dot(thumb)).normalize();
    hx.crossVectors(hy, hz);
    return out.setFromRotationMatrix(basis.makeBasis(hx, hy, hz));
  }
  const gx = v(), gy = v(), gz = v(), fingers = v(), thumb = v(), qHand = new Quaternion(), qYaw = new Quaternion(), up = v(0, 1, 0);
  const inWorld = (out, x, y, z) => out.set(x, y, z).applyQuaternion(qYaw);

  function spring(key, goal, k, c, dt) {
    anim[key + 'V'] += ((goal - anim[key]) * k - anim[key + 'V'] * c) * dt;
    anim[key] = clamp(anim[key] + anim[key + 'V'] * dt, -1.2, 1.2);
  }

  // ドラムの手の位置・指・親指を k の割合で上書きする
  function blend(k, s, [at, f, t]) {
    if (!k) return;
    target.lerp(root.localToWorld(tmp.set(s * at[0], at[1] + body.position.y, at[2])), k);
    fingers.lerp(inWorld(tmp, -s * f[0], f[1], f[2]), k);
    thumb.lerp(inWorld(tmp, -s * t[0], t[1], t[2]), k);
  }

  // 弦や鍵盤の右手を、勝ち・負け・引き分けの構えで上書きする
  function moodArm(k, winPose, lose, draw) {
    thumb.copy(gz);
    blend(k, -1, winPose);
    blend(lose, -1, ARM_HANG);
    blend(draw, -1, scratch);
  }

  function update(player, view, dt) {
    object.visible = player.alive;
    if (!player.alive) { anim.dive = anim.combo = 0; anim.grounded = true; anim.flinch = 0; anim.wound = anim.slam = false; return; }
    const { x, y, z, floor, friend, blink, mood, still } = view;
    if (mood) { rest.yaw = player.yaw; player = rest; }
    const firing = !mood && (view.firing ?? player.sinceShot < 0.25);
    // 長いフレームではばねが発散するので上限を置く
    dt = Math.min(dt, 1 / 30);
    anim.time += dt;
    // 勝ち負けの構えは約0.2秒で混ぜる。どれも0なら試合中の見た目そのまま
    for (const key of ['win', 'lose', 'draw']) anim[key] = clamp(anim[key] + (mood === key ? dt : -dt) / 0.2, 0, 1);
    const win = smoothstep(anim.win, 0, 1), lose = smoothstep(anim.lose, 0, 1), draw = smoothstep(anim.draw, 0, 1);
    const calm = still ? Math.max(win, lose, draw) : 0, live = 1 - calm;
    anim.moodT = anim.win || anim.lose || anim.draw ? anim.moodT + dt : 0;
    // 拍は look ごとにずらす
    const beat = still ? 0 : anim.moodT * 1.9 + look * 0.29;
    const hop = still ? 0 : Math.abs(Math.sin(Math.PI * beat)) * win;
    const nod = still ? 0 : Math.sin(Math.PI * 2 * beat) * win, rock = still ? 0 : Math.sin(Math.PI * beat) * win;
    const sigh = Math.sin(anim.time * 1.7) * lose * live;
    root.position.set(x, y, z);
    root.rotation.y = player.yaw;
    qYaw.setFromAxisAngle(up, player.yaw);

    const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
    const lx = player.vx * cos - player.vz * sin, lz = player.vx * sin + player.vz * cos;
    const speed = Math.hypot(lx, lz);
    anim.run = damp(anim.run, player.grounded ? Math.min(1, speed / 4) : 0, 14, dt);
    anim.air = damp(anim.air, player.grounded ? 0 : 1, 18, dt);
    if (player.grounded && !anim.grounded) anim.land = 1;
    anim.grounded = player.grounded;
    anim.land = damp(anim.land, 0, 11, dt);
    if (player.sinceShot < anim.sinceShot) { anim.shots++; anim.slam = anim.wound; anim.wound = false; }
    anim.sinceShot = player.sinceShot;
    if (player.sinceHurt < anim.sinceHurt) anim.flinch = 1;
    anim.sinceHurt = player.sinceHurt;
    // 演出から戻った直後を、撃った・撃たれたと数えない
    if (mood) anim.sinceShot = anim.sinceHurt = 0;
    anim.flinch = damp(anim.flinch, 0, 9, dt);

    // 潜る: 素早く沈む。出るときはばねで跳ね上がる
    if (player.submerged) { anim.dive = Math.min(1, anim.dive + dt * 9); anim.pop = anim.popV = 0; }
    else {
      if (anim.dive > 0.5) { anim.pop = -0.45; anim.popV = 6; }
      anim.dive = 0;
      anim.popV += (-anim.pop * 260 - anim.popV * 17) * dt;
      anim.pop += anim.popV * dt;
    }
    body.position.y = -anim.dive * 1.5 + anim.pop + hop * 0.085;
    body.visible = anim.dive < 1 && !blink;
    // 相手のふくらみは、動いているときだけうっすら見せる
    mound.visible = player.submerged && (friend || Math.hypot(player.vx, player.vz) > 1);
    moundMat.opacity = friend ? 0.9 : 0.25;
    shadow.visible = !player.submerged;
    shadow.position.set(x, floor + 0.02, z);

    // ためと振りかぶりと連打。持たない楽器では常に0
    const charge = weapon === 'keys' ? clamp(player.charge || 0, 0, 1) : 0;
    const drum = weapon === 'drum';
    const windup = drum ? clamp(player.windup || 0, 0, 1) : 0;
    if (windup > 0) anim.wound = true;
    const slam = anim.slam ? smoothstep(player.sinceShot, 0, 0.07) * (1 - smoothstep(player.sinceShot, 0.16, 0.32)) : 0;
    // 連打は beat が1以上の間。hitNo の偶奇で叩く手が決まり、swing は次の一打までの進み
    const hitNo = drum && player.beat >= 1 ? player.beat : 0;
    const goal = hitNo ? 1 - smoothstep(player.sinceShot, 0.22, 0.35) : 0;
    anim.combo = Math.min(goal, anim.combo + dt / 0.06);
    const combo = anim.combo, swing = clamp(player.sinceShot / 0.2, 0, 1);
    const tap = combo * Math.exp(-player.sinceShot * 16), sway = combo * (hitNo % 2 ? -1 : 1) * Math.cos(Math.PI * swing);
    glow.value.set(charge, anim.time);

    // 走りの足: 接地中の足は体の移動ぶんだけ後ろへ送るので滑らない
    const duty = lerp(0.55, 0.3, clamp(speed / 6, 0, 1));
    const stride = Math.min(0.44, 0.08 + speed * 0.08);
    if (player.grounded && speed > 0.2) anim.phase = (anim.phase + speed * dt * duty / stride) % 1;
    const run = anim.run, air = anim.air, land = anim.land, breath = Math.sin(anim.time * 2.4) * live;
    const shot = player.sinceShot;
    const recoil = weapon === 'keys' ? (shot < 0.35 ? Math.exp(-shot * 9) * (1 - shot / 0.35) * 1.8 : 0)
      : shot < 0.3 ? Math.exp(-shot * 20) * (weapon === 'bass' ? 1.6 : weapon === 'drum' ? 0.6 : 1) : 0;
    const flinch = anim.flinch;

    bone.hips.position.y = 0.66 - 0.012 - charge * 0.05 - tap * 0.012 - slam * 0.05 - run * (0.045 - 0.022 * Math.abs(Math.cos(anim.phase * Math.PI * 2))) - land * 0.09 + breath * 0.003 * (1 - run) - (win - hop) * 0.03 - lose * 0.025 + sigh * 0.006;
    bone.hips.rotation.set(run * clamp(lz / 6, -1, 1) * 0.14, G.twist * 0.35, -run * clamp(lx / 6, -1, 1) * 0.1);
    // 前傾は正、のけぞりは負
    const lean = charge * 0.08 + combo * 0.05 + slam * 0.18 - windup * 0.14 - win * 0.06 + lose * 0.12 + sigh * 0.025;
    bone.spine.rotation.set(run * clamp(lz / 6, -0.5, 1) * 0.1 + land * 0.12 - flinch * 0.22 + lean, G.twist * 0.25, Math.sin(anim.phase * Math.PI * 2) * 0.04 * run + rock * 0.09);
    bone.chest.rotation.set(-player.pitch * 0.35 + tap * 0.07 - recoil * 0.07 - flinch * 0.2 + breath * 0.012 + lean * 0.5, G.twist * 0.4 + sway * 0.09, flinch * 0.08);
    // 胴をひねっても顔は前を向く
    bone.neck.rotation.set(-player.pitch * 0.15 - lean * 0.4, -G.twist * 0.45 + draw * 0.08, 0);
    bone.head.rotation.set(-player.pitch * 0.25 - run * 0.06 - flinch * 0.3 + breath * 0.008 - lean * 0.8 + tap * 0.12 + nod * 0.13 + lose * 0.22, -G.twist * 0.55, Math.sin(anim.time * 1.3) * 0.025 * (1 - run) * live + flinch * 0.12 + rock * 0.12 + lose * 0.07 - draw * 0.24 + sway * 0.07);
    bone.armL.position.y = shoulderY - lose * 0.022 - sway * 0.014;
    bone.armR.position.y = shoulderY - lose * 0.022 + sway * 0.014;
    bone.gear.position.subVectors(pose.pos, bonePos('chest'));
    bone.gear.quaternion.copy(pose.quat);
    bone.gear.position.z -= recoil * 0.025;
    bone.gear.position.y += breath * 0.003 - land * 0.015 + charge * 0.02;
    for (let i = 0; i < 2; i++) {
      const m = moods[i], k = i ? lose : Math.min(1 - lose, win + draw);
      bone.gear.position.addScaledVector(tmp.subVectors(m.pos, pose.pos), k);
      if (k) bone.gear.quaternion.slerp(m.quat, k / (i ? 1 : 1 - lose));
      mesh.morphTargetInfluences[i] = outline.morphTargetInfluences[i] = k;
    }
    // 一打ごとにスネアが沈む
    bone.gear.position.y -= tap * 0.018;

    // 髪と紐は速度に遅れて揺れる
    spring('swayX', clamp(lz * 0.13 - player.vy * 0.07 + (hop - 0.6 * win) * 0.4 * live, -0.5, 1), 90, 9, dt);
    spring('swayZ', clamp(-lx * 0.1, -0.7, 0.7) + Math.sin(anim.time * 1.7) * 0.09 * live + rock * 0.2, 80, 7, dt);
    spring('tipX', anim.swayX, 120, 7, dt);
    // 後ろへ跳ね上がると背後から頭と重なって見えなくなるので、前後は小さく抑える
    // 足の運びの揺れはばねより速いので、直接足して左右に振る。毛先は少し遅らせる
    const step = anim.phase * Math.PI * 2;
    bone.hairA.rotation.set(clamp(anim.swayX * 0.22 + bone.chest.rotation.x * 0.4, -0.05, 0.3), 0, anim.swayZ * 0.5 + Math.sin(step) * 0.22 * run);
    bone.hairB.rotation.set(clamp(anim.tipX * 0.2, -0.08, 0.24), 0, anim.swayZ * 0.4 + Math.sin(step - 1.1) * 0.3 * run);
    bone.cord.rotation.set(-Math.max(0, anim.swayX) * 0.5, 0, anim.swayZ * 0.4);

    body.position.x = 0;
    root.updateMatrixWorld(true);

    // 脚
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, at = footAt[i];
      let fx = s * (0.105 + charge * 0.035 + win * 0.02 - lose * 0.01), fy = 0.1, fz = s * (0.015 + charge * 0.05);
      if (speed > 0.2) {
        const f = (anim.phase + i * 0.5) % 1;
        let off, lift = 0;
        if (f < duty) off = stride * (0.5 - f / duty);
        else {
          const t = (f - duty) / (1 - duty);
          off = stride * (t * t * (3 - 2 * t) - 0.5);
          lift = Math.sin(Math.PI * t) * 0.15;
        }
        fx += lx / speed * off * run; fz += lz / speed * off * run; fy += lift * run;
      }
      const rise = smoothstep(player.vy, -3, 3);
      fx = lerp(fx, s * 0.11, air);
      fy = lerp(fy, lerp(0.14, i ? 0.2 : 0.3, rise), air);
      fz = lerp(fz, lerp(s * 0.05, i ? -0.14 : 0.08, rise), air);
      fy += hop * (i ? 0.015 : 0.045);
      root.localToWorld(at.set(fx, fy + body.position.y, fz));
      q.setFromAxisAngle(tmp.set(1, 0, 0), (fy - 0.1) * 1.6);
      qHand.copy(qYaw).multiply(toeIn.setFromAxisAngle(up, -s * lose * 0.24)).multiply(q);
      reach(limbs['leg' + (i ? 'R' : 'L')], at, inWorld(target, s * (0.12 - lose * 0.3), 0, 1), qHand);
    }

    // 腕
    bone.gear.getWorldQuaternion(q);
    gx.set(1, 0, 0).applyQuaternion(q); gy.set(0, 1, 0).applyQuaternion(q); gz.set(0, 0, 1).applyQuaternion(q);
    // 頭をかく右手の位置は、傾いた頭に合わせる
    if (draw > 0) {
      root.worldToLocal(bone.head.localToWorld(tmp.set(0, 0.215, 0)));
      const itch = still ? 0 : Math.sin(anim.time * 17) * 0.018 * smoothstep(Math.sin(anim.time * 2.6), -0.2, 0.3);
      scratch[0][0] = 0.275 - tmp.x; scratch[0][1] = tmp.y - body.position.y - 0.01 + itch; scratch[0][2] = tmp.z + 0.05;
    }
    // 弾く手を突き上げる割合。2拍に1回
    const half = (beat * 0.5) % 1, raise2 = still ? 1 : smoothstep(half, 0.02, 0.3) * (1 - smoothstep(half, 0.55, 0.7));
    if (weapon === 'drum') {
      for (let i = 0; i < 2; i++) {
        const s = i ? -1 : 1, mine = anim.shots % 2 === i;
        const raise = !firing || hitNo ? 0 : mine ? smoothstep(shot, 0.02, 0.3) : 1 - smoothstep(shot, 0.2, 0.55);
        root.localToWorld(target.set(s * 0.165, 0.915 + raise * 0.09 + body.position.y, 0.125 - raise * 0.02));
        inWorld(fingers, -s * 0.15, -1, 0.1);
        inWorld(thumb, -s * 0.5, -0.08 + raise * 0.9, 0.86);
        // 今の構えから、連打、叩きつけ、振りかぶりの順に上書きする
        // 打った手はすぐ跳ね上がり、もう片方は加速しながら下りて次の一打で面に当たる
        const lift = hitNo % 2 === i ? Math.sin(swing * Math.PI / 2) : 1 - swing * swing;
        blend(combo, s, DRUM_POSE.strike);
        blend(combo * lift, s, DRUM_POSE.top);
        target.y -= tap * 0.018 * (1 - lift);
        blend(slam, s, DRUM_POSE.slam);
        blend(windup, s, DRUM_POSE.windup);
        blend(win * raise2, s, DRUM_POSE.cheer);
        blend(lose, s, DRUM_POSE.lose);
        if (i) blend(draw, s, scratch);
        reach(limbs['arm' + (i ? 'R' : 'L')], target, inWorld(tmp2, s * (0.55 + combo * 0.5 + win * raise2 * 0.5 + (i ? draw : 0) * 0.5), -0.9 + combo * 0.4 + win * raise2 * 0.7, -0.5), handQuat(qHand, fingers, thumb));
      }
    } else if (weapon === 'keys') {
      bone.gear.getWorldPosition(target).addScaledVector(gz, G.fret).addScaledVector(gy, -0.04).addScaledVector(gx, -0.028);
      fingers.copy(gy).addScaledVector(gx, 0.55);
      reach(limbs.armL, target, inWorld(tmp2, 0.6, -1, 0.1), handQuat(qHand, fingers, gz));
      // ためる間は手を浮かせ、撃った瞬間に和音を叩いてから跳ね上げる
      const press = shot < 0.07 ? 1 : 0;
      const lift = charge * 0.035 + (shot < 0.35 ? Math.sin(Math.PI * clamp((shot - 0.07) / 0.28, 0, 1)) * 0.06 : 0);
      bone.gear.getWorldPosition(target).addScaledVector(gz, G.strum).addScaledVector(gy, 0.093 + lift - press * 0.016).addScaledVector(gx, 0.048);
      fingers.copy(gx).negate().addScaledVector(gy, -0.55);
      moodArm(win * raise2, ARM_UP, lose, draw);
      reach(limbs.armR, target, inWorld(tmp2, -0.8 - win * raise2 * 0.2 - draw * 0.2, -0.35, -0.5 + win * raise2 * 0.3), handQuat(qHand, fingers, thumb));
    } else {
      // 左手はネックを下から握り、右手は弦の上
      bone.gear.getWorldPosition(target).addScaledVector(gz, G.fret).addScaledVector(gy, -0.042).addScaledVector(gx, -0.018);
      fingers.copy(gy).addScaledVector(gx, 0.45);
      reach(limbs.armL, target, inWorld(tmp2, 0.6, -1, 0.1), handQuat(qHand, fingers, gz));
      // 弾くたびに上下を入れ替える
      const way = anim.shots % 2 ? 1 : -1, sweep = shot < 0.4 ? way * Math.cos(Math.PI * Math.min(1, shot / 0.09)) : 0;
      bone.gear.getWorldPosition(target).addScaledVector(gz, G.strum).addScaledVector(gy, 0.105 + recoil * 0.01).addScaledVector(gx, 0.035 + sweep * 0.035);
      fingers.copy(gy).negate().addScaledVector(gx, -0.55);
      // 勝ちは腕を大きく回し、下を通るときにかき鳴らす
      if (win > 0) {
        const a = -Math.PI * 2 * (still ? 0 : beat * 0.5), u = (1 + Math.cos(a)) / 2;
        cheer[0][0] = 0.21 + 0.18 * u; cheer[0][1] = 1.07 + 0.34 * Math.cos(a); cheer[0][2] = 0.24 + 0.08 * Math.sin(a);
        cheer[1][0] = -0.5 * u; cheer[1][1] = Math.cos(a); cheer[1][2] = 0.25;
      }
      moodArm(win, cheer, lose, draw);
      reach(limbs.armR, target, inWorld(tmp2, -0.75 - win * 0.25 - draw * 0.25, -0.45, -0.6 + win * 0.4), handQuat(qHand, fingers, thumb));
    }

    anim.blink -= dt;
    if (anim.blink < -0.12) anim.blink = 1.8 + Math.random() * 2.5;
    faceMat.map = mood ? moodMap : faceMap;
    if (mood) moodMap.offset.set(mood === 'lose' ? 0.5 : 0, mood === 'draw' ? 0 : 0.5);
    const face = flinch > 0.25 ? 3 : firing || charge > 0.5 || windup > 0 || combo > 0.5 ? 2 : anim.blink < 0 ? 1 : 0;
    faceMap.offset.set((face % 2) * 0.5, face < 2 ? 0.5 : 0);
  }
  const tmp2 = v();

  function dispose() {
    for (const o of [geometry, faceGeo, moundGeo, shadowGeo, bodyMat, faceMat, lineMat, moundMat, shadowMat, atlas, faceMap, moodMap, gradient, skeleton]) o.dispose();
  }

  return { object, update, dispose };
}
