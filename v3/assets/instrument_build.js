/* 楽器1本の 3D モデルを組み立てる。楽器シミュレーターとギャラリーで使う */
import * as THREE from './toon/vendor/three.module.js';
import * as Items from './face_items.js';

export function buildInstrument(kind, p, detail = 2) {
  const group = new THREE.Group();
  if (kind === 'kb') {
    const kb = Items.createKeyboard(p);
    const { width } = kb.userData;
    kb.position.set(0, 0.58, 0);
    group.add(kb);
    if (!kb.userData.keytar) {
      const stand = Items.createStand(p.kbStand, width, 0.55);
      group.add(stand);
    }
    group.rotation.set(0.2, Math.PI, 0); // 弾く人の側を正面にする
  } else {
    const mesh = (kind === 'ba' ? Items.createBass : Items.createGuitar)(p[`${kind}Off`] && p.real ? { ...p, making: true } : p, detail); // 部品を外す形は、部品ごとに分けて作る（takeOff）
    if (p.lefty) mesh.scale.x = -1; // 左利きは右利きの鏡像。弦の並びも胴もつまみも入れ替わる
    group.add(mesh);
  }
  // 中心を原点にそろえる
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const center = box.getCenter(new THREE.Vector3());
  group.position.sub(center);
  const size = box.getSize(new THREE.Vector3());
  group.userData.size = size;
  group.userData.fit = Math.max(size.x, size.y, size.z, 0.5);
  return group;
}
