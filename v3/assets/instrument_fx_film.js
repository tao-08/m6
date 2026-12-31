/*
 * 組み立てモードの加工の動きで使う、胴の表面の膜と道具（研磨・バーストの吹きぼかし・艶出し）。
 * 膜は、胴と同じ形をもう1枚重ね、同じ材質のまま、塗れた・磨けた所だけを変えて見せる。胴の頂点と材質は書き換えない。
 * どこまで進んだかは、胴の正面から見たマス目（film.add で塗る）に持つ
 */
import { slice } from './instrument_stage.js';

const CELL = 4; // マス目の細かさ（mm）
const PAD = 40; // 胴の外側にもマス目を持つ幅（mm）
export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const smooth = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); };
/** 胴が画面に収まる見る所 */
export const bodyView = (box) => ({ y: (box.min.y + box.max.y) / 2, w: (box.max.x - box.min.x) * 1.22, h: (box.max.y - box.min.y) * 1.16, yaw: 0.25, pitch: 0.12 });
/** t が from 〜 to のどこか（0〜1） */
export const within = (t, from, to) => clamp((t - from) / (to - from));

/** 胴の表の高さ。{ left, low, wide, high（マスの数）, cell, at(x, y) 表の z（胴の外は null）, box } */
export function reliefOf({ MM }, { geometry, box }) {
  const cell = CELL * MM;
  const [left, low] = [box.min.x - PAD * MM, box.min.y - PAD * MM];
  const wide = Math.ceil((box.max.x + PAD * MM - left) / cell);
  const high = Math.ceil((box.max.y + PAD * MM - low) / cell);
  const top = new Float32Array(wide * high).fill(-Infinity);
  const { position } = geometry.attributes;
  const index = geometry.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((n) => [(position.getX(index[i + n]) - left) / cell - 0.5, (position.getY(index[i + n]) - low) / cell - 0.5, position.getZ(index[i + n])]);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-9) continue;
    const [x0, x1] = [Math.ceil(Math.min(a[0], b[0], c[0])), Math.floor(Math.max(a[0], b[0], c[0]))];
    const [y0, y1] = [Math.ceil(Math.min(a[1], b[1], c[1])), Math.floor(Math.max(a[1], b[1], c[1]))];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area;
      const w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
      if (v < 0 || w < 0 || v + w > 1) continue;
      const z = a[2] + (b[2] - a[2]) * v + (c[2] - a[2]) * w;
      if (z > top[y * wide + x]) top[y * wide + x] = z;
    }
  }
  const at = (x, y) => {
    const [i, j] = [Math.floor((x - left) / cell), Math.floor((y - low) / cell)];
    const z = i < 0 || j < 0 || i >= wide || j >= high ? -Infinity : top[j * wide + i];
    return z > -Infinity ? z : null;
  };
  return { left, low, wide, high, cell, at, box };
}

/**
 * 胴に膜を重ねる。胴が無ければ null。
 *   uniforms = 足す値、attributes = 足す頂点の色を作る関数 (胴の形) => { 名前: Float32Array(3つずつ) }
 *   color・top・rough = GLSL。color は木目を描く前の diffuseColor、top は描いた後、rough は roughnessFactor と、クリアの層を消す割合 filmDull を変える。
 *     使える値: film（マス目の4つの値）、at（胴の上の位置、mm）、fxNoise(vec2)
 * 返り値: relief 胴の高さ、add(層, x, y, 半径 [横, 縦], 量, { turn 傾き, soft 吹き付けのように外ほど薄く }) マス目に足す（引く）、fade・fill(層, k)、end()
 */
export function filmOn(fx, { uniforms = {}, attributes = () => ({}), color = '', top = '', rough = '', start = [0, 0, 0, 0] }) {
  const { THREE, MM } = fx;
  const body = fx.part('body');
  const worn = fx.props.parent.children[0].material;
  if (!body || !Array.isArray(worn)) return null;
  const relief = reliefOf(fx, body);
  const { left, low, wide, high, cell } = relief;
  const level = new Float32Array(wide * high * 4);
  const bytes = new Uint8Array(wide * high * 4);
  for (let i = 0; i < level.length; i++) bytes[i] = 255 * (level[i] = start[i % 4]);
  const map = new THREE.DataTexture(bytes, wide, high);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  // ボルトのネックの差し込み口を切り取って見せている間は、膜も同じ形にする（instrument_stage.js）。元の胴の形で重ねると、口がふさがる
  const source = fx.props.parent.children[0];
  const pocket = source.userData.inside?.pocket?.body;
  const cut = pocket && fx.props.parent.getObjectByName('making')?.children.some((o) => o.geometry?.index === pocket.index);
  const shapes = cut ? [slice(source.geometry, (name) => name === 'body', pocket.userData.gone), pocket.clone()] : [body.geometry];
  let names = [];
  for (const shape of shapes) {
    const extra = attributes(shape);
    names = Object.keys(extra);
    for (const name of names) shape.setAttribute(name, new THREE.BufferAttribute(extra[name], 3));
  }
  const shared = {
    ...uniforms, filmMap: { value: map },
    filmArea: { value: new THREE.Vector4(left, low, 1 / (wide * cell), 1 / (high * cell)) },
  };
  const each = (text) => names.map(text).join('');
  const declared = (v) => (v.isColor ? 'vec3' : 'float');
  const own = [];
  const skins = worn.map((skin, i) => {
    if (!body.geometry.userData.finishes[i]?.startsWith('body')) return skin;
    const made = skin.clone();
    made.defines = { ...skin.defines }; // clone は木目の番号を写さない
    own.push(made);
    made.customProgramCacheKey = () => `${skin.customProgramCacheKey()}-film-${color}${top}${rough}`;
    made.onBeforeCompile = (shader, renderer) => {
      skin.onBeforeCompile(shader, renderer);
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vFilm;${each((n) => `\nattribute vec3 ${n}; varying vec3 v_${n};`)}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvFilm = position;${each((n) => `\nv_${n} = ${n};`)}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vFilm; uniform sampler2D filmMap; uniform vec4 filmArea;${each((n) => `\nvarying vec3 v_${n};`)}
${Object.entries(uniforms).map(([n, u]) => `uniform ${declared(u.value)} ${n};`).join('\n')}
float fxHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float fxNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fxHash(i), fxHash(i + vec2(1, 0)), f.x), mix(fxHash(i + vec2(0, 1)), fxHash(i + vec2(1, 1)), f.x), f.y); }
vec4 film; vec2 at; float filmDull = 0.0;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
film = texture2D(filmMap, (vFilm.xy - filmArea.xy) * filmArea.zw); at = vFilm.xy * ${(1 / MM).toFixed(1)};
{ ${color} }`)
        .replace('#include <alphamap_fragment>', `{ ${top} }\n#include <alphamap_fragment>`)
        .replace('#include <metalnessmap_fragment>', `{ ${rough} }\n#include <metalnessmap_fragment>`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat *= 1.0 - filmDull;
#endif`);
    };
    return made;
  });
  const mesh = new THREE.Group();
  for (const shape of shapes) {
    const skin = new THREE.Mesh(shape, skins);
    skin.renderOrder = 0.5; // 胴の後、穴の前（instrument_making.js の ORDER）
    skin.raycast = () => {};
    mesh.add(skin);
  }
  fx.props.add(mesh);
  return {
    relief, mesh, skins: own,
    add(layer, x, y, [rx, ry], amount, { turn = 0, soft = false } = {}) {
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const reach = Math.max(rx, ry) * (soft ? 2 : 1.5);
      const [i0, i1] = [x - reach, x + reach].map((v) => clamp(Math.round((v - left) / cell), 0, wide));
      const [j0, j1] = [y - reach, y + reach].map((v) => clamp(Math.round((v - low) / cell), 0, high));
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
        const [dx, dy] = [left + (i + 0.5) * cell - x, low + (j + 0.5) * cell - y];
        const far = Math.max(Math.abs(dx * c + dy * s) / rx, Math.abs(dy * c - dx * s) / ry); // 角の丸い四角
        const round = Math.hypot((dx * c + dy * s) / rx, (dy * c - dx * s) / ry);
        const near = soft ? Math.exp(-round * round * 1.6) : 1 - smooth(((far + round) / 2 - 0.7) / 0.6);
        if (near < 0.004) continue;
        const n = (j * wide + i) * 4 + layer;
        bytes[n] = 255 * (level[n] = clamp(level[n] + amount * near));
      }
      map.needsUpdate = true;
    },
    /** 1つの層を、全体で薄くしていく。k = 1 で無くなる */
    fade(layer, k) {
      for (let n = layer; n < level.length; n += 4) bytes[n] = 255 * level[n] * (1 - k);
      map.needsUpdate = true;
    },
    /** 1つの層を、全体で満たしていく。k = 1 で塗り残しが無くなる */
    fill(layer, k) {
      for (let n = layer; n < level.length; n += 4) bytes[n] = 255 * (level[n] + (1 - level[n]) * k);
      map.needsUpdate = true;
    },
    end() {
      fx.props.remove(mesh);
      // 切り取った口の形のほかは、頂点が元の胴のもの。先に外してから片付ける
      for (const shape of new Set([...shapes, body.geometry])) {
        if (!cut || shape !== shapes[1]) for (const key of Object.keys(shape.attributes)) if (!names.includes(key)) shape.deleteAttribute(key);
        shape.dispose();
      }
      for (const skin of own) skin.dispose();
      map.dispose();
    },
  };
}

/** 胴を縦の列に分けて、上下に往復する道。wide = 道具の幅。返り値 k（0〜1）→ { x, y, way（1 上へ、-1 下へ） } */
export function strokes(relief, wide, over = 0) {
  const { left, low, cell, high, box } = relief;
  const count = Math.max(2, Math.round((box.max.x - box.min.x) / wide));
  const lines = [];
  for (let n = 0; n < count; n++) {
    const x = box.min.x + (box.max.x - box.min.x) * (n + 0.5) / count;
    let [bottom, top] = [Infinity, -Infinity];
    for (const dx of [-0.35, 0, 0.35]) for (let j = 0; j < high; j++) { // 道具の幅の中で、胴のある所
      const y = low + (j + 0.5) * cell;
      if (relief.at(x + dx * wide, y) !== null) { bottom = Math.min(bottom, y); top = Math.max(top, y); }
    }
    if (top > bottom) lines.push(n % 2 ? [x, bottom - over, top + over] : [x, top + over, bottom - over]);
  }
  const lengths = lines.map(([, a, b]) => Math.abs(b - a) + wide);
  const total = lengths.reduce((sum, v) => sum + v, 0);
  return (k) => {
    let far = clamp(k) * total;
    let n = 0;
    while (n < lines.length - 1 && far > lengths[n]) far -= lengths[n++];
    const [x, a, b] = lines[n];
    const run = lengths[n] - wide; // 残りは隣の列へ移る分
    const next = lines[n + 1];
    const aside = next ? smooth((far - run) / wide) : 0;
    const t = clamp(far / run);
    const y = a + (b - a) * (t < 0.5 ? 2 * t * t * 0.4 + t * 0.6 : 1 - ((1 - t) * (1 - t) * 0.8 + (1 - t) * 0.6)); // 折り返しで緩める
    return { x: x + ((next?.[0] ?? x) - x) * aside, y: y + ((next?.[1] ?? y) - y) * aside, way: Math.sign(b - a), speed: aside ? 0.3 : Math.sin(Math.PI * t) };
  };
}

/** 道具を胴の表に当てたときの高さと傾き。half = 道具の半分の [横, 縦] */
export function restOn({ relief }, x, y, [hx, hy]) {
  const z = (dx, dy) => relief.at(x + dx, y + dy);
  const base = z(0, 0);
  const seen = [base, z(hx, 0), z(-hx, 0), z(0, hy), z(0, -hy)].filter((v) => v !== null);
  const slope = (a, b, wide) => (a === null || b === null ? 0 : clamp((a - b) / (2 * wide), -0.35, 0.35));
  return { z: seen.length ? Math.max(...seen) : null, tiltX: -slope(z(0, hy), z(0, -hy), hy), tiltY: slope(z(hx, 0), z(-hx, 0), hx) };
}

/** 動いて消える細かい粒（粉・霧・綿ぼこり）。画面の点で持つ。fall = 落ちる速さ */
export function specksOf(fx, { color, size = 1, fall = 0, life = 500, alpha = 0.8, most = 260 }) {
  const list = [];
  const unit = fx.h / 420;
  let last = 0;
  return {
    emit([x, y], count, spread, [vx, vy] = [0, 0]) {
      for (let i = 0; i < count && list.length < most; i++) {
        const turn = Math.random() * Math.PI * 2;
        const far = Math.random() ** 0.5;
        list.push({ x: x + Math.cos(turn) * far * spread * unit, y: y + Math.sin(turn) * far * spread * unit, vx: (vx + (Math.random() - 0.5) * 60) * unit, vy: (vy + (Math.random() - 0.6) * 60) * unit, age: 0, life: life * (0.5 + Math.random()), r: (0.4 + Math.random()) * size * unit });
      }
    },
    draw(t, ctx = fx.over) {
      const dt = clamp(t - last, 0, 60) / 1000;
      last = t;
      ctx.fillStyle = color;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.age += dt * 1000;
        if (p.age > p.life) { list.splice(i, 1); continue; }
        p.vy += fall * unit * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        ctx.globalAlpha = alpha * (1 - p.age / p.life);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  };
}

/** 重ねた絵を消す。変える前の絵が残っていれば、薄くして消す（k = 0〜1） */
export function clearOver({ over: ctx, before, w, h }, k = 1) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, w, h);
  if (k >= 1) return;
  ctx.globalAlpha = 1 - k;
  ctx.drawImage(before, 0, 0);
  ctx.globalAlpha = 1;
}

/** ざらざらした音（こする・吹く・回る）。freq・q = 音色。set(大きさ 0〜1, 高さの倍率)、end()。音を出せなければ何もしない */
export function noiseOf(fx, { freq, q = 0.7, type = 'bandpass', loud = 0.08 }) {
  const audio = fx.audio();
  if (!audio) return { set() {}, end() {} };
  const buffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = Object.assign(audio.createBufferSource(), { buffer, loop: true });
  const filter = Object.assign(audio.createBiquadFilter(), { type });
  filter.frequency.value = freq;
  filter.Q.value = q;
  const gain = audio.createGain();
  gain.gain.value = 0;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start();
  return {
    set(level, high = 1) {
      gain.gain.setTargetAtTime(level * loud * 2.5, audio.currentTime, 0.03);
      filter.frequency.setTargetAtTime(freq * high, audio.currentTime, 0.03);
    },
    end() {
      gain.gain.setTargetAtTime(0, audio.currentTime, 0.04);
      source.stop(audio.currentTime + 0.3);
      source.onended = () => gain.disconnect();
    },
  };
}
