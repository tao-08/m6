// ステージの配置と、そこから作る当たり判定用の格子。見た目は stage.js が受け持つ。

export const HALF_X = 16;
export const HALF_Z = 24;
export const CELL = 0.25;
export const NX = HALF_X * 2 / CELL;
export const NZ = HALF_Z * 2 / CELL;

export const isWall = (b) => b.h >= 2.5;

// 種類ごとの高さ。1.1 は飛び乗れて上面を塗れる台、2.5 以上は壁
const HEIGHTS = { riser: 1.1, case: 1.1, sub: 1.1, combo: 1.1, stack: 3, bass: 2.6, tower: 4.2, planter: 1.1, booth: 2.6, board: 2.6, shrub: 2.6, relief: 2.6 };

// [種類, x0, x1, z0, z1, 正面の向き(x, z)]。半分だけ書いて点対称に写し、両チームを公平にする。種類が 'a|b' なら写した側は b
const LAYOUTS = {
  fes: {
    name: '野外フェス',
    center: [['riser', -5, 5, -3, 3, 0, -1]],
    half: [
      ['stack', -6, -2, -12, -11, 0, -1],
      ['tower', 8, 10, -6, -2, -1, 0],
      ['tower', -16, -14, -17, -14, 1, 0],
      ['case', -13, -9, -10, -6, 0, -1],
      ['sub', 8, 12, -15, -12, 0, -1],
      ['combo', 2, 6, -8.5, -7, 0, -1],
    ],
  },
  house: {
    name: 'ライブハウス',
    center: [],
    half: [
      ['stack', -3, 3, -1, 0, 0, -1],
      ['stack', -2, 2, -13, -12, 0, -1],
      ['tower', 12, 16, -10, -8, 0, -1],
      ['bass', -7, -5, -8.5, -7, 0, -1],
      ['riser', -16, -11, -4, 0, 0, -1],
      ['combo', 3, 7, -7, -5.5, 0, -1],
      ['case', 6, 9, -15, -13, 0, -1],
      ['case', -12, -9, -16, -13, 0, -1],
    ],
  },
  studio: {
    name: 'スタジオ',
    center: [['riser', -3, 3, -4, 4, 0, -1]],
    half: [
      ['stack', -12, -11, -6, -2, 1, 0],
      ['tower', 11, 13, -15, -12, -1, 0],
      ['bass', 1, 3, -13.5, -12, 0, -1],
      ['combo', -9, -5, -9, -7.5, 0, -1],
      ['combo', 5, 9, -9, -7.5, 0, -1],
      ['sub', 12, 16, -4, -2, 0, -1],
      ['case', -6, -3, -16, -14, 0, -1],
    ],
  },
  // -z が西の食堂前、+z が東の図書館前。+x が北
  campus: {
    name: 'キャンパス',
    center: [['planter', -5, 5, -2, 2, 0, -1]],
    half: [
      ['shrub|relief', 2, 6, -12, -8, 0, -1],
      ['board', -7, -3, -9, -8, 0, -1],
      ['booth', -14, -6, -15, -13, 0, -1],
      ['booth', 9, 13, -8, -6, 0, -1],
      ['booth', -16, -14, -6, -2, 1, 0],
      ['planter', 10, 14, -16, -13, 0, -1],
      ['planter', -4, 0, -16, -14.5, 0, -1],
    ],
  },
};

function build(id, { name, center, half }) {
  const boxes = [
    ...center,
    ...half.flatMap((b) => [[b[0].split('|')[0], ...b.slice(1)], [b[0].split('|').at(-1), -b[2], -b[1], -b[4], -b[3], -b[5], -b[6]]]),
  ].map(([kind, x0, x1, z0, z1, fx, fz]) => ({ kind, x0, x1, z0, z1, h: HEIGHTS[kind], fx, fz }));
  // 各マスは一番高い面を表す
  const cellH = new Float32Array(NX * NZ);
  const paintable = new Uint8Array(NX * NZ).fill(1);
  for (let i = 0; i < cellH.length; i++) {
    const x = (i % NX + 0.5) * CELL - HALF_X;
    const z = (Math.floor(i / NX) + 0.5) * CELL - HALF_Z;
    for (const b of boxes) {
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      cellH[i] = Math.max(cellH[i], b.h);
      // shortcut: 塗れるのは床と台の上面だけ。側面を塗りたくなったら面ごとの格子が必要
      if (isWall(b)) paintable[i] = 0;
    }
  }
  return { id, name, boxes, cellH, paintable, paintableCount: paintable.reduce((a, v) => a + v, 0) };
}

export const STAGES = Object.fromEntries(Object.entries(LAYOUTS).map(([id, l]) => [id, build(id, l)]));
export const STAGE_IDS = Object.keys(STAGES);
