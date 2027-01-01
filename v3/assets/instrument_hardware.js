/*
 * 糸巻き（ペグ）と、オフセットギターのプリセット用の切り替え・回すつまみ。リアルだけで使う。
 *
 * 糸巻きは、ヘッドの裏の箱・つまみ・表の軸と座金を、機種ごとの実物の形で作る。寸法は実物の mm で、GOTOH（SD90・SD91・SG381・FB30・GB350）と GROVER（102）の図面と、実物の写真から取った。
 *
 * 裏の部品の座標は、軸の真裏が原点の [a, t, h]。a = つまみの向き、t = ヘッドの先の向き、h = 裏の面からの高さ。
 */
import * as THREE from './toon/vendor/three.module.js';
import { V, PI, darker } from './face_shapes.js';
import { fastener, heldScrew } from './guitar_screws.js';

const BRASS = '#c9a24e';
const BLACK = '#17171a';

/**
 * 糸巻きの種類。
 *   body    裏の形   offset 棒の軸が弦の軸からずれる距離   base 弦の軸からつまみの付け根まで
 *   rod     棒の半径   high 棒の高さ   button つまみの形   post 表の軸   collar 表の座金
 */
const KINDS = {
  kluson: { body: kluson, offset: 4.8, base: 17.8, rod: 2.3, high: 4.6, post: 'waist', collar: 'press' },
  sealed: { body: sealed, offset: 7, base: 19.6, rod: 2.6, high: 5, post: 'waist', collar: 'hex' },
  grover: { body: grover, offset: 7, base: 18.6, rod: 2.6, high: 5.4, post: 'waist', collar: 'cup' },
  prs: { body: openFrame, offset: 5.6, base: 18, rod: 2.6, high: 4.8, post: 'lock', collar: 'press' },
  bassOpen: { body: bassOpen, offset: 14, base: 30, rod: 3.6, high: 6.2, post: 'bass', collar: 'bassPress' },
  bassSealed: { body: bassSealed, offset: 8, base: 24, rod: 4, high: 5.6, post: 'bassSmall', collar: 'bassHex' },
  // ここから下は、選んだときだけ付く形。turns = 弦を巻く回数、strip = 同じ側の糸巻きを1枚の板に載せる、button: false = つまみの無い形
  lock: { body: lockBack, offset: 7, base: 19.6, rod: 2.6, high: 5, post: 'waist', collar: 'hex', turns: 1 },
  openLock: { body: openLock, offset: 7.6, base: 20.4, rod: 2.4, high: 5.4, post: 'waist', collar: 'hex', turns: 1 },
  strip: { body: stripBack, offset: 8, base: 16, rod: 2.2, high: 5, post: 'waist', collar: 'press', strip: true },
  gearless: { body: gearless, offset: 0, button: false, post: 'tee', collar: 'ring', turns: 1 },
  bassLight: { body: bassLight, offset: 11, base: 27, rod: 3.3, high: 6.4, post: 'bass', collar: 'bassHex' },
  bassHood: { body: bassHood, offset: 15.1, base: 30, rod: 3.1, high: 6.2, post: 'bass', collar: 'bassPress' },
  bassReso: { body: bassReso, offset: 14, base: 29.5, rod: 3.6, high: 6.4, post: 'bass', collar: 'bassHex' },
};
/** 隣の糸巻きまでに要る長さ（mm）。選んだ形がヘッドの間隔に入らないときは、この割合で縮める */
const PITCH = { kluson: 23.8, sealed: 22.3, lock: 22.3, openLock: 22.4, grover: 25, prs: 20.6, gearless: 15, bassOpen: 46, bassSealed: 31, bassLight: 35, bassReso: 38 };

/** 左右に分かれたヘッドで、反対側の糸巻きとの間に要る幅（mm） */
const ACROSS = { bassOpen: 46, bassSealed: 22, bassLight: 22, bassReso: 33 };
/** その種類がヘッドに収まる大きさの割合（1 より大きいときは余りがある）。pegs は mm */
export function tunerRoom(kind, { pegs, oneSide, sides }) {
  const side = (i) => (oneSide ? 1 : (sides ? sides[i] : pegs[i][0]) < 0 ? -1 : 1);
  let room = Infinity;
  pegs.forEach(([x, y], i) => pegs.slice(i + 1).forEach(([u, v], j) => {
    if (side(i) === side(i + 1 + j)) room = Math.min(room, Math.hypot(x - u, y - v) / (PITCH[kind] || 1));
    else if (ACROSS[kind] && Math.abs(y - v) < PITCH[kind]) room = Math.min(room, Math.max(Math.abs(x - u) / ACROSS[kind], Math.abs(y - v) / PITCH[kind]));
  }));
  return room;
}

/* ----- つまみ -----
 * line = 輪郭 [[a, t]…]（付け根が a = 0。片側だけ書き、反対側は鏡像）、thick(a) = 厚み、round = 縁の丸み、neck = 付け根の輪 [[半径, a]…] */
const curve = (d, n) => {
  const [first, ...rest] = d;
  const out = [first];
  for (const p of rest) {
    const from = out.at(-1);
    if (p.length === 2) { out.push(p); continue; }
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      const v = 1 - u;
      out.push([0, 1].map((k) => v ** 3 * from[k] + 3 * v * v * u * p[k] + 3 * v * u * u * p[2 + k] + u ** 3 * p[4 + k]));
    }
  }
  return out;
};
const COLLAR = [[2.6, -1], [3.4, -0.7], [3.4, 0.4], [2.9, 0.8]];
const BUTTONS = {
  oval: { line: [[0, 1.6], [0.2, 5.2, 2.9, 8.6, 6.8, 8.6], [10.6, 8.6, 13.4, 4.9, 13.4, 0]], thick: (a) => 4.6 + 3 * (a / 13.4) ** 1.6, round: 1.3, neck: [[2.3, -1.2], [3.2, -0.9], [3.2, 0.6]] },
  keystone: { line: [[2.6, 4], [4.6, 4.6, 5.4, 5.6, 7.2, 6.4], [17.2, 9.1], [18.6, 8.4], [20.4, 0]], thick: (a) => 5.6 + 2 * Math.abs((a - 9) / 11) ** 1.6, round: 0.9, neck: [[2.4, -0.4], [4.4, 0], [5.4, 0.9], [5.4, 2], [4.3, 3], [4.5, 4.2], [3.2, 6.5]] },
  wing: { line: [[0, 4.4], [2.9, 8.9], [9.6, 8.7], [11.9, 7.2, 13.4, 3.6, 13.4, 0]], thick: (a) => 4.8 + 2.6 * (a / 13.4) ** 1.4, round: 0.8, neck: COLLAR },
  phase3: { line: [[0, 3], [0.7, 6.5, 2.6, 10.7, 5.5, 10.9], [8.9, 10.8], [10.3, 10.7, 11, 8.6, 11.3, 0]], thick: (a) => 4.8 + 2 * (a / 11.3) ** 1.4, round: 0.8, neck: COLLAR }, // PRS の今の羽根型。軸の側が丸くふくらみ、外の辺はほぼまっすぐ。高さは並びの間隔の約0.7倍（実物写真の比率）
  imperial: { line: [[0, 6.4], [0.8, 8.8], [4.6, 9.2], [5, 13], [8.4, 12.8, 10.6, 8, 10.8, 0]], thick: (a) => 6.4 - 1.6 * (a / 10.8) ** 2, round: 0.7, neck: COLLAR }, // 階段の形（グローバーのインペリアル）
  facet: { line: [[0, 4.6], [3.6, 8.2], [9.4, 8.4], [13.4, 4.9], [14, 0]], thick: (a) => 4.8 + 2.6 * (a / 14) ** 1.4, round: 0.8, neck: COLLAR },
  clover: { line: [[-2, 3.6], [4, 4, 8, 6, 9.6, 12.4], [11, 19.6, 17.4, 21.6, 23.4, 19.2], [25.8, 18.2, 27.6, 16.4, 28, 14.4], [34.6, 14.4, 39, 7.4, 39, 0]], thick: () => 2.2, round: 0.5, wide: true, stem: true },
  bow: { line: [[-0.5, 4.2], [5, 4.4, 9.6, 8.6, 14, 14], [16.6, 17.2, 21.4, 17.6, 23.6, 14.6], [25.4, 12, 22.4, 7.6, 21.6, 0]], thick: (a) => 6.6 - 2 * Math.min(1, a / 14), round: 1.4, neck: [[4, -2.6], [4.6, -2.4], [4.6, -1], [4.2, -0.8]], wide: true },
  flare: { line: [[0, 3.4], [2.5, 3.9], [5.5, 5, 7.5, 9, 10.5, 9.5], [14.6, 9.7], [16, 8.7], [16.6, 0]], thick: (a) => 5 + 3 * (a / 16.6) ** 1.4, round: 0.9, neck: COLLAR }, // 先へ広がる台形（ヒップショット）
  bean: { line: [[0, 3.6], [2, 4, 2.4, 7.4, 4.6, 9], [6.6, 10, 8.6, 9.2, 9.6, 7.2], [11.6, 5.6, 12.7, 3, 12.8, 0]], thick: (a) => 7.4 - 2.6 * Math.abs((a - 6) / 6.8) ** 1.6, round: 1.7, neck: COLLAR }, // 肩の丸い豆の形（PRS）
  yKey: { line: [[-1, 3.4], [4, 3.6, 8, 5.4, 14, 9.6], [24, 14.6], [25.8, 14], [26.6, 0]], thick: (a) => 6.8 - 4.2 * Math.min(1, a / 24), round: 0.6, wide: true },
  lollipop: { line: [[-2, 3.4], [2, 4, 3, 6, 4.2, 9], [6, 14.6, 11, 18, 17.6, 18], [25, 18, 31, 10, 31, 0]], thick: () => 2.2, round: 0.5, wide: true, stem: true },
};

/** 押し出しの向きを変えて、元の Z を t に、X を a に、Y を h にする */
const alongT = new THREE.Matrix4().makeBasis(V(1, 0, 0), V(0, 0, 1), V(0, 1, 0));
/** 回した形の軸（Y）を、a か h に向ける */
const TO_A = new THREE.Matrix4().makeRotationZ(-PI / 2);
const TO_H = new THREE.Matrix4().makeRotationX(PI / 2);

/** 1つの糸巻きを描く道具。matrix = [a, t, h] の mm から、楽器の座標へ */
function tools(b, matrix, detail) {
  const flip = matrix.determinant() < 0;
  const fine = detail > 2;
  const add = (geo, hex, finish = 'metal') => {
    geo.applyMatrix4(matrix);
    if (flip) { // 鏡像になる向きでは、面の表裏をそろえる
      const list = geo.index?.array;
      if (list) for (let i = 0; i < list.length; i += 3) [list[i], list[i + 1]] = [list[i + 1], list[i]];
      else {
        for (const name of ['position', 'normal']) {
          const { array } = geo.attributes[name];
          for (let i = 0; i < array.length; i += 9) for (let k = 0; k < 3; k++) [array[i + k], array[i + 3 + k]] = [array[i + 3 + k], array[i + k]];
        }
      }
    }
    b.add(geo, hex, { finish });
  };
  const self = {
    fine, add,
    /** [半径, 高さ] を結んだ線を軸のまわりに回す。axis = 'h' か 'a'、at = 軸の通る点 [a, t, h]。line のほかの線とのあいだは角になる */
    turned(lines, at, hex, { axis = 'h', sides = fine ? 12 : 6, from = 0, arc = PI * 2, finish } = {}) {
      for (const line of lines) add(new THREE.LatheGeometry(line.map(([r, z]) => new THREE.Vector2(r, z)), sides, from, arc).applyMatrix4(axis === 'a' ? TO_A : TO_H).translate(...at), hex, finish);
    },
    /** 輪郭 [a, t] の板。low から high まで。bevel = 上下の縁の落とし */
    plate(shape, low, high, hex, bevel = 0, curves = fine ? 6 : 3) {
      add(new THREE.ExtrudeGeometry(shape, { depth: high - low - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: fine && bevel > 0.7 ? 2 : 1, curveSegments: curves }).translate(0, 0, low + bevel), hex);
    },
    box(w, l, h, at, hex) { add(new THREE.BoxGeometry(w, l, h).translate(...at), hex); },
    /** 丸い頭のプラスのネジ。z = 頭が載る面 */
    screw(a, t, z, r, own, slot = false) { // slot = マイナスの溝（ふつうはプラス）
      const hex = a || t ? fastener(b, own) : own; // 軸の中心のネジは歯車を留めている
      const draw = () => {
        self.turned([[[r, 0], [r * 0.8, r * 0.34], [0, r * 0.5]]], [a, t, z], hex, { sides: fine ? (r > 3 ? 24 : 14) : 6 });
        if (fine) for (const turn of slot ? [0.5] : [0.5, 0.5 + PI / 2]) add(new THREE.PlaneGeometry(r * 1.2, r * 0.26).rotateZ(turn).translate(a, t, z + r * 0.53), darker(hex, 0.6));
      };
      if (a || t) heldScrew(b, draw); else draw();
    },
    /** つまみ。輪郭の内側ほど平らで、縁を丸める */
    button({ line, thick, round, neck, wide }, at, hex, finish) {
      const half = curve(line, fine ? (wide ? 6 : 5) : 3);
      const ring = [...half, ...half.filter(([, t]) => t > 0).reverse().map(([a, t]) => [a, -t])]; // 反対側は鏡像
      const middle = (Math.min(...ring.map((p) => p[0])) + Math.max(...ring.map((p) => p[0]))) / 2;
      const steps = [...(fine ? [[0.86, 0]] : []), [0.96, round * 0.22], [1, round]]; // [中心からの割合, 縁の落ち]
      const rows = [...steps.map(([s, d]) => [s, (a) => thick(a) / 2 - d]), ...[...steps].reverse().map(([s, d]) => [s, (a) => d - thick(a) / 2])];
      const n = ring.length;
      const position = rows.flatMap(([s, z]) => ring.flatMap(([a, t]) => { const x = middle + (a - middle) * s; return [x, t * s, z(Math.max(0, x))]; }));
      const index = [];
      for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; index.push(r * n + i, (r + 1) * n + i, (r + 1) * n + j, r * n + i, (r + 1) * n + j, r * n + j); }
      position.push(middle, 0, thick(middle) / 2, middle, 0, -thick(middle) / 2);
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; const last = (rows.length - 1) * n; index.push(rows.length * n, i, j, rows.length * n + 1, last + j, last + i); }
      // 輪郭は時計回り（a が増えて t が正の側）なので、面を外へ向ける
      for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      add(g.translate(...at), hex, finish);
      if (neck) self.turned([neck], at, hex, { axis: 'a', sides: fine ? 12 : 6, finish });
    },
  };
  return self;
}

/* ----- 裏の形 ----- */
/** 刻みの入った箱と、両端のとがった薄い板（KLUSON）。row = [先の側, ナットの側] が隣とネジを共有するか */
function kluson(t, { metal, worm, row = [false, false], pitch = 23.8 }) { // pitch = 隣の糸巻きまでの長さ
  const [wide, tip, tail] = [8.25, 13.8, row[1] ? 13.8 - pitch : -10]; // 板の半幅と、ネジの位置
  const shape = new THREE.Shape();
  const end = (at, s, shared) => { // s = 1 は先の側。端を a の正から負へ描く（ナットの側は逆）
    const y = (d) => at + s * d;
    const [p, q] = [s, -s];
    if (shared) { // 隣の板と合わせて1つの穴になる切り欠き
      shape.lineTo(p * wide, y(-0.2)).lineTo(p * 1.5, y(-0.2)).quadraticCurveTo(0, y(-2.6), q * 1.5, y(-0.2)).lineTo(q * wide, y(-0.2));
      return;
    }
    shape.lineTo(p * wide, y(-3)).quadraticCurveTo(p * 5.2, y(-1.4), p * 5, y(2.4)).lineTo(p * 3.2, y(4)).quadraticCurveTo(0, y(3), q * 3.2, y(4)).lineTo(q * 5, y(2.4)).quadraticCurveTo(q * 5.2, y(-1.4), q * wide, y(-3));
  };
  shape.moveTo(wide, 0);
  end(tip, 1, row[0]);
  end(tail, -1, row[1]);
  shape.lineTo(wide, 0);
  t.plate(shape, 0, 1.9, metal, 0.5, t.fine ? 4 : 2);
  // 箱。上の面は、長い向きに細い溝が並ぶ
  const [side, low, high] = [7, 1.4, 8.7];
  const top = [[-side, low], [-side, high - 1.5], [-side + 0.5, high - 0.4], [-side + 1.5, high]];
  const ribs = t.fine ? 9 : 0;
  for (let i = 0; i < ribs; i++) { const x = -5.2 + i * 1.3; top.push([x - 0.3, high], [x, high - 0.35], [x + 0.3, high]); }
  top.push([side - 1.5, high], [side - 0.5, high - 0.4], [side, high - 1.5], [side, low]);
  const box = new THREE.Shape(top.map(([x, y]) => new THREE.Vector2(x, y)));
  t.add(turnOver(new THREE.ExtrudeGeometry(box, { depth: 18.4, bevelEnabled: false }).applyMatrix4(alongT)).translate(0, 1.9 - 9.2, 0), metal);
  t.turned([[[1.15, 0], [0, 0]]], [0, worm + 0.6, high + 0.05], BLACK, { sides: t.fine ? 10 : 6 }); // 油を差す穴
  t.screw(0, tail, 1.9, 2.3, metal);
  if (!row[0]) t.screw(0, tip, 1.9, 2.3, metal);
}
/** 鏡像の向きで置いた面の、表と裏を入れ替える */
function turnOver(geo) {
  const flat = geo.index ? geo.toNonIndexed() : geo;
  for (const name of ['position', 'normal']) {
    const { array } = flat.attributes[name];
    for (let i = 0; i < array.length; i += 9) for (let k = 0; k < 3; k++) [array[i + k], array[i + 3 + k]] = [array[i + 3 + k], array[i + k]];
  }
  return flat;
}
/** 箱から棒の根元へ細くなる首。stages = [[半径, a]…] */
const neck = (t, worm, high, stages, metal) => t.turned([stages], [0, worm, high], metal, { axis: 'a', sides: t.fine ? 14 : 6 });
/** 丸いふた。r = 半径、z = 高さ */
function cap(t, r, z, metal, dome = 0) {
  const sides = t.fine ? 18 : 8;
  if (t.fine) t.turned([[[r + 0.5, z], [r, z - 0.35]]], [0, 0, 0], darker(metal, 0.45), { sides }); // まわりの細い溝
  t.turned([[[r, z - 0.35], ...(t.fine ? [[r - 0.1, z + 0.3]] : []), [r - 0.7, z + 0.45], ...(dome ? [[r * 0.5, z + 0.45 + dome * 0.75]] : []), [0, z + 0.45 + dome]]], [0, 0, 0], metal, { sides });
}
/** 密閉の鋳物（GOTOH SG381 の形）。丸いふたと角の箱が1つになり、斜め下に耳のネジが付く */
function sealed(t, { metal, worm }) {
  const [r, up] = [8.4, worm + 4.7];
  const shape = new THREE.Shape().moveTo(r, 0).lineTo(r, up).lineTo(-r, up).lineTo(-r, 0).absarc(0, 0, r, PI, PI * 2);
  t.plate(shape, 0, 9.5, metal, 1, t.fine ? 9 : 4);
  const ear = new THREE.Shape().moveTo(-8.2, -1).lineTo(-10.6, -6.6).absarc(-7.8, -7.8, 3, PI * 0.88, PI * 1.7).lineTo(-1, -8).lineTo(-1, -1);
  t.plate(ear, 0, 2.2, metal, 0.4, t.fine ? 5 : 3);
  t.screw(-7.8, -7.8, 2.2, 2.1, metal);
  cap(t, 7, 9.5, metal);
  t.turned([[[2.9, 0], [0, 0]]], [-r - 0.05, worm, 5], BLACK, { axis: 'a', sides: t.fine ? 12 : 6 }); // 棒の端の黒いふた
  neck(t, worm, 5, [[4.6, r - 1], [4.3, r + 1.4], [3.5, 17], [3.2, 17.4], [3.2, 18]], metal);
}
/** 横に寝た筒と、丸い太鼓が並ぶ密閉型（GROVER 102）。耳は軸の真下 */
function grover(t, { metal, worm }) {
  const ear = new THREE.Shape().moveTo(7.6, -2.5).lineTo(2.7, -11.6).absarc(0, -10.5, 2.9, -PI * 0.12, -PI * 0.88, true).lineTo(-7.6, -2.5);
  t.plate(ear, 0, 2, metal, 0.4, t.fine ? 5 : 3);
  t.screw(0, -10.5, 2, 2.1, metal);
  const sides = t.fine ? 18 : 10;
  t.turned([[[8.2, 0], [8.2, 8.2]], [[8.2, 8.2], [8, 9.3], [7.4, 9.8]]], [0, 0, 0], metal, { sides });
  cap(t, 6.9, 9.8, metal, 0.9);
  // 筒。下は板の面まで角の箱でつなぐ
  t.turned([[[0, -8.9], [3.4, -8.6], [4.6, -8]], [[4.6, -8], [4.9, -7.6], [4.9, 7.6], [4.4, 8.2]]], [0, worm, 5.4], metal, { axis: 'a', sides: t.fine ? 16 : 8 });
  t.box(15.4, 9.2, 5.4, [0, worm, 2.7], metal);
  neck(t, worm, 5.4, [[3.7, 8], [3.7, 13.4], [4.3, 13.8], [4.3, 14.6], [3.6, 15], [4.3, 15.4], [4.3, 16.2], [3.4, 16.6], [3.4, 17.6]], metal);
}
/** 歯車。teeth = 歯の数 */
function gear(t, r, low, high, teeth, hex, tip = [[0, 0.84], [0.22, 1], [0.5, 1], [0.72, 0.84]]) { // tip = 歯1つの [進み, 半径の割合]
  const n = t.fine ? teeth : Math.ceil(teeth / 2);
  const line = Array.from({ length: n }, (_, i) => tip.map(([step, k]) => { const a = (i + step) / n * PI * 2; return new THREE.Vector2(Math.cos(a) * r * k, Math.sin(a) * r * k); })).flat();
  t.plate(new THREE.Shape(line), low, high, hex);
}
/** ねじ山の並ぶ棒。from から to まで */
function wormGear(t, r, from, to, worm, high, hex) {
  const turns = Math.round((to - from) / 2.4);
  const step = (to - from) / turns;
  const line = Array.from({ length: turns }, (_, i) => [[r * 0.7, from + i * step], [r, from + (i + 0.35) * step], [r, from + (i + 0.6) * step]]).flat();
  t.turned([[...line, [r * 0.7, to]]], [0, worm, high], hex, { axis: 'a', sides: t.fine ? 12 : 6 });
}
/** 歯車の見える小さい枠（PRS フェーズ III） */
function openFrame(t, { metal, worm }) {
  const base = new THREE.Shape().moveTo(6.8, worm + 4).lineTo(-6.8, worm + 4).lineTo(-6.8, -2).quadraticCurveTo(-5.6, -7.4, 0, -7.6).quadraticCurveTo(5.6, -7.4, 6.8, -2);
  t.plate(base, 0, 1.6, metal, 0.3);
  t.turned([[[6.2, 1.6], [6.2, 2.6], [0, 2.6]]], [0, 0, 0], darker(metal, 0.3), { sides: t.fine ? 20 : 8 });
  gear(t, 5.9, 2.6, 5.2, 14, BRASS, [[0, 0.84], [0.5, 1]]);
  t.screw(0, 0, 5.2, 3.2, BLACK, true);
  t.plate(new THREE.Shape().moveTo(7.2, worm - 3.4).lineTo(7.2, worm + 4).lineTo(-7.2, worm + 4).lineTo(-7.2, worm - 3.4), 0, 9, metal, 0.8);
  t.turned([[[2.8, 0], [0, 0]]], [-7.25, worm, 4.8], BLACK, { axis: 'a', sides: t.fine ? 12 : 6 });
  // 耳のネジ。棒と反対の側の下に付く
  const ear = new THREE.Shape().moveTo(-6, 0).lineTo(-9.4, -5.6).absarc(-7, -7.2, 2.8, PI * 0.8, PI * 1.72).lineTo(-1, -6);
  t.plate(ear, 0, 1.8, metal, 0.3, t.fine ? 5 : 3);
  t.screw(-7, -7.2, 1.8, 2, metal);
  neck(t, worm, 4.8, [[4.2, 6.6], [3.9, 9], [3.1, 15], [3.1, 16.8]], metal);
}
/**
 * 大きな板に、むき出しの歯車が載るベースの糸巻き（フェンダーの古い形）。edge = ヘッドの縁まで
 * plate = 両端がすぼむ小さい板の寸法 { half 半分の幅, top と low 上下の端, ends [上, 下] の端の半分の幅, shoulders すぼみ始める高さ [上, 下], screws 片側のネジ [[a, t]…], screw ネジの頭の半径, gear 歯車・cap その上の円板・hub 中心のネジ・tube 棒を受ける筒・worm ねじ山・rod つまみの棒の半径 }
 */
function bassOpen(t, { metal, worm, edge, plate: small }) {
  const plate = new THREE.Shape();
  const [half, top, low] = small ? [small.half, small.top, small.low] : [23, worm + 18.4, -13.6];
  const reach = Math.min(half, edge - 1.6); // 縁からはみ出さない
  let screws;
  if (small) {
    const side = [[small.ends[1], low], [half, small.shoulders[1]], [half, small.shoulders[0]], [small.ends[0], top]];
    [...side, ...side.map(([a, y]) => [-a, y]).reverse()].forEach(([a, y], i) => plate[i ? 'lineTo' : 'moveTo'](a, y));
    screws = small.screws.flatMap(([a, y]) => [[a, y], [-a, y]]);
  } else {
    const inner = -half;
    const taper = 4.6;
    plate.moveTo(reach, 6).lineTo(reach, top - 2.6).quadraticCurveTo(reach, top, reach - 2.6, top).lineTo(inner + 2.6, top).quadraticCurveTo(inner, top, inner, top - 2.6)
      .lineTo(inner, 6).lineTo(inner + taper, low + 2).quadraticCurveTo(inner + taper + 0.4, low, inner + taper + 2.6, low).lineTo(reach - taper - 2.6, low).quadraticCurveTo(reach - taper - 0.4, low, reach - taper, low + 2);
    screws = [[reach - 6, top - 5.4], [inner + 6, top - 5.4], [reach - taper - 5.4, low + 4.4], [inner + taper + 5.4, low + 4.4]];
  }
  const { screw, gear: round, cap: disc, hub, tube, worm: thread } = { screw: 2.7, gear: 11.6, cap: 7.6, hub: 6.2, tube: 4.7, worm: 4.3, ...small };
  t.plate(plate, 0, 1.6, metal, 0.3);
  for (const [a, y] of screws) t.screw(a, y, 1.6, screw, metal);
  gear(t, round, 2.4, 7, 20, darker(metal, 0.2));
  t.turned([[[disc, 7], [disc - 0.2, 7.6], [disc - 1.2, 7.7]]], [0, 0, 0], metal, { sides: t.fine ? 20 : 8 });
  t.screw(0, 0, 7.7, hub, metal);
  const high = 6.2;
  for (const [from, to] of [[-15.6, -8.4], [8.4, 15.6]]) { // 棒を受ける2つの筒。下は板まで
    t.turned([[[3.4, from], [tube, from]], [[tube, from], [tube, to]], [[tube, to], [3.4, to]]], [0, worm, high], metal, { axis: 'a', sides: t.fine ? 16 : 8 });
    t.box(to - from, 8, high - 1, [(from + to) / 2, worm, (high + 1) / 2], darker(metal, 0.12));
  }
  wormGear(t, thread, -8.4, 8.4, worm, high, metal);
}
/**
 * 軽い板に、ねじ山をまたぐ覆いが付くベースの糸巻き（フェンダーの American Professional II の5弦）。板は両端がゆるく張り出し、歯車の側がすぼむ。木に留めるネジは裏に見えない
 * 平面の寸法は、2機種の裏の写真の軸の間隔から。高さは斜めの写真の割合で、覆いの下の歯の形は推測
 */
function bassHood(t, { metal, worm }) {
  const plate = new THREE.Shape().moveTo(10.5, -11.5).quadraticCurveTo(14.4, -4.6, 14.7, 4.3).lineTo(14.5, 15.2).quadraticCurveTo(14.5, 20, 13.8, 23.7).quadraticCurveTo(0, 27.7, -13.8, 23.7).quadraticCurveTo(-14.5, 20, -14.5, 15.2).lineTo(-14.7, 4.3).quadraticCurveTo(-14.4, -4.6, -10.5, -11.5).quadraticCurveTo(0, -15.9, 10.5, -11.5);
  t.plate(plate, 0, 1.6, metal, 0.4);
  gear(t, 12, 3, 9.2, 24, darker(metal, 0.2));
  t.turned([[[9.6, 9.2], [9.5, 9.8], [9.2, 9.9], [0, 9.9]]], [0, 0, 0], metal, { sides: t.fine ? 24 : 8 });
  t.screw(0, 0, 9.9, 4.2, metal);
  // 覆い。ねじ山の先の側は開いていて、両脇の壁だけが板の端まで低くなりながら続く
  const [roof, open, foot] = [12, 16.4, 5];
  t.plate(new THREE.Shape().moveTo(14.3, 9.4).lineTo(14.2, open).lineTo(-14.2, open).lineTo(-14.3, 9.4).quadraticCurveTo(0, 4.4, 14.3, 9.4), 0, roof, metal, 0.6);
  for (const s of [1, -1]) {
    const wall = new THREE.Shape([[14.2, open - 0.7], [13.5, 23.6], [10.6, 24.3], [7, open - 0.7]].map(([a, y]) => new THREE.Vector2(a * s, y)));
    const geo = new THREE.ExtrudeGeometry(wall, { depth: 1, bevelEnabled: false });
    const at = geo.attributes.position;
    for (let i = 0; i < at.count; i++) if (at.getZ(i) > 0.5) at.setZ(i, roof - 0.05 - (roof - foot) * Math.max(0, (at.getY(i) - open + 0.7) / (24.3 - open + 0.7)) ** 1.3);
    geo.computeVertexNormals();
    t.add(geo, metal);
  }
  wormGear(t, 3.7, -7.2, 7.2, worm, 6.2, metal);
  neck(t, worm, 6.2, [[4, 13.6], [3.9, 15], [3.1, 16.8]], metal);
  t.turned([[[0, -15.6], [1.6, -15.3], [1.6, -14]]], [0, worm, 6.2], metal, { axis: 'a', sides: t.fine ? 12 : 6 }); // 棒の端を留めるネジ
}
/** 密閉のベース用（GOTOH GB350 の形）。耳は斜め下 */
function bassSealed(t, { metal, worm }) {
  const [r, up] = [10.4, worm + 6.2];
  const shape = new THREE.Shape().moveTo(r, 0).lineTo(r, up).lineTo(-r, up).lineTo(-r, 0).absarc(0, 0, r, PI, PI * 2);
  t.plate(shape, 0, 10.5, metal, 1.2, t.fine ? 9 : 4);
  const ear = new THREE.Shape().moveTo(8.6, -3).lineTo(3.2, -13.4).absarc(0, -12.6, 3.3, -PI * 0.1, -PI * 0.9, true).lineTo(-8.6, -3);
  t.plate(ear, 0, 2.6, metal, 0.4, t.fine ? 5 : 3);
  t.screw(0, -12.8, 2.6, 2.4, metal);
  cap(t, 8.4, 10.5, metal);
  neck(t, worm, 5.6, [[5.6, r - 1], [5.4, r + 1.4], [4.4, 20.4], [4.4, 21.4]], metal);
}

/** まわりに縦の溝が並ぶ円板。面は low から high まで */
function coin(t, r, low, high, count, hex, at = [0, 0]) {
  const n = t.fine ? count * 2 : 12;
  const line = Array.from({ length: n }, (_, i) => { const a = i / n * PI * 2; const d = t.fine && i % 2 ? r - 0.5 : r; return new THREE.Vector2(at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d); });
  t.plate(new THREE.Shape(line), low, high, hex);
}
/** 裏から締めるロック式（シャーラー M6）。箱は密閉型と同じで、丸いつまみが載る。箱は図面の寸法、つまみの高さは写真の比率 */
function lockBack(t, { metal, worm }) {
  const r = 7.8;
  const shape = new THREE.Shape().moveTo(r, -1).lineTo(r, 11.9).lineTo(-r, 11.9).lineTo(-r, -1).absarc(0, -0.2, r, PI, PI * 2);
  t.plate(shape, 0, 9.4, metal, 0.9, t.fine ? 8 : 4);
  const ear = new THREE.Shape().moveTo(-7.7, 0).lineTo(-10.6, -7).absarc(-7.8, -7.8, 2.9, PI * 0.9, PI * 1.66).lineTo(0, -7.6).lineTo(0, 0);
  t.plate(ear, 0, 2, metal, 0.4, t.fine ? 5 : 3);
  t.screw(-7.8, -7.8, 2, 2, metal);
  const sides = t.fine ? 22 : 10;
  t.turned([[[6.4, 9.2], [6.4, 10]]], [0, 0, 0], BLACK, { sides });
  coin(t, 7.2, 9.9, 13, 30, metal);
  t.turned([[[7.1, 13], [6.9, 13.3], [6.9, 14.6], [6.6, 15.6], [5.9, 16.3], [4.8, 16.75], [3.2, 17.05], [1.6, 17.18], [0, 17.2]]], [0, 0, 0], metal, { sides });
  neck(t, worm, 5, [[4.4, r - 1], [4.1, r + 1.4], [3.4, 17], [3.1, 17.4], [3.1, 18]], metal);
}
/** 歯車の見えるロック式（ヒップショットのグリップロック）。真ちゅうの歯車の上に、大きい丸いつまみが載る */
function openLock(t, { metal, worm }) {
  const base = new THREE.Shape().moveTo(7.4, worm).lineTo(-7.4, worm).lineTo(-7.4, 0).lineTo(-10.4, -7.4).absarc(-8, -8.2, 2.5, PI * 0.9, PI * 1.62).lineTo(4, -7.2).quadraticCurveTo(7.4, -4.6, 7.4, 0);
  t.plate(base, 0, 1.8, metal, 0.4, t.fine ? 5 : 3);
  t.screw(-8, -8.2, 1.8, 1.9, metal);
  gear(t, 6.8, 2.2, 7.6, 15, BRASS, [[0, 0.8], [0.3, 1], [0.6, 1], [0.85, 0.8]]);
  t.plate(new THREE.Shape().moveTo(7.6, worm - 3.4).lineTo(7.6, worm + 4.4).lineTo(-7.6, worm + 4.4).lineTo(-7.6, worm - 3.4), 0, 9.8, metal, 0.9);
  t.turned([[[3, 0], [0, 0]]], [-7.65, worm, 5.2], BLACK, { axis: 'a', sides: t.fine ? 14 : 6 });
  const sides = t.fine ? 24 : 10;
  t.turned([[[3.4, 7.6], [3.4, 8.4]]], [0, 0, 0], BLACK, { sides });
  coin(t, 7.9, 8.3, 11.4, 36, metal);
  t.turned([[[7.4, 11.4], [7.2, 11.9], [6.6, 12.1]], [[6.6, 12.1], [6.2, 11.8], [0, 11.8]]], [0, 0, 0], metal, { sides });
  t.turned([[[1.3, 11.9], [0, 11.9]]], [0, 0, 0], BLACK, { sides: 6 });
  neck(t, worm, 5.4, [[4.3, 7], [4, 10], [3.4, 17.6]], metal);
  t.turned([[[3.5, 17.6], [3.5, 18.6], [2.6, 18.8]]], [0, worm, 5.4], '#e9e9e6', { axis: 'a', sides: t.fine ? 14 : 6, finish: 'plastic' }); // 白い座金
}
/** 3つ（片側6つ）で1枚の板に載る、むき出しの糸巻き（ウェーバリー）。row = [先の側, ナットの側] に隣があるか、pitch = 隣までの長さ [先, ナット] */
function stripBack(t, { metal, worm, row = [false, false], pitch = [0, 0] }) {
  const half = 9.4;
  const side = (i) => (row[i] ? pitch[i] / 2 : i ? 13.5 : 14.5);
  const [top, low] = [side(0), -side(1)];
  const shape = new THREE.Shape().moveTo(half, low);
  shape.lineTo(half, top);
  if (!row[0]) shape.quadraticCurveTo(half - 3.4, top + 0.4, half - 4, top + 3).absarc(0, top + 3.2, 5, 0, PI).quadraticCurveTo(-half + 3.4, top + 0.4, -half, top);
  else shape.lineTo(-half, top);
  shape.lineTo(-half, low);
  if (!row[1]) shape.quadraticCurveTo(-half + 3.4, low - 0.4, -half + 4, low - 3).absarc(0, low - 3.2, 5, PI, PI * 2).quadraticCurveTo(half - 3.4, low - 0.4, half, low);
  t.plate(shape, 0, 1.1, metal, 0, t.fine ? 6 : 3);
  t.screw(0, row[0] ? top : top + 4.2, 1.1, 1.9, metal);
  if (!row[1]) t.screw(0, low - 4.2, 1.1, 1.9, metal);
  gear(t, 5.6, 1.9, 4.6, 13, BRASS, [[0, 0.8], [0.3, 1], [0.6, 1], [0.85, 0.8]]);
  t.turned([[[3.3, 4.6], [3.1, 5.6], [2.4, 6], [0, 6.1]]], [0, 0, 0], darker(metal, 0.12), { sides: t.fine ? 14 : 6 });
  t.box(0.8, 5.4, 0.1, [0, 0, 6.12], BLACK); // マイナスの溝
  for (const a of [-7.6, 7.6]) { // 棒を受ける、板から起こした耳
    t.turned([[[0, a - 0.7], [4.2, a - 0.7]], [[4.2, a - 0.7], [4.2, a + 0.7]], [[4.2, a + 0.7], [0, a + 0.7]]], [0, worm, 5], metal, { axis: 'a', sides: t.fine ? 14 : 6 });
    t.box(1.4, 7, 4.4, [a, worm, 2.8], metal);
  }
  wormGear(t, 3.4, -6.9, 6.9, worm, 5, BRASS);
}
/** 歯車の無い糸巻き（スタインバーガー）。軸の真裏のつまみを回す */
function gearless(t, { metal }) {
  const sides = t.fine ? 24 : 10;
  t.turned([[[6.5, 0], [6.5, 4.2]], [[6.5, 4.2], [5.6, 4.6]]], [0, 0, 0], metal, { sides });
  t.turned([[[6.2, 4.2], [6.7, 4.8], [6.2, 5.4]]], [0, 0, 0], BLACK, { sides });
  coin(t, 7.3, 5.3, 14.6, 30, metal);
  t.turned([[[7.1, 14.6], [6.8, 15.4], [6, 16.3], [4.8, 17], [3.2, 17.45], [1.4, 17.6]], [[1.4, 17.6], [1.4, 16.4]]], [0, 0, 0], metal, { sides });
  t.turned([[[1.5, 17], [0, 17]]], [0, 0, 0], BLACK, { sides: 10 });
}
/** 軽いベース用（ヒップショットのウルトラライト）。棒を覆う丸い箱と、縁だけ見える歯車。耳は軸の真下。寸法は写真の比率 */
function bassLight(t, { metal, worm }) {
  const ear = new THREE.Shape().moveTo(10.6, 4).lineTo(9.6, -5).lineTo(3, -14.8).absarc(0, -13.6, 3.2, -PI * 0.12, -PI * 0.88, true).lineTo(-9.6, -5).lineTo(-10.6, 4);
  t.plate(ear, 0, 2.2, metal, 0.4, t.fine ? 5 : 3);
  t.screw(0, -13.6, 2.2, 2.2, metal);
  gear(t, 9.6, 2.8, 7.6, 20, darker(metal, 0.12));
  t.turned([[[6.4, 7.6], [6.2, 8.3], [5.4, 8.4]]], [0, 0, 0], metal, { sides: t.fine ? 20 : 8 });
  t.screw(0, 0, 8.4, 5.2, metal);
  // 歯車に沿って丸くえぐれた箱
  const arc = 0.52;
  const low = Math.sin(arc) * 10.2;
  const hood = new THREE.Shape().moveTo(11, low).lineTo(11, worm + 2).quadraticCurveTo(11, worm + 6.6, 6, worm + 6.6).lineTo(-6, worm + 6.6).quadraticCurveTo(-11, worm + 6.6, -11, worm + 2).lineTo(-11, low).lineTo(-Math.cos(arc) * 10.2, low).absarc(0, 0, 10.2, PI - arc, arc, true);
  t.plate(hood, 0, 12.2, metal, 1.8, t.fine ? 8 : 4);
  t.turned([[[3.6, 0], [0, 0]]], [-11.05, worm, 6.4], BLACK, { axis: 'a', sides: t.fine ? 14 : 6 });
  neck(t, worm, 6.4, [[4.8, 10], [4.5, 12.4], [3.7, 15], [3.7, 16]], metal);
}
/** 軽い、歯車むき出しのベース用（GOTOH GB528）。板は下が狭い台形。寸法は図面 */
function bassReso(t, { metal, worm }) {
  const plate = new THREE.Shape().moveTo(16.4, worm - 4).lineTo(16.4, 20).lineTo(-16.4, 20).lineTo(-16.4, worm - 4).lineTo(-13, -14.6).quadraticCurveTo(-12.6, -16.7, -10.4, -16.7).lineTo(10.4, -16.7).quadraticCurveTo(12.6, -16.7, 13, -14.6);
  t.plate(plate, 0, 1.8, metal, 0.4);
  for (const a of [-8.5, 8.5]) t.screw(a, -12.6, 1.8, 2.1, metal);
  gear(t, 11.4, 2.6, 7.4, 24, metal);
  t.turned([[[7.8, 7.4], [7.6, 8], [4.6, 9.2]]], [0, 0, 0], metal, { sides: t.fine ? 22 : 8 });
  t.screw(0, 0, 9, 4.8, metal);
  const sides = t.fine ? 18 : 8;
  for (const [from, to] of [[-16.4, -8.6], [8.6, 16.4]]) { // 棒を受ける太い筒
    t.turned([[[0, from], [4.9, from], [5.5, from + 0.6]], [[5.5, from + 0.6], [5.5, to]], [[5.5, to], [3, to]]], [0, worm, 6.4], metal, { axis: 'a', sides });
    t.box(to - from, 10.4, 5.6, [(from + to) / 2, worm + 0.4, 3.4], metal);
  }
  t.box(17.4, 3.2, 9.6, [0, 18.3, 5], metal); // 筒をつなぐ背
  t.turned([[[3.6, 0], [0, 0]]], [-16.45, worm, 6.4], BLACK, { axis: 'a', sides: 6 });
  wormGear(t, 4.4, -8.6, 8.6, worm, 6.4, metal);
}

/* ----- 表の軸と座金 -----
 * base = ヘッドの表の面、string = 弦を巻く高さ */
function front(t, { post, collar, metal, string, gauge, coilHex, turns = gauge > 1 ? 2 : 3 }) {
  const at = [0, 0, 0];
  const big = post.startsWith('bass');
  const n = !t.fine ? 8 : big ? 16 : 12;
  const COLLARS = {
    press: [[[5.5, -0.4], [5.5, 0.7], [4.7, 1.7], [3.7, 1.8]], [[3.7, 1.8], [3.4, 0.9]]],
    cup: [[[7.4, -0.4], [7.4, 0.5], [6.6, 1]], [[6.6, 1], [5.4, 1.2], [5, 2.6], [4.2, 3], [3.4, 3]]],
    hex: [[[7, -0.4], [7, 0.9], [6.6, 1.2], [4, 1.2]]],
    ring: [[[7, -0.4], [7, 2.4], [6.6, 2.8]], [[6.6, 2.8], [4.6, 2.8], [3.6, 1.6]]],
    bassPress: [[[11, -0.4], [11, 1.2], [10.2, 2.2], [7.6, 2.2]], [[7.6, 2.2], [7.2, 1]]],
    bassHex: [[[10, -0.4], [10, 1.2], [9.6, 1.6], [6, 1.6]]],
  };
  t.turned(COLLARS[collar], at, metal, { sides: t.fine ? (big ? 20 : 16) : 8 });
  if (collar === 'hex' || collar === 'bassHex') { // 六角のナット
    const [r, from, to] = collar === 'hex' ? [5.8, 1.2, 3.2] : [8.7, 1.6, 4];
    t.plate(new THREE.Shape(Array.from({ length: 6 }, (_, i) => new THREE.Vector2(Math.cos(i * PI / 3) * r, Math.sin(i * PI / 3) * r))), from, to, metal, 0.4);
  }
  // 弦を巻く所がくびれた軸
  const top = string + (post === 'bass' ? 7 : post === 'bassSmall' ? 6 : 4);
  const [r, waist] = { waist: [3.1, 2.4], split: [3.18, 2.5], lock: [2.9, 2.6], tee: [3, 3], bass: [7, 6.2], bassSmall: [5.5, 4.6] }[post];
  const slot = { split: 1.1, bass: 4, bassSmall: 3 }[post]; // すり割りの幅
  const floor = slot ? string + 0.8 : top; // 溝の底
  t.turned([[[r, 0.5], [r, string - 2], [waist, string - 0.8], [waist, slot ? floor : string + 1], ...(slot ? [] : [[r, top - 1.2], [r, top - 0.4], [r - 0.5, top], [0, top]])]], at, post === 'lock' ? BRASS : metal, { sides: n });
  if (slot) {
    const half = Math.asin(slot / 2 / r); // 溝で欠ける角度
    const wall = Math.sqrt(waist ** 2 - (slot / 2) ** 2);
    t.turned([[[waist, floor], [0, floor]]], at, darker(metal, 0.45), { sides: n });
    for (const s of [0, 1]) {
      const opts = { sides: n / 2, from: s * PI + half, arc: PI - half * 2 };
      t.turned([[[waist, floor], [r, top - 1.6], [r, top - 0.4], [r - 0.4, top]]], at, metal, opts);
      // 上の面と、溝の壁
      const side = s ? -1 : 1;
      const lid = new THREE.Shape();
      for (let i = 0; i <= n / 2; i++) { const a = opts.from + opts.arc * i / (n / 2); lid[i ? 'lineTo' : 'moveTo'](Math.sin(a) * (r - 0.4), -Math.cos(a) * (r - 0.4)); }
      t.add(new THREE.ShapeGeometry(lid).translate(0, 0, top), metal);
      t.add(new THREE.PlaneGeometry(wall * 2, top - floor).rotateX(PI / 2).rotateZ(PI / 2).translate(side * slot / 2, 0, (top + floor) / 2), darker(metal, 0.3));
    }
  }
  if (post === 'lock') { // 弦を締める黒いつまみ
    const teeth = t.fine ? 10 : 6;
    t.plate(new THREE.Shape(Array.from({ length: teeth * 2 }, (_, i) => { const a = i / teeth * PI; const k = i % 2 ? 3.2 : 3.6; return new THREE.Vector2(Math.cos(a) * k, Math.sin(a) * k); })), top, top + 3.4, BLACK);
    t.box(6.2, 0.9, 0.3, [0, 0, top + 3.42], '#3a3a40');
  }
  if (post === 'tee') { // 弦を締める、丸い背のつまみ
    const bar = new THREE.Shape().moveTo(-7.4, 0).lineTo(7.4, 0).lineTo(7.4, 3.4).quadraticCurveTo(4.2, 6.2, 0, 6.2).quadraticCurveTo(-4.2, 6.2, -7.4, 3.4);
    t.add(turnOver(new THREE.ExtrudeGeometry(bar, { depth: 5, bevelEnabled: false, curveSegments: t.fine ? 6 : 3 }).applyMatrix4(alongT)).translate(0, -2.5, top), metal);
  }
  if (!t.fine) return;
  // 巻いた弦。引いた絵では見えないので描かない
  const wide = Math.max(0.35, gauge);
  const coil = [];
  for (let i = 0; i < turns; i++) { const z = string + (i - (turns - 1) / 2) * wide * 1.05; coil.push([waist + wide * 0.3, z - wide / 2], [waist + wide, z]); }
  t.turned([[...coil, [waist + wide * 0.3, string + turns * wide * 0.525]]], at, coilHex, { sides: 12, finish: 'metal' });
}

/**
 * ヘッドの糸巻きを全部描く。
 *   type    { fit（ヘッドの間隔に合わせて縮める。選んで付けた形）, kind, button, color（つまみの色。無ければ金具の色）, base, post, nutSide（棒が軸よりナットの側を通る）, row（隣とネジを共有して1列に並ぶ）, size（大きさの割合。縦を縮めたヘッドで重ならないように）, plate（板が小さい形の寸法。bassOpen を参照）, leans（tilt と角度が違う軸だけの傾き { 軸の番号: 度 }） }
 *   pegs    軸の位置 [[x, y]…]（楽器の座標）
 *   outline ヘッドの輪郭 [[x, y]…]
 *   k       1mm の大きさ、back = 裏の面の高さ、face(y) = 表の面の高さ、string = 弦を留める高さ、gauges(i) = 弦の太さ(mm)
 */
export function drawTuners(b, type, { pegs, outline, oneSide, sides, k: unit, back, face, string, gauge = 0.6, metal, detail, coil }) {
  const kind = KINDS[type.kind];
  const k = unit * (type.fit ? Math.min(type.size || 1, tunerRoom(type.kind, { pegs: pegs.map((p) => p.map((v) => v / unit)), oneSide, sides })) : type.size || 1);
  const [first, last] = [pegs[0], pegs.at(-1)];
  const line = Math.hypot(last[0] - first[0], last[1] - first[1]);
  const rowOf = (x) => (oneSide ? pegs : type.row ? pegs.filter((p) => p[0] * x > 0) : []).map((p) => p[1]); // 同じ側に並ぶ糸巻き
  pegs.forEach(([x, y], i) => {
    // つまみの向き。1列に並ぶ形は列に垂直で左、左右に分かれる形は横
    const lean = (type.leans?.[i] ?? type.tilt ?? 0) * PI / 180;
    let dir = [((sides ? sides[i] : x) < 0 ? -1 : 1) * Math.cos(lean), Math.sin(lean)];
    if (oneSide) dir = [(last[1] - first[1]) / line, (first[0] - last[0]) / line];
    if (oneSide && dir[0] > 0) dir = dir.map((v) => -v);
    let mates = [];
    if (kind.strip) { // 板は、同じ側の糸巻きの並びに沿わせる
      mates = (oneSide ? pegs : pegs.filter((p) => p[0] * x > 0)).slice().sort((p, q) => p[1] - q[1]);
      const [a, z] = [mates[0], mates.at(-1)];
      const far = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
      if (mates.length > 1) dir = [(z[1] - a[1]) / far, (a[0] - z[0]) / far].map((v) => v * (oneSide || x < 0 ? -1 : 1));
    }
    let tip = [-dir[1], dir[0]]; // ヘッドの先の向き
    if (tip[1] < 0) tip = tip.map((v) => -v);
    const flip = type.nutSide ? -1 : 1; // 棒が軸よりナットの側を通る形は、箱ごと裏返す
    tip = tip.map((v) => v * flip);
    const at = (a, t) => [x + (dir[0] * a + tip[0] * t) * k, y + (dir[1] * a + tip[1] * t) * k];
    const edge = edgeAt(outline, [x, y], dir) / k;
    const matrix = new THREE.Matrix4().makeBasis(V(dir[0] * k, dir[1] * k, 0), V(tip[0] * k, tip[1] * k, 0), V(0, 0, -k)).setPosition(x, y, back);
    const t = tools(b, matrix, detail);
    const worm = kind.offset;
    const button = BUTTONS[type.kind === 'prs' && type.button === 'wing' ? 'phase3' : type.button];
    const wormEdge = edgeAt(outline, at(0, worm), dir) / k;
    const base = Math.max(type.base ?? kind.base ?? 0, wormEdge + 3); // つまみはヘッドの縁に触れない
    // 隣と共有するネジ。いちばん先とナットの側だけ、とがった端になる
    const row = rowOf(x);
    const shared = type.row && row.length ? [y < Math.max(...row) - 1e-6, y > Math.min(...row) + 1e-6] : undefined;
    if (kind.strip) {
      const n = mates.findIndex((p) => p[0] === x && p[1] === y);
      const to = (q) => (q ? Math.hypot(q[0] - x, q[1] - y) / k : 0);
      const both = [mates[n + 1], mates[n - 1]];
      if (flip < 0) both.reverse();
      kind.body(t, { metal, worm, row: both.map(Boolean), pitch: both.map(to) });
    } else kind.body(t, { metal, worm, edge: Math.min(edge, wormEdge), plate: type.kind === 'bassOpen' ? type.plate : undefined, row: shared, ...(!oneSide && row.length > 1 && { pitch: Math.abs(row[1] - row[0]) / k }) });
    const from = button?.stem ? 15 : 6;
    const rod = type.plate?.rod || kind.rod;
    if (kind.button !== false) t.turned([[[rod, from], [rod, base + (button.stem ? 10 : 0.6)], ...(button.stem ? [[rod * 0.6, base + 12.4], [0, base + 13]] : [])]], [0, worm, kind.high], metal, { axis: 'a', sides: t.fine ? 10 : 6 });
    if (kind.button !== false) t.button(button, [base, worm, kind.high], type.color || metal, type.finish || (type.color ? 'plastic' : 'metal'));
    const z = face(y);
    front(tools(b, new THREE.Matrix4().makeBasis(V(k, 0, 0), V(0, k, 0), V(0, 0, k)).setPosition(x, y, z), detail), { post: type.post || kind.post, collar: kind.collar, metal, string: (string - z) / k, gauge, turns: kind.turns, coilHex: coil(x, y) });
  });
}
/** 点から dir の向きへ進んで、輪郭に当たるまでの距離 */
function edgeAt(poly, [x, y], [dx, dy]) {
  let best = Infinity;
  poly.forEach(([ax, ay], i) => {
    const [bx, by] = poly[(i + 1) % poly.length];
    const [rx, ry] = [bx - ax, by - ay];
    const den = dx * ry - dy * rx;
    if (Math.abs(den) < 1e-12) return;
    const s = ((ax - x) * ry - (ay - y) * rx) / den;
    const u = ((ax - x) * dy - (ay - y) * dx) / den;
    if (u >= 0 && u <= 1 && s > 0) best = Math.min(best, s);
  });
  return best;
}

/* ----- プリセットの切り替えと、縦に回すつまみ（ジャズマスター・ジャガー） -----
 * at = 溝の中心で、載る面の上の点。size = 溝の [横, 縦]（mm）、k = 1mm の大きさ、rim = 溝の切り口の色 */
const flatTools = (b, [x, y, z], k, detail) => tools(b, new THREE.Matrix4().makeBasis(V(k, 0, 0), V(0, k, 0), V(0, 0, k)).setPosition(x, y, z), detail);
function slot(t, [w, h], rim) {
  t.add(new THREE.PlaneGeometry(w + 0.7, h + 0.7).translate(0, 0, 0.12), rim, 'plastic');
  t.add(new THREE.PlaneGeometry(w, h).translate(0, 0, 0.3), '#0d0d0f', 'plastic');
}
/** 横へ滑らせる切り替え。上に細かい刻みのある黒い角のつまみが、溝の片側に寄る。side = 1 は右、-1 は左 */
export function slideSwitch(b, at, { size, side = 1, k, rim, detail }) {
  const t = flatTools(b, at, k, detail);
  slot(t, size, rim);
  const from = b.size?.();
  const [long, wide, high] = [6.6, Math.min(5.8, size[1] - 0.6), 5];
  const ribs = t.fine ? 7 : 0;
  const pitch = long / (ribs || 1);
  const top = Array.from({ length: ribs }, (_, i) => [[(i + 0.12) * pitch, high - 0.55], [(i + 0.3) * pitch, high], [(i + 0.7) * pitch, high], [(i + 0.88) * pitch, high - 0.55]]).flat();
  const line = [[0, 0], ...(ribs ? top : [[0, high], [long, high]]), [long, 0]];
  const shape = new THREE.Shape(line.map(([x, y]) => new THREE.Vector2(x, y)).reverse());
  // 押し出しの向きを y に起こす
  t.add(new THREE.ExtrudeGeometry(shape, { depth: wide, bevelEnabled: false }).rotateX(PI / 2).translate(side * (size[0] - long) / 2 - side * 0.3 - long / 2, wide / 2, 0.2), '#1d1d21', 'matte');
  return { from, side, travel: size[0] - long - 0.6 }; // travel = 端から端まで（mm）
}
/**
 * 弦と同じ向きへ滑らせる切り替え（ムスタング）。ピックガードの穴（SLIDE_HOLE）の底に、つまみと一体の土台が見える。つまみは刻みのある上の面が丸く盛り上がる。
 * deep = 板の面から穴の底まで（mm）。負は、穴をあけずに板の上へ描く。初めは両方とも駒の側（side = -1）。土台の両端は、滑らせると板の下へ隠れる
 */
export const SLIDE_HOLE = [7, 21, 0.5]; // 横・縦・角の丸み（mm）
export function mustangSlide(b, [x, y, z], { k, deep, detail }) {
  const t = tools(b, new THREE.Matrix4().makeBasis(V(0, k, 0), V(-k, 0, 0), V(0, 0, k)).setPosition(x, y, z), detail); // a = ネックの向き
  const [wide, tall] = SLIDE_HOLE;
  t.add(new THREE.PlaneGeometry(tall, wide).translate(0, 0, -deep), '#0b0b0d', 'matte');
  const from = b.size?.();
  const [long, high, ribs] = [7.2, 4.4, t.fine ? 7 : 0];
  const travel = tall - long - 0.4, mid = -travel / 2;
  if (deep > 1) t.add(new THREE.BoxGeometry(long + 9.2, wide - 0.3, deep - 0.9).translate(mid, 0, -(deep + 0.9) / 2 + 0.05), '#26262a', 'plastic'); // 土台
  const rise = (a) => high + 0.9 * (1 - (2 * a / long) ** 2); // 横から見た、丸い背
  const pitch = long / (ribs || 1);
  const ridge = Array.from({ length: ribs }, (_, i) => [[0.1, -0.5], [0.3, 0], [0.7, 0], [0.9, -0.5]].map(([s, down]) => { const a = (i + s) * pitch - long / 2; return [a, rise(a) + down]; })).flat();
  const line = [[-long / 2, -deep + 0.4], [-long / 2, high - 0.5], ...(ribs ? ridge : [[0, high + 0.9]]), [long / 2, high - 0.5], [long / 2, -deep + 0.4]];
  const shape = new THREE.Shape(line.map(([a, h]) => new THREE.Vector2(a, h)).reverse());
  t.add(new THREE.ExtrudeGeometry(shape, { depth: wide - 0.6, bevelEnabled: false }).rotateX(PI / 2).translate(mid, (wide - 0.6) / 2, 0), '#1d1d21', 'matte');
  return { from, side: -1, travel: travel * k };
}
/** 溝から縁だけが出る、縦に回す円盤（直径 25.4mm、厚み 6.35mm）。縁はひし形の刻み */
export function rollerWheel(b, at, { size, k, rim, color, finish = 'plastic', detail }) {
  const t = flatTools(b, at, k, detail);
  slot(t, size, rim);
  const from = b.size?.(); // ここから後が、回る円盤。溝は動かさない
  const r = 12.7;
  const out = 3; // 面から出る高さ
  const wide = Math.min(6.35, size[0] - 0.7);
  const reach = Math.acos((r - out + 0.3) / r);
  const [rows, columns] = t.fine ? [28, 10] : [8, 1];
  const at3 = (i, j) => { // 1つおきの点を沈めると、斜めの溝が交わるひし形になる
    const a = -reach + reach * 2 * i / rows;
    const deep = t.fine && j > 0 && j < columns && (i + j) % 2 ? 0.45 : j === 0 || j === columns ? 0.3 : 0;
    return [(j / columns - 0.5) * wide, Math.sin(a) * (r - deep), Math.cos(a) * (r - deep) - r + out];
  };
  const list = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) {
    const [p, q, s, u] = [at3(i, j), at3(i, j + 1), at3(i + 1, j + 1), at3(i + 1, j)];
    // 対角線は高い点どうしを結ばず、低い点の側で折る
    if ((i + j) % 2) list.push(...p, ...q, ...s, ...p, ...s, ...u);
    else list.push(...p, ...q, ...u, ...q, ...s, ...u);
  }
  for (const j of [0, columns]) for (let i = 0; i < rows; i++) { // 円盤の両脇
    const [p, q] = [at3(i, j), at3(i + 1, j)];
    const c = [p[0], 0, 0];
    list.push(...(j ? [...c, ...q, ...p] : [...c, ...p, ...q]));
  }
  // 面の向きを外へそろえる
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.computeVertexNormals();
  t.add(g, color, finish);
  return { from };
}
