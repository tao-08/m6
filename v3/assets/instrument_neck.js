/* =====================================================================
 *  assets/instrument_neck.js — 演奏の画面で押す指板の画像。選んだ楽器の3Dを、正面から撮って作る
 * =====================================================================
 *  横はナットの手前から、楽器の最後のフレットまで。フレットの間隔は実物の比率のままで、マスの幅も同じ比率にする（fretShares）。
 *  縦は、細いナット側も広い胴側も、どこでも弦がマスの真ん中を通るように、縦の細い帯ごとに伸ばして並べ直す。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

const OPEN = 0.03;       // 開放弦のマスの幅。弦の長さに対する割合（実物の約2cm）
const HIGH = 96;         // 1本の弦の段の、画像の高さ（px）
const LONG = 1760;       // 12フレットまでの画像の幅（px）。先のフレットの分は比率で足す
const FAR = 14, TILT = 2; // 遠くから細い画角で撮り、遠近をほぼ無くす（m・度）
const reach = (n) => 1 - 2 ** (-n / 12);
/** 指板を画面の大きさに合わせると縦に伸びる倍率。丸いインレイを丸く見せるのに使う。shape = 画面での 1段の高さ ÷ 指板の幅。数は、弦の長さ ÷ 弦の間隔から */
export const slimOf = (kind, shape) => (kind === 'ba' ? 38 : 46) * shape;
/** 開放弦と 1〜frets フレットのマスの幅（弦の長さに対する割合） */
export const fretShares = (frets) => [OPEN, ...Array.from({ length: frets }, (_, i) => reach(i + 1) - reach(i))];

export function shootNeck({ renderer, scene, mesh, lefty, frets }) {
  const strings = mesh.userData.strings;
  if (!strings?.length) return null;
  mesh.updateWorldMatrix(true, false);
  const at = (p) => new THREE.Vector3(...p).applyMatrix4(mesh.matrixWorld);
  const lines = strings.map(({ low, nut }) => ({ low: at(low), nut: at(nut) })), count = lines.length;
  const nut = lines.reduce((sum, v) => sum + v.nut.y, 0) / count, scale = nut - lines.reduce((sum, v) => sum + v.low.y, 0) / count;
  const long = scale * (OPEN + reach(frets)), middle = nut + scale * OPEN - long / 2, wide = Math.max(...lines.flatMap(({ low, nut: n }) => [Math.abs(low.x), Math.abs(n.x)])) * 2.6;
  // 立っている楽器を左へ倒した向き（ナットが左、高い弦が上）で撮る
  const width = Math.round(LONG * (OPEN + reach(frets)) / (OPEN + reach(12))), height = Math.round(width * wide / long), camera = new THREE.PerspectiveCamera(TILT, width / height, FAR - 1, FAR + 1);
  const z = lines[0].nut.z, far = wide / 2 / Math.tan(THREE.MathUtils.degToRad(TILT / 2));
  camera.near = far - 0.5; camera.far = far + 0.5;
  camera.up.set(1, 0, 0);
  camera.position.set(0, middle, z + far);
  camera.lookAt(0, middle, z);
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.render(scene, camera);
  /** 弦の、画像の横の位置 x での縦の位置（px） */
  const row = ({ low, nut: n }, x) => { const y = nut + scale * OPEN - x / width * long, t = (n.y - y) / (n.y - low.y), across = n.x + (low.x - n.x) * t; return height / 2 - across / wide * height; };
  const image = document.createElement('canvas'), pen = image.getContext('2d'), STRIP = 4;
  image.width = width; image.height = HIGH * count;
  const [first, last] = [lines[0], lines[count - 1]];
  for (let x = 0; x < width; x += STRIP) {
    const a = row(first, x + STRIP / 2), b = row(last, x + STRIP / 2), top = Math.min(a, b), step = Math.abs(a - b) / (count - 1);
    if (lefty) pen.setTransform(1, 0, 0, -1, 0, image.height); // 左利きは高い弦が下に写るので、上下を返す
    pen.drawImage(renderer.domElement, x, top - step / 2, STRIP, step * count, x, 0, STRIP, image.height);
  }
  return image;
}
