/* 楽器の3D: ストラトの裏の、ふたを外したバネの穴。guitar_back.js の backDetails から呼ばれる */
import * as THREE from './toon/vendor/three.module.js';
import { PI, lerp, darker, box, V, rod, outline } from './face_shapes.js';
import { circle } from './guitar_geometry.js';
import { DARK, TORTOISE, TORTOISE_PLAIN, CLEAR_GUARD, guardFinish } from './guitar_paint.js';
import { MM, TREMOLO } from './guitar_rules.js';
import { domeScrew, ballColor } from './guitar_screws.js';
import { curveShape } from './guitar_shapes.js';

/*
 * 寸法は mm。1961年と現行のストラトの裏の写真を、ブロックの幅 71mm を基準に測った
 * x = 高い弦の側が正、y = ブロックの弦の穴の列から、ネックの側が正、深さ = 胴の裏の面から
 */
const BAY = { left: -29, right: 27, top: 104, deep: 16.5 }; // スプリングの穴
const POCKET = { left: -34.2, right: 41.6, top: 5.8, bottom: -18, deep: 30 }; // ブロックの入る深い穴。アームの側へ広い
const BLOCK = { left: -31.3, right: 39.7, top: 3.5, bottom: -9.5, face: 5, high: 41.3 }; // high = 裏から表の板まで（Amplified Parts のビンテージ型の表記 1.625 インチ）
const STEP = 10.5; // 弦の穴とスプリングの間隔
const COIL = { from: 6.4, to: 62, axis: 8, r: 3.6, wire: 0.68, turns: 32 };
const CLAW = { half: 22.7, from: 66, to: 84, deep: 11.6, thick: 1.2, screws: 16.5, long: 44.5 }; // long = 木ネジの長さ（AllParts の表記 1.75 インチ）
const COVER_HOLES = [[-34, 101], [-33, 46], [-31, -23], [42, 103], [43, 32], [43, -23]]; // ふたを留める6本のネジの穴
const LID = { left: -38.5, right: 47.5, bottom: -28.5, top: 109, hole: 4, thick: 2 }; // 裏蓋。86 × 138mm。弦を通す丸い穴が6つ
const GROUND = [74, 12]; // アース線が穴の壁へ入る所の [y, 深さ]
const LIP = 0.7; // 穴の縁の丸み
const NICKEL = '#bab7ae';
const ZINC = '#adb1b1';
const HOOKS = [-2, -1, 0, 1, 2].map((i) => i * STEP); // ツメの舌と、ブロックの穴
const LANES = [HOOKS[0], HOOKS[2], HOOKS[4]]; // スプリングを掛ける所。本数は音の計算（instrument_bend.js の SPRINGS.count）とそろえる

/** 角を丸めた多角形の点。corners = [x, y, 半径]、左回り */
function rounded(corners, steps) {
  return corners.flatMap(([x, y, r], i) => {
    const toward = ([a, b]) => { const l = Math.hypot(a - x, b - y); return [(a - x) / l, (b - y) / l]; };
    const [p, q] = [toward(corners.at(i - 1)), toward(corners[(i + 1) % corners.length])];
    const n = r > 2 ? steps : 2;
    return Array.from({ length: n + 1 }, (_, k) => { // 角は直角だけなので、中心は両側へ r 進んだ点
      const a = (k / n) * PI / 2;
      return [x + r * (p[0] * (1 - Math.sin(a)) + q[0] * (1 - Math.cos(a))), y + r * (p[1] * (1 - Math.sin(a)) + q[1] * (1 - Math.cos(a)))];
    });
  });
}
/** 閉じた輪郭の、点ごとの外向き */
const outward = (ring) => ring.map((_, i) => {
  const [a, c] = [ring.at(i - 1), ring[(i + 1) % ring.length]];
  const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
  return [(c[1] - a[1]) / l, (a[0] - c[0]) / l];
});

/**
 * 寸法はストラトの裏蓋が基準。専用の裏蓋がある形（パシフィカ）は、仕組みをその蓋の大きさに合わせて伸び縮みさせる。
 * 返す fit(x, y) = ストラトの寸法で置いた点（胴の座標）を、この形の位置へ移す
 */
function fitOf(body, y0) {
  const own = body.curves.lids?.find(({ spring }) => spring);
  if (!own) return { y0, x0: 0, sx: 1, sy: 1 };
  const box = new THREE.Box2().setFromPoints(curveShape(own.d, body.curves.scale).getPoints(10));
  const sx = (box.max.x - box.min.x) / ((LID.right - LID.left) * MM), sy = (box.max.y - box.min.y) / ((LID.top - LID.bottom) * MM);
  return { y0: box.min.y - LID.bottom * sy * MM, x0: box.min.x - LID.left * sx * MM, sx, sy };
}
/**
 * バネの穴。body.curves.bridge = 表のブリッジの板 [x, y, 幅, 高さ]
 * outline = 裏の面にあける穴の輪郭、frame = それを囲む四角（どちらも胴の座標）。面は frame の内と外に分けて張る。穴の丸い角の点から、細長い三角形が胴じゅうに伸びるのを防ぐ
 */
export function springBay(body, detail) {
  if (!body.curves?.bridge) return null;
  const u = body.curves.scale / 1000;
  const { y0, x0, sx, sy } = fitOf(body, body.bridge + (TREMOLO.trem.front - 13) * MM); // ブロックの弦の穴の列。板のネックの側の縁から 13mm
  const fit = (x, y) => [x0 + x * sx, y0 + (y - y0) * sy];
  const [b, p] = [BAY, POCKET];
  const ring = rounded([[p.left, p.bottom, 7], [p.right, p.bottom, 7], [p.right, p.top, 6], [b.right, p.top, 1.2], [b.right, b.top, 7], [b.left, b.top, 7], [b.left, p.top, 1.2], [p.left, p.top, 2.5]], detail > 2 ? 6 : 3);
  const out = outward(ring);
  const at = ([x, y]) => fit(x * MM, y0 + y * MM);
  const frame = [[-36.5, -20.5], [44, -20.5], [44, 109], [-36.5, 109]].map(at);
  return { y0, x0, sx, sy, fit, ring, out, frame, outline: ring.map(([x, y], i) => at([x + out[i][0] * LIP, y + out[i][1] * LIP])) };
}

/** ツメのアース線が、つまみの側の壁へ入る所。電装の線（guitar_inside.js）がここから先を引く。back = 裏の面の高さ */
export function clawGround(body, back) {
  const bay = springBay(body, 1);
  return bay && [...bay.fit((BAY.right + 1) * MM, bay.y0 + GROUND[0] * MM), back + GROUND[1] * MM];
}

/** 裏蓋の色と質感。ピックガードと同じ素材にする（番号は gtGuardColor） */
export function lidLook(index, color) {
  return { color, finish: [TORTOISE, TORTOISE_PLAIN].includes(index) ? 'guard:redtortoise' : guardFinish(index, true), clear: index === CLEAR_GUARD };
}
function drawLid(b, y0, back, { color, finish }, metal, detail) {
  const fine = detail > 2;
  const line = rounded([[LID.left, LID.bottom, 6], [LID.right, LID.bottom, 6], [LID.right, LID.top, 6], [LID.left, LID.top, 6]], fine ? 6 : 3);
  const shape = new THREE.Shape(line.map(([x, y]) => new THREE.Vector2(x * MM, y * MM)));
  for (let i = 0; i < 6; i++) shape.holes.push(new THREE.Path().absarc((i - 2.5) * STEP * MM, 0, LID.hole * MM, 0, PI * 2, true));
  // 縁を斜めに落とした板
  b.add(new THREE.ExtrudeGeometry(shape, { depth: (LID.thick - 0.8) * MM, bevelEnabled: true, bevelSize: 0.8 * MM, bevelThickness: 0.8 * MM, bevelOffset: -0.8 * MM, bevelSegments: 1, curveSegments: fine ? 10 : 5 }).translate(0, y0, back - (LID.thick - 0.8) * MM), color, { finish });
  const turned = { ...b, add: (geo, ...rest) => b.add(geo.rotateX(PI), ...rest) }; // 表向きの部品を裏へ返す
  COVER_HOLES.forEach(([x, y], i) => domeScrew(turned, x * MM, -(y0 + y * MM), (LID.thick - 0.1) * MM - back, 2.9 * MM, metal, 0.4 + i * 1.1, detail));
}

/** 穴の中を描く。front = 透視で見るときだけ、胴の表の高さ（木の中に隠れる所まで描き、奥を暗くしない）。lid = 裏蓋（無ければ null）。height(x, y) = 裏の面の高さ、paint(x, y) = 裏の面の色、skin = 塗装の質感 */
export function drawSprings(target, bay, { height: surface, paint: colour, skin, detail, lid: chosen, metal, front = null }) {
  // 中はストラトの寸法のまま組み立てて、出来た部品を fit で移す
  const { x0, sx, sy } = bay;
  const own = sx !== 1 || sy !== 1;
  const b = own ? { ...target, part: (name) => target.part(name), add: (g, ...rest) => target.add(g.translate(0, -bay.y0, 0).scale(sx, sy, 1).translate(x0, bay.y0, 0), ...rest) } : target;
  const height = (x, y) => surface(...bay.fit(x, y)), paint = (x, y) => colour(...bay.fit(x, y));
  const lid = own ? null : chosen; // 専用の蓋がある形は、選ぶ蓋を重ねない
  const fine = detail > 2;
  const back = height(0, bay.y0 + 50 * MM);
  const at = (x, y, deep) => V(x * MM, bay.y0 + y * MM, back + deep * MM);
  /** 点の列の並びに張る面。rows の点 = { at, n: 向き, c: 色 } */
  const sheet = (rows, finish, flip, closed) => {
    const wide = rows[0].length;
    const list = rows.flat();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((p) => p.at.toArray()), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(list.flatMap((p) => p.n), 3));
    const index = [];
    for (let r = 0; r + 1 < rows.length; r++) for (let i = 0; i < wide - (closed ? 0 : 1); i++) {
      const [p, q, s, t] = [r * wide + i, r * wide + (i + 1) % wide, (r + 1) * wide + i, (r + 1) * wide + (i + 1) % wide];
      index.push(...(flip ? [p, q, s, q, t, s] : [p, s, q, q, s, t]));
    }
    g.setIndex(index);
    b.add(g, '#ffffff', { vertex: (i) => list[i].c, finish });
  };
  const shade = (color, k) => color.clone().multiplyScalar(k);

  const inside = window.FaceParts.WOOD_GRAINS.includes(parseInt(skin.slice(5), 10)) ? `inner:${parseInt(skin.slice(5), 10)}` : 'matte'; // 木目の見える胴は、穴の中まで同じ木目（WOOD_GRAINS）
  // 穴の壁。縁を丸め、奥ほど暗くする（部品の影は落ちないので、色で深さを出す）
  const wall = ([grow, deep, tilt, dim]) => bay.ring.map(([x, y], i) => {
    const [nx, ny] = bay.out[i];
    const side = Math.cos(tilt);
    const spot = at(x + nx * grow, y + ny * grow, 0);
    const full = y > POCKET.top + 0.1 ? BAY.deep : POCKET.deep;
    spot.z = height(spot.x, spot.y) + (deep ?? full) * MM;
    return { at: spot, n: [-nx * side, -ny * side, -Math.sin(tilt)], c: shade(paint(spot.x, spot.y), deep === undefined && full > BAY.deep ? 0.05 : dim) };
  });
  const bare = front !== null;
  const shut = lid && !lid.clear && !bare;
  if (!shut) sheet([[LIP, 0, PI / 2, 1], [LIP * 0.3, LIP * 0.3, PI / 4, 0.95], [0, LIP, 0, 0.7]].map(wall), skin, false, true);
  sheet([...(shut ? [] : [[0, LIP, 0, 0.62]]), [0, shut ? 10 : 6, 0, 0.42], [0, undefined, 0, 0.2]].map(wall), inside, false, true); // 中は塗装が薄く、つやが無い。ふたの下では、縁がふたの面にちらついて出ないように深い所から描く
  // 底。壁ぎわを暗くする
  const { left, right, top, deep } = BAY;
  const edge = rounded([[left, POCKET.top, 0.5], [right, POCKET.top, 0.5], [right, top, 7], [left, top, 7]], fine ? 6 : 3);
  const base = (x, y, dim) => { const spot = at(x, y, deep); return { at: spot, n: [0, 0, -1], c: shade(paint(spot.x, spot.y), dim) }; };
  const inner = [[left + 9, 14], [right - 9, 14], [right - 9, top - 9], [left + 9, top - 9]];
  sheet([edge.map(([x, y]) => base(x, y, 0.2)), edge.map(([x, y]) => base(Math.max(left + 9, Math.min(right - 9, x)), Math.max(14, Math.min(top - 9, y)), 0.3))], inside, false, true);
  sheet([[base(...inner[0], 0.3), base(...inner[1], 0.3)], [base(...inner[3], 0.3), base(...inner[2], 0.3)]], inside, false);
  if (!bare) b.add(new THREE.PlaneGeometry(80 * MM, 26 * MM).rotateX(PI).translate(4 * MM, bay.y0 - 6 * MM, back + (POCKET.deep - 0.1) * MM), '#0a0808');

  b.part('bridge');
  // ブロック。弦の玉とスプリングの先が入る穴が並ぶ
  const seat = rounded([[BLOCK.left, BLOCK.bottom, 5], [BLOCK.right, BLOCK.bottom, 5], [BLOCK.right, BLOCK.top, 5], [BLOCK.left, BLOCK.top, 5]], fine ? 5 : 3);
  const facing = outward(seat);
  const steel = new THREE.Color('#9fa1a0');
  // トレモロの台に付いたブロックは台と一緒に傾き、スプリングは、ツメの側が止まったまま端が引かれる
  const tilts = Boolean(TREMOLO[target.hinge?.kind]);
  const moving = (role, draw, more) => (tilts ? target.moving(role, draw, more) : draw());
  const tall = bare ? Math.min(BLOCK.high, (front - back) / MM - BLOCK.face) : 24;
  moving('rock', () => {
  if (!shut) sheet((bare ? [[-0.6, 0, PI / 2, 1], [0, 0.6, 0, 0.9], [0, tall, 0, 0.8]] : [[-0.6, 0, PI / 2, 1], [0, 0.6, 0, 0.5], [0, 10, 0, 0.15], [0, tall, 0, 0.05]]).map(([grow, more, tilt, dim]) => seat.map(([x, y], i) => ({
    at: at(x + facing[i][0] * grow, y + facing[i][1] * grow, BLOCK.face + more), n: [facing[i][0] * Math.cos(tilt), facing[i][1] * Math.cos(tilt), -Math.sin(tilt)], c: shade(steel, dim),
  }))), 'metal', true, true);
  const top2d = new THREE.Shape(seat.map(([x, y], i) => new THREE.Vector2(x - facing[i][0] * 0.6, -(y - facing[i][1] * 0.6))));
  const strings = Array.from({ length: 6 }, (_, i) => (i - 2.5) * STEP);
  for (const x of strings) top2d.holes.push(new THREE.Path().absarc(x, 0, 2.3, 0, PI * 2, true));
  b.add(new THREE.ShapeGeometry(top2d, fine ? 6 : 3).rotateX(PI).scale(MM, MM, MM).translate(0, bay.y0, back + BLOCK.face * MM), '#9fa1a0', { finish: 'metal' });
  for (const x of HOOKS) if (!LANES.includes(x)) b.add(circle(1.15 * MM, 0, 0, 0, 10).rotateX(PI).translate(x * MM, bay.y0 + 1.8 * MM, back + (BLOCK.face - 0.05) * MM), '#0a0808'); // スプリングを掛けていない穴
  for (const [i, x] of strings.entries()) {
    const hole = Array.from({ length: fine ? 12 : 6 }, (_, i) => { const a = i / (fine ? 6 : 3) * PI; return [Math.cos(a), Math.sin(a)]; });
    sheet([[0, 0.45], [4, 0.1]].map(([more, dim]) => hole.map(([c, s]) => ({ at: at(x + c * 2.3, s * 2.3, BLOCK.face + more), n: [-c, -s, 0], c: shade(steel, dim) }))), 'metal', false, true);
    b.add(circle(2.3 * MM, 0, 0, 0, 10).rotateX(PI).translate(x * MM, bay.y0, back + (BLOCK.face + 4) * MM), '#0a0808');
    const ball = [[1.2, -1.6], [1.8, -1.1], [1.1, 0], [1.8, 1.1], [1.2, 1.6]].map(([w, h]) => new THREE.Vector2(w * MM, h * MM)); // 弦の玉。糸巻きの形
    b.add(new THREE.LatheGeometry(ball, fine ? 8 : 5).rotateZ(PI / 2).translate(x * MM, bay.y0, back + (BLOCK.face + 2.4) * MM), ballColor(i, strings.length), { finish: 'metal' });
  }
  });

  if (lid) b.part('lid');
  if (lid) drawLid(b, bay.y0, back, lid, metal, detail);
  if (shut) return; // 蓋の丸い穴からは、ブロックしか見えない
  b.part('bridge');

  // ツメ。底に寝た板と、ネジで引く立った板の L 字。先の5つの舌を起こして、スプリングの輪を掛ける
  const { half, from, to, thick } = CLAW;
  b.add(box(half * 2 * MM, (to - from) * MM, thick * MM, at(0, (from + to) / 2, CLAW.deep + thick / 2)), darker(ZINC, 0.12), { finish: 'metal' });
  const high = CLAW.deep + thick - 1.8; // 立った板の高さ
  const upright = outline(rounded([[-half, 0, 0.3], [half, 0, 0.3], [half, high, 4], [-half, high, 4]], fine ? 5 : 2).map(([x, y]) => [x * MM, y * MM]), false);
  b.add(new THREE.ExtrudeGeometry(upright, { depth: thick * MM, bevelEnabled: fine, bevelSize: 0.25 * MM, bevelThickness: 0.25 * MM, bevelOffset: -0.25 * MM, bevelSegments: 1 }).rotateX(-PI / 2).translate(0, bay.y0 + (to - thick) * MM, back + (CLAW.deep + thick) * MM), ZINC, { finish: 'metal' });
  const tab = [[1, 12.2], [-0.3, 11.9], [-0.7, 10.4], [-0.6, 8], [0.2, 6.4], [1.8, 5.8], [3, 6.6]]; // 舌の横から見た形 [y, 深さ]
  const pipe = (points, r, steps, color, finish) => b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => at(...p))), steps, r * MM, fine ? 5 : 4, false), color, { finish });
  for (const x of HOOKS) {
    for (const [near, turn] of [[-0.35, true], [0.35, false]]) { // 舌の外と内の面
      sheet(tab.map(([y, z], i) => {
        const [p, q] = [tab[Math.max(0, i - 1)], tab[Math.min(tab.length - 1, i + 1)]];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const [ny, nz] = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
        const s = near < 0 ? 1 : -1;
        return [-1.9, 1.9].map((w) => ({ at: at(x + w, from + 0.6 + y + ny * 0.35 * s, z + nz * 0.35 * s), n: [0, ny * s, nz * s], c: new THREE.Color(ZINC) }));
      }), 'metal', !turn);
    }
  }

  // スプリング。針金の外側の面だけを、らせんに沿って張る。すき間からは暗い芯が見える
  const steelLight = new THREE.Color(NICKEL);
  const { axis, r, wire, turns } = COIL;
  const round = fine ? 7 : 5; // 見える側（手前の 250 度）の分け方
  const pitch = (COIL.to - COIL.from) / turns;
  for (const x of LANES) moving('line', () => {
    for (let k = 0; k < turns; k++) {
      sheet([-1.25, 0, 1.25].map((phi) => Array.from({ length: round + 1 }, (_, i) => {
        const a = (i / round - 0.5) * (250 / 180) * PI; // 0 = 手前
        const [s, c] = [Math.sin(a), Math.cos(a)];
        const out = r + wire * Math.cos(phi);
        const y = COIL.from + pitch * (k + 0.5 + a / (PI * 2)) + wire * Math.sin(phi);
        return { at: at(x + s * out, y, axis - c * out), n: [s * Math.cos(phi), Math.sin(phi), -c * Math.cos(phi)], c: shade(steelLight, (phi ? 0.5 : 1) * lerp(0.45, 1, Math.max(0, (c + 0.6) / 1.6))) };
      })), 'metal', true);
    }
    b.add(rod(at(x, COIL.from + 0.5, axis), at(x, COIL.to - 0.5, axis), (r - 0.1) * MM, 5), '#0a0908', { finish: 'matte' });
    const ring = new THREE.TorusGeometry(3.4 * MM, wire * MM, fine ? 5 : 4, fine ? 14 : 8);
    b.add(ring.translate(x * MM, bay.y0 + 65.2 * MM, back + axis * MM), NICKEL, { finish: 'metal' }); // 舌に掛かる輪
    pipe([[x + 2.9, 7.4, axis - 2.4], [x + 2.1, 4.6, 4.3], [x + 0.7, 2.5, 3.9], [x, 1.9, 4.6], [x, 1.8, 7]], wire, fine ? 7 : 5, NICKEL, 'metal'); // ブロックの穴へ折れて入る先
    b.add(circle(1.15 * MM, 0, 0, 0, 10).rotateX(PI).translate(x * MM, bay.y0 + 1.8 * MM, back + (BLOCK.face - 0.05) * MM), '#0a0808');
  }, { low: [x * MM * sx + x0, bay.fit(0, bay.y0 + COIL.from * MM)[1], back + axis * MM], nut: [0, bay.fit(0, bay.y0 + 65.2 * MM)[1], 0] });

  // ツメを引く長い木ネジ。頭はスプリングの側を向く
  const depth = 6.4;
  for (const s of [-1, 1]) {
    const x = s * CLAW.screws;
    const lathe = (line, sides) => b.add(new THREE.LatheGeometry(line.map(([w, h]) => new THREE.Vector2(w * MM, h * MM)), sides).translate(x * MM, bay.y0, back + depth * MM), NICKEL, { finish: 'metal' });
    const base = to - thick;
    lathe([[0, base - 2.5], [1.6, base - 2.3], [3.1, base - 1.4], [3.9, base], [3.9, base + 0.1]], fine ? 16 : 8);
    for (const [w, h] of [[4, 0.9], [0.9, 4]]) b.add(box(w * MM, 0.8 * MM, h * MM, at(x, base - 2.2, depth)), DARK);
    const end = bare ? base + CLAW.long : top + 0.4; // 透視では、木に入った先まで
    const threads = !fine ? 0 : bare ? Math.floor((end - to - 5) / 2.2) : 8;
    lathe([[1.5, to], [1.5, to + 2], ...Array.from({ length: threads }, (_, i) => [[1.15, to + 2.4 + i * 2.2], [1.95, to + 3.5 + i * 2.2]]).flat(), ...(bare ? [[1.3, end - 2.5], [0, end]] : [[1.3, end]])], fine ? 7 : 6);
  }

  // アース線。ツメにはんだで付き、配線の穴のある側の壁へ入る
  b.add(new THREE.SphereGeometry(2 * MM, 8, 5).scale(1, 1, 0.55).translate(-1 * MM, bay.y0 + 76 * MM, back + CLAW.deep * MM), '#b7b9bb', { finish: 'metal' });
  pipe([[-1, 76, CLAW.deep - 0.9], [4, 77.5, 9.4], [12, 74, 9.2], [20, 72.5, 10.2], [right + 1, ...GROUND]], 0.8, fine ? 12 : 6, '#1b1a1c', 'plastic');

  b.part('body');
  if (!lid) for (const [x, y] of COVER_HOLES) {
    const spot = at(x, y, 0);
    const z = height(spot.x, spot.y);
    b.add(circle(2 * MM, 0, 0, 0, 12).rotateX(PI).translate(spot.x, spot.y, z - 0.0002), `#${shade(paint(spot.x, spot.y), 0.45).getHexString()}`, { finish: skin });
    b.add(circle(1.3 * MM, 0, 0, 0, 10).rotateX(PI).translate(spot.x, spot.y, z - 0.0003), '#120c08');
  }
}
