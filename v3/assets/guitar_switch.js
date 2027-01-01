/* 楽器の3D: スイッチ。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { V, box, darker, PI, sameColor } from './face_shapes.js';
import { flatMesh, roundPlate } from './guitar_geometry.js';
import { METALS } from './guitar_paint.js';
import { MM } from './guitar_rules.js';

/**
 * 切り替え（スイッチ）の部品。大きさはすべて mm。形は実物の写真から起こした。
 * at = 置く面の点、axis = 向き。返す道具は at から axis の向きに up だけ離して置く
 */
function switchTools(b, at, metal, detail, sides = detail > 2 ? 28 : detail > 1 ? 14 : 7, unit = MM) {
  const turnTo = (axis) => new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), axis);
  const UP = V(0, 0, 1);
  const place = (geo, axis, up, hex, finish) => b.add(geo.scale(unit, unit, unit).applyQuaternion(turnTo(axis)).translate(at[0] + axis.x * up * unit, at[1] + axis.y * up * unit, at[2] + axis.z * up * unit), hex, { finish });
  return {
    dark: darker(metal, 0.5),
    /** [半径, 高さ] を結んだ線を回した形。線の中は滑らか、線と線のあいだは角になる */
    turned(lines, { axis = UP, up = 0, hex = metal, finish = 'metal' } = {}) {
      for (const line of lines) place(new THREE.LatheGeometry(line.map(([r, z]) => new THREE.Vector2(r, z)), sides).rotateX(PI / 2), axis, up, hex, finish);
    },
    /** 縦の刻みが並ぶ側面 */
    ridged(r, from, to, count, { axis = UP, up = 0, hex = metal, finish = 'metal' } = {}) {
      if (detail < 3) { this.turned([[[r, from], [r, to]]], { axis, up, hex, finish }); return; }
      const ring = Array.from({ length: count * 2 }, (_, i) => { const a = i / count * PI; const d = i % 2 ? r * 0.93 : r; return [Math.cos(a) * d, Math.sin(a) * d]; });
      place(flatMesh(ring.flatMap(([x, y], i) => { const [nx, ny] = ring[(i + 1) % ring.length]; return [x, y, from, nx, ny, from, nx, ny, to, x, y, from, nx, ny, to, x, y, to]; })), axis, up, hex, finish);
    },
    /** 六角のナット。corner = 角までの半径。上の角は丸く落とす */
    hex(corner, high, rim) {
      const steps = detail > 2 ? 6 : detail > 1 ? 2 : 1;
      const edge = Array.from({ length: 6 * steps }, (_, i) => {
        const a = i / steps * PI / 3;
        const r = corner * Math.cos(PI / 6) / Math.cos((a % (PI / 3)) - PI / 6);
        return [Math.cos(a), Math.sin(a), r, high - (r - rim) * 0.4];
      });
      const list = edge.flatMap(([x, y, r, z], i) => {
        const [nx, ny, nr, nz] = edge[(i + 1) % edge.length];
        const [p0, p1, q0, q1] = [[x * r, y * r, z], [nx * nr, ny * nr, nz], [x * rim, y * rim, high], [nx * rim, ny * rim, high]];
        const [f0, f1] = [[x * r, y * r, -1.5], [nx * nr, ny * nr, -1.5]];
        return [...f0, ...f1, ...p1, ...f0, ...p1, ...p0, ...p0, ...p1, ...q1, ...p0, ...q1, ...q0];
      });
      place(flatMesh(list), UP, 0, metal, 'metal');
    },
    /** ナットの内側のくぼみ。底に、棒の根元の玉が見える */
    bowl(rim, mouth, high, ball, hex = metal) {
      this.turned([[[rim, high], [mouth, high]], [[mouth, high], [mouth - 0.6, high - 0.7]]], { hex });
      this.turned([[[mouth - 0.6, high - 0.7], [mouth - 1.1, 0.5]], [[mouth - 1.1, 0.5], [0, 0.5]]], { hex: sameColor(hex, metal) ? this.dark : hex }); // 陰になる壁と底
      const n = detail > 2 ? 6 : 3;
      this.turned([Array.from({ length: n + 1 }, (_, i) => [Math.cos(i / n * PI / 2) * ball, 0.5 + Math.sin(i / n * PI / 2) * ball])]);
    },
    /** 樹脂の先っぽ。r0 = 根元、r1 = 先の半径。先は半球 */
    bat(axis, up, [r0, r1, long], hex, finish = 'plastic') {
      const n = detail > 2 ? 7 : 3;
      const dome = Array.from({ length: n + 1 }, (_, i) => { const a = i / n * PI / 2; return [Math.cos(a) * r1, long - r1 + Math.sin(a) * r1]; });
      this.turned([[[0, 0], [r0 * 0.8, 0]], [[r0 * 0.8, 0], [r0, r0 * 0.2], ...dome]], { axis, up, hex, finish });
    },
  };
}
const BLACK_NUT = '#141416';
/** 棒を倒す切り替え。nut = 'round'（刻みのある丸いナット。レスポール・グレッチ）か 'hex'（六角。ジャズマスター）か 'smooth'（黒く滑らかな丸。PRS）、tip = 'metal' は刻みのある金属の先、plate = 下に敷く丸い板の半径。返すのは { from, axis } = 倒れる部分の始まりの頂点と、倒れている向き */
export function toggleSwitch(b, at, { nut, tip, color, plate, plateColor, metal, detail, lean = [-1, 0.1], head = null }) { // head = 選んだ先（guitar_choice.js の tipOf）
  const base = plate ? 1.1 : 0;
  const t = switchTools(b, [at[0], at[1], at[2] + base * MM], metal, detail);
  if (plate) t.turned([[[plate, -2.6], [plate, -0.25]], [[plate, -0.25], [plate - 0.3, 0]], [[plate - 0.3, 0], [0, 0]]], { hex: plateColor, finish: 'plastic' });
  const high = nut === 'round' ? 3.8 : 3;
  if (nut === 'hex') {
    t.hex(8.3, high, 6.9);
    t.bowl(6.9, 5.8, high, 3);
  } else if (nut === 'smooth') {
    t.turned([[[8, -1.5], [8, high - 0.8], [7.7, high - 0.2], [7.1, high]]], { hex: BLACK_NUT });
    t.bowl(7.1, 5.8, high, 3, BLACK_NUT);
  } else {
    t.turned([[[8.2, -1.5], [8.2, 0.5]], [[8.2, 0.5], [7.6, 0.5]]]); // 下のつば
    t.ridged(7.9, 0.5, high - 0.7, 40);
    t.turned([[[7.9, high - 0.7], [7.3, high - 0.1], [6.9, high]]]);
    t.bowl(6.9, 5.4, high, 3);
  }
  // lean = 倒れる向きで、フロント（説明書の「上」）の側。多くは弦と直角で、低い弦の側がフロント（実物の写真、PRS の仕様表、リッケンバッカーとグレッチの説明書）
  const axis = V(lean[0] * 0.2, lean[1] * 0.2, 1).normalize();
  const moving = { from: b.size?.(), axis };
  if (head?.none || head?.rod) t.turned([[[1.5, 2.6], [1.7, 5.6], [1.7, 12.6], [1.3, 13.2]], [[1.3, 13.2], [0, 13.2]]], { axis }); // ねじの切ってある棒
  if (head?.none) return moving;
  const part = b.part?.('tip');
  if (tip === 'metal') { // グレッチ。細い首の先に、上だけ刻みのある筒
    t.turned([[[1.9, 1.5], [1.9, 6.4]], [[1.9, 6.4], [2.6, 6.7], [3.2, 7.4]], [[3.2, 7.4], [3.2, 11.8]], [[3.2, 11.8], [3.4, 11.8]], [[3.4, 15.4], [3, 15.9]], [[3, 15.9], [0, 15.9]]], { axis, ...head });
    t.ridged(3.4, 11.8, 15.4, 24, { axis, ...head });
    b.part?.(part);
    return moving;
  }
  t.bat(axis, 5.4, nut === 'round' ? [3, 3.9, 15.5] : [3.1, 4.1, 14], head?.hex || color, head?.finish);
  b.part?.(part);
  // 根元の玉から先っぽへ、上に向かって少し太くなる棒
  if (!head?.rod) t.turned([[[1.5, 2.6], [2.1, 5.6]]], { axis });
  return moving;
}
/** 先に何も付かない小さい切り替え（PRS・TRBX）。金属の棒の先を丸める。返すのは toggleSwitch と同じ */
export function miniSwitch(b, at, { size = 1, lean = [-0.7, 0.7], detail }) {
  const metal = METALS[0]; // 棒も台座も、選んだ金具の色によらず銀
  const t = switchTools(b, at, metal, Math.min(detail, 2), detail > 2 ? 20 : 6, size * MM);
  t.turned([[[3.8, -1.5], [3.8, 1.4], [3.4, 1.8]]]); // 丸い台座
  t.bowl(3.4, 2.7, 1.8, 1.3);
  const moving = { from: b.size?.(), axis: V(lean[0] * 0.25, lean[1] * 0.25, 1).normalize() };
  t.bat(moving.axis, 1, [0.9, 1.45, 8.6], metal, 'metal');
  return moving;
}
/** 溝を動くレバー。軸と先っぽは1本の直線に並ぶ。dir = 溝の向き、tilt = その向きへの倒れ、kind = 'hat'（テレキャスター）・'flat'（レブスター）・なし（ストラト） */
export function leverSwitch(b, at, { dir, tilt, color: own, kind, metal, detail, head = null }) { // head = 選んだ先（guitar_choice.js の tipOf）
  const color = head?.hex || own;
  const finish = head?.finish || 'plastic';
  const bare = head?.none || head?.rod;
  const t = switchTools(b, at, metal, detail, detail > 2 ? 18 : 8); // ストラトは面の数に余裕がない
  const axis = V(dir[0] * tilt, dir[1] * tilt, 1).normalize();
  if (kind === 'hat') { // 丸い軸に、段の付いた平らな頭の筒
    t.turned([[[1.6, -1], [1.6, bare ? 12 : 6.5]], ...(bare ? [[[1.6, 12], [0, 12]]] : [])], { axis });
    if (head?.none) return;
    const part = b.part?.('tip');
    t.turned([[[0, 6], [4, 6]], [[4, 6], [4, 8.3]], [[4, 8.3], [4.9, 8.3]], [[4.9, 8.3], [4.9, 15.6]], [[4.9, 15.6], [4.5, 16]], [[4.5, 16], [3.2, 16]], [[3.2, 16], [3.2, 16.7]], [[3.2, 16.7], [0, 16.7]]], { axis, hex: color, finish });
    b.part?.(part);
    return;
  }
  // 薄い板の軸。広い面は溝の向き
  const across = V(-dir[1], dir[0], 0);
  const blade = new THREE.BoxGeometry(1.3 * MM, 4 * MM, (bare ? 14 : 8.5) * MM).translate(0, 0, (bare ? 6 : 3.25) * MM);
  blade.applyMatrix4(new THREE.Matrix4().makeBasis(across, V().crossVectors(axis, across), axis));
  b.add(blade.translate(...at), metal, { finish: 'metal' });
  if (head?.none) return;
  const part = b.part?.('tip');
  if (kind === 'flat') { // 先へ向かって太くなる、頭の平らな筒
    t.turned([[[0, 6], [2.2, 6]], [[2.2, 6], [3.1, 16]], [[3.1, 16], [2.7, 16.5]], [[2.7, 16.5], [0, 16.5]]], { axis, hex: color, finish });
    b.part?.(part);
    return;
  }
  // 根元が太く丸く、先へ細くなる
  const dome = Array.from({ length: 5 }, (_, i) => { const a = i / 4 * PI / 2; return [Math.cos(a) * 2.7, 17.3 + Math.sin(a) * 2.7]; });
  t.turned([[[0, 6.3], [2, 6.6], [3.2, 7.5], [3.9, 8.9], [3.9, 9.6], ...dome]], { axis, hex: color, finish });
  b.part?.(part);
}
/** ピックガードの上で弦と同じ向きに滑らせる、黒い切り替え */
export function mustangSlide(b, [x, y, z]) {
  b.add(roundPlate(7 * MM, 21 * MM, 0.5 * MM, 0.0006, x, y, z), '#9a9da2', { finish: 'metal' }); // 角ばった穴。底は金属
  b.add(box(2.4 * MM, 19 * MM, 0.0002, V(x, y, z + 0.00065)), '#0e0e10');
  const moving = { from: b.size?.() };
  b.add(box(5.6 * MM, 8 * MM, 5.4 * MM, V(x, y - 3 * MM, z + 3.3 * MM)), '#1d1d21', { finish: 'matte' }); // 四角いつまみ
  for (let i = 0; i < 4; i++) b.add(box(5.6 * MM, 1.1 * MM, 0.9 * MM, V(x, y + (-6 + i * 2) * MM, z + 6.4 * MM)), '#2b2b30', { finish: 'matte' }); // 上の溝
  return moving;
}
