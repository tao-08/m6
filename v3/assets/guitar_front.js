/* 楽器の3D: 胴の表（f字孔・アーチトップ）。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { lerp, PI } from './face_shapes.js';
import { simplify, topFace, smooth, spans, toEdge } from './guitar_geometry.js';
import { ARCH_CARVE, ARCH_EDGE, BLUR } from './guitar_rules.js';
import { curveShape } from './guitar_shapes.js';

/** f字孔の輪郭。先の丸は、つながっていれば1つの形にまとめる（穴どうしが重なると面を張れない）。k = 絵の縮尺、squeeze = 中央へ寄せる割合 */
export function holeOutlines({ paths, dots = [] }, k, squeeze, detail) {
  const inside = (poly, [x, y]) => poly.reduce((hit, [ax, ay], i) => { const [bx, by] = poly[(i + 1) % poly.length]; return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !hit : hit; }, false);
  const list = paths.map((d) => {
    const points = curveShape(d, k).getPoints(detail > 1 ? 8 : 4).map((v) => [v.x * squeeze, v.y]);
    return points.flatMap((a, i) => { // 丸との境が分かるように細かく割る
      const b = points[(i + 1) % points.length];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.001);
      return Array.from({ length: n }, (_, j) => [lerp(a[0], b[0], j / n), lerp(a[1], b[1], j / n)]);
    });
  });
  for (const [dx, dy, dr] of dots) {
    const [x, y, r] = [dx * k * squeeze / 1000, -dy * k / 1000, dr * k / 1000];
    const on = (t) => [x + r * Math.cos(t), y + r * Math.sin(t)];
    const covered = (q) => Math.hypot(q[0] - x, q[1] - y) < r;
    const i = list.findIndex((path) => path.some(covered));
    if (i < 0) { list.push(Array.from({ length: 14 }, (_, j) => on(j / 7 * PI))); continue; }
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
    const n = Math.ceil(Math.abs(turn) / 0.45);
    list[i] = [...best, ...Array.from({ length: n - 1 }, (_, j) => on(start + turn * (j + 1) / n))];
  }
  const fine = detail > 1 ? 0.00012 : 0.0005;
  return list.map((path) => {
    const half = path.length >> 1;
    return [...simplify(path.slice(0, half + 1), fine).slice(0, -1), ...simplify([...path.slice(half), path[0]], fine).slice(0, -1)];
  });
}
export const PAINT_LIFT = 0.0004; // 胴の表に塗った線や絵を、ちらつかない分だけ上に置く
/** あけた穴の中。板の厚みの断面と、奥の暗がり。height(x, y) = 胴の表の高さ、plate = 断面の木の色 */
export function holePocket(b, outline, height, plate) {
  const wall = (upper, lower, color) => {
    const list = [];
    outline.forEach(([x, y], i) => {
      const [nx, ny] = outline[(i + 1) % outline.length];
      const [h, nh] = [height(x, y), height(nx, ny)];
      list.push(x, y, h - upper, nx, ny, nh - upper, nx, ny, nh - lower, x, y, h - upper, nx, ny, nh - lower, x, y, h - lower);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    b.add(g, color, { finish: 'matte' });
  };
  wall(-PAINT_LIFT, 0.004, plate); // 縁の線の高さから
  wall(0.004, 0.016, '#0d0806');
  topFace(b, outline, 1, (x, y) => height(x, y) - 0.016, () => new THREE.Color('#0d0806'), 'matte');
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
    return raw.map((_, i) => { let sum = 0; for (let k = -6; k <= 6; k++) sum += raw[Math.max(0, Math.min(ROWS, i + k))]; return sum / 13; });
  });
  // carved の縁からの距離。角の真ん中の折れ目がすじに見えないように、周りの4点とならす
  const around = (x, y) => {
    const d = toEdge(poly, x, y);
    const r = Math.min(BLUR, d);
    return (d + toEdge(poly, x + r, y) + toEdge(poly, x - r, y) + toEdge(poly, x, y + r) + toEdge(poly, x, y - r)) / 5 - inner;
  };
  return (x, y) => {
    const t = Math.max(0, Math.min(ROWS - 0.001, (y - low) / step));
    const half = sides[x < 0 ? 0 : 1];
    const wide = lerp(half[Math.floor(t)], half[Math.floor(t) + 1], t % 1);
    const u = Math.min(1, Math.abs(x) / wide);
    const height = top * cross(u, carved ? around(x, y) : toEdge(poly, x, y) - inner);
    return carved ? height : height * (0.55 + 0.45 * smooth((y - low) / 0.11)) * (0.3 + 0.7 * smooth((high - y) / 0.12)); // 下の端と角の先は低くする
  };
}
