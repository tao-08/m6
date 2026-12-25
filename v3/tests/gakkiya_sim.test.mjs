import assert from 'node:assert/strict';
import { RULES, DT, W, H, R, COUNTERS, GUESTS, CENTER, createGame, step, speedOf, ranks, touchesWall } from '../assets/gakkiya/sim.js';
import { botInput, createMemory } from '../assets/gakkiya/bot.js';

const idle = () => [null, null, null, null];
const run = (g, n, inputs = idle()) => { for (let k = 0; k < n; k++) step(g, inputs, DT); };
const act = (g, i, x = 0, y = 0) => { const inputs = idle(); inputs[i] = { x, y, action: true }; step(g, inputs, DT); };
// 供給を止めて、広場に人を置いた状態を作る
function quiet() {
  const g = createGame({ seed: 1 });
  run(g, 1);
  g.items.length = 0;
  g.items.push = function (...a) { return a[0].state === 'belt' ? this.length : Array.prototype.push.apply(this, a); };
  return g;
}
const put = (p, x, y) => Object.assign(p, { x, y });
function give(g, i, kind = 'guitar', color = i) {
  const p = g.players[i];
  const item = { id: g.nextId++, kind, color, x: p.x, y: p.y, state: 'held', owner: i, noPick: [0, 0, 0, 0] };
  Array.prototype.push.call(g.items, item);
  p.item = item;
  return item;
}
function crown(g, i) {
  Object.assign(g.badge, { state: 'held', owner: i });
  g.players[i].manager = true;
}

// 時給と3倍
{
  const g = createGame({ seed: 1 });
  crown(g, 1);
  run(g, 600);
  assert.equal(g.players[0].money, 100);
  assert.equal(g.players[1].money, 300);
}

// 自分と他人の荷物、特注品
for (const [kind, color, pay] of [['guitar', 0, 300], ['drum', 0, 600], ['guitar', 1, 150], ['drum', 1, 300], ['special', -1, 1000]]) {
  const g = quiet();
  give(g, 0, kind, color);
  put(g.players[0], 2, 2);
  run(g, 1);
  assert.equal(g.players[0].money - g.players[0].stats.wage, pay, `${kind} ${color}`);
  assert.equal(g.items.length, 0);
}
// 他人のカウンターへ持って入っても何も起きない
{
  const g = quiet();
  give(g, 0);
  put(g.players[1], 8.5, 9.5);
  put(g.players[0], 14.5, 2);
  run(g, 1);
  assert.ok(g.players[0].item);
  assert.equal(g.players[1].stats.other, 0);
}
{
  const g = createGame({ seed: 1 });
  run(g, (RULES.matchTime - RULES.specialBefore) / DT - 1);
  assert.ok(!g.items.some((o) => o.kind === 'special'));
  run(g, 1);
  assert.ok(g.events.some((e) => e.type === 'special'));
}

// 体当たりで証と荷物を両方落とす、無敵、落とした本人の待ち時間
{
  const g = quiet();
  const [a, b] = g.players;
  put(a, 7, 9.5); put(b, 8.5, 9.5);
  give(g, 1, 'drum');
  crown(g, 1);
  act(g, 0, 1, 0);
  for (let k = 0; k < 20 && b.item; k++) run(g, 1);
  assert.equal(b.item, null);
  assert.equal(b.manager, false);
  assert.equal(g.badge.state === 'floor' || g.badge.owner === 0, true);
  assert.ok(b.invulnUntil > g.tick);
  assert.equal(a.dashing, false);
  assert.ok(g.items[0].noPick[1] > g.tick);
  // 無敵中は当たらない
  const before = b.invulnUntil;
  a.readyAt = 0; a.item = null;
  g.items.length = 0;
  put(a, b.x - 1.2, b.y);
  act(g, 0, 1, 0);
  run(g, 20);
  assert.equal(b.invulnUntil, before);
}
// 外すと動けない
{
  const g = quiet();
  const a = g.players[0];
  put(a, 6, 7);
  act(g, 0, 1, 0);
  run(g, 14);
  const x = a.x, inputs = idle();
  inputs[0] = { x: 1, y: 0 };
  run(g, 10, inputs);
  assert.equal(a.x, x);
}

// 投げてカウンターで得点（最後に触れた人でなくカウンターの主）
{
  const g = quiet();
  put(g.players[0], 6, 2);
  give(g, 0, 'guitar', 0);
  act(g, 0, -1, 0);
  run(g, 40);
  assert.equal(g.players[0].stats.own, 300);
  put(g.players[0], 8.5, 12);
  put(g.players[2], 6, 2);
  give(g, 2, 'guitar', 0);
  act(g, 2, -1, 0);
  run(g, 40);
  assert.equal(g.players[0].stats.own, 600);
}
// 飛んできた荷物に当たると落とし、荷物はその場に残る
{
  const g = quiet();
  put(g.players[0], 6, 9.5); put(g.players[1], 9, 9.5);
  const thrown = give(g, 0);
  const held = give(g, 1, 'drum');
  act(g, 0, 1, 0);
  run(g, 30);
  assert.equal(held.owner === 1 && g.players[1].item === held, false);
  assert.ok(g.players[1].invulnUntil > 0);
  assert.ok(thrown.x < 9.5);
}

// 証は投げられない
{
  const g = quiet();
  put(g.players[0], 8.5, 9.5);
  crown(g, 0);
  act(g, 0, 1, 0);
  assert.equal(g.players[0].manager, true);
  assert.equal(g.players[0].dashing, true);
}

// 壁を抜けない
{
  const g = createGame({ seed: 3 });
  let dir = idle();
  for (let k = 0; k < 7200; k++) {
    if (k % 40 === 0) dir = g.players.map((_, i) => ({ x: Math.cos(k * 7 + i * 3), y: Math.sin(k * 5 + i), action: k % 80 === 0 }));
    step(g, dir.map((d) => ({ ...d, action: d.action && k % 40 === 0 })), DT);
    for (const p of g.players) assert.ok(!touchesWall(p.x, p.y, R - 0.02), `player in wall ${p.x},${p.y}`);
    for (const o of g.items) assert.ok(!touchesWall(o.x, o.y, 0.27), `item in wall ${o.x},${o.y}`);
  }
}

// 速さの表
{
  const p = { manager: false, item: null };
  for (const [manager, kind, rate] of [[false, null, 1], [false, 'guitar', 0.9], [false, 'drum', 0.7], [false, 'special', 0.7], [true, null, 0.92], [true, 'guitar', 0.83], [true, 'drum', 0.64]]) {
    p.manager = manager; p.item = kind && { kind };
    assert.equal(speedOf(p), 4.2 * rate);
  }
}

// bot の試合。決定性、範囲、固着、終了後
function match(seed) {
  const g = createGame({ seed, bots: 4 });
  const mem = ['delivery', 'tackle', 'badge', 'normal'].map((s, i) => createMemory(seed * 31 + i, s));
  const mark = g.players.map((p) => ({ x: p.x, y: p.y, tick: 0 }));
  while (!g.over) {
    step(g, mem.map((m, i) => botInput(g, i, m)), DT);
    assert.ok(g.items.length <= RULES.maxItems + 1);
    g.players.forEach((p, i) => {
      assert.ok(Number.isFinite(p.x + p.y + p.money));
      assert.ok(p.x > 1 && p.x < W - 1 && p.y > 1 && p.y < H - 1);
      if (Math.hypot(p.x - mark[i].x, p.y - mark[i].y) > 1) Object.assign(mark[i], { x: p.x, y: p.y, tick: g.tick });
      assert.ok(g.tick - mark[i].tick < 600, `seed ${seed} seat ${i} stuck at ${p.x},${p.y}`);
    });
  }
  return g;
}
for (let seed = 1; seed <= 8; seed++) match(seed);
{
  const a = match(5), b = match(5);
  assert.deepEqual(a, b);
  const frozen = JSON.stringify({ ...a, events: [] });
  run(a, 100, [{ x: 1, y: 0, action: true }, null, null, null]);
  assert.equal(JSON.stringify(a), frozen);
  a.players.forEach((p, i) => { p.money = [5, 9, 9, 1][i]; });
  assert.deepEqual(ranks(a), [3, 1, 1, 4]);
}
// ベルト上の荷物は拾えない
{
  const g = createGame({ seed: 1 });
  put(g.players[0], 8.5, 1.5);
  run(g, 30);
  assert.equal(g.items[0].state, 'belt');
  assert.equal(g.players[0].item, null);
}
// 注文: 左右に2回ずつ、20秒で帰る。注文の楽器だけ、誰の荷物でも1.5倍で、先に触れた1人だけ
{
  const g = createGame({ seed: 4 }), sides = [];
  while (!g.over) {
    run(g, 1);
    if (g.events.some((e) => e.type === 'order')) {
      sides.push(g.order.side);
      assert.ok(g.items.some((o) => o.kind === g.order.kind));
      run(g, RULES.orderWait / DT - 1);
      assert.ok(g.order.kind);
      run(g, 1);
      assert.equal(g.order.kind, null);
    }
  }
  assert.equal(sides.length, 4);
  sides.forEach((s, i) => assert.equal(s, i % 2 ? 1 - sides[0] : sides[0]));
}
for (const side of [0, 1]) {
  const g = quiet(), [a, b] = g.players;
  const openAt = g.tick + 10;
  g.order = { kind: 'drum', side, until: openAt + (RULES.orderWait - RULES.orderLead) / DT };
  give(g, 0, 'guitar', 0);
  put(a, GUESTS[side].x, GUESTS[side].y);
  run(g, 1);
  assert.ok(a.item && g.order.kind);
  g.items.length = 0; a.item = null;
  give(g, 0, 'drum', 1); give(g, 1, 'drum', 1);
  // 受け取り始めるまでは渡せない。同時なら近い人
  while (g.tick < openAt) {
    assert.ok(g.order.kind);
    put(a, GUESTS[side].x, GUESTS[side].y + 0.8); put(b, GUESTS[side].x, GUESTS[side].y);
    run(g, 1);
  }
  assert.deepEqual([a.stats.order, b.stats.order], [0, 900]);
  assert.equal(g.order.kind, null);
  assert.equal(g.items.length, 1);
}
// CPU も、間に合うならお客さんへ運ぶ
for (const level of ['easy', 'normal', 'hard']) {
  const g = quiet(), m = createMemory(1, 'normal', level);
  put(g.players[0], CENTER.x, CENTER.y);
  give(g, 0, 'drum', 1);
  g.order = { kind: 'drum', side: 0, until: 1200 };
  for (let i = 0; i < 900 && g.order.kind; i++) step(g, [botInput(g, 0, m), {}, {}, {}], DT);
  assert.equal(g.players[0].stats.order, 900, level);
}
// 隅で動かない店長にも、離れた CPU が奪いに来る
for (const level of ['easy', 'normal', 'hard']) {
  const g = quiet(), m = createMemory(1, 'normal', level);
  put(g.players[0], 1 + R, H - 1 - R); put(g.players[1], 15.5, 1.5);
  crown(g, 0);
  for (let i = 0; i < 25 / DT && g.players[0].manager; i++) step(g, [{}, botInput(g, 1, m), {}, {}], DT);
  assert.equal(g.players[0].manager, false, level);
}
assert.ok(Math.abs(GUESTS[0].x + GUESTS[1].x - CENTER.x * 2) < 1e-9);
// カウンターは中央から同じ距離
assert.equal(new Set(COUNTERS.map((c) => Math.hypot(c.x + c.w / 2 - CENTER.x, c.y + c.h / 2 - CENTER.y).toFixed(6))).size, 1);

console.log('ok');
