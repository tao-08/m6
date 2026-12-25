// CPU の入力を作る。game は読むだけで、乱数は memory に持つ。
import { DT, RULES, W, H, COUNTERS, GUESTS, CENTER, R, ITEM_R, SOURCE, BELT_END_Y, rand, inRect, touchesWall, speedOf, orderOpensIn } from './sim.js';

export const STYLES = {
  delivery: { item: 1.3, tackle: 0.7, badge: 0.9 },
  tackle: { item: 1, tackle: 1.8, badge: 1 },
  badge: { item: 1, tackle: 1, badge: 1.8 },
  normal: { item: 1, tackle: 1, badge: 1 },
};

// near: 体当たりに向かう距離（遠くまで追うと配達が止まり、かえって負ける） / keep: 証を持ち続けられると見込む秒数
// rest: 体当たりした後と当てられた後に、次を狙わない秒数
// hunt: 店長がこの秒数を超えて証を持つと、遠くからでも奪いに行く
// smart: 荷物の止まる場所へ先回りし、カウンターへ投げ入れる / think・arm: 考え直す間隔と、押すまでの遅れ [最短, ばらつき]（1/60秒）
export const LEVELS = {
  easy: { near: 2.5, rest: 8, hunt: 8, keep: 8, smart: false, think: [70, 40], arm: [45, 30] },
  normal: { near: 2.5, rest: 6, hunt: 3, keep: 8, smart: true, think: [45, 30], arm: [30, 20] },
  hard: { near: 2.5, rest: 0, hunt: 3, keep: 8, smart: true, think: [4, 4], arm: [2, 3] },
};

export function createMemory(seed, style, level = 'normal') {
  return { rng: seed | 0, style, level: LEVELS[level], goal: null, path: [], thinkAt: 0, armAt: 0, calmUntil: 0, boss: -1, bossAt: 0, checkAt: 0, lastX: 0, lastY: 0, wanderUntil: 0, wx: 0, wy: 0 };
}

const BLOCKED = Array.from({ length: W * H }, (_, i) => touchesWall(i % W + 0.5, Math.floor(i / W) + 0.5, 0.3));
const cellOf = (o) => Math.floor(o.y) * W + Math.floor(o.x);
const cellPos = (i) => ({ x: i % W + 0.5, y: Math.floor(i / W) + 0.5 });

function bfs(from) {
  const dist = new Array(W * H).fill(Infinity), prev = new Array(W * H).fill(-1), queue = [from];
  dist[from] = 0;
  for (let n = 0; n < queue.length; n++) {
    const c = queue[n];
    for (const d of [-1, 1, -W, W]) {
      const to = c + d;
      if (BLOCKED[to] !== false || dist[to] !== Infinity) continue;
      dist[to] = dist[c] + 1; prev[to] = c;
      queue.push(to);
    }
  }
  return { dist, prev };
}
const HOME = COUNTERS.map((c) => ({ x: c.x + c.w / 2, y: c.y + c.h / 2 }));
const FROM_HOME = HOME.map((h) => bfs(cellOf(h)).dist);
const FROM_GUEST = GUESTS.map((g) => bfs(cellOf(g)).dist);

function clear(a, b, r = R + 0.02) {
  const dx = b.x - a.x, dy = b.y - a.y, n = Math.ceil(Math.hypot(dx, dy) / 0.2);
  for (let k = 1; k <= n; k++) if (touchesWall(a.x + dx * k / n, a.y + dy * k / n, r)) return false;
  return true;
}

// goal の今の位置。対象がなくなっていたら null
function locate(game, p, goal) {
  if (goal.type === 'home') return p.item ? HOME[p.index] : null;
  if (goal.type === 'guest') return p.item && p.item.kind === game.order.kind ? GUESTS[game.order.side] : null;
  if (goal.type === 'idle') return goal;
  if (goal.type === 'badge') return game.badge.state === 'floor' ? game.badge : null;
  if (goal.type === 'tackle') {
    const q = game.players[goal.id];
    return !p.item && (q.item || q.manager) && game.tick >= q.invulnUntil ? q : null;
  }
  const item = game.items.find((o) => o.id === goal.id);
  if (p.item || !item) return null;
  if (item.state === 'belt') return { x: item.tx, y: item.ty }; // 止まる場所へ先回り
  return item.state === 'floor' ? item : null;
}

// ベルト上の荷物が止まるまでの秒数
function arrival(item) {
  const left = item.y < BELT_END_Y
    ? BELT_END_Y - item.y + Math.hypot(item.tx - SOURCE.x, item.ty - BELT_END_Y)
    : Math.hypot(item.tx - item.x, item.ty - item.y);
  return left / RULES.beltSpeed;
}

// p から h へ投げた荷物が止まる場所。壁に当たるとそこで止まる
function landing(p, h, range) {
  const d = Math.hypot(h.x - p.x, h.y - p.y);
  let x = p.x, y = p.y;
  for (let s = 0.1; d > 0.1 && s <= range + 1e-9; s += 0.1) {
    const nx = p.x + (h.x - p.x) / d * s, ny = p.y + (h.y - p.y) / d * s;
    if (touchesWall(nx, ny, ITEM_R)) break;
    x = nx; y = ny;
  }
  return { x, y };
}

function choose(game, p, m, dist) {
  const style = STYLES[m.style], me = p.index, speed = speedOf(p);
  const value = (item) => RULES.price[item.kind] * (item.color === me || item.kind === 'special' ? 1 : RULES.otherRate);
  // at にある荷物を、after 秒後からお客さんへ運ぶときの [金額, 秒]。間に合わなければ null
  const toGuest = (item, at, after, pace) => {
    const time = Math.max(orderOpensIn(game), after + FROM_GUEST[game.order.side][cellOf(at)] / pace);
    return item.kind === game.order.kind && time < (game.order.until - game.tick) * DT ? [RULES.price[item.kind] * RULES.orderRate, time] : null;
  };
  const toMe = (o) => (dist[cellOf(o)] ?? Infinity) / speed;
  const badgeWorth = RULES.wage * (RULES.managerRate - 1) * Math.min(m.level.keep, game.time);
  const options = [];
  const add = (type, id, worth, time) => options.push({ type, id, score: worth / (time + 0.4) * (0.85 + rand(m) * 0.3) });

  if (game.badge.state === 'floor' && game.tick >= game.badge.noPick[me]) {
    // 荷物を持ったままでも装着できるので、寄り道が短ければ取る
    if (!p.item || toMe(game.badge) < 1) add('badge', 0, badgeWorth * style.badge * (p.item ? 4 : 1), toMe(game.badge));
  }
  if (p.item) {
    add('home', 0, value(p.item), FROM_HOME[me][cellOf(p)] / speed);
    const guest = toGuest(p.item, p, 0, speed);
    if (guest) add('guest', 0, ...guest);
  } else {
    for (const item of game.items) {
      const belt = item.state === 'belt' && m.level.smart;
      if ((item.state !== 'floor' && !belt) || game.tick < item.noPick[me]) continue;
      const carry = RULES.baseSpeed * RULES.speed[p.manager ? 'manager' : 'staff'][item.kind];
      const at = belt ? { x: item.tx, y: item.ty } : item;
      const got = Math.max(belt ? arrival(item) : 0, toMe(at));
      let worth = value(item), time = got + FROM_HOME[me][cellOf(at)] / carry;
      const guest = toGuest(item, at, got, carry);
      if (guest && guest[0] / (guest[1] + 0.4) > worth / (time + 0.4)) [worth, time] = guest;
      add('item', item.id, worth * style.item, time);
    }
    for (const q of game.players) {
      if (game.tick < m.calmUntil) break;
      if (q === p || (!q.item && !q.manager) || game.tick < q.invulnUntil) continue;
      const hunt = q.manager && game.tick - m.bossAt > m.level.hunt / DT;
      if (!hunt && Math.hypot(q.x - p.x, q.y - p.y) > m.level.near) continue;
      let worth = 0, time = toMe(q) * 1.3 + 0.5;
      if (q.item) {
        worth += toGuest(q.item, q, time, speed)?.[0] ?? value(q.item);
        time += FROM_HOME[me][cellOf(q)] / speed * 0.5;
      }
      if (q.manager) worth += badgeWorth * style.badge * (hunt ? 4 : 1); // 配達より優先させる
      add('tackle', q.index, worth * style.tackle, time);
    }
  }
  let best = null;
  for (const o of options) if (!best || o.score > best.score) best = o;
  // 僅差では乗り換えず、行ったり来たりを防ぐ
  const current = m.goal && options.find((o) => o.type === m.goal.type && o.id === m.goal.id);
  if (current && best.score < current.score * 1.25) return current;
  if (best) return best;
  if (m.goal?.type === 'idle' && Math.hypot(m.goal.x - p.x, m.goal.y - p.y) > 0.5) return m.goal;
  return { type: 'idle', x: CENTER.x + (rand(m) * 2 - 1) * 2.5, y: CENTER.y - 1 + (rand(m) * 2 - 1) * 2 };
}

export function botInput(game, i, m) {
  const p = game.players[i], input = { x: 0, y: 0, action: false };
  if (game.over) return input;
  const now = game.tick;
  const boss = game.players.findIndex((q) => q.manager);
  if (boss !== m.boss) { m.boss = boss; m.bossAt = now; }
  if (p.dashing || now < p.knockUntil) m.calmUntil = now + m.level.rest / DT;

  if (now >= m.thinkAt) {
    m.thinkAt = now + m.level.think[0] + Math.floor(rand(m) * m.level.think[1]);
    const { dist, prev } = bfs(cellOf(p));
    m.goal = choose(game, p, m, dist);
    const target = locate(game, p, m.goal);
    m.path = [];
    if (target) for (let c = cellOf(target); c >= 0 && c !== cellOf(p); c = prev[c]) m.path.unshift(cellPos(c));
  }

  let target = m.goal && locate(game, p, m.goal);
  if (!target) {
    m.thinkAt = Math.min(m.thinkAt, now + 12);
    return input;
  }

  if (now >= m.checkAt) {
    if (m.checkAt && now > p.stunUntil + 60 && m.goal.type !== 'idle' && Math.hypot(p.x - m.lastX, p.y - m.lastY) < 0.4) {
      const a = rand(m) * Math.PI * 2;
      m.wx = Math.cos(a); m.wy = Math.sin(a);
      m.wanderUntil = now + 24;
    }
    m.lastX = p.x; m.lastY = p.y;
    m.checkAt = now + 90;
  }

  let aim = target;
  if (!clear(p, target) && m.path.length) {
    while (m.path.length > 1 && clear(p, m.path[1])) m.path.shift();
    if (Math.hypot(m.path[0].x - p.x, m.path[0].y - p.y) < 0.15 && m.path.length > 1) m.path.shift();
    aim = m.path[0];
  }
  const dx = aim.x - p.x, dy = aim.y - p.y, d = Math.hypot(dx, dy);
  if (now < m.wanderUntil) { input.x = m.wx; input.y = m.wy; }
  else if (d > 0.05) { input.x = dx / d; input.y = dy / d; }

  // 投げる・体当たりは、機会に気づいてから少し遅れて押す
  let chance = null;
  if (p.item && m.goal.type !== 'guest') {
    const box = COUNTERS[i], pad = 0.15;
    if (m.level.smart && inRect(landing(p, HOME[i], RULES.throwRange[p.item.kind]), { x: box.x + pad, y: box.y + pad, w: box.w - pad * 2, h: box.h - pad * 2 })) chance = HOME[i];
  } else if (m.goal.type === 'tackle' && now >= p.readyAt && Math.hypot(target.x - p.x, target.y - p.y) < 2 && clear(p, target, R - 0.05)) { // 壁ぎわの相手も狙えるよう、少し細く見る
    chance = target;
  }
  if (!chance) m.armAt = 0;
  else if (!m.armAt) m.armAt = now + m.level.arm[0] + Math.floor(rand(m) * m.level.arm[1]);
  else if (now >= m.armAt) {
    const a = Math.atan2(chance.y - p.y, chance.x - p.x) + (rand(m) - 0.5) * 0.25;
    input.x = Math.cos(a); input.y = Math.sin(a);
    input.action = true;
    m.armAt = 0;
  }
  return input;
}
