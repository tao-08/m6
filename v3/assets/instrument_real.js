/*
 * =====================================================================
 *  assets/instrument_real.js — 楽器シミュレーターのリアルモード（材質と照明）
 * =====================================================================
 *  face_items.js が p.real のときに分けた質感（geometry.userData.finishes）へ材質を割り当てる。
 *  影と毎フレームの描画は使わない（スマートフォンでも重くしない）。アビーコレクションでは読み込まない。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

/** 質感ごとの [粗さ, 金属らしさ] */
const FINISHES = { body: [0.72, 0], metal: [0.2, 1], wood: [0.6, 0], plastic: [0.38, 0], matte: [1, 0], pearl: [0.22, 0.3] };
const GLOSS = 0.04; // 胴の光沢がオンのときの粗さ

/*
 * 木目。頂点を増やさず、材質が楽器の中の位置から描く。質感の名前の「:種類-濃さ」は gtGrain と gtGrainDepth の番号
 * 1 虎杢, 2 柾目, 3 板目, 4 キルト, 5 バーズアイ。s = 木の幅の向き（側面は厚みで続ける）、y = ネックの向き。単位は m
 */
const GRAIN = `
float gHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float gNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float gFine(vec2 p) { return smoothstep(0.55, 0.9, gNoise(p)) * (1.0 - smoothstep(0.4, 1.2, fwidth(p.x))); } // 遠くで細かすぎる筋は消す
float grain(vec3 p) {
  float s = p.x + p.z * 0.6 + 0.004 * gNoise(vec2(p.y * 7.0, 1.0)), y = p.y;
  float pores = 0.22 * gFine(vec2(s * 1100.0, y * 45.0)) + 0.14 * gFine(vec2(s * 420.0, y * 9.0));
#if GRAIN_KIND == 2
  return 1.0 - pores * 1.3 - 0.3 * smoothstep(0.35, 0.85, gNoise(vec2(s * 230.0, y * 2.5))) - 0.12 * gNoise(vec2(s * 45.0, y * 1.5));
#elif GRAIN_KIND == 3
  float r = length(vec2(s, (y + 0.32) * 0.1)) + 0.006 * gNoise(vec2(s * 25.0, y * 5.0));
  float t = fract(r * 115.0);
  return 1.0 - pores * 0.8 - 0.42 * smoothstep(0.1, 0.85, t) * (1.0 - smoothstep(0.88, 1.0, t));
#elif GRAIN_KIND == 1
  float wave = 0.5 + 0.5 * sin(6.2832 * (y * 105.0 + abs(p.x) * 18.0 + 1.6 * gNoise(vec2(s * 32.0, y * 22.0))));
  return 1.06 - pores * 0.6 - 0.45 * wave * wave * (0.35 + 0.65 * gNoise(vec2(s * 40.0 + 7.0, y * 60.0)));
#elif GRAIN_KIND == 4
  vec2 q = vec2(s * 60.0, y * 95.0); q += 1.3 * vec2(gNoise(q * 0.6 + 3.0), gNoise(q * 0.6 + 11.0));
  float cell = abs(sin(q.x * 1.57 + 0.8 * sin(q.y * 1.57)) * cos(q.y * 1.57));
  return 1.08 - pores * 0.5 - 0.45 * (1.0 - smoothstep(0.0, 0.75, cell));
#else
  vec2 q = vec2(s * 125.0, y * 105.0), cell = floor(q);
  float eye = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 c = cell + vec2(float(i), float(j));
    if (gHash(c) < 0.5) continue;
    float d = length((q - c - 0.2 - 0.6 * vec2(gHash(c + 5.0), gHash(c + 9.0))) * vec2(1.0, 0.75));
    eye = max(eye, (1.0 - smoothstep(0.1, 0.2, d)) + 0.45 * smoothstep(0.17, 0.25, d) * (1.0 - smoothstep(0.25, 0.36, d)));
  }
  return 1.0 - pores - 0.38 * eye - 0.1 * gNoise(vec2(s * 60.0, y * 3.0));
#endif
}`;
function addGrain(material, kind, depth) {
  material.defines.GRAIN_KIND = kind;
  material.defines.GRAIN_DEPTH = window.FaceParts.GRAIN_DEPTHS[depth].toFixed(2);
  material.customProgramCacheKey = () => `grain${kind}-${depth}`;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWood;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWood = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWood;${GRAIN}`).replace('#include <color_fragment>', '#include <color_fragment>\n// 白のような明るい塗装は弱くする\nfloat gPale = 1.0 - 0.5 * smoothstep(0.55, 0.8, dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));\ndiffuseColor.rgb *= pow(vec3(max(0.1, 1.0 - (1.0 - grain(vWood)) * GRAIN_DEPTH * gPale)), vec3(1.0, 1.25, 1.5));');
  };
  return material;
}

/** 映り込む部屋の明るさ。上ほど明るい壁に、斜めの細長い照明 [中心, 太さの半分, 明るさ] を並べる */
const STRIPS = [[-0.37, 0.022, 9], [-0.315, 0.004, 7], [0.2, 0.02, 7], [0.6, 0.03, 6], [-0.75, 0.03, 6]];
function brightness({ x, y, z }) {
  let v = 0.06 + 0.4 * ((y + 1) / 2) ** 1.5;
  if (y > 0.75) v += 1.5 * THREE.MathUtils.smoothstep(y, 0.75, 0.9);
  const across = x + y * 0.4;
  for (const [at, half, power] of STRIPS) v += power * (1 - THREE.MathUtils.smoothstep(Math.abs(across - at), half, half + 0.01)) * (z > 0 ? 1 : 0.4);
  return v;
}
/** 金属が映す部屋。平らな金具でも明暗の帯が出るように、正面にも細かい濃淡を付ける */
const forMetal = (v) => 0.25 + 1.6 * (0.5 + 0.5 * Math.sin((v.x + v.y * 0.7) * 9 + 4.3)) ** 2 + (v.y > 0.75 ? 1 : 0);
function studio(light = brightness) {
  const g = new THREE.SphereGeometry(5, 256, 64);
  const color = new Float32Array(g.attributes.position.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < color.length / 3; i++) color.fill(Math.max(0.05, light(v.fromBufferAttribute(g.attributes.position, i).normalize())), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return new THREE.Scene().add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
}

export function createReal(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const capture = (room) => {
    const { texture } = pmrem.fromScene(room, 0, 0.1, 20);
    room.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    return texture;
  };
  const environment = capture(studio());
  const metalRoom = capture(studio(forMetal));
  pmrem.dispose();

  const materials = {};
  for (const [name, [roughness, metalness]] of Object.entries(FINISHES)) {
    const params = { vertexColors: true, side: THREE.DoubleSide, roughness, metalness };
    // パールは、深い透明の層と見る角度で変わる虹色の膜を重ねる
    materials[name] = name === 'pearl' ? new THREE.MeshPhysicalMaterial({ ...params, clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [180, 520], sheen: 0.6, sheenColor: new THREE.Color('#dfe8ff') }) : new THREE.MeshStandardMaterial(params);
  }
  materials.metal.envMap = metalRoom;
  let bodyRoughness = FINISHES.body[0];
  /** 質感の名前から材質を返す。木目の付いたものは初めて使うときに作る */
  const materialOf = (name) => {
    if (materials[name]) return materials[name];
    const [base, grain] = name.split(':');
    const [kind, depth] = grain.split('-').map(Number);
    const [roughness, metalness] = FINISHES[base];
    return materials[name] = addGrain(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: base === 'body' ? bodyRoughness : roughness, metalness }), kind, depth);
  };
  const lamp = new THREE.DirectionalLight('#fff6ea', 1);
  lamp.position.set(1.6, 2.4, 3.2);
  return {
    environment,
    lights: [lamp],
    /** 面ごとの材質を付ける */
    dress(object) {
      object.traverse((o) => {
        if (!o.isMesh) return;
        const names = o.geometry.userData.finishes;
        o.material = names ? names.map(materialOf) : materials.plastic;
      });
    },
    /** gloss = 胴の光沢、light = 照明 */
    set(scene, { gloss, light }) {
      bodyRoughness = gloss ? GLOSS : FINISHES.body[0];
      for (const [name, m] of Object.entries(materials)) if (name.startsWith('body')) m.roughness = bodyRoughness;
      lamp.intensity = light ? 1.35 : 0;
      scene.environmentIntensity = light ? 0.75 : 0.4;
      materials.metal.envMapIntensity = light ? 1 : 0.6;
    },
  };
}
