/*
 * 楽器の3D: オイルスリックの材質（質感 'oil'）。磨いた金属の表面にできる薄い膜の色で、実物の部品の写真に合わせた。
 * 色は 金 → 桃 → 紫 → 青 → 水色 → 緑 の順に回り、見る角度・面の向き・場所ごとの膜の厚みで決まる。
 * 頂点の色は明るさだけを使う（溝や影は guitar_paint.js の darker で暗くした色が入る）
 */
import * as THREE from './toon/vendor/three.module.js';
import { OIL } from './guitar_paint.js';

const FILM = ['#d9c050', '#cf72b4', '#8653cc', '#3b5fcf', '#2fb6c9', '#6fcb84']; // 写真の部品から拾った色の並び
const glsl = (hex) => { const { r, g, b } = new THREE.Color(hex); return `vec3(${[r, g, b].map((v) => v.toFixed(4)).join()})`; };
const luma = 'vec3(0.2126, 0.7152, 0.0722)';

export function oilMaterial(envMap) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.16, metalness: 1, envMap });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOilAt; varying vec3 vOilFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOilAt = position; vOilFace = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vOilAt; varying vec3 vOilFace;
// 膜の厚みのむら。大きくうねる筋で、ピックアップの幅で色が 1/3 周ほど、ピックガードで 1〜2 周ほど動く
float oilThick(vec3 p) {
  vec3 q = p * 38.0;
  return 0.36 * sin(q.x * 0.8 + q.y * 0.55 + q.z + 1.2 * sin(q.y * 0.7 - q.x * 0.3 + 0.6))
    + 0.3 * sin(q.y * 0.45 - q.x * 0.62 + 0.9 * sin(q.x * 0.5 + q.z + 2.0))
    + 0.05 * sin(q.x * 3.1 + 1.5 * sin(q.y * 2.3));
}
vec3 oilFilm(float t) {
  vec3 tones[6] = vec3[6](${FILM.map(glsl).join(', ')});
  float k = fract(t) * 6.0;
  int i = int(k);
  return mix(tones[i], tones[(i + 1) % 6], smoothstep(0.0, 1.0, fract(k)));
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float shade = clamp(dot(diffuseColor.rgb, ${luma}) / dot(${glsl(OIL)}, ${luma}), 0.0, 1.2);
  vec3 look = normalize(vViewPosition);
  vec3 back = reflect(-look, normal);
  vec3 face = normalize(vOilFace);
  float turn = oilThick(vOilAt) + 0.3 * face.x + 0.42 * face.y + 0.9 * (1.0 - abs(dot(normal, look))) + 0.22 * back.y + 0.14 * back.x;
  diffuseColor.rgb = oilFilm(turn) * shade;
}`);
  };
  material.customProgramCacheKey = () => 'oil';
  return material;
}
