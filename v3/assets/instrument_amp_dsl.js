/* =====================================================================
 *  assets/instrument_amp_dsl.js — JCM2000（DSL100）の中の絵。実物の配置
 * =====================================================================
 *  位置は、シャーシを真上から撮った写真（irationaudio.com）を測った。数字は、その写真を幅 2000px にした時の px（1mm ≒ 2.76px）。
 *  基板の部品は、基板だけの写真（blog.takezou.com）でも確かめた。部品とコネクターの番号は回路図（Marshall 1997年、JCM2-60-00・61-00・62-00）。
 *  上の段 = 裏から見た真空管とトランス、下の段 = シャーシを裏返して見た基板。どちらも左が V1 で、真空管の真下がその足になる。
 *  表の基板（つまみ）と裏の基板（端子）は、真空管の付いた基板より手前にある。裏の基板は、下の真空管の足が見えるように透かす。
 *  基板の銅箔の道と、写真で隠れた線は推定。チャンネルで道が変わるので、使っていない道は光らない
 * ===================================================================== */
import { route } from './instrument_amp_2203.js';

const K = 0.384, TOP = 172, BELOW = 218;
const X = (px) => (px - 5) * K, Y = (py) => BELOW + (py - 60) * K;
const VALVES = [[495, 264], [612, 266], [740, 267], [864, 268], [1002, 262], [1150, 262], [1289, 262], [1431, 262]]; // V1〜V8
const MAIN = [398, 188, 1508, 443], FRONT = [155, 428, 1340, 545], REAR = [400, 88, 1525, 240], MAINS = [1522, 92, 1780, 245];
const POTS = [[268, 'ゲイン', 'a'], [386, 'ボリューム', 'a'], [587, 'ゲイン', 'b'], [706, 'ボリューム', 'b'], [803, 'リバーブ'], [900, 'リバーブ'], [1009, 'ベース'], [1106, 'ミドル'], [1201, 'トレブル'], [1287, 'プレゼンス']]; // a = CLASSIC GAIN の側、b = ULTRA GAIN の側
const WIRE = { gray: '#6f7378', shield: '#23252a', copper: '#8f9a5a', blue: '#2f62c4', red: '#b8303a', violet: '#7443a0', orange: '#d8602a', white: '#d9d8d0' };

/* 部品 [種類, x, y]。res = 抵抗、cap = 赤いコンデンサ、white = 白いセメント抵抗（wide は横向き）、tank = 青い電解、big = 黒い電解、relay = リレー、plug = コネクター、fuse = ヒューズ */
const SHAPE = {
  res: [7, 26, '#5f8fc0', 0.09], tan: [9, 34, '#c9a070', 0.12], cap: [12, 40, '#9c2a26', 0.42], small: [10, 22, '#d9cfa8', 0.3], disc: [9, 12, '#b8702e', 0.28], white: [25, 68, '#dcdcd4', 0.34], wide: [98, 24, '#dcdcd4', 0.34], relay: [40, 64, '#d8dad6', 0.38], black: [30, 62, '#24262a', 0.4],
  chip: [27, 18, '#1b1c1f', 0.15], plug: [26, 11, '#e2e2dc', 0.26], long: [56, 13, '#e2e2dc', 0.26], fuse: [12, 52, '#b7c4c6', 0.2],
};
const ROUND = { tank: [23, '#25307a', 1.05], big: [34, '#17191c', 1.6], can: [15, '#20264e', 0.5] }; // 上から見て丸い物 [半径, 色, 高さ]
const ON_MAIN = [
  ['res', 440, 314], ['res', 452, 314], ['cap', 484, 316], ['tan', 507, 339], ['res', 553, 319], ['res', 563, 319], ['res', 600, 330], ['cap', 634, 311], ['tan', 625, 356], ['cap', 685, 311], ['res', 655, 318], ['res', 712, 318], ['res', 712, 350], ['res', 712, 382], ['res', 694, 398], ['res', 783, 318], ['cap', 841, 314], ['res', 812, 320], ['res', 868, 330], ['res', 880, 330], ['res', 892, 330],
  ['cap', 929, 230], ['cap', 950, 230], ['fuse', 968, 299], ['fuse', 1115, 299], ['fuse', 1254, 288], ['fuse', 1404, 295], ['white', 1055, 303], ['white', 1168, 301], ['white', 1320, 301], ['white', 1455, 299], ['wide', 1232, 327], ['tan', 1000, 342], ['tan', 1016, 340], ['tan', 1032, 342], ['tan', 1210, 380], ['tan', 1222, 380], ['tan', 1075, 252], ['tan', 1365, 250], ['res', 1052, 252],
  ['res', 1398, 380], ['res', 1411, 380], ['res', 1424, 380], ['disc', 1382, 345], ['plug', 437, 329], ['plug', 519, 409], ['plug', 548, 409], ['plug', 536, 300], ['plug', 575, 300], ['plug', 728, 342], ['plug', 759, 298], ['plug', 926, 365],
];
const ROUND_MAIN = [['tank', 470, 365], ['can', 592, 402], ['can', 638, 402], ['can', 800, 360], ['tank', 955, 388], ['tank', 1005, 388], ['tank', 1050, 384], ['tank', 1130, 380], ['tank', 1182, 377], ['big', 1282, 365], ['big', 1348, 362], ['can', 1206, 283], ['can', 1230, 283], ['can', 1465, 385], ['can', 1450, 362]];
const ON_FRONT = [
  ['plug', 244, 453], ['plug', 337, 468], ['plug', 409, 466], ['long', 507, 458], ['plug', 617, 478], ['plug', 643, 478], ['plug', 746, 447], ['plug', 810, 447], ['plug', 1048, 465], ['plug', 1270, 489], ['relay', 401, 507], ['relay', 682, 507], ['black', 766, 507], ['chip', 899, 512], ['chip', 1254, 460],
  ['small', 267, 484], ['res', 280, 486], ['res', 291, 486], ['disc', 300, 490], ['small', 295, 525], ['res', 318, 486], ['res', 326, 518], ['small', 375, 484], ['disc', 352, 520], ['res', 462, 484], ['res', 541, 484], ['res', 583, 522], ['res', 593, 522], ['tan', 607, 520], ['disc', 625, 522], ['white', 948, 500], ['disc', 966, 478], ['disc', 995, 478], ['cap', 1078, 501], ['cap', 1118, 499], ['cap', 1141, 500], ['res', 1040, 506], ['res', 1180, 500], ['res', 1200, 462], ['small', 1245, 502], ['res', 1290, 502],
];
const JACKS = [[445, 123], [522, 123], [1064, 113], [1151, 113], [1244, 103]], OUT = 1064; // 裏の端子。OUT = スピーカー

/* 信号の道。3つ目の数は、3D での高さ（書かない所は基板の高さ）。when: a = clean・crunch、b = lead1・lead2。ch: 0 入力, 1〜8 小さい真空管の半分ずつ（信号の順）, 9・10 出力管, 11 スピーカー */
const M = -0.52, F = -1.36, HANG = -1.75; // メイン基板の部品の面、表の基板の部品の面、垂れた線
const both = (points, rest) => ({ points, ...rest });
const ROADS = [
  both([[177, 520, F], [205, 480, F], [244, 453, F]], { ch: 0, color: 'copper', tube: false }),
  both([[244, 453, F], [290, 425, HANG], [370, 370, -1.4], [437, 329, M]], { ch: 0, color: 'gray', tube: false }),
  both([[437, 329, M], [452, 300, M], [478, 272, M]], { ch: 0, color: 'copper', tube: false }),
  both([[508, 252, M], [484, 296, M], [484, 340, M], [519, 409, M]], { ch: 1, color: 'copper' }), // V1 の板 → コンデンサ
  both([[519, 409, M], [500, 440, HANG], [420, 445, HANG], [337, 468, F]], { ch: 1, color: 'gray' }),
  both([[337, 468, F], [368, 485, F], [401, 500, F]], { ch: 1, color: 'copper' }), // → リレー
  both([[401, 500, F], [340, 512, F], [295, 520, F], [268, 538, F]], { ch: 1, color: 'copper', when: 'a' }), // → CLASSIC のゲイン
  both([[268, 538, F], [330, 535, F], [380, 490, F], [409, 466, F]], { ch: 1, color: 'copper', when: 'a' }),
  both([[409, 466, F], [450, 430, HANG], [510, 425, HANG], [548, 409, M]], { ch: 1, color: 'gray', when: 'a' }),
  both([[548, 409, M], [575, 360, M], [580, 300, M], [596, 276, M]], { ch: 1, color: 'copper', when: 'a' }), // → V2
  both([[401, 500, F], [470, 522, F], [540, 522, F], [587, 538, F]], { ch: 1, color: 'copper', when: 'b' }), // → ULTRA のゲイン
  both([[587, 538, F], [612, 510, F], [617, 478, F]], { ch: 1, color: 'copper', when: 'b' }),
  both([[617, 478, F], [612, 400, HANG], [585, 330, HANG], [536, 300, M]], { ch: 1, color: 'gray', when: 'b' }),
  both([[536, 300, M], [524, 285, M], [512, 274, M]], { ch: 1, color: 'copper', when: 'b' }), // → V1 のもう半分
  both([[482, 252, M], [470, 292, M], [540, 335, M], [565, 312, M], [596, 276, M]], { ch: 2, color: 'copper', when: 'b' }), // → V2
  both([[625, 254, M], [634, 290, M], [634, 335, M], [610, 340, M], [626, 278, M]], { ch: 3, color: 'copper' }), // V2 の中で、半分から半分へ
  both([[600, 254, M], [600, 292, M], [668, 296, M], [685, 334, M], [712, 330, M], [724, 276, M]], { ch: 4, color: 'copper' }), // → V3
  both([[752, 255, M], [764, 266, M], [754, 279, M]], { ch: 5, color: 'copper' }), // V3 の中
  both([[732, 279, M], [735, 315, M], [728, 342, M]], { ch: 6, color: 'copper' }), // カソードフォロワ
  both([[728, 342, M], [790, 385, HANG], [900, 430, HANG], [1000, 440, HANG], [1048, 465, F]], { ch: 6, color: 'gray' }),
  both([[1048, 465, F], [1078, 480, F], [1150, 515, F], [1201, 538, F]], { ch: 6, color: 'copper' }), // → 高音
  both([[1048, 465, F], [1078, 520, F], [1009, 538, F]], { ch: 6, color: 'copper' }),
  both([[1048, 465, F], [1118, 480, F], [1118, 520, F], [1106, 538, F]], { ch: 6, color: 'copper' }),
  both([[1201, 538, F], [1170, 532, F], [900, 532, F], [740, 534, F], [706, 538, F]], { ch: 6, color: 'copper', when: 'b' }), // → ULTRA の音量
  both([[706, 538, F], [735, 505, F], [746, 447, F]], { ch: 6, color: 'copper', when: 'b' }),
  both([[1201, 538, F], [1170, 532, F], [900, 532, F], [620, 534, F], [450, 534, F], [386, 538, F]], { ch: 6, color: 'copper', when: 'a' }), // → CLASSIC の音量
  both([[386, 538, F], [440, 520, F], [560, 505, F], [680, 470, F], [746, 447, F]], { ch: 6, color: 'copper', when: 'a' }),
  both([[746, 447, F], [782, 410, HANG], [785, 340, HANG], [759, 298, M]], { ch: 6, color: 'gray' }),
  both([[759, 298, M], [800, 296, M], [841, 334, M], [841, 294, M], [850, 279, M]], { ch: 6, color: 'copper' }), // → V4
  both([[878, 256, M], [905, 215, M], [929, 210, M], [929, 250, M], [990, 285, M], [1130, 287, M], [1138, 276, M]], { ch: 7, color: 'copper' }), // 押す側 → V5・V6
  both([[850, 256, M], [862, 200, M], [950, 205, M], [950, 252, M], [1000, 312, M], [1190, 312, M], [1275, 290, M], [1277, 276, M]], { ch: 8, color: 'copper', side: 1 }), // 引く側 → V7・V8
  both([[1277, 276, M], [1300, 290, M], [1400, 268, M], [1418, 276, M]], { ch: 8, color: 'copper', side: 1 }),
  both([[1014, 250, M], [1080, 215, M], [1162, 250, M]], { ch: 9, color: 'copper', oneway: true }),
  both([[1162, 250, M], [1200, 270, M], [1215, 215, HANG], [1190, 82, -1.2], [700, 76, -1.2], [230, 82, -1.2], [30, 110, -1.1], [20, 210, -0.9], [120, 292, -0.4]], { ch: 9, color: 'red', oneway: true }), // 板 → 出力トランス
  both([[1301, 250, M], [1365, 215, M], [1443, 250, M]], { ch: 10, color: 'copper', side: 1, oneway: true }),
  both([[1301, 250, M], [1330, 290, M], [1290, 250, HANG], [1240, 170, HANG], [1200, 72, -1.35], [700, 66, -1.35], [270, 74, -1.35], [215, 120, -1.1], [270, 215, -0.4]], { ch: 10, color: 'violet', side: 1, oneway: true }),
  both([[122, 258, -0.4], [105, 170, -0.9], [180, 92, -1.05], [700, 86, -1.05], [1250, 74, -1.05], [1355, 80, -1.2], [1372, 108, -1.45]], { ch: 11, color: 'orange', tube: false }), // トランス → インピーダンスの切り替え → 端子
  both([[1316, 120, -1.45], [1200, 150, -1.45], [1090, 150, -1.45], [1064, 118, -1.45]], { ch: 11, color: 'copper', tube: false }),
];
const SIDE = { a: ['clean', 'crunch'], b: ['lead1', 'lead2'] };
/** そのモードで使う道か */
export const used = (when, mode) => !when || SIDE[when].includes(mode);

export const SIZE_DSL = [832, 462];
/** kit = instrument_amp_view.js の部品 */
export function drawDsl({ svg, text: label, wire, bottle, cell, scope, speaker, SIZE }) {
  const back = [], deck = [], wires = [], front = [], glass = [], text = (x, y, words) => label(x, y, words, 12.5);
  const rect = (x, y, width, height, fill, more = {}) => svg('rect', { x, y, width, height, fill, ...more });
  const board = ([x0, y0, x1, y1], fill, more) => rect(X(x0), Y(y0), (x1 - x0) * K, (y1 - y0) * K, fill, { rx: 1.5, stroke: '#0e2f27', ...more });
  const part = ([kind, px, py]) => { const [w, h, fill] = SHAPE[kind]; return rect(X(px) - w * K / 2, Y(py) - h * K / 2, w * K, h * K, fill, { rx: 1.2, stroke: '#0b1a15', 'stroke-width': 0.5 }); };

  /* 上の段 */
  const block = (from, to, tall, bell) => back.push(rect(X(from), TOP - tall, (to - from) * K, tall, '#26282c', { rx: 2, stroke: '#0f1211' }), rect(X(from) + 8, TOP - tall - bell, (to - from) * K - 16, bell + 3, '#a4a8ab', { rx: 6 }));
  block(110, 310, 80, 24); block(1612, 1812, 92, 26);
  back.push(text(X(210), TOP - 112, '出力トランス'), text(X(1712), TOP - 126, '電源トランス'));
  deck.push(rect(0, TOP, 732, 5, '#a7a48f'), rect(0, TOP + 5, 732, 37, '#b58f3c'), rect(0, TOP + 5, 732, 6, '#d2ad58'));
  for (const [px] of JACKS) deck.push(svg('circle', { cx: X(px), cy: TOP + 26, r: 7, fill: '#1c1d20', stroke: '#5b5e63', 'stroke-width': 1.5 }), svg('circle', { cx: X(px), cy: TOP + 26, r: 2.6, fill: '#000' }));
  deck.push(rect(X(1316) - 9, TOP + 19, 18, 13, '#202125', { rx: 2 }), rect(X(1681) - 17, TOP + 17, 34, 18, '#1b1c1f', { rx: 3 }));

  /* 下の段 */
  deck.push(rect(0, BELOW, 732, 188, '#8f8a62'), rect(0, BELOW, 732, 6, '#6e6c55'), rect(0, BELOW + 187, 732, 27, '#5d5e54'));
  for (const [x, y, w, h, coil] of [[210, 262, 170, 150, '#d9b04a'], [1712, 356, 190, 170, '#e6cf2a']]) deck.push(rect(X(x - w / 2), Y(y - h / 2), w * K, h * K, '#33363a', { rx: 2 }), rect(X(x - w * 0.34), Y(y - h * 0.42), w * 0.68 * K, h * 0.84 * K, coil, { rx: 4 }));
  deck.push(board(MAIN, '#1f6a50'), board(MAINS, '#2a6149'));
  VALVES.forEach(([px, py], i) => {
    const r = i > 3 ? 15 : 13;
    deck.push(svg('circle', { cx: X(px), cy: Y(py), r, fill: '#8d7a66', stroke: '#4a3f34' }), svg('circle', { cx: X(px), cy: Y(py), r: r * 0.3, fill: '#17100d' }));
    for (let n = 0; n < (i > 3 ? 8 : 9); n++) { const a = (n + 0.5) / (i > 3 ? 8 : 9.6) * 2 * Math.PI; deck.push(svg('circle', { cx: X(px) + Math.cos(a) * r * 0.68, cy: Y(py) + Math.sin(a) * r * 0.68, r: 1.3, fill: '#d6d7cf' })); }
  });
  deck.push(...ON_MAIN.map(part));
  for (const [kind, px, py] of ROUND_MAIN) { const [r, fill] = ROUND[kind]; deck.push(svg('circle', { cx: X(px), cy: Y(py), r: r * K, fill }), svg('circle', { cx: X(px), cy: Y(py), r: r * K * 0.74, fill: kind === 'big' ? '#0c0d0f' : '#c9ccd0' })); }
  deck.push(board(FRONT, '#45665a'), ...ON_FRONT.map(part), board(REAR, '#3f7a68', { opacity: 0.35 }));
  for (const [px, py] of JACKS) deck.push(rect(X(px) - 10, Y(88), 20, (py - 70) * K, '#1b1d20', { rx: 2, stroke: '#7f8287' }));
  deck.push(rect(X(1316) - 16, Y(88), 32, 14, '#1b1d20', { rx: 2 }), rect(X(177) - 11, Y(500), 22, 18, '#1b1d20', { rx: 2, stroke: '#7f8287' }));
  for (const [px, name] of POTS) front.push(rect(X(px) - 11, Y(528), 22, 7, '#5c9a4a', { rx: 1 }), rect(X(px) - 11, Y(576), 22, 11, '#1a1b1e', { rx: 2 }), label(X(px), Y(568), name, name.length > 3 ? 8 : 11));
  front.push(label(X(177), Y(568), '入力', 11));
  for (const [from, to, words] of [[268, 386, 'CLASSIC'], [587, 706, 'ULTRA']]) front.push(svg('path', { d: `M${X(from) - 11} ${Y(612)}v4H${X(to) + 11}v-4`, fill: 'none', stroke: '#c9ccd0' }), label(X((from + to) / 2), Y(650), words, 11));

  for (const { points, color, side = 0, ...rest } of ROADS) wires.push(...wire(rest.ch, route(points, X, Y), side, { color: WIRE[color], width: color === 'gray' ? 3.4 : 2.2, ...rest }));

  /* 真空管と波形 */
  VALVES.forEach(([px], i) => {
    const x = X(px);
    if (i < 4) {
      // 信号は、V1〜V3 では回路図の B の側から先に通る
      const side = (h) => (i === 3 ? h : 0);
      glass.push(bottle(x, TOP, SIZE.small, 1.2, (y, h, w) => [0, 1].flatMap((half) => cell(1 + i * 2 + half, x + (half ? 1 : -1) * w * 0.215, y, w * 0.24, h, side(half)))));
      for (const half of [0, 1]) glass.push(...scope(x - 22.5 + 23 * half, 70, 22, 24, 1 + i * 2 + half, side(half)));
      glass.push(label(x, 62, `V${i + 1}`, 12.5));
    } else {
      const side = i > 5 ? 1 : 0;
      glass.push(bottle(x, TOP, SIZE.EL34, 1.06, (y, h, w) => cell(9 + side, x, y, w * 0.5, h, side)), label(x, 46, `V${i + 1}`, 12.5));
    }
  });
  glass.push(text(X(678), 44, '12AX7'), text(X(1216), 12, 'EL34'));
  for (const side of [0, 1]) glass.push(...scope(X(1076 + side * 284) - 40, 16, 80, 18, 9 + side, side));
  const cord = wire(11, `M${X(OUT)} ${TOP + 26}V${TOP + 44}H752V132H760`, 0, { tube: false, color: '#17181b', width: 3.4 });
  return [...back, ...deck, ...wires, ...front, ...cord, ...glass, ...speaker(11, 786, 132, 36), ...scope(746, 186, 78, 30, 11, 0, true), text(785, 228, 'スピーカー')];
}

/* 3D（instrument_amp_3d.js）へ渡す表。真空管とトランスの高さは、シャーシを横から撮った写真（bustedgear.com）から。基板の高さは推定 */
const PX = 80.7, HIGH = -0.36, LOW = -1.2; // 1mm = 2.76px を、ほかのアンプと同じ大きさ（1 = 29.2mm）にする
const lay = (list, under) => list.map(([kind, x, y]) => { const [w, h, color, tall] = SHAPE[kind]; return { x, y, w, h, color, under, tall, bar: kind === 'tan' || (kind === 'res' && 'plain') }; });
export const SPACE_DSL = {
  px: PX, mid: [957, 302], walls: [5, 1910, 60, 545], deep: 2.4, socket: '#8d7a66', wires: WIRE, cone: 11, jack: OUT,
  valves: VALVES.map((at, i) => ({ at, size: i < 4 ? [22, 49, 0] : [33, 98, 14], cells: i < 4 ? [[1 + i * 2, 0], [2 + i * 2, i === 3 ? 1 : 0]] : [i > 5 ? [10, 1] : [9, 0]] })),
  boards: [{ at: MAIN, y: HIGH, color: '#1d6a52' }, { at: FRONT, y: LOW, color: '#3c5f52' }, { at: REAR, y: LOW, color: '#3c7462', clear: 0.35 }, { at: MAINS, y: LOW, color: '#2a6149' }],
  parts: [...lay(ON_MAIN, HIGH - 0.03), ...lay(ON_FRONT, LOW - 0.03)],
  pots: POTS.map(([px]) => px), names: POTS.map(([, name, way]) => (way === 'a' ? '' : name)), potSize: 0.2, potY: -1.05,
  roads: ROADS, height: () => M,
  strip: [['V1', [[1, 0], [2, 0]]], ['V2', [[3, 0], [4, 0]]], ['V3', [[5, 0], [6, 0]]], ['V4', [[7, 0], [8, 1]]], ['V5・V6', [[9, 0]]], ['V7・V8', [[10, 1]]], ['スピーカー', [[11, 0]]]],
  build({ X: x, Z, box, rod, can, block, matte, metal, black, rear, face }) {
    block(x(210), Z(262), 2.45, 2.3, 2.3, '#d9b04a'); block(x(1712), Z(356), 2.5, 2.6, 2.4, '#e6cf2a');
    for (const [kind, px, py] of ROUND_MAIN) { const [r, color, tall] = ROUND[kind]; can(x(px), Z(py), r / PX, tall, color, HIGH - 0.03); }
    for (const [px] of JACKS) { box(0.5, 0.5, 0.75, black, x(px), LOW - 0.28, rear - 0.45); rod(0.2, 0.12, metal('#2a2c30', 0.4), x(px), LOW - 0.28, rear + 0.06, 'z'); }
    box(0.75, 0.45, 0.5, black, x(1316), LOW - 0.26, rear - 0.35); box(0.95, 0.75, 0.6, black, x(1681), LOW + 0.1, rear - 0.25);
    box(0.5, 0.5, 0.75, black, x(177), LOW - 0.1, face + 0.42); rod(0.19, 0.12, metal('#1f2125', 0.4), x(177), LOW - 0.1, face - 0.05, 'z');
    for (const [px, color] of [[1665, '#17181b'], [1760, '#b3202a']]) box(0.5, 0.75, 0.6, matte(color, 0.4), x(px), LOW + 0.05, face + 0.1);
    for (const [px, py] of [[410, 200], [1495, 200], [410, 432], [1495, 432], [960, 432]]) rod(0.05, -HIGH, metal('#c2a45a'), x(px), HIGH / 2, Z(py));
  },
};
