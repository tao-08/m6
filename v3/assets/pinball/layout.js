/* =====================================================================
 *  assets/pinball/layout.js — ミッドナイトパークの盤面（座標だけ）
 * =====================================================================
 *  座標は 500 × 960。x は右、y は手前（下）が正、z は盤面からの高さ。球の半径は 11。
 *  物理（game.js）と 3D の見た目（view.js）が同じ値を使うので、位置を直すのはここだけでよい。
 *
 *  フリッパーから見た狙い（左から）:
 *    左の周回 → 射的 → コースター（左の坂）→ チケット売り場 → 賞品台（右の坂）→ お化け屋敷 → 右の周回
 * ===================================================================== */
export const W = 500;
export const H = 960;
export const BALL_R = 11;
export const MID = 234; // フリッパーの中央。左右の部品はここで対称にする
const mir = (x) => MID * 2 - x;

/* ---------- 壁 ---------- */
export const walls = [];
const line = (pts, opt = {}) => {
  for (let i = 0; i + 1 < pts.length; i++) {
    walls.push({ x1: pts[i][0], y1: pts[i][1], x2: pts[i + 1][0], y2: pts[i + 1][1], r: 3, e: 0.4, kind: 'wall', ...opt });
  }
};
export const ARC = { x: 251, y: 210, rx: 239, ry: 198 };
const arc = [];
for (let i = 0; i <= 40; i++) {
  const a = Math.PI + (Math.PI * i) / 40;
  arc.push([ARC.x + ARC.rx * Math.cos(a), ARC.y + ARC.ry * Math.sin(a)]);
}
line([[12, 990], [12, 210]], { kind: 'outer' });
line(arc, { kind: 'outer', e: 0.3 });
line([[490, 210], [490, 902], [456, 902]], { kind: 'outer' });
line([[456, 990], [456, 300]]);
// 打ち出しレーンの出口。上から来た球だけ止める
line([[456, 300], [490, 268]], { kind: 'gate', oneway: true, e: 0.2 });

// 左右の外レーンと内レーンの仕切り、スリング
export const SLINGS = [];
for (const side of [0, 1]) {
  const X = side ? mir : (x) => x;
  line([[X(48), 692], [X(48), 795], [X(138), 841]], { kind: 'guide' });
  line([[X(126), 793], [X(84), 765], [X(84), 700]], { kind: 'rubber' });
  line([[X(84), 700], [X(126), 793]], { kind: 'sling', sling: side });
  SLINGS.push([[X(84), 700], [X(126), 793], [X(84), 765]]);
}

// 上の 3 レーンの仕切り
export const LANE_POSTS = [187, 229, 271, 313];
for (const x of LANE_POSTS) line([[x, 64], [x, 100]], { kind: 'post', r: 4, e: 0.5 });

// 周回レーンの内側と、建物の並ぶ台（屋根は中央へ傾けて、上から来た球を中央へ流す）
line([[58, 400], [58, 192]], { r: 4 });
line([[58, 262], [150, 318], [150, 408], [159, 428]]);
line([[106, 402], [106, 350]]);
line([[405, 400], [405, 192]], { r: 4 });
line([[405, 262], [318, 318], [318, 408], [309, 428]]);
line([[362, 402], [362, 318]]);
line([[362, 318], [405, 318]]);
// 坂の口の奥（遅い球が裏へ抜けないためのふた）
line([[106, 330], [150, 330]]);
line([[318, 330], [362, 330]]);
export const DECKS = [
  [[58, 262], [150, 318], [150, 345], [58, 345]],
  [[405, 262], [318, 318], [318, 330], [405, 330]],
];

/* ---------- 的・バンパー・穴 ---------- */
// SHOW の 4 枚（左の壁）。上下は斜めの壁でふさぐ
export const DROPS = [0, 1, 2, 3].map((i) => ({ x1: 36, y1: 462 + i * 35, x2: 36, y2: 491 + i * 35, r: 4, e: 0.35 }));
line([[12, 440], [36, 458]]);
line([[36, 600], [12, 622]]);
line([[28, 458], [28, 603]]); // 的が倒れているときの奥の壁
// 電力の 3 枚（右の壁）
export const CELLS = [0, 1, 2].map((i) => ({ x1: 436, y1: 474 + i * 40, x2: 436, y2: 504 + i * 40, r: 4, e: 0.6 }));
line([[456, 448], [436, 468]]);
line([[436, 590], [456, 612]]);
// 射的（左の細い道の奥）
export const GALLERY = { x1: 64, y1: 352, x2: 101, y2: 352, r: 4, e: 0.7 };

export const BUMPERS = [
  { x: 125, y: 205, r: 25 }, { x: 188, y: 151, r: 25 }, { x: 250, y: 243, r: 25 }, { x: 314, y: 151, r: 25 }, { x: 350, y: 226, r: 25 },
  { x: 182, y: 487, r: 13, kick: 340 }, { x: mir(182), y: 487, r: 13, kick: 340 }, // 売り場の手前の小さいテント
];
// LUCK の 4 枚（売り場のまわり）と、提灯の 4 枚（赤いコースターの上・上のレーンの右わき・下の左右の壁）。z がある的は宙にあり、球は当たらない
const T = (x1, y1, x2, y2) => ({ x1, y1, x2, y2, r: 4, e: 0.6 });
export const TARGETS = [
  T(152, 431, 172, 438), T(158, 372, 186, 384), T(mir(186), 384, mir(158), 372), T(mir(172), 438, mir(152), 431),
  { ...T(80, 168, 104, 168), z: 92 }, T(320, 68, 320, 97), T(18, 634, 18, 662), T(450, 624, 450, 652),
];

export const LANES = [{ x: 208, y: 84 }, { x: 250, y: 84 }, { x: 292, y: 84 }];
export const BOOTH = { x: MID, y: 352, r: 17 };
export const HAUNT = { x: 383, y: 344, r: 17 };
// ミラーハウス。片方に入ると、もう片方から出る
export const MIRRORS = { mirrorLow: { x: 152, y: 684, r: 16 }, mirrorTop: { x: 128, y: 118, r: 16 } };
// 右の坂の先の賞品台（盤面の一番奥の上）。右の坂の球だけが行け、上の 3 レーンの手前に降りる
export const STAND = { x: 250, y: 26, z: 64, exit: { x: 240, y: 44, z: 24 } };
export const GHOST = { x: MID, y: 452, r: 20, swing: 78 };
export const SPINNERS = [{ x1: 14, x2: 56, y: 300 }, { x1: 407, x2: 454, y: 300 }];
// 転がると反応する床のスイッチ（レーンの中）
export const ROLLS = [
  { key: 'outL', x: 30, y: 770 }, { key: 'inL', x: 66, y: 745 }, { key: 'inR', x: mir(66), y: 745 }, { key: 'outR', x: mir(30), y: 770 },
];
// 床の星。転がると点き、5 つそろうと願いがかなう
export const STARS = [{ x: 96, y: 648 }, { x: 122, y: 566 }, { x: MID, y: 432 }, { x: mir(122), y: 566 }, { x: mir(96), y: 648 }];
export const ORBITS = [{ key: 'orbitL', x1: 12, x2: 58, y: 232 }, { key: 'orbitR', x1: 405, x2: 456, y: 232 }];

// 左の周回の球だけを止めて上の 3 レーンへ落とすピン（打ち出し・右の周回は通す）
export const STOPPER = { x: 318, y: 40, r: 5 };

export const FLIPPERS = [
  { x: 143, y: 852, len: 74, rest: 0.5, up: -0.5 },
  { x: mir(143), y: 852, len: 74, rest: Math.PI - 0.5, up: Math.PI + 0.5 },
];
export const FLIP_R = 9;
export const PLUNGER = { x: 473, y: 887 };
export const KICKBACK = { x: 30, y: 905 };

/* ---------- 坂（レールの上は 1 本道として動かす） ---------- */
// enter = 入口の幅、apex = 最高点の番号（ここを越えれば下りきる）
// 左 = 左の内レーンへ戻る（次の道が 2 倍になる）、右 = 一番奥の賞品台へ
const loop = (x, y, z, r, dx) => Array.from({ length: 11 }, (_, i) => {
  const a = (i / 11) * Math.PI * 2;
  return [x + dx * (i / 11), y + Math.sin(a) * r, z + r - Math.cos(a) * r];
});
const RAILS = [
  {
    key: 'rampL', x1: 106, x2: 150, y: 392, apex: 4,
    pts: [[128, 400, 0], [128, 350, 14], [128, 300, 44], [118, 236, 74], [92, 168, 90], [54, 150, 92], [30, 190, 88], [26, 250, 80],
      ...loop(24, 300, 70, 26, 10), [34, 360, 66], [34, 460, 54], [36, 570, 40], [50, 660, 26], [66, 712, 14]],
  },
  {
    key: 'rampR', x1: 318, x2: 362, y: 392, apex: 4,
    pts: [[340, 400, 0], [340, 350, 14], [342, 300, 44], [354, 238, 72], [384, 170, 90], [396, 104, 98], [378, 54, 92], [334, 30, 82], [286, 26, 72], [250, 26, 64]],
  },
];

/** 点の並びを、なめらかな曲線の細かい折れ線にする（Catmull-Rom） */
function smooth(pts, n = 8) {
  const out = [];
  const at = (i) => pts[Math.min(pts.length - 1, Math.max(0, i))];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t
        + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
export const rails = RAILS.map((r) => {
  const pts = smooth(r.pts);
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(...pts[i].map((v, j) => v - pts[i - 1][j])));
  return { ...r, pts, s, length: s[s.length - 1], apexS: s[r.apex * 8] };
});
/** 坂の入口から s 進んだ点 [x, y, z] */
export function railAt(rail, s) {
  let i = 1;
  while (i < rail.s.length - 1 && rail.s[i] < s) i++;
  const t = Math.min(1, Math.max(0, (s - rail.s[i - 1]) / (rail.s[i] - rail.s[i - 1] || 1)));
  return rail.pts[i].map((v, j) => rail.pts[i - 1][j] + (v - rail.pts[i - 1][j]) * t);
}
