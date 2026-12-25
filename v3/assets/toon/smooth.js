// 内蔵 GPU 向けの軽いなめらか処理(FXAA)。画面に描いた絵を写し取り、色の段差だけをぼかして描き直す
import * as THREE from './vendor/three.module.js';

export function createSmooth(renderer) {
  const size = new THREE.Vector2(), scene = new THREE.Scene(), camera = new THREE.Camera();
  let texture = null;
  const material = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { map: { value: null }, texel: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D map;
      uniform vec2 texel;
      varying vec2 vUv;
      const vec3 LUMA = vec3(0.299, 0.587, 0.114);
      float luma(vec2 o) { return dot(texture2D(map, vUv + o * texel).rgb, LUMA); }
      void main() {
        vec3 mid = texture2D(map, vUv).rgb;
        float m = dot(mid, LUMA), nw = luma(vec2(-1.0, -1.0)), ne = luma(vec2(1.0, -1.0)), sw = luma(vec2(-1.0, 1.0)), se = luma(vec2(1.0, 1.0));
        float lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
        gl_FragColor = vec4(mid, 1.0);
        if (hi - lo < max(0.04, hi * 0.1)) return;
        // 段差に沿う向きへ、近く2点と遠く2点を混ぜる
        vec2 dir = vec2(sw + se - nw - ne, nw + sw - ne - se);
        float soft = max((nw + ne + sw + se) * 0.03125, 0.0078125);
        dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + soft), -8.0, 8.0) * texel;
        vec3 near = 0.5 * (texture2D(map, vUv - dir / 6.0).rgb + texture2D(map, vUv + dir / 6.0).rgb);
        vec3 far = near * 0.5 + 0.25 * (texture2D(map, vUv - dir * 0.5).rgb + texture2D(map, vUv + dir * 0.5).rgb);
        float l = dot(far, LUMA);
        gl_FragColor.rgb = l < lo || l > hi ? near : far;
      }`,
  });
  const triangle = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(triangle, material);
  mesh.frustumCulled = false;
  scene.add(mesh);

  return () => {
    renderer.getDrawingBufferSize(size);
    if (!texture || texture.image.width !== size.x || texture.image.height !== size.y) {
      texture?.dispose();
      texture = new THREE.FramebufferTexture(size.x, size.y);
      texture.minFilter = texture.magFilter = THREE.LinearFilter;
      material.uniforms.map.value = texture;
      material.uniforms.texel.value.set(1 / size.x, 1 / size.y);
    }
    renderer.copyFramebufferToTexture(texture);
    const clear = renderer.autoClear, clip = renderer.clippingPlanes;
    renderer.autoClear = false;
    renderer.clippingPlanes = [];
    renderer.render(scene, camera);
    renderer.autoClear = clear;
    renderer.clippingPlanes = clip;
  };
}
