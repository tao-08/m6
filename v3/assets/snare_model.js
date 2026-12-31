/*
 * =====================================================================
 *  assets/snare_model.js — スネアドラムの実物の3D（胴・ヘッド・フープ・ラグ・ストレイナー・響き線）
 * =====================================================================
 *  createSnare(kind, look) の kind は 'carbonply'（Pearl CMN1455S/B）か 'lm402'（Ludwig LM402）。
 *  径・深さ・厚み・ラグの数は公表値。細かい形と位置は、公表の径を物差しにして実物の写真から測った。
 *  中の寸法はすべて mm で、胴の軸が y、中心が原点。角度は正面（バッジ）が 0、正面から見て右回りに増える。
 *  できあがりは 1 = 1m、床が y = 0。メーカーのロゴは入れない（guitar_head_data.js の HEAD_LOGOS と同じ扱い）。
 *  映り込みは scene.environment を使う。照明は持たない。
 * =====================================================================
 */
import * as THREE from './toon/vendor/three.module.js';
import { crease, grid, loft, brick, spin, fluted, cord, canvas, texture } from './amp_panel.js';

const { PI, sin, cos, abs, min, max, hypot } = Math;
const RAD = PI / 180;
const AROUND = 180; // 胴を一周する面の数
const smooth = (t) => { const k = min(1, max(0, t)); return k * k * (3 - 2 * k); };
const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const turned = (axis, angle) => new THREE.Matrix4()[`makeRotation${axis}`](angle);
/** 胴の角度 deg、軸から r の所。手前（+z）が外、+y が上 */
const mount = (deg, r, y = 0) => turned('Y', deg * RAD).multiply(at(0, y, r));

/** 標準の仕様と、写真から測った形の寸法 */
const KINDS = {
  carbonply: {
    diameter: 355.6, depth: 139.7, r: 175.8, wall: 6.2, rod: 190, lugs: 10, badge: 0, vent: 180, strainer: 108, butt: -72,
    look: { shell: 'carbon', hoop: 'diecast', metal: 'black', batter: 'coated', reso: 'hazy', wires: { strands: 24, plate: 'steel', wire: 'steel' }, strap: 'cord' },
  },
  lm402: {
    diameter: 355.6, depth: 165.1, r: 176, wall: 1.7, rod: 190.5, lugs: 10, badge: 0, vent: 0, strainer: 108, butt: -72,
    look: { shell: 'aluminum', hoop: 'triple', metal: 'chrome', batter: 'coated', reso: 'clear', wires: { strands: 18, plate: 'steel', wire: 'steel' }, strap: 'film' },
  },
};
export const SNARE_KINDS = Object.keys(KINDS);

/* ----- 材質 ----- */

/** カーボンの平織り。糸の向きで光り方が変わるので、向きの絵も一緒に作る */
function carbonMaps() {
  const n = 128, half = n / 2, color = canvas(n, n), way = canvas(n, n), g = color.getContext('2d'), w = way.getContext('2d');
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
    const flat = (x + y) % 2; // 横糸が上に出ている所
    g.fillStyle = flat ? '#534a35' : '#201d17'; g.fillRect(x * half, y * half, half, half);
    w.fillStyle = flat ? 'rgb(255,128,255)' : 'rgb(128,255,255)'; w.fillRect(x * half, y * half, half, half);
    if (flat) { // 上に出た糸は、真ん中が明るい
      const f = g.createLinearGradient(x * half, 0, x * half + half, 0);
      for (const [t, v] of [[0, 0], [0.22, 0.25], [0.4, 0.85], [0.6, 0.85], [0.78, 0.25], [1, 0]]) f.addColorStop(t, `rgba(150,132,88,${v})`);
      g.fillStyle = f; g.fillRect(x * half, y * half + 4, half, half - 8);
    }
    for (let i = 0; i < 16; i++) { // 糸の細い筋
      g.fillStyle = i % 2 ? 'rgba(0,0,0,.18)' : 'rgba(210,190,140,.05)';
      flat ? g.fillRect(x * half, y * half + i * 4, half, 2) : g.fillRect(x * half + i * 4, y * half, 2, half);
    }
  }
  return { map: texture(color), anisotropyMap: texture(way, { color: false }) };
}
/** 張り合わせた板の木口。v = 外から内へ */
function plyMap() {
  const c = canvas(256, 48), g = c.getContext('2d');
  for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#c98f4e' : '#e2b878'; g.fillRect(0, i * 8, 256, 8); g.fillStyle = 'rgba(110,62,20,.35)'; g.fillRect(0, i * 8, 256, 1); }
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(120,70,30,${0.05 + (i * 37 % 10) / 90})`; g.fillRect(i * 71 % 256, i * 29 % 48, 12 + i % 17, 1); }
  return texture(c);
}
/** ネジの山。縦に tall mm、山の間隔 1mm */
function threadMap() {
  const c = canvas(4, 32), g = c.getContext('2d'), f = g.createLinearGradient(0, 0, 0, 32);
  for (const [t, v] of [[0, 0], [0.5, 255], [1, 0]]) f.addColorStop(t, `rgb(${v},${v},${v})`);
  g.fillStyle = f; g.fillRect(0, 0, 4, 32);
  return texture(c, { color: false });
}
/** 響き線のコイル。斜めの線だけを残す */
function coilMap() {
  const c = canvas(64, 64), g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.lineWidth = 25;
  for (const s of [-1, 0, 1]) { g.beginPath(); g.moveTo(-8, s * 64 - 8); g.lineTo(72, s * 64 + 72); g.stroke(); }
  return texture(c, { color: false });
}
function badgeMap() {
  const c = canvas(1024, 440), g = c.getContext('2d');
  g.fillStyle = '#0d0d0e'; g.fillRect(0, 0, 1024, 440);
  g.strokeStyle = '#d6d1c4'; g.fillStyle = '#d6d1c4'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(40, 178); g.lineTo(984, 178); g.moveTo(40, 268); g.lineTo(380, 268); g.moveTo(644, 268); g.lineTo(984, 268); g.stroke();
  for (const [x, y, dx, dy] of [[70, 120, 230, -46], [954, 120, -230, -46], [70, 325, 230, 46], [954, 325, -230, 46]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx, y + dy); g.lineTo(x + dx, y + dy + 10); g.lineTo(x, y + 26); g.fill(); }
  g.textAlign = 'center'; g.font = '700 54px "Helvetica Neue", Arial, "Liberation Sans", sans-serif'; g.letterSpacing = '7px';
  g.fillText('CARBONPLY MAPLE', 516, 243); g.font = '700 42px "Helvetica Neue", Arial, "Liberation Sans", sans-serif'; g.fillText('SHELL', 516, 287);
  return texture(c);
}

function createMaterials() {
  const made = {}, std = (o) => new THREE.MeshStandardMaterial(o), both = THREE.DoubleSide;
  const repeat = (t, x, y) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(x, y); return t; };
  const recipes = {
    chrome: () => std({ color: '#d3d6da', roughness: 0.06, metalness: 1 }),
    black: () => std({ color: '#3d3935', roughness: 0.08, metalness: 1 }),
    steel: () => std({ color: '#a9a8a4', roughness: 0.24, metalness: 1 }),
    brass: () => std({ color: '#c39a4e', roughness: 0.26, metalness: 1 }),
    copper: () => std({ color: '#c47e55', roughness: 0.28, metalness: 1 }),
    bronze: () => std({ color: '#a97a4c', roughness: 0.3, metalness: 1 }),
    gold: () => std({ color: '#d9b871', roughness: 0.42, metalness: 0.8 }),
    rubber: () => std({ color: '#0d0d0e', roughness: 0.82 }),
    // 胴の内側の、メッキの無いアルミ
    bare: () => std({ color: '#b3a595', roughness: 0.42, metalness: 0.75, side: both }),
    ring: () => std({ color: '#c3c6ca', roughness: 0.3, metalness: 1 }),
    thread: () => { const t = repeat(threadMap(), 1, 26); return std({ color: '#918f8a', roughness: 0.26, metalness: 1, bumpMap: t, bumpScale: 3 }); },
    carbon: () => {
      const maps = carbonMaps(); for (const t of Object.values(maps)) repeat(t, 230, 29);
      return new THREE.MeshPhysicalMaterial({ ...maps, roughness: 0.46, metalness: 0.55, anisotropy: 0.75, clearcoat: 1, clearcoatRoughness: 0.05 });
    },
    carbonInner: () => {
      const { map } = carbonMaps(); repeat(map, 222, 29);
      return std({ map, color: '#8d8a84', roughness: 0.5, metalness: 0.3, side: both });
    },
    ply: () => { const t = repeat(plyMap(), 24, 1); return std({ map: t, roughness: 0.55, side: both }); },
    coated: () => std({ color: '#f1f0ec', roughness: 0.88, side: both }),
    ebony: () => std({ color: '#1b1b1c', roughness: 0.75, side: both }),
    clear: () => new THREE.MeshPhysicalMaterial({ color: '#eef2f4', roughness: 0.07, transparent: true, opacity: 0.14, depthWrite: false, side: both, clearcoat: 1, clearcoatRoughness: 0.06 }),
    hazy: () => new THREE.MeshPhysicalMaterial({ color: '#dfe5e8', roughness: 0.32, transparent: true, opacity: 0.3, depthWrite: false, side: both, clearcoat: 0.7, clearcoatRoughness: 0.2 }),
    film: () => std({ color: '#e9e7e0', roughness: 0.4, side: both }),
    cord: () => std({ color: '#e2551c', roughness: 0.6 }),
    badge: () => std({ map: badgeMap(), roughness: 0.32, metalness: 0.3 }),
  };
  const get = (name) => {
    if (made[name]) return made[name];
    const [base, metal] = name.split(':');
    if (base === 'coil') { const m = get(metal).clone(); m.alphaMap = repeat(coilMap(), 1, 210); m.alphaTest = 0.5; m.side = both; return made[name] = m; }
    return made[name] = recipes[name]();
  };
  return { get, dispose() { for (const m of Object.values(made)) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); } } };
}

/* ----- 形 ----- */

const lathe = (line, around = AROUND) => new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r, y)), around);
/** 折れ線 [[r, y], ...] に厚みを付けて閉じた断面にする */
function thicken(line, thick) {
  const side = (s) => line.map(([r, y], i) => {
    const [a, b] = [line[max(0, i - 1)], line[min(line.length - 1, i + 1)]], [dr, dy] = [b[0] - a[0], b[1] - a[1]], m = hypot(dr, dy) || 1;
    return [r + s * dy / m * thick / 2, y - s * dr / m * thick / 2];
  });
  return [...side(-1), ...side(1).reverse()];
}
/** 断面を角度 from〜to に沿って回す。section(deg) = [[r, y], ...]。fine(deg) の所は細かく割る。whole でなければ両端にふたをする */
function sweep(section, from, to, whole = false, fine = () => false) {
  const rows = [], stops = [];
  for (let d = from; d < to - 0.01; d += fine(d) ? 0.5 : 2) stops.push(d);
  for (const d of [...stops, to]) { rows.push(section(d).map(([r, y]) => [r * sin(d * RAD), y, r * cos(d * RAD)])); }
  const body = grid(rows, true, 48);
  if (whole) return [body];
  const caps = [];
  for (const [row, flip] of [[rows[0], true], [rows.at(-1), false]]) {
    const flat = section(row === rows[0] ? from : to).map(([r, y]) => new THREE.Vector2(r, y));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(flat, [])) caps.push(...row[a], ...(flip ? row[b] : row[c]), ...(flip ? row[c] : row[b]));
  }
  return [body, crease(caps)];
}
/** 角度の差（-180〜180） */
const apart = (a, b) => ((a - b + 540) % 360) - 180;

/**
 * フープ。上側の形で作る（裏は回して使う）。top = ヘッドの高さ、gates = 響き線を通す窓の角度
 * プレスのフープ: 1枚の板を3回曲げる。ラグの所は平らな耳、間は下へ垂れたすそ
 * ダイキャスト: 厚い2段の輪。下の段にラグの耳
 */
function hoop(type, { top, rod, lugs, gates, thick }) {
  const near = (deg) => { let d = 360; for (let i = 0; i < lugs; i++) d = min(d, abs(apart(deg, 360 / lugs * (i + 0.5)))); return d * RAD * rod; }; // 近いラグまでの長さ
  const [upper, lower] = type === 'diecast' ? [
    () => [[181.6, top - 4], [181.4, top + 8], [180.6, top + 10.6], [181.2, top + 12], [183, top + 12.4], [185, top + 11.6], [185.8, top + 9.8], [185.6, top + 4]],
    (deg) => {
      const ear = 1 - smooth((near(deg) - 4.5) / 9), out = 188 + ear * (rod + 8 - 188);
      return [[181.8, top - 16.5], [181.6, top - 3], [185.7, top - 3], [out - 1.2, top - 3], [out - 0.3, top - 3.5], [out, top - 4.6], [out, top - 15.4], [out - 0.4, top - 16.5], [out - 1.4, top - 17]];
    },
  ] : [
    () => thicken([[186.4, top + 8.6], [184.9, top + 8.4], [183.6, top + 7.4], [183, top + 5.6], [182.9, top + 3]], thick),
    (deg) => {
      const skirt = smooth((near(deg) - 5) / 19), mix = (a, b) => a + (b - a) * skirt;
      return thicken([[182.9, top - 3], [183, top - 3.8], [183.7, top - 5], [185, top - 5.6], [mix(187.5, 187.4), mix(top - 5.7, top - 6.2)], [mix(192, 189.6), mix(top - 5.7, top - 8)], [mix(195, 190.7), mix(top - 5.8, top - 11.5)], [mix(197.4, 191), mix(top - 6.2, top - 15)], [mix(198.6, 191.1), mix(top - 7.4, top - 18.4)]], thick);
    },
  ];
  const joint = (type === 'diecast' ? [[181.6, top - 4], [181.6, top + 5], [185.7, top + 5], [185.7, top - 4]] : [[182.9 - thick / 2, top - 3.2], [182.9 - thick / 2, top + 3.2], [182.9 + thick / 2, top + 3.2], [182.9 + thick / 2, top - 3.2]]);
  const out = [...sweep(upper, 0, 360, true), ...sweep(lower, 0, 360, true, (deg) => near(deg) < 28)];
  const open = 23 / 183 / RAD; // 窓の幅の半分
  if (!gates.length) return [...out, ...sweep(() => joint, 0, 360, true)];
  const doors = [...gates].map((d) => (d + 360) % 360).sort((a, b) => a - b);
  doors.forEach((d, i) => out.push(...sweep(() => joint, d + open, (doors[i + 1] ?? doors[0] + 360) - open)));
  return out;
}

/** ヘッドの膜（ふちの曲がりまで）と、ふちの輪 */
const film = (top) => lathe([[181, top - 12], [179.6, top - 8], [177.6, top - 3], [175.4, top - 0.9], [172, top - 0.1], [166, top], [0.01, top]].reverse());
const fleshHoop = (top) => lathe([[177.8, top - 10], [177.8, top - 19], [178.4, top - 20], [180.6, top - 20], [181.4, top - 19], [181.4, top - 11], [181.2, top - 10], [177.8, top - 10]]);

/** 点を滑らかにつないだ、閉じた輪郭 */
const curved = (points, n) => new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), true).getPoints(n).slice(0, -1).map((p) => [p.x, p.y]);
/** 側面の輪郭 [[z, y], ...] を幅 wide で押し出す。角は edge だけ落とす */
function slab(side, wide, edge = 0.8) {
  const w = wide / 2;
  return loft(side, [], [{ z: () => -w, inset: edge }, { z: () => -w + edge, inset: 0 }, { z: () => w - edge, inset: 0 }, { z: () => w, inset: edge }]).applyMatrix4(turned('Y', -PI / 2));
}

/** インペリアルラグ。中央の柱は、面が真ん中でくびれて、左右に斜めの面が付く。両わきに六角の段が重なる */
function imperialLug() {
  const rows = [], Y = [-1, -0.55, 0, 0.55, 1];
  for (const t of Y) {
    const k = 1 - abs(t), face = 4.7 - 2.1 * k, half = 4.9 + 2.1 * k, deep = 18.6 - 5 * k, y = (z) => t * (30 - 3 * z / 19);
    rows.push([[-half - 0.4, y(1), 1], [half + 0.4, y(1), 1], [half, y(deep), deep], [face, y(19.4), 19.4], [-face, y(19.4), 19.4], [-half, y(deep), deep]]);
  }
  const caps = [], end = (row, flip) => { for (let i = 1; i < 5; i++) caps.push(...row[0], ...(flip ? row[i + 1] : row[i]), ...(flip ? row[i] : row[i + 1])); };
  end(rows[0], false); end(rows.at(-1), true);
  const step = (h, tip, end_, wide) => slab([[1, -h], [end_, -h], [tip, -h * 0.35], [tip, h * 0.35], [end_, h], [1, h]], wide, 0.9);
  const metal = [grid([...rows].reverse(), true, 8), crease(caps, 8), step(25.5, 14.6, 12.6, 15.6), step(20.5, 11.6, 9.4, 17.8), brick(16.4, 57, 3.4, 0.6).applyMatrix4(at(0, 0, 3.2)), brick(20, 46, 3, 0.6).applyMatrix4(at(0, 0, 3))];
  const plan = (s) => { const half = [[8.9, 31.4], [8.9, 26.5], [10.8, 26.5], [10.8, 20.5], [12.1, 20.5]]; return [...half.map(([x, y]) => [x * s, -y]), ...half.map(([x, y]) => [x * s, y]).reverse()]; };
  const outline = [...plan(1), ...plan(-1).map(([x, y]) => [x, -y])];
  const rubber = [loft(outline, [], [{ z: () => -1.6, inset: 0 }, { z: () => 2.6, inset: 0 }]), new THREE.CylinderGeometry(6.8, 6.8, 24.6, 20, 1, false, 0, PI).applyMatrix4(turned('Y', -PI / 2)).applyMatrix4(turned('Z', PI / 2)).applyMatrix4(at(0, 0, -1))];
  return { metal, rubber, half: 27.4 };
}
/** ブリッジ型のラグ。上下の足だけが胴に付き、間は浮いている。前の面は中央がゆるく膨らむ */
function bridgeLug() {
  const side = [[0.8, -29], [0.8, -11.5], [6.4, -9.5], [6.4, 9.5], [0.8, 11.5], [0.8, 29], [4, 31.6], [12, 32.2], [12, -32.2], [4, -31.6]].reverse();
  const rows = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 7 - 1, w = 5.2 + 1.5 * (1 - t * t), front = 19 + 1.6 * (1 - t * t), y = t * 32.4, e = 1.9;
    const ring = [[-w - 0.3, 8], [w + 0.3, 8], [w + 0.2, 13]];
    for (let k = 0; k <= 4; k++) { const a = k / 4 * PI / 2; ring.push([w - e + e * cos(a), front - e + e * sin(a)]); }
    for (let k = 0; k <= 4; k++) { const a = PI / 2 + k / 4 * PI / 2; ring.push([-w + e + e * cos(a), front - e + e * sin(a)]); }
    ring.push([-w - 0.2, 13]);
    rows.push(ring.map(([x, z]) => [x, y, z]));
  }
  const caps = [], end = (row, flip) => { for (let i = 1; i + 1 < row.length; i++) caps.push(...row[0], ...(flip ? row[i + 1] : row[i]), ...(flip ? row[i] : row[i + 1])); };
  end(rows[0], false); end(rows.at(-1), true);
  const foot = (s) => brick(15.4, 18.4, 6, 1).applyMatrix4(at(0, s * 20.6, 3.8)), pad = (s) => brick(17, 20.4, 2.6, 0.5).applyMatrix4(at(0, s * 20.6, 0));
  return { metal: [slab(side, 11.4, 0.7), grid([...rows].reverse(), true, 35), crease(caps), foot(1), foot(-1)], rubber: [pad(1), pad(-1)], half: 32.4 };
}

/** 締めるボルトの頭（四角いキーに合う）。根元が y = 0、上が +y */
function keyHead() {
  const rows = [[3.1, 0], [3.1, 6], [2.9, 7.6], [2.1, 9], [0.6, 9.6]].map(([w, y]) => { const c = w * 0.32; return [[w, c], [c, w], [-c, w], [-w, c], [-w, -c], [-c, -w], [c, -w], [w, -c]].reverse().map(([x, z]) => [x, y + 2.4, z]); });
  return [grid(rows, true, 30), lathe([[0.01, 0], [5.4, 0], [5.6, 0.5], [5.6, 1.4], [4.6, 2], [4, 2.5], [0.01, 2.6]], 24)];
}
const drumKeyScrew = (x, y, z) => { // 横向きに出たネジ
  const m = at(x, y, z).multiply(turned('X', PI / 2)).multiply(new THREE.Matrix4().makeScale(0.92, 0.92, 0.92));
  return keyHead().map((g) => g.applyMatrix4(m));
};

/** 響き線を張り替える金具（P88AC）。胴の面が z = 0。line = ひもを留める所 [z, y] */
function strainerP88() {
  const chrome = [], steel = []; // steel は動く所だけにある
  const plate = [[-9, -30], [9, -30], [10.4, 0], [9, 27], [4, 29], [-4, 29], [-9, 27], [-10.4, 0]];
  chrome.push(loft(plate, [], [{ z: () => 19, inset: 0.6 }, { z: () => 20, inset: 0 }, { z: () => 29, inset: 0 }, { z: () => 31, inset: 2 }]).applyMatrix4(at(0, -8, 0)));
  // 胴に付く台と、斜めに張り出す腕
  chrome.push(brick(24, 12, 5, 1).applyMatrix4(at(0, 24, 2.4)), brick(24, 12, 5, 1).applyMatrix4(at(0, -26, 2.4)));
  for (const s of [-1, 1]) chrome.push(slab([[2, 19], [9, 10], [9, -15], [2, -22], [2, -31], [15, -20], [15, 14], [2, 30]], 3, 0.5).applyMatrix4(at(s * 8.5, 0, 0)), slab([[2, 32], [2, 18], [20, 4], [20, 16]], 3.4, 0.6).applyMatrix4(at(s * 8.5, 0, 0)));
  // 張りを変えるつまみ
  const knob = { at: [0, 28, 25], geos: [fluted([[7.6, 0, 0], [9.6, 1.2, 0.6], [10.4, 3, 1.3], [10.4, 12, 1.3], [9.6, 14.4, 0.8], [7.4, 15.8, 0], [0.01, 16.2, 0]], 18).applyMatrix4(turned('X', -PI / 2))] };
  chrome.push(lathe([[6, 20], [4.4, 22], [3.8, 25], [5.6, 29]], 24).applyMatrix4(at(0, 0, 25)));
  // 切り替えのレバー。わきに沿って上へ伸び、先が外へ反る
  const bend = [[14, -34], [15, -22], [18, -6], [17, 10], [18, 26], [22, 42], [29, 56], [32, 60]];
  const rows = bend.map(([z, y], i) => { const wide = [3.4, 5.6, 6.6, 5, 4.4, 5, 6.4, 6.6][i], [x, thick] = [12.8 + max(0, y) * 0.02, 1.7]; return [[x - thick, y, z - wide], [x + thick, y, z - wide + 0.6], [x + thick, y, z + wide - 0.6], [x - thick, y, z + wide]]; });
  const caps = []; for (const [row, flip] of [[rows[0], false], [rows.at(-1), true]]) for (let i = 1; i < 3; i++) caps.push(...row[0], ...(flip ? row[i + 1] : row[i]), ...(flip ? row[i] : row[i + 1]));
  const lever = { at: [0, -30, 15], geos: [grid([...rows].reverse(), true, 40), crease(caps)] };
  // ひもの押さえ。レバーとつまみで上下する
  const grip = { chrome: [brick(20, 26, 2, 0.4).applyMatrix4(at(0, -29, 19)), brick(40, 7, 3.4, 1.2).applyMatrix4(at(0, -42, 25.5)), brick(38, 7, 3, 1).applyMatrix4(at(0, -42, 21))], steel: [...drumKeyScrew(-15, -42, 27), ...drumKeyScrew(15, -42, 27)] };
  return { chrome, steel, knob, lever, grip, line: [23.4, -42] };
}
/** 反対側の留め具（P35P）。左が細く、右が太い波の形 */
function buttP35() {
  const outline = [[-30, -4], [-24, -7.6], [-8, -8.6], [10, -7], [22, -10], [30, -9], [33, 2], [31, 9.6], [24, 10.4], [8, 6.6], [-10, 8.4], [-26, 8], [-31, 3]];
  const line = curved(outline, 60), chrome = [loft(line, [], [{ z: () => 0.4, inset: 0 }, { z: () => 11, inset: 0 }, { z: () => 13.4, inset: 1 }, { z: () => 14.4, inset: 2.6 }]), brick(17, 17.4, 5, 1.6).applyMatrix4(at(-1, 0, 17.6)), brick(46, 11, 3, 1.4).applyMatrix4(at(-1, 0, 15))];
  return { chrome, steel: [...drumKeyScrew(-17, 0, 16), ...drumKeyScrew(15, 0, 16)], rubber: [loft(line, [], [{ z: () => -1, inset: -0.4 }, { z: () => 0.6, inset: -0.4 }])], line: [15.6, 0] };
}
/** SR-15。箱の前に、斜めの面の付いた長いレバーがかぶさる */
function strainerSR15() {
  const chrome = [brick(27, 54, 15, 1.4).applyMatrix4(at(0, 0, 9))];
  const face = [[-12.5, -28], [9, -28], [12, -24], [12.6, 6], [11, 24], [9.4, 44], [7, 48.6], [-1, 48.6], [-3.4, 44], [-4, 26], [-12.5, 22]];
  const lever = { at: [0, -26, 17], geos: [
    loft(face, [], [{ z: () => 16.6, inset: 0.4 }, { z: () => 17.4, inset: 0 }, { z: (y) => 24 + y * 0.05, inset: 0 }, { z: (y) => 25.6 + y * 0.05, inset: 1.6 }]),
    loft([[-12, -27], [-1, -27], [-4, 2], [-6, 21], [-12, 21]], [], [{ z: () => 22, inset: 0 }, { z: () => 26.6, inset: 0 }, { z: () => 28, inset: 1.6 }]),
  ] };
  const knob = { at: [-8, 31, 10], geos: [fluted([[4.4, 0, 0.1], [4.9, 0.8, 0.5], [4.9, 9, 0.5], [4.2, 10, 0.1], [0.01, 10.4, 0]], 22).applyMatrix4(turned('X', -PI / 2))] };
  chrome.push(spin([[2.6, 0], [2.6, 6]], 14).applyMatrix4(turned('X', -PI / 2)).applyMatrix4(at(-8, 26, 10)), brick(8, 14, 6, 0.6).applyMatrix4(at(0, -29, 9)));
  const grip = { chrome: [brick(18, 22, 2, 0.4).applyMatrix4(at(0, -24, 7.6)), brick(32, 8, 5, 1).applyMatrix4(at(0, -34, 13)), brick(30, 8, 4, 1).applyMatrix4(at(0, -34, 7.6))], steel: [...drumKeyScrew(-11, -34, 15.4), ...drumKeyScrew(11, -34, 15.4)] };
  return { chrome, steel: [], knob, lever, grip, rubber: [brick(29.6, 57, 2.6, 0.5).applyMatrix4(at(0, 0, 0.4))], line: [10.2, -34] };
}
function buttSR18() {
  return { chrome: [brick(44, 15, 9, 1.2).applyMatrix4(at(0, 0, 5)), brick(33, 14.4, 6, 1.6).applyMatrix4(at(0, 0, 14.6))], steel: [...drumKeyScrew(-11.5, 0, 17.4), ...drumKeyScrew(11.5, 0, 17.4)], rubber: [brick(47, 18, 2.6, 0.5).applyMatrix4(at(0, 0, 0.2))], line: [10.6, 0] };
}

/** 映り込む部屋。白い壁に、上の大きな照明と、わきの細長い照明。暗い床と柱が、金属の丸みを見せる */
export function snareRoom(renderer) {
  const room = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
  const lamp = (w, h, x, y, z, light) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.material.color.setScalar(light); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  const wall = new THREE.Mesh(new THREE.SphereGeometry(9, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide,
    vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 p; void main() { float y = normalize(p).y; float v = mix(0.3, 0.52, smoothstep(-0.5, 0.12, y)); v = mix(v, 0.3, smoothstep(0.1, 0.8, y)); gl_FragColor = vec4(vec3(v), 1.0); }' }));
  room.add(wall);
  lamp(5, 5, 0, 7, 0, 3.2);
  for (const s of [-1, 1]) { lamp(1.6, 5, s * 5.6, 2.2, s * 3.4, 3.4); lamp(0.8, 5, s * 2.2, 1.6, -s * 6.4, 2.6); lamp(1.1, 6, s * 6.6, 0.4, -s * 1.6, 0.04); lamp(0.9, 6, -s * 1.9, 0.4, -s * 6.6, 0.05); }
  const { texture: map } = pmrem.fromScene(room, 0, 0.1, 20);
  room.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); pmrem.dispose();
  return map;
}

/* ----- 組み立て ----- */

/** 標準の締め具合（手で締まった所からの回転数）と上限。音の側（snare_sound.js）と同じ値。ねじは 12-24 で、1回転 1.058mm */
export const TURNS = { batter: 1.5, reso: 2.6 }, MOST = 4;
const PITCH = 25.4 / 24;

/** 同じ材質の形を1つにまとめる */
function merged(geos) {
  const flat = geos.map((g) => (g.index ? g.toNonIndexed() : g)), out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const total = flat.reduce((n, g) => n + g.attributes.position.count * size, 0), list = new Float32Array(total);
    let i = 0; for (const g of flat) { if (g.attributes[name]) list.set(g.attributes[name].array, i); i += g.attributes.position.count * size; }
    out.setAttribute(name, new THREE.BufferAttribute(list, size));
  }
  return out;
}

/**
 * look = 標準から変える所だけ { shell, hoop, metal, batter, reso, wires: { strands, plate, wire } | null, strap }
 *   shell 'carbon' | 'aluminum'、hoop 'diecast' | 'triple'、metal 'chrome' | 'black'、batter・reso 'coated' | 'ebony' | 'hazy' | 'clear'
 * 返す物:
 *   object   scene に足す物
 *   groups   { shell, batter, reso, batterHoop, resoHoop, lugs, strainer, wires }（部品ごとの Group。フープには締めるボルトも入る）
 *   head     打面 { center, radius, rim }（m。rim = フープの外の半径）
 *   touch(ray)  当たった所 { how: 'head' | 'rim', at: 0〜1, point } か null（外した所には当たらない）
 *   shake(force)・tick(秒)  叩いた打面の揺れと、部品の動き。tick は動いている間 true
 *   state    { batter: [締めた回転数×10], reso: [同じ], strain: 0〜1, lever: true | false }。ボルトの0番は +x に一番近い所、打面の上から見て右回り（裏も同じ並び）
 *   tune(変える所, now)  state を変える。now = true なら動きを付けず、その場で合わせる
 *   parts    { batterHead, batterHoop, resoHead, resoHoop, wires } = 付いているか
 *   attach(name, on, now)  付け外し。先に外す物・先に付ける物も一緒に動く
 *   pick(ray)  当たった部品の名前（parts の名前）か null
 *   spot(name, i)  'batter'・'reso' の i 番のボルトの頭、'strainer' の場所 { point, angle }（m、angle は正面から +x へ回る角度）
 *   size, dispose()
 */
export function createSnare(kind, look = {}) {
  const spec = KINDS[kind];
  if (!spec) throw new Error(`スネアの名前が違います: ${kind}`);
  const use = { ...spec.look, ...look }, stuff = createMaterials(), { r, wall, rod, lugs } = spec, top = spec.depth / 2;
  const root = new THREE.Group(), body = new THREE.Group(), groups = {};
  root.name = kind; root.add(body); body.scale.setScalar(0.001);
  for (const name of ['shell', 'batter', 'reso', 'batterHoop', 'resoHoop', 'lugs', 'strainer', 'wires']) { groups[name] = new THREE.Group(); groups[name].name = name; body.add(groups[name]); }
  const put = (group, material, geos, name = material) => {
    const mesh = new THREE.Mesh(merged([geos].flat()), stuff.get(material)); mesh.name = name; groups[group].add(mesh); return mesh;
  };
  const upside = turned('X', PI); // 裏面側は、x の軸で半分回す
  const flipped = (geos) => geos.map((g) => g.clone().applyMatrix4(upside));

  /* 胴。ふちは、張ったヘッドの膜のすぐ下 */
  const rimmed = (edge) => lathe(edge).applyMatrix4(at(0, -0.4, 0));
  if (use.shell === 'aluminum') {
    // 中央のビード（太い山と、上下の細い段）と、内側へ折ったふち
    const bead = [[r, -9.6], [r + 0.8, -8.8], [r + 0.8, -6.4], ...Array.from({ length: 13 }, (_, i) => { const a = (i / 12 - 0.5) * PI; return [r + 0.8 + 4 * cos(a), 5.4 * sin(a)]; }), [r + 0.8, 6.4], [r + 0.8, 8.8], [r, 9.6]];
    const edge = [[r, top - 6], [r - 0.6, top - 3], [r - 2, top - 1], [r - 3.6, top], [r - 5, top - 0.7], [r - 14, top - 9.4]];
    put('shell', 'chrome', [lathe([[r, -top + 6], ...bead, [r, top - 6]]), rimmed(edge), ...flipped([rimmed(edge)])], 'shell').material.side = THREE.DoubleSide;
    put('shell', 'bare', lathe([[r - wall, top - 7], [r - wall, 9.6], [r + 0.8 - wall, 8.6], ...bead.slice(3, 16).map(([a, y]) => [a - wall, y]).reverse(), [r + 0.8 - wall, -8.6], [r - wall, -9.6], [r - wall, -top + 7]]), 'inside');
  } else {
    put('shell', 'carbon', lathe([[r, -top + 4.4], [r, top - 4.4]]), 'shell');
    put('shell', 'carbonInner', lathe([[r - wall, top - 2.6], [r - wall, -top + 2.6]]), 'inside');
    const edge = [[r, top - 4.4], [r - 0.5, top - 3.8], [r - 3.8, top - 0.3], [r - 4.2, top], [r - 4.6, top - 0.3], [r - wall, top - 2.6]];
    put('shell', 'ply', [rimmed(edge), ...flipped([rimmed(edge)])], 'edge');
  }
  const lug = use.shell === 'aluminum' ? imperialLug() : bridgeLug(), bolt = kind === 'lm402' ? 'steel' : 'black';
  const nuts = [];
  for (let i = 0; i < lugs; i++) for (const y of [-20, 20]) {
    const m = mount(360 / lugs * (i + 0.5), r - wall, y).multiply(turned('Y', PI));
    nuts.push(spin([[7.4, 0], [7.2, 1], [6.4, 4], [4.6, 4.4], [0.01, 4.4]], 20).applyMatrix4(m), spin([[3.9, 4], [3.9, 7.6], [3.2, 8.2], [0.01, 8.2]], 6).applyMatrix4(m));
  }
  put('shell', bolt, nuts, 'nuts');
  /* バッジと空気穴 */
  const bent = (geo) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + Math.sqrt(r * r - p.getX(i) ** 2) - r); return geo; };
  if (kind === 'lm402') {
    // 要石の形。下のくびれから上へ広がる
    const key = [[-8.6, -15.6], [8.6, -15.6], [13.4, 7], [9.6, 7.6], [9.6, 13], [-9.6, 13], [-9.6, 7.6], [-13.4, 7]];
    put('shell', 'gold', bent(loft(key, [], [{ z: () => -0.3, inset: 0 }, { z: () => 0.5, inset: 0 }, { z: () => 0.8, inset: 0.4 }])).applyMatrix4(mount(spec.badge, r, 41)), 'badge');
    put('shell', 'chrome', spin([[6.4, 0.6], [6, 1.7], [5, 2], [4.3, 1.5], [4.3, -1]], 32).applyMatrix4(mount(spec.badge, r, 40)), 'vent');
    put('shell', 'rubber', spin([[4.4, 0.9], [0.01, 0.9]], 24).applyMatrix4(mount(spec.badge, r, 40)), 'hole');
  } else {
    const [w, h] = [33, 14], plate = [[-w, -h * 0.6], [-w * 0.5, -h], [w * 0.5, -h], [w, -h * 0.6], [w, h * 0.6], [w * 0.5, h], [-w * 0.5, h], [-w, h * 0.6]];
    const face = new THREE.PlaneGeometry(1, 1, 24, 8), p = face.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) * 2 * (w - 0.8), wide = h * (abs(x) > w * 0.5 ? 1 - 0.4 * (abs(x) - w * 0.5) / (w * 0.5) : 1) - 0.7, y = p.getY(i) * 2 * wide; p.setXYZ(i, x, y, 1.15); face.attributes.uv.setXY(i, 0.5 + x / 2 / w, 0.5 + y / 2 / h); }
    put('shell', 'steel', bent(loft([...plate.slice(0, 2), ...[-8, 0, 8].map((x) => [x, -h]), ...plate.slice(2, 6), ...[8, 0, -8].map((x) => [x, h]), ...plate.slice(6)], [], [{ z: () => -0.4, inset: 0 }, { z: () => 0.9, inset: 0 }])).applyMatrix4(mount(spec.badge, r, 15)), 'badge back');
    put('shell', 'badge', bent(face).applyMatrix4(mount(spec.badge, r, 15)));
    put('shell', 'steel', [-29, 29].map((x) => spin([[1.7, 0.6], [1.7, 1.6], [1, 2], [0.01, 2]], 14).applyMatrix4(mount(spec.badge + x / r / RAD, r, 15))), 'pins');
    put('shell', 'black', spin([[10.2, -0.4], [10, 1.4], [8, 3], [6, 3.4], [4.8, 2.6], [4.6, -1]], 32).applyMatrix4(mount(spec.vent, r, 5)), 'vent');
    put('shell', 'rubber', spin([[4.8, 0.6], [0.01, 0.6]], 24).applyMatrix4(mount(spec.vent, r, 5)), 'hole');
  }

  /* ヘッドとフープ。打面はたわみを動かすので、中心から外まで細かく割る */
  const skin = lathe([...Array.from({ length: 15 }, (_, i) => [max(0.01, i * 166 / 15), top]), [166, top], [172, top - 0.1], [175.4, top - 0.9], [177.6, top - 3], [179.6, top - 8], [181, top - 12]], 72);
  const batter = put('batter', use.batter, skin, 'batter');
  put('batter', 'ring', fleshHoop(top), 'batter ring');
  put('reso', use.reso, flipped([film(top)]), 'reso').renderOrder = 2;
  put('reso', 'ring', flipped([fleshHoop(top)]), 'reso ring');
  const frame = { top, rod, lugs, thick: 2.3 };
  put('batterHoop', use.metal, hoop(use.hoop, { ...frame, gates: [] }), 'hoop top');
  put('resoHoop', use.metal, flipped(hoop(use.hoop, { ...frame, gates: [180 - spec.strainer, 180 - spec.butt] })), 'hoop bottom');

  /* ラグとボルト。1本ぶんを作って並べる */
  const seat = use.hoop === 'diecast' ? top - 3 : top - 4.4, spread = [];
  for (let i = 0; i < lugs; i++) spread.push(turned('Y', 360 / lugs * (i + 0.5) * RAD));
  const many = (material, geos, name, group = 'lugs') => {
    const mesh = new THREE.InstancedMesh(merged([geos].flat()), stuff.get(material), lugs); mesh.name = name;
    spread.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.computeBoundingSphere(); mesh.computeBoundingBox(); groups[group].add(mesh); return mesh;
  };
  const under = (geos) => flipped(geos).map((g) => g.applyMatrix4(turned('Y', PI)));
  // 胴に付く面は抜く。ビードの裏のくぼみから見えてしまうため
  const outer = (geos) => geos.map((geo) => {
    const g = geo.index ? geo.toNonIndexed() : geo, { normal } = g.attributes, keep = [], out = new THREE.BufferGeometry();
    for (let i = 0; i < normal.count; i += 3) if (normal.getZ(i) > -0.9) keep.push(i, i + 1, i + 2);
    for (const [name, { array, itemSize }] of Object.entries(g.attributes)) out.setAttribute(name, new THREE.Float32BufferAttribute(keep.flatMap((i) => [...array.subarray(i * itemSize, (i + 1) * itemSize)]), itemSize));
    return out.applyMatrix4(at(0, 0, r));
  });
  many(use.metal, outer(lug.metal), 'lug'); many('rubber', outer(lug.rubber), 'gasket');
  // ボルトの下は、ゆるめて上がっても抜けて見えない長さだけラグの中に入れておく
  const inside = 14, long = seat - 6 - lug.half + inside;
  const thread = new THREE.CylinderGeometry(2.7, 2.7, long, 14, 1, true).applyMatrix4(at(0, seat - 6 - long / 2, rod));
  const plain = new THREE.CylinderGeometry(2.6, 2.6, 9, 14, 1, true).applyMatrix4(at(0, seat - 4, rod));
  const washer = lathe([[0.01, 0], [6.2, 0], [6.4, 0.5], [6.4, 1.6], [5.8, 2.1], [0.01, 2.1]], 24).applyMatrix4(at(0, seat, rod));
  const bolts = {};
  for (const [side, way] of [['batter', (g) => g], ['reso', under]]) {
    bolts[side] = [
      many('thread', way([thread]), 'rod', `${side}Hoop`),
      many('steel', way([plain, ...keyHead().map((g) => g.applyMatrix4(at(0, seat + 2, rod)))]), 'bolt', `${side}Hoop`),
      many(use.hoop === 'diecast' ? use.metal : 'rubber', way([washer]), 'washer', `${side}Hoop`),
    ];
  }
  stuff.get('thread').bumpMap.repeat.y = Math.round(long / 1.06);
  const collar = [lathe([[4.1, -3], [4.1, 3], [3.6, 3.6], [2.4, 3.6]], 20).applyMatrix4(at(0, lug.half, rod))];
  many(kind === 'lm402' ? 'chrome' : 'brass', [...collar, ...under(collar)], 'collar');

  /* ストレイナーと響き線 */
  const [throwOff, butt] = kind === 'lm402' ? [strainerP88(), buttP35()] : [strainerSR15(), buttSR18()], ends = [], moving = {};
  for (const [unit, deg, y] of [[throwOff, spec.strainer, 0], [butt, spec.butt, kind === 'lm402' ? -47 : -36]]) {
    const m = mount(deg, r, y), here = (list) => list.map((g) => g.applyMatrix4(m));
    put('strainer', use.metal, here(unit.chrome), 'strainer');
    if (unit.steel.length) put('strainer', 'steel', here(unit.steel), 'strainer screws');
    if (unit.grip) { // つまみ・レバー・ひもの押さえは、金具の座標のまま別々に動かす
      const base = new THREE.Group(); base.applyMatrix4(m); groups.strainer.add(base);
      for (const [name, part] of [['knob', unit.knob], ['lever', unit.lever], ['grip', { at: [0, 0, 0], geos: unit.grip.chrome }]]) {
        const node = new THREE.Group(), [x, up, z] = part.at; node.name = name; node.position.set(x, up, z); base.add(node); moving[name] = node;
        node.add(new THREE.Mesh(merged(part.geos).applyMatrix4(name === 'lever' ? at(-x, -up, -z) : at(0, 0, 0)), stuff.get(use.metal)));
        if (name === 'grip') node.add(new THREE.Mesh(merged(unit.grip.steel), stuff.get('steel')));
      }
    }
    if (unit.rubber) put('strainer', 'rubber', here(unit.rubber), 'strainer pad');
    ends.push({ deg, z: r + unit.line[0], y: y + unit.line[1], tail: unit === butt ? 46 : 5 }); // tail = 留めた所から上に余る長さ
  }
  if (use.wires) {
    const { strands, plate, wire } = use.wires, wide = strands * 1.95, low = -top - 1.2, reach = 143, across = turned('Y', spec.strainer * RAD);
    const coils = [];
    for (let i = 0; i < strands; i++) coils.push(new THREE.CylinderGeometry(0.85, 0.85, reach * 2, 7, 12, true).applyMatrix4(turned('X', PI / 2)).applyMatrix4(at((i - (strands - 1) / 2) * 1.95, low, 0)).applyMatrix4(across));
    put('wires', `coil:${wire}`, coils, 'coils');
    put('wires', plate, [-1, 1].flatMap((s) => [brick(wide + 5, 0.9, 15, 0.3).applyMatrix4(at(0, low - 0.6, s * (reach + 5))), brick(wide + 4, 0.8, 4, 0.3).applyMatrix4(at(0, low - 1.5, s * (reach + 2)))]).map((g) => g.applyMatrix4(across)), 'plates');
    // ひも。板から裏のフープの窓を抜けて、外側を上がり、金具で留まる
    const strap = [];
    for (const { deg, z, y, tail } of ends) {
      const out = use.hoop === 'diecast' ? 189.4 : 193, path = [[reach + 6, low - 1.4], [172, low - 1.2], [183, -top + 0.4], [out - 1.4, -top + 2.6], [out, -top + 7], [out + 0.2, -top + 17], [z, y - 8], [z, y + (use.strap === 'film' ? 5 : 1)], ...(use.strap === 'film' && tail > 5 ? [[z - 2, y + 24], [z - 5, y + tail]] : [])];
      const curve = new THREE.CatmullRomCurve3(path.map(([a, b]) => new THREE.Vector3(0, b, a)), false, 'catmullrom', 0.3).getPoints(40), m = turned('Y', deg * RAD);
      if (use.strap === 'cord') for (const x of [-7, 7]) strap.push(cord(curve.map((p) => [x, p.y, p.z]), 0.9).applyMatrix4(m));
      else strap.push(grid(curve.map((p) => [[-7.6, p.y, p.z], [7.6, p.y, p.z]]), false, 60).applyMatrix4(m));
    }
    put('wires', use.strap, strap, 'strap');
  }

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), lift = -box.min.y;
  body.position.y = lift; root.updateMatrixWorld(true);
  const size = box.getSize(new THREE.Vector3()), rim = (use.hoop === 'diecast' ? 188 : 191) / 1000;
  const head = { center: new THREE.Vector3(0, top / 1000 + lift, 0), radius: 0.177, rim };

  /* 締め具合。標準の形からの差だけ、フープとヘッドのふちを上下させる */
  const state = { batter: Array(lugs).fill(TURNS.batter), reso: Array(lugs).fill(TURNS.reso), strain: 0.5, lever: true };
  const now = { batter: [...state.batter], reso: [...state.reso], strain: 0.5, lever: 1 };
  const lugAt = (i) => (lugs / 4 - 0.5 - i + lugs * 2) % lugs; // 0番 = +x。角度の並び（正面から +x へ）とは逆に回る
  const flex = use.hoop === 'diecast' ? 0.04 : 0.12; // ボルトの間は、フープがしなって遅れる分
  /** 点ごとに、周りのどこにあるか（ボルト何本目か）と、ふちに付いて動く割合を先に出しておく */
  const follow = (mesh, weight = () => 1) => {
    const p = mesh.geometry.attributes.position, seat = new Float32Array(p.count), share = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) { const [x, z] = [p.getX(i), p.getZ(i)]; seat[i] = ((Math.atan2(x, z) / PI / 2 + 1) % 1) * lugs; share[i] = weight(hypot(x, z)); }
    return { p, rest: p.array.slice(), seat, share };
  };
  const edge = (far) => { const t = min(1, max(0, (far - 175.4) / 5.6)); return t * t * (3 - 2 * t); };
  const named = (group, name) => groups[group].children.find((o) => o.name === name);
  const skinned = follow(batter, edge), rims = {
    batter: [follow(named('batterHoop', 'hoop top')), follow(named('batter', 'batter ring')), skinned],
    reso: [follow(named('resoHoop', 'hoop bottom')), follow(named('reso', 'reso ring')), follow(named('reso', 'reso'), edge)],
  };
  const FINE = 24, table = new Float32Array(lugs * FINE + 1), spin1 = new THREE.Matrix4(), placed = new THREE.Matrix4();
  function squeeze(side) {
    const way = side === 'batter' ? -1 : 1, sunk = [];
    for (let i = 0; i < lugs; i++) sunk[lugAt(i)] = way * PITCH * (now[side][i] - TURNS[side]);
    for (let n = 0; n < table.length; n++) {
      // ボルトは半分ずれた所にある。隣どうしを滑らかにつなぐ
      const q = n / FINE - 0.5 + lugs, k = Math.floor(q), t = q - k, [a, b, c, d] = [-1, 0, 1, 2].map((e) => sunk[(k + e) % lugs]);
      const y = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
      table[n] = y * (1 - flex * Math.sin(PI * t) ** 2);
    }
    for (const { p, rest, seat, share } of rims[side]) {
      for (let i = 0; i < p.count; i++) if (share[i]) { const q = seat[i] * FINE, n = min(table.length - 2, Math.floor(q)), y = table[n] + (table[n + 1] - table[n]) * (q - n); p.array[i * 3 + 1] = rest[i * 3 + 1] + y * share[i]; }
      p.needsUpdate = true;
    }
    for (let i = 0; i < lugs; i++) {
      const k = lugAt(i), turn = way * 2 * PI * (now[side][i] - TURNS[side]);
      placed.copy(spread[k]).multiply(at(0, sunk[k], rod)).multiply(spin1.makeRotationY(turn)).multiply(at(0, 0, -rod));
      for (const mesh of bolts[side]) { mesh.setMatrixAt(i, placed); mesh.instanceMatrix.needsUpdate = true; }
    }
  }
  /* ストレイナー。つまみで引き上げ、レバーを倒すと下がってスナッピーがたるむ */
  const along = turned('Y', -spec.strainer * RAD), strung = groups.wires.children.map((mesh) => {
    const p = mesh.geometry.attributes.position, rest = p.array.slice(), v = new THREE.Vector3(), sag = new Float32Array(p.count), pull = new Float32Array(p.count);
    const step = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(along);
      if (mesh.name === 'coils') sag[i] = 0.55 + 0.45 * (1 - (v.z / 143) ** 2);
      else if (mesh.name === 'plates') sag[i] = 0.55;
      else { const far = hypot(v.x, v.z); sag[i] = 0.55 * (1 - step(170, 188, far)); pull[i] = v.z > 0 ? step(-top + 3, -top + 18, v.y) : 0; }
    }
    return { p, rest, sag, pull };
  });
  function string() {
    const lift = (now.strain - 0.5) * 6 - 7 * (1 - now.lever), slack = 5 * (1 - now.lever) + 5 * max(0, 0.35 - now.strain) * now.lever;
    moving.knob.rotation.y = -(now.strain - 0.5) * 4 * PI;
    moving.lever.rotation.x = 0.96 * (1 - now.lever);
    moving.grip.position.y = lift;
    for (const { p, rest, sag, pull } of strung) { for (let i = 0; i < p.count; i++) p.array[i * 3 + 1] = rest[i * 3 + 1] - slack * sag[i] + lift * pull[i]; p.needsUpdate = true; }
  }

  /* 付け外し。並びの後ろの物から外し、前の物から付ける */
  const CHAINS = [['batterHead', 'batterHoop'], ['resoHead', 'resoHoop', 'wires']], HOLDER = { batterHead: 'batter', resoHead: 'reso', batterHoop: 'batterHoop', resoHoop: 'resoHoop', wires: 'wires' };
  const parts = {}, put01 = {};
  for (const name of CHAINS.flat()) parts[name] = !!(name !== 'wires' || use.wires), put01[name] = parts[name] ? 1 : 0;
  const seatParts = () => { for (const [name, group] of Object.entries(HOLDER)) { const t = put01[name], e = 1 - t * t * (3 - 2 * t); groups[group].visible = t > 0; groups[group].position.y = (name.startsWith('batter') ? 1 : -1) * 460 * e; } };
  function carry(dt) {
    let busy = false;
    for (const chain of CHAINS) chain.forEach((name, i) => {
      const goal = parts[name] ? 1 : 0;
      if (put01[name] === goal) return;
      busy = true;
      if (goal ? i && put01[chain[i - 1]] < 0.6 : chain.slice(i + 1).some((n) => put01[n] > 0.6)) return;
      put01[name] = goal ? min(1, put01[name] + dt / 0.55) : max(0, put01[name] - dt / 0.55);
    });
    if (busy) seatParts();
    return busy;
  }
  /** 今の形を目標へ寄せる。rate = 1 でその場で合わせる */
  function ease(rate) {
    let busy = false;
    const near = (from, to) => { if (from === to) return to; busy = true; return rate === 1 || abs(to - from) < 0.002 ? to : from + (to - from) * rate; };
    for (const side of ['batter', 'reso']) {
      const before = busy; busy = false;
      now[side] = now[side].map((v, i) => near(v, state[side][i]));
      if (busy) squeeze(side);
      busy ||= before;
    }
    const before = busy; busy = false;
    now.strain = near(now.strain, state.strain); now.lever = near(now.lever, state.lever ? 1 : 0);
    if (busy) string();
    return busy || before;
  }

  /* 叩いた所と揺れ */
  const plane = new THREE.Plane(), hit = new THREE.Vector3(), caster = new THREE.Raycaster();
  let sway = 0, clock = 0;
  function wobble(dt) {
    if (!sway) return false;
    clock += dt; sway *= Math.exp(-dt * 16);
    if (sway < 0.02) sway = 0;
    // ゆるいヘッドほど、大きくゆっくり揺れる
    const mean = now.batter.reduce((a, b) => a + b, 0) / lugs, loose = parts.batterHoop ? min(1.6, Math.sqrt(TURNS.batter / max(0.4, mean))) : 1.6;
    const { p, rest } = skinned, push = -2.6 * loose * sway * cos(clock * 95 / loose);
    for (let i = 0; i < p.count; i++) { const far = hypot(rest[i * 3], rest[i * 3 + 2]) / 172; if (far < 1) p.setY(i, rest[i * 3 + 1] + push * (1 - far * far)); }
    p.needsUpdate = true;
    return true;
  }
  return {
    kind, object: root, groups, head, size, state, parts,
    touch(ray) {
      if (ray.direction.y >= 0) return null;
      // 打面より少し高いフープの上の面を先に見る
      for (const [y, from, to, how, on] of [[head.center.y + 0.011, 0.1795, rim, 'rim', parts.batterHoop], [head.center.y, 0, 0.1795, 'head', parts.batterHead]]) {
        plane.set(new THREE.Vector3(0, 1, 0), -y);
        if (!on || !ray.intersectPlane(plane, hit)) continue;
        const far = hypot(hit.x, hit.z);
        if (far >= from && far <= to) return { how, at: min(1, far / head.radius), point: hit.clone() };
      }
      return null;
    },
    tune({ batter: a, reso: b, strain, lever } = {}, atOnce = false) {
      const turns = (v) => min(MOST, max(0, v));
      if (a) state.batter = a.map(turns);
      if (b) state.reso = b.map(turns);
      if (strain !== undefined) state.strain = min(1, max(0, strain));
      if (lever !== undefined) state.lever = !!lever;
      if (atOnce) ease(1);
    },
    attach(name, on, atOnce = false) {
      const chain = CHAINS.find((c) => c.includes(name)), i = chain.indexOf(name);
      for (const n of on ? chain.slice(0, i + 1) : chain.slice(i)) if (n !== 'wires' || use.wires) parts[n] = on;
      if (atOnce) { for (const n of chain) put01[n] = parts[n] ? 1 : 0; seatParts(); }
    },
    pick(ray) {
      caster.ray.copy(ray);
      // 見えている物だけを調べる（外した Group も Raycaster は当ててしまう）
      const found = caster.intersectObjects(Object.values(groups).filter((g) => g.visible), true)[0];
      for (let o = found?.object; o; o = o.parent) { const name = Object.keys(HOLDER).find((n) => groups[HOLDER[n]] === o); if (name) return name; }
      return null;
    },
    spot(name, i = 0) {
      const angle = name === 'strainer' ? spec.strainer * RAD : 360 / lugs * (lugAt(i) + 0.5) * RAD, way = name === 'reso' ? -1 : 1, far = name === 'strainer' ? r + 20 : rod;
      const y = name === 'strainer' ? 0 : way * (seat + 14 - PITCH * (now[name][i] - TURNS[name]));
      return { point: new THREE.Vector3(Math.sin(angle) * far, y, cos(angle) * far).multiplyScalar(0.001).add(new THREE.Vector3(0, lift, 0)), angle };
    },
    shake(force) { sway = max(sway, min(1, max(0, force))); clock = 0; },
    tick(dt) { const a = ease(1 - Math.exp(-dt * 14)), b = carry(dt), c = wobble(dt); return a || b || c; },
    dispose() { root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.dispose?.(); } }); stuff.dispose(); root.removeFromParent(); },
  };
}
