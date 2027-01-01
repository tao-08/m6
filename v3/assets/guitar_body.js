/* 楽器の3D: 胴の立体（削り・ヒール・外側の殻）。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { V, PI, lerp } from './face_shapes.js';
import { spans, underLine, toEdge, inside, smooth, punch, flatFace } from './guitar_geometry.js';
import { HEEL_EDGE, BACK_LAYER } from './guitar_rules.js';

/** 低音弦側（長い角の側）と、くびれの高さ */
export function contourOf(poly) {
  const high = [-Infinity, -Infinity];
  let topY = -Infinity;
  let bottomY = Infinity;
  for (const [x, y] of poly) { high[x > 0 ? 1 : 0] = Math.max(high[x > 0 ? 1 : 0], y); topY = Math.max(topY, y); bottomY = Math.min(bottomY, y); }
  const length = topY - bottomY;
  let waistY = topY - length * 0.4;
  let narrow = Infinity;
  for (let k = 0; k <= 24; k++) {
    const y = topY - length * (0.25 + 0.3 * k / 24);
    const at = spans(poly, 1, y);
    if (at.length >= 2 && at[at.length - 1] - at[0] < narrow) { narrow = at[at.length - 1] - at[0]; waistY = y; }
  }
  return { side: high[1] > high[0] ? 1 : -1, topY, bottomY, waistY, length };
}
/** 折れ目から d だけ入った所の深さ。折れ目は幅 soft で少し丸め、その先は平らな斜面にする */
const planed = (d, soft) => (d <= 0 ? 0 : d < soft ? d * d / (2 * soft) : d - soft / 2);
/** 重い高さの関数を 3mm の格子で計算しておき、間を3次の B スプラインでなめらかにつなぐ */
export function sampled(height, poly, step = 0.003) {
  const [xs, ys] = [0, 1].map((n) => poly.map((q) => q[n]));
  const [x0, y0] = [Math.min(...xs) - step * 5, Math.min(...ys) - step * 5];
  const [w, h] = [Math.ceil((Math.max(...xs) - x0) / step) + 6, Math.ceil((Math.max(...ys) - y0) / step) + 6];
  const grid = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) grid[j * w + i] = height(x0 + i * step, y0 + j * step);
  const weigh = (t) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
  return (x, y) => {
    const [u, v] = [(x - x0) / step, (y - y0) / step];
    const [i, j] = [Math.max(1, Math.min(w - 3, Math.floor(u))), Math.max(1, Math.min(h - 3, Math.floor(v)))];
    const [a, b] = [weigh(Math.max(0, Math.min(1, u - i))), weigh(Math.max(0, Math.min(1, v - j)))];
    let sum = 0;
    for (let n = 0; n < 4; n++) for (let m = 0; m < 4; m++) sum += grid[(j - 1 + n) * w + i - 1 + m] * a[m] * b[n];
    return sum;
  };
}
/**
 * くびれの脇の斜めの削り（TRBX と BB）。lines = 折れ目の線（絵の座標、両端は胴の外）。線から胴の縁へ向かって深くなる
 * wide = ここまで広ければ一番深くなる幅。flat = くぼませず、線から離れるほど平らに下げる（BB の肘の削り）。返り値は scoops と同じ
 */
const softDrops = new WeakMap(); // 折れ目の線 → 下がる深さの関数
export function facets(poly, lines, k, { depth, wide, flat } = {}) {
  const cuts = lines.map((cut) => {
    const { line, close, ...own } = Array.isArray(cut) ? { line: cut } : { soft: 0.008, ...cut };
    const points = new THREE.CatmullRomCurve3(line.map(([x, y]) => V(x * k, -y * k, 0))).getPoints(own.soft ? 26 : 40).map((v) => [v.x, v.y]);
    // 折れ目より外側。胴の外を大きく回って閉じる。close = 横でなく、この点を通って閉じる
    const side = Math.sign(points[points.length >> 1][0]) * 0.5;
    const area = [...points, ...(close ? close.map(([x, y]) => [x * k, -y * k]) : [[side, points.at(-1)[1]], [side, points[0][1]]])];
    return { points, area, depth, wide, flat, ...own };
  });
  const inside = ({ points, area, soft }, x, y) => { // 折れ目からの距離。外側（落とす側）が正
    let near = Infinity;
    let sum = 0;
    for (let j = 1; j < points.length; j++) {
      const [ax, ay] = points[j - 1];
      const [dx, dy] = [points[j][0] - ax, points[j][1] - ay];
      const l = dx * dx + dy * dy;
      const t = ((x - ax) * dx + (y - ay) * dy) / l;
      const c = Math.max(0, Math.min(1, t));
      near = Math.min(near, Math.hypot(x - ax - dx * c, y - ay - dy * c));
      if (!soft) continue;
      const long = Math.sqrt(l);
      const d = Math.max(1e-5, Math.abs((x - ax) * dy - (y - ay) * dx) / long);
      const part = (s) => s / (2 * d * d * (d * d + s * s)) + Math.atan(s / d) / (2 * d ** 3);
      sum += part((1 - t) * long) - part(-t * long);
    }
    // 曲がった線の内側では、一番近い点が急に入れ替わって面に筋が出る。線の全体から決めた距離にして、なめらかにつなぐ
    if (soft && near > 0.0005) near = (sum / (PI / 2)) ** (-1 / 3);
    return underLine(area, x, y) ? near : -near;
  };
  const fall = (cut, x, y) => {
    const d = inside(cut, x, y);
    if (cut.flat) return cut.depth * Math.min(1, planed(d, cut.soft ? 0.005 : 0.003) / cut.wide);
    if (cut.soft) return cut.depth * (1 - (1 - Math.min(1, planed(d, cut.soft) / cut.wide)) ** 2);
    return d <= 0 ? 0 : cut.depth * (1 - (1 - planed(d, 0.002) / Math.max(cut.wide, d + toEdge(poly, x, y))) ** 1.7); // 折れ目の側を急にして、少しくぼませる
  };
  const soft = cuts.some((cut) => cut.soft);
  const drop = soft ? softDrops.get(lines) || sampled((x, y) => Math.hypot(...cuts.map((cut) => fall(cut, x, y))), poly) : (x, y) => Math.max(...cuts.map((cut) => fall(cut, x, y)));
  if (soft) softDrops.set(lines, drop); // 同じ形を描き直すときは計算し直さない
  return {
    crease: (x, y) => Math.max(...cuts.map((cut) => inside(cut, x, y))),
    drop,
    bends: soft ? (a, b) => { // 辺の途中で面の向きが変わるか。変わる向きの辺だけを割り、折れ目に沿った細長い面にする
      const at = (s) => { const [x, y, e] = [lerp(a[0], b[0], s), lerp(a[1], b[1], s), 0.004]; return [(drop(x + e, y) - drop(x - e, y)) / (2 * e), (drop(x, y + e) - drop(x, y - e)) / (2 * e)]; };
      const [from, to] = [at(0), at(1)];
      return [0.25, 0.5, 0.75].some((s) => { const m = at(s); return Math.hypot(m[0] - lerp(from[0], to[0], s), m[1] - lerp(from[1], to[1], s)) > 0.02; });
    } : null,
  };
}
/**
 * 肘の削り（表）と腹の削り（裏）の強さ 0〜1。どちらも低音弦側
 * 肘: くびれの下の脇から胴の端の中央へ斜めに引いた線の外側を、角へ向かって平らに落とす。crease = その線からの距離
 * 腹: くびれを中心に、角（つの）から胴の下側まで弓なりの線の外側をえぐる
 */
export function carves(poly, c, foot) { // foot = 折れ目が胴の端に着く横の位置
  const from = V(c.side * Math.max(...spans(poly, 1, lerp(c.waistY, c.bottomY, 0.36)).map((x) => c.side * x)), lerp(c.waistY, c.bottomY, 0.36), 0);
  const to = V(c.side * foot, spans(poly, 0, c.side * foot)[0], 0);
  const along = to.clone().sub(from).normalize();
  const crease = (x, y) => c.side * ((x - from.x) * -along.y + (y - from.y) * along.x);
  const reach = planed(Math.max(...poly.map(([x, y]) => crease(x, y))), 0.014);
  const forearm = (x, y) => Math.min(1, planed(crease(x, y), 0.014) / reach);
  const wide = 0.074; // くびれでの腹の削りの幅
  const middle = c.waistY - c.length * 0.02;
  const belly = (x, y) => {
    const t = (y - middle) / (c.length * (y > middle ? 0.3 : 0.36));
    if (Math.abs(t) >= 1 || c.side * x <= 0) return 0;
    const side = Math.max(...spans(poly, 1, y).map((v) => c.side * v)); // 外側の縁
    return Math.min(1, planed(wide * (1 - t * t) - (side - c.side * x), 0.016) / planed(wide, 0.016));
  };
  return { forearm, belly, crease };
}
/**
 * カッタウェイの内側を、縁へ向かって斜めに落とした面（ディンキー）。ネックの付け根から角の先まで、真ん中ほど幅が広い三日月の形
 * scoop = [左右（-1 = 低い弦の側）, 角の先の y]。3つ目が 'inner' なら細く、'outer' なら、角の先から胴の外側を通って下の中央まで（SG）。4つ目 = 幅の割合。width と depth は一番広い所。返り値 = { drop 下がる深さ, crease 折れ目からの距離 }
 */
export function scoops(poly, list, k, { width, depth, root = 0.02 }) {
  const edges = list.map(([side, tip, where, size = where === 'inner' ? 0.6 : 1]) => {
    // 輪郭は左の付け根から始まり、胴を回って右の付け根で終わる
    const at = poly.reduce((best, [x, y], i) => (x * side > 0 && (best < 0 || Math.abs(y + tip * k) < Math.abs(poly[best][1] + tip * k)) ? i : best), -1);
    const line = (side < 0 ? poly.slice(0, at + 1) : poly.slice(at).reverse()).filter(([x]) => x * side > root); // 付け根から角の先へ。ネックの脇に面が細く残らないよう、root より外から始める
    if (where === 'outer') {
      const path = side < 0 ? poly : poly.slice().reverse();
      const start = path.indexOf(poly[at]);
      line.splice(0, Infinity, ...path.slice(start, path.reduce((low, [, y], i) => (y < path[low][1] ? i : low), start) + 1));
    }
    const reach = [0];
    for (let i = 1; i < line.length; i++) reach.push(reach[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    return { line, reach, full: where === 'outer' ? 0.4 : 0.7, size };
  });
  let lastX;
  let lastY;
  let lastDepth;
  const depthAt = (x, y) => { // 折れ目から内側へ入った距離（外なら負）と、そこの幅
    if (x === lastX && y === lastY) return lastDepth;
    let best = [-1, 1];
    const beyond = inside(poly, x, y) ? -1 : toEdge(poly, x, y) + 1e-4; // 胴の外なら、縁までの距離
    for (const { line, reach, full, size } of edges) {
      let near = Infinity;
      let at = 0;
      for (let i = 1; i < line.length; i++) {
        const [ax, ay] = line[i - 1];
        const [dx, dy] = [line[i][0] - ax, line[i][1] - ay];
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        const d = (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2;
        if (d < near) { near = d; at = lerp(reach[i - 1], reach[i], t) / reach.at(-1); }
      }
      const wide = width * size * Math.sin(PI * Math.min(1, at)) ** full;
      near = Math.sqrt(near);
      const own = near < beyond; // 胴の外で、この線が一番近い縁。斜面をそのまま延ばす。縁で折り返すと、ならした高さが縁に沿って波打つ
      const d = own ? wide + Math.min(near, 0.008) * Math.min(1, 2 * wide / width) : wide - near;
      if (d > best[0]) best = [d, wide];
    }
    [lastX, lastY, lastDepth] = [x, y, best];
    return best;
  };
  // 点の並びの折れが映り込みの波にならないように、ならした高さを使う
  return { drop: sampled((x, y) => depth * Math.max(0, depthAt(x, y)[0]) / width, poly), crease: (x, y) => depthAt(x, y)[0] };
}
export const neckPlate = (pre) => (pre === 'ba' ? [0.06, 0.078] : [0.056, 0.068]);
/** ボルトオンのヒール: 胴からネックの裏へ伸びる舌の寸法。flat はそのまわりで腹の削りを止める割合 */
export function heelOf(poly, pre, neckHalf, curves) { // curves.heelTip = 舌の先の位置（決まっている形だけ）
  const [, ph] = neckPlate(pre);
  const half = neckHalf; // ネックの横面と面をそろえる
  const tip = curves?.heelTip && curves.heelTip * curves.scale / 1000;
  const end = tip || Math.max(...Array.from({ length: 9 }, (_, i) => spans(poly, 0, half * (i / 4 - 1) * 0.98).at(-1) ?? -Infinity)); // 胴がネックの脇で一番上まで来る高さ
  const foot = end - ph - 0.012;
  const flat = (x, y) => smooth(Math.hypot(Math.max(Math.abs(x) - half - 0.014, 0), Math.max(foot - y, 0)) / 0.06);
  return { half, end, flat, dome: Boolean(tip) };
}
/** 縦線 x と輪郭が、一番上で交わる辺 { i, at }。無ければ null */
function topCrossing(points, x) {
  let best = null;
  for (let i = 0; i < points.length; i++) {
    const [a, c] = [points[i], points[(i + 1) % points.length]];
    if ((a.x > x) === (c.x > x)) continue;
    const y = a.y + (c.y - a.y) * (x - a.x) / (c.x - a.x);
    if (!best || y > best.at.y) best = { i, at: new THREE.Vector2(x, y) };
  }
  return best;
}
/**
 * 輪郭のネックの付け根を、ヒールの舌の形に置きかえる。角を丸め、脇は胴のえぐれへ曲線でつなぐ。
 * outline は置きかえた後の輪郭、tab は置きかえた点
 */
export function heelOutline(points, { half, end, dome }, flare) { // dome = 先を半円に近い丸にする
  const [round, fillet] = [dome ? half * 0.86 : 0.008, 0.02];
  const side = half - flare * HEEL_EDGE; // 縁の丸みの分だけ内側に置く
  const reach = side + fillet;
  const n = points.length;
  const crossing = (x) => topCrossing(points, x);
  const [left, right] = [crossing(-reach), crossing(reach)];
  if (!left || !right) return null;
  for (const [from, to, s] of [[left, right, -1], [right, left, 1]]) {
    const gap = [];
    for (let i = (from.i + 1) % n; i !== (to.i + 1) % n; i = (i + 1) % n) gap.push(points[i]);
    if (!gap.every((v) => Math.abs(v.x) <= reach)) continue;
    const V2 = (x, y) => new THREE.Vector2(x, y);
    const flank = (at, sx) => { // えぐれ → 舌の脇 → 上の丸い角
      const top = crossing(sx * side).at.y; // 舌の脇で胴が来ている高さ
      const high = !dome && top > end - fillet * 1.5; // 角の側は胴がほぼ上まで来ているので、輪郭をそのまま使う
      if (high) { // 輪郭から、舌の上の辺へなめらかにつなぐ
        const x = side + round;
        const from = V2(sx * x, Math.min(end, crossing(sx * x).at.y));
        const lead = [at, ...gap.filter((v) => v.x * sx > x && v.x * sx < reach).sort((u, v) => v.x * sx - u.x * sx)];
        return [...lead, ...new THREE.QuadraticBezierCurve(from, V2(sx * side, end), V2(sx * (side - round), end)).getPoints(10)];
      }
      const bow = dome ? Math.min(round, end - top - 0.003) : round; // 胴が高くまで来ている側は、丸みを小さくしてつなぐ
      const y = Math.min(at.y, end - round);
      const lead = dome ? [at, ...gap.filter((v) => v.x * sx > side + 0.002 && v.x * sx < reach && v.y < top - 0.009).sort((u, v) => v.x * sx - u.x * sx), V2(sx * side, top + 0.003)] // えぐれの曲線のまま、舌の脇まで続ける
        : new THREE.QuadraticBezierCurve(at, V2(sx * side, y), V2(sx * side, Math.min(y + fillet, end - round))).getPoints(10);
      const corner = new THREE.QuadraticBezierCurve(V2(sx * side, end - bow), V2(sx * side, end), V2(sx * (side - round), end));
      return [...lead, ...corner.getPoints(8)];
    };
    const tab = [...flank(from.at, s), ...flank(to.at, -s).reverse()];
    const rest = [];
    for (let i = (to.i + 1) % n; i !== (from.i + 1) % n; i = (i + 1) % n) rest.push(points[i]);
    return { side, outline: [...tab, ...rest], tab };
  }
  return null;
}
/** スルーネックの舌の先の線。脇の角（x が正の側）から先の中央まで、両端を含めて n + 1 点。grow = 外へ広げる幅 */
export function tongueTip({ half, joint, side, peak, corner }, n, grow = 0) {
  const [low, high] = [joint + side, joint + peak];
  const from = new THREE.Vector2(half(low) + grow, low);
  return new THREE.QuadraticBezierCurve(from, new THREE.Vector2(from.x * corner, high + grow), new THREE.Vector2(0, high + grow)).getPoints(n);
}
/** スルーネックのベース: 胴の輪郭に、ネックと同じ幅で上へ伸びる舌を足す。裏の面が舌の先までひと続きになる。grow = 縁の丸みの分だけ内側に置く（負） */
export function tongueOutline(points, tongue, grow) {
  const n = points.length;
  const wide = (y) => tongue.half(y) + grow;
  const x = wide(tongue.joint);
  const [left, right] = [topCrossing(points, -x), topCrossing(points, x)];
  if (!left || !right) return null;
  const tip = tongueTip(tongue, 10, grow);
  for (const [from, to, s] of [[left, right, -1], [right, left, 1]]) {
    const gap = [];
    for (let i = (from.i + 1) % n; i !== (to.i + 1) % n; i = (i + 1) % n) gap.push(points[i]);
    if (!gap.every((v) => Math.abs(v.x) <= x)) continue;
    const rest = [];
    for (let i = (to.i + 1) % n; i !== (from.i + 1) % n; i = (i + 1) % n) rest.push(points[i]);
    const root = ({ at }, near, sx) => { // えぐれとの角。1.5mm だけ丸める
      const r = 0.0015;
      const out = at.clone().add(near.clone().sub(at).setLength(Math.min(r, near.distanceTo(at) * 0.6)));
      const side = [at.y + r + 0.0004, tip[0].y - 0.0004].map((y) => new THREE.Vector2(sx * wide(y), y)); // 角の光り方が、脇の平らな面まで広がらないようにする
      return [...new THREE.QuadraticBezierCurve(out, at, new THREE.Vector2(sx * wide(at.y + r), at.y + r)).getPoints(4), ...side];
    };
    const flip = (list, sx) => list.map((v) => new THREE.Vector2(v.x * sx, v.y));
    return [
      ...root(from, rest.at(-1), s), ...flip(tip, s),
      ...flip(tip.slice(0, -1), -s).reverse(), ...root(to, rest[0], -s).reverse(), ...rest,
    ];
  }
  return null;
}
/**
 * リアルの胴の外側。輪郭に沿った輪を前から後ろへ並べ、法線をなめらかにして、丸い縁と側面を作る。
 * belly（腹の削り）がある形は、裏を内側へ丸く盛り上げ、その内側の面は backDetails が張る。戻り値はその外周
 * front = { hue, finish } を渡すと、表の縁も裏と同じ大きさに丸める。色と質感は表の面とそろえ、表の面は戻り値の外周の内側に張る
 * flatten = 表の削りがこの深さの所で、縁の丸みを浅くして、削りの斜面を端まで続ける
 * raise = 裏の面が上がる深さ（裏の削り）。front と一緒に使い、裏の面は戻り値の外周の内側に張る
 * gentle = 縁の丸みを小さくする形の [輪郭より内側へ入る幅, 高さ]
 * notch = { points, z }。裏から切り欠く所。points は outlinePoints と1点ずつ対応し、高さ z から裏は、この輪郭にする
 * bareBack = 平らな裏の面を張らない。戻り値の back がその輪郭
 * lip = 表の縁の丸みの高さを、裏（thick）と変えるとき
 * backPoints = 裏の面の輪郭（outlinePoints と1点ずつ対応）。違う所は、slantFrom の高さから裏の面まで斜めにつなぐ
 */
export function shell(b, outlinePoints, { finish = 'body', flare, thick, depth, rim, drop, segments, color, belly, backColor, heel, open, cut = [], side, backPoints, slantFrom = rim, front, flatten, raise, crispBack, gentle, notch, bareBack, lip = thick }) {
  const behind = backPoints && new Map(outlinePoints.map((p, i) => [p, backPoints[i]]));
  const cutIn = notch && new Map(outlinePoints.map((p, i) => [p, notch.points[i]]));
  let pts = outlinePoints.filter((p, i) => p.distanceTo(outlinePoints[(i + outlinePoints.length - 1) % outlinePoints.length]) > 1e-5);
  if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
  const n = pts.length;
  const normals = pts.map((a, i) => { const d = pts[(i + 1) % n].clone().sub(a).normalize(); return new THREE.Vector2(d.y, -d.x); }); // 辺の外向き
  const mitersOf = (edges) => edges.map((edge, i) => {
    const a = edges[(i + n - 1) % n];
    const v = a.clone().add(edge).divideScalar(Math.max(0.05, 1 + a.dot(edge)));
    if (v.lengthSq() > 2) v.multiplyScalar(Math.sqrt(2 / v.lengthSq()));
    return v;
  });
  let miters = mitersOf(normals);
  const backPts = behind ? pts.map((p) => behind.get(p)) : pts;
  const backMiters = behind ? mitersOf(backPts.map((a, i) => { const d = backPts[(i + 1) % n].clone().sub(a).normalize(); return new THREE.Vector2(d.y, -d.x); })) : miters;
  const inside = gentle ? gentle[0] : belly || front ? 0.009 : 0; // 裏の丸みが輪郭より内側へ入る幅
  /** 縁の丸みの高さ。full = 小さくしないときの高さ。削りで薄い所は、表と裏の丸みが重ならないように full までにする */
  const tallOf = (full) => (gentle ? (belly ? Math.min(gentle[1], full) : gentle[1]) : full);
  const paint = new THREE.Color(color);
  const tongue = new Set(heel?.tab);
  /** 縁の丸みの大きさの割合。舌の脇は小さくして、胴の縁へなめらかに戻す */
  const soft = (p) => (tongue.has(p) ? lerp(HEEL_EDGE, 1, smooth((Math.abs(p.x) - heel.side) / 0.02)) : 1);
  const dip = (p) => inside * smooth((soft(p) - HEEL_EDGE) / (1 - HEEL_EDGE));
  const position = [];
  const colors = [];
  const normal = [];
  /** 輪を1本足す。offset = 輪郭から外へ出る幅。z と色は点ごと。tilt(p) = 断面の法線 [外向き, 前向き] */
  const ring = (offset, z, tilt, hue = () => paint) => pts.forEach((p, i) => {
    const out2 = typeof offset === 'function' ? offset(p) : offset;
    const x = p.x + miters[i].x * out2;
    const y = p.y + miters[i].y * out2;
    const [out, up] = tilt(p);
    if (behind) return slanted(p, i, out2, z(x, y, p), out, up, hue);
    position.push(x, y, z(x, y, p));
    colors.push(hue(x, y, p));
    const l = Math.hypot(out, up) * (miters[i].length() || 1);
    normal.push(miters[i].x * out / l, miters[i].y * out / l, up / Math.hypot(out, up));
  });
  /** 表と裏の輪郭をつなぐ斜めの面の1点。法線も、斜めに傾いた分だけ起こす */
  const slanted = (p, i, offset, z, out, up, hue) => {
    const t = Math.max(0, Math.min(1, (slantFrom - z) / (slantFrom + rim)));
    const m = miters[i].clone().lerp(backMiters[i], t);
    const x = lerp(p.x, backPts[i].x, t) + m.x * offset;
    const y = lerp(p.y, backPts[i].y, t) + m.y * offset;
    position.push(x, y, z);
    colors.push(hue(x, y, p));
    m.normalize();
    const lean = z < slantFrom ? out * ((backPts[i].x - p.x) * m.x + (backPts[i].y - p.y) * m.y) / (slantFrom + rim) : 0;
    normal.push(...V(m.x * out, m.y * out, up + lean).normalize().toArray());
  };
  let split = 0; // ここまでの輪は表の質感
  const sideTop = new Map(); // 表の丸みの終わる高さ
  if (front) {
    const low = new Map(pts.map((p, i) => [p, drop ? drop(p.x - miters[i].x * dip(p), p.y - miters[i].y * dip(p)) : 0])); // 面とつながる所の下がり
    const steps = segments + 1;
    const crisp = (p) => lerp(0.16, 1, (soft(p) - HEEL_EDGE) / (1 - HEEL_EDGE)); // ネックの脇は実物も丸めない。丸めたままだと、差し込み口の壁の端が三角の板になる
    const tall = (p) => tallOf(thick + (belly ? BACK_LAYER * 0.64 : 0) - low.get(p) * 0.5) * crisp(p); // 肘の削りで薄い所は、丸みも浅くする
    ring((p) => -dip(p) - 0.002, (x, y, p) => rim - low.get(p) - 0.0005, () => [0, 1], (x, y) => front.hue(x, y)); // 面の下へ少し差し込み、つなぎ目のすき間をふさぐ
    for (let k = 0; k <= steps; k++) {
      const t = (k / steps) * PI / 2;
      ring((p) => flare * soft(p) - (flare * soft(p) + dip(p)) * (1 - Math.sin(t)), (x, y, p) => rim - low.get(p) - tall(p) * (1 - Math.cos(t)), (p) => [Math.sin(t) / (flare + inside), Math.cos(t) / tall(p)],
        (x, y, p) => { const out = (x - p.x) * miters[pts.indexOf(p)].x + (y - p.y) * miters[pts.indexOf(p)].y > 0; return out ? front.hue(p.x, p.y) : front.hue(x, y); });
    }
    split = steps + 1;
    pts.forEach((p) => sideTop.set(p, rim - low.get(p) - tall(p)));
    ring((p) => flare * soft(p), (x, y, p) => rim - low.get(p) - tall(p), () => [1, 0]); // 側面は胴の色
  // 表の縁の丸み（フチ）は、斜めにつなぐ所（コンター）でも表の色のまま
  } else for (let k = 0; k <= segments; k++) {
    const t = (k / segments) * PI / 2;
    ring((p) => flare * soft(p) * Math.sin(t), (x, y, p) => rim - lip + lip * Math.cos(t) - (drop ? drop(p.x, p.y) : 0) + (flatten ? thick * (1 - Math.cos(t)) * 0.65 * Math.min(1, drop(p.x, p.y) / flatten) : 0), (p) => {
      if (!flatten) return [Math.sin(t) / flare, Math.cos(t) / thick];
      const from = 0.49 * Math.min(1, drop(p.x, p.y) / flatten); // 斜面の傾きから始めて、折れ目の影を出さない
      return [Math.sin(lerp(from, PI / 2, k / segments)), Math.cos(lerp(from, PI / 2, k / segments))];
    });
  }
  const outer = pts;
  const outerMiters = miters;
  let step = -1; // 切り欠きの段の輪。この輪と前後の輪の間は、切り欠く所だけ面を張る
  if (cutIn) {
    const wide = (p) => flare * soft(p);
    const edgeOf = new Map(pts.flatMap((p) => [[p, p], [cutIn.get(p), p]]));
    const level = (x, y, p) => Math.min(notch.z, sideTop.get(edgeOf.get(p)) ?? notch.z); // 深く削った角では、段を表の丸みの終わりより上げない。上げると側面が裏返って重なる
    ring(wide, level, () => [1, 0]);
    step = position.length / 3 / n;
    ring(wide, level, () => [0, -1]);
    pts = pts.map((p) => cutIn.get(p));
    miters = mitersOf(pts.map((a, i) => { const d = pts[(i + 1) % n].clone().sub(a).normalize(); return new THREE.Vector2(d.y, -d.x); }));
    ring(wide, level, () => [0, -1]);
    ring(wide, level, () => [1, 0]);
  }
  if (behind && backColor) ring(flare, () => depth / 2, () => [1, 0], backColor); // 裏だけ別の色のときは、側面も裏の色にして、表の縁で色を分ける
  if (behind && lip !== thick) ring(flare, () => slantFrom, () => [1, 0], backColor || undefined); // 側面のフチの下まで、まっすぐ下ろす
  const round = belly || front ? segments * 2 : segments;
  // 腹の削りの深さは、丸みの終わり（内側の面とつながる所）で測る。輪郭の点で測ると、内側の面と高さがずれて隙間になる
  const sunk = belly && new Map(pts.map((p, i) => [p, belly(p.x - miters[i].x * dip(p), p.y - miters[i].y * dip(p))]));
  const raised = raise && new Map(pts.map((p, i) => [p, raise(p.x - miters[i].x * dip(p), p.y - miters[i].y * dip(p))]));
  const nip = 0.0015; // crispBack: 裏の縁だけ角ばらせるときの面取り
  if (crispBack) for (let k = 0; k <= 2; k++) {
    const t = (k / 2) * PI / 2;
    ring(flare - nip * (1 - Math.cos(t)), () => -rim + nip * (1 - Math.sin(t)), () => [Math.cos(t), -Math.sin(t)], backColor ? (x, y, p) => backColor(p.x, p.y) : undefined);
  } else for (let k = 0; k <= round; k++) {
    const t = (k / round) * PI / 2;
    const layer = (p) => (belly ? BACK_LAYER * (1 - sunk.get(p)) : 0);
    const lift = (p) => (raised ? raised.get(p) : 0);
    const bend = (p) => tallOf(thick + layer(p) * 0.64 - lift(p) * 0.5); // 丸みの高さ。残りは側面をまっすぐ伸ばす
    ring((p) => flare * soft(p) - (flare * soft(p) + dip(p)) * (1 - Math.cos(t)), (x, y, p) => -depth / 2 - (thick + layer(p) - bend(p)) + lift(p) - bend(p) * Math.sin(t), (p) => [Math.cos(t) / (flare + inside), -Math.sin(t) / bend(p)],
      backColor ? (x, y, p) => (front && t > PI / 4 ? backColor(x, y) : backColor(p.x, p.y)).multiplyScalar(1 - 0.15 * (belly ? sunk.get(p) * Math.sin(t) : 0)) : (x, y, p) => paint.clone().multiplyScalar(1 - 0.15 * (belly ? sunk.get(p) * Math.sin(t) : 0)));
  }
  const rings = position.length / 3 / n;
  const index = [];
  for (let k = 0; k < rings - 1; k++) for (let i = 0; i < n; i++) {
    if (step >= 0 && Math.abs(k - step) < 2 && (k !== step || (outer[i] === pts[i] && outer[(i + 1) % n] === pts[(i + 1) % n]))) continue;
    const [a, c] = [k * n + i, k * n + (i + 1) % n];
    index.push(a, a + n, c + n, a, c + n, c);
  }
  const make = (pos, hues, list, normals, hole, skin = finish) => {
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(list);
    if (normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    else g.computeVertexNormals();
    if (hole) { // 色も一緒に割るので、頂点に持たせてから穴をあける
      g.setAttribute('color', new THREE.Float32BufferAttribute(hues.flatMap((c) => [c.r, c.g, c.b]), 3));
      g = punch(g, hole);
      const { array, count } = g.attributes.color;
      hues = Array.from({ length: count }, (_, i) => new THREE.Color().fromArray(array, i * 3));
      g.deleteAttribute('color');
    }
    b.add(g, '#ffffff', { vertex: (i) => hues[i], finish: skin });
  };
  if (split) make(position, colors, index.slice(0, split * n * 6), normal, null, front.finish);
  make(position, colors, split ? index.slice((split + 1) * n * 6) : index, normal, side);
  // 表と裏の面。縁の丸みとは頂点を分けて、境の折れ目を残す
  const faces = THREE.ShapeUtils.triangulateShape(pts, []);
  const cap = (z, up, list = pts, hue = () => paint) => make(list.flatMap((p) => [p.x, p.y, z]), list.map(hue), (list === pts ? faces : THREE.ShapeUtils.triangulateShape(list, [])).flatMap(([i, j, k]) => {
    const ccw = (list[j].x - list[i].x) * (list[k].y - list[i].y) - (list[j].y - list[i].y) * (list[k].x - list[i].x) > 0;
    return ccw === up ? [i, j, k] : [i, k, j];
  }));
  if (!drop && !open && !front) { // 肘を削る胴と、f字孔をあける胴（open）の表は topFace が全面を張る
    // ヒールの舌は表も輪郭どおりに張る。舌の上はネックに隠れる
    if (cut.length) b.add(flatFace(pts, cut, rim), paint, { finish });
    else cap(rim, true);
  }
  const backLine = front ? pts.map((p, i) => new THREE.Vector2(p.x + miters[i].x * (crispBack ? flare - nip : -dip(p)), p.y + miters[i].y * (crispBack ? flare - nip : -dip(p)))) : backPts;
  if (!belly && !raise && !bareBack) cap(-rim, false, backLine, behind && backColor ? (p) => backColor(p.x, p.y) : undefined);
  const edge = pts.map((p, i) => [p.x - miters[i].x * dip(p), p.y - miters[i].y * dip(p)]);
  edge.front = cutIn ? outer.map((p, i) => [p.x - outerMiters[i].x * dip(p), p.y - outerMiters[i].y * dip(p)]) : edge; // 表の面の外周
  edge.back = backLine.map((p) => [p.x, p.y]);
  edge.side = outer.map((p, i) => [p.x + outerMiters[i].x * flare * soft(p), p.y + outerMiters[i].y * flare * soft(p)]); // 側面の輪郭
  return edge;
}
/** 輪郭の from から to までを、裏から切り欠く。path = 切り欠きの奥の角。返り値 = 点を足した輪郭と、切り欠いた後の輪郭（1点ずつ対応） */
export function notched(points, { from, to, path }, k) {
  const at = ([x, y]) => new THREE.Vector2(x * k, -y * k);
  const nearest = (q) => points.reduce((best, p, i) => (p.distanceTo(q) < points[best].distanceTo(q) ? i : best), 0);
  let [a, b] = [nearest(at(from)), nearest(at(to))];
  const n = points.length;
  let way = [at(from), ...path.map(at), at(to)];
  if ((b - a + n) % n > n / 2) { [a, b] = [b, a]; way.reverse(); }
  const old = Array.from({ length: (b - a + n) % n + 1 }, (_, i) => points[(a + i) % n]);
  way[0] = old[0];
  way[way.length - 1] = old.at(-1);
  // 奥の角は小さく丸める
  const round = way.flatMap((q, i) => (i === 0 || i === way.length - 1 ? [q] : [way[i - 1], way[i + 1]].flatMap((o, j) => {
    const near = q.clone().lerp(o, Math.min(0.4, 0.0025 / q.distanceTo(o)));
    return j ? [q.clone().lerp(near.clone().lerp(q.clone().lerp(way[i - 1], Math.min(0.4, 0.0025 / q.distanceTo(way[i - 1]))), 0.5), 0.5), near] : [near];
  })));
  const long = [0];
  for (let i = 1; i < old.length; i++) long.push(long[i - 1] + old[i].distanceTo(old[i - 1]));
  const along = (s) => {
    const i = Math.max(1, long.findIndex((v) => v >= s - 1e-9));
    return old[i - 1].clone().lerp(old[i], (s - long[i - 1]) / (long[i] - long[i - 1]));
  };
  const rest = Array.from({ length: n - old.length }, (_, i) => points[(b + 1 + i) % n]);
  const inner = round.slice(1, -1);
  return {
    outline: [old[0], ...inner.map((_, i) => along(long.at(-1) * (i + 1) / (inner.length + 1))), old.at(-1), ...rest],
    points: [old[0], ...inner, old.at(-1), ...rest],
  };
}
