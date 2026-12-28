/* =====================================================================
 *  assets/reversi_analyze.js — 一人用リバーシの手の分析（Web Worker。reversi_review.js が呼ぶ）
 * =====================================================================
 *  受け取る: {b: 盤を 0/1/2 の 64 文字にしたもの, at: 黒が打った番号}
 *  返す:     {b, at, grade, best, depth, exact, reason}
 *    grade = best（最善）/ good / ok / bad / only（打てる場所が 1 つ）、best = おすすめの番号、depth = 読んだ手数、exact = 終局まで読んだか
 *    reason = {type: 'none' | 'corner' | 'gives' | 'moves' | 'shape' | 'end', mine, best}
 *  1手に1秒ほど計算するので、サーバーではなく端末で読む。ここの結果は表示だけに使い、盤と点数には関わらない。
 *  重みは lib/reversi.php の RV_WEIGHTS と同じにする（tests/solo_reversi.php が確かめる）
 * ===================================================================== */
'use strict';
const ANALYZE_MS = 1200; // 1手の分析に使う時間
const GOOD_LOSS = 15;    // 最善との評価の差がこれ以下なら好手
const OK_LOSS = 55;      // これ以下なら惜しい。超えたら悪手
const WEIGHTS = [
  100, -20, 10,  5,  5, 10, -20, 100,
  -20, -50, -2, -2, -2, -2, -50, -20,
   10,  -2,  1,  1,  1,  1,  -2,  10,
    5,  -2,  1,  0,  0,  1,  -2,   5,
    5,  -2,  1,  0,  0,  1,  -2,   5,
   10,  -2,  1,  1,  1,  1,  -2,  10,
  -20, -50, -2, -2, -2, -2, -50, -20,
  100, -20, 10,  5,  5, 10, -20, 100,
];
const CORNERS = [0, 7, 56, 63];
const ORDER = WEIGHTS.map((_, i) => i).sort((x, y) => WEIGHTS[y] - WEIGHTS[x]); // 角から調べると、省ける枝が増える
const RAYS = WEIGHTS.map((_, i) => [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]].map(([dr, dc]) => {
  const ray = [];
  for (let r = (i >> 3) + dr, c = (i % 8) + dc; r >= 0 && r < 8 && c >= 0 && c < 8; r += dr, c += dc) ray.push(r * 8 + c);
  return ray;
}).filter((ray) => ray.length > 1));

function flips(b, side, at) {
  const out = [];
  if (b[at]) return out;
  for (const ray of RAYS[at]) {
    let n = 0;
    while (n < ray.length && b[ray[n]] === 3 - side) n++;
    if (n && n < ray.length && b[ray[n]] === side) for (let k = 0; k < n; k++) out.push(ray[k]);
  }
  return out;
}
const legal = (b, side) => ORDER.filter((i) => !b[i] && flips(b, side, i).length);
function put(b, side, at) {
  const next = b.slice();
  for (const i of flips(b, side, at)) next[i] = side;
  next[at] = side;
  return next;
}
function evaluate(b, side) {
  let v = 0;
  for (let i = 0; i < 64; i++) if (b[i]) v += b[i] === side ? WEIGHTS[i] : -WEIGHTS[i];
  return v + 10 * (legal(b, side).length - legal(b, 3 - side).length);
}

/** αβ 探索。終局まで届いたら石の差 × 1000。時間を過ぎたら null を投げて抜ける */
function search(b, side, depth, alpha, beta, until, passed = false) {
  if (performance.now() > until) throw null;
  if (depth <= 0) return evaluate(b, side);
  const moves = legal(b, side);
  if (!moves.length) {
    if (passed) return b.reduce((n, s) => n + (s === side ? 1 : s ? -1 : 0), 0) * 1000;
    return -search(b, 3 - side, depth, -beta, -alpha, until, true);
  }
  for (const at of moves) {
    const v = -search(put(b, side, at), 3 - side, depth - 1, -beta, -alpha, until);
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

/** おすすめのほうが良い理由。角を取れた → 角を渡した → 相手の打てる場所が増えた、の順に見る */
function reasonOf(b, mine, best) {
  const after = (at) => legal(put(b, 1, at), 2);
  const [a, c] = [after(mine), after(best)];
  const corner = (moves) => moves.some((i) => CORNERS.includes(i));
  if (CORNERS.includes(best) && !CORNERS.includes(mine)) return { type: 'corner' };
  if (corner(a) && !corner(c)) return { type: 'gives' };
  if (a.length > c.length) return { type: 'moves', mine: a.length, best: c.length };
  return { type: 'shape' };
}

function analyze(b, at) {
  let list = legal(b, 1).map((m) => ({ at: m, v: 0 }));
  if (list.length < 2) return { grade: 'only', best: at, depth: 0, exact: false, reason: { type: 'none' } };
  const empties = b.filter((s) => !s).length;
  const until = performance.now() + ANALYZE_MS;
  let depth = 0;
  try {
    // 手どうしの差を比べるので、どの手も幅を狭めずに読む。時間切れの深さは捨てる
    for (let d = 1; d <= empties + 1; d++) {
      list = list.map((m) => ({ at: m.at, v: -search(put(b, 1, m.at), 2, d - 1, -1e6, 1e6, until) })).sort((x, y) => y.v - x.v);
      depth = d;
    }
  } catch (e) {
    if (e !== null) throw e;
  }
  const exact = depth > empties;
  const top = list[0];
  const mine = list.find((m) => m.at === at);
  const loss = top.v - mine.v;
  let grade = loss === 0 ? 'best' : loss <= GOOD_LOSS ? 'good' : loss <= OK_LOSS ? 'ok' : 'bad';
  if (exact && loss) grade = Math.sign(mine.v) < Math.sign(top.v) ? 'bad' : 'ok';
  const best = loss ? top.at : at;
  const reason = exact ? { type: 'end', mine: mine.v / 1000, best: top.v / 1000 } : loss ? reasonOf(b, at, best) : { type: 'none' };
  return { grade, best, depth, exact, reason };
}

onmessage = ({ data }) => postMessage({ ...data, ...analyze([...data.b].map(Number), data.at) });
