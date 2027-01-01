// 楽器の3D: 電装のつなぎ方。実行: node v3/tests/instrument_wiring.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { wiresOf, wiringOf } from '../assets/guitar_wiring.js';

const KINDS = { // 形ごとの、つまみのほかの部品
  gt: { 0: ['blade'], 1: ['blade'], 9: ['toggle', 'mini', 'mini'], 11: ['blade'], 13: ['blade'], 14: ['slide', 'slide'], 15: ['blade'], 20: ['blade'], 23: ['toggle', 'toggle'], 24: ['toggle', 'toggle', 'toggle'] },
  ba: { 0: [], 1: [], 2: [], 6: ['mini'], 7: [] },
};
const COUNT = { gt: { 0: 3 }, ba: { 0: 1, 2: 1 } };
const shapes = ['gt', 'ba'].flatMap((pre) => Array.from({ length: 30 }, (_, i) => [pre, i]).filter(([, i]) => wiringOf(pre, i)));
const wiresFor = (pre, i) => {
  const count = COUNT[pre][i] ?? 2;
  const controls = [...wiringOf(pre, i).pots.split(' ').map(() => 'pot'), ...(KINDS[pre][i] ?? ['toggle'])].map((kind) => ({ kind }));
  return { count, controls, wires: wiresOf(pre, i, controls, count, true) };
};

test('スイッチの違う形も、ピックアップからジャックまで線がつながる', () => {
  const corner = ['preset', 'roller', 'roller'];
  for (const [i, more] of [[14, []], [14, ['toggle']], [3, ['preset', 'preset', 'preset', ...corner]], [3, [...corner, 'toggle']], [3, ['toggle']]]) { // ムスタングのスイッチなしと現行型、ジャガー、ジャズマスターのプリセットありとなし
    const wires = wiresOf('gt', i, ['pot', 'pot', ...more].map((kind) => ({ kind })), 2, true).filter((v) => v.kind === 'hot');
    for (const n of [0, 1]) {
      const seen = new Set([`pickup${n}`]);
      for (let k = 0; k < 12; k++) for (const { from, to } of wires) if (seen.has(from[0])) seen.add(to[0]);
      assert.ok(seen.has('jack'), `pickup${n} ${more}`);
    }
  }
});

test('線の両端は、ある部品につながる', () => {
  for (const [pre, i] of shapes) {
    const { controls, count, wires } = wiresFor(pre, i);
    for (const { from, to } of wires) for (const [part] of [from, to]) {
      assert.ok(controls[part] || ['jack', 'bridge', 'board'].includes(part) || (/^pickup\d$/.test(part) && Number(part.slice(6)) < count), `${pre}${i} ${part}`);
    }
  }
});

test('どのピックアップの信号もジャックへ届き、アースはジャックの外側へ戻る', () => {
  for (const [pre, i] of shapes) {
    const { count, wires } = wiresFor(pre, i);
    const hot = wires.filter((w) => w.kind === 'hot');
    for (let n = 0; n < count; n++) {
      const seen = new Set([`pickup${n}`]);
      for (let k = 0; k < hot.length; k++) for (const { from, to } of hot) if (seen.has(from[0])) seen.add(to[0]); // 部品の中はつながっているとみなす
      assert.ok(seen.has('jack'), `${pre}${i} pickup${n}`);
      assert.ok(wires.some((w) => w.kind === 'earth' && w.from[0] === `pickup${n}`), `${pre}${i} pickup${n} のアース`);
    }
    if (!(wiringOf(pre, i).plate && (wiringOf(pre, i).mix || wiringOf(pre, i).type))) assert.ok(wires.some((w) => w.kind === 'earth' && w.from[0] === 'jack'), `${pre}${i} ジャックのアース`);
  }
});

test('ストラトはトーン2つでコンデンサ1つ、レスポールは音量ごとに1つ', () => {
  const caps = (i) => wiresFor('gt', i).wires.filter((w) => w.kind === 'cap').length;
  assert.equal(caps(0), 1);
  assert.equal(caps(2), 2);
});

test('つまみが3つのスティングレイも、基板を通る', () => {
  const wires = wiresOf('ba', 2, Array.from({ length: 3 }, () => ({ kind: 'pot' })), 1, true);
  assert.ok(wires.some((w) => w.from[0] === 'pickup0' && w.to[0] === 'board') && wires.some((w) => w.from.join() === 'board,toB'));
});

test('レブスターは、切り替えからトーンのつまみを通って音量へ。アースは音量の背中に集まる', () => {
  const { wires } = wiresFor('gt', 11), has = (from, to) => wires.some((w) => w.from.join() === from && w.to.join() === to); // 0 音量、1 トーン、2 切り替え
  assert.ok(has('2,out', '1,in') && has('1,in', '0,in') && has('0,out', 'jack,tip') && !has('2,out', '0,in'));
  for (const part of ['pickup0,earth', 'pickup1,earth', 'jack,sleeve', 'bridge,earth']) assert.ok(has(part, '0,can'), part);
});

test('TRBX は、ピックアップもつまみも基板へつながり、小さいスイッチを通ってジャックへ', () => {
  const { wires } = wiresFor('ba', 6), hot = wires.filter((w) => w.kind === 'hot'); // 0 音量、1 低音、2 バランサー、3 中音、4 高音、5 スイッチ
  for (const part of ['pickup0', 'pickup1', 0, 1, 2, 3, 4, 5]) assert.ok(hot.some((w) => [w.from[0], w.to[0]].includes(part) && [w.from[0], w.to[0]].includes('board')), String(part));
  assert.ok(hot.some((w) => w.from.join() === '5,out' && w.to.join() === 'jack,tip'));
});

test('グレッチの線は、f字孔の真下を通らない', async () => {
  const { createRequire } = await import('node:module');
  globalThis.window = globalThis;
  globalThis.FaceParts = createRequire(import.meta.url)('../assets/face_parts.js');
  const stub = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => stub()), set: (t, k, v) => ((t[k] = v), true) });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };
  globalThis.Image = class { set src(v) { queueMicrotask(() => this.onload?.()); } decode() { return Promise.resolve(); } };
  const [{ buildInstrument }, { holeOutlines }, { GUITARS }, { underLine }, { realNeck }] = await Promise.all(['instrument_build', 'guitar_front', 'guitar_shapes', 'guitar_geometry', 'guitar_neck'].map((name) => import(`../assets/${name}.js`)));
  for (const shape of [12, 23, 24]) {
    const own = Object.fromEntries(Object.entries(FaceParts.SHAPE_DEFAULTS.gt[shape]).map(([k, v]) => [`gt${k}`, v]));
    const { geometry } = buildInstrument('gt', { ...FaceParts.normalize({ ...own, gtShape: shape }), real: true, screws: true, making: true }, 3).children[0];
    const { fHoles, scale } = GUITARS[shape].curves, holes = holeOutlines(fHoles, scale, realNeck('gt', shape, GUITARS[shape])?.holes || 1, 3);
    const { names, owner } = geometry.userData.parts, { position } = geometry.attributes;
    let wires = 0, seen = 0;
    for (let i = 0; i < position.count; i++) if (names[owner[i]] === 'wire') { wires++; if (holes.some((ring) => underLine(ring, position.getX(i), position.getY(i)))) seen++; }
    assert.ok(wires > 100, `gt${shape}`);
    assert.equal(seen, 0, `gt${shape}`);
  }
});

test('胴の横のジャックの穴は、電装の穴まで届く', async () => { // 前のテストが window などを用意している
  const { buildInstrument } = await import('../assets/instrument_build.js');
  let side = 0;
  for (const [pre, i] of shapes) {
    const all = FaceParts.SHAPE_DEFAULTS[pre], own = {};
    for (const [k, v] of Object.entries(Array.isArray(all) ? all[i] ?? {} : all)) own[pre + k] = Array.isArray(v) ? v[i] ?? 0 : v;
    const { jack, inside } = buildInstrument(pre, { ...FaceParts.normalize({ ...own, [`${pre}Shape`]: i }), real: true, screws: true, making: true }, 3).children[0].userData;
    if (!jack || jack.way[2] > 0.5) continue;
    side++;
    const long = inside.bore?.mask.userData.long;
    assert.ok(long > 0.004 && long < 0.095, `${pre}${i} ${long}`);
  }
  assert.ok(side > 15, String(side));
});

test('接着するネックの穴とピックアップの穴の間に、薄い壁を残さない', async () => {
  const { glueFoot } = await import('../assets/guitar_pocket.js');
  const { MM } = await import('../assets/guitar_rules.js');
  for (let gap = -40; gap <= 60; gap += 0.5) {
    const left = glueFoot(gap * MM, 0) / MM;
    assert.ok(left <= -13.9 || left >= 9.9, `${gap} → ${left}`);
  }
  assert.equal(glueFoot(33 * MM, 0), 33 * MM); // 離れている形は、そのまま
});

test('つながった穴の中に、厚さの無い板が立たない。アコースティックの胴の中央に木が無い', async () => {
  const { buildInstrument } = await import('../assets/instrument_build.js');
  const make = (i) => {
    const own = Object.fromEntries(Object.entries(FaceParts.SHAPE_DEFAULTS.gt[i]).map(([k, v]) => [`gt${k}`, v]));
    return buildInstrument('gt', { ...FaceParts.normalize({ ...own, gtShape: i }), real: true, screws: true, making: true }, 3).children[0].userData.inside;
  };
  const spots = (g) => Array.from({ length: g.attributes.position.count }, (_, i) => [0, 1, 2].map((k) => g.attributes.position.array[i * 3 + k]));
  for (const i of [2, 5, 6, 22]) { // 差し込み口のいちばん奥の壁は、ピックアップの穴の底までの低い段
    const list = spots(make(i).pocket.open), foot = Math.min(...list.map((q) => q[1])), end = list.filter((q) => q[1] < foot + 0.0005).map((q) => q[2]);
    const tall = Math.max(...end) - Math.min(...end);
    assert.ok(tall > 0.001 && tall < 0.014, `gt${i} ${tall}`);
  }
  const list = spots(make(10).hollow.frame), [low, high] = [Math.min(...list.map((q) => q[2])), Math.max(...list.map((q) => q[2]))];
  assert.equal(list.filter(([x, y, z]) => Math.abs(x) < 0.09 && Math.abs(y) < 0.14 && z > low + (high - low) * 0.4).length, 0);
});

test('レスポールの切り替えの3本は束で、アースは四角に並ぶつまみのとなりどうしをつなぐ', () => {
  const controls = [...Array(4).fill({ kind: 'pot' }), { kind: 'toggle' }];
  for (const shape of [2, 21, 22]) {
    assert.ok(wiringOf('gt', shape).bundled);
    const links = wiresOf('gt', shape, controls, 2, {});
    assert.equal(links.filter((v) => v.kind === 'hot' && [v.from[0], v.to[0]].includes(4)).length, 3);
    assert.deepEqual(links.filter((v) => v.from[1] === 'can' && v.to[1] === 'can').map((v) => [v.from[0], v.to[0]]), [[0, 1], [1, 3], [3, 2]]);
  }
});

test('線は、まっすぐ張ったときより少しだけ長く、余りすぎず、両端は動かず、底より下へ垂れない', async () => {
  const { slacken } = await import('../assets/guitar_inside.js');
  const along = (points) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((v, k) => v - points[i][k])), 0);
  for (const long of [0.03, 0.08, 0.25]) {
    const line = [[0, 0, 0], [long / 2, 0, -0.004], [long, 0, 0]], made = slacken(line, () => true, -0.01);
    assert.ok(along(made) > along(line) * 1.01 && along(made) < along(line) * 1.09, `${long} ${along(made) / along(line)}`);
    assert.deepEqual([made[0], made.at(-1)].flat().map((v) => +v.toFixed(6)), [0, 0, 0, long, 0, 0]);
    assert.ok(made.every((p) => p[2] >= -0.0101));
  }
});

test('裸のネックに上の面があり、ナットを付けるまで指板が続く。木を選び直しても木目の位置は同じ', async () => {
  const [{ buildInstrument }, { stage }, { woodCuts }] = await Promise.all(['instrument_build', 'instrument_stage', 'guitar_rules'].map((n) => import(`../assets/${n}.js`)));
  const make = (pre, i) => {
    const own = Object.fromEntries(Object.entries(FaceParts.SHAPE_DEFAULTS[pre][i]).map(([k, v]) => [pre + k, v]));
    return buildInstrument(pre, { ...FaceParts.normalize({ ...own, [`${pre}Shape`]: i }), real: true, screws: true, making: true }, 3);
  };
  /** 出ている部品の、中央の線の高さ y を覆う面のうち、いちばん手前の z */
  const topAt = (obj, y) => {
    let best = -Infinity;
    for (const { geometry: g, userData } of obj.children.find((o) => o.name === 'making').children) {
      if (userData.own) continue;
      const at = g.attributes.position;
      for (let i = 0; i < g.index.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((n) => g.index.array[i + n]).map((v) => [at.getX(v) - 0.001, at.getY(v) - y, at.getZ(v)]);
        const s = [[b, c], [c, a], [a, b]].map(([p, q]) => p[0] * q[1] - p[1] * q[0]), sum = s[0] + s[1] + s[2];
        if (Math.abs(sum) > 1e-12 && s.every((v) => v / sum >= 0)) best = Math.max(best, (s[0] * a[2] + s[1] * b[2] + s[2] * c[2]) / sum);
      }
    }
    return best;
  };
  for (const [pre, i, lip] of [['gt', 0, true], ['gt', 2], ['gt', 9], ['gt', 13], ['ba', 1, true]]) {
    const obj = make(pre, i), { geometry } = obj.children[0], { names, owner } = geometry.userData.parts;
    const ys = [...owner].flatMap((n, v) => (names[n] === 'nut' ? [geometry.attributes.position.getY(v)] : []));
    const nut = (Math.min(...ys) + Math.max(...ys)) / 2;
    stage(obj, { show: ['neck', 'board'], cavity: [] });
    const [board, slot] = [topAt(obj, nut - 0.02), topAt(obj, nut)];
    if (lip) assert.ok(Math.abs(board - slot) < 0.0006, `${pre}${i} 溝 ${board - slot}`);
    stage(obj, { show: ['neck'], cavity: [] });
    for (const away of [0.01, 0.05, 0.2]) assert.ok(board - topAt(obj, nut - away) < 0.009 + away * 0.1, `${pre}${i} 天面 ${away}`);
  }
  const base = { gtShape: 0, gtColor: 3 };
  for (const more of [{ gtWood: 2 }, { gtWood: 10 }, { gtNeck: 8 }, { gtHead: 4 }]) assert.deepEqual(woodCuts({ ...base, ...more }, 'gt'), woodCuts(base, 'gt'));
});

test('ブリッジの柱が通る所は、ピックガードにも穴がある', async () => {
  const { buildInstrument } = await import('../assets/instrument_build.js');
  const holes = (i, guard) => buildInstrument('gt', { ...FaceParts.normalize({ gtShape: i, gtGuard: guard }), real: true, screws: true, making: true }, 3).children[0].userData.postHoles.length;
  assert.deepEqual([holes(3, 1), holes(3, 2), holes(14, 1)], [2, 2, 0]); // ムスタングの板は、柱の手前で終わる
});

test('ピックガードのネジは縁からはみ出さず、頭がちぎれない', async () => {
  const { buildInstrument } = await import('../assets/instrument_build.js');
  for (const [i, guard] of [[1, 1], [1, 4], [7, 2], [8, 2]]) {
    const own = Object.fromEntries(Object.entries(FaceParts.SHAPE_DEFAULTS.gt[i]).map(([k, v]) => ['gt' + k, v]));
    const { geometry: g } = buildInstrument('gt', { ...FaceParts.normalize({ ...own, gtShape: i, gtGuard: guard }), real: true, screws: true, making: true }, 3).children[0];
    const { names, owner } = g.userData.parts, z = g.attributes.position, tall = [];
    for (let k = 0; k < g.index.count; k += 3) {
      const v = [0, 1, 2].map((n) => g.index.array[k + n]);
      if (names[owner[v[0]]] === 'screw') tall.push(Math.max(...v.map((n) => z.getZ(n))) - Math.min(...v.map((n) => z.getZ(n))));
    }
    assert.ok(tall.length && Math.max(...tall) < 0.0035, `gt${i} ${guard} ${Math.max(...tall)}`);
  }
});
