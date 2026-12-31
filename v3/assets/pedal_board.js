/* =====================================================================
 *  assets/pedal_board.js — エフェクターのメイン基板の3D（部品の面・裏の銅とハンダ）
 * =====================================================================
 *  createBoard(kind) の kind は 'od3' か 'bd2'。部品の位置・値・銅の形は pedal_board_data.js。
 *  寸法は mm。基板の上の面が y = 0、部品が +y、つまみの側が z = 0、手前が +z、真ん中が x = 0。
 *  部品の大きさは、足の間隔（写真から測った値）を物差しにして写真から読んだ目測。
 *  基板のメーカーのロゴは入れない（guitar_head_data.js の HEAD_LOGOS と同じ扱い）。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { loft, frameLine, brick, cord, canvas, texture } from './amp_panel.js';
import { BOARDS } from './pedal_board_data.js';

const { PI, sin, cos, hypot, atan2, max, min } = Math;
export const BOARD = { w: 59, h: 112.8, thick: 1.6 };
/** 板の輪郭 [x, y]。四隅はケースのネジの柱、横のくぼみは出力と入力のジャックをよける */
const EDGE = [[6.2, 0.3], [53.4, 0.3], [53.4, 6.2], [59, 6.2], [59, 38], [58.2, 38], [58.2, 55.4], [59, 55.4], [59, 106.4], [53.4, 106.4], [53.4, 112.5], [5.4, 112.5], [5.4, 106.4], [0, 106.4], [0, 55.4], [0.8, 55.4], [0.8, 38], [0, 38], [0, 6.2], [6.2, 6.2]];
const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const turned = (axis, angle) => new THREE.Matrix4()[`makeRotation${axis}`](angle);

/* ----- 同じ材質の形を、色を頂点に持たせて1つにまとめる ----- */
const STUFF = {
  plastic: { roughness: 0.42 }, matte: { roughness: 0.8 }, metal: { roughness: 0.28, metalness: 1 }, gloss: { roughness: 0.14 },
};
export function heap() {
  const heaps = new Map(), tint = new THREE.Color();
  return {
    /** geo に色を付けて積む。geo がすでに色を持つときは color を null に */
    add(stuff, geo, color, matrix = null) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone(), n = g.attributes.position.count;
      if (matrix) g.applyMatrix4(matrix);
      if (color) { tint.set(color); const list = new Float32Array(n * 3); for (let i = 0; i < n; i++) tint.toArray(list, i * 3); g.setAttribute('color', new THREE.BufferAttribute(list, 3)); }
      if (!heaps.has(stuff)) heaps.set(stuff, []);
      heaps.get(stuff).push(g);
    },
    build(name) {
      const group = new THREE.Group(); group.name = name;
      for (const [stuff, list] of heaps) {
        const geo = new THREE.BufferGeometry(), total = list.reduce((n, g) => n + g.attributes.position.count, 0);
        for (const key of ['position', 'normal', 'color']) {
          const all = new Float32Array(total * 3); let i = 0;
          for (const g of list) { all.set(g.attributes[key].array, i); i += g.attributes[key].array.length; }
          geo.setAttribute(key, new THREE.BufferAttribute(all, 3));
        }
        const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ ...STUFF[stuff], vertexColors: true }));
        mesh.name = `${name} ${stuff}`; group.add(mesh);
      }
      return group;
    },
  };
}
/** x の周りに回した形。stops = [[x, 半径, 次までの色], ...] */
export function turnedBody(stops, around = 10) {
  const p = [], n = [], c = [], tint = new THREE.Color();
  for (let i = 0; i + 1 < stops.length; i++) {
    const [x0, r0, color] = stops[i], [x1, r1] = stops[i + 1], long = hypot(x1 - x0, r1 - r0) || 1, nx = (r0 - r1) / long, nr = (x1 - x0) / long;
    tint.set(color);
    for (let k = 0; k < around; k++) {
      const [a, b] = [k / around * 2 * PI, (k + 1) / around * 2 * PI], put = (x, r, t) => { p.push(x, r * cos(t), r * sin(t)); n.push(nx, nr * cos(t), nr * sin(t)); tint.toArray(c, c.length); };
      if (r0 > 1e-4) { put(x0, r0, a); put(x0, r0, b); put(x1, r1, b); }
      if (r1 > 1e-4) { put(x0, r0, a); put(x1, r1, b); put(x1, r1, a); }
    }
  }
  const geo = new THREE.BufferGeometry();
  for (const [key, list] of [['position', p], ['normal', n], ['color', c]]) geo.setAttribute(key, new THREE.Float32BufferAttribute(list, 3));
  return geo;
}
const UP = turned('Z', PI / 2); // x に伸びる形を、上（y）へ向ける
/** 角の丸い板状の箱。底が y = low */
const lump = (w, low, high, d, r) => loft(frameLine(-w / 2, low, w / 2, high, r).filter((p, i, all) => !i || hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 0.01), [], [[-d / 2, d * 0.24], [-d / 4, 0], [d / 4, 0], [d / 2, d * 0.24]].map(([z, inset]) => ({ z: () => z, inset })));

/* ----- 部品。足の1本目が -x、間隔 gap。[材質, 形, 色] を返す ----- */
const BANDS = ['#141210', '#6b3414', '#b5241c', '#dd6a1a', '#e3c22a', '#2f7d3a', '#2c4f9e', '#7b4a94', '#8b8b88', '#efece2'];
/** 「2.7k」などの値を、帯の色3本に直す */
export function bandsOf(value) {
  const ohm = parseFloat(value) * ({ k: 1e3, M: 1e6 }[value.at(-1)] ?? 1), power = Math.floor(Math.log10(ohm) + 1e-9) - 1, two = Math.round(ohm / 10 ** power);
  return [Math.floor(two / 10), two % 10, power].map((i) => (i < 0 ? '#b08a3c' : BANDS[i]));
}
const LEAD = '#c9cbcc';
/** 横に寝た部品の足。両端で板へ曲がる */
const legs = (gap, y) => ['metal', cord([[-gap / 2, -0.4, 0], [-gap / 2, y * 0.6, 0], [-gap / 2 + 0.35, y, 0], [gap / 2 - 0.35, y, 0], [gap / 2, y * 0.6, 0], [gap / 2, -0.4, 0]], 0.26, false, 6), LEAD];
const pins = (gap, y) => [-1, 1].map((s) => ['metal', cord([[s * gap / 2, -0.4, 0], [s * gap / 2, y, 0]], 0.25, false, 6), LEAD]);
const PART = {
  resistor(gap, value, look) {
    const [a, b, c] = bandsOf(value), body = look.resistor, L = 1.7;
    return [legs(gap, 0.95), ['gloss', turnedBody([[-L, 0.3, body], [-L + 0.2, 0.86, body], [-1.32, 0.93, a], [-0.98, 0.93, body], [-0.82, 0.8, body], [-0.62, 0.8, b], [-0.28, 0.8, body], [0.02, 0.8, c], [0.36, 0.8, body], [0.82, 0.8, body], [0.98, 0.93, '#b08a3c'], [1.32, 0.93, body], [L - 0.2, 0.86, body], [L, 0.3, body]]).translate(0, 0.95, 0), null]];
  },
  electro(gap, value) {
    const farad = parseFloat(value), [r, tall] = farad >= 100 ? [3.15, 11] : farad >= 47 ? [2.9, 9] : farad >= 10 ? [2.4, 8] : [2.2, 6.6], dark = '#17181c', top = '#c9ccd0';
    const mark = []; for (let i = 0; i < 5; i++) { const t = (i / 4 - 0.5) * 0.7; mark.push([(r + 0.03) * cos(t), (r + 0.03) * sin(t)]); }
    const stripe = loft([...mark, ...mark.map(([x, y]) => [x * 0.98, y * 0.98]).reverse()], [], [{ z: () => 1.8, inset: 0 }, { z: () => tall - 0.9, inset: 0 }]);
    return [...pins(gap, 1), ['gloss', turnedBody([[0.4, 0, dark], [0.4, r * 0.94, dark], [0.8, r, dark], [1.3, r, dark], [1.55, r * 0.93, dark], [1.8, r, dark], [tall - 0.5, r, dark], [tall - 0.1, r * 0.93, dark], [tall, r * 0.84, top], [tall - 0.15, r * 0.8, top], [tall - 0.15, 0, top]], 24).applyMatrix4(UP), null],
      ['matte', stripe.applyMatrix4(turned('X', -PI / 2)), '#c4c7c9'],
      ...[0, PI / 2].map((a) => ['matte', brick(r * 1.45, 0.06, 0.14, 0.01).applyMatrix4(at(0, tall - 0.13, 0).multiply(turned('Y', a))), '#767a7f'])];
  },
  film(gap, value, look) {
    const size = value.endsWith('p') ? parseFloat(value) / 1e6 : parseFloat(value), [w, h, d] = size >= 0.09 ? [7.6, 8, 4.2] : size >= 0.03 ? [6.8, 6.6, 3.2] : size >= 0.012 ? [6.4, 5.4, 2.6] : [5.8, 4.8, 2.1];
    return [...pins(gap, 1.2), ['gloss', lump(w, 0.8, 0.8 + h, d, d * 0.42), look.film], ['matte', lump(w * 0.6, 1.8, h - 0.3, d + 0.06, 0.5), look.foil]];
  },
  ceramic: (gap) => [...pins(gap, 1.6), ['gloss', turnedBody([[-0.95, 0, '#d2622a'], [-0.85, 1.5, '#d2622a'], [-0.45, 2.45, '#d2622a'], [0.45, 2.45, '#d2622a'], [0.85, 1.5, '#d2622a'], [0.95, 0, '#d2622a']], 18).applyMatrix4(at(0, 3.5, 0).multiply(turned('Y', PI / 2))), null]],
  tantalum(gap, value, look) {
    const c = value === '0.15μ' ? '#1d4fa8' : look.drop, s = [[1.1, 0.4], [1.8, 1.4], [3, 2.05], [4.2, 2.2], [5.4, 1.8], [6.1, 0.9], [6.3, 0]];
    return [...pins(gap, 1.8), ['gloss', turnedBody([[1.1, 0, c], ...s.map(([y, r]) => [y, r, c])], 16).applyMatrix4(UP), null]];
  },
  transistor(gap) {
    const step = gap / 2, body = loft([[-2.1, -0.9], [-2.1, 0.75], [-1.3, 1.35], [1.3, 1.35], [2.1, 0.75], [2.1, -0.9]].reverse(), [], [{ z: () => 0, inset: 0.05 }, { z: () => 0.12, inset: 0 }, { z: () => 3.1, inset: 0 }, { z: () => 3.25, inset: 0.12 }]);
    return [...[-1, 0, 1].map((s) => ['metal', cord([[s * step, -0.4, 0], [s * step, 0.8, 0], [s * 1.27, 1.9, 0], [s * 1.27, 2.4, 0]], 0.22, false, 5), LEAD]), ['plastic', body.applyMatrix4(at(0, 2.2, 0).multiply(turned('X', -PI / 2))), '#17171a']];
  },
  diode(gap) {
    const glass = '#c8542c', cap = '#8e3a22';
    return [legs(gap, 0.9), ['gloss', turnedBody([[-1.6, 0.2, cap], [-1.5, 0.75, cap], [-1.1, 0.8, '#1c1412'], [-0.7, 0.8, glass], [1.1, 0.8, cap], [1.5, 0.75, cap], [1.6, 0.2, cap]]).translate(0, 0.9, 0), null]];
  },
  power(gap) { return [legs(gap, 1.4), ['plastic', turnedBody([[-2.6, 0.2, '#16161a'], [-2.55, 1.3, '#16161a'], [-2.1, 1.36, '#d9d9d6'], [-1.4, 1.36, '#16161a'], [2.55, 1.3, '#16161a'], [2.6, 0.2, '#16161a']], 14).translate(0, 1.4, 0), null]]; },
  jumper: (gap) => [legs(gap, 0.55)],
};
const NAMES = { resistor: '抵抗', electro: 'コンデンサ', film: 'コンデンサ', ceramic: 'コンデンサ', tantalum: 'コンデンサ', diode: 'ダイオード', power: 'ダイオード', chip: 'オペアンプ', transistor: 'トランジスタ' };
const LOOKS = {
  od3: { board: '#ad5b24', resistor: '#c9a27a', film: '#b4b7a6', foil: '#8f938a', drop: '#e0a02a', words: 'OD-3 MAIN BOARD' },
  bd2: { board: '#a45c22', resistor: '#d6c09a', film: '#b7bcb0', foil: '#929a94', drop: '#e0a836', words: 'BD-2 MT BOARD' },
};

/** 「番号 値 位置…」の並びを読む。位置は基板の左上から */
export function readParts(kind) {
  return Object.entries(BOARDS[kind].parts).flatMap(([type, list]) => list.split('; ').map((line) => {
    const [name, ...rest] = line.split(' '), value = rest[0].includes(',') ? '' : rest.shift();
    return { name, type, value, pads: rest.map((s) => s.split(',').map(Number)) };
  }));
}
const unit = ({ type, value }) => (type === 'resistor' ? `${value}Ω` : NAMES[type] === 'コンデンサ' ? `${value}F` : value);
/** 画面に出す名前。線材・端子は空 */
export const titleOf = (part) => (NAMES[part.type] ? `${part.value.startsWith('2SK') ? 'FET' : NAMES[part.type]} ${part.name} ${unit(part)}` : '');

/* ----- 板の両面の絵 ----- */
const DOTS = 16; // 1mm あたりの点
function faceArt(kind, parts, look) {
  const c = canvas(BOARD.w * DOTS, Math.round(BOARD.h * DOTS)), g = c.getContext('2d');
  g.scale(DOTS, DOTS); g.fillStyle = look.board; g.fillRect(0, 0, BOARD.w, BOARD.h);
  for (let i = 0; i < 700; i++) { g.fillStyle = i % 2 ? 'rgba(80,30,0,.05)' : 'rgba(255,200,120,.05)'; g.fillRect((i * 37.7) % 59, (i * 71.3) % 113, 4 + i % 5, 0.12); }
  g.strokeStyle = g.fillStyle = '#efe6d6'; g.lineWidth = 0.16; g.font = '600 1.75px "Helvetica Neue", Arial, "Liberation Sans", sans-serif'; g.textBaseline = 'middle';
  for (const { name, type, pads } of parts) {
    const [[x0, y0], [x1, y1]] = [pads[0], pads.at(-1)], flat = Math.abs(x1 - x0) >= Math.abs(y1 - y0), [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
    if (type === 'electro') { g.beginPath(); g.arc(mx, my, 2.6, 0, 2 * PI); g.stroke(); g.fillText('+', min(x0, x1) - 1.7, y0 - 1); }
    if (type === 'wire') { g.beginPath(); g.arc(x0, y0, 1.5, 0, 2 * PI); g.stroke(); }
    if (type === 'transistor') { g.beginPath(); flat ? g.roundRect(mx - 3.4, my - 1.6, 6.8, 3.2, 1) : g.roundRect(mx - 1.6, my - 3.4, 3.2, 6.8, 1); g.stroke(); }
    if (type === 'chip') { g.strokeRect(min(x0, x1) - 1.6, min(y0, y1) - 1.6, Math.abs(x1 - x0) + 3.2, Math.abs(y1 - y0) + 3.2); }
    if (type === 'dcjack') continue;
    g.textAlign = 'left';
    if (type === 'wire') g.fillText(name, x0 - 1.6, y0 + 2.4);
    else if (flat) { const out = max(x0, x1) + 0.8 + name.length * 1.15 > BOARD.w; g.textAlign = out ? 'center' : 'left'; g.fillText(name, out ? mx : max(x0, x1) + 0.8, my + (type === 'chip' ? 3 : out ? -1.6 : 0)); }
    else { g.textAlign = 'left'; g.save(); g.translate(mx + 1.7, my + 1.6); g.rotate(-PI / 2); g.fillText(name, 0, 0); g.restore(); }
  }
  g.font = '600 2.4px "Helvetica Neue", Arial, "Liberation Sans", sans-serif'; g.save(); g.translate(2.6, kind === 'od3' ? 72 : 86); g.rotate(-PI / 2); g.fillText(look.words, 0, 0); g.restore();
  return texture(c);
}
function backArt(copper) {
  const c = canvas(BOARD.w * DOTS, Math.round(BOARD.h * DOTS)), g = c.getContext('2d');
  g.scale(DOTS, DOTS); g.fillStyle = '#123322'; g.fillRect(0, 0, BOARD.w, BOARD.h);
  g.scale(0.1, 0.1); g.fillStyle = '#4b9a66'; g.strokeStyle = '#5aa874'; g.lineWidth = 0.8;
  for (const piece of copper.split(';')) {
    g.beginPath();
    for (const ring of piece.split('|')) { ring.split(' ').forEach((s, i) => { const [x, y] = s.split(','); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); }
    g.fill('evenodd'); g.stroke();
  }
  return texture(c);
}

export function createBoard(kind) {
  const look = LOOKS[kind], parts = readParts(kind), object = new THREE.Group(), work = heap(), left = BOARD.w / 2;
  // 板。上と下の面に絵を貼る
  const side = loft(EDGE.map(([x, y]) => [x - left, -y]).reverse(), [], [{ z: () => -BOARD.thick, inset: 0 }, { z: () => -0.02, inset: 0 }]).applyMatrix4(turned('X', -PI / 2));
  work.add('matte', side, '#8a5a2c');
  const shape = new THREE.Shape(EDGE.map(([x, y]) => new THREE.Vector2(x - left, -y)));
  for (const [name, map, y, back] of [['face', faceArt(kind, parts, look), 0, false], ['copper', backArt(BOARDS[kind].copper), -BOARD.thick - 0.02, true]]) {
    const geo = new THREE.ShapeGeometry(shape), { position, uv } = geo.attributes;
    for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / BOARD.w + 0.5, 1 + position.getY(i) / BOARD.h);
    geo.applyMatrix4(turned('X', -PI / 2)).translate(0, y, 0);
    if (back) { const { index, attributes: { normal } } = geo; for (let i = 0; i < index.count; i += 3) { const k = index.getX(i); index.setX(i, index.getX(i + 1)); index.setX(i + 1, k); } for (let i = 0; i < normal.count; i++) normal.setY(i, -1); }
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: back ? 0.5 : 0.6 })); mesh.name = name; object.add(mesh);
  }
  const taps = [];
  for (const part of parts) {
    const { type, pads, value } = part, [[x0, y0], [x1, y1]] = [pads[0], pads.at(-1)], gap = hypot(x1 - x0, y1 - y0);
    const place = at((x0 + x1) / 2 - left, 0, (y0 + y1) / 2).multiply(turned('Y', -atan2(y1 - y0, x1 - x0)));
    let list = PART[type]?.(gap, value, look) ?? [];
    if (type === 'chip') {
      list = [...pads.map((_, i) => ['metal', brick(0.5, 3, 0.3, 0.05).translate((i / (pads.length - 1) - 0.5) * gap, 0.8, 0), LEAD]), ['plastic', brick(gap + 2.6, 6.4, 2.8, 0.25).translate(0, 5, 0), '#19191c'],
        ['matte', turnedBody([[0, 0.5, '#6e6e70'], [0.06, 0.5, '#6e6e70'], [0.06, 0, '#6e6e70']], 14).applyMatrix4(at(-gap / 2, 5, 1.4).multiply(turned('Y', -PI / 2))), null]];
    }
    if (type === 'dcjack') { // 電源の差し込み。穴は後ろ（つまみの側の壁）を向く
      const x = pads.reduce((n, p) => n + p[0], 0) / pads.length - left;
      const hole = turnedBody([[0, 5.4, '#1b1b1e'], [-0.6, 5.2, '#1b1b1e'], [-0.6, 3.1, '#050505'], [9, 3, '#050505'], [9, 0, '#050505']], 24).applyMatrix4(at(x, 6.2, -1.6).multiply(turned('Y', -PI / 2)));
      work.add('plastic', brick(12, 11.4, 13.4, 0.5).translate(x, 5.8, 5.4), '#141416'); work.add('plastic', hole, null);
      work.add('metal', turnedBody([[-1, 0, LEAD], [-0.8, 0.9, LEAD], [7, 0.95, LEAD], [7.2, 0, LEAD]]).applyMatrix4(at(x, 6.2, -1.6).multiply(turned('Y', -PI / 2))), null);
      list = [];
    }
    for (const [stuff, geo, color] of list) work.add(stuff, geo, color, place);
    if (titleOf(part) && list.length) {
      const box = new THREE.Box3(); for (const [, geo] of list) { geo.computeBoundingBox(); box.union(geo.boundingBox.clone().applyMatrix4(place)); }
      box.min.y = 0; taps.push({ ...part, title: titleOf(part), box });
    }
  }
  object.add(work.build('parts'));
  // ハンダの山と、切った足の先
  const spots = parts.flatMap(({ type, pads }) => pads.map((p) => [...p, type === 'dcjack' ? 2 : type === 'wire' ? 1.6 : 1.3]));
  const drop = turnedBody([[0, 0.86, '#d5d7d8'], [0.28, 0.8, '#d5d7d8'], [0.62, 0.5, '#d5d7d8'], [0.95, 0.26, '#d5d7d8'], [1.35, 0.2, '#d5d7d8'], [1.4, 0, '#d5d7d8']], 10).applyMatrix4(turned('Z', -PI / 2));
  const solder = new THREE.InstancedMesh(drop, new THREE.MeshStandardMaterial({ color: '#e4e5e6', roughness: 0.3, metalness: 0.95 }), spots.length); solder.name = 'solder';
  spots.forEach(([x, y, s], i) => solder.setMatrixAt(i, at(x - left, -BOARD.thick - 0.03, y).multiply(new THREE.Matrix4().makeScale(s, 1, s))));
  object.add(solder);
  const hit = new THREE.Vector3();
  return {
    object, parts: taps,
    /** 端子や部品の、基板の上での位置 */
    pad: (name, i = 0) => { const p = parts.find((q) => q.name === name).pads[i]; return new THREE.Vector3(p[0] - left, 0, p[1]); },
    /** 光線（基板の座標）が最初に当たる部品 */
    pick(ray) { let best = null, far = Infinity; for (const tap of taps) if (ray.intersectBox(tap.box, hit)) { const d = hit.distanceTo(ray.origin); if (d < far) { far = d; best = tap; } } return best; },
  };
}
