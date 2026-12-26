// クレーンゲームの物理演算（assets/crane/sim.js）のテスト: node v3/tests/crane.test.mjs
import assert from 'node:assert/strict';
import { PRIZES } from '../assets/crane/prizes.js';
import { readFileSync } from 'node:fs';
import { load, createSim as create, random, W, D, HOLE, HOME, REACH, LIP, TOP } from '../assets/crane/sim.js';

await load();

// 景品の組と数は lib/crane.php から読み、選び方は crane_lineup と同じ決まりを乱数の種でまねる
const php = readFileSync(new URL('../lib/crane.php', import.meta.url), 'utf8');
const groups = [...php.match(/CRANE_GROUPS = \[(.*?)\];/)[1].matchAll(/'(\w+)' => (\d+)/g)];
const kinds = [...php.matchAll(/^\s*'(\w+)'\s+=> \[\d+, '(\w+)', [.\d]+\],/gm)];
function lineup(seed) {
  const rnd = random(seed * 7919 + 1);
  return groups.flatMap(([, group, count]) => {
    const pool = kinds.filter((k) => k[2] === group).flatMap((k) => [k[1], k[1]]);
    return Array.from({ length: Number(count) }, () => pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  });
}
const createSim = (seed) => create(seed, lineup(seed));
assert.deepEqual(kinds.map((k) => k[1]).sort(), Object.keys(PRIZES).sort());

const clamp = (v) => Math.max(-1, Math.min(1, v));
const inReach = (s) => assert.ok(Math.abs(s.pos.x) <= REACH.x && Math.abs(s.pos.z) <= REACH.z, `アームが範囲外 ${s.pos.x} ${s.pos.z}`);
const snapshot = (s) => JSON.stringify([s.pos, s.prizes.map((p) => [p.id, p.body.translation()])]);
function step(s) {
  const won = s.step();
  inReach(s);
  return won;
}

// 始めは、取り出し口にも箱の外にも景品がない
for (const seed of [1, 2, 3, 42, 1000]) {
  const s = createSim(seed);
  assert.deepEqual(s.prizes.map((p) => p.id).sort(), lineup(seed).sort());
  for (const { id, body } of s.prizes) {
    const t = body.translation();
    assert.ok(!(t.x < HOLE.x && t.z > HOLE.z && t.y < LIP), `seed ${seed}: ${id} が取り出し口にある`);
    assert.ok(Math.abs(t.x) <= W + .1 && Math.abs(t.z) <= D + .1 && t.y >= 0 && t.y < 3, `seed ${seed}: ${id} が箱の外`);
  }
  s.free();
}

// 1回下ろすと、順に動いて元の場所へ戻る
{
  const s = createSim(7);
  const seen = ['aim'];
  s.drop();
  for (let k = 0; k < 2000; k++) {
    if (s.phase !== seen.at(-1)) seen.push(s.phase);
    if (seen.length > 1 && s.phase === 'aim') break;
    step(s);
  }
  assert.deepEqual(seen, ['aim', 'down', 'close', 'up', 'back', 'open', 'aim']);
  assert.ok(Math.abs(s.pos.x - HOME.x) < 1e-9 && Math.abs(s.pos.z - HOME.z) < 1e-9);
  s.free();
}

// 端まで押し続けても、アームは範囲から出ない
{
  const s = createSim(8);
  for (const [x, z] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    Object.assign(s.input, { x, z });
    for (let k = 0; k < 200; k++) step(s);
  }
  s.free();
}

// 壁ぎわでも、途中で止まらずに下りる
for (const [x, z] of [[1, 0], [1, -1], [1, 1], [0, -1], [-1, -1], [-1, 0]]) {
  const s = createSim(9);
  Object.assign(s.input, { x, z });
  for (let k = 0; k < 150; k++) step(s);
  Object.assign(s.input, { x: 0, z: 0 });
  s.drop();
  while (s.phase === 'down') step(s);
  const pile = Math.max(0, ...s.prizes.map((p) => p.body.translation())
    .filter((t) => Math.hypot(t.x - s.pos.x, t.z - s.pos.z) < .9).map((t) => t.y));
  assert.ok(s.pos.y < pile + .95, `壁ぎわ ${x},${z} の途中で止まった: ${s.pos.y}`);
  s.free();
}

// 爪の1本が景品に当たっても、止まらずに下まで下りる
for (const yaw of [30, 150, 270]) {
  const s = create(3, ['dice']);
  Object.assign(s.input, { x: 1, z: -.4 });
  for (let k = 0; k < 70; k++) step(s);
  Object.assign(s.input, { x: 0, z: 0 });
  for (let k = 0; k < 30; k++) step(s);
  const a = (yaw * Math.PI) / 180;
  s.prizes[0].body.setTranslation({ x: s.pos.x + Math.cos(a) * .45, y: .2, z: s.pos.z + Math.sin(a) * .45 }, true);
  s.drop();
  while (s.phase === 'down') step(s);
  assert.ok(s.pos.y < .8, `爪が景品に当たって途中で止まった: ${s.pos.y}`);
  s.free();
}

// 同じ乱数の種と同じ操作なら、同じ結果になる
{
  const play = () => {
    const s = createSim(123);
    Object.assign(s.input, { x: 1, z: -.5 });
    for (let k = 0; k < 90; k++) step(s);
    Object.assign(s.input, { x: 0, z: 0 });
    for (let k = 0; k < 30; k++) step(s);
    s.drop();
    for (let k = 0; k < 600; k++) step(s);
    const out = snapshot(s);
    s.free();
    return out;
  };
  assert.equal(play(), play());
}

// 上にある景品を狙う簡単な操作で、ほどほどに取れる（簡単すぎず、難しすぎない）
{
  let tries = 0;
  let got = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const s = createSim(seed);
    for (let t = 0; t < 5; t++) {
      const target = s.prizes
        .filter((p) => Math.abs(p.body.translation().x) < 1.15 && Math.abs(p.body.translation().z) < .75)
        .sort((a, b) => b.body.translation().y - a.body.translation().y)[seed % 3];
      for (let k = 0; k < 600; k++) {
        const q = target.body.translation();
        const [x, z] = [q.x - s.pos.x, q.z - s.pos.z];
        if (Math.hypot(x, z) < .02 && Math.hypot(s.vel.x, s.vel.z) < .1) break;
        Object.assign(s.input, { x: clamp(x * 4), z: clamp(z * 4) });
        step(s);
      }
      Object.assign(s.input, { x: 0, z: 0 });
      s.drop();
      let k = 0;
      do got += step(s).length; while (s.phase !== 'aim' && k++ < 2000);
      tries++;
    }
    s.free();
  }
  const rate = got / tries;
  console.log(`取れた割合 ${got}/${tries}`);
  assert.ok(rate > .15 && rate < .75, `取れる割合が範囲外: ${rate}`);
}

// 開いた爪に景品が引っかかっても、次の回までに落ちる
{
  const s = createSim(5);
  const p = s.prizes[0];
  s.drop();
  let k = 0;
  while (s.phase !== 'open' && k++ < 2000) step(s);
  const hold = { x: s.pos.x, y: TOP - .5, z: s.pos.z };
  while (s.phase === 'open' && s.time < .6) {
    p.body.setTranslation(hold, true);
    p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    step(s);
  }
  while (s.phase !== 'aim' && k++ < 2000) step(s);
  assert.ok(!s.prizes.includes(p) || p.body.translation().y < TOP - 1, '景品が爪に残っている');
  assert.ok(!p.loose);
  s.free();
}

console.log('すべて成功');
