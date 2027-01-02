/*
 * =====================================================================
 *  assets/face_shapes.js — アビーコレクションの3Dの形の道具（人物・持ち物・部屋で共通）
 * =====================================================================
 *  face_parts.js を先に読み込んでおく（window.FaceParts）。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

export const FaceParts = window.FaceParts;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const { clamp, lerp } = THREE.MathUtils;
export const PI = Math.PI;
export const DEG = PI / 180;

/* 重なる所の影。黒を混ぜず、元の色を少し濃く暖かくする */
const SHADE_TINT = [0.8, 0.66, 0.6];

/* 人物と持ち物の共通の材質 */
export const paint = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
export const meshOf = (b) => new THREE.Mesh(b.build(), paint);

/* ----- 形をまとめる（描画の回数を増やさない） -----
 * finishOf(色) を渡すと、面を質感の名前ごとに分け、材質の並び順を geometry.userData.finishes に入れる（楽器シミュレーターのリアルモード）。
 * 渡さなければ分けない。
 * parts = true なら、part(名前) の後に足した面がどの部品かを覚え、geometry.userData.parts に入れる（組み立てモード） */
export function builder(bones = null, deep = 0, finishOf = null, parts = false) {
  const position = [];
  const normal = [];
  const color = [];
  const others = []; // 色の枠の2色目から後ろの、頂点の色
  const skin = [];
  const index = [];
  const faces = new Map(); // 質感の名前 → 面
  const owner = []; // 頂点ごとの部品の番号
  const names = ['body'];
  let current = 0;
  let under = false; // ステッカーを上に貼る面を足している
  const metals = new Set(); // 金具の色に従う面がある部品（「パーツの色」のタブ）
  tag = null;
  /** この後に足す面の部品。返り値 = 前の部品の名前 */
  const part = (name) => {
    const before = names[current];
    if (!names.includes(name)) names.push(name);
    current = names.indexOf(name);
    tag = TAGS[name] || null;
    return before;
  };
  const c = new THREE.Color();
  const made = { colors: 0 }; // colors = 色の枠の数。0 は枠を使わない
  /** geo を color で足す。o.bone = 骨の名前、o.paint(面の中心) = 面ごとの色、o.tint(頂点の位置) = 頂点ごとの色、o.shade(x,y,z) = 影の濃さ 0〜1、o.scale と o.up = 大きさと上への移動、o.matrix = 置き場所、o.finish = 質感の名前（無ければ finishOf が色から決める） */
  function add(geo, hex, o = {}) {
    const mine = follows.get(hex);
    if (mine) {
      const used = mine.tag || TAGS[names[current]];
      if (used) metals.add(used);
      hex = resolve(hex);
    }
    let g = geo;
    if (o.matrix) geo.applyMatrix4(o.matrix);
    if (o.paint) { g = geo.index ? geo.toNonIndexed() : geo; }
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const base = position.length / 3;
    const bone = bones ? bones.indexOf(o.bone) : 0;
    const at = V();
    const same = !o.vertex && !o.tint && !o.paint; // 全部の頂点が同じ色なら、色の変換は1回
    const count = made.colors || 1;
    const varies = count > 1 && slots.has(hex); // 色の枠でなければ、どの色の頂点も同じ
    while (others.length < count - 1) others.push(color.slice());
    const flats = same ? Array.from({ length: varies ? count : 1 }, (_, k) => c.set(real(hex, k)).clone()) : null; // 色が無いときは、前の色のまま
    const warm = SHADE_TINT.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    for (let i = 0; i < p.count; i++) {
      const k = o.scale || 1;
      position.push(p.getX(i) * k, p.getY(i) * k + (o.up || 0), p.getZ(i) * k);
      normal.push(n.getX(i), n.getY(i), n.getZ(i));
      if (o.paint) {
        const f = i - (i % 3);
        at.set((p.getX(f) + p.getX(f + 1) + p.getX(f + 2)) / 3, (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3, (p.getZ(f) + p.getZ(f + 1) + p.getZ(f + 2)) / 3);
      }
      const t = o.shade && deep ? Math.min(1, o.shade(p.getX(i), p.getY(i), p.getZ(i)) * deep) : 0;
      const [w0, w1, w2] = [lerp(1, warm[0], t), lerp(1, warm[1], t), lerp(1, warm[2], t)];
      for (slot = varies ? count - 1 : 0; slot >= 0; slot--) {
        if (same) c.copy(flats[slot]);
        else c.set(real(o.vertex ? o.vertex(i) : o.tint ? o.tint(at.fromBufferAttribute(p, i)) : o.paint(at)));
        if (slot) others[slot - 1].push(c.r * w0, c.g * w1, c.b * w2);
        else if (varies) color.push(c.r * w0, c.g * w1, c.b * w2);
        else { color.push(c.r * w0, c.g * w1, c.b * w2); for (const list of others) list.push(c.r * w0, c.g * w1, c.b * w2); }
      }
      slot = 0;
      skin.push(bone);
      if (parts) owner.push(current);
    }
    let into = index;
    if (finishOf) {
      let name = finishOf(real(hex, 0), o.finish);
      if (under && (name === 'metal' || name === 'plastic')) name = `deco:${name}`;
      if (name === 'oil' && (under || /^(body|guard|bind)/.test(o.finish || ''))) name = 'deco:oil'; // 胴と板のオイルスリック。金具と分ける
      for (let k = 1; k < count; k++) if (finishOf(real(hex, k), o.finish) !== finishOf(real(hex, 0), o.finish)) broken = true;
      if (!faces.has(name)) faces.set(name, []);
      into = faces.get(name);
    }
    if (g.index) {
      const list = g.index.array;
      const same = (i, j) => p.getX(i) === p.getX(j) && p.getY(i) === p.getY(j) && p.getZ(i) === p.getZ(j);
      for (let i = 0; i < list.length; i += 3) {
        const [u, v, w] = [list[i], list[i + 1], list[i + 2]];
        if (finishOf && (same(u, v) || same(v, w) || same(w, u))) continue; // 球や回した形の頂点に集まる、つぶれて見えない面は捨てる
        into.push(base + u, base + v, base + w);
      }
    }
    else for (let i = 0; i < p.count; i++) into.push(base + i);
    if (g !== geo) g.dispose();
    geo.dispose();
  }
  /** 高さ z の裏向きの平らな面に、丸い穴 [x, y, 半径] をあける。穴のまわりの三角形だけ細かく割る */
  function drill(holes, z) {
    const lists = [position, normal, color, ...others];
    const middle = (a, b) => {
      for (const list of lists) for (let k = 0; k < 3; k++) list.push((list[a * 3 + k] + list[b * 3 + k]) / 2);
      skin.push(skin[a]);
      if (parts) owner.push(owner[a]);
      return position.length / 3 - 1;
    };
    const cut = (tri, out) => {
      const [xs, ys] = [0, 1].map((k) => tri.map((v) => position[v * 3 + k]));
      const near = holes.filter(([x, y, r]) => Math.min(...xs) < x + r && Math.max(...xs) > x - r && Math.min(...ys) < y + r && Math.max(...ys) > y - r);
      if (!near.length) return void out.push(...tri);
      const long = [0, 1, 2].map((i) => Math.hypot(xs[i] - xs[(i + 1) % 3], ys[i] - ys[(i + 1) % 3]));
      const i = long.indexOf(Math.max(...long));
      if (long[i] > 0.0006) {
        const [a, b, c] = [tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]], half = middle(a, b);
        cut([a, half, c], out);
        cut([half, b, c], out);
      } else if (!near.some(([x, y, r]) => Math.hypot((xs[0] + xs[1] + xs[2]) / 3 - x, (ys[0] + ys[1] + ys[2]) / 3 - y) < r)) out.push(...tri);
    };
    for (const list of [index, ...faces.values()]) {
      const out = [];
      for (let i = 0; i < list.length; i += 3) {
        const tri = [list[i], list[i + 1], list[i + 2]];
        if (tri.every((v) => Math.abs(position[v * 3 + 2] - z) < 0.0008 && normal[v * 3 + 2] < -0.5)) cut(tri, out);
        else out.push(...tri);
      }
      list.length = 0;
      for (const v of out) list.push(v);
    }
  }
  function build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    if (others.length) g.userData.colorSlots = [color, ...others].map((list) => new Float32Array(list));
    if (bones) {
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skin.flatMap((b) => [b, 0, 0, 0]), 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skin.flatMap(() => [1, 0, 0, 0]), 4));
    }
    if (finishOf) {
      g.userData.finishes = [...faces.keys()];
      [...faces.values()].forEach((list, i) => {
        g.addGroup(index.length, list.length, i);
        for (const v of list) index.push(v);
      });
    }
    g.setIndex(index);
    if (parts) g.userData.parts = { names, owner: Uint8Array.from(owner) };
    return g;
  }
  /** ここまでに足した、その部品の頂点の位置 */
  const spotsOf = (name) => { const own = names.indexOf(name), list = []; owner.forEach((id, i) => { if (id === own) list.push(position.slice(i * 3, i * 3 + 3)); }); return list; };
  /** いまの頂点の数。shift に渡して、そこから後に足した分を指す */
  const size = () => position.length / 3;
  const moves = []; // アームと一緒に動く頂点の範囲（instrument_arm.js）
  /**
   * draw が足す頂点を、アームと一緒に動く所として覚える。role = arm アーム（軸のまわりにも回る）, rock 弦留めと一緒に傾く部品, spring 下の端が止まったままのばね
   * line 張ったまま端だけが動く線（low = 動く端、nut = 止まった端。more で渡す）
   * sway 弦に引かれて揺れるブリッジ（支点は b.sway）
   * z = 頂点 at を足したときの高さ。後で胴の丸みに合わせて持ち上げた分を知るため。peak = 一番高い頂点
   */
  const stays = []; // moving の途中で足した、動かない範囲 [from, to]
  let open = null; // 今足している、動く範囲
  const close = () => {
    const { from, ...rest } = open, to = size();
    if (to === from) return;
    let peak = from;
    for (let i = from; i < to; i++) if (position[i * 3 + 2] > position[peak * 3 + 2]) peak = i;
    moves.push({ ...rest, from, to, at: from, z: position[from * 3 + 2], peak: { at: peak, x: position[peak * 3], y: position[peak * 3 + 1], z: position[peak * 3 + 2] } });
  };
  const moving = (role, draw, more = {}) => {
    open = { ...more, role, from: size() };
    const made = draw();
    close();
    open = null;
    return made;
  };
  /** moving の途中で足す、胴に留まったまま動かないもの（支点のネジと柱） */
  const still = (draw) => {
    if (!open) return draw();
    close();
    const from = size(), made = draw();
    open.from = size();
    stays.push([from, size()]);
    return made;
  };
  /** from より後（to があればその手前まで）の頂点を、位置に応じて奥へ dz(y, z, x)、下へ dy(y, z, x) ずらす。どちらもずらす前の位置で決める */
  function shift(from, dz, to = size(), dy = null) {
    for (let i = from * 3; i < to * 3; i += 3) {
      const [x, y, z] = [position[i], position[i + 1], position[i + 2]];
      position[i + 2] -= dz(y, z, x);
      if (dy) position[i + 1] -= dy(y, z, x);
    }
  }
  /** from から to の頂点の向きを、左右の軸のまわりに angle だけ傾ける（正 = 上を向いた面がネックの側へ） */
  function lean(from, to, angle) {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    for (let i = from * 3; i < to * 3; i += 3) [normal[i + 1], normal[i + 2]] = [normal[i + 1] * c + normal[i + 2] * s, normal[i + 2] * c - normal[i + 1] * s];
  }
  /** from より後の、同じ位置にあって向きの近い頂点の法線をそろえる。別々に足した面の継ぎ目で、映り込みが途切れないようにする。at を渡すと、その高さの継ぎ目だけ */
  function weld(from, at = null) {
    const groups = new Map();
    for (let i = from * 3; i < position.length; i += 3) {
      if (at !== null && Math.abs(position[i + 1] - at) > 0.0001) continue;
      const key = [0, 1, 2].map((k) => Math.round(position[i + k] * 20000)).join();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push([i, normal[i], normal[i + 1], normal[i + 2]]);
    }
    for (const list of groups.values()) for (const [i, x, y, z] of list) {
      const sum = [0, 0, 0];
      for (const [, u, v, w] of list) if (x * u + y * v + z * w > 0.85) { sum[0] += u; sum[1] += v; sum[2] += w; } // 角は残す
      const l = Math.hypot(...sum) || 1;
      sum.forEach((v, k) => { normal[i + k] = v / l; });
    }
  }
  /** from より後の、高さ z で前を向く平らな面の法線を、半径 radius の丸みがあるように左右へ傾ける。形は変えず、映り込みだけを丸い指板に合わせる */
  function crown(from, z, radius) {
    for (let i = from * 3; i < position.length; i += 3) {
      if (normal[i + 2] < 0.99 || Math.abs(position[i + 2] - z) > 0.0001) continue;
      const l = Math.hypot(position[i], radius);
      normal[i] = position[i] / l;
      normal[i + 2] = radius / l;
    }
  }
  /**
   * y が from から to の帯にかかる辺を、縦の長さが step 以下になるまで割る。場所で曲げる前に呼ぶ（大きな面のままだと、曲げた面を突き抜ける）。
   * 割るかは辺だけで決まるので、隣の三角形とすき間は開かない
   */
  function refine(from, to, step) {
    const middles = new Map();
    const middle = (i, j) => {
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      if (!middles.has(key)) {
        for (const [list, n] of [[position, 3], [normal, 3], [color, 3], ...others.map((list) => [list, 3])]) for (let k = 0; k < n; k++) list.push((list[i * n + k] + list[j * n + k]) / 2);
        skin.push(skin[i]);
        if (parts) owner.push(owner[i]);
        middles.set(key, size() - 1);
      }
      return middles.get(key);
    };
    const long = (i, j) => {
      const [a, c] = [position[i * 3 + 1], position[j * 3 + 1]];
      const tall = Math.abs(a - c);
      return tall > step && Math.max(a, c) > from && Math.min(a, c) < to ? tall : 0;
    };
    const split = (out, a, c, d) => {
      const tall = [long(a, c), long(c, d), long(d, a)];
      const most = Math.max(...tall);
      if (!most) { out.push(a, c, d); return; }
      const [i, j, k] = [[a, c, d], [c, d, a], [d, a, c]][tall.indexOf(most)];
      const m = middle(i, j);
      split(out, i, m, k);
      split(out, m, j, k);
    };
    for (const list of finishOf ? faces.values() : [index]) {
      const old = list.splice(0);
      for (let i = 0; i < old.length; i += 3) split(list, old[i], old[i + 1], old[i + 2]);
    }
  }
  return {
    slots: (n) => { made.colors = n; }, sticky: (on) => { under = on; }, moves, moving, still, stays, lean, add, drill, part, metals, partNow: () => names[current], weld, crown, build, size, shift, refine, spotsOf };
}

/* ----- 形の道具 ----- */
/* 分割の細かさ。1人を大きく映すときだけ上げる（部屋の人は 1 のまま） */
let fine = 1;
export const setDetail = (k) => { fine = k; };
export const sphere = (at, rx, ry = rx, rz = rx, w = 10, h = 8) => new THREE.SphereGeometry(1, w * fine, h * fine).scale(rx, ry, rz).translate(at.x, at.y, at.z);
/** a から b への、両端が丸い筒。ra・rb は太さ */
export function limb(a, b, ra, rb = ra, sides = 8) {
  const len = a.distanceTo(b);
  const pts = [];
  const n = 3 * fine;
  for (let i = 0; i <= n; i++) { const t = -PI / 2 + (PI / 2) * i / n; pts.push(new THREE.Vector2(Math.cos(t) * ra, Math.sin(t) * ra)); }
  for (let i = 0; i <= n; i++) { const t = (PI / 2) * i / n; pts.push(new THREE.Vector2(Math.cos(t) * rb, len + Math.sin(t) * rb)); }
  const g = new THREE.LatheGeometry(pts, sides * fine);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()));
  return g.translate(a.x, a.y, a.z);
}
export const lathe = (profile, sides = 18, depth = 1, start = 0, length = PI * 2) =>
  new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides * fine, start, length).scale(1, 1, depth);
export const tube = (points, radius, closed = false, segments = 16) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), segments * fine, radius, 4 * fine, closed);
export const box = (x, y, z, at = V()) => new THREE.BoxGeometry(x, y, z).translate(at.x, at.y, at.z);
/*
 * ----- 色の枠 -----
 * 金具の色だけ違う見本を、1回の組み立てで全色撮る（楽器シミュレーター）。
 * perColor で作る目印の色を部品に塗ると、builder が色ごとの頂点の色を作り、geometry.userData.colorSlots に並べる。
 * 色から別の色や形を決める所は forColor・mixColor・darker を通し、頂点ごとに色を作る関数の中では real で実際の色にする。
 * 色によって形や質感が変わるときは作れないので、slotsBroken() が true になる
 */
const slots = new Map(); // 目印の色 → 色ごとの実際の色
const marks = new Map(); // 色の並び → 目印の色
let slot = 0;
let broken = false;
export function perColor(hexes) {
  if (hexes.every((h) => h === hexes[0])) return hexes[0];
  const key = hexes.join();
  if (!marks.has(key)) {
    const mark = `#${(0x01fd00 + marks.size).toString(16).padStart(6, '0')}`;
    marks.set(key, mark);
    slots.set(mark, hexes);
  }
  return marks.get(key);
}
export const real = (hex, i = slot) => { const h = resolve(hex); return slots.get(h)?.[i] ?? h; };
/*
 * ----- 部品ごとの金具の色 -----
 * perPart で作る目印の色は、足すときの部品で色が決まる。over = { 部品: 色 }（無い部品は base）。tag = 部品を固定する（テールピース）
 */
export const HARDWARE = ['bridge', 'peg', 'pickup', 'switch', 'jack', 'guard', 'plate', 'nut', 'pin']; // 増やすときは末尾へ（保存した番号の桁の順）
const TAGS = { ...Object.fromEntries(HARDWARE.map((n) => [n, n])), bscrew: 'bridge', gscrew: 'peg', pscrew: 'pickup', ascrew: 'pin', bolt: 'plate', nscrew: 'plate' }; // ネジの部品は、留める部品の色
const follows = new Map(); // 目印の色 → { base, over, tag }
const partMarks = new Map();
let tag = null; // 今の部品
const resolve = (hex) => { const f = follows.get(hex); return f ? f.over[tag] ?? f.base : hex; };
export function perPart(base, over = {}, fixed = null) {
  const key = JSON.stringify([base, over, fixed]);
  if (!partMarks.has(key)) {
    const mark = `#${(0x02fd00 + partMarks.size).toString(16).padStart(6, '0')}`;
    partMarks.set(key, mark);
    follows.set(mark, { base, over, tag: fixed });
  }
  return partMarks.get(key);
}
export function forColor(hex, make) {
  const f = follows.get(hex);
  if (f) {
    const base = forColor(f.base, make);
    if (typeof base !== 'string' || base[0] !== '#') return forColor(resolve(hex), make);
    return perPart(base, Object.fromEntries(Object.entries(f.over).map(([k, v]) => [k, forColor(v, make)])), f.tag);
  }
  if (!slots.has(hex)) return make(hex);
  const out = slots.get(hex).map(make);
  if (out.every((v) => v === out[0])) return out[0];
  if (out.every((v) => typeof v === 'string' && v[0] === '#')) return perColor(out);
  broken = true;
  return out[0];
}
/** 2つの色が同じか。色によって答えが違うときは、作れないことにする */
export function sameColor(a, b) {
  if (a === b) return true;
  [a, b] = [resolve(a), resolve(b)];
  const list = slots.get(a) || slots.get(b);
  if (!list) return a === b;
  const out = list.map((_, i) => real(a, i) === real(b, i));
  if (!out.every((v) => v === out[0])) broken = true;
  return out[0];
}
export const startSlots = () => { broken = false; };
export const slotsBroken = () => broken;
export const mixColor = (hex, to, t) => forColor(hex, (h) => FaceParts.mix(h, to, t));
export const darker = (hex, t = 0.2) => mixColor(hex, '#2a140e', t);

/** 格子の点から面を作る。point(u, v)（0〜1） */
export const grid = (nu, nv, point, uv = null) => {
  const g = mesh(nu * fine, nv * fine, point, uv);
  g.userData.across = nu * fine + 1; // 横に並ぶ点の数
  return g;
};
function mesh(nu, nv, point, uv) {
  const pos = [];
  const uvs = [];
  const idx = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const p = point(i / nu, j / nv);
      pos.push(p.x, p.y, p.z);
      if (uv) uvs.push(...uv(p));
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      idx.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}


/** 太さが変わる束（髪の房・しっぽ）。points を通る曲線のまわりに、radius(0〜1) の太さで面を張る */
export function strand(points, radius, sides = 8, steps = 12) {
  const curve = new THREE.CatmullRomCurve3(points);
  const rows = steps * fine;
  const frames = curve.computeFrenetFrames(rows, false);
  return mesh(sides * fine, rows, (u, v) => {
    const i = Math.round(v * rows);
    const a = u * PI * 2;
    return curve.getPointAt(v).addScaledVector(frames.normals[i], Math.cos(a) * radius(v)).addScaledVector(frames.binormals[i], Math.sin(a) * radius(v));
  }, null);
}
/** 平らな輪郭（[x, y] の並び）に厚みを付ける。smooth なら角を丸くつなぐ */
export function outline(points, smooth) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  const rest = points.slice(1).concat([points[0]]).map(([x, y]) => new THREE.Vector2(x, y));
  if (smooth) shape.splineThru(rest);
  else rest.forEach((p) => shape.lineTo(p.x, p.y));
  return shape;
}
export const slab = (shape, depth, z = 0, bevel = 0.008) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: fine, curveSegments: 4 * fine }).translate(0, 0, z - depth / 2);
export const cylinder = (rt, rb, h, at = V(), sides = 12) => new THREE.CylinderGeometry(rt, rb, h, sides * fine).translate(at.x, at.y, at.z);
/** a から b への丸い棒。open = 端のふたを描かない */
export function rod(a, b, r, sides = 6, open = false) {
  const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), sides, 1, open);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
