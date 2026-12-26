/* =====================================================================
 *  assets/crane/models.js — 景品の見た目。外部のモデルは読まず、球や箱を色つきで1つの形にまとめる（1個 = ほぼ1回の描画）
 *  キャラクターはすべてこのゲームのためのオリジナル。正面は +z
 *  大きさは prizes.js の当たり判定に合わせる
 *  ぬいぐるみと布はつや無し、箱・缶・びん・楽器などの硬いものはつや有り（映り込みは view.js が作って setEnvironment で渡す）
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
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) {
    if (!flat.some((g) => g.attributes[name])) continue;
    // 持っていない形の分は、絵の位置は 0、色は白で埋める
    const data = flat.flatMap((g) => (g.attributes[name]
      ? Array.from(g.attributes[name].array)
      : new Array(g.attributes.position.count * size).fill(name === 'color' ? 1 : 0)));
    out.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  }
  let start = 0;
  flat.forEach((g, i) => {
    out.addGroup(start, g.attributes.position.count, i);
    start += g.attributes.position.count;
  });
  return out;
}

const ball = new THREE.SphereGeometry(1, 18, 13);  // 胴・頭などの大きい丸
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
    [new THREE.SphereGeometry(1, 22, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#e8503a', [0, .09, 0], [.265, .25, .265]],
    [new THREE.CylinderGeometry(1, .93, 1, 22), '#fbe7cd', [0, .084, 0], [.264, .016, .264]],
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

/* ---------- 追加の景品 ---------- */
const glossy = gloss({ vertexColors: true, roughness: .24 }, .5);
const chrome = gloss({ vertexColors: true, metalness: .8, roughness: .28 }, 1);
const v2 = (list) => list.map(([x, y]) => new THREE.Vector2(x, y));
const v3 = (list) => list.map((p) => new THREE.Vector3(...p));
const tube = (points, r, seg = 16, radial = 5) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v3(points)), seg, r, radial);
const grain = new THREE.TetrahedronGeometry(1.3, 0);

/** 角を丸めた法線にする（60度より急な角はそのまま） */
function smooth(source) {
  const g = source.index ? source.toNonIndexed() : source;
  const a = g.attributes.position.array;
  const faces = [];
  const at = new Map();
  const key = (i) => `${a[i].toFixed(4)},${a[i + 1].toFixed(4)},${a[i + 2].toFixed(4)}`;
  for (let f = 0; f < a.length; f += 9) {
    const n = new THREE.Vector3(a[f + 3] - a[f], a[f + 4] - a[f + 1], a[f + 5] - a[f + 2])
      .cross(new THREE.Vector3(a[f + 6] - a[f], a[f + 7] - a[f + 1], a[f + 8] - a[f + 2]));
    const face = { n, unit: n.clone().normalize() };
    faces.push(face);
    for (let i = f; i < f + 9; i += 3) (at.get(key(i)) ?? at.set(key(i), []).get(key(i))).push(face);
  }
  const normal = [];
  const sum = new THREE.Vector3();
  for (let i = 0; i < a.length; i += 3) {
    const own = faces[Math.floor(i / 9)];
    sum.set(0, 0, 0);
    at.get(key(i)).forEach((face) => { if (face.unit.dot(own.unit) > .5) sum.add(face.n); });
    sum.normalize();
    normal.push(sum.x, sum.y, sum.z);
  }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}

/** 平らな輪郭に厚みを付ける。厚みの全体は depth + bevel * 2 */
function slab(shape, depth, bevel, segments = 3, curve = 8) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: segments, curveSegments: curve });
  return smooth(g.translate(0, 0, -depth / 2));
}

/** 体の表面に散らす粒（衣など）。n 個を上下まんべんなく並べる */
const sprinkle = (n, center, size, colors, scale, keep = () => true) => Array.from({ length: n }, (_, i) => {
  const y = 1 - ((i + .5) / n) * 2;
  const a = i * 2.39996;
  const d = [Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y)];
  return keep(d) ? [grain, colors[i % colors.length], d.map((v, k) => center[k] + v * size[k]), scale, [a, i, 0]] : null;
}).filter(Boolean);

function canvasOf(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  return texture(canvas);
}
const circle = (c, x, y, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };

/** 缶。絵の正面（u = .25）が +z */
function can(r, h, map, lid) {
  const side = new THREE.CylinderGeometry(r, r, h - .02, 24, 1, true).rotateY(-Math.PI / 2);
  const end = (k) => new THREE.LatheGeometry(v2([[r, h / 2 - .01], [r * .96, h / 2], [r * .86, h / 2], [r * .82, h / 2 - .008], [0, h / 2 - .008]]), 24).rotateX(k < 0 ? Math.PI : 0);
  return [join([side, end(1), end(-1)]), [gloss({ map, roughness: .35 }), lid, lid]];
}

/* 唐草のつるの輪郭（512 四方の中の点）。1本は空白で区切り、始点が x・y 各2文字、あとは前の点との差が x・y 各1文字 */
const KARAKUSA = 'JHIxbZeXkWpZgXaiZkaoeogrjojh HUIxiZeWbYZbWdZhYkaneshmijsgbbfZiZmcionjijflck GaIxiZgYcUZXKPhevWlejjw2igjeSIePfOaKhZnVhYfYcaabZeajdnjnkhncihhjfmdlYlXgbf'
  + 'aadZgWjUlXvNkHjYqRrWyWnepgvkpnmriognbrYpWjTgacaYfahYkZkgijhqkjlhmciZfcbZZcXgZjbjcldtjrknmltlufqenbsQjengslmgifVZSbWKZWZaUaddeZlIfUdZZZWaYeXgWkZoctjslm'
  + 'oknhldjdibeXcebhercidfcbfXjYnZneqhrmkoisduXsC0H5ZiVeXgZjckcnhnknmkkglcfaZdedhclbqgrpimgoenZqZkVhZfWcZbaZaTfUgDjalbybqbpXmWiSdQcZKQdZfXiYlYkdoemjilejak'
  + 'fmkjlglcichaeZaZVdVkXqepi5emXshtkmkjlhneicfaddYgeblZrfmhlkkpgodsZqUnZiXgPcSXUUZQgRiXkcuaoZjbhYdXaabdbhajemhlmjodihhkdncjbjYhYdaZcXgXhZmUpXuZoeyfxj+quf'
  + 'jjpvmlpmrgscoXiUdYcacdafahejfmklkgldkigpbnWkZgaeaaaUfXjRYibqblUhWdYaZVdThRbdfheph0ekcjNgRiLpZhYeXbddfXcgfnkoolshiigkawfuiot4i4j3fqaoSlYhSfLVSTbTeRgWlZ'
  + 'oaodphlkkpgobnafXYdhdiekhjkmjiqiqclZkTfYYPfMdTaVSOdaeShQecdgble0ekciBgedgYZdipfnNvP2VpRoYgVdXZgpnkpjsg6WkgkhvtnisgocoWiWcVdcacZgdiemilkiqgildmalVjWcbZ'
  + 'fWiXnYtZuctgohrlqmoonshvgnekciSjbjamcndthrkwnvgmcnTsYsdte6cpXtOrTmYiRgQbVaZZbSjUlZqcrhpoilfkdkXedgdkgllnlhlgldlajPjbyXoanXkaiYhXeVcXTSeahclbralfXaafak'
  + 'dleqdnPobmcoholpmkpimekdjagbbacecidmchdbhZmbofojmllpgpcsYsRoWjafRbVgXjYgg4g3qq0rjkhlZ0Z0YmUjgxrwiqgndmWpgpmenbmXjWgXeYVPdbgdmfkhywskogqckckZiVdUbZXcVk'
  + 'dkfkjkjhkfkbjgjilpgmdmZlWiXdaabTfUkUpUyT2YnimrllmilflcgeRbcddZjZyNkdlgrjpgqdpXiWfWdaadZgbmimmohkeiajYgXZcYgXjUnWrXtarg2mvgrcuVmf3ukmhqe0g1etapamYmZjah'
  + 'TgZeadYTfUmRpXodpgnkllindmbgYccjgnmmmhndmaiZgWYUbdXdVgSnXtcykxortnuiserdkgijirkmmlnjlehefcXgdeaYcWiXnVlemhuqumlkjmfyjrqrynonkniofvemaqYmTlVfYcZZeXhXoZ'
  + 'qfjkbnhjjklhleiXeZbaXeZgYjblcqgrjnrtkiskrrzumsgneo GMIxjcfTcZZaXeYiYkbndqhppgfXjZlbnemillhlcngj EeIxieiZgTcVYYVbLdScbdhbddchZldgfeWMTKdXfViSnUsYsgqkmo'
  + 'jofodnZkaffchVdeXjcnimklnkpipbnYjTfYcVTWWeVhYiVpapdtfxdmZkNlYmZpemgrjvTxZubtaosgtDoUlcpkpssqjmhofhfWbaZdZfYjaldngpogjVkdkflhjkeq1ghWdWcaXZaZgeoblZiZea'
  + 'ccbeZjelnrejbhbgZccbeahWoUsYpelhliuumqjoixijkgoajf0o4jmiomlqfrbp D4IxcYhZjamcngljijgoiikhkehdfacZbbZdXgYjancrhqjj BcIxnclYhVdYaZYcXgWjYnbpgsjqjhpgaWfa'
  + 'hbmXmdlgmhmkilgnelbjXedhejgkji HXIJmdjbhadZaeahejgpeiZdebhXjZkbobvgqlmrhwijmfkbbRbXbZWaPbYcXXZTfagZlVnaqcogminmjnfnblcfbZZgdmlqmjoelcjckUeXVTUdQjXmapc'
  + 'uhojorwimfmZpdnfrhmjlqjkn E8IJjcfVdWWRebhbmUfWbWZcZfZiblekjmkjlekYkfjikmglflblTlNiWjSnUpqhpaubzgnhplnnlritii IuIFoepalZjZhUfYcYYWdYienhspfFhPZ0djajViX'
  + 'fWdbdWXcVgYiZlXncqgmhkkjnflchWedjiomknhmbkZhZdXYYWcXgUlXrdqirkrnnsoxmlssxhlgpcqWnWhVbcZfYjYmblflgljijhoapillhkdidiZgXbXYaXfWiYnbpgqipoppl A0H2lbiUdWaa'
  + 'g/gi AyGflZiXeabZ JNF+gZUZZZbRjVkamcrfgVXgWjYgTbabaZaVcWgPkQoRsXteqkmmioglcoakaicfddiXfcbdbhdkgkioklljnipfpbmZgJcaabYcWeYhaiYmWtbpdqfqizlvlpnoupjkhofu'
  + 'hnkoqr A5EHmfpamYjVdWZYXaVefhgntklminfnaqajZggm HoDbmemclbkYhagPkUnapfhceedfXjbmdrdkOcXjbkflimijljkgidfccaibngomjngndmclZkWgZdZacaeWhCfDkPoPdbiNfZdZba'
  + 'BgcldngnhmnopjqfpYgshrdoejbhNVUddhZnthslljopnxgvf5hqkrkmpnpk JNC0gaXgXdYacYeWjYkaqcnglmfkXlimmlkghfgDWcXgVmamcsgqmsqotl BMCbncjafZcXabWdZgZjfjgosamglk'
  + 'hlXlfjlojh H7CFodnajbiUgXdZZYXbakqmloitdoblZjbgcfeegcmbhceabeZjcrhmmnok F+BhpemeoZjbjYhWfadZWglsfsZpVlXfZbcYgXiblcmemhlkilcpgkjjlfkbhXeYcbceIgcicmemfo'
  + 'ksqp CeBgoemdlbkZhYgYcYbbSgsrimgmeYebbcZdZgajaldngqkppn EMBbrboWkUeTdfZgjrdrdlbjWiYeabdYhZnZqflkirmijehcgccZceCgcmeohpjnllolmh BbBbrcpYlYoLXgYzcmZlXiX'
  + 'fXadaeZkUWgengqmtllnkoi JNBagXXZdYfbkVWgelfnjsmp CjBWVgZafXhckcnfmkhkdlgkhilj BVBPqdnajWgZfdXghrcmciXecjgkij G+BNagdfbZhXnaionjijfl';
const KARAKUSA_CODE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** 唐草模様。緑の地に、生成りの細いつる。上下左右がつながる1枚 */
function karakusa() {
  const vines = new Path2D();
  for (const line of KARAKUSA.split(' ')) {
    const n = Array.from(line, (ch) => KARAKUSA_CODE.indexOf(ch));
    let x = n[0] * 64 + n[1] - 64;
    let y = n[2] * 64 + n[3] - 64;
    const points = [[x, y]];
    for (let i = 4; i < n.length; i += 2) points.push([x += n[i] - 32, y += n[i + 1] - 32]);
    // 点と点の中間を通る曲線でつないで、角を出さない
    const middle = (i) => [0, 1].map((k) => (points[i % points.length][k] + points[(i + 1) % points.length][k]) / 2);
    vines.moveTo(...middle(0));
    for (let i = 1; i <= points.length; i++) vines.quadraticCurveTo(...points[i % points.length], ...middle(i));
    vines.closePath();
  }
  const map = canvasOf(512, 484, (c) => {
    c.fillStyle = '#3a7a40';
    c.fillRect(0, 0, 512, 484);
    c.fillStyle = '#f4f2e6';
    for (const dx of [-512, 0, 512]) {
      for (const dy of [-484, 0, 484]) {
        c.save();
        c.translate(dx, dy);
        c.fill(vines, 'evenodd');
        c.restore();
      }
    }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  map.repeat.y = 512 / 484; // 絵の高さが低い分、同じ大きさのまま縦に繰り返す
  return map;
}

/** 閉じていない折れ線を、長さが等しい n 区間に取り直す */
function even(points, n) {
  const length = [0];
  for (let i = 1; i < points.length; i++) length.push(length[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const total = length.at(-1);
  let j = 1;
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = (total * i) / n;
    while (j < points.length - 1 && length[j] < s) j++;
    const t = (s - length[j - 1]) / (length[j] - length[j - 1] || 1);
    return [...points[j - 1].map((v, k) => v + (points[j][k] - v) * t), s];
  });
}

/** 格子の点 at(i, j) をつないだ面。つぶれた三角は作らない */
function sheet(nu, nv, at) {
  const position = [];
  const uv = [];
  const grid = Array.from({ length: nv + 1 }, (_, j) => Array.from({ length: nu + 1 }, (_, i) => at(i, j)));
  const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6;
  const triangle = (...t) => {
    if (same(t[0], t[1]) || same(t[1], t[2]) || same(t[2], t[0])) return;
    t.forEach((p) => { position.push(p[0], p[1], p[2]); uv.push(p[3], p[4]); });
  };
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const [a, b, d, e] = [grid[j][i], grid[j][i + 1], grid[j + 1][i], grid[j + 1][i + 1]];
      triangle(a, b, e);
      triangle(a, e, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return smooth(g);
}

/** 風呂敷で包んだ箱。横は1周がちょうど模様の整数倍で、縦は表面の長さに合わせる */
function parcel() {
  const HALF = [.235, .15, .2];
  const REPEAT = 5;
  const NU = 44;
  const NV = 16;
  const round = (v, power) => Math.sign(v) * Math.abs(v) ** power;
  const outline = even(Array.from({ length: 721 }, (_, i) => {
    const a = (i / 720) * Math.PI * 2;
    return [round(Math.cos(a), .55) * HALF[0], round(Math.sin(a), .55) * HALF[2]];
  }), NU);
  const around = outline[NU][2];
  const tile = around / REPEAT;
  // 上の中心から下の中心まで。横の広がりは 0〜1、縦は実際の高さ
  const wide = (HALF[0] + HALF[2]) / 2;
  const profile = even(Array.from({ length: 361 }, (_, i) => {
    const a = Math.PI / 2 - (i / 360) * Math.PI;
    return [round(Math.cos(a), .6) * wide, round(Math.sin(a), .6) * HALF[1]];
  }), NV);
  const cloth = sheet(NU, NV, (i, j) => {
    const [x, z] = outline[i];
    const [r, y, s] = profile[j];
    const spread = (r / wide) * (1 - .14 * Math.max(0, y / HALF[1]) ** 2);
    // 結び目へ寄るしわ（斜めの4本）
    const a = Math.atan2(z, x);
    const fold = Math.max(0, -Math.cos(4 * a)) ** 6 * Math.sin(Math.PI * Math.min(1, spread)) * Math.max(0, y / HALF[1]);
    return [x * spread, y - .024 * fold, z * spread, (i / NU) * REPEAT, 1 - s / tile];
  });

  // 結び目: ねじれた丸。両端は模様が1点に集まらないように、横から見た向きで貼る
  const knot = [[0, 1, true], [1, 6, false], [7, 1, true]].map(([from, bands, cap]) => sheet(14, bands, (i, j) => {
    const a = (i / 14) * Math.PI * 2;
    const b = Math.PI / 2 - ((from + j) / 8) * Math.PI;
    const k = 1 + .09 * Math.sin(a * 3 + b * 4) * Math.cos(b);
    const [x, y, z] = [Math.sin(b) * .096 * k, Math.cos(b) * Math.sin(a) * .058 * k + .168, Math.cos(b) * Math.cos(a) * .086 * k];
    return [x, y, z, ...(cap ? [z / tile + .1, y / tile] : [Math.abs(i / 14 - .5) * 3, x / tile + .5])];
  }));

  // 結んだ端の2枚: 外へしなって先が少し垂れる、厚みのある布
  const ear = (k) => {
    const path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(k * .025, .175, 0), new THREE.Vector3(k * .085, .31, .01), new THREE.Vector3(k * .22, .268, .025));
    return sheet(8, 8, (i, j) => {
      const t = j / 8;
      const p = path.getPoint(t);
      const d = path.getTangent(t);
      const side = new THREE.Vector3(-d.y, d.x, 0).normalize();
      const width = j === 8 ? 0 : (.032 + .034 * Math.sin(Math.PI * Math.min(1, t * .9))) * (1 - t ** 3) ** .7;
      const a = (i / 8) * Math.PI * 2;
      const u = Math.cos(a);
      // 断面はゆるく反った平たい形
      const depth = Math.sin(a) * width * .3 + u * u * width * .45;
      const x = p.x + side.x * u * width;
      const y = p.y + side.y * u * width;
      return [x, y, p.z + depth, x / tile + (k > 0 ? .15 : .65), y / tile];
    });
  };

  return [join([cloth, ...knot, ear(-1), ear(1)]).clone(), new THREE.MeshLambertMaterial({ map: karakusa() })];
}

Object.assign(MAKERS, {
  // エビフライ × リス。しっぽがエビの尾
  shrimp: () => {
    const crumb = ['#f2b04a', '#e0902e', '#ffc766'];
    const fried = '#eda23c';
    return plush([
      [ball, fried, [0, -.1, 0], [.19, .2, .18]],
      [patch(.62, .66, -.12, 28, 5), '#fff0d2', [0, -.1, 0], over([.19, .2, .18])],
      [ball, fried, [0, .1, .02], [.17, .165, .155]],
      [patch(.68, .48, -.2, 24, 4), '#fff0d2', [0, .1, .02], over([.17, .165, .155])],
      ...sprinkle(40, [0, -.1, 0], [.19, .2, .18], crumb, .022, ([, , z]) => z < .5),
      ...sprinkle(28, [0, .1, .02], [.17, .165, .155], crumb, .02, ([, y, z]) => z < .2 || y > .6),
      ...face(.115, .17, .064),
      [dot, '#7a3b16', [0, .09, .178], [.018, .013, .012]],
      ...mouth(.062, .17),
      ...[-1, 1].flatMap((k) => [
        [small, '#e79a34', [k * .11, .25, 0], [.045, .075, .03], [0, 0, k * -.35]],
        [patch(.6, .65), '#ffd9b0', [k * .11, .25, 0], over([.045, .075, .03]), [0, 0, k * -.35]],
        [small, '#ffc766', [k * .1, -.29, .08], [.065, .04, .085]],
        [small, '#e79a34', [k * .15, -.08, .12], [.035, .07, .04], [0, 0, k * -.6]],
      ]),
      // しっぽ（衣の付いた胴から赤い尾びれ）
      ...[[0, -.18, -.2, .085], [0, -.07, -.265, .1], [0, .07, -.28, .1], [0, .2, -.25, .085]].map(([x, y, z, r]) => [small, fried, [x, y, z], r]),
      ...sprinkle(18, [0, .02, -.28], [.1, .17, .1], crumb, .022, ([, , z]) => z < 0),
      ...[-1, 0, 1].map((k) => [small, k ? '#e8432c' : '#ff6a45', [k * .085, .34 - Math.abs(k) * .025, -.22], [.052, .12, .028], [.15, 0, k * -.6]]),
    ]);
  },
  // メロンパン × カメ
  melon: () => {
    const size = [.27, .23, .26];
    const center = [0, -.085, -.03];
    // 甲羅の格子。上から見てななめの線を、丸みに沿わせる
    const line = (c, k) => tube(Array.from({ length: 13 }, (_, i) => {
      const half = Math.sqrt(Math.max(0, 2 - c * c));
      const t = -half + (i / 12) * half * 2;
      let x = (c + t) / 2;
      let z = (k * (t - c)) / 2;
      const l = Math.hypot(x, z);
      if (l > 1) { x /= l; z /= l; }
      const y = Math.sqrt(Math.max(0, 1 - x * x - z * z));
      return [x * size[0] * 1.01, y * size[1] * 1.01, z * size[2] * 1.01];
    }), .01, 16, 4);
    return plush([
      [new THREE.SphereGeometry(1, 24, 9, 0, Math.PI * 2, 0, Math.PI / 2), '#f6d978', center, size],
      ...[-.62, 0, .62].flatMap((c) => [-1, 1].map((k) => [line(c, k), '#c99a3a', center])),
      [new THREE.TorusGeometry(1, .075, 6, 28), '#d9a648', center, [size[0], size[2], .24], [Math.PI / 2, 0, 0]],
      [ball, '#fff0c4', [0, -.09, -.03], [.25, .065, .24]],
      [ball, '#9ed36a', [0, 0, .25], [.125, .12, .11]],
      ...face(.02, .352, .052, .022),
      ...mouth(-.02, .36),
      ...[-1, 1].flatMap((k) => [
        [small, '#8cc558', [k * .2, -.14, .15], [.085, .05, .075]],
        [small, '#8cc558', [k * .19, -.14, -.2], [.08, .05, .07]],
      ]),
      [cone, '#8cc558', [0, -.09, -.31], [.04, .1, .03], [-Math.PI / 2, 0, 0]],
    ]);
  },
  // おにぎり × アザラシ
  onigiri: () => {
    const s = new THREE.Shape();
    s.moveTo(-.16, -.2);
    s.lineTo(.16, -.2);
    s.quadraticCurveTo(.31, -.2, .235, -.06);
    s.lineTo(.085, .19);
    s.quadraticCurveTo(0, .31, -.085, .19);
    s.lineTo(-.235, -.06);
    s.quadraticCurveTo(-.31, -.2, -.16, -.2);
    const rice = [[-.14, -.02], [.15, 0], [-.07, .17], [.06, .19], [.02, .13], [-.17, -.12], [.18, -.11], [.1, .09]];
    return plush([
      [slab(s, .14, .085, 4, 7), '#fffdf6'],
      ...rice.map(([x, y], i) => [small, '#ece8da', [x, y, .15], [.022, .012, .012], [0, 0, i * 1.3]]),
      [softBox(.1, .075, .168, .012, 2), '#24382a', [0, -.133, 0]],
      ...face(.045, .156, .085),
      ...[-1, 1].flatMap((k) => [
        [small, '#f3efe4', [k * .028, -.005, .155], [.036, .03, .025]],
        ...[0, 1].map((i) => [rod, '#8d857a', [k * .09, -.002 - i * .025, .168], [.003, .065, .003], [0, 0, Math.PI / 2 + k * (.12 - i * .28)]]),
        [small, '#e9e5da', [k * .235, -.13, .06], [.09, .04, .06], [0, k * -.4, k * -.5]],
        [small, '#e9e5da', [k * .07, -.19, -.19], [.065, .028, .085], [0, k * .5, 0]],
      ]),
      [dot, '#33222b', [0, .014, .182], [.02, .014, .012]],
    ]);
  },
  // もも × ハリネズミ
  peach: () => {
    const size = [.225, .215, .215];
    const skin = (x, y, z) => (y - z * .4 > .45 ? '#ff7d92' : y - z * .4 > -.05 ? '#ff9ba6' : '#ffc4b4');
    const spine = new THREE.CylinderGeometry(.3, 1, 1, 5);
    const up = new THREE.Vector3(0, 1, 0);
    const spines = Array.from({ length: 51 }, (_, i) => {
      const y = 1 - ((i + .5) / 51) * 2;
      const a = i * 2.39996;
      const d = new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
      if ((d.z > .38 && d.y < .66) || d.y < -.45) return null;
      const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d));
      return [spine, i % 3 ? '#f4627c' : '#ff8595', [d.x * size[0] * 1.08, d.y * size[1] * 1.08, d.z * size[2] * 1.08], [.033, .065, .033], [turn.x, turn.y, turn.z]];
    }).filter(Boolean);
    return plush([
      [ball, skin, [0, 0, 0], size],
      [patch(.72, .66, -.14, 28, 5), '#fff0dc', [0, 0, 0], over(size)],
      ...spines,
      ...face(0, .213, .072),
      [muzzle, '#fff0dc', [0, -.05, .2], [.055, .045, .06]],
      [dot, '#7a3b3b', [0, -.035, .262], [.022, .018, .018]],
      ...mouth(-.075, .248),
      ...[-1, 1].flatMap((k) => [
        [small, '#ffc4b4', [k * .1, -.2, .09], [.06, .04, .08]],
        [small, '#ff8595', [k * .125, .14, .135], [.045, .045, .028]],
        [small, '#62b857', [k * .065, .262, 0], [.085, .016, .045], [0, k * .3, k * .45]],
      ]),
      [rod, '#7a4a2b', [0, .26, 0], [.012, .07, .012]],
    ]);
  },
  // グミの袋
  gummy: () => {
    const side = (front) => {
      const g = new THREE.PlaneGeometry(1, 1, 14, 16);
      const { position, uv } = g.attributes;
      const k = front ? 1 : -1;
      for (let i = 0; i < position.count; i++) {
        const u = uv.getX(i) * 2 - 1;
        const v = uv.getY(i) * 2 - 1;
        const body = Math.max(0, 1 - (v / .8) ** 4);
        const puff = .006 + .078 * Math.sqrt(body) * Math.sqrt(Math.max(0, 1 - u ** 4));
        const jag = Math.abs(v) > .99 ? (Math.round(uv.getX(i) * 14) % 2) * .012 * Math.sign(v) : 0;
        position.setXYZ(i, u * .17 * (1 - .06 * body) * k, v * .215 + jag, puff * k);
      }
      g.computeVertexNormals();
      return g;
    };
    const map = canvasOf(384, 512, (c, w, h) => {
      c.fillStyle = '#8b45c9';
      c.fillRect(0, 0, w, h);
      for (const y of [0, h - 52]) {
        c.fillStyle = '#c9a0ee';
        c.fillRect(0, y, w, 52);
        c.fillStyle = '#8b45c9';
        for (let x = 8; x < w; x += 24) c.fillRect(x, y + 6, 8, 40);
      }
      label(c, 'くだもの', w / 2, 112, 68, '#fff', '#4d1f7a');
      label(c, 'グミ', w / 2, 200, 110, '#ffe04d', '#4d1f7a');
      // ぶどう・オレンジ・いちご
      [[0, 0], [34, 0], [68, 0], [17, 30], [51, 30], [34, 60]].forEach(([x, y]) => { circle(c, 52 + x, 300 + y, 21, '#5c2396'); circle(c, 46 + x, 294 + y, 6, '#c9a0ee'); });
      circle(c, 282, 330, 62, '#ff9b1f');
      circle(c, 282, 330, 46, '#ffd36b');
      c.strokeStyle = '#ff9b1f';
      c.lineWidth = 7;
      for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(282, 330); c.lineTo(282 + Math.cos(i * 1.047) * 46, 330 + Math.sin(i * 1.047) * 46); c.stroke(); }
      c.fillStyle = '#ff4466';
      c.beginPath();
      c.moveTo(192, 455);
      c.bezierCurveTo(95, 390, 140, 320, 192, 355);
      c.bezierCurveTo(244, 320, 289, 390, 192, 455);
      c.fill();
      [[170, 375], [212, 375], [192, 405]].forEach(([x, y]) => circle(c, x, y, 5, '#ffe04d'));
      c.fillStyle = '#58b368';
      c.fillRect(165, 344, 54, 14);
    });
    return [join([side(true), side(false)]).clone(), gloss({ map, roughness: .3 }, .5)];
  },
  // 板チョコ（銀紙が上から少し出ている）
  choco: () => printed(.17, .24, .045, (c, side, w, h) => {
    c.fillStyle = '#6b3319';
    c.fillRect(0, 0, w, h);
    if (side !== 'front') return;
    c.fillStyle = '#e6e9f0';
    c.fillRect(0, 0, w, h * .2);
    c.strokeStyle = '#b9bfcc';
    c.lineWidth = 3;
    for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(w * i / 8, 0); c.lineTo(w * (i + (i % 2 ? .7 : -.5)) / 8, h * .2); c.stroke(); }
    c.fillStyle = '#f7c948';
    c.fillRect(0, h * .2, w, h * .04);
    c.fillRect(0, h * .92, w, h * .03);
    label(c, '板チョコ', w / 2, h * .42, w * .21, '#fff3d0', '#3d1a0a');
    for (let i = 0; i < 6; i++) {
      const [x, y] = [w * (.19 + (i % 3) * .22), h * (.57 + Math.floor(i / 3) * .15)];
      c.fillStyle = '#3d1a0a';
      c.fillRect(x, y, w * .18, h * .11);
      c.fillStyle = '#8a4a26';
      c.fillRect(x + 4, y + 4, w * .18 - 10, h * .11 - 10);
    }
  }),
  // ラムネのびん
  ramune: () => {
    const profile = [[0, -.25], [.085, -.25], [.108, -.228], [.11, -.19], [.11, .02], [.103, .06], [.06, .115], [.05, .14], [.072, .165], [.05, .2], [.048, .22], [0, .22]];
    const glass = new THREE.LatheGeometry(v2(profile), 24).rotateY(-Math.PI / 2);
    const { position, uv } = glass.attributes;
    for (let i = 0; i < position.count; i++) uv.setY(i, (position.getY(i) + .25) / .52);
    const map = canvasOf(512, 512, (c, w, h) => {
      const y = (v) => h - ((v + .25) / .52) * h;
      c.fillStyle = '#55c8dc';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff';
      c.fillRect(0, y(-.01), w, y(-.17) - y(-.01));
      c.fillStyle = '#1f6fd0';
      c.fillRect(0, y(-.01), w, 14);
      c.fillRect(0, y(-.17) - 14, w, 14);
      // 正面（u = .25）と裏に文字
      for (const x of [128, 384]) {
        c.save();
        c.translate(x, y(-.09));
        c.scale(.62, 1);
        label(c, 'ラムネ', 0, 0, 80, '#1f6fd0', '#fff');
        c.restore();
      }
      c.fillStyle = 'rgba(255,255,255,.55)';
      for (const x of [62, 318]) c.fillRect(x, y(.06), 18, y(-.01) - y(.06) - 8);
    });
    const cap = build([
      [new THREE.CylinderGeometry(.062, .062, .05, 20), '#1f6fd0', [0, .24, 0]],
      [ball, '#d8fbff', [0, .165, .032], .046],
    ]);
    return [join([glass, cap]), [gloss({ map, roughness: .08 }, .9), glossy]];
  },
  // みかんジュースの缶
  juice: () => can(.125, .36, canvasOf(512, 384, (c, w, h) => {
    c.fillStyle = '#ff9416';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff6dc';
    c.fillRect(0, 0, w, 26);
    c.fillRect(0, h - 26, w, 26);
    for (const x of [128, 384]) {
      c.save();
      c.translate(x, 0);
      c.scale(.68, 1);
      label(c, 'みかん', 0, 85, 66, '#fff', '#b34d00');
      label(c, 'ジュース', 0, 155, 50, '#fff', '#b34d00');
      c.restore();
      circle(c, x, 268, 76, '#fff6dc');
      circle(c, x, 268, 66, '#ffb52e');
      c.strokeStyle = '#fff6dc';
      c.lineWidth = 8;
      for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(x, 268); c.lineTo(x + Math.cos(i * .785) * 66, 268 + Math.sin(i * .785) * 66); c.stroke(); }
      circle(c, x, 268, 10, '#fff6dc');
    }
  }), gloss({ color: '#e3e8f0', metalness: .85, roughness: .25 }, 1)),
  // ミニギター（このゲームだけの丸い形）
  guitar: () => {
    const outline = (points) => {
      const s = new THREE.Shape();
      s.moveTo(...points[0]);
      s.splineThru(v2([...points.slice(1), points[0]]));
      return s;
    };
    const body = outline([[0, -.31], [.14, -.28], [.19, -.18], [.13, -.1], [.17, 0], [.11, .045], [.035, -.015], [-.06, -.005], [-.14, -.05], [-.175, -.15], [-.15, -.26], [-.07, -.305]]);
    const guard = outline([[0, -.245], [.095, -.2], [.075, -.11], [.03, -.04], [-.06, -.05], [-.105, -.13], [-.08, -.22]]);
    return [join([build([
      [slab(body, .06, .025, 3, 4), '#18b8a6'],
      [slab(guard, .006, .004, 1, 4), '#fff3da', [0, 0, .058]],
      [bevelBox(.075, .27, .055, .02), '#c98b4a', [0, .1, .02]],
      [bevelBox(.052, .25, .012, .005), '#5b3520', [0, .09, .052]],
      ...Array.from({ length: 5 }, (_, i) => [rod, '#e6e9f0', [0, .015 + i * .042, .059], [.0025, .052, .0025], [0, 0, Math.PI / 2]]),
      [new THREE.CylinderGeometry(1, 1, 1, 24), '#18b8a6', [0, .275, .02], [.078, .055, .078], [Math.PI / 2, 0, 0]],
      ...[-1, 1].flatMap((k) => [.25, .3].map((y) => [small, '#ffd23f', [k * .082, y, .02], [.022, .016, .016]])),
    ]), build([
      ...[-.018, 0, .018].map((x) => [rod, '#eef1f7', [x, .045, .062], [.0028, .42, .0028]]),
      [bevelBox(.085, .028, .022, .008), '#eef1f7', [0, -.19, .068]],
      ...[-.075, -.125].map((y) => [bevelBox(.095, .032, .018, .008), '#2f3340', [0, y, .068]]),
      ...[0, 1].map((i) => [dot, '#eef1f7', [.085 + i * .025, -.21 - i * .035, .068], [.018, .018, .014]]),
    ])]), [glossy, chrome]];
  },
  // ミニアンプ
  amp: () => {
    const [cloth, mat] = printed(.21, .16, .12, (c, side, w, h) => {
      c.fillStyle = '#4a3566';
      c.fillRect(0, 0, w, h);
      if (side !== 'front') return;
      c.save();
      c.beginPath();
      c.rect(w * .06, h * .3, w * .88, h * .63);
      c.clip();
      c.fillStyle = '#f7e7c0';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#c9a86a';
      c.lineWidth = 4;
      for (let x = -h; x < w + h; x += 16) {
        c.beginPath();
        c.moveTo(x, h);
        c.lineTo(x + h, 0);
        c.moveTo(x, 0);
        c.lineTo(x + h, h);
        c.stroke();
      }
      c.restore();
      c.fillStyle = '#e9ecf2';
      c.fillRect(w * .06, h * .07, w * .88, h * .18);
    });
    return [join([cloth, build([
      ...[-.13, -.065, 0, .065, .13].map((x) => [new THREE.CylinderGeometry(.022, .025, .03, 12), '#2f2a3a', [x, .109, .13], 1, [Math.PI / 2, 0, 0]]),
      [tube([[-.11, .155, 0], [-.105, .225, 0], [-.07, .245, 0], [.07, .245, 0], [.105, .225, 0], [.11, .155, 0]], .022, 20, 8), '#2f2a3a'],
      ...[-1, 1].flatMap((i) => [-1, 1].map((j) => [small, '#eef1f7', [i * .2, j * .15, .11], .022])),
    ])]), [mat, glossy]];
  },
  // エフェクター（はちみつドライブ）
  pedal: () => {
    const [shell, mat] = printed(.14, .19, .06, (c, side, w, h) => {
      c.fillStyle = '#ffb11f';
      c.fillRect(0, 0, w, h);
      if (side !== 'front') return;
      c.fillStyle = '#fff3d0';
      c.fillRect(w * .08, h * .41, w * .84, h * .22);
      label(c, 'はちみつ', w / 2, h * .47, w * .15, '#7a3b16', '#fff3d0');
      label(c, 'ドライブ', w / 2, h * .57, w * .15, '#7a3b16', '#fff3d0');
    });
    return [join([shell, build([
      ...[-.07, .07].flatMap((x) => [
        [new THREE.CylinderGeometry(.043, .048, .05, 16), '#3a2b2b', [x, .11, .075], 1, [Math.PI / 2, 0, 0]],
        [rod, '#fff', [x, .128, .102], [.006, .03, .004]],
      ]),
      [dot, '#ff3b3b', [0, .16, .064], .016],
    ]), build([
      [new THREE.CylinderGeometry(.06, .065, .022, 20), '#cfd5e0', [0, -.11, .068], 1, [Math.PI / 2, 0, 0]],
      [new THREE.CylinderGeometry(.036, .036, .05, 16), '#eef1f7', [0, -.11, .085], 1, [Math.PI / 2, 0, 0]],
      ...[-1, 1].map((k) => [new THREE.CylinderGeometry(.028, .028, .04, 12), '#cfd5e0', [k * .155, .05, 0], 1, [0, 0, Math.PI / 2]]),
    ])]), [mat, glossy, chrome]];
  },
  // ミニスネア
  snare: () => [join([build([
    [new THREE.CylinderGeometry(.2, .2, .18, 24, 1, true), '#e0304a'],
    [new THREE.CircleGeometry(.2, 24), '#fdf8ea', [0, .095, 0], 1, [-Math.PI / 2, 0, 0]],
    [new THREE.CircleGeometry(.2, 24), '#fdf8ea', [0, -.095, 0], 1, [Math.PI / 2, 0, 0]],
  ]), build([
    ...[-.096, .096].map((y) => [new THREE.TorusGeometry(.205, .016, 6, 24), '#e3e8f0', [0, y, 0], 1, [Math.PI / 2, 0, 0]]),
    ...Array.from({ length: 6 }, (_, i) => {
      const a = i * Math.PI / 3 + .52;
      const [x, z] = [Math.sin(a) * .212, Math.cos(a) * .212];
      return [[bevelBox(.034, .08, .028, .012), '#e3e8f0', [x, 0, z], 1, [0, a, 0]], [rod, '#e3e8f0', [x * 1.02, 0, z * 1.02], [.007, .2, .007]]];
    }).flat(),
  ])]), [glossy, chrome]],
  // マグカップ（音符の柄）
  mug: () => [build([
    [new THREE.LatheGeometry(v2([[0, -.14], [.115, -.14], [.132, -.125], [.135, -.1], [.135, .125], [.128, .14], [.118, .14], [.112, .125], [.112, .05]]), 24), '#4aa8ff'],
    [new THREE.LatheGeometry(v2([[.112, .09], [.112, .075], [0, .07]]), 24), '#7a4a2b'],
    [new THREE.TorusGeometry(.082, .025, 10, 20, Math.PI * 1.1), '#4aa8ff', [.133, 0, 0], 1, [0, 0, -Math.PI * .55]],
    [new THREE.TorusGeometry(.136, .012, 6, 24), '#fff', [0, -.095, 0], 1, [Math.PI / 2, 0, 0]],
    ...[-1, 1].map((k) => [small, '#fff', [-.02 + k * .037, -.035, .132], [.03, .023, .008], [0, k * .3, .35]]),
    ...[-1, 1].map((k) => [rod, '#fff', [.004 + k * .037, .022, .134], [.0065, .11, .005]]),
    [bevelBox(.082, .022, .008, .004), '#fff', [.004, .077, .134]],
  ]), glossy],
  // 目覚まし時計
  clock: () => [join([build([
    [new THREE.LatheGeometry(v2([[0, -.065], [.15, -.065], [.175, -.045], [.18, 0], [.175, .045], [.155, .065], [.14, .06], [.138, .045]]), 24), '#ff5a6e', [0, 0, 0], 1, [Math.PI / 2, 0, 0]],
    [new THREE.CircleGeometry(.14, 24), '#fffdf4', [0, 0, .047]],
    ...Array.from({ length: 12 }, (_, i) => [rod, '#3a2b3a', [Math.sin(i * .5236) * .115, Math.cos(i * .5236) * .115, .05], [.005, i % 3 ? .016 : .03, .003], [0, 0, -i * .5236]]),
    [rod, '#3a2b3a', [-.03, .018, .055], [.008, .075, .004], [0, 0, 1.04]],
    [rod, '#3a2b3a', [.026, .046, .058], [.006, .11, .004], [0, 0, -.52]],
    [dot, '#ff5a6e', [0, 0, .062], [.016, .016, .01]],
  ]), build([
    ...[-1, 1].flatMap((k) => [
      [new THREE.SphereGeometry(.082, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#ffd23f', [k * .122, .17, 0], 1, [0, 0, k * -.62]],
      [rod, '#e3e8f0', [k * .11, .155, 0], [.012, .07, .012], [0, 0, k * -.62]],
      [small, '#ffd23f', [k * .166, .232, 0], .018],
      [rod, '#e3e8f0', [k * .11, -.18, 0], [.022, .09, .022], [0, 0, k * .55]],
    ]),
    [rod, '#e3e8f0', [0, .205, 0], [.009, .06, .009]],
    [small, '#e3e8f0', [0, .24, 0], .028],
  ])]), [glossy, chrome]],
  // アヒルのおもちゃ
  duck: () => [build([
    [ball, '#ffd61f', [0, -.07, -.02], [.2, .165, .235]],
    [ball, '#ffd61f', [0, .125, .08], [.13, .13, .125]],
    [small, '#ffd61f', [0, -.01, -.23], [.07, .055, .1], [.65, 0, 0]],
    [muzzle, '#ff8a1f', [0, .095, .205], [.072, .022, .055]],
    [small, '#f2701a', [0, .072, .195], [.055, .018, .042]],
    ...[-1, 1].flatMap((k) => [
      [dot, '#2b1d24', [k * .054, .155, .192], [.02, .025, .012]],
      [dot, '#fff', [k * .048, .165, .204], .007],
      [small, '#ff9a8a', [k * .09, .11, .167], [.026, .016, .012], [0, k * .5, 0]],
      [small, '#ffc400', [k * .185, -.05, -.04], [.04, .085, .13], [-.25, 0, 0]],
    ]),
    [cone, '#ffc400', [0, .27, .07], [.022, .07, .022], [-.4, 0, 0]],
  ]), glossy],
  // サイコロクッション
  dice: () => {
    const pip = new THREE.CircleGeometry(1, 18);
    const AT = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
    const sides = [[1, [0, 0, 0], (a, b) => [a, b, 1]], [6, [0, Math.PI, 0], (a, b) => [a, b, -1]], [2, [-Math.PI / 2, 0, 0], (a, b) => [a, 1, b]], [5, [Math.PI / 2, 0, 0], (a, b) => [a, -1, b]], [3, [0, Math.PI / 2, 0], (a, b) => [1, b, a]], [4, [0, -Math.PI / 2, 0], (a, b) => [-1, b, a]]];
    return plush([
      [softBox(.19, .19, .19, .06, 9), '#fff4ea'],
      ...sides.flatMap(([n, turn, at]) => AT[n].map(([a, b]) => [pip, n === 1 ? '#f0435a' : '#3b55c4', at(a * .08, b * .08).map((v) => (Math.abs(v) === 1 ? v * .1915 : v)), n === 1 ? .058 : .033, turn])),
    ]);
  },
  // 唐草模様の風呂敷包み
  furoshiki: parcel,
});

/** 絵（取った景品の一覧や景品の表）を撮るときの向き。無ければ正面 */
export const THUMB_TURN = { dice: -.65, furoshiki: -.35, snare: .3, amp: -.3, mug: -.25, duck: -.55 };

const made = {};
/** 景品の見た目。形と絵は、使う種類だけを最初に1回作って使い回す */
export function prizeMesh(id) {
  const [geo, mat] = (made[id] ??= MAKERS[id]());
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
