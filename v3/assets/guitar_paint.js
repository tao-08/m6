/* 楽器の3D: 色と塗装の模様。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { FaceParts, darker, PI } from './face_shapes.js';
import { smooth } from './guitar_geometry.js';
import { MAHOGANY, GOLD_TOP, ES_335 } from './guitar_rules.js';

export const COLORS = FaceParts.INSTRUMENT_COLORS;
export const SUNBURST = 11;
export const METAL = '#c3c8d2';
export const DARK = '#2c2a30';
export const MAPLE = '#d9ae72';
export const ROSE = '#4f332a';
export const OIL = '#ff3df2'; // オイルスリック。角度で変わる色は材質（instrument_oil.js）が付け、この色は目印。暗くしても、ほかの部品の色と重ならない色にする
export const PICKGUARDS = ['#f4f2ee', '#2b2b30', '#f0dfb4', '#d13f3c', '#2f5fae', '#7fc4e3', '#4f9a63', '#f1c232', '#ea8fb2', '#8a62c0', '#8a4b2a', '#e9b8a0', '#5c140c', '#f4f3f0', null, '#5c140c', '#d9dade', '#5a1a3c', '#e3eaee', '#eceae8', '#b9994f', OIL, '#d2ab4c', METAL]; // null = 金具の色。22・23 = 金具と同じ質感の金・銀
export const TORTOISE = 12; // べっ甲。まだら模様を頂点の色で描き、縁に細い白を入れる
export const TORTOISE_PLAIN = 15; // 縁の白が無いべっ甲
export const MARBLES = { 16: ['#4c4c55', '#f2f2f5'], 17: ['#260a1c', '#8e2f58'] }; // マーブル。流れた絵の具のような模様の [濃い色, 淡い色]
export const CLEAR_GUARD = 18; // 透明アクリル
export const PEARL = 13;    // ホワイトパール。淡いかけらの模様を頂点の色で描く
export const GOLD_PLATE = PICKGUARDS[20];
export const GOLD_GUARD = 20;   // ゴールド。金色の1色の板
export const METAL_GUARDS = [14, 22, 23]; // 金具の質感で描く板（金具の色、金、銀）
/** 模様の無い1色の板か */
export const plainGuard = (index) => index < 16 || index === GOLD_GUARD || METAL_GUARDS.includes(index);
/** 板の質感。pearl = ホワイトパールも材質で描く */
export const guardFinish = (index, pearl) => (METAL_GUARDS.includes(index) ? 'metal' : !plainGuard(index) || (pearl && index === PEARL) ? `guard:${index}` : 'guard');
export const AURORA = 19;   // オーロラパール。白い細かい粒が淡い虹色に光る
/** べっ甲の色。ゆがませた細かい3層ノイズで、深い赤〜ワインレッド基調にわずかな琥珀の筋が混ざる質感を作る */
export function tortoise(x, y) {
  const sx = x * 105;
  const sy = y * 105;
  const wx = sx + (noise2(sx * 1.05 + 3.1, sy * 1.05 + 1.7) - 0.5) * 2.4 + (noise2(sx * 2.3 + 8.3, sy * 2.3 + 4.2) - 0.5) * 1.05;
  const wy = sy + (noise2(sx * 1.05 + 11.4, sy * 1.05 + 6.9) - 0.5) * 2.4 + (noise2(sx * 2.3 + 2.7, sy * 2.3 + 9.5) - 0.5) * 1.05;
  const n1 = noise2(wx * 0.85 + 1.4, wy * 0.85 + 5.2);
  const n2 = noise2(wx * 1.95 + 9.1, wy * 1.95 + 3.7);
  const n3 = noise2(wx * 3.6 + 4.3, wy * 3.6 + 12.6);
  const open = noise2(wx * 0.55 + 17.2, wy * 0.55 + 6.8);
  const v = n1 * 0.44 + n2 * 0.36 + n3 * 0.2 + Math.max(0, open - 0.65) * 0.38;
  const c = new THREE.Color('#2b0606');
  c.lerp(new THREE.Color('#580c0a'), smooth((v - 0.34) * 4.5));
  c.lerp(new THREE.Color('#86160e'), smooth((v - 0.48) * 5.2));
  c.lerp(new THREE.Color('#b22d12'), smooth((v - 0.62) * 6.5));
  c.lerp(new THREE.Color('#e06819'), smooth((v - 0.72) * 8.5));
  return c;
}
/** マーブル: ゆがませたノイズの筋（デフォルメ。リアルは instrument_surface.js） */
export const marble = (index) => {
  const [dark, light] = MARBLES[index].map((c) => new THREE.Color(c));
  return (x, y) => {
    const [u, v] = [x * 52 + 40, y * 26 + 40];
    const n = noise2(u + 2.6 * noise2(u * 0.7, v * 0.7), v + 2.6 * noise2(u * 0.7 + 23, v * 0.7 + 23));
    return dark.clone().lerp(light, smooth((n - 0.2) / 0.6));
  };
};
/** ホワイトパール: 大きさのそろわないかけら。いちばん近い点の色で塗り分ける */
const FLAKES = ['#f4f4f1', '#cfd2d4', '#e2e5e6', '#dcdad5', '#ebebe8', '#ffffff'];
export const pearl = (x, y) => flake(x, y, 0.016, FLAKES);
function flake(x, y, size, colors) {
  const gx = Math.floor(x / size);
  const gy = Math.floor(y / size);
  const noise = (a, b, n) => { const v = Math.sin(a * 127.1 + b * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v); };
  let best = Infinity;
  let pick = 0;
  for (let i = gx - 1; i <= gx + 1; i++) {
    for (let j = gy - 1; j <= gy + 1; j++) {
      const d = Math.hypot((i + noise(i, j, 1)) * size - x, (j + noise(i, j, 2)) * size - y) * (0.7 + noise(i, j, 3));
      if (d < best) { best = d; pick = Math.floor(noise(i, j, 4) * colors.length); }
    }
  }
  return new THREE.Color(colors[pick]);
}
/** オーロラパール: 小さい粒ごとに淡い虹色を付ける */
const RAINBOW = ['#f5e8ee', '#e8f3ee', '#e8ecf6', '#f6f1e4', '#f8f7f5', '#ffffff', '#dfe3e6'];
export const aurora = (x, y) => flake(x, y, 0.011, RAINBOW);
/** 格子の乱数をなめらかにつないだ値（0〜1） */
export function noise2(x, y) {
  const gx = Math.floor(x);
  const gy = Math.floor(y);
  const at = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const u = smooth(x - gx);
  const top = at(gx, gy) + (at(gx + 1, gy) - at(gx, gy)) * u;
  const bottom = at(gx, gy + 1) + (at(gx + 1, gy + 1) - at(gx, gy + 1)) * u;
  return top + (bottom - top) * smooth(y - gy);
}
/** 中央ほど明るい色。[位置 0〜1, 色] で、先頭が縁の色。位置は縁からの深さ（約10cm が 1）で、実物の写真で測った。直線でつなぐ（色ごとに緩めると縞に見える）。半分の順番の色は、1色で塗る所にも使う */
export const BURSTS = { 11: [[0, '#0b0605'], [0.15, '#0e0403'], [0.24, '#350202'], [0.32, '#710808'], [0.4, '#ac2007'], [0.49, '#d14007'], [0.6, '#e75f0b'], [0.74, '#f57c0b'], [0.95, '#fd941a']],
  36: [[0, '#0d0706'], [0.14, '#130705'], [0.22, '#391005'], [0.3, '#6a2708'], [0.39, '#a85312'], [0.5, '#d37317'], [0.64, '#ea8c16'], [0.9, '#f99f23']],
  37: [[0, '#b05a40'], [0.12, '#c06c4a'], [0.24, '#d68652'], [0.36, '#eca860'], [0.52, '#fac470']],
  39: [[0, '#c3141a'], [0.13, '#df2420'], [0.26, '#f4482a'], [0.4, '#ff7f45'], [0.56, '#ffb678'], [0.7, '#ffd09a'], [0.92, '#ffdcaa']],
  12: [[0, '#34070d'], [0.1, '#490910'], [0.26, '#7a0d18'], [0.44, '#a01424'], [0.7, '#b3182a']],
  15: [[0, '#a81515'], [0.09, '#aa1515'], [0.17, '#c2271b'], [0.26, '#de4327'], [0.38, '#f7702d'], [0.54, '#ffa835'], [0.76, '#ffc43e']],
  40: [[0, '#07090f'], [0.12, '#0a0f1e'], [0.22, '#0e2350'], [0.34, '#12458f'], [0.5, '#1a6fc4'], [0.66, '#2f92dc']],
  41: [[0, '#05060d'], [0.14, '#0b1130'], [0.3, '#16247a'], [0.46, '#2236b4'], [0.66, '#2c4ad6']],
  42: [[0, '#273e66'], [0.14, '#38588a'], [0.28, '#527cac'], [0.42, '#6f9cc4'], [0.58, '#8cb4d2']],
  21: [[0, '#121c2b'], [0.08, '#1c2939'], [0.2, '#33485a'], [0.37, '#747e76'], [0.59, '#959a84']], 22: [[0, '#10293a'], [0.09, '#143a51'], [0.23, '#1f6288'], [0.41, '#347e9f'], [0.64, '#3f8dab']],
  23: [[0, '#9c2632'], [0.09, '#aa3942'], [0.23, '#cb6468'], [0.41, '#d88c88'], [0.64, '#dfa198']], 24: [[0, '#161f5c'], [0.08, '#212d70'], [0.2, '#3b4d9f'], [0.37, '#7c84bd'], [0.59, '#9da0cd']],
  32: [[0, '#08463f'], [0.09, '#0b554c'], [0.23, '#12776a'], [0.41, '#1e9680'], [0.64, '#24a68c']],
  // 縁が白い淡色（フェンダーの Misty Satin）。色は販売店の商品写真から。中の塗り方は mist()
  43: [[0, '#f4f3f1'], [0.3, '#f4f3f1'], [0.42, '#dde4ee'], [0.54, '#c6d4ea']],
  44: [[0, '#f4f3f1'], [0.3, '#f4f3f1'], [0.42, '#f4dee0'], [0.54, '#f4c8ce']],
  45: [[0, '#f4f3f1'], [0.3, '#f4f3f1'], [0.42, '#f4e9dd'], [0.54, '#f3e1ce']] };
/** 雲形に塗り分ける色。裏と側面は一面が縁の白 */
export const MISTS = [43, 44, 45];
const MIST_LEVELS = [1, 0.7, 0.9, 0.6]; // 雲の層ごとの濃さ。順にくり返す
/** 雲形の濃さ 0（白）〜1（中央の色）。d は縁からの深さ。どの層も、こぶの並ぶ上の端がいちばん濃く、下へ薄れる。白い縁との境は吹き付けのように広くぼかす */
export function mist(x, y, d) {
  // こぶの間隔と高さはノイズでばらつかせる（同じ波が並ぶと模様に見える）
  const bump = Math.abs(Math.sin(x * 62 + 5 * noise2(x * 17 + 3, y * 17)));
  const puff = bump * (0.003 + 0.01 * noise2(x * 29, y * 29 + 7)) + 0.03 * (noise2(x * 15, y * 15) - 0.5);
  const v = (y + 0.32 * x - puff) / 0.08;
  const level = (n) => MIST_LEVELS[((n % 4) + 4) % 4];
  const n = Math.floor(v);
  const f = v - n;
  const fade = level(n) * (0.42 + 0.58 * smooth(f)); // 層の中のぼかし
  const layer = level(n - 1) + (fade - level(n - 1)) * smooth(Math.min(1, f / 0.16)); // 下の層の上の端との境
  return layer * smooth(Math.max(0, Math.min(1, (d - 0.012 - puff * 0.3) / 0.036)));
}
/** ES-335 のサンバースト。フェンダーの3色より赤の帯が細く、中央が琥珀色（ギブソンのビンテージバースト） */
const GIBSON_BURST = [[0, '#100a09'], [0.1, '#150b09'], [0.18, '#39120e'], [0.26, '#8c3818'], [0.34, '#e07118'], [0.44, '#f6a818'], [0.58, '#f8ad26'], [0.78, '#ffb234'], [1, '#ffc342']];
/** TRBX604FM のダークレッドバースト。縁はほぼ黒で、中央も暗い赤（ヤマハの商品写真で測った） */
const TRBX_BURST = [[0, '#120405'], [0.1, '#1a0405'], [0.2, '#320606'], [0.32, '#4c0608'], [0.5, '#6e060a'], [0.75, '#7c060a']];
/** 4001 のファイヤーグロー。39 より中央の橙が濃い（4001 の裏 7本の写真で測り、照明と日焼けの差があるので控えめに寄せた）。縁の色は 39 と同じ */
const RICK_4001_BURST = [[0, '#c3141a'], [0.15, '#cc1719'], [0.28, '#d8221b'], [0.4, '#e93c22'], [0.51, '#f4562e'], [0.63, '#fa7140'], [0.75, '#fd8850'], [0.92, '#fe9a62']];
/** 形ごとのバースト。色の番号 11 は ES-335 だけギブソン、12 は TRBX だけヤマハ、39 は 4001 だけ濃い橙にする */
export const burstOf = (pre, shape, index) => (pre === 'gt' && shape === ES_335 && index === 11 ? GIBSON_BURST : pre === 'ba' && [6, 11].includes(shape) && index === 12 ? TRBX_BURST : pre === 'ba' && shape === 13 && index === 39 ? RICK_4001_BURST : BURSTS[index]);
/** 縁から中央への割合 t の色。marks は BURSTS の1色ぶん、stops はその色（THREE.Color） */
export function burstMix(out, marks, stops, t) {
  const k = Math.max(0, Math.min(1, t));
  let i = 0;
  while (i < marks.length - 2 && k > marks[i + 1][0]) i++;
  return out.lerpColors(stops[i], stops[i + 1], Math.min(1, (k - marks[i][0]) / (marks[i + 1][0] - marks[i][0])));
}
/** 金具の色（銀・金・黒・ベージュ・オイルスリック）。黒は、黒い胴や濃い指板の上でも形が分かる明るさにする */
export const METALS = ['#c3c8d2', '#d2ab4c', '#55565f', '#e2d5bb', OIL];
/*
 * ----- 質感（楽器シミュレーターのリアルモード） -----
 * p.real か p.skins を付けると、面を body（胴の塗装）・metal・wood・matte・plastic・guard に分ける。コレクションでは付けない。
 * 胴の塗装は add の { finish: 'body' } で指定し、ほかは色から決める。材質は instrument_real.js
 */
const STEEL = ['#c3c8d2', '#c3c7c6', '#e4e8ee']; // フレット・板・駒
const METAL_HEX = new Set([...STEEL, ...METALS, ...METALS.flatMap((m) => [0.18, 0.22, 0.25, 0.36, 0.5].map((t) => darker(m, t)))]);
export const WOOD_HEX = new Set([MAPLE, ROSE, '#ebd2a7', '#5a4a42', '#6f6158', '#3a2523', '#35241f', '#a8703f', ...FaceParts.NECK_WOODS, ...[9, 10, 20].map((i) => FaceParts.NECK_COLORS[i]), ...FaceParts.BOARD_COLORS]); // 9・10・20 は追加した木の色
const MATTE_HEX = new Set(['#1a100c', '#1d1210', '#1d1418']); // 穴の中
/** オイルスリックか。暗くした色（darker）と、黒や白を混ぜた色も含む */
const OIL_ENDS = ['#2a140e', '#000000', '#ffffff'].map((hex) => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace));
const OIL_FROM = new THREE.Color().setStyle(OIL, THREE.LinearSRGBColorSpace);
const oils = new Map();
export function isOil(hex) {
  if (typeof hex !== 'string') return false;
  if (!oils.has(hex)) {
    const c = new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);
    oils.set(hex, OIL_ENDS.some((end) => { // OIL から end への線の上にあるか
      const [d, v] = [['r', 'g', 'b'].map((k) => end[k] - OIL_FROM[k]), ['r', 'g', 'b'].map((k) => c[k] - OIL_FROM[k])];
      const t = d.reduce((sum, x, i) => sum + x * v[i], 0) / d.reduce((sum, x) => sum + x * x, 0);
      return t > -0.01 && t < 0.7 && Math.hypot(...v.map((x, i) => x - d[i] * t)) < 0.012;
    }));
  }
  return oils.get(hex);
}
const OWN_FINISH = /^(matte|glow|bore|lens)/; // 色を選んでも変わらない質感
/** 面の質感。finish = 部品の側で決めた質感 */
export const finishOf = (hex, finish) => (isOil(hex) && !OWN_FINISH.test(finish || '') ? 'oil' : finish || colorFinish(hex));
/** 材質の無い小さい絵とコレクションで、オイルスリックを塗り分ける */
const OIL_TONES = ['#d9bd55', '#cf70c0', '#7f58d6', '#3f74d8', '#3fbccb', '#6ccb93'].map((hex) => new THREE.Color(hex));
export const oilTint = (hex) => {
  const shade = new THREE.Color(hex).g / new THREE.Color(OIL).g;
  return ({ x, y }) => {
    const t = (((x * 9 + y * 6) % 1 + 1) % 1) * 6;
    return OIL_TONES[Math.floor(t) % 6].clone().lerp(OIL_TONES[(Math.floor(t) + 1) % 6], t % 1).multiplyScalar(Math.min(1.2, shade));
  };
};
const colorFinish = (hex) => (METAL_HEX.has(hex) ? 'metal' : WOOD_HEX.has(hex) ? 'wood' : MATTE_HEX.has(hex) ? 'matte' : 'plastic');
export const LP_BACKS = { 11: MAHOGANY, 36: MAHOGANY, 37: MAHOGANY, 12: '#7a0d18', 15: '#b0162a', [GOLD_TOP]: '#bc7b44' }; // 表と裏で色が違う胴の、裏・側面・ネックの色。番号は gtColor。ほかは表と同じ色
/** デフォルメの胴の表に描く木目の濃さ 0〜1。2 ナチュラル, 3 板目, 4 キルト, 5 バーズアイ, 6〜11 染めた杢。形は instrument_surface.jsと合わせる */
/*
 * 藍と木の色が混ざる染め（gtColor・baColor の番号 → 裏と側面の木の色）。表だけを染め、縁ほど藍を濃くする。
 * 柄は材質が描く（instrument_surface.js）。材質が柄を描かないコレクションでは、頂点の色で大まかに描く
 */
export const STAINS = { 31: '#7d5231' };
const STAIN_TONES = ['#14263f', '#2c4a63', '#4a6c7d', '#a98d58'].map((c) => new THREE.Color(c));
export const stainAt = (x, y) => {
  const v = y + Math.abs(x) * 0.5;
  const n = 0.65 * noise2(v * 46 + 9, Math.abs(x) * 14 + 5) + 0.35 * noise2(v * 110 + 40, x * 30 + 40);
  const t = Math.max(0, Math.min(2.999, (n - 0.15) * 4.2));
  return STAIN_TONES[Math.floor(t)].clone().lerp(STAIN_TONES[Math.floor(t) + 1], smooth(t % 1));
};
export const FIGURES = {
  2: (x, y) => {
    const w = x + 0.014 * noise2(x * 6 + 60, y * 3.5 + 60) + 0.05 * y;
    const cloud = 0.65 * noise2(w * 26 + 80, y * 2.6 + 80) + 0.35 * noise2(w * 60 + 40, y * 6 + 40);
    return 0.45 * smooth((cloud - 0.3) / 0.45) + 0.75 * smooth((noise2(w * 190 + 90, y * 38 + 90) - 0.5) / 0.35) * (0.3 + 0.7 * cloud);
  },
  3: (x, y) => {
    const w = x - 0.02 + 0.05 * (noise2(x * 5 + 50, y * 4 + 50) - 0.5);
    const ring = Math.hypot(w, 0.095 * (1 - Math.exp(-Math.abs(y + 0.2) * 3.6))) * 60 + 1.4 * noise2(x * 16 + 70, y * 6 + 70);
    const t = ring % 1;
    return (0.45 + 0.55 * noise2(Math.floor(ring) * 5.3, 3)) * smooth((t - 0.15) / 0.6) * (1 - smooth((t - 0.82) / 0.18));
  },
  4: (x, y) => {
    const [u, v] = [x * 42 + 1.3 * noise2(x * 25 + 5, y * 40 + 5), y * 62 + 1.3 * noise2(x * 25 + 15, y * 40 + 15)];
    return 1 - smooth(Math.min(1, Math.abs(Math.sin(u * 1.57 + 0.8 * Math.sin(v * 1.57)) * Math.cos(v * 1.57)) / 0.75));
  },
  5: (x, y) => {
    const [u, v] = [x * 55, y * 48];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const n = noise2(i * 7.3 + 100, j * 5.7 + 100);
    return n < 0.4 ? 0 : 1 - smooth(Math.min(1, Math.max(0, Math.hypot(u - i - 0.25 - 0.5 * noise2(i * 3.1 + 50, j * 9.7 + 50), v - j - 0.2 - 0.6 * noise2(i * 9.1 + 70, j * 4.3 + 70)) - 0.1) / 0.22));
  },
  6: (x, y) => 1 - smooth((0.5 + 0.5 * Math.sin(PI * 2 * (y * 62 + Math.abs(x) * 18 + 2.4 * noise2(x * 16 + 40, y * 13 + 40))) - 0.12) / 0.73),
  7: (x, y) => (1 - Math.abs(Math.sin(PI * (y * 50 + 4 * noise2(x * 21 + 40, y * 11 + 40))))) ** 2 * smooth((noise2(x * 26 + 44, y * 34 + 44) - 0.2) / 0.4),
  8: (x, y) => smooth((noise2(x * 26 + 1.6 * noise2(x * 40 + 40, y * 50 + 40) + 40, y * 42 + 40) - 0.35) / 0.4) * (0.45 + 0.4 * noise2(x * 22 + 60, y * 110 + 60)),
  9: (x, y) => {
    const [u, v] = [x * 34 + 0.9 * noise2(x * 24 + 5, y * 43 + 25), y * 62 + 0.9 * noise2(x * 24 + 15, y * 43 + 35)];
    return 1 - smooth(Math.abs(Math.sin(u * 1.57 + 1.1 * Math.sin(v * 1.57)) * Math.cos(v * 1.57)) / 0.6);
  },
  11: (x, y) => {
    const side = Math.abs(x);
    const wave = Math.sin((y * 78 + side * 12 + 1.9 * noise2(x * 13 + 5, y * 14 + 45)) * PI * 2);
    return 0.5 - 0.5 * wave * (0.35 + 0.65 * noise2(x * 16 + 25, y * 75 + 15));
  },
  13: (x, y) => {
    const wave = Math.sin((y * 92 + Math.abs(x) * 3 + 0.45 * noise2(x * 14 + 3, y * 16 + 33)) * PI * 2);
    return (0.2 + 0.3 * smooth((wave + 0.2) / 1.2) * (1 - 0.9 * smooth((Math.abs(x) - 0.035) / 0.1))) * (0.3 + 0.7 * noise2(x * 18 + 63, y * 46 + 17));
  },
  10: (x, y) => {
    const along = y + Math.abs(x) * 0.1;
    const wave = Math.sin(along * 112 * PI * 2);
    return 0.5 - 0.5 * wave * (0.35 + 0.65 * noise2(Math.floor(along * 112) * 7.31, Math.abs(x) * 24 + 15));
  },
};
