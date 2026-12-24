import assert from 'node:assert/strict';
import * as S from '../assets/toon/sim.js';
import { botInput } from '../assets/toon/bot.js';
import { STAGES, STAGE_IDS as ALL_STAGES } from '../assets/toon/stages.js';
import { noteGeometry } from '../assets/toon/notes.js';
import { parse, place as placeButton } from '../assets/toon/layout.js';

// node v3/tests/toon.test.mjs [ステージid…] [試験名の一部…]。-語 はその試験を除く。引数なしで全部
const args = process.argv.slice(2);
const picked = args.filter((a) => ALL_STAGES.includes(a));
const STAGE_IDS = picked.length ? picked : ALL_STAGES;
const names = args.filter((a) => !ALL_STAGES.includes(a) && a[0] !== '-');
const skips = args.filter((a) => a[0] === '-').map((a) => a.slice(1));
const test = (name, fn) => {
  if ((names.length && !names.some((n) => name.includes(n))) || skips.some((n) => name.includes(n))) return;
  fn();
  console.log('ok -', name);
};
const run = (state, seconds, inputs) => {
  for (let i = 0; i < Math.round(seconds / S.DT); i++) S.step(state, typeof inputs === 'function' ? inputs(state) : inputs);
};
const playing = (opts) => {
  const s = S.createMatch(opts);
  run(s, S.COUNTDOWN, []);
  assert.equal(s.phase, 'play');
  for (const p of s.players) p.invuln = 0;
  return s;
};
const place = (p, x, z, y = 0) => Object.assign(p, { x, y, z, px: x, py: y, pz: z, vx: 0, vy: 0, vz: 0, hp: 100, invuln: 0 });
// seconds 押してから1刻み離す。キーボードは離して撃ち、他の武器は押している間に撃つ
const pull = (s, seconds, input) => {
  run(s, seconds, [input]);
  run(s, S.DT, [{ ...input, fire: false }]);
};
const shots = (s, seconds, inputs) => {
  const list = [];
  for (let i = 0; i < Math.round(seconds / S.DT); i++) { S.step(s, inputs); list.push(...s.events.filter((e) => e.type === 'shot')); }
  return list;
};
const painted = (s, x, z) => s.grid[S.cellIndex(x, z)];
const solo = (weapon, x = 0, z = -18) => {
  const s = playing({ weapons: [weapon, weapon, weapon, weapon] });
  place(s.players[0], x, z);
  return s;
};
const recount = (s) => {
  const c = [0, 0, 0];
  for (let i = 0; i < s.grid.length; i++) if (STAGES[s.stage].paintable[i]) c[s.grid[i]]++; else assert.equal(s.grid[i], 0);
  return c;
};
const inSolid = (s, p) => STAGES[s.stage].boxes.some((b) => p.y < b.h - 0.06
  && Math.hypot(p.x - Math.max(b.x0, Math.min(b.x1, p.x)), p.z - Math.max(b.z0, Math.min(b.z1, p.z))) < S.RADIUS - 0.02);
const bots = (s) => s.players.map((p) => botInput(s, p.index, S.DT));

test('音符は400三角形以下で、最大寸法1・中心が原点', () => {
  for (const kind of ['eighth', 'half', 'sixteenth']) {
    const g = noteGeometry(kind);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    assert(g.attributes.position.count / 3 <= 400, kind + ' ' + g.attributes.position.count / 3);
    assert(Math.abs(Math.max(max.x - min.x, max.y - min.y) - 1) < 1e-6 && Math.abs(max.x + min.x) < 1e-6, kind);
  }
});

test('どのステージも点対称で、台と壁が足り、高さと復活地点が正しい', () => {
  for (const id of STAGE_IDS) {
    const { boxes } = STAGES[id];
    for (const b of boxes) {
      assert(boxes.some((o) => o.x0 === -b.x1 && o.x1 === -b.x0 && o.z0 === -b.z1 && o.z1 === -b.z0 && o.h === b.h), id + ' 点対称');
      assert(b.h <= 1.1 || b.h >= 2.5, id + ' 高さ');
    }
    assert(boxes.filter((b) => !S.isWall(b)).length >= 4, id + ' 台');
    assert(boxes.filter(S.isWall).length >= 4, id + ' 壁');
    const s = S.createMatch({ stage: id });
    for (const p of s.players) assert(!inSolid(s, p), id + ' 復活地点');
  }
});

test('復活地点から塗れる全マスへ行ける', () => {
  for (const id of STAGE_IDS) {
    const { boxes, paintable } = STAGES[id];
    const W = S.HALF_X * 2, H = S.HALF_Z * 2;
    // 1m格子。壁の中心が入るマスだけ通れない
    const open = (c) => {
      const x = (c % W) + 0.5 - S.HALF_X, z = Math.floor(c / W) + 0.5 - S.HALF_Z;
      return !boxes.some((b) => S.isWall(b) && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
    };
    const at = (x, z) => Math.floor(z + S.HALF_Z) * W + Math.floor(x + S.HALF_X);
    const seen = new Set([at(-3, -22)]);
    for (const c of seen) {
      for (const n of [c % W ? c - 1 : -1, c % W < W - 1 ? c + 1 : -1, c - W, c + W]) if (n >= 0 && n < W * H && open(n)) seen.add(n);
    }
    let lost = 0;
    for (let i = 0; i < paintable.length; i++) {
      if (!paintable[i]) continue;
      const x = (i % S.NX + 0.5) * S.CELL - S.HALF_X, z = (Math.floor(i / S.NX) + 0.5) * S.CELL - S.HALF_Z;
      if (open(at(x, z)) && !seen.has(at(x, z))) lost++;
    }
    assert.equal(lost, 0, id);
    for (const [x, z] of [[3, -22], [3, 22], [-3, 22]]) assert(seen.has(at(x, z)), id);
  }
});

test('別ステージの試合を交互に進めても混ざらない', () => {
  const play = (ids) => {
    const list = ids.map((stage) => S.createMatch({ seed: 5, stage }));
    for (let i = 0; i < Math.round(20 / S.DT); i++) for (const s of list) S.step(s, bots(s));
    return list.map((s) => JSON.stringify([s.players, s.counts, s.rng, [...s.grid]]));
  };
  assert.deepEqual(play(STAGE_IDS), STAGE_IDS.map((id) => play([id])[0]));
});

test('弾は壁を貫通しない', () => {
  for (const weapon of S.WEAPON_IDS) {
    const s = playing({ weapons: [weapon, weapon, weapon, weapon] });
    const [a, , e] = s.players;
    place(a, -4, -13); place(e, -4, -10); // 壁 z[-12,-11] を挟む
    pull(s, weapon === 'drum' ? 0.3 : 2, { yaw: 0, pitch: -0.05, fire: true });
    assert.equal(e.hp, 100, weapon);
    assert(a.ink < 100);
    run(s, 1, []);
    place(a, -4, -10); place(e, -4, -7);
    pull(s, 0.7, { yaw: 0, pitch: -0.05, fire: true });
    assert(e.hp < 100, weapon + ' は壁がなければ当たる');
  }
});

test('味方に当たらない', () => {
  for (const weapon of S.WEAPON_IDS) {
    const s = playing({ weapons: [weapon, weapon, weapon, weapon] });
    const [a, mate] = s.players;
    place(a, 0, -18); place(mate, 0, -15);
    pull(s, 2, { yaw: 0, pitch: -0.05, fire: true });
    run(s, 0.5, [{ yaw: 0, mz: 1, fire: true }]);
    assert.equal(mate.hp, 100, weapon);
  }
});

test('ドラムの振りは約2mまで一撃で、射程の端へ向けて弱くなる', () => {
  const hit = (d) => {
    const s = solo('drum');
    const e = s.players[2];
    place(e, 0, -18 + d);
    run(s, 0.3, [{ yaw: 0, fire: true }]);
    return 100 - e.hp;
  };
  assert.equal(hit(0.8), 100);
  assert.equal(hit(1.9), 100);
  assert(hit(2.4) < 100 && hit(2.4) > hit(4.5) && hit(4.5) > 0);
  assert.equal(hit(5.2), 0);
});

test('ドラムの強い一打は間があいたときだけ出て、押し続けると約0.2秒ごとの連打になる', () => {
  let s = solo('drum');
  S.step(s, [{ yaw: 0, fire: true }]);
  assert(s.players[0].windup > 0 && s.players[0].windup < 1);
  assert.equal(shots(s, 0.3, [{ yaw: 0 }]).length, 1, 'すぐ離しても振り切る');
  assert(shots(s, 0.1, [{ yaw: 0, fire: true }])[0].beat === 1, '間があかないうちは連打');
  run(s, 0.7, [{ yaw: 0 }]);
  assert.equal(shots(s, 0.2, [{ yaw: 0, fire: true }])[0].beat, 0, '間があけば強い一打');
  s = solo('drum');
  const beats = shots(s, 2.2, [{ yaw: 0, fire: true }]).map((e) => e.beat);
  assert.deepEqual(beats, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(shots(s, 1, [{ yaw: 0, fire: true, dive: true }]).length, 0, '潜り');
  run(s, S.DT, [{ yaw: 0, jump: true }]);
  assert(shots(s, 0.2, [{ yaw: 0, fire: true }]).length > 0, 'ジャンプ中');
  s = solo('drum');
  let time = 0;
  for (; s.players[0].ink >= S.WEAPONS.drum.beatInk; time += S.DT) S.step(s, [{ yaw: 0, fire: true }]);
  assert(time > 8 && time < 10, 'もつ時間 ' + time);
});

test('ドラムの連打は止まっていても塗り、走るとすき間なくつながり、壁を越えない', () => {
  let s = solo('drum');
  run(s, S.DT, [{ yaw: 0 }]);
  s.players[0].sinceShot = 0;
  run(s, S.DT, [{ yaw: 0, fire: true }]);
  for (let z = -17.875; z < -15.2; z += S.CELL) assert.equal(painted(s, 0, z), 1, '前 ' + z);
  for (const x of [-1.6, 1.6]) assert.equal(painted(s, x, -16.5), 1, '幅 ' + x);
  for (const x of [-2.2, 2.2]) assert.equal(painted(s, x, -16.5), 0, '幅の外 ' + x);
  run(s, 1.5, [{ yaw: 0, mz: 1, fire: true }]);
  const p = s.players[0];
  for (let z = -16.5; z < p.z + 1.5; z += S.CELL) for (let x = -1.375; x <= 1.375; x += S.CELL) assert.equal(painted(s, x, z), 1, `すき間 ${x} ${z}`);
  s = solo('drum', -4, -12.5);
  const e = s.players[2];
  place(e, -4, -10.5);
  run(s, 1.5, [{ yaw: 0, mz: 1, fire: true }]);
  assert.equal(e.hp, 100);
  for (let z = -10.875; z < -9; z += S.CELL) assert.equal(painted(s, -4, z), 0, '壁の向こう ' + z);
});

test('ドラムの連打は一撃にならず、近いほど強い', () => {
  const hit = (d) => {
    const s = solo('drum');
    const e = s.players[2];
    s.players[0].sinceShot = 0;
    place(e, 0, -18 + d);
    run(s, S.DT, [{ yaw: 0, fire: true }]);
    return 100 - e.hp;
  };
  assert(hit(0.8) <= 35 && hit(0.8) > hit(3) && hit(3) >= 30);
  assert.equal(hit(4.2), 0);
});

test('キーボードはためた分だけ遠くへ届き、線が途切れない', () => {
  const fire = (seconds, ink = 100) => {
    const s = solo('keys', 0, -19);
    s.players[0].ink = ink;
    run(s, seconds, [{ yaw: 0, fire: true }]);
    const [shot] = shots(s, S.DT, [{ yaw: 0 }]);
    return { s, shot, reach: shot.ez - shot.z };
  };
  const full = fire(2), half = fire(0.5);
  assert.equal(full.shot.charge, 1);
  assert(Math.abs(full.reach - S.WEAPONS.keys.rangeMax) < 1e-6);
  assert(Math.abs(half.shot.charge - 0.5) < 0.02 && half.reach > 12 && half.reach < 15);
  for (let z = -19; z < full.shot.ez; z += S.CELL) assert.equal(painted(full.s, 0, z), 1, '線の隙間 ' + z);
  assert(Math.abs(fire(2, 9).shot.charge - 0.5) < 0.02, 'インクの分まで');
  assert.equal(full.s.players[0].charge, 0);
});

test('キーボードのためは遅くなり、潜ると倒れると消え、撃った直後はためられない', () => {
  let s = solo('keys');
  const p = s.players[0];
  run(s, 1, [{ yaw: 0, mz: 1, fire: true }]);
  assert(Math.abs(Math.hypot(p.vx, p.vz) - 3) < 0.01);
  run(s, S.DT, [{ fire: true, dive: true }]);
  assert.equal(p.charge, 0);
  assert.equal(shots(s, 0.2, [{}]).length, 0);
  run(s, 0.5, [{ yaw: 0, fire: true }]);
  run(s, S.DT, [{ yaw: 0 }]);
  run(s, 0.2, [{ yaw: 0, fire: true }]);
  assert.equal(p.charge, 0);
  s = playing({ weapons: ['keys', 'keys', 'bass', 'keys'] });
  const [a, , e] = s.players;
  place(a, 0, -18); place(e, 0, -15);
  a.hp = 1;
  run(s, 0.5, (st) => [{ yaw: 0, fire: true }, {}, { yaw: Math.PI, pitch: -0.05, fire: true }]);
  assert(!a.alive && a.charge === 0);
});

test('キーボードは満タンでも一撃にならず、台の上から下を塗れる', () => {
  let s = solo('keys');
  const e = s.players[2];
  place(e, 0, -6);
  pull(s, 1.5, { yaw: 0, pitch: -0.02, fire: true });
  assert.equal(e.hp, 10);
  s = solo('keys');
  place(s.players[0], 0, -2, 1.1);
  pull(s, 1.5, { yaw: 0, pitch: 0, fire: true });
  assert.equal(painted(s, 0, 6), 1);
});

test('高さ1.2mの台に乗れる', () => {
  const box = { x0: -2, x1: 2, z0: -14, z1: -12, h: 1.2 };
  STAGES.tmp = { ...STAGES.fes, boxes: [...STAGES.fes.boxes, box] };
  const s = playing({ stage: 'tmp' });
  const p = s.players[0];
  place(p, 0, -16);
  run(s, 0.55, (st) => [{ yaw: 0, mz: 1, jump: st.players[0].z > -15.2 && st.players[0].y === 0 }]);
  run(s, 0.5, [{ yaw: 0 }]);
  assert.equal(p.y, 1.2);
  delete STAGES.tmp;
});

test('ランダム入力でも場外・箱の中・NaN にならず、塗りの差分集計が一致する', () => {
  for (const stage of STAGE_IDS) for (let seed = 1; seed <= 4; seed++) {
    const s = playing({ seed, stage, weapons: S.WEAPON_IDS.map((_, i) => S.WEAPON_IDS[(i + seed) % S.WEAPON_IDS.length]) });
    let x = seed * 7919;
    const r = () => ((x = (x * 48271) % 2147483647) / 2147483647);
    let inputs = [];
    for (let i = 0; s.phase !== 'end'; i++) {
      if (i % 30 === 0) {
        inputs = s.players.map(() => ({ mx: r() * 2 - 1, mz: r() * 2 - 1, yaw: r() * 6.28, pitch: r() * 1.6 - 1, fire: r() < 0.6, jump: r() < 0.3, dive: r() < 0.2 }));
      }
      S.step(s, inputs);
      for (const p of s.players) {
        assert([p.x, p.y, p.z, p.vx, p.vy, p.vz, p.hp, p.ink].every(Number.isFinite), 'NaN');
        if (!p.alive) continue;
        assert(Math.abs(p.x) <= S.HALF_X && Math.abs(p.z) <= S.HALF_Z && p.y >= 0, '場外');
        assert(p.team === 1 ? p.z < S.SPAWN_Z : p.z > -S.SPAWN_Z, '相手の復活地点');
        assert(!inSolid(s, p), `${stage} 箱の中 ${p.x} ${p.y} ${p.z}`);
      }
      if (i % 600 === 0) assert.deepEqual(s.counts, recount(s));
    }
    assert.deepEqual(s.counts, recount(s));
  }
});

test('箱へ正面と斜めから走り込んでもめり込まない', () => {
  for (const stage of STAGE_IDS) {
    const s = playing({ stage });
    const p = s.players[0];
    for (const b of STAGES[stage].boxes) {
    for (let k = 0; k < 16; k++) {
      const yaw = k * Math.PI / 8, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      place(p, cx - Math.sin(yaw) * 5, cz - Math.cos(yaw) * 5);
      if (inSolid(s, p) || Math.abs(p.x) > 15 || Math.abs(p.z) > 19) continue;
      for (let i = 0; i < 90; i++) { S.step(s, [{ yaw, mz: 1, jump: k % 2 === 0 && i % 20 === 0 }]); assert(!inSolid(s, p), stage); }
    }
    }
  }
});

test('倒れて、塗られて、復活する', () => {
  const s = playing({ weapons: ['bass', 'bass', 'bass', 'bass'] });
  const [a, , e] = s.players;
  place(a, 0, -18); place(e, 0, -15);
  run(s, 1, [{ yaw: 0, pitch: -0.05, fire: true }]);
  assert(!e.alive);
  assert.equal(a.kills, 1);
  assert.equal(s.grid[S.cellIndex(0, -15)], 1);
  run(s, 4, []);
  assert(e.alive && e.hp === 100 && e.invuln > 0 && e.z > S.SPAWN_Z);
});

test('相手の色の上の継続ダメージは体力の半分まで', () => {
  const s = playing();
  S.splat(s, 0, -18, 0, 3, 2);
  const p = s.players[0];
  place(p, 0, -18);
  run(s, 10, []);
  assert.equal(p.hp, 50);
});

test('自分の色に潜ると回復して隠れる', () => {
  const s = playing();
  S.splat(s, 0, -18, 0, 3, 1);
  const p = s.players[0];
  place(p, 0, -18);
  p.ink = 0;
  run(s, 2, [{ dive: true, fire: true }]);
  assert(p.submerged && p.ink > 80);
});

test('3秒の開始待ちと120秒で終了', () => {
  const s = S.createMatch();
  run(s, S.COUNTDOWN + 119.9, []);
  assert.equal(s.phase, 'play');
  run(s, 0.2, []);
  assert.equal(s.phase, 'end');
  assert.equal(s.result.winner, 0);
});

test('同じ種と入力なら同じ結果', () => {
  const play = () => { const s = S.createMatch({ seed: 42, weapons: S.WEAPON_IDS }); run(s, 40, bots); return JSON.stringify([s.players, s.counts, s.rng, [...s.grid]]); };
  assert.equal(play(), play());
});

test('CPU 4人の試合は両チームが塗り、撃破が起き、誰も固まらない', () => {
  for (const stage of STAGE_IDS) for (let seed = 1; seed <= 6; seed++) {
    const weapons = [0, 1, 0, 2].map((n) => S.WEAPON_IDS[(seed + n) % S.WEAPON_IDS.length]);
    const s = S.createMatch({ seed, weapons, stage });
    const anchor = s.players.map((p) => ({ x: p.x, z: p.z, t: 0, max: 0 }));
    while (s.phase !== 'end') {
      S.step(s, bots(s));
      for (const p of s.players) {
        const a = anchor[p.index];
        if (s.phase !== 'play' || !p.alive || Math.hypot(p.x - a.x, p.z - a.z) > 1) Object.assign(a, { x: p.x, z: p.z, t: 0 });
        else a.max = Math.max(a.max, (a.t += S.DT));
        if (p.alive) assert(!inSolid(s, p), stage);
      }
    }
    const { a, b } = s.result;
    const kills = s.players.reduce((n, p) => n + p.kills, 0);
    const still = Math.max(...anchor.map((v) => v.max));
    console.log(`   ${stage} seed ${seed}: A ${(a * 100).toFixed(1)}% B ${(b * 100).toFixed(1)}% 撃破 ${s.players.map((p) => p.kills).join('/')} 最長停滞 ${still.toFixed(1)}s`);
    assert(a > 0.15 && b > 0.15, stage + ' 塗り');
    assert(kills > 0, stage + ' 撃破');
    assert(still < 8, stage + ' 停滞');
    assert.deepEqual(s.counts, recount(s));
  }
});

// CPU の強さを席ごとに決めて1試合。固まり・場外・箱の中・NaN も毎刻み調べる(潜って隠れているのは停滞に数えない)
const duel = (stage, seed, levels) => {
  const weapons = [0, 1, 0, 2].map((n) => S.WEAPON_IDS[(seed + n) % S.WEAPON_IDS.length]);
  const s = S.createMatch({ seed, weapons, stage });
  const anchor = s.players.map((p) => ({ x: p.x, z: p.z, t: 0 }));
  while (s.phase !== 'end') {
    const inputs = s.players.map((p) => botInput(s, p.index, S.DT, levels[p.index]));
    S.step(s, inputs);
    for (const p of s.players) {
      // hard は少し超えることがあり、sim が丸める
      if (levels[p.index] !== 'hard') assert(Math.hypot(inputs[p.index].mx, inputs[p.index].mz) <= 1 + 1e-9, '入力の長さ');
      assert([p.x, p.y, p.z, p.hp, p.ink].every(Number.isFinite), 'NaN');
      const a = anchor[p.index];
      if (s.phase !== 'play' || !p.alive || p.submerged || Math.hypot(p.x - a.x, p.z - a.z) > 1) Object.assign(a, { x: p.x, z: p.z, t: 0 });
      else assert((a.t += S.DT) < 8, `${stage} seed ${seed} ${levels[p.index]} 停滞`);
      if (p.alive) assert(Math.abs(p.x) <= S.HALF_X && Math.abs(p.z) <= S.HALF_Z && !inSolid(s, p), stage + ' 場外・箱の中');
    }
  }
  return s.result;
};

test('CPU は よわい < ふつう < つよい < さいきょう の順に強く、固まらず場外に出ず、移動の入力は長さ1まで', () => {
  for (const stage of STAGE_IDS) {
    for (const [strong, weak] of [['max', 'hard'], ['hard', 'normal'], ['normal', 'easy']]) {
      let diff = 0;
      for (const seed of [1, 2, 3, 4]) {
        // 半分は陣営を入れ替える
        const swap = seed % 2 === 0;
        const r = duel(stage, seed, swap ? [weak, weak, strong, strong] : [strong, strong, weak, weak]);
        diff += swap ? r.b - r.a : r.a - r.b;
      }
      console.log(`   ${stage} ${strong} 対 ${weak}: 塗りの差 ${(diff / 4 * 100).toFixed(1)}pt`);
      assert(diff > 0, `${stage} ${strong} が ${weak} に負け越し`);
    }
    for (const level of ['easy', 'normal', 'max']) duel(stage, 5, [level, level, level, level]);
  }
});

test('強さを省略した botInput は hard と同じ', () => {
  const play = (...level) => { const s = S.createMatch({ seed: 7, weapons: S.WEAPON_IDS }); run(s, 30, (st) => st.players.map((p) => botInput(st, p.index, S.DT, ...level))); return JSON.stringify([s.players, s.counts, s.rng]); };
  assert.equal(play(), play('hard'));
});

test('ボタンの配置: 画面の外や上の表示には置けず、壊れた保存は捨てる', () => {
  assert.deepEqual(placeButton({ x: 1, y: 1, size: 88 }, 667, 375), { x: 619, y: 327 });
  assert.deepEqual(placeButton({ x: 0, y: 0, size: 60 }, 375, 667), { x: 34, y: 86 });
  const none = { portrait: {}, landscape: {} };
  for (const bad of [null, '', '{', '[]', '{"portrait":{"bFire":{"x":"a","y":0,"size":60}}}']) assert.deepEqual(parse(bad, ['bFire']), none);
  assert.deepEqual(parse('{"portrait":{"bFire":{"x":2,"y":0.5,"size":999},"x":{}}}', ['bFire']).portrait, { bFire: { x: 1, y: 0.5, size: 130 } });
});
