/*
 * =====================================================================
 *  assets/instrument_knob.js — 透明の樹脂のスピードノブ（PRS）の材質
 * =====================================================================
 *  実物は透明の樹脂の塊で、裏側を黒や金で塗ってある。数字も裏側の斜面にあり、横からは樹脂ごしに、上からは斜面と外の壁への映り込みの両方で見える。
 *  面を重ねても屈折と映り込みは出ないので、樹脂の中を進む光をたどって描く。外形は guitar_knob.js の clearKnob。長さは mm。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { LENS, LENS_BOX, SHELLS, NOTCH } from './guitar_rules.js';

/**
 * 塗装面の断面 [半径, 高さ]。外から中心へ。黒と金の実物写真を、底の直径を 25.8mm と置いて測り、屈折を戻して求めた。
 * 数字の斜面 → 段の壁 → 丸い輪 → くぼみの壁 → くぼみの底 → 軸の穴の壁 → 軸の穴の天井
 */
const PROFILE = [[12.8, 0.2], [8.35, 4.65], [7.8, 6.8], [7.6, 7.6], [7.25, 8.15], [6.85, 8.45], [6.45, 8.35], [6.15, 7.95], [5.95, 7.4], [5.85, 1], [2.95, 1.15], [2.85, 8], [1.9, 8.3], [0.9, 8.45], [0, 8.5]];
const SHARP = [0, 1, 8, 9, 10, 11]; // 折れ目のある点。ほかは丸くつなぐ
const BARE = [8, 10]; // 真下から吹いた塗装が届かない、立った壁の区間
/** 形ごとの、塗装面の断面と外側（shell。無ければ LENS の円すい台）。box = 数字の絵の幅（mm） */
const SHAPES = {
  speed: { profile: PROFILE, sharp: SHARP, bare: BARE, box: LENS_BOX },
  notch: { profile: PROFILE, sharp: SHARP, bare: BARE, box: LENS_BOX, notch: NOTCH },
  // 塗った斜面と首の下 → 塗っていない首の上（溝）→ 金属の板の裏
  hat: { profile: [[13.5, 0.15], [9, 3.9], [8.55, 4.6], [8.4, 8], [8.3, 14.6], [8.95, 15.25], [0, 15.3]], sharp: [0, 3, 4, 5], bare: [3], shell: SHELLS.hat, box: 30 },
  // 斜面 → 首 → 丸い輪 → くぼみ → 軸の穴。写真を上から見た半径の比
  bell: { profile: [[12.6, 0.15], [8.7, 3.85], [7.6, 5.2], [7.2, 6.2], [6.8, 6.9], [6.4, 7], [6, 6.7], [5.7, 6.1], [5.5, 1], [2.95, 1.15], [2.85, 7.6], [1.9, 7.9], [0, 8.1]], sharp: [0, 7, 8, 9, 10], bare: [7, 9], shell: SHELLS.bell, box: LENS_BOX },
};

/** 塗装の色。paint = 塗った面、bare = 塗装の届かない壁、metal = 金の粉の光り方（0 で無し） */
const PAINTS = {
  black: { paint: '#131314', bare: '#0d0d0e', ink: '#d6d5d0', metal: 0 },
  gold: { paint: '#ad8042', bare: '#4a2a12', ink: '#dedad2', metal: 1 },
};

/* ----- 数字と目盛り（斜面を真上から見た絵） ----- */
const PRINT = 1024;
const WIDE = 0.78; // 数字の幅の半分（線の中心）
const TALL = 2.4; // 数字の高さ（線の中心）
/** 数字を線で描く。x は -1〜1、y は 0（下）〜1（上） */
function digit(c, n) {
  const oval = (y, w, h, from = 0, to = Math.PI * 2, back = false) => c.ellipse(0, y * TALL, w * WIDE, h * TALL, 0, from, to, back);
  const at = (x, y) => [x * WIDE, y * TALL];
  c.beginPath();
  switch (n) {
    case 0: oval(0.5, 1, 0.5); break;
    case 1: c.moveTo(...at(0, 0)); c.lineTo(...at(0, 1)); break;
    case 2: oval(0.7, 0.92, 0.3, Math.PI * 0.95, -0.45, true); c.lineTo(...at(-1, 0)); c.lineTo(...at(1, 0)); break;
    case 3: oval(0.76, 0.8, 0.24, Math.PI * 0.85, -Math.PI / 2, true); oval(0.27, 0.95, 0.27, Math.PI / 2, -Math.PI * 0.88, true); break;
    case 4: c.moveTo(...at(0.45, 0)); c.lineTo(...at(0.45, 1)); c.lineTo(...at(-1, 0.3)); c.lineTo(...at(1, 0.3)); break;
    case 5: c.moveTo(...at(0.8, 1)); c.lineTo(...at(-0.65, 1)); c.lineTo(...at(-0.8, 0.52)); oval(0.32, 0.95, 0.32, Math.PI * 0.72, -Math.PI * 0.85, true); break;
    case 6: case 9:
      c.save();
      if (n === 9) { c.translate(0, TALL); c.rotate(Math.PI); }
      oval(0.31, 0.95, 0.31);
      c.moveTo(...at(-0.95, 0.31));
      c.bezierCurveTo(...at(-1, 0.75), ...at(-0.55, 1), ...at(0.1, 1));
      c.quadraticCurveTo(...at(0.6, 1), ...at(0.85, 0.86));
      c.restore();
      break;
    case 7: c.moveTo(...at(-0.95, 1)); c.lineTo(...at(0.95, 1)); c.quadraticCurveTo(...at(-0.05, 0.6), ...at(-0.3, 0)); break;
    default: oval(0.76, 0.78, 0.24); c.moveTo(...at(0.95, 0.26)); oval(0.26, 0.95, 0.26);
  }
  c.stroke();
}
function printTexture({ profile: [[r0, h0], [r1, h1]], box }) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PRINT;
  const c = canvas.getContext('2d');
  c.fillStyle = '#000';
  c.fillRect(0, 0, PRINT, PRINT);
  c.setTransform(PRINT / box, 0, 0, -PRINT / box, PRINT / 2, PRINT / 2);
  c.strokeStyle = '#fff';
  c.lineCap = c.lineJoin = 'round';
  const flat = (r0 - r1) / Math.hypot(r0 - r1, h1 - h0); // 斜面の長さを、真上から見た長さにする
  for (let i = 0; i <= 20; i++) { // 15度おき。10 と 0 の間の60度は空ける
    c.save();
    c.rotate((i / 2 + 1) * Math.PI / 6); // 右端が外、左が中心
    c.translate(0, -r0);
    c.scale(1, flat);
    c.lineWidth = 0.4;
    c.beginPath();
    c.moveTo(0, 0.25);
    c.lineTo(0, i % 2 ? 2.5 : 1.35);
    c.stroke();
    if (i % 2 === 0) {
      const n = i / 2;
      c.lineWidth = 0.4;
      c.translate(0, 2.5);
      if (n < 10) digit(c, n);
      else { c.translate(-1.05, 0); digit(c, 1); c.translate(1.6, 0); digit(c, 0); }
    }
    c.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

/* ----- 光をたどる ----- */
export const glsl = (v) => v.toFixed(5);
export const vec = (type, name, rows) => `const ${type} ${name}[${rows.length}] = ${type}[${rows.length}](${rows.map((r) => `${type}(${r.map(glsl).join(', ')})`).join(', ')});`;
export const colour = (hex) => `vec3(${new THREE.Color(hex).toArray().map(glsl).join(', ')})`;
/** 区間の両端の法線 [半径の向き, 上の向き]。丸くつなぐ点は両隣の平均 */
function normals(line, sharp) {
  const flat = line.slice(1).map(([r1, h1], i) => {
    const [r0, h0] = line[i];
    const l = Math.hypot(r1 - r0, h1 - h0);
    return [(h1 - h0) / l, (r0 - r1) / l];
  });
  const joint = (i, own) => {
    if (sharp.includes(i)) return flat[own];
    const [a, b] = [flat[i - 1] || [0, 1], flat[i] || [0, 1]];
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  return flat.map((_, i) => [...joint(i, i), ...joint(i + 1, i)]);
}

/* ----- 角ばったノブ（instrument_cut.js）と共通のシェーダー ----- */
export const VERTEX = `
  centroid varying vec3 vSpot; centroid varying vec3 vRay; varying vec3 vTurn;
  void main() {
    vSpot = (color - vec3(0.5, 0.5, 0.0)) * ${glsl(LENS_BOX)};
    vec4 at = modelViewMatrix * vec4(position, 1.0);
    vRay = inverse(mat3(modelViewMatrix)) * (isOrthographic ? vec3(0.0, 0.0, -1.0) : at.xyz);
    vTurn = normal;
    gl_Position = projectionMatrix * at;
  }`;
/** 映り込む部屋・フレネル反射・乱数。power の uniform が要る */
export const ROOM = `
  vec3 toWorld(vec3 v) { return normalize(mat3(modelMatrix) * v); }
  // 外の面に映る部屋。大きくやわらかい照明と、反対側の弱い照り返し、上ほど明るい壁。細い照明を映すと、側面が縦すじだらけになる
  const vec3 SOFTBOX = vec3(-0.381, 0.522, 0.763);
  float room(vec3 v) {
    float side = smoothstep(0.3, 0.68, v.x + v.y * 0.4) * smoothstep(1.02, 0.94, v.x + v.y * 0.4); // 横の窓。円い側面に、ぼけた縦の照りを1本だけ作る
    return (0.3 + 0.45 * smoothstep(-0.4, 0.9, v.y) + 1.3 * smoothstep(0.72, 0.98, dot(v, SOFTBOX)) + 0.35 * smoothstep(0.75, 0.97, dot(v, vec3(0.619, 0.1, 0.779))) + 1.1 * side) * power;
  }
  float fresnel(float c) { float f0 = 0.0387; return f0 + (1.0 - f0) * pow(1.0 - c, 5.0); }
  float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }`;
export const CONE = `
  // 円すい面との交点。r(z) = r0 + k (z - z0)
  float cone(vec3 p, vec3 d, float r0, float z0, float k, float low, float high) {
    float R = r0 + k * (p.z - z0);
    float a = dot(d.xy, d.xy) - k * k * d.z * d.z;
    float h = dot(p.xy, d.xy) - k * d.z * R;
    float c = dot(p.xy, p.xy) - R * R;
    float q = h * h - a * c;
    if (q < 0.0 || abs(a) < 1e-7) return 1e5;
    q = sqrt(q);
    float t0 = (-h - q) / a, t1 = (-h + q) / a;
    float best = 1e5;
    float z = p.z + d.z * t0;
    if (t0 > 0.004 && z >= low && z <= high && R + k * d.z * t0 >= 0.0) best = t0;
    z = p.z + d.z * t1;
    if (t1 > 0.004 && t1 < best && z >= low && z <= high && R + k * d.z * t1 >= 0.0) best = t1;
    return best;
  }`;

/** spec = PAINTS の名前（スピード）か '形-金の粉の有無#塗る色#数字の色#樹脂の色'（形は SHAPES、樹脂の色は無ければ無色）、power = 照明の明るさの uniform */
export function lensMaterial(spec, power) {
  const { base, top, tall, soft } = LENS;
  const [name, hex, ink, tint] = spec.split('#');
  const [shape, metal] = name.split('-');
  const part = SHAPES[shape] || SHAPES.speed, { profile, shell, notch } = part, hat = shape === 'hat';
  const look = hex ? { paint: `#${hex}`, bare: `#${new THREE.Color(`#${hex}`).lerp(new THREE.Color(Number(metal) ? '#37322a' : '#16130f'), 0.8).getHexString()}`, ink: `#${ink}`, metal: Number(metal) } : PAINTS[name];
  const bare = hat && !look.metal ? [3, 4, 5] : part.bare;
  const count = profile.length - 1, sides = shell && shell.length - 1;
  return new THREE.ShaderMaterial({
    vertexColors: true,
    uniforms: { power, print: { value: part.print ||= printTexture(part) } },
    vertexShader: VERTEX,
    fragmentShader: `
      uniform mat4 modelMatrix;
      uniform float power;
      uniform sampler2D print;
      centroid varying vec3 vSpot; centroid varying vec3 vRay; varying vec3 vTurn;
      const float BASE = ${glsl(base)}, TOP = ${glsl(top)}, TALL = ${glsl(tall)}, SOFT = ${glsl(soft)};
      const float LEAN = ${glsl((top - base) / (tall - soft))}; // 外の壁の傾き
      const float ETA = 1.49; // アクリルの屈折率
      ${vec('vec4', 'WALL', profile.slice(1).map((q, i) => [...profile[i], ...q]))}
      ${vec('vec4', 'FACE', normals(profile, part.sharp))}
      ${shell ? `${vec('vec4', 'SHELL', shell.slice(1).map((q, i) => [...shell[i], ...q]))}
      ${vec('vec4', 'SKIN', normals(shell, [0]))}` : ''}
      const vec3 LAMP = vec3(0.371, 0.557, 0.743);

      ${ROOM}

      ${tint ? `const vec3 RESIN = ${colour(`#${tint}`)}; // 4mm 進むごとに掛かる色` : ''}
      ${notch ? `
      // えぐりの深さ
      float dent(vec3 p) {
        float a = atan(dot(p.xy, vec2(-vTurn.y, vTurn.x)), dot(p.xy, vTurn.xy)), step = ${glsl(Math.PI * 2 / notch[0])};
        float t = (mod(a + step * 0.5, step) - step * 0.5) * 12.1 / ${glsl(notch[2])};
        float v = max(0.0, ${glsl(notch[1] + notch[2])} - p.z) / ${glsl(notch[2])};
        return ${glsl(notch[3])} * sqrt(max(0.0, 1.0 - t * t - v * v));
      }` : ''}
      ${shell ? `
      // 外側の折れ線のうち一番近い所。x・y = 半径と高さ、z・w = 法線
      vec4 nearest(vec3 p) {
        vec2 q = vec2(length(p.xy), p.z);
        vec4 best = vec4(0.0);
        float far = 1e5;
        for (int i = 0; i < ${sides}; i++) {
          vec4 w = SHELL[i], n = SKIN[i];
          vec2 e = w.zw - w.xy;
          float t = clamp(dot(q - w.xy, e) / dot(e, e), 0.0, 1.0);
          vec2 at = w.xy + e * t;
          float l = distance(q, at);
          if (l < far) { far = l; best = vec4(at, normalize(mix(n.xy, n.zw, t))); }
        }
        return best;
      }
      vec3 outerNormal(vec3 p) { vec4 s = nearest(p); return vec3(p.xy / max(length(p.xy), 1e-4) * s.z, s.w); }` : `
      vec3 outerNormal(vec3 p) {
        float r = length(p.xy);
        vec2 e = r > 1e-4 ? p.xy / r : vec2(0.0);
        float up = smoothstep(TALL - SOFT, TALL, p.z) * smoothstep(TOP, TOP - SOFT, r);
        vec3 side = vec3(e, -LEAN);
        ${notch ? `
        vec2 h = vec2(0.06, 0.0);
        side += vec3(dent(p + h.xyy) - dent(p - h.xyy), dent(p + h.yxy) - dent(p - h.yxy), dent(p + h.yyx) - dent(p - h.yyx)) / 0.12;
        side = normalize(side);` : ''}
        return normalize(mix(side, vec3(0.0, 0.0, 1.0), up));
      }`}
      ${CONE}

      // 塗装面の色。p = 位置、n = 樹脂の側を向く法線、d = 光をたどる向き
      vec3 painted(int part, vec3 p, vec3 n, vec3 d, float pixel) {
        float inner = ${hat ? 'false' : 'length(p.xy) < 6.0'} ? 0.35 + 0.065 * p.z : 1.0; // くぼみの底ほど暗い
        vec3 N = toWorld(n);
        float lit = (0.6 + 0.16 * N.y + 0.28 * max(0.0, dot(N, LAMP))) * inner * power;
        if (${bare.map((i) => `part == ${i}`).join(' || ')}) return ${colour(look.bare)} * lit * 1.3${hat ? ' * (0.85 + 0.2 * cos(atan(p.y, p.x) * 48.0))' : ''};
        vec3 c = ${colour(look.paint)};
        float ink = 0.0;
        if (part == 0) {
          vec2 q = vec2(dot(p.xy, vTurn.xy), dot(p.xy, vec2(-vTurn.y, vTurn.x)));
          if (vTurn.z > 0.2) q.x = -q.x;
          ink = smoothstep(0.35, 0.65, textureLod(print, q / ${glsl(part.box)} + 0.5, max(0.0, log2(pixel * ${glsl(PRINT / part.box)}))).r);
        }
        vec3 metal = vec3(0.0);
        ${look.metal ? `
        // 金の粉。1粒ずつ少し違う向きに光る。粒が画面の点より細かいときはならす
        vec3 cell = floor(p / 0.06) + 40.0;
        vec3 tilt = vec3(hash(cell), hash(cell + 7.0), hash(cell + 13.0)) - 0.5;
        float grain = 1.0 - smoothstep(0.03, 0.12, pixel);
        vec3 R = reflect(toWorld(d), normalize(N + tilt * 0.4 * grain));
        float sheen = 0.36 + 0.2 * smoothstep(-0.6, 1.0, R.y) + 2.2 * pow(max(0.0, dot(R, LAMP)), 20.0) + 0.7 * pow(max(0.0, dot(R, normalize(vec3(-0.7, 0.5, 0.5)))), 12.0);
        if (part < 2) sheen *= 1.0 + 1.1 * smoothstep(0.16, 0.0, abs(p.z - WALL[0].w)); // 斜面と段の壁の折れ目の照り
        metal = c * vec3(1.0, 1.1, 0.75) * sheen * inner * power * (1.0 + 0.5 * tilt.x * grain);
        c *= 0.42;
        ${hex ? `// ラメ。粉より大きい粒の一部だけが、向きの合ったときに強く光る
        vec3 chip = floor(p / 0.11) + 90.0;
        vec3 face = vec3(hash(chip), hash(chip + 5.0), hash(chip + 11.0)) - 0.5;
        float seen = 1.0 - smoothstep(0.08, 0.3, pixel);
        metal += vec3(1.0, 0.86, 0.5) * step(0.8, hash(chip + 3.0)) * pow(max(0.0, dot(reflect(toWorld(d), normalize(N + face * 1.3)), LAMP)), 6.0) * 0.9 * seen * power;` : ''}` : `
        metal = vec3(0.02) * pow(max(0.0, dot(reflect(toWorld(d), N), LAMP)), 6.0) * inner * power; // 塗膜の弱い照り`}
        return mix(c * lit + metal, ${colour(look.ink)} * lit, ink);
      }

      vec3 trace(vec3 p, vec3 d, float pixel) {
        vec3 n = outerNormal(p);
        d = normalize(d - n * max(0.0, dot(d, n) + 0.02)); // 輪郭の外へ回った点
        float facing = max(0.12, -dot(d, n)); // 縁の1点だけが真っ白に光ってざらつくのを防ぐ
        float f = fresnel(facing);
        vec3 sum = vec3(f * room(toWorld(reflect(d, n))));
        float left = 1.0 - f;
        d = refract(d, n, 1.0 / ETA);
        p -= n * 0.002;
        ${tint ? 'vec3 through = vec3(1.0);' : ''}
        for (int bounce = 0; bounce < 5; bounce++) {
          float best = 1e5;
          int part = -1;
          float t;
          ${shell ? `
          for (int i = 0; i < ${sides}; i++) {
            vec4 w = SHELL[i];
            t = cone(p, d, w.x, w.y, (w.z - w.x) / (w.w - w.y), min(w.y, w.w) - 0.003, max(w.y, w.w) + 0.003);
            if (t < best) { best = t; part = 100; }
          }` : `
          t = cone(p, d, BASE, 0.0, LEAN, 0.0, TALL);
          if (t < best) { best = t; part = 100; }
          t = (TALL - p.z) / d.z;
          if (t > 0.004 && t < best) { best = t; part = 101; }`}
          t = -p.z / d.z;
          if (t > 0.0 && t < best) { best = t; part = 102; }
          for (int i = 0; i < ${count}; i++) {
            vec4 w = WALL[i];
            float high = w.w - w.y;
            t = cone(p, d, w.x, w.y, (w.z - w.x) / high, min(w.y, w.w), max(w.y, w.w));
            if (t < best) { best = t; part = i; }
          }
          if (part < 0) break;
          p += d * best;
          ${tint ? 'through *= pow(RESIN, vec3(best / 4.0));' : ''}
          if (part == 102) { sum += ${tint ? 'through * ' : ''}left * vec3(0.12, 0.10, 0.08) * power; break; } // 底の縁
          if (part < 100) {
            vec4 w = WALL[part], q = FACE[part];
            float along = abs(w.z - w.x) > abs(w.w - w.y) ? (length(p.xy) - w.x) / (w.z - w.x) : (p.z - w.y) / (w.w - w.y);
            vec2 m = normalize(mix(q.xy, q.zw, clamp(along, 0.0, 1.0)));
            vec3 N = vec3(normalize(p.xy + 1e-6) * m.x, m.y);
            sum += ${tint ? 'through * ' : ''}left * painted(part, p, N, d, pixel);
            break;
          }
          n = -outerNormal(p);
          vec3 out_ = refract(d, n, ETA);
          if (dot(out_, out_) > 0.5) { // 外へ抜ける分
            float back = fresnel(max(0.0, -dot(out_, n)));
            sum += ${tint ? 'through * ' : ''}left * (1.0 - back) * (out_.z < 0.0 ? 0.1 * power : min(1.2, room(toWorld(out_))) * 0.6); // 下へ抜けた先は胴なので暗い
            left *= back;
            if (left < 0.03) break;
          }
          d = reflect(d, n);
          p += n * 0.002;
        }
        return sum;
      }
      void main() {
        vec3 dx = dFdx(vSpot), dy = dFdy(vSpot), rx = dFdx(vRay), ry = dFdy(vRay);
        float pixel = max(length(dx), length(dy)); // 画面の1点が何mmか
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 4; i++) { // 1点の中の4か所を平均して、中の角をなめらかにする
          vec2 o = vec2(i == 0 ? -0.125 : i == 1 ? 0.375 : i == 2 ? 0.125 : -0.375, i == 0 ? -0.375 : i == 1 ? -0.125 : i == 2 ? 0.375 : 0.125);
          vec3 p = vSpot + dx * o.x + dy * o.y;
          // 64角形の面を、丸い円すいに載せ直す。縁の外にずれた点は縁へ戻す
          float r = max(length(p.xy), 1e-4);
          ${shell ? 'vec4 on = nearest(p); p = vec3(p.xy * on.x / r, on.y);' : `
          p.z = clamp(p.z, 0.0, TALL);
          float rim = BASE + LEAN * min(p.z, TALL - SOFT)${notch ? ' - dent(p)' : ''};
          if (p.z < TALL - SOFT || r > rim) p.xy *= rim / r;`}
          sum += min(vec3(4.0), trace(p, normalize(vRay + rx * o.x + ry * o.y), pixel * 0.6));
        }
        gl_FragColor = vec4(sum / 4.0, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
