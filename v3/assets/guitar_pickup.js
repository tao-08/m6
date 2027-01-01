/* 楽器の3D: ピックアップ。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { FaceParts, darker, PI, box, V, real, forColor, mixColor } from './face_shapes.js';
import { roundPlate, circle, coverPlate, smoothNormals, smooth, smoothExtrude } from './guitar_geometry.js';
import { OIL, DARK, METAL } from './guitar_paint.js';
import { MM } from './guitar_rules.js';
import { domeScrew, slotScrew, fastener, mountScrew } from './guitar_screws.js';

/** 穴の底や溝の暗い面の色 */
const DEEP = '#0b0b0d';
/** 磁石やネジの通る丸い穴。頭より 0.3〜0.4mm ほど大きく、まわりに細く暗い溝が見える。寄って見るとき（b.near）だけ */
export function poleHole(b, x, y, z, r, seg = 12) {
  if (b.near) b.add(circle(r, x, y, z, Math.max(seg, 16)), DEEP, { finish: 'matte' });
}
/**
 * 寄って見るときの、すり割りのポールピースのネジ。短い筒の上が丸い山で、溝も山に沿う（部品単体と、ハムを斜めから写した写真）
 * foot = 筒の下の端、z = 山のすその高さ、r = 半径（頭の直径は 0.203 インチ = 5.2mm）
 */
export function poleScrew(b, x, y, foot, z, r, hex, turn, look, slot = darker(hex, 0.45)) { // slot = 溝の色
  const rise = r * 0.42; // 山の高さは写真から見た推測
  const ball = (r * r + rise * rise) / (2 * rise);
  const dome = (d) => z + rise - ball + Math.sqrt(ball * ball - d * d);
  const line = [[r, foot], [r, z - 0.0001], ...[0.97, 0.76, 0.42, 0].map((t) => [r * t, dome(r * t)])];
  b.add(new THREE.LatheGeometry(line.map((q) => new THREE.Vector2(...q)), 16).rotateX(PI / 2).translate(x, y, 0), hex, look);
  const cut = new THREE.PlaneGeometry(r * 1.96, r * 0.31, 6, 1);
  const { position } = cut.attributes;
  for (let k = 0; k < position.count; k++) position.setZ(k, dome(Math.min(r, Math.hypot(position.getX(k), position.getY(k)))) + 0.00012);
  cut.computeVertexNormals();
  b.add(cut.rotateZ(turn).translate(x, y, 0), slot, { finish: 'metal' });
}
/** 6つの磁石を同じ間隔に並べた横の位置。デフォルメなど、弦の位置を使わないとき */
const evenPoles = (x, step) => Array.from({ length: 6 }, (_, i) => x + (i - 2.5) * step);
/** 寄って見るときの、溝の無い丸い棒の頭。天面は平ら（ハムのもう片方の列と、シングルの磁石の写真）。角の丸みは細すぎて、描くと光る点になる */
export function poleSlug(b, x, y, z, up, r, hex) {
  b.add(new THREE.CylinderGeometry(r, r, up, 24, 1, true).rotateX(PI / 2).translate(x, y, z + up / 2), darker(hex, 0.25));
  b.add(circle(r, x, y, z + up, 24), hex);
}
/*
 * ----- 選んだピックアップ -----
 * gtPuF・gtPuC・gtPuR が 0 の位置は形のまま。2つの形の「センター」は、0 が「なし」
 */
const PICKUP_TYPES = [null, null, 'single', 'hum', 'p90', 'tron', 'rail', 'range', 'jaguar', 'dogear', 'offset', 'capped']; // gtPuF などの番号 → 種類（capped = カバー付きシングル、range = ワイドレンジ、dogear = P-90 ドッグイヤー、offset = ジャズマスター）
/** カバー付きシングルだけで選べる色（gtPuColor の 8 から）: ベージュ・赤・青・金・銀。金と銀はパーツと同じ色 */
export const CAP_COLORS = ['#d8c19c', '#b3262b', '#2f5fae', '#d2ab4c', METAL];
export const PICKUP_SIZES = { single: [0.078, 0.019], capped: [0.078, 0.019], hum: [0.07, 0.038], p90: [0.085, 0.035], tron: [0.07, 0.037], rail: [0.082, 0.02], range: [78 * MM, 37 * MM], offset: [0.0892, 0.04], jaguar: [84.5 * MM, 20.3 * MM], dogear: [86 * MM, 41 * MM] }; // [幅, 高さ]
/**
 * 位置（0 フロント, 1 センター, 2 リア。ベースは 0 と 2）の色の番号。フロントは PuColor。
 * ほかの位置の PuColorC・PuColorR は 0 ならフロントと同じ（前に保存した分）、7 は種類ごとの標準
 */
export function puColorOf(p, slot, pre = 'gt') {
  const own = slot ? p[`${pre}PuColor${slot === 1 ? 'C' : 'R'}`] || 0 : 0;
  return own === 7 ? 0 : own || p[`${pre}PuColor`] || 0;
}
/**
 * ワイドレンジ（テレキャスター・カスタムとデラックスの、金属のカバーの大きなハム）。磁石そのものがすり割りのネジで、低い弦の3つが上、高い弦の3つが下に頭を出す。
 * 頭は丸い山で、カバーの面から少し出る。まわりの穴は 5.5mm ほどで細く暗い（Mojotone と、フェンダーの復刻・Thomann の接写）
 */
export function rangeCover(b, x, y, wide, tall, { front, metal, detail, high = 0.0194, xs = evenPoles(x, wide * 0.14) }) {
  const top = front + high, soft = 1.5 * MM;
  b.add(coverPlate(wide, tall, 0.004, top - front - 0.008 - soft, soft, 0, x, y, front + 0.008, 0, detail > 2 ? 10 : 4), metal);
  const pole = mixColor(darker(METAL, 0.16), '#c9a878', 0.14); // 銅の入った磁石（キュニフェ）は、カバーより少し暗く黄みがある
  for (const [i, px] of xs.entries()) {
    const py = y + (i < 3 ? 0.23 : -0.23) * tall;
    poleHole(b, px, py, top + 0.0002, 2.75 * MM, 24);
    if (b.near) poleScrew(b, px, py, top, top + 0.0005, 2.4 * MM, pole, 0.9 + i * 0.25, undefined, '#1d1a18');
    else slotScrew(b, px, py, top + 0.0004, 0.0024, pole, 0.9 + i * 0.25, detail > 1 ? 10 : 6);
  }
}
export const PICKUP_RINGS = { 2: '#f3e9cc', 6: DARK, 8: DARK, 9: '#f3e9cc', 11: '#f3e9cc', 21: DARK, 22: DARK }; // ハムの周りに枠を付ける形
export const PICKUP_HUM_SHAPES = [2, 6, 7, 8, 9, 11, 13, 21, 22]; // もともとハムか P90 の付く形。シングルの大きさのものは、ハムの穴をふさぐ板にはめる
export const PICKUP_BLACK_HUM = [0, 7, 13, 14, 15]; // 標準のハムがむき出しの黒になる形
const PICKUP_BASE_COLORS = [null, DARK, '#f3e9cc', '#f4f2ee', null, '#d2ab4c', METAL, null, OIL]; // gtPuRing の番号 → 土台の色。4 はパーツの色、7 はなし。金と銀はパーツの金・銀と同じ色（リアルで金属に見せる）
export const PICKUP_BASE_NONE = 7; // gtPuRing の「なし」。枠を外して、胴に直接付ける
/** 選んだ土台の色。形のまま・なしなら null */
export const pickupBase = (p, metal) => (p.gtPuRing === 4 ? metal : PICKUP_BASE_COLORS[p.gtPuRing] || null);
/** フィルタートロンの台座の色。false は台座なし、null は標準 */
const CLEAR_BASES = [12]; // 枠が透明なアクリルの gtShape（ユーザーの実物の写真）
const BRIGHT_BASES = [23, 24]; // 台座が、裏を金具の色に塗った明るいアクリルの gtShape
export const tronBase = (p, metal) => (p.gtPuRing === PICKUP_BASE_NONE ? false : pickupBase(p, metal) || (CLEAR_BASES.includes(p.gtShape) ? 'clear' : null) || (BRIGHT_BASES.includes(p.gtShape) ? mixColor(metal, '#ffffff', 0.06) : null)); // 金具と同じ色にすると、金属の質感になる
/** 曲線の絵の四角 [左, 上, 幅, 高さ, …] の並び（ネック側から）。2つの形はセンターが null */
export function pickupSlots(list, top) {
  const sorted = [...list].sort((a, b) => top(a) - top(b));
  return sorted.length === 3 ? sorted : [sorted[0], null, sorted[1]];
}
/**
 * 選んだ位置の置き方。slots = [[中心x, 中心y, 高さ]（形のまま）か null]（ネック側から）、u = 絵の単位の長さ。
 * ネック側の端は形のままより上に出さない（指板に重ねない）
 */
export function pickupPlaces(p, slots) {
  const chosen = [p.gtPuF, p.gtPuC, p.gtPuR];
  if (!chosen.some(Boolean) || !FaceParts.PICKUP_SHAPES.includes(p.gtShape)) return null;
  const [front, mid, rear] = slots;
  const size = (i) => PICKUP_SIZES[PICKUP_TYPES[chosen[i]]];
  const fy = size(0) ? Math.min(front[1], front[1] + front[2] / 2 - size(0)[1] / 2) : front[1];
  const ys = [fy, (fy + rear[1]) / 2, rear[1]];
  return chosen.map((type, i) => {
    const slot = [front, mid, rear][i];
    if (!type) return slot && { keep: true, y: slot[1] };
    return { kind: PICKUP_TYPES[type], x: (front[0] + rear[0]) / 2, y: ys[i] };
  });
}
/** 形のままの位置 [中心x, 中心y, 高さ]（ワールドの長さ） */
export const pickupSpot = (r, u) => r && [(r[0] + r[2] / 2) * u, -(r[1] + r[3] / 2) * u, r[3] * u];
const P90_STEP = 0.116; // P90 の磁石の間隔（幅に対する割合）。実物は幅86mmに10mm
/** 選んだ枠なしのピックアップ1つ分の、脇のネジの位置 [x, y] */
export function pickupScrewSpots(kind, x, y, [w] = PICKUP_SIZES[kind]) {
  if (kind === 'tron' || kind === 'jaguar' || kind === 'dogear') return []; // ジャガーとドッグイヤーは本体と一緒に描く
  if (kind === 'offset') return [-1, 1].flatMap((sx) => [-1, 1].map((sy) => [x + sx * 0.0196, y + sy * 0.022])); // 上下の耳
  if (kind === 'p90') return [[x - w * P90_STEP, y], [x + w * P90_STEP, y]]; // 2・3弦と4・5弦の間
  if (kind === 'range') return [[x - w / 2 - 0.0045, y - 0.0075], [x - w / 2 - 0.0045, y + 0.0075], [x + w / 2 + 0.0045, y]]; // 片側に2つ、反対側に1つ
  if (kind === 'capped') return [[x - w / 2 - 0.0035, y], [x + w / 2 + 0.0035, y]]; // ふたの外
  const at = kind === 'single' || kind === 'rail' ? w / 2 - 0.005 : w / 2 + 0.0045;
  return [[x - at, y], [x + at, y]];
}
/*
 * ----- ベースの選んだピックアップ -----
 * baPuF・baPuR が 0 の位置は形のまま。BASS_SLOTS = 形 => [フロント, リア]。数字の並びは pickups の何番目を使うか、
 * 数だけの位置は元は何も無い所で、その中心の高さ（絵の単位）
 */
export const BASS_SLOTS = { 0: [[0, 1], 150], 1: [[0], [1]], 2: [34, [0]], 6: [[0], [1]], 7: [[0, 1], [2]] };
/**
 * 胴の面からカバーの上までの高さ（mm）。書いていない種類は 11（写真のジャズベース・リッケンバッカーで約11mm）。
 * 数字のキーは形ごとの値: TRBX（6・11）は写真で約12mm
 */
export const BASS_PICKUP_HIGH = { 6: 12, 11: 12 };
const BASS_PICKUP_TYPES = [null, null, 'split', 'jazz', 'mm', 'soap', 'framed'];
const BASS_PICKUP_SIZES = { split: [0.088, 0.054], jazz: [0.0855, 0.0165], mm: [0.0802, 0.0432], soap: [0.1, 0.033], framed: [0.086, 0.018] }; // [幅, 高さ]
/** 選び直した位置。[{ rects: 外す pickups の番号, kind: 置く種類（なしは undefined）, x, y }]。形のままの位置は含めない */
export function bassPlaces(p, c) {
  const slots = c?.puSlots || BASS_SLOTS[p.baShape];
  if (!slots || !c) return [];
  const u = c.scale / 1000;
  return [p.baPuF, p.baPuR].flatMap((type, i) => {
    if (!type) return [];
    const rects = typeof slots[i] === 'number' ? [] : slots[i];
    const list = rects.map((n) => c.pickups[n]);
    const mid = (a, size) => (Math.min(...list.map((r) => r[a])) + Math.max(...list.map((r) => r[a] + r[size]))) / 2 * u;
    const x = list.length ? mid(0, 2) : 0;
    const y = list.length ? -mid(1, 3) : -slots[i] * u;
    return [{ rects, kind: BASS_PICKUP_TYPES[type], x, y, pair: i === 0 }];
  });
}
/**
 * 弦をはさむ2つの磁石の、弦からの距離。写真（ジャズベース8本・プレシジョン4本を真上から）で、ジャズベースは約3.5mm、
 * プレシジョンは4つが等間隔で約4.5mm。5弦は約4mm
 */
export const poleHalf = (kind, five) => (five ? 0.0038 : kind === 'split' ? 0.0042 : 0.0033);
/** ベースのピックアップ1つ。色の番号は gtPuColor と同じ。w・h は形のままの大きさに合わせるとき */
export function drawBassPickup(b, p, { kind, x, y, pair, w = BASS_PICKUP_SIZES[kind][0], h = BASS_PICKUP_SIZES[kind][1] }, { front, metal, detail, xs, overGuard, moats }) { // xs = 弦の横の位置
  const black = '#18171b';
  const hex = [black, metal, black, black, '#f4f2ee', '#e6dec3', OIL][p.baPuColor || 0];
  const pole = p.baPuColor === 0 || p.baPuColor === 2 ? metal : DARK;
  const covered = p.baPuColor === 1;
  const round = detail > 1 ? 12 : 6;
  const five = xs.length === 5;
  const step = xs[1] - xs[0];
  if (five && w === BASS_PICKUP_SIZES[kind][0]) w += { jazz: 0.0135, mm: 0.0148 }[kind] || 0.008; // 5弦は少し長い
  const plate = (pw, ph, px, py, r = Math.min(pw, ph) * 0.16) => {
    moats?.push({ x: px, y: py, w: pw, h: ph, r, gap: kind === 'mm' || kind === 'soap' ? 0.0009 : 0.0007 });
    b.add(roundPlate(pw, ph, r, 0.01, px, py, front + 0.008), hex);
  };
  const dot = (px, py, r = 0.0024) => { poleHole(b, px, py, front + 0.0183, r + 0.0004, round); b.add(circle(r, px, py, front + 0.0185, round), pole); };
  const screw = (px, py, turn, z = 0.0188) => { if (p.screws && detail > 1) mountScrew(b, () => slotScrew(b, px, py, front + z, 0.0022, fastener(b, metal), turn, 10)); };
  /** ネジで留める丸い耳 */
  const ear = (px, py, turn) => {
    const z = !p.real ? 0.018 : overGuard(px, py) ? 0.0126 : 0.004; // 耳はカバーの上ではなく、板か胴のすぐ上
    earTab(b, 0.0052, px, py, front, front + z, hex);
    screw(px, py, turn, z + 0.0008);
  };
  if (kind === 'split') { // 左右にずれた2つ。低い弦の側がネック寄り。磁石は弦ごとに2つ
    const low = five ? 3 : 2; // 5弦は、低い弦の側が3本分で高い弦の側が2本分
    for (const [list, s] of [[xs.slice(0, low), -1], [xs.slice(low), 1]]) {
      const cx = (list[0] + list.at(-1)) / 2 + (five ? s * 0.001 : 0);
      const cy = y - s * 0.0135;
      const wide = five ? step * list.length + 0.019 : 0.0515; // 4弦は 55.5mm
      plate(wide, 0.025, cx, cy, five ? 0.004 : 0.007);
      for (const sx of covered ? [] : list) for (const d of [-1, 1]) dot(sx + d * poleHalf(kind, five), cy);
      for (const e of [-1, 1]) ear(cx + e * (wide / 2 + 0.0015), cy, 0.4 + e + s);
    }
    return;
  }
  if (kind === 'jazz') { // 細長い1つ。上下に2つずつの耳と、弦ごとに2つの磁石
    plate(w, h, x, y, h * 0.3);
    for (const sx of covered ? [] : xs) for (const d of [-1, 1]) dot(sx + d * poleHalf(kind, five), y);
    for (const [dx, dy] of [[-0.21, 0.5], [0.21, 0.5], [-0.21, -0.5], [0.21, -0.5]]) ear(x + dx * w, y + dy * (h + 0.003), dx * 7 + dy);
    return;
  }
  if (kind === 'framed') { // 金具の色の枠に、中央が1本の磁石。フロントは左右にずれた2つ
    const bar = (cx, cy, wide, tall) => {
      moats?.push({ x: cx, y: cy, w: wide, h: tall, r: 0.004, gap: 0.0007 });
      b.add(roundPlate(wide, tall, 0.004, 0.008, cx, cy, front + 0.008), metal);
      b.add(roundPlate(wide - 0.008, tall - 0.007, (tall - 0.007) * 0.3, 0.0016, cx, cy, front + 0.0162), hex);
      if (!covered) b.add(roundPlate(wide * 0.64, 0.0036, 0.0016, 0.0008, cx, cy, front + 0.0176), darker(metal, 0.18));
      for (const s of [-1, 1]) screw(cx + s * (wide / 2 - 0.0022), cy, s);
    };
    if (pair) for (const s of [-1, 1]) bar(x + s * 0.0153, y - s * 0.0125, 0.0507 + (five ? 0.006 : 0), 0.0235);
    else bar(x, y, w, h);
    return;
  }
  plate(w, h, x, y);
  if (kind === 'mm') { // 太い磁石が2列。左右の耳で留める
    if (five) { // 5弦は、左に2本と右に1本のネジで留める
      for (const [s, dy] of [[-1, 0.23], [-1, -0.23], [1, 0]]) screw(x + s * (w / 2 - 0.0035), y + dy * h, s + dy);
      for (const sx of covered ? [] : xs) for (const s of [-1, 1]) dot(sx, y + s * h * 0.225, 0.0043);
      return;
    }
    // 耳は3つ。低い弦の側に2つ、高い弦の側に1つ（写真）
    for (const [s, dy] of [[-1, 0.27], [-1, -0.27], [1, 0]]) ear(x + s * (w / 2 + 0.002), y + dy * h, s + dy);
    for (const sx of covered ? [] : xs) for (const s of [-1, 1]) dot(sx, y + s * h * 0.23, 0.0042);
    return;
  }
  for (const s of [-1, 1]) screw(x + s * (w / 2 - 0.005), y, s); // ソープバー。両端のネジで留める
}
/** TRBX の形のまま。両端に耳のある黒い台に、小さい磁石が2列。寸法は TRBX504・505 の正面写真で測った（弦の間隔との比） */
export function drawTrbxPickup(b, p, x, y, w, h, { front, metal, detail, xs, moats }) {
  moats?.push({ x, y, w, h, r: h * 0.18, gap: 0.001 });
  b.add(roundPlate(w, h, h * 0.18, 0.01, x, y, front + 0.008), '#18171b');
  // 磁石は弦をはさむ2つで1組、2列。組どうしの間は、組の中より広い。黒い本体に沈まないよう、パーツの色によらず明るい銀にする（写真）
  for (const dy of [0.21, -0.21]) for (const sx of xs) for (const s of [-1, 1]) {
    const px = sx + s * 0.0035; // 弦から 3.7mm
    poleHole(b, px, y + dy * h, front + 0.0183, 0.0028);
    b.add(circle(0.0025, px, y + dy * h, front + 0.0185, b.near ? 12 : detail > 1 ? 14 : 6), '#c9cdd2');
  }
  // 留めるネジは、低い弦の側に2つ、高い弦の側に1つ
  if (p.screws && detail > 1) for (const [s, dy] of [[-1, 0.31], [-1, -0.31], [1, 0]]) mountScrew(b, () => slotScrew(b, x + s * (w / 2 - 0.005), y + dy * h, front + 0.0188, 0.0022, fastener(b, metal), s + dy, 10));
}
/** 選び直した位置の、形のままのピックアップと新しいピックアップの四角（絵の単位） */
export function replacedPickups(p, c) {
  const u = c.scale / 1000;
  const slots = pickupSlots(c.pickups, (r) => r[1]);
  const places = pickupPlaces(p, slots.map((r) => pickupSpot(r, u)));
  if (!places) return [];
  return places.flatMap((place, i) => {
    if (!place || place.keep) return [];
    const [w, h] = (PICKUP_SIZES[place.kind] || [0, 0]).map((v) => v / u);
    const now = place.kind ? [[place.x / u - w / 2, -place.y / u - h / 2, w, h]] : [];
    return slots[i] ? [slots[i], ...now] : now;
  });
}
/** リッケンバッカーのピックアップ。higain = 黒い芯に小さい磁石が6つ、toaster = 金属のふたに黒い溝が2本 */
export function rickPickup(b, kind, x, y, w, h, { front, metal, screws, detail }) {
  const add = (geo, hex, finish = 'metal') => b.add(geo, hex, { finish });
  const base = front + 0.0085; // ここから下はピックガードに合わせて下がる
  add(roundPlate(w + 0.0022, h + 0.0022, 0.0062, 0.0026, x, y, base - 0.002), '#1b1a1d', 'plastic'); // 黒い敷物
  const outer = new THREE.Shape();
  const [a, c] = [w / 2 - 0.0055, h / 2 - 0.0055];
  outer.absarc(a, c, 0.0055, 0, PI / 2).absarc(-a, c, 0.0055, PI / 2, PI).absarc(-a, -c, 0.0055, PI, PI * 1.5).absarc(a, -c, 0.0055, PI * 1.5, PI * 2);
  add(new THREE.ExtrudeGeometry(outer, { depth: 0.0014, bevelEnabled: true, bevelSize: 0.0009, bevelThickness: 0.0009, bevelOffset: -0.0009, bevelSegments: detail > 2 ? 3 : 1, curveSegments: 6 }).translate(x, y, base + 0.0008), metal);
  const [iw, ih] = [w - 0.0235, h - 0.0095]; // 盛り上がったふた
  if (kind === 'toaster') {
    add(coverPlate(iw, ih, 0.0052, 0.0072, 0.0014, 0.0004, x, y, base + 0.0022), metal);
    for (const s of [-1, 1]) add(roundPlate(iw * 0.86, ih * 0.2, 0.0012, 0.0004, x, y + s * ih * 0.215, base + 0.0112), '#141416', 'matte');
  } else {
    add(coverPlate(iw, ih, 0.0056, 0.0062, 0.0016, 0, x, y, base + 0.0022), metal);
    add(roundPlate(iw - 0.0095, ih - 0.0072, 0.0024, 0.0008, x, y, base + 0.0104), '#141416', 'plastic');
    for (let i = 0; i < 6; i++) magnet(b, x + (i - 2.5) * iw * 0.139, y, base + 0.0114, '#6d6a68', detail);
  }
  if (screws && detail > 1) for (const s of [-1, 1]) for (const d of [-1, 0, 1]) mountScrew(b, () => slotScrew(b, x + s * (w / 2 - 0.0052), y + d * h * 0.34, base + 0.0033, 0.0021, fastener(b, darker(metal, 0.12)), s + d));
}
/** 胴の穴に沈む、磁石の見えない黒いふたのピックアップ（HLX-500） */
export function coveredPickup(b, hum, x, y, w, h, { front, metal }) {
  const cover = '#1f1e22';
  const hole = (width, tall, r) => b.add(roundPlate(width, tall, r, 0.0004, x, y, front + 0.0011), '#0f0e10', { finish: 'matte' });
  const screw = (sx) => mountScrew(b, () => slotScrew(b, x + sx, y, front + 0.0024, 0.0019, fastener(b, metal), 0.5, 12));
  if (hum) {
    hole(w - 0.012, h, 0.003);
    hole(w, h * 0.36, 0.003);
    b.add(roundPlate(w - 0.0145, h - 0.002, 0.003, 0.012, x, y, front + 0.0012), cover);
    for (const s of [-1, 1]) screw(s * (w / 2 - 0.0035));
    return;
  }
  hole(w, h, h / 2 - 0.0002);
  b.add(roundPlate(w - 0.0145, h - 0.0025, h / 2 - 0.0015, 0.01, x, y, front + 0.0012), cover);
  for (const s of [-1, 1]) screw(s * (w / 2 - 0.004));
}
/**
 * ジャガーのピックアップ。平たい台の上に角の丸いふたが立ち、長い辺の外を、ギザ歯の付いた金属の板（クロー）がはさむ。
 * 寸法は Bare Knuckle の図面: 台 84.5 × 20.3、ふた 67、クロー 62、磁石の端から端 52.2、ネジ 77.25mm、歯は高い弦の2つだけ低い。
 * tab = 台の上の面、top = ふたの上の面（後で GUARD_DROP だけ下がる）。ふたの高さと歯の深さは、ユーザーの写真と offset-guitars.com の The Claws の写真から見た推測
 */
function jaguarPickup(b, { x, y, turn = 0, tab, top, xs }, { front, metal, detail, screws, hex }) {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const at = (dx, dy) => [x + dx * cos - dy * sin, y + dx * sin + dy * cos];
  const plastic = { finish: 'plastic' };
  const [long, wide] = PICKUP_SIZES.jaguar;
  b.add(coverPlate(long, wide - 0.5 * MM, wide / 2, tab - front - 0.0005, 0.0005, 0, x, y, front, turn, detail > 2 ? 10 : 4), hex, plastic);
  b.add(coverPlate(67 * MM, 18.1 * MM, 4.5 * MM, top - front - 0.008 - 1.1 * MM, 1.1 * MM, 0, x, y, front + 0.008, turn, detail > 2 ? 8 : 3), hex, plastic);
  const poles = turn || !xs ? evenPoles(0, 52.2 / 5 * MM).map((d) => at(d, 0)) : xs.map((px) => [px, y]);
  for (const [px, py] of poles) {
    poleHole(b, px, py, top + 0.0001, 2.9 * MM);
    b.add(circle(2.4 * MM, px, py, top + 0.0003, detail > 2 ? 20 : 8), '#8d9096', { finish: 'metal' });
  }
  if (detail > 1) for (const side of [-1, 1]) {
    const [foot, notch] = [front - 11.8 * MM, top - 6.6 * MM];
    const teeth = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].flatMap((i) => {
      const [mid, high] = [i * 52.2 / 5 * MM, top - (i > 1 ? 2.9 : 0.9) * MM];
      return [[mid - 2.2 * MM, high], [mid + 2.2 * MM, high], ...(i < 2 ? [[mid + 5.22 * MM, notch]] : [])];
    });
    const claw = new THREE.Shape([[-31 * MM, foot], [-31 * MM, notch], ...teeth, [31 * MM, notch], [31 * MM, foot]].reverse().map((q) => new THREE.Vector2(...q)));
    b.add(new THREE.ExtrudeGeometry(claw, { depth: 0.8 * MM, bevelEnabled: false }).rotateX(PI / 2).translate(0, side * 9.75 * MM + 0.4 * MM, 0).rotateZ(turn).translate(x, y, 0), METAL, { finish: 'metal' });
  }
  if (detail > 1) b.add(box(62 * MM, 20.3 * MM, 0.8 * MM).rotateZ(turn).translate(x, y, front - 12 * MM), METAL, { finish: 'metal' }); // 胴の中で、左右の歯の板をつなぐ底
  for (const s of screws ? [-1, 1] : []) {
    const [px, py] = at(s * 77.25 / 2 * MM, 0);
    poleHole(b, px, py, tab + 0.0001, 2.1 * MM);
    mountScrew(b, () => domeScrew(b, px, py, tab + 0.0004, 1.6 * MM, darker(metal, 0.08), 0.4 + s, detail));
  }
}
/**
 * P-90 ドッグイヤー。穴に沈めず胴の上に載せ、左右の三角の耳をネジで留める。
 * 寸法は Hosco の図面: 全長 119、ふた 86 × 41、高さ 11、耳の厚み 2、ネジ 97mm（Bare Knuckle の図面も 41・97・11.1mm）。ear = 耳の上の面、top = ふたの上の面（後で GUARD_DROP だけ下がる）
 */
function dogEar(b, { x, y, ear, top, xs = evenPoles(x, 10 * MM) }, { front, metal, detail, screws, hex }) {
  const fine = detail > 2;
  const plastic = hex === metal ? undefined : { finish: 'plastic' };
  const root = front - 0.005; // 表の丸い胴でも浮かないように、胴の中まで伸ばす
  const tip = new THREE.Shape().absarc(47.9 * MM, 0, 11.6 * MM, -PI / 4, PI / 4).absarc(40.5 * MM, 12.5 * MM, 8 * MM, PI / 4, PI / 2).lineTo(38 * MM, 20.5 * MM).lineTo(38 * MM, -20.5 * MM).absarc(40.5 * MM, -12.5 * MM, 8 * MM, -PI / 2, -PI / 4);
  for (const s of [0, PI]) b.add(smoothExtrude(tip, { depth: ear - root, bevelEnabled: false, curveSegments: fine ? 10 : 4 }).rotateZ(s).translate(x, y, root), hex, plastic);
  const soft = 1.8 * MM;
  b.add(coverPlate(86 * MM, 41 * MM, 3.4 * MM, top - root - soft, soft, 0, x, y, root, 0, fine ? 8 : 3), hex, plastic);
  for (const [i, px] of xs.entries()) {
    poleHole(b, px, y, top + 0.0002, 2.75 * MM);
    if (b.near) poleScrew(b, px, y, top - 0.0001, top + 0.0004, 0.0026, METAL, 0.3 + i * 0.6);
    else slotScrew(b, px, y, top + 0.0003, 0.0022, METAL, 0.3 + i * 0.6, detail > 1 ? 10 : 6);
  }
  if (screws) for (const s of [-1, 1]) mountScrew(b, () => domeScrew(b, x + s * 48.5 * MM, y, ear + 0.0003, 2.4 * MM, darker(metal, 0.08), 0.5 + s, detail));
}
const EARED = '#ebe3c5'; // ジャズマスターのふたの標準の色
/** ジャズマスターのピックアップ。角の丸いプラスチックのふたに丸い穴が6つ、上下の縁の下からネジ留めの丸い耳が出る。ear = 耳の上の面 */
export function earedCover(b, x, y, w, h, front, ear, detail, xs = evenPoles(x, 10 * MM), hex = EARED) { // xs = 磁石の横の位置
  const fine = detail > 2;
  const high = front + 0.016; // 上の面。後で GUARD_DROP だけ下がる
  const root = front - 0.005; // 耳とふたは胴の中まで伸ばす。表の丸い胴でも浮かない
  b.add(fine ? roundPlate(w, h, 4 * MM, high - root - 2.4 * MM, x, y, root, 0, 1.2 * MM) : roundPlate(w, h, 4 * MM, high - root, x, y, root), hex, { finish: 'plastic' });
  for (const s of [-1, 1]) for (const side of [-1, 1]) { // 耳
    const r = 6 * MM;
    const tab = new THREE.Shape().moveTo(r, -3 * MM).absarc(0, 0, r, 0, PI).lineTo(-r, -3 * MM);
    b.add(new THREE.ExtrudeGeometry(tab, { depth: ear - root, bevelEnabled: false, curveSegments: fine ? 12 : 5 }).rotateZ(s > 0 ? 0 : PI).translate(x + side * 0.22 * w, y + s * (h / 2 + 0.3 * MM), root), hex === EARED ? '#e3dabb' : hex, { finish: 'plastic' });
  }
  for (let i = 0; i < 6; i++) {
    const at = xs[i];
    b.add(circle(2.7 * MM, at, y, high + 0.0001, fine ? 20 : 8), '#1d1a17', { finish: 'plastic' });
    b.add(circle(2.3 * MM, at, y, high + 0.0002, fine ? 16 : 8), '#54555a', { finish: 'metal' }); // 穴の中の磁石
  }
}
/** 角の丸い四角の輪郭 [[x, y]…]。中心が原点で反時計回り。k = 角1つの分割 */
function rounded(w, h, r, k) {
  const [a, c] = [w / 2 - r, h / 2 - r];
  return [[a, c, 0], [-a, c, 1], [-a, -c, 2], [a, -c, 3]].flatMap(([x, y, from]) => Array.from({ length: k + 1 }, (_, i) => [x + r * Math.cos((from + i / k) * PI / 2), y + r * Math.sin((from + i / k) * PI / 2)]));
}
/**
 * ピックアップと、それを通す穴のすき間。実物は穴が 0.5〜1mm ほど大きく、奥が暗い溝に見える。胴やピックガードの面に沿わせた細い帯で描く。
 * { x, y, w, h, r = 角の丸み, gap = 溝の幅, turn = 傾き, fill = 真ん中までふさぐ（枠の穴の底） }。seat(x, y) = 載る面の高さ、step = 辺を割る長さ
 */
export function moat(b, { x, y, w, h, r, gap = 0, turn = 0, fill, inset = 0.0006 }, seat, step = 0.012) {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const at = (grow) => rounded(w + grow * 2, h + grow * 2, Math.max(0.0004, r + grow), r < 0.002 ? 1 : r < 0.006 ? 3 : 4).map(([px, py]) => [x + px * cos - py * sin, y + px * sin + py * cos]);
  // 外から内へ重ねる輪郭。溝はピックアップの下へ少し入るまで、fill は真ん中まで
  const grows = [gap, -inset];
  const last = 0.0005 - Math.min(w, h) / 2;
  if (fill) for (let g = -0.008; g > last - 0.008; g -= 0.008) grows.push(Math.max(g, last));
  const position = [];
  grows.slice(1).forEach((grow, level) => {
    const [inner, outer] = [at(grow), at(grows[level])];
    outer.forEach((from, i) => {
      const j = (i + 1) % outer.length;
      const n = Math.max(1, Math.ceil(Math.hypot(outer[j][0] - from[0], outer[j][1] - from[1]) / step)); // 胴の丸みに沿うように割る
      const point = (list, t) => {
        const [px, py] = [list[i][0] + (list[j][0] - list[i][0]) * t, list[i][1] + (list[j][1] - list[i][1]) * t];
        return [px, py, seat(px, py)];
      };
      for (let k = 0; k < n; k++) {
        const [a, c, d, e] = [point(inner, k / n), point(outer, k / n), point(outer, (k + 1) / n), point(inner, (k + 1) / n)];
        position.push(...a, ...c, ...d, ...a, ...d, ...e);
      }
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.computeVertexNormals();
  b.add(g, DEEP, { finish: 'matte' });
}
/** 立ち上がった壁と、縁を落とした天面だけの板。底の面は作らない。z0 = 下の端、z1 = 天面。top = false なら壁だけ */
/** ベースのピックアップを留める丸い耳。寄って見るとき（b.near）は、胴から立ち上がる側面も付ける。z = 上の面 */
export function earTab(b, r, x, y, front, z, hex, seg = 12) {
  b.add(circle(r, x, y, z, seg), hex);
  if (b.near) b.add(new THREE.CylinderGeometry(r, r, z - front, seg + 4, 1, true).rotateX(PI / 2).translate(x, y, (z + front) / 2), hex, { finish: 'plastic' });
}
export function lid(b, w, h, r, x, y, z0, z1, hex, { bevel = 0.0004, top = true, fine = 6 } = {}) {
  const position = [];
  const normal = [];
  const push = (list) => { for (const [q, n] of list) { position.push(x + q[0], y + q[1], q[2]); normal.push(...n); } };
  const [out, inn] = [rounded(w, h, r, fine), rounded(w - bevel * 2, h - bevel * 2, Math.max(0.0003, r - bevel), fine)];
  const way = Array.from({ length: 4 }, (_, c) => Array.from({ length: fine + 1 }, (_, i) => (c + i / fine) * PI / 2)).flat().map((t) => [Math.cos(t), Math.sin(t), 0]);
  const edge = top ? z1 - bevel : z1;
  out.forEach((p, i) => {
    const j = (i + 1) % out.length;
    const [q, n, m] = [out[j], way[i], way[j]];
    push([[[...p, z0], n], [[...q, z0], m], [[...q, edge], m], [[...p, z0], n], [[...q, edge], m], [[...p, edge], n]]);
    if (!top) return;
    const up = [0, 0, 1];
    push([[[...p, edge], n], [[...q, edge], m], [[...inn[j], z1], up], [[...p, edge], n], [[...inn[j], z1], up], [[...inn[i], z1], up]]);
    push([[[0, 0, z1], up], [[...inn[i], z1], up], [[...inn[j], z1], up]]);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  b.add(g, hex, { finish: 'plastic' });
}
/** 真ん中に穴のある板。hole = [幅, 高さ, 角の丸み]。穴の底は moat の fill で、胴やピックガードの面に描く */
export function openPlate(b, w, h, r, deep, x, y, z, hex, hole, finish) {
  const shape = new THREE.Shape(rounded(w, h, r, 3).map((q) => new THREE.Vector2(...q)));
  shape.holes.push(new THREE.Path(rounded(...hole, 4).reverse().map((q) => new THREE.Vector2(...q))));
  b.add(smoothExtrude(shape, { depth: deep, bevelEnabled: false }).translate(x, y, z), hex, finish && { finish });
}
/** ピックアップの枠。screws なら四隅と左右の中央のネジも描く。hole を渡すと、ピックアップの通る穴をあける */
export function pickupRing(b, x, y, w, h, z, hex, screws, metal, hole = null) {
  if (hole) openPlate(b, w, h, 0.0045, 0.008, x, y, z, hex, hole);
  else b.add(roundPlate(w, h, 0.0045, 0.008, x, y, z), hex);
  if (!screws) return;
  const top = z + 0.0083;
  const tone = fastener(b, forColor(metal, (m, i) => darker(m, real(hex, i) === m ? 0.45 : 0.18))); // 金属の板の上では、ネジを濃くして見分ける
  mountScrew(b, () => {
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) slotScrew(b, x + sx * (w / 2 - 0.0038), y + sy * (h / 2 - 0.0038), top, 0.0016, tone, sx * sy * 0.8);
      slotScrew(b, x + sx * (w / 2 - 0.0042), y, top, 0.0019, tone, 1.4);
    }
  });
}
/** シングルの磁石の頭。面から少し出た丸い棒で、まわりに影の輪を付ける */
export function magnet(b, x, y, z, hex, detail) {
  if (b.near) { // 穴は直径 5.5mm、磁石は 4.8mm。0.5mm ほど出た側面まで見える
    poleHole(b, x, y, z, 0.003);
    poleSlug(b, x, y, z, 0.0006, 0.0026, hex);
    return;
  }
  if (detail > 1) b.add(circle(0.0028, x, y, z, 10), '#3f4046');
  b.add(circle(0.0022, x, y, z + 0.0006, detail > 1 ? 10 : 6), hex);
}
/** 金属のカバーのハム。縁は一段落として丸く見せ、ネジ式のポールピースを片側に1列並べる（side = 1 でネック側、-1 でブリッジ側） */
export function coveredHum(b, x, y, w, h, z, hex, side, detail, foot = 0, xs = evenPoles(x, w * 0.135)) { // foot = 枠の穴の底まで届かせる、側面の足し。xs = ポールピースの横の位置
  const [tw, th, top] = [w - 0.0036, h - 0.0036, z + 0.0085];
  if (b.near) { // 打ち出しの板なので、側面から天面まで1つの丸みでつながる
    const [a, c, r, soft] = [w / 2 - 0.0045, h / 2 - 0.0045, 0.0045, 0.002];
    const shape = new THREE.Shape().absarc(a, c, r, 0, PI / 2).absarc(-a, c, r, PI / 2, PI).absarc(-a, -c, r, PI, PI * 1.5).absarc(a, -c, r, PI * 1.5, PI * 2).closePath();
    const body = smoothNormals(new THREE.ExtrudeGeometry(shape, { depth: 0.0099 + foot - soft * 2, bevelEnabled: true, bevelSize: soft, bevelOffset: -soft, bevelThickness: soft, bevelSegments: 5, curveSegments: 7 }).translate(x, y, z - foot + soft), true);
    const side2 = darker(hex, 0.18);
    b.add(body, hex, { tint: (at) => new THREE.Color(real(side2)).lerp(new THREE.Color(real(hex)), smooth((at.z - (top + 0.0014 - soft)) / soft)) });
  } else {
    b.add(roundPlate(w, h, 0.0055, 0.0085 + foot, x, y, z - foot), darker(hex, 0.18));
    b.add(roundPlate(tw, th, 0.004, 0.0014, x, y, top), hex);
  }
  const pole = hex === OIL ? '#d2ab4c' : darker(hex, 0.3);
  for (let i = 0; i < 6; i++) {
    const [px, py] = [xs[i], y + side * h * 0.23];
    poleHole(b, px, py, top + 0.0016, 0.0031);
    if (b.near) { poleScrew(b, px, py, top + 0.0012, top + 0.0017, 0.0026, pole, 0.4 + i * 0.5); continue; }
    slotScrew(b, px, py, top + 0.0019, 0.0023, pole, 0.4 + i * 0.5, detail > 1 ? 10 : 6);
  }
}
/** むき出しの2列のコイル。片方はすり割りのネジ、もう片方は丸い頭で、どちらも金具の色によらず銀（side はネジの側） */
export function openCoils(b, x, y, w, h, z, coils, side, detail, foot = 0, xs = evenPoles(x, w * 0.142)) {
  if (foot) { // 寄って見るとき。巻き線は黒いテープで巻かれ、つばより 1mm ほど細い。2つのつばの間は谷になる。foot = つばの上の面から底まで
    const top = z + 0.004;
    [side, -side].forEach((s, i) => {
      const cy = y + s * h * 0.2545;
      const tall = h * 0.473;
      lid(b, w - 0.0022, tall - 0.0022, tall / 2 - 0.0012, x, cy, top - foot, top - 0.002, '#17171a', { top: false });
      lid(b, w, tall, tall / 2 - 0.0001, x, cy, top - 0.0022, top, coils[i]);
      for (let k = 0; k < 6; k++) {
        const px = xs[k];
        poleHole(b, px, cy, top + 0.0002, i ? 0.0028 : 0.0031, 10); // すき間は写真で 0.3mm 前後
        if (i === 0) poleScrew(b, px, cy, top - 0.0002, top + 0.0003, 0.0026, METAL, 0.4 + k * 0.5);
        else poleSlug(b, px, cy, top, 0.0005, 0.0025, METAL);
      }
      // 巻き始めの銅線がのぞく、片側の端の穴
      for (const [r, up, hex] of [[0.0013, 0.0002, DEEP], [0.0009, 0.0004, '#a5613a']]) b.add(circle(r, Math.min(x - w * 0.437, xs[0] - 0.0046), cy, top + up, 8), hex, { finish: 'matte' });
      for (const e of [-1, 1]) b.add(circle(0.001, (xs[e < 0 ? 0 : 4] + xs[e < 0 ? 1 : 5]) / 2, cy, top + 0.0002, 6), DEEP, { finish: 'matte' }); // 1・2本目と5・6本目の磁石の間の小さい穴
    });
    return;
  }
  [side, -side].forEach((s, i) => {
    b.add(roundPlate(w, h * 0.42, h * 0.2, 0.004, x, y + s * h * 0.235, z), coils[i]);
    for (let k = 0; k < 6; k++) {
      const [px, py] = [xs[k], y + s * h * 0.235];
      if (i === 0 && detail > 1) slotScrew(b, px, py, z + 0.0044, 0.0022, METAL, 0.4 + k * 0.5);
      else b.add(circle(0.0022, px, py, z + 0.0044, detail > 1 ? 8 : 6), METAL);
    }
  });
}
/**
 * フィルタートロン。厚みのある金属の箱の天面を、上下2本の溝と中央の縦線をつないだ形にくり抜き、1mm 低い黒い底に6本ずつのネジを少し飛び出させる。
 * 金属の部品は角を滑らかに丸め、丸みに沿ってだんだん暗くする。下に薄い台座を敷き、screws なら台座の四隅のネジも描く
 */
export function filterTron(b, x, y, w, h, front, hex, screws, metal, detail, finish, base) {
  const [bw, bh] = [w + 0.014, h + 0.004];
  const soft = 0.0011; // 縁の丸み
  const fine = detail > 2;
  const rect = (wide, tall, r) => {
    const [a, c] = [wide / 2 - r, tall / 2 - r];
    return new THREE.Shape().absarc(a, c, r, 0, PI / 2).absarc(-a, c, r, PI / 2, PI).absarc(-a, -c, r, PI, PI * 1.5).absarc(a, -c, r, PI * 1.5, PI * 2).closePath();
  };
  // 上下の溝と中央の縦線をつないだ穴。grow は穴を広げる量
  const slot = (grow) => { // 溝は細長く、両端は半円（正面写真を測った比）
    const [a, line, inner, outer] = [w * 0.411 + grow, w * 0.022 + grow, h * 0.136 - grow, h * 0.318 + grow];
    const r = (outer - inner) / 2;
    const k = r * 0.4477; // 円に近いベジェの、角からの長さ
    const path = new THREE.Path().moveTo(-line, inner);
    const end = (sx, sy, from, to) => path.lineTo(sx * (a - r), sy * from) // 溝の端を from から to へ回る
      .bezierCurveTo(sx * (a - k), sy * from, sx * a, sy * (from + (to - from) * k / (2 * r)), sx * a, sy * (inner + r))
      .bezierCurveTo(sx * a, sy * (to + (from - to) * k / (2 * r)), sx * (a - k), sy * to, sx * (a - r), sy * to);
    path.lineTo(-line, -inner);
    end(-1, -1, inner, outer);
    end(1, -1, outer, inner);
    path.lineTo(line, -inner).lineTo(line, inner);
    end(1, 1, inner, outer);
    end(-1, 1, outer, inner);
    return path.closePath();
  };
  // 縁は丸みの下ほど暗くなるように頂点ごとに色を混ぜ、天面は地の色をかぶせる
  const edged = (wide, tall, r, z0, z1, color, extra, open) => {
    const shape = rect(wide, tall, r);
    if (open) shape.holes.push(slot(0));
    const round = smoothNormals(new THREE.ExtrudeGeometry(shape, { depth: z1 - z0 - soft * 2, bevelEnabled: true, bevelSize: soft, bevelOffset: -soft, bevelThickness: soft, bevelSegments: fine ? 3 : 1, curveSegments: fine ? 5 : 3 }).translate(x, y, z0 + soft));
    const dark = darker(color, 0.45);
    b.add(round, color, { ...extra, tint: (at) => new THREE.Color(real(dark)).lerp(new THREE.Color(real(color)), smooth((at.z - (z1 - soft)) / soft)) });
    const top = rect(wide - soft * 2, tall - soft * 2, r - soft);
    if (open) top.holes.push(slot(soft));
    b.add(new THREE.ShapeGeometry(top, fine ? 5 : 3).translate(x, y, z1 + 0.00005), color, extra);
  };
  const seat = front + (fine ? 0.0125 : 0.008); // 台座の上の面。寄って見るときは、後でピックガードに合わせて下げても胴に沈まない高さ
  const clear = fine && base === 'clear';
  if (clear) { // 透明なアクリルの枠。縁の角を落とし、下の胴が透ける
    const ring = rect(bw, bh, 0.004);
    ring.holes.push(rect(w + 0.0016, h + 0.0016, 0.0086));
    b.add(new THREE.ExtrudeGeometry(ring, { depth: 0.0068, bevelEnabled: true, bevelSize: 0.0008, bevelOffset: -0.0008, bevelThickness: 0.0008, bevelSegments: 1, curveSegments: 6 }).translate(x, y, seat - 0.0076), '#ffffff', { finish: 'guard:18' });
  } else if (base !== false) edged(bw, bh, 0.006, seat - 0.003, seat, base === 'clear' ? '#c9b691' : base || darker(metal, 0.25));
  if (fine && base !== false) b.add(roundPlate(w + (clear ? 0.0014 : 0.0024), h + (clear ? 0.0014 : 0.0024), 0.0088, 0.0003, x, y, seat + 0.0001), DEEP, { finish: 'matte' }); // 台座の穴とのすき間
  // 大きく映すカバーは、側面から天面へ大きな丸みでつなぐ（実物の写真）。小さいときは箱と薄いふた
  const top = front + 0.0215;
  // ring どうしを順につないだ帯。外周は上へ、穴は下へ並べると、面が見える側を向く
  const loft = (rings, color, extra) => {
    const n = rings[0].length, position = [], index = [];
    for (const ring of rings) for (const p of ring) position.push(p[0] + x, p[1] + y, p[2]);
    for (let k = 0; k + 1 < rings.length; k++) {
      for (let i = 0; i < n; i++) {
        const [a, c] = [k * n + i, (k + 1) * n + i];
        const [a2, c2] = [k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n];
        index.push(a, a2, c, a2, c2, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    b.add(g.toNonIndexed(), color, extra);
  };
  b.add(new THREE.PlaneGeometry(w * 0.86, h * 0.7).translate(x, y, front + 0.0205), '#19181c'); // 溝の底
  if (!fine) {
    b.add(roundPlate(w - 0.001, h - 0.001, 0.0075, 0.0105, x, y, front + 0.008), darker(hex, 0.18), finish);
    edged(w, h, 0.008, front + 0.0185, top, hex, finish, true);
  } else {
    const rim = 0.0006; // 溝の縁の丸み
    const shoulder = Math.min(0.0042, h * 0.182 - rim - 0.0003); // 溝の縁にかからない大きさ
    const at = (path, z) => { const pts = path.getPoints(6); if (pts[0].distanceTo(pts.at(-1)) < 1e-7) pts.pop(); return pts.map((p) => [p.x, p.y, z]); };
    const inset = (i, z) => at(rect(w - i * 2, h - i * 2, 0.008 - i), z);
    const side = darker(hex, 0.18);
    const rings = [inset(0, front + 0.008)];
    for (let k = 0; k <= 8; k++) { const a = k / 8 * PI / 2; rings.push(inset(shoulder * (1 - Math.cos(a)), top - shoulder + shoulder * Math.sin(a))); }
    loft(rings, hex, { ...finish, tint: (p) => new THREE.Color(real(side)).lerp(new THREE.Color(real(hex)), smooth((p.z - (top - shoulder)) / shoulder)) });
    const face = rect(w - shoulder * 2, h - shoulder * 2, 0.008 - shoulder);
    face.holes.push(slot(rim));
    b.add(new THREE.ShapeGeometry(face, 6).translate(x, y, top), hex, finish);
    const hole = (grow, z) => { const ring = at(slot(grow), z); return THREE.ShapeUtils.isClockWise(ring.map((p) => new THREE.Vector2(p[0], p[1]))) ? ring : ring.reverse(); };
    loft([hole(rim, top), hole(rim * 0.3, top - rim * 0.3), hole(0, top - rim), hole(0, top - 0.0012)].map((ring) => ring.reverse()), darker(hex, 0.3), finish);
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const [px, py] = [x + (i - 2.5) * w * 0.132, y + s * h * 0.227];
      if (fine) { // 寄って見る頭は丸い山。マイナスの溝も山に沿わせる（接写の写真）
        poleScrew(b, px, py, front + 0.0185, front + 0.0212, 0.0026, metal, 0.5 + i * 0.7 + s);
        continue;
      }
      // 頭は角を丸めた円柱。側面から天面まで滑らかにつながる回転体にする
      const round = 8;
      const head = [[0.0027, 0.0185], [0.0027, 0.0218], [0.00262, 0.02212], [0.00238, 0.02236], [0.00205, 0.02245], [0, 0.02245]].map((q) => new THREE.Vector2(...q));
      b.add(new THREE.LatheGeometry(head, round).rotateX(PI / 2).translate(px, py, front), metal);
      b.add(new THREE.PlaneGeometry(0.0041, 0.00065).rotateZ(0.5 + i * 0.7 + s).translate(px, py, front + 0.02252), darker(metal, 0.25), { finish: 'metal' });
    }
  }
  if (detail > 1) for (const s of [-1, 1]) mountScrew(b, () => slotScrew(b, x + s * (w / 2 - (fine ? 0.0046 : 0.0038)), y, front + 0.0217, 0.0015, fastener(b, darker(metal, 0.18)), 1.5, fine ? 20 : 8));
  if (screws && base !== false) for (const sx of [-1, 1]) for (const sy of [-1, 1]) mountScrew(b, () => clear ? domeScrew(b, x + sx * (bw / 2 - 0.0042), y + sy * (bh / 2 - 0.0042), seat + 0.0003, 0.0021, darker(metal, 0.08), sx * sy * 0.8, detail) : slotScrew(b, x + sx * (bw / 2 - 0.0035), y + sy * (bh / 2 - 0.0035), seat + 0.0003, 0.0017, fastener(b, darker(metal, 0.18)), sx * sy * 0.8, fine ? 20 : 8));
}
/** 選んだ種類のピックアップ */
export function drawPickup(b, p, { kind, x, y, turn, ring, side, size = PICKUP_SIZES[kind] }, { front, metal, detail, overGuard, moats, xs, floating }) { // xs = 弦の横の位置、size = もとから P90 の付く形の大きさ
  const [w, h] = size;
  const near = Boolean(moats); // 溝まで描く
  const auto = { single: 4, rail: 2, hum: PICKUP_BLACK_HUM.includes(p.gtShape) ? 2 : 1, p90: 5, tron: 1, range: 1, offset: 5, jaguar: 4, dogear: 2, capped: 2 }[kind];
  const oil = p.gtPuColor === 6, extra = kind === 'capped' && CAP_COLORS[p.gtPuColor - 8]; // ハムとフィルタートロンは金属のカバー、ほかはカバーの色
  const tone = (oil ? (kind === 'hum' || kind === 'tron' ? 1 : 4) : p.gtPuColor < 7 && p.gtPuColor) || auto;
  const hex = oil ? OIL : extra || [null, metal, DARK, DARK, '#f4f2ee', '#efe4c2'][tone];
  const cream = '#efe4c2';
  const covered = tone === 1;
  const mark = covered || tone >= 4 ? DARK : METAL; // 磁石の色
  const screws = p.screws && detail > 1;
  const dot = (dx, dy, z, r = 0.003) => b.add(circle(r, x + dx * Math.cos(turn) - dy * Math.sin(turn), y + dx * Math.sin(turn) + dy * Math.cos(turn), front + z, 8), mark);
  const row = (dy, z) => { for (let i = 0; i < 6; i++) dot((i - 2.5) * w * 0.128, dy, z); };
  const small = ['single', 'rail', 'jaguar', 'capped'].includes(kind);
  const up = near && ring && (kind === 'single' || kind === 'capped') ? 0.004 : 0; // 枠に沈まないように上げる
  const [bw, corner, gap] = kind === 'p90' && covered ? [0.072, 0.0055, 0.0009] : [w, small ? h / 2 - 0.0005 : kind === 'p90' ? 0.0085 : covered ? 0.0055 : 0.004, small ? 0.0007 : kind === 'p90' || kind === 'offset' ? 0.0006 : covered ? 0.0009 : 0.0013];
  const hole = near && ring && !turn && ring.h > h + gap * 2 + 0.001 ? [bw + gap * 2, h + gap * 2, corner + gap] : null;
  if (hole) moats.push({ x, y, w: hole[0], h: hole[1], r: hole[2], gap: 0.003, fill: true, open: kind === 'hum' && !covered }); // 底は枠の下まで広げる
  if (ring) pickupRing(b, x, y, { p90: 0.098, jaguar: 0.106 }[kind] || 0.09, ring.h, front + (near ? 0.0065 : 0.004), ring.color, screws, metal, hole);
  else if (near && kind !== 'tron' && kind !== 'dogear') moats.push({ x, y, w: bw, h, r: corner, gap, turn });
  const low = PICKUP_HUM_SHAPES.includes(p.gtShape); // 弦の低い形。大きなピックアップは低くして、弦に当てない
  if (kind === 'range') rangeCover(b, x, y, w, h, { front, metal: hex, detail, high: low ? 0.0168 : undefined, xs });
  if (kind === 'offset') earedCover(b, x, y, w, h, front, front + (overGuard(x, y) ? 0.0131 : 0.0044), detail, xs, p.gtPuColor ? hex : undefined);
  if (kind === 'jaguar') jaguarPickup(b, { x, y, turn, tab: front + (ring ? 0.0156 : overGuard(x, y) ? 0.0122 : 0.0024), top: front + (ring ? 0.018 : 0.0197), xs }, { front, metal, detail, screws, hex });
  if (kind === 'dogear') {
    const on = !floating && [-1, 1].some((s) => [0, 48.5].some((d) => overGuard(x + s * d * MM, y))); // 耳はふたと一体なので、片方でも板に載れば両方を板の高さに。浮かせた板は、耳の上をまたぐ
    dogEar(b, { x, y, ear: front + (on ? 0.0131 : 0.0025), top: front + (low ? 0.0165 : 0.0201), xs }, { front, metal, detail, screws, hex });
  }
  if (kind === 'capped') { // 磁石の見えない、両端の丸いふた
    if ([DARK, '#f4f2ee', cream, ...CAP_COLORS.slice(0, 3)].includes(hex)) b.add(coverPlate(w, h, h / 2 - 0.0005, 0.0092, 0.0022, 0.0002, x, y, front + up + 0.008, turn, detail > 2 ? 12 : 6), hex, { finish: hex === DARK ? 'matte' : 'plastic' }); // 樹脂。黒はつや消し（ユーザーの写真）
    else { // 金属は、縁を丸めて上を少し膨らませる（リップスティック）
      b.add(coverPlate(w, h, h / 2 - 0.0005, 0.0075, 0.0025, 0.002, x, y, front + up + 0.008, turn), darker(hex, 0.18));
      b.add(coverPlate(w - 0.004, h - 0.005, h / 2 - 0.003, 0.0014, 0, 0.002, x, y, front + up + 0.018, turn), hex);
    }
  } else if (kind === 'single') {
    b.add(coverPlate(w, h, h / 2 - 0.0005, 0.0068, 0.0012, 0, x, y, front + up + 0.008, turn, 10), hex); // 縁を丸める
    for (let i = 0; i < 6; i++) {
      const d = (i - 2.5) * w * 0.128;
      magnet(b, x + d * Math.cos(turn), y + d * Math.sin(turn), front + up + 0.0163, '#a9adb6', detail);
    }
  }
  if (kind === 'rail') { // シングルの大きさのハム。2本の棒が磁石
    b.add(roundPlate(w, h, h / 2 - 0.0005, 0.011, x, y, front + 0.008, turn), hex);
    const bar = tone >= 5 || covered ? DARK : metal;
    if (near) for (const s of [-1, 1]) b.add(new THREE.PlaneGeometry(w * 0.78 + 0.0012, h * 0.13 + 0.0012).rotateZ(turn).translate(x - s * h * 0.22 * Math.sin(turn), y + s * h * 0.22 * Math.cos(turn), front + 0.0192), DEEP, { finish: 'matte' }); // 棒の通る穴とのすき間
    for (const s of [-1, 1]) b.add(box(w * 0.78, h * 0.13, 0.0024).rotateZ(turn).translate(x - s * h * 0.22 * Math.sin(turn), y + s * h * 0.22 * Math.cos(turn), front + 0.0198), bar);
  }
  if (kind === 'p90' && covered) coveredHum(b, x, y, 0.072, h, front + 0.01, metal, side * 0.2, detail); // 金属のカバーはハムと同じ形
  else if (kind === 'p90') { // 石けん形のカバーに、すり割りのネジが1列
    b.add(roundPlate(w, h, 0.0085, 0.0105, x, y, front + 0.007), darker(hex, 0.12));
    b.add(roundPlate(w - 0.0035, h - 0.0035, 0.007, 0.0015, x, y, front + 0.0175), hex);
    for (let i = 0; i < 6; i++) {
      poleHole(b, x + (i - 2.5) * w * P90_STEP, y, front + 0.0193, 0.003);
      if (b.near) { poleScrew(b, x + (i - 2.5) * w * P90_STEP, y, front + 0.019, front + 0.0195, 0.0026, METAL, 0.3 + i * 0.6); continue; }
      slotScrew(b, x + (i - 2.5) * w * P90_STEP, y, front + 0.0196, 0.0022, METAL, 0.3 + i * 0.6, detail > 1 ? 10 : 6);
    }
  }
  if (kind === 'hum') {
    if (covered) coveredHum(b, x, y, w, h, front + 0.01, hex, side, detail, hole ? 0.0035 : 0, xs);
    else { // ゼブラは、ネジの無い側がクリーム
      if (near) { // 枠なしは、穴の底をコイルの間からのぞかせる
        if (!ring) moats.push({ x, y, w, h, r: corner, fill: true });
      } else b.add(roundPlate(w, h, 0.004, 0.012, x, y, front + 0.008), DARK);
      openCoils(b, x, y, near ? w * 0.96 : w * 0.92, h, front + 0.018, tone === 3 ? [DARK, cream] : [hex, hex], side, detail, near ? 0.0155 : 0, xs);
      if (!ring) for (const s of [-1, 1]) b.add(box(0.012, 0.012, 0.0024, V(x + s * (w / 2 + 0.003), y, overGuard(x + s * (w / 2 + 0.003), y) ? front + 0.0111 : front + 0.0029)), darker(metal, 0.12)); // ネジで留める耳
    }
  }
  if (kind === 'tron') filterTron(b, x, y, w, h, front, hex, screws, metal, detail, undefined, tronBase(p, metal));
  const plated = kind === 'capped' && turn && p.gtShape === 1; // テレキャスターのリアは、駒の板のネジが留める
  if (screws && !plated && (!ring || kind === 'p90')) for (const [ax, ay] of pickupScrewSpots(kind, x, y, size)) { // P90 のネジは上の面なので、枠があっても描く
    const [sx, sy] = [x + (ax - x) * Math.cos(turn) - (ay - y) * Math.sin(turn), y + (ax - x) * Math.sin(turn) + (ay - y) * Math.cos(turn)];
    const z = front + up + (kind === 'p90' ? 0.0196 : kind === 'rail' ? 0.0195 : kind === 'single' ? 0.0167 : overGuard(sx, sy) ? 0.0127 : 0.0045); // 脇のネジは、板の上か胴の上
    if (kind === 'p90') poleHole(b, sx, sy, z - 0.0003, 0.0022); // 取り付けのネジは、奥まった穴の底に見える
    if (kind === 'offset') { mountScrew(b, () => domeScrew(b, sx, sy, z + 0.0005, 2.2 * MM, darker(metal, 0.08), sx * 1700 + sy * 900, detail)); continue; }
    mountScrew(b, () => slotScrew(b, sx, sy, z, kind === 'p90' && b.near ? 0.0016 : 0.0018, fastener(b, darker(metal, 0.22)), 0));
  }
}
