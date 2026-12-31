/*
 * =====================================================================
 *  assets/amp_cloth.js — アンプの前に張る布と網。糸を1本ずつ計算して、色・凹凸・つやの3枚の絵にする
 * =====================================================================
 *  clothMaterial(kind) が材質を返す。貼る面の uv は mm（amp_panel.js の sheet）。
 *  糸の間隔は、実物の写真で模様の繰り返しを数え、箱の公表の幅を物差しにして mm に直した。
 *  絵は1機種につき1回だけ作り、使い回す。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

const { PI, sin, cos, abs, min, max, floor, sqrt, round } = Math;
/** 毎回同じ乱数 */
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** 整数の場所ごとに決まる、-1〜1 の乱数 */
const speck = (i, j) => { const v = sin(i * 127.1 + j * 311.7) * 43758.5453; return (v - floor(v)) * 2 - 1; };
const mod = (v, n) => ((v % n) + n) % n;

/* 糸の種類。wide = 見える幅(mm)、high = 盛り上がり(mm)、flat = 平たさ（1 が丸い糸）、
   twist = 撚りの筋の間隔(mm。0 は無し)、glint = 光る粒（銀の糸の、よじれて向きの変わる面） */
const yarn = (color, wide, more = {}) => ({ color: rgb(color), wide, high: wide * 0.5, flat: 1, twist: 0, rough: 0.6, metal: 0, glint: 0, uneven: 0.12, lift: 0, ...more });

/**
 * 縦糸 warp と横糸 weft を織る。どちらも { at: 中心(mm), ...糸 } の並び。
 *  over(横の番号, 縦の番号) が真なら、横糸が上を通る。size = 1枚の大きさ(mm)。端はつながる。
 *  extra(x, y) は、織った布に乗せる刺しゅうの糸 { ...糸, u: 幅の中の位置 -1〜1, s: 糸に沿った長さ } か null
 */
function weave({ size: [w, h], dots: [nx, ny], warp, weft, over, back = '#050505', wave = 0.3, dark = 0.7, extra = null }) {
  const color = new Uint8Array(nx * ny * 4), shine = new Uint8Array(nx * ny * 4), slope = new Uint8Array(nx * ny * 4), tall = new Float32Array(nx * ny), ground = rgb(back);
  /** 1つの軸の、点ごとの糸の番号。糸の間は、中心がいちばん近い糸 */
  const near = (list, span, n) => {
    const out = { id: new Int16Array(n), left: new Int16Array(n), t: new Float32Array(n), x: new Float32Array(n) };
    for (let p = 0; p < n; p++) {
      const x = (p + 0.5) / n * span; let one = 0, far = 1e9;
      list.forEach((s, i) => { const d = abs(mod(x - s.at + span / 2, span) - span / 2); if (d - s.wide / 2 < far) { far = d - s.wide / 2; one = i; } });
      // 交わる所の間の割合。波の上下に使う
      let i = 0; while (i < list.length && list[i].at <= x) i++;
      const a = mod(i - 1, list.length), b = mod(i, list.length), gap = mod(list[b].at - list[a].at, span) || span;
      const t = mod(x - list[a].at, span) / gap;
      out.id[p] = one; out.left[p] = a; out.t[p] = t * t * (3 - 2 * t); out.x[p] = x;
    }
    return out;
  };
  const cols = near(warp, w, nx), rows = near(weft, h, ny), W = warp.length, H = weft.length;
  const up = weft.map((_, i) => warp.map((__, j) => (over(i, j) ? 1 : -1)));
  let bottom = 1e9, top = -1e9;
  const paint = (p, s, u, along, id, z) => {
    // 糸の筋。撚りは斜めの縞、平たい糸は細い繊維
    const strand = s.twist ? cos(2 * PI * (along / s.twist + u * 0.35)) : speck(id * 7 + round(u * 5), floor(along / 6 + id * 0.37));
    const grain = 1 + s.uneven * (0.75 * strand + 0.7 * speck(id, floor(along / 2.2)));
    const edge = 0.62 + 0.38 * sqrt(max(0, 1 - u * u)), bit = s.glint ? speck(id * 3 + 1, floor(along / 0.9 + u * 0.6)) : 0;
    const light = grain * edge * (1 + s.glint * bit * 0.55);
    for (let k = 0; k < 3; k++) color[p * 4 + k] = min(255, s.color[k] * light);
    color[p * 4 + 3] = 255;
    shine[p * 4 + 1] = 255 * min(1, max(0.05, s.rough + (s.glint ? bit * 0.18 : (1 - edge) * 0.4))); shine[p * 4 + 2] = 255 * s.metal; shine[p * 4 + 3] = 255;
    tall[p] = z + (s.twist ? 0.05 * s.wide * strand : 0) + (s.glint ? 0.1 * s.wide * bit * u : 0);
  };
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const p = y * nx + x, i = rows.id[y], j = cols.id[x], a = warp[j], b = weft[i], X = cols.x[x], Y = rows.x[y];
    // 糸は、上下に渡る所で少し曲がる
    const u = (mod(X - a.at + w / 2 + a.wide * 0.09 * sin(2 * PI * Y / h * 2 + j * 1.7), w) - w / 2) / (a.wide / 2), v = (mod(Y - b.at + h / 2 + b.wide * 0.09 * sin(2 * PI * X / w * 2 + i * 2.3), h) - h / 2) / (b.wide / 2);
    const l = cols.left[x], m = rows.left[y], s = up[i][l] * (1 - cols.t[x]) + up[i][(l + 1) % W] * cols.t[x], r = -(up[m][j] * (1 - rows.t[y]) + up[(m + 1) % H][j] * rows.t[y]);
    const za = abs(u) < 1 ? a.lift + r * wave + a.high * (1 - abs(u) ** (2 * a.flat)) ** 0.5 : -9, zb = abs(v) < 1 ? b.lift + s * wave + b.high * (1 - abs(v) ** (2 * b.flat)) ** 0.5 : -9;
    const e = extra?.(X, Y);
    if (e) paint(p, e, e.u, e.s, e.id, e.lift + e.high * sqrt(1 - e.u * e.u));
    else if (za < -8 && zb < -8) { for (let k = 0; k < 3; k++) color[p * 4 + k] = ground[k]; color[p * 4 + 3] = 255; shine[p * 4 + 1] = 255; shine[p * 4 + 3] = 255; tall[p] = -wave; }
    else if (za > zb) paint(p, a, u, Y, j, za); else paint(p, b, v, X, i + 500, zb);
    bottom = min(bottom, tall[p]); top = max(top, tall[p]);
  }
  // 低い所は光が届かず暗い。傾きは隣の点との差
  const [sx, sy] = [nx / w / 2, ny / h / 2];
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const p = y * nx + x, shade = 1 - dark * (1 - (tall[p] - bottom) / (top - bottom)) ** 1.6;
    for (let k = 0; k < 3; k++) color[p * 4 + k] *= shade;
    const dx = (tall[y * nx + (x + 1) % nx] - tall[y * nx + (x + nx - 1) % nx]) * sx, dy = (tall[(y + 1) % ny * nx + x] - tall[(y + ny - 1) % ny * nx + x]) * sy, n = 127.5 / sqrt(dx * dx + dy * dy + 1);
    slope[p * 4] = 127.5 - dx * n; slope[p * 4 + 1] = 127.5 - dy * n; slope[p * 4 + 2] = 127.5 + n; slope[p * 4 + 3] = 255 * (tall[p] - bottom) / (top - bottom); // 残りの1つに高さ
  }
  return { size: [w, h], dots: [nx, ny], color, shine, slope, deep: top - bottom };
}
/** 同じ間隔で並べる。pick(番号) が糸 */
const row = (count, span, pick) => Array.from({ length: count }, (_, i) => ({ ...pick(i), at: (i + 0.5) * span / count }));

/** Marshall の黒い布。平たい紙の横糸を、細い縦糸2本ずつで留める。横 2.75mm・縦 4mm */
function black() {
  const weft = yarn('#19191c', 3.1, { high: 0.75, flat: 1.7, rough: 0.46, uneven: 0.24 }), warp = yarn('#3a3a40', 0.6, { high: 0.5, rough: 0.34, lift: 0.3 }), w = 16 * 2.75;
  return weave({
    size: [w, 48], dots: [512, 512], weft: row(12, 48, () => weft), back: '#020203', wave: 0.42, dark: 0.8,
    warp: Array.from({ length: 32 }, (_, k) => ({ ...warp, at: (floor(k / 2) + 0.5) * 2.75 + (k % 2 ? 0.38 : -0.38) })), over: (i, j) => (i + floor(j / 2)) % 2 === 0,
  });
}

const WEAVE = {
  marshall: black, dsl: black,
  // 銀の布。5.75mm の段ごとに、光る銀の横糸と、細い縦糸の下を通る黒い糸。黒は 12mm ごとに切れる
  fender() {
    const pale = yarn('#b1ada0', 0.62, { rough: 0.62, twist: 1.1 }), silver = yarn('#dcdad2', 1, { rough: 0.3, metal: 0.5, glint: 0.7, lift: 0.2 }), dark = yarn('#121213', 0.8, { rough: 0.4 }), thin = yarn('#a5a193', 0.3, { rough: 0.55 });
    const steps = [[0.6, silver], [1.55, pale], [2.25, pale], [3, dark], [3.75, dark], [4.5, pale], [5.2, pale]], band = (j) => j % 14 > 2;
    return weave({
      size: [48, 46], dots: [512, 512], warp: row(56, 48, (j) => (band(j) ? thin : { ...thin, wide: 0.62 })), wave: 0.16, dark: 0.62, back: '#26231f',
      weft: Array.from({ length: 8 }, (_, r) => steps.map(([y, s]) => ({ ...s, at: r * 5.75 + y }))).flat(),
      over: (i, j) => { const s = i % 7; return s === 0 ? j % 14 !== 1 : s === 3 || s === 4 ? band(j) && (j + s) % 3 !== 0 : (i + j) % 2 === 0; },
    });
  },
  // 黒に近い茶の細かい布に、33 × 50mm のひし形。線は生成りの2本と、外側に赤か緑が1本
  vox() {
    const [w, h] = [33, 50], weft = yarn('#1f1410', 0.72, { rough: 0.6, uneven: 0.2 }), warp = yarn('#150e0b', 0.5, { rough: 0.6 }), cream = yarn('#cdb78e', 0.6, { high: 0.42, lift: 0.3, rough: 0.55 }), red = yarn('#6e281c', 0.5, { high: 0.36, lift: 0.26 }), green = yarn('#44603f', 0.5, { high: 0.36, lift: 0.26 });
    const tilt = Math.hypot(1 / w, 1 / h), long = Math.hypot(w, h);
    return weave({
      size: [w, h], dots: [512, 768], warp: row(40, w, () => warp), weft: row(56, h, () => weft), over: (i, j) => (i + j) % 2 === 0, wave: 0.12, back: '#070404', dark: 0.6,
      extra(x, y) {
        let best = null;
        for (const side of [1, -1]) {
          const t = x / w + side * y / h, d = (t - round(t)) / tilt, s = (x / w - side * y / h) / 2 * long; // d = 線からの距離、s = 線に沿った長さ
          // 色の糸は、交わる所ごとに赤と緑が入れ替わる
          for (const [off, thread, k] of [[-0.42, cream, 0], [0.42, cream, 1], [1.12, mod(s + long / 4, long / 2 * 2) < long / 2 ? red : green, 2], [-1.12, mod(s + long / 4, long / 2 * 2) < long / 2 ? green : red, 3]]) {
            const u = (d - off) / (thread.wide / 2); if (abs(u) >= 1) continue;
            const stitch = mod(s + k * 0.5 + (side > 0 ? 0 : 0.4), long / 40) / (long / 40); // 縫い目。糸は一定の間隔で布に潜る
            if (stitch > (k > 1 ? 0.9 : 0.82)) continue;
            const high = thread.high * sin(PI * min(1, stitch / (k > 1 ? 0.9 : 0.82))) ** 0.5; if (!best || high > best.high) best = { ...thread, high, u, s, id: k };
          }
        }
        return best;
      },
    });
  },
  // 黒い糸の布に、生成りの樹脂の線の格子。間隔 5.4mm
  jc() {
    const ink = yarn('#1b1c21', 0.86, { rough: 0.34, uneven: 0.2 }), thin = yarn('#0f0f12', 0.5, { rough: 0.4 }), cream = yarn('#b9b4a0', 0.46, { high: 0.34, rough: 0.42, lift: 0.22, uneven: 0.07 });
    return weave({
      size: [43.2, 43.2], dots: [512, 512], warp: row(56, 43.2, (j) => (j % 7 === 3 ? cream : thin)), weft: row(40, 43.2, (i) => (i % 5 === 2 ? cream : ink)), wave: 0.2, back: '#030303',
      over: (i, j) => (i % 5 === 2 ? j % 7 !== 3 || (floor(i / 5) + floor(j / 7)) % 2 === 0 : j % 7 !== 3 && (i + j) % 2 === 0),
    });
  },
  // 青みの黒。12mm の段ごとに灰色の横糸が2本、間は 6mm ごとに目の詰まった黒い編み
  svt() {
    const grey = yarn('#72767b', 0.55, { rough: 0.42, lift: 0.18, twist: 1.4 }), dull = yarn('#25272b', 0.72, { rough: 0.5, twist: 1.6 }), ink = yarn('#060708', 1.02, { rough: 0.45, uneven: 0.2 }), thin = yarn('#4a4d52', 0.62, { rough: 0.45, lift: 0.1 });
    const steps = [[0.5, grey], [1.4, dull], [2.6, { ...grey, color: rgb('#4b4e53') }], [3.6, ink], [4.6, ink], [5.6, ink], [6.6, ink], [7.6, ink], [8.6, dull], [9.6, dull], [10.6, dull], [11.5, dull]];
    return weave({
      size: [48, 48], dots: [512, 512], warp: row(48, 48, (j) => thin), wave: 0.24, back: '#050608', dark: 0.72,
      weft: Array.from({ length: 4 }, (_, r) => steps.map(([y, s]) => ({ ...s, at: r * 12 + y }))).flat(),
      // 黒い段は、縦糸の見える所が V の形に寄る
      over: (i, j) => { const s = i % 12, c = abs(j % 6 - 3); return s === 0 ? true : s < 3 || s > 7 ? (i + j) % 2 === 0 : c !== round((s - 3) * 0.75); },
    });
  },
  // 麦わら色の撚り糸の平織り。間隔 3.1mm で、四角い目が抜ける
  orange() {
    const a = yarn('#a87c42', 1.24, { high: 0.5, flat: 1.25, rough: 0.66, uneven: 0.2 }), b = yarn('#b88c50', 1.12, { high: 0.5, flat: 1.25, rough: 0.62, uneven: 0.2 }), pair = (s) => Array.from({ length: 32 }, (_, k) => ({ ...s, at: (floor(k / 2) + 0.5) * 3.1 + (k % 2 ? 0.58 : -0.58) }));
    return weave({ size: [49.6, 49.6], dots: [512, 512], warp: pair(a), weft: pair(b), over: (i, j) => (floor(i / 2) + floor(j / 2)) % 2 === 0, wave: 0.5, back: '#120a05', dark: 0.78 });
  },
  // こげ茶の樹脂の布に、金の短い横糸が縦にそろって並ぶ。横 10.4mm・縦 5.8mm
  bassman() {
    const ox = yarn('#331a12', 0.62, { rough: 0.36, uneven: 0.25 }), deep = yarn('#1b0f0a', 0.62, { rough: 0.4, uneven: 0.2 }), gold = yarn('#a1763a', 0.85, { rough: 0.45, lift: 0.14, uneven: 0.16 }), thin = yarn('#1a0f0b', 0.36, { rough: 0.3 });
    const steps = [[0.45, deep], [1.15, ox], [1.95, gold], [2.75, ox], [3.45, ox], [4.15, deep], [4.8, deep], [5.4, deep]];
    return weave({
      size: [41.6, 46.4], dots: [512, 512], warp: row(56, 41.6, (j) => (j % 14 > 1 && j % 14 < 11 ? thin : { ...thin, wide: 0.74, lift: 0.3 })), wave: 0.17, back: '#0a0504', dark: 0.62,
      weft: Array.from({ length: 8 }, (_, r) => steps.map(([y, s]) => ({ ...s, at: r * 5.8 + y }))).flat(),
      over: (i, j) => { const c = j % 14, s = i % 8; return s === 2 ? c > 1 && c < 11 && c % 4 !== 1 : s > 0 && s < 5 && c > 1 && c < 11 ? (i + c) % 3 !== 0 : (i + j) % 2 === 0; },
    });
  },
};

/** 明るい布は、糸のすき間に光が沈む分が少ない。書いていない物は 1 */
const PALE = { fender: 0.25, orange: 0.35, jc: 0.75 };
/** 広い範囲のゆるい明るさのむら。布の張り具合と、裏の板やスピーカーの透け方 */
function mottle() {
  const n = 64, data = new Uint8Array(n * n * 4), next = dice(29), waves = Array.from({ length: 14 }, (_, i) => [floor(next() * 5) - 2, floor(next() * 4) + (i % 2), next() * 6.3, 0.5 + next()]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = waves.reduce((sum, [a, b, c, k]) => sum + k * sin(2 * PI * (a * x + b * y) / n + c), 0) / 9, p = (y * n + x) * 4;
    data[p] = data[p + 1] = data[p + 2] = 255 * min(1, max(0.3, 0.55 + 0.08 * v)); data[p + 3] = 255;
  }
  return { size: [520, 520], dots: [n, n], data };
}
/** 六角の穴を打ち抜いた鉄の網。穴の間隔 7mm、縁は丸く落ちる */
function punched() {
  const [w, h] = [7, 7 * sqrt(3)], [nx, ny] = [128, 222], color = new Uint8Array(nx * ny * 4), slope = new Uint8Array(nx * ny * 4), hole = 2.86;
  const deep = (x, y) => { let one = -9; for (const [a, b] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, h / 2]]) { const [p, q] = [abs(x - a), abs(y - b)]; one = max(one, hole - max(p, p / 2 + q * sqrt(3) / 2)); } return one; }; // 穴の縁から内側への深さ
  const tall = (x, y) => { const d = min(1, max(0, -deep(x, y) / 0.42)); return 0.42 * sqrt(1 - (1 - d) ** 2); };
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const p = (y * nx + x) * 4, X = (x + 0.5) / nx * w, Y = (y + 0.5) / ny * h, d = deep(X, Y), e = 0.04;
    const dx = (tall(X + e, Y) - tall(X - e, Y)) / e / 2, dy = (tall(X, Y + e) - tall(X, Y - e)) / e / 2, n = 127.5 / sqrt(dx * dx + dy * dy + 1);
    color[p] = color[p + 1] = color[p + 2] = 255; color[p + 3] = 255 * min(1, max(0, 0.5 - d / 0.07));
    slope[p] = 127.5 - dx * n; slope[p + 1] = 127.5 - dy * n; slope[p + 2] = 127.5 + n; slope[p + 3] = 255;
  }
  return { size: [w, h], dots: [nx, ny], color, slope };
}

const made = {};
/** 絵を貼れる形にする。uv は mm なので、1枚の大きさで割る */
function skin(data, { size: [w, h], dots: [nx, ny] }, color = false) {
  const t = new THREE.DataTexture(data, nx, ny, THREE.RGBAFormat);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / w, 1 / h);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
/** 布が箱の縁からどれだけ奥にあるか（mm）。縁の影の広さになる */
const LIP = { fender: 9, marshall: 12, dsl: 12, vox: 9, jc: 13, svt: 9, orange: 39, bassman: 12 };
/** 斜めから見たときの立体感。近くでは、視線が当たる糸を高さの絵から探し、手前の糸で奥を隠す。
 *  面の属性 frame は、縁までの距離（左・右・下・上、mm） */
function relief(material, { size, deep }, lip) {
  const grad = (chunk) => THREE.ShaderChunk[chunk].replace(/texture2D\( (\w+), v\w+Uv \)/g, 'textureGrad( $1, clothUv, clothX, clothY )');
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { clothSize: { value: new THREE.Vector3(...size, deep) }, clothLip: { value: lip } });
    shader.vertexShader = 'attribute vec4 frame;\nvarying vec4 vFrame;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvFrame = frame;');
    shader.fragmentShader = 'uniform vec3 clothSize;\nuniform float clothLip;\nvarying vec4 vFrame;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec2 clothUv = vMapUv, clothX = dFdx( vMapUv ), clothY = dFdy( vMapUv );
        float clothShade = 1.0;
        {
          float dot1 = max( length( clothX * clothSize.xy ), length( clothY * clothSize.xy ) ); // 1画素が何 mm か
          float near = 1.0 - smoothstep( 0.3, 0.8, dot1 );
          if ( near > 0.0 ) {
            vec3 px = dFdx( - vViewPosition ), py = dFdy( - vViewPosition ), n = normalize( cross( px, py ) ), a = cross( py, n ), b = cross( n, px );
            float area = dot( px, a );
            vec3 gu = ( a * clothX.x + b * clothY.x ) / area, gv = ( a * clothX.y + b * clothY.y ) / area, eye = normalize( vViewPosition );
            float mm = 1.0 / ( length( gu ) * clothSize.x ), lod = max( 0.0, log2( dot1 * float( textureSize( normalMap, 0 ).x ) / clothSize.x ) - 1.0 );
            vec2 go = - vec2( dot( gu, eye ), dot( gv, eye ) ) * clothSize.z * mm * near / max( dot( n, eye ), 0.3 ) / 8.0;
            float level = 1.0, tall = textureLod( normalMap, clothUv, lod ).a, last = tall;
            for ( int i = 0; i < 8; i ++ ) {
              if ( tall >= level ) break;
              last = tall; level -= 0.125; clothUv += go;
              tall = textureLod( normalMap, clothUv, lod ).a;
            }
            float over = tall - level, under = level + 0.125 - last;
            if ( level < 1.0 ) clothUv -= go * clamp( over / max( over + under, 0.001 ), 0.0, 1.0 );
            // 左上の明かりを、隣の糸がさえぎる
            float here = textureLod( normalMap, clothUv, lod ).a, dark = 0.0;
            for ( int i = 1; i < 4; i ++ ) dark = max( dark, textureLod( normalMap, clothUv + vec2( - 0.45, 0.9 ) * float( i ) * 0.4 / clothSize.xy * clothSize.z, lod ).a - here - float( i ) * 0.2 );
            clothShade = 1.0 - near * 0.75 * smoothstep( 0.0, 0.35, dark );
          }
          // 箱の縁は、近いほど光をさえぎる。明かりが上なので、上の縁がいちばん濃い
          vec4 lip = clothLip * vec4( 1.3, 1.3, 0.8, 2.2 ), lit = 0.5 + 0.5 * vFrame / sqrt( vFrame * vFrame + lip * lip );
          clothShade *= mix( 1.0, lit.x, 0.9 ) * mix( 1.0, lit.y, 0.9 ) * mix( 1.0, lit.z, 0.5 ) * mix( 1.0, lit.w * lit.w, 0.95 );
        }
        ${grad('map_fragment')}`)
      .replace('#include <normal_fragment_maps>', grad('normal_fragment_maps'))
      .replace('#include <roughnessmap_fragment>', grad('roughnessmap_fragment'))
      .replace('#include <metalnessmap_fragment>', grad('metalnessmap_fragment'))
      .replace('#include <opaque_fragment>', 'outgoingLight *= clothShade;\n#include <opaque_fragment>');
  };
  return material;
}
/** 布の材質。kind = アンプの名前 */
export function clothMaterial(kind) {
  const art = (made[kind] ||= WEAVE[kind]()), shade = (made.shade ||= mottle()), shine = skin(art.shine, art);
  return relief(new THREE.MeshStandardMaterial({ map: skin(art.color, art, true), normalMap: skin(art.slope, art), roughnessMap: shine, metalnessMap: shine, roughness: 1, metalness: 1, aoMap: skin(shade.data, shade), aoMapIntensity: PALE[kind] ?? 1 }), art, LIP[kind]);
}
/** 鉄の網の材質 */
export function meshMaterial() {
  const art = (made.mesh ||= punched());
  return new THREE.MeshStandardMaterial({ map: skin(art.color, art, true), normalMap: skin(art.slope, art), color: '#26262a', roughness: 0.42, metalness: 0.35, transparent: true, depthWrite: false });
}
