// 弾と飛沫に使う音符の形と、その塗り方。
import * as THREE from './vendor/three.module.js';

const BEVEL = 0.03;

const head = (x, y, rx = 0.3, ry = 0.23) => new THREE.Shape().absellipse(x, y, rx, ry, 0, Math.PI * 2, false, 0.45);
const quad = (...p) => new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)));
const stem = (x, top, w = 0.13) => quad([x - w, 0.03], [x, 0.03], [x, top], [x - w, top]);

const SHAPES = {
  eighth() {
    const flag = new THREE.Shape()
      .moveTo(0.27, 1.05)
      .bezierCurveTo(0.34, 0.8, 0.8, 0.72, 0.6, 0.27)
      .bezierCurveTo(0.64, 0.6, 0.45, 0.66, 0.27, 0.7);
    return [head(0, 0), stem(0.28, 1.05), flag];
  },
  half() {
    const ring = head(0, 0, 0.37, 0.28);
    ring.holes.push(new THREE.Path().absellipse(0, 0, 0.24, 0.12, 0, Math.PI * 2, true, 0.65));
    return [ring, stem(0.35, 1.1, 0.14)];
  },
  sixteenth() {
    const beam = (y) => quad([0.14, y], [0.93, y + 0.14], [0.93, y + 0.3], [0.14, y + 0.16]);
    return [head(0, 0, 0.26, 0.2), head(0.67, 0.14, 0.26, 0.2), stem(0.26, 1.0), stem(0.93, 1.12), beam(0.84), beam(0.55)];
  },
};

function extrude(shapes, grow) {
  return new THREE.ExtrudeGeometry(shapes, {
    depth: 0.14, curveSegments: 7, bevelSegments: 1,
    bevelSize: BEVEL, bevelOffset: grow - BEVEL, bevelThickness: 0.04 + grow,
  });
}

// 最大寸法 1、中心が原点。grow > 0 は同じ位置で一回り太らせた輪郭線用
export function noteGeometry(kind, grow = 0) {
  const shapes = SHAPES[kind]();
  const base = extrude(shapes, 0);
  base.computeBoundingBox();
  const c = base.boundingBox.getCenter(new THREE.Vector3());
  const size = base.boundingBox.getSize(new THREE.Vector3());
  const k = 1 / Math.max(size.x, size.y);
  const geo = grow ? extrude(shapes, grow) : base;
  return geo.translate(-c.x, -c.y, -c.z).scale(k, k, k);
}

// 暗い会場でも読めるよう、ステージの照明は使わず視点基準の2段階の陰とつやを付ける
export const toonMaterial = () => new THREE.ShaderMaterial({
  vertexShader: `
    varying vec3 vNormal, vColor;
    void main() {
      vNormal = normalize(normalMatrix * mat3(instanceMatrix) * normal);
      vColor = instanceColor;
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    varying vec3 vNormal, vColor;
    void main() {
      float d = dot(normalize(vNormal), normalize(vec3(-0.45, 0.6, 0.66)));
      vec3 col = vColor * mix(0.62, 1.12, smoothstep(0.3, 0.36, d)) + 0.55 * smoothstep(0.9, 0.94, d);
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`,
});

export const outlineMaterial = () => new THREE.MeshBasicMaterial({ color: '#171026', side: THREE.BackSide });
