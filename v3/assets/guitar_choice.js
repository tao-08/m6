/* 楽器の3D: 選べるペグ・ノブ・スイッチの先・ベースのブリッジ・ナット。番号は face_parts.js の Peg・PegButton・PegColor・Knob・KnobColor・Tip・Fit。0 はどれも形ごとの標準 */
import * as THREE from './toon/vendor/three.module.js';
import { FaceParts, PI, forColor } from './face_shapes.js';
import { HORN_HEAD } from './guitar_head_data.js';
import { CLEAR_GUARD, METALS, OIL } from './guitar_paint.js';
import { EXPLORER_HORN } from './guitar_shapes_gibson.js';
import { BOLT_ON, HEAD_ANGLES, MM } from './guitar_rules.js';
import { tunerRoom } from './instrument_hardware.js';
import { clearKnob, lensPaint, cutKnob, knurledKnob, printedKnob, flutedKnob, rimmedKnob, chickenKnob, woodKnob, saucerKnob, FULL, LINED } from './guitar_knob.js';
import { dieKnob, skullKnob, letterKnob, RED } from './guitar_knob_art.js';

/* ----- ペグ ----- */
// 形の名前は instrument_hardware.js の KINDS と BUTTONS。button と color は、つまみを選んでいないときの標準
const PEGS = {
  gt: [null, { kind: 'kluson' }, { kind: 'sealed', button: 'oval' }, { kind: 'grover', button: 'wing', nutSide: true }, { kind: 'prs', button: 'wing' }, { kind: 'lock', button: 'wing' }, { kind: 'openLock', button: 'flare' },
    { kind: 'strip', button: 'oval', color: '#17171a' }, { kind: 'gearless' }],
  ba: [null, { kind: 'bassOpen', button: 'clover' }, { kind: 'bassSealed', button: 'bow' }, { kind: 'bassLight', button: 'yKey' }, { kind: 'bassReso', button: 'clover' }],
};
const PEG_BUTTONS = {
  gt: [null, 'oval', 'keystone', 'wing', 'imperial', 'facet', 'flare', 'bean'],
  ba: [null, 'clover', 'bow', 'yKey', 'lollipop'],
};
const PEG_COLORS = [null, { metal: true }, { hex: '#f1eee4' }, { hex: '#e6dcaa' }, { hex: '#17171a' }, { hex: '#a4551a' }, { hex: '#2b1a14' }, { hex: METALS[0], finish: 'metal' }, { hex: METALS[1], finish: 'metal' }, { hex: OIL }];
const ROOM_MIN = 0.75; // これより縮めないと入らない糸巻きは付けられない（TRBX の小さいヘッドに大きい板の形など）
/** そのヘッドに付けられるペグの番号 */
export const pegsFor = (pre, head) => PEGS[pre].flatMap((pick, i) => (!pick || tunerRoom(pick.kind, { ...head, pegs: head.pegs.map(([x, y]) => [x, y * (head.headScaleY || 1)]) }) >= ROOM_MIN ? [i] : []));
/** 選んだペグで、ヘッドの糸巻き（guitar_head_data.js の tuner）を作り直す */
export function pegOf(p, pre, head) {
  const own = head.tuner;
  const [chosen, button, color] = ['Peg', 'PegButton', 'PegColor'].map((name) => p[pre + name] || 0);
  const peg = own && chosen && pegsFor(pre, head).includes(chosen) ? chosen : 0;
  if (!own || (!peg && !button && !color)) return own;
  let type = { ...own };
  if (peg) {
    const pick = PEGS[pre][peg];
    // 1列に並ぶヘッドでは、フェンダーの形（ネジを隣と共有し、弦の端を軸の中に差す）になる
    const kluson = head.oneSide ? { button: 'oval', post: 'split', row: true } : { button: 'keystone', color: '#e6dcaa' };
    type = { fit: true, tilt: own.tilt, size: own.size, nutSide: head.oneSide && ['sealed', 'lock', 'openLock'].includes(pick.kind), ...(pick.kind === 'kluson' && kluson), ...pick };
    if (pick.kind === 'grover' && own.kind === 'grover') type.nutSide = own.nutSide; // 標準がグローバーの形は、向きを標準に合わせる
  }
  if (button && type.kind !== 'gearless') type.button = PEG_BUTTONS[pre][button];
  if (color) { const { hex, finish } = PEG_COLORS[color]; Object.assign(type, { color: hex, finish }); }
  return type;
}
/** つまみのある形か（スタインバーガーには無い） */
export const hasPegButton = (p, pre) => PEGS[pre][p[`${pre}Peg`] || 0]?.kind !== 'gearless';

/* ----- 1つの番号にまとめた部品 ----- */
// Fit は、部品ごとの番号（0 = 標準）を10進数の1桁ずつにまとめたもの。桁の順は FITS。足すときは末尾へ
export const FITS = ['Bridge', 'Pin', 'Nut', 'Plate', 'HeadShape'];
export const fitOf = (value, name) => Math.floor((value || 0) / 10 ** FITS.indexOf(name)) % 10;
export const withFit = (value, name, pick) => (value || 0) + (pick - fitOf(value, name)) * 10 ** FITS.indexOf(name);

/* ----- ベースのブリッジ。形は guitar_bass_bridge.js ----- */
const BASS_BRIDGES = 7; // 標準を含めた数
/** そのベースに付けられるブリッジの番号。標準が曲げた鉄板の形には、同じ物を出さない。弦を留める金具と一体のリッケンバッカーは替えられない */
export const bassBridgesFor = (c) => (c?.rickBass ? [] : Array.from({ length: BASS_BRIDGES }, (_, i) => i).filter((i) => i !== 1 || !(c?.saddleBoxes && Array.isArray(c.bridgeLip))));
export const bassBridgeOf = (p, c) => { const pick = fitOf(p.baFit, 'Bridge'); return bassBridgesFor(c).includes(pick) ? pick : 0; };

/* ----- ナット。形は guitar_nut.js ----- */
const NUTS = [null, { hex: '#f4f2ee' }, { hex: '#e9dcb4' }, { hex: '#1c1b1f' }, { hex: '#c9a04a', finish: 'metal' }, { roller: true }, { lock: true }];
/** 付けられるナットの番号。ヘッドの無い形には無い。ローラーとロック式はエレキギターだけ */
export const nutsFor = (p, pre, c) => (c?.headless ? [] : NUTS.flatMap((pick, i) => ((pick?.roller || pick?.lock) && (pre === 'ba' || p.gtShape === FaceParts.ACOUSTIC) ? [] : [i])));
export const nutOf = (p, pre, c) => { const pick = fitOf(p[`${pre}Fit`], 'Nut'); return nutsFor(p, pre, c).includes(pick) ? NUTS[pick] : null; };

/* ----- ネックを胴に留める板。形は guitar_neck_plate.js ----- */
const NECK_PLATES = 6; // 標準を含めた数
/** 付けられる板の番号。ネックをネジで留める形だけ。標準が四角い4点止めの形には、同じ物を出さない */
export const platesFor = (p, pre, c) => (BOLT_ON[pre].includes(p[`${pre}Shape`]) ? Array.from({ length: NECK_PLATES }, (_, i) => i).filter((i) => i !== 1 || c?.heelCaps || c?.boltRows === 3) : []);
export const plateOf = (p, pre, c) => { const pick = fitOf(p[`${pre}Fit`], 'Plate'); return platesFor(p, pre, c).includes(pick) ? pick : 0; };

/* ----- ヘッドの形。データは guitar_head_data.js ----- */
// angle = ネックから後ろへ倒れる角度（度）、shapes = 付けられる形（gtShape・baShape）、body = 胴の違う項目、
// standard = このモデルの標準（SHAPE_DEFAULTS と違う項目だけ）
const HORN_STANDARD = { Color: 0, BodyFinish: 1, Grain: 0, Wood: 11, GuardColor: CLEAR_GUARD, Bind: 1, BindBody: 1, BindHead: 1, PuF: 3, PuR: 3, PuColor: 1, PuColorR: 2, PuRing: 1, Knob: 9, KnobColor: 5 };
const HEAD_SHAPES = { gt: [null, { head: HORN_HEAD, angle: 14, shapes: [8], body: EXPLORER_HORN, standard: HORN_STANDARD }], ba: [null] };
/** 付けられるヘッドの番号。標準だけの形は [0] */
export const headShapesFor = (p, pre) => HEAD_SHAPES[pre].flatMap((pick, i) => (!pick || pick.shapes.includes(p[`${pre}Shape`]) ? [i] : []));
/** 選んだヘッド（HEAD_SHAPES の中身）。標準なら null */
export const headShapeOf = (p, pre) => { const pick = fitOf(p[`${pre}Fit`], 'HeadShape'); return headShapesFor(p, pre).includes(pick) ? HEAD_SHAPES[pre][pick] : null; };
/** モデルの標準。項目の名前は gt・ba を除いたもの。pick = headShapesFor の番号 */
export const headStandard = (pre, pick) => (pick ? { ...HEAD_SHAPES[pre][pick].standard, Fit: withFit(0, 'HeadShape', pick) } : {});
/** ヘッドがネックから後ろへ倒れる角度（度） */
export const headAngleOf = (p, pre) => (p.real && headShapeOf(p, pre)?.angle) || HEAD_ANGLES[pre][p[`${pre}Shape`]] || 0;

/* ----- 色 ----- */
// 樹脂のノブで見せる色が金具の色と違うものは resin に書く
export const KNOB_COLORS = [null, { hex: '#141212' }, { hex: '#f2f0e8' }, { hex: '#eedfb6' }, { hex: METALS[1], resin: '#dba94a' }, { hex: METALS[0] }, { hex: '#b8641c' }, { hex: '#a8171d' }, { hex: '#4a2618' }, { hex: '#2f5fae' }, { hex: '#c9e0cd' }, { hex: OIL },
  { hex: '#2e7d43' }, { hex: '#e8c02a' }, { hex: '#e07a1f' }, { hex: '#e58aa9' }, { hex: '#5f3a92' }, { hex: METALS[2], resin: '#3a3b42' }, { hex: '#d9a51c', resin: '#eaa800', ink: '#fbe884' }];
const TIP_COLORS = { 2: { hex: '#141216' }, 3: { hex: '#f4f2ee' }, 4: { hex: '#eedfb6' }, 5: { hex: '#b8641c' }, 6: { hex: '#a8171d' }, 7: { hex: METALS[0], finish: 'metal' }, 8: { hex: METALS[1], finish: 'metal' }, 9: { hex: OIL } };
/**
 * 場所ごとに替えた色（KnobColors・Tips）。32進数の1桁に1か所で、桁の順は胴の knobs・toggles の順。0 は KnobColor・Tip と同じ。count = 選べる番号の数
 */
const spotAt = (name, count) => (p, pre, n) => { const v = Math.floor((p[`${pre}${name}s`] || 0) / 32 ** n) % 32; return (v < count && v) || p[pre + name] || 0; };
/** n か所目だけを pick に替えた番号。全部まとめて選んだ色は、場所ごとに持ち直す */
const spotsWith = (at) => (p, pre, count, n, pick) => Array.from({ length: count }, (_, i) => (i === n ? pick : at(p, pre, i)) * 32 ** i).reduce((sum, v) => sum + v, 0);
export const knobColorAt = spotAt('KnobColor', KNOB_COLORS.length);
export const knobColorsWith = spotsWith(knobColorAt);
export const tipAt = spotAt('Tip', 10);
export const tipsWith = spotsWith(tipAt);
/** n 本目のスイッチの先。null = 標準、{ none } = 付けない、{ hex, finish } = その色 */
export const tipOf = (p, pre, n) => { const tip = tipAt(p, pre, n); return tip === FaceParts.TIP_NONE ? { none: true } : TIP_COLORS[tip] || null; };

/* ----- ノブ ----- */
const SILVER_DISC = '#d6d6d4';
const GOLD_DISC = '#d3bd72'; // 金・飴色金を選んだときの金属トップ。数字も金色
const KNOBS = [null, { none: true }, { kind: 'strat', hex: '#f2f0e8' }, { kind: 'witch', hex: '#141212', disc: SILVER_DISC }, { kind: 'hat', hex: '#dba94a' }, { kind: 'hat', hex: '#15110e', disc: SILVER_DISC }, { kind: 'speed', hex: '#dba94a' },
  { clear: 'speed' }, { kind: 'fluted', hex: '#0c0c0e' }, { knurl: 'dome' }, { knurl: 'barrel' }, { knurl: 'abalone' }, { wood: true, hex: '#2b1a14' }, { chicken: true, hex: '#141212' }, { cut: true },
  { die: 1, hex: '#f4f1e6' }, { skull: true }, { letter: true, hex: RED },
  ...[2, 3, 4, 5, 6].map((die) => ({ die, hex: '#f4f1e6' })), { knurl: 'stackLow', over: 'stackTop' }, { knurl: 'saucer' }, { kind: 'notch', hex: '#dba94a' }, { kind: 'bell', hex: '#dba94a' }, { clear: 'bell', hex: '#b8641c' }, { clear: 'notch', hex: '#b8641c' }];
/** 色を塗れないノブ（透明） */
/**
 * Knobs = 場所ごとに替えたノブ。1か所を1桁にまとめた番号で、桁の順は胴の knobs の順。0 は Knob と同じ。
 * 14番までのノブだけなら15進数。15番からを含むときは、32進数にして KNOB_OLD を足す（前に保存した番号の意味を変えない）
 */
export const KNOB_SPOTS = 5; // 替えられる数
const KNOB_OLD = 15 ** KNOB_SPOTS;
const knobDigits = (value) => { const [v, base] = value < KNOB_OLD ? [value, 15] : [value - KNOB_OLD, 32]; return Array.from({ length: KNOB_SPOTS }, (_, n) => { const kind = Math.floor(v / base ** n) % base; return KNOBS[kind] ? kind : 0; }); };
export const knobAt = (p, pre, n) => (n < KNOB_SPOTS && knobDigits(p[`${pre}Knobs`] || 0)[n]) || p[`${pre}Knob`] || 0;
/** n か所目だけを kind に替えた Knobs。全部まとめて選んだノブは、場所ごとに持ち直す */
export const knobsWith = (p, pre, count, n, kind) => Array.from({ length: count }, (_, i) => i).reduce((v, i) => withKnobAt(v, i, i === n ? kind : knobAt(p, pre, i)), 0);
/** n か所目だけを kind に替えた番号 */
export const withKnobAt = (value, n, kind) => { const list = knobDigits(value).map((v, i) => (i === n ? kind : v)), wide = list.some((v) => v > 14); return list.reduce((sum, v, i) => sum + v * (wide ? 32 : 15) ** i, wide ? KNOB_OLD : 0); };
export const paintsKnob = (p, pre, c) => { const pick = KNOBS[p[`${pre}Knob`] || 0]; return !pick?.none && !pick?.cut; };
/** 金属のノブか。オイルスリックは、金属のノブだけで選べる */
export const metalKnob = (p, pre, c) => { const pick = KNOBS[p[`${pre}Knob`] || 0]; if (pick) return Boolean(pick.knurl); if (c?.knobKind) return c.knobKind.kind === 'rimmed'; return !c?.knobClear && Boolean(c?.knurl || c?.knobDome || !c?.knobColor); };
/** 標準のノブと同じ形の番号。標準にしかない形は undefined。c = curvesOf */
export const standardKnob = (c) => {
  const own = c.knobKind;
  if (own?.finish === 'ivory') return undefined; // 番号のある物は黒なので、別の物として並べる
  if (own) return own.kind === 'strat' ? 2 : own.kind === 'witch' ? 3 : own.kind === 'speed' ? 6 : own.kind === 'hat' ? (own.hex === '#dba94a' ? 4 : own.disc ? 5 : undefined) : own.kind === 'fluted' && !c.rickBridge ? 8 : undefined;
  if (c.knobClear) return 7;
  if (c.knobShape || c.knurl === 'drum' || c.knurl === 'round') return undefined;
  return c.knobDome || /^dome/.test(c.knurl || '') ? 9 : 10;
};
const bright = (hex) => { const { r, g, b } = new THREE.Color(hex).convertLinearToSRGB(); return 0.3 * r + 0.59 * g + 0.11 * b > 0.5; };
/**
 * 形か色を選んだノブを1つ描く。描いた（または「なし」で描かなかった）ら true。標準のままなら false を返し、呼んだ側が形ごとのノブを描く。
 * c = 胴の curves、n = 何個目か、z = 置く高さ、under = ノブの下の色
 */
export function chosenKnob(b, p, pre, c, { n, x, y, z, metal, detail, under, full = FULL }) {
  const [shape, tone] = [p[`${pre}Knob`] || 0, KNOB_COLORS[p[`${pre}KnobColor`] || 0]];
  const colour = tone?.hex === OIL && !metalKnob(p, pre, c) ? null : tone;
  if (!shape && !colour) return false;
  // 形が標準のまま色だけを選んだときは、その楽器のノブの形に塗る
  const pick = shape ? KNOBS[shape] : c?.knobClear ? { clear: 'speed' } : c?.knobKind || (c?.knurl ? { knurl: c.knurl } : { knurl: 'barrel' });
  if (pick.none) return true;
  const resin = colour && (colour.resin || colour.hex);
  const hex = resin || colour?.hex || pick.hex || c?.knobColor || '#141212'; // 色を選んだら、形の色より選んだ色を優先（標準の先頭の黒が元の色に戻る不具合）
  if (detail < 2) { // 小さい絵は、色の付いた円柱
    const tall = 15 * MM;
    b.add(new THREE.CylinderGeometry(9.5 * MM, 10.5 * MM, tall, 10).rotateX(PI / 2).translate(x, y, z + tall / 2), pick.knurl ? colour?.hex || metal : hex, { finish: pick.knurl ? 'metal' : 'plastic' });
    return true;
  }
  const at = { x, y, z, lefty: p.lefty };
  const dial = { ...at, turn: full }; // 数字のあるつまみ
  if (pick.clear) {
    const ink = colour?.ink || (bright(hex) && hex !== '#dba94a' ? '#33312f' : '#eeeade');
    const plain = !colour && !pick.hex; // 色を選んでいない透明スピードは、金具に合わせて黒か金
    clearKnob(b, { ...dial, shape: pick.clear, paint: plain ? forColor(metal, (m) => (m === METALS[1] ? 'gold' : 'black')) : lensPaint(pick.clear, hex, ink) });
    return true;
  }
  if (pick.cut) { cutKnob(b, { ...dial, under }); return true; }
  if (pick.knurl === 'saucer') { saucerKnob(b, { ...at, hex: colour?.hex || metal }); return true; }
  if (pick.knurl) {
    knurledKnob(b, { kind: pick.knurl, x, y, z, color: colour?.hex || metal, detail });
    if (pick.over) knurledKnob(b, { kind: pick.over, x, y, z: z + 10.8 * MM, color: colour?.hex || metal, detail });
    return true;
  }
  if (pick.chicken) { chickenKnob(b, { ...at, hex }); return true; }
  if (pick.die) { dieKnob(b, { ...at, face: pick.die, hex }); return true; }
  if (pick.skull) { skullKnob(b, { ...at, hex: colour?.hex || metal, detail }); return true; }
  if (pick.letter) { letterKnob(b, { ...at, hex }); return true; }
  if (pick.wood) { woodKnob(b, { ...at, hex }); return true; }
  if (pick.kind === 'rimmed') { rimmedKnob(b, { ...at, metal, hex }); return true; }
  // 印字のある樹脂。文字の色は、樹脂の明るさに合わせる
  const { kind, text, small, ...own } = pick;
  const words = Array.isArray(c?.knobKind?.text?.[n]) ? null : c?.knobKind?.text?.[n];
  const gold = own.disc && (colour === KNOB_COLORS[4] || colour === KNOB_COLORS.at(-1)); // 金・飴色金
  if (kind === 'fluted') flutedKnob(b, { ...at, turn: c?.knobKind?.aim ?? LINED, ...own, ...(gold && { disc: GOLD_DISC }), hex: resin || own.hex, ...(small?.[n] ? { k: small[n], disc: null } : {}), text: text?.[n] });
  else {
    const ink = forColor(hex, (h) => (bright(h) ? '#33312f' : '#eeeade'));
    printedKnob(b, kind, { ...dial, ...own, hex, ...((resin || shape) && { ink: hex === '#dba94a' ? '#eeeade' : ink, textInk: own.disc ? '#1c1b1f' : ink }), ...(gold && { disc: GOLD_DISC, ink: '#f4e08a' }), ...(colour?.ink && { ink: colour.ink }), text: words || (n ? 'TONE' : 'VOLUME') });
  }
  return true;
}
