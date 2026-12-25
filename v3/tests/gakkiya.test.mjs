// 楽器屋バイトの試合の計算と対戦の進行。node tests/gakkiya.test.mjs
import assert from 'node:assert/strict';
import * as S from '../assets/gakkiya/sim.js';
import { botInput, createMemory } from '../assets/gakkiya/bot.js';
import { Session, pack, unpack } from '../assets/gakkiya/session.js';

const wire = (v) => JSON.parse(JSON.stringify(v));

// 送って戻しても、続きがほぼ同じになる
{
  const g = S.createGame({ seed: 7, bots: 4 });
  const mem = [0, 1, 2, 3].map((i) => createMemory(i + 1, 'normal'));
  let biggest = 0;
  for (let t = 0; t < 7200; t++) {
    S.step(g, mem.map((m, i) => botInput(g, i, m)));
    if (t % 50) continue;
    const a = wire(pack(g));
    biggest = Math.max(biggest, JSON.stringify(a).length);
    assert.deepEqual(pack(unpack(a)), a);
    const h = unpack(a);
    h.players.forEach((p) => assert.ok(!p.item || h.items.includes(p.item)));
  }
  assert.ok(biggest < 3000, `状況が大きすぎる: ${biggest}`);
}

/**
 * 遅れと欠落のある回線で1試合。lag = 片道の1/60秒, loss = 欠ける割合, every = 送る間隔, swap = ホストが抜ける時刻
 * 自分の画面と、ホストの正しい位置とのずれも測る
 */
function match({ lag, loss, every, swap = 0, humans = 3, seed = 5 }) {
  const rng = { rng: seed }, seats = [0, 1, 2, 3].map((i) => i < humans);
  const list = [0, 1, 2].slice(0, humans).map((me) => new Session({ me, seed, level: 'normal', humans: seats }));
  const mem = list.map((_, i) => createMemory(90 + i, 'normal'));
  let gone = -1, queue = [], worst = 0, n = 0;
  const events = list.map(() => []);
  list.forEach((s) => s.setHost(0, 1));
  list[0].begin();
  for (; n < 9000 && !list.every((s, i) => i === gone || s.game?.over); n++) {
    if (swap && n === swap) {
      gone = 0;
      list.forEach((s, i) => { if (i) { s.away = [true, false, false, false]; s.setHost(1, 2); } });
    }
    list.forEach((s, i) => {
      if (i === gone) return;
      const input = s.game ? botInput(s.game, i, mem[i]) : { x: 0, y: 0, action: false };
      events[i].push(...s.tick(input));
      if ((n + i) % every) return;
      const data = s.packet(every > 5);
      if (!data) return;
      const to = s.isHost ? list.map((_, k) => k).filter((k) => k !== i && k !== gone) : [s.host];
      for (const k of to) if (S.rand(rng) >= loss) queue.push({ at: n + lag, to: k, from: i, data: wire(data) });
    });
    const due = queue.filter((q) => q.at <= n);
    queue = queue.filter((q) => q.at > n);
    for (const q of due) if (q.to !== gone) events[q.to].push(...list[q.to].receive(q.from, q.data));
    if (n % 60 === 0 && list[2]?.off) worst = Math.max(worst, ...list[2].off.map((o) => Math.hypot(o.x, o.y)));
  }
  return { list, n, gone, events, worst };
}

for (const [name, opt] of Object.entries({
  '直接': { lag: 3, loss: 0.05, every: 3 },
  '経由': { lag: 20, loss: 0, every: 15 },
  '直接・引き継ぎ': { lag: 3, loss: 0.05, every: 3, swap: 3000 },
})) {
  const m = match(opt), left = m.list.filter((_, i) => i !== m.gone);
  assert.ok(left.every((s) => s.game.over), `${name}: 終わらない`);
  const money = left.map((s) => s.game.players.map((p) => p.money));
  money.forEach((v) => assert.deepEqual(v, money[0], `${name}: 金額が一致しない`));
  // 全員が自分の操作で稼げている（操作が届いている）
  const wage = S.RULES.wage * S.RULES.matchTime;
  left.forEach((s) => assert.ok(money[0][s.me] > wage + 300, `${name}: 席${s.me}の操作が届いていない ${money[0]}`));
  // 配達の表示は、欠けず重ならず届く
  if (m.gone < 0) m.events.forEach((e) => assert.deepEqual(e.map((v) => v.id), m.events[0].map((v) => v.id), `${name}: 出来事が欠けた`));
  console.log(`${name}: ${m.n}/60秒 ${money[0].join(' ')} 最大のずれ ${m.worst.toFixed(2)}`);
}

// 部員が途中で消えたら CPU が代わる
{
  const host = new Session({ me: 0, seed: 3, level: 'normal', humans: [true, true, false, false] });
  host.setHost(0, 1); host.begin();
  while (!host.game.over) host.tick({ x: 0, y: 0, action: false });
  assert.ok(host.game.players[1].money > 1500);
  assert.equal(host.game.players[0].money, 1200);
}

// 壊れたデータや、ホスト以外からの状況では変わらない
{
  const s = new Session({ me: 1, seed: 3, level: 'normal', humans: [true, true, true, false] });
  s.setHost(0, 1);
  for (const bad of [null, 1, {}, { e: 1, t: 's' }, { e: 1, t: 's', g: [], v: [] }, { e: 1, t: 'i', l: [], n: 1 }]) assert.deepEqual(s.receive(0, bad), []);
  assert.equal(s.game, null);
  const h = new Session({ me: 0, seed: 3, level: 'normal', humans: [true, true, true, false] });
  h.setHost(0, 1); h.begin();
  s.receive(2, wire(h.packet()));
  assert.equal(s.game, null);
  s.receive(0, wire(h.packet()));
  assert.ok(s.game);
  // 入力の細工（数でない・大きすぎる）は効かない
  h.receive(1, { e: 1, t: 'i', k: 1, n: 5, l: [['a', 1e9, 1], [null, NaN, 0]] });
  for (let i = 0; i < 400; i++) h.tick({ x: 0, y: 0, action: false });
  assert.ok(h.game.players.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
}
console.log('ok');
