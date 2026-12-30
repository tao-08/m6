/*
 * 組み立てモードの加工の動き: 弦を張って音を合わせ、余りを切って一鳴らし、「完成」。書き方は instrument_effects.js
 * 順番: ワインダーで6本を続けて巻く → シールドを楽器とチューナーに挿す → 1本ずつ合わせる → 余りをニッパーで切る → 鳴らす → 完成
 * 道具の形は写真から（島村楽器の弦交換の解説2つ、BOSS のチューナーとシールドの製品写真）。シールドを挿す穴の無い形は、クリップチューナーで合わせる
 */
import * as THREE from './toon/vendor/three.module.js';
import { WHOLE, camera, clamp, clusters, cord, cues, during, group, lerp, mesh, paint, picker, smooth, sounds, steel, turned } from './instrument_fx_bench.js';

const FIRST = 780; // 1本目を通して巻く
const NEXT = 330; // 次の1本へ移るまで
const PLUG = 360; // シールドの片方を挿す
const TUNE = 205; // 1本を合わせる
const SNIP = 125; // 1本を切る
const FALL = 480; // 切った余りが落ちる
const STRUM = 200; // 弦を横切る
const STAMP = 260; // 「完成」が出るまで
const HOLD = 1200; // 「完成」を見せる
const THROUGH = 0.3; // 1本の中で、通し終わる割合
const FULL = Math.PI * 2;
// 巻く間に回る回数 [つまみとワインダー, 弦を巻く軸]。実物は軸1回につき十数回だが、1コマに大きく回すと止まって見えるので減らす。ちょうどの回数で終わり、元の向きに戻る
const SPINS = [[3, 2], [2, 1]];
const LAST = [1.9, 0.5]; // そのうち、合わせるときに回す分（ラジアン）
const NOTES = { // 太い弦から。[名前, Hz]
  6: [['E', 82.41], ['A', 110], ['D', 146.83], ['G', 196], ['B', 246.94], ['E', 329.63]],
  5: [['B', 30.87], ['E', 41.2], ['A', 55], ['D', 73.42], ['G', 98]],
  4: [['E', 41.2], ['A', 55], ['D', 73.42], ['G', 98]],
};
const SPAN = 0.3; // これより長い辺が、ナットから駒までの弦

/** 弦を1本ずつに分ける。返すのは太い弦から [{ path 駒の先からペグまでの点, nut・saddle（path の番号）, radius, faces }] */
export function stringsOf(geometry) {
  const { position } = geometry.attributes;
  const list = geometry.index.array;
  const point = (i) => new THREE.Vector3().fromBufferAttribute(position, i);
  const parts = clusters(geometry);
  const strings = [];
  for (const part of parts) {
    if (part.size.y < SPAN || part.size.x > 0.05) continue;
    const [low, high] = [[], []];
    for (const f of part.faces) for (let n = 0; n < 3; n++) {
      const [a, b] = [point(list[f * 3 + n]), point(list[f * 3 + (n + 1) % 3])];
      if (Math.abs(a.y - b.y) > SPAN) { low.push(a.y < b.y ? a : b); high.push(a.y < b.y ? b : a); }
    }
    if (!low.length) continue;
    const middle = (points) => new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
    const ring = new THREE.Box3().setFromPoints(high);
    strings.push({ saddle: middle(low), nut: middle(high), radius: (ring.max.x - ring.min.x) / 2, faces: [], ends: [middle(low), middle(high)] });
  }
  strings.sort((a, b) => a.nut.x - b.nut.x);
  if (!strings.length) return strings;
  // 残りのかたまりは、端がつながっている弦のもの
  const left = parts.map((part) => ({ part, points: [...new Set(part.faces.flatMap((f) => [0, 1, 2].map((n) => list[f * 3 + n])))].map(point) }));
  const loose = new Set(left);
  for (let found = true; found;) {
    found = false;
    for (const one of loose) {
      let best = [0.0035, null];
      for (const s of strings) for (const end of s.ends) for (const v of one.points) { const far = v.distanceTo(end); if (far < best[0]) best = [far, s]; }
      const s = best[1];
      if (!s) continue;
      s.faces.push(...one.part.faces);
      for (const v of one.points) if (!s.ends.some((end) => end.distanceTo(v) < s.radius * 2.2 + 0.0004)) s.ends.push(v);
      loose.delete(one);
      found = true;
    }
  }
  for (const s of strings) {
    const above = s.ends.filter((v) => v.y > s.nut.y + 0.002).sort((a, b) => a.y - b.y);
    const below = s.ends.filter((v) => v.y < s.saddle.y - 0.001).sort((a, b) => b.y - a.y).slice(0, 4);
    s.path = [...below.reverse(), s.saddle, s.nut, ...above];
    s.at = below.length; // 駒の番号
  }
  strings.rest = [...loose].flatMap(({ part }) => part.faces); // フレットラップなど、弦でないもの
  return strings;
}

/** ペグのつまみを、軸ごとに見つける。posts = 弦を巻く軸。見つからなければ null */
export function buttonsOf(geometry, posts) {
  const parts = clusters(geometry);
  const found = posts.map(() => null);
  // 左右に分かれるヘッドは、隣の弦の軸が反対側へ大きく飛ぶか、先端へ上がってきた並びが下りに変わる
  const jumps = posts.map((post, i) => (i ? post.x - posts[i - 1].x : 0));
  const leap = jumps.findIndex((dx) => dx > 0.022);
  const turn = leap > 0 ? leap : posts.findIndex((post, i) => i > 1 && post.y < posts[i - 1].y + 1e-4);
  const apart = turn > 0;
  const edge = (s) => Math.max(...parts.map(({ center }) => (center.x - posts.reduce((sum, { x }) => sum + x, 0) / posts.length) * s));
  const only = edge(1) > edge(-1) ? 1 : -1; // 片側に並ぶヘッドの、つまみのある側
  for (const side of [-1, 1]) {
    const mine = posts.map((post, i) => ({ post, i })).filter(({ i }) => side === (apart ? (i < turn ? -1 : 1) : only));
    if (!mine.length) continue;
    const row = mine.length > 1 ? mine.map(({ post }) => post).sort((a, b) => a.y - b.y) : null;
    const lean = row ? (row.at(-1).x - row[0].x) / (row.at(-1).y - row[0].y) : 0; // 軸の並びの傾き
    const axis = new THREE.Vector3(side, -side * lean, 0).normalize();
    const base = mine[0].post;
    const far = ({ center }) => (center.x - base.x) * axis.x + (center.y - base.y) * axis.y;
    const along = (v) => (v.y - base.y) * axis.x - (v.x - base.x) * axis.y;
    const taken = [];
    for (const part of parts.filter((p) => far(p) > 0.012 && far(p) < 0.09 && Math.max(...p.size.toArray()) > 0.009).sort((a, b) => far(b) - far(a))) {
      if (taken.length === mine.length) break;
      if (taken.every((q) => Math.abs(along(q.center) - along(part.center)) > 0.013)) taken.push(part);
    }
    if (taken.length !== mine.length) return null;
    const order = mine.toSorted((a, b) => along(a.post) - along(b.post));
    taken.sort((a, b) => along(a.center) - along(b.center)).forEach((part, n) => {
      const extra = parts.filter((p) => p !== part && far(p) > far(part) - 0.004 && Math.abs(along(p.center) - along(part.center)) < 0.01); // つまみのネジなど
      found[order[n].i] = { center: part.center, size: part.size, axis, faces: [part, ...extra].flatMap((p) => p.faces) };
    });
  }
  return found.every(Boolean) ? found : null;
}

/** 弦を巻く軸を、弦ごとに見つける。返すのは [{ center, faces }]（軸・溝の壁・巻いた弦。座金とナットは回らないので入れない）と、軸の向き axis */
export function spindlesOf(geometry, posts, MM) {
  const parts = clusters(geometry);
  const wide = ({ size }) => Math.max(size.x, size.y);
  const flat = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const found = posts.map((post) => {
    const near = parts.filter((p) => p.size.z > 5 * MM && wide(p) < 16 * MM && p.box.min.z < post.z && p.box.max.z > post.z - MM && flat(p.center, post) < 8 * MM);
    if (!near.length) return null;
    const core = near.reduce((a, b) => (flat(b.center, post) < flat(a.center, post) ? b : a));
    const along = parts.filter((p) => p === core || wide(p) < wide(core) * 1.45 && p.box.min.z > core.box.min.z + 0.3 * MM && flat(p.center, core.center) < 3 * MM);
    return { center: core.center, faces: along.flatMap(({ faces }) => faces) };
  });
  if (!found.every(Boolean)) return null;
  // 角度の付いたヘッドでは、軸も傾く。軸の並ぶ面の傾きから求める
  const mean = (key) => found.reduce((sum, { center }) => sum + center[key], 0) / found.length;
  const [y, z] = [mean('y'), mean('z')];
  const slope = found.reduce((sum, { center }) => sum + (center.y - y) * (center.z - z), 0) / found.reduce((sum, { center }) => sum + (center.y - y) ** 2, 0);
  found.axis = new THREE.Vector3(0, -slope, 1).normalize();
  return found;
}

/** ヘッドの先の、一番高い所の横の位置 */
function tipOf(geometry, high) {
  if (!geometry) return 0;
  const { position } = geometry.attributes;
  const xs = Array.from(geometry.index.array).filter((i) => position.getY(i) > high - 0.004).map((i) => position.getX(i));
  return xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
}

/** ストリングワインダー。つまみにかぶせる口が原点、軸は +z の向き。大きさはつまみに合わせ、ハンドルの寸法は推測 */
function winder(parent, MM, size) {
  const body = group(parent);
  const [dark, blue] = [paint('#1f2024', 0.5), paint('#2b4d8c', 0.45)];
  const [w, h] = [size + 5 * MM, 13 * MM];
  for (const [x, y, dx, dy] of [[0, 1, w, 2 * MM], [0, -1, w, 2 * MM], [1, 0, 2 * MM, h], [-1, 0, 2 * MM, h]]) mesh(new THREE.BoxGeometry(dx, dy, 20 * MM).translate(x * w / 2, y * h / 2, 2 * MM), dark, body);
  mesh(new THREE.BoxGeometry(w + 2 * MM, h + 2 * MM, 3 * MM).translate(0, 0, 13 * MM), dark, body);
  mesh(new THREE.BoxGeometry(12 * MM, 52 * MM, 6 * MM).translate(0, 20 * MM, 17 * MM), dark, body);
  mesh(turned([[4, 18], [4, 26], [9, 28], [10.5, 40], [10, 74], [7, 80], [0, 81]]).translate(0, 40 * MM, 0), blue, body);
  return body;
}

/** チューナーの画面。音名と針を描き直す。返すのは { map, show(音名, ずれ), done } */
function dial() {
  const image = Object.assign(document.createElement('canvas'), { width: 256, height: 192 });
  const pen = image.getContext('2d');
  const map = new THREE.CanvasTexture(image);
  map.colorSpace = THREE.SRGBColorSpace;
  let shown = '';
  return {
    map,
    done: () => map.dispose(),
    /** off = ずれ（-1〜1、0 で合った） */
    show(name, off) {
      const key = `${name}${Math.round(off * 60)}`;
      if (key === shown) return;
      shown = key;
      const tone = Math.abs(off) < 0.06 ? '#3ee07a' : '#ffb03a';
      pen.fillStyle = '#0b0e12';
      pen.fillRect(0, 0, 256, 192);
      const tick = (a, from, to, color, width) => {
        pen.strokeStyle = color;
        pen.lineWidth = width;
        pen.beginPath();
        pen.moveTo(128 + Math.sin(a) * from, 176 - Math.cos(a) * from);
        pen.lineTo(128 + Math.sin(a) * to, 176 - Math.cos(a) * to);
        pen.stroke();
      };
      for (let i = -5; i <= 5; i++) tick(i / 5 * 0.95, 128, i ? 142 : 156, i ? '#4a5563' : tone, 5);
      tick(off * 0.95, 84, 124, tone, 7);
      pen.fillStyle = tone;
      pen.font = 'bold 84px sans-serif';
      pen.textAlign = 'center';
      pen.fillText(name, 128, 176);
      map.needsUpdate = true;
    },
  };
}
/** 角の丸い板。中心が原点、裏が z = 0 */
const slab = (w, h, r, depth, MM) => {
  const [x, y, k] = [w / 2, h / 2, r].map((v) => v * MM);
  const shape = new THREE.Shape().moveTo(-x + k, -y).lineTo(x - k, -y).quadraticCurveTo(x, -y, x, -y + k).lineTo(x, y - k).quadraticCurveTo(x, y, x - k, y).lineTo(-x + k, y).quadraticCurveTo(-x, y, -x, y - k).lineTo(-x, -y + k).quadraticCurveTo(-x, -y, -x + k, -y);
  return new THREE.ExtrudeGeometry(shape, { depth: depth * MM, bevelEnabled: true, bevelSize: 0.8 * MM, bevelThickness: 0.8 * MM, bevelOffset: -0.8 * MM, bevelSegments: 2 });
};
const screen = (w, h, map, MM, flip, body) => {
  const face = mesh(new THREE.PlaneGeometry(w * MM, h * MM), new THREE.MeshBasicMaterial({ map, toneMapped: false, side: THREE.DoubleSide }), body);
  if (flip) face.scale.x = -1; // 左利きは楽器ごと左右を返してあるので、文字だけ戻す
  return face;
};

/** 足元に置く形のチューナー。原点は底の中央。73 × 129mm は公表値、画面と踏む板の位置は製品写真の比率、高さは傾けず 40mm とした。input = 差し込み口 */
function pedal(parent, MM, flip) {
  const body = group(parent);
  const [white, black, metal] = [paint('#dcdcd8', 0.45), paint('#17181b', 0.4), steel()];
  mesh(slab(73, 129, 5, 34, MM), white, body);
  mesh(slab(66, 44, 3, 4, MM).translate(0, 39 * MM, 34 * MM), black, body);
  mesh(slab(62, 50, 4, 7, MM).translate(0, -34 * MM, 34 * MM), paint('#3b4148', 0.85), body); // 踏む板
  const { map, show, done } = dial();
  screen(52, 39, map, MM, flip, body).position.set(0, 39 * MM, 39.2 * MM);
  for (const side of [-1, 1]) mesh(turned([[8, 0], [8, 2], [5, 2], [5, 5], [3.3, 5]], 6).rotateY(side * Math.PI / 2).translate(side * 36.5 * MM, 6 * MM, 17 * MM), metal, body);
  return { object: body, input: new THREE.Vector3(41.5 * MM, 6 * MM, 17 * MM), show, done };
}

/** シールドの先。原点は差し込み口に当たる所、金属の棒が -z、線が +z へ出る。棒 31mm、胴の太さと長さは製品写真の比率 */
function plug(parent, MM) {
  const body = group(parent);
  const gold = paint('#d2ad5c', 0.25, 0.95);
  mesh(turned([[0, -31], [1.6, -30.5], [3.1, -27.5], [2.3, -25], [3.17, -24], [3.17, 0], [6, 0], [6, 3]]), gold, body);
  mesh(turned([[3.2, -24.4], [3.2, -23.4]]), paint('#111214'), body);
  mesh(turned([[6, 3], [6.8, 4.5], [6.8, 32], [6, 36], [4.4, 45], [0, 45]]), paint('#1b1c1f', 0.45), body);
  return body;
}

/** ニッパー。刃の先が原点、握りが +y へ伸びる。形は写真の、短い刃と青い握り。全長 125mm は推測。squeeze(0〜1) で閉じる */
function nippers(parent, MM) {
  const body = group(parent);
  const [metal, blue] = [paint('#8d9196', 0.4, 0.8), paint('#2747b8', 0.5)];
  const halves = [-1, 1].map((side) => {
    const half = group(body);
    half.position.y = 30 * MM; // 留め軸。刃と握りは軸をはさんで反対の側にあり、握ると刃が閉じる
    const blade = new THREE.Shape().moveTo(0, -30 * MM).lineTo(side * 3 * MM, -29 * MM).lineTo(side * 9 * MM, -12 * MM).lineTo(side * 9 * MM, 5 * MM).lineTo(side * 7 * MM, 14 * MM).lineTo(side * 1.5 * MM, 12 * MM).lineTo(0, -4 * MM);
    mesh(new THREE.ExtrudeGeometry(blade, { depth: 7 * MM, bevelEnabled: false }).translate(0, 0, -3.5 * MM), metal, half);
    const bend = new THREE.CatmullRomCurve3([[4, 10], [9, 28], [15, 55], [14, 78], [8, 95]].map(([x, y]) => new THREE.Vector3(-side * x * MM, y * MM, 0)));
    mesh(new THREE.TubeGeometry(bend, 18, 5 * MM, 10), blue, half);
    mesh(new THREE.SphereGeometry(5 * MM, 12, 8).translate(-side * 8 * MM, 95 * MM, 0), blue, half);
    return half;
  });
  mesh(new THREE.CylinderGeometry(4.5 * MM, 4.5 * MM, 9 * MM, 20).rotateX(Math.PI / 2).translate(0, 30 * MM, 0), metal, body);
  return { object: body, squeeze: (k) => halves.forEach((half, i) => { half.rotation.z = (i ? 1 : -1) * (1 - k) * 0.24; }) };
}

/** ジャックの穴 { at 口の中心, way 外向き }。穴の口は質感の名前 'bore' の面（guitar_jack.js）。無ければ null */
export function boreOf(geometry) {
  const { finishes } = geometry.userData;
  const one = geometry.groups.find(({ count, materialIndex }) => count && finishes?.[materialIndex] === 'bore');
  if (!one) return null;
  const point = (i) => new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, geometry.index.array[i]);
  const mouth = new THREE.Box3();
  for (let i = one.start; i < one.start + Math.min(one.count, 48); i++) mouth.expandByPoint(point(i)); // 口は16枚の面。2つあれば初めのほう
  const [a, b, c] = [0, 1, 2].map((n) => point(one.start + n));
  return { at: mouth.getCenter(new THREE.Vector3()), way: b.sub(a).cross(c.sub(a)).normalize() };
}

/** 「完成」の文字。k = 出るまで（0〜1）、gone = 消えるまで（0〜1） */
function stamp(pen, w, h, k, gone) {
  const size = Math.min(w * 0.32, h * 0.3);
  const [scale, style] = [lerp(2.4, 1, k * k) + Math.sin(Math.min(1, k) * Math.PI) * 0.02, getComputedStyle(pen.canvas)];
  pen.save();
  pen.globalAlpha = clamp(k * 1.6) * (1 - gone);
  pen.translate(w / 2, h * 0.5);
  pen.rotate(-0.05);
  pen.scale(scale, scale);
  pen.font = `900 ${size}px ${style.getPropertyValue('--font') || 'sans-serif'}`;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.lineJoin = 'round';
  pen.lineWidth = size * 0.16;
  pen.strokeStyle = '#fff';
  pen.shadowColor = 'rgba(0,0,0,.35)';
  pen.shadowBlur = size * 0.14;
  pen.strokeText('完成', 0, 0);
  pen.shadowColor = 'transparent';
  pen.fillStyle = style.getPropertyValue('--accent') || '#d90f0f';
  pen.fillText('完成', 0, 0);
  pen.restore();
}

/** クリップチューナー。画面は絵で、音名と針を描き直す。縦横の比は写真（白い四角い枠に黒い画面）、大きさ 46×36mm は推測 */
function tuner(parent, MM, flip) {
  const body = group(parent);
  const white = paint('#d6d3ca', 0.4);
  mesh(slab(46, 36, 4, 7, MM), white, body);
  mesh(new THREE.BoxGeometry(12 * MM, 20 * MM, 5 * MM).translate(0, -22 * MM, 0), white, body);
  mesh(new THREE.BoxGeometry(18 * MM, 24 * MM, 3 * MM).translate(0, -34 * MM, -2 * MM), white, body); // ヘッドをはさむ板
  const { map, show, done } = dial();
  screen(40, 30, map, MM, flip, body).position.z = 8 * MM;
  return { object: body, show, done };
}

export default {
  id: 'tune',
  holds: ['string'],
  play(fx) {
    const { MM } = fx;
    const whole = fx.part('string');
    const strings = whole ? stringsOf(whole.geometry) : [];
    const notes = NOTES[strings.length];
    if (!notes) return null;
    const originals = fx.pieces('string');
    const { material } = originals[0].mesh;
    for (const { mesh: piece } of originals) piece.visible = false;
    const cutter = picker(whole.geometry, material, fx.props);
    const real = strings.map(({ faces }) => { const m = cutter.pick(faces); m.visible = false; return m; });
    const extra = strings.rest.length ? cutter.pick(strings.rest) : null;
    if (extra) extra.visible = false;

    // ペグ。つまみだけを別に回す
    const posts = strings.map(({ path }) => path.at(-1));
    const pegPart = fx.part('peg');
    const buttons = pegPart ? buttonsOf(pegPart.geometry, posts) : null;
    const spindles = buttons && spindlesOf(pegPart.geometry, posts, MM);
    let pegCutter = null;
    if (buttons) {
      const pegs = fx.pieces('peg');
      pegCutter = picker(pegPart.geometry, pegs[0].mesh.material, fx.props);
      const turning = [...buttons, ...(spindles || [])];
      const taken = new Set(turning.flatMap(({ faces }) => faces));
      pegCutter.pick(Array.from({ length: pegPart.geometry.index.count / 3 }, (_, i) => i).filter((i) => !taken.has(i)));
      for (const one of turning) { // 中心を軸に回せるようにする
        one.spin = group(fx.props);
        one.spin.position.copy(one.center);
        const inner = group(one.spin);
        inner.position.copy(one.center).negate();
        inner.add(pegCutter.pick(one.faces));
      }
      for (const { mesh: piece } of pegs) piece.visible = false;
    }
    const crank = buttons ? winder(fx.props, MM, Math.max(...buttons[0].size.toArray())) : null;
    if (crank) crank.visible = false;

    const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
    const count = strings.length;
    const jackPart = fx.part('jack');
    const bore = jackPart && boreOf(jackPart.geometry);
    const starts = strings.map((_, i) => 40 + (i ? FIRST * 0.92 + NEXT * (i - 1) : 0));
    const longOf = (i) => (i ? NEXT * 1.15 : FIRST);
    const strung = starts.at(-1) + longOf(count - 1);
    const pluggedAt = strung + 300 + PLUG; // 楽器の側
    const readyAt = bore ? pluggedAt + 330 + PLUG : strung + 160; // チューナーの側
    const tuneAt = (i) => readyAt + 170 + TUNE * i;
    const tuned = tuneAt(count);
    const cutAt = (i) => tuned + 190 + SNIP * i; // 刃が閉じる時
    const cut = cutAt(count - 1) + 160;
    const strumAt = cut + 560;
    const crossed = (i) => strumAt + STRUM * (i + 0.5) / count;
    const stampAt = strumAt + 1050;
    const length = stampAt + STAMP + HOLD;

    const skin = [steel('#b9bcc4'), steel('#cdd1da')];
    const skinOf = (i) => skin[i < (count === 6 ? 3 : count) ? 0 : 1];
    const wires = strings.map((_, i) => cord(fx.props, skinOf(i), 60, 6));
    const tails = strings.map((_, i) => cord(fx.props, skinOf(i), 14, 5));
    const pick = mesh(new THREE.ExtrudeGeometry(new THREE.Shape().moveTo(0, -15 * MM).bezierCurveTo(6 * MM, -11 * MM, 15 * MM, 4 * MM, 12 * MM, 10 * MM).bezierCurveTo(8 * MM, 15 * MM, -8 * MM, 15 * MM, -12 * MM, 10 * MM).bezierCurveTo(-15 * MM, 4 * MM, -6 * MM, -11 * MM, 0, -15 * MM), { depth: 0.9 * MM, bevelEnabled: false }), paint('#8a2f1d', 0.3), fx.props);
    const neckPart = fx.part('neck');
    const headTop = Math.max(neckPart?.box.max.y ?? 0, ...posts.map((p) => p.y));
    const flip = fx.props.scale.x < 0;
    const nutY = strings[0].nut.y;
    const tip = (nutY + headTop) / 2;
    const [left, right] = [Math.min(neckPart?.box.min.x ?? 0, pegPart?.box.min.x ?? 0), Math.max(neckPart?.box.max.x ?? 0, pegPart?.box.max.x ?? 0)];
    const meter = bore ? pedal(fx.props, MM, flip) : tuner(fx.props, MM, flip);
    const seat = bore ? V(right + 62 * MM, tip, posts[0].z - 45 * MM) : V(tipOf(neckPart?.geometry, headTop), headTop + 24 * MM, posts.at(-1).z + 2 * MM);
    const nipper = nippers(fx.props, MM);

    // シールド。両端の先と、間の線
    const cable = bore ? { ends: [plug(fx.props, MM), plug(fx.props, MM)], line: cord(fx.props, paint('#23252a', 0.6), 72, 10) } : null;
    const homes = bore && [{ at: bore.at, way: bore.way }, { at: seat.clone().add(meter.input), way: V(1, 0, 0) }];
    const bodyBox = fx.part('body').box;

    const noise = sounds(fx);
    const cue = cues([
      ...starts.flatMap((from, i) => {
        const long = longOf(i);
        return [
          [from, () => noise.rub(long * THROUGH / 1000, 4200, 0.03)],
          [from + long * THROUGH, () => noise.rub(long * (1 - THROUGH) / 1000, 1500, 0.07)],
          ...Array.from({ length: i ? 4 : 10 }, (_, n) => [from + long * lerp(THROUGH, 1, n / (i ? 4 : 10)), () => noise.tap(1500 + n * 60, 420, 0.07)]),
        ];
      }),
      ...(bore ? [pluggedAt, readyAt].map((at) => [at, () => { noise.tap(2300, 75, 0.45); noise.rub(0.12, 160, 0.3); }]) : []),
      ...strings.map((_, i) => [tuneAt(i), () => noise.pluck(notes[i][1], { loud: 0.3, seconds: 0.6, from: 0.9, glide: TUNE * 0.6 / 1000 })]),
      ...strings.map((_, i) => [cutAt(i), () => noise.tap(3900, 900, 0.2)]),
      ...strings.map((_, i) => [crossed(i), () => noise.pluck(notes[i][1], { loud: 0.3, seconds: 3.2 })]),
      [stampAt + STAMP * 0.8, () => noise.tap(320, 85, 0.6)],
    ]);

    // 見る所: ヘッド → ジャック → ヘッドとチューナー → ブリッジのあたり → 全体
    const near = { dx: 0, y: tip - 0.01, w: 0.24, h: (headTop - nutY) * 1.05 + 0.1, yaw: 0.42, pitch: 0.16 };
    const closeTo = (i) => ({ ...near, dx: buttons ? buttons[i].center.x * 0.45 : 0, y: posts[i].y, w: 0.21, h: Math.min(near.h, 0.19) }); // 巻いている軸のそば
    const [from, to] = [left - 0.01, seat.x + 104 * MM];
    const bench = bore ? { dx: (from + to) / 2, y: tip, w: to - from, h: near.h, yaw: 0.1, pitch: 0.1 } : { ...near, y: tip + 0.022, yaw: 0.04, pitch: 0.05 };
    const strum = { dx: 0, y: lerp(strings[0].saddle.y, nutY, 0.13), w: 0.24, h: 0.34, yaw: 0.3, pitch: 0.14 };
    const hole = bore && { dx: bore.at.x + bore.way.x * 0.03, y: bore.at.y + bore.way.y * 0.03, w: 0.26, h: 0.26, yaw: 0.2 + 0.6 * Math.max(0, bore.way.x), pitch: 0.12 + 0.5 * Math.min(0, bore.way.y) * (1 - Math.abs(bore.way.z)) };
    const shot = camera(fx, [
      [0, closeTo(0)], ...starts.slice(1).map((at, i) => [at + (i ? 0 : -60), closeTo(i ? i + 1 : 0)]), [strung - 60, closeTo(count - 1)],
      ...(bore ? [[strung + 280, hole], [pluggedAt + 60, hole], [readyAt - 60, bench]] : [[readyAt, bench]]),
      [cut, bench], [strumAt - 60, strum], [strumAt + 360, strum], [stampAt, WHOLE], [length, WHOLE],
    ]);

    const points = Array.from({ length: 60 }, () => V());
    /** 弦の道の上の点。s = 0（駒の先）〜1（軸）、1 より先は余りの端 */
    const walks = strings.map(({ path }) => {
      const steps = [0];
      path.slice(1).forEach((p, n) => steps.push(steps[n] + p.distanceTo(path[n])));
      return (far, to) => {
        const n = Math.max(1, steps.findIndex((s) => s >= far));
        return far >= steps.at(-1) ? to.copy(path.at(-1)) : to.lerpVectors(path[n - 1], path[n], (far - steps[n - 1]) / (steps[n] - steps[n - 1]));
      };
    });
    const longs = strings.map(({ path }) => path.slice(1).reduce((sum, p, n) => sum + p.distanceTo(path[n]), 0));
    const TAIL = 95 * MM;
    const wayOf = (i) => (buttons ? Math.sign(posts[i].x - buttons[i].center.x) : 0); // 軸の回る向き
    /** つまみと軸を回す。k = 巻き終わりまで（0〜1）、fine = 合わせ終わりまで（0〜1）。返すのは [つまみの角度, 軸の角度] */
    const turnTo = (i, k, fine) => {
      const [knob, post] = SPINS[i ? 1 : 0].map((turns, n) => k * (turns * FULL - LAST[n]) + fine * LAST[n]);
      if (buttons) buttons[i].spin.quaternion.setFromAxisAngle(buttons[i].axis, knob);
      if (spindles) spindles[i].spin.quaternion.setFromAxisAngle(spindles.axis, -post * wayOf(i));
      return [knob, post * wayOf(i)];
    };
    /** 張る前の弦。shown = 見えている長さの割合、slack = たるみ、turn = 軸に巻いた角度、tail = 余りの長さ */
    const drape = (i, shown, slack, turn, tail) => {
      const total = longs[i] + tail;
      const reach = total * shown;
      const { saddle, nut, radius } = strings[i];
      const post = posts[i];
      points.forEach((p, n) => {
        const far = reach * n / 59;
        walks[i](far, p);
        if (far > longs[i]) { // 軸から出た余り。巻くと一緒に回る
          const s = far - longs[i];
          const a = Math.PI / 2 - turn;
          p.set(post.x + Math.cos(a) * s, post.y + Math.sin(a) * s, post.z + s * s * 3.5 + s * 0.15);
        }
        const q = clamp((p.y - saddle.y) / (nut.y - saddle.y));
        p.z += Math.sin(Math.PI * q) * slack * 34 * MM;
        p.x += Math.sin(Math.PI * q * 2 + i) * slack * 9 * MM;
        const h = clamp((p.y - nut.y) / Math.max(0.001, post.y - nut.y));
        if (p.y > nut.y && far <= longs[i]) p.z += Math.sin(Math.PI * h) * slack * 12 * MM;
      });
      wires[i].draw(points, radius);
    };
    /** 張った弦のゆれ。wide = 幅 */
    const shake = (i, wide, t) => {
      const { saddle, nut, radius } = strings[i];
      const phase = Math.sin(t * (0.21 + i * 0.023)) * wide;
      points.forEach((p, n) => {
        walks[i](longs[i] * n / 59, p);
        const q = clamp((p.y - saddle.y) / (nut.y - saddle.y));
        p.x += Math.sin(Math.PI * q) * phase;
      });
      // 角が丸まらないように、駒・ナットに一番近い点をそこへ置く
      for (const corner of [saddle, nut]) points.reduce((a, b) => (b.distanceTo(corner) < a.distanceTo(corner) ? b : a)).copy(corner);
      wires[i].draw(points, radius);
    };
    const [back, point] = [V(0, 0, 1), V()];
    /** 切る前の余りと、切ったあとに落ちる余り。fall = 0〜1 */
    const tailOf = (i, t, fall) => {
      const { x, y, z } = posts[i];
      const lean = Math.sin(t * 0.021 + i * 2) * 0.05 * Math.exp(-Math.max(0, t - starts[i] - longOf(i)) / 500) + (i - (count - 1) / 2) * 0.05;
      const list = points.slice(0, 14);
      list.forEach((p, n) => {
        const s = TAIL * n / 13;
        const a = Math.PI / 2 + LAST[1] * wayOf(i) * (1 - smooth(during(t, tuneAt(i), TUNE * 0.7))) - lean + fall * (i % 2 ? 2.2 : -2.2);
        p.set(x + Math.cos(a) * s + fall * (i % 2 ? -16 : 16) * MM, y + Math.sin(a) * s - fall * fall * 300 * MM, z + s * s * 3.5 + s * 0.15 + fall * 45 * MM);
      });
      tails[i].draw(list, strings[i].radius);
    };
    /** シールドの両端を置き、間をつなぐ。ks = それぞれの端の 0（離れている）〜1（刺さった） */
    const connect = (ks) => {
      const outs = homes.map(({ at, way }, i) => {
        const [end, k] = [cable.ends[i], ks[i]];
        end.quaternion.setFromUnitVectors(back, way);
        end.position.copy(at).addScaledVector(way, (k < 1 ? 33 + (1 - k) * 130 : 0.6) * MM);
        return { tail: end.position.clone().addScaledVector(way, 44 * MM), way };
      });
      const [a, b] = outs;
      const side = Math.max(bodyBox.max.x, b.tail.x) + 45 * MM;
      const low = V(a.tail.x + 65 * MM, Math.min(bodyBox.min.y - 50 * MM, a.tail.y - 75 * MM), seat.z); // 弦や胴の前を横切らないように、下へ垂らしてから回す
      const curve = new THREE.CatmullRomCurve3([a.tail, a.tail.clone().addScaledVector(a.way, 30 * MM), low, V(side, lerp(low.y, b.tail.y, 0.25), seat.z), V(side + 12 * MM, lerp(low.y, b.tail.y, 0.7), seat.z), b.tail.clone().addScaledVector(b.way, 55 * MM), b.tail], false, 'centripetal');
      cable.line.draw(curve.getPoints(71), 3.5 * MM);
    };
    return {
      length,
      view: shot.view,
      frame(t) {
        cue(t);
        shot.move(t);
        if (crank) crank.visible = false;
        if (extra) extra.visible = t > cut;
        strings.forEach((string, i) => {
          const k = (t - starts[i]) / longOf(i);
          const wire = wires[i];
          const wobble = Math.max(
            t > tuneAt(i) && t < tuneAt(i) + 500 ? 1.3 * Math.exp(-(t - tuneAt(i)) / 160) : 0,
            t > crossed(i) ? 3 * Math.exp(-(t - crossed(i)) / 620) : 0,
          );
          const tight = k >= 1;
          real[i].visible = tight && wobble < 0.04;
          wire.mesh.visible = k > 0 && !real[i].visible;
          if (k > 0 && !tight) {
            const wind = clamp((k - THROUGH) / (1 - THROUGH));
            const [knob, post] = turnTo(i, wind, 0);
            drape(i, smooth(k / THROUGH), k < THROUGH ? 0.55 : 1 - smooth(wind), post, TAIL);
            if (buttons && wind > 0) {
              const { center, axis } = buttons[i];
              crank.visible = true;
              crank.quaternion.setFromUnitVectors(back, axis);
              crank.rotateZ(knob);
              crank.position.copy(center).addScaledVector(axis, ((1 - smooth(wind * 9)) * 30 + smooth((wind - 0.9) * 10) * 30) * MM);
            }
          } else if (tight && wobble >= 0.04) shake(i, wobble * MM, t);
          const fall = clamp((t - cutAt(i)) / FALL);
          tails[i].mesh.visible = tight && fall < 1;
          if (tails[i].mesh.visible) tailOf(i, t, fall);
          // 合わせる
          if (tight) turnTo(i, 1, smooth(during(t, tuneAt(i), TUNE * 0.7)));
        });
        // シールド。強く加速して刺さる
        const thrust = (at) => during(t, at - PLUG, PLUG) ** 2.4;
        const leave = smooth(during(t, cut, 320));
        if (cable) {
          const on = t > pluggedAt - PLUG && leave < 1;
          for (const part of [...cable.ends, cable.line.mesh]) part.visible = on;
          if (on) connect([thrust(pluggedAt), thrust(readyAt) * (1 - leave)]);
        }
        // チューナー
        const on = bore ? 1 : smooth(during(t, strung - 60, 240));
        meter.object.visible = (bore ? t > strung + 120 : on > 0.01) && leave < 1;
        meter.object.position.set(seat.x + (bore ? leave * 160 * MM : 0), seat.y + (1 - on) * 40 * MM, seat.z + (1 - on + (bore ? 0 : leave)) * 60 * MM);
        if (!bore) meter.object.scale.setScalar(Math.max(0.01, on * (1 - leave)));
        const now = Math.max(0, Math.min(count - 1, Math.floor((t - tuneAt(0)) / TUNE)));
        const close = during(t, tuneAt(now), TUNE * 0.6);
        meter.show(notes[now][0], t < tuneAt(0) ? -0.85 : -0.85 * (1 - smooth(close)) + Math.sin(close * 9) * 0.07 * (1 - close));
        // 余りを切る
        const near2 = smooth(during(t, tuned - 40, 200)) * (1 - smooth(during(t, cut - 90, 200)));
        nipper.object.visible = near2 > 0.01;
        if (nipper.object.visible) {
          const n = clamp((t - cutAt(0)) / (SNIP * (count - 1))) * (count - 1);
          const i = Math.min(count - 1, Math.floor(n + 0.35)); // 切り終えたら、すぐ次へ
          const go = smooth(clamp((n + 0.35 - i) / 0.35));
          const before = posts[Math.max(0, i - 1)];
          nipper.object.position.lerpVectors(before, posts[i], go).add(point.set((1 - near2) * 90 * MM, (7 + (1 - near2) * 40) * MM, (6 + (1 - near2) * 90 + Math.sin(Math.PI * go) * 8) * MM));
          nipper.object.rotation.set(0.55, 0, -0.95);
          nipper.squeeze(1 - clamp(Math.min(...strings.map((_, m) => Math.abs(t - cutAt(m)))) / (SNIP * 0.45)));
        }
        // 一鳴らし
        const go = during(t, strumAt - 220, STRUM + 440);
        pick.visible = go > 0 && go < 1;
        const swing = lerp(-1.6, 1.6, clamp((t - strumAt + 90) / (STRUM + 180)));
        const [first, final] = [strings[0], strings.at(-1)];
        const at = first.saddle.clone().lerp(first.nut, 0.13);
        const to = final.saddle.clone().lerp(final.nut, 0.13);
        pick.position.set(lerp(at.x, to.x, (swing + 1) / 2), at.y + 9 * MM, at.z + (4 + 14 * Math.max(0, Math.abs(swing) - 1)) * MM);
        pick.rotation.set(-0.9, 0.15, 0.3);
        // 完成
        fx.over.clearRect(0, 0, fx.w, fx.h);
        const k = during(t, stampAt, STAMP);
        if (k > 0) stamp(fx.over, fx.w, fx.h, k, smooth(during(t, length - 260, 260)));
      },
      end() {
        noise.stop();
        cutter.release();
        pegCutter?.release();
        meter.done();
      },
    };
  },
};
