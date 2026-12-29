/*
 * =====================================================================
 *  assets/instrument_surface.js — 楽器シミュレーターの塗装の表面
 * =====================================================================
 *  木目・使い込んだ加工・ピックガードの模様・ステッカーを、材質のシェーダーで描く。リアルは instrument_real.js から、デフォルメは toonSkins で使う。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

/*
 * 木目。頂点を増やさず、材質が楽器の中の位置から描く。質感の名前の「:種類-濃さ-加工」は gtGrain・gtGrainDepth・gtAge の番号
 * 1 虎杢, 2 柾目, 3 板目, 4 キルト, 5 バーズアイ, 6 波杢, 7 縮み杢, 8 斑杢, 9 さざ波杢。s = 木の幅の向き（側面は厚みで続ける）、y = ネックの向き。単位は m
 */
const GRAIN = `
float gHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float gFine(vec2 p) { return smoothstep(0.55, 0.9, gNoise(p)) * (1.0 - smoothstep(0.4, 1.2, fwidth(p.x))); } // 遠くで細かすぎる筋は消す
float gCloud(vec2 p) { return 0.55 * gNoise(p) + 0.3 * gNoise(p * 2.1 + 17.0) + 0.15 * gNoise(p * 4.3 + 41.0); }
// 導管。列ごとにずれた短い線。size = [列の幅, 線の間隔]、many = 線のある割合。遠くで細かすぎるときは平均の濃さにする
float gPores(vec2 p, vec2 size, float many) {
  vec2 q = p / size;
  float col = floor(q.x);
  q.y += gHash(vec2(col, 3.7)) * 19.0;
  float id = gHash(vec2(col, floor(q.y)) + 0.5);
  float reach = 0.15 + 0.35 * fract(id * 7.0);
  float dash = step(id, many) * (0.4 + 0.6 * fract(id * 31.0)) * (1.0 - smoothstep(reach * 0.6, reach, abs(fract(q.y) - 0.5))) * (1.0 - smoothstep(0.2, 0.5, abs(fract(q.x) - 0.5)));
  return mix(dash, many * 0.22, smoothstep(0.6, 1.5, fwidth(q.x)));
}
float grain(vec3 p) {
  float s = p.x + p.z * 0.6 + 0.004 * gNoise(vec2(p.y * 7.0, 1.0)), y = p.y;
  float pores = 0.22 * gFine(vec2(s * 1100.0, y * 45.0)) + 0.14 * gFine(vec2(s * 420.0, y * 9.0));
#if GRAIN_KIND == 2 // マホガニーのような、短い導管と淡い帯
  float w = s + 0.014 * gCloud(vec2(s * 6.0, y * 3.5)) + 0.05 * y;
  float cloud = gCloud(vec2(w * 26.0, y * 2.6));
  float many = 0.25 + 0.5 * cloud;
  return 1.06 - 0.26 * smoothstep(0.3, 0.75, cloud) - 0.2 * gCloud(vec2(w * 150.0, y * 9.0))
    - 0.26 * gPores(vec2(w, y), vec2(0.0007, 0.012), many) - 0.2 * gPores(vec2(w + 0.3, y), vec2(0.0012, 0.026), many * 0.6);
#elif GRAIN_KIND == 3 // 中心のずれた山形の年輪。輪ごとに濃さが違い、濃い所に導管が集まる
  float w = s - 0.02 + 0.05 * (gCloud(vec2(s * 5.0, y * 4.0)) - 0.5);
  float up = y + 0.2, rise = 0.095 * (1.0 - exp(-abs(up) * 3.6));
  float ring = length(vec2(w, rise)) * 95.0 + 1.5 * gCloud(vec2(s * 16.0, y * 6.0)) + 0.35 * gNoise(vec2(s * 90.0, y * 22.0));
  float t = fract(ring), power = 0.35 + 0.65 * gHash(vec2(floor(ring), 1.0));
  float band = smoothstep(0.15, 0.8, t) * (1.0 - smoothstep(0.86, 1.0, t)) * power;
  float dark = gPores(vec2(s, y), vec2(0.0009, 0.010), 0.25 + 0.7 * band);
  return 1.04 - 0.3 * band - 0.1 * gCloud(vec2(s * 150.0, y * 12.0)) - dark * (0.14 + 0.55 * band);
#elif GRAIN_KIND == 1
  float wave = 0.5 + 0.5 * sin(6.2832 * (y * 105.0 + abs(p.x) * 18.0 + 1.6 * gNoise(vec2(s * 32.0, y * 22.0))));
  return 1.06 - pores * 0.6 - 0.45 * wave * wave * (0.35 + 0.65 * gNoise(vec2(s * 40.0 + 7.0, y * 60.0)));
#elif GRAIN_KIND == 4
  vec2 q = vec2(s * 60.0, y * 95.0); q += 1.3 * vec2(gNoise(q * 0.6 + 3.0), gNoise(q * 0.6 + 11.0));
  float cell = abs(sin(q.x * 1.57 + 0.8 * sin(q.y * 1.57)) * cos(q.y * 1.57));
  return 1.08 - pores * 0.5 - 0.45 * (1.0 - smoothstep(0.0, 0.75, cell));
#elif GRAIN_KIND == 5
  vec2 q = vec2(s * 125.0, y * 105.0), cell = floor(q);
  float eye = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 c = cell + vec2(float(i), float(j));
    if (gHash(c) < 0.5) continue;
    float d = length((q - c - 0.2 - 0.6 * vec2(gHash(c + 5.0), gHash(c + 9.0))) * vec2(1.0, 0.75));
    eye = max(eye, (1.0 - smoothstep(0.1, 0.2, d)) + 0.45 * smoothstep(0.17, 0.25, d) * (1.0 - smoothstep(0.25, 0.36, d)));
  }
  return 1.0 - pores - 0.38 * eye - 0.1 * gNoise(vec2(s * 60.0, y * 3.0));
#else
  return 1.0;
#endif
}
#if GRAIN_KIND > 5
/* 染めた杢。明るい筋 1〜濃い筋 0。tilt = 見る角度。傾けると明暗の筋が動く */
float dyed(vec3 p, float tilt) {
  float x = abs(p.x), y = p.y, side = p.x > 0.0 ? 9.0 : 0.0; // 中央で鏡写し。揺らぎは左右で変える
#if GRAIN_KIND == 6
  float a = y * 82.0 + x * 20.0 + 3.4 * gCloud(vec2(p.x * 19.0 + side, y * 15.0)) + 0.7 * gNoise(vec2(p.x * 85.0, y * 50.0));
  float wave = 0.5 + 0.5 * sin(6.2832 * a + tilt * 2.4);
  return mix(0.5, smoothstep(0.08, 0.9, wave), 0.3 + 0.7 * smoothstep(0.15, 0.6, gNoise(vec2(p.x * 30.0 + side, y * 42.0)))) - 0.12 * gNoise(vec2(p.x * 380.0, y * 24.0));
#elif GRAIN_KIND == 7
  float a = y * 84.0 + 5.5 * gCloud(vec2(p.x * 17.0 + side, y * 10.0)) + 1.2 * gNoise(vec2(p.x * 75.0, y * 55.0));
  float crease = 1.0 - abs(sin(3.1416 * a + tilt * 1.6));
  float where = smoothstep(0.25, 0.65, gCloud(vec2(p.x * 30.0 + 4.0, y * 24.0)));
  return 0.9 - 0.6 * crease * where - 0.4 * smoothstep(0.35, 0.7, gCloud(vec2(p.x * 11.0, y * 7.0))) - 0.16 * gNoise(vec2(p.x * 300.0, y * 26.0));
#elif GRAIN_KIND == 8
  float blot = gCloud(vec2(p.x * 24.0 + 1.6 * gNoise(vec2(p.x * 40.0, y * 50.0)), y * 40.0 + 1.6 * gNoise(vec2(p.x * 45.0 + 8.0, y * 60.0))) + tilt * 0.12);
  float streak = gCloud(vec2(p.x * 26.0, y * 150.0)), fibre = gNoise(vec2(p.x * 260.0, y * 18.0));
  float mass = smoothstep(0.44, 0.62, blot + 0.16 * (streak - 0.5) + 0.05 * (fibre - 0.5));
  return 0.97 - 0.62 * mass * (0.35 + 0.65 * streak) - 0.2 * smoothstep(0.35, 0.65, gCloud(vec2(p.x * 9.0 + 3.0, y * 16.0))) - 0.1 * fibre;
#else
  vec2 q = vec2(p.x * 34.0 + side, y * 62.0);
  q += 0.9 * vec2(gNoise(q * 0.7 + 3.0), gNoise(q * 0.7 + 11.0));
  float lens = abs(sin(q.x * 1.57 + 1.1 * sin(q.y * 1.57)) * cos(q.y * 1.57));
  float fine = 0.5 + 0.5 * sin(6.2832 * (y * 150.0 + 1.1 * gCloud(vec2(p.x * 20.0, y * 20.0))) + tilt * 3.0);
  fine = mix(fine, 0.5, smoothstep(0.3, 0.8, fwidth(y * 150.0)));
  return clamp(0.15 + 0.6 * smoothstep(0.05, 0.6, lens + 0.12 * tilt) + 0.35 * fine, 0.0, 1.0);
#endif
}
#endif
`;
/*
 * 使い込んだ加工。1 ウェザーチェック（塗装の細かいひび）, 2 エイジド・ライト（縁の擦れと小さな傷）, 3 エイジド・ヘビー（広い塗装はげとひび）
 * n = 面の向き。角の丸みは向きから見分ける
 */
const AGE = `
float ageCracks(vec3 p) {
  float v = p.y * 46.0 + 1.5 * gCloud(vec2(p.x * 7.0, p.y * 5.0)) + 0.22 * gNoise(vec2(p.x * 70.0, p.y * 60.0));
  float id = floor(v), thick = max(0.012, fwidth(v) * 0.75);
  float line = (1.0 - smoothstep(thick * 0.4, thick, abs(fract(v) - 0.5))) * smoothstep(0.36, 0.44, gNoise(vec2(p.x * 13.0 + id * 7.3, id * 3.1)));
  float w = p.x * 19.0 + 1.2 * gCloud(vec2(p.x * 6.0 + 30.0, p.y * 9.0)) + 0.2 * gNoise(vec2(p.x * 60.0, p.y * 70.0));
  float jd = floor(w), thin = max(0.006, fwidth(w) * 0.7);
  float across = (1.0 - smoothstep(thin * 0.4, thin, abs(fract(w) - 0.5))) * smoothstep(0.6, 0.66, gNoise(vec2(p.y * 16.0 + jd * 5.7, jd * 2.3)));
  return max(line, across) * min(1.0, 0.03 / thick + 0.35);
}
float ageWorn(vec3 p, vec3 n) {
  float z = abs(n.z), rough = gCloud(p.xy * 26.0 + p.z * 40.0), fine = gCloud(p.xy * 130.0 + p.z * 90.0);
  float corner = smoothstep(0.12, 0.45, z) * (1.0 - smoothstep(0.8, 0.985, z));
  vec2 c = floor(p.xy * 34.0), f = fract(p.xy * 34.0);
  float dent = step(AGE_KIND == 3 ? 0.8 : 0.9, gHash(c + 3.0)) * step(0.9, z) * (1.0 - smoothstep(0.05, 0.16, length((f - 0.3 - 0.4 * vec2(gHash(c + 5.0), gHash(c + 8.0))) * vec2(1.0, 0.5 + gHash(c + 1.0))) + 0.12 * (fine - 0.5)));
#if AGE_KIND == 3
  float arm = step(0.0, n.z) * (1.0 - smoothstep(0.02, 0.1, length((p.xy - vec2(-0.13, -0.13)) * vec2(1.0, 0.7))));
  float belly = step(n.z, 0.0) * (1.0 - smoothstep(0.03, 0.12, length((p.xy - vec2(-0.03, -0.05)) * vec2(1.0, 0.8))));
  float v = corner * 0.62 + arm * 0.62 + belly * 0.5 + (rough - 0.5) * 0.95 + (fine - 0.5) * 0.3;
#else
  float v = corner * 0.5 + (rough - 0.5) * 0.95 + (fine - 0.5) * 0.3;
#endif
  return max(smoothstep(0.42, 0.47, v), dent);
}`;
/** マーブル模様のピックガード。流した絵の具のような筋。1 白とグレー, 2 赤紫 */
const MARBLE = `
vec3 marble(vec2 p, out float shine) {
  vec2 q = vec2(p.x * 44.0 + p.y * 9.0, p.y * 20.0);
  q += 2.2 * vec2(gCloud(q * 0.6), gCloud(q * 0.6 + 23.0));
  q += 1.5 * vec2(gCloud(q * 1.4 + 9.0), gCloud(q * 1.4 + 51.0));
  float flow = 0.6 * gCloud(q * vec2(1.6, 0.8)) + 0.4 * gCloud(q * vec2(4.2, 1.6) + 31.0), vein = 1.0 - abs(2.0 * gCloud(q * vec2(2.8, 0.9) + 5.0) - 1.0);
  shine = smoothstep(0.42, 0.66, flow);
#if MARBLE_KIND == 1
  vec3 c = mix(vec3(0.30, 0.30, 0.34), vec3(0.93, 0.93, 0.95), smoothstep(0.34, 0.54, flow));
  return mix(c, vec3(0.16, 0.14, 0.19), 0.55 * smoothstep(0.8, 1.0, vein) * gCloud(q * 1.1 + 70.0));
#else
  vec3 c = mix(vec3(0.022, 0.004, 0.014), vec3(0.17, 0.018, 0.075), smoothstep(0.36, 0.56, flow));
  return mix(c, vec3(0.42, 0.13, 0.27), 0.5 * smoothstep(0.75, 1.0, vein) * smoothstep(0.42, 0.6, flow));
#endif
}`;

/** ステッカーの絵が覆う胴の範囲（m）。中心 [x, y] と一辺 */
export const STICKER_AREA = { x: 0, y: 0, size: 0.6 };

/**
 * 材質に、木目・加工・マーブル模様・ステッカーを描き足す。面は増やさない。
 * kind・depth = 木目の種類と濃さ、age = 加工、marble = ピックガードの模様、stickers = { front, back }（uniform）
 */
export function surface(material, { kind = 0, depth = 1, age = 0, marble = 0 }, stickers) {
  const key = `${material.type}-${kind}-${depth}-${age}-${marble}`;
  material.customProgramCacheKey = () => key;
  Object.assign(material.defines ??= {}, { GRAIN_KIND: kind, GRAIN_DEPTH: window.FaceParts.GRAIN_DEPTHS[depth].toFixed(2), AGE_KIND: age, MARBLE_KIND: marble });
  const { x, y, size } = STICKER_AREA;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.stickerFront = stickers.front;
    shader.uniforms.stickerBack = stickers.back;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWood; varying vec3 vFace; varying vec3 vLook;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWood = position; vFace = normal; vLook = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz - position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWood; varying vec3 vFace; varying vec3 vLook;\nuniform sampler2D stickerFront, stickerBack;\nfloat worn = 0.0;${GRAIN}${age ? AGE : ''}${marble ? MARBLE : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 face = normalize(vFace), look = normalize(vLook);
#if MARBLE_KIND > 0
  float shine;
  diffuseColor.rgb = marble(vWood.xy, shine) * (0.85 + 0.35 * shine * (0.5 + 0.5 * sin(look.y * 5.0 + look.x * 4.0 + vWood.y * 60.0)));
#endif
#if GRAIN_KIND > 5
  float tilt = look.y * 1.6 + look.x;
  float light = clamp(0.5 + (dyed(vWood, tilt) - 0.5) * GRAIN_DEPTH, 0.0, 1.0);
  vec3 dark = diffuseColor.rgb * diffuseColor.rgb * 0.7 + diffuseColor.rgb * 0.12;
  float lift = smoothstep(0.0, 0.3, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))); // 縁の濃い所は濃いまま残す
  diffuseColor.rgb = mix(dark, mix(diffuseColor.rgb, vec3(0.86, 0.84, 0.76), 0.24 * lift) * (1.65 - 0.4 * lift), light);
  // 細かいきらめき。粒ごとに光る角度を変える
  vec2 grit = vWood.xy * 1100.0;
  float seed = gHash(floor(grit)), glint = pow(0.5 + 0.5 * sin(seed * 60.0 + (look.x + look.y * 1.3) * 45.0), 24.0) * step(0.62, seed) * (1.0 - smoothstep(0.2, 0.5, length(fract(grit) - 0.5)));
  glint = mix(glint, 0.05, smoothstep(0.7, 1.8, fwidth(grit.x)));
  diffuseColor.rgb += (diffuseColor.rgb + 0.05) * glint * 1.8 * (0.35 + light);
#elif GRAIN_KIND > 0
  float pale = 1.0 - 0.5 * smoothstep(0.55, 0.8, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))); // 白のような明るい塗装は弱くする
  diffuseColor.rgb *= pow(vec3(max(0.1, 1.0 - (1.0 - grain(vWood)) * GRAIN_DEPTH * pale)), vec3(1.0, 1.25, 1.5));
#endif
#if AGE_KIND > 0
  diffuseColor.rgb *= vec3(0.98, 0.93, 0.82); // 焼けたクリア塗装
#if AGE_KIND != 2
  float crack = ageCracks(vWood);
  float bright = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb = mix(diffuseColor.rgb, bright < 0.06 ? diffuseColor.rgb + 0.1 : diffuseColor.rgb * 0.35, crack * 0.8);
#endif
#if AGE_KIND != 1
  worn = ageWorn(vWood, face);
  float fibre = gNoise(vec2(vWood.x * 420.0 + vWood.z * 250.0, vWood.y * 14.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.30, 0.135) * (0.7 + 0.45 * fibre), worn);
#endif
#endif
  vec2 at = (vWood.xy - vec2(${x.toFixed(3)}, ${y.toFixed(3)})) / ${size.toFixed(3)} + 0.5;
  if (abs(face.z) > 0.35 && at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) {
    vec4 sticker = face.z > 0.0 ? texture2D(stickerFront, at) : texture2D(stickerBack, vec2(1.0 - at.x, at.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, sticker.rgb / max(sticker.a, 0.001), sticker.a);
    worn *= 1.0 - sticker.a;
  }
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.7, worn);');
  };
  return material;
}

/** デフォルメの材質。base = コレクションと同じ材質。塗装とピックガードにだけ柄を描く */
export function toonSkins(base, stickers) {
  const materials = {};
  const make = (name) => {
    const [part, spec] = name.split(':');
    if (name === 'guard:18') return Object.assign(base.clone(), { side: THREE.FrontSide, transparent: true, opacity: 0.45, depthWrite: false });
    if (part === 'guard') return surface(base.clone(), { marble: spec ? Number(spec) - 15 : 0 }, stickers);
    if (part === 'body' || part === 'pearl' || spec) {
      const [kind, depth, age] = (spec || '0-1-0').split('-').map(Number);
      return surface(base.clone(), { kind, depth, age }, stickers);
    }
    return base;
  };
  return (object) => object.traverse((o) => {
    const names = o.isMesh && o.geometry.userData.finishes;
    if (names) o.material = names.map((name) => (materials[name] ??= make(name)));
  });
}
