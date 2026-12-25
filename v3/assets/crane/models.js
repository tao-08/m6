/* =====================================================================
 *  assets/crane/models.js — 景品の見た目。外部のモデルは読まず、球や箱を色つきで1つの形にまとめる（1個 = ほぼ1回の描画）
 *  キャラクターはすべてこのゲームのためのオリジナル。正面は +z
 *  大きさは prizes.js の当たり判定に合わせる
 * ===================================================================== */
import * as THREE from '../toon/vendor/three.module.js';

/** 部品を1つの形にする。[形, 色 | 面の中心から色を返す関数, 位置, 倍率, 回転] */
function build(parts) {
  const pos = [];
  const nor = [];
  const col = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const c = new THREE.Color();
  for (const [geo, color, p = [0, 0, 0], s = 1, r = [0, 0, 0]] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const a = g.attributes.position;
    const own = Array.from({ length: a.count / 3 }, (_, f) => (typeof color === 'function'
      ? color((a.getX(f * 3) + a.getX(f * 3 + 1) + a.getX(f * 3 + 2)) / 3, (a.getY(f * 3) + a.getY(f * 3 + 1) + a.getY(f * 3 + 2)) / 3, (a.getZ(f * 3) + a.getZ(f * 3 + 1) + a.getZ(f * 3 + 2)) / 3)
      : color));
    const size = typeof s === 'number' ? [s, s, s] : s;
    g.applyMatrix4(m.compose(new THREE.Vector3(...p), q.setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...size)));
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    own.forEach((hex) => { c.set(hex); for (let i = 0; i < 3; i++) col.push(c.r, c.g, c.b); });
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

const ball = new THREE.SphereGeometry(1, 18, 12);  // 胴・頭などの大きい丸
const small = new THREE.SphereGeometry(1, 8, 6);   // 手足・耳・おなかなどの小さい丸
const dot = new THREE.SphereGeometry(1, 6, 4);     // 目・斑点
const cone = new THREE.ConeGeometry(1, 1, 8);
const rod = new THREE.CylinderGeometry(1, 1, 1, 8);

/** 角の丸い箱。半分の寸法で指定する */
function softBox(x, y, z, r, n = 5) {
  const g = new THREE.BoxGeometry(x * 2, y * 2, z * 2, n, n, n);
  const { position: a, normal } = g.attributes;
  const v = new THREE.Vector3();
  const core = new THREE.Vector3();
  const lim = new THREE.Vector3(x - r, y - r, z - r);
  for (let i = 0; i < a.count; i++) {
    v.fromBufferAttribute(a, i);
    core.copy(v).clamp(lim.clone().negate(), lim);
    v.sub(core).normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
    v.multiplyScalar(r).add(core);
    a.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** 目・ほお・口。w = 目の間隔の半分 */
const face = (y, z, w, size = .026, sleepy = false) => [
  ...[-1, 1].flatMap((k) => [
    [dot, '#33222b', [k * w, y, z], [size, sleepy ? size * .32 : size * 1.2, size * .6]],
    ...(sleepy ? [] : [[dot, '#ffffff', [k * w + size * .3, y + size * .5, z + size * .5], size * .34]]),
    [dot, '#ff9aa8', [k * (w + size * 1.7), y - size * 1.5, z - .008], [size * 1.1, size * .7, size * .5]],
  ]),
];
const mouth = (y, z) => [-1, 1].map((k) => [new THREE.TorusGeometry(.017, .005, 4, 6, Math.PI), '#33222b', [k * .017, y, z], 1, [0, 0, Math.PI]]);

const vivid = new THREE.MeshLambertMaterial({ vertexColors: true });
const plush = (parts) => [build(parts), vivid];

/** 箱の6面を1枚の絵にまとめる。draw(ctx, 面, 幅, 高さ) は px 単位で面ごとに呼ばれる */
function printed(x, y, z, draw) {
  const [w, h, d] = [x * 2, y * 2, z * 2];
  const k = 512 / Math.max(w + d, h + d);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const cells = { front: [0, 0, w, h], side: [w, 0, d, h], top: [0, h, w, d] };
  for (const [name, [cx, cy, cw, ch]] of Object.entries(cells)) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx * k, cy * k, cw * k, ch * k);
    ctx.clip();
    ctx.translate(cx * k, cy * k);
    draw(ctx, name, cw * k, ch * k);
    ctx.restore();
  }
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  ['side', 'side', 'top', 'top', 'front', 'front'].forEach((name, f) => {
    const [cx, cy, cw, ch] = cells[name];
    for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, ((cx + uv.getX(i) * cw) * k) / 512, 1 - ((cy + (1 - uv.getY(i)) * ch) * k) / 512);
  });
  return [g, new THREE.MeshLambertMaterial({ map: texture(canvas) })];
}

function texture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function star(ctx, x, y, r, color, inner = .5) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const l = i % 2 ? r * inner : r;
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
  }
  ctx.fill();
}

function label(ctx, text, x, y, size, color, edge) {
  ctx.font = `900 ${size}px "Noto Sans JP", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * .28;
  ctx.strokeStyle = edge;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

const MAKERS = {
  // ナス × ペンギン
  penguin: () => plush([
    [ball, '#6b4aa8', [0, -.08, 0], [.24, .245, .235]],
    [ball, '#6b4aa8', [0, .13, 0], [.175, .2, .17]],
    [ball, '#fff6e6', [0, -.09, .045], [.185, .2, .205]],
    [ball, '#fff6e6', [0, .115, .04], [.13, .12, .14]],
    [cone, '#ffa127', [0, .09, .19], [.032, .06, .02], [Math.PI / 2, 0, 0]],
    ...face(.13, .168, .062),
    [cone, '#58b368', [0, .315, 0], [.12, .07, .12]],
    ...[0, 1, 2, 3, 4].map((i) => [dot, '#58b368', [Math.cos(i * 1.257) * .1, .275, Math.sin(i * 1.257) * .1], [.045, .022, .045]]),
    [rod, '#3f9150', [.01, .37, 0], [.018, .07, .018], [0, 0, -.25]],
    ...[-1, 1].map((k) => [small, '#5a3c92', [k * .235, -.05, .01], [.035, .12, .07], [0, 0, k * .35]]),
    ...[-1, 1].map((k) => [small, '#ffa127', [k * .09, -.305, .1], [.065, .025, .085]]),
  ]),
  // 豆腐 × ネコ
  tofu: () => plush([
    [softBox(.2, .17, .17, .05), '#fffdf4', [0, -.02, 0]],
    ...[-1, 1].flatMap((k) => [
      [cone, '#fffdf4', [k * .13, .185, 0], [.062, .12, .045]],
      [cone, '#ffb3bd', [k * .13, .178, .02], [.036, .075, .03]],
      [dot, '#fffdf4', [k * .1, -.17, .15], [.05, .035, .05]],
      [rod, '#cbbfae', [k * .165, -.045, .17], [.004, .06, .004], [0, 0, 1.45]],
      [rod, '#cbbfae', [k * .165, -.075, .17], [.004, .06, .004], [0, 0, Math.PI - 1.45]],
    ]),
    ...face(-.01, .17, .075, .026, true),
    ...mouth(-.05, .172),
    [softBox(.08, .012, .07, .01, 2), '#7a4a2b', [0, .152, .02]],
    ...[[-.03, .03], [.035, .01], [0, -.02], [.01, .06]].map(([x, z], i) => [new THREE.TorusGeometry(.016, .007, 4, 7), i % 2 ? '#8ccf5c' : '#5daf45', [x, .172, z], 1, [Math.PI / 2, 0, 0]]),
    [rod, '#fffdf4', [.1, .02, -.2], [.025, .2, .025], [-.35, 0, .3]],
    [dot, '#fffdf4', [.07, .115, -.234], .027],
  ]),
  // キノコ × クマ
  bear: () => plush([
    [ball, '#c98b54', [0, -.14, 0], [.185, .19, .175]],
    [ball, '#f3d9b1', [0, -.15, .05], [.12, .13, .14]],
    [ball, '#c98b54', [0, .05, 0], [.205, .17, .195]],
    [new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#e8503a', [0, .09, 0], [.265, .25, .265]],
    [rod, '#fbe7cd', [0, .09, 0], [.262, .012, .262]],
    ...[[0, .34, 0, .07], [.17, .25, .1, .05], [-.16, .24, .13, .06], [.02, .22, .222, .045], [-.17, .24, -.12, .06], [.12, .26, -.16, .06]].map(([x, y, z, r]) => [dot, '#fff3dd', [x, y, z], [r, r * .6, r]]),
    ...[-1, 1].flatMap((k) => [
      [small, '#c98b54', [k * .2, .28, 0], [.06, .06, .035]],
      [small, '#f3b98c', [k * .2, .28, .02], [.034, .034, .024]],
      [small, '#c98b54', [k * .17, -.09, .08], [.05, .08, .055], [0, 0, k * .6]],
      [small, '#c98b54', [k * .1, -.3, .08], [.065, .05, .08]],
      [small, '#f3b98c', [k * .1, -.3, .147], [.034, .03, .018]],
    ]),
    [small, '#f3d9b1', [0, -.005, .17], [.065, .048, .045]],
    [dot, '#33222b', [0, .015, .21], [.02, .014, .012]],
    ...face(.045, .178, .085),
  ]),
  // ジャガイモ × ウサギ
  rabbit: () => plush([
    [ball, '#e2b566', [.005, -.1, 0], [.225, .205, .2]],
    [ball, '#e2b566', [0, .06, 0], [.18, .175, .165]],
    ...[-1, 1].flatMap((k) => [
      [small, '#e2b566', [k * .095, .3, 0], [.05, .14, .04], [0, 0, k * -.13]],
      [small, '#ffb9a8', [k * .096, .3, .022], [.027, .1, .025], [0, 0, k * -.13]],
      [small, '#e2b566', [k * .11, -.29, .09], [.065, .04, .09]],
      [small, '#d7a552', [k * .2, -.06, .08], [.045, .08, .05], [0, 0, k * .5]],
    ]),
    ...[[.12, -.02, .16], [-.13, -.13, .145], [.07, -.2, .155], [-.05, .16, .12], [.16, -.12, -.1], [-.12, 0, -.15], [.03, -.1, -.198]].map((p) => [dot, '#b98638', p, [.016, .011, .012]]),
    ...face(.065, .152, .065),
    ...mouth(.03, .162),
    ...[-1, 1].map((k) => [small, '#6fbf4b', [k * .03, .25, .03], [.036, .014, .022], [0, 0, k * .5]]),
    [small, '#fff3dd', [0, -.15, -.2], .055],
  ]),
  sticks: () => printed(.16, .26, .07, (c, side, w, h) => {
    c.fillStyle = '#e2342d';
    c.fillRect(0, 0, w, h);
    if (side === 'front') {
      c.fillStyle = '#ffd23f';
      c.beginPath();
      c.ellipse(w / 2, h * .3, w * .46, h * .21, -.12, 0, 7);
      c.fill();
      label(c, 'ポリポリ', w / 2, h * .25, w * .21, '#e2342d', '#fff');
      label(c, 'スティック', w / 2, h * .37, w * .15, '#7a3b16', '#fff');
      for (let i = 0; i < 6; i++) {
        c.save();
        c.translate(w * (.2 + i * .12), h * (.98 - (i % 2) * .05));
        c.rotate((i - 2.5) * .1);
        c.fillStyle = '#d99a4a';
        c.fillRect(-w * .035, -h * .4, w * .07, h * .45);
        c.fillStyle = '#5b2b18';
        c.fillRect(-w * .042, -h * .42, w * .084, h * .28);
        c.restore();
      }
    } else {
      c.fillStyle = '#ffd23f';
      for (let i = -1; i < 9; i += 2) c.fillRect(0, (i * h) / 8, w, h / 16);
    }
  }),
  cookies: () => printed(.25, .09, .17, (c, side, w, h) => {
    c.fillStyle = '#254a9e';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) star(c, ((i * 97) % 101) / 101 * w, ((i * 57) % 89) / 89 * h, 3 + (i % 3) * 2, '#9fc0ff');
    if (side === 'top') {
      star(c, w * .5, h * .67, h * .3, '#c98237', .62);
      star(c, w * .5, h * .66, h * .26, '#eeb566', .62);
      [[.46, .6], [.54, .64], [.5, .75], [.44, .7], [.55, .74]].forEach(([x, y]) => { c.fillStyle = '#5b2b18'; c.beginPath(); c.arc(w * x, h * y, 6, 0, 7); c.fill(); });
      label(c, '星くずクッキー', w / 2, h * .2, w * .125, '#ffd23f', '#14285c');
    } else if (side === 'front') label(c, '星くずクッキー', w / 2, h / 2, w * .11, '#ffd23f', '#14285c');
  }),
  chips: () => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 384;
    const c = canvas.getContext('2d');
    c.fillStyle = '#18a08c';
    c.fillRect(0, 0, 512, 384);
    c.fillStyle = '#fff2c9';
    c.fillRect(0, 0, 512, 34);
    c.fillRect(0, 350, 512, 34);
    [128, 384].forEach((x) => {
      label(c, 'つつ', x, 100, 74, '#ffd23f', '#0b5a4e');
      label(c, 'ポテト', x, 178, 66, '#fff', '#0b5a4e');
      [[-46, 270, -.3], [40, 262, .35], [0, 300, 0]].forEach(([dx, y, r]) => {
        c.save();
        c.translate(x + dx, y);
        c.rotate(r);
        c.fillStyle = '#e0a02c';
        c.beginPath();
        c.ellipse(0, 0, 50, 31, 0, 0, 7);
        c.fill();
        c.fillStyle = '#ffd86b';
        c.beginPath();
        c.ellipse(0, -4, 44, 25, 0, 0, 7);
        c.fill();
        c.restore();
      });
    });
    const lid = new THREE.MeshLambertMaterial({ color: '#fff2c9' });
    return [new THREE.CylinderGeometry(.11, .11, .54, 20), [new THREE.MeshLambertMaterial({ map: texture(canvas) }), lid, lid]];
  },
  candy: () => plush([
    [ball, (x, y, z) => (Math.floor(((Math.atan2(z, y) + Math.PI) / (Math.PI * 2)) * 8 + x * 1.2 + 8) % 2 ? '#ff5d8f' : '#fff4f0'), [0, 0, 0], .17],
    ...[-1, 1].flatMap((k) => [
      [new THREE.CylinderGeometry(.35, 1, 1, 9, 1, true), '#ff5d8f', [k * .235, 0, 0], [.105, .13, .105], [0, 0, k * Math.PI / 2]],
      [new THREE.CylinderGeometry(.98, .3, .9, 9, 1), '#ffb1c8', [k * .24, 0, 0], [.1, .13, .1], [0, 0, k * -Math.PI / 2]],
    ]),
  ]),
  bag: () => {
    const strap = (z) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-.1, .2], [-.1, .33], [-.07, .4], [.07, .4], [.1, .33], [.1, .2]].map(([x, y]) => new THREE.Vector3(x, y, z))), 16, .014, 6);
    return plush([
      [softBox(.2, .24, .11, .01, 2), '#d9a86c', [0, 0, 0]],
      [softBox(.204, .035, .114, .01, 2), '#f05a28', [0, -.17, 0]],
      [softBox(.185, .01, .095, .005, 1), '#8a5f34', [0, .235, 0]],
      ...[[-.1, .02, 0], [0, -.02, .3], [.09, .02, -.2]].map(([x, z, r], i) => [cone, i % 2 ? '#ffd1dc' : '#ffe6ec', [x, .27, z], [.075, .1, .05], [0, r, r]]),
      [strap(-.08), '#f05a28'],
      [strap(.08), '#f05a28'],
      // 正面の音符
      ...[-1, 1].flatMap((k) => [
        [dot, '#5b3a1c', [-.035 + k * .05, -.045, k * .0 + .112], [.034, .026, .006], [0, 0, .4]],
        [rod, '#5b3a1c', [-.006 + k * .05, .025, .112], [.007, .14, .005]],
      ]),
      [softBox(.057, .014, .004, .003, 1), '#5b3a1c', [-.006, .09, .112]],
    ]);
  },
  donut: () => plush([
    [new THREE.TorusGeometry(.2, .09, 12, 26), (x, y, z) => (z > -.012 + Math.sin(Math.atan2(y, x) * 7) * .016 ? '#ff8fb3' : '#e3a55c'), [0, 0, 0], 1, [-Math.PI / 2, 0, 0]],
    ...Array.from({ length: 16 }, (_, i) => {
      const a = i * .3927 + .2;
      const r = .165 + (i % 3) * .035;
      return Math.sin(a) > .75 ? null : [rod, ['#fff', '#ffe04d', '#6ad1ff', '#a6e36a'][i % 4], [Math.cos(a) * r, Math.sqrt(.0081 - (r - .2) ** 2) + .002, Math.sin(a) * r], [.008, .036, .008], [Math.PI / 2, 0, i * 1.7]];
    }).filter(Boolean),
    ...[-1, 1].map((k) => [dot, '#33222b', [k * .05, .09, .2], [.018, .01, .022]]),
  ]),
  capsule: () => {
    const shine = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: '#fff1b8' });
    return [build([
      [ball, (x, y) => (y > 0 ? '#ffc91f' : '#fff6dc'), [0, 0, 0], .17],
      [new THREE.TorusGeometry(.17, .012, 6, 28), '#e39a00', [0, 0, 0], 1, [Math.PI / 2, 0, 0]],
      ...[0, 1, 2].map((i) => [dot, '#ffffff', [Math.sin(i * 2.09) * .125, .1, Math.cos(i * 2.09) * .125], .028]),
    ]), shine];
  },
};

const made = {};
/** 景品の見た目。形は使い回す */
export function prizeMesh(id) {
  const [geo, mat] = (made[id] ??= MAKERS[id]());
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
