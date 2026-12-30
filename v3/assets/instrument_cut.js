/*
 * =====================================================================
 *  assets/instrument_cut.js — 角ばった透明のノブ（12面のランプシェード型）の材質
 * =====================================================================
 *  丸いスピードノブ（instrument_knob.js）と違い、塗ってあるのは数字の斜面と軸のまわりの底だけで、残りの壁は透き通っている。
 *  光は樹脂と、裏の溝や軸の穴の空気とを行き来するので、どちらの中にいるかを覚えてたどる。外形は guitar_knob.js の cutKnob。長さは mm。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { CUT, LENS_BOX } from './guitar_rules.js';
import { glsl, vec, colour, ROOM, CONE, VERTEX } from './instrument_knob.js';

const [PAINT, CLEAR, FROST] = [0, 1, 2];
/** 裏側の断面 [外の半径, 高さ, 内の半径, 高さ, 種類]。外から中心へ。写真4枚の見え方に合わせた */
const WALLS = [
  [12.55, 0, 9.3, 3.65, PAINT], // 数字の斜面。底の縁は塗らずに透明のまま残る
  [9.3, 3.65, 8.2, 9.2, CLEAR], // 溝の外の壁
  [8.2, 9.2, 5.7, 9.3, CLEAR], // 溝の天井
  [5.7, 9.3, 5.6, 2.8, CLEAR], // 軸のまわりの柱
  [5.6, 2.8, 3.05, 2.9, PAINT], // 柱の底
  [3.05, 2.9, 2.97, 9.3, FROST], // 軸の穴。縦に細かい刻みがある
  [2.97, 9.3, 0, 9.5, CLEAR], // 穴の天井
];

/** 穴に通るポットの軸。銀色で、上は2つに割れている。top = 上の面の高さ、slit = 割れ目の幅の半分。割れ目はギターに付いた PRS の写真に合わせた */
const SHAFT = { r: 2.9, top: 7.3, slit: 0.6 };

/* ----- 数字（斜面を真上から見た絵） ----- */
const PRINT = 1024;
function printTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PRINT;
  const c = canvas.getContext('2d');
  c.fillStyle = '#000';
  c.fillRect(0, 0, PRINT, PRINT);
  c.setTransform(PRINT / LENS_BOX, 0, 0, PRINT / LENS_BOX, PRINT / 2, PRINT / 2);
  c.fillStyle = '#fff';
  c.font = '700 10px Arial, Helvetica, Roboto, sans-serif';
  c.textAlign = 'center';
  const cap = c.measureText('0').actualBoundingBoxAscent;
  for (let n = 0; n <= 11; n++) { // 1面に1つ。10 と 0 の間の面は点
    c.save();
    c.rotate(Math.PI - (n + 1) * Math.PI / 6 - Math.PI / 2);
    if (n < 11) {
      c.translate(0, 11.5);
      c.scale(2.3 / cap, 1.4 / cap); // 斜面は約45度なので、真上から見ると縦が縮む
      c.fillText(n, 0, 0);
    } else {
      c.beginPath();
      c.ellipse(0, 10.8, 0.42, 0.3, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

/** under = ノブの下の色、power = 照明の明るさの uniform */
export function cutMaterial(under, power) {
  const { base, waist, top, bend, tall, soft } = CUT;
  const flat = Math.cos(Math.PI / 12); // 角までの半径から、面までの距離へ
  const slope = (r0, z0, r1, z1) => (r1 - r0) * flat / (z1 - z0);
  const normals = WALLS.map(([r0, h0, r1, h1]) => {
    const l = Math.hypot(r1 - r0, h1 - h0);
    return [(h1 - h0) / l, (r0 - r1) / l];
  });
  return new THREE.ShaderMaterial({
    vertexColors: true,
    uniforms: { power, print: { value: cutMaterial.print ||= printTexture() } },
    vertexShader: VERTEX,
    fragmentShader: `
      uniform mat4 modelMatrix;
      uniform float power;
      uniform sampler2D print;
      centroid varying vec3 vSpot; centroid varying vec3 vRay; varying vec3 vTurn;
      const float TALL = ${glsl(tall)}, SOFT = ${glsl(soft)}, BEND = ${glsl(bend)};
      const vec2 SIDE = vec2(${glsl(waist * flat)}); // 折れ目の高さでの、中心から面までの距離
      const vec2 LEAN = vec2(${glsl(slope(base, 0, waist, bend))}, ${glsl(slope(waist, bend, top, tall))}); // 面の傾き [下, 上]
      const float ETA = 1.49;
      const vec3 UNDER = ${colour(under)};
      const vec3 STEEL = ${colour('#c3c8d2')}; // ネジやスイッチと同じ銀色
      const vec3 LAMP = vec3(0.371, 0.557, 0.743);
      ${vec('vec4', 'WALL', WALLS.map((w) => w.slice(0, 4)))}
      ${vec('vec2', 'FACE', normals)}
      const int KIND[${WALLS.length}] = int[${WALLS.length}](${WALLS.map((w) => w[4]).join(', ')});

      ${ROOM}
      ${CONE}

      vec2 spoke(int i) { float a = float(i) * 0.5235988; vec2 e = vec2(cos(a), sin(a)); return vec2(dot(e, vTurn.xy * vec2(1.0, -1.0)), dot(e, vTurn.yx)); }
      // 外の面の法線。面ごとに平らで、折れ目のあたりだけ丸める
      vec3 outerNormal(vec3 p) {
        vec2 e = vec2(1.0, 0.0);
        float far = -1.0;
        for (int i = 0; i < 12; i++) { vec2 s = spoke(i); float l = dot(s, p.xy); if (l > far) { far = l; e = s; } }
        float lean = mix(LEAN.x, LEAN.y, smoothstep(BEND - 1.6, BEND + 1.6, p.z));
        float up = smoothstep(TALL - SOFT, TALL, p.z) * smoothstep(SIDE.y + LEAN.y * (TALL - BEND), SIDE.y + LEAN.y * (TALL - BEND) - SOFT, far);
        return normalize(mix(vec3(e, -lean), vec3(0.0, 0.0, 1.0), up));
      }
      // 樹脂の中から外の面まで。12面を向かい合わせの6組で調べる
      float shell(vec3 p, vec3 d) {
        float best = 1e5;
        for (int i = 0; i < 6; i++) {
          vec2 e = spoke(i);
          float along = dot(e, d.xy), at = dot(e, p.xy);
          for (int k = 0; k < 2; k++) {
            float lean = k == 0 ? LEAN.x : LEAN.y;
            float gap = SIDE.x + lean * (p.z - BEND);
            for (int s = -1; s < 2; s += 2) {
              float speed = float(s) * along - lean * d.z;
              if (speed <= 1e-6) continue;
              float t = (gap - float(s) * at) / speed, z = p.z + d.z * t;
              if (t > 0.003 && t < best && (k == 0 ? z <= BEND : z >= BEND)) best = t;
            }
          }
        }
        return best;
      }

      // 数字の斜面は、下の縁が12角形で、上へ行くほど円に近づく。円すいを面の向きに合わせて縮め、交点を2回求め直す
      float swell(vec3 p) {
        float a = atan(dot(p.xy, vec2(-vTurn.y, vTurn.x)), dot(p.xy, vTurn.xy));
        return mix(${glsl(flat)} / cos(mod(a + 0.2617994, 0.5235988) - 0.2617994), 1.0, clamp(p.z / WALL[0].w, 0.0, 1.0));
      }
      float slant(vec3 p, vec3 d) {
        vec4 w = WALL[0];
        float t = 1e5, q = 1.0;
        for (int i = 0; i < 3; i++) {
          t = cone(p, d, w.x * q, w.y, (w.z - w.x) * q / (w.w - w.y), i < 2 ? -1.0 : w.y, i < 2 ? w.w + 1.0 : w.w);
          if (t > 1e4) break;
          q = swell(p + d * t);
        }
        return t;
      }

      vec3 painted(bool front, int part, vec3 p, vec3 n, float pixel) {
        vec3 N = toWorld(n);
        float lit = (0.6 + 0.16 * N.y + 0.28 * max(0.0, dot(N, LAMP))) * power;
        float ink = 0.0;
        if (part == 0 && front) {
          vec2 q = vec2(dot(p.xy, vTurn.xy), dot(p.xy, vec2(-vTurn.y, vTurn.x)));
          if (vTurn.z > 0.2) q.x = -q.x;
          ink = smoothstep(0.35, 0.65, textureLod(print, q / ${glsl(LENS_BOX)} + 0.5, max(0.0, log2(pixel * ${glsl(PRINT / LENS_BOX)}))).r);
        }
        return mix(${colour('#131314')}, ${colour('#d6d5d0')}, ink) * lit;
      }
      // 軸の穴の縦の刻み（24本）。x = 法線を横へ倒す量、y = 白っぽさ
      vec2 ribs(vec3 p) {
        float a = atan(p.y, p.x);
        float grain = hash(vec3(floor(a * 40.0), 3.0, 5.0) + 200.0);
        return vec2(0.6 * sin(a * 24.0) + 0.16 * (grain - 0.5), 0.38 + 0.18 * cos(a * 24.0) + 0.12 * grain);
      }

      // 金属の軸。n = 面の向き。穴に入る光は少ないので、下ほど暗い
      vec3 steel(vec3 p, vec3 n, vec3 d) {
        bool cap = n.z > 0.5;
        float rim = length(p.xy);
        if (cap && rim > 2.35) n = normalize(vec3(p.xy / rim * 0.8, 1.0)); // 上の角の面取り
        float glow = room(toWorld(reflect(d, n)));
        if (cap && abs(dot(p.xy, vTurn.xy)) < ${glsl(SHAFT.slit)}) return vec3(0.05, 0.052, 0.058) * (0.6 * power + glow); // 割れ目
        if (cap) return STEEL * (0.42 * power + 0.6 * glow);
        return STEEL * (0.06 * power + 0.5 * glow * glow) * smoothstep(-3.0, 6.0, p.z);
      }

      vec3 trace(vec3 p, vec3 d, float pixel) {
        vec3 n = outerNormal(p);
        d = normalize(d - n * max(0.0, dot(d, n) + 0.02));
        float f = fresnel(max(0.12, -dot(d, n)));
        vec3 sum = vec3(f * room(toWorld(reflect(d, n))));
        float left = 1.0 - f;
        d = refract(d, n, 1.0 / ETA);
        p -= n * 0.002;
        bool resin = true;
        for (int hop = 0; hop < 10; hop++) {
          float best = 1e5;
          int part = -1;
          float t = -p.z / d.z;
          if (t > 0.0) { best = t; part = 102; }
          if (resin) {
            t = shell(p, d);
            if (t < best) { best = t; part = 100; }
            t = (TALL - p.z) / d.z;
            if (t > 0.003 && t < best) { best = t; part = 101; }
          }
          if (!resin) {
            t = (${glsl(SHAFT.top)} - p.z) / d.z;
            if (t > 0.0 && t < best && length(p.xy + d.xy * t) < ${glsl(SHAFT.r)}) { best = t; part = 103; }
          }
          for (int i = 0; i < ${WALLS.length}; i++) {
            vec4 w = WALL[i];
            t = i == 0 ? slant(p, d) : cone(p, d, w.x, w.y, (w.z - w.x) / (w.w - w.y), min(w.y, w.w) - 0.003, max(w.y, w.w) + 0.003); // 継ぎ目から光がもれないよう少し重ねる
            if (t < best) { best = t; part = i; }
          }
          if (part < 0) break;
          p += d * best;
          if (part == 102) { sum += left * UNDER * 0.8 * power; left = 0.0; break; }
          if (part == 103) { sum += left * steel(p, vec3(0.0, 0.0, 1.0), d); left = 0.0; break; }
          if (part < 100) {
            vec2 m = FACE[part];
            n = vec3(normalize(p.xy + 1e-6) * m.x, m.y); // 樹脂の側を向く
            if (KIND[part] == ${PAINT}) { sum += left * painted(resin, part, p, n, pixel); left = 0.0; break; }
            if (!resin) n = -n;
            if (part == 1 && p.z < WALL[1].y + 0.14) { sum += left * 0.55 * power; left *= 0.3; } // 斜面と壁の角の照り
            if (part == 6 && length(p.xy) > 2.78 + 0.12 * cos(atan(p.y, p.x) * 24.0)) { sum += left * 0.6 * power; left *= 0.25; } // 刻みの山の頭
            if (KIND[part] == ${FROST}) {
              vec2 r = ribs(p);
              bool filled = p.z < ${glsl(SHAFT.top)};
              if (filled) r *= vec2(0.6, 0.25); // 軸が詰まっているので、刻みは白く光らない
              sum += left * r.y * mix(vec3(0.5), UNDER, 0.4) * (0.65 + 0.35 * toWorld(n).y) * power;
              left *= 1.0 - r.y;
              vec3 bent = normalize(n + vec3(-n.y, n.x, 0.0) * r.x);
              if (dot(bent, d) < -0.02) n = bent;
              if (filled && dot(refract(d, n, ETA), n) != 0.0) { sum += left * steel(p, n, d); left = 0.0; break; }
            }
            if (dot(n, d) > 0.0) n = -n;
            vec3 on = refract(d, n, resin ? ETA : 1.0 / ETA);
            if (dot(on, on) > 0.5) {
              float back = fresnel(resin ? max(0.0, -dot(on, n)) : max(0.0, -dot(d, n)));
              sum += vec3(left * back * 0.35 * power);
              left *= 1.0 - back;
              d = on;
              resin = !resin;
              p -= n * 0.003;
            } else {
              d = reflect(d, n);
              p += n * 0.003;
            }
            continue;
          }
          n = part == 101 ? vec3(0.0, 0.0, -1.0) : -outerNormal(p);
          vec3 on = refract(d, n, ETA);
          if (dot(on, on) > 0.5) {
            float back = fresnel(max(0.0, -dot(on, n)));
            sum += left * (1.0 - back) * (on.z < 0.0 ? UNDER * 0.75 * power : vec3(min(1.2, room(toWorld(on))) * 0.6));
            left *= back;
            if (left < 0.03) break;
          }
          d = reflect(d, n);
          p += n * 0.003;
        }
        return sum + left * 0.25 * power; // たどり切れなかった分
      }
      void main() {
        vec3 dx = dFdx(vSpot), dy = dFdy(vSpot), rx = dFdx(vRay), ry = dFdy(vRay);
        float pixel = max(length(dx), length(dy)); // 画面の1点が何mmか
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 4; i++) {
          vec2 o = vec2(i == 0 ? -0.125 : i == 1 ? 0.375 : i == 2 ? 0.125 : -0.375, i == 0 ? -0.375 : i == 1 ? -0.125 : i == 2 ? 0.375 : 0.125);
          vec3 p = vSpot + dx * o.x + dy * o.y;
          p.z = clamp(p.z, 0.02, TALL);
          sum += min(vec3(4.0), trace(p, normalize(vRay + rx * o.x + ry * o.y), pixel * 0.6));
        }
        gl_FragColor = vec4(sum / 4.0, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
