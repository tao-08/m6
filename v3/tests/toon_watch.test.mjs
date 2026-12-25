// スプラッシュトゥーンの観戦の受け渡し。node tests/toon_watch.test.mjs
import assert from 'node:assert/strict';
import * as S from '../assets/toon/sim.js';
import { createSync } from '../assets/toon/sync.js';
import { packGrid, unpackGrid, applySnapshot } from '../assets/toon/watch.js';

const grid = Uint8Array.from({ length: 103 }, (_, i) => i % 3), back = new Uint8Array(103);
const counts = unpackGrid(packGrid(grid), back);
assert.deepEqual(back, grid);
assert.equal(counts.reduce((a, b) => a + b), 103);

// どの席の端末が作っても、観戦する側では席の順で同じ向きになる
const seats = [0, 1, 2, 3].map((seat) => ({ seat, weapon: 'guitar', human: seat === 0 || seat === 2 }));
const snaps = [0, 2].map((seat) => {
  const sync = createSync({ seat, seats, stage: 'fes', seed: 3, match: 1, send: () => {} });
  const me = sync.state.players[0];
  Object.assign(me, { x: seat ? -2 : 2, z: seat ? -5 : 5 });
  sync.state.grid[0] = 1;
  sync.state.counts = [sync.state.grid.length - 1, 1, 0];
  return sync.snapshot();
});
const view = S.createMatch({ seed: 3, stage: 'fes', weapons: ['guitar', 'guitar', 'guitar', 'guitar'] }), memo = {};
applySnapshot(view, snaps[0], memo, 0);
assert.deepEqual([view.players[0].x, view.players[0].z, view.grid[0], view.counts[1]], [2, 5, 1, 1]);
applySnapshot(view, snaps[1], {}, 0);
assert.deepEqual([view.players[2].x, view.players[2].z, view.counts[2]], [2, 5, 1]); // 席2の端末は180度回して持っている
assert.equal(view.grid.filter((v) => v === 2).length, 1);
assert.ok(JSON.stringify(snaps[0]).length < 30000);
console.log('ok');
