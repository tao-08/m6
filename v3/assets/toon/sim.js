// 試合の計算だけを持つ。DOM・描画・実時間に依存させない。通信対戦では state.net(sync.js)があり、受け持ちの人だけを計算する。
import { STAGES, HALF_X, HALF_Z, CELL, NX, NZ, LAYER, LOFT_LOW, isWall, topAt } from './stages.js';

export { HALF_X, HALF_Z, CELL, NX, NZ, isWall };

export const DT = 1 / 60;
export const MATCH_TIME = 120;
export const COUNTDOWN = 3;
export const SPAWN_Z = 20; // これより奥は持ち主しか入れない

export const RADIUS = 0.4;
export const HEIGHT = 1.6;
const DIVE_HEIGHT = 0.5;
export const EYE = 1.2; // 弾が出る高さ
const STEP_UP = 0.05;
const RAMP_STEP = 0.3; // 坂の上と、坂から台へ移るとき
const FALL_Y = -1.2; // 穴でここまで落ちたら倒れる
const RUN_SPEED = 6;
const DIVE_SPEED = 10;
const DIVE_OFF_SPEED = 2.5;
const GROUND_ACCEL = 60;
const AIR_ACCEL = 20;
const GRAVITY = 20;
const JUMP_V = 7.4; // 固定刻みの目減りを含めて約1.3m

const ENEMY_PAINT_DPS = 10;
const ENEMY_PAINT_FLOOR = 50;
const REGEN_DELAY = 2.5;
const REGEN = 20;
const DIVE_REGEN = 45;
const INK_REGEN = 8;
const DIVE_INK_REGEN = 45;
const RESPAWN_TIME = 4;
const INVULN_TIME = 1.5;
const DOWN_SPLAT = 3;

// speed/g は射程内の弾道、range を過ぎると drop の重力で急に落とす
export const WEAPONS = {
  guitar: { cooldown: 1 / 8, ink: 1.2, damage: 26, speed: 30, g: 4, range: 10, drop: 35, splat: 0.8, trail: 1.5, trailR: 0.35 },
  bass: { cooldown: 0.5, ink: 7.5, damage: 55, speed: 30, g: 3, range: 12.5, drop: 35, splat: 1.1, trail: 0.7, trailR: 0.62 },
  // 前の一打から gap 秒あくと強い一打(windup 秒後に扇形)、押し続けると beat 秒ごとの連打。
  // 強い一打は full(m)以内が damage で、その先は mid から far へ下がる
  drum: {
    gap: 0.6, windup: 0.15, ink: 7, damage: 110, full: 2, mid: 70, far: 25, range: 4.8, angle: 70 * Math.PI / 180, splats: 14,
    beat: 0.215, beatInk: 2.2, beatRange: 3.05, beatHalf: 1.75, beatDamage: 35, beatFar: 30, beatSpeed: 5.5,
  },
  // 押してためて、離すと直線。各 *Max は満タン時の値
  keys: { cooldown: 0.35, chargeTime: 1, ink: 4, inkMax: 14, damage: 30, damageMax: 90, range: 7, rangeMax: 20, lineR: 0.59, endR: 1.1 },
};
export const WEAPON_IDS = Object.keys(WEAPONS);
const BULLETS = 160;

const SPAWNS = [[-3, -22], [3, -22], [3, 22], [-3, 22]];

export function cellIndex(x, z) {
  const ix = Math.floor((x + HALF_X) / CELL);
  const iz = Math.floor((z + HALF_Z) / CELL);
  return ix < 0 || ix >= NX || iz < 0 || iz >= NZ ? -1 : iz * NX + ix;
}

// その場所で高さ y 以下にある一番上の面のマス。2階の下にいるときは床になる
export function cellAt(state, x, z, y) {
  const i = cellIndex(x, z), { loft, cellH } = STAGES[state.stage];
  return i >= 0 && loft && cellH[LAYER + i] <= y ? LAYER + i : i;
}

// mulberry32。状態を state に置くことで同じ種から同じ試合になる
export function random(state) {
  let t = (state.rng = (state.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// 線分が最初に箱へ入る割合。当たらなければ 1
export function rayBoxes(boxes, x0, y0, z0, x1, y1, z1) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  let best = 1;
  for (const b of boxes) {
    let lo = 0, hi = best;
    if (dx === 0) { if (x0 <= b.x0 || x0 >= b.x1) continue; } else {
      const a = (b.x0 - x0) / dx, c = (b.x1 - x0) / dx;
      lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c));
    }
    if (dz === 0) { if (z0 <= b.z0 || z0 >= b.z1) continue; } else {
      const a = (b.z0 - z0) / dz, c = (b.z1 - z0) / dz;
      lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c));
    }
    if (dy === 0) { if (y0 <= b.low || y0 >= b.h) continue; } else {
      const a = (b.low - y0) / dy, c = (b.h - y0) / dy;
      lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c));
    }
    if (b.kind === 'ramp') {
      // 坂の面より下にある区間だけ残す
      const over = y0 - topAt(b, x0, z0), rate = dy - b.ax * dx - b.az * dz;
      if (rate === 0) { if (over >= 0) continue; }
      else if (rate < 0) lo = Math.max(lo, -over / rate); else hi = Math.min(hi, -over / rate);
    }
    if (lo < hi) best = lo;
  }
  return best;
}

// 線分が立っている円柱へ入る割合。当たらなければ 1
export function rayPlayer(p, x0, y0, z0, x1, y1, z1, pad = 0) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  const fx = x0 - p.x, fz = z0 - p.z, r = RADIUS + pad;
  const a = dx * dx + dz * dz, c = fx * fx + fz * fz - r * r;
  let t0 = 0, t1 = 1;
  if (a < 1e-12) { if (c > 0) return 1; } else {
    const b = fx * dx + fz * dz, d = b * b - a * c;
    if (d < 0) return 1;
    t0 = Math.max(t0, (-b - Math.sqrt(d)) / a);
    t1 = Math.min(t1, (-b + Math.sqrt(d)) / a);
  }
  const bottom = p.y - pad, top = p.y + (p.submerged ? DIVE_HEIGHT : HEIGHT) + pad;
  if (Math.abs(dy) < 1e-12) { if (y0 < bottom || y0 > top) return 1; } else {
    const u = (bottom - y0) / dy, v = (top - y0) / dy;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 <= t1 ? t0 : 1;
}

function setCell(state, i, team) {
  if (!STAGES[state.stage].paintable[i] || (state.net && !state.net.mark(i, team))) return;
  paintCell(state, i, team);
}
export const floorAt = (state, i) => STAGES[state.stage].cellH[i];
export function paintCell(state, i, team) {
  const old = state.grid[i];
  if (old === team) return;
  state.counts[old]--;
  state.counts[team]++;
  state.grid[i] = team;
  state.version++;
}

// 間に部屋の仕切りがあるか
function walled(state, x, y, z, x1, z1) {
  const { rooms } = STAGES[state.stage];
  return rooms.length > 0 && rayBoxes(rooms, x, y + 0.3, z, x1, y + 0.3, z1) < 1;
}

// y は着弾面の高さ。高さが離れたマス（台の下から台上など）は塗らない
function disc(state, x, z, y, r, team, wobble, phase) {
  const reach = r * (1 + wobble);
  const { cellH } = STAGES[state.stage];
  const ix0 = Math.max(0, Math.floor((x - reach + HALF_X) / CELL));
  const ix1 = Math.min(NX - 1, Math.floor((x + reach + HALF_X) / CELL));
  const iz0 = Math.max(0, Math.floor((z - reach + HALF_Z) / CELL));
  const iz1 = Math.min(NZ - 1, Math.floor((z + reach + HALF_Z) / CELL));
  for (let iz = iz0; iz <= iz1; iz++) {
    const dz = (iz + 0.5) * CELL - HALF_Z - z;
    for (let ix = ix0; ix <= ix1; ix++) {
      const dx = (ix + 0.5) * CELL - HALF_X - x;
      const d2 = dx * dx + dz * dz;
      if (d2 > reach * reach) continue;
      let i = iz * NX + ix;
      // 近いほうの層だけを塗る。床と2階は十分離れていて、両方が届くことはない
      if (cellH.length > LAYER && y > 1.6 && cellH[LAYER + i] - y <= 0.4) i += LAYER;
      const h = cellH[i];
      if (h - y > 0.4 || y - h > 1.6) continue;
      if (wobble) {
        const a = Math.atan2(dz, dx);
        const edge = r * (1 + wobble * (0.6 * Math.sin(3 * a + phase) + 0.4 * Math.sin(7 * a - phase * 2)));
        if (d2 > edge * edge) continue;
      }
      // shortcut: 部屋の仕切り以外の細い箱では、円が向こう側へはみ出る。気になったら全部の箱を調べる
      if (walled(state, x, y, z, x + dx, z + dz)) continue;
      setCell(state, i, team);
    }
  }
}

export function splat(state, x, z, y, r, team) {
  disc(state, x, z, y, r, team, 0.22, random(state) * 6.28);
  for (let k = 0; k < 3; k++) {
    const a = random(state) * 6.28, d = r * (1.1 + random(state) * 0.5);
    const size = r * (0.14 + random(state) * 0.14), sx = x + Math.cos(a) * d, sz = z + Math.sin(a) * d;
    if (!walled(state, x, y, z, sx, sz)) disc(state, sx, sz, y, size, team, 0, 0);
  }
  state.events.push({ type: 'splat', x, y, z, r, team });
}

function makePlayer(index, weapon, home) {
  const p = { index, home: index ^ home, team: index < 2 ? 1 : 2, weapon, kills: 0, deaths: 0 };
  spawn(p);
  p.invuln = 0;
  return p;
}

function spawn(p) {
  const [x, z] = SPAWNS[p.home];
  Object.assign(p, {
    x, y: 0, z, px: x, py: 0, pz: z, vx: 0, vy: 0, vz: 0,
    yaw: p.team === 1 ? 0 : Math.PI, pitch: 0, grounded: true, footColor: 0,
    hp: 100, ink: 100, alive: true, respawn: 0, invuln: INVULN_TIME,
    cooldown: 0, sinceHurt: 99, sinceShot: 99, dive: false, submerged: false,
    windup: 0, beat: 0, beatWait: 0, charge: 0, ramp: false,
  });
}

export function createMatch({ seed = 1, weapons = ['guitar', 'bass', 'guitar', 'drum'], stage = 'fes', home = 0 } = {}) {
  return {
    stage, seed, rng: seed | 0, phase: 'count', countdown: COUNTDOWN, time: MATCH_TIME, result: null,
    players: weapons.map((w, i) => makePlayer(i, w, home)),
    bullets: Array.from({ length: BULLETS }, () => ({ active: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, weapon: 'guitar', team: 1, owner: 0, travel: 0, nextTrail: 0 })),
    grid: new Uint8Array(STAGES[stage].cellH.length), counts: [STAGES[stage].paintableCount, 0, 0], version: 0,
    events: [],
  };
}

export function damage(state, target, amount, by) {
  if (!target.alive || target.invuln > 0) return;
  if (state.net && !state.net.owned[target.index]) {
    state.events.push({ type: 'hit', by: by.index, target: target.index }, { type: 'claim', by: by.index, target: target.index, amount });
    return;
  }
  target.hp -= amount;
  target.sinceHurt = 0;
  state.events.push({ type: 'hit', by: by.index, target: target.index });
  if (target.hp > 0) return;
  knock(target);
  by.kills++;
  splat(state, target.x, target.z, target.y, DOWN_SPLAT, by.team);
  state.events.push({ type: 'down', by: by.index, target: target.index, x: target.x, y: target.y, z: target.z });
}

function knock(p) {
  p.hp = 0;
  p.alive = false;
  p.submerged = false;
  p.windup = p.charge = 0;
  p.respawn = RESPAWN_TIME;
  p.deaths++;
}

function shoot(state, p) {
  const w = WEAPONS[p.weapon];
  p.cooldown += w.cooldown;
  p.ink -= w.ink;
  p.sinceShot = 0;
  const e = { type: 'shot', by: p.index, weapon: p.weapon, x: p.x, y: p.y + EYE, z: p.z, yaw: p.yaw, pitch: p.pitch };
  state.events.push(e);
  fly(state, e, false);
}

// ほかの端末の人が撃った弾。見た目だけで、塗らず当たらない
export function ghostShot(state, e) {
  if (WEAPONS[e.weapon].speed) fly(state, e, true);
}

function fly(state, { by, weapon, x, y, z, yaw, pitch }, ghost) {
  const w = WEAPONS[weapon], b = state.bullets.find((o) => !o.active);
  if (!b) return;
  const c = Math.cos(pitch) * w.speed;
  Object.assign(b, {
    active: true, x, y, z, px: x, py: y, pz: z,
    vx: Math.sin(yaw) * c, vy: Math.sin(pitch) * w.speed, vz: Math.cos(yaw) * c,
    weapon, team: state.players[by].team, owner: by, ghost, travel: 0, nextTrail: w.trail,
  });
}

function burst(state, p, w) {
  const { boxes, cellH, slope } = STAGES[state.stage];
  const y = p.y + EYE;
  for (const e of state.players) {
    if (e.team === p.team || !e.alive) continue;
    const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
    if (d > w.range || Math.abs(e.y - p.y) > 1.5) continue;
    let a = Math.atan2(dx, dz) - p.yaw;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    if (Math.abs(a) > w.angle || rayBoxes(boxes, p.x, y, p.z, e.x, e.y + 0.9, e.z) < 1) continue;
    damage(state, e, d <= w.full ? w.damage : w.far + (w.mid - w.far) * (w.range - d) / (w.range - w.full), p);
  }
  for (let k = 0; k < w.splats; k++) {
    // 角度は等分して偏りを防ぎ、距離だけを散らす
    const a = p.yaw + w.angle * (((k + random(state)) / w.splats) * 2 - 1);
    const d = 0.6 + (w.range - 0.9) * Math.sqrt(random(state));
    const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
    const i = cellAt(state, x, z, p.y + (p.ramp ? 1.3 : 0.4));
    if (i < 0 || cellH[i] < 0 || (cellH[i] > p.y + 0.4 && !slope[i] && !p.ramp)) continue;
    if (rayBoxes(boxes, p.x, y, p.z, x, cellH[i] + 0.05, z) < 0.98) continue;
    splat(state, x, z, cellH[i], 0.55 + 0.35 * random(state), p.team);
  }
}

function stepDrum(state, p, input, w) {
  p.beatWait = Math.max(0, p.beatWait - DT);
  if (p.dive) { p.windup = 0; return; }
  if (p.windup > 0) {
    p.windup += DT / w.windup;
    if (p.windup < 1 - 1e-9) return;
    p.windup = 0;
    drumShot(state, p, w, 0);
    burst(state, p, w);
  } else if (input.fire && p.beatWait <= 1e-9) {
    if (p.sinceShot >= w.gap && p.ink >= w.ink) {
      p.ink -= w.ink;
      p.windup = DT / w.windup;
    } else if (p.ink >= w.beatInk) {
      p.ink -= w.beatInk;
      drumShot(state, p, w, p.beat + 1);
      wave(state, p, w);
    }
  }
}

function drumShot(state, p, w, beat) {
  p.beat = beat;
  p.beatWait = w.beat;
  p.sinceShot = 0;
  state.events.push({ type: 'shot', by: p.index, weapon: p.weapon, beat, x: p.x, y: p.y + EYE, z: p.z, yaw: p.yaw, pitch: p.pitch });
}

// 連打の衝撃波。体の前の弧を塗る。跳んでいる間は真下の面が基準で、壁と高さの違う面は越えない
function wave(state, p, w) {
  const { boxes, cellH, slope } = STAGES[state.stage];
  const under = cellAt(state, p.x, p.z, p.y + 0.05);
  const base = p.grounded || under < 0 ? p.y : cellH[under];
  const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw), phase = random(state) * 6.28;
  const reach = w.beatRange + 0.6;
  const inside = (dx, dz, pad) => {
    const along = dx * sin + dz * cos, side = dz * sin - dx * cos;
    const edge = w.beatRange * (1 + 0.07 * Math.sin(5 * Math.atan2(side, along) + phase));
    return along > -0.2 && Math.abs(side) <= Math.min(w.beatHalf, 0.8 + 0.8 * along) + pad && Math.hypot(dx, dz) <= edge + pad;
  };
  const open = (x, z, y) => rayBoxes(boxes, p.x, base + 0.3, p.z, x, Math.max(base, y) + 0.3, z) >= 1;
  const ix1 = Math.min(NX - 1, Math.floor((p.x + reach + HALF_X) / CELL));
  const iz1 = Math.min(NZ - 1, Math.floor((p.z + reach + HALF_Z) / CELL));
  for (let iz = Math.max(0, Math.floor((p.z - reach + HALF_Z) / CELL)); iz <= iz1; iz++) {
    const z = (iz + 0.5) * CELL - HALF_Z;
    for (let ix = Math.max(0, Math.floor((p.x - reach + HALF_X) / CELL)); ix <= ix1; ix++) {
      const x = (ix + 0.5) * CELL - HALF_X, i = cellAt(state, x, z, base + (p.ramp ? 1.3 : 0.2));
      if ((state.grid[i] === p.team && !state.net) || Math.abs(cellH[i] - base) > (p.ramp || slope[i] ? 1.3 : 0.2) || !inside(x - p.x, z - p.z, 0) || !open(x, z, cellH[i])) continue;
      setCell(state, i, p.team);
    }
  }
  for (const e of state.players) {
    if (e.team === p.team || !e.alive || Math.abs(e.y - p.y) > 1 || !inside(e.x - p.x, e.z - p.z, RADIUS) || !open(e.x, e.z, p.ramp || e.ramp ? e.y : base)) continue;
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    damage(state, e, w.beatDamage - (w.beatDamage - w.beatFar) * Math.min(1, d / w.beatRange), p);
  }
}

function stepKeys(state, p, input, w) {
  if (p.dive) { p.charge = 0; return; }
  if (input.fire) {
    // 残量で撃てるぶんまでしかたまらない
    const limit = Math.min(1, (p.ink - w.ink) / (w.inkMax - w.ink));
    if (p.cooldown <= 1e-9 && limit > 0) p.charge = Math.min(limit, p.charge + DT / w.chargeTime);
  } else if (p.charge > 0) beam(state, p, w);
}

// 直線が今の向きと charge で届く先。最初の壁・床・場外・敵で止まる
export function beamEnd(state, p, charge) {
  const { boxes } = STAGES[state.stage];
  const w = WEAPONS.keys;
  const range = w.range + (w.rangeMax - w.range) * charge;
  const x0 = p.x, y0 = p.y + EYE, z0 = p.z;
  const c = Math.cos(p.pitch) * range;
  const dx = Math.sin(p.yaw) * c, dy = Math.sin(p.pitch) * range, dz = Math.cos(p.yaw) * c;
  let t = rayBoxes(boxes, x0, y0, z0, x0 + dx, y0 + dy, z0 + dz);
  if (y0 + dy < 0) t = Math.min(t, y0 / -dy);
  if (Math.abs(x0 + dx) > HALF_X) t = Math.min(t, (HALF_X - Math.sign(dx) * x0) / Math.abs(dx));
  if (Math.abs(z0 + dz) > HALF_Z) t = Math.min(t, (HALF_Z - Math.sign(dz) * z0) / Math.abs(dz));
  let victim = null;
  for (const e of state.players) {
    if (e.team === p.team || !e.alive) continue;
    const u = rayPlayer(e, x0, y0, z0, x0 + dx, y0 + dy, z0 + dz, 0.15);
    if (u < t) { t = u; victim = e; }
  }
  return { x0, y0, z0, ex: x0 + dx * t, ey: y0 + dy * t, ez: z0 + dz * t, victim };
}

// 瞬時に届く直線。通り道の下の面を塗る
function beam(state, p, w) {
  const { cellH } = STAGES[state.stage];
  const charge = p.charge;
  const { x0, y0, z0, ex, ey, ez, victim } = beamEnd(state, p, charge);
  p.charge = 0;
  p.cooldown = w.cooldown;
  p.ink = Math.max(0, p.ink - w.ink - (w.inkMax - w.ink) * charge);
  p.sinceShot = 0;
  state.events.push({ type: 'shot', by: p.index, weapon: p.weapon, x: x0, y: y0, z: z0, yaw: p.yaw, pitch: p.pitch, charge, ex, ey, ez });
  const steps = Math.max(1, Math.ceil(Math.hypot(ex - x0, ez - z0) / 0.3));
  let lx = x0, lz = z0, ly = 0;
  for (let k = 0; k <= steps; k++) {
    const x = x0 + (ex - x0) * k / steps, z = z0 + (ez - z0) * k / steps;
    const y = y0 + (ey - y0) * k / steps + 0.01, i = cellAt(state, x, z, y);
    if (i < 0 || cellH[i] < 0 || cellH[i] > y) continue;
    lx = x; lz = z; ly = cellH[i];
    disc(state, x, z, ly, w.lineR, p.team, 0, 0);
  }
  splat(state, lx, lz, ly, w.endR, p.team);
  if (victim) damage(state, victim, w.damage + (w.damageMax - w.damage) * charge, p);
}

export function stepBullet(state, b) {
  const w = WEAPONS[b.weapon];
  const { boxes, cellH, loft } = STAGES[state.stage];
  b.px = b.x; b.py = b.y; b.pz = b.z;
  if (b.travel > w.range) {
    b.vx *= 0.85; b.vz *= 0.85;
    b.vy -= w.drop * DT;
  } else b.vy -= w.g * DT;
  const nx = b.x + b.vx * DT, ny = b.y + b.vy * DT, nz = b.z + b.vz * DT;

  let t = rayBoxes(boxes, b.x, b.y, b.z, nx, ny, nz);
  if (ny <= 0) t = Math.min(t, b.y / (b.y - ny));
  let victim = null;
  for (const e of state.players) {
    if (e.team === b.team || !e.alive) continue;
    const u = rayPlayer(e, b.x, b.y, b.z, nx, ny, nz, 0.15);
    if (u < t) { t = u; victim = e; }
  }
  const x = b.x + (nx - b.x) * t, y = Math.max(0, b.y + (ny - b.y) * t), z = b.z + (nz - b.z) * t;
  b.travel += Math.hypot(x - b.x, z - b.z);
  b.x = x; b.y = y; b.z = z;

  while (!b.ghost && b.travel >= b.nextTrail) {
    b.nextTrail += w.trail;
    const i = cellAt(state, x, z, y);
    if (i >= 0 && cellH[i] <= y && y - cellH[i] < 2.5) splat(state, x, z, cellH[i], w.trailR, b.team);
  }

  const out = Math.abs(x) > HALF_X || Math.abs(z) > HALF_Z;
  if (t >= 1 && !out) return;
  b.active = false;
  if (b.ghost) return;
  if (victim) damage(state, victim, w.damage, state.players[b.owner]);
  const i = cellAt(state, x, z, y);
  if (i >= 0 && cellH[i] < 0) return; // 穴に落ちた弾は塗らない
  if (loft && b.vy > 0 && Math.abs(y - LOFT_LOW) < 1e-3) return; // 2階の裏に当たった弾で上の面は塗らない
  splat(state, x, z, victim && i >= 0 ? cellH[i] : y, w.splat, b.team);
}

function approach(v, target, max) {
  return v + Math.max(-max, Math.min(max, target - v));
}

// 2階の床も含めるのは、階段の終わりで跳んだときに縁へ引っかからないようにするため
const stepUp = (p, b) => (p.ramp || b.kind === 'ramp' || b.kind === 'loft' ? RAMP_STEP : STEP_UP);

function collide(p, boxes) {
  for (let pass = 0; pass < 2; pass++) {
    for (const b of boxes) {
      const cx = Math.max(b.x0, Math.min(b.x1, p.x)), cz = Math.max(b.z0, Math.min(b.z1, p.z));
      if (p.y >= topAt(b, cx, cz) - stepUp(p, b) || p.y + HEIGHT <= b.low) continue;
      let nx = p.x - cx, nz = p.z - cz;
      const d = Math.hypot(nx, nz);
      if (d >= RADIUS) continue;
      if (d > 1e-6) {
        nx /= d; nz /= d;
        p.x = cx + nx * RADIUS; p.z = cz + nz * RADIUS;
      } else {
        // 中心まで入ったら一番近い面から出す。隣に接した箱の中へは出さない
        const out = [[b.x0 - RADIUS, p.z], [b.x1 + RADIUS, p.z], [p.x, b.z0 - RADIUS], [p.x, b.z1 + RADIUS]]
          .map(([x, z]) => Math.abs(x - p.x) + Math.abs(z - p.z)
            + (boxes.some((o) => o !== b && x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1 && p.y < topAt(o, x, z) - stepUp(p, o) && p.y + HEIGHT > o.low) ? 100 : 0));
        const side = out.indexOf(Math.min(...out));
        nx = side === 0 ? -1 : side === 1 ? 1 : 0;
        nz = side === 2 ? -1 : side === 3 ? 1 : 0;
        if (side < 2) p.x = (side ? b.x1 : b.x0) + nx * RADIUS;
        else p.z = (side === 3 ? b.z1 : b.z0) + nz * RADIUS;
      }
      const into = Math.min(0, p.vx * nx + p.vz * nz);
      p.vx -= nx * into; p.vz -= nz * into;
    }
    const limX = HALF_X - RADIUS;
    const lo = p.team === 2 ? -SPAWN_Z + RADIUS : -HALF_Z + RADIUS;
    const hi = p.team === 1 ? SPAWN_Z - RADIUS : HALF_Z - RADIUS;
    p.x = Math.max(-limX, Math.min(limX, p.x));
    p.z = Math.max(lo, Math.min(hi, p.z));
  }
}

// 足元の面。何もない所(穴の上)は null
let onRamp = false;
function support(p, { boxes, pits }, prevY) {
  const open = prevY < -STEP_UP || pits.some((b) => p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1);
  let ground = open ? null : 0;
  onRamp = false;
  for (const b of boxes) {
    const cx = Math.max(b.x0, Math.min(b.x1, p.x)), cz = Math.max(b.z0, Math.min(b.z1, p.z));
    const h = topAt(b, cx, cz);
    if (prevY < h - stepUp(p, b) || (ground !== null && h <= ground)) continue;
    if (Math.hypot(p.x - cx, p.z - cz) < RADIUS - 1e-3) { ground = h; onRamp = b.kind === 'ramp'; }
  }
  return ground;
}

function stepPlayer(state, p, input) {
  p.px = p.x; p.py = p.y; p.pz = p.z;
  if (!p.alive) {
    p.respawn -= DT;
    if (p.respawn <= 0) {
      spawn(p);
      state.events.push({ type: 'respawn', target: p.index });
    }
    return;
  }
  p.yaw = input.yaw ?? p.yaw;
  p.pitch = Math.max(-1.4, Math.min(1.4, input.pitch ?? p.pitch));
  if (state.phase !== 'play') return;

  p.invuln = Math.max(0, p.invuln - DT);
  p.cooldown = Math.max(0, p.cooldown - DT);
  p.sinceHurt += DT;
  p.sinceShot += DT;
  p.dive = !!input.dive;

  const own = p.footColor === p.team;
  const enemy = p.footColor !== 0 && !own;
  const w = WEAPONS[p.weapon];
  const run = p.weapon === 'drum' && input.fire ? w.beatSpeed : RUN_SPEED;
  const max = p.dive ? (own ? DIVE_SPEED : DIVE_OFF_SPEED) : (enemy ? run / 2 : run) * (p.charge > 0 ? 0.5 : 1);
  let mx = input.mx || 0, mz = input.mz || 0;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  const accel = (p.grounded ? GROUND_ACCEL : AIR_ACCEL) * DT;
  p.vx = approach(p.vx, (mz * sin - mx * cos) * max, accel);
  p.vz = approach(p.vz, (mz * cos + mx * sin) * max, accel);
  const wasGrounded = p.grounded;
  if (input.jump && p.grounded) { p.vy = JUMP_V; p.grounded = false; }
  p.vy -= GRAVITY * DT;

  const prevY = p.y;
  p.x += p.vx * DT;
  p.z += p.vz * DT;
  p.y += p.vy * DT;
  const stage = STAGES[state.stage], { cellH } = stage;
  // 2階の裏に頭が当たったら、そこで止まる
  if (stage.loft && prevY + HEIGHT <= LOFT_LOW && p.y + HEIGHT > LOFT_LOW
    && stage.boxes.some((b) => b.low && Math.hypot(p.x - Math.max(b.x0, Math.min(b.x1, p.x)), p.z - Math.max(b.z0, Math.min(b.z1, p.z))) < RADIUS)) {
    p.y = LOFT_LOW - HEIGHT; p.vy = 0;
  }
  collide(p, stage.boxes);
  const ground = support(p, stage, prevY);
  // 坂を下るときに浮かないよう、少し下の面まで吸い付ける
  const stick = wasGrounded && (onRamp || p.ramp) ? 0.2 : 0;
  if (ground !== null && p.vy <= 0 && p.y <= ground + stick) {
    // 坂の終わりで台の高さへ急に上がらないようにする
    const climbing = p.ramp && ground > prevY + 0.1;
    p.y = climbing ? prevY + 0.1 : ground;
    p.vy = 0; p.grounded = true; p.ramp = onRamp || climbing;
  } else p.grounded = p.ramp = false;
  if (p.y < -STEP_UP) p.vx = p.vz = 0;
  if (p.y < FALL_Y) {
    knock(p);
    state.events.push({ type: 'down', by: p.index, target: p.index, x: p.x, y: p.y, z: p.z });
    return;
  }

  if (p.grounded) {
    const i = cellAt(state, p.x, p.z, p.y + 0.2);
    p.footColor = i >= 0 && Math.abs(cellH[i] - p.y) < 0.2 ? state.grid[i] : 0;
  }
  const onOwn = p.footColor === p.team;
  const onEnemy = p.grounded && p.footColor !== 0 && !onOwn;
  p.submerged = p.dive && onOwn && p.grounded;

  if (onEnemy) {
    if (p.hp > ENEMY_PAINT_FLOOR && p.invuln === 0) p.hp = Math.max(ENEMY_PAINT_FLOOR, p.hp - ENEMY_PAINT_DPS * DT);
  } else if (p.submerged) p.hp = Math.min(100, p.hp + DIVE_REGEN * DT);
  else if (p.sinceHurt > REGEN_DELAY) p.hp = Math.min(100, p.hp + REGEN * DT);

  if (p.submerged) p.ink = Math.min(100, p.ink + DIVE_INK_REGEN * DT);
  else if (p.sinceShot > 0.6 && !p.charge) p.ink = Math.min(100, p.ink + INK_REGEN * DT);

  if (p.weapon === 'drum') stepDrum(state, p, input, w);
  else if (p.weapon === 'keys') stepKeys(state, p, input, w);
  else if (input.fire && !p.dive && p.cooldown <= 1e-9 && p.ink >= w.ink) shoot(state, p);
}

export function step(state, inputs) {
  state.events.length = 0;
  if (state.phase === 'end') return;
  const { net } = state;
  if (state.phase === 'last') { if (net.settled) finish(state); return; }
  for (const p of state.players) {
    if (net) net.by = p.index;
    if (!net || net.owned[p.index]) stepPlayer(state, p, inputs[p.index] || {});
  }
  if (state.phase === 'count') {
    state.countdown -= DT;
    if (state.countdown <= 1e-9) { state.phase = 'play'; state.countdown = 0; }
    return;
  }
  for (const b of state.bullets) {
    if (net) net.by = b.owner;
    if (b.active) stepBullet(state, b);
  }
  state.time -= DT;
  if (state.time <= 1e-9) {
    state.time = 0;
    // 通信対戦では、ほかの端末の最後の塗りが届くのを待つ
    if (net) state.phase = 'last'; else finish(state);
  }
}

function finish(state) {
  state.phase = 'end';
  const [, a, b] = state.counts;
  const total = STAGES[state.stage].paintableCount;
  state.result = { winner: a > b ? 1 : b > a ? 2 : 0, a: a / total, b: b / total };
  state.events.push({ type: 'end' });
}
