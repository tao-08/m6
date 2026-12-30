/*
 * =====================================================================
 *  assets/instrument_making.js — 楽器シミュレーターの組み立てモードの 3D（途中の姿と、胴の中）
 * =====================================================================
 *  p.making で組み立てた1つの形（guitar_build.js）を、部品の名前ごとに切り分けて出し入れする。頂点は共有するので、切り分けは速い。
 *
 *  胴の穴は、胴の面をくり抜かずに見せる。描く順は次のとおり。
 *    1. 胴  2. 穴のふたの形に印（ステンシル）を付ける  3. 印の所の奥行きだけを消す  4. 印の所に穴の中を描く  5. ほかの部品
 *  印は、胴の手前にふたが見えている所にしか付かないので、裏から見たときに透けることはない。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

const ORDER = { body: 0, mark: 1, clear: 2, inside: 3, parts: 4, glass: 5 };
const marked = { stencilWrite: true, stencilRef: 1 };
const mark = new THREE.MeshBasicMaterial({ ...marked, colorWrite: false, depthWrite: false, side: THREE.DoubleSide, stencilZPass: THREE.ReplaceStencilOp });
const clear = new THREE.ShaderMaterial({
  ...marked, colorWrite: false, depthFunc: THREE.AlwaysDepth, side: THREE.DoubleSide, stencilFunc: THREE.EqualStencilFunc,
  vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'void main() { gl_FragColor = vec4(0.0); gl_FragDepth = 1.0; }',
});
const bare = new THREE.MeshStandardMaterial({ ...marked, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, stencilFunc: THREE.EqualStencilFunc });
const glass = new THREE.MeshStandardMaterial({ color: '#d9b98a', roughness: 0.3, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });

/** 部品の名前で切り分けた形。頂点は元の形と共有し、面だけを選ぶ。keep(名前) */
export function slice(geometry, keep) {
  const { names, owner } = geometry.userData.parts;
  const wanted = names.map((name) => keep(name));
  const from = geometry.index.array;
  const list = [];
  const g = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) g.setAttribute(name, attribute);
  for (const { start, count, materialIndex } of geometry.groups) {
    const at = list.length;
    for (let i = start; i < start + count; i += 3) if (wanted[owner[from[i]]]) list.push(from[i], from[i + 1], from[i + 2]);
    if (list.length > at) g.addGroup(at, list.length - at, materialIndex);
  }
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(list), 1));
  g.userData.finishes = geometry.userData.finishes;
  return g;
}

/** 切り分けた形が占める範囲（使っている頂点だけ） */
export function boundsOf(geometry) {
  const { position } = geometry.attributes;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const i of geometry.index.array) box.expandByPoint(v.fromBufferAttribute(position, i));
  return box;
}

const own = (geometry, material, order) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = order;
  mesh.userData.own = true; // instrument_real.js の dress で材質を付け替えない
  mesh.raycast = () => {};
  return mesh;
};

/**
 * 組み立ての途中の姿にする。show = 出す部品の名前の集まり、cavity = 見せる穴の名前（pocket・route・rear・hollow）。
 * 前の姿は片付ける。元の形（obj.children[0]）は見えなくするだけで、当たり判定と位置に使う
 */
export function stage(obj, { show, cavity }) {
  const source = obj.children[0];
  unstage(obj);
  source.material.forEach?.(() => {});
  source.visible = false;
  const group = new THREE.Group();
  group.name = 'making';
  group.scale.copy(source.scale);
  group.position.copy(source.position);
  const wanted = new Set(show);
  const add = (keep, order) => {
    const mesh = new THREE.Mesh(slice(source.geometry, keep), source.material);
    mesh.renderOrder = order;
    group.add(mesh);
  };
  add((name) => name === 'body' && wanted.has(name), ORDER.body);
  add((name) => name !== 'body' && wanted.has(name), ORDER.parts);
  for (const name of cavity) {
    const set = source.userData.inside?.[name];
    if (!set) continue;
    group.add(own(set.mask, mark, ORDER.mark), own(set.mask, clear, ORDER.clear), own(set.walls, bare, ORDER.inside));
    if (set.frame) group.add(own(set.frame, bare, ORDER.inside));
    if (name === 'hollow') group.add(own(set.mask, glass, ORDER.glass));
  }
  obj.add(group);
  return group;
}

/** 途中の姿をやめて、元の1つの形に戻す */
export function unstage(obj) {
  const source = obj.children[0];
  source.visible = true;
  for (const old of obj.children.filter((o) => o.name === 'making')) {
    obj.remove(old);
    for (const mesh of old.children) if (!mesh.userData.own) { mesh.geometry.index = null; mesh.geometry.dispose(); }
  }
}
