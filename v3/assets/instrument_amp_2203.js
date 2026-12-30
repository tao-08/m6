/* =====================================================================
 *  assets/instrument_amp_2203.js — JCM800（2203）の中の絵。実物の配置
 * =====================================================================
 *  位置は 1981年の 2203 のシャーシを真上から撮った写真（brizyamps.com）を測った。数字は、その写真の px のまま書く（1mm ≒ 3.4px）。
 *  上の段 = 裏から見た真空管とトランス、下の段 = シャーシを裏返して見た基板。どちらも左が V1 で、真空管の真下がその足になる。
 *  信号の道は 2203 の配置図（Triode Electronics）と写真の線の色から。写真で隠れて見えない所の線は推定。
 *  写真はカナダ向けで、右側にヒューズの基板がある。ほかの国向けには無いので描かず、そこに波形を置く
 * ===================================================================== */
const K = 1 / 2.5, TOP = 172, BELOW = 218;                         // 縮尺、シャーシの上の面の高さ、下の段の始まり
const X = (px) => (px - 60) * K, Y = (py) => BELOW + (py - 110) * K;
const VALVES = [328, 518, 715, 903, 1098, 1297, 1495];             // V1〜V7
const BOARD = [205, 298, 918, 553];
/** 基板の近くの写真（1630 × 585px が基板）の位置 → 全体の写真の位置 */
const bx = (px) => BOARD[0] + (px - 115) * 0.4374, by = (py) => BOARD[1] + (py - 525) * 0.4374;
/** 点の並び → 角を丸めた線 */
function route(points) {
  const p = points.map(([x, y]) => [X(x), Y(y)]);
  let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]], cut = (q) => { const far = Math.hypot(q[0] - b[0], q[1] - b[1]) || 1, r = Math.min(9, far / 2) / far; return `${(b[0] + (q[0] - b[0]) * r).toFixed(1)} ${(b[1] + (q[1] - b[1]) * r).toFixed(1)}`; };
    d += `L${cut(a)}Q${b[0].toFixed(1)} ${b[1].toFixed(1)} ${cut(c)}`;
  }
  return `${d}L${p.at(-1)[0].toFixed(1)} ${p.at(-1)[1].toFixed(1)}`;
}
// 基板の部品 [種類, x, y]（基板の近くの写真の px）。cap = 赤いコンデンサ、big = 1W の抵抗、res = 抵抗、pale = 黄色い抵抗、tank = 電解コンデンサ、disc = 小さいコンデンサ
const PARTS = [
  ['wide', 240, 795], ['res', 335, 805], ['cap', 435, 755], ['pale', 490, 665], ['pale', 528, 655], ['box', 530, 765], ['res', 625, 815], ['res', 663, 815], ['disc', 703, 815], ['res', 738, 805], ['pale', 800, 815],
  ['res', 880, 665], ['cap', 860, 820], ['cap', 893, 820], ['big', 940, 835], ['big', 990, 835], ['cap', 1040, 820], ['res', 1071, 705], ['res', 1108, 705], ['res', 1143, 705], ['res', 1105, 850], ['cap', 1183, 822], ['res', 1240, 815], ['cap', 1308, 825],
  ['res', 1328, 700], ['tag', 1355, 595], ['disc', 1382, 705], ['pale', 1405, 695], ['res', 1345, 895], ['res', 1380, 895], ['cap', 1440, 825], ['big', 1493, 735], ['big', 1500, 915], ['res', 1540, 675], ['res', 1541, 820], ['tank', 1610, 835], ['tank', 1695, 835], ['trim', 1570, 960],
];
const SHAPE = { wide: [90, 140, '#c23a2e'], cap: [42, 100, '#cf4034'], big: [44, 130, '#8e2f2b'], res: [22, 78, '#a2392f'], pale: [20, 74, '#d8bb77'], tank: [62, 120, '#191b20'], box: [46, 92, '#3a3d3c'], disc: [26, 44, '#b0622c'], tag: [70, 70, '#cf7a33'], trim: [70, 100, '#17181b'] };
const POTS = [[515, 'ゲイン'], [635, '音量'], [760, '高音'], [885, '中音'], [1010, '低音'], [1132, 'プレゼンス']];
const WIRE = { shield: '#23252a', blue: '#3f74b8', yellow: '#cfae3a', green: '#4c9a4a', pink: '#d99c86', brown: '#6d4430', violet: '#7a5a9c', copper: '#b0743a', red: '#b23a31' };

export const SIZE_2203 = [832, 470];
/** kit = instrument_amp_view.js の部品（svg, text, wire, bottle, cell, scope, speaker と大きさの表） */
export function draw2203({ svg, text: label, wire, bottle, cell, scope, speaker, SIZE }) {
  const back = [], deck = [], wires = [], front = [];
  const text = (x, y, words) => label(x, y, words, 12.5);
  const rect = (x, y, width, height, fill, more = {}) => svg('rect', { x, y, width, height, fill, ...more });
  const run = (ch, points, color, side = 0, opts = {}) => wires.push(...wire(ch, route(points), side, { color: WIRE[color], width: color === 'shield' ? 4 : 2.6, ...opts }));

  /* 上の段: 奥のトランスとコンデンサ */
  const block = (from, to, tall, fill, more) => rect(X(from), TOP - tall, (to - from) * K, tall, fill, { rx: 4, stroke: '#0f1211', ...more });
  for (const [from, to, tall] of [[475, 605, 98], [1154, 1272, 112], [1290, 1405, 112], [1619, 1786, 106]]) back.push(block(from, to, tall, '#2b5f9e'), block(from, to, 14, '#7c7048', { rx: 1 }), svg('ellipse', { cx: X((from + to) / 2), cy: TOP - tall + 1, rx: (to - from) * K / 2, ry: 5, fill: '#1c2024' }));
  back.push(block(607, 788, 96, '#7d8078'), block(655, 740, 104, '#33363a')); // チョーク
  back.push(block(805, 1108, 150, '#6f736f', { rx: 3 }), block(845, 1068, 138, '#8b8f89', { rx: 12 })); // 出力トランス
  back.push(block(1447, 1590, 146, '#7a7e78', { rx: 12 }), block(1575, 1760, 158, '#2f3236', { rx: 2 }), block(1745, 1840, 146, '#7a7e78', { rx: 12 })); // 電源トランス
  back.push(text(X(956), TOP - 142, '出力トランス'), text(X(1668), TOP - 142, '電源トランス'));

  /* シャーシの上の面と、裏のパネル */
  deck.push(rect(X(60), TOP, 732, 5, '#a7a48f'), rect(X(60), TOP + 5, 732, 37, '#b58f3c'), rect(X(60), TOP + 5, 732, 6, '#d2ad58'));
  for (const px of [970, 1095]) deck.push(svg('circle', { cx: X(px), cy: TOP + 26, r: 7, fill: '#1c1d20', stroke: '#5b5e63', 'stroke-width': 1.5 }), svg('circle', { cx: X(px), cy: TOP + 26, r: 2.6, fill: '#000' }));
  for (const px of [1228, 1404]) deck.push(svg('circle', { cx: X(px), cy: TOP + 26, r: 12, fill: '#202125' }), rect(X(px) - 5, TOP + 21, 10, 10, '#4a4c52', { rx: 2 }));
  deck.push(rect(X(1565) - 17, TOP + 17, 34, 18, '#1b1c1f', { rx: 5 }), svg('circle', { cx: X(1760), cy: TOP + 26, r: 8, fill: '#1b1c1f' }));

  /* 下の段: シャーシの中 */
  deck.push(rect(X(60), BELOW, 732, 252, '#8d8a6d'), rect(X(60), BELOW, 732, 7, '#6e6c55'), rect(X(60), BELOW + 224, 732, 28, '#5d5e54'));
  for (const [px, py] of [[1008, 393], [895, 580], [1838, 437], [1818, 550]]) deck.push(svg('circle', { cx: X(px), cy: Y(py), r: 9, fill: '#111214', stroke: '#2f3135', 'stroke-width': 3 }));
  deck.push(svg('circle', { cx: X(1685), cy: Y(245), r: 21, fill: '#2b62b0' }), svg('circle', { cx: X(1685), cy: Y(245), r: 15, fill: '#1f242b' }));
  for (const px of [970, 1095]) deck.push(rect(X(px) - 11, Y(125), 22, 32, '#1b1d20', { rx: 2, stroke: '#7f8287' }));
  for (const px of [1228, 1404]) deck.push(rect(X(px) - 26, Y(125), 52, 18, '#1b1d20', { rx: 7 }));
  VALVES.forEach((px, i) => {
    const big = i > 2, r = big ? 18 : 12;
    deck.push(svg('circle', { cx: X(px), cy: Y(232), r: r + (big ? 4 : 1), fill: '#a9a58a' }), svg('circle', { cx: X(px), cy: Y(232), r, fill: '#5a3527', stroke: '#2d1b14' }), svg('circle', { cx: X(px), cy: Y(232), r: r * 0.36, fill: '#17100d' }));
    for (let n = 0; n < (big ? 8 : 9); n++) { const a = (n + 0.5) / (big ? 8 : 9.6) * 2 * Math.PI; deck.push(svg('circle', { cx: X(px) + Math.cos(a) * r * 0.72, cy: Y(232) + Math.sin(a) * r * 0.72, r: 1.5, fill: '#cfd0c8' })); }
  });
  const [x0, y0, x1, y1] = BOARD;
  deck.push(rect(X(x0), Y(y0), (x1 - x0) * K, (y1 - y0) * K, '#1f5a49', { rx: 1.5, stroke: '#123a30' }));
  for (let i = 0; i < 16; i++) { const px = bx(230 + i * 92); deck.push(svg('path', { d: `M${X(px)} ${Y(by(600))}V${Y(by(1040))}`, stroke: '#3a7a5c', 'stroke-width': 5, opacity: 0.45 })); }
  for (const [kind, px, py] of PARTS) {
    const [w, h, fill] = SHAPE[kind], [wide, tall] = [w * 0.4374 * K, h * 0.4374 * K], [cx, cy] = [X(bx(px)), Y(by(py))];
    front.push(svg('path', { d: `M${cx} ${cy - tall / 2 - 4}v${tall + 8}`, stroke: '#c9cbc6', 'stroke-width': 1 }), rect(cx - wide / 2, cy - tall / 2, wide, tall, fill, { rx: kind === 'disc' || kind === 'trim' ? 3 : 1.2, stroke: '#0b1a15', 'stroke-width': 0.5 }));
    if (kind === 'res' || kind === 'big' || kind === 'pale') for (const [at, c] of [[0.22, '#e8c04a'], [0.45, '#1b1512'], [0.68, '#e08a35']]) front.push(rect(cx - wide / 2, cy - tall / 2 + tall * at, wide, 1.6, c));
  }
  // つまみ
  for (const [px, name] of POTS) front.push(rect(X(px) - 20, Y(625), 40, 24, '#a5a79f', { rx: 4, stroke: '#5b5d57' }), rect(X(px) - 17, Y(672), 34, 6, '#6b4130', { rx: 2 }), rect(X(px) - 11, Y(716), 22, 12, '#1a1b1e', { rx: 2 }), label(X(px), Y(711), name, name.length > 4 ? 10.5 : 12.5));
  front.push(rect(X(395) - 20, Y(610), 40, 34, '#1c1e22', { rx: 3, stroke: '#585b60' }), rect(X(395) - 15, Y(628), 12, 3, '#d3a94e'), rect(X(395) - 15, Y(655), 12, 3, '#d3a94e'), text(X(395), Y(711), '入力'));

  /* 信号の道。ch: 0 入力, 1〜6 小さい真空管の半分ずつ, 7・8 出力管, 9 スピーカー */
  const E = (px, py) => [bx(px), by(py)];
  run(0, [[380, 640], [250, 612], [172, 520], [165, 330], [215, 262], [300, 262], [345, 248]], 'shield', 0, { tube: false });           // 入力 → V1
  run(1, [[352, 226], [415, 228], [418, 310], E(568, 640), E(435, 700), E(435, 860), E(575, 1040), [420, 572], [430, 618]], 'blue');    // V1 の板 → コンデンサ → 入力の横の抵抗
  run(1, [[430, 618], [462, 640], [500, 650]], 'pink');                                                                                 // → ゲイン
  run(1, [[515, 640], [470, 592], [300, 582], [190, 505], [148, 420], [150, 300], [205, 208], [306, 212]], 'shield');                    // ゲイン → V1 のもう半分
  run(2, [[304, 236], [276, 262], [282, 306], E(455, 640), E(528, 720), E(528, 850), E(625, 850), E(630, 590), [462, 262], [502, 240]], 'blue'); // → V2
  run(3, [[506, 214], [518, 205], [532, 214]], 'red');                                                                                  // V2 の中で、半分から半分へ
  run(4, [[532, 244], [556, 270], E(778, 575), E(778, 740), E(862, 760), E(862, 890), E(853, 1035), [560, 575], [720, 590], [748, 648]], 'yellow'); // カソードフォロワ → トーン回路
  run(4, [E(893, 760), E(893, 890), E(942, 1035), [600, 566], [840, 586], [878, 645]], 'brown');
  run(4, [[905, 640], [930, 604], [1000, 604], [1008, 645]], 'pink');
  run(4, [[770, 640], [745, 610], [655, 604], [640, 645]], 'pink');                                                                      // 高音の真ん中 → 音量
  run(4, [[625, 645], [690, 590], E(1033, 1035), E(1040, 890), E(1040, 740), E(1038, 580), [656, 262], [698, 240]], 'brown');             // 音量 → V3
  run(5, [[700, 222], [642, 222], [640, 270], E(1180, 580), E(1308, 740), E(1308, 900), E(1240, 940), E(1235, 580), [700, 290], [830, 290], [886, 262], [903, 250]], 'green', 0);
  run(5, [[903, 250], [945, 282], [1060, 282], [1098, 250]], 'violet', 0);
  run(6, [[735, 226], [785, 235], [775, 300], E(1430, 600), E(1440, 740), E(1440, 900), E(1590, 960), [930, 470], [945, 306], [1240, 306], [1297, 250]], 'blue', 1);
  run(6, [[1297, 250], [1340, 290], [1450, 290], [1495, 250]], 'green', 1);
  run(7, [[890, 216], [870, 180], [1000, 186], [1080, 214]], 'red', 0, { oneway: true });
  run(7, [[1080, 214], [1030, 250], [1012, 330], [1008, 390]], 'red', 0, { oneway: true });                                             // 板 → 出力トランス
  run(8, [[1495, 214], [1450, 190], [1340, 190], [1297, 214]], 'blue', 1, { oneway: true });
  run(8, [[1297, 214], [1200, 268], [1040, 330], [1014, 390]], 'blue', 1, { oneway: true });
  run(9, [[895, 580], [940, 520], [1020, 470], [1160, 330], [1190, 190], [1228, 160]], 'yellow', 0, { tube: false });                    // トランス → 切り替え → 出口
  run(9, [[1228, 140], [1160, 128], [1095, 140]], 'yellow', 0, { tube: false });

  /* 真空管と波形 */
  const glass = [];
  VALVES.forEach((px, i) => {
    const x = X(px);
    if (i < 3) {
      const own = 1 + i * 2, side = (h) => (i === 2 ? h : 0);
      glass.push(bottle(x, TOP, SIZE.small, 1.37, (y, h, w) => [0, 1].flatMap((half) => cell(own + half, x + (half ? 1 : -1) * w * 0.215, y, w * 0.24, h, side(half)))));
      for (const half of [0, 1]) glass.push(...scope(x - 33 + 34 * half, 62, 32, 24, own + half, side(half)));
      glass.push(text(x, 54, `V${i + 1} 12AX7`));
    } else {
      const side = i > 4 ? 1 : 0;
      glass.push(bottle(x, TOP, SIZE.EL34, 1.37, (y, h, w) => cell(7 + side, x, y, w * 0.5, h, side)), text(x, 12, `V${i + 1} EL34`));
    }
  });
  for (const side of [0, 1]) glass.push(...scope(X(1130 + side * 270), Y(400), 92, 44, 7 + side, side), text(X(1130 + side * 270) + 46, Y(400) + 56, side ? 'V6・V7' : 'V4・V5'));
  // スピーカー（箱は別）
  const cord = wire(9, `M${X(1095)} ${TOP + 26}V${TOP + 44}H752V132H760`, 0, { tube: false, color: '#17181b', width: 3.4 });
  return [...back, ...deck, ...wires, ...front, ...cord, ...glass, ...speaker(9, 786, 132, 36), ...scope(746, 186, 78, 30, 9, 0, true), text(785, 228, 'スピーカー')];
}
