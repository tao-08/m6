/* =====================================================================
 *  assets/instrument_sound.js — 楽器の音: 作った楽器を、計算に使う数字にする
 * =====================================================================
 *  楽器の項目（gtShape など）と絵の寸法から、弦長・弦の重さと張力・木の種類・ピックアップの位置を出す。
 *  波形にするのは instrument_voice.js、鳴らすのは instrument_play.js。
 *  形・弦・ピックアップを足したら、ここの表にも足す（tests/instrument_sound.test.mjs がすべての形を確かめる）
 * ===================================================================== */
import { FaceParts } from './face_shapes.js';
import { bodyOf, FIVE_OF } from './guitar_shapes.js';
import { realNeck } from './guitar_neck.js';
import { pickupPlaces, pickupSlots, pickupSpot, bassPlaces, BASS_SLOTS } from './guitar_pickup.js';
import { BOARD_KINDS, NECK_KIND, NECK_THICK, RICKS, GRETSCHES, ES_335, SPECIALS, LES_PAUL } from './guitar_rules.js';
import { wiringOf, potsOf, knobName } from './guitar_wiring.js';
import { BOXES, BOX_AT } from './instrument_box_data.js';
import { floatOf } from './instrument_bend.js';
import { bridgeKind } from './guitar_bridge.js';
import { mostTurns, pitch, PICKUPS, WIRES } from './instrument_voice.js';

const { PI } = Math;
/*
 * gtTone・baTone: 音だけに効く項目を、10進数の1桁ずつにまとめた番号（見た目は変わらない）。0 はどれも標準。
 * 1の位から Body（ボディの木）・Type（弦の種類）・Gauge（弦の太さ）・Turns（ピックアップの巻き数）・Wire（巻き線の太さ）・Pot（トーンの可変抵抗器）・Curve（その効き方）・Dense（ボディの木の重さ）・NeckDense（ネックの木の重さ）
 */
const TONES = ['Body', 'Type', 'Gauge', 'Turns', 'Wire', 'Pot', 'Curve', 'Dense', 'NeckDense'];
export const toneOf = (value, name) => Math.floor((value || 0) / 10 ** TONES.indexOf(name)) % 10;
export const withTone = (value, name, pick) => (value || 0) + (pick - toneOf(value, name)) * 10 ** TONES.indexOf(name);
const BODY_WOODS = [null, 'alder', 'ash', 'mahogany', 'basswood', 'maple', 'walnut', 'rosewood'];
export const BODY_WOOD_NAMES = ['', 'アルダー', 'アッシュ', 'マホガニー', 'バスウッド', 'メイプル', 'ウォルナット', 'ローズウッド'];
export const DENSE_NAMES = ['標準', '軽い', '重い'];
const DENSE = [1, 0.8, 1.2]; // 平均との比。標準偏差（10%）の2つ分で、ほとんどの木がこの間に入る
export const GAUGE_NAMES = ['標準', '細い', '太い'];
export const TURNS = [1, 0.6, 0.75, 0.9, 1.1, 1.2, 1.5, 1.9]; // 元の巻き数を 1 とした割合
export const TURNS_NAMES = TURNS.map((v) => (v === 1 ? '標準' : `${Math.round(v * 100)}%`));
export const WIRE_NAMES = ['標準', ...WIRES.map((v) => `${v.toFixed(3)} mm`)];
const POTS = [null, 250e3, 500e3, 1e6];
export const POT_NAMES = ['標準', '250 kΩ', '500 kΩ', '1 MΩ'];
export const CURVE_NAMES = ['Aカーブ', 'Bカーブ'];
export const stringTypeNames = (p, pre) => (isAcoustic(p, pre) ? ['フォスファーブロンズ', '80/20ブロンズ'] : ['ニッケル', 'ピュアニッケル', 'ステンレス', 'フラットワウンド']);
export const isAcoustic = (p, pre) => pre === 'gt' && p.gtShape === FaceParts.ACOUSTIC;

/* ----- 形ごとの標準の木と寸法 ----- */
// ボディの木。並びは gtShape・baShape（5弦は4弦と同じ）。アコースティックは横と裏
const STANDARD_BODY = {
  gt: ['alder', 'ash', 'mahogany', 'alder', 'alder', 'maple', 'mahogany', 'mahogany', 'mahogany', 'mahogany', 'rosewood', 'mahogany', 'maple', 'basswood', 'alder', 'alder', 'maple', 'maple', 'maple', 'maple', 'basswood', 'mahogany', 'mahogany', 'maple', 'maple'],
  ba: ['alder', 'alder', 'ash', 'maple', 'alder', 'alder', 'alder', 'alder', null, null, null, null, 'maple', 'maple'],
};
const MAHOGANY_NECKS = [LES_PAUL, ES_335, 6, 7, 8, 9, FaceParts.ACOUSTIC, 11, ...SPECIALS]; // gtShape
const NECK_WOODS = { 1: 'maple', 2: 'maple', 3: 'mahogany', 4: 'walnut', 5: 'rosewood', 6: 'mahogany', 7: 'mahogany', 9: 'maple', 10: 'roasted', 20: 'maple', 71: 'alder', 72: 'alder', 73: 'alder', 74: 'ash', 75: 'ash', 76: 'ash' }; // gtWood・baWood の番号。黒・ボディと同じは、形の標準
const BOARD_WOODS = { [NECK_KIND]: 'maple', 25: 'rosewood', 26: 'pauferro', 27: 'ebony', 28: 'roasted', 29: 'walnut', 30: 'mahogany', 31: 'alder', 32: 'ash' }; // BOARD_KINDS の番号
const HOLLOW = { [ES_335]: 'semi', 16: 'semi', 17: 'semi', [FaceParts.ACOUSTIC]: 'box', ...Object.fromEntries(GRETSCHES.map((i) => [i, 'hollow'])) };
// 弦長（mm）。書いていない形は、ギター 648・ベース 864
const SCALES = { gt: { [LES_PAUL]: 628.6, 5: 628.6, 6: 628.6, 7: 628.6, 8: 628.6, 9: 635, 10: 645, 11: 628.6, 14: 609.6, 21: 628.6, 22: 628.6, 24: 625, ...Object.fromEntries(RICKS.map((i) => [i, 628.6])) }, ba: { 12: 845, 13: 845 } };
const JAGUAR = 1; // gtShape 3 のピックガードの番号。弦長が短い
const scaleOf = (p, pre) => (pre === 'gt' && p.gtShape === 3 && p.gtGuard === JAGUAR ? 609.6 : SCALES[pre][p[`${pre}Shape`]] || (pre === 'gt' ? 648 : 864));

/** 今の形の、標準のボディの木の番号（BODY_WOOD_NAMES） */
export const standardBodyWood = (p, pre) => BODY_WOODS.indexOf(STANDARD_BODY[pre][FIVE_OF[pre === 'ba' ? p.baShape : -1] ?? p[`${pre}Shape`]]);

/* ----- 弦 ----- */
const OPEN = { 6: [40, 45, 50, 55, 59, 64], 4: [28, 33, 38, 43], 5: [23, 28, 33, 38, 43] }; // 開放弦の音の高さ（MIDI）
// 太さの組（1000分の1インチ、低い弦から）。[標準, 細い, 太い]
const SETS = {
  gt: [[46, 36, 26, 17, 13, 10], [42, 32, 24, 16, 11, 9], [49, 38, 28, 18, 14, 11]],
  ac: [[53, 42, 32, 24, 16, 12], [52, 42, 30, 22, 15, 11], [56, 45, 35, 26, 17, 13]],
  ba: [[130, 105, 85, 65, 45], [125, 95, 80, 60, 40], [135, 110, 90, 70, 50]], // 4弦は1つ目を使わない
};
/*
 * 1インチあたりの重さ（ポンド）÷ 太さ（インチ）の2乗。各社が公表している表から求めた [太さ, 値]
 * steel・nickel = ダダリオ（プレーン、XL ニッケル）、bronze・brass = エリクサー（フォスファーブロンズ、80/20）、bass = カリウム
 */
const WEIGHTS = {
  steel: [[9, 0.2215], [17, 0.2215]],
  nickel: [[24, 0.1885], [26, 0.1874], [36, 0.1849], [46, 0.1806], [49, 0.1792]],
  bronze: [[22, 0.1997], [32, 0.2041], [42, 0.2088], [53, 0.2025], [56, 0.2023]],
  bass: [[41, 0.1993], [45, 0.2], [65, 0.1943], [86, 0.1915], [106, 0.1893], [130, 0.1867]],
};
const lerpTable = (table, x) => { const i = Math.max(1, table.findIndex(([at]) => at >= x)), [a, b] = table[0][0] >= x ? [table[0], table[0]] : table.at(-1)[0] <= x ? [table.at(-1), table.at(-1)] : [table[i - 1], table[i]]; return a === b ? a[1] : a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); };
/*
 * 弦の種類。weight = 重さの倍率、bend = 曲げの損失（論文の δ。鉄の弦で 0.0001〜0.001）、rub = 巻き線のこすれの損失、pull = 磁石に引かれる強さ。
 * プレーン弦のほかの bend・rub・pull は、新品の弦の伸びの傾向（ステンレスは明るく長い、フラットは短く丸い）に合わせた推定
 */
const PLAIN = { bend: 0.0008, rub: 0, pull: 1 };
const TYPES = [
  { weight: 1, bend: 0.0018, rub: 0.0002, pull: 1 },
  { weight: 1.01, bend: 0.0026, rub: 0.00032, pull: 0.92 },
  { weight: 0.985, bend: 0.0013, rub: 0.00014, pull: 1.02 },
  { weight: 1.06, bend: 0.011, rub: 0.0009, pull: 1.05 },
];
const BRONZES = [{ weight: 1, bend: 0.0018, rub: 0.00022 }, { weight: 0.985, bend: 0.0015, rub: 0.00018 }];
const BASS_RUB = 0.0003; // 太い弦は、空気より弦の中の損失のほうが大きい（論文 III-D）。その分（推定）
const POUND_INCH = 17.858; // lb/in を kg/m に
const INCH = 0.0254;
function stringOf(p, pre, i, count, scale) {
  const acoustic = isAcoustic(p, pre), bass = pre === 'ba', tone = p[`${pre}Tone`];
  const set = SETS[acoustic ? 'ac' : pre][toneOf(tone, 'Gauge')] || SETS[acoustic ? 'ac' : pre][0];
  const gauge = set[i + set.length - count];
  const wound = bass || i < (acoustic ? 4 : 3);
  const list = acoustic ? BRONZES : TYPES;
  const type = wound ? list[toneOf(tone, 'Type')] || list[0] : PLAIN;
  const d = gauge / 1000 * INCH;
  const mass = lerpTable(WEIGHTS[!wound ? 'steel' : bass ? 'bass' : acoustic ? 'bronze' : 'nickel'], gauge) * (gauge / 1000) ** 2 * POUND_INCH * (type.weight || 1);
  // 巻き弦の硬さは、ほぼ芯の太さで決まる。芯の太さは公表が少ないので、よくある太さから直線で置いた
  const core = !wound ? d : (bass ? 0.0145 + 0.09 * gauge / 1000 : 0.0045 + 0.31 * gauge / 1000) * INCH;
  // 電圧は、弦の鉄の断面積に比例する（K. T. McDonald, Electric Guitar Pickups の式13。kirkmcd.princeton.edu/examples/guitar.pdf）。0.025 インチの鉄の弦を 1 とする。
  // 巻き線は芯より引かれにくいので、4割で数える（推定）。ベースは、細い弦のほうが大きい実測（sound-au.com）と逆になるので、太さに比べたままにする
  const area = core ** 2 + 0.4 * (d ** 2 - core ** 2), iron = bass ? Math.sqrt(area) / (0.017 * INCH) : area / (0.025 * INCH) ** 2;
  const midi = OPEN[count][i];
  return { midi, gauge, wound, d, mass, core, ...type, rub: type.rub + (bass ? BASS_RUB : 0), pull: (type.pull || 0) * iron, tension: mass * (2 * scale * pitch(midi)) ** 2, ei: 2e11 * PI * core ** 4 / 64 };
}

/* ----- ピックアップ ----- */
// 絵の種類（guitar_shapes.js の pickups の6つ目）→ 種類
const DRAWN = { range: 'range', dark: 'tele', cover: 'lipstick', ring: 'hum', ringd: 'hum', slab: 'hum', eared: 'jazzmaster', jaguar: 'jaguar', tron: 'tron', open: 'hot', pill: 'single', higain: 'higain', toaster: 'toaster', covered: 'single', coveredHum: 'hum', p90: 'p90', oval: 'single', split: 'split', long: 'jazz', longLow: 'jazz', twin: 'mm', bassGain: 'higain', bassToaster: 'toaster', bassTray: 'higain' };
const CHOSEN = { single: 'single', capped: 'single', hum: 'hum', p90: 'p90', tron: 'tron', rail: 'rail', range: 'range', split: 'split', jazz: 'jazz', mm: 'mm', soap: 'soap', framed: 'split', offset: 'jazzmaster', jaguar: 'jaguar', dogear: 'p90' };
const ACTIVE = [2, 6, 10, 11]; // baShape。電池の回路を持つ（スティングレイ、TRBX）。つまみとケーブルでは高い音が減らない
const FIVE_WAY = 11; // gtShape。レブスター。2つのピックアップを5段で切り替える。2段目はリア、4段目はフロントを、小さいコンデンサ越しにつなぐ（ヤマハの整備書の RSS20 の回路図）。thins = 段ごとの、コンデンサを通るピックアップの番号
const TRBX = [6, 11]; // 音量のつまみが、基板のプリアンプより手前にある（ヤマハの整備書の TRBX604FM/605FM の回路図）。つまみは 500kΩ
const LOW_POTS = [0, 1, 14, 15]; // gtShape。250kΩ のつまみ。ほかは 500kΩ
const JAZZMASTER = 3, PRS = 9, MUSTANG = 14, PACIFICA = 15, TONE_SWITCH = [23, 24], RICK_4003 = 12, RICK_4001 = 13;
/**
 * ピックアップの切り替えのほかに付いている切り替え。{ id, label, names 位置の名前, rest 初めの位置, at: [3D の種類（userData.levers の kind。pull = 引き上げるつまみ）, 何番目か], ends 3D での位置 }
 *   PRS: 小さい切り替え2つ。下がハムバッカー、上がシングル。音量に近いほうがフロント、トーンに近いほうがリア（PRS の Custom 24-08 の配線図 2024 年版。https://support.prsguitars.com の Custom 24-08 Wiring Diagram）
 *   グレッチ: トーンの切り替え（外側が深い、真ん中は素通し、内側が浅い）と、音を止めるスタンバイ（真ん中）。取扱説明書。コンデンサ 0.012µF と 0.0039µF は Premier Guitar の記事
 *   ジャズマスター・ジャガー: 上の角の回路。フロントだけになり、つまみも別（1MΩ と 50kΩ、0.022µF）。上（低い弦の側）がリズムで、ローラーは切り替えに近いほうが音量（フェンダーの記事 Demystifying the Jazzmaster Controls）。ジャガーの低音を削る切り替えは 0.003µF
 *   パシフィカ: トーンを引き上げると、リアがシングル（ヤマハの仕様表）。4003: リアのトーンを引き上げると、リアに 0.0047µF が直列に入る（リッケンバッカーの説明書と、回路図 19557）。4001 はいつも入っている（同じ説明書）
 */
/**
 * シングルにしたときの、残るコイル（splitOf の keep と leak）。joined = 切り替えなくても、ほかのピックアップと一緒に使う段ではシングルになる
 *   パシフィカ: 駒側（ネジの側）。4段目はつまみを押したままでもシングル（ヤマハの FAQ 000025545 の、PAC112V・212・612 の図）
 *   PRS: 線の色のつながりから、ネジのないコイルが残り、ネジの側に 2.2kΩ が並ぶ。ネジのない側は、フロントもリアもネック寄り（同じ配線図。どちらの色がどのコイルかは、利用者の報告と一般的な色分け）
 */
const splitting = (shape) => (shape === PACIFICA ? { keep: 0, joined: true } : shape === PRS ? { keep: 1, leak: 2200 } : null);
function switchesOf(p, bass, shape, pickups) {
  if (bass) return shape === RICK_4003 && pickups.length > 1 ? [{ id: 'held', label: 'リアベースカット', names: ['リアベースカット オフ', 'リアベースカット オン'], rest: 0, at: ['pull', 2], ends: [0, 1] }] : [];
  const coil = (i, at, name = ['フロント', 'センター', 'リア'][pickups[i].slot]) => ({ id: `split${i}`, label: `${name}のコイル`, names: [`${name} ハムバッカー`, `${name} シングル`], rest: 0, at, ends: [1, -1] });
  const twin = (i) => PICKUPS[pickups[i].kind].coils.length > 1;
  if (shape === PRS) return pickups.flatMap((_, i) => (pickups.length === 2 && twin(i) ? [coil(i, ['mini', 1 - i])] : []));
  if (shape === PACIFICA) { const i = pickups.length - 1; return pickups[i].slot === 2 && twin(i) ? [coil(i, ['pull', 1])] : []; }
  if (TONE_SWITCH.includes(shape)) return [
    { id: 'filter', label: 'トーンの切り替え', names: ['トーン 深い', 'トーン なし', 'トーン 浅い'], rest: 1, at: ['toggle', 1], ends: [1, 0, -1] },
    ...(shape === 24 ? [{ id: 'standby', label: 'スタンバイ', names: ['スタンバイ オフ', 'スタンバイ オン'], rest: 0, at: ['toggle', 2], ends: [1, 0] }] : []),
  ];
  const guard = p.gtGuard;
  if (shape === JAZZMASTER && guard !== 4 && guard !== 0) return [
    { id: 'rhythm', label: 'プリセットスイッチ', names: ['プリセット オフ', 'プリセット オン'], rest: 0, at: ['preset', 0], ends: [1, -1] },
    ...(guard === JAGUAR ? [{ id: 'cut', label: 'ベースカット', names: ['ベースカット オフ', 'ベースカット オン'], rest: 0, at: ['preset', 3], ends: [1, -1] }] : []),
  ];
  return [];
}

const drawnKind = (r, pre) => DRAWN[r[5]] || (pre === 'ba' ? 'soap' : r[3] < r[2] * 0.3 ? 'single' : 'hum');
/** ピックアップの並び（ネック側から）。y = 駒からの距離（mm）、slant・pair は instrument_voice.js の spotOf、slot = 0 フロント, 1 センター, 2 リア */
function pickupsOf(p, pre, body, bridge, mm) {
  const c = body.curves, u = c.scale / 1000, list = [];
  const push = (kind, y, turn = 0, pair = 0, slot = 0) => list.push({ kind: CHOSEN[kind] || kind, slot, y: (y - bridge) * mm, slant: -Math.tan(turn * PI / 180), pair });
  if (pre === 'gt') {
    if (!c.pickups.length) return [];
    const slots = pickupSlots(c.pickups, (r) => r[1]);
    const chosen = pickupPlaces(p, slots.map((r) => pickupSpot(r, u)));
    slots.forEach((r, i) => {
      const place = chosen?.[i];
      if (place && !place.keep) { if (place.kind) push(place.kind, place.y, 0, 0, i); return; }
      if (r) push(drawnKind(r, pre), pickupSpot(r, u)[1], r[4] || 0, 0, i);
    });
    return list;
  }
  const slots = c.puSlots || BASS_SLOTS[p.baShape] || c.pickups.map((_, i) => [i]);
  const moved = bassPlaces(p, c);
  [p.baPuF, p.baPuR].forEach((type, i) => {
    const name = i * 2;
    if (type) { const place = moved.shift(); if (place?.kind) push(place.kind, place.y, 0, ['split', 'framed'].includes(place.kind) && i === 0 ? 13.5 : 0, name); return; }
    if (!Array.isArray(slots[i])) return;
    const rects = slots[i].map((n) => c.pickups[n]).filter(Boolean);
    if (!rects.length) return;
    const ys = rects.map((r) => pickupSpot(r, u)[1]), mid = ys.reduce((a, b) => a + b) / ys.length;
    push(drawnKind(rects[0], pre), mid, rects[0][4] || 0, rects.length === 2 ? Math.abs(ys[0] - ys[1]) / 2 * mm : 0, name);
  });
  return list;
}

/** 楽器の項目から、音の計算に使うものをまとめる */
export function soundOf(parts, pre) {
  const p = { ...parts, real: true }, bass = pre === 'ba', shape = p[`${pre}Shape`], acoustic = isAcoustic(p, pre);
  const body = bodyOf(p, bass), neck = realNeck(pre, shape, body);
  const scale = scaleOf(p, pre), count = body.strings || (bass ? 4 : 6);
  const mm = scale / (neck.string * body.curves.scale / 1000); // 絵の長さ → mm
  const own = bass ? 'maple' : MAHOGANY_NECKS.includes(shape) ? 'mahogany' : 'maple';
  const woods = {
    body: BODY_WOODS[toneOf(p[`${pre}Tone`], 'Body')] || BODY_WOODS[standardBodyWood(p, pre)],
    neck: NECK_WOODS[p[`${pre}Wood`]] || own,
    board: BOARD_WOODS[BOARD_KINDS[p[`${pre}Neck`]] ?? NECK_KIND],
  };
  const hollow = (!bass && (HOLLOW[shape] || (p.gtFHole ? 'semi' : null))) || (bass && p.baFHole ? 'semi' : null);
  const rows = hollow && hollow !== 'box' ? BOXES[`${pre}${bass ? FIVE_OF[shape] ?? shape : shape}`] : null; // 箱物の胴の揺れ。5弦は4弦と同じ形
  const u = neck.string / scale; // 1mm が絵でいくつか
  const denseOf = (name) => DENSE[toneOf(p[`${pre}Tone`], name)] || 1;
  const frame = { ...woods, dense: { body: denseOf('Dense'), neck: denseOf('NeckDense') }, bass, scale: scale / 1000, hollow, box: rows ? { rows, at: BOX_AT, from: BODY_WOODS[standardBodyWood(p, pre)] } : null, headless: Boolean(body.curves.headless), thick: acoustic ? 0.1 : (body.thickness || 0.049) * 920 / 1000, neckThick: NECK_THICK[pre][0] / 1000, neckWide: neck.neck.map((v) => v / u / 1000) };
  const step = bass ? (count === 5 ? 17.5 : 19) : 10.5;
  const ownSlides = !bass && ((shape === MUSTANG && p.gtGuard < 4) || (shape === JAZZMASTER && p.gtGuard === JAGUAR)); // ピックアップごとに入り切りする形（ムスタングとジャガー）
  const pickups = pickupsOf(p, pre, body, body.bridge, mm), { choices, thins } = !bass && shape === FIVE_WAY && pickups.length === 2 ? { choices: [[0], [0, 1], [0, 1], [0, 1], [1]], thins: [null, 1, null, 0, null] }
    : ownSlides && pickups.length === 2 ? { choices: [[0], [0, 1], ...(shape === MUSTANG ? [[0, 1]] : []), [1], []], thins: [] } : { choices: choicesOf(pickups), thins: [] };
  const { roles, mix, master } = knobsOf(pre, shape, body, acoustic ? 0 : pickups.length), always = pickups.length > 1 && (bass ? (mix || roles.includes('F')) && !body.curves.toggle : shape === MUSTANG && p.gtGuard === 5); // 切り替えの無い形は、いつも全部が鳴る
  const tone = (name) => toneOf(p[`${pre}Tone`], name), pot = (bass && !TRBX.includes(shape)) || (!bass && LOW_POTS.includes(shape)) ? 250e3 : !bass && shape === JAZZMASTER ? 1e6 : 500e3; // ジャズマスターとジャガーは 1MΩ
  const strings = Array.from({ length: count }, (_, i) => ({ x: (i - (count - 1) / 2) * step, ...stringOf(p, pre, i, count, scale / 1000) }));
  const hw = bass || acoustic || !FaceParts.hasArm(p) ? '' : bridgeKind(p, body.curves, body, bass), tilts = { trem: 'trem', prs: 'trem', floyd: 'floyd' }[hw]; // 裏のばねと釣り合って浮いている台
  return {
    pre, bass, acoustic, scale: scale / 1000, count, woods, frame, pickups, choices: always ? [pickups.map((_, i) => i)] : choices, thins, flip: !bass && shape === MUSTANG && choices.length > 3 ? 2 : null, start: always ? 0 : bass ? Math.floor(choices.length / 2) : choices.length - (ownSlides && pickups.length === 2 ? 2 : 1), frets: neck.frets || 21,
    active: bass && ACTIVE.includes(shape), eq: bass && TRBX.includes(shape), knobs: roles, mix, master, switches: acoustic || !pickups.length ? [] : switchesOf(p, bass, shape, pickups), held: bass && shape === RICK_4001 && pickups.length > 1, cap: bass ? 47e-9 : shape === JAZZMASTER || shape === PRS ? 33e-9 : 22e-9, split: bass ? null : splitting(shape), bleed: !bass && shape === PRS && pickups.length ? 180e-12 : null, late: bass && ACTIVE.includes(shape) && !TRBX.includes(shape), pot,
    wind: { turns: pickups.length ? TURNS[turnsOf(p[`${pre}Tone`], pickups).now] : 1, wire: WIRES[tone('Wire') - 1] }, tonePot: { value: POTS[tone('Pot')] || pot, curve: tone('Curve') ? 'B' : 'A' },
    strings, float: tilts ? floatOf(tilts, strings, scale / 1000) : null,
  };
}
/** ノブの付く所の名前（画面のタブ）。役目の分からない所は番号 */
export function knobNamesOf(parts, pre, count) {
  const { knobs: roles, eq, master } = soundOf(parts, pre);
  return Array.from({ length: count }, (_, i) => (roles[i] ? knobName(roles, roles[i], { eq, master }) : `ノブ ${i + 1}`));
}
/** 楽器に付いているつまみの役目（guitar_wiring.js の pots。胴の絵のつまみと同じ並び）。mix = ピックアップを音量の真ん中の端子へつなぐ。形にない役目は V と T だけにする */
function knobsOf(pre, shape, body, count) {
  if (!count) return { roles: [], mix: false, master: false };
  const spec = wiringOf(pre, pre === 'ba' ? FIVE_OF[shape] ?? shape : shape), few = (body.curves.knobs || body.knobs || []).length;
  if (!spec) return { roles: ['V', 'T'], mix: false, master: false };
  return { roles: potsOf(spec, few), mix: Boolean(spec.mix || spec.type === 'gretsch'), master: spec.type === 'gretsch' };
}
/** 選んだ巻き数の番号。巻き枠に入らない量なら、入る中で最も多い番号。limit = その番号まで選べる */
function turnsOf(value, pickups) {
  const room = Math.min(...pickups.map((u) => mostTurns(u.kind, WIRES[toneOf(value, 'Wire') - 1])));
  const fits = TURNS.map((v) => v <= room + 1e-9), chosen = toneOf(value, 'Turns');
  return { fits, now: fits[chosen] ? chosen : TURNS.reduce((best, v, i) => (fits[i] && !(TURNS[best] <= room && TURNS[best] > v) ? i : best), 1) };
}
/** ピックアップと回路の選択肢。ピックアップが無ければ null。wire・pot = 標準の番号（wire はピックアップごとに違えば 0） */
export function windingOf(parts, pre) {
  const { acoustic, pickups, pot } = soundOf(parts, pre);
  if (acoustic || !pickups.length) return null;
  const own = [...new Set(pickups.map((u) => WIRES.indexOf(PICKUPS[u.kind].wire || WIRES[0]) + 1))];
  return { ...turnsOf(parts[`${pre}Tone`], pickups), wire: own.length > 1 ? 0 : own[0], pot: POTS.indexOf(pot) };
}
/** 切り替えの位置。最初は、ギターがリア、ベースが2つとも（start）。[pickups の番号…] の並び（ネック側から）。2つなら3通り、3つなら5通り */
function choicesOf(list) {
  if (list.length < 2) return [list.map((_, i) => i)];
  return list.flatMap((_, i) => (i ? [[i - 1, i], [i]] : [[i]]));
}
