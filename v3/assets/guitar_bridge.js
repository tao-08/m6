/* 楽器の3D: ブリッジ。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { box, PI, lerp, cylinder, V, darker, outline, sphere, forColor } from './face_shapes.js';
import { chosenBassBridge } from './guitar_bass_bridge.js';
import { bassBridgeOf } from './guitar_choice.js';
import { floydRose, wrapBar } from './guitar_floyd.js';
import { roundPlate, circle, smoothNormals, smoothExtrude } from './guitar_geometry.js';
import { diamondBand } from './guitar_knob.js';
import { DARK, METALS } from './guitar_paint.js';
import { FLOYD_SHAPES, MM, PACIFICA, TREMOLO, tremoloOf } from './guitar_rules.js';
import { rickBassBridge } from './guitar_rick_bass.js';
import { bridgeTools, BRASS, headStud, slotScrew, domeScrew, fastener, heldScrew } from './guitar_screws.js';
import { curveShape } from './guitar_shapes.js';

/** 曲線の形と選んだ内容から、ブリッジの種類 */
export function bridgeKind(p, c, body, bass) {
  if (bass && bassBridgeOf(p, c)) return 'bassPick';
  if (c?.woodBridge) return 'pins';
  if (c?.headless) return 'headless';
  if (c?.rickBridge) return 'rick';
  if (c?.rickBass) return 'rickBass';
  if (c?.fiberSaddles) return 'fiber';
  if (bass) return c?.saddleBoxes ? 'bassThread' : 'bassBlock';
  if (p.gtArm === 6) return 'wrap';
  if (p.gtArm === 9) return 'prsWrap';
  if (p.gtArm === 11) return 'barWrap';
  if (p.gtArm === 7 || (c?.vibrato && !p.gtArm)) return 'mustang';
  if (c?.bigsby) return 'rocker';
  if (p.gtArm === 8) return 'bar';
  if (p.gtArm >= 12) return 'tom'; // テールピースだけを替えたもの（guitar_tail_parts.js）
  if ([1, 5, 10].includes(p.gtArm)) return 'tom'; // ビグスビー、マエストロ、チューンOマチックは、駒の台を描く
  if (p.gtArm === 3) return 'floyd';
  if (p.gtArm === 4) return 'hard';
  if (p.gtArm === 2 && FLOYD_SHAPES.includes(p.gtShape)) return 'floyd';
  const arm = p.gtArm === 2; // 後ろで弦を留める形は、アームを付けると揺れる駒に替わる
  if (c?.rounded || p.gtShape === 8) return arm ? 'trem' : 'tom';
  if (c?.bridgePlate && p.gtArm !== 2) return c.saddleColor ? 'hard' : 'tele'; // アームを付けると、板の駒は6連の揺れる駒に替わる
  if (c?.bridgeRound || c?.tailplate) return 'offset';
  if (p.gtShape === 9) return 'prs';
  if ([0, 13, PACIFICA].includes(p.gtShape)) return 'trem';
  return body.tail && !arm ? 'tom' : 'trem';
}
const STAGGER = [-0.0032, -0.0018, -0.0006, -0.002, -0.001, 0]; // 音程を合わせた駒の並び（低い弦から）。太い弦ほど後ろ
/** サドルから先の弦。crest = 駒の頂点、続く点 [y, z] を順に折れてつなぐ。wide = 弦の幅。round = 丸い弦、skin = 弦の色と質感 */
export function strandTail(b, x, path, front, wide, thick = 0.002, round, skin) {
  for (let i = 1; i < path.length; i++) {
    const [[y0, z0], [y1, z1]] = [path[i - 1], path[i]];
    const len = Math.hypot(y1 - y0, z1 - z0);
    b.add((round ? new THREE.CylinderGeometry(wide / 2, wide / 2, len + wide * 0.5, 6, 1, true) : box(wide, len + 0.0012, thick)).rotateX(Math.atan2(z0 - z1, y0 - y1)).translate(x, (y0 + y1) / 2, front + (z0 + z1) / 2), skin.hex, { finish: skin.finish });
  }
}
/** トレモロの台を胴に留め、支点になるネジ。台が傾いても動かない。頭は、傾いた台に埋もれない高さ。z = 台の上の面 */
function pivotScrew(b, x, y, z, r, hex, turn) {
  b.still(() => heldScrew(b, () => {
    const color = fastener(b, hex), head = [[r, -0.009], [r, 0.0008], [r * 0.86, 0.00135]]; // 上の面は slotScrew の円
    b.add(new THREE.LatheGeometry(head.map(([w, h]) => new THREE.Vector2(w, h)), 18).rotateX(PI / 2).translate(x, y, z), color, { finish: 'metal' });
    slotScrew(b, x, y, z + 0.0014, r * 0.86, color, turn, 18);
  }));
}
/** 角に丸みを付けた下の板と、丸く曲げ起こした後ろの立ち上がり */
function vintagePlate(t, { w, top, low, wall, f }) {
  const [half, r, bevel] = [w / 2 - 0.0007, 0.0036, 0.0007];
  const shape = new THREE.Shape().moveTo(-half + r, low).lineTo(half - r, low).quadraticCurveTo(half, low, half, low + r).lineTo(half, top - r - bevel)
    .quadraticCurveTo(half, top - bevel, half - r, top - bevel).lineTo(-half + r, top - bevel).quadraticCurveTo(-half, top - bevel, -half, top - r - bevel)
    .lineTo(-half, low + r).quadraticCurveTo(-half, low, -half + r, low);
  t.add(new THREE.ExtrudeGeometry(shape, { depth: 0.009 - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, f + bevel));
  const bend = 0.0024;
  const profile = new THREE.Shape().moveTo(wall, 0.0085).lineTo(wall, 0.0165).quadraticCurveTo(wall, 0.0176, wall - 0.001, 0.0176)
    .lineTo(low + bend, 0.0176).quadraticCurveTo(low, 0.0176, low, 0.0176 - bend).lineTo(low, 0.0085).closePath();
  t.add(new THREE.ExtrudeGeometry(profile, { depth: w - 0.001, bevelEnabled: false, curveSegments: 6 }).rotateX(PI / 2).rotateZ(PI / 2).translate(-(w - 0.001) / 2, 0, f));
}
/** 全体にねじを切った丸い駒と、高さを決める六角穴の2本のネジ */
function threadedSaddle(b, t, x, y, f, wide, metal, { out = 0.0057, z = 0.0174, thread = 0.0019 } = {}) {
  const [core, half, chamfer] = [out - 0.0008, wide / 2, 0.0007];
  const turns = Math.max(5, Math.round((wide - chamfer * 2) / thread));
  const pitch = (wide - chamfer * 2) / turns;
  const line = [[0, -half], [out - chamfer, -half], [core, -half + chamfer]];
  for (let i = 0; i < turns; i++) { // 山は少し平ら、谷は細い
    const at = -half + chamfer + i * pitch;
    line.push([out, at + pitch * 0.34], [out, at + pitch * 0.68], [core, at + pitch]);
  }
  line.push([out - chamfer, half], [0, half]);
  for (let i = 1; i < line.length; i++) {
    const valley = line[i][0] === core || line[i - 1][0] === core;
    const g = new THREE.LatheGeometry([line[i - 1], line[i]].map(([r, h]) => new THREE.Vector2(r, h)), 12).rotateZ(-PI / 2).translate(x, y, f + z);
    t.add(g, valley && line[i][0] === core ? darker(metal, 0.34) : metal);
  }
  for (const d of [-0.34, 0.34]) {
    t.stud(0.0017, x + d * wide, y, f + z + 0.0011, f + z + out + 0.0006, t.dim(0.12), 5);
    b.add(new THREE.CircleGeometry(0.0009, 6).translate(x + d * wide, y, f + z + out + 0.0007), DARK);
  }
}
/**
 * ジャズマスター・ジャガー・ムスタングの駒の台。両端の丸い板の前後を曲げ起こした、溝の形の1枚の金属（オールパーツ SB-0210 の写真と寸法 88 × 19mm）。
 * 壁は中央が高く、両端の柱の手前で板まで下りる。2本の柱に載り、胴やピックガードから浮く。
 * low = 板の下の面、thick = 板の厚み、high = 壁の高さ。返す値は [ネック側の壁の外の面, 後ろの壁の外の面]
 */
// ジャズマスターのブリッジは少し後ろへ。実物はリアのピックアップとの間が約13mm（ジャガーは別の配置）
const jazzBack = (p) => (p.gtShape === 3 && p.gtGuard !== 1 ? 0.003 : 0);
/** ジャズマスター・ジャガーの胴は、ほかの部品より小さく描いてある。台の長さと柱の間をその分だけ縮め、弦留めの板や胴の穴との比を実物に合わせる */
export const OFFSET_FIT = 0.9;
function channelBridge(b, t, { y, f, low, thick, high, fit = 1 }) {
  const [w, h, wall, post] = [88 * MM * fit, 19 * MM, 1.5 * MM, 36.5 * MM * fit];
  t.plate(w, h, h * 0.47, 0, y, f + low, f + low + thick);
  const half = w / 2 - h * 0.3;
  const side = new THREE.Shape().moveTo(-half, 0).lineTo(half, 0).bezierCurveTo(half * 0.9, high * 0.62, half * 0.66, high * 0.86, 0, high).bezierCurveTo(-half * 0.66, high * 0.86, -half * 0.9, high * 0.62, -half, 0);
  const soft = 0.0003;
  for (const out of [y + h / 2, y - h / 2 + wall]) {
    t.add(smoothExtrude(side, { depth: wall - soft * 2, bevelEnabled: true, bevelSize: soft, bevelThickness: soft, bevelOffset: -soft, bevelSegments: 1, curveSegments: 12 }).rotateX(PI / 2).translate(0, out - soft, f + low + thick * 0.5));
  }
  for (const d of [-1, 1]) {
    b.still(() => t.stud(0.0058, d * post, y, f, f + low - 0.0004, t.dim(0.06), 24)); // 胴に埋めた受けの筒
    t.stud(0.0034, d * post, y, f, f + low + thick + 0.0003, t.dim(0.12), 20); // 高さを合わせる柱
    b.add(new THREE.CircleGeometry(0.0019, 6).translate(d * post, y, f + low + thick + 0.0004), DARK);
  }
  return [y + h / 2, y - h / 2];
}
/** オクターブ調整のネジ。駒から立ち上がりまで、ばねを巻いた軸が通り、外の面にプラスの頭が出る */
function intonationScrew(t, x, from, end, z, metal) {
  const len = from - end;
  if (len <= 0.006) return;
  t.barY(0.0009, len, x, (from + end) / 2, z, t.dim(0.22), 3);
  const coil = len - 0.0036; // 立ち上がりの手前まで
  if (coil > 0.003) {
    const turns = Math.max(3, Math.round(coil / 0.0024));
    const helix = new THREE.Curve();
    helix.getPoint = (q, to = new THREE.Vector3()) => to.set(x + Math.cos(q * turns * PI * 2) * 0.0021, from - q * coil, z + Math.sin(q * turns * PI * 2) * 0.0021);
    t.add(new THREE.TubeGeometry(helix, turns * 6, 0.00055, 3), t.dim(0.3));
  }
  t.barY(0.0023, 0.0014, x, end - 0.0006, z, metal, 6);
  for (const [w, h] of [[0.0029, 0.0006], [0.0006, 0.0029]]) t.add(box(w, 0.0002, h, V(x, end - 0.0014, z)), t.dim(0.65));
}
/**
 * バーブリッジB。1つの金属から削り出した形で、駒は分かれていない。
 * ネック側は低く平らな段、そこから一段上がった山の背がテール側へ丸く落ちる。背には弦の溝が6本あり、山の手前の縁は
 * 低い弦の側ほど後ろへ斜めに下がり、3弦と4弦の間で一度段になる。弦はネック側の穴から入り、テール側から背を越えて戻る
 */
function solidBar(b, t, xs, { y, f, step, metal, brass, wide, top }) {
  const reach = xs[xs.length - 1];
  const inner = reach + step * 0.52; // 山の端
  const post = reach + 0.0148;
  const [neck, tail, cy] = [y + 0.0085, y - 0.0128, y - 0.003];
  const [low, ledge, earTop] = [0.008, 0.0162, 0.0215]; // 下の面、段の縁、両端の板の上の面
  const crest = top + 0.0002;
  const groove = Math.max(wide / 2 + 0.0002, 0.0009);
  const [heel, lip, soft, fall] = [0.002, 0.00035, 0.0005, 0.0025]; // 角の丸み。後ろの角・溝の縁・山の手前の縁と、背が後ろへ下がる量（実物の写真から）
  const put = (rows) => { // rows = 断面の並び。1枚の中はなめらかに、つなぎ目は角を立てる
    const list = [];
    const index = [];
    const n = rows[0].length;
    for (const row of rows) for (const [py, pz, px] of row) list.push(px, py, f + pz);
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k + 1 < n; k++) {
      const [a, c] = [i * n + k, (i + 1) * n + k];
      index.push(a, a + 1, c, c, a + 1, c + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    t.add(g);
  };
  const line = (x, i, j) => y + lerp(STAGGER[i], STAGGER[j], (x - xs[i]) / (xs[j] - xs[i]));
  const step3 = 0.0013; // 3弦と4弦の間の段は、えぐるように丸くつながる
  const front = (x) => { // 山の手前の縁。半分ずつ、弦ごとの駒の位置を通る斜めの線
    const q = Math.min(1, Math.max(0, (x + step3) / (step3 * 2)));
    return lerp(line(x, 0, 2), line(x, 3, 5), q * q * (3 - 2 * q));
  };
  // 山の背。手前の縁を小さく丸め、ゆるく反って下がり、後ろの角で丸く落ちる。cut = 溝の深さ
  const spine = (yc, cut) => [
    ...[0, 1, 2, 3].map((i) => { const a = i / 4 * PI / 2; return [yc - soft + Math.cos(a) * soft, crest - cut - soft + Math.sin(a) * soft]; }),
    ...[0, 1, 2, 3].map((i) => { const q = i / 4; return [lerp(yc - soft, tail + heel, q), crest - fall * q * q - cut]; }),
    ...[0, 1, 2, 3, 4, 5, 6].map((i) => { const [a, r] = [i / 6 * PI / 2, heel - cut]; return [tail + heel - Math.sin(a) * r, crest - fall - heel + Math.cos(a) * r]; }),
  ];
  // x での断面。段の縁 → 山の手前の壁 → 背 → テール側の面 → 底の順の、面ごとの点。edge = 左右の端の斜めの面の進み（0〜1）
  const faces = (x, cut, edge) => {
    const yc = front(x);
    const side = Math.sign(x);
    const slope = (pz) => { // 端は耳の高さまで斜めに下りる。テール側ほど山が低いので、上から見ると細い三角になる
      const high = Math.max(0, pz - earTop);
      const [from, at] = [inner - high * 1.2 - soft, inner - high * 1.2];
      const q = Math.min(1, edge / 0.6);
      const near = lerp(at, inner, 0.3); // 縁の丸みの終わり
      const bend = (p, c, e) => (1 - q) * (1 - q) * p + 2 * q * (1 - q) * c + q * q * e;
      const rest = Math.max(0, (edge - 0.6) / 0.4);
      return [lerp(bend(from, at, near), inner, rest), lerp(bend(pz, pz, pz - high * 0.3), Math.min(pz, earTop), rest)];
    };
    const back = spine(yc, cut).map(([py, pz]) => { if (edge === undefined) return [py, pz, x]; const [ax, az] = slope(pz); return [py, az, side * ax]; });
    const low2 = (p) => [...p, back[0][2]];
    const end = back[back.length - 1];
    const lower = (p) => [...p, end[2]];
    return [
      [low2([neck + 0.002, low]), low2([neck + 0.0002, ledge - soft])],
      [low2([neck + 0.0002, ledge - soft]), low2([neck - 0.0001, ledge - 0.00012]), low2([neck - soft, ledge])], // 段の縁の丸み
      [low2([neck - soft, ledge]), low2([yc + 0.0014, ledge + 0.0008])],
      [low2([yc + 0.0014, ledge + 0.0008]), back[0]],
      back,
      [end, lower([tail, 0.0148]), lower([tail, low])],
      [lower([tail, low]), low2([neck + 0.002, low])],
    ];
  };
  const strips = []; // なめらかにつながる範囲ごとの、断面の並び
  const ends = [0, 0.15, 0.3, 0.45, 0.6, 1];
  strips.push([...ends].reverse().map((e) => faces(-inner, 0, e)));
  let last = faces(-inner, 0, 0);
  const flat = (to) => { strips.push([last, to]); last = to; };
  const middle = Array.from({ length: 11 }, (_, i) => faces((i / 5 - 1) * step3, 0));
  xs.forEach((x, i) => {
    if (i === 3) { flat(middle[0]); strips.push(middle); last = middle[10]; }
    const arc = [0, 1, 2, 3].map((k) => k / 4 * PI / 2).map((a) => [groove + lip - Math.sin(a) * lip, lip * (1 - Math.cos(a))]); // 溝の縁の丸み
    const dip = Array.from({ length: 7 }, (_, k) => k / 6 * PI).map((a) => [Math.cos(a) * groove, lip + Math.sin(a) * (0.0013 - lip)]);
    const rows = [...arc.map(([d, cut]) => [-d, cut]), ...dip.map(([d, cut]) => [-d, cut]), ...[...arc].reverse()].map(([d, cut]) => faces(x + d, cut));
    flat(rows[0]);
    strips.push(rows);
    last = rows[rows.length - 1];
  });
  flat(faces(inner, 0, 0));
  strips.push(ends.map((e) => faces(inner, 0, e)));
  for (const rows of strips) for (let k = 0; k < rows[0].length; k++) put(rows.map((r) => r[k]));
  for (const side of [-1, 1]) { // 両端の面
    const profile = faces(side * inner, 0, 1).slice(0, 6).flat();
    const cap = new THREE.ShapeGeometry(new THREE.Shape(profile.map(([py, pz]) => new THREE.Vector2(py, pz)))).rotateX(PI / 2).rotateZ(PI / 2);
    if (side < 0) cap.index.array.reverse(), cap.attributes.normal.array.forEach((v, i, all) => { all[i] = -v; });
    t.add(cap.translate(side * inner, 0, f));
  }
  // 両端。外が丸く、ネック側から柱へ掛ける切り欠きが入り、外の爪は先が細い
  const ear = new THREE.Shape().moveTo(inner - 0.001, tail).lineTo(post + 0.002, tail).quadraticCurveTo(post + 0.0088, tail, post + 0.0104, tail + 0.0072)
    .quadraticCurveTo(post + 0.0114, neck - 0.0052, post + 0.0052, neck + 0.001).lineTo(post + 0.004, neck - 0.0006).lineTo(post + 0.004, cy).absarc(post, cy, 0.004, 0, -PI, true)
    .lineTo(post - 0.004, neck + 0.0004).lineTo(inner - 0.001, neck + 0.0004).closePath().getPoints(14);
  for (const side of [-1, 1]) {
    const x = side * post;
    const shape = new THREE.Shape(ear.map((v) => new THREE.Vector2(v.x * side, v.y)));
    t.add(smoothExtrude(shape, { depth: earTop - low - 0.0012, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelOffset: -0.0006, bevelSegments: 3 }).translate(0, 0, f + low + 0.0006));
    t.barY(0.0011, 0.0006, side * (inner + 0.0035), tail, f + 0.0135, DARK, 12); // 位置を決める小さいネジの穴
    t.stud(0.0037, x, cy, f, f + earTop, t.dim(0.2));
    headStud(t, x, cy, f + earTop, 0.0078, -side * 0.12);
  }
  // ネック側の斜めの面に、弦の玉が入る穴
  const lean = Math.atan2(0.0018, ledge - soft - low);
  const hole = (r, x, out, hex) => t.add(cylinder(r, r, 0.0004, V(), 16).rotateX(lean).translate(x, neck + 0.0012 + Math.cos(lean) * out, f + (low + ledge - soft) / 2 + Math.sin(lean) * out), hex);
  return xs.map((x, i) => {
    hole(0.0026, x, 0, DARK);
    hole(0.0019, x, 0.0002, brass);
    hole(0.0007, x, 0.0004, DARK);
    t.barY(0.0015, 0.0006, x, tail, f + 0.0118, DARK, 12);
    const back = spine(y + STAGGER[i], 0).map(([py, pz]) => [py, pz + top - crest]);
    return [back[2], back[5], back[8], back[10], back[12], [tail - 0.0003, crest - fall - heel], [tail - 0.0003, 0.0118]];
  });
}
/**
 * スティングレイ5のブリッジ。寸法は真上の写真から起こした（絵の単位）。弦ごとに、つまみ・薄い鋼の板・黒いスポンジ・駒が並ぶ
 * 駒は弦の溝を挟んで細い輪と太い筒。太い筒の中央から太いバネの付いたネジが後ろの出っ張りへ伸び、弦はその横の、縁の付いた穴へ落ちる
 */
function mutedBridge(b, t, xs, c, { f, metal, top }) {
  const u = c.scale / 1000;
  const smooth = (d, high, bevel) => t.add(smoothNormals(new THREE.ExtrudeGeometry(curveShape(d, c.scale), { depth: high - bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 12 }).translate(0, 0, f)));
  /** 縦の軸のまわりに回した形。lines = 角で分けた [半径, 高さ] の線 */
  const turned = (lines, x, y, hex, sides = 20) => { for (const line of lines) b.add(new THREE.LatheGeometry(line.map(([r, z]) => new THREE.Vector2(r, z)), sides).rotateX(PI / 2).translate(x, y, f), hex, { finish: 'metal' }); };
  const base = 0.009; // 板の上の面
  smooth(c.bridgeBase, base, 0.0008);
  smooth(c.bridgeLip, 0.0178, 0.0018);
  const steel = darker(metal, 0.12);
  const wall = -238.5 * u;
  for (const [px, py] of c.bridgePosts) { // 両端の太い柱。上の面に六角の穴
    turned([[[5.6 * u, base], [5.6 * u, 0.0226]], [[5.6 * u, 0.0226], [4.9 * u, 0.0236]], [[4.9 * u, 0.0236], [0, 0.0236]]], px * u, -py * u, metal, 22);
    b.add(new THREE.CircleGeometry(1.8 * u, 6).translate(px * u, -py * u, f + 0.0238), DARK);
  }
  return xs.map((x, i) => {
    const y = -c.saddleRow[i] * u;
    const pad = c.mutes[i];
    // ミュート: 薄い鋼の板、高さを決める丸いつまみ、黒いスポンジ
    t.block(14.4 * u, (pad - 177.5) * u, x + 4.3 * u, -(pad + 177.5) / 2 * u, f + base, f + 0.0104, steel);
    turned([[[4.4 * u, 0.0104], [4.4 * u, 0.0122], [4.1 * u, 0.0127]], [[4.1 * u, 0.0127], [0, 0.0127]]], x + 3.8 * u, -(182.6 - i * 0.3) * u, metal, 18);
    b.add(box(15.8 * u, 9.6 * u, 0.0105, V(x + 2.9 * u, -(pad + 4.8) * u, f + 0.0148)), '#1c1c1f', { finish: 'matte' });
    // 駒
    const z = f + 0.0186;
    t.barX(0.0033, 4 * u, x - 0.2 * u, y, z, darker(metal, 0.2), 12);
    t.barX(0.0039, 4.3 * u, x - 4.1 * u, y, z, metal, 16);
    t.barX(0.0039, 9.2 * u, x + 6.2 * u, y, z, metal, 16);
    for (const dx of [-4.1, 7.8]) t.dot(1.05 * u, x + dx * u, y - 0.0003, z + 0.00395, DARK); // 高さ調整のネジの穴
    // 太いバネ。暗い芯に、少し傾いた輪を並べる
    const from = y - 0.0034;
    const turns = Math.round((from - wall) / (1.9 * u));
    t.barY(0.0024, from - wall, x + 6.4 * u, (from + wall) / 2, f + 0.0148, darker(metal, 0.55), 8);
    for (let n = 0; n < turns; n++) t.add(cylinder(0.0033, 0.0033, 0.00095, V(), 9).rotateZ(0.13).translate(x + 6.4 * u, from - (n + 0.5) * (from - wall) / turns, f + 0.0148));
    // 弦が裏へ抜ける穴。光る縁が付く
    const hole = -c.stringHoles * u;
    turned([[[3.3 * u, base], [3.1 * u, base + 0.0006], [2.4 * u, base + 0.0005]]], x, hole, metal, 18);
    t.dot(2.4 * u, x, hole, f + base + 0.0003, '#0b0b0d');
    return [[y, top], [y - 0.0042, 0.0212], [hole, 0.0092]];
  });
}
/**
 * プレシジョンベース '51 のブリッジ。平らな板に、弦2本ずつを支える樹脂の駒が2つ。寸法は1950年代初めの実物の写真から（mm）
 * 駒の中央を長いネジが通り、板の後ろを丸く起こした耳で留める。弦は板の穴から裏へ抜ける
 */
function fiberBridge(b, t, xs, c, { y, f, metal, top, screws }) {
  const m = c.scale / 1000 * 1.279; // 1mm
  const base = 0.0035;
  const [front, back] = [y + 13 * m, y - 19 * m];
  t.plate(74 * m, front - back, 0.003, 0, (front + back) / 2, f, f + base);
  const hole = -c.stringHoles * c.scale / 1000;
  const [r, half, z] = [0.0057, 18.4 * m, 0.0174]; // 駒の半径、長さの半分、中心の高さ
  const steel = t.dim(0.18);
  const rows = [-1, 1].map((side) => {
    const x = side * 19 * m;
    const at = y + side * 2 * m; // 太い弦の側は少し後ろ
    const line = [[0, -half], [r - 0.0006, -half], [r, -half + 0.0006], [r, half - 0.0006], [r - 0.0006, half], [0, half]];
    for (let i = 1; i < line.length; i++) b.add(new THREE.LatheGeometry([line[i - 1], line[i]].map(([a, h]) => new THREE.Vector2(a, h)), 24).rotateZ(-PI / 2).translate(x, at, f + z), c.fiberSaddles, { finish: 'plastic' });
    for (const end of [-1, 1]) { // 高さを決めるネジ。駒の下へ出て板に立つ
      const sx = x + end * (half - 4 * m);
      t.stud(0.0014, sx, at, f + base, f + z, steel, 8);
      t.stud(0.0021, sx, at, f + z, f + z + r + 0.0003, steel, 12);
      slotScrew(b, sx, at, f + z + r + 0.0004, 0.0021, steel, side * end * 0.7 + 0.3, 12);
    }
    // 前後を決めるネジ。ねじ山は細い輪を並べる
    const long = y + 14 * m - back;
    t.barY(0.0015, long, x, back + long / 2, f + z - 0.0008, t.dim(0.4), 10);
    for (let d = 0.0006; d < long; d += 0.0013) t.barY(0.0019, 0.0007, x, back + d, f + z - 0.0008, steel, 10);
    const ear = new THREE.Shape().moveTo(-10 * m, 0).bezierCurveTo(-9 * m, 0.012, -5 * m, 0.0212, 0, 0.0212).bezierCurveTo(5 * m, 0.0212, 9 * m, 0.012, 10 * m, 0).closePath();
    t.add(new THREE.ExtrudeGeometry(ear, { depth: 0.0012, bevelEnabled: true, bevelSize: 0.0003, bevelThickness: 0.0003, bevelOffset: -0.0003, bevelSegments: 1, curveSegments: 10 }).rotateX(PI / 2).translate(x, back + 0.0012, f));
    t.add(sphere(V(x, back - 0.0004, f + z - 0.0008), 0.0037, 0.0026, 0.0037, 14, 8), steel);
    return at;
  });
  if (screws) domeScrew(b, 0, hole, f + base, 0.0036, metal, 0.4, 3);
  return xs.map((x) => {
    t.stud(0.0031, x, hole, f + base, f + base + 0.0002, t.dim(0.3), 16);
    b.add(new THREE.CircleGeometry(0.0025, 14).translate(x, hole, f + base + 0.0004), DARK);
    const at = rows[x < 0 ? 0 : 1];
    return [[at, top], [at - 0.0042, 0.0214], [hole, base]];
  });
}
/**
 * チューン・O・マチック。角の丸い台の6つの窓に山形の駒が入り、テール側の面に前後を合わせるネジの頭が並ぶ。台の下の面は中ほどが弓なりに下がり、
 * 両端の刻みのある丸いダイヤルに載る。幅 11.4mm と厚み 8.6mm は図面（TonePros AVR2、10.4 × 8.9mm）に近い値、丸みと駒の形は Gibson とオールパーツの写真からの目測
 */
function tuneOMatic(b, t, xs, c, { y, f, step, strings, metal, width, turn, wide, top }) {
  const w = width || (c?.bridgeLip ? step * (strings - 1) + 0.017 : step * (strings - 1) + 0.028); // テレキャスターは板の幅に収める
  const [half, round, bevel] = [w / 2, 0.0057, 0.0008];
  const [low, high] = [0.0122, 0.0208]; // 台の下の面と上の面
  const [open, deep] = [step * 0.74, 0.0037]; // 窓の幅と、前後の半分
  const put = (geo, hex) => t.add(geo.rotateZ(turn).translate(0, y, 0), hex); // 台の中心を原点にして作り、傾けて置く
  const flat = (geo, hex) => b.add(geo.rotateZ(turn).translate(0, y, 0), hex);
  if (c?.bridgeLip) b.add(roundPlate(w + 0.0115, 0.0155, 0.0075, 0.0004, 0, y, f + 0.009), t.dim(0.32)); // テレキャスターの板の上では、同じ色の台の縁が見えるように影を敷く
  const deck = new THREE.Shape().absarc(half, 0, round, -PI / 2, PI / 2).absarc(-half, 0, round, PI / 2, PI * 1.5);
  for (const x of xs) deck.holes.push(new THREE.Path().moveTo(x - open / 2, -deep).lineTo(x - open / 2, deep).lineTo(x + open / 2, deep).lineTo(x + open / 2, -deep).closePath());
  put(smoothExtrude(deck, { depth: high - low - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 12 }).translate(0, 0, f + low + bevel));
  // 下の面の、弓なりの張り出し
  const reach = half - 0.0085;
  const arch = new THREE.Shape().moveTo(-reach, low + bevel).lineTo(-reach, low - 0.0015).quadraticCurveTo(0, low + 0.0009, reach, low - 0.0015).lineTo(reach, low + bevel).closePath();
  put(smoothExtrude(arch, { depth: round * 2 - 0.0024, bevelEnabled: true, bevelSize: 0.0004, bevelThickness: 0.0004, bevelOffset: -0.0004, bevelSegments: 1, curveSegments: 10 }).rotateX(PI / 2).translate(0, round - 0.0012, f));
  for (const side of [-1, 1]) {
    const x = side * half;
    // ダイヤル。縁に刻み
    const teeth = new THREE.Shape(Array.from({ length: 80 }, (_, k) => { const [a, r] = [k * PI / 40, k % 2 ? 0.0069 : 0.0073]; return new THREE.Vector2(r * Math.cos(a), r * Math.sin(a)); }));
    put(new THREE.ExtrudeGeometry(teeth, { depth: 0.0018, bevelEnabled: true, bevelSize: 0.0003, bevelThickness: 0.0003, bevelOffset: -0.0003, bevelSegments: 1 }).translate(x, 0, f + low - 0.0022), t.dim(0.12));
    put(cylinder(0.0019, 0.0019, low - 0.0015, V(), 12).rotateX(PI / 2).translate(x, 0, f + (low - 0.0035) / 2), t.dim(0.25)); // 胴に立つねじの柱
    for (let n = 0; n < 4; n++) put(cylinder(0.0022, 0.0022, 0.0006, V(), 12).rotateX(PI / 2).translate(x, 0, f + 0.0022 + n * 0.0019), t.dim(0.1));
    flat(circle(0.0022, x, 0, f + high + 0.00005, 20), DARK); // 柱が通る穴と、のぞく柱の頭
    put(cylinder(0.0015, 0.0015, 0.0003, V(), 16).rotateX(PI / 2).translate(x, 0, f + high), t.dim(0.2));
  }
  const axis = 0.0182; // 前後を合わせるネジの高さ
  return xs.map((x, i) => {
    const crest = STAGGER[i] * 0.8 + 0.0016; // 駒は窓の中で前後する
    const at = Math.max(-deep + 0.0023, Math.min(deep - 0.0023, crest));
    flat(box(open, deep * 2, 0.0022, V(x, 0, f + low + 0.0011)), t.dim(0.55)); // 窓の底
    put(cylinder(0.0009, 0.0009, deep * 2 + 0.001, V(x, 0, f + axis), 8), t.dim(0.25));
    for (let q = -deep + 0.0005; q < deep; q += 0.0009) if (Math.abs(q - at) > 0.0025) put(cylinder(0.00125, 0.00125, 0.00045, V(x, q, f + axis), 8), t.dim(0.1)); // ねじ山
    // 山形の駒。角をわずかに丸め、山に弦の溝
    const saddle = outline([[at - 0.0022, 0], [at + 0.0022, 0], [at + 0.0022, 0.0038], [crest + 0.00045, 0.0054], [crest - 0.00045, 0.0054], [at - 0.0022, 0.0038]], false);
    const [across, soft] = [step * 0.66, 0.0003];
    put(new THREE.ExtrudeGeometry(saddle, { depth: across - soft * 2, bevelEnabled: true, bevelSize: soft, bevelThickness: soft, bevelOffset: -soft, bevelSegments: 2 }).rotateX(PI / 2).rotateZ(PI / 2).translate(x - across / 2 + soft, 0, f + 0.018));
    flat(box(Math.max(wide, 0.0007), 0.0009, 0.0001, V(x, crest, f + 0.02342)), t.dim(0.55));
    // テール側の面に出る、丸い頭のマイナスねじ
    const head = new THREE.LatheGeometry([[0.0021, 0], [0.0021, 0.001], [0.0019, 0.0014], [0.0017, 0.0015], [0, 0.0015]].map(([r, h]) => new THREE.Vector2(r, h)), 18);
    put(smoothNormals(head).rotateZ(PI).translate(x, -round + 0.0001, f + axis));
    flat(box(0.0034, 0.0002, 0.0006).rotateY(Math.sin(i * 2.7) * 1.2).translate(x, -round - 0.0014, f + axis), t.dim(0.7));
    return [[y + x * Math.sin(turn) + crest, top]];
  });
}
/**
 * ブリッジを描く。at = { bridge: 弦を支える y, size: 台の大きさと位置, width: 駒の台の柱の間, step: 弦の間, strings, front, metal, screws, wide: 弦の幅 }
 * 弦ごとに、駒の頂点から弦を留める所までの道 [[y, z], …] を返す（z は胴の面から）
 */
export function detailedBridge(b, kind, c, p, at) {
  const { bridge: y, size: s, step, strings, front: f, metal } = at;
  const t = bridgeTools(b, metal);
  const brass = forColor(metal, (m) => (m === METALS[0] ? BRASS : m));
  const xs = Array.from({ length: strings }, (_, i) => (i - (strings - 1) / 2) * step);
  const span = step * (strings - 1);
  const TOP = 0.024; // 駒の上での弦の中心
  const shadow = (w, h, x, cy, z) => b.add(new THREE.PlaneGeometry(w, h).translate(x, cy, f + z), t.dim(0.55)); // 駒の下の影
  if (kind === 'bassPick') {
    const pick = bassBridgeOf(p, c);
    if (pick > 1) return chosenBassBridge(b, pick, at);
    const [w, h] = [span + 0.0222, 0.0429]; // 曲げた鉄板。プレベ・ジャズベと同じ部品
    const paths = detailedBridge(b, 'bassThread', { saddleBoxes: [], bridgeLip: [] }, { ...p, baShape: 0 }, { ...at, size: { x: 0, y, w, h } });
    for (let i = 0; i < 5; i++) domeScrew(b, (i - 2) * (w - 0.009) / 4, y - h / 2 + 0.0085, f + 0.0093, 0.0029, t.dim(0.08), i * 1.3, 3);
    return paths;
  }
  if (kind === 'fiber') return fiberBridge(b, t, xs, c, { y, f, metal, top: TOP, screws: at.screws });
  if (kind === 'rickBass') return rickBassBridge(b, c, p, { f, metal, xs, top: TOP, detail: 3 });
  if (kind === 'floyd') return floydRose(t, xs, { still: b.still, y, f, step, stagger: STAGGER, top: TOP, lefty: p.lefty });
  if (kind === 'trem' || kind === 'hard') { // 6つの駒。頂点の先の長い穴へ弦が落ちる
    const block = p.gtShape === 13;
    const w = s ? s.w : span + 0.022;
    const long = kind === 'hard' && c?.bridgeLip; // テレキャスターの6連サドルは、ピックアップまで1枚の板
    const { front, pivot } = tremoloOf('trem', p);
    const top = long ? s.y + s.h / 2 : y + front * MM;
    const low = Math.min(s ? s.y - s.h / 2 : y, y - 0.0255);
    t.plate(w, top - low, 0.003, 0, (top + low) / 2, f, f + 0.009);
    t.block(w - 0.004, 0.0028, 0, low + 0.0014, f + 0.009, f + 0.0185);
    shadow(span + step, 0.02, 0, y - 0.0095, 0.0092);
    for (const [i, x] of xs.entries()) {
      const yi = y + STAGGER[i];
      const wide = step * 0.88;
      const slot = Math.min(wide * 0.56, Math.max(wide * 0.34, at.wide + 0.0006));
      const rail = (wide - slot) / 2;
      const high = block ? 0.0205 : 0.0172;
      const back = yi - 0.0145;
      t.block(wide, 0.0052, x, yi, f + 0.009, f + 0.0205);
      t.barX(0.0026, wide, x, yi, f + 0.0204, metal, 8);
      for (const d of [-1, 1]) {
        t.block(rail, yi - back, x + d * (wide - rail) / 2, (yi + back) / 2, f + 0.0094, f + high);
        t.stud(0.0011, x + d * wide * 0.33, yi + (block ? -0.0036 : 0.0004), f + high, f + (block ? 0.0212 : 0.0238), t.dim(0.2), 6); // 高さ調整のネジ
      }
      if (block) t.block(wide, 0.0036, x, back + 0.0018, f + 0.0094, f + high);
      else t.barX(0.0034, wide, x, back + 0.002, f + 0.0146, metal, 8); // 曲げた鋼の折り目
      t.screw(x, back - 0.0005, low - 0.0008, f + 0.0135);
    }
    if (block) for (const d of [-1, 1]) { // 両端の2本の柱で支える
      b.still(() => {
        t.stud(0.0046, d * (w / 2 - 0.006), y + pivot * MM, f, f + 0.0125);
        t.dot(0.0018, d * (w / 2 - 0.006), y + pivot * MM, f + 0.0127, DARK);
      });
    } else if (at.screws && !long) for (const x of [-1.08, -0.65, -0.22, 0.22, 0.65, 1.08]) pivotScrew(b, x * span / 2, y + pivot * MM, f + 0.009, 0.0026, t.dim(0.18), x * 3);
    return xs.map((_, i) => [[y + STAGGER[i], TOP], [y + STAGGER[i] - 0.0035, 0.0205], [y + STAGGER[i] - 0.0095, 0.0098]]);
  }
  if (kind === 'prs') { // 鍵穴の形の穴に弦が入る、背の高い駒。横と後ろは立ち上がりで囲む
    const w = span + 0.021;
    const top = y + TREMOLO.prs.front * MM;
    const low = y - 0.0255;
    t.plate(w, top - low, 0.0015, 0, (top + low) / 2, f, f + 0.0085);
    t.plate(0.018, 0.016, 0.003, w / 2 + 0.004, low + 0.011, f, f + 0.0085); // アームの受け
    t.stud(0.0042, w / 2 + 0.0065, low + 0.0115, f + 0.0085, f + 0.0105, t.dim(0.1));
    t.dot(0.0026, w / 2 + 0.0065, low + 0.0115, f + 0.0107, DARK);
    for (const d of [-1, 1]) t.block(0.0018, top - low - 0.004, d * (w / 2 - 0.0009), (top + low) / 2 - 0.002, f + 0.0085, f + 0.016);
    t.block(w, 0.0045, 0, low + 0.00225, f + 0.0085, f + 0.0175);
    shadow(span + step, 0.021, 0, y - 0.0105, 0.0087);
    for (const [i, x] of xs.entries()) {
      const yi = y + STAGGER[i];
      const wide = step * 0.9;
      t.block(wide, 0.0165, x, yi - 0.005, f + 0.009, f + 0.0205, t.dim(0.05));
      t.barX(0.002, wide, x, yi + 0.0008, f + 0.021, t.dim(0.05));
      b.add(new THREE.PlaneGeometry(Math.max(wide * 0.2, at.wide), 0.007).translate(x, yi - 0.0045, f + 0.0207), DARK);
      b.add(circle(wide * 0.27, x, yi - 0.0085, f + 0.0207, 14), DARK);
      for (const d of [-0.34, 0.34]) t.dot(0.0012, x + d * wide, yi - 0.0012, f + 0.0233, DARK);
      t.screw(x, yi - 0.0135, low - 0.0008, f + 0.0135);
      pivotScrew(b, x, y + TREMOLO.prs.pivot * MM, f + 0.0085, 0.0031, t.dim(0.16), x * 90);
    }
    return xs.map((_, i) => [[y + STAGGER[i], TOP], [y + STAGGER[i] - 0.003, 0.0228], [y + STAGGER[i] - 0.0095, 0.0195]]);
  }
  if (kind === 'tele') { // 縁を立てた板に、真ちゅうの丸い駒が3つ。1つで弦2本。弦は駒の先で板の穴へ落ちる
    const w = s.w;
    const low = Math.min(s.y - s.h / 2, y - 0.0185);
    const top = s.y + s.h / 2;
    t.plate(w, top - low, 0.003, s.x, (top + low) / 2, f, f + 0.009);
    for (const side of [-1, 1]) t.block(0.0016, top - low - 0.003, side * (w / 2 - 0.0008), (top + low) / 2, f + 0.009, f + 0.0165);
    t.block(w - 0.004, 0.0018, 0, low + 0.0009, f + 0.009, f + 0.02); // 後ろの立ち上がり。高さの中央を駒のネジが貫く
    const lean = (i) => (i - 1) * 0.0014; // 音程を合わせて少しずつずれる
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * step * 2;
      const yi = y + lean(i) - 0.0014;
      t.barX(0.0046, step * 1.9, x, yi, f + 0.0184, brass, 16);
      for (const d of [-0.8, 0.8]) t.stud(0.0013, x + d * step, yi, f + 0.022, f + 0.0236, darker(brass, 0.3), 8);
      t.screw(x, yi - 0.0046, low - 0.0008, f + 0.0145);
      t.barY(0.001, 0.0075, x, yi + 0.008, f + 0.0145, t.dim(0.15)); // 駒を抜けたネジの先
    }
    return xs.map((x, i) => {
      const yi = y + lean(Math.floor(i / 2)) - 0.0014;
      const hole = y - 0.0125;
      t.stud(0.0027, x, hole, f + 0.009, f + 0.0094, t.dim(0.15), 12);
      t.dot(0.0018, x, hole, f + 0.0096, DARK);
      // 駒の後ろは丸みに沿わせる（まっすぐ下ろすと弦が駒に食い込む）。5.7mm = 駒の半径 4.6mm ＋ 弦の分
      const over = [35, 70].map((deg) => [yi - 0.0057 * Math.sin(deg * Math.PI / 180), 0.0184 + 0.0057 * Math.cos(deg * Math.PI / 180)]);
      return [[yi, TOP], ...over, [hole, 0.0092]];
    });
  }
  if (c?.mutes) return mutedBridge(b, t, xs, c, { f, step, metal, top: TOP });
  if (kind === 'bassThread' || kind === 'bassBlock') { // 弦は駒を越えて、バネの横を通り後ろへ下りる
    const heavy = kind === 'bassBlock';
    const square = heavy && p.baShape === 6;
    const w = s ? s.w : span + 0.03;
    const top = Math.max(s ? s.y + s.h / 2 : y, y + 0.012);
    const low = Math.min(s ? s.y - s.h / 2 : y, y - 0.028);
    const vintage = !heavy && Array.isArray(c?.bridgeLip); // プレベ・ジャズベの曲げた鉄板の台と、ねじ切りの駒
    const wall = vintage ? low + 0.0032
      : c?.bridgeLip ? -(c.bridgeWall || 238) * c.scale / 1000 : low + (heavy ? 0.0085 : 0.0024); // 後ろの立ち上がりの手前の面
    const own = c?.bridgeBase ? c.scale / 1000 : 0; // 板の輪郭があるブリッジ（スティングレイ）
    if (own) {
      const slab = (d, high, bevel) => t.add(smoothNormals(new THREE.ExtrudeGeometry(curveShape(d, c.scale), { depth: high - bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 16 }).translate(0, 0, f)));
      slab(c.bridgeBase, 0.009, 0.0008);
      slab(c.bridgeLip, 0.0178, 0.0018);
      const [px, py] = c.bridgePosts.map((v) => v * own);
      for (const side of [-1, 1]) {
        t.stud(0.0041, side * px, -py, f + 0.009, f + 0.0205, metal, 20);
        t.dot(0.0015, side * px, -py, f + 0.0207, DARK);
      }
      for (let i = 1; i < strings && !c.stringHoles; i++) { // 弦の間で板を留めるネジ
        const x = (xs[i - 1] + xs[i]) / 2;
        t.stud(0.0031, x, -232.5 * own, f + 0.009, f + 0.0102, brass, 16);
        for (const [cw, ch] of [[0.0034, 0.0008], [0.0008, 0.0034]]) t.block(cw, ch, x, -232.5 * own, f + 0.0102, f + 0.0104, darker(brass, 0.6));
      }
    } else if (vintage) vintagePlate(t, { w, top, low, wall, f });
    else t.plate(w, top - low, heavy ? 0.005 : 0.003, 0, (top + low) / 2, f, f + 0.009);
    if (heavy && !own) {
      t.block(w - 0.004, 0.0045, 0, wall - 0.00225, f + 0.009, f + 0.0172);
      t.barX(0.0041, w - 0.004, 0, wall - 0.0044, f + 0.0131, metal, 16); // 丸く下りる後ろの面
    } else if (!own && !vintage) t.block(w - 0.003, 0.0024, 0, low + 0.0012, f + 0.009, f + 0.0175);
    const drop = c?.stringHoles ? -c.stringHoles * c.scale / 1000 : null; // 弦が落ちる穴
    const wide = heavy ? Math.min(step * 0.86, 0.0185) : Math.min(step * 0.8, 0.0165);
    return xs.map((x, i) => {
      const yi = y + [-0.003, -0.0015, 0, 0.0012, 0.002][i];
      const aside = Math.max(0.0032, at.wide * 0.5 + 0.0024); // 弦と並ばないよう、ネジは少し横
      if (vintage) {
        threadedSaddle(b, t, x, yi, f, wide, metal);
        intonationScrew(t, x + aside, yi - 0.004, low, f + 0.0131, metal);
        // 弦を通す穴と、その後ろに掛かる弦の端の玉
        const face = (r, y, hex, seg = 14) => b.add(new THREE.CircleGeometry(r, seg).rotateX(PI / 2).translate(x, y, f + 0.0142), hex);
        face(0.0027, low - 0.0001, DARK);
        t.add(new THREE.TorusGeometry(0.0016, 0.0007, 5, 10).rotateX(PI / 2).translate(x, low - 0.0009, f + 0.0142), BRASS);
        return [[yi, TOP], [yi - 0.005, 0.0218], [wall - 0.0008, 0.0142]];
      }
      if (square) { // 四角い駒
        t.block(wide, 0.014, x, yi - 0.004, f + 0.0095, f + 0.0205, t.dim(0.08));
        t.barX(0.0025, wide, x, yi, f + 0.0205);
      } else {
        t.barX(0.0056, wide, x, yi, f + 0.0174, heavy ? metal : t.dim(0.06), 16);
        if (!heavy) for (let k = -4; k <= 4; k++) t.barX(0.006, 0.0008, x + k * wide / 9.6, yi, f + 0.0174, t.dim(0.26));
      }
      for (const d of [-0.36, 0.36]) t.stud(0.0013, x + d * wide, yi - (square ? 0.005 : 0), f + 0.0195, f + (square ? 0.0212 : 0.0238), t.dim(0.3), 8);
      t.screw(x + aside, yi - (square ? 0.011 : 0.0055), wall + (heavy ? 0.0008 : -0.0032), f + 0.013);
      t.barY(0.001, 0.006, x + aside, yi + 0.008, f + 0.013, t.dim(0.15));
      if (heavy && !square && !own) { // 板の穴へ落ちて、胴の裏へ抜ける
        const hole = Math.max(yi - 0.0155, wall + 0.0035);
        t.stud(0.0036, x, hole, f + 0.009, f + 0.0094, t.dim(0.15), 14);
        t.dot(0.0026, x, hole, f + 0.0096, DARK);
        return [[yi, TOP], [yi - 0.004, 0.0215], [hole, 0.0092]];
      }
      if (drop !== null) {
        t.stud(0.0034, x, drop, f + 0.009, f + 0.0094, t.dim(0.15), 14);
        t.dot(0.0025, x, drop, f + 0.0096, DARK);
        return [[yi, TOP], [yi - 0.004, 0.0215], [drop, 0.0092]];
      }
      if (!heavy) t.barY(0.0022, 0.0022, x, low - 0.0009, f + 0.0142, BRASS, 10); // 弦の端の玉
      return [[yi, TOP], square ? [yi - 0.0108, 0.0222] : [yi - 0.005, 0.0218], [wall - 0.0008, 0.0142]];
    });
  }
  if (kind === 'offset') { // 両端の丸い台に、ねじ山の駒が6つ
    const saddle = forColor(metal, (m) => (c.saddleColor && m === METALS[0] ? c.saddleColor : m));
    const [z, out] = [0.0186, 0.0048]; // 駒の中心の高さと太さ
    const seat = y - jazzBack(p);
    const [, back] = channelBridge(b, t, { y: seat - 0.001, f, low: 0.0121, thick: 0.0015, high: 0.0068, fit: OFFSET_FIT });
    return xs.map((x, i) => {
      const yi = seat + STAGGER[i] * 0.7 + 0.0018;
      threadedSaddle(b, t, x, yi, f, step * 0.94, saddle, { out, z, thread: 0.0013 });
      intonationScrew(t, x, yi - 0.0042, back, f + 0.0168, metal);
      t.barY(0.0011, 0.0025, x, yi + 0.005, f + 0.0168, t.dim(0.15)); // 駒を抜けたネジの先
      return [[yi, TOP], [yi - 0.003, 0.0234]];
    });
  }
  if (kind === 'prsWrap') { // PRS のストップテール。弦は後ろから回り、段の付いた山（真ちゅう入り）で支える。両端の爪を大きい柱に掛ける
    const post = span / 2 + 0.0148;
    const low = y - 0.012;
    t.block(post * 2 - 0.012, 0.0125, 0, y - 0.0048, f + 0.008, f + 0.0185);
    t.barX(0.0035, post * 2 - 0.012, 0, low + 0.0035, f + 0.015, metal, 16); // 弦が回る丸い後ろの角
    shadow(post * 2, 0.012, 0, y - 0.005, 0.0004);
    for (const side of [-1, 1]) {
      const x = side * post;
      const cy = y - 0.0045;
      // 端: 柱の内側は台とつながり、外側は爪になって柱を抱える
      const ear = new THREE.Shape();
      ear.moveTo(-0.0075, -0.0075).lineTo(0.0015, -0.0075).absarc(0.0015, 0, 0.0075, -PI / 2, PI / 2).lineTo(0.0005, 0.0075).lineTo(0.0005, 0.0038).absarc(0.0005, 0, 0.0038, PI / 2, -PI / 2, true).lineTo(-0.0075, -0.0038).closePath();
      const lug = new THREE.ExtrudeGeometry(ear, { depth: 0.0095, bevelEnabled: true, bevelSize: 0.0007, bevelThickness: 0.0007, bevelOffset: -0.0007, bevelSegments: 2 });
      if (side < 0) lug.rotateZ(PI);
      t.add(lug.translate(x, cy, f + 0.0093));
      t.stud(0.0036, x, cy, f, f + 0.019, t.dim(0.2));
      t.stud(0.0066, x, cy, f + 0.019, f + 0.0225, metal, 24);
      slotScrew(b, x, cy, f + 0.0227, 0.0055, t.dim(0.06), side * 0.9);
    }
    return xs.map((x, i) => {
      const yi = y + STAGGER[i];
      const wedge = outline([[yi - 0.0068, 0], [yi + 0.0016, 0], [yi + 0.0006, 0.0043], [yi - 0.001, 0.0043]], false);
      t.add(new THREE.ExtrudeGeometry(wedge, { depth: step * 0.94, bevelEnabled: false }).rotateX(PI / 2).rotateZ(PI / 2).translate(x - step * 0.47, 0, f + 0.0185));
      t.block(0.0017, 0.0022, x, yi - 0.0002, f + 0.022, f + 0.0229, brass);
      return [[yi, TOP], [low + 0.0004, 0.0198], [low - 0.0012, 0.012]];
    });
  }
  if (kind === 'barWrap') return solidBar(b, t, xs, { y, f, step, metal, brass, wide: at.wide, top: TOP });
  if (kind === 'bar') { // ロッキングバーブリッジ。グレッチは黒い木の台とギザギザの丸い板の上に、溝を切った丸い棒が1本
    const w = at.width || span + 0.028;
    const half = w / 2 + 0.024; // 台は棒より長い。真上からは長方形、横からは両端の薄い所から反った弧で高くなる山の形。中ほどの下は切り欠く
    const base = 0.0106; // 台の高さ。丸い板の上の面が、棒の下に触れる
    const wood = new THREE.Shape().moveTo(-half, 0).lineTo(-half * 0.6, 0).lineTo(-half * 0.56, 0.003).lineTo(half * 0.56, 0.003).lineTo(half * 0.6, 0).lineTo(half, 0).lineTo(half, 0.0012)
      .quadraticCurveTo(half * 0.8, 0.0018, half * 0.66, base).lineTo(-half * 0.66, base).quadraticCurveTo(-half * 0.8, 0.0018, -half, 0.0012).closePath();
    if (c?.bigsby) b.add(new THREE.ExtrudeGeometry(wood, { depth: 0.018, bevelEnabled: false, curveSegments: 12 }).rotateX(PI / 2).translate(0, y + 0.009, f), '#241a19', { finish: 'matte' });
    for (const side of [-1, 1]) {
      const x = side * w / 2;
      if (!c?.bigsby) t.stud(0.0056, x, y, f, f + base, t.dim(0.12), 20); // 木の台が無い形は、胴に立てた柱
      const teeth = new THREE.Shape(Array.from({ length: 96 }, (_, k) => { const [a, r] = [k * PI / 48, k % 2 ? 0.0082 : 0.0086]; return new THREE.Vector2(r * Math.cos(a), r * Math.sin(a)); }));
      t.add(new THREE.ExtrudeGeometry(teeth, { depth: 0.0028, bevelEnabled: false }).translate(x, y, f + base)); // 高さを合わせる、縁に刻みのある丸い板
      t.stud(0.0044, x, y, f + base + 0.0028, f + 0.018, metal);
      t.add(sphere(V(x, y, f + 0.018), 0.0048, 0.0048, 0.0048, 16, 10));
      // 端の、弦留めの側へ斜めに向いた穴の中のネジ
      for (const [r, up, hex, sides] of [[0.0029, 0.0043, t.dim(0.12), 20], [0.0023, 0.00445, t.dim(0.5), 20], [0.0014, 0.0046, t.dim(0.1), 6]]) t.add(new THREE.CircleGeometry(r, sides).translate(0, 0, up).rotateX(0.75).translate(x, y, f + 0.018), hex);
    }
    t.barX(0.0048, w, 0, y, f + 0.018, metal, 20);
    for (const x of xs) t.barX(0.0049, 0.0011, x, y, f + 0.018, t.dim(0.4), 20); // 弦が通る溝は6本
    return xs.map(() => [[y, TOP]]);
  }
  if (kind === 'roller') { // 弦ごとの丸い駒が横に動くブリッジ。両端の丸い大きなナットで高さを合わせる（ホワイトファルコン）
    const w = at.width;
    t.barX(0.003, w, 0, y, f + 0.0182, metal, 20);
    for (const x of xs) {
      for (const side of [-1, 1]) for (const [r, wide, at, hex] of [[0.0046, 0.0013, 0.0024, metal], [0.0041, 0.0012, 0.0012, t.dim(0.12)]]) t.barX(r, wide, x + side * at, y, f + 0.0182, hex, 20); // 外の輪と、その内側
      t.barX(0.0037, 0.0014, x, y, f + 0.0182, t.dim(0.3), 16); // 弦が乗る溝
    }
    for (const side of [-1, 1]) {
      const x = side * w / 2;
      const turned = (line, hex = metal) => t.add(new THREE.LatheGeometry(line.map(([r, z]) => new THREE.Vector2(r, z)), 32).rotateX(PI / 2).translate(x, y, f), hex);
      turned([[0.0032, 0.005], [0.0032, 0.015]], t.dim(0.1)); // 台に立つネジ
      turned([[0.0032, 0.0082], [0.0088, 0.0082], [0.0092, 0.0088], [0.0092, 0.0116], [0.0088, 0.0122], [0.0032, 0.0122]]); // 高さを合わせる輪
      turned([[0.0044, 0.0148], [0.0082, 0.0152], [0.0094, 0.0168], [0.0093, 0.0188], [0.0082, 0.0212], [0.006, 0.0229], [0.0034, 0.0238], [0.0018, 0.024], [0, 0.024]]); // 丸いナット
      t.dot(0.0016, x, y, f + 0.0242, DARK);
    }
    return xs.map(() => [[y, TOP]]);
  }
  if (kind === 'mustang') { // ムスタング型。溝を切った丸い筒の駒が6つ。前後の反った壁の間に並び、後ろの壁のネジで前後を合わせる
    const seat = y - jazzBack(p);
    const [, back] = channelBridge(b, t, { y: seat - 0.001, f, low: 0.0119, thick: 0.0012, high: 0.0068 });
    return xs.map((x, i) => {
      const yi = seat + STAGGER[i] * 0.7 + 0.0018;
      const wide = step * 0.94;
      t.barX(0.0047, wide, x, yi, f + 0.018, metal, 18);
      for (const d of [-0.3, 0.3]) t.barX(0.0049, 0.0007, x + d * wide, yi, f + 0.018, t.dim(0.3), 18); // 弦の溝の両わきの筋
      t.barX(0.0049, 0.0011, x, yi, f + 0.018, t.dim(0.45), 18);
      intonationScrew(t, x, yi - 0.0042, back, f + 0.0163, metal);
      t.barY(0.0011, 0.0025, x, yi + 0.005, f + 0.0163, t.dim(0.15)); // 駒を抜けたネジの先
      return [[yi, TOP], [yi - 0.0036, 0.0222]];
    });
  }
  if (kind === 'headless') { // ヘッドの無い楽器の駒。長い枠の中で駒が前後し、後ろの6本のつまみで弦を巻く
    const [w, low] = [s.w, s.y - s.h / 2];
    const top = s.y + s.h / 2;
    const dark = t.dim(0.12);
    t.plate(w, top - low, 0.003, s.x, (top + low) / 2, f, f + 0.0055);
    for (const side of [-1, 1]) t.block(0.0045, top - low - 0.004, s.x + side * (w / 2 - 0.0025), (top + low) / 2, f + 0.0055, f + 0.014);
    t.block(w - 0.001, 0.0105, s.x, low + 0.0055, f + 0.0055, f + 0.0195);
    for (const side of [-1, 1]) for (const dy of [0.0055, 0.0445]) {
      t.stud(0.0033, s.x + side * (w / 2 - 0.005), top - dy, f + 0.0055, f + 0.0152, dark, 12);
      t.dot(0.0017, s.x + side * (w / 2 - 0.005), top - dy, f + 0.0154, '#0d0d0f');
    }
    shadow(span + step, 0.043, 0, y - 0.018, 0.0057);
    return xs.map((x, i) => {
      const yi = y + STAGGER[i];
      t.block(step * 0.86, 0.023, x, yi - 0.0095, f + 0.0058, f + 0.0195);
      t.barX(0.0026, step * 0.86, x, yi, f + 0.0204, metal, 8);
      b.add(new THREE.PlaneGeometry(step * 0.42, 0.013).translate(x, yi - 0.012, f + 0.0197), '#0d0d0f');
      for (const d of [-0.3, 0.3]) t.stud(0.001, x + d * step, yi - 0.002, f + 0.0195, f + 0.0225, dark, 6);
      t.screw(x, yi - 0.0215, low + 0.011, f + 0.0125);
      const knob = [x, low - 0.0125, f + 0.0085];
      t.barY(0.0024, 0.006, x, low - 0.001, knob[2], dark, 10);
      // 丸い筒に細かいひし形の刻み。駒の側と端は、刻みの無い帯
      const [r, half] = [0.0051, 0.0105];
      const band = (from, to) => t.add(new THREE.CylinderGeometry(r, r, to - from, 22, 1, true).translate(0, (from + to) / 2, 0).translate(...knob), dark);
      band(-half, -half + 0.0012);
      band(half - 0.0045, half);
      t.add(diamondBand(r, 0.00035, -half + 0.0012, half - 0.0045, 22, 10).translate(...knob), dark);
      for (const end of [-half, half]) t.add(new THREE.CircleGeometry(r, 22).rotateX(end < 0 ? PI / 2 : -PI / 2).translate(0, end, 0).translate(...knob), dark);
      t.barY(0.0042, 0.0012, x, low - 0.0236, knob[2], '#0d0d0f', 12); // 端の穴
      return [[yi, TOP], [yi - 0.004, 0.0215], [yi - 0.018, 0.0125], [low + 0.0108, 0.0105]];
    });
  }
  if (kind === 'rick') { // リッケンバッカー。両脇の高い台に、駒をおおう平らなふたを渡す
    const [w, h] = [s.w, s.h];
    t.plate(w, h, 0.0012, s.x, s.y, f, f + 0.005);
    for (const d of [-1, 1]) t.block(w - 0.004, 0.0014, s.x, s.y + d * (h / 2 - 0.0007), f + 0.005, f + 0.0125); // 前後の低い壁
    for (const side of [-1, 1]) {
      const x = s.x + side * (w / 2 - 0.0055);
      t.block(0.0085, h - 0.004, x, s.y, f + 0.005, f + 0.0135);
      for (const d of [-1, 1]) {
        t.stud(0.0027, x, s.y + d * h * 0.27, f + 0.0135, f + 0.0195, metal, 12);
        t.dot(0.0013, x, s.y + d * h * 0.27, f + 0.0197, DARK);
      }
      t.block(0.002, h * 0.72, side * (span / 2 + 0.0085), s.y, f + 0.0125, f + 0.0282); // ふたを支える脇の板
    }
    for (const [i, x] of xs.entries()) {
      t.barX(0.0032, step * 0.7, x, y + STAGGER[i], f + 0.0195, metal, 12);
      t.block(step * 0.7, 0.007, x, y + STAGGER[i], f + 0.009, f + 0.0185, t.dim(0.1));
      t.screw(x, y + STAGGER[i] - 0.0035, s.y - h / 2 - 0.0016, f + 0.0115);
    }
    t.plate(span + 0.019, h * 0.72, 0.001, 0, s.y, f + 0.0278, f + 0.0292);
    return xs.map((_, i) => [[y + STAGGER[i], TOP], [y + STAGGER[i] - 0.003, 0.0232]]);
  }
  if (kind === 'wrap') return wrapBar(t, xs, { y, f, step, brass, top: TOP, plain: c?.wrapPlain });
  return tuneOMatic(b, t, xs, c, { y, f, step, strings, metal, width: at.width, turn: -(s?.turn || 0) * PI / 180, wide: at.wide, top: TOP });
}
