// 試合の計算だけを持つ。DOM・描画・実時間に依存させず、同じ seed と入力なら同じ結果にする。
export const DT = 1 / 60;

export const RULES = {
  matchTime: 120,
  wage: 10, // 円/秒
  managerRate: 3,
  price: { guitar: 300, drum: 600, special: 1000 },
  otherRate: 0.5, // 他人の色の荷物
  badgeAt: 30, // 開始からの秒
  specialBefore: 30, // 残り秒
  orderAt: [12, 37, 62, 87], // お客さんが来る秒
  orderLead: 5, // 注文が見えてから受け取り始めるまで。ないと、たまたま持っていた人がすぐ渡して終わる
  orderWait: 20, // 見えてから帰るまで。orderLead を含む
  orderRate: 1.5, // 誰の色の荷物でも
  baseSpeed: 4.2, // マス/秒
  speed: {
    staff: { none: 1, guitar: 0.9, drum: 0.7, special: 0.7 },
    manager: { none: 0.92, guitar: 0.83, drum: 0.64, special: 0.64 },
  },
  throwRange: { guitar: 4.5, drum: 1.5, special: 1.5 },
  throwSpeed: 12,
  dashTime: 0.22,
  dashRate: 2.6,
  dashCooldown: 0.8, // 使った瞬間から
  missStun: 0.45,
  invuln: 0.8,
  knockSpeed: 6,
  knockTime: 0.15,
  dropLock: 0.6,
  throwLock: 0.4,
  spawnEvery: 3,
  maxItems: 10,
  guitarRatio: 0.7,
  beltSpeed: 2.2,
};

export const W = 17, H = 19; // 外周の壁を含む
export const R = 0.4;
export const ITEM_R = 0.3;
export const PICK_R = 0.45; // 絵の大きさに合わせ、拾える範囲だけ広げる
export const CENTER = { x: 8.5, y: 9.5 };
export const SOURCE = { x: 8.5, y: 1.5 };
export const BELT_END_Y = 7.5;
export const GUESTS = [{ x: 1.7, y: 9.5 }, { x: 15.3, y: 9.5 }]; // 荷物の届く中央から等距離
export const GUEST_R = 0.7; // 見た目で触れていれば必ず渡せる広さ
export const COUNTERS = [[1, 1], [13.5, 1], [1, 15.5], [13.5, 15.5]].map(([x, y]) => ({ x, y, w: 2.5, h: 2.5 }));

const rect = (x, y, w, h) => ({ x, y, w, h });
// 左上の棚を上下左右に写して対称にする
export const SHELVES = [rect(3, 5, 4, 1), rect(6, 3, 1, 2), rect(4, 8, 1, 3)].flatMap((s) => {
  const mx = W - s.x - s.w, my = H - s.y - s.h;
  const list = [s, rect(mx, s.y, s.w, s.h)];
  if (my !== s.y) list.push(rect(s.x, my, s.w, s.h), rect(mx, my, s.w, s.h));
  return list;
});
export const WALLS = [rect(0, 0, W, 1), rect(0, H - 1, W, 1), rect(0, 0, 1, H), rect(W - 1, 0, 1, H), ...SHELVES];

export const inRect = (o, r) => o.x >= r.x && o.x <= r.x + r.w && o.y >= r.y && o.y <= r.y + r.h;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ticks = (s) => Math.round(s / DT);

// mulberry32。状態は obj.rng に持つ
export function rand(obj) {
  let t = (obj.rng = (obj.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function touchesWall(x, y, r) {
  return WALLS.some((w) => (x - clamp(x, w.x, w.x + w.w)) ** 2 + (y - clamp(y, w.y, w.y + w.h)) ** 2 < r * r - 1e-9);
}

// 円を壁の外へ出す。深くめり込んだ壁から順に直すと、角で引っかからずに滑れる
export function pushOut(o, r) {
  o.x = clamp(o.x, 1 + r, W - 1 - r);
  o.y = clamp(o.y, 1 + r, H - 1 - r);
  for (let n = 0; n < 4; n++) {
    let depth = 1e-9, dx = 0, dy = 0;
    for (const w of SHELVES) {
      const cx = clamp(o.x, w.x, w.x + w.w), cy = clamp(o.y, w.y, w.y + w.h);
      const d = Math.hypot(o.x - cx, o.y - cy);
      let pen, px, py;
      if (d > 0) {
        pen = r - d; px = (o.x - cx) / d * pen; py = (o.y - cy) / d * pen;
      } else {
        const sides = [[w.x - r - o.x, 0], [w.x + w.w + r - o.x, 0], [0, w.y - r - o.y], [0, w.y + w.h + r - o.y]];
        [px, py] = sides.reduce((a, b) => (Math.abs(a[0] + a[1]) <= Math.abs(b[0] + b[1]) ? a : b));
        pen = Math.abs(px + py);
      }
      if (pen > depth) { depth = pen; dx = px; dy = py; }
    }
    if (!dx && !dy) return;
    o.x += dx; o.y += dy;
  }
}

export function createGame({ seed = 1, bots = 3 } = {}) {
  const game = {
    rng: seed | 0, tick: 0, time: RULES.matchTime, over: false, events: [], items: [], nextId: 1, bag: [], bagKind: 'guitar',
    order: { kind: null, side: seed & 1, until: 0 }, // side は GUESTS の番号。来るたびに入れ替わる
    badge: { state: 'none', owner: -1, x: CENTER.x, y: CENTER.y, noPick: [0, 0, 0, 0] },
    players: COUNTERS.map((c, i) => {
      const x = c.x + c.w / 2, y = c.y + c.h / 2, d = Math.hypot(CENTER.x - x, CENTER.y - y);
      return {
        index: i, bot: i >= 4 - bots, x, y, fx: (CENTER.x - x) / d, fy: (CENTER.y - y) / d, moving: false,
        money: 0, item: null, manager: false,
        dashUntil: 0, dashing: false, readyAt: 0, stunUntil: 0, invulnUntil: 0, knockUntil: 0, kx: 0, ky: 0,
        stats: { wage: 0, bonus: 0, own: 0, other: 0, special: 0, order: 0, badgeTicks: 0 },
      };
    }),
  };
  return game;
}

/** お客さんが受け取り始めるまでの秒 */
export const orderOpensIn = (game) => Math.max(0, (game.order.until - game.tick - ticks(RULES.orderWait - RULES.orderLead)) * DT);

export function speedOf(p) {
  return RULES.baseSpeed * RULES.speed[p.manager ? 'manager' : 'staff'][p.item ? p.item.kind : 'none'];
}

export function ranks(game) {
  return game.players.map((p) => 1 + game.players.filter((q) => q.money > p.money).length);
}

function newItem(game, kind, color, x, y, state) {
  const item = { id: game.nextId++, kind, color, x, y, state, owner: -1, vx: 0, vy: 0, left: 0, tx: x, ty: y, noPick: [0, 0, 0, 0] };
  game.items.push(item);
  return item;
}

function spawn(game) {
  if (game.items.length >= RULES.maxItems) return;
  if (!game.bag.length) {
    const bag = [0, 1, 2, 3];
    for (let i = 3; i > 0; i--) {
      const j = Math.floor(rand(game) * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    game.bag = bag;
    // 種類は4色1組でそろえ、色ごとの金額の運をなくす
    game.bagKind = rand(game) < RULES.guitarRatio ? 'guitar' : 'drum';
  }
  const item = newItem(game, game.bagKind, game.bag.pop(), SOURCE.x, SOURCE.y, 'belt');
  item.tx = CENTER.x + (rand(game) * 2 - 1) * 2.8;
  item.ty = CENTER.y + (rand(game) * 2 - 1) * 1.8;
}

function drop(game, thing, p) {
  const a = rand(game) * Math.PI * 2;
  thing.x = p.x + Math.cos(a) * 0.8;
  thing.y = p.y + Math.sin(a) * 0.8;
  pushOut(thing, ITEM_R);
  thing.state = 'floor';
  thing.owner = -1;
  thing.noPick[p.index] = game.tick + ticks(RULES.dropLock);
}

function hit(game, victim, by, dx, dy) {
  if (game.tick < victim.invulnUntil) return false;
  if (victim.manager) { victim.manager = false; drop(game, game.badge, victim); }
  if (victim.item) { drop(game, victim.item, victim); victim.item = null; }
  victim.invulnUntil = game.tick + ticks(RULES.invuln);
  victim.knockUntil = game.tick + ticks(RULES.knockTime);
  victim.kx = dx; victim.ky = dy;
  victim.dashing = false;
  game.events.push({ type: 'hit', victim: victim.index, by, x: victim.x, y: victim.y });
  return true;
}

function act(game, p) {
  if (p.item) {
    const item = p.item;
    p.item = null;
    item.state = 'air';
    item.x = p.x; item.y = p.y;
    item.vx = p.fx; item.vy = p.fy;
    item.left = RULES.throwRange[item.kind];
    item.thrower = p.index;
    item.noPick[p.index] = game.tick + ticks(RULES.throwLock);
    game.events.push({ type: 'throw', player: p.index });
  } else if (game.tick >= p.readyAt) {
    p.dashing = true;
    p.dashUntil = game.tick + ticks(RULES.dashTime);
    p.readyAt = game.tick + ticks(RULES.dashCooldown);
    game.events.push({ type: 'dash', player: p.index });
  }
}

function movePlayer(game, p, input, dt) {
  if (p.dashing && game.tick >= p.dashUntil) {
    p.dashing = false;
    p.stunUntil = game.tick + ticks(RULES.missStun);
  }
  p.moving = false;
  if (game.tick < p.knockUntil) {
    p.x += p.kx * RULES.knockSpeed * dt;
    p.y += p.ky * RULES.knockSpeed * dt;
  } else if (game.tick >= p.stunUntil) {
    let x = input?.x || 0, y = input?.y || 0;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    if (!p.dashing && len > 0.05) {
      const n = Math.hypot(x, y);
      p.fx = x / n; p.fy = y / n;
    }
    if (input?.action && !p.dashing) act(game, p);
    if (p.dashing) { x = p.fx * RULES.dashRate; y = p.fy * RULES.dashRate; }
    p.x += x * speedOf(p) * dt;
    p.y += y * speedOf(p) * dt;
    p.moving = x !== 0 || y !== 0;
  }
  pushOut(p, R);
}

function separate(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (d >= R * 2) return;
  const push = (R * 2 - d) / 4, nx = d ? dx / d : 1, ny = d ? dy / d : 0;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  pushOut(a, R);
  pushOut(b, R);
}

function moveItem(game, item, dt) {
  if (item.state === 'belt') {
    const tx = item.y < BELT_END_Y - 1e-9 ? SOURCE.x : item.tx, ty = item.y < BELT_END_Y - 1e-9 ? BELT_END_Y : item.ty;
    const dx = tx - item.x, dy = ty - item.y, d = Math.hypot(dx, dy), s = RULES.beltSpeed * dt;
    if (d <= s) {
      item.x = tx; item.y = ty;
      if (tx === item.tx && ty === item.ty) item.state = 'floor';
    } else {
      item.x += dx / d * s; item.y += dy / d * s;
    }
  } else if (item.state === 'air') {
    const s = Math.min(item.left, RULES.throwSpeed * dt);
    const x = item.x + item.vx * s, y = item.y + item.vy * s;
    if (touchesWall(x, y, ITEM_R)) { item.state = 'floor'; return; }
    item.x = x; item.y = y;
    item.left -= s;
    for (const p of game.players) {
      if (p.index === item.thrower || Math.hypot(p.x - x, p.y - y) >= R + ITEM_R) continue;
      if (!hit(game, p, item.thrower, item.vx, item.vy)) continue;
      // 当てた荷物をその場で相手に渡さないよう、当たった人も少し拾えなくする
      item.state = 'floor';
      item.noPick[p.index] = game.tick + ticks(RULES.dropLock);
      return;
    }
    if (item.left <= 1e-9) item.state = 'floor';
  }
}

function deliver(game, item, p, order = false) {
  const own = item.color === p.index, { x, y } = order ? GUESTS[game.order.side] : COUNTERS[p.index];
  const amount = RULES.price[item.kind] * (order ? RULES.orderRate : own || item.kind === 'special' ? 1 : RULES.otherRate);
  p.money += amount;
  p.stats[order ? 'order' : item.kind === 'special' ? 'special' : own ? 'own' : 'other'] += amount;
  if (p.item === item) p.item = null;
  game.items.splice(game.items.indexOf(item), 1);
  game.events.push({ type: 'deliver', player: p.index, amount, kind: item.kind, x: order ? x : x + 1.25, y: order ? y : y + 1.25 });
}

export function step(game, inputs, dt = DT) {
  game.events.length = 0;
  if (game.over) return;
  game.tick++;
  const t = game.tick;

  if (t === ticks(RULES.badgeAt)) {
    game.badge.state = 'floor';
    game.events.push({ type: 'badge' });
  }
  if (t === ticks(RULES.matchTime - RULES.specialBefore)) {
    newItem(game, 'special', -1, CENTER.x, CENTER.y, 'floor');
    game.events.push({ type: 'special' });
  }
  if ((t - 1) % ticks(RULES.spawnEvery) === 0) spawn(game);
  if (game.order.kind && t >= game.order.until) game.order.kind = null;
  if (RULES.orderAt.some((s) => t === ticks(s))) {
    // 店にない楽器は注文しない
    const stock = game.items.filter((o) => o.kind !== 'special');
    const kind = stock.length ? stock[Math.floor(rand(game) * stock.length)].kind : 'guitar';
    game.order = { kind, side: 1 - game.order.side, until: t + ticks(RULES.orderWait) };
    game.events.push({ type: 'order', ...GUESTS[game.order.side] });
  }

  // 同時の出来事で席の順に得をしないよう、処理を始める人を毎回ずらす
  const order = [0, 1, 2, 3].map((k) => game.players[(t + k) % 4]);
  for (const p of order) movePlayer(game, p, inputs[p.index], dt);
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) separate(game.players[i], game.players[j]);
  for (const p of order) {
    if (!p.dashing) continue;
    const q = game.players.find((o) => o !== p && t >= o.invulnUntil && Math.hypot(o.x - p.x, o.y - p.y) < R * 2 + 0.1);
    if (q && hit(game, q, p.index, p.fx, p.fy)) {
      p.dashing = false;
      // 奪った側も守る。守らないと、その場ですぐ取り返される
      p.invulnUntil = t + ticks(RULES.invuln);
    }
  }
  for (const item of game.items) moveItem(game, item, dt);

  for (const p of order) {
    const b = game.badge;
    if (b.state === 'floor' && t >= b.noPick[p.index] && Math.hypot(b.x - p.x, b.y - p.y) < R + PICK_R) {
      b.state = 'held'; b.owner = p.index; p.manager = true;
      game.events.push({ type: 'pickup', player: p.index, kind: 'badge' });
    }
    if (p.item) continue;
    // ベルト上は拾えない。拾えると、搬入口に近い上側の席だけが勝つ
    const item = game.items.find((o) => o.state === 'floor' && t >= o.noPick[p.index] && Math.hypot(o.x - p.x, o.y - p.y) < R + PICK_R);
    if (item) {
      item.state = 'held'; item.owner = p.index; p.item = item;
      game.events.push({ type: 'pickup', player: p.index, kind: item.kind });
    }
  }
  for (const p of game.players) {
    if (p.item) { p.item.x = p.x; p.item.y = p.y; }
    if (p.manager) { game.badge.x = p.x; game.badge.y = p.y; p.stats.badgeTicks++; }
  }
  if (game.order.kind && !orderOpensIn(game)) {
    // 受け取り始める瞬間に何人も待っていることがあるので、席の順でなく近い人から受け取る
    const at = GUESTS[game.order.side], far = (p) => Math.hypot(p.x - at.x, p.y - at.y);
    const [p] = order.filter((q) => q.item?.kind === game.order.kind && far(q) < R + GUEST_R).sort((a, b) => far(a) - far(b));
    if (p) {
      deliver(game, p.item, p, true);
      game.order.kind = null;
    }
  }
  for (const item of [...game.items]) {
    if (item.state === 'held') {
      const p = game.players[item.owner];
      if (inRect(p, COUNTERS[p.index])) deliver(game, item, p);
    } else if (item.state === 'floor') {
      const i = COUNTERS.findIndex((c) => inRect(item, c));
      if (i >= 0) deliver(game, item, game.players[i]);
    }
  }

  // 0.1秒ごとに支払い、金額を整数のままにする
  if (t % ticks(0.1) === 0) {
    for (const p of game.players) {
      const base = RULES.wage / 10;
      const bonus = p.manager ? base * (RULES.managerRate - 1) : 0;
      p.money += base + bonus;
      p.stats.wage += base;
      p.stats.bonus += bonus;
    }
  }

  game.time = Math.max(0, RULES.matchTime - t * DT);
  if (t >= ticks(RULES.matchTime)) {
    game.time = 0;
    game.over = true;
    game.events.push({ type: 'end' });
  }
}
