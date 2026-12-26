// 観戦の状況の受け渡し。部屋を仕切る端末が sync.snapshot() で作り、観戦する端末がここで手元の試合に写す。
// 座標と席は、席0の端末から見た向きでそろえる
export const SPAN = 0.35; // 状況が届く間隔の目安(秒)。この時間で次の位置まで滑らかに動かす

/** 床の塗り(0〜2)を 4マス1文字にする */
export function packGrid(grid) {
  let s = '';
  for (let i = 0; i < grid.length; i += 4) s += String.fromCharCode(grid[i] | (grid[i + 1] ?? 0) << 2 | (grid[i + 2] ?? 0) << 4 | (grid[i + 3] ?? 0) << 6);
  return btoa(s);
}

/** packGrid の逆。塗られたマスを [未塗り, チーム1, チーム2] で数えて返す */
export function unpackGrid(text, grid) {
  const s = atob(text), counts = [0, 0, 0];
  for (let i = 0; i < grid.length; i++) {
    const v = (s.charCodeAt(i >> 2) >> (i % 4) * 2) & 3;
    grid[i] = v > 2 ? 0 : v;
    counts[grid[i]]++;
  }
  return counts;
}

const num = (v) => (Number.isFinite(v) ? v : 0);

/** 届いた状況を写す。k = 前の状況から今の表示位置までの進み具合(0〜1)。今回初めて見る撃った出来事を返す */
export function applySnapshot(state, snap, memo, k) {
  state.phase = snap.p === 'last' ? 'play' : snap.p;
  state.countdown = num(snap.c);
  state.time = num(snap.t);
  state.result = snap.r ?? null;
  unpackGrid(String(snap.g), state.grid);
  state.counts = snap.n;
  state.version++;
  state.players.forEach((p, i) => {
    const [x, y, z, vx, vz, yaw, pitch, flags, hp] = snap.pl[i].map(num);
    const far = !memo.seen || Math.hypot(x - p.x, z - p.z) > 3 || p.alive !== !!(flags & 1);
    // 今表示している位置から、届いた位置へ向かう
    p.px = far ? x : p.px + (p.x - p.px) * k; p.py = far ? y : p.py + (p.y - p.py) * k; p.pz = far ? z : p.pz + (p.z - p.pz) * k;
    Object.assign(p, { x, y, z, vx, vz, yaw, pitch, hp, alive: !!(flags & 1), dive: !!(flags & 2), submerged: !!(flags & 4), grounded: !!(flags & 8), invuln: flags & 16 ? 1 : 0 });
    p.sinceShot += SPAN;
  });
  const shots = memo.seen ? snap.s.filter((e) => e.id > memo.id) : [];
  memo.id = snap.s.reduce((m, e) => Math.max(m, e.id), memo.id ?? 0);
  memo.seen = true;
  return shots;
}
