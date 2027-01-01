/* 楽器シミュレーターの音（弦・木・ピックアップの計算）。node v3/tests/instrument_sound.test.mjs */
import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.FaceParts = require('../assets/face_parts.js');
const stub = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => stub()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };
const { soundOf, toneOf, withTone, BODY_WOOD_NAMES, GAUGE_NAMES, stringTypeNames, windingOf, TURNS_NAMES, WIRE_NAMES, POT_NAMES } = await import('../assets/instrument_sound.js');
const { pitch, beamModes, prepare, partialsOf, swing, pluck, fretsUnder, pickOf, PICK_KINDS, sing, rewind, mostTurns, netOf, circuit, equalize, taper, restOf, evenOf, PICKUPS, FLOWS, FLOW_RATE, gapOf } = await import('../assets/instrument_voice.js');

const { halfway } = await import('../assets/guitar_wiring.js');
const { FIVE_OF } = await import('../assets/guitar_shapes.js');

const RATE = 44100;
const make = (pre, shape, more = {}) => FaceParts.normalize({ ...Object.fromEntries(Object.entries(FaceParts.SHAPE_DEFAULTS[pre][shape] || {}).map(([k, v]) => [pre + k, v])), [`${pre}Shape`]: shape, ...more });
const tone = (type = 0, gauge = 0, body = 0) => withTone(withTone(withTone(0, 'Type', type), 'Gauge', gauge), 'Body', body);
const build = (pre, shape, more) => prepare(structuredClone(soundOf(make(pre, shape, more), pre))); // Worker に渡せる形かも確かめる
const loud = (w, from = 0, to = w.length) => { let sum = 0; for (let i = from; i < to; i++) sum += w[i] * w[i]; return Math.sqrt(sum / (to - from)); };
const near = (a, b, rate, text) => assert.ok(Math.abs(a / b - 1) < rate, `${text}: ${a} と ${b}`);
/** f の成分の大きさ */
const level = (w, f, from = 4410, n = 22050) => { let [c, s] = [0, 0]; for (let i = 0; i < n; i++) { const v = w[from + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)), t = 2 * Math.PI * f * i / RATE; c += v * Math.cos(t); s += v * Math.sin(t); } return Math.hypot(c, s); };
const db = (a, b) => 20 * Math.log10(a / b);

/* 木: 太さの変わらない棒は、公式の値と同じ高さで揺れる */
const beam = beamModes(Array.from({ length: 28 }, () => ({ len: 1 / 28, ei: 100, m: 1 })));
[4.73004, 7.8532, 10.9956].forEach((b, i) => near(beam[i].f, b * b * 10 / (2 * Math.PI), 0.002, `棒の揺れ ${i + 1}`));
console.log('  ok   音: 棒の揺れが公式の値と合う');

/* 項目: 3つの選択を1つの数にまとめても混ざらない */
for (const pre of ['gt', 'ba']) {
  const types = stringTypeNames(make(pre, 0), pre).length;
  for (let t = 0; t < types; t++) for (let g = 0; g < GAUGE_NAMES.length; g++) for (let b = 0; b < BODY_WOOD_NAMES.length; b++) {
    const v = tone(t, g, b);
    assert.deepEqual([toneOf(v, 'Type'), toneOf(v, 'Gauge'), toneOf(v, 'Body')], [t, g, b]);
    assert.ok(v <= FaceParts.FIELDS[`${pre}Tone`][1], `${pre}Tone が上限を超える: ${v}`);
  }
}
console.log('  ok   音: 弦と木材の項目が混ざらない');

/* すべての形で鳴る。ふつうの強さなら割れず、ビビりも残らない */
let shapes = 0;
for (const pre of ['gt', 'ba']) for (let i = 0; i <= FaceParts.FIELDS[`${pre}Shape`][1]; i++) {
  if (make(pre, i)[`${pre}Shape`] !== i) continue;
  const sound = build(pre, i);
  for (const string of [0, sound.count - 1]) {
    const w = pluck(sound, { string, seconds: 1 }), name = `${pre} ${i} の ${string}`;
    assert.ok(w.every(Number.isFinite), `${name}: 数でない値`);
    const top = w.reduce((a, v) => Math.max(a, Math.abs(v)), 0) * (sound.bass || sound.acoustic ? 1 : evenOf(sound.pickups)); // アンプを通さないときの大きさ
    assert.ok(top > 0.05 && top < 1.3, `${name}: 大きさ ${top}`);
    assert.ok(loud(w, 22050, 30000) > 0.002, `${name}: すぐ消える`);
  }
  shapes++;
}
console.log(`  ok   音: ${shapes} 種類の形がすべて鳴る`);

/* 高さ: 1倍音がその音の高さにあり、半音ずれた所には無い */
const strat = build('gt', 0), bass = build('ba', 0), acoustic = build('gt', 10);
for (const [sound, notes] of [[strat, [[0, 0], [0, 7], [5, 0], [5, 12]]], [bass, [[0, 5], [3, 0]]], [acoustic, [[1, 0], [5, 3]]]]) for (const [string, fret] of notes) {
  const w = pluck(sound, { string, fret, seconds: 1 }), f = pitch(sound.strings[string].midi + fret);
  assert.ok(level(w, f) > 4 * level(w, f * 2 ** (1 / 12)) && level(w, f) > 4 * level(w, f * 2 ** (-1 / 12)), `高さが違う: 弦 ${string} の ${fret}`);
}
const low = partialsOf(strat, 0, 0).list.filter((q) => !q.side);
assert.ok(low[19].f / low[0].f > 20.02, '硬い弦の倍音は上ずる');
console.log('  ok   音: 高さが合い、倍音は上ずる');

/* 弦: 力を抜いた後は揺れが増えず、弾く前は止まっている */
const calm = swing(strat, { string: 2 }), hard = swing(bass, { string: 0, force: 2 });
assert.ok(calm.gone > 0 && calm.gone < 0.02 * RATE, 'ピックが弦から外れない');
assert.equal(calm.hits, 0, 'ふつうの強さで、フレットに当たる');
assert.ok(hard.hits > 0, '強く弾いても、フレットに当たらない');
const under = fretsUnder(strat, 0, 3);
assert.ok(under.length === strat.frets - 3 && under.every(({ room }) => room > 0), '押さえただけで、ほかのフレットに当たる');
/* 弾く前の形は、力のつり合いから決まる三角形と同じ */
const at = 0.12, L = calm.L, s = calm.string, g = calm.gone;
let bend = 0;
for (let m = 0; m < calm.list.length; m++) if (!calm.list[m].side) bend += calm.line[(g - 8) * calm.list.length + m] * Math.sin(calm.list[m].k * at);
near(-bend, pickOf({}, 'gt').push(1) * 0.5 * at * (L - at) / (s.tension * L), 0.35, '弾く直前の弦の位置');
const energy = (i) => { let sum = 0; for (let m = 0; m < hard.list.length; m++) { const w = 2 * Math.PI * hard.list[m].f, x = hard.line[i * hard.list.length + m], y = hard.line[(i - 1) * hard.list.length + m]; sum += ((x - y) * RATE) ** 2 + (w * (x + y) / 2) ** 2; } return sum; };
assert.ok(energy(hard.steps - 1) < energy(hard.gone + 2) * 1.02, 'フレットに当たって揺れが増えた');
console.log('  ok   音: ピックが弦を外し、強く弾いたときだけフレットに当たる');

/* 強さと位置: 強いほど大きく、駒に近いほど高い音が多い */
const A = pitch(strat.strings[1].midi), high = (w) => level(w, A * 5) / level(w, A);
const note = (sound, more) => pluck(sound, { string: 1, seconds: 1, ...more });
assert.ok(loud(note(strat, { force: 1.5 })) > 1.3 * loud(note(strat, { force: 0.6 })), '強さが効かない');
assert.ok(high(note(strat, { at: 0.04 })) > high(note(strat, { at: 0.25 })), '弾く位置が効かない');
assert.ok(high(note(strat, { picks: [2] })) > 2 * high(note(strat, { picks: [0] })), 'リアはフロントより高い音が多い');
/** 高い音の割合。2回の差をとると、高い音ほど大きく残る */
const treble = (w) => { let sum = 0; for (let i = 2; i < 11025; i++) sum += (w[i] - 2 * w[i - 1] + w[i - 2]) ** 2; return Math.sqrt(sum / 11025) / loud(w, 0, 11025); };
assert.ok(treble(note(strat, { tone: 0 })) < 0.5 * treble(note(strat, {})), 'トーンが効かない');
console.log('  ok   音: 強さ・弾く位置・ピックアップ・トーンで変わる');

/* ピック: 薄いほど小さく明るく、厚いほど大きく丸い。硬い素材ほど強く弾ける */
const [thin, thick] = [0.46, 1.5].map((mm) => note(strat, { tool: { kind: 'celluloid', mm } }));
assert.ok(loud(thick) > 1.3 * loud(thin), '厚さで大きさが変わらない');
assert.ok(treble(thin) > 1.1 * treble(thick), '薄いピックが明るくない');
['nylon', 'celluloid', 'tortex', 'ultem'].reduce((soft, kind) => { assert.ok(pickOf({ kind }, 'gt').push(1) > pickOf({ kind: soft }, 'gt').push(1), `素材で変わらない: ${kind}`); return kind; });
for (const pre of ['gt', 'ba']) for (const kind of ['finger', ...Object.keys(PICK_KINDS)]) for (const mm of [0.4, 2]) for (const force of [0.4, 2]) {
  const w = swing(pre === 'gt' ? strat : bass, { string: 0, force, tool: { kind, mm } });
  assert.ok(w.gone > 0 && w.line.every(Number.isFinite), `${pre} ${kind} ${mm}: 弦から外れない`);
}
assert.ok(treble(note(bass, { tool: { kind: 'celluloid' } })) > 1.5 * treble(note(bass)), 'ベースのピック弾きが明るくない');
console.log('  ok   音: ピックの厚さ・素材と、指で変わる');

/* 巻き数と回路: 共振は実測の式（arXiv:2409.19782 の式5・6、8350 回のストラト）と同じだけ動く */
const f0 = ({ h, c }) => 1 / (2 * Math.PI * Math.sqrt(h * c * 1e-12)), paper = (n, thin) => (thin ? 2.54e4 * Math.exp(-1.06e-4 * n) : 3.33e4 * Math.exp(-1.14e-4 * n));
near(f0(rewind('single', { turns: 0.75 })) / f0(PICKUPS.single), paper(6262) / paper(8350), 0.07, '巻き数による共振の動き');
near(f0(rewind('single', { wire: 0.056 })) / f0(PICKUPS.single), paper(8350, true) / paper(8350), 0.07, '線の太さによる共振の動き');
assert.ok(rewind('single', { turns: 1.9 }).turns === mostTurns('single'), '巻き枠に入らない量を巻けた');
const wound = (turns, wire = 0, pot = 0, curve = 0) => build('gt', 0, { gtTone: [['Turns', turns], ['Wire', wire], ['Pot', pot], ['Curve', curve]].reduce((v, [name, i]) => withTone(v, name, i), 0) });
assert.ok(loud(note(wound(5))) > 1.05 * loud(note(wound(1))) && treble(note(wound(5))) < treble(note(wound(1))), '多く巻いても、大きく丸くならない');
const limit = FaceParts.FIELDS.gtTone[1], most9 = [['Type', 3], ['Gauge', 2], ['Body', 7], ['Turns', TURNS_NAMES.length - 1], ['Wire', WIRE_NAMES.length - 1], ['Pot', POT_NAMES.length - 1], ['Curve', 1], ['Dense', 2], ['NeckDense', 2]].reduce((v, [name, i]) => withTone(v, name, i), 0);
assert.ok(most9 <= limit && FaceParts.FIELDS.baTone[1] === limit, `Tone の上限 ${limit} を超える: ${most9}`);
assert.deepEqual([windingOf(make('gt', 0), 'gt').wire, windingOf(make('gt', 0), 'gt').pot, windingOf(make('gt', 10), 'gt')], [1, 1, null], '標準の線と抵抗');
/* 可変抵抗器: A は半分で 15%。同じ位置なら、B より暗い */
assert.deepEqual([taper(0), taper(0.5), taper(1), taper(0.5, 'B')], [0, 0.15, 1, 0.5]);
assert.ok(treble(note(wound(0, 0, 0, 0), { tone: 0.4 })) < treble(note(wound(0, 0, 0, 1), { tone: 0.4 })), 'A と B のカーブで変わらない');
assert.ok(loud(note(strat, { volume: 0.5 })) < 0.4 * loud(note(strat)), 'ボリュームが効かない');
assert.ok(loud(note(strat, { volume: 0 })) < 0.01 * loud(note(strat)), 'ボリューム 0 で鳴る');
/* 回路は、複素数で解いた答えと合う */
for (const [volume, tone] of [[1, 1], [0.6, 0.3], [1, 0]]) for (const f of [200, 2000, 5000]) {
  const net = netOf(strat, [rewind('single')], { volume, tone }), w = 2 * Math.PI * f;
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]], inv = ([a, b]) => [a / (a * a + b * b), -b / (a * a + b * b)], abs = ([a, b]) => Math.hypot(a, b);
  const far = [1 / net.low + 1 / net.amp, w * net.cable], branch = inv(add([net.top, 0], inv(far))), all = inv(add(add([0, w * net.coil], inv([net.tone, -1 / (w * net.cap)])), branch));
  const gain = abs(all) / abs(add(all, [net.r, w * net.h])) * abs(branch) / abs(far);
  const { out } = circuit(Float64Array.from({ length: RATE }, (_, i) => Math.sin(w * i / RATE)), RATE, net);
  near(loud(out, 22050) * Math.SQRT2, gain, f > 4000 ? 0.12 : 0.03, `回路 ${volume} ${tone} ${f}Hz`);
}
/* レブスターの5段: 2・4段目は、片方がコンデンサ越し。複素数で解いた答えと合い、低い音は3段目より細い */
{
  const revstar = build('gt', 11), add = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], inv = ([a, b]) => [a / (a * a + b * b), -b / (a * a + b * b)];
  assert.deepEqual([revstar.choices, revstar.thins, revstar.start], [[[0], [0, 1], [0, 1], [0, 1], [1]], [null, 1, null, 0, null], 4]);
  for (const volume of [1, 0.6]) for (const f of [200, 2000, 5000]) {
    const net = netOf(revstar, [rewind('hum'), rewind('hum')], { volume, thin: 1 }), { side } = net, w = 2 * Math.PI * f;
    const far = [1 / net.low + 1 / net.amp, w * net.cable], branch = inv(add([net.top, 0], inv(far)));
    const y1 = inv([net.r, w * net.h]), y2 = inv([side.r, w * side.h]), c = [0, w * side.cut], own = add(y2, [0, w * side.coil]);
    const link = inv(add(own, c)), load = add(add([0, w * net.coil], inv([net.tone, -1 / (w * net.cap)])), branch); // もう1つの出口を消去する
    const through = mul(c, link), x = mul(add(y1, mul(through, y2)), inv(add(add(y1, load), add(c, mul(mul(through, c), [-1, 0])))));
    const fine = RATE * 4, wave = Float64Array.from({ length: fine }, (_, i) => Math.sin(w * i / fine)), { out } = circuit(wave, fine, net, wave); // 細かく刻んで、刻みのずれを除く
    near(loud(out, fine / 2) * Math.SQRT2, Math.hypot(...x) * Math.hypot(...branch) / Math.hypot(...far), 0.03, `コンデンサ越しの回路 ${volume} ${f}Hz`);
  }
  const at = (i) => note(revstar, { picks: revstar.choices[i], thin: revstar.thins[i] });
  const [front, both, back] = [1, 2, 3].map(at);
  assert.ok([front, both, back].every((v) => v.every(Number.isFinite)) && new Set([front, both, back].map((v) => loud(v))).size === 3, '3つの段で音が変わらない');
  console.log(`  ok   音: レブスターの2・4段目は、コンデンサ越しの回路の答えと合う（3段目との差 ${db(loud(front), loud(both)).toFixed(1)} / ${db(loud(back), loud(both)).toFixed(1)} dB、高い音の割合 ${[0, 1, 2, 3, 4].map((i) => treble(at(i)).toFixed(3)).join(' ')}）`);
}
/* TRBX の低音・中音・高音: 節点の式を複素数で解いた答え（dB）と合う。真ん中では変わらず、パッシブではトーンが効く */
{
  const bass = build('ba', 6), flat = { low: 0.5, mid: 0.5, high: 0.5 }, tones = [40, 160, 400, 1000, 4000];
  for (const [turned, want] of [[{}, [0, 0, 0, -0.1, -0.2]], [{ low: 1 }, [14.5, 5.5, 0.9, -0.6, -0.3]], [{ mid: 1 }, [0.5, 4.8, 10.9, 4.8, -0.9]], [{ high: 1 }, [0.1, 0.3, 1, 3.7, 12.3]]]) tones.forEach((f, i) => {
    const { out } = equalize(Float64Array.from({ length: RATE }, (_, n) => Math.sin(2 * Math.PI * f * n / RATE)), RATE, { ...flat, ...turned }), got = db(loud(out, RATE / 2) * Math.SQRT2, 1);
    assert.ok(Math.abs(got - want[i]) < 0.4, `TRBX の回路 ${JSON.stringify(turned)} ${f}Hz: ${got} と ${want[i]}`);
  });
  const at = (eq, more) => note(bass, { eq: { on: true, ...flat, ...eq }, ...more });
  assert.ok(treble(at({ high: 1 })) > treble(at({})) && treble(at({})) > treble(at({ high: 0 })) && loud(at({ low: 1 })) > loud(at({ low: 0 })), 'つまみで音が変わらない');
  assert.deepEqual(at({}, { tone: 0 }), at({}), 'アクティブではトーンがつながっていない');
  assert.ok(treble(at({ on: false }, { tone: 0 })) < treble(at({ on: false })) && loud(at({ on: false, low: 1 })) === loud(at({ on: false, low: 0 })), 'パッシブではトーンだけが効く');
  const { flow } = sing(bass, { string: 1, seconds: 1, eq: { on: true, ...flat } });
  assert.ok(flow.length === FLOW_RATE * FLOWS.length && flow.every(Number.isFinite), 'TRBX の電流');
  console.log('  ok   音: TRBX の低音・中音・高音のつまみが、回路の答えと合う');
}
/* つまみ: 全開（TRBX は真ん中）なら、つまみを渡さない計算と同じ大きさ。音量を絞れば小さくなり、トーンを絞れば高い音が減る。胴の絵のつまみと数が合う */
{
  const { createGuitar, createBass } = await import('../assets/guitar_build.js');
  const { GRETSCHES } = await import('../assets/guitar_rules.js');
  const sharp = (w) => { let sum = 0; for (let f = 3000; f < 5000; f += 20) sum += level(w, f, 2000, 12000) ** 2; return db(Math.sqrt(sum), 1); }; // 3〜5kHz
  let count = 0;
  for (const pre of ['gt', 'ba']) for (let i = 0; i <= FaceParts.FIELDS[`${pre}Shape`][1]; i++) {
    if (make(pre, i)[`${pre}Shape`] !== i) continue;
    const s = build(pre, i);
    if (!s.knobs.length) continue;
    const at = Math.floor(s.choices.length / 2), rest = restOf(s), name = `${pre} ${i}`, base = { picks: s.choices[at], thin: s.thins[at] ?? null, seconds: 0.4 };
    const plain = loud(note(s, { ...base, eq: s.eq ? { on: true, low: 0.5, mid: 0.5, high: 0.5 } : null })), play = (more, on = true) => note(s, { ...base, on, turns: { ...rest, ...more } }), full = play();
    assert.ok(Math.abs(db(loud(full), plain)) < 1, `${name}: つまみが初めの位置で ${db(loud(full), plain).toFixed(1)} dB ずれる`);
    const off = (kind) => Object.fromEntries(s.knobs.filter((k) => k[0] === kind).map((k) => [k, 0])), hush = play(off('V'));
    assert.ok(hush.every(Number.isFinite) && db(loud(hush), loud(full)) < -25, `${name}: 音量を絞っても ${db(loud(hush), loud(full)).toFixed(1)} dB`);
    if (s.knobs.some((k) => k[0] === 'T')) assert.ok(sharp(play(off('T'), false)) < sharp(play({}, false)) - 6, `${name}: トーンを絞っても高い音が減らない`);
    const { knobs: drawn, levers, strings } = (pre === 'gt' ? createGuitar : createBass)({ ...make(pre, i), real: true, screws: true }, 3).userData;
    assert.ok(drawn.length >= s.knobs.length && drawn.every((k) => k.to > k.from && k.r > 0.004 && k.r < 0.02), `${name}: 胴のつまみ ${drawn.length} と役目 ${s.knobs}`);
    assert.ok(strings.length === s.count && strings.every(({ low, nut }, n) => nut[1] - low[1] > 0.5 && (!n || low[0] > strings[n - 1].low[0])), `${name}: 弾く弦の位置`);
    const picks = levers.filter((v) => v.kind === 'blade' || v.kind === 'toggle');
    assert.ok(s.choices.length < 2 || picks.length || levers.filter((v) => v.kind === 'slide').length === 2, `${name}: ピックアップを選ぶ切り替えが胴に無い`);
    assert.ok(levers.every((v) => v.to > v.from && v.high - v.low > 0.004), `${name}: 切り替えの動く部分`);
    if (pre === 'gt' && GRETSCHES.includes(i)) assert.ok(picks.every(({ axis }) => axis.x < -0.15 && Math.abs(axis.y) < 0.02), `${name}: 切り替えが弦と直角に動かない`);
    count++;
  }
  console.log(`  ok   音: ${count} の形で、楽器のつまみごとに音が変わり、弦と切り替えの位置がある`);
}
/* 箱物: 胴の揺れの表が効く。中空は音程ごとの伸びの差が大きく、ソリッドは表を持たない。真ん中に木のある ES-335 は、中空よりソリッドに近い */
{
  const last = (sound) => Array.from({ length: 13 }, (_, fret) => 6.91 / partialsOf(sound, 2, fret).list[0].decay), least = (list) => Math.min(...list), mid = (list) => [...list].sort((a, b) => a - b)[6];
  const [hollow, semi] = [build('gt', 12), build('gt', 5)];
  assert.ok(!strat.wood.box && !build('gt', 2).wood.box && !acoustic.wood.box, '箱物でない形が、箱物の表を持つ');
  for (const [pre, list] of [['gt', FaceParts.F_HOLES.gtShape], ['ba', FaceParts.F_HOLES.baShape]]) for (const i of list) {
    const s = build(pre, i, { [`${pre}FHole`]: 1 }), { box } = s.wood;
    assert.ok(box?.length > 8 && box.every((m) => m.f > 20 && m.loss > 0 && m.top.length === m.at.length && Number.isFinite(m.foot)), `${pre} ${i}: 箱物の表`);
  }
  assert.ok(mid(last(hollow)) < 0.8 * mid(last(semi)) && least(last(hollow)) < 0.5 * mid(last(hollow)), '中空の胴で、伸びが変わらない');
  const w = pluck(hollow, { string: 1, seconds: 1 }), still = pluck({ ...hollow, wood: { ...hollow.wood, box: null } }, { string: 1, seconds: 1 }), moved = db(loud(w.map((v, i) => v - still[i])), loud(still));
  assert.ok(moved > -70 && moved < -20, `表板の動きがピックアップへ入る分 ${moved}`);
  console.log(`  ok   音: 箱物の胴の揺れで伸びが変わる（3弦の伸びの中央値 中空 ${mid(last(hollow)).toFixed(1)} 秒、ES-335 ${mid(last(semi)).toFixed(1)} 秒。表板の動きの分 ${moved.toFixed(0)} dB）`);
}
/* アーム: Kemp 2017（PLoS ONE 12）の、ストラトの寸法と実測（0.085 rad 引き上げたときのセント）と合う */
{
  const { ARMS, bendOf, flutterOf, settle } = await import('../assets/instrument_bend.js'), { createGuitar } = await import('../assets/guitar_build.js');
  const cents = (ratio) => 1200 * Math.log2(ratio), S = 0.648, core = 0.00025;
  const paper = [[329.63, 159.1, 9.2, 1.13, 1, 105], [246.94, 135.4, 9.9, 1.11, 1, 185], [196, 112.3, 11.3, 1.04, 1, 300], [146.83, 87.9, 11, 1.09, 2.76, 222], [110, 64.5, 10.7, 1.01, 3.59, 285], [82.41, 41.1, 10.6, 0.95, 4.76, 356]]; // [Hz, ナットから糸巻き mm, 軸から弦 mm, その角度, 弦の重さ ÷ 芯の重さ, 実測]
  const got = paper.map(([f, nut, r, phi, heavy]) => cents(bendOf({ tilt: true, r: r / 1000, phi }, { core, tension: 7860 * heavy * Math.PI * core * core / 4 * (2 * S * f) ** 2 }, { scale: S, rest: nut / 1000 }, -0.085)));
  got.forEach((v, i) => near(v, paper[i][5], 0.08, `アーム ${i + 1}弦（論文の実測）`));
  let count = 0;
  FaceParts.BRIDGES.forEach((list, shape) => list.forEach((gtArm) => {
    const p = make('gt', shape, { gtArm });
    if (p.gtArm !== gtArm || !FaceParts.hasArm(p)) return;
    const { arm, strings } = createGuitar({ ...p, real: true, screws: true }, 3).userData, name = `gt ${shape} のブリッジ ${gtArm}`, s = build('gt', shape, { gtArm }), kind = ARMS[arm?.kind];
    assert.ok(kind && arm.spans.some((v) => v.role === 'arm') && arm.spans.every((v) => v.to > v.from) && arm.pin.every(Number.isFinite), `${name}: アームの動く所`);
    assert.ok(arm.strings.length === 6 && arm.strings.every(({ peg, from, to }) => peg > 0.02 && peg < 0.3 && to > from), `${name}: 糸巻きまでの長さ`);
    const rest = (i) => ({ scale: s.scale, rest: arm.strings[i].peg * s.scale / (strings[0].nut[1] - strings[0].low[1]) }), all = (a) => s.strings.map((v, i) => cents(bendOf(kind, v, rest(i), a)));
    assert.ok(all(0).every((v) => Math.abs(v) < 1e-6) && all(kind.down).every((v) => v < -50) && all(-kind.up).every((v) => v > 30 && v < 500), `${name}: ${all(kind.down).map(Math.round)} / ${all(-kind.up).map(Math.round)}`);
    const { hz, decay } = flutterOf(kind, s.strings, { scale: s.scale, rests: s.strings.map((_, i) => rest(i).rest) });
    assert.ok(hz > 5 && hz < 80 && Math.abs(settle({ hz, decay }, kind.down, 1.5)) < 0.001, `${name}: 離した後の揺れ ${hz}Hz`);
    count++;
  }));
  console.log(`  ok   音: アームで変わる高さが論文の実測と合う（計算 ${got.map((v) => v.toFixed(0)).join('・')}、実測 ${paper.map((v) => v[5]).join('・')} セント）。${count} の組み合わせで動く`);
}
/* 台ごと傾くトレモロ: 台を留めるネジか柱の列が支点で、ネジと柱は動かない */
{
  const { createGuitar } = await import('../assets/guitar_build.js'), { ARMS } = await import('../assets/instrument_bend.js');
  let count = 0;
  for (const [shape, gtArm] of [[0, 2], [0, 3], [1, 2], [9, 2], [13, 2], [15, 2]]) {
    const guitar = createGuitar({ ...make('gt', shape, { gtArm }), real: true, screws: true }, 3), { arm, strings } = guitar.userData, at = guitar.geometry.attributes.position, name = `gt ${shape} のブリッジ ${gtArm}`;
    const moved = (i) => arm.spans.some(({ role, from, to }) => role !== 'line' && i >= from && i < to), { names, owner } = guitar.geometry.userData.parts ?? { names: [], owner: [] }, screw = names.indexOf('bscrew');
    const near = strings[0].nut[1] - strings[0].low[1], mm = 648 / near, gap = (arm.y - strings[5].low[1]) * mm;
    assert.ok(gap > 5 && gap < 13, `${name}: 1弦の駒から支点まで ${gap}mm`);
    const fixed = []; // 支点のネジ（柱は部品の名前が無いので、支点のまわりの動かない頂点）
    for (let i = 0; i < at.count; i++) if (!moved(i) && (screw < 0 || owner[i] === screw) && Math.abs(at.getY(i) - arm.y) * mm < 4 && Math.abs(at.getZ(i) - arm.z) * mm < 3 && Math.abs(at.getX(i)) * mm < 45) fixed.push(at.getY(i));
    assert.ok(fixed.length > 20, `${name}: 動かないネジか柱`);
    const middle = (Math.max(...fixed) + Math.min(...fixed)) / 2;
    if (screw >= 0) assert.ok(Math.abs(middle - arm.y) * mm < 0.5, `${name}: ネジの列 ${(middle - arm.y) * mm}mm が支点とずれる`);
    assert.ok(!(screw >= 0 && [...owner].some((v, i) => v === screw && moved(i))), `${name}: 支点のネジが動く`);
    if (gtArm === 2 && shape !== 9) { // 台の後ろは浮いていて、いっぱいまで引いても胴に沈まない
      const { from, to } = arm.spans[0], points = Array.from({ length: to - from }, (_, i) => [(at.getY(from + i) - arm.y) * mm, (at.getZ(from + i) - arm.z) * mm]), up = ARMS[arm.kind].up;
      const floor = Math.min(...points.filter(([y]) => Math.abs(y) < 5).map(([, z]) => z)), rear = points.filter(([y]) => y < -30), low = Math.min(...rear.map(([, z]) => z)) - floor, pulled = Math.min(...rear.map(([y, z]) => z * Math.cos(up) + y * Math.sin(up))) - floor;
      assert.ok(low > 2 && low < 4.5 && pulled > -0.5 && pulled < 1.5, `${name}: 台の後ろの高さ ${low.toFixed(1)}mm、引いたとき ${pulled.toFixed(1)}mm`);
    }
    count++;
  }
  console.log(`  ok   トレモロの支点が、台を留めるネジか柱の列にある（${count} 種類）`);
}
/* ジャズマスターとジャガーの弦留め: 刃を支点に、弦を掛ける金具と受けがアームと傾き、駒から後ろの弦も付いていく */
{
  const { createGuitar } = await import('../assets/guitar_build.js');
  for (const gtGuard of [1, 2]) {
    const guitar = createGuitar({ ...make('gt', 3, { gtArm: 2, gtGuard }), real: true, screws: true }, 3), { arm, strings } = guitar.userData, at = guitar.geometry.attributes.position, name = `ジャズマスター（ガード ${gtGuard}）`;
    const [rocks, tails] = ['rock', 'rope'].map((role) => arm.spans.filter((v) => v.role === role)), rows = rocks.flatMap(({ from, to }) => Array.from({ length: to - from }, (_, i) => at.getY(from + i)));
    assert.ok(Math.min(...rows) < arm.y && Math.max(...rows) > arm.pin[1], `${name}: 金具とアームの受けが動く`);
    assert.ok(arm.y < arm.pin[1] - 0.03 && tails.length === 6, `${name}: 支点はアームの受けより後ろ`);
    tails.forEach(({ low, mid, nut, from, to }, i) => assert.ok(low[1] === arm.y && low[2] > arm.z && mid[1] === strings[i].low[1] && nut[1] === strings[i].nut[1] && Array.from({ length: to - from }, (_, k) => at.getY(from + k)).some((y) => Math.abs(y - low[1]) < 0.004), `${name}: ${i + 1}本目の弦の端が金具に付いていく`));
    const slide = (strings[0].low[2] - arm.sway.z) * arm.sway.turn, pull = tails[0].low[2] - arm.z; // 1rad あたりの、ブリッジの上と弦留めの動き
    assert.ok(arm.spans.some((v) => v.role === 'sway') && slide > pull * 0.7 && slide < pull, `${name}: ブリッジは弦留めより少し小さく揺れる`);
  }
  console.log('  ok   ジャズマスターとジャガーの弦留めとブリッジが、アームと一緒に動く');
}
/* 電流: 絵の並びに 1/60 秒ごと。アコースティックには無い。鳴っている間は見える大きさが残る */
const { flow } = sing(strat, { string: 1, seconds: 4 }), row = (sec) => FLOWS.map((_, j) => flow[Math.floor(sec * FLOW_RATE) * FLOWS.length + j]);
assert.ok(flow.length === 4 * FLOW_RATE * FLOWS.length && flow.every(Number.isFinite) && sing(acoustic, { string: 1, seconds: 1 }).flow === null);
assert.ok(row(0.2)[0] > row(0.2)[6] && db(row(3)[0], row(0.2)[0]) > -45, '電流の大きさ');
console.log(`  ok   音: 巻き数・線の太さ・可変抵抗器が効き、回路の答えと電流が合う（3 秒後の電流 ${db(row(3)[0], row(0.2)[0]).toFixed(0)} dB）`);

/* 弦と木: 弦は伸びが変わる。木は実物と同じく、ソリッドではわずかしか変わらない */
const fade = (w) => db(loud(w, 88200, 110250), loud(w, 4410, 26460));
/* フィルタートロン（グレッチ）は、ストラトの単巻きより小さくならない */
{
  const power = (shape) => { const s = build('gt', shape); return Math.hypot(...[0, 1, 2, 3, 4, 5].map((string) => loud(pluck(s, { string, seconds: 1 })))); };
  assert.ok(db(power(12), power(0)) > -1, `グレッチがストラトより小さい: ${db(power(12), power(0)).toFixed(1)}dB`);
  console.log('  ok   音: フィルタートロンはストラトと同じくらいの大きさ');
}

const held = (more) => note(build('gt', 0, more), { seconds: 3 });
const base = held();
assert.ok(fade(held({ gtTone: tone(3) })) < fade(base) - 1, 'フラットワウンドは早く消える');
let [most, total] = [0, 0]; // 倍音ごとの違いの最大と、音全体の大きさの違いの最大
for (let b = 1; b < BODY_WOOD_NAMES.length; b++) { const w = held({ gtTone: tone(0, 0, b) }); total = Math.max(total, Math.abs(db(loud(w), loud(base)))); for (let n = 1; n <= 6; n++) most = Math.max(most, Math.abs(db(level(w, A * n), level(base, A * n)))); }
assert.ok(most > 0.1 && total < 1, `木による違いが、わずかでない: 倍音 ${most} 全体 ${total}`);
console.log(`  ok   音: 弦で伸びが変わる。木の違いは全体で最大 ${total.toFixed(1)} dB、1つの倍音で最大 ${most.toFixed(1)} dB`);

/* 同じ種類の木の重さ: 箱物のほうがソリッドより効く */
const dense = (shape, name, i) => prepare(soundOf(make('gt', shape, { gtTone: withTone(0, name, i) }), 'gt'));
/** 軽い木と重い木の、伸び（基音の1秒あたりの減り）の違いの中央値（%） */
const spread = (shape, name) => {
  const [light, heavy] = [1, 2].map((i) => dense(shape, name, i)), list = [];
  for (let s = 0; s < 6; s++) for (let f = 0; f <= 15; f++) list.push(Math.abs(Math.log(partialsOf(light, s, f).list[0].decay / partialsOf(heavy, s, f).list[0].decay)) * 100);
  return list.sort((a, b) => a - b)[list.length >> 1];
};
const [solidBody, solidNeck, hollowBody] = [spread(0, 'Dense'), spread(0, 'NeckDense'), spread(12, 'Dense')];
assert.ok(hollowBody > solidBody && solidBody > 0 && solidNeck > 0, `重さの効き方: ソリッド ${solidBody}・${solidNeck}、箱物 ${hollowBody}`);
console.log(`  ok   音: 軽い木と重い木で伸びが変わる（中央値。ソリッドの胴 ${solidBody.toFixed(1)}%・ネック ${solidNeck.toFixed(1)}%、グレッチの胴 ${hollowBody.toFixed(1)}%）`);

/* ビグスビーのアームの軸は斜め: ネックの側では先が浮き、後ろへ回すと下がって弦とほぼ平行になる */
{
  const { createGuitar } = await import('../assets/guitar_build.js'), { Vector3 } = await import('../assets/toon/vendor/three.module.js');
  const guitar = createGuitar(make('gt', 12, { gtArm: 1, real: true }), 3), { pin, tilt, spans } = guitar.userData.arm, at = guitar.geometry.attributes.position, root = new Vector3(...pin);
  const far = spans.filter(({ role }) => role === 'arm').flatMap(({ from, to }) => Array.from({ length: to - from }, (_, i) => new Vector3().fromBufferAttribute(at, from + i).sub(root))).reduce((a, b) => (b.length() > a.length() ? b : a));
  const rise = (turn) => { const v = far.clone().applyAxisAngle(new Vector3(0, -Math.sin(tilt), Math.cos(tilt)), turn); return Math.atan2(v.z, Math.hypot(v.x, v.y)) * 180 / Math.PI; };
  assert.ok(rise(0) > 10 && rise(0) < 16 && Math.abs(rise(-2.6)) < 3, `アームの先の角度: 前 ${rise(0)}、後ろ ${rise(-2.6)}`);
  const [back, front] = guitar.userData.arm.turn.map((v) => v * 180 / Math.PI);
  assert.ok(front < 10 && back > -240 && back < -205, `アームが爪で止まる角度: ${back} 〜 ${front}（実物の写真では、後ろへ約 -227）`);
  console.log(`  ok   音: ビグスビーのアームは斜めの軸で回る（先の浮く角度 前 ${rise(0).toFixed(1)}°、後ろ ${rise(-2.6).toFixed(1)}°。爪で止まるまで後ろへ ${-back.toFixed(0)}°）`);
}

/* ピックアップの切り替えのほかの切り替えとつまみ */
{
  const wide = (w, lo, hi, f0) => { let e = 0; for (let n = 1; n * f0 < hi; n++) if (n * f0 >= lo) e += level(w, n * f0) ** 2; return Math.sqrt(e); };
  const low = pitch(40), at = 0.12, bright = (w) => db(wide(w, 1500, 5000, low), wide(w, 60, 400, low));
  const hit = (sound, more = {}) => sing(sound, { string: 0, at, seconds: 1, ...more }, RATE).wave;
  const ids = (shape, more, pre = 'gt') => build(pre, shape, more).switches.map((v) => v.id).join();
  assert.deepEqual([ids(0), ids(3), ids(3, { gtGuard: 1 }), ids(3, { gtGuard: 4 }), ids(9), ids(15), ids(23), ids(24), ids(12, {}, 'ba')], ['', 'rhythm', 'rhythm,cut', '', 'split0,split1', 'split2', 'filter', 'filter,standby', 'held'], '機種ごとの切り替え');
  const prs = build('gt', 9), turns = restOf(prs);
  const [full, half] = [{}, { split1: 1 }].map((set) => hit(prs, { picks: [1], turns, set }));
  assert.ok(db(loud(half), loud(full)) < -3 && bright(half) > bright(full), `PRS: シングルは小さく明るい ${db(loud(half), loud(full)).toFixed(1)} dB、${(bright(half) - bright(full)).toFixed(1)} dB`);
  assert.deepEqual([...hit(prs, { picks: [0], turns, set: { split1: 1 } }).slice(0, 4000)], [...hit(prs, { picks: [0], turns, set: {} }).slice(0, 4000)], 'PRS: 使っていないピックアップの切り替えでは変わらない');
  const pacifica = build('gt', 15), own = restOf(pacifica), split = (picks, set) => hit(pacifica, { picks, turns: own, set }).slice(0, 4000);
  assert.deepEqual([pacifica.split, prs.split], [{ keep: 0, joined: true }, { keep: 1, leak: 2200 }], 'パシフィカは駒側、PRS はネック寄りのコイルが残る');
  assert.deepEqual([...split([1, 2], {})], [...split([1, 2], { split2: 1 })], 'パシフィカ: センターとリアの段は、引き上げなくてもシングル');
  assert.ok(db(loud(split([2], { split2: 1 })), loud(split([2], {}))) < -3, 'パシフィカ: リアだけなら、引き上げたときだけシングル');
  const rose = build('gt', 24), rest = restOf(rose), high = (w) => db(wide(w, 3500, 6000, low), wide(w, 60, 400, low)), tones = [0, 1, 2].map((filter) => high(hit(rose, { turns: rest, set: { filter } })));
  assert.ok(tones[0] < tones[2] - 1 && tones[2] < tones[1] - 1, `グレッチ: 深い・浅い・なしの順に高い音が残る ${tones.map((v) => v.toFixed(1))}`);
  assert.equal(loud(hit(rose, { turns: rest, set: { standby: 1 } })), 0, 'グレッチ: スタンバイは無音');
  const mustang = build('gt', 14), both = [false, true].map((flip) => hit(mustang, { picks: [0, 1], flip, turns: restOf(mustang) }));
  assert.ok(db(wide(both[1], 60, 200, low), wide(both[0], 60, 200, low)) < -6, 'ムスタング: 逆相は低い音が打ち消し合う');
  assert.deepEqual([mustang.choices[mustang.start], mustang.flip, loud(hit(mustang, { picks: [] }))], [[1], 2, 0], 'ムスタング: 初めはリア、両方を切ると無音');
  const bare = build('gt', 14, { gtGuard: 5 });
  assert.deepEqual([bare.choices, bare.flip, loud(hit(bare, { turns: restOf(bare) })) > 0], [[[0, 1]], null, true], 'ムスタングのスイッチなし: いつも両方が鳴る');
  const jazz = build('gt', 3), knobs = restOf(jazz), [lead, rhythm, shut] = [hit(jazz, { picks: [0], turns: knobs }), hit(jazz, { picks: [1], turns: knobs, set: { rhythm: 1 } }), hit(jazz, { turns: { ...knobs, RV: 0 }, set: { rhythm: 1 } })];
  assert.ok(bright(rhythm) < bright(lead) - 0.5 && loud(shut) < loud(rhythm) / 50, `ジャズマスター: リズムはフロントだけで、専用のつまみが効く ${(bright(rhythm) - bright(lead)).toFixed(1)} dB`);
  const jaguar = build('gt', 3, { gtGuard: 1 }), [open, cut] = [0, 1].map((on) => hit(jaguar, { turns: restOf(jaguar), set: { cut: on } }));
  const deep = db(level(cut, low), level(open, low)), upper = db(wide(cut, 800, 3000, low), wide(open, 800, 3000, low));
  assert.ok(deep < upper - 1.5, `ジャガー: 低音カットは、低い音をより多く減らす ${deep.toFixed(1)}・${upper.toFixed(1)} dB`);
  const [now, old] = [12, 13].map((shape) => build('ba', shape)), thin = [0, 1].map((held) => hit(now, { picks: [1], turns: restOf(now), set: { held } }));
  assert.ok(old.held && !now.held && loud(thin[1]) < loud(thin[0]), '4003: 低音カット。4001 はいつも入っている');
  console.log(`  ok   音: そのほかの切り替え（PRS のシングル ${db(loud(half), loud(full)).toFixed(1)} dB、グレッチのトーン ${tones.map((v) => (v - tones[1]).toFixed(1)).join('・')} dB、リズム回路 ${(bright(rhythm) - bright(lead)).toFixed(1)} dB、低音カット 82Hz ${deep.toFixed(1)}・中音 ${upper.toFixed(1)} dB、4003 ${db(loud(thin[1]), loud(thin[0])).toFixed(1)} dB）`);
}
/* つまみの初めの向き（guitar_wiring.js の halfway）と、鳴り始めの値（restOf）が同じ */
for (const [pre, last] of [['gt', 24], ['ba', 13]]) for (let shape = 0; shape <= last; shape++) {
  const sound = soundOf(make(pre, shape), pre), rest = restOf(sound), own = pre === 'ba' ? FIVE_OF[shape] ?? shape : shape;
  sound.knobs.forEach((name, n) => assert.equal(rest[name] === 0.5, halfway(pre, own, n, sound.knobs.length), `${pre}${shape} ${name}`));
}
// ベース。最後のフレットを押さえると説明書の値、手前や開放弦ではそれより離れる
{
  const bass = build('ba', 1), kind = PICKUPS.jazz;
  const gaps = [0, 5, 12, bass.frets].map((fret) => gapOf(bass, kind, 0.12, 0, fret) * 1000);
  assert.ok(Math.abs(gaps[3] - 3.2) < 1e-6 && gaps[0] > gaps[1] && gaps[1] > gaps[2] && gaps[2] > gaps[3], `すき間 ${gaps}`);
  // 指で弾いた揺れの幅。ISMA 2014 の実測（G弦、駒から 9cm で弾き 13.5cm で見る）は約 1.2mm
  const { list, line, steps } = swing(bass, { string: 3, fret: 0, at: 0.09 }, RATE);
  let [low, high] = [0, 0];
  for (let i = 0; i < Math.min(steps, RATE * 0.05); i++) { const u = list.reduce((sum, q, m) => sum + (q.side ? 0 : Math.sin(q.k * 0.135) * line[i * list.length + m]), 0); low = Math.min(low, u); high = Math.max(high, u); }
  assert.ok((high - low) * 1000 > 0.9 && (high - low) * 1000 < 1.5, `揺れの幅 ${(high - low) * 1000}mm`);
}
console.log('  ok   音: つまみの初めの向きと、鳴り始めの値がそろう');

/* ギターの電圧: 1弦・6弦・E のコードを 3.75 秒の平均で、実測（sound-au.com の guitar-voltage.htm の Samick）と比べる。リアは 15.3kΩ の強いハムバッカー。同じ弦でもピックアップごとに 2倍ほど違うので、1.7倍までのずれは許す */
{
  const { readFileSync } = await import('node:fs'), play = String(readFileSync(new URL('../assets/instrument_play.js', import.meta.url)));
  const volts = Number(play.match(/const VOLTS = \{ gt: ([\d.]+)/)[1]), swept = Number(play.match(/const SWEPT = \{ gt: ([\d.]+)/)[1]), seconds = 3.75;
  const real = [[44, 12, 76], [76, 12, 72], [120, 16, 128]], strat = build('gt', 0), rear = build('gt', 2), hot = PICKUPS.hot.level / PICKUPS.hum.level, sums = [[0, 0, 0], [0, 0, 0]];
  [[strat, 0, 1], [strat, 1, 1], [rear, 1, hot]].forEach(([guitar, pick, more], n) => {
    const one = (string, fret) => sing(guitar, { string, fret, picks: [pick], seconds }, RATE).wave, chord = new Float32Array(seconds * RATE);
    [0, 2, 2, 1, 0, 0].forEach((fret, string) => { const wave = one(string, fret), late = Math.round(string * 0.028 * RATE); for (let i = 0; i + late < chord.length; i++) chord[i + late] += wave[i] * swept; });
    [one(0, 0), one(5, 0), chord].forEach((wave, i) => { sums[0][i] += loud(wave) * volts * more * 1000 / 3; sums[1][i] += real[n][i] / 3; });
  });
  const [made, want] = sums;
  made.forEach((mv, i) => assert.ok(mv > want[i] / 1.7 && mv < want[i] * 1.7, `${['6弦', '1弦', 'コード'][i]}: ${mv.toFixed(0)}mV（実測 ${want[i].toFixed(0)}mV）`));
  console.log(`  ok   音: 電圧は 6弦 ${made[0].toFixed(0)}・1弦 ${made[1].toFixed(0)}・コード ${made[2].toFixed(0)} mV（実測 ${want.map((v) => v.toFixed(0)).join('・')}）`);
}

/* ハムバッカーの電圧: リアどうしで、ストラトの単巻きの約2倍（DiMarzio の公表の出力は 285mV と 142mV）。アンプを通さない音量は、そろえる */
{
  const rear = (shape) => { const guitar = build('gt', shape), picks = guitar.choices.at(-1); return { guitar, volts: [0, 5].reduce((sum, string) => sum + loud(sing(guitar, { string, picks, seconds: 2 }, RATE).wave), 0) }; };
  const [single, hum] = [rear(0), rear(2)], ratio = hum.volts / single.volts;
  assert.ok(PICKUPS[hum.guitar.pickups[1].kind] === PICKUPS.hum && ratio > 1.8 && ratio < 2.3, `ハムバッカーと単巻きの比 ${ratio}`);
  assert.ok(evenOf(single.guitar.pickups) === 1 && Math.abs(evenOf(hum.guitar.pickups) * ratio - 1) < 0.2, 'アンプを通さない音量がそろわない');
  console.log(`  ok   音: ハムバッカーは単巻きの ${ratio.toFixed(2)}倍の電圧`);
}

/* 裏のばねと釣り合って浮いている台（ストラト型・PRS・フロイドローズ） */
{
  const { flutterOf, ARMS, SPRINGS } = await import('../assets/instrument_bend.js'), fixed = prepare({ ...soundOf(make('gt', 0), 'gt'), float: null });
  assert.ok(strat.float && build('gt', 9).float && build('gt', 13).float, 'アームで台ごと傾く形は、浮いた台');
  for (const other of [build('gt', 1), build('gt', 2), build('gt', 3), build('gt', 0, { gtArm: 0 }), bass, acoustic]) assert.equal(other.float, null, '固定の駒とビグスビーは、浮いた台ではない');
  // 弦の引く力（約 400N）と釣り合うばねの伸びは、裏の空間に収まる。釣り合いの式: 張りの合計 × up = 本数 × ばねの力 × arm
  const pull = strat.strings.reduce((sum, v) => sum + v.tension, 0) * strat.float.up / SPRINGS.arm / SPRINGS.count, long = pull / SPRINGS.k * 1000;
  assert.ok(long > 5 && long < 40, `ばねの伸び ${long}mm`);
  assert.ok(strat.float.hz > 20 && strat.float.hz < 50, `台の揺れ ${strat.float.hz}Hz`);
  assert.ok(flutterOf({ ...ARMS.trem, inertia: 3e-4 }, strat.strings, { scale: strat.scale, rests: strat.float.rests }).hz > strat.float.hz, '軽い台ほど速く揺れる');
  for (const string of [0, 3, 5]) partialsOf(strat, string, 0).list.forEach((q, m) => { const more = q.decay / partialsOf(fixed, string, 0).list[m].decay; assert.ok(more >= 1 && more < 1.05, `浮いた台が奪う勢いは、わずか: ${more}`); });
  const dip = (force) => Math.max(...sing(strat, { string: 0, force, seconds: 0.2 }).kick.tilt.map(Math.abs)), cents = (force) => 1200 * Math.log2(1 - strat.float.slopes[0] * dip(force));
  assert.ok(cents(1) > 0.3 && cents(1) < 6, `弾いた反動は数セント: ${cents(1)}`);
  assert.ok(dip(2) > dip(1) * 1.5, '強く弾くほど、台が大きく揺れる');
  assert.equal(sing(fixed, { string: 0, seconds: 0.2 }).kick, null, '固定の駒は揺れない');
  console.log(`  ok   音: 浮いた台（ばねの伸び ${long.toFixed(1)}mm、揺れ ${strat.float.hz.toFixed(1)}Hz、反動 ${cents(1).toFixed(1)} セント）`);
}
