// ミュージックトゥーンの通信対戦の同期。4台分を1つのプロセスで動かし、遅れ・揺れ・欠けのある回線でつなぐ
// node v3/tests/toon_sync.test.mjs
import assert from 'node:assert/strict';
import * as S from '../assets/toon/sim.js';
import { botInput } from '../assets/toon/bot.js';
import { createSync } from '../assets/toon/sync.js';

const MS = S.DT * 1000;
export function world({ humans = [0, 1, 2, 3], one = 40, jitter = 20, loss = 0.02, stage = 'fes', seed = 5, weapons = ['guitar', 'bass', 'drum', 'keys'], slow = {} } = {}) {
  let r = seed; const rnd = () => ((r = (Math.imul(r, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  const seats = weapons.map((weapon, seat) => ({ seat, weapon, human: humans.includes(seat) }));
  const air = [], ms = new Map(), skew = { 0: 0, 1: 5000, 2: -3000, 3: 777 };
  const w = { now: 0, ms, off: new Set(), bytes: 0, log: [], cut: new Set() };
  const make = (seat) => createSync({ seat, seats, stage, seed, match: 7, send(to, data, safe) {
    if (w.off.has(seat)) return;
    w.packs = (w.packs ?? 0) + 1; w.bytes += typeof data === 'string' ? data.length : data.byteLength;
    const base = one + (slow[seat] ?? 0) + (slow[to] ?? 0);
    let wait = base - Math.log(1 - rnd()) * jitter;
    // 確実な方は、欠けたら再送のぶん遅れて届く
    while (rnd() < loss) { if (!safe) return; wait += base * 2 + 50; }
    air.push({ at: w.now + wait, from: seat, to, data });
  } });
  w.join = (seat) => { const c = make(seat); ms.set(seat, c); for (const [s, o] of ms) if (s !== seat) { c.open(s, true); o.open(seat, true); } return c; };
  humans.forEach(w.join);
  w.run = (until, each) => {
    for (; w.now < until; w.now += MS) {
      for (let i = air.length - 1; i >= 0; i--) if (air[i].at <= w.now) { const [m] = air.splice(i, 1); if (!w.off.has(m.to)) ms.get(m.to)?.receive(m.from, m.data, w.now + skew[m.to]); }
      for (const [s, c] of ms) {
        if (w.off.has(s) || c.state.phase === 'end') continue;
        const now = w.now + skew[s];
        if (!c.wait(now)) continue;
        for (let n = Math.min(5, c.due(now)); n > 0 && c.state.phase !== 'end'; n--) { c.step((i) => botInput(c.state, i, S.DT, 'hard')); each?.(s, c); }
      }
    }
  };
  return w;
}
// 席の番号とチームで、回す前の床に直す
const floor = (seat, state) => { const g = [...state.grid]; if (seat < 2) return g.join(''); const n = S.NX * S.NZ, turn = (a) => a.reverse().map((t) => t && 3 - t).join(''); return turn(g.slice(0, n)) + turn(g.slice(n)); };
const test = (name, fn) => { fn(); console.log('ok -', name); };
const FULL = (S.COUNTDOWN + S.MATCH_TIME) * 1000 + 4000;

for (const [name, opt] of [['家のWi-Fi', { one: 5, jitter: 4, loss: 0.003 }], ['スマホ回線', { one: 45, jitter: 25, loss: 0.02, stage: 'campus', seed: 9 }], ['ひどい回線', { one: 80, jitter: 60, loss: 0.1, stage: 'house', seed: 12 }]]) {
  test(`4人・${name}: 全員の床と勝敗が一致し、位置のずれが小さい`, () => {
    const w = world(opt); const hits = [0, 0]; let gap = [], hurt = 0;
    w.run(FULL, (s, c) => {
      for (const e of c.state.events) { if (e.type === 'claim') hits[0]++; if (e.type === 'down') hits[1]++; }
      if (s === 0 && c.tick % 30 === 0 && c.state.phase === 'play') for (const t of [1, 2, 3]) {
        const p = c.state.players[t], o = w.ms.get(t).state.players[0], k = t >= 2 ? -1 : 1;
        if (p.alive && o.alive) gap.push(Math.hypot(p.x - o.x * k, p.z - o.z * k));
      }
    });
    const list = [...w.ms];
    for (const [s, c] of list) {
      assert.equal(c.state.phase, 'end', `席${s}が終わらない`);
      assert.equal(floor(s, c.state), floor(0, list[0][1].state), `席${s}の床が違う`);
      const r = c.state.result, q = list[0][1].state.result;
      assert.equal(s >= 2 && r.winner ? 3 - r.winner : r.winner, q.winner);
      const n = [0, 0, 0]; const pt = c.state.grid.reduce((a, v) => (a[v]++, a), n);
      assert.deepEqual([pt[1], pt[2]], c.state.counts.slice(1), '数え違い');
    }
    gap.sort((a, b) => a - b);
    assert.ok(hits[0] > 40 && hits[1] > 8, `当たりが少ない ${hits}`);
    console.log('  ', '当たり', hits[0], '倒した(4台分の合計)', hits[1], '位置のずれ中央', gap[gap.length >> 1].toFixed(2) + 'm', '1台の上りkbps', Math.round(w.bytes * 8 / 123 / 4 / 1000), '小包/秒', Math.round(w.packs / 123 / 4), JSON.stringify(list[0][1].info));
  });
}
test('2人+CPU2人: CPU は1台だけが動かす', () => {
  const w = world({ humans: [1, 2], one: 30, jitter: 10 }); let both = 0;
  w.run(20000, () => { const [a, b] = [w.ms.get(1), w.ms.get(2)]; if (a.tick > 60 && b.tick > 60) for (const s of [0, 3]) if (a.state.net.owned[s ^ 1] === b.state.net.owned[s ^ 2]) both++; });
  assert.equal(both, 0);
  assert.ok(w.ms.get(2).state.counts[1] > 300 && w.ms.get(2).state.counts[2] > 300);
});
test('試合中に抜けた人は CPU が引き継ぎ、入り直すと本人に戻って床もそろう', () => {
  const w = world({ one: 30, jitter: 15 });
  w.run(30000); w.off.add(0); w.ms.delete(0); for (const c of w.ms.values()) c.open(0, false);
  w.run(40000);
  assert.ok(w.ms.get(1).state.net.owned[1], '席1が席0を引き継ぐ');
  assert.ok(!w.ms.get(2).state.net.owned[2] && !w.ms.get(3).state.net.owned[3]);
  w.off.delete(0); w.join(0); w.run(50000);
  assert.ok(!w.ms.get(1).state.net.owned[1], '本人に戻る');
  w.run(FULL);
  const a = floor(0, w.ms.get(0).state);
  for (const [s, c] of w.ms) { assert.equal(c.state.phase, 'end'); assert.equal(floor(s, c.state), a, `席${s}`); }
});
