/* =====================================================================
 *  assets/instrument_cable.js — 演奏の画面のシールド（ギターとアンプをつなぐ線）の3D
 * =====================================================================
 *  線は重さのある点の列として解き、太さのある管にする。遠いほど細く見え、胴の後ろにも本当に隠れる。止まったら計算も止める。
 *  全体とギターの画面ではギターの3D、アンプの画面ではアンプの3Dに置く（instrument_room.js・instrument_amp_front.js がそれぞれ作る）。
 *  座標は m で、y が上。ギターのように上の向きが違う所では、object を回して合わせる。
 *
 *  lay({ ends, path, floor, box, limit }) で張る。
 *    ends   両端のプラグ。{ at 差し込み口, way 抜く向き, loose 刺していないか }、プラグを見せない端は null
 *    path   はじめに線を通す点の列（プラグの根元から）。この長さが線の長さになる。pins = 初めから何点目までを動かさないか
 *    floor(p)  点の下の床の高さ。box = 通り抜けない箱（THREE.Box3）、behind = その後ろへ垂らすか。limit(p) = 動ける所へ直す
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

const COUNT = 64;     // 点の数
const FINE = 3;       // 点と点の間を分ける数
const SIDES = 12;     // 管の角の数
const THICK = 0.0033; // 線の半径（m）。実物の太さは 6〜7mm
const PASSES = 18;    // 長さを合わせる回数。多いほど伸びない
const FALL = 9.8;     // 重力（m/s²）
const DRAG = 0.965;   // 1コマ（1/60 秒）で残る勢い
const STIFF = 0.975;   // 曲がりにくさ。1つ置いた点どうしを、真っすぐのときのこの割合より近づけない
const ROUND = 0.92;   // 同じく、4つ置いた点どうし。小さく折れず、大きな輪になる
const GRIP = 0.0602;  // プラグの、穴から線の根元までの長さ（m）。図面の 92mm から、穴に入る分を引いた長さ
const REST = 0.0003;  // これより動かなければ止まったとみなす（m）
const STEP = 1 / 60, SETTLE = 90; // SETTLE = 見せる前に進めておくコマ数
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ----- プラグ ----- */
/*  形は Neutrik NP2X の公式の図面（np2x-2.dxf）の線を、そのまま使う。単位は mm で、[半径, 先端からの長さ]。
 *  絶縁の輪の材質と色は、同じ規格の Same Sky MP-6320 の図面（黒の ABS）と NP2X の写真。ロゴは入れない。 */
const FACE = 31.84; // 先端から、挿したときに穴の面に当たる所まで
/** 円弧。中心 [x, y]、半径 r、角度は度（図面と同じで、90 が先端の向き） */
const arc = (x, y, r, from, to, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const t = (from + (to - from) * i / n) * Math.PI / 180; return [x + r * Math.cos(t), y - r * Math.sin(t)]; });
const TIP = [[0, 0], ...arc(0, 1, 1, 86, 41.9, 5), ...arc(1.48, 3.54, 1.6, 41.9, -49.8, 12), ...arc(3.48, 5.91, 1.5, 130.2, 238.5, 12), ...arc(2.28, 7.87, 0.8, 58.5, 0, 5), [3.1, 8.04], [3.1, 9.74], [2.7, 9.74]];
const RING = [[2.7, 9.75], [3.09, 9.75], [3.12, 11.24], [2.7, 11.24]];
const SLEEVE = [[2.7, 11.24], [3.05, 11.24], [3.145, 11.34], [3.145, 30.54], ...arc(3.345, 30.54, 0.2, 180, 270, 3), ...arc(4.28, 30.94, 0.2, 90, 0, 3), [4.48, FACE]];
const SHELL = [[4.48, FACE], ...arc(5.51, 32.84, 1, 90, 0, 6), [6.79, 60.04], [7.09, 62.23], [7.09, 62.34], [6.84, 62.35], [7.14, 64.53], [7.14, 64.64], [6.88, 64.64], [7.18, 66.83], [7.18, 66.94], [6.93, 66.94], [7.23, 69.13], [7.23, 69.24], [6.94, 69.24], [7.25, 71.5], [7.25, 71.84], [6.12, 71.84]];
const BOOT = [[6.12, 71.84], [6.29, 72.06], [5.91, 79.5], [5.7, 82.7], ...arc(3.92, 91.45, 0.9, 0, -90, 4), [THICK * 1000, 92.35], [THICK * 1000, 90]];
const CORNER = Math.cos(28 * Math.PI / 180);

/** 断面を回した形。急に折れる所は角を立て、緩い所は丸く見せる */
function turned(list, sides = 40) {
  const points = list.map(([r, y]) => new THREE.Vector2(r / 1000, (y - FACE) / 1000)).filter((p, i, all) => !i || p.distanceTo(all[i - 1]) > 1e-6), out = [];
  points.forEach((p, i) => {
    out.push(p);
    if (i && i < points.length - 1 && p.clone().sub(points[i - 1]).normalize().dot(points[i + 1].clone().sub(p).normalize()) < CORNER) out.push(p.clone());
  });
  return new THREE.LatheGeometry(out, sides);
}
/** 尾の外側の、4枚の爪。間が谷になり、下の筒が見える */
function claws() {
  const around = 96, down = 6, spots = [], index = [];
  for (let i = 0; i <= around; i++) {
    const turn = i / around * Math.PI * 2, end = 74.1 + 8.4 * Math.abs(Math.cos(turn * 2)) ** 1.5;
    for (let j = 0; j <= down + 1; j++) { // 最後の1列は、縁の厚み
      const y = 72.04 + (end - 72.04) * Math.min(1, j / down), r = j > down ? 5.75 : 7.25 - (y - 72.04) / 10.3 * 0.25;
      spots.push(Math.sin(turn) * r / 1000, (y - FACE) / 1000, Math.cos(turn) * r / 1000);
    }
  }
  const row = down + 2;
  for (let i = 0; i < around; i++) for (let j = 0; j < row - 1; j++) { const a = i * row + j, b = a + row; index.push(a, b, a + 1, b, b + 1, a + 1); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3)); geometry.setIndex(index); geometry.computeVertexNormals();
  return geometry;
}
/** プラグ。原点が穴、+y が抜く向き */
function createPlug(black, dark) {
  const plug = new THREE.Group(), tip = new THREE.Group(), nickel = new THREE.MeshStandardMaterial({ color: '#dcdde0', roughness: 0.12, metalness: 1, side: THREE.DoubleSide }), satin = new THREE.MeshStandardMaterial({ color: '#918f8a', roughness: 0.46, metalness: 1, side: THREE.DoubleSide });
  const rubber = black.clone(), ring = new THREE.MeshStandardMaterial({ color: '#0c0c0e', roughness: 0.3, side: THREE.DoubleSide });
  rubber.side = THREE.DoubleSide; rubber.color.set('#1c1c20'); rubber.roughness = 0.5;
  for (const [form, material, parent] of [[turned(TIP), nickel, tip], [turned(RING), ring, tip], [turned(SLEEVE), nickel, tip], [turned(SHELL), satin, plug], [turned(BOOT), rubber, plug], [claws(), rubber, plug]]) parent.add(new THREE.Mesh(form, material));
  plug.add(tip);
  const shade = new THREE.Group(), [short, long] = [turned([[0, 0], [3, 3], [3.1, FACE]], 12), turned([[0, FACE], [6.8, FACE], [7, 71], [4.6, 92]], 12)].map((form) => new THREE.Mesh(form, dark)); // 影は大まかな形で足りる
  shade.add(short, long);
  return { plug, tip, shade, short };
}

/** moved() = 線が動いたとき。呼んだ側で描く */
export function createCable({ moved }) {
  const object = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: '#2c2c32', roughness: 0.38 });
  const rings = (COUNT - 1) * FINE + 1, tube = new THREE.BufferGeometry(), index = [];
  for (let i = 0; i + 1 < rings; i++) for (let j = 0; j < SIDES; j++) { const k = (j + 1) % SIDES, a = i * SIDES; index.push(a + j, a + k, a + SIDES + k, a + j, a + SIDES + k, a + SIDES + j); }
  const place = new THREE.BufferAttribute(new Float32Array(rings * SIDES * 3), 3), face = new THREE.BufferAttribute(new Float32Array(rings * SIDES * 3), 3);
  tube.setIndex(index); tube.setAttribute('position', place); tube.setAttribute('normal', face);
  const dark = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false }), line = new THREE.Mesh(tube, black), shade = new THREE.Mesh(tube, dark), drop = V(0.006, -0.01, -0.008); // すぐ後ろの物に落ちる影
  line.frustumCulled = shade.frustumCulled = false; // 形が毎回変わる
  shade.position.copy(drop);
  const plugs = [createPlug(black, dark), createPlug(black, dark)];
  object.add(line, shade, ...plugs.flatMap((v) => [v.plug, v.shade]));
  object.visible = false;

  let points = null, rope = null, each = 0, frame = 0, before = 0, late = 0, still = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const last = COUNT - 1, up = V(0, 1, 0), d = V();
  const fixed = (i) => i < rope.pins || (i === last && rope.tied);

  /** 1コマ進める。いちばん動いた点の動き（m）を返す */
  function step() {
    const { floor, box, behind, limit } = rope;
    for (let i = 0; i <= last; i++) {
      const { now, was, low } = points[i];
      if (fixed(i)) { was.copy(now); continue; }
      const keep = low ? 0.55 : DRAG; // 床の上では、こすれて止まる
      d.subVectors(now, was); was.copy(now);
      now.x += d.x * keep; now.z += d.z * keep; now.y += d.y * DRAG - FALL * STEP * STEP;
    }
    const hold = (i, j, long, apart) => {
      const p = points[i].now, q = points[j].now, far = d.subVectors(q, p).length() || 1e-9;
      if (apart && far >= long) return;
      const [f, g] = [fixed(i), fixed(j)];
      if (f && g) return;
      d.multiplyScalar((far - long) / far * (f || g ? 1 : 0.5));
      if (!f) p.add(d);
      if (!g) q.sub(d);
    };
    for (let pass = 0; pass < PASSES; pass++) {
      for (let i = rope.pins; i <= last; i++) hold(i - 1, i, each);
      for (let i = rope.pins + 1; i <= last; i++) hold(i - 2, i, each * 2 * STIFF, true);
      for (let i = rope.pins + 3; i <= last; i++) hold(i - 4, i, each * 4 * ROUND, true);
      for (let i = rope.pins; i <= last; i++) {
        if (fixed(i)) continue;
        const p = points[i], ground = floor(p.now) + THICK;
        limit?.(p.now, i - rope.pins);
        if (box && i > rope.pins && box.containsPoint(p.now)) { // いちばん近い面から外へ出す。前と後ろは、垂らす側だけ
          const { min, max } = box, out = [behind ? [p.now.z - min.z, 'z', min.z] : [max.z - p.now.z, 'z', max.z], [max.y - p.now.y, 'y', max.y], [max.x - p.now.x, 'x', max.x], [p.now.x - min.x, 'x', min.x]].reduce((a, b) => (b[0] < a[0] ? b : a));
          p.now[out[1]] = out[2];
        }
        p.low = p.now.y <= ground + 0.001;
        p.now.y = Math.max(p.now.y, ground);
      }
    }
    return points.reduce((most, { now, was }) => Math.max(most, now.distanceTo(was)), 0);
  }

  /* ----- 形にする ----- */
  const [mid, ahead, side, over, n] = [V(), V(), V(), V(), V()];
  function shape() {
    const spot = (i) => points[Math.min(last, Math.max(0, i))].now;
    side.set(0, 0, 0);
    for (let r = 0; r < rings; r++) {
      const i = Math.min(last - 1, Math.floor(r / FINE)), t = r / FINE - i, [a, b, c, e] = [spot(i - 1), spot(i), spot(i + 1), spot(i + 2)];
      for (const k of ['x', 'y', 'z']) { // 点を滑らかにつなぐ（Catmull-Rom）
        const [p1, p2, p3] = [c[k] - a[k], 2 * a[k] - 5 * b[k] + 4 * c[k] - e[k], 3 * b[k] - a[k] - 3 * c[k] + e[k]];
        mid[k] = b[k] + (p1 * t + p2 * t * t + p3 * t * t * t) / 2;
        ahead[k] = p1 + 2 * p2 * t + 3 * p3 * t * t;
      }
      ahead.normalize();
      side.addScaledVector(ahead, -side.dot(ahead)); // 前の輪の向きを引き継ぐと、ねじれない
      if (side.lengthSq() < 1e-6) side.set(Math.abs(ahead.x) < 0.9 ? 1 : 0, 0, Math.abs(ahead.x) < 0.9 ? 0 : 1).addScaledVector(ahead, -(Math.abs(ahead.x) < 0.9 ? ahead.x : ahead.z));
      side.normalize(); over.crossVectors(ahead, side);
      for (let j = 0; j < SIDES; j++) {
        const turn = j / SIDES * Math.PI * 2, at = r * SIDES + j;
        n.set(0, 0, 0).addScaledVector(side, Math.cos(turn)).addScaledVector(over, Math.sin(turn));
        face.setXYZ(at, n.x, n.y, n.z);
        place.setXYZ(at, mid.x + n.x * THICK, mid.y + n.y * THICK, mid.z + n.z * THICK);
      }
    }
    place.needsUpdate = face.needsUpdate = true;
  }
  function run(time) {
    late = Math.min(0.05, late + Math.min(0.05, (time - before) / 1000)); before = time;
    let most = 0, count = 0;
    while (late >= STEP) { most = Math.max(most, step()); late -= STEP; count += 1; }
    if (count) still = most < REST ? still + count : 0;
    frame = still > 12 ? 0 : requestAnimationFrame(run);
    if (count) { shape(); moved(); }
  }
  /** 折れ線を、同じ間隔の点に分ける */
  function share(path) {
    const line3 = new THREE.CurvePath();
    for (let i = 1; i < path.length; i++) line3.add(new THREE.LineCurve3(path[i - 1], path[i]));
    return line3;
  }
  return {
    object,
    lay({ ends, path, pins = 2, tied = true, floor = () => -Infinity, box = null, behind = false, limit = null }) {
      const old = rope, drag = old && old.path.length === path.length && path[0].distanceTo(old.path[0]) < 0.4 && old.tied === tied && path.at(-1).distanceTo(old.path.at(-1)) < 0.4 && old.pins === pins;
      ends.forEach((end, i) => {
        const { plug, tip, shade: under, short } = plugs[i];
        plug.visible = under.visible = Boolean(end);
        if (!end) return;
        plug.position.copy(end.at); plug.quaternion.setFromUnitVectors(up, end.way); tip.visible = short.visible = Boolean(end.loose); under.position.copy(end.at).add(drop); under.quaternion.copy(plug.quaternion); // 刺していない間だけ、金属の棒が見える
      });
      object.visible = true;
      if (drag && path.every((p, i) => p.distanceTo(old.path[i]) < 0.0003)) return false; // 同じ張り方なら、止まったままにする
      rope = { path, pins, tied, floor, box, behind, limit };
      if (!drag) {
        const rest = share(path.slice(pins - 1));
        each = rest.getLength() / (last - pins + 1);
        points = Array.from({ length: COUNT }, (_, i) => { const now = i < pins ? path[i].clone() : rest.getPointAt((i - pins + 1) / (last - pins + 1)); return { now, was: now.clone(), low: false }; });
        for (let i = 0; i < SETTLE; i++) step(); // 初めから、たれた形で出す
      } else for (let i = 0; i <= last; i++) if (fixed(i)) points[i].now.copy(i === last ? path.at(-1) : path[i]);
      still = 0;
      if (calm.matches) { for (let i = 0; i < SETTLE; i++) step(); shape(); return true; }
      shape();
      if (!frame) { before = performance.now(); late = 0; frame = requestAnimationFrame(run); }
      return true;
    },
    /** 線の何割までを描くか。プラグは、描く端の側だけ */
    trim(part) { tube.setDrawRange(0, Math.round((rings - 1) * part) * SIDES * 6); plugs[1].plug.visible &&= part === 1; plugs[1].shade.visible = plugs[1].plug.visible; },
    hide() { object.visible = false; cancelAnimationFrame(frame); frame = 0; points = rope = null; },
    moving: () => Boolean(frame),
    points: () => points?.map(({ now }) => now),
    GRIP,
  };
}
