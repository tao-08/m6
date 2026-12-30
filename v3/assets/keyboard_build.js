/*
 * =====================================================================
 *  assets/keyboard_build.js — キーボードの組み立て
 * =====================================================================
 *  kbShape: 0・3・4 = 61・76・88鍵（左にレバー、色の線が入った3枚の操作面）、1・5 = 61・88鍵（左に2つのホイール、線で囲んだ操作面）、2 = 肩掛け
 *  鍵の数が違っても操作面の大きさは同じ。鍵盤数ごとの違いは LEVER・WHEEL にまとめる
 *  実物の写真（真上・背面・側面）から起こした。名前とロゴは入れない。
 *  置き場所は真上の写真の画素で書き、px → mm は各関数の P が換算する（写真と見比べて直せるように）。
 *  組み立ては「弾く人から見て x が右、y が上、z が手前」の mm。最後に回して、弾く人が -z に立つ向きの m にする。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { builder, meshOf, PI } from './face_shapes.js';
import { COLORS, METAL, SUNBURST } from './guitar_paint.js';
import { blackKey, button, decal, disc, fader, frame, jack, knob, patch, profile, ring, roundRect, setCoarse, shell, slab, text, whiteKey } from './keyboard_shapes.js';

const FLOOR = -26; // 筐体の底。スタンドの受けの高さ
const INK = '#0c0c0e'; // 部品の黒
const PART = '#141417'; // ボタンの黒
const HOLE = '#08080a';
const light = (hex) => { const c = new THREE.Color(hex); return c.r * 0.3 + c.g * 0.6 + c.b * 0.1 > 0.4; };

/** 部品を足す道具一式。k = 実物からの縮尺 */
function maker(p, k) {
  const b = builder(null, 0, p.real ? (hex, finish) => finish || 'plastic' : null);
  const world = new THREE.Matrix4().makeRotationY(PI);
  const add = (geo, color, finish = 'plastic', at = new THREE.Matrix4(), tint = null) => b.add(geo, color, { finish, tint, scale: k / 1000, matrix: world.clone().multiply(at) });
  /** 傾いた面。top(z) = 高さ、angle = 奥が上がる角度。返す関数は面の上の [x, z] に部品を置く。up = 面からの高さ */
  const plane = (P, top, angle) => (geo, px, py, color, { up = 0.15, finish = 'plastic', turn = 0 } = {}) => {
    const [x, z] = P(px, py);
    const at = new THREE.Matrix4().makeRotationX(angle).setPosition(x, top(z), z).multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(0, up, 0));
    add(geo, color, finish, at);
  };
  return { b, add, plane, real: p.real };
}
/** 面に載せる部品のうち、どの機種でも使うもの。put = plane の関数、mm = 1画素の長さ */
function controls(put, mm, { ink, labels }) {
  return {
    label: (s, px, py, size = 2, color = ink) => { if (labels) put(text(s, size * 1.15, 0.17), px, py, color, { finish: 'glow' }); },
    line: (px, py, w, d, color = ink) => { if (labels) put(new THREE.PlaneGeometry(w * mm, d * mm).rotateX(-PI / 2), px, py, color, { finish: 'glow' }); },
    key: (px, py, w, d, color = PART, lit = false) => {
      if (labels) put(decal(roundRect(w * mm + 1.6, d * mm + 1.6, 1.4), 2), px, py, HOLE, { up: 0.1 });
      put(button(w * mm, d * mm, 2.2), px, py, color, { finish: lit ? 'glow' : 'plastic' });
    },
    /** つまみと向きの線。turn = 左右に回した角度 */
    dial: (px, py, r, h, { turn = 0.5, sides = 24, mark = '#f2f2ee' } = {}) => {
      put(knob(r, h, sides), px, py, INK, { turn });
      put(new THREE.BoxGeometry(r * 0.14, 0.3, r * 0.55).translate(0, 0, -r * 0.4), px, py, mark, { up: h + 0.1, turn, finish: 'glow' });
    },
    /** スライダー。from〜to の溝の at の位置につまみ */
    slide: (px, from, to, at, w, { cap = INK, slot = 3, size = [6, 9] } = {}) => {
      put(decal(roundRect(slot, (to - from) * mm, 0.8), 2), px, (from + to) / 2, HOLE);
      put(fader(w * mm, size[0], size[1]), px, at, cap);
      put(new THREE.BoxGeometry(w * mm * 0.92, 0.3, 0.8), px, at, cap === INK ? '#8d8d92' : '#7d7d80', { up: size[1] * 0.86 + 0.1, finish: 'glow' });
    },
  };
}
/** 鍵を並べる。x0〜x1 に white 本。first = 左端の音（ド 0 〜 シ 6）。back = 付け根の z、high(z) = 白鍵の上の面 */
function keys({ add }, { x0, x1, white, first = 0, back, front, black, high, dark = false, rise = 11 }) {
  const w = (x1 - x0) / white;
  const slope = Math.atan((high(back) - high(front)) / (front - back));
  const base = new THREE.Color(dark ? '#29292c' : '#f8f7f2');
  // 付け根は奥の壁の影になり、隣の鍵とのすき間は暗い
  const tint = (x) => (at) => base.clone().multiplyScalar((-at.z - back < 5 ? 0.45 : 1) * (Math.abs(at.x + x) > w / 2 - 0.6 ? 0.55 : 1));
  const at = (x) => new THREE.Matrix4().makeRotationX(slope).setPosition(x, high(back), back);
  for (let i = 0; i < white; i++) {
    const [plate, skirt] = whiteKey(w - 0.9, front - back);
    const x = x0 + (i + 0.5) * w;
    add(plate, '', 'ivory', at(x), tint(x));
    add(skirt, dark ? '#0f0f11' : '#74716c', 'plastic', at(x));
  }
  for (let i = 0; i < white - 1; i++) {
    const note = (first + i) % 7;
    if ([2, 6].includes(note)) continue; // 黒鍵は2つと3つの並び
    const lean = { 0: -1, 1: 1, 3: -1.6, 5: 1.6 }[note] || 0; // 並びの外側の黒鍵は外へ寄る
    add(blackKey(12.6, black - back, rise), dark ? '#0e0e10' : '#131315', 'ivory', at(x0 + (i + 1) * w + lean));
  }
}
/** 背面の面。客席から見た写真の画素で置く。P = [x, y]、z = 面の位置 */
const rearOf = ({ add }, P, z) => ({
  put: (geo, px, py, color, finish = 'plastic', out = 0.2) => { const [x, y] = P(px, py); add(geo, color, finish, new THREE.Matrix4().setPosition(x, y, z - out)); },
  jack(px, py, r = 6) { const [rim, hole] = jack(r); this.put(rim, px, py, METAL, 'metal'); this.put(hole, px, py, HOLE); },
  box(px, py, w, h, color, out = 0.6, finish = 'plastic') { this.put(new THREE.BoxGeometry(w, h, 1.2), px, py, color, finish, out - 0.4); },
});
/** 手前が開いた、鍵の入る切り欠きのある輪郭 */
const notched = (w, d, x0, x1, back, slant = 0) => [[-w / 2 + slant, -d / 2], [w / 2 - slant, -d / 2], [w / 2, d / 2], [x1, d / 2], [x1, back], [x0, back], [x0, d / 2], [-w / 2, d / 2]];
/** サンバーストは縁ほど濃くする。ほかの色は1色 */
function deckOf({ add }, color, top, w, d, x0, x1, back) {
  if (color !== COLORS[SUNBURST]) return;
  const [edge, mid, core] = ['#2b0b08', '#8c1c10', '#eaa61c'].map((c) => new THREE.Color(c));
  const tint = (at) => {
    const t = Math.min(1, Math.max(0, Math.min(w / 2 - Math.abs(at.x), d / 2 - Math.abs(at.z)) - 4) / 60);
    return t < 0.5 ? edge.clone().lerp(mid, t * 2) : mid.clone().lerp(core, t * 2 - 1);
  };
  for (const [a, b, f, g] of [[-w / 2 + 3, w / 2 - 3, -d / 2 + 3, back - 2], [-w / 2 + 3, x0 - 2, back - 2, d / 2 - 3], [x1 + 2, w / 2 - 3, back - 2, d / 2 - 3]]) {
    const sheet = new THREE.PlaneGeometry(b - a, g - f, Math.max(1, Math.round((b - a) / 12)), Math.round((g - f) / 12)).rotateX(-PI / 2).translate((a + b) / 2, 0, (f + g) / 2);
    const p = sheet.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, top(p.getZ(i)) + 0.08);
    sheet.computeVertexNormals();
    add(sheet, '', 'satin', new THREE.Matrix4(), tint);
  }
}
function feet({ add }, w, d) {
  for (const x of [-w, w]) for (const z of [-d, d]) add(new THREE.CylinderGeometry(9, 10, 7, 16), '#0f0f11', 'plastic', new THREE.Matrix4().setPosition(x, FLOOR - 3, z));
}

/* ----- 0: レバーと、色の線が入った3枚の操作面 ----- */
/*
 * 鍵盤数ごとの寸法（mm）。keys = 鍵の左右の端、back・front・black = 鍵の付け根・手前の端・黒鍵の端（どれも胴の手前の縁から奥へ）、
 * shift = 操作面を奥へずらす長さ、lever = レバーの [左右, 手前の縁からの奥行き]、lift = 61鍵より厚い分、stripe = 背面の線の [中心, 長さ, 上からの位置]
 */
const LEVER = {
  0: { W: 1008, D: 293, white: 36, first: 0, keys: [-370.8, 476.4], back: 146.7, front: 16.6, black: 63.8, shift: 0, lever: [-438, 70.6], lift: 0, stripe: [325, 325, 43] },
  3: { W: 1231, D: 300, white: 45, first: 2, keys: [-481, 587], back: 146.7, front: 14, black: 63.8, shift: 0, lever: [-550, 62], lift: 0, stripe: [375, 420, 43] },
  4: { W: 1415, D: 341, white: 52, first: 5, keys: [-580, 656], back: 176.7, front: 31, black: 82, shift: 42.6, lever: [-645, 93], lift: 27, stripe: [424, 493, 60] },
};
function leverKeys(m, color, panel, size) {
  const { W, D, lift } = size;
  const mm = 0.6139;
  const P = (px, py) => [(px - 844) * mm, D / 2 - size.shift - (483 - py) * mm];
  const deep = (from) => D / 2 - from; // 手前の縁からの奥行き → z
  const top = (z) => 37 + lift - z * 0.109; // 奥が高い
  const low = lift ? 0 : -9; // 殻の底
  const angle = Math.atan(0.109);
  const [x0, x1] = size.keys;
  const [back, front] = [deep(size.back), deep(size.front)];
  const base = color === COLORS[SUNBURST] ? '#2b0b08' : color;
  m.add(shell(notched(W, D, x0, x1, back), (x, z) => top(z), () => low), base, 'satin');
  deckOf(m, color, top, W, D, x0, x1, back);
  m.add(slab(roundRect(W - 18, D - 14, 4), low - FLOOR + 3, 1), '#19191b', 'plastic', new THREE.Matrix4().setPosition(0, FLOOR, 0)); // 底の黒い台
  m.add(new THREE.BoxGeometry(x1 - x0 + 2, lift + 2 - low, D / 2 - back - 0.6).translate(0, (lift + 2 + low) / 2, (D / 2 + back) / 2 - 0.4), base, 'satin', new THREE.Matrix4().setPosition((x0 + x1) / 2, 0, 0)); // 鍵の手前の一段低い縁
  feet(m, W * 0.45, D * 0.36);
  keys(m, { x0: x0 + 1, x1: x1 - 1, white: size.white, first: size.first, back, front, black: deep(size.black), high: (z) => 19.5 + lift - z * 0.016 });

  const put = m.plane(P, top, angle);
  const ink = light(panel) ? '#2b2b30' : '#d9dbdd';
  const { label, line, key, dial, slide } = controls(put, mm, { ink, labels: m.real });
  // 3枚の板。上に太い線、下に細い線
  for (const [a, c, stripe] of [[236, 606.5, '#c9cdd0'], [618.5, 1111, '#e2413f'], [1122.5, 1624, '#2ea9d6']]) {
    put(decal(roundRect((c - a) * mm, 193 * mm, 0.5)), (a + c) / 2, 122, panel, { up: 0.12, finish: 'panel' });
    put(slab(roundRect((c - a) * mm, 4.6 * mm, 0.4), 0.9, 0.2), (a + c) / 2, 28.5, stripe);
    put(decal(roundRect((c - a) * mm, 1.4 * mm, 0.2)), (a + c) / 2, 217.6, stripe, { up: 0.2 });
  }
  // レバー。くぼみの中の反った台から、棒が立つ
  const stick = m.plane(() => [size.lever[0], deep(size.lever[1])], top, angle);
  stick(decal(roundRect(99 * mm, 42 * mm, 3)), 0, 0, HOLE);
  stick(new THREE.CylinderGeometry(24, 24, 17, 20, 1, false, -0.95, 1.9).rotateX(-PI / 2).translate(0, -13.5, 0), 0, 0, '#1c1c1f');
  stick(slab(roundRect(9, 13, 3), 19, 1.6, 2), 0, 0, INK, { up: 6 });

  if (lift) { // 88鍵の左奥にある電池のふた
    const lid = m.plane((x, from) => [x, deep(from)], top, angle);
    lid(frame(134, 103, 2, 0.7), -518, 283, HOLE);
  }

  // 左の板
  label('MODE', 278, 63, 3.6);
  label('KEYBOARD', 535, 63, 3.6);
  ['CUTOFF', 'RESONANCE', 'ATTACK', 'RELEASE'].forEach((s, i) => {
    const x = 332.5 + i * 41.2;
    put(ring(11, 11.6, 0.9), x, 63, ink, { finish: 'glow' });
    dial(x, 63, 9.4, 15, { turn: 0.05 });
    label(s, x, 90.5, 1.5);
  });
  for (const y of [95, 105]) line(394, y, 160, 0.6);
  ['REVERB', 'CTRL', 'DELAY', 'REVERB'].forEach((s, i) => label(s, 332.5 + i * 41.2, 100, 1.5));
  label('MASTER VOLUME', 277.5, 136, 1.7);
  for (let i = 0; i < 27; i++) { // 目盛りの輪
    const a = -2.55 + i * 5.1 / 26;
    put(new THREE.BoxGeometry(0.85, 0.1, 3.4).translate(0, 0, -11.6), 277.5, 165, ink, { turn: -a, finish: 'glow' });
  }
  dial(277.5, 165, 9.2, 15, { turn: 0.05 });
  for (const [x, s] of [[264.5, 'IMPORT'], [290.5, 'CONTROL']]) { key(x, 108.7, 24.5, 8.5); label(s, x, 98, 1.5); }
  [0, 1, 2, 3].forEach((i) => {
    const x = 332.5 + i * 28.1;
    put(frame(13 * mm, 73 * mm, 1.6, 0.5), x, 155.5, ink, { finish: 'glow' });
    for (let j = 0; j < 7; j++) line(x + 14, 137 + j * 7, j % 3 ? 8 : 14, 0.8);
    slide(x, 121, 190, 141, 24, { slot: 5, size: [8, 10] });
    label(['MIC', 'PAD', 'LOWER', 'UPPER'][i], x, 197, 1.5);
  });
  label('LEVEL', 374, 206, 1.5);
  key(456.7, 147.5, 24.5, 8.5); label('SELECT', 456.7, 137.5, 1.7);
  key(457, 186, 24.5, 8.5); label('VOCODER', 457, 175, 1.7, '#3fa9e0');
  [['SPLIT', 'DUAL', 'LAYER'], ['ARPEGGIO', 'TOUCH', 'PATCH'], ['TRANSPOSE', 'DOWN', 'UP']].forEach((row, j) => row.forEach((s, i) => {
    const [x, y] = [509.5 + i * 26.6, [108.7, 147.5, 186][j]];
    key(x, y, 25, 9);
    put(new THREE.BoxGeometry(4.4, 0.3, 0.9), x, y, i === 1 && j === 1 ? '#ff4438' : '#4a4a50', { up: 2.4, finish: i === 1 && j === 1 ? 'glow' : 'plastic' });
    label(s, x, y - 10, 1.5, i === 1 && j === 1 ? '#3fa9e0' : ink);
  }));

  // 中央の板: 液晶とダイヤルを1枚の黒いガラスに収める
  put(disc(1.9), 842.3, 50, '#8d8f92'); label('BATTERY', 842.3, 42, 1.6);
  ['NUMERIC', 'FAVORITE', 'BANK'].forEach((s, i) => { key(663.5, 69.8 + i * 38.9, 24, 8.5); label(s, 663.5, 60 + i * 38.9, 1.7); });
  const glass = new THREE.Shape();
  const [gx, gy] = [(934 - 835.1) * mm, 44.6 * mm];
  glass.moveTo(-(835.1 - 691.8) * mm, -gy).lineTo(gx, -gy).absarc(gx, 0, gy, -PI / 2, PI / 2).lineTo(-(835.1 - 691.8) * mm, gy);
  put(decal(glass, 20), 835.1, 106.9, '#050507', { up: 0.25, finish: 'ivory' });
  put(decal(roundRect(151 * mm, 47 * mm, 0.4)), 786.5, 108.8, '#2b3f97', { up: 0.4, finish: 'glow' });
  const lcd = (geo, x, y, c = '#eef2ff') => put(geo, x, y, c, { up: c === '#eef2ff' ? 0.55 : 0.7, finish: 'glow' });
  lcd(decal(roundRect(149 * mm, 0.4, 0.05), 1), 786.5, 93);
  lcd(decal(roundRect(149 * mm, 0.4, 0.05), 1), 786.5, 125);
  lcd(decal(roundRect(33 * mm, 13 * mm, 0.2), 1), 728, 108.5);
  if (m.real) {
    lcd(text('PATCH', 1.7), 722, 89); lcd(text('120', 1.7), 854, 89); lcd(text('P01', 4.6, 0.17), 728, 108.5, '#2b3f97');
    lcd(text('GRAND PIANO', 5, 0.14), 798, 108.5); lcd(text('CUTOFF  RESONANCE  ATTACK  RELEASE', 1.5), 786.5, 129);
  }
  put(ring(23.6, 24.3), 931.9, 107, '#3a3a3e', { up: 0.4 });
  put(new THREE.LatheGeometry([[22.4, 0], [22.4, 5.4], [21.9, 6.5], [20.8, 7], [0, 7]].map(([x, y]) => new THREE.Vector2(x, y)), 48), 931.9, 107, '#1a1a1c', { up: 0.3 });
  put(disc(7.2), 916.5, 114, '#0b0b0d', { up: 7.4, finish: 'ivory' }); // 指を入れるくぼみ
  put(ring(7, 7.6), 916.5, 114, '#3f3f44', { up: 7.42 });
  key(1025, 69.8, 25, 8.5); label('MENU', 1025, 60, 1.7);
  put(frame(29 * mm, 13 * mm, 1.6, 0.8), 1078, 69.8, '#e2413f', { up: 0.3, finish: 'glow' });
  key(1078, 69.8, 24, 8.5); label('WRITE', 1078, 60, 1.7);
  [['-', 'UP', '+'], ['<', 'DOWN', '>'], ['SHIFT', 'EXIT', 'ENTER']].forEach((row, j) => row.forEach((s, i) => { key(1025 + i * 26.6, 108.6 + j * 38.8, 25, 9); label(s, 1025 + i * 26.6, 98.6 + j * 38.8, 1.7); }));
  ['DRUMS', 'PIANO', 'ORGAN', 'GUITAR', 'STRINGS', 'WORLD', 'BRASS', 'VOCAL', 'SYNTH', 'SAMPLE'].forEach((s, i) => {
    const x = 664.4 + i * 32.7;
    key(x, 186.4, 31, 9);
    put(new THREE.BoxGeometry(5, 0.3, 0.9), x, 186.4, i === 1 ? '#ff4438' : '#4a4a50', { up: 2.4, finish: i === 1 ? 'glow' : 'plastic' });
    label(s, x, 176, 1.6);
    label(String(i), x, 197, 1.7);
  });

  // 右の板: 光るパッド
  label('PHRASE PAD', 1267, 63.5, 3.2, '#3fb4e4');
  for (const x of [1183, 1351]) line(x, 63.5, 85, 0.8, '#2ea9d6');
  for (let i = 0; i < 4; i++) {
    const x = 1155 + i * 39.5;
    const navy = i === 1 || i === 2;
    for (const [y, h, c, s] of [[102.5, 20, navy ? '#141a3f' : '#dfe6ea', ['TAP', 'MUTE', 'ERASE', 'LOOP'][i]], [136.6, 31, '#c9f3fb', String(5 + i)], [175.6, 31, '#c9f3fb', String(1 + i)]]) {
      put(frame(33.5 * mm, (h + 2.5) * mm, 1.8, 1.1), x, y, h > 25 ? '#1f94bd' : '#0c0c0e', { up: 0.3, finish: h > 25 ? 'glow' : 'plastic' });
      put(button(30.5 * mm, h * mm, 2.4, 1.4), x, y, c, { finish: 'glow' });
      if (m.real) put(text(s, h > 25 ? 3.4 : 2.2, 0.17), h > 25 ? x - 8 : x, h > 25 ? y - 7 : y, h > 25 ? '#1c6f9c' : navy ? '#ffffff' : '#27304f', { up: 2.68, finish: 'glow' });
    }
  }
  [['RHYTHM', 'SEQ', 'AUDIO'], ['LENGTH', 'TEMPO', 'MIXER'], ['<', '>', 'REC']].forEach((row, j) => row.forEach((s, i) => { key(1329.6 + i * 26.3, 109 + j * 38.8, 25, 9); label(s, 1329.6 + i * 26.3, 99 + j * 38.8, 1.6); }));

  // 背面: 2本の線、端子の並ぶ板、USB のくぼみ、電源
  const r = rearOf(m, (px, py) => [(850 - px) * 0.593, top(-D / 2) - (py - 778) * 0.593], -D / 2);
  const line2 = rearOf(m, (x, y) => [x, top(-D / 2) - y], -D / 2);
  for (const y of [0, 3.3]) line2.put(new THREE.BoxGeometry(size.stripe[1], 1.7, 0.4), size.stripe[0], size.stripe[2] + y, '#2ea9d6');
  r.box(1091, 834, 594, 37, '#1c1c1e');
  for (const x of [712, 743, 952, 1006, 1037, 1067, 1097]) r.jack(x, 832, 5.4);
  for (const x of [832, 880]) { r.put(new THREE.CircleGeometry(9, 24).rotateY(PI), x, 835, '#0b0b0d', 'plastic', 1.4); r.put(new THREE.TorusGeometry(8.6, 0.8, 6, 24), x, 835, '#3a3a3e', 'plastic', 1.4); }
  r.put(new THREE.CylinderGeometry(3.4, 3.8, 7, 14).rotateX(PI / 2), 922, 831, INK, 'plastic', 3);
  r.box(1317, 833, 57, 31, '#070708', 1.2);
  for (const x of [1297, 1331]) r.box(x, 838, 12, 9, '#b9bcc2', 1.8, 'metal');
  r.box(1437, 828, 24, 12, '#0c0c0e', 1.4); r.box(1482, 830, 10, 10, '#070708', 1.2); r.box(1523, 832, 8, 15, INK, 3);
  for (const x of [688, 979, 1128, 1256, 1378, 1547]) r.put(new THREE.CylinderGeometry(2, 2, 1.4, 10).rotateX(PI / 2), x, 829, METAL, 'metal', 1.4);
  return { w: W, d: D };
}

/* ----- 1: 2つのホイールと、線で囲んだ1枚の操作面 ----- */
/* 書き方は LEVER と同じ。wheels = ホイールの [左の x, 右の x, 奥行き]、high = 鍵の高さ、rear = 背面の端子の写真の画素（mm = 1画素、mid = 中央） */
const WHEEL = {
  1: { W: 917, D: 287, white: 36, first: 0, keys: [-427, 424], back: 152.6, front: 6, black: 55, shift: 0, wheels: [-418.7, -380.7, 236.6], lift: 0, high: 20, under: [-7, 0.065],
    rear: { mm: 0.5856, mid: 831.5, y: 0, jacks: [517, 547, 585, 620, 681, 712, 1467], knob: 652, toggle: 880, midi: [938, 985], usb: [1046, 1089], dc: 181, grilles: [262, 1207], slots: [] } },
  5: { W: 1306, D: 339, white: 52, first: 5, keys: [-612, 612], back: 168.5, front: 14.6, black: 66, shift: 33, wheels: [-575, -538, 296], lift: 39, high: 57.7, under: [-3, 0.0885],
    rear: { mm: 0.8426, mid: 825, y: 12, jacks: [511, 535, 557, 580, 625, 648], knob: 603, toggle: 1026, midi: [1066, 1096], usb: [1137, 1166], dc: 183, grilles: [], slots: [530, 1165] } },
};
function wheelKeys(m, color, panel, size) {
  const { W, D, lift } = size;
  const mm = 0.5856;
  const P = (px, py) => [(px - 821) * mm, D / 2 - size.shift - (1094.5 - py) * mm];
  const deep = (from) => D / 2 - from;
  const top = (z) => 35 + lift - z * 0.146;
  const angle = Math.atan(0.146);
  const [x0, x1] = size.keys;
  const [back, front] = [deep(size.back), deep(size.front)];
  const base = color === COLORS[SUNBURST] ? '#2b0b08' : color;
  const under = (z) => size.under[0] - z * size.under[1]; // 殻の底も奥が高い
  m.add(shell(notched(W, D, x0, x1, back, 5), (x, z) => top(z), (x, z) => under(z), 3.6), base, 'satin');
  deckOf(m, color, top, W - 10, D, x0, x1, back);
  m.add(profile([[-D / 2 + 9, FLOOR], [D / 2 - 26, FLOOR], [D / 2 - 8, under(D / 2) + 3], [-D / 2 + 3, under(-D / 2) + 3]], W - 60, 2), '#19191b'); // 底の台。横へ細くなる
  m.add(profile([[back, under(back)], [D / 2 - 0.8, under(D / 2)], [D / 2 - 0.8, lift - 1], [back, lift + 3]], x1 - x0 + 2, 0.8), base, 'satin', new THREE.Matrix4().setPosition((x0 + x1) / 2, 0, 0));
  feet(m, W * 0.42, D * 0.36);
  keys(m, { x0: x0 + 1, x1: x1 - 1, white: size.white, first: size.first, back, front, black: deep(size.black), high: (z) => size.high - z * 0.04 });

  const put = m.plane(P, top, angle);
  const pale = light(panel);
  const ink = pale ? '#2b2b30' : '#d9dbdd';
  const { label, line, key, dial, slide } = controls(put, mm, { ink, labels: m.real });
  // 音を変えるホイール2つ。右に白い線
  for (const wheel of size.wheels.slice(0, 2)) {
    const spin = m.plane((x) => [wheel + x, deep(size.wheels[2])], top, angle);
    spin(decal(roundRect(25 * mm, 107 * mm, 1.5)), 0, 0, HOLE);
    spin(new THREE.CylinderGeometry(34, 34, 10.5, 40).rotateZ(PI / 2).translate(0, -22, 0), -0.6, 0, INK, { finish: 'ivory' });
    spin(new THREE.BoxGeometry(10.6, 1.4, 5).translate(0, 11.4, 0), -0.6, 0, '#050506'); // 指をかける溝
    spin(new THREE.BoxGeometry(1.2, 1.2, 1.2).translate(4.7, 12, 0), -0.6, 0, '#d9dbdd', { finish: 'glow' });
    spin(new THREE.PlaneGeometry(1.2, 61).rotateX(-PI / 2), 9, 0, '#d9dbdd', { finish: 'glow' });
  }
  // 操作面と枠の線
  put(decal(roundRect(1183 * mm, 151 * mm, 11), 10), 816.5, 713.5, panel, { up: 0.12, finish: 'panel' });
  put(frame(1190 * mm, 158 * mm, 12.5, 1.3), 816.5, 713.5, light(color) ? '#2b2b30' : '#d9dbdd', { up: 0.2, finish: 'glow' });
  put(frame(394 * mm, 111 * mm, 4, 0.5), 750.5, 701, ink, { finish: 'glow' });

  // 左: 音量、設定、オルガンの9本
  slide(268, 655, 718, 706, 26, { size: [9, 11] });
  label('VOLUME', 268, 729, 1.5);
  key(268, 745, 22, 9); key(268, 769, 22, 9);
  line(300, 677, 1, 62);
  for (const [x, y, c, s] of [[316, 669, PART, '-'], [338, 669, PART, '+'], [316, 692, '#f4f6f8', '-'], [338, 692, '#a9b4c6', '+'], [378, 692, '#a9b4c6'], [408, 692, PART], [442, 692, '#a9b4c6'], [473, 692, PART], [501, 692, PART], [530, 692, PART]]) {
    key(x, y, 16, 9, c, c !== PART);
    if (s && m.real) put(text(s, 2), x, y, c === PART ? '#d9dbdd' : '#1c1c20', { up: 2.45, finish: 'glow' });
  }
  label('TRANSPOSE', 327, 659, 1.5); label('OCTAVE', 327, 681, 1.5); label('VIBRATO', 393, 659, 1.7); label('PERCUSSION', 487, 659, 1.7); label('ORGAN FOOTAGE', 424, 714, 1.7);
  line(487, 664, 98, 0.8); line(393, 664, 50, 0.8); line(424, 718.5, 212, 0.8);
  for (let i = 0; i < 9; i++) {
    const x = 320 + i * 25.6;
    for (let j = 0; j < 8; j++) line(x + 12.8, 724 + j * 4.6, 15, 0.7, pale ? '#8d8d92' : '#6d7074');
    slide(x, 722, 770, [764, 764, 760, 760, 764, 760, 764, 764, 760][i], 20, { cap: [2, 3, 5, 8].includes(i) ? '#dfe1e2' : INK, size: [8.5, 10] });
    label(['16', '5', '8', '4', '2', '2', '1', '1', '1'][i], x, 779, 1.6);
  }
  // 中: 3つの音の強さと入/切、液晶、音色の種類
  [['#f1f0b4', '#f1f3df'], ['#7fc0f2', '#a9b8d0'], ['#45d58d', '#a9b4c6']].forEach(([a, b2], i) => {
    const x = 576.5 + i * 34.7;
    slide(x, 655, 702, 662, 20, { size: [8, 10] });
    for (const y of [667, 678, 689]) line(x + 13, y, 6, 0.8);
    key(x, 726, 28, 9.5, a, true);
    key(x, 745, 28, 9.5, b2, true);
    if (m.real) put(text('ABC'[i], 2.2), x, 745, '#1c1c20', { up: 2.45, finish: 'glow' });
  });
  put(decal(roundRect(104 * mm, 58 * mm, 1)), 723, 679, '#050507', { up: 0.2, finish: 'ivory' });
  put(decal(roundRect(94 * mm, 49 * mm, 0.4)), 723, 679, '#28256b', { up: 0.35, finish: 'glow' });
  put(decal(roundRect(92 * mm, 10 * mm, 0.2), 1), 723, 678, '#eef2ff', { up: 0.45, finish: 'glow' });
  if (m.real) ['1-1 WARM PIANO', 'A PIANO', 'B ORGAN', 'C STRINGS'].forEach((s, i) => put(text(s, 2.7), 723 - (13 - s.length) * 2.6, 662 + [0, 16, 26, 35.5][i], i === 1 ? '#28256b' : '#eef2ff', { up: 0.55, finish: 'glow' }));
  key(687, 726, 14, 9); key(687, 745, 14, 9); label('SPLIT', 687, 717, 1.5); label('CATEGORY', 800, 716, 1.7);
  ['PIANO', 'EP', 'ORGAN', 'WIND', 'BASS', 'STRINGS', 'PAD', 'LEAD', 'PERC', 'OTHERS'].forEach((s, i) => {
    const [x, y] = [731 + (i % 5) * 34.5, i < 5 ? 726 : 745];
    const on = i === 1;
    key(x, y, 29, 9.5, on ? '#eceaa9' : PART, on);
    put(frame(25 * mm, 6.4 * mm, 0.6, 0.25), x, y, on ? '#55553a' : '#8d9094', { up: 2.42, finish: 'glow' });
    if (m.real) put(text(s, 1.9), x, y, on ? '#33331f' : '#d9dbdd', { up: 2.45, finish: 'glow' });
  });
  for (const [x, s] of [[804, 'SETTINGS'], [834, 'MENU'], [868, 'VALUE']]) { label(s, x, 658.5, 1.5); for (const y of [668, 687]) key(x, y, x > 850 ? 28 : 17, 9); }
  dial(917, 675, 8.8, 15, { sides: 18, turn: 0 });
  for (const y of [726, 745]) for (const x of [904, 928]) key(x, y, 18, 9);
  for (const [x, w] of [[569, 15], [594, 15], [621, 13], [645, 13]]) key(x, 768, w, 8.5);
  for (let i = 0; i < 8; i++) { key(683 + i * 33.9, 768, 28, 8.5, i === 2 ? '#ffffff' : '#a9b4c6', true); if (m.real) put(text(String(i + 1), 2), 683 + i * 33.9, 768, '#1c1c20', { up: 2.45, finish: 'glow' }); }
  label('LIVE SET', 800, 780, 1.6);
  // 右: 効果ごとに線で区切ったつまみと、入/切のボタン
  for (const x of [1008, 1066, 1126, 1241, 1299]) line(x, 713, 1, 136);
  const marks = (x, y) => { for (let i = 0; i < 11; i++) put(new THREE.BoxGeometry(0.4, 0.1, 1.5).translate(0, 0, -11.4), x, y, ink, { turn: 2.4 - i * 0.48, finish: 'glow' }); };
  for (const [x, y, circled, turn, s] of [[980, 676, 1, 2.6, 'CUTOFF'], [980, 722, 1, 2.6, 'RESONANCE'], [1037, 676, 1, 2.6, 'ATTACK'], [1037, 722, 1, 2.6, 'RELEASE'], [1097, 676, 0, 2.6, 'DEPTH'], [1153, 676, 0, 1.9, 'DEPTH'], [1211, 676, 0, 2.6, 'RATE'],
    [1211, 722, 0, 3.1, 'TYPE'], [1270, 676, 0, 2.6, 'DEPTH'], [1270, 722, 0, 2.6, 'TIME'], [1355, 676, 0, 2.6, 'REVERB']]) {
    if (circled) put(ring(10.9, 11.6, 0.9), x, y, ink, { finish: 'glow' }); else marks(x, y);
    dial(x, y, 8.6, 15, { sides: 9, turn });
    label(s, x, y + 22, 1.5);
  }
  for (const y of [712, 732]) key(1111, y, 14, 9);
  for (let i = 0; i < 5; i++) { label(['DRIVE', 'DIST', 'ROT A', 'ROT B', 'COMP'][i], 1086, 709 + i * 7.4, 1.4); label(['CHORUS', 'FLANGE', 'PHASER', 'TREM', 'DIST'][i], 1146, 709 + i * 7.4, 1.4); label(['WAH', 'DELAY', 'REVERB', 'COMP', 'OTHER'][i], 1177, 709 + i * 7.4, 1.4); }
  for (const [x, s] of [[980, 'FILTER'], [1037, 'EG'], [1097, 'DRIVE'], [1155, 'EFFECT 1'], [1213, 'EFFECT 2'], [1257, 'DELAY']]) { label(s, x, 755, 1.6); key(x, 767, 18, 9, x === 1257 ? '#ffffff' : '#e3ee7c', true); label('ON/OFF', x, 778, 1.3); }
  key(1184, 767, 12, 9); key(1287, 767, 14, 9);
  key(1316, 668, 16, 9); key(1316, 686, 16, 9, '#ffffff', true);
  label('EQUALIZER', 1344, 706, 1.7); line(1344, 710.5, 74, 0.8);
  [1318, 1344, 1371].forEach((x, i) => { slide(x, 716, 765, 738, 18, { size: [7.5, 10] }); label(['LOW', 'MID', 'HIGH'][i], x, 777, 1.6); });

  // 背面: 殻を囲む線、下の台に端子と格子
  const r = rearOf(m, (x, y) => [x, y], -D / 2);
  const [tall, floor] = [top(-D / 2), under(-D / 2)];
  r.put(frame(W - 24, tall - floor - 9, 6, 0.9).rotateX(PI / 2).rotateY(PI), 0, (tall + floor) / 2, light(color) ? '#2b2b30' : '#d9dbdd', 'glow', 0.3);
  const { rear } = size;
  const low = rearOf(m, (px, up = 0) => [(rear.mid - px) * rear.mm, FLOOR + 12 + rear.y / 2 + up], -D / 2 + 6);
  for (const x of rear.slots) r.box((rear.mid - x) * rear.mm, tall - 21, 11, 36, '#0b0b0d', 0.8); // 譜面立てを差す溝
  for (const from of rear.grilles) for (let i = 0; i < 18; i++) low.box(from + i * 11.6, 3, 3, 17, '#050506', 1.6);
  for (const x of rear.jacks) low.jack(x, 0, 5);
  low.put(new THREE.CylinderGeometry(3, 3.4, 5, 14).rotateX(PI / 2), rear.knob, 0, INK, 'plastic', 2);
  low.box(rear.toggle, 1, 11, 6, '#8d8d92', 1.6);
  for (const x of rear.midi) { low.put(new THREE.CircleGeometry(7.6, 22).rotateY(PI), x, 0, '#0b0b0d', 'plastic', 1.6); low.put(new THREE.TorusGeometry(7.6, 0.7, 6, 22), x, 0, '#4a4a50', 'plastic', 1.6); }
  low.box(rear.usb[0], 2, 14, 7, '#b9bcc2', 1.8, 'metal'); low.box(rear.usb[1], 2, 9, 9, '#b9bcc2', 1.8, 'metal'); low.box(rear.dc, 1, 10, 10, '#050506', 1.6);
  return { w: W, d: D };
}

/* ----- 2: 肩掛け。写真は客席の側から見たもの ----- */
function shoulder(m, color, panel) {
  const mm = 0.745;
  const P = (px, py) => [(720 - px) * mm, (150 - py) * mm];
  const at = (list) => list.map(([x, y]) => P(x, y));
  const HIGH = 30;
  const base = color === COLORS[SUNBURST] ? '#6d2412' : color;
  const [x0] = P(1065, 0);
  const [x1] = P(150, 0);
  const [, back] = P(0, 205);
  const [, near] = P(0, 10);
  // ネックの下の縁。腕を通すところは深くえぐる
  const arm = [[1679, 11], [1630, 69], [1516, 95], [1503, 88], [1488, 82], [1462, 77], [1444, 77], [1198, 107], [1178, 120], [1161, 142], [1152, 165], [1161, 196], [1182, 240], [1215, 303], [1242, 343], [1273, 387]];
  const inner = [[1171, 329], [1000, 320], [800, 308], [560, 293], [350, 273], [130, 251], [108, 205], [91, 150], [76, 85], [65, 29]];
  const outer = [[1270, 393], [1060, 388], [800, 371], [560, 348], [350, 328], [91, 306], [62, 220], [36, 145], [12, 75], [0, 36]];
  const thin = (x) => (x < P(1140, 0)[0] ? 1 : 0);
  // 上の板。鍵の所は手前へ開いている。ネックは薄い
  m.add(shell(at([[130, 10], [150, 10], [150, 205], [1065, 205], [1065, 10], ...arm.slice(0, -1), [1262, 387], ...inner]), () => HIGH, (x) => (thin(x) ? 0 : -2), 2.6), base, 'satin');
  // 下の胴。飾り板の下まで広がり、底へ向けてすぼまる
  const body = [[130, 14], [1130, 14], [1150, 60], [1152, 165], [1182, 240], [1215, 303], ...outer];
  m.add(slab(at(body), 24, 2, 2), base, 'satin', new THREE.Matrix4().setPosition(0, -14, 0));
  m.add(slab(at([[135, 22], [1115, 22], [1125, 200], [1140, 340], [560, 330], [115, 285], [70, 130], [90, 50]]), 20, 3, 2), base, 'satin', new THREE.Matrix4().setPosition(0, -31, 0));
  // 縁の飾り板。内から外へ下がる斜めの面と、外の縁
  const strip = [];
  const quad = (a, b2, c, d) => strip.push(...a, ...b2, ...c, ...a, ...c, ...d);
  const pt = ([px, py], y) => { const [x, z] = P(px, py); return [x, y, z]; };
  const rim = [HIGH + 0.7, HIGH - 9, HIGH - 21]; // 内、外の上、外の下
  const mid = inner.map((a, i) => [0.35, 0.65].map((t, j) => [a[0] + (outer[i][0] - a[0]) * t, a[1] + (outer[i][1] - a[1]) * t, HIGH + 0.7 - [1.8, 4.6][j]]));
  for (let i = 0; i < inner.length - 1; i++) {
    const rows = [i, i + 1].map((j) => [pt(inner[j], HIGH - 2), pt(inner[j], rim[0]), ...mid[j].map(([x, y, h]) => pt([x, y], h)), pt(outer[j], rim[1]), pt(outer[j], rim[2])]);
    for (let j = 0; j < 5; j++) quad(rows[0][j], rows[0][j + 1], rows[1][j + 1], rows[1][j]);
  }
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute(strip, 3));
  blade.computeVertexNormals();
  m.add(blade, panel, 'body');
  const flat = m.plane(P, () => HIGH, 0);
  // 真上の写真は弾く人から見て逆さなので、P が左右と前後を反転している
  const { key, label } = controls(flat, mm, { ink: light(color) ? '#2b2b30' : '#d9dbdd', labels: m.real });
  for (const [x, y] of [[56, 42], [16, 47], [116, 245], [92, 279], [139, 263], [114, 296], [481, 298], [375, 323], [658, 348], [824, 324], [942, 366], [1169, 341], [1224, 378]]) { // 飾り板のネジ
    let best = 1; let t = 0.5;
    for (let i = 0; i < inner.length - 1; i++) for (const s of [0, 0.25, 0.5, 0.75, 1]) { // いちばん近い斜面の高さに置く
      const mix = (l) => [0, 1].map((k) => l[i][k] + (l[i + 1][k] - l[i][k]) * s);
      const [a, b2] = [mix(inner), mix(outer)];
      const long = Math.hypot(b2[0] - a[0], b2[1] - a[1]);
      const u = ((x - a[0]) * (b2[0] - a[0]) + (y - a[1]) * (b2[1] - a[1])) / long / long;
      const off = Math.abs((x - a[0]) * (b2[1] - a[1]) - (y - a[1]) * (b2[0] - a[0])) / long;
      if (u > 0 && u < 1 && (best === 1 || off < best)) { best = off; t = u; }
    }
    const up = 0.9 - (t < 0.35 ? t / 0.35 * 1.8 : t < 0.65 ? 1.8 + (t - 0.35) / 0.3 * 2.8 : 4.6 + (t - 0.65) / 0.35 * 4.4);
    flat(new THREE.CylinderGeometry(3.4, 3.4, 1.6, 14), x, y, '#0b0b0c', { up });
    flat(ring(1.2, 2.2), x, y, '#3a3a3e', { up: up + 0.9 });
  }
  const dark = !light(color);
  keys(m, { x0: x0 + 1, x1: x1 - 1, white: 29, back, front: P(0, 19)[1], black: P(0, 82)[1], high: (z) => 23 - (z - back) * 0.012, dark, rise: 10 });
  m.add(new THREE.BoxGeometry(x1 - x0 + 4, 9, near - back - 1).translate((x0 + x1) / 2, 1.5, (near + back) / 2 - 1.5), base, 'satin'); // 鍵の下の縁

  // 音色のボタンと液晶
  for (let i = 0; i < 10; i++) { const x = 759.5 - i * 29.7; key(x, 246, 14, 14, i === 0 ? '#ff3b30' : '#3a3a3f', i === 0); label(String(i), x, 232, 2.4); }
  ['LEAD', 'LEAD', 'BASS', 'PAD', 'POLY', 'BRASS', 'KEYS', 'OTHER', 'FX', 'VOICE'].forEach((s, i) => label(s, 759.5 - i * 29.7, 262, 1.7));
  const round = (x, y, s) => { flat(ring(5, 6), x, y, HOLE); flat(new THREE.CylinderGeometry(4.6, 5, 2.2, 18), x, y, PART, { up: 1.1 }); if (s) label(s, x, y + (y > 260 ? 13 : -13), 1.8); };
  for (const [x, a, b2] of [[923, '-', '<'], [893, '+', '>'], [863, 'SHIFT', 'EXIT'], [834, 'MENU', 'ENTER'], [793, 'BANK', 'ON']]) { round(x, 247, a); round(x, 280, b2); }
  for (const [x, s] of [[459, 'LIST'], [432, 'PLAY'], [398, 'ARP'], [371, 'LOCK']]) round(x, 246, s);
  flat(slab(roundRect(102 * mm, 40 * mm, 1.5), 1.2, 0.4), 996.5, 263, '#2c2c30');
  flat(decal(roundRect(87 * mm, 27 * mm, 0.5)), 996.5, 264, '#0a0506', { up: 1.45, finish: 'ivory' });
  if (m.real) { flat(text('001', 3.2, 0.18), 1024, 268, '#ff4a3c', { up: 1.6, finish: 'glow' }); flat(text('SYNC LEAD 1', 3.2), 998, 259, '#ff4a3c', { up: 1.6, finish: 'glow' }); }
  // 三角の番号表示
  m.add(patch(at([[1123, 216], [1176, 324], [1052, 322]])), '#0c0c0e', 'plastic', new THREE.Matrix4().setPosition(0, HIGH + 0.1, 0));
  m.add(slab(at([[1129, 243], [1171, 319], [1078, 321]]), 1.4, 0.4), '#3d3d42', 'plastic', new THREE.Matrix4().setPosition(0, HIGH + 0.1, 0));
  flat(text('001', 13, 0.1), 1126, 298, '#ff4a3c', { up: 1.65, finish: 'glow', turn: 0.9 });
  // ネック: オクターブ、指で倒す棒、音色の送り
  for (const [a, b2, y0, y1, s] of [[1145, 1172, 80, 78, 'OCTAVE'], [1446, 1472, 55, 53, 'PROGRAM']]) {
    flat(decal(roundRect(54 * mm, 17 * mm, 2)), (a + b2) / 2, (y0 + y1) / 2, HOLE);
    key(a, y0, 15, 10, '#2f2f34'); key(b2, y1, 15, 10, '#2f2f34'); label('+', a, y0 - 15, 2.2); label('-', b2, y1 - 15, 2.2); label(s, (a + b2) / 2, y0 - 16, 1.8);
  }
  const lean = Math.atan(14 / 135);
  flat(slab(roundRect(138 * mm, 52 * mm, 3), 2, 0.8), 1292, 69, '#101012', { turn: lean });
  flat(new THREE.CapsuleGeometry(6.5, 126 * mm - 13, 4, 12).rotateZ(PI / 2), 1294, 84, '#2c2c30', { up: 3, turn: lean });
  // 手前の縁に突き出すつまみ2つ、ストラップのピン、ケーブルの口
  for (const x of [1492, 1538]) { const [kx] = P(x, 0); m.add(new THREE.CylinderGeometry(6.6, 7, 10, 20).rotateX(PI / 2), INK, 'plastic', new THREE.Matrix4().setPosition(kx, 16, near + 4)); }
  const [px, pz] = P(40, 171);
  m.add(new THREE.CylinderGeometry(6, 8, 26, 16).rotateZ(-PI / 2), INK, 'plastic', new THREE.Matrix4().setPosition(px + 8, -2, pz));
  m.add(new THREE.CylinderGeometry(3, 3, 12, 14).rotateZ(PI / 2), METAL, 'metal', new THREE.Matrix4().setPosition(px + 25, -2, pz));
  for (const e of [22, 31]) m.add(new THREE.CylinderGeometry(6, 6, 2, 18).rotateZ(PI / 2), METAL, 'metal', new THREE.Matrix4().setPosition(px + e, -2, pz));
  return { w: 683, d: 288 };
}

/** 黒は、樹脂の艶消しが照明で灰色に浮くので、実物の写真に合わせて暗くする */
const plastic = (i, black) => (i === 0 ? black : COLORS[i]);
/** キーボードを組み立てる。手前（弾く人の側）が -z */
export function createKeyboard(p) {
  const keytar = p.kbShape === 2;
  const size = LEVER[p.kbShape] || WHEEL[p.kbShape];
  // 肩掛けは持つ人の体に合わせて少し小さくする。コレクションの広い鍵盤も、並んで弾く隣の人に当たらない幅まで縮める
  const k = keytar ? 0.84 : p.real ? 1 : Math.min(1, 1100 / size.W);
  const m = maker(p, k);
  setCoarse(!p.real);
  const build = keytar ? shoulder : LEVER[p.kbShape] ? leverKeys : wheelKeys;
  const { w, d } = build(m, plastic(p.kbColor, '#18181a'), plastic(p.kbPanel, '#202023'), size);
  const mesh = meshOf(m.b);
  mesh.userData = { keytar, depth: d * k / 1000, width: w * k / 1000 };
  return mesh;
}
