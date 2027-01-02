/* 楽器シミュレーターの付け替えられる部品（ペグ・ノブ・スイッチの先・ブリッジ・ピン・ナット・ジョイントプレート）。node v3/tests/instrument_parts.test.mjs */
import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.FaceParts = require('../assets/face_parts.js');
const stub = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => stub()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };
const { createGuitar, createBass } = await import('../assets/face_items.js');
const meta = await import('../assets/face_instrument_meta.js');
const { standardKnob, headShapesFor, headStandard, pegsFor, FITS, fitOf, withFit } = await import('../assets/guitar_choice.js');
const { soundOf } = await import('../assets/instrument_sound.js');
const { bodyOf, curvesOf } = await import('../assets/guitar_shapes.js');

const { KNOB_SPOTS, knobAt, withKnobAt, knobColorAt, knobColorsWith, tipAt, tipsWith } = await import('../assets/guitar_choice.js');
const { SCREW_PARTS, screwColorOf, withScrewColor } = await import('../assets/guitar_screws.js');

const range = (key) => FaceParts.FIELDS[key][1];
const hidden = (key, v) => (FaceParts.HIDDEN_SHAPES?.[key] || []).includes(v);
const make = (pre, shape, more = {}, detail = 3) => (pre === 'gt' ? createGuitar : createBass)({ ...FaceParts.normalize({ [`${pre}Shape`]: shape, ...more }), real: true }, detail);
const faces = (m) => m.geometry.index.count / 3;
const hash = (m) => { let h = 0; for (const list of [m.geometry.attributes.position.array, m.geometry.attributes.color.array]) for (const v of list) { assert.ok(Number.isFinite(v), '座標か色が数でない'); h = (h * 31 + Math.round(v * 1e5)) | 0; } return h; };

for (const pre of ['gt', 'ba']) {
  assert.deepEqual([meta.PEG_NAMES[pre].length, meta.PEG_BUTTON_NAMES[pre].length, meta.PEG_COLOR_NAMES.length, meta.KNOB_NAMES.length, meta.KNOB_COLOR_NAMES.length, meta.TIP_NAMES.length],
    ['Peg', 'PegButton', 'PegColor', 'Knob', 'KnobColor', 'Tip'].map((name) => range(pre + name) + 1), `${pre}: 名前の数が項目と違う`);
}
assert.deepEqual([meta.PEG_COLOR_SWATCHES.length + 2, meta.KNOB_COLOR_SWATCHES.length + 1, meta.TIP_SWATCHES.length + 1], [meta.PEG_COLOR_NAMES.length, meta.KNOB_COLOR_NAMES.length, meta.TIP_NAMES.length], '色の見本の数が名前と違う');
assert.deepEqual([...FITS.map((name) => fitOf(range('baFit'), name) + 1), ...FITS.map((name) => fitOf(range('gtFit'), name) + 1)], [meta.BASS_BRIDGE_NAMES.length, meta.PIN_NAMES.length, meta.NUT_NAMES.length - 2, meta.NECK_PLATE_NAMES.length, 1, 1, meta.PIN_NAMES.length, meta.NUT_NAMES.length, meta.NECK_PLATE_NAMES.length, meta.HEAD_SHAPE_NAMES.length], 'ブリッジ・ピン・ナット・板・ヘッドの名前の数が項目と違う');
assert.deepEqual([...meta.KNOB_ORDER].sort((a, b) => a - b), meta.KNOB_NAMES.map((_, i) => i), 'ノブの並び順に抜けがある');
assert.deepEqual([meta.KNOB_NAMES[FaceParts.KNOB_NONE], meta.TIP_NAMES[FaceParts.TIP_NONE]], ['なし', 'なし']);
console.log('  ok   部品: 名前と見本の数が項目と同じ');

// 標準のノブと同じ番号は、ピックガードで替わるノブに合わせる（違う番号を返すと、その番号のノブが欄から消え、標準が違う名前で出る）
for (const [shape, guard, same] of [[1, 1, 10], [1, 2, undefined], [1, 4, 3], [3, 1, 8], [3, 2, undefined], [2, 2, 4]]) {
  const now = standardKnob(curvesOf({ ...FaceParts.normalize({ gtShape: shape, gtGuard: guard }), real: true }, false));
  assert.equal(now, same, `gtShape ${shape} gtGuard ${guard}: 標準のノブ`);
}

// ノブの裾は、ふくらんだ胴や柄のあるピックガードにめり込まない
for (const [pre, shape] of [['gt', 2], ['gt', 5], ['gt', 9], ['gt', 12], ['gt', 23], ['gt', 24], ['ba', 0]]) for (const kind of [7, 25, 26]) {
  const own = Object.fromEntries(Object.entries(FaceParts.SHAPE_DEFAULTS[pre][shape] || {}).map(([name, v]) => [pre + name, v])); // 標準の姿
  const m = make(pre, shape, { ...own, [`${pre}Knob`]: kind }), at = m.geometry.attributes.position, { knobs } = m.userData;
  knobs.forEach(({ x, y, from, to, tilt: [sx, sy] }, n) => {
    const above = (i) => at.getZ(i) - sx * (at.getX(i) - x) - sy * (at.getY(i) - y); // 傾いた面を水平に戻した高さ
    let foot = Infinity;
    for (let i = from; i < to; i++) foot = Math.min(foot, above(i));
    for (let i = 0; i < at.count; i++) {
      const far = Math.hypot(at.getX(i) - x, at.getY(i) - y);
      if (far < 0.01 || far > 0.0125 || knobs.some((k) => i >= k.from && i < k.to)) continue; // 裾のまわりだけ。内側は空洞
      const over = (above(i) - foot) * 1000;
      assert.ok(over < 0.5 || over > 10, `${pre} ${shape} のノブ ${kind} の ${n + 1} 個目が ${over.toFixed(1)}mm めり込む`);
    }
  });
}
console.log('  ok   部品: ノブが胴にめり込まない');

// 透明な樹脂のノブ。色を選ばない透明スピードは前に保存した見た目（lens:black・lens:gold）のまま
for (const [pre, shape, more, lens] of [
  ['gt', 2, { gtKnob: 7 }, 'lens:black'], ['gt', 2, { gtKnob: 7, gtMetal: 1 }, 'lens:gold'], ['gt', 9, {}, 'lens:black'], ['gt', 9, { gtKnobColor: 7 }, 'lens:speed-0#a8171d'], ['gt', 2, { gtKnob: 5, gtKnobColor: 18 }, 'lens:hat-1'],
  ['gt', 2, {}, 'lens:hat-1'], ['gt', 5, {}, 'lens:hat-0'], ['gt', 2, { gtKnob: 4 }, null], ['gt', 2, { gtKnob: 26 }, null], ['ba', 1, { baKnob: 27 }, 'lens:bell-1'], ['ba', 1, { baKnob: 28, baKnobColor: 1 }, 'lens:notch-0'], ['gt', 1, { gtGuard: 2 }, null],
]) {
  const lenses = make(pre, shape, more).geometry.userData.finishes.filter((name) => name.startsWith('lens'));
  assert.ok(lens ? lenses.length === 1 && lenses[0].startsWith(lens) : !lenses.length, `${pre} ${shape} ${JSON.stringify(more)}: ${lenses}`);
}

// Off は2進数の桁ごとに別々に変わる。弦は、ペグかブリッジが無ければ張れない
{
  const { OFF, isOff, withOff, missing } = await import('../assets/instrument_stage.js');
  const all = OFF.reduce((v, name) => withOff(v, name, true), 0);
  assert.deepEqual([range('gtOff'), range('baOff')], [all, all]);
  for (const name of OFF) assert.deepEqual(OFF.filter((other) => !isOff(withOff(all, name, false), other)), [name]);
  assert.deepEqual(['Peg', 'Bridge', 'String'].map((name) => missing({ gtOff: withOff(0, name, true) }, 'gt').hide), [['peg', 'gscrew', 'string'], ['bridge', 'bscrew', 'string'], ['string']]);
  assert.deepEqual(missing({}, 'gt'), { hide: [], cavity: [] });
}
// 楽器工房では、スイッチの先がかぶさるまで棒が見える。先を選んでも、棒の形は「なし」のときと変わらない
{
  const rod = (shape, gtTip) => {
    const { geometry } = createGuitar({ ...FaceParts.normalize({ gtShape: shape, gtTip }), real: true, making: true }, 3), { names, owner } = geometry.userData.parts, at = geometry.attributes.position;
    return Array.from(geometry.index.array).filter((v) => names[owner[v]] === 'switch').map((v) => [at.getX(v), at.getY(v), at.getZ(v)].map((n) => n.toFixed(5)).join()).sort();
  };
  for (const shape of [0, 1, 2, 3, 9, 11, 12]) {
    const bare = rod(shape, FaceParts.TIP_NONE);
    assert.ok(bare.length > 30, `gt${shape}: スイッチが無い`);
    assert.deepEqual(rod(shape, 2), bare, `gt${shape}: 先を選ぶと棒の形が変わる`);
  }
  console.log('  ok   部品: スイッチの先を選んでも、棒の長さは変わらない');
}
// 縦の溝のあるノブ。溝の谷まで、下の土台と上の頭が届いている（すき間から下が見えない）
{
  const { PRINTED } = await import('../assets/guitar_knob.js');
  for (const [name, { parts, ribs }] of Object.entries(PRINTED)) if (ribs) {
    const [[low, from], [high, to], , deep] = ribs, reach = (test) => Math.min(...parts.filter((line) => test(line[0][1])).map((line) => Math.min(...line.filter(([r]) => r > 0).map(([r]) => r))));
    assert.ok(reach((z) => z < from) <= low - deep && reach((z) => z >= to) <= high - deep, `${name}: 溝と土台か頭の間にすき間がある`);
  }
}
// Fit は桁ごとに別々に変わる
assert.deepEqual([withFit(5650, 'Pin', 2), withFit(withFit(0, 'Plate', 5), 'Bridge', 6), FITS.map((name) => fitOf(15136, name))], [5620, 5006, [6, 3, 1, 5, 1]]);
// ネジの色の番号
{
  const value = SCREW_PARTS.reduce((v, part, i) => withScrewColor(v, part, i % 6), 0);
  assert.deepEqual(SCREW_PARTS.map((part) => screwColorOf(value, part)), SCREW_PARTS.map((_, i) => i % 6));
  assert.deepEqual(SCREW_PARTS.map((part) => screwColorOf(withScrewColor(value, part, 1), part)), SCREW_PARTS.map(() => 1), 'オイルスリックから戻せる');
  assert.equal(SCREW_PARTS.reduce((v, part) => withScrewColor(v, part, 5), 4095), range('gtScrewColor')); // すべて白が最大
  assert.equal(meta.SCREW_COLOR_NAMES.length, meta.SCREW_SWATCHES.length + 1);
}
const step = Number(process.env.PART || 0); // 0 すべて、1 ギター、2 ベース
for (const pre of ['gt', 'ba'].filter((_, i) => !step || i === step - 1)) {
  // 代表の形で、すべての選択肢を描く。選ぶと見た目が変わり、面は増えすぎない
  for (const shape of pre === 'gt' ? [0, 2] : [1, 6]) {
    const base = make(pre, shape);
    const [own, count] = [hash(base), faces(base)];
    const { pegs, bridges, nuts, plates } = base.userData.choices;
    assert.deepEqual([bridges.length, nuts.length], pre === 'gt' ? [0, 7] : [shape === 1 ? 6 : 7, 5], `${pre}${shape}: 選べるブリッジかナットの数が違う`);
    assert.ok(pegs.length > 1 && pegs[0] === 0, `${pre}${shape}: 選べるペグが無い`);
    const seen = new Set();
    const cases = [...Array.from({ length: range(`${pre}Knob`) }, (_, i) => ['Knob', i + 1]), ...pegs.slice(1).map((i) => ['Peg', i]), ['PegColor', 5], ['KnobColor', 7], ['PegButton', 3], ...bridges.slice(1).map((i) => ['Bridge', i]), ...nuts.slice(1).map((i) => ['Nut', i]), ...[2, 3, 4, 5].map((i) => ['Pin', i]), ...plates.slice(1).map((i) => ['Plate', i]), ...(base.userData.choices.tip ? [['Tip', 1], ['Tip', 6]] : [])];
    for (const [name, i] of cases) {
      const m = make(pre, shape, FITS.includes(name) ? { [`${pre}Fit`]: withFit(0, name, i) } : { [pre + name]: i });
      const h = hash(m);
      assert.ok(faces(m) < count + 8000, `${pre}${shape} ${name} ${i}: 面が増えすぎる（${faces(m) - count}）`);
      if (h === own && ['Pin', 'Nut'].includes(name)) continue; // その形の標準と同じ物
      assert.ok(!seen.has(h), `${pre}${shape} ${name} ${i}: ほかの選択肢と同じ見た目`);
      seen.add(h);
      if (i === 1 && ['Knob', 'Tip'].includes(name)) assert.ok(faces(m) < count, `${pre}${shape} ${name}: 「なし」で部品が消えない`);
    }
    assert.ok(seen.size > cases.length - 5 && own !== undefined);
  }
  // ネジの色は、部品ごとに別々に変わる。形と面の数は変わらない
  {
    const key = `${pre}ScrewColor`;
    const build = (value) => (pre === 'gt' ? createGuitar : createBass)({ ...FaceParts.normalize({ [`${pre}Shape`]: 0, [key]: value, ...(pre === 'gt' ? { gtLid: 1 } : {}) }), real: true, screws: true }, 3);
    const base = build(0);
    const { screws } = base.userData.choices;
    assert.deepEqual([...screws].sort(), [...SCREW_PARTS].sort(), `${pre}: 留めるネジの無い部品がある`);
    const colors = (m) => m.geometry.attributes.color.array;
    const diff = (m) => { const [a, c] = [colors(base), colors(m)]; assert.equal(a.length, c.length); const out = new Set(); for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - c[i]) > 1e-6) out.add(Math.floor(i / 3)); return out; };
    const each = SCREW_PARTS.map((part) => diff(build(withScrewColor(0, part, 2))));
    each.forEach((set, i) => assert.ok(set.size > 30, `${pre} ${SCREW_PARTS[i]}: ネジの色が変わらない`));
    assert.equal(each.reduce((sum, set) => sum + set.size, 0), diff(build(SCREW_PARTS.reduce((v, part) => withScrewColor(v, part, 2), 0))).size, `${pre}: ほかの部品のネジまで変わる`);
  }
  // 場所ごとのノブ。選んだ場所だけが替わり、「なし」の場所には軸が残る
  {
    const at = (value) => make(pre, 1, { [`${pre}Knobs`]: value }, 3);
    const one = withKnobAt(0, 1, 9);
    assert.deepEqual([0, 1, 2].map((n) => knobAt({ [`${pre}Knobs`]: one, [`${pre}Knob`]: 2 }, pre, n)), [2, 9, 2]);
    assert.equal(withKnobAt(one, 1, 0), 0, '標準に戻せる');
    assert.equal(Array.from({ length: KNOB_SPOTS }).reduce((v, _, n) => withKnobAt(v, n, range(`${pre}Knob`)), 0), range(`${pre}Knobs`));
    assert.equal(new Set(meta.DIE_KNOBS.map((kind) => hash(at(withKnobAt(0, 1, kind))))).size, 6, 'サイコロの目が 6 とおりにならない');
    // 前に保存した番号（14番まで、15進数）は同じ意味のまま。15番からが混ざっても、ほかの場所は変わらない
    const old = 9 + 14 * 15 + 3 * 15 ** 3, mixed = withKnobAt(old, 2, 16), read = (value) => Array.from({ length: KNOB_SPOTS }, (_, n) => knobAt({ [`${pre}Knobs`]: value }, pre, n));
    assert.deepEqual([read(old), read(mixed), withKnobAt(mixed, 2, 0)], [[9, 14, 0, 3, 0], [9, 14, 16, 3, 0], old]);
    assert.notEqual(hash(at(one)), hash(at(0)), `${pre}: 1か所のノブが替わらない`);
    const bare = at(withKnobAt(0, 0, 1));
    assert.ok(faces(bare) < faces(at(0)), `${pre}: 1か所だけ「なし」にできない`);
  }
  // 場所ごとの色。1桁に1か所。全部まとめて選んだ色は持ち直し、知らない番号は標準に戻す
  for (const [name, at, put, count, shape] of [['KnobColor', knobColorAt, knobColorsWith, KNOB_SPOTS, 2], ...(pre === 'gt' ? [['Tip', tipAt, tipsWith, 3, 24]] : [])]) {
    const key = pre + name, top = range(key), read = (p) => Array.from({ length: count }, (_, n) => at(p, pre, n));
    const one = put({ [key]: 3 }, pre, count, 1, 5);
    assert.deepEqual(read({ [`${key}s`]: one }), Array.from({ length: count }, (_, n) => (n === 1 ? 5 : 3)));
    assert.deepEqual([read({ [key]: 3 }), read({ [`${key}s`]: 31 })], [Array(count).fill(3), Array(count).fill(0)]);
    assert.equal(Array.from({ length: count }).reduce((v, _, n) => put({ [`${key}s`]: v }, pre, count, n, top), 0), range(`${key}s`));
    const look = (more) => hash(make(pre, shape, more)), mixed = [0, 1].map((n) => look({ [`${key}s`]: put({}, pre, count, n, 6) }));
    assert.equal(new Set([look({}), look({ [key]: 6 }), ...mixed]).size, 4, `${key}: 1か所の色だけが替わらない`);
  }
  // どの形でも描ける。付かないペグは標準のまま
  for (let shape = 0; shape <= range(`${pre}Shape`); shape++) {
    if (hidden(`${pre}Shape`, shape)) continue;
    const { pegs, knob } = make(pre, shape, {}, 2).userData.choices;
    const all = make(pre, shape, { [`${pre}Peg`]: pegs.at(-1), [`${pre}Knob`]: 14, [`${pre}Tip`]: 5 }, 2);
    hash(all);
    assert.ok(knob || (pre === 'gt' && shape === FaceParts.ACOUSTIC), `${pre}${shape}: ノブの色が無い`);
    for (let i = 1; i <= range(`${pre}Peg`); i++) if (!pegs.includes(i)) assert.equal(hash(make(pre, shape, { [`${pre}Peg`]: i }, 2)), hash(make(pre, shape, {}, 2)), `${pre}${shape}: 付かないペグ ${i} が描かれる`);
  }
  // 付かないものは標準のまま。リッケンバッカーのベースはブリッジを替えられず、ヘッドの無い形にナットは無い
  if (pre === 'ba') {
    const same = (shape, more) => assert.equal(hash(make('ba', shape, more)), hash(make('ba', shape)), `ba${shape}: 付かない部品が描かれる`);
    assert.deepEqual(make('ba', 12).userData.choices.bridges, []);
    same(12, { baFit: 2 });
    same(1, { baFit: 1 });
    same(1, { baFit: 1000 });
    for (const shape of [2, 8, 11]) for (let i = 1; i < meta.BASS_BRIDGE_NAMES.length; i++) assert.ok(faces(make('ba', shape, { baFit: i })) < faces(make('ba', shape)) + 8000, `ba${shape} ブリッジ ${i}: 面が増えすぎる`);
  } else {
    assert.deepEqual([make('gt', 20).userData.choices.nuts, make('gt', FaceParts.ACOUSTIC).userData.choices.nuts], [[], [0, 1, 2, 3, 4]]);
    // 角付きのヘッドはエクスプローラーだけ。標準は真っすぐで、付け替えると先が後ろへ倒れる
    const horn = { gtFit: withFit(0, 'HeadShape', 1) }, EX = 8;
    const tip = (more) => { const { array } = make('gt', EX, more).geometry.attributes.position; let [y, z] = [-Infinity, 0]; for (let i = 0; i < array.length; i += 3) if (array[i + 1] > y) [y, z] = [array[i + 1], array[i + 2]]; return z; };
    assert.ok(tip({}) - tip(horn) > 0.025, '角付きのヘッドが後ろへ倒れない');
    assert.ok(faces(make('gt', EX, horn)) < faces(make('gt', EX)) + 8000);
    assert.equal(hash(make('gt', 2, horn)), hash(make('gt', 2)), 'ほかの形にもヘッドが付く');
    assert.equal(hash(createGuitar(FaceParts.normalize({ gtShape: EX, ...horn }), 2)), hash(createGuitar(FaceParts.normalize({ gtShape: EX }), 2)), 'コレクションのヘッドが変わる');
    assert.deepEqual([EX, 2].map((gtShape) => headShapesFor({ gtShape }, 'gt')), [[0, 1], [0]]);
    // モデルの標準は、どの項目も保存できる値で、胴の裏にもフチが付き、切り替えはノブの側へ移る
    const model = Object.fromEntries(Object.entries(headStandard('gt', 1)).map(([key, value]) => [`gt${key}`, value]));
    const kept = FaceParts.normalize({ gtShape: EX, ...model });
    for (const [key, value] of Object.entries(model)) assert.equal(kept[key], value, `${key}: 標準の値が残らない`);
    assert.deepEqual(headStandard('gt', 0), {});
    assert.ok(bodyOf({ ...kept, real: true }).backBinding && !bodyOf(kept).backBinding);
    assert.deepEqual([kept, FaceParts.normalize({ gtShape: EX })].map((p) => soundOf(p, 'gt').knobs), [['V', 'T'], ['V0', 'V1', 'T']], 'つまみの役目');
    assert.notEqual(hash(make('gt', EX, model)), hash(make('gt', EX, { ...model, gtFit: 0 })));
    assert.deepEqual([make('gt', 0).userData.choices.plates, make('gt', 2).userData.choices.plates], [[0, 2, 3, 4, 5], []], 'ネジ止めの形だけに板が付く');
  }
  console.log(`  ok   部品: ${pre} のすべての選択肢とすべての形を描ける`);
}
// 編集画面の欄は5つまで（全部で6つまでなら、すべて）。選んでいる物は必ず出る
for (const pre of ['gt', 'ba']) for (let shape = 0; shape <= range(`${pre}Shape`); shape++) {
  if (hidden(`${pre}Shape`, shape)) continue;
  const lists = { Peg: meta.PEG_NAMES[pre].map((_, i) => i), PegButton: meta.PEG_BUTTON_NAMES[pre].map((_, i) => i), Knob: meta.KNOB_ORDER, Nut: meta.NUT_NAMES.map((_, i) => i), Bridge: meta.BASS_BRIDGE_NAMES.map((_, i) => i), ...(pre === 'gt' && { Arm: FaceParts.BRIDGES[shape] }) };
  for (const [name, i] of Object.entries(meta.SAME_AS_STANDARD[pre][shape] || {})) assert.equal(hash(make(pre, shape, { [`${pre}${name}`]: i })), hash(make(pre, shape)), `${pre}${shape} ${name}: ${i} は標準と違う見た目`);
  for (const [name, all] of Object.entries(lists)) for (const chosen of all) {
    const list = meta.featured(pre, shape, name, all, chosen);
    assert.equal(list.length, all.length > 6 ? 5 : all.length, `${pre}${shape} ${name}: 並ぶ数`);
    assert.equal(new Set(list).size, list.length);
    assert.ok(list.includes(chosen) && list.every((i) => all.includes(i)), `${pre}${shape} ${name}: 選んだ ${chosen} が出ない`);
    if (name !== 'Arm') assert.ok(list.includes(0), `${pre}${shape} ${name}: 標準が出ない`);
  }
}
// ピックガードの金・銀は、パーツの色を変えても変わらない。「パーツと同じ」だけが変わる
{
  const { METALS, PICKGUARDS, guardFinish } = await import('../assets/guitar_paint.js');
  assert.deepEqual([14, 22, 23].map((i) => [PICKGUARDS[i], guardFinish(i)]), [[null, 'metal'], [METALS[1], 'metal'], [METALS[0], 'metal']]);
  for (const i of [0, 1, 2]) assert.deepEqual([meta.guardSwatches(i)[14], meta.guardSwatches(i)[22], meta.guardSwatches(i)[23]], [meta.METALS[i][0], meta.METALS[1][0], meta.METALS[0][0]]);
}
// オイルスリック。選んだ部品だけが専用の質感になり、暗くした色も含めて、ほかの色を取り違えない
{
  const { OIL, isOil } = await import('../assets/guitar_paint.js');
  const { darker } = await import('../assets/face_shapes.js');
  const oily = (pre, more) => { const g = make(pre, pre === 'gt' ? 0 : 1, more).geometry; return g.userData.finishes.reduce((sum, f, at) => sum + (f === 'oil' || f === 'deco:oil' ? g.groups[at].count / 3 : 0), 0); }; // 板と胴は deco:oil（ステッカーを貼る面）
  assert.deepEqual([oily('gt', {}), oily('ba', {})], [0, 0]);
  const keys = { gt: { gtMetal: 4, gtTail: 5, gtPegColor: 9, gtTip: 9, gtGuardColor: 21 }, ba: { baMetal: 4, baPegColor: 9, baGuardColor: 21 } };
  for (const [pre, list] of Object.entries(keys)) for (const [key, v] of Object.entries(list)) {
    if (!key.endsWith('GuardColor')) assert.equal(v, range(key), `${key}: オイルスリックは最後の番号`);
    assert.ok(oily(pre, { [key]: v }) > 20, `${key}: オイルスリックにならない`);
  }
  for (const kind of [2, 3, 4, 5, 6, 7, 9, 11]) assert.ok(oily('gt', { gtPuR: kind, gtPuColor: 6 }) > 20, `ピックアップ ${kind}`);
  for (const kind of [2, 3, 4, 5, 6]) assert.ok(oily('ba', { baPuR: kind, baPuColor: 6 }) > 20, `ベースのピックアップ ${kind}`);
  // ノブは金属のものだけ。樹脂のノブでは標準の色のまま
  assert.deepEqual([range('gtKnobColor'), range('baKnobColor')], [18, 18]);
  for (const [knob, metal] of [[0, false], [2, false], [6, false], [12, false], [13, false], [9, true], [10, true], [11, true], [23, true], [24, true], [25, false], [26, false]]) assert.equal(oily('gt', { gtKnob: knob, gtKnobColor: 11 }) > 20, metal, `ノブ ${knob}`);
  assert.ok(make('gt', 1, { gtGuard: 1 }).userData.choices.metalKnob && make('ba', 7).userData.choices.metalKnob && !make('gt', 2).userData.choices.metalKnob);
  assert.ok(oily('gt', { gtPuR: 3, gtPuRing: 8 }) > 20, 'エスカッション');
  for (const t of [0, 0.08, 0.18, 0.36, 0.5]) assert.ok(isOil(darker(OIL, t)));
  for (const hex of FaceParts.INSTRUMENT_COLORS.concat(meta.PICKGUARD_COLORS, meta.KNOB_COLOR_SWATCHES)) if (/^#/.test(hex)) for (const t of [0, 0.18, 0.36, 0.5]) assert.ok(!isOil(darker(hex, t)), `${hex} をオイルスリックと取り違える`);
}
// 小さいヘッドに大きい板の糸巻きは付かない
assert.deepEqual(pegsFor('ba', { pegs: [[-11, -59], [-11, -113], [13, -98], [13, -52]] }), [0, 2, 3]);
// コレクションの人形（デフォルメ）は変わらない
{
  const plain = (more) => hash(createGuitar(FaceParts.normalize({ gtShape: 0, ...more }), 2));
  assert.equal(plain({ gtPeg: 5, gtKnob: 14, gtTip: 6, gtKnobColor: 3, gtFit: 5630 }), plain({}), 'コレクションの楽器が変わる');
}
console.log('  ok   部品: 入らないペグとコレクションは標準のまま');

// 部品ごとの金具の色: 選んだ部品の色だけが変わり、形は同じ。テールピースは駒と別に持てる
{
  const { HARDWARE } = await import('../assets/face_shapes.js');
  const { hardwareOf, withHardware } = await import('../assets/guitar_screws.js');
  const all = HARDWARE.reduce((v, part) => withHardware(v, part, 5), 0);
  assert.equal(all, range('gtMetals'));
  assert.equal(hardwareOf(withHardware(all, 'peg', 2), 'peg'), 2);
  const lp = (more = {}) => make('gt', 2, more);
  const plain = lp(), parts = plain.userData.choices.metals;
  assert.ok(['bridge', 'tail', 'peg', 'pickup'].every((part) => parts.includes(part)), `レスポールの金具の部品: ${parts}`);
  assert.ok(!make('gt', 0).userData.choices.metals.includes('tail'), 'シンクロは、テールピースを分けない');
  assert.ok(!make('ba', 0).userData.choices.metals.includes('tail'), 'ベースは、テールピースを分けない');
  for (const more of [{ gtMetals: withHardware(0, 'bridge', 2) }, { gtMetals: withHardware(0, 'peg', 2) }, { gtTail: 2 }]) {
    const m = lp(more);
    assert.equal(faces(m), faces(plain));
    assert.notEqual(hash(m), hash(plain), `${JSON.stringify(more)} で色が変わらない`);
  }
  console.log('  ok   部品: 金具の色は部品ごとに選べる');
}
