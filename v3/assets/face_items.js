/*
 * =====================================================================
 *  assets/face_items.js — 顔メーカーの楽器と持ち物（three.js）
 * =====================================================================
 *  形はすべてコードで作る。楽器はどのメーカーの形もまねない一般的な形にする。
 *  楽器の色と形は parts の gt* / ba* / kb*（assets/face_parts.js）。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { FaceParts, V, PI, lerp, paint, meshOf, builder, sphere, limb, lathe, tube, box, grid, darker, outline, slab, cylinder, rod } from './face_shapes.js';

const COLORS = FaceParts.INSTRUMENT_COLORS;
const SUNBURST = 11;
const METAL = '#c3c8d2';
const DARK = '#2c2a30';
const MAPLE = '#d9ae72';
const ROSE = '#4f332a';
const PICKGUARDS = ['#f4f2ee', '#2b2b30', '#f0dfb4', '#d13f3c', '#2f5fae', '#7fc4e3', '#4f9a63', '#f1c232', '#ea8fb2', '#8a62c0', '#8a4b2a', '#e9b8a0'];
const flat = (shape, z) => new THREE.ShapeGeometry(shape, 4).translate(0, 0, z);
const circle = (r, x, y, z, segments = 16) => new THREE.CircleGeometry(r, segments).translate(x, y, z);

/*
 * ----- ギターとベースの胴の形 -----
 * 原点が胴の中心、+y がネックの側、-x が低い弦の側。pts = 輪郭（sharp なら角を残す）。
 * depth 厚み、arch 表面のふくらみ、binding 縁取り [色, 内側の大きさ]、holes 左右の穴、pickups [種類, y, x]、
 * bridge 弦を支える位置の y、neck 付け根の y、length ネックの長さ、knobs つまみ [x, y]、plate 大きいピックガード、guard1 小さいピックガード
 */
const F_PLATE = [[-0.11, 0.09], [0.06, 0.1], [0.07, -0.01], [0.13, -0.07], [0.1, -0.14], [0.0, -0.13], [-0.08, -0.06], [-0.11, 0.0]];
const GUITARS = [
  { pts: [[0, -0.2], [0.13, -0.19], [0.18, -0.1], [0.13, 0.0], [0.13, 0.07], [0.17, 0.19], [0.105, 0.17], [0.05, 0.11], [-0.05, 0.11], [-0.09, 0.2], [-0.16, 0.23], [-0.14, 0.09], [-0.125, 0.0], [-0.185, -0.1], [-0.13, -0.19]],
    pickups: [['single', 0.065], ['single', 0.0], ['slant', -0.065]], bridge: -0.11, knobs: [[0.075, -0.105], [0.11, -0.135], [0.13, -0.085]], plate: F_PLATE },
  { pts: [[0, -0.2], [0.14, -0.19], [0.17, -0.1], [0.12, 0.01], [0.13, 0.08], [0.11, 0.105], [0.05, 0.075], [0.04, 0.14], [-0.04, 0.16], [-0.12, 0.14], [-0.14, 0.08], [-0.115, 0.01], [-0.17, -0.1], [-0.14, -0.19]],
    depth: 0.044, pickups: [['single', 0.05], ['slant', -0.08]], bridge: -0.1, control: [0.1, -0.1, 0.038, 0.13], knobs: [[0.1, -0.075], [0.1, -0.12]] },
  { pts: [[0, -0.22], [0.15, -0.2], [0.19, -0.1], [0.13, 0.02], [0.13, 0.09], [0.1, 0.14], [0.055, 0.115], [0.035, 0.17], [-0.06, 0.18], [-0.13, 0.135], [-0.135, 0.06], [-0.118, 0.015], [-0.198, -0.1], [-0.15, -0.2]],
    depth: 0.07, arch: true, binding: ['#f1e3bd', 0.91], pickups: [['hum', 0.055], ['hum', -0.035]], bridge: -0.095, tail: true, knobs: [[0.085, -0.11], [0.135, -0.09], [0.095, -0.16], [0.145, -0.14]] },
  { pts: [[0.02, -0.22], [0.165, -0.24], [0.22, -0.14], [0.13, -0.03], [0.11, 0.07], [0.165, 0.14], [0.095, 0.185], [0.045, 0.12], [-0.055, 0.13], [-0.13, 0.245], [-0.195, 0.19], [-0.165, 0.065], [-0.21, -0.02], [-0.19, -0.15], [-0.09, -0.185]],
    pickups: [['wide', 0.055], ['wide', -0.06]], bridge: -0.115, length: 0.37, knobs: [[0.12, -0.13], [0.15, -0.17]], control: [-0.11, 0.105, 0.03, 0.08], plate: [[-0.14, 0.14], [-0.02, 0.1], [0.075, 0.1], [0.085, -0.02], [0.05, -0.12], [-0.08, -0.13], [-0.15, -0.02]] },
  { pts: [[0.005, -0.16], [0.11, -0.17], [0.14, -0.095], [0.11, -0.02], [0.105, 0.045], [0.125, 0.125], [0.075, 0.135], [0.04, 0.09], [-0.04, 0.095], [-0.085, 0.155], [-0.135, 0.14], [-0.12, 0.055], [-0.13, -0.015], [-0.13, -0.11], [-0.065, -0.145]],
    pickups: [['lean', 0.04], ['lean', -0.04]], bridge: -0.09, neck: 0.09, length: 0.27, knobs: [[0.085, -0.1], [0.1, -0.135]], control: [-0.095, 0.075, 0.022, 0.06], plate: [[-0.09, 0.09], [0.05, 0.09], [0.09, 0.0], [0.11, -0.05], [0.07, -0.07], [0.02, -0.06], [-0.08, -0.03]] },
  { pts: [[0, -0.235], [0.16, -0.22], [0.23, -0.11], [0.16, 0.015], [0.2, 0.13], [0.135, 0.21], [0.055, 0.135], [-0.055, 0.135], [-0.135, 0.21], [-0.2, 0.13], [-0.16, 0.015], [-0.23, -0.11], [-0.16, -0.22]],
    depth: 0.072, binding: ['#f1e3bd', 0.93], holes: true, pickups: [['hum', 0.055], ['hum', -0.04]], bridge: -0.1, tail: true, knobs: [[0.12, -0.12], [0.17, -0.1], [0.11, -0.17], [0.16, -0.15]], plate: [[0.05, 0.08], [0.11, 0.05], [0.12, -0.02], [0.15, -0.06], [0.09, -0.08], [0.05, -0.04]] },
  { pts: [[0, -0.2], [0.125, -0.185], [0.155, -0.1], [0.11, -0.025], [0.095, 0.05], [0.185, 0.2], [0.075, 0.13], [0.04, 0.085], [-0.04, 0.085], [-0.075, 0.13], [-0.19, 0.21], [-0.095, 0.05], [-0.11, -0.025], [-0.155, -0.1], [-0.125, -0.185]], sharp: true,
    depth: 0.034, pickups: [['hum', 0.035], ['hum', -0.055]], bridge: -0.11, tail: true, knobs: [[0.085, -0.11], [0.12, -0.085], [0.09, -0.16], [0.125, -0.14]] },
  { pts: [[-0.04, 0.16], [0.04, 0.16], [0.08, 0.04], [0.235, -0.25], [0.135, -0.27], [0, -0.11], [-0.135, -0.27], [-0.235, -0.25], [-0.08, 0.04]], sharp: true,
    pickups: [['hum', 0.075], ['hum', 0.012]], bridge: -0.035, neck: 0.13, knobs: [[0.1, -0.12], [0.13, -0.17], [0.16, -0.22]], plate: [[-0.05, 0.13], [0.05, 0.13], [0.11, -0.06], [0.04, -0.05], [-0.05, -0.04], [-0.08, 0.03]] },
  { pts: [[-0.05, 0.145], [0.06, 0.12], [0.095, 0.035], [0.235, -0.21], [0.12, -0.245], [0.025, -0.11], [-0.135, -0.185], [-0.16, -0.13], [-0.09, 0.0], [-0.235, 0.215], [-0.175, 0.235]], sharp: true,
    pickups: [['hum', 0.065], ['hum', -0.015]], bridge: -0.065, neck: 0.11, knobs: [[0.09, -0.11], [0.12, -0.155], [0.15, -0.2]], plate: [[-0.16, 0.18], [0.03, 0.09], [0.075, -0.04], [0.03, -0.075], [-0.06, -0.04], [-0.05, 0.02]] },
  { pts: [[0, -0.21], [0.13, -0.2], [0.185, -0.11], [0.135, -0.005], [0.125, 0.06], [0.145, 0.135], [0.105, 0.145], [0.05, 0.1], [-0.05, 0.11], [-0.1, 0.165], [-0.16, 0.175], [-0.152, 0.085], [-0.135, 0.01], [-0.19, -0.1], [-0.135, -0.2]],
    arch: true, binding: ['#d9a86a', 0.94], pickups: [['hum', 0.045], ['hum', -0.045]], bridge: -0.105, knobs: [[0.09, -0.11], [0.125, -0.14]], plate: [[-0.07, 0.085], [0.06, 0.09], [0.09, -0.01], [0.12, -0.08], [0.07, -0.11], [-0.06, -0.02]] },
  { pts: [[0, -0.25], [0.165, -0.23], [0.22, -0.11], [0.13, 0.015], [0.15, 0.13], [0.11, 0.195], [0, 0.215], [-0.11, 0.195], [-0.15, 0.13], [-0.13, 0.015], [-0.22, -0.11], [-0.165, -0.23]],
    depth: 0.1, acoustic: true, binding: ['#f1e3bd', 0.94], pickups: [], bridge: -0.11, knobs: [], plate: [[0.02, 0.05], [0.09, 0.03], [0.11, -0.05], [0.07, -0.085], [0.03, -0.075]] },
  // 曲線の形（下の fromCurves）。座標は絵のまま持つ
  { curves: {
      scale: 0.8,
      body: 'M 0 -196 L -40 -222 C -90 -210 -124 -236 -153 -271 C -174 -256 -186 -230 -184 -200 C -180 -156 -151 -126 -151 -80 C -151 -34 -202 -2 -224 58 C -238 96 -238 138 -222 180 C -198 246 -124 316 0 316 C 124 316 200 246 224 180 C 240 136 240 88 222 42 C 200 -14 150 -40 150 -88 C 150 -122 177 -148 177 -180 C 177 -196 171 -206 161 -214 C 130 -178 82 -172 42 -190 Z',
      guardLarge: 'M 42 -180 C 84 -160 130 -166 161 -198 C 169 -188 171 -176 168 -164 C 161 -138 141 -120 141 -88 C 141 -60 150 -42 161 -26 L 66 24 L 46 -40 Z',
      guardSmall: 'M -90 -88 C -120 -84 -140 -64 -144 -38 C -146 -12 -134 14 -116 30 C -100 4 -88 -30 -86 -60 C -85 -74 -86 -84 -90 -88 Z',
      pickups: [[-67, -153, 134, 64], [-67, -15, 134, 64]],
      bridge: [-62, 72, 124, 18],
      tail: [-68, 128, 136, 24],
      knobs: [[105, 60, 15], [156, 154, 15], [176, 56, 7]],
    },
    frame: '#efe4c2', neck: 0.13, length: 0.34 },
  { pts: [[0, -0.26], [0.17, -0.24], [0.235, -0.14], [0.2, -0.025], [0.14, 0.035], [0.15, 0.1], [0.145, 0.15], [0.1, 0.16], [0.052, 0.12], [0.036, 0.19], [-0.07, 0.21], [-0.16, 0.17], [-0.175, 0.095], [-0.14, 0.035], [-0.205, -0.025], [-0.235, -0.14], [-0.17, -0.24]],
    depth: 0.096, binding: ['#f6ecd0', 0.89], holes: true, pickups: [['hum', 0.06], ['hum', -0.045]], bridge: -0.105, length: 0.37, trapeze: true, knobs: [[0.13, -0.11], [0.175, -0.1], [0.14, -0.17], [-0.14, 0.09]],
    guard1: [[0.045, 0.075], [0.11, 0.06], [0.125, 0.0], [0.1, -0.055], [0.05, -0.035]] },
];
const BASSES = [
  { pts: [[0, -0.22], [0.14, -0.22], [0.19, -0.11], [0.12, 0.0], [0.12, 0.08], [0.16, 0.2], [0.1, 0.18], [0.04, 0.11], [-0.05, 0.11], [-0.1, 0.23], [-0.17, 0.27], [-0.14, 0.11], [-0.13, -0.01], [-0.2, -0.12], [-0.14, -0.22]],
    pickups: [['half', 0.012, -0.026], ['half', -0.022, 0.026]], bridge: -0.14, knobs: [[0.09, -0.115], [0.125, -0.14]], plate: [[-0.12, 0.12], [0.04, 0.1], [0.07, 0.02], [0.13, -0.08], [0.14, -0.16], [0.08, -0.15], [0.02, -0.07], [-0.08, -0.06], [-0.11, 0.0]] },
  { pts: [[0.02, -0.22], [0.16, -0.25], [0.215, -0.15], [0.11, -0.025], [0.095, 0.065], [0.15, 0.155], [0.085, 0.185], [0.03, 0.11], [-0.05, 0.12], [-0.11, 0.265], [-0.185, 0.225], [-0.145, 0.08], [-0.205, -0.035], [-0.195, -0.165], [-0.09, -0.195]],
    pickups: [['thin', 0.0], ['thin', -0.09]], bridge: -0.145, control: [0.115, -0.13, 0.036, 0.16], knobs: [[0.115, -0.085], [0.115, -0.13], [0.115, -0.175]], plate: [[-0.14, 0.16], [-0.02, 0.1], [0.05, 0.09], [0.055, -0.03], [0.03, -0.075], [-0.05, -0.02], [-0.07, 0.04]] },
  { pts: [[0, -0.225], [0.15, -0.215], [0.205, -0.115], [0.13, -0.005], [0.125, 0.07], [0.145, 0.165], [0.09, 0.155], [0.04, 0.1], [-0.05, 0.11], [-0.09, 0.2], [-0.165, 0.215], [-0.155, 0.1], [-0.135, 0.0], [-0.215, -0.115], [-0.16, -0.215]],
    pickups: [['big', -0.075]], bridge: -0.15, control: [0.11, -0.13, 0.085, 0.12], knobs: [[0.095, -0.105], [0.135, -0.12], [0.11, -0.165]], plate: [[-0.1, 0.11], [0.03, 0.1], [0.1, 0.02], [0.1, -0.05], [0.02, -0.04], [-0.11, -0.07], [-0.13, 0.02]] },
  { pts: [[0, -0.25], [0.11, -0.23], [0.145, -0.145], [0.085, -0.045], [0.072, 0.01], [0.112, 0.075], [0.11, 0.135], [0.06, 0.17], [0, 0.165], [-0.06, 0.17], [-0.11, 0.135], [-0.112, 0.075], [-0.072, 0.01], [-0.085, -0.045], [-0.145, -0.145], [-0.11, -0.23]],
    arch: true, binding: ['#f1e3bd', 0.9], pickups: [['wide', 0.05], ['wide', -0.1]], bridge: -0.145, length: 0.42, trapeze: true, knobs: [[0.075, -0.175], [0.095, -0.13]], plate: [[0.03, 0.09], [0.09, 0.09], [0.08, 0.03], [0.06, -0.04], [0.04, -0.03]] },
  { pts: [[0, -0.2], [0.12, -0.21], [0.175, -0.13], [0.105, -0.02], [0.095, 0.065], [0.175, 0.205], [0.085, 0.16], [0.045, 0.09], [-0.045, 0.1], [-0.085, 0.2], [-0.185, 0.325], [-0.165, 0.165], [-0.105, 0.02], [-0.175, -0.11], [-0.12, -0.2]],
    depth: 0.05, strings: 5, pickups: [['soap', 0.005], ['soap', -0.08]], bridge: -0.14, knobs: [[0.085, -0.105], [0.105, -0.125], [0.125, -0.145], [0.145, -0.165]], plate: [[-0.1, 0.12], [-0.03, 0.09], [-0.06, -0.01], [-0.12, -0.09], [-0.13, -0.02]] },
  { pts: [[-0.055, 0.125], [0.045, 0.11], [0.095, 0.205], [0.12, 0.055], [0.175, -0.19], [0.085, -0.2], [0.045, -0.29], [-0.13, -0.245], [-0.12, -0.1], [-0.2, 0.15], [-0.11, 0.095]], sharp: true,
    through: true, pickups: [['soap', 0.0], ['soap', -0.085]], bridge: -0.145, knobs: [[0.095, -0.1], [0.13, -0.125], [0.165, -0.15]], plate: [[-0.19, 0.06], [-0.045, 0.1], [-0.045, -0.08], [-0.09, -0.04]] },
  { pts: [[0.008, -0.188], [0.1, -0.175], [0.158, -0.13], [0.155, -0.055], [0.108, 0.0], [0.098, 0.05], [0.118, 0.105], [0.178, 0.168], [0.125, 0.162], [0.062, 0.122], [0.026, 0.13], [-0.028, 0.092], [-0.045, 0.165], [-0.07, 0.24], [-0.112, 0.295], [-0.145, 0.22], [-0.165, 0.11], [-0.138, 0.005], [-0.155, -0.08], [-0.143, -0.14], [-0.08, -0.182]],
    round: true, pickups: [['soap', -0.022], ['soap', -0.09]], bridge: -0.148, neck: 0.085, knobs: [[0.098, -0.062], [0.128, -0.082], [0.082, -0.108], [0.128, -0.127], [0.1, -0.148]], plate: [[-0.1, 0.1], [-0.03, 0.08], [-0.05, -0.02], [-0.12, -0.05]] },
  { pts: [[0, -0.23], [0.15, -0.22], [0.2, -0.12], [0.135, -0.005], [0.135, 0.085], [0.17, 0.165], [0.135, 0.195], [0.05, 0.115], [-0.05, 0.115], [-0.11, 0.21], [-0.165, 0.215], [-0.165, 0.11], [-0.14, -0.005], [-0.205, -0.12], [-0.155, -0.22]],
    pickups: [['half', 0.02, -0.026], ['half', -0.014, 0.026], ['thin', -0.09]], bridge: -0.15, knobs: [[0.095, -0.1], [0.125, -0.13], [0.145, -0.165]], guard1: [[0.04, 0.085], [0.09, 0.05], [0.11, -0.01], [0.095, -0.06], [0.055, -0.03]], plate: [[-0.1, 0.11], [0.04, 0.1], [0.11, -0.03], [0.05, -0.05], [-0.1, -0.05]] },
];
const BASS_SCALE = 1.04;

/* ----- 曲線の形 ----- */
/** M・L・C・Z だけの d を THREE.Shape にする。k = 縮尺（絵の 1000 が 1。y は上下が逆） */
function curveShape(d, k) {
  const shape = new THREE.Shape();
  const u = k / 1000;
  for (const [, command, rest] of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const n = (rest.match(/-?[\d.]+/g) || []).map(Number);
    const at = (i) => [n[i] * u, -n[i + 1] * u];
    if (command === 'M') shape.moveTo(...at(0));
    if (command === 'L') shape.lineTo(...at(0));
    if (command === 'C') shape.bezierCurveTo(...at(0), ...at(2), ...at(4));
  }
  return shape;
}
/** 曲線の絵から、ほかの形と同じ項目を作る。部品の四角は [左, 上, 幅, 高さ]、丸は [x, y, 半径]（半径が小さいものは切り替えのレバー） */
function fromCurves(body) {
  const c = body.curves;
  const u = c.scale / 1000;
  const rect = ([x, y, w, h]) => ({ x: (x + w / 2) * u, y: -(y + h / 2) * u, w: w * u, h: h * u });
  body.pts = curveShape(c.body, c.scale).getPoints(8).map((p) => [p.x, p.y]);
  body.pickups = c.pickups.map((r) => { const p = rect(r); return ['box', p.y, p.x, p.w, p.h]; });
  body.bridge = rect(c.bridge).y;
  body.bridgeSize = rect(c.bridge);
  body.tail = c.tail ? rect(c.tail) : false;
  body.knobs = c.knobs.filter(([, , r]) => r >= 10).map(([x, y]) => [x * u, -y * u]);
  const lever = c.knobs.find(([, , r]) => r < 10);
  if (lever) body.lever = [lever[0] * u, -lever[1] * u];
}
for (const body of [...GUITARS, ...BASSES]) if (body.curves) fromCurves(body);

/** 胴の輪郭。曲線の形は絵の曲線のまま、ほかは点をつなぐ */
const bodyShape = (body) => (body.curves ? curveShape(body.curves.body, body.curves.scale) : outline(body.pts, !body.sharp));

/* ----- 胴の表。細かい網目にして、頂点の色でぼかしと木目を出す ----- */
/** 点から輪郭（折れ線）までの距離 */
function toEdge(poly, x, y) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j];
    const dx = poly[i][0] - ax;
    const dy = poly[i][1] - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2);
  }
  return Math.sqrt(best);
}
/** 輪郭の中を、一辺が size 以下の三角形に割る。隣り合う三角形は同じ辺を同じように割るので、すき間ができない */
function mesh2d(poly, size) {
  const points = poly.filter(([x, y], i) => { const [px, py] = poly[(i + poly.length - 1) % poly.length]; return Math.hypot(x - px, y - py) > 1e-5; });
  const contour = points.map(([x, y]) => new THREE.Vector2(x, y));
  const out = [];
  const long = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) > size;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  function split(a, b, c, depth) {
    const cut = [long(a, b), long(b, c), long(c, a)];
    const count = cut.filter(Boolean).length;
    if (!count || depth > 12) { out.push(a, b, c); return; }
    const next = (p, q, r) => split(p, q, r, depth + 1);
    if (count === 3) {
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);
      next(a, ab, ca); next(ab, b, bc); next(ca, bc, c); next(ab, bc, ca);
      return;
    }
    // 割る辺が ab（2本なら ab と bc）になるように回す
    let [p, q, r] = [a, b, c];
    let [x, y] = cut;
    for (let i = 0; i < 2 && !(x && (count === 1 || y)); i++) {
      [p, q, r] = [q, r, p];
      [x, y] = [cut[(i + 1) % 3], cut[(i + 2) % 3]];
    }
    const pq = mid(p, q);
    if (count === 1) { next(p, pq, r); next(pq, q, r); return; }
    const qr = mid(q, r);
    next(pq, q, qr); next(p, pq, qr); next(p, qr, r);
  }
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
    let [a, b, c] = [points[i], points[j], points[k]];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) [b, c] = [c, b];
    split(a, b, c, 0);
  }
  return out;
}
const smooth = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
/** 胴の表。height(x, y) = 高さ、color(x, y) = 色 */
function topFace(b, poly, size, height, color) {
  const corners = mesh2d(poly, size);
  const position = new Float32Array(corners.length * 3);
  const normal = new Float32Array(corners.length * 3);
  const seen = new Map();
  const colors = []; // 頂点の順
  corners.forEach(([x, y], i) => {
    const key = `${x.toFixed(5)},${y.toFixed(5)}`;
    let v = seen.get(key);
    if (!v) {
      const e = 0.004;
      const z = height(x, y);
      const n = V(-(height(x + e, y) - height(x - e, y)) / (2 * e), -(height(x, y + e) - height(x, y - e)) / (2 * e), 1).normalize();
      seen.set(key, (v = { z, n, c: color(x, y) }));
    }
    position.set([x, y, v.z], i * 3);
    v.n.toArray(normal, i * 3);
    colors.push(v.c);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  b.add(g, '#ffffff', { vertex: (i) => colors[i] });
}
/** 輪郭から width だけ内側までの帯（縁取り）。どこも同じ太さ */
function band(poly, width, z) {
  const points = poly.filter(([x, y], i) => { const [px, py] = poly[(i + poly.length - 1) % poly.length]; return Math.hypot(x - px, y - py) > 1e-4; });
  let area = 0;
  points.forEach(([x, y], i) => { const [nx, ny] = points[(i + 1) % points.length]; area += x * ny - nx * y; });
  const turn = area > 0 ? 1 : -1;
  const inner = points.map(([x, y], i) => {
    const [ax, ay] = points[(i + points.length - 1) % points.length];
    const [cx, cy] = points[(i + 1) % points.length];
    const l1 = Math.hypot(x - ax, y - ay);
    const l2 = Math.hypot(cx - x, cy - y);
    const n1 = [-(y - ay) / l1 * turn, (x - ax) / l1 * turn];
    const n2 = [-(cy - y) / l2 * turn, (cx - x) / l2 * turn];
    const scale = width / Math.max(0.45, 1 + n1[0] * n2[0] + n1[1] * n2[1]); // とがった角は伸ばしすぎない
    return [x + (n1[0] + n2[0]) * scale, y + (n1[1] + n2[1]) * scale];
  });
  const list = [];
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    const quad = turn > 0 ? [points[i], points[j], inner[j], points[i], inner[j], inner[i]] : [points[j], points[i], inner[i], points[j], inner[i], inner[j]];
    for (const [x, y] of quad) list.push(x, y, z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(list.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  return g;
}

const inside = (poly, x, y) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};
/** 胴の輪郭を細かい点にしたもの（はみ出しの判定と、しまの長さに使う） */
const edge = (body) => (body.curves ? body.pts : outline(body.pts, !body.sharp).getPoints(8).map((p) => [p.x, p.y]));
/** 直線 y = v（axis 1）か x = v（axis 0）が輪郭の中を通る区間の端を、小さい順に並べる */
function spans(poly, axis, v) {
  const out = [];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if ((a[axis] > v) !== (b[axis] > v)) out.push(a[1 - axis] + (b[1 - axis] - a[1 - axis]) * (v - a[axis]) / (b[axis] - a[axis]));
  }
  return out.sort((x, y) => x - y);
}
/** 小さいピックガードと、斜めの板の形（専用の形が無いもの） */
const SMALL = [[0.035, 0.07], [0.095, 0.035], [0.11, -0.04], [0.07, -0.09], [0.035, -0.05]];
const SLANT = [[-0.09, 0.1], [0.02, 0.1], [0.13, -0.06], [0.11, -0.12], [0.04, -0.06]];
/** ピックガードの点。胴からはみ出す点は、板の中心へ向かって胴の内側まで縮める */
function guardPoints(body, type) {
  const poly = edge(body).map(([x, y]) => [x * 0.95, y * 0.95]);
  const points = type === 2 ? body.plate || body.guard1 || SMALL : type === 1 ? body.guard1 || SMALL : SLANT;
  let cx = points.reduce((s, p) => s + p[0], 0) / points.length;
  let cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  if (!inside(poly, cx, cy)) [cx, cy] = [0, body.bridge + 0.05];
  return points.map(([x, y]) => {
    let px = x;
    let py = y;
    for (let i = 0; i < 16 && !inside(poly, px, py); i++) { px = cx + (px - cx) * 0.9; py = cy + (py - cy) * 0.9; }
    return [px, py];
  });
}
/** 中央ほど明るい色（サンバーストと深紅）[大きさ, 色]。先頭が縁の色 */
const BURSTS = { 11: [[1, '#4a2416'], [0.85, '#a4501f'], [0.63, '#eaa23b']], 12: [[1, '#34070d'], [0.9, '#7a0d18'], [0.68, '#b3182a']] };
/** 金具の色（銀・金・黒）。黒は、黒い胴や濃い指板の上でも形が分かる明るさにする */
const METALS = ['#c3c8d2', '#d2ab4c', '#55565f'];

/** ギターとベース。bass = true ならネックが長く、弦とつまみが少ない（5弦の形は5本） */
function stringed(p, bass, detail = 1) {
  const pre = bass ? 'ba' : 'gt';
  const body = (bass ? BASSES : GUITARS)[p[`${pre}Shape`]];
  const index = p[`${pre}Color`];
  const color = BURSTS[index] ? BURSTS[index][1][1] : COLORS[index];
  const metal = METALS[p[`${pre}Metal`]];
  const b = builder();
  const depth = body.depth || 0.056;
  const length = body.length || (bass ? 0.5 : 0.36); // 付け根から糸巻きの手前まで
  const base = body.neck || 0.11;
  const top = base + length;
  const rim = depth / 2 + (body.round ? 0.016 : 0.008); // 胴の表（面取りを含む）
  const front = rim + (body.arch ? 0.012 : 0);          // 部品をのせる面
  const poly = edge(body);
  const edgeColor = BURSTS[index] ? BURSTS[index][0][1] : color;
  const thick = body.round ? 0.016 : 0.008; // 面取り
  if (body.curves) {
    b.add(new THREE.ExtrudeGeometry(bodyShape(body), { depth, bevelEnabled: true, bevelSize: thick * 0.6, bevelThickness: thick, bevelSegments: detail, curveSegments: detail > 1 ? 14 : 5 }).translate(0, 0, -depth / 2), edgeColor);
  } else b.add(slab(bodyShape(body), depth, 0, thick), edgeColor);
  const binding = body.binding ? (1 - body.binding[1]) * 0.14 : 0;
  const bursts = BURSTS[index];
  const grain = p[`${pre}Grain`];
  const light = index === 0;
  /** 胴の表の色。縁から中央へなめらかに変え、杢目は弦と交わる向きの細くやわらかい横じま */
  const tone = new THREE.Color();
  const mid = bursts && new THREE.Color(bursts[1][1]);
  const center = bursts && new THREE.Color(bursts[2][1]);
  const rimColor = new THREE.Color(edgeColor);
  const stripe = new THREE.Color(light ? '#ffffff' : '#1c0a04');
  const surfaceColor = (x, y) => {
    if (bursts) {
      const t = (toEdge(poly, x, y) - binding) / 0.1;
      if (t < 0.5) tone.lerpColors(rimColor, mid, smooth(t * 2));
      else tone.lerpColors(mid, center, smooth(t * 2 - 1));
    } else tone.set(color);
    if (grain) {
      const wave = Math.sin((y + 0.007 * Math.sin(x * 31 + y * 9) + 0.003 * Math.sin(x * 83)) * PI * 2 / 0.042);
      const soft = smooth(0.5 + wave * 0.5) ** 2;
      tone.lerp(stripe, soft * (light ? 0.14 : bursts ? 0.28 : 0.2) * (0.7 + 0.3 * Math.sin(x * 19 + y * 23)));
    }
    return tone.clone();
  };
  const height = body.arch ? (x, y) => rim + 0.001 + 0.011 * smooth((toEdge(poly, x, y) - binding) / 0.07) : () => rim + 0.001;
  const fineness = detail > 1 ? 0.0075 : 0.015;
  if (bursts || grain || body.arch) topFace(b, poly, fineness, height, surfaceColor);
  if (binding) {
    b.add(band(poly, binding, rim + 0.0025), body.binding[0]);
  }
  const shrink = (body.binding ? body.binding[1] : 1) * 0.95;
  const area = poly.map(([x, y]) => [x * shrink, y * shrink - (1 - shrink) * 0.015]);
  if (body.through) b.add(box(0.075, 0.34, 0.004, V(0, -0.075, front + 0.005)), darker(color, 0.3));
  if (p[`${pre}Line`]) { // 中央を通る2本の線
    const c = index === 1 || index === 2 ? '#2b2b30' : '#f0e6c4';
    for (const x of [-0.02, 0.02]) {
      const y = spans(area, 0, x);
      if (y.length < 2) continue;
      const [low, high] = [y[0], y[y.length - 1]];
      b.add(box(0.014, high - low, 0.002, V(x, (high + low) / 2, front + 0.0085)), c);
    }
  }
  const acoustic = !bass && body.acoustic;
  if (acoustic) {
    b.add(circle(0.068, 0, 0.0, front + 0.009, 20), '#c9a06a');
    b.add(circle(0.056, 0, 0.0, front + 0.01, 20), DARK);
  }
  const guard = p[`${pre}Guard`];
  if (guard) {
    // 曲線の形の大・小は絵の曲線のまま使う。ほかは点を胴の内側へ寄せる
    const curve = body.curves && (guard === 2 ? body.curves.guardLarge : guard === 1 ? body.curves.guardSmall : null);
    const shape = curve ? curveShape(curve, body.curves.scale) : outline(guardPoints(body, guard), false);
    b.add(new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false, curveSegments: detail > 1 ? 14 : 5 }).translate(0, 0, front - 0.0015), PICKGUARDS[p[`${pre}GuardColor`]]);
  }
  if (body.holes) { // f の形の穴
    for (const s of [-1, 1]) {
      b.add(tube([V(s * 0.155, 0.04, front + 0.01), V(s * 0.135, 0.01, front + 0.01), V(s * 0.15, -0.04, front + 0.01), V(s * 0.128, -0.075, front + 0.01)], 0.008, false, 10), '#1d1418');
      b.add(box(0.032, 0.008, 0.006, V(s * 0.142, -0.012, front + 0.012)), '#1d1418');
    }
  }
  if (body.control) {
    const [x, y, w, h] = body.control;
    b.add(box(w, h, 0.004, V(x, y, front + 0.012)), metal);
  }
  for (const [x, y] of body.knobs) {
    b.add(new THREE.CylinderGeometry(0.016, 0.016, 0.018, 8).rotateX(PI / 2).translate(x, y, front + 0.022), metal);
    b.add(circle(0.008, x, y, front + 0.032, 8), DARK);
  }
  if (body.lever) b.add(rod(V(body.lever[0], body.lever[1] + 0.02, front + 0.012), V(body.lever[0] + 0.008, body.lever[1] - 0.012, front + 0.03), 0.006), metal);
  b.add(sphere(V(0, Math.min(...poly.map(([, y]) => y)), 0), 0.014, 0.014, 0.014, 6, 4), metal); // ストラップの留め具
  // ピックアップ
  const frame = body.frame || metal;
  for (const [kind, y, x = 0, wide, tall] of body.pickups) {
    const put = (w, h, c, z, dy = 0, turn = 0) => b.add(box(w, h, 0.008).rotateZ(turn).translate(x, y + dy, front + z), c);
    if (kind === 'box') { put(wide, tall, frame, 0.012); put(wide * 0.72, tall * 0.66, DARK, 0.016); for (const s of [-1, 1]) put(wide * 0.62, 0.005, metal, 0.02, s * tall * 0.16); }
    if (kind === 'single') put(0.086, 0.019, '#f4f1e6', 0.014);
    if (kind === 'slant') { put(0.105, 0.036, metal, 0.012, 0, -0.32); put(0.088, 0.022, DARK, 0.016, 0, -0.32); }
    if (kind === 'lean') { put(0.098, 0.03, metal, 0.012, 0, 0.36); put(0.084, 0.018, '#f4f1e6', 0.016, 0, 0.36); }
    if (kind === 'wide') { put(0.104, 0.04, metal, 0.012); put(0.09, 0.026, '#f4f1e6', 0.016); }
    if (kind === 'thin') put(0.098, 0.018, DARK, 0.015);
    if (kind === 'half') put(0.055, 0.032, DARK, 0.015);
    if (kind === 'big') { put(0.13, 0.072, metal, 0.012); put(0.11, 0.05, DARK, 0.016); }
    if (kind === 'soap') put(0.11, 0.036, DARK, 0.015);
    if (kind === 'hum') { put(0.108, 0.058, frame, 0.012); put(0.09, 0.04, DARK, 0.016); put(0.078, 0.005, metal, 0.02, 0.009); put(0.078, 0.005, metal, 0.02, -0.009); }
  }
  // ブリッジと弦を留める所。アームを付けるときは置き換える
  const bridge = body.bridge;
  const middle = spans(poly, 0, 0.001);
  const low = middle.length ? middle[0] : bridge - 0.08;
  let end = bridge;
  if (acoustic) {
    b.add(box(0.12, 0.028, 0.012, V(0, bridge, front + 0.012)), ROSE);
    for (let i = 0; i < 6; i++) b.add(sphere(V((i - 2.5) * 0.016, bridge - 0.006, front + 0.02), 0.005, 0.005, 0.005, 5, 4), metal);
  } else if (!bass && p.gtArm) {
    const roller = Math.max(low + 0.045, bridge - 0.062);
    end = roller;
    b.add(box(0.09, 0.016, 0.022, V(0, bridge, front + 0.016)), metal);
    b.add(new THREE.CylinderGeometry(0.02, 0.02, 0.115, 10).rotateZ(PI / 2).translate(0, roller, front + 0.028), metal);
    for (const s of [-1, 1]) b.add(box(0.018, 0.06, 0.032, V(s * 0.065, roller, front + 0.018)), metal);
    b.add(tube([V(0.066, roller, front + 0.038), V(0.115, roller + 0.01, front + 0.05), V(0.14, roller + 0.055, front + 0.048), V(0.135, roller + 0.095, front + 0.044)], 0.009, false, 12), metal);
    b.add(sphere(V(0.135, roller + 0.1, front + 0.044), 0.016, 0.022, 0.012, 8, 6), '#f4f1e6');
  } else {
    const size = body.bridgeSize || { w: bass ? 0.085 : 0.095, h: bass ? 0.045 : 0.02 };
    b.add(box(size.w, size.h, 0.016, V(0, bridge, front + 0.014)), metal);
    if (body.trapeze) {
      const bottom = low + 0.015;
      b.add(flat(outline([[-0.022, bridge - 0.03], [0.022, bridge - 0.03], [0.05, bottom], [-0.05, bottom]]), front + 0.012), metal);
      end = bridge - 0.04;
    } else if (body.tail?.w) {
      end = body.tail.y;
      b.add(box(body.tail.w, body.tail.h, 0.018, V(body.tail.x, end, front + 0.014)), metal);
    } else if (body.tail) {
      end = Math.max(low + 0.02, bridge - 0.045);
      b.add(rod(V(-0.058, end, front + 0.018), V(0.058, end, front + 0.018), 0.012), metal);
    }
  }
  // ネックと指板
  const board = p[`${pre}Neck`] ? ROSE : MAPLE;
  const strings = bass ? body.strings || 4 : 6;
  const width = strings === 5 ? 0.064 : 0.052;
  b.add(box(width, length, 0.03, V(0, base + length / 2, front - 0.012)), MAPLE);
  b.add(box(width - 0.004, length + 0.04, 0.012, V(0, base + length / 2 - 0.02, front + 0.009)), board);
  const frets = bass ? 8 : 6;
  for (let i = 1; i <= frets; i++) b.add(box(width - 0.004, 0.005, 0.003, V(0, top - length * i / (frets + 1), front + 0.016)), '#c3c8d2');
  // 糸巻きと、オリジナルの形の先
  const headColor = [MAPLE, color, '#1f1c22'][p[`${pre}Head`]];
  const headLength = bass ? 0.17 : 0.13;
  const headShape = bass
    ? [[-0.028, 0], [0.028, 0], [0.04, 0.09], [0.062, 0.15], [0.02, 0.172], [-0.045, 0.14]]
    : [[-0.028, 0], [0.028, 0], [0.052, 0.07], [0.028, 0.1], [0.05, 0.125], [-0.02, 0.132], [-0.05, 0.075]];
  b.add(slab(outline(headShape), 0.026, front - 0.012, 0.004).translate(0, top, 0), headColor);
  const sides = strings === 5 ? [[-1, 3], [1, 2]] : [[-1, strings / 2], [1, strings / 2]];
  for (const [s, pegs] of sides) {
    for (let i = 0; i < pegs; i++) {
      const y = top + headLength * (i + 0.7) / (pegs + 0.6);
      b.add(sphere(V(s * (bass ? 0.064 : 0.054), y, front - 0.012), bass ? 0.022 : 0.015, bass ? 0.017 : 0.012, 0.012, 6, 4), metal);
    }
  }
  for (let i = 0; i < strings; i++) {
    const x = (i - (strings - 1) / 2) * (bass ? 0.012 : 0.0075);
    b.add(box(bass ? 0.0045 : 0.0028, top + 0.03 - end, 0.002, V(x, (top + 0.03 + end) / 2, front + 0.024)), '#f4efe2');
  }
  const m = meshOf(b);
  const scale = bass ? BASS_SCALE : 1;
  if (bass) m.geometry.scale(scale, scale, 1);
  m.userData = { grip: (top - length * 0.42) * scale, strum: bridge + 0.065, front: front + 0.024, back: depth / 2 + 0.008 };
  return m;
}
/** detail = 2 は大きく映すとき（曲線と表の網目を細かくする） */
export const createGuitar = (p, detail) => stringed(p, false, detail);
export const createBass = (p, detail) => stringed(p, true, detail);

/* ----- キーボード。手前（弾く人の側）が -z ----- */
/* 0 = 軽い61鍵（左に短いレバー、液晶とボタンの列とパッド）、1 = 鍵盤の多いピアノ、2 = 肩掛け */
const KEYBOARDS = [{ w: 1.02, d: 0.25, h: 0.045, keys: 36, left: 0.085, right: 0.025 }, { w: 1.18, d: 0.31, h: 0.09, keys: 45, left: 0.03, right: 0.03 }, { w: 0.66, d: 0.17, h: 0.055, keys: 17, left: 0.03, right: 0.03, keytar: true }];
export function createKeyboard(p) {
  const type = KEYBOARDS[p.kbShape];
  const color = COLORS[p.kbColor];
  const panel = COLORS[p.kbPanel];
  const b = builder();
  const { w, d, h } = type;
  // u = 弾く人から見て左（負）から右（正）。弾く人は -z の側に立つので x は逆向き
  const put = (bw, bh, bd, u, y, z, c) => b.add(box(bw, bh, bd, V(-u, y, z)), c);
  const knob = (u, z, r = 0.014) => b.add(cylinder(r, r, 0.022, V(-u, h / 2 + 0.018, z), 8), METAL);
  if (p.kbColor === SUNBURST) {
    for (const [k, c] of [[1, '#4a2416'], [0.72, '#a4501f'], [0.42, '#e9a23b']]) put(w * k, h + (1 - k) * 0.004, d * (k + (1 - k) * 0.9), 0, 0, 0, c);
  } else put(w, h, d, 0, 0, 0, color);
  const start = -w / 2 + type.left;
  const span = w - type.left - type.right;
  const key = span / type.keys;
  put(span, 0.02, d * 0.52, start + span / 2, h / 2 + 0.008, -d * 0.2, '#fbfaf6');
  for (let i = 1; i < type.keys; i++) put(0.003, 0.003, d * 0.52, start + i * key, h / 2 + 0.019, -d * 0.2, '#b9b6b0');
  for (let i = 0; i < type.keys - 1; i++) if (![2, 6].includes(i % 7)) put(key * 0.56, 0.018, d * 0.31, start + (i + 1) * key, h / 2 + 0.026, -d * 0.095, DARK); // 黒鍵は2つと3つの並び
  const back = d * 0.27; // 操作面の中心
  if (p.kbShape === 0) {
    put(w - 0.02, 0.012, d * 0.38, 0, h / 2 + 0.006, back, panel);
    for (const s of [-1, 1]) put(0.035, h + 0.02, d + 0.006, s * (w / 2 - 0.006), 0.006, 0, darker(color, 0.25)); // 両端の枠
    put(0.016, 0.02, 0.07, -w / 2 + 0.043, h / 2 + 0.02, -d * 0.2, METAL);          // 音を曲げるレバー
    b.add(sphere(V(w / 2 - 0.043, h / 2 + 0.034, -d * 0.2 - 0.025), 0.016, 0.012, 0.016, 6, 4), '#8b919c');
    for (let i = 0; i < 2; i++) knob(-0.41 + i * 0.05, back + 0.02);
    for (let i = 0; i < 4; i++) { // 縦のスライダー
      put(0.006, 0.004, 0.066, -0.3 + i * 0.038, h / 2 + 0.014, back, '#8b919c');
      put(0.022, 0.018, 0.016, -0.3 + i * 0.038, h / 2 + 0.022, back + [0.018, -0.008, 0.006, -0.022][i], '#f4f1e6');
    }
    put(0.135, 0.012, 0.064, -0.055, h / 2 + 0.016, back + 0.004, '#141a24');       // 液晶
    put(0.115, 0.004, 0.046, -0.055, h / 2 + 0.023, back + 0.004, '#8ee6ff');
    for (let i = 0; i < 6; i++) put(0.026, 0.016, 0.028, 0.055 + i * 0.035, h / 2 + 0.016, back - 0.012, i === 2 ? '#f08a3c' : '#d9d6ce');
    for (let i = 0; i < 4; i++) put(0.042, 0.016, 0.034, 0.31 + (i % 2) * 0.055, h / 2 + 0.016, back + (i < 2 ? -0.02 : 0.022), '#9aa2b4'); // パッド
  } else {
    put(span, 0.012, d * 0.34, start + span / 2, h / 2 + 0.006, back + 0.01, panel);
    for (let i = 0; i < 6; i++) knob(-w * 0.36 + i * 0.058, back + 0.015);
    put(0.12, 0.012, 0.05, w * 0.12, h / 2 + 0.016, back + 0.012, '#8ee6ff');
    for (let i = 0; i < 4; i++) put(0.03, 0.014, 0.026, w * 0.25 + i * 0.042, h / 2 + 0.016, back + 0.012, '#d9d6ce');
    if (p.kbShape === 1) { // 両端の木の板
      for (const s of [-1, 1]) put(0.045, h + 0.055, d + 0.012, s * (w / 2 + 0.012), 0.018, 0, '#a8703f');
    }
  }
  if (type.keytar) { // 左に持ち手
    put(0.26, 0.04, 0.07, -w / 2 - 0.11, 0, 0.02, p.kbColor === SUNBURST ? '#a4501f' : color);
    b.add(sphere(V(w / 2 + 0.25, 0, 0.02), 0.04, 0.035, 0.045), panel);
  }
  const m = meshOf(b);
  m.userData = { keytar: !!type.keytar, top: h / 2 + 0.03, depth: d, width: w };
  return m;
}
/** キーボードのスタンド。高さ height の上にのせる（原点は床） */
export function createStand(type, w, height) {
  const b = builder();
  const c = '#4a4a55';
  const x = w * 0.36;
  if (type === 0) { // X の形
    for (const z of [-0.07, 0.07]) {
      b.add(rod(V(-x, 0, z), V(x, height, z), 0.018), c);
      b.add(rod(V(x, 0, z), V(-x, height, z), 0.018), c);
    }
  } else if (type === 1) { // 4本脚
    for (const sx of [-x, x]) for (const z of [-0.09, 0.09]) b.add(rod(V(sx * 1.1, 0, z * 1.6), V(sx, height, z), 0.018), c);
    for (const z of [-0.09, 0.09]) b.add(rod(V(-x, height, z), V(x, height, z), 0.016), c);
  } else { // Z の形
    for (const sx of [-x, x]) {
      b.add(rod(V(sx, 0.02, -0.14), V(sx, 0.02, 0.18), 0.018), c);
      b.add(rod(V(sx, 0.02, 0.18), V(sx, height, -0.09), 0.022), c);
      b.add(rod(V(sx, height, -0.11), V(sx, height, 0.13), 0.018), c);
    }
  }
  return meshOf(b);
}

/* ----- ドラムとマイク ----- */
export function createDrums() {
  const b = builder();
  const drum = (r, h, x, y, z, color, tilt = 0) => {
    b.add(new THREE.CylinderGeometry(r, r, h, 18).rotateX(tilt).translate(x, y, z), color);
    b.add(new THREE.CylinderGeometry(r * 0.94, r * 0.94, 0.008, 18).translate(0, h / 2 + 0.004, 0).rotateX(tilt).translate(x, y, z), '#f4efe6');
  };
  drum(0.24, 0.2, 0, 0.24, 0.62, '#d13f3c', PI / 2);
  drum(0.13, 0.12, -0.36, 0.52, 0.42, '#d13f3c');
  drum(0.11, 0.11, -0.13, 0.62, 0.6, '#d13f3c', -0.25);
  drum(0.11, 0.11, 0.14, 0.62, 0.6, '#d13f3c', -0.25);
  drum(0.15, 0.24, 0.42, 0.34, 0.42, '#d13f3c');
  for (const [x, y] of [[-0.36, 0.46], [0.42, 0.22]]) b.add(rod(V(x, 0, 0.42), V(x, y, 0.42), 0.014), METAL);
  for (const [x, y, z, r] of [[-0.66, 0.82, 0.5, 0.2], [0.68, 0.86, 0.46, 0.22], [-0.62, 0.62, 0.12, 0.13]]) {
    b.add(rod(V(x, 0, z), V(x, y, z), 0.012), METAL);
    b.add(new THREE.CylinderGeometry(r * 0.15, r, 0.022, 20).translate(x, y, z), '#e8c25a');
  }
  b.add(cylinder(0.16, 0.16, 0.05, V(0, 0.22, -0.02)), DARK);
  b.add(rod(V(0, 0, -0.02), V(0, 0.2, -0.02), 0.03), METAL);
  return meshOf(b);
}
export function createSticks() {
  const b = builder();
  b.add(rod(V(0, 0, 0), V(0, 0, 0.3), 0.012), '#e6c592');
  return meshOf(b);
}
export function createMicStand() {
  const b = builder();
  b.add(cylinder(0.14, 0.15, 0.025, V(0, 0.012, 0), 16), DARK);
  b.add(rod(V(0, 0, 0), V(0, 0.92, -0.05), 0.012), METAL);
  return meshOf(b);
}
export function createMic() {
  const b = builder();
  b.add(limb(V(0, -0.11, 0.02), V(0, -0.02, 0), 0.022, 0.028), DARK);
  b.add(sphere(V(0, 0.012, 0), 0.052), '#8b919c');
  return meshOf(b);
}

/* ----- 好きなもの（手に持つ物） ----- */
export function createCake() {
  const b = builder();
  b.add(new THREE.CylinderGeometry(0.14, 0.11, 0.022, 20), '#cfe0f0');
  const wedge = (r, h, y) => new THREE.CylinderGeometry(r, r, h, 10, 1, false, -0.55, 1.1).translate(0, y, -r / 2);
  b.add(wedge(0.17, 0.05, 0.036), '#ffe3a8');
  b.add(wedge(0.171, 0.016, 0.068), '#f4788a');
  b.add(wedge(0.17, 0.045, 0.098), '#ffe3a8');
  b.add(wedge(0.175, 0.022, 0.13), '#fffaf4');
  b.add(sphere(V(0, 0.17, 0.02), 0.035, 0.042, 0.035), '#e0414a');
  b.add(sphere(V(0, 0.212, 0.02), 0.022, 0.008, 0.022, 6, 4), '#4f9a50');
  return meshOf(b);
}
/** フォーク・はし。原点が持ち手で、+y の先が口へ向く（長さは scale.y で合わせる） */
export function createFork() {
  const b = builder();
  b.add(new THREE.CylinderGeometry(0.01, 0.01, 0.85, 6).translate(0, 0.42, 0), '#aab2c0');
  b.add(box(0.045, 0.16, 0.012, V(0, 0.92, 0)), '#aab2c0');
  b.add(sphere(V(0, 0.99, 0), 0.04, 0.08, 0.035, 8, 6), '#fff3d8');
  return meshOf(b);
}
export function createChopsticks() {
  const b = builder();
  for (const x of [-0.018, 0.018]) b.add(box(0.014, 1, 0.014, V(x, 0.5, 0)), '#a8703f');
  b.add(tube([V(-0.02, 0.97, 0), V(0.02, 0.92, 0.01), V(-0.015, 0.86, 0), V(0.02, 0.8, 0)], 0.016, false, 8), '#ffe08a');
  return meshOf(b);
}
export function createRamen() {
  const b = builder();
  b.add(lathe([[0.001, 0], [0.07, 0], [0.075, 0.02], [0.155, 0.11], [0.165, 0.125], [0.14, 0.12]], 20), '#d8483c');
  b.add(cylinder(0.142, 0.142, 0.008, V(0, 0.108, 0), 20), '#f0b65c');
  b.add(tube([V(-0.09, 0.12, 0.02), V(-0.03, 0.128, -0.05), V(0.03, 0.12, 0.05), V(0.09, 0.124, -0.02)], 0.012, false, 12), '#ffe08a');
  b.add(sphere(V(-0.06, 0.125, -0.05), 0.05, 0.012, 0.045), '#c98566');
  b.add(box(0.07, 0.09, 0.012, V(0.07, 0.15, -0.07)), '#2f4a36');
  b.add(sphere(V(0.05, 0.128, 0.05), 0.04, 0.012, 0.035), '#fffaf0');
  b.add(sphere(V(0.05, 0.138, 0.05), 0.018, 0.008, 0.018, 6, 4), '#f2a62c');
  return meshOf(b);
}
export function createRenge() {
  const b = builder();
  b.add(sphere(V(0, 0, 0), 0.045, 0.018, 0.035), '#fffdf4');
  b.add(limb(V(0.03, 0.005, 0), V(0.13, 0.04, -0.01), 0.011), '#fffdf4');
  return meshOf(b);
}
export function createGyoza() {
  const b = builder();
  b.add(sphere(V(0, 0, 0), 0.055, 0.032, 0.03), '#f2d9a4');
  b.add(sphere(V(0, -0.012, 0), 0.048, 0.02, 0.026), '#c98a3e');
  for (const x of [0, 0.02]) b.add(rod(V(0.03 + x, 0.005, 0.012), V(0.16 + x, 0.06, 0.012), 0.007), '#a8703f');
  return meshOf(b);
}
export function createGyozaPlate() {
  const b = builder();
  b.add(new THREE.CylinderGeometry(0.13, 0.1, 0.02, 18), '#fffdf8');
  for (const x of [-0.05, 0.02]) b.add(sphere(V(x, 0.03, 0), 0.03, 0.022, 0.06), '#f2d9a4');
  return meshOf(b);
}
export function createIce() {
  const b = builder();
  b.add(new THREE.ConeGeometry(0.07, 0.18, 12).rotateX(PI).translate(0, -0.02, 0), '#d99a4e');
  b.add(sphere(V(0, 0.09, 0), 0.085), '#f59ab5');
  b.add(sphere(V(0, 0.2, 0), 0.07), '#fff0c9');
  return meshOf(b);
}
export function createCoffee() {
  const b = builder();
  b.add(new THREE.CylinderGeometry(0.075, 0.062, 0.14, 16), '#f6f1ea');
  b.add(new THREE.CylinderGeometry(0.067, 0.067, 0.004, 16).translate(0, 0.071, 0), '#6e4128');
  b.add(new THREE.CylinderGeometry(0.0765, 0.07, 0.045, 16), '#d9594c');
  b.add(new THREE.TorusGeometry(0.04, 0.012, 6, 12).translate(0.086, 0, 0), '#f6f1ea');
  return meshOf(b);
}
/** ひらいた本。紙の面が +z、原点は中央 */
export function createBook() {
  const b = builder();
  for (const s of [-1, 1]) {
    b.add(new THREE.BoxGeometry(0.19, 0.24, 0.022).translate(s * 0.095, 0, 0).rotateY(-s * 0.32), '#4f79b8');
    b.add(new THREE.BoxGeometry(0.17, 0.215, 0.012).translate(s * 0.09, 0, 0.016).rotateY(-s * 0.32), '#fffaf0');
    for (let i = 0; i < 4; i++) b.add(new THREE.BoxGeometry(0.11, 0.009, 0.002).translate(s * 0.09, 0.06 - i * 0.038, 0.024).rotateY(-s * 0.32), '#8f8a80');
  }
  return meshOf(b);
}
export function createPhone() {
  const b = builder();
  b.add(box(0.1, 0.18, 0.022), '#3a3f4a');
  b.add(box(0.082, 0.15, 0.004, V(0, 0, -0.013)), '#8fd0f0');
  b.add(sphere(V(-0.025, 0.055, 0.012), 0.014, 0.014, 0.006, 6, 4), '#14141a');
  return meshOf(b);
}
export function createCamera() {
  const b = builder();
  b.add(box(0.25, 0.15, 0.09), '#3d3a42');
  b.add(box(0.25, 0.045, 0.094, V(0, 0.05, 0)), '#c3c8d2');
  b.add(box(0.075, 0.04, 0.07, V(-0.06, 0.095, 0)), '#3d3a42');
  b.add(new THREE.CylinderGeometry(0.058, 0.062, 0.07, 16).rotateX(PI / 2).translate(0.02, -0.01, 0.075), '#2c2a30');
  b.add(circle(0.038, 0.02, -0.01, 0.112), '#5b8fd0');
  return meshOf(b);
}
export function createConsole() {
  const b = builder();
  b.add(box(0.34, 0.16, 0.04), '#6a5fb8');
  b.add(box(0.17, 0.12, 0.004, V(0, 0, -0.022)), '#bdeed4');
  for (const s of [-1, 1]) b.add(sphere(V(s * 0.13, 0, -0.022), 0.028, 0.028, 0.012, 8, 6), '#f1c232');
  return meshOf(b);
}
export function createBall() {
  const b = builder();
  b.add(sphere(V(0, 0, 0), 0.13, 0.13, 0.13, 16, 12), '#f8f6f2');
  const spots = [[0, 1, 0], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 0, -1], [0, -1, 0]];
  for (const [x, y, z] of spots) b.add(new THREE.CircleGeometry(0.045, 5).translate(0, 0, 0.131).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(x, y, z))), DARK);
  return meshOf(b);
}
export function createBouquet() {
  const b = builder();
  b.add(new THREE.ConeGeometry(0.11, 0.24, 10, 1, true).rotateX(PI).translate(0, -0.02, 0), '#f3d9a8');
  const colors = ['#e65f7e', '#f1c232', '#ffffff', '#8a62c0', '#e65f7e', '#f08a3c', '#f1c232'];
  colors.forEach((c, i) => {
    const a = i / 6 * PI * 2;
    const r = i === 6 ? 0 : 0.085;
    const at = V(Math.cos(a) * r, 0.14 + (i === 6 ? 0.05 : 0), Math.sin(a) * r);
    b.add(rod(V(0, -0.05, 0), at, 0.007, 4), '#4f9a50');
    b.add(sphere(at, 0.048, 0.04, 0.048, 8, 6), c);
    b.add(sphere(at.clone().add(V(0, 0.034, 0)), 0.017, 0.012, 0.017, 6, 4), i % 2 ? '#fff6c2' : '#d9912a');
  });
  return meshOf(b);
}
/** 風呂敷包み。原点は包みの中央 */
export function createBundle() {
  const b = builder();
  const green = '#3f8f5a';
  b.add(sphere(V(0, 0, 0), 0.24, 0.19, 0.19, 18, 12), green);
  for (const [x, y, z] of [[0, 0.05, 0.19], [-0.12, -0.04, 0.165], [0.12, -0.04, 0.165], [0, -0.13, 0.142], [-0.19, 0.06, 0.11], [0.19, 0.06, 0.11], [0, 0.05, -0.19], [-0.12, -0.04, -0.165], [0.12, -0.04, -0.165]]) {
    b.add(sphere(V(x, y, z), 0.034, 0.034, 0.014, 8, 6), '#f4efe2');
  }
  b.add(sphere(V(0, 0.19, 0), 0.05), green);
  for (const s of [-1, 1]) b.add(limb(V(0, 0.19, 0), V(s * 0.14, 0.27, 0), 0.045, 0.012), green);
  return meshOf(b);
}
/** 猫。正面は +z、足元が原点。userData.tail を振る */
export function createCat() {
  const b = builder();
  const fur = '#f0b36a';
  b.add(sphere(V(0, 0.17, -0.02), 0.13, 0.17, 0.15), fur);
  b.add(sphere(V(0, 0.15, 0.09), 0.08, 0.12, 0.06), '#fff3e0');
  b.add(sphere(V(0, 0.4, 0.04), 0.14, 0.12, 0.12), fur);
  for (const s of [-1, 1]) {
    b.add(new THREE.ConeGeometry(0.055, 0.1, 4).rotateZ(-s * 0.35).translate(s * 0.085, 0.52, 0.03), fur);
    b.add(sphere(V(s * 0.052, 0.415, 0.15), 0.017, 0.022, 0.01, 6, 4), DARK);
    b.add(limb(V(s * 0.06, 0.14, 0.09), V(s * 0.065, 0.03, 0.13), 0.038, 0.036), '#fff3e0');
  }
  b.add(sphere(V(0, 0.375, 0.163), 0.015, 0.01, 0.008, 6, 4), '#d96a6a');
  const tail = builder();
  tail.add(tube([V(0, 0, 0), V(0.16, 0.02, -0.04), V(0.22, 0.16, -0.02), V(0.17, 0.27, 0)], 0.035, false, 12), '#d98f45');
  const t = meshOf(tail);
  t.position.set(0.06, 0.06, -0.13);
  const group = new THREE.Group();
  group.add(meshOf(b), t);
  group.userData.tail = t;
  return group;
}
/** 自転車。進む向きは +z。userData.wheels を回す */
export function createBicycle() {
  const b = builder();
  const red = '#d13f3c';
  const rear = V(0, 0.25, -0.42);
  const front = V(0, 0.25, 0.48);
  const bb = V(0, 0.22, -0.02);
  const seat = V(0, 0.55, -0.16);
  const neck = V(0, 0.62, 0.32);
  for (const [a, c] of [[rear, bb], [bb, seat], [seat, rear], [seat, neck], [bb, neck], [neck, front]]) b.add(rod(a, c, 0.024), red);
  b.add(rod(neck, V(0, 0.76, 0.3), 0.018), METAL);
  b.add(rod(V(-0.34, 0.77, 0.27), V(0.34, 0.77, 0.27), 0.018), METAL);
  b.add(sphere(seat.clone().add(V(0, 0.035, 0)), 0.075, 0.035, 0.12), DARK);
  const frame = meshOf(b);
  const group = new THREE.Group();
  group.add(frame);
  const wheels = [rear, front].map((at) => {
    const w = builder();
    w.add(new THREE.TorusGeometry(0.22, 0.032, 6, 20).rotateY(PI / 2), DARK);
    for (let i = 0; i < 3; i++) w.add(box(0.008, 0.42, 0.008).rotateX(i * PI / 3), METAL);
    const m = meshOf(w);
    m.position.copy(at);
    group.add(m);
    return m;
  });
  group.userData.wheels = wheels;
  return group;
}

/** 犬。正面は +z。脚の骨を前後に振って歩く */
export function createDog() {
  const names = ['body', 'f1', 'f2', 'b1', 'b2', 'tail'];
  const at = { body: V(0, 0.19, 0), f1: V(-0.07, 0.16, 0.12), f2: V(0.07, 0.16, 0.12), b1: V(-0.07, 0.16, -0.12), b2: V(0.07, 0.16, -0.12), tail: V(0, 0.25, -0.2) };
  const b = builder(names);
  const fur = '#e3a55f';
  b.add(limb(V(0, 0.2, -0.13), V(0, 0.22, 0.11), 0.11, 0.115), fur, { bone: 'body' });
  b.add(sphere(V(0, 0.4, 0.2), 0.14, 0.13, 0.13), fur, { bone: 'body' });
  b.add(sphere(V(0, 0.365, 0.31), 0.075, 0.06, 0.07), '#fbe6c6', { bone: 'body' });
  b.add(sphere(V(0, 0.385, 0.375), 0.028), '#4a2c24', { bone: 'body' });
  for (const s of [-1, 1]) {
    b.add(sphere(V(s * 0.052, 0.43, 0.315), 0.018), '#2b201d', { bone: 'body' });
    b.add(sphere(V(s * 0.13, 0.41, 0.18), 0.04, 0.09, 0.06), '#a9663a', { bone: 'body' });
  }
  b.add(new THREE.TorusGeometry(0.095, 0.018, 6, 16).rotateX(PI / 2 - 0.5).translate(0, 0.3, 0.15), '#d2453f', { bone: 'body' });
  for (const n of ['f1', 'f2', 'b1', 'b2']) b.add(limb(at[n], V(at[n].x, 0.035, at[n].z), 0.042, 0.038), fur, { bone: n });
  b.add(limb(at.tail, V(0, 0.38, -0.29), 0.035, 0.022), '#a9663a', { bone: 'tail' });
  const bones = names.map((n) => {
    const bone = new THREE.Bone();
    bone.position.copy(at[n]).sub(n === 'body' ? V() : at.body);
    return bone;
  });
  bones.slice(1).forEach((bone) => bones[0].add(bone));
  const g = new THREE.SkinnedMesh(b.build(), paint);
  g.add(bones[0]);
  g.updateMatrixWorld(true);
  g.bind(new THREE.Skeleton(bones));
  g.frustumCulled = false;
  const group = new THREE.Group();
  group.add(g);
  group.userData.walk = (phase) => {
    bones.slice(1, 5).forEach((bone, i) => { bone.rotation.x = Math.sin(phase + (i === 0 || i === 3 ? 0 : PI)) * 0.55; });
    bones[5].rotation.z = Math.sin(phase * 1.7) * 0.5;
  };
  return group;
}

/** 寝るときの敷き布団・枕・掛けぶとん。体は高さ 0.37 で横になり、頭は枕にのる */
export function createBed() {
  const b = builder();
  const half = (x, len, ry, rz, color) => b.add(new THREE.CylinderGeometry(1, 1, len, 20, 1, false, 0, PI).rotateZ(PI / 2).scale(1, ry, rz).translate(x, 0.13, 0), color);
  b.add(box(2.45, 0.13, 1.24, V(0.2, 0.065, 0)), '#f0b7a4');
  half(0.72, 1.22, 0.62, 0.59, '#8fb5dc');
  half(0.08, 0.1, 0.635, 0.605, '#fffdf8');
  b.add(sphere(V(-0.48, 0.13, -0.02), 0.52, 0.1, 0.5, 18, 10), '#fffdf8');
  return meshOf(b);
}
export function createZ() {
  const b = builder();
  b.add(box(0.14, 0.032, 0.03, V(0, 0.062, 0)), '#5b76c8');
  b.add(box(0.032, 0.165, 0.03).rotateZ(-0.78), '#5b76c8');
  b.add(box(0.14, 0.032, 0.03, V(0, -0.062, 0)), '#5b76c8');
  return meshOf(b);
}

/* ----- ピクニックの食べ物 ----- */
export function createOnigiri() {
  const b = builder();
  b.add(slab(outline([[-0.09, -0.055], [0.09, -0.055], [0.015, 0.1], [-0.015, 0.1]], false), 0.055, 0, 0.022), '#fbfaf4');
  b.add(box(0.075, 0.07, 0.108, V(0, -0.045, 0)), '#26372b');
  return meshOf(b);
}
export function createSandwich() {
  const b = builder();
  const tri = (z, depth, color) => b.add(slab(outline([[-0.1, -0.06], [0.1, -0.06], [-0.1, 0.1]]), depth, z, 0.004), color);
  tri(-0.035, 0.028, '#f3d9a0');
  tri(-0.01, 0.014, '#6fb25a');
  tri(0.006, 0.014, '#e8695a');
  tri(0.032, 0.028, '#f3d9a0');
  return meshOf(b);
}

/* ----- 吹き出し（絵だけ）。note heart star laugh ----- */
const bubbles = new Map();
export function createBubble(icon) {
  let material = bubbles.get(icon);
  if (!material) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff';
    c.strokeStyle = '#6a5a52';
    c.lineWidth = 5;
    c.beginPath();
    c.ellipse(64, 56, 54, 46, 0, 0, PI * 2);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(42, 96); c.lineTo(30, 122); c.lineTo(64, 101);
    c.fill();
    c.stroke();
    c.fillRect(40, 90, 28, 10);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (icon === 'note') {
      c.fillStyle = c.strokeStyle = '#4a72c0';
      c.lineWidth = 8;
      c.beginPath(); c.moveTo(53, 74); c.lineTo(53, 34); c.lineTo(86, 27); c.lineTo(86, 66); c.stroke();
      for (const [x, y] of [[44, 75], [77, 68]]) { c.beginPath(); c.ellipse(x, y, 11, 8, -0.4, 0, PI * 2); c.fill(); }
    } else if (icon === 'heart') {
      c.fillStyle = '#e65f7e';
      c.beginPath(); c.moveTo(64, 84); c.bezierCurveTo(18, 52, 40, 20, 64, 42); c.bezierCurveTo(88, 20, 110, 52, 64, 84); c.fill();
    } else if (icon === 'star') {
      c.fillStyle = '#f1b52c';
      c.beginPath();
      for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2 - PI / 2; const r = i % 2 ? 15 : 33; c.lineTo(64 + Math.cos(a) * r, 58 + Math.sin(a) * r); }
      c.fill();
    } else { // 笑い声の線
      c.strokeStyle = '#e8873a';
      c.lineWidth = 9;
      for (const [x1, y1, x2, y2] of [[36, 40, 48, 50], [64, 26, 64, 44], [92, 40, 80, 50]]) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
      c.beginPath(); c.arc(64, 58, 24, 0.15 * PI, 0.85 * PI); c.stroke();
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    material = new THREE.SpriteMaterial({ map, depthWrite: false });
    bubbles.set(icon, material);
  }
  const sprite = new THREE.Sprite(material);
  sprite.scale.setScalar(0.55);
  return sprite;
}

/** 物の形を捨てる（共通の材質と吹き出しの絵は残す） */
export function disposeItem(object) {
  object.traverse((o) => { if (o.isMesh) o.geometry.dispose(); if (o.isSkinnedMesh) o.skeleton.dispose(); });
  object.removeFromParent();
}
