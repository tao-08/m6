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
export const VALVES = [328, 518, 715, 903, 1098, 1297, 1495];             // V1〜V7
export const BOARD = [205, 298, 918, 553];
/** 基板の近くの写真（1630 × 585px が基板）の位置 → 全体の写真の位置 */
export const bx = (px) => BOARD[0] + (px - 115) * 0.4374, by = (py) => BOARD[1] + (py - 525) * 0.4374;
/** 点の並び → 角を丸めた線 */
export function route(points, toX = X, toY = Y) {
  const p = points.map(([x, y]) => [toX(x), toY(y)]);
  let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]], cut = (q) => { const far = Math.hypot(q[0] - b[0], q[1] - b[1]) || 1, r = Math.min(9, far / 2) / far; return `${(b[0] + (q[0] - b[0]) * r).toFixed(1)} ${(b[1] + (q[1] - b[1]) * r).toFixed(1)}`; };
    d += `L${cut(a)}Q${b[0].toFixed(1)} ${b[1].toFixed(1)} ${cut(c)}`;
  }
  return `${d}L${p.at(-1)[0].toFixed(1)} ${p.at(-1)[1].toFixed(1)}`;
}
// 基板の部品 [種類, x, y]（基板の近くの写真の px）。cap = 赤いコンデンサ、big = 1W の抵抗、res = 抵抗、pale = 黄色い抵抗、tank = 電解コンデンサ、disc = 小さいコンデンサ
export const PARTS = [
  ['wide', 240, 795], ['res', 335, 805], ['cap', 435, 755], ['pale', 490, 665], ['pale', 528, 655], ['box', 530, 765], ['res', 625, 815], ['res', 663, 815], ['disc', 703, 815], ['res', 738, 805], ['pale', 800, 815],
  ['res', 880, 665], ['cap', 860, 820], ['cap', 893, 820], ['big', 940, 835], ['big', 990, 835], ['cap', 1040, 820], ['res', 1071, 705], ['res', 1108, 705], ['res', 1143, 705], ['res', 1105, 850], ['cap', 1183, 822], ['res', 1240, 815], ['cap', 1308, 825],
  ['res', 1328, 700], ['tag', 1355, 595], ['disc', 1382, 705], ['pale', 1405, 695], ['res', 1345, 895], ['res', 1380, 895], ['cap', 1440, 825], ['big', 1493, 735], ['big', 1500, 915], ['res', 1540, 675], ['res', 1541, 820], ['tank', 1610, 835], ['tank', 1695, 835], ['trim', 1570, 960],
];
export const SHAPE = { wide: [90, 140, '#c23a2e'], cap: [42, 100, '#cf4034'], big: [44, 130, '#8e2f2b'], res: [22, 78, '#a2392f'], pale: [20, 74, '#d8bb77'], tank: [62, 120, '#191b20'], box: [46, 92, '#3a3d3c'], disc: [26, 44, '#b0622c'], tag: [70, 70, '#cf7a33'], trim: [70, 100, '#17181b'] };
export const POTS = [[515, 'ゲイン'], [635, 'ボリューム'], [760, 'トレブル'], [885, 'ミドル'], [1010, 'ベース'], [1132, 'プレゼンス']];
export const WIRE = { shield: '#23252a', blue: '#3f74b8', yellow: '#cfae3a', green: '#4c9a4a', pink: '#d99c86', brown: '#6d4430', violet: '#7a5a9c', copper: '#b0743a', red: '#b23a31' };

/* 信号の道（全体の写真の px）。ch: 0 入力, 1〜6 小さい真空管の半分ずつ, 7・8 出力管, 9 スピーカー。side = 押す側と引く側 */
const E = (px, py) => [bx(px), by(py)];
export const ROADS = [
  { ch: 0, color: 'shield', tube: false, points: [[380, 640], [250, 612], [172, 520], [165, 330], [215, 262], [300, 262], [345, 248]] }, // 入力 → V1
  { ch: 1, color: 'blue', points: [[352, 226], [415, 228], [418, 310], E(568, 640), E(435, 700), E(435, 860), E(575, 1040), [420, 572], [430, 618]] }, // V1 の板 → コンデンサ → 入力の横の抵抗
  { ch: 10, color: 'blue', tube: false, points: [[398, 640], [408, 612], [430, 618]] }, // LOW の入力。1段目を通らず、ここへ入る
  { ch: 1, other: { low: 10 }, color: 'pink', points: [[430, 618], [462, 640], [500, 650]] }, // → ゲイン
  { ch: 1, other: { low: 10 }, color: 'shield', points: [[515, 640], [470, 592], [300, 582], [190, 505], [148, 420], [150, 300], [205, 208], [306, 212]] }, // ゲイン → V1 のもう半分
  { ch: 2, color: 'blue', points: [[304, 236], [276, 262], [282, 306], E(455, 640), E(528, 720), E(528, 850), E(625, 850), E(630, 590), [462, 262], [502, 240]] }, // → V2
  { ch: 3, color: 'red', points: [[506, 214], [518, 205], [532, 214]] }, // V2 の中で、半分から半分へ
  { ch: 4, color: 'yellow', points: [[532, 244], [556, 270], E(778, 575), E(778, 740), E(862, 760), E(862, 890), E(853, 1035), [560, 575], [720, 590], [748, 648]] }, // カソードフォロワ → トーン回路
  { ch: 4, color: 'brown', points: [E(893, 760), E(893, 890), E(942, 1035), [600, 566], [840, 586], [878, 645]] },
  { ch: 4, color: 'pink', points: [[905, 640], [930, 604], [1000, 604], [1008, 645]] },
  { ch: 4, color: 'pink', points: [[770, 640], [745, 610], [655, 604], [640, 645]] }, // 高音の真ん中 → 音量
  { ch: 4, color: 'brown', points: [[625, 645], [690, 590], E(1033, 1035), E(1040, 890), E(1040, 740), E(1038, 580), [656, 262], [698, 240]] }, // 音量 → V3
  { ch: 5, color: 'green', points: [[700, 222], [642, 222], [640, 270], E(1180, 580), E(1308, 740), E(1308, 900), E(1240, 940), E(1235, 580), [700, 290], [830, 290], [886, 262], [903, 250]] },
  { ch: 5, color: 'violet', points: [[903, 250], [945, 282], [1060, 282], [1098, 250]] },
  { ch: 6, color: 'blue', side: 1, points: [[735, 226], [785, 235], [775, 300], E(1430, 600), E(1440, 740), E(1440, 900), E(1590, 960), [930, 470], [945, 306], [1240, 306], [1297, 250]] },
  { ch: 6, color: 'green', side: 1, points: [[1297, 250], [1340, 290], [1450, 290], [1495, 250]] },
  { ch: 7, color: 'red', oneway: true, points: [[890, 216], [870, 180], [1000, 186], [1080, 214]] },
  { ch: 7, color: 'red', oneway: true, points: [[1080, 214], [1030, 250], [1012, 330], [1008, 390]] }, // 板 → 出力トランス
  { ch: 8, color: 'blue', side: 1, oneway: true, points: [[1495, 214], [1450, 190], [1340, 190], [1297, 214]] },
  { ch: 8, color: 'blue', side: 1, oneway: true, points: [[1297, 214], [1200, 268], [1040, 330], [1014, 390]] },
  { ch: 9, color: 'yellow', tube: false, points: [[895, 580], [940, 520], [1020, 470], [1160, 330], [1190, 190], [1228, 160]] }, // トランス → 切り替え → 出口
  { ch: 9, color: 'yellow', tube: false, points: [[1228, 140], [1160, 128], [1095, 140]] },
];

export const SIZE_2203 = [832, 470];
/** kit = instrument_amp_view.js の部品（svg, text, wire, bottle, cell, scope, speaker と大きさの表） */
export function draw2203({ svg, text: label, wire, bottle, cell, scope, speaker, SIZE }) {
  const back = [], deck = [], wires = [], front = [];
  const text = (x, y, words) => label(x, y, words, 12.5);
  const rect = (x, y, width, height, fill, more = {}) => svg('rect', { x, y, width, height, fill, ...more });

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

  for (const { ch, points, color, side = 0, ...opts } of ROADS) wires.push(...wire(ch, route(points), side, { color: WIRE[color], width: color === 'shield' ? 4 : 2.6, ...opts }));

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

/* 3D（instrument_amp_3d.js）へ渡す表。高さは、真空管とトランスは裏側の写真から、基板の部品と線は推定 */
const PCB = -0.55, UNDER = PCB - 0.03, [B0, B1, B2, B3] = BOARD;
const SMALL = [22, 49, 0], EL34 = [33, 98, 14];
export const SPACE_2203 = {
  px: 100, mid: [975, 425], walls: [60, 1890, 110, 740], deep: 2.2, socket: '#5a3527', wires: WIRE, cone: 9, jack: 1095,
  valves: VALVES.map((px, i) => ({ at: [px, 232], size: i < 3 ? SMALL : EL34, cells: i < 3 ? [[1 + i * 2, 0], [2 + i * 2, i === 2 ? 1 : 0]] : [i > 4 ? [8, 1] : [7, 0]] })),
  boards: [{ at: BOARD, y: PCB, color: '#1d6a52' }],
  parts: PARTS.map(([kind, px, py]) => { const [w, h, color] = SHAPE[kind]; return { x: bx(px), y: by(py), w: w * 0.4374, h: h * 0.4374, color, under: UNDER, bar: kind === 'tank' ? 'plain' : ['res', 'big', 'pale'].includes(kind), tall: { wide: 0.55, cap: 0.4 }[kind] ?? 0.26 }; }),
  pots: POTS.map(([px]) => px), names: POTS.map(([, name]) => name), potSize: 0.42, potY: -1.1,
  roads: [...ROADS, ...[0, 1].map((side) => ({ ch: 7 + side, color: side ? 'blue' : 'red', side, oneway: true, points: [[1008 + side * 6, 393, 0], [1006 + side * 6, 400, 0.25], [985 + side * 12, 420, 0.7]] }))], // 最後の2本は、穴から出力トランスへ
  height: ([px, py]) => (px > B0 - 6 && px < B2 + 6 && py > B1 - 8 && py < B3 + 8 ? UNDER - 0.1 : py > 595 ? -0.95 : py < 170 ? -0.9 : VALVES.some((v) => Math.hypot(px - v, py - 232) < 48) ? -0.34 : Math.hypot(px - 1010, py - 391) < 8 || Math.hypot(px - 895, py - 580) < 8 ? -0.02 : -0.5),
  strip: [['V1', [[1, 0], [2, 0]]], ['V2', [[3, 0], [4, 0]]], ['V3', [[5, 0], [6, 1]]], ['V4・V5', [[7, 0]]], ['V6・V7', [[8, 1]]], ['スピーカー', [[9, 0]]]],
  build({ X, Z, box, rod, transformer, matte, metal, black, rear, face, ring }) {
    transformer(X(956), -0.9, 3.0, 3.75, 2.6, 'z');  // 出力
    transformer(X(1643), -0.7, 3.8, 3.9, 3.0, 'x');  // 電源
    transformer(X(697), -1.0, 1.8, 2.5, 1.7, 'x');   // チョーク
    for (const [px, z] of [[540, 0.1], [1213, -0.1], [1347, -0.1], [1213, -1.6], [1347, -1.6], [1685, 1.8]]) {
      rod(0.6, 2.5, matte('#2765b8', 0.35), X(px), 1.4, z); rod(0.62, 0.5, metal('#b09a58', 0.4), X(px), 0.25, z); rod(0.52, 0.04, black, X(px), 2.66, z);
    }
    for (const [px, py] of [[225, 318], [900, 325], [222, 528], [735, 537]]) rod(0.07, -PCB, metal('#c2a45a'), X(px), PCB / 2, Z(py)); // 基板の足
    box(0.5, 1.3, 0.75, black, X(395), -1.1, face + 0.45); // 入力
    for (const y of [-0.78, -1.42]) rod(0.19, 0.12, metal('#1f2125', 0.4), X(395), y, face - 0.05, 'z');
    for (const px of [970, 1095]) { box(0.5, 0.5, 0.75, black, X(px), -1.0, rear - 0.42); rod(0.2, 0.12, metal('#2a2c30', 0.4), X(px), -1.0, rear + 0.06, 'z'); } // 出口
    for (const px of [1228, 1404]) { rod(0.44, 0.45, black, X(px), -1.0, rear - 0.2, 'z'); rod(0.34, 0.1, black, X(px), -1.0, rear + 0.06, 'z'); }
    box(0.9, 0.6, 0.6, black, X(1565), -1.0, rear - 0.25); rod(0.2, 0.8, black, X(1760), -1.0, rear - 0.2, 'z');
    for (const at of [[1008, 393], [895, 580], [1838, 437], [1818, 550]]) ring(...at);
  },
};
