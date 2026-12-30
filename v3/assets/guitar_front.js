/* 楽器の3D: 胴の表（f字孔・アーチトップ）。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { lerp, PI } from './face_shapes.js';
import { simplify, topFace, smooth, spans, softEdge, toEdge, underLine } from './guitar_geometry.js';
import { inset, within } from './guitar_inside.js';
import { sampled } from './guitar_body.js';
import { ARCH_CARVE, ARCH_EDGE } from './guitar_rules.js';
import { curveShape } from './guitar_shapes.js';

/** f字孔の輪郭。先の丸は、つながっていれば1つの形にまとめる（穴どうしが重なると面を張れない）。k = 絵の縮尺、squeeze = 中央へ寄せる割合 */
export function holeOutlines({ paths, dots = [] }, k, squeeze, detail) {
  const inside = (poly, [x, y]) => poly.reduce((hit, [ax, ay], i) => { const [bx, by] = poly[(i + 1) % poly.length]; return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !hit : hit; }, false);
  const list = paths.map((d) => {
    const points = curveShape(d, k).getPoints(detail > 2 ? 20 : detail > 1 ? 8 : 4).map((v) => [v.x * squeeze, v.y]);
    return points.flatMap((a, i) => { // 丸との境が分かるように細かく割る
      const b = points[(i + 1) % points.length];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.001);
      return Array.from({ length: n }, (_, j) => [lerp(a[0], b[0], j / n), lerp(a[1], b[1], j / n)]);
    });
  });
  const round = detail > 2 ? 24 : 14; // 丸1周の分割
  for (const [dx, dy, dr] of dots) {
    const [x, y, r] = [dx * k * squeeze / 1000, -dy * k / 1000, dr * k / 1000];
    const on = (t) => [x + r * Math.cos(t), y + r * Math.sin(t)];
    const covered = (q) => Math.hypot(q[0] - x, q[1] - y) < r;
    const i = list.findIndex((path) => path.some(covered));
    if (i < 0) { list.push(Array.from({ length: round }, (_, j) => on(j / round * 2 * PI))); continue; }
    const path = list[i];
    // 丸の外に残る、一番長い続き
    let best = [];
    path.forEach((q, from) => {
      if (covered(q) || !covered(path[(from + path.length - 1) % path.length])) return;
      const run = [];
      for (let j = 0; j < path.length && !covered(path[(from + j) % path.length]); j++) run.push(path[(from + j) % path.length]);
      if (run.length > best.length) best = run;
    });
    const angle = ([qx, qy]) => Math.atan2(qy - y, qx - x);
    const start = angle(best.at(-1));
    const ahead = ((angle(best[0]) - start) % (2 * PI) + 2 * PI) % (2 * PI);
    const turn = inside(path, on(start + ahead / 2)) ? ahead - 2 * PI : ahead; // 輪郭の外を回る向き
    const n = Math.ceil(Math.abs(turn) / (2 * PI / round));
    list[i] = [...best, ...Array.from({ length: n - 1 }, (_, j) => on(start + turn * (j + 1) / n))];
  }
  const fine = detail > 2 ? 0.00009 : detail > 1 ? 0.00012 : 0.0005;
  return list.map((path) => {
    const half = path.length >> 1;
    return [...simplify(path.slice(0, half + 1), fine).slice(0, -1), ...simplify([...path.slice(half), path[0]], fine).slice(0, -1)];
  });
}
export const PAINT_LIFT = 0.0004; // 胴の表に塗った線や絵を、ちらつかない分だけ上に置く
/**
 * あけた穴と、その奥の空洞。板の厚みの断面と、穴からのぞく裏板・側板・中央の木を描く。
 * height(x, y) = 胴の表の高さ、floor = 裏板の内側の高さ、wood = 中の木の色、middle = 中央の木の半分の幅、fine = 網目の細かさ
 */
export function holePocket(b, outline, height, { poly, floor, wood, middle, fine }) {
  const wall = (ring, top, bottom, tone) => { // ring に沿った壁。tone(x, y, 下端か) = 色
    const [list, colors] = [[], []];
    ring.forEach(([x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length];
      for (const [px, py, low] of [[x, y, 0], [nx, ny, 0], [nx, ny, 1], [x, y, 0], [nx, ny, 1], [x, y, 1]]) {
        list.push(px, py, low ? bottom(px, py) : top(px, py));
        colors.push(tone(px, py, low));
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    b.add(g, '#ffffff', { vertex: (i) => colors[i], finish: 'matte' });
  };
  const base = new THREE.Color(wood);
  wall(outline, (x, y) => height(x, y) + PAINT_LIFT, (x, y) => height(x, y) - 0.004, () => base.clone()); // 縁の線の高さから
  // 空洞。穴の内側の端の近くから胴の縁まで。隣の部品の穴とは分ける
  const xs = outline.map(([x]) => x);
  const ys = outline.map(([, y]) => y);
  const side = Math.sign(xs[0] + xs[xs.length >> 1]) || 1;
  const near = Math.min(Math.min(...xs.map((x) => x * side)) - 0.006, middle);
  const [low, high] = [Math.min(...ys) - 0.035, Math.max(...ys) + 0.035];
  const box = [[near, (low + high) / 2], [near, low], [0.4, low], [0.4, high], [near, high]].map(([x, y]) => [x * side, y]);
  const room = within(box, inset(poly, 0.01));
  if (!room) return;
  /** 光の届き方。左上から差すので、床の明るい所は穴の形のまま右下へずれ、離れるほど暗い */
  const cast = outline.map(([x, y]) => [x + 0.005, y - 0.006]);
  const light = (x, y) => {
    const d = toEdge(cast, x, y) * (underLine(cast, x, y) ? 1 : -1);
    return d > 0 ? 0.6 + 0.4 * Math.min(1, d / 0.006) : 0.6 * Math.exp(d / 0.009);
  };
  const ring = room.flatMap(([x, y], i) => { // 壁の色の変わり目が出るように割る
    const [nx, ny] = room[(i + 1) % room.length];
    const n = Math.max(1, Math.ceil(Math.hypot(nx - x, ny - y) / 0.02));
    return Array.from({ length: n }, (_, k) => [lerp(x, nx, k / n), lerp(y, ny, k / n)]);
  });
  const seen = (x, y) => underLine(outline, x, y) || toEdge(outline, x, y) < fine; // 正面から見える所だけ細かく
  topFace(b, room, fine, () => floor, (x, y) => base.clone().multiplyScalar(0.06 + 0.42 * light(x, y)), 'matte', [0.03, seen]);
  wall(ring, (x, y) => height(x, y) - 0.004, () => floor, (x, y, down) => base.clone().multiplyScalar(0.07 + (down ? 0.3 : 0.16) * light(x, y)));
}
/**
 * アーチトップの高さ。x = 0 を頂点に、その高さの胴の幅いっぱいへなめらかに下げ、縁でなじませる。
 * 幅は左右別に取り、くびれや角で急に変わらないようにならす
 */
export function archDome(poly, top, inner, run, carved) {
  // run がなければ中心が頂点の丸い山。あれば、縁から run の幅をほぼ直線で立ち上げ、内側は緩い天面にする（頂点は中心線のまま）
  const a = 0.3; // 斜面の両端を丸める割合
  const ramp = (t) => { const k = Math.max(0, Math.min(1, t)); return k < a ? k * k / (2 * a * (1 - a)) : k > 1 - a ? 1 - (1 - k) ** 2 / (2 * a * (1 - a)) : (k - a / 2) / (1 - a); };
  // carved は、縁からすぐ立ち上げて、角の先も両側の縁から盛り上げる形
  const rise = (d) => 1 - (1 - Math.max(0, Math.min(1, d / ARCH_CARVE))) ** 3;
  const cross = carved
    ? (u, d) => 0.6 * rise(d) + 0.4 * (1 - u * u) * smooth(d / 0.04)
    : run
    ? (u, d) => 0.86 * ramp(d / run) + 0.14 * (1 - u * u) * smooth(d / 0.04)
    : (u, d) => (1 - u * u) ** 1.2 * smooth(d / ARCH_EDGE);
  const ys = poly.map(([, y]) => y);
  const [low, high] = [Math.min(...ys), Math.max(...ys)];
  const ROWS = 96;
  const step = (high - low) / ROWS;
  const sides = [-1, 1].map((side) => {
    const raw = Array.from({ length: ROWS + 1 }, (_, i) => Math.max(0.02, ...spans(poly, 1, low + step * (i + 0.001)).map((x) => x * side)));
    const ease = (list) => list.map((_, i) => { let sum = 0; for (let k = -6; k <= 6; k++) sum += list[Math.max(0, Math.min(ROWS, i + k))]; return sum / 13; });
    return ease(ease(raw)); // 1回だけだと、角やくびれの高さで傾きが折れて、映り込みが曲がる
  });
  // 縁からの距離。一番近い縁が入れ替わる所（角の真ん中やくびれ）で向きが急に変わると、映り込みがギザギザになるので、縁の全体から決めた距離にする
  const edge = softEdge(poly);
  return sampled((x, y) => {
    const t = Math.max(0, Math.min(ROWS - 0.001, (y - low) / step));
    const half = sides[x < 0 ? 0 : 1];
    const wide = lerp(half[Math.floor(t)], half[Math.floor(t) + 1], t % 1);
    const u = Math.min(1, Math.abs(x) / wide);
    const height = top * cross(u, edge(x, y) - inner);
    return carved ? height : height * (0.55 + 0.45 * smooth((y - low) / 0.11)) * (0.3 + 0.7 * smooth((high - y) / 0.12)); // 下の端と角の先は低くする
  }, poly, 0.004);
}
