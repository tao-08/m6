/*
 * 部品を付ける動き（bolt・screws・peg・bridge・nut・bind）が分け合う道具: 部品の切り出し、ネジが落ちてきて締まる動き、ドライバー
 * 切り出しは、部品の形を「つながった面のかたまり」に分けて、大きさと位置で見分ける
 */
import * as THREE from './toon/vendor/three.module.js';
import { MM } from './guitar_rules.js';
import { threads } from './guitar_screws.js';
import { clusters, during, group, mesh, paint, picker, smooth, steel, turned } from './instrument_fx_bench.js';

/**
 * 部品を、自分で動かせるかたまりに分ける。元の部品は隠す。まだ出していない部品なら null
 * 返り値 { geometry, list: clusters(), make(かたまりの一覧) → mesh, release() }
 */
export function take(fx, name) {
  const pieces = fx.pieces(name);
  if (!pieces.length || !pieces[0].mesh.userData.seen) return null;
  const { geometry } = fx.part(name);
  for (const { mesh: piece } of pieces) piece.visible = false;
  const maker = picker(geometry, pieces[0].mesh.material, fx.props);
  return { geometry, list: clusters(geometry), make: (found) => maker.pick(found.flatMap((one) => one.faces)), release: maker.release };
}

const flat = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** 近くにあるかたまりを1つにまとめる */
export function nearby(list, apart, deep = 6) {
  const found = [];
  for (const one of list.toSorted((a, b) => b.size.x * b.size.y - a.size.x * a.size.y)) {
    const home = found.find((g) => flat(g.center, one.center) < apart * MM && Math.abs(g.center.z - one.center.z) < deep * MM);
    if (home) home.parts.push(one);
    else found.push({ center: one.center, size: one.size, parts: [one] });
  }
  return found;
}
/** ネジの頭（と、その上の溝）。wide = 頭の直径の上限（mm） */
export const isHead = (wide) => (one) => one.size.x < wide * MM && one.size.y < wide * MM && one.size.z < 3 * MM;

const FALL = 420; // 落ちてくるまで
const EACH = 110; // 次のネジが落ち始めるまで
const RAISE = 11; // 締める前に浮いている高さ（mm）

/** 先が原点、軸が +z のプラスドライバー。寸法はよくある 2番（軸 6mm、全長 210mm）を短めにしたもの */
export function driver(parent) {
  const g = group(parent);
  mesh(turned([[0, 0], [1.2, 1.4], [3, 6], [3, 70]]), steel('#b6bac2'), g);
  for (const turn of [0, Math.PI / 2]) mesh(new THREE.BoxGeometry(5 * MM, 1.1 * MM, 6 * MM).rotateZ(turn).translate(0, 0, 5 * MM), steel('#8f939b'), g);
  mesh(turned([[3, 68], [6.5, 72], [8, 80], [12, 88], [12.5, 150], [9, 160], [0, 161]], 8), paint('#f0b429', 0.4), g);
  mesh(turned([[12.7, 108], [12.7, 118]], 8), paint('#26272b', 0.5), g);
  return g;
}

/** 木ネジの軸（長さ 15mm、先が -z）。頭の下の面が原点。top = 軸の上の端の形 [[半径, z]…] */
export function woodScrew(parent, top = [[1.5, 0]]) {
  mesh(turned([[0, -15], [1.5, -12], ...top], 10), steel(), parent);
  for (let k = 0; k < 6; k++) mesh(turned([[1.5, -11 + k * 1.8], [2.3, -10.4 + k * 1.8], [1.5, -9.8 + k * 1.8]], 10), steel(), parent);
}

/**
 * ネジが上から少しずつずれて落ちてきて、ドライバーで1本ずつ締まる。
 * fine = 細かいネジ山の付いた軸にする（ピックアップのネジ）。screws = nearby() のまとまり、part = take() の返り値、from = 始まる時刻。返り値 { length, frame(t) }
 */
export function screwing(fx, part, screws, { from = 0, noise, fine = false }) {
  const turn = Math.min(300, 2600 / Math.max(1, screws.length));
  const rows = screws.toSorted((a, b) => b.center.y - a.center.y || a.center.x - b.center.x);
  const list = rows.map((screw, i) => {
    const side = screw.center.z < 0 ? -1 : 1; // 裏のネジは、裏へ向いて締まる
    const top = Math.max(...screw.parts.map((one) => side * one.box[side > 0 ? 'max' : 'min'].z)) * side;
    const holder = group(fx.props);
    holder.add(part.make(screw.parts));
    // 胴の中に入る軸。頭が沈むと、胴に隠れる
    const shank = group(holder);
    shank.position.set(screw.center.x, screw.center.y, screw.center.z);
    shank.scale.z = side;
    if (fine) mesh(turned(threads(1.25, 20), 10), steel(), shank);
    else woodScrew(shank);
    holder.visible = false;
    return { holder, screw, side, top, fall: from + EACH * i };
  });
  const tool = driver(fx.props);
  const begin = from + EACH * (list.length - 1) + FALL + 120;
  const length = begin + turn * list.length + 200;
  const heard = new Set();
  const once = (key, act) => { if (!heard.has(key)) { heard.add(key); act(); } };
  return {
    length,
    frame(t) {
      list.forEach(({ holder, side, fall }, i) => {
        const k = during(t, fall, FALL);
        const sunk = smooth(during(t, begin + turn * i + turn * 0.25, turn * 0.65));
        const hop = k < 1 ? 0 : 2.5 * Math.max(0, Math.sin(Math.PI * during(t, fall + FALL, 110)));
        holder.visible = t >= fall;
        holder.position.set(0, (1 - k * k) * 130 * MM, side * (RAISE * (1 - sunk) + hop + (1 - k * k) * 50) * MM);
        if (k >= 1) once(`f${i}`, () => noise.tap(3400 + 120 * (i % 5), 520, 0.14));
        if (t >= begin + turn * i + turn * 0.25) once(`d${i}`, () => noise.rub(turn * 0.0006, 900, 0.11));
      });
      const i = Math.floor((t - begin) / turn);
      tool.visible = t >= begin - 160 && t < length - 60;
      if (!tool.visible) return;
      const n = Math.max(0, Math.min(list.length - 1, i));
      const now = list[n];
      const last = list[Math.max(0, n - 1)];
      const k = during(t, begin + turn * n, turn * 0.25);
      const sunk = smooth(during(t, begin + turn * n + turn * 0.25, turn * 0.65));
      const spot = (one, high) => new THREE.Vector3(one.screw.center.x, one.screw.center.y, one.top + one.side * high * MM);
      const at = spot(last, 0).lerp(spot(now, RAISE * (1 - sunk)), n ? smooth(k) : 1);
      const lift = n ? 22 * Math.sin(Math.PI * smooth(k)) : 40 * (1 - smooth(during(t, begin - 160, 160)));
      tool.position.set(at.x, at.y, at.z + now.side * (lift + 90 * smooth(during(t, length - 200, 140))) * MM);
      tool.rotation.set(now.side > 0 ? 0 : Math.PI, 0, sunk * Math.PI * 4);
    },
  };
}
