/*
 * =====================================================================
 *  assets/instrument_stage.js — 楽器を部品ごとに出し入れして見せる（組み立ての途中と、部品を付けていない楽器）
 * =====================================================================
 *  p.making で組み立てた1つの形（guitar_build.js）を、部品の名前ごとに切り分けて出し入れする。頂点は共有するので、切り分けは速い。
 *
 *  胴の穴は、胴の面をくり抜かずに見せる。描く順は次のとおり。
 *    1. 胴  2. 穴のふたの形に印（ステンシル）を付ける  3. 印の所の奥行きだけを消す  4. 印の所に穴の中を描く  5. ほかの部品
 *  ネックの差し込み口だけは、横からも見えるので、胴の面を切り取った形に替える（guitar_pocket.js）。
 *  印は、胴の手前にふたが見えている所にしか付かないので、裏から見たときに透けることはない。ネックの穴は 5 のあとに同じことをする。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { innerWood } from './instrument_inner.js';

/* ----- 付けない部品 ----- */
// Off は、付けない部品を2進数の1桁ずつにまとめたもの。桁の順は OFF。足すときは末尾へ。Guard は、ピックガードを外して穴を見せる印
export const OFF = ['Peg', 'Bridge', 'String', 'Pin', 'Guard'];
export const isOff = (value, name) => Boolean((value || 0) >> OFF.indexOf(name) & 1);
export const withOff = (value, name, off) => (off ? (value || 0) | 1 << OFF.indexOf(name) : (value || 0) & ~(1 << OFF.indexOf(name)));
export const INNARDS = ['pot', 'coil', 'wire']; // ふたをしたら見えない電装
/** 付けない部品 { hide: 出さない部品の名前, cavity: 代わりに見せる穴 }。弦は、ペグとブリッジの両方があるときだけ張れる */
export function missing(p, pre) {
  const off = (name) => isOff(p[`${pre}Off`], name);
  return {
    hide: [off('Peg') && ['peg', 'gscrew'], off('Bridge') && ['bridge', 'bscrew'], (off('Peg') || off('Bridge') || off('String')) && 'string', off('Pin') && ['pin', 'ascrew']].filter(Boolean).flat(),
    cavity: [off('Peg') && 'head', off('Bridge') && 'bridge', off('Guard') && 'route'].filter(Boolean),
  };
}
/** 弦が無く、音が鳴らないか */
export const isStringless = (p, pre) => missing(p, pre).hide.includes('string');
/** 組み立て終えた楽器から、付けない部品を外す。obj は、材質を付けたあとの buildInstrument の形 */
export function takeOff(obj, pre, p) {
  if (!p[`${pre}Off`] || !obj.children[0].geometry?.userData.parts) return;
  const { hide, cavity } = missing(p, pre);
  const gone = [...hide, ...(cavity.includes('route') ? ['moat'] : INNARDS), 'shaft'];
  stage(obj, { show: obj.children[0].geometry.userData.parts.names.filter((name) => !gone.includes(name)), cavity });
}

export const ORDER = { body: 0, mark: 1, clear: 2, inside: 3, punch: 3.5, parts: 4, headMark: 4.1, headClear: 4.2, head: 4.3, see: 4.4, inHead: 4.5, glass: 5 };
const marked = { stencilWrite: true, stencilRef: 1 };
const mark = new THREE.MeshBasicMaterial({ ...marked, colorWrite: false, depthWrite: false, side: THREE.DoubleSide, stencilZPass: THREE.ReplaceStencilOp });
const clear = new THREE.ShaderMaterial({
  ...marked, colorWrite: false, depthFunc: THREE.AlwaysDepth, side: THREE.DoubleSide, stencilFunc: THREE.EqualStencilFunc,
  vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'void main() { gl_FragColor = vec4(0.0); gl_FragDepth = 1.0; }',
});
/** 掘った面の木。木目の種類ごとに1つ。bare = 穴の中、wood = ネックの差し込み口 */
const woods = {};
const woodsOf = (kind = 0) => (woods[kind] ??= {
  bare: innerWood(new THREE.MeshStandardMaterial({ ...marked, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, stencilFunc: THREE.EqualStencilFunc }), kind),
  wood: innerWood(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), kind),
});
const punch = new THREE.MeshBasicMaterial({ stencilWrite: true, stencilRef: 2, colorWrite: false, depthWrite: false, side: THREE.DoubleSide, stencilZPass: THREE.ReplaceStencilOp });
/** 抜けた穴の先。背景を透かす。あとから描く物（穴に差すペグ）が先に見えるように、奥行きは書かない */
const see = new THREE.ShaderMaterial({
  ...marked, depthWrite: false, blending: THREE.NoBlending, side: THREE.FrontSide, stencilFunc: THREE.EqualStencilFunc,
  vertexShader: clear.vertexShader, fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
});
const glass = new THREE.MeshStandardMaterial({ color: '#d9b98a', roughness: 0.3, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });

/** 部品の名前で切り分けた形。頂点は元の形と共有し、面だけを選ぶ。keep(名前)、gone = 出さない面の番号 */
export function slice(geometry, keep, gone = null) {
  const { names, owner } = geometry.userData.parts;
  const wanted = names.map((name) => keep(name));
  const from = geometry.index.array;
  const list = [];
  const g = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) g.setAttribute(name, attribute);
  for (const { start, count, materialIndex } of geometry.groups) {
    const at = list.length;
    for (let i = start; i < start + count; i += 3) if (wanted[owner[from[i]]] && !gone?.has(i)) list.push(from[i], from[i + 1], from[i + 2]);
    if (list.length > at) g.addGroup(at, list.length - at, materialIndex);
  }
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(list), 1));
  g.userData.finishes = geometry.userData.finishes;
  return g;
}

/** 同じ頂点を使う、別の形（片付けるときに、もとの形の頂点を残すため） */
function share(geometry) {
  const g = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) g.setAttribute(name, attribute);
  g.setIndex(geometry.index);
  for (const { start, count, materialIndex } of geometry.groups) g.addGroup(start, count, materialIndex);
  g.userData.finishes = geometry.userData.finishes;
  return g;
}

/** 切り分けた形が占める範囲（使っている頂点だけ） */
export function boundsOf(geometry) {
  const { position } = geometry.attributes;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const i of geometry.index.array) box.expandByPoint(v.fromBufferAttribute(position, i));
  return box;
}

const own = (geometry, material, order) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = order;
  mesh.userData.own = true; // instrument_real.js の dress で材質を付け替えない
  mesh.raycast = () => {};
  return mesh;
};

/**
 * 組み立ての途中の姿にする。show = 出す部品の名前、cavity = 見せる穴の名前（pocket・route・rear・bridge・hollow。head はネックの穴）、
 * flying = そのうち、動かすために別々の形にする部品の名前。返すのは、動かす形の一覧 [{ name, mesh, center }]。
 * flying に body があるとき（シェイプを選んだとき）は、胴とその穴を別々にせず、出ているもの全部をまとめて動かす
 * 前の姿は片付ける。元の形（obj.children[0]）は見えなくするだけで、当たり判定と位置に使う
 */
/** 胴に載せる前に、板（ピックガードとコントロールプレート）に組む部品 */
export const LOADED = ['guard', 'pickup', 'pscrew', 'coil', 'pot', 'switch', 'jack', 'shaft', 'stem', 'wire', 'knob', 'tip'];
/** その部品が板に付くか。(名前, 形) */
function carriedBy({ rings, pickups }) {
  return (name, geometry) => {
    if (name === 'guard' || name === 'wire') return true;
    if (!LOADED.includes(name) || !pickups && (name === 'pickup' || name === 'coil' || name === 'pscrew')) return false;
    const { x, y } = boundsOf(geometry).getCenter(new THREE.Vector3());
    return rings.some((ring) => ring.reduce((inside, [ax, ay], i) => { const [bx, by] = ring.at(i - 1); return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !inside : inside; }, false));
  };
}

/** 板に、部品を通す穴を開ける。穴の形に印を付け、板はその印の所だけ描かない */
function pierce(mesh, carry) {
  if (!carry.punched) {
    const { min, max } = boundsOf(mesh.geometry);
    carry.punched = new THREE.ShapeGeometry(carry.holes.map((ring) => new THREE.Shape(ring.map(([x, y]) => new THREE.Vector2(x, y))))).translate(0, 0, (min.z + max.z) / 2);
  }
  mesh.add(own(carry.punched, punch, ORDER.punch));
  mesh.onBeforeRender = (renderer, scene, camera, geometry, material) => Object.assign(material, { stencilWrite: true, stencilRef: 2, stencilFunc: THREE.NotEqualStencilFunc }); // 材質はほかの部品と共有なので、板を描く間だけ変える
  mesh.onAfterRender = (renderer, scene, camera, geometry, material) => Object.assign(material, { stencilWrite: false, stencilRef: 0, stencilFunc: THREE.AlwaysStencilFunc });
}

/**
 * bench = 胴を出さず、板とそこに付く部品だけを見せる。
 * load = 'rest' は flying のうち胴に直に付くものだけを、'board' は板に付くものだけを動かす（残りは、rest では出さず、board では付いた所に出す）
 * slots = 動かすピックアップの位置 [spots.pickups の番号]（選び直した所だけ）
 * seated = ノブの付いた所 [true…]。付いていない所は軸を見せる。drop = そのうち、これから落とすノブの番号
 */
export function stage(obj, { show, cavity, flying = [], bench = false, load = null, seated = null, drop = [], old = null, slots = null }) {
  const source = obj.children[0];
  unstage(obj);
  source.visible = false;
  const group = new THREE.Group();
  group.name = 'making';
  const { bare, wood } = woodsOf(source.userData.solid);
  group.scale.copy(source.scale);
  group.position.copy(source.position);
  if (cavity.includes('hollow')) cavity = cavity.filter((name) => !source.userData.inside?.[name]?.through); // 表の板を外して見せる間は、板に抜いた穴は要らない
  const wanted = new Set(show);
  wanted.delete('slot');
  const uncut = [...show, ...flying].includes('board') && ![...show, ...flying].includes('nut'); // ナットの溝を掘るのは、ナットを付けるとき。それまでは指板が続いて見える
  const boards = (name) => name === 'board' || name === 'slot';
  const whole = flying.includes('body');
  const apart = whole ? [] : flying;
  for (const name of apart) wanted.delete(name);
  if (uncut && !apart.includes('board')) wanted.add('slot');
  const add = (geometry, order) => {
    const mesh = new THREE.Mesh(geometry, source.material);
    mesh.renderOrder = order;
    group.add(mesh);
    return mesh;
  };
  const at = source.userData.knobs;
  const falling = [];
  if (seated && at?.length && wanted.has('knob')) { // ノブを1つずつ付ける工程
    const [caps, shafts] = ['knob', 'shaft'].map((name) => piecesAt(source.geometry, name, at));
    at.forEach((_, n) => {
      if (shafts[n] && (!seated[n] || drop.includes(n))) add(shafts[n], ORDER.parts);
      if (!caps[n] || !seated[n] && !drop.includes(n)) return;
      const mesh = add(caps[n], ORDER.parts);
      if (drop.includes(n)) falling.push({ name: 'knob', mesh, center: boundsOf(caps[n]).getCenter(new THREE.Vector3()) });
    });
    for (const name of ['knob', 'shaft']) wanted.delete(name);
  }
  const carried = (bench || load) && carriedBy(source.userData.carry);
  if (bench) for (const name of [...wanted]) { // 板に付かない部品は出さない
    for (const geometry of piecesOf(source.geometry, name)) if (carried(name, geometry)) { const mesh = add(geometry, ORDER.parts); mesh.userData.part = name; if (name === 'guard') pierce(mesh, source.userData.carry); }
    wanted.delete(name);
  }
  const pocket = cavity.includes('pocket') && wanted.has('body') && source.userData.inside?.pocket;
  add(slice(source.geometry, (name) => name === 'body' && wanted.has(name), pocket?.body?.userData.gone), ORDER.body);
  if (pocket?.body) { // 差し込み口だけは、胴を切り取った形に替える（guitar_pocket.js）
    add(share(pocket.body), ORDER.body);
    group.add(own(pocket.open, wood, ORDER.body));
  }
  const drilled = cavity.includes('bridge') && wanted.has('guard') && source.userData.postHoles?.length; // ブリッジの柱の穴は、ピックガードにも開いている
  add(slice(source.geometry, (name) => name !== 'body' && wanted.has(name) && !(drilled && name === 'guard')), ORDER.parts);
  if (drilled) pierce(add(slice(source.geometry, (name) => name === 'guard'), ORDER.parts), source.userData.drilled ??= { holes: source.userData.postHoles });
  for (const name of wanted.has('body') && !wanted.has('jack') ? [...cavity, 'bore'] : cavity) { // bore = 胴の横の差し込み口の穴
    if (name === 'head') continue; // ネックの穴は、ネックを描いたあと
    const set = source.userData.inside?.[name];
    if (!set?.mask) continue;
    group.add(own(set.mask, mark, ORDER.mark), own(set.mask, clear, ORDER.clear), own(set.walls, bare, ORDER.inside));
    if (set.frame) group.add(own(set.frame, bare, ORDER.inside));
    if (name === 'route' && pocket?.open) group.add(own(pocket.open, bare, ORDER.inside)); // ピックアップの穴の中から、つながった差し込み口が見える
    if (name === 'hollow') group.add(own(set.mask, glass, ORDER.glass));
  }
  const spots = source.userData.spots?.pickups;
  const slotAt = (y) => spots.reduce((best, at, i) => (Math.abs(at - y) < Math.abs(spots[best] - y) ? i : best), 0);
  const movers = apart.flatMap((name) => {
    // old = 選び直す前の形。ピックアップとそのネジは、前から変わらない物を動かさない
    // 位置を選び直したときは、形を比べない（選んだ所に合わせて、ほかの位置も高さや枠の幅がわずかに変わる）
    const picked = slots && ['pickup', 'pscrew'].includes(name);
    const kept = !picked && old && ['pickup', 'pscrew'].includes(name) ? new Set(piecesOf(old, name, true).map(signOf)) : null;
    return (name === 'board' && uncut ? [slice(source.geometry, boards)] : piecesOf(source.geometry, name, picked || kept ? true : name === 'coil' || SPLIT.includes(name))).flatMap((geometry) => {
    if (kept?.has(signOf(geometry)) || picked && !slots.includes(slotAt(boundsOf(geometry).getCenter(new THREE.Vector3()).y))) { if (!carried || carried(name, geometry)) add(geometry, ORDER.parts); return []; }
    const moves = !carried || carried(name, geometry) === (load !== 'rest');
    if (!moves && load !== 'board') return [];
    const mesh = add(geometry, name === 'peg' && cavity.includes('head') ? ORDER.inHead : ORDER.parts); // 穴に差すペグは、穴の中を通る所も見せる
    if (carried && name === 'guard') pierce(mesh, source.userData.carry);
    return moves ? [{ name, mesh, center: boundsOf(geometry).getCenter(new THREE.Vector3()) }] : [];
    });
  });
  movers.push(...falling);
  // コイルはピックアップの下側。別々に飛ばすと枠や本体を突き抜けるので、いちばん近いピックアップと一緒に動かす
  const bodies = movers.filter(({ name }) => name === 'pickup');
  for (let i = movers.length - 1; bodies.length && i >= 0; i--) {
    if (movers[i].name !== 'coil') continue;
    const [{ mesh, center }] = movers.splice(i, 1);
    const near = bodies.reduce((best, one) => (Math.abs(one.center.y - center.y) < Math.abs(best.center.y - center.y) ? one : best));
    near.mesh.add(mesh);
  }
  if (cavity.includes('head')) openHead(obj, movers.find(({ name }) => name === 'neck')?.mesh || group); // 飛んでくるネックと一緒に動かす
  if (whole && wanted.has('body')) { // ザグリが、飛んでくる胴より先に出ないようにする
    const body = new THREE.Group();
    body.add(...group.children);
    group.add(body);
    movers.push({ name: 'body', mesh: body, center: boundsOf(slice(source.geometry, (name) => name === 'body')).getCenter(new THREE.Vector3()) });
  }
  group.userData.show = [...wanted];
  group.userData.bench = bench;
  obj.add(group);
  return movers;
}

/** ネックの穴を holder に足して見せる。返す関数を呼ぶと、ふさぐ */
export function openHead(obj, holder) {
  const source = obj.children[0];
  const head = source.userData.inside?.head;
  if (!head) return () => {};
  const list = [own(head.mask, mark, ORDER.headMark), own(head.mask, clear, ORDER.headClear), own(head.walls, woodsOf(source.userData.solid).bare, ORDER.head), own(head.see, see, ORDER.see)];
  holder.add(...list);
  return () => holder.remove(...list);
}

/** 部品の見分け。面の数と、頂点の位置・色の合計 */
function signOf({ index, attributes }) {
  const sum = (attribute) => (attribute ? index.array.reduce((total, i) => total + attribute.getX(i) + 2 * attribute.getY(i) + 3 * attribute.getZ(i), 0).toFixed(3) : '');
  return `${index.count}:${sum(attributes.position)}:${sum(attributes.color)}`;
}

/** 1つの名前の部品を、いちばん近い場所（at = [[x, y]…]）ごとに分ける。その場所に無ければ null */
function piecesAt(geometry, name, at) {
  const whole = slice(geometry, (n) => n === name);
  const { position } = geometry.attributes;
  const list = whole.index.array;
  const lists = at.map(() => []);
  const groups = at.map(() => []);
  for (const { start, count, materialIndex } of whole.groups) {
    const from = lists.map((l) => l.length);
    for (let i = start; i < start + count; i += 3) {
      const [x, y] = ['getX', 'getY'].map((get) => (position[get](list[i]) + position[get](list[i + 1]) + position[get](list[i + 2])) / 3);
      const away = at.map(({ x: ax, y: ay }) => (x - ax) ** 2 + (y - ay) ** 2);
      lists[away.indexOf(Math.min(...away))].push(list[i], list[i + 1], list[i + 2]);
    }
    lists.forEach((l, n) => { if (l.length > from[n]) groups[n].push([from[n], l.length - from[n], materialIndex]); });
  }
  return lists.map((l, n) => {
    if (!l.length) return null;
    const g = new THREE.BufferGeometry();
    for (const [key, attribute] of Object.entries(geometry.attributes)) g.setAttribute(key, attribute);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(l), 1));
    for (const group of groups[n]) g.addGroup(...group);
    g.userData.finishes = geometry.userData.finishes;
    return g;
  });
}

/** 1つの名前の部品を、縦に離れているもの（ペグ・ノブ・ピックアップなど）ごとに分ける */
export function piecesOf(geometry, name, apart = SPLIT.includes(name)) {
  const whole = slice(geometry, (n) => n === name);
  if (!whole.index.count) return [];
  if (!apart) return [whole];
  const { position } = geometry.attributes;
  const list = whole.index.array;
  const spans = [];
  for (let i = 0; i < list.length; i += 3) {
    const ys = [0, 1, 2].map((n) => position.getY(list[i + n]));
    spans.push([Math.min(...ys), Math.max(...ys)]);
  }
  const ends = [];
  let end = -Infinity;
  for (const [lo, hi] of spans.toSorted((a, b) => a[0] - b[0])) {
    if (lo > end + 0.001) ends.push(lo);
    end = Math.max(end, hi);
  }
  if (ends.length < 2) return [whole];
  const which = spans.map(([lo]) => ends.findLastIndex((from) => lo >= from - 1e-9));
  const parts = ends.map((_, n) => {
    const g = new THREE.BufferGeometry();
    for (const [key, attribute] of Object.entries(geometry.attributes)) g.setAttribute(key, attribute);
    const index = [];
    for (const { start, count, materialIndex } of whole.groups) {
      const at = index.length;
      for (let i = start; i < start + count; i += 3) if (which[i / 3] === n) index.push(list[i], list[i + 1], list[i + 2]);
      if (index.length > at) g.addGroup(at, index.length - at, materialIndex);
    }
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
    g.userData.finishes = geometry.userData.finishes;
    return g;
  });
  return parts.reverse(); // 上から順に付ける
}
const SPLIT = ['peg', 'knob', 'tip', 'pickup', 'pot', 'switch', 'shaft', 'stem', 'pin', 'lid', 'screw', 'nscrew', 'gscrew', 'bscrew', 'ascrew'];

/** 途中の姿をやめて、元の1つの形に戻す */
export function unstage(obj) {
  obj.children[0].visible = true;
  for (const old of obj.children.filter((o) => o.name === 'making')) {
    obj.remove(old);
    old.traverse((mesh) => {
      if (!mesh.isMesh || mesh.userData.own) return;
      // 頂点は元の形のものなので、面の一覧だけを片付ける
      for (const key of Object.keys(mesh.geometry.attributes)) mesh.geometry.deleteAttribute(key);
      mesh.geometry.dispose();
    });
  }
}
