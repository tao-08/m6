/*
 * 組み立てモードの加工の動き: 弦を張って、ペグを回して合わせ、最後に一鳴らし。書き方は instrument_effects.js
 * 手順は写真から（島村楽器の弦交換の解説）: ブリッジに通す → ペグまで引いて、たるませる → ワインダーで巻く → 余りを切る →
 * ヘッドの先に付けたクリップチューナーを見ながら合わせる。太い弦から順に張る
 */
import * as THREE from './toon/vendor/three.module.js';
import { WHOLE, camera, clamp, clusters, cord, cues, during, group, lerp, mesh, paint, picker, smooth, sounds, steel, turned } from './instrument_fx_bench.js';

const FIRST = 1150; // 1本目は、通す・巻く・切るを見せる
const NEXT = 460;
const TUNE = 330; // 1本を合わせる
const STRUM = 200; // 弦を横切る
const RING = 2100; // 鳴っている間
const [THROUGH, WOUND, CUT] = [0.34, 0.84, 0.9]; // 1本の中の割合: 通し終わる、巻き終わる、切る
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

/** クリップチューナー。画面は絵で、音名と針を描き直す。縦横の比は写真（白い四角い枠に黒い画面）、大きさ 46×36mm は推測 */
function tuner(parent, MM, flip) {
  const body = group(parent);
  const white = paint('#d6d3ca', 0.4);
  const plate = new THREE.Shape();
  const [w, h, r] = [23, 18, 4].map((v) => v * MM);
  plate.moveTo(-w + r, -h).lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r).lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h).lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r).lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h);
  mesh(new THREE.ExtrudeGeometry(plate, { depth: 7 * MM, bevelEnabled: true, bevelSize: 0.8 * MM, bevelThickness: 0.8 * MM, bevelSegments: 2 }), white, body);
  mesh(new THREE.BoxGeometry(12 * MM, 20 * MM, 5 * MM).translate(0, -22 * MM, 0), white, body);
  mesh(new THREE.BoxGeometry(18 * MM, 24 * MM, 3 * MM).translate(0, -34 * MM, -2 * MM), white, body); // ヘッドをはさむ板
  const image = Object.assign(document.createElement('canvas'), { width: 256, height: 192 });
  const pen = image.getContext('2d');
  const map = new THREE.CanvasTexture(image);
  map.colorSpace = THREE.SRGBColorSpace;
  const face = mesh(new THREE.PlaneGeometry(40 * MM, 30 * MM).translate(0, 0, 8 * MM), new THREE.MeshBasicMaterial({ map, toneMapped: false }), body);
  if (flip) face.scale.x = -1; // 左利きは楽器ごと左右を返してあるので、文字だけ戻す
  let shown = '';
  return {
    object: body,
    done: () => map.dispose(),
    /** off = ずれ（-1〜1、0 で合った） */
    show(name, off) {
      const key = `${name}${Math.round(off * 60)}`;
      if (key === shown) return;
      shown = key;
      const right = Math.abs(off) < 0.06;
      const tone = right ? '#3ee07a' : '#ffb03a';
      pen.fillStyle = '#0b0e12';
      pen.fillRect(0, 0, 256, 192);
      pen.lineWidth = 5;
      for (let i = -5; i <= 5; i++) {
        const a = i / 5 * 0.95;
        pen.strokeStyle = i ? '#4a5563' : tone;
        pen.beginPath();
        pen.moveTo(128 + Math.sin(a) * 128, 176 - Math.cos(a) * 128);
        pen.lineTo(128 + Math.sin(a) * (i ? 142 : 156), 176 - Math.cos(a) * (i ? 142 : 156));
        pen.stroke();
      }
      pen.strokeStyle = tone;
      pen.lineWidth = 7;
      pen.beginPath();
      pen.moveTo(128 + Math.sin(off * 0.95) * 84, 176 - Math.cos(off * 0.95) * 84);
      pen.lineTo(128 + Math.sin(off * 0.95) * 124, 176 - Math.cos(off * 0.95) * 124);
      pen.stroke();
      pen.fillStyle = tone;
      pen.font = 'bold 84px sans-serif';
      pen.textAlign = 'center';
      pen.fillText(name, 128, 176);
      map.needsUpdate = true;
    },
  };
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
    let pegCutter = null;
    if (buttons) {
      const pegs = fx.pieces('peg');
      pegCutter = picker(pegPart.geometry, pegs[0].mesh.material, fx.props);
      const taken = new Set(buttons.flatMap(({ faces }) => faces));
      pegCutter.pick(Array.from({ length: pegPart.geometry.index.count / 3 }, (_, i) => i).filter((i) => !taken.has(i)));
      for (const one of buttons) {
        const spin = group(fx.props);
        spin.position.copy(one.center);
        const inner = group(spin);
        inner.position.copy(one.center).negate();
        inner.add(pegCutter.pick(one.faces));
        one.spin = spin;
      }
      for (const { mesh: piece } of pegs) piece.visible = false;
    }
    const crank = buttons ? winder(fx.props, MM, Math.max(...buttons[0].size.toArray())) : null;
    if (crank) crank.visible = false;

    const count = strings.length;
    const starts = strings.map((_, i) => 60 + (i ? FIRST * 0.92 + NEXT * (i - 1) : 0));
    const longOf = (i) => (i ? NEXT * 1.12 : FIRST);
    const strung = starts.at(-1) + longOf(count - 1);
    const tuneAt = (i) => strung + 260 + TUNE * i;
    const tuned = tuneAt(count);
    const strumAt = tuned + 520;
    const crossed = (i) => strumAt + STRUM * (i + 0.5) / count;
    const length = strumAt + RING;

    const skin = [steel('#b9bcc4'), steel('#cdd1da')];
    const wires = strings.map((_, i) => cord(fx.props, skin[i < (count === 6 ? 3 : count) ? 0 : 1], 60, 6));
    const scrap = cord(fx.props, skin[0], 14, 5);
    const pick = mesh(new THREE.ExtrudeGeometry(new THREE.Shape().moveTo(0, -15 * MM).bezierCurveTo(6 * MM, -11 * MM, 15 * MM, 4 * MM, 12 * MM, 10 * MM).bezierCurveTo(8 * MM, 15 * MM, -8 * MM, 15 * MM, -12 * MM, 10 * MM).bezierCurveTo(-15 * MM, 4 * MM, -6 * MM, -11 * MM, 0, -15 * MM), { depth: 0.9 * MM, bevelEnabled: false }), paint('#8a2f1d', 0.3), fx.props);
    const headTop = Math.max(...(fx.part('neck') ? [fx.part('neck').box.max.y] : [0]), ...posts.map((p) => p.y));
    const meter = tuner(fx.props, MM, fx.props.scale.x < 0);
    const seat = new THREE.Vector3(tipOf(fx.part('neck')?.geometry, headTop), headTop + 24 * MM, posts.at(-1).z + 2 * MM);
    meter.object.position.copy(seat);

    const noise = sounds(fx);
    const cue = cues([
      ...starts.flatMap((from, i) => {
        const long = longOf(i);
        return [
          [from, () => noise.rub(long * THROUGH / 1000, 4200, 0.035)],
          ...Array.from({ length: i ? 3 : 8 }, (_, n) => [from + long * lerp(THROUGH + 0.04, WOUND, n / (i ? 3 : 8)), () => noise.tap(1500 + n * 60, 420, 0.07)]),
          [from + long * CUT, () => noise.tap(3900, 900, 0.16)],
        ];
      }),
      ...strings.map((_, i) => [tuneAt(i), () => noise.pluck(notes[i][1], { loud: 0.3, seconds: 0.75, from: 0.92, glide: TUNE * 0.62 / 1000 })]),
      ...strings.map((_, i) => [crossed(i), () => noise.pluck(notes[i][1], { loud: 0.3, seconds: 3.4 })]),
    ]);

    // 見る所: ヘッド → チューナー → 全体
    const nutY = strings[0].nut.y;
    const tip = (nutY + headTop) / 2;
    const near = { y: tip - 0.01, w: 0.24, h: (headTop - nutY) * 1.05 + 0.1, yaw: 0.42, pitch: 0.16 };
    const strum = { y: lerp(strings[0].saddle.y, nutY, 0.13), w: 0.24, h: 0.34, yaw: 0.3, pitch: 0.14 };
    const shot = camera(fx, [
      [0, near], [strung - 100, { ...near, yaw: 0.25 }], [strung + 240, { ...near, y: tip + 0.022, yaw: 0.06, pitch: 0.05 }], [tuned, { ...near, y: tip + 0.022, yaw: 0.02, pitch: 0.05 }], [strumAt - 60, strum], [strumAt + 700, strum], [length - 250, WHOLE], [length, WHOLE],
    ]);

    const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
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
    const turnsOf = (i) => (i ? 1.5 : 3) * Math.PI * 2; // 軸に巻く角度
    const angleOf = (i) => turnsOf(i) * 2.2; // その間につまみが回る角度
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
    const back = V(0, 0, 1);
    return {
      length,
      view: shot.view,
      frame(t) {
        cue(t);
        shot.move(t);
        if (crank) crank.visible = false;
        scrap.mesh.visible = false;
        if (extra) extra.visible = t > tuned;
        strings.forEach((string, i) => {
          const long = longOf(i);
          const k = (t - starts[i]) / long;
          const wire = wires[i];
          const wobble = Math.max(
            t > tuneAt(i) && t < tuneAt(i) + 700 ? 1.3 * Math.exp(-(t - tuneAt(i)) / 200) : 0,
            t > crossed(i) ? 3 * Math.exp(-(t - crossed(i)) / 620) : 0,
          );
          const tight = k >= CUT;
          real[i].visible = tight && wobble < 0.04;
          wire.mesh.visible = k > 0 && !real[i].visible;
          if (k > 0 && !tight) {
            const wind = clamp((k - THROUGH) / (WOUND - THROUGH));
            const turns = turnsOf(i);
            drape(i, smooth(k / THROUGH), k < THROUGH ? 0.55 : 1 - smooth(wind) || 0, buttons ? smooth(wind) * turns * Math.sign(posts[i].x - buttons[i].center.x) : 0, TAIL);
            if (buttons && wind > 0) {
              const { center, axis, spin } = buttons[i];
              const a = wind * angleOf(i);
              spin.rotation.set(0, 0, 0);
              spin.rotateOnAxis(axis, a);
              crank.visible = true;
              crank.quaternion.setFromUnitVectors(back, axis);
              crank.rotateZ(a);
              crank.position.copy(center).addScaledVector(axis, (1 - smooth(wind * 9)) * 30 * MM + smooth((k - WOUND) * 14) * 40 * MM);
            }
          } else if (tight && wobble >= 0.04) shake(i, wobble * MM, t);
          // 切った余りが落ちる
          const fall = (t - starts[i] - long * CUT) / 420;
          if (fall > 0 && fall < 1 && (i === count - 1 || t < starts[i + 1] + longOf(i + 1) * CUT)) {
            const drop = points.slice(0, 14);
            drop.forEach((p, n) => p.set(posts[i].x + n * 4 * MM + fall * 22 * MM, posts[i].y + (n * 5 - fall * fall * 260) * MM + Math.sin(n * 0.3) * 6 * MM, posts[i].z + (6 + fall * 50 + n * 0.8) * MM));
            scrap.draw(drop, string.radius);
          }
          // 合わせる
          const q = during(t, tuneAt(i), TUNE * 0.7);
          if (buttons && q > 0) { buttons[i].spin.rotation.set(0, 0, 0); buttons[i].spin.rotateOnAxis(buttons[i].axis, angleOf(i) + smooth(q) * 1.9); }
        });
        // チューナー
        const on = smooth(during(t, strung - 60, 240)) * (1 - smooth(during(t, tuned + 60, 220)));
        meter.object.visible = on > 0.01;
        meter.object.position.set(seat.x, seat.y + (1 - on) * 40 * MM, seat.z + (1 - on) * 60 * MM);
        meter.object.scale.setScalar(Math.max(0.01, on));
        const now = Math.max(0, Math.min(count - 1, Math.floor((t - tuneAt(0)) / TUNE)));
        const near2 = during(t, tuneAt(now), TUNE * 0.62);
        meter.show(notes[now][0], t < tuneAt(0) ? -0.85 : -0.85 * (1 - smooth(near2)) + Math.sin(near2 * 9) * 0.07 * (1 - near2));
        // 一鳴らし
        const go = during(t, strumAt - 220, STRUM + 440);
        pick.visible = go > 0 && go < 1;
        const swing = lerp(-1.6, 1.6, clamp((t - strumAt + 90) / (STRUM + 180)));
        const [first, final] = [strings[0], strings.at(-1)];
        const at = first.saddle.clone().lerp(first.nut, 0.13);
        const to = final.saddle.clone().lerp(final.nut, 0.13);
        pick.position.set(lerp(at.x, to.x, (swing + 1) / 2), at.y + 9 * MM, at.z + (4 + 14 * Math.max(0, Math.abs(swing) - 1)) * MM);
        pick.rotation.set(-0.9, 0.15, 0.3);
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
