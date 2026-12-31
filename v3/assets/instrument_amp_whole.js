/* =====================================================================
 *  assets/instrument_amp_whole.js — アンプ全体の3D。外側（amp_panel.js）を透かして、中身とスピーカーを実物の位置に置く
 * =====================================================================
 *  中身は instrument_amp_3d.js の createInside が、同じ表（SPACE）から作る。ここは「どこへ、どの向きで入れるか」だけを持つ。
 *  長さは外側の mm。x = 客席から見て右、y = 上、z = 客席側。できあがりは createInside と同じ 1 = 約 29mm。
 *  つまみの位置を外側の3Dに合わせるので、中身の左右と奥行きはそこで決まる。つまみの無いシャーシ（SVT の出力段）の位置とスピーカーの高さは推定
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { createAmpPanel } from './amp_panel.js';

export const UNIT = 29.24; // 1 が何 mm か（instrument_amp_3d.js の MM の逆数）
const DIALS = { 'ゲイン': 'gain', 'ベース': 'bass', 'ミドル': 'mid', 'トレブル': 'treble', 'F.A.C.': 'fac', TUBE: 'gain', SOLID: 'solid', 'コンプ': 'comp' };
/*
 * 向き。シャーシの中から見た x・y・z が、それぞれ外側のどちらへ向くか
 *   up   真空管が上、開いた側が下（ヘッド）        down  真空管がぶら下がり、開いた側が上（Twin・JC）
 *   rise 板が立ち、つまみが天板、開いた側が後ろ（Bassman・AC30 の前段）  flat  真空管が上で、板の上の端が客席側（AC30 の出力段）
 */
const WAY = { up: [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], down: [[1, 0, 0], [0, -1, 0], [0, 0, -1]], rise: [[1, 0, 0], [0, 0, 1], [0, -1, 0]], flat: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] };
const pairs = (x, ys, z, r, tilt = 0) => ys.flatMap((y) => [-x, x].map((at) => ({ at: [at, y, z], r, tilt })));
/**
 * zones = シャーシごとの [向き, 範囲（写真の px）, 置き方]。置き方が無ければ、つまみを合わせる。{ fold: y } = 前のシャーシとその線で折れてつながる、{ at: [x, y, z], from: [px, py] } = その点をそこへ置く。
 * speakers = スピーカー [位置, 半径, 傾き]、plug = 箱の裏の差し込み口（ヘッドと箱が分かれているとき）、lie = 真空管が裏の壁から出る、thin = そのアンプだけの濃さ
 */
const STACK = { zones: [['up']], speakers: [...pairs(168, [252], 322, 148), ...pairs(168, [616], 282, 148, Math.atan(90 / 405))], plug: [0, 470, -18] };
const PLACE = {
  fender: { zones: [['down']], speakers: pairs(150, [245], 238, 148) },
  marshall: STACK, dsl: STACK,
  orange: { zones: [['up']], speakers: pairs(172, [252, 608], 296, 148), plug: [0, 470, -18] },
  vox: { zones: [['rise', [150, 410, 1792, 838]], ['flat', [150, 0, 1792, 410], { fold: 410 }]], speakers: pairs(158, [217], 232, 146) },
  jc: { zones: [['down']], speakers: pairs(172, [296], 214, 146) },
  svt: { zones: [['down', [-1080, 1290, 1230, 1920]], ['up', [-820, 40, 1915, 1240], { at: [0, 1218 + 66, 84], from: [547, 40] }]], speakers: pairs(148, [168, 452, 736, 1020], 372, 122), plug: [0, 640, -14] },
  hartke: { zones: [['down']], speakers: pairs(130, [179, 445], 335, 122), plug: [-150, 416, -14], thin: { panel: 0.2, black: 0.12 } },
  bassman: { zones: [['rise']], speakers: pairs(128, [156, 402], 236, 122), lie: true },
};
/** 全体の3Dがあるアンプか */
export const hasWhole = (kind) => Object.hasOwn(PLACE, kind);

// 外側の材質 → 残す濃さ。ここに無い物（縁・金具・ノブ）はそのまま
const THIN = { tolex: 0.2, cloth: 0.1, matte: 0.1, panel: 0.4, grey: 0.12, trim: 0.25, hole: 0, cone: 0, dome: 0, black: 0.35, brown: 0.35, paint: 0.14 };

/** createInside に渡す物。zone(x, z) = 中身のその場所の入れ物、point = 中の点 → 外の点 */
export function createWhole(kind, space) {
  const { zones, speakers, plug, lie = false, thin: more } = PLACE[kind], outside = createAmpPanel(kind), root = new THREE.Group(), k = 1000 / UNIT;
  outside.object.scale.setScalar(k); root.add(outside.object);
  outside.object.traverse((o) => {
    if (!o.isMesh) return;
    let own = o; while (own && !/^(knob|slider):/.test(own.name)) own = own.parent;
    const thin = own ? undefined : more?.[o.material.name] ?? THIN[o.material.name];
    if (thin === undefined) return;
    if (!thin) { o.visible = false; return; }
    // ノブと同じ材質を使うことがあるので、分けて薄くする
    o.material = Object.assign(o.material.clone(), { transparent: true, opacity: thin, depthWrite: false });
    if (o.material.name === 'tolex') o.material.color.lerp(new THREE.Color('#fff'), 0.12); // 黒い箱も形が分かるように
    o.renderOrder = 9;
  });
  const X = (px) => (px - space.mid[0]) / space.px, Z = (py) => (space.mid[1] - py) / space.px, face = Z(space.walls[3]);
  const made = zones.map(([way, area = space.walls && [space.walls[0], space.walls[2], space.walls[1], space.walls[3]], put]) => ({ way: new THREE.Matrix4().makeBasis(...WAY[way].map((v) => new THREE.Vector3(...v))), area, put, group: new THREE.Group() }));
  const put = (zone, inner, outer) => { const p = inner.clone().applyMatrix4(zone.way); zone.group.applyMatrix4(new THREE.Matrix4().makeTranslation(outer.clone().sub(p)).multiply(zone.way)); zone.group.updateMatrixWorld(true); root.add(zone.group); };
  for (const zone of made) {
    if (zone.put?.fold) { const hinge = new THREE.Vector3(0, 0, Z(zone.put.fold)); put(zone, hinge, hinge.clone().applyMatrix4(made[0].group.matrix)); continue; }
    if (zone.put) { put(zone, new THREE.Vector3(X(zone.put.from[0]), 0, Z(zone.put.from[1])), new THREE.Vector3(...zone.put.at).divideScalar(UNIT)); continue; }
    // つまみを、名前の同じ外側のノブに合わせる（何本かの平均）
    const inner = new THREE.Vector3(), outer = new THREE.Vector3(), used = space.pots.map((px, i) => [px, outside.knobs[DIALS[space.names[i]]]]).filter(([, knob]) => knob);
    for (const [px, knob] of used) { inner.add(new THREE.Vector3(X(px), space.potY, face)); outer.addScaledVector(knob.at, k); }
    put(zone, inner.divideScalar(used.length), outer.divideScalar(used.length));
  }
  /** その場所に一番近いシャーシ */
  const away = ({ area: [x0, y0, x1, y1] }, x, z) => Math.hypot(Math.max(0, X(x0) - x, x - X(x1)), Math.max(0, z - Z(y0), Z(y1) - z));
  const find = (x, z) => made.reduce((best, zone) => (away(zone, x, z) < away(best, x, z) - 0.01 ? zone : best));
  const size = outside.size.clone().multiplyScalar(k), top = made[0].group.position;
  return {
    root, lie, size, plug: plug && new THREE.Vector3(...plug).divideScalar(UNIT),
    zones: made.map(({ area, group }) => ({ area, group })),
    zone: (x, z) => find(x, z).group,
    point: (p) => p.applyMatrix4(find(p.x, p.z).group.matrix),
    speakers: speakers.map(({ at, r, tilt }) => ({ at: new THREE.Vector3(...at).divideScalar(UNIT), r: r / UNIT, tilt })),
    centre: new THREE.Vector3(0, size.y / 2, size.z / 2), head: new THREE.Vector3(0, top.y, size.z / 2),
    turn(knobs) { for (const [id, v] of Object.entries(knobs)) (outside.knobs[id] || outside.sliders[id])?.turn(v); },
    setMode: outside.setMode,
  };
}
