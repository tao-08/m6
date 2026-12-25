// ステージの配置と、そこから作る当たり判定用の格子。見た目は stage.js が受け持つ。

export const HALF_X = 16;
export const HALF_Z = 24;
export const CELL = 0.25;
export const NX = HALF_X * 2 / CELL;
export const NZ = HALF_Z * 2 / CELL;

export const PIT = -9; // 穴のマスの高さ
export const LAYER = NX * NZ;  // 2階の層の始まり。2階のある会場だけ、床の層の後ろにもう1枚持つ
export const LOFT_LOW = 2.9;   // 2階の床の裏側。この下は歩いて通れる
// 乗れない物。ドラムとミキサーは低いが、跳んでも届かず上も塗れない
const LOW_SOLID = ['drums', 'mixer'];
export const isWall = (b) => LOW_SOLID.includes(b.kind) || (b.h >= 2.5 && b.kind !== 'loft' && b.kind !== 'ramp');

// 種類ごとの高さ。1.1 は飛び乗れて上面を塗れる台、2.2 は坂か 1.1 の台から登る高台、2.5 以上は壁
const HEIGHTS = { deck: 2.2, ramp: 2.2, steps: 2.2, riser: 1.1, case: 1.1, sub: 1.1, combo: 1.1, stack: 3, bass: 2.6, tower: 4.2, planter: 1.1, booth: 2.6, board: 2.6, shrub: 2.6, relief: 2.6, half: 2.6, drums: 1.4, monitor: 0.45, loft: 3.2, stairs: 3.2, pillar: LOFT_LOW, wall: 4, glass: 4, mixer: 1.4 };

// 坂(ramp)、2階への階段(stairs)、高台への大階段(steps)は正面の向きへ登る。loft は下をくぐれる2階の床。pit は落ちると倒れる穴。
// [種類, x0, x1, z0, z1, 正面の向き(x, z), 置く台の高さ]。半分だけ書いて点対称に写し、両チームを公平にする。種類が 'a|b' なら写した側は b
const LAYOUTS = {
  fes: {
    name: '野外フェス',
    // 中央の高台を奪い合う。坂が正面、右の段からは2回跳んで登る。手前と脇の水路に落ちると倒れる
    // 上はライブステージ。機材の列が盾になり、ドラムの両わきを通り抜けられる
    center: [
      ['deck', -6, 6, -4, 4, 0, -1],
      ['drums', -1.5, 1.5, -1.1, 1.1, 0, -1, 2.2],
      ['half', -4.5, -3, -0.6, 0.6, 0, -1, 2.2],
      ['bass', 3, 4.5, -0.6, 0.6, 0, -1, 2.2],
      ['tower', -6, -4.6, -0.6, 0.6, 0, -1, 2.2],
      ['tower', 4.6, 6, -0.6, 0.6, 0, -1, 2.2],
    ],
    half: [
      ['ramp', -6, -2, -10, -4, 0, 1],
      ['riser', 6, 10, -4, 0, 0, -1],
      ['monitor', -1.5, -0.5, -3.7, -3.1, 0, 1, 2.2],
      ['monitor', 0.5, 1.5, -3.7, -3.1, 0, 1, 2.2],
      ['pit', 0, 5.5, -6.5, -4],
      ['pit', 10.25, 12.75, 1.75, 6.25],
      ['deck', 10, 16, -16, -11, 0, 1],
      ['ramp', 4, 10, -15, -12, 1, 0],
      ['tower', 13, 15, -6, -4, -1, 0],
      ['stack', -1, 3, -12, -11, 0, -1],
      ['tower', -16, -14, -17, -14, 1, 0],
      ['case', -12, -8, -13, -10, 0, -1],
    ],
  },
  house: {
    name: 'ライブハウス',
    // 照明用のトラスの上に登れる。両側の足場を中央の渡り廊下がつなぎ、4か所の階段で登って縁から飛び降りられる
    center: [['loft', -11, 11, -1.5, 1.5, 0, -1]],
    half: [
      ['loft', 11, 16, -9, 9, -1, 0],
      ['stairs', 12.5, 16, -15, -9, 0, 1],
      ['stairs', -16, -12.5, -15, -9, 0, 1],
      ['pillar', 11, 11.6, -8.8, -8.2, 0, -1],
      ['pillar', 11, 11.6, 8.2, 8.8, 0, -1],
      ['pillar', -4.3, -3.7, -0.3, 0.3, 0, -1],
      ['stack', -2, 2, -13.5, -12.5, 0, -1],
      ['stack', -8.5, -5.5, -6, -5, 0, -1],
      ['riser', 3, 7, -6.5, -3.5, 0, -1],
      ['bass', 7.5, 9.5, -11, -9.5, 0, -1],
      ['combo', -9, -5, -11.5, -10, 0, -1],
      ['case', 5, 8, -17, -15, 0, -1],
      ['sub', 13, 16, -2, 0, -1, 0],
    ],
  },
  studio: {
    name: 'スタジオ',
    // 中央の録音ブースを、小部屋と曲がり角の多い通路が囲む。外側の通路だけ見通しがよい。どの部屋も出入口は2つ以上
    center: [['drums', -1.5, 1.5, -1.1, 1.1, 0, -1]],
    half: [
      // 録音ブース。glass は見えるが弾の通らない窓
      ['wall', -5, -2.5, -5, -4.5, 0, -1], ['glass', -2.5, 0.5, -5, -4.5, 0, -1], ['wall', 0.5, 1, -5, -4.5, 0, -1], ['wall', 4, 5, -5, -4.5, 0, -1],
      ['wall', 4.5, 5, -4.5, -4, 1, 0], ['wall', 4.5, 5, -1, 0, 1, 0], ['glass', 4.5, 5, 0, 3, 1, 0], ['wall', 4.5, 5, 3, 4.5, 1, 0],
      ['half|bass', 3, 4.5, 3.3, 4.5, 0, -1],
      // 練習室
      ['wall', -12.5, -8.5, -16.5, -16, 0, -1], ['wall', -5.5, -5, -16.5, -16, 0, -1],
      ['wall', -9, -8, -9.5, -9, 0, -1], ['glass', -8, -5.5, -9.5, -9, 0, -1], ['wall', -5.5, -5, -9.5, -9, 0, -1],
      ['wall', -12.5, -12, -16, -9, 1, 0], ['wall', -5.5, -5, -16, -14.5, 1, 0], ['glass', -5.5, -5, -14.5, -11, 1, 0], ['wall', -5.5, -5, -11, -9.5, 1, 0],
      ['half', -12, -10.8, -14.5, -13, 1, 0], ['bass', -12, -10.8, -16, -14.5, 1, 0], ['combo', -7.5, -5.5, -10.7, -9.5, 0, -1],
      // 調整室
      ['wall', 4.5, 12.5, -15, -14.5, 0, -1], ['wall', 4.5, 6, -8.5, -8, 0, -1], ['glass', 6, 10.5, -8.5, -8, 0, -1], ['wall', 10.5, 12.5, -8.5, -8, 0, -1],
      ['wall', 4.5, 5, -11, -8.5, 1, 0], ['wall', 12, 12.5, -14.5, -11.5, 1, 0],
      ['mixer', 6.5, 10, -9.7, -8.5, 0, -1], ['sub', 8, 10, -14.5, -13.3, 0, 1],
      // 通路の曲がり角
      ['wall', 7.5, 8, -4.5, -3, 1, 0], ['wall', 10, 10.5, -0.5, 1, 1, 0],
      ['wall', -12.5, -10, -5.5, -5, 0, -1],
      ['combo', 13.5, 15.5, 6, 7.2, 0, -1],
    ],
  },
  // -z が西の食堂前、+z が東の図書館前。+x が北
  campus: {
    name: 'キャンパス',
    // 見通しのよい広場。大階段で上がるテラスから長く狙える。盾は低い物を中心に、背の高い物は端へ寄せる
    center: [['planter', -4, 4, -1, 1, 0, -1]],
    half: [
      ['deck', 8, 16, -15, -10, 0, -1],
      ['steps', 8, 16, -21, -15, 0, 1],
      ['steps', 8, 16, -10, -4, 0, -1],
      ['booth', -15, -7, -17, -15, 0, -1],
      ['planter', -10, -6, -9, -7, 0, -1],
      ['planter', 0, 4, -10, -8, 0, -1],
      ['shrub|relief', -16, -12, -5, -1, 0, -1],
      ['board', -15, -11, -12, -11, 0, -1],
    ],
  },
};

// 上面の高さ。坂は場所で変わる
export const topAt = (b, x, z) => (b.kind === 'ramp' ? b.ax * x + b.az * z + b.c : b.h);

export function build(id, { name, center, half }) {
  const all = [
    ...center,
    ...half.flatMap((b) => [[b[0].split('|')[0], ...b.slice(1)], [b[0].split('|').at(-1), -b[2], -b[1], -b[4], -b[3], -b[5], -b[6], b[7]]]),
  ].map(([type, x0, x1, z0, z1, fx, fz, y = 0]) => {
    // 階段の当たり判定は坂と同じ
    const kind = type === 'stairs' || type === 'steps' ? 'ramp' : type;
    const b = { kind, stairs: type === 'stairs', steps: type === 'steps', x0, x1, z0, z1, y, h: y + HEIGHTS[type], low: kind === 'loft' ? LOFT_LOW : 0, fx, fz };
    if (kind === 'ramp') {
      b.ax = fx * b.h / (x1 - x0); b.az = fz * b.h / (z1 - z0);
      b.c = -Math.min(b.ax * x0, b.ax * x1) - Math.min(b.az * z0, b.az * z1);
    }
    return b;
  });
  const boxes = all.filter((b) => b.kind !== 'pit'), pits = all.filter((b) => b.kind === 'pit');
  // 床の層は2階を除いて一番高い面、2階の層は2階の床だけを表す
  const loft = boxes.some((b) => b.kind === 'loft'), size = loft ? LAYER * 2 : LAYER;
  const cellH = new Float32Array(size);
  const paintable = new Uint8Array(size).fill(1, 0, LAYER);
  const slope = new Uint8Array(size); // 坂のマス
  if (loft) cellH.fill(99, LAYER); // 2階の床がない所
  for (let i = 0; i < LAYER; i++) {
    const x = (i % NX + 0.5) * CELL - HALF_X;
    const z = (Math.floor(i / NX) + 0.5) * CELL - HALF_Z;
    if (pits.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)) { cellH[i] = PIT; paintable[i] = 0; }
    for (const b of boxes) {
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      if (b.kind === 'loft') { cellH[LAYER + i] = b.h; paintable[LAYER + i] = 1; continue; }
      const h = topAt(b, x, z);
      if (h > cellH[i]) { cellH[i] = h; slope[i] = b.kind === 'ramp' ? 1 : 0; }
      // shortcut: 塗れるのは床と台の上面だけ。側面を塗りたくなったら面ごとの格子が必要
      if (isWall(b)) paintable[i] = 0;
    }
  }
  // 薄い壁のある会場では、塗りが壁の向こうへ漏れないか調べる
  return { id, name, boxes, pits, loft, rooms: boxes.filter((b) => b.kind === 'wall' || b.kind === 'glass'), cellH, slope, paintable, paintableCount: paintable.reduce((a, v) => a + v, 0) };
}

export const STAGES = Object.fromEntries(Object.entries(LAYOUTS).map(([id, l]) => [id, build(id, l)]));
export const STAGE_IDS = Object.keys(STAGES);
