/*
 * =====================================================================
 *  assets/instrument_fx_bench.js — 組み込みの動き（inlay・fret・solder・tune）が使う作業台
 * =====================================================================
 *  道具（ハンマー・研磨の台・ひも状の物）、指板の面、部品の切り分け、音、視点の移動。
 *  寸法は実物の写真から測った比率に、よくある大きさを当てたもの。基準にした長さは各関数に書く。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { FRET_TOP } from './guitar_neck.js';
import { MM } from './guitar_rules.js';

const PARTS = 4; // 部品と同じ順番で描く（instrument_making.js の ORDER.parts）。胴の穴の中にも入って見える
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const clamp = (k) => Math.max(0, Math.min(1, k));
export const smooth = (k) => { const t = clamp(k); return t * t * (3 - 2 * t); };
export const lerp = (a, b, k) => a + (b - a) * k;
/** from から long ミリ秒の間に 0〜1 */
export const during = (t, from, long) => clamp((t - from) / long);

/* ----- 形 ----- */
export const paint = (color, roughness = 0.5, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide, ...more });
export const brass = () => paint('#bfa05a', 0.36, 0.85);
export const steel = (color = '#c3c8d2') => paint(color, 0.25, 0.95);

export function mesh(geometry, material, parent) {
  const m = new THREE.Mesh(geometry, material);
  m.renderOrder = PARTS;
  m.raycast = () => {};
  parent?.add(m);
  return m;
}
export function group(parent) {
  const g = new THREE.Group();
  parent.add(g);
  return g;
}
/** 回転体。line = [[半径, 高さ], …]（mm）、軸は +z */
export const turned = (line, sides = 28) => new THREE.LatheGeometry(line.map(([r, h]) => new THREE.Vector2(r * MM, h * MM)), sides).rotateX(Math.PI / 2);

/** 打つ面が原点、頭が +z、柄が +x へ伸びるハンマーを、柄の端を軸に振る */
function swinging(parent, reach, fill) {
  const pivot = group(parent);
  const body = group(pivot);
  body.position.x = -reach * MM;
  fill(body);
  return {
    object: pivot,
    /** at = 打つ所、up = 持ち上げた角度（ラジアン）、turn = 柄の向き */
    pose({ x, y, z }, up, turn = 0) {
      pivot.rotation.set(0, up, turn, 'ZYX');
      pivot.position.set(x + Math.cos(turn) * reach * MM, y + Math.sin(turn) * reach * MM, z);
    },
  };
}
/** 柄。from から先へ太くなる。line = [[長さの位置, 半径], …]（mm） */
const handle = (line, high, material, body) => mesh(turned(line.map(([at, r]) => [r, at]), 18).rotateY(Math.PI / 2).scale(1, 1.25, 1).translate(0, 0, high * MM), material, body);

/** フレット用のハンマー。片側が真ちゅう、反対が橙の樹脂。比率は写真2枚（頭の長さ : 太さ : 柄 = 1 : 0.35 : 3.4）、頭の長さ 75mm は推測 */
export const fretHammer = (parent) => swinging(parent, 225, (body) => {
  mesh(turned([[0, 0], [12.4, 0], [13.2, 0.8], [13.2, 16], [0, 16]]), brass(), body);
  mesh(turned([[13.6, 16], [13.6, 52]]), paint('#7d848c', 0.55, 0.35), body);
  mesh(turned([[0, 75], [12.4, 75], [13.4, 74], [13.4, 52], [0, 52]]), paint('#f0551c', 0.45), body);
  handle([[12, 6.5], [60, 7], [150, 9.5], [215, 12], [240, 11], [243, 0]], 34, paint('#4a2a20', 0.5), body);
});
/** 小さな真ちゅうのハンマー。くびれの入った3つの胴と、籐を巻いた柄。太さは写真の 6.35mm の貝の丸から測った（約 15mm） */
export const brassHammer = (parent) => swinging(parent, 170, (body) => {
  const barrel = (z) => [[6.4, z], [7.6, z + 1.6], [7.6, z + 13.4], [6.4, z + 15]];
  mesh(turned([[0, 0], ...barrel(0), [5.6, 16.5], ...barrel(18), [5.6, 34.5], ...barrel(36), [0, 51]]), brass(), body);
  const wound = [[7, 3.6]];
  for (let at = 10; at < 165; at += 3) wound.push([at, 4.6], [at + 1.5, 5.1]);
  handle([...wound, [167, 0]], 25.5, paint('#d8b064', 0.6), body);
});

/** 研磨の台。底が指板の丸みに合い、下に紙やすりを貼る。原点は底の中央、長さは y。crown = 端までの下がり */
export function sander(parent, { long, half, crown, wood = '#d9b47c', high = 30, humped = false }) {
  const body = group(parent);
  const [w, n] = [half * 1.04, 10];
  const under = (x) => -crown * (x / half) ** 2;
  const xs = Array.from({ length: n + 1 }, (_, i) => -w + 2 * w * i / n);
  const block = (top, bottom) => {
    const shape = new THREE.Shape(xs.map((x) => new THREE.Vector2(x, under(x) + bottom * MM)));
    for (const x of humped ? [w * 0.8, w * 0.45, -w * 0.45, -w * 0.8] : [w, -w]) shape.lineTo(x, (Math.abs(x) < w * 0.5 || !humped ? top : top * 0.55) * MM);
    return new THREE.ExtrudeGeometry(shape, { depth: long, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, long / 2, 0); // 断面の高さが +z、奥行きが y
  };
  mesh(block(high, 0.7), paint(wood, 0.6), body);
  mesh(block(0.7, 0), paint('#6b4a34', 0.95), body);
  return body;
}

/** 曲げた線（フレットの線・弦・はんだ）。draw(点の並び, 半径) で毎回形を変える */
export function cord(parent, material, count, sides = 6) {
  const g = new THREE.BufferGeometry();
  const [position, normal] = [0, 1].map(() => new THREE.BufferAttribute(new Float32Array(count * sides * 3), 3));
  g.setAttribute('position', position);
  g.setAttribute('normal', normal);
  const index = [];
  for (let i = 0; i < count - 1; i++) for (let s = 0; s < sides; s++) {
    const [a, b] = [i * sides + s, i * sides + (s + 1) % sides];
    index.push(a, b, a + sides, b, b + sides, a + sides);
  }
  g.setIndex(index);
  const m = mesh(g, material, parent);
  m.frustumCulled = false;
  const [way, side, up, out] = [V(), V(), V(), V()];
  return {
    mesh: m,
    draw(points, radius) {
      m.visible = points.length > 1;
      if (!m.visible) return;
      for (let i = 0; i < count; i++) {
        const at = points[Math.min(i, points.length - 1)];
        const j = Math.min(i, points.length - 1);
        way.subVectors(points[Math.min(j + 1, points.length - 1)], points[Math.max(j - 1, 0)]).normalize();
        // 前の輪の向きを引き継ぐ。1つごとに決めると、向きの変わる所でくびれる
        if (i) side.addScaledVector(way, -side.dot(way)).normalize();
        else side.crossVectors(way, Math.abs(way.z) > 0.9 ? out.set(0, 1, 0) : out.set(0, 0, 1)).normalize();
        up.crossVectors(side, way);
        for (let s = 0; s < sides; s++) {
          const a = s / sides * Math.PI * 2;
          out.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
          normal.setXYZ(i * sides + s, out.x, out.y, out.z);
          position.setXYZ(i * sides + s, at.x + out.x * radius, at.y + out.y * radius, at.z + out.z * radius);
        }
      }
      position.needsUpdate = normal.needsUpdate = true;
    },
  };
}

/** 部品の形だけを写した、自分で色を付けられる形 */
export function outlineOf(geometry) {
  const { position } = geometry.attributes;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(geometry.index.array).flatMap((i) => [position.getX(i), position.getY(i), position.getZ(i)]), 3));
  g.computeVertexNormals();
  return g;
}

/** つながった面のかたまりに分ける。返すのは [{ faces: [面の番号…], box, center, size }] */
export function clusters(geometry) {
  const { position } = geometry.attributes;
  const list = geometry.index.array;
  const [ids, above] = [new Map(), []];
  const root = (i) => { while (above[i] !== i) i = above[i] = above[above[i]]; return i; };
  const idOf = (i) => {
    const key = `${Math.round(position.getX(i) * 2e4)},${Math.round(position.getY(i) * 2e4)},${Math.round(position.getZ(i) * 2e4)}`; // 0.05mm 以内は同じ点
    if (!ids.has(key)) { ids.set(key, above.length); above.push(above.length); }
    return ids.get(key);
  };
  const corners = Array.from(list, idOf);
  for (let i = 0; i < corners.length; i += 3) { above[root(corners[i])] = root(corners[i + 1]); above[root(corners[i + 1])] = root(corners[i + 2]); }
  const found = new Map();
  const v = V();
  corners.forEach((c, i) => {
    const key = root(c);
    if (!found.has(key)) found.set(key, { faces: [], box: new THREE.Box3() });
    const one = found.get(key);
    if (i % 3 === 0) one.faces.push(i / 3);
    one.box.expandByPoint(v.fromBufferAttribute(position, list[i]));
  });
  return [...found.values()].map((one) => ({ ...one, center: one.box.getCenter(V()), size: one.box.getSize(V()) }));
}

/** 面を選んで、元と同じ材質の別の形にする。頂点は共有なので、終わりに release() で外す */
export function picker(geometry, material, parent) {
  const made = [];
  return {
    pick(faces) {
      const wanted = new Set(faces);
      const g = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(geometry.attributes)) g.setAttribute(name, attribute);
      const index = [];
      for (const { start, count, materialIndex } of geometry.groups) {
        const at = index.length;
        for (let i = start; i < start + count; i += 3) if (wanted.has(i / 3)) index.push(...geometry.index.array.subarray(i, i + 3));
        if (index.length > at) g.addGroup(at, index.length - at, materialIndex);
      }
      g.setIndex(index);
      const m = mesh(g, material, parent);
      made.push(m);
      return m;
    },
    /** 共有の頂点と材質を、片付けられないように外す */
    release() { for (const m of made) { for (const name of Object.keys(m.geometry.attributes)) m.geometry.deleteAttribute(name); m.material = new THREE.MeshBasicMaterial(); m.visible = false; } },
  };
}

/* ----- 指板 ----- */
/**
 * 指板の面に沿った台。rig の中では、x = 横、y = ネックに沿ってヘッドの向き、z = 面から上。
 * frets = 胴の側からの [{ y, half, piece }]。フレットの無い形は null
 */
export function board(fx) {
  const pieces = fx.pieces('fret').toReversed();
  if (pieces.length < 2) return null;
  const tall = FRET_TOP - 0.015;
  const spans = pieces.map((piece) => {
    const { position } = piece.mesh.geometry.attributes;
    const box = new THREE.Box3();
    const v = V();
    for (const i of piece.mesh.geometry.index.array) box.expandByPoint(v.fromBufferAttribute(position, i));
    return { piece, y: (box.min.y + box.max.y) / 2, half: box.max.x, top: box.max.z, low: box.min.z };
  });
  const [first, last] = [spans[0], spans.at(-1)];
  const slope = Math.atan2(last.top - first.top, last.y - first.y);
  const rig = group(fx.props);
  rig.position.set(0, first.y, first.top - tall);
  rig.rotation.x = slope;
  const crown = Math.max(0, first.top - tall - first.low) / first.half ** 2; // 端の下がり = crown × x²
  const frets = spans.map(({ piece, y, half }) => ({ piece, half, y: (y - first.y) / Math.cos(slope) }));
  const surface = (x) => -crown * x * x;
  /** 面に沿った帯。wide = y の幅 */
  const strip = (y, half, wide, high, material, steps = 8) => {
    const g = new THREE.PlaneGeometry(half * 2, wide, steps, 1);
    const at = g.attributes.position;
    for (let i = 0; i < at.count; i++) at.setZ(i, surface(at.getX(i)) + high);
    g.computeVertexNormals();
    const m = mesh(g, material, rig);
    m.position.y = y;
    return m;
  };
  return {
    rig, frets, surface, strip, tall, crown,
    length: frets.at(-1).y,
    widthAt: (y) => lerp(first.half, last.half, clamp(y / frets.at(-1).y)),
    /** フレットを打つ前の溝 */
    slots() { const dark = paint('#140d0a', 1); return frets.map(({ y, half }) => strip(y, half, 0.65 * MM, 0.1 * MM, dark)); },
    /** rig の y → 楽器の中の y */
    toBody: (y) => first.y + y * Math.cos(slope),
  };
}

/* ----- 視点 ----- */
/** 動きの終わりに戻る見る所。工程が高さを決めていれば（fx.home）それを、無ければ全体が入る所を使う */
export const WHOLE = { y: null, dx: 0, w: 0.46, h: 1.14, yaw: 0.25, pitch: 0.12 };
/**
 * 動きの間に見る所を移す。instrument_effects.js は view を毎フレーム読み直すので、中身を書き換えると視点が付いてくる。
 * scale = 楽器の中の座標から画面の座標への倍率。stops = [[時刻, 見る所], …]
 */
export function camera(fx, stops) {
  const scale = fx.props.scale.y;
  const middle = -(fx.props.position.y + fx.props.parent.position.y); // 全体を見るときの中心の高さ
  const ready = stops.map(([at, view]) => [at, view === WHOLE && fx.home?.y !== undefined ? { dx: 0, ...fx.home, y: fx.home.y } : { ...view, y: view.y === null ? middle : view.y * scale, dx: (view.dx || 0) * scale }]);
  const view = { ...ready[0][1] };
  return {
    view,
    move(t) {
      const n = ready.findLastIndex(([at]) => t >= at);
      const [a, b] = [ready[Math.max(0, n)], ready[Math.min(ready.length - 1, n + 1)]];
      const k = a === b ? 1 : smooth((t - a[0]) / (b[0] - a[0]));
      for (const key of ['y', 'dx', 'w', 'h', 'yaw', 'pitch']) view[key] = lerp(a[1][key], b[1][key], k);
    },
  };
}

/** 決めた時刻に1回ずつ呼ぶ。list = [[時刻, 関数], …]。遅れて何個も過ぎたら、古いものは鳴らさない */
export function cues(list) {
  const waiting = list.toSorted((a, b) => a[0] - b[0]);
  return (t) => {
    while (waiting.length && waiting[0][0] <= t) {
      const [at, act] = waiting.shift();
      if (t - at < 250) act();
    }
  };
}

/* ----- 音 ----- */
/** 音を出してはいけないときは、何もしない同じ形を返す */
export function sounds(fx) {
  const context = fx.audio();
  if (!context) return { tap() {}, rub() {}, sizzle() {}, pluck() {}, stop() {} };
  const out = context.createGain();
  const boost = context.createGain();
  boost.gain.value = 2.5; // 画面ごとに全部の音を同じ倍率で上げる（音どうしの差は変えない）
  out.connect(context.createDynamicsCompressor()).connect(boost).connect(context.destination); // 6本が重なっても割れない
  let noise = null;
  const hiss = () => {
    if (!noise) {
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    return source;
  };
  const filter = (type, frequency, Q = 1) => { const f = context.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.Q.value = Q; return f; };
  const chain = (...nodes) => { nodes.reduce((a, b) => (a.connect(b), b)).connect(out); return nodes; };
  /** 音の大きさの形。list = [[秒, 大きさ], …] */
  const shape = (list) => { const g = context.createGain(); const now = context.currentTime; g.gain.setValueAtTime(list[0][1], now); for (const [at, value] of list.slice(1)) g.gain.linearRampToValueAtTime(value, now + at); return g; };
  const run = (source, seconds) => { source.start(0, source.loop ? Math.random() * 0.5 : 0); source.stop(context.currentTime + seconds); };
  return {
    /** 打つ音。ring = 金属の響き（Hz）、body = 木の胴鳴り（Hz） */
    tap(ring = 2600, body = 190, loud = 0.5) {
      for (const [frequency, long, share] of [[ring, 0.05, 0.22], [ring * 1.62, 0.03, 0.1], [body, 0.09, 0.8]]) {
        const tone = context.createOscillator();
        tone.frequency.value = frequency * (0.97 + Math.random() * 0.06);
        chain(tone, shape([[0, loud * share], [long, 0]]));
        run(tone, long);
      }
      const click = hiss();
      chain(click, filter('bandpass', 3200, 0.8), shape([[0, loud * 0.7], [0.012, 0]]));
      run(click, 0.02);
    },
    /** こする音 */
    rub(seconds, tone = 2600, loud = 0.12) {
      const source = hiss();
      chain(source, filter('bandpass', tone, 0.7), shape([[0, 0], [seconds * 0.3, loud], [seconds * 0.7, loud * 0.8], [seconds, 0]]));
      run(source, seconds);
    },
    /** はんだの溶ける音 */
    sizzle(seconds, loud = 0.05) {
      const source = hiss();
      const count = Math.ceil(seconds * 30);
      const steps = Array.from({ length: count }, (_, i) => [(i + 1) / 30, loud * (0.3 + Math.random() * 0.7) * (1 - i / count)]);
      chain(source, filter('highpass', 4800), shape([[0, loud], ...steps, [seconds + 0.05, 0]]));
      run(source, seconds + 0.1);
    },
    /** 弦の音。はじいた形を、弦の長さの分だけ遅らせて回す（Karplus-Strong）。from = 鳴り始めの音の高さの割合、glide = 合うまでの秒 */
    pluck(frequency, { loud = 0.3, seconds = 2.4, from = 1, glide = 0 } = {}) {
      const rate = context.sampleRate;
      const buffer = context.createBuffer(1, Math.ceil(rate * seconds), rate);
      const data = buffer.getChannelData(0);
      const soften = 0.2; // 1周ごとに高い音を減らす割合。その分だけ遅れる
      const size = rate / frequency - soften;
      const whole = Math.floor(size);
      const part = size - whole;
      const loss = Math.min(0.9985, 0.001 ** (1 / (frequency * (frequency < 100 ? 7 : 5)))); // 5〜7秒で 1/1000
      const start = Array.from({ length: whole + 2 }, () => Math.random() * 2 - 1);
      const pick = Math.max(1, Math.round(whole * 0.14)); // はじく所
      let soft = 0;
      for (let i = 0; i < data.length; i++) {
        if (i < start.length) {
          soft += (start[i] - (i >= pick ? start[i - pick] : 0) - soft) * 0.55;
          data[i] = soft;
        } else {
          const [a, b, c] = [data[i - whole] ?? 0, data[i - whole - 1] ?? 0, data[i - whole - 2] ?? 0];
          data[i] = loss * (lerp(a, b, soften) * (1 - part) + lerp(b, c, soften) * part);
        }
      }
      const peak = data.reduce((most, v) => Math.max(most, Math.abs(v)), 0.001);
      for (let i = 0; i < data.length; i++) data[i] /= peak;
      const fade = Math.min(data.length, Math.ceil(rate * 0.15));
      for (let i = 0; i < fade; i++) data[data.length - 1 - i] *= i / fade;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.setValueAtTime(from, context.currentTime);
      if (glide) source.playbackRate.linearRampToValueAtTime(1, context.currentTime + glide);
      const gain = context.createGain();
      gain.gain.value = loud;
      chain(source, gain);
      source.start();
    },
    /** 途中で飛ばしたとき、鳴っている音をすぐに消す */
    stop() {
      out.gain.setTargetAtTime(0, context.currentTime, 0.03);
      setTimeout(() => out.disconnect(), 300);
    },
  };
}
