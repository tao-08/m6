/*
 * =====================================================================
 *  assets/guitar_pocket.js — ネックの差し込み口（楽器工房）
 * =====================================================================
 *  ほかの穴は胴の面をくり抜かずに見せる（instrument_stage.js）が、差し込み口は胴の端まで抜けて横からも見えるので、胴の面を実際に切り取る。
 *  実物と同じく、壁があるのは胴が続いている側だけ。カッタウェイの側は、底の板がそのまま胴の端になる。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { builder } from './face_shapes.js';
import { spans, toEdge, topFace } from './guitar_geometry.js';
import { MM } from './guitar_rules.js';
import { roundRect, within } from './guitar_inside.js';

const LIP = 4 * MM; // 壁がこれより薄くなる所は、壁を残さない
export const CORNER = 5 * MM; // 奥の角の丸み
const DEEP = 18 * MM; // 壁の色が、底の暗さから明るくなるまでの高さ

/** 接着するネックの穴の奥の端。lip = フロントのピックアップの穴の、ネック側の縁。間の木が 10mm より薄くなる形は、壁を残さずピックアップの穴とつなぐ（小さいピックアップに替えたレスポールでは 3mm だけ残っていた） */
export const glueFoot = (foot, lip) => (foot > lip - 14 * MM && foot - lip < 10 * MM ? lip - 14 * MM : foot);

/**
 * 切り取る形。cuts = 上から見た凸の形の一覧。1つの形は、内側が正になる線 { nx, ny, c, wall 切り口に壁を張るか, top 壁を張る一番上の y } の集まり。
 * ring = 上から見た輪郭（胴の外まで伸ばしてある）、floor = 底の輪郭
 */
export function pocketPlan({ half, foot, end, level, outer, bolted }, wood, bolts, bed) {
  const high = end + 0.03;
  const corner = roundRect(0, (foot + high) / 2, half * 2, high - foot, CORNER, 0, 6).slice(14); // 左下と右下の角
  /** 片側の壁が無くなる高さ。胴の端から下へたどり、胴が横へ広がる所で止める */
  const openAt = (s) => {
    let from = Infinity;
    for (let y = high; y > foot + CORNER; y -= 0.5 * MM) {
      const edge = Math.min(...spans(outer, 1, y).map((x) => x * s).filter((x) => x > 0));
      if (edge === Infinity) continue;
      if (edge > half + LIP) break;
      from = y;
    }
    return from;
  };
  const [left, right] = bolted ? [openAt(-1), openAt(1)] : [Infinity, Infinity];
  const far = half + LIP + 2 * MM;
  const flank = (s, y) => (y < high ? [[s * half, y], [s * far, y], [s * far, high]] : [[s * half, high]]);
  const ring = [...flank(-1, left).reverse(), ...corner, ...flank(1, right)];
  const main = [[-half, high], ...corner, [half, high]];
  const cuts = [[-1, left], [1, right]].filter(([, y]) => y < high).map(([s, y]) => [
    { nx: s, ny: 0, c: -half }, { nx: -s, ny: 0, c: far }, { nx: 0, ny: 1, c: -y, wall: true },
  ]);
  cuts.push(main.slice(1).map(([x, y], i, { length }) => {
    const [px, py] = main[i];
    const top = i === 0 ? left : i === length - 1 ? right : Infinity; // 左右の壁は、この高さまで
    const long = Math.hypot(x - px, y - py);
    const [nx, ny] = [-(y - py) / long, (x - px) / long];
    return { nx, ny, c: -(nx * px + ny * py), wall: true, top };
  }));
  return { cuts, ring, floor: within(ring, outer) || ring, level, wood, bolts, half, foot, bed };
}

/**
 * 胴の面から、切り取る形の中で底より高い所を除く。owned(面の番号の先頭) = 胴の面か。
 * 返り値 { body: 切り口に沿って割った胴の面（userData.gone = 元の面のうち、出さないものの番号）, open: 底と壁 }
 */
export function cutPocket(geometry, owned, { cuts, ring, floor, level, wood, bolts, half, foot, bed }) {
  const names = Object.keys(geometry.attributes);
  const size = names.map((name) => geometry.attributes[name].itemSize);
  const at = names.indexOf('position');
  const place = size.slice(0, at).reduce((sum, n) => sum + n, 0);
  const read = (i) => names.flatMap((name, k) => Array.from({ length: size[k] }, (_, n) => geometry.attributes[name].getComponent(i, n)));
  const side = ({ nx, ny, c, floor: up }, v) => (up ? v[place + 2] - level : nx * v[place] + ny * v[place + 1] + c);
  const all = cuts.map((planes) => [...planes, { floor: true }]);
  const [gone, groups, made, walls] = [new Set(), new Map(), [], []];
  const xs = ring.map(([x]) => x);
  const [west, east, south] = [Math.min(...xs), Math.max(...xs), Math.min(...ring.map(([, y]) => y))];
  const { array } = geometry.index;
  const { position } = geometry.attributes;
  for (const { start, count, materialIndex } of geometry.groups) for (let i = start; i < start + count; i += 3) {
    const [a, b, c] = [array[i], array[i + 1], array[i + 2]];
    if (!owned(a)) continue;
    if (Math.max(position.getY(a), position.getY(b), position.getY(c)) < south || Math.max(position.getZ(a), position.getZ(b), position.getZ(c)) < level) continue;
    if (Math.max(position.getX(a), position.getX(b), position.getX(c)) < west || Math.min(position.getX(a), position.getX(b), position.getX(c)) > east) continue;
    let left = [[a, b, c].map(read)];
    let cut = false;
    for (const planes of all) {
      const next = [];
      for (const piece of left) {
        const kept = [];
        let inner = piece;
        for (const plane of planes) {
          const [inside, outside] = split(inner, (v) => side(plane, v));
          if (outside.length > 2) kept.push(outside);
          inner = inside;
          if (inner.length < 3) break;
        }
        if (inner.length < 3) { next.push(piece); continue; }
        cut = true;
        next.push(...kept);
        inner.forEach((v, n) => { // 切り口の辺から、底まで壁を下ろす
          const w = inner[(n + 1) % inner.length];
          const plane = planes.find((q) => q.wall && Math.abs(side(q, v)) < 1e-7 && Math.abs(side(q, w)) < 1e-7);
          if (plane && Math.hypot(v[place] - w[place], v[place + 1] - w[place + 1]) > 1e-6) walls.push([plane, v.slice(place, place + 3), w.slice(place, place + 3)]);
        });
      }
      left = next;
    }
    if (!cut) continue;
    gone.add(i);
    const list = groups.get(materialIndex) || groups.set(materialIndex, []).get(materialIndex);
    for (const piece of left) for (let n = 2; n < piece.length; n++) list.push(piece[0], piece[n - 1], piece[n]);
  }
  const body = new THREE.BufferGeometry();
  for (const [materialIndex, list] of groups) { body.addGroup(made.length, list.length, materialIndex); for (const v of list) made.push(v); }
  let from = 0;
  names.forEach((name, k) => {
    const { array: old, normalized } = geometry.attributes[name];
    const values = new old.constructor(made.length * size[k]);
    const attribute = new THREE.BufferAttribute(values, size[k], normalized);
    made.forEach((v, i) => { for (let n = 0; n < size[k]; n++) attribute.setComponent(i, n, v[from + n]); });
    body.setAttribute(name, attribute);
    from += size[k];
  });
  body.setIndex(made.map((_, i) => i));
  body.userData = { gone, finishes: geometry.userData.finishes };

  const open = builder();
  const tone = (k) => new THREE.Color(wood).multiplyScalar(k);
  topFace(open, floor, 0.006, () => level, (x, y) => tone(0.4 + 0.3 * Math.min(1, toEdge(ring, x, y) / 0.012)), 'matte');
  if (walls.length) {
    const [spot, normal, colors] = [[], [], []];
    const cut = (list) => (!bed ? list : list.flatMap(([plane, v, w]) => { // ピックアップの穴の中に入る所の壁は、その底の高さまで
      const parts = (v[1] - bed.edge) * (w[1] - bed.edge) < 0 ? (() => { const t = (bed.edge - v[1]) / (w[1] - v[1]), m = v.map((n, k) => n + (w[k] - n) * t); return [[v, m], [m, w]]; })() : [[v, w]];
      return parts.map((ends) => [plane, ...((ends[0][1] + ends[1][1]) / 2 < bed.edge ? ends.map((q) => [q[0], q[1], Math.min(q[2], bed.level)]) : ends)]);
    }));
    for (const [{ nx, ny, top = Infinity }, ...ends] of cut(walls)) {
      if (ends.every((q) => q[1] >= top)) continue;
      const [v, w] = ends.map((q, i) => { // top をまたぐ辺は、そこで切る
        const other = ends[1 - i];
        return q[1] > top ? q.map((n, k) => n + (other[k] - n) * (q[1] - top) / (q[1] - other[1])) : q;
      });
      const corners = [v, w, [w[0], w[1], level], v, [w[0], w[1], level], [v[0], v[1], level]];
      // 面の表が、差し込み口の内側を向くようにそろえる
      if ((w[1] - v[1]) * nx - (w[0] - v[0]) * ny > 0) corners.reverse();
      for (const q of corners) {
        spot.push(...q);
        // 角の丸みでは、光り方もなめらかにつなぐ
        const [dx, dy] = [Math.sign(q[0]) * (half - CORNER) - q[0], foot + CORNER - q[1]];
        const long = Math.hypot(dx, dy);
        const round = Math.abs(q[0]) > half - CORNER && dy > 0 && Math.abs(q[0]) < half + 1e-6;
        normal.push(...(round ? [dx / long, dy / long, 0] : [nx, ny, 0]));
        colors.push(tone(0.42 + 0.43 * (q[2] - level) / DEEP)); // 面が重なる所でも同じ色になるように、高さだけで決める
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(spot, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    open.add(g, '#ffffff', { vertex: (i) => colors[i] });
  }
  for (const [x, y] of bolts) open.add(new THREE.CircleGeometry(2.37 * MM, 16).translate(x, y, level + 0.0002), '#2a1d10');
  return { body, open: open.build() };
}

/** 多角形を線で分ける。[正の側, 負の側] */
function split(piece, far) {
  const [plus, minus] = [[], []];
  const d = piece.map(far).map((v) => (Math.abs(v) < 1e-8 ? 0 : v));
  if (d.every((v) => v >= 0)) return [piece, minus];
  if (d.every((v) => v <= 0)) return [plus, piece];
  piece.forEach((v, i) => {
    const [n, e] = [(i + 1) % piece.length, d[i]];
    if (e >= 0) plus.push(v);
    if (e <= 0) minus.push(v);
    if (e * d[n] < 0) {
      const t = e / (e - d[n]);
      const mid = v.map((q, k) => q + (piece[n][k] - q) * t);
      plus.push(mid);
      minus.push(mid);
    }
  });
  return [plus, minus];
}
