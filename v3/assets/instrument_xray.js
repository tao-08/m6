/* =====================================================================
 *  assets/instrument_xray.js — ピックガードや胴を透かして、中の電装と電流を見せる（楽器シミュレーターとギャラリー）
 * =====================================================================
 *  p.making と p.flow を付けて組み立てた形（guitar_build.js）に使う。電装と電流の通り道の形は guitar_inside.js。
 *  電装がピックガードの下にある形は、板だけを透かして木の穴を見せる。裏から入れる形と中が空洞の形は、胴も透かす。
 *  光の強さは instrument_voice.js の回路の計算、粒の往復は instrument_circuit.js と同じ値を受け取る。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { missing, ORDER, slice, stage } from './instrument_stage.js';
import { neckColor } from './guitar_neck.js';
import { WOOD_HEX } from './guitar_paint.js';

const clearSkin = (opacity) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, transparent: true, opacity, depthWrite: false });
const PLATE = clearSkin(0.22), WOOD = clearSkin(0.2);
const GAP = 0.013; // 光の粒の間（m）
const glow = () => new THREE.ShaderMaterial({
  uniforms: { level: { value: 0 }, shift: { value: 0 }, dots: { value: 1 } },
  transparent: true, depthTest: false, depthWrite: false, // 木や板の奥でも見える
  vertexShader: 'varying float along; void main() { along = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float level, shift, dots; varying float along;
    void main() {
      float d = abs(fract(along * dots - shift) - 0.5) * 2.0;
      float dot = smoothstep(0.45, 0.15, d);
      gl_FragColor = vec4(mix(vec3(1.0, 0.42, 0.05), vec3(1.0, 0.95, 0.55), dot), level * (0.35 + 0.65 * dot));
      #include <colorspace_fragment>
    }`,
});
const flat = (geometry, material, order) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = order;
  mesh.userData.own = true; // instrument_real.js の dress で材質を付け替えない
  mesh.raycast = () => {};
  return mesh;
};

/** 透かした姿にする。obj は、材質を付けたあとの buildInstrument の形。返すのは光らせる関数（電装の無い形は null） */
export function xray(obj, pre, p) {
  const source = obj.children[0], roads = Object.values(source.userData.inside?.flow || {});
  if (!roads.length) return null;
  const buried = roads[0].userData.buried;
  // 塗っていないネック（木の色のまま）は、胴と同じ透けた木にする
  const bareNeck = WOOD_HEX.has(neckColor({ ...p, real: true }, pre === 'ba'));
  const clear = buried ? ['body', 'bind', 'guard', 'lid'] : ['guard'];
  if (bareNeck) clear.push('neck', 'board'); // 指板も同じ木なので一緒に透かす（フレットは金属のまま）
  const { hide, cavity } = missing(p, pre);
  const gone = [...hide, ...clear, 'moat', 'shaft'];
  stage(obj, { show: source.geometry.userData.parts.names.filter((name) => !gone.includes(name)), cavity: buried ? cavity.filter((name) => name === 'head') : [...new Set([...cavity, 'route'])] });
  const group = obj.children.find((o) => o.name === 'making');
  if (buried) group.add(flat(slice(source.geometry, (name) => ['body', 'bind', 'lid'].includes(name)), WOOD, ORDER.glass));
  if (bareNeck) group.add(flat(slice(source.geometry, (name) => ['neck', 'board'].includes(name)), WOOD, ORDER.glass));
  group.add(flat(slice(source.geometry, (name) => name === 'guard'), PLATE, ORDER.glass + 0.1));
  const lines = roads.map((geometry) => {
    const { role, back, used, long } = geometry.userData, material = glow();
    material.uniforms.dots.value = Math.max(1, Math.round(long / GAP));
    const mesh = flat(geometry, material, ORDER.glass + 1);
    mesh.visible = false;
    group.add(mesh);
    return { role, back, used, mesh, uniforms: material.uniforms };
  });
  /** levels = 所ごとの強さ 0〜1、swing = 粒の往復 -1〜1、used = 鳴っているピックアップの番号 */
  return ({ levels, swing, used }) => {
    for (const { role, back, used: only, mesh, uniforms } of lines) {
      const level = !only || only.some((i) => used.includes(i)) ? levels[role] : 0;
      mesh.visible = level > 0;
      uniforms.level.value = level;
      uniforms.shift.value = level * swing * (back ? -0.9 : 0.9);
    }
  };
}
