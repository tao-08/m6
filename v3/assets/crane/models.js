/* =====================================================================
 *  assets/crane/models.js — 景品の見た目。外部のモデルは読まず、球や箱を色つきで1つの形にまとめる（1個 = ほぼ1回の描画）
 *  キャラクターはすべてこのゲームのためのオリジナル。正面は +z
 *  大きさは prizes.js の当たり判定に合わせる
 *  ぬいぐるみ・紙袋はつや無し、箱・筒・キャンディ・カプセルはつや有り（映り込みは view.js が作って setEnvironment で渡す）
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

/** 形をつなげる。渡した順に材質の番号が付く */
function join(list) {
  const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(flat[0].attributes)) {
    const size = flat[0].attributes[name].itemSize;
    out.setAttribute(name, new THREE.Float32BufferAttribute(flat.flatMap((g) => [...g.attributes[name].array]), size));
  }
  let start = 0;
  flat.forEach((g, i) => {
    out.addGroup(start, g.attributes.position.count, i);
    start += g.attributes.position.count;
  });
  return out;
}

const ball = new THREE.SphereGeometry(1, 20, 14);  // 胴・頭などの大きい丸
const small = new THREE.SphereGeometry(1, 10, 7);  // 手足・耳・おなかなどの小さい丸
const dot = new THREE.SphereGeometry(1, 6, 4);     // 目・斑点
const muzzle = new THREE.SphereGeometry(1, 16, 10);
const cone = new THREE.ConeGeometry(1, 1, 10);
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

/** 角を少し落とした箱（少ない面で縁に光が入る）。寸法は BoxGeometry と同じ全体の幅。絵の位置はずれない */
export function bevelBox(w, h, d, r) {
  const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3);
  const half = [w / 2, h / 2, d / 2];
  const round = Math.min(r, ...half);
  const { position, normal, uv } = g.attributes;
  const AXES = [[2, 1], [2, 1], [0, 2], [0, 2], [0, 1], [0, 1]]; // 面ごとの u・v の軸
  for (let i = 0; i < position.count; i++) {
    const v = [position.getX(i), position.getY(i), position.getZ(i)]
      .map((c, k) => (Math.abs(c) > half[k] * .9 ? c : Math.sign(c) * (half[k] - round)));
    const core = v.map((c, k) => Math.max(round - half[k], Math.min(half[k] - round, c)));
    const n = v.map((c, k) => c - core[k]);
    const l = Math.hypot(...n) || 1;
    normal.setXYZ(i, n[0] / l, n[1] / l, n[2] / l);
    position.setXYZ(i, ...core.map((c, k) => c + (n[k] / l) * round));
    const [ua, va] = AXES[Math.floor(i / 16)];
    const fix = (t, k) => (t < .01 || t > .99 ? t : t < .5 ? round / (half[k] * 2) : 1 - round / (half[k] * 2));
    uv.setXY(i, fix(uv.getX(i), ua), fix(uv.getY(i), va));
  }
  return g;
}

let environment = null;
const shiny = [];
/** つやのある材質。reflect = 映り込みの強さ */
export function gloss(options, reflect = .4) {
  const m = new THREE.MeshStandardMaterial({ ...options, envMap: environment, envMapIntensity: reflect });
  shiny.push(m);
  return m;
}
/** 映り込む景色を全部のつやのある材質に渡す */
export function setEnvironment(texture) {
  environment = texture;
  shiny.forEach((m) => { m.envMap = texture; m.needsUpdate = true; });
}

/**
 * おなかや耳の内側などの模様。体の表面に貼る楕円の面（縁がぎざぎざにならない）。
 * a・b = 体の半径に対する横・縦の大きさ、cy = 中心の高さ。位置と倍率は下の体と同じにして使う（倍率は少しだけ大きく）
 */
function patch(a, b, cy = 0, around = 24, rings = 3) {
  const g = new THREE.RingGeometry(0, 1, around, rings);
  const { position, normal } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) * a;
    const y = cy + position.getY(i) * b;
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    position.setXYZ(i, x, y, z);
    normal.setXYZ(i, x, y, z);
  }
  return g;
}
const over = (s) => s.map((v) => v * 1.012);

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
  const g = bevelBox(w, h, d, .014);
  const uv = g.attributes.uv;
  ['side', 'side', 'top', 'top', 'front', 'front'].forEach((name, f) => {
    const [cx, cy, cw, ch] = cells[name];
    for (let i = f * 16; i < f * 16 + 16; i++) uv.setXY(i, ((cx + uv.getX(i) * cw) * k) / 512, 1 - ((cy + (1 - uv.getY(i)) * ch) * k) / 512);
  });
  return [g, gloss({ map: texture(canvas), roughness: .4 })];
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
    [patch(.68, .74, -.06, 28, 5), '#fff6e6', [0, -.08, 0], over([.24, .245, .235])],
    [patch(.73, .58, -.08, 28, 5), '#fff6e6', [0, .13, 0], over([.175, .2, .17])],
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
    [patch(.6, .63, -.06, 28, 5), '#f3d9b1', [0, -.14, 0], over([.185, .19, .175])],
    [ball, '#c98b54', [0, .05, 0], [.205, .17, .195]],
    [new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#e8503a', [0, .09, 0], [.265, .25, .265]],
    [new THREE.CylinderGeometry(1, .93, 1, 24), '#fbe7cd', [0, .084, 0], [.264, .016, .264]],
    ...[[0, .34, 0, .07], [.17, .25, .1, .05], [-.16, .24, .13, .06], [.02, .22, .222, .045], [-.17, .24, -.12, .06], [.12, .26, -.16, .06]].map(([x, y, z, r]) => [small, '#fff3dd', [x, y, z], [r, r * .6, r]]),
    ...[-1, 1].flatMap((k) => [
      [small, '#c98b54', [k * .2, .28, 0], [.06, .06, .035]],
      [patch(.58, .58), '#f3b98c', [k * .2, .28, 0], over([.06, .06, .035])],
      [small, '#c98b54', [k * .17, -.09, .08], [.05, .08, .055], [0, 0, k * .6]],
      [small, '#c98b54', [k * .1, -.3, .08], [.065, .05, .08]],
      [patch(.53, .6), '#f3b98c', [k * .1, -.3, .08], over([.065, .05, .08])],
    ]),
    [muzzle, '#f3d9b1', [0, -.005, .17], [.065, .048, .045]],
    [dot, '#33222b', [0, .015, .21], [.02, .014, .012]],
    ...face(.045, .178, .085),
  ]),
  // ジャガイモ × ウサギ
  rabbit: () => plush([
    [ball, '#e2b566', [.005, -.1, 0], [.225, .205, .2]],
    [ball, '#e2b566', [0, .06, 0], [.18, .175, .165]],
    ...[-1, 1].flatMap((k) => [
      [small, '#e2b566', [k * .095, .3, 0], [.05, .14, .04], [0, 0, k * -.13]],
      [patch(.56, .72), '#ffb9a8', [k * .095, .3, 0], over([.05, .14, .04]), [0, 0, k * -.13]],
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
    const lid = gloss({ color: '#fff2c9', roughness: .3 });
    // ふた・底のふちを少し丸める（側面・ふた・底の3つに分けて塗る）
    const side = new THREE.CylinderGeometry(.11, .11, .52, 24, 1, true).rotateY(-Math.PI / 2);
    const end = (k) => new THREE.LatheGeometry([[.11, .26], [.108, .267], [.102, .27], [0, .27]].map(([x, y]) => new THREE.Vector2(x, y)), 24).rotateX(k < 0 ? Math.PI : 0);
    return [join([side, end(1), end(-1)]), [gloss({ map: texture(canvas), roughness: .4 }), lid, lid]];
  },
  candy: () => {
    // 球の目を x 軸まわりにねじると、しまの境目が面の辺に沿ってなめらかになる
    const TWIST = 1.3;
    const sweet = new THREE.SphereGeometry(1, 32, 16).rotateZ(Math.PI / 2);
    for (const a of [sweet.attributes.position, sweet.attributes.normal]) {
      for (let i = 0; i < a.count; i++) {
        const t = a === sweet.attributes.position ? a.getX(i) : sweet.attributes.position.getX(i);
        const [c, n] = [Math.cos(t * TWIST), Math.sin(t * TWIST)];
        a.setXYZ(i, a.getX(i), a.getY(i) * c - a.getZ(i) * n, a.getY(i) * n + a.getZ(i) * c);
      }
    }
    const stripe = (x, y, z) => (Math.floor(((Math.atan2(z, y) - x * TWIST) / (Math.PI * 2)) * 8 + 16) % 2 ? '#ff4f86' : '#fff4f0');
    return [build([
      [sweet, stripe, [0, 0, 0], .17],
      ...[-1, 1].flatMap((k) => [
        [new THREE.CylinderGeometry(.35, 1, 1, 12, 1, true), '#ff4f86', [k * .235, 0, 0], [.105, .13, .105], [0, 0, k * Math.PI / 2]],
        [new THREE.CylinderGeometry(.98, .3, .9, 12, 1), '#ff9fc0', [k * .24, 0, 0], [.1, .13, .1], [0, 0, k * -Math.PI / 2]],
      ]),
    ]), gloss({ vertexColors: true, roughness: .18 }, .55)];
  },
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
  donut: () => {
    // クリームは生地の上にかぶせた別の面。波打つ縁がぎざぎざにならない
    const icing = new THREE.PlaneGeometry(1, 1, 42, 6);
    const { position, normal, uv } = icing.attributes;
    for (let i = 0; i < position.count; i++) {
      const a = uv.getX(i) * Math.PI * 2;
      const from = .12 + Math.sin(a * 7) * .2;
      const to = Math.PI - .25 - Math.sin(a * 5) * .18;
      const b = to + (from - to) * uv.getY(i);
      const n = [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)];
      position.setXYZ(i, Math.cos(a) * .2 + n[0] * .094, n[1] * .094, Math.sin(a) * .2 + n[2] * .094);
      normal.setXYZ(i, ...n);
    }
    return plush([
      [new THREE.TorusGeometry(.2, .09, 12, 28), '#e3a55c', [0, 0, 0], 1, [-Math.PI / 2, 0, 0]],
      [icing, '#ff8fb3'],
      ...Array.from({ length: 16 }, (_, i) => {
        const a = i * .3927 + .2;
        const r = .165 + (i % 3) * .035;
        return Math.sin(a) > .75 ? null : [rod, ['#fff', '#ffe04d', '#6ad1ff', '#a6e36a'][i % 4], [Math.cos(a) * r, Math.sqrt(.008836 - (r - .2) ** 2) + .002, Math.sin(a) * r], [.008, .036, .008], [Math.PI / 2, 0, i * 1.7]];
      }).filter(Boolean),
      ...[-1, 1].map((k) => [dot, '#33222b', [k * .05, .093, .2], [.018, .012, .022]]),
    ]);
  },
  capsule: () => {
    // 上は金属の金色、下はつやのあるクリーム色
    const half = (from) => new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, from, Math.PI / 2);
    const top = build([
      [half(0), '#ffc526', [0, 0, 0], .17],
      [new THREE.TorusGeometry(.17, .013, 8, 32), '#e8a010', [0, 0, 0], 1, [Math.PI / 2, 0, 0]],
    ]);
    const bottom = build([[half(Math.PI / 2), '#fff3d0', [0, 0, 0], .17]]);
    return [join([top, bottom]), [
      gloss({ vertexColors: true, metalness: .85, roughness: .3 }, .75),
      gloss({ vertexColors: true, roughness: .15 }, .5),
    ]];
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
