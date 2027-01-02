/* 楽器の3D: ネジと、金具を描く道具。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { METALS, OIL } from './guitar_paint.js';
import { HARDWARE, darker, box, V, cylinder, PI } from './face_shapes.js';
import { roundPlate, circle, flatMesh } from './guitar_geometry.js';

/*
 * ----- ブリッジとサドル（寄って見るとき = 楽器シミュレーターとギャラリーの大きい表示） -----
 * 実物の部品の写真に合わせ、弦を1本ずつ受ける駒・調整ネジ・バネまで描く。
 * 高さは胴の面（front）から測る。弦の下の面が front + 0.023 なので、駒の上はそこにそろえる
 */
export const BRASS = '#c9a55c';
// 弦の端の玉の色。ダダリオの色分けで、太い弦から: 真鍮、赤、黒、緑、紫、銀
const BALL_COLORS = ['#c9a04a', '#c4342c', '#2b292e', '#2e9b55', '#7a4bb3', '#d4d7dd'];
/** i 本目（太い弦が 0）の玉の色。6本と12本の組だけ色を分け、ベースは真鍮 */
export const ballColor = (i, count) => (count === 6 ? BALL_COLORS[i] : count === 12 ? BALL_COLORS[Math.floor(i / 2)] : BRASS);
/** ボールエンド。左右に穴が通った短い筒で、外周の溝に弦を一周掛ける。中心が原点、m = 1mm。返り値は [形, 色, 質感] */
export function ballEnd(m, color, round = 18) {
  const spool = [[0.8, -1.4], [1.9, -1.4], [1.9, -0.45], [1.45, -0.2], [1.45, 0.2], [1.9, 0.45], [1.9, 1.4], [0.8, 1.4], [0.8, -1.4]]; // 最後の点で穴の内側の壁を張る。穴は向こうが見える
  return [
    [new THREE.LatheGeometry(spool.map(([r, h]) => new THREE.Vector2(r * m, h * m)), round).rotateZ(-Math.PI / 2), color, 'metal'],
    [new THREE.TorusGeometry(1.65 * m, 0.22 * m, 5, round).rotateY(Math.PI / 2), '#c9ccd2', 'metal'],
  ];
}
export function bridgeTools(b, metal) {
  const add = (geo, hex = metal) => b.add(geo, hex, { finish: 'metal' });
  const dim = (k) => darker(metal, k);
  return {
    add, dim,
    plate: (w, h, r, x, y, z0, z1, hex) => add(roundPlate(w, h, Math.min(r, w / 2, h / 2), z1 - z0, x, y, z0), hex),
    block: (w, h, x, y, z0, z1, hex) => add(box(w, h, z1 - z0, V(x, y, (z0 + z1) / 2)), hex),
    barX: (r, len, x, y, z, hex, seg = 12) => add(cylinder(r, r, len, V(), seg).rotateZ(PI / 2).translate(x, y, z), hex),
    barY: (r, len, x, y, z, hex, seg = 8) => add(cylinder(r, r, len, V(x, y, z), seg), hex),
    stud: (r, x, y, z0, z1, hex, seg = 16) => add(cylinder(r, r, z1 - z0, V(), seg).rotateX(PI / 2).translate(x, y, (z0 + z1) / 2), hex),
    dot: (r, x, y, z, hex) => b.add(circle(r, x, y, z, 8), hex),
    /** バネを巻いたオクターブ調整のネジ。y0 = 駒の側、y1 = 頭の側（胴の端の側） */
    screw(x, y0, y1, z) {
      const len = y0 - y1;
      if (len <= 0.002) return;
      this.barY(0.0009, len, x, (y0 + y1) / 2, z, dim(0.15), 6);
      const coils = Math.floor((len - 0.003) / 0.0022);
      for (let i = 0; i < coils; i++) this.barY(0.0019, 0.0011, x, y0 - 0.0015 - i * 0.0022, z, i % 2 ? metal : dim(0.1), 6);
      this.barY(0.0024, 0.0024, x, y1, z, metal, 8);
    },
  };
}
/** 平らな丸い頭の柱の頭。端から端まで溝が通る。t = bridgeTools、z = 頭の下の面、turn = 溝の向き */
export function headStud(t, x, y, z, r, turn) {
  t.stud(r, x, y, z, z + 0.0018, undefined, 36);
  const open = Math.asin(0.0008 / r);
  for (const half of [0, PI]) {
    const lid = new THREE.Shape();
    lid.absarc(0, 0, r, open, PI - open, false).closePath();
    t.add(new THREE.ExtrudeGeometry(lid, { depth: 0.0011, bevelEnabled: true, bevelSize: 0.0003, bevelThickness: 0.0003, bevelOffset: -0.0003, bevelSegments: 2, curveSegments: 28 })
      .rotateZ(half + PI / 2 + turn).translate(x, y, z + 0.0018));
  }
  t.add(new THREE.PlaneGeometry(0.0015, r * 1.9).rotateZ(turn).translate(x, y, z + 0.0019), t.dim(0.45));
}
/*
 * ----- 部品を留めるネジの色 -----
 * ScrewColor は、部品ごとの色（0 パーツと同じ, 1 銀, 2 金, 3 黒）を4進数の1桁ずつにまとめた番号。桁の順は SCREW_PARTS。
 * 4 オイルスリックは後から足したので、その上に部品ごとの1ビットで持つ（前に保存した番号の意味を変えない）
 */
/** ピックアップと枠（エスカッション）を留めるネジ。組み立てモードで後から締めるので、別の部品にする */
export function mountScrew(b, draw) {
  const before = b.part('pscrew');
  draw();
  b.part(before);
}
/** ネックのプレート・ペグ・ブリッジ・ピン・ふたのネジ。部品とは別にして、色を選んでから締められるようにする。part = 今の部品の名前 → ネジの部品 */
const OWN = { bolt: 'nscrew', peg: 'gscrew', bridge: 'bscrew', pin: 'ascrew', lid: 'screw', pickup: 'pscrew' };
export function heldScrew(b, draw) {
  const name = OWN[b.partNow?.()];
  if (!name) return draw();
  const before = b.part(name);
  draw();
  b.part(before);
}
/*
 * ----- 部品ごとの金具の色 -----
 * Metals は部品（HARDWARE）ごとの色を6進数の1桁ずつにまとめた番号。0 = 「パーツの色」のまま、1〜5 = METALS
 */
export const hardwareOf = (value, part) => Math.floor(value / 6 ** HARDWARE.indexOf(part)) % 6;
export const withHardware = (value, part, color) => value + (color - hardwareOf(value, part)) * 6 ** HARDWARE.indexOf(part);
export const hardwareColors = (value) => Object.fromEntries(HARDWARE.filter((part) => hardwareOf(value, part)).map((part) => [part, METALS[hardwareOf(value, part) - 1]]));
export const SCREW_PARTS = ['neck', 'peg', 'pickup', 'guard', 'bridge', 'pin'];
const HELD = { pscrew: 'pickup', nscrew: 'neck', gscrew: 'peg', bscrew: 'bridge', ascrew: 'pin', bolt: 'neck', screw: 'guard', lid: 'guard', jack: 'guard', switch: 'guard' }; // ピックガードと同じ工程で留める部品
const OIL_BITS = SCREW_PARTS.length * 2;
const WHITE_BITS = OIL_BITS + SCREW_PARTS.length; // 5 白は、さらに上の1ビット
export const screwColorOf = (value, part) => { const i = SCREW_PARTS.indexOf(part); return (value >> (WHITE_BITS + i)) & 1 ? 5 : (value >> (OIL_BITS + i)) & 1 ? 4 : (value >> (i * 2)) & 3; };
export const withScrewColor = (value, part, color) => { const i = SCREW_PARTS.indexOf(part); const [oil, white] = [1 << (OIL_BITS + i), 1 << (WHITE_BITS + i)]; return (value & ~(3 << (i * 2)) & ~oil & ~white) | (color === 5 ? white : color === 4 ? oil : color << (i * 2)); };
/** builder に選んだ色を持たせる。used には、ネジを描いた部品の名前が入る */
export function paintScrews(b, value) {
  b.screws = { hex: Object.fromEntries(SCREW_PARTS.map((part) => [part, [null, ...METALS.slice(0, 3), OIL, '#f4f2ee'][screwColorOf(value, part)]])), used: new Set() };
}
/** 今の部品を留めるネジの色。選んでいなければ hex のまま */
export function fastener(b, hex) {
  if (!b.screws) return hex;
  const now = b.partNow();
  const part = HELD[now] || now;
  b.screws.used.add(part);
  return b.screws.hex[part] || hex;
}
/** すり割りのネジの頭（ポールピースと枠のネジ） */
export function slotScrew(b, x, y, z, r, hex, turn = 0.6, seg = 8) {
  b.add(circle(r, x, y, z, b.near ? Math.max(seg, 18) : seg), hex); // 寄って見ると、辺の少ない円は角が見える
  b.add(new THREE.PlaneGeometry(r * 1.5, r * 0.24).rotateZ(turn).translate(x, y, z + 0.0004), darker(hex, 0.25), { finish: 'metal' }); // 溝は控えめに
}
/** 丸く盛り上がった頭に、プラスの溝のあるネジ。z = 頭の縁の高さ。面は胴の中へ隠れる裏を作らない */
export function domeScrew(b, x, y, z, r, own, turn, detail, holds = true) { // holds = false は、部品を留めていないネジ
  if (holds && OWN[b.partNow?.()]) return heldScrew(b, () => domeScrew(b, x, y, z, r, own, turn, detail));
  const hex = holds ? fastener(b, own) : own;
  const round = detail > 2 ? 10 : 8;
  const line = (detail > 2 ? [[1, -0.12], [0.93, 0.08], [0.6, 0.25], [0, 0.32]] : [[1, 0], [0.62, 0.24], [0, 0.32]]).map(([a, h]) => new THREE.Vector2(a * r, h * r));
  b.add(new THREE.LatheGeometry(line, round).rotateX(PI / 2).translate(x, y, z), hex, { finish: 'metal' });
  const cross = [0, PI / 2].flatMap((more) => { // 溝は頭の丸みに沿って、中央から4方へ下がる
    const [c, s] = [Math.cos(turn + more), Math.sin(turn + more)];
    const at = (a, w, h) => [x + (a * c - w * s) * r, y + (a * s + w * c) * r, z + h * r];
    const w = 0.11;
    return [[0, 1], [-1, 0]].flatMap(([from, to]) => {
      const q = [[from, -w], [to, -w], [to, w], [from, w]].map(([e, v]) => at(e * 0.6, v, e ? 0.27 : 0.35));
      return [...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]];
    });
  });
  b.add(flatMesh(cross), '#26262b', { finish: 'plastic' });
}
/** ネジ山の付いた軸の断面 [[半径, 深さ]…]（mm）。long = 頭の下からの長さ、sharp = 先のとがった木ネジ。山の間隔は実物の約2倍にして、面の数を抑える */
export function threads(r, long, sharp = false, pitch = 1.06) {
  const n = Math.max(1, Math.floor((long - (sharp ? 2.5 : 0.4)) / pitch)), low = r - 0.34;
  return [[0, -long], [sharp ? 0.4 : low, sharp ? 0.4 - long : -long], ...Array.from({ length: n }, (_, i) => [[low, -(n - i) * pitch], [r, -(n - i - 0.5) * pitch]]).flat(), [low, 0]];
}
