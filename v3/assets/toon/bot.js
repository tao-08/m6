// CPU の入力を作る。state は読むだけで、記憶はこのモジュール側に持つ。
import {
  EYE, HALF_X, HALF_Z, RADIUS, SPAWN_Z, WEAPONS, cellIndex, isWall, rayBoxes,
} from './sim.js';
import { STAGES } from './stages.js';

// 強さごとの違いは判断の速さと上手さだけ。体力・速さ・武器・インクは人と同じで、出すのも人と同じ入力
// think + jitter: 考える間隔(秒) / react, strike: 見つけてから撃つまで(秒。strike はドラムの一打)
// err, errPitch: 狙いのぶれ(max だけラジアン、ほかは倍率) / turn: 振り向き(rad/s) / hesitate: 撃つのをためらう割合
// refill: インク切れの補充をやめる量(easy は塗り場所がないと棒立ちが長くなるので早めに戻る。max は別の判断)
// 武器の強さの調整は hard が基準
export const LEVELS = {
  easy: { think: 0.35, jitter: 0.2, react: 0.7, strike: 0.6, err: 1.6, errPitch: 1.3, turn: 5, hesitate: 0.1, refill: 40 },
  normal: { think: 0.32, jitter: 0.2, react: 0.55, strike: 0.45, err: 1.25, errPitch: 1.15, turn: 5, hesitate: 0.04, refill: 60 },
  hard: { think: 0.3, jitter: 0.2, react: 0.45, strike: 0.35, err: 1, errPitch: 1, turn: 5, hesitate: 0, refill: 75 },
  max: { think: 0.12, jitter: 0.06, react: 0.15, strike: 0.15, err: 0.03, errPitch: 0.02, turn: 11, hesitate: 0 },
};

const W = HALF_X * 2, H = HALF_Z * 2; // 経路用の格子は1m
const navs = new WeakMap(); // ステージ -> 通れない高さの格子
function navFor(stage) {
  let navH = navs.get(stage);
  if (navH) return navH;
  navs.set(stage, (navH = new Float32Array(W * H)));
  for (let i = 0; i < W * H; i++) {
    const x = (i % W) + 0.5 - HALF_X, z = Math.floor(i / W) + 0.5 - HALF_Z;
    for (const b of stage.boxes) {
      const d = Math.hypot(x - Math.max(b.x0, Math.min(b.x1, x)), z - Math.max(b.z0, Math.min(b.z1, z)));
      // 台は飛び乗って通れる。壁は通れない
      if (isWall(b) ? d < RADIUS + 0.05 : d === 0) navH[i] = Math.max(navH[i], b.h);
    }
  }
  return navH;
}
const navX = (i) => (i % W) + 0.5 - HALF_X;
const navZ = (i) => Math.floor(i / W) + 0.5 - HALF_Z;
const navIndex = (x, z) => Math.max(0, Math.min(H - 1, Math.floor(z + HALF_Z))) * W + Math.max(0, Math.min(W - 1, Math.floor(x + HALF_X)));
const prev = new Int16Array(W * H), queue = new Int16Array(W * H), path = [];

function findPath(navH, from, to) {
  prev.fill(-1);
  prev[from] = from;
  queue[0] = from;
  for (let head = 0, tail = 1; head < tail && prev[to] < 0; head++) {
    const c = queue[head], x = c % W;
    for (const n of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W]) {
      if (n < 0 || n >= W * H || prev[n] >= 0 || navH[n] >= 2.5) continue;
      prev[n] = c;
      queue[tail++] = n;
    }
  }
  path.length = 0;
  if (prev[to] < 0) return path;
  for (let c = to; c !== from; c = prev[c]) path.push(c);
  return path.reverse();
}

const memory = new WeakMap();

function rnd(m) {
  m.seed = (Math.imul(m.seed, 1664525) + 1013904223) | 0;
  return (m.seed >>> 0) / 4294967296;
}

function memoryFor(state, i) {
  let list = memory.get(state);
  if (!list) memory.set(state, (list = []));
  return (list[i] ||= {
    seed: state.seed * 31 + i * 977 + 7, think: i * 0.1, goal: null, goalAge: 0, way: null,
    target: null, seen: 0, lastX: 0, lastZ: 0, lastTime: 999, retreat: false, errYaw: 0, errPitch: 0, yaw: state.players[i].yaw, pitch: 0,
    refill: false, strafe: 1, stuckTime: 0, stuckX: 0, stuckZ: 0, escape: 0, escapeDir: 0, wantsMove: false,
  });
}

// 塗られていない・相手の色が固まっていて近い場所を選ぶ
function pickGoal(state, p, m) {
  const navH = navFor(STAGES[state.stage]);
  let best = null, bestScore = -1;
  for (let k = 0; k < 30; k++) {
    const x = (rnd(m) * 2 - 1) * (HALF_X - 1), z = (rnd(m) * 2 - 1) * (SPAWN_Z - 1);
    if (navH[navIndex(x, z)] >= 2.5) continue;
    let want = 0;
    for (let dz = -1.5; dz <= 1.5; dz += 1) {
      for (let dx = -1.5; dx <= 1.5; dx += 1) {
        const c = cellIndex(x + dx, z + dz);
        if (c >= 0 && state.grid[c] !== p.team) want += state.grid[c] ? 1.3 : 1;
      }
    }
    const score = want / (8 + Math.hypot(x - p.x, z - p.z));
    if (score > bestScore) { bestScore = score; best = { x, z }; }
  }
  return best;
}

function nearestOwn(state, p) {
  const { cellH } = STAGES[state.stage];
  for (let r = 1; r <= 14; r += 1) {
    for (let k = 0; k < 16; k++) {
      const x = p.x + Math.cos(k * Math.PI / 8) * r, z = p.z + Math.sin(k * Math.PI / 8) * r;
      const c = cellIndex(x, z);
      if (c >= 0 && state.grid[c] === p.team && cellH[c] === 0) return { x, z };
    }
  }
  return null;
}

// 向いている先がしばらく自分の色なら、潜って進める
function ownAhead(state, p, yaw) {
  for (let d = 1; d <= 3; d++) {
    const c = cellIndex(p.x + Math.sin(yaw) * d, p.z + Math.cos(yaw) * d);
    if (c < 0 || state.grid[c] !== p.team) return false;
  }
  return true;
}

function think(state, p, m, lv) {
  const stage = STAGES[state.stage], navH = navFor(stage);
  // ドラムは詰めるために遠めから、キーボードは最大射程まで相手を見る
  const sight = { drum: 9, keys: WEAPONS.keys.rangeMax }[p.weapon] ?? WEAPONS[p.weapon].range + 4;
  let target = null, best = sight;
  for (const e of state.players) {
    if (e.team === p.team || !e.alive || e.invuln > 0) continue;
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d >= best || (e.submerged && d > 2.5)) continue;
    if (rayBoxes(stage.boxes, p.x, p.y + EYE, p.z, e.x, e.y + 0.9, e.z) < 1) continue;
    best = d; target = e.index;
  }
  if (target !== m.target) m.seen = 0;
  m.target = target;
  // 初心者が勝てるよう、狙いを毎回ずらす
  // 直線で瞬時に届くキーボードは、ぶれを小さめにして距離で外れるようにする
  m.errYaw = (rnd(m) - 0.5) * (p.weapon === 'keys' ? 0.16 : 0.3) * lv.err;
  m.errPitch = (rnd(m) - 0.5) * 0.12 * lv.errPitch;
  if (lv.hesitate) m.hold = rnd(m) < lv.hesitate;
  if (rnd(m) < 0.25) m.strafe = -m.strafe;

  if (p.ink < 15) m.refill = true;
  if (p.ink > lv.refill) m.refill = false;
  if (m.refill) m.goal = p.footColor === p.team ? null : nearestOwn(state, p);
  else if (!m.goal || m.goalAge > 5 || Math.hypot(m.goal.x - p.x, m.goal.z - p.z) < 1.5) {
    m.goal = pickGoal(state, p, m);
    m.goalAge = 0;
  }
  if (p.weapon === 'keys' && target === null) m.paintYaw = bestLine(state, p, m);
  m.way = null;
  if (m.goal) {
    const route = findPath(navH, navIndex(p.x, p.z), navIndex(m.goal.x, m.goal.z));
    if (route.length > 1) {
      const next = route[Math.min(1, route.length - 1)];
      m.way = { x: navX(next), z: navZ(next), h: Math.max(navH[route[0]], navH[next]) };
    } else m.way = { x: m.goal.x, z: m.goal.z, h: 0 };
  }
}

// まだ自分の色でない床が一番長く取れる向き
function bestLine(state, p, m) {
  const { boxes, paintable } = STAGES[state.stage];
  let best = p.yaw, bestScore = -1;
  for (let k = 0; k < 12; k++) {
    const yaw = m.yaw + (rnd(m) - 0.5) * 4;
    const sx = Math.sin(yaw), sz = Math.cos(yaw), y = p.y + EYE;
    const reach = WEAPONS.keys.rangeMax * rayBoxes(boxes, p.x, y, p.z, p.x + sx * WEAPONS.keys.rangeMax, y, p.z + sz * WEAPONS.keys.rangeMax);
    let score = 0;
    for (let d = 1; d < reach; d += 1) {
      const c = cellIndex(p.x + sx * d, p.z + sz * d);
      if (c >= 0 && paintable[c] && state.grid[c] !== p.team) score++;
    }
    if (score > bestScore) { bestScore = score; best = yaw; }
  }
  return best;
}

// 1秒ほとんど動けていなければ、少しの間ほかの向きへ跳んで抜ける
function unstick(p, m, dt, moving, free) {
  if (moving) m.stuckTime += dt;
  if (m.stuckTime >= 1) {
    if (Math.hypot(p.x - m.stuckX, p.z - m.stuckZ) < 0.6 && free) {
      m.escape = 0.6;
      m.escapeDir = rnd(m) * 6.28;
      m.goal = null;
    }
    m.stuckTime = 0; m.stuckX = p.x; m.stuckZ = p.z;
  }
  if (m.escape <= 0) return false;
  m.escape -= dt;
  return true;
}

const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// 向きは turn ずつ回し、移動(世界の向き)を体の向き基準の入力へ直す
function steer(input, m, dx, dz, wantYaw, wantPitch, turn, clip) {
  m.yaw += Math.max(-turn, Math.min(turn, angle(wantYaw - m.yaw)));
  m.pitch += Math.max(-turn, Math.min(turn, wantPitch - m.pitch));
  input.yaw = m.yaw;
  input.pitch = m.pitch;
  const sin = Math.sin(m.yaw), cos = Math.cos(m.yaw);
  input.mz = dx * sin + dz * cos;
  input.mx = -dx * cos + dz * sin;
  // 人の入力と同じく長さは1まで(hard は sim が丸めるのに任せて、前と同じ値を出す)
  const len = Math.hypot(input.mx, input.mz);
  if (clip && len > 1) { input.mx /= len; input.mz /= len; }
  return input;
}

// ---------- ここから max だけ ----------

// 相手を見る距離と、撃ち合うときに保つ距離(m)
export const HARD = {
  guitar: { sight: 18, engage: 13, ideal: 9 },
  bass: { sight: 20, engage: 15, ideal: 9.5 },
  drum: { sight: 16, engage: 9, ideal: 1.5 },
  keys: { sight: 22, engage: 19, ideal: 12 },
};

// ほかの段階と同じ条件(壁の向こう・離れて潜った相手・復活直後は対象外)
function canSee(boxes, p, e, sight) {
  if (!e.alive || e.invuln > 0) return false;
  const d = Math.hypot(e.x - p.x, e.z - p.z);
  return d < sight && !(e.submerged && d > 2.5) && rayBoxes(boxes, p.x, p.y + EYE, p.z, e.x, e.y + 0.9, e.z) >= 1;
}

// 床の塗る価値。塗れない所と自分の色は0、相手の色は差が倍動くので高め
function worth(state, team, x, z) {
  const c = cellIndex(x, z);
  if (c < 0 || !STAGES[state.stage].paintable[c] || state.grid[c] === team) return 0;
  return state.grid[c] ? 1.6 : 1;
}

const BW = W / 2, BH = H / 2; // 行き先は2m角で選ぶ
const blocks = new Float32Array(BW * BH), steps = new Int16Array(W * H);

// 今いる所から各マスまでの歩数と経路を調べる。to を渡すとそこへ着いた時点でやめる
function flood(navH, from, to = -1) {
  steps.fill(-1);
  steps[from] = 0;
  queue[0] = from;
  for (let head = 0, tail = 1; head < tail && (to < 0 || steps[to] < 0); head++) {
    const c = queue[head], x = c % W;
    for (let k = 0; k < 4; k++) {
      const n = k === 0 ? (x > 0 ? c - 1 : -1) : k === 1 ? (x < W - 1 ? c + 1 : -1) : k === 2 ? c - W : c + W;
      if (n < 0 || n >= W * H || steps[n] >= 0 || navH[n] >= 2.5) continue;
      steps[n] = steps[c] + 1;
      prev[n] = c;
      queue[tail++] = n;
    }
  }
}

// 塗る価値が固まっていて近い所。味方が向かっている所は避けて分担する
function hardGoal(state, p, mate) {
  for (let i = 0; i < blocks.length; i++) {
    const x = (i % BW) * 2 + 1 - HALF_X, z = Math.floor(i / BW) * 2 + 1 - HALF_Z;
    blocks[i] = worth(state, p.team, x - 0.5, z - 0.5) + worth(state, p.team, x + 0.5, z - 0.5)
      + worth(state, p.team, x - 0.5, z + 0.5) + worth(state, p.team, x + 0.5, z + 0.5);
  }
  let best = -1, bestScore = 0;
  for (let i = 0; i < blocks.length; i++) {
    const bx = i % BW, x = bx * 2 + 1 - HALF_X, z = Math.floor(i / BW) * 2 + 1 - HALF_Z;
    const d = steps[navIndex(x, z)];
    if (d < 3 || z * (p.team === 1 ? 1 : -1) > SPAWN_Z) continue;
    let want = blocks[i] + 0.5 * ((bx > 0 ? blocks[i - 1] : 0) + (bx < BW - 1 ? blocks[i + 1] : 0) + (blocks[i - BW] || 0) + (blocks[i + BW] || 0));
    if (mate && Math.hypot(mate.x - x, mate.z - z) < 8) want *= 0.4;
    const score = want * want / (12 + d);
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return best < 0 ? null : { x: (best % BW) * 2 + 1 - HALF_X, z: Math.floor(best / BW) * 2 + 1 - HALF_Z };
}

// 次に踏むマス。flood の後に呼ぶ
function hardWay(navH, p, goal) {
  const from = navIndex(p.x, p.z);
  let c = navIndex(goal.x, goal.z);
  if (steps[c] < 2) return { x: goal.x, z: goal.z, h: navH[c] < 2.5 ? navH[c] : 0 };
  while (steps[c] > 1) c = prev[c];
  return { x: navX(c), z: navZ(c), h: Math.max(navH[from], navH[c]) };
}

// 塗れる量が多い向きと距離を選ぶ。今の向きに近いほど少し有利
function paintAim(state, p, m, heading) {
  const { boxes, cellH } = STAGES[state.stage];
  const keys = p.weapon === 'keys';
  const reach = keys ? WEAPONS.keys.rangeMax : WEAPONS[p.weapon].range;
  const y = p.y + EYE;
  let best = 0;
  for (let k = -4; k <= 4; k++) {
    const yaw = heading + k * 0.35, sx = Math.sin(yaw), sz = Math.cos(yaw);
    const open = reach * rayBoxes(boxes, p.x, y, p.z, p.x + sx * reach, y, p.z + sz * reach);
    let line = 0;
    for (let d = 1.5, next = 0; d <= open + 0.5 && next < 3; d += 1.2) {
      const x = p.x + sx * d, z = p.z + sz * d;
      line += worth(state, p.team, x, z);
      if (d < [0.3, 0.6, 0.95][next] * reach && d + 1.2 <= open) continue;
      next++;
      // 着弾点のまわりは広く塗れる。ためる時間がかかるキーボードは距離のぶんを割り引く
      const blob = worth(state, p.team, x, z) + worth(state, p.team, x + sz * 0.7, z - sx * 0.7) + worth(state, p.team, x - sz * 0.7, z + sx * 0.7);
      const score = (line + blob) / (keys ? 0.6 + Math.max(0, d - 7) / 13 : 1) - Math.abs(angle(yaw - m.yaw)) * 0.6;
      if (score > best) {
        const c = cellIndex(x, z), top = c < 0 || cellH[c] > p.y + 0.6 ? 0 : cellH[c];
        best = score; m.paintYaw = yaw; m.paintDist = d;
        m.paintRise = top - y + (keys ? 0 : 0.5 * WEAPONS[p.weapon].g * (d / WEAPONS[p.weapon].speed) ** 2);
      }
    }
  }
  m.paintScore = best;
}

function hardThink(state, p, m, lv) {
  const stage = STAGES[state.stage], navH = navFor(stage), cfg = HARD[p.weapon];
  const list = memory.get(state);
  const mateIndex = p.index ^ 1, mate = state.players[mateIndex].alive ? list[mateIndex] : null;
  let target = null, best = Infinity;
  for (const e of state.players) {
    if (e.team === p.team || !canSee(stage.boxes, p, e, cfg.sight)) continue;
    // 味方と同じ相手を狙い、むやみに目移りしない
    const d = Math.hypot(e.x - p.x, e.z - p.z) - (mate?.target === e.index ? 4 : 0) - (m.target === e.index ? 2 : 0);
    if (d < best) { best = d; target = e.index; }
  }
  if (target !== m.target) m.seen = 0;
  m.target = target;
  m.errYaw = (rnd(m) - 0.5) * 2 * lv.err;
  m.errPitch = (rnd(m) - 0.5) * 2 * lv.errPitch;
  if (rnd(m) < 0.2) m.strafe = -m.strafe;

  if (p.ink < 22) m.refill = true;
  if (p.ink > 80) m.refill = false;
  if (p.hp < 50 && p.sinceHurt < 2) m.retreat = true;
  if (p.hp > 85) m.retreat = false;

  if (!m.goal || m.goalAge > 4 || Math.hypot(m.goal.x - p.x, m.goal.z - p.z) < 2) {
    flood(navH, navIndex(p.x, p.z));
    m.goal = hardGoal(state, p, mate?.goal);
    m.goalAge = 0;
  }
  let to = m.goal;
  if (m.retreat || (m.refill && p.footColor !== p.team)) to = nearestOwn(state, p) ?? to;
  // 見失った相手は、最後に見た所へ少しの間だけ詰める
  else if (target === null && m.lastTime - state.time < 2 && state.time > 25 && !m.refill) to = { x: m.lastX, z: m.lastZ };
  if (to) flood(navH, navIndex(p.x, p.z), navIndex(to.x, to.z));
  m.way = to ? hardWay(navH, p, to) : null;
  if (p.weapon !== 'drum') paintAim(state, p, m, m.way ? Math.atan2(m.way.x - p.x, m.way.z - p.z) : m.yaw);
}

function hardInput(state, p, m, dt, lv, input, due) {
  if (due) hardThink(state, p, m, lv);
  const { boxes } = STAGES[state.stage], cfg = HARD[p.weapon], w = WEAPONS[p.weapon];
  const own = p.footColor === p.team;

  let dx = 0, dz = 0;
  if (m.way) {
    dx = m.way.x - p.x; dz = m.way.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.2) { dx /= d; dz /= d; } else { dx = 0; dz = 0; }
    if (m.way.h > p.y + 0.3) input.jump = true;
  }
  let wantYaw = dx || dz ? Math.atan2(dx, dz) : m.yaw;
  let wantPitch = -0.12;

  let e = m.target === null ? null : state.players[m.target];
  if (e && !canSee(boxes, p, e, cfg.sight)) e = null; // 考える合間に隠れた相手は追わない
  let dist = e ? Math.hypot(e.x - p.x, e.z - p.z) : 0;
  if (e) {
    m.seen += dt;
    m.lastX = e.x; m.lastZ = e.z; m.lastTime = state.time;
  }
  // 終盤は塗りを優先して、近い相手とだけ戦う
  const engage = state.time < 20 ? Math.max(5, cfg.ideal) : cfg.engage;
  const fighting = e && dist < engage && (!m.refill || (dist < 6 && p.ink > 8));
  // 潜って移動する方が速くて回復もする。撃つときは浮く
  const glide = own && (dx || dz) && ownAhead(state, p, Math.atan2(dx, dz));

  if (fighting) {
    // 弾が届く頃の位置を狙う
    const t = w.speed ? dist / w.speed : 0;
    const tx = e.x + e.vx * t - p.x, tz = e.z + e.vz * t - p.z, hd = Math.hypot(tx, tz);
    wantYaw = Math.atan2(tx, tz) + m.errYaw;
    wantPitch = Math.atan2(e.y + 0.8 - p.y - EYE + (w.speed ? 0.5 * w.g * t * t : 0), hd) + m.errPitch;
    const off = Math.abs(angle(wantYaw - m.yaw));
    const ux = (e.x - p.x) / (dist || 1), uz = (e.z - p.z) / (dist || 1);
    if (p.weapon === 'drum') {
      const ready = p.sinceShot >= w.gap && p.ink >= w.ink;
      if (!m.retreat) {
        dx = ux - uz * 0.35 * m.strafe; dz = uz + ux * 0.35 * m.strafe;
        if (dist < 1.2) { dx = -uz * m.strafe; dz = ux * m.strafe; }
      }
      // 遠い間は自分の色に潜って隠れたまま詰め、色がなければ衝撃波で道を作る
      const hide = !m.retreat && dist > 3 && own && ownAhead(state, p, Math.atan2(dx, dz));
      input.fire = !hide && m.seen > lv.strike && off < 0.7 && (dist < (ready ? 3.2 : w.beatRange + 0.3) || (dist > 3.2 && !own));
      input.dive = !input.fire && dist > 2.8 && own;
    } else {
      // 得意な距離を保ちながら横に動く。撃てない相手には近づく
      const toward = m.retreat ? -1 : dist > cfg.ideal + 1 ? 0.7 : dist < cfg.ideal - 1.5 ? -0.8 : 0;
      dx = ux * toward - uz * m.strafe; dz = uz * toward + ux * m.strafe;
      if (rayBoxes(boxes, p.x, p.y + 0.3, p.z, p.x + dx, p.y + 0.3, p.z + dz) < 1) m.strafe = -m.strafe;
      if (p.weapon === 'keys') {
        const need = dist < 6 ? 0.25 : Math.max(0.5, Math.min(1, (dist + 1 - w.range) / (w.rangeMax - w.range)));
        const ready = p.charge >= need - 1e-9 && m.seen > lv.react && off < 0.08 && dist < w.range + (w.rangeMax - w.range) * p.charge + 0.3;
        // 残りのインクで need までためられないときは、たまった分で撃つ
        const spent = p.charge > 0 && p.charge >= (p.ink - w.ink) / (w.inkMax - w.ink) - 1e-9;
        input.fire = !ready && !spent;
      } else {
        input.fire = m.seen > lv.react && dist < w.range + 1 && off < 0.3;
        if (dist > w.range + 1) { input.fire = m.paintScore > 2 && p.ink > 45; input.dive = !input.fire && own; }
      }
    }
  } else if (m.refill || m.retreat) {
    input.dive = own;
    // 追われていなければ、自分の色の上を移動しながら回復する
    if (own && !glide) { dx = 0; dz = 0; input.jump = false; }
    if (m.retreat && e && own && dist < 8) {
      const x = (p.x - e.x) / (dist || 1), z = (p.z - e.z) / (dist || 1);
      if (ownAhead(state, p, Math.atan2(x, z))) { dx = x; dz = z; }
    }
  } else if (p.weapon === 'drum') {
    // 衝撃波は走りながら広く塗れる。塗る所がない間は潜って急ぐ
    const ahead = dx || dz ? Math.atan2(dx, dz) : m.yaw;
    const sin = Math.sin(ahead), cos = Math.cos(ahead);
    const want = worth(state, p.team, p.x + sin * 2, p.z + cos * 2)
      + worth(state, p.team, p.x + sin * 1.5 + cos * 1.2, p.z + cos * 1.5 - sin * 1.2)
      + worth(state, p.team, p.x + sin * 1.5 - cos * 1.2, p.z + cos * 1.5 + sin * 1.2);
    wantYaw = ahead;
    input.fire = true;
    input.dive = !want && !!glide;
    if (input.dive) input.fire = false;
  } else if (p.weapon === 'keys') {
    if (m.paintScore > 1.5 || p.charge > 0) {
      const need = Math.max(0.05, Math.min(1, (m.paintDist - w.range) / (w.rangeMax - w.range)));
      wantYaw = m.paintYaw;
      wantPitch = Math.atan2(m.paintRise, m.paintDist);
      const spent = p.charge > 0 && p.charge >= (p.ink - w.ink) / (w.inkMax - w.ink) - 1e-9;
      input.fire = !(p.charge >= need - 1e-9 && Math.abs(angle(wantYaw - m.yaw)) < 0.12) && !spent;
    } else input.dive = !!glide;
  } else if (m.paintScore > 1) {
    wantYaw = m.paintYaw;
    wantPitch = Math.atan2(m.paintRise, m.paintDist);
    input.fire = Math.abs(angle(wantYaw - m.yaw)) < 0.3;
  } else input.dive = !!glide;

  if (unstick(p, m, dt, dx || dz, !e)) {
    dx = Math.sin(m.escapeDir); dz = Math.cos(m.escapeDir);
    input.jump = true;
    input.dive = false;
  }
  return steer(input, m, dx, dz, wantYaw, wantPitch, lv.turn * dt, true);
}

export function botInput(state, playerIndex, dt, level = 'hard') {
  const lv = LEVELS[level];
  const p = state.players[playerIndex];
  const m = memoryFor(state, playerIndex);
  const input = { mx: 0, mz: 0, yaw: m.yaw, pitch: m.pitch, fire: false, jump: false, dive: false };
  if (!p.alive || state.phase !== 'play') {
    m.goal = null; m.way = null; m.target = null; m.refill = false; m.retreat = false;
    if (!p.alive) m.yaw = p.team === 1 ? 0 : Math.PI;
    return input;
  }
  m.goalAge += dt;
  m.think -= dt;
  const due = m.think <= 0;
  if (due) m.think = lv.think + rnd(m) * lv.jitter;
  if (level === 'max') return hardInput(state, p, m, dt, lv, input, due);
  if (due) think(state, p, m, lv);

  let dx = 0, dz = 0;
  if (m.way) {
    dx = m.way.x - p.x; dz = m.way.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.2) { dx /= d; dz /= d; } else { dx = 0; dz = 0; }
    if (m.way.h > p.y + 0.3) input.jump = true;
  }
  let wantYaw = dx || dz ? Math.atan2(dx, dz) : m.yaw;
  let wantPitch = -0.12;

  const e = m.target === null ? null : state.players[m.target];
  const fighting = e && e.alive && !m.refill;
  let off = 0, dist = 0;
  if (fighting) {
    m.seen += dt;
    const ex = e.x - p.x, ez = e.z - p.z;
    dist = Math.hypot(ex, ez);
    wantYaw = Math.atan2(ex, ez) + m.errYaw;
    wantPitch = Math.atan2(e.y + 0.8 - p.y - EYE, dist) + m.errPitch;
    off = Math.abs(Math.atan2(Math.sin(wantYaw - m.yaw), Math.cos(wantYaw - m.yaw)));
  }

  if (p.weapon === 'drum') {
    if (fighting) {
      // 間があいていれば連打を止めて詰め、一撃の距離で強い一打。打った直後は連打で追う
      const w = WEAPONS.drum;
      if (dist < 6) { dx = (e.x - p.x) / dist; dz = (e.z - p.z) / dist; }
      const strike = m.seen > lv.strike && dist < 2.8 && off < 0.5;
      input.fire = p.sinceShot >= w.gap ? strike || dist > 5.5 : dist < w.beatRange + 1;
      input.dive = !input.fire && dist > 4 && p.footColor === p.team && ownAhead(state, p, m.yaw);
    } else if (!m.refill) {
      input.fire = true;
      input.dive = p.footColor === p.team && ownAhead(state, p, m.yaw);
    }
  } else if (p.weapon === 'keys') {
    const w = WEAPONS.keys;
    if (fighting) {
      // 近いほど早く離し、下がりながら撃つ
      const need = dist < 6 ? 0.25 : Math.min(1, Math.max(0.55, (dist + 1 - w.range) / (w.rangeMax - w.range)));
      const toward = dist < 8 ? -0.9 : dist > 15 ? 0.8 : 0;
      dx = ((e.x - p.x) / dist) * toward - ((e.z - p.z) / dist) * 0.5 * m.strafe;
      dz = ((e.z - p.z) / dist) * toward + ((e.x - p.x) / dist) * 0.5 * m.strafe;
      const ready = p.charge >= need - 1e-9 && m.seen > lv.react && off < 0.1 && dist < w.range + (w.rangeMax - w.range) * p.charge + 0.5;
      input.fire = !ready;
    } else if (!m.refill) {
      wantYaw = m.paintYaw ?? wantYaw;
      wantPitch = -0.06;
      input.fire = p.charge < 0.75 && p.ink > 4 + 10 * p.charge + 0.5;
    }
  } else if (fighting) {
    const ideal = WEAPONS[p.weapon].range * 0.6;
    if (dist < ideal + 2) {
      // 近づきすぎず、横に揺れながら撃つ
      const toward = dist > ideal ? 0.7 : -0.3;
      const ex = (e.x - p.x) / dist, ez = (e.z - p.z) / dist;
      dx = ex * toward - ez * 0.6 * m.strafe;
      dz = ez * toward + ex * 0.6 * m.strafe;
    }
    input.fire = m.seen > lv.react && dist < WEAPONS[p.weapon].range + 1 && off < 0.25;
  } else if (!m.refill) {
    // 移動しながら足元の先を塗る
    const c = cellIndex(p.x + Math.sin(m.yaw) * 5, p.z + Math.cos(m.yaw) * 5);
    input.fire = c >= 0 && state.grid[c] !== p.team;
    wantYaw += Math.sin(state.time * 3 + playerIndex) * 0.5;
  }

  // ためらい中は撃たない(キーボードは離さずためたまま)
  if (m.hold && fighting) input.fire = p.weapon === 'keys';

  if (m.refill) {
    input.dive = p.footColor === p.team;
    if (input.dive) { dx = 0; dz = 0; input.jump = false; }
  }

  if (unstick(p, m, dt, dx || dz, !e)) {
    dx = Math.sin(m.escapeDir); dz = Math.cos(m.escapeDir);
    input.jump = true;
  }
  return steer(input, m, dx, dz, wantYaw, wantPitch, lv.turn * dt, level !== 'hard');
}
