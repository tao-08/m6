/* 楽器の3D: ナット。組み立ては guitar_head.js */
import * as THREE from './toon/vendor/three.module.js';
import { PI, V, sphere } from './face_shapes.js';
import { DARK } from './guitar_paint.js';
import { BOARD_DEEP } from './guitar_rules.js';
import { bridgeTools } from './guitar_screws.js';

export const NUT_PAST = 0.0003; // ナットが指板の端より先へ出る長さ。端の面と同じ位置だと、角度によってちらつく
/** 弦の溝を切ったナット。lows = 弦ごとの下の面（溝の底）、xs・gauges = 弦の位置と太さ。溝の深さは弦の太さの半分ほど。指板の下まで通して、指板の端を隠す */
export function slottedNut(b, { top, front, width, deep, lows, xs, gauges, color, finish }) {
  const half = width / 2 - 0.00015; // 指板の横の面と重ねない
  const high = (i) => lows[i] + gauges[i] * 0.6;
  const line = [[-half, 0.015 - BOARD_DEEP], [half, 0.015 - BOARD_DEEP], [half, high(xs.length - 1) - 0.0005], [half - 0.0006, high(xs.length - 1)]];
  for (let i = xs.length - 1; i >= 0; i--) {
    const r = gauges[i] / 2 + 0.00012;
    const low = lows[i];
    line.push([xs[i] + r, high(i)], [xs[i] + r * 0.8, low + r * 0.35], [xs[i], low - 0.0001], [xs[i] - r * 0.8, low + r * 0.35], [xs[i] - r, high(i)]);
  }
  line.push([-half + 0.0006, high(0)], [-half, high(0) - 0.0005]);
  // 断面を x と高さで描き、弦の向きへ伸ばす
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(line.map(([x, z]) => new THREE.Vector2(x, z))), { depth: deep, bevelEnabled: false });
  b.add(g.rotateX(PI / 2).translate(0, top + NUT_PAST, front), color, { finish });
}
/** ロック式のナットの奥行きと、その上で弦が下がる量 */
export const NUT_LOCK = { deep: 0.0152, fall: 0.0012 };
/** 選んだナットを描く。pick は guitar_choice.js の NUTS */
export function chosenNut(b, pick, nut) {
  if (pick.lock) return; // guitar_build.js が、ヘッドの高さを決めた後に描く
  if (pick.roller) rollerNut(b, nut);
  else slottedNut(b, { ...nut, color: pick.hex, finish: pick.finish });
}
/** ローラー。弦ごとの溝の両脇に、小さい鋼の玉が2組並ぶ */
function rollerNut(b, { top, front, width, deep, lows, xs, gauges, metal }) {
  slottedNut(b, { top, front, width, deep, lows, xs, gauges, color: metal, finish: 'metal' });
  const t = bridgeTools(b, metal);
  const [near, far] = [top + 0.0003 - deep, top + 0.0003];
  xs.forEach((x, i) => {
    const z = front + lows[i] + gauges[i] * 0.6;
    const r = Math.min(0.00095, deep * 0.24);
    const out = gauges[i] / 2 + r * 0.9;
    b.add(new THREE.PlaneGeometry(out * 2 + r * 1.6, deep * 0.8).translate(x, (near + far) / 2, z + 0.00006), DARK);
    for (const side of [-1, 1]) for (const k of [0.3, 0.7]) t.add(sphere(V(x + side * out, near + (far - near) * k, z), r, r, r, 8, 6), t.dim(-0.1));
    if (i < xs.length - 1) t.block(0.0003, deep, (x + xs[i + 1]) / 2, (near + far) / 2, z - 0.001, z + 0.00008, t.dim(0.55)); // 部品の継ぎ目
  });
}
/** ロック式。弦2本ずつを、六角穴のボルトで締める3つの押さえが並ぶ */
export function lockNut(b, { top, front, width, lows, xs, gauges, mm, metal }) {
  const low = Math.min(...lows);
  const t = bridgeTools(b, metal);
  const { deep, fall } = NUT_LOCK;
  const half = width / 2 - 0.00015;
  const [near, far] = [top - 0.0032, top + deep]; // 指板の側は、ふつうのナットと同じ所から
  const floor = front + 0.0045;
  const face = (y) => front + low - Math.max(0, y - top) / deep * fall; // 弦の載る面
  const side = new THREE.Shape().moveTo(near, floor).lineTo(near, face(top) - 0.0009).lineTo(near + 0.0014, face(top)).lineTo(top, face(top)).lineTo(far, face(far)).lineTo(far, floor).closePath();
  t.add(new THREE.ExtrudeGeometry(side, { depth: half * 2, bevelEnabled: false }).rotateX(PI / 2).rotateZ(PI / 2).translate(-half, 0, 0));
  // 弦の間に立つ低い山が、弦の位置を決める
  const edges = [-half, ...xs.slice(1).map((x, i) => (x + xs[i]) / 2), half];
  for (let i = 0; i < edges.length; i++) {
    const wide = i && i < edges.length - 1 ? (xs[1] - xs[0]) * 0.34 : 0.0022;
    const x = edges[i] + (i ? i < edges.length - 1 ? 0 : -wide / 2 : wide / 2);
    t.block(wide, 0.0026, x, near + 0.0027, face(top) - 0.0004, face(top) + 0.0012);
    t.block(wide, 0.0022, x, far - 0.0013, face(far) - 0.0004, face(far) + 0.0012);
  }
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const x = (xs[i] + xs[i + 1]) / 2;
    const wide = (xs[i + 1] - xs[i]) * 1.62;
    const from = near + 0.0046;
    const to = far - 0.0027;
    const high = Math.max(...[i, i + 1].map((n) => lows[n] - low + gauges[n]));
    const pad = new THREE.Shape().moveTo(-wide / 2, 0).lineTo(wide / 2, 0).lineTo(wide / 2, 0.0016).quadraticCurveTo(0, 0.0034, -wide / 2, 0.0016).closePath(); // 上の面はゆるい山
    t.add(new THREE.ExtrudeGeometry(pad, { depth: to - from, bevelEnabled: false, curveSegments: 8 }).rotateX(PI / 2).translate(x, to, face((from + to) / 2) + high * 0.75));
    const cap = face((from + to) / 2) + high * 0.75 + 0.0022;
    const r = Math.min(3.6 * mm, 0.0037);
    const y = (from + to) / 2;
    t.stud(r, x, y, cap, cap + 0.0032, undefined, 24);
    t.stud(r * 0.86, x, y, cap + 0.0032, cap + 0.0035, undefined, 24);
    b.add(new THREE.CircleGeometry(r * 0.56, 6).translate(x, y, cap + 0.0036), DARK);
  }
}
