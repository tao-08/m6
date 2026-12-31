/* 楽器シミュレーターの音（弦・木・ピックアップの計算）。node v3/tests/instrument_sound.test.mjs */
import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.FaceParts = require('../assets/face_parts.js');
const stub = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => stub()), set: (t, k, v) => ((t[k] = v), true) });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };
const { soundOf, toneOf, withTone, BODY_WOOD_NAMES, GAUGE_NAMES, stringTypeNames, windingOf, TURNS_NAMES, WIRE_NAMES, POT_NAMES } = await import('../assets/instrument_sound.js');
const { pitch, beamModes, prepare, partialsOf, swing, pluck, fretsUnder, pickOf, PICK_KINDS, sing, rewind, mostTurns, netOf, circuit, equalize, taper, restOf, PICKUPS, FLOWS, FLOW_RATE } = await import('../assets/instrument_voice.js');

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
    const top = w.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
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
assert.ok(pickOf({ kind: 'ultem' }, 'gt').push(1) > pickOf({ kind: 'nylon' }, 'gt').push(1), '素材で変わらない');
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
const limit = FaceParts.FIELDS.gtTone[1], most9 = [['Type', 3], ['Gauge', 2], ['Body', 7], ['Turns', TURNS_NAMES.length - 1], ['Wire', WIRE_NAMES.length - 1], ['Pot', POT_NAMES.length - 1], ['Curve', 1]].reduce((v, [name, i]) => withTone(v, name, i), 0);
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
    assert.ok(Math.abs(db(loud(full), plain)) < 0.5, `${name}: つまみが初めの位置で ${db(loud(full), plain).toFixed(1)} dB ずれる`);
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
/* 電流: 絵の並びに 1/60 秒ごと。アコースティックには無い。鳴っている間は見える大きさが残る */
const { flow } = sing(strat, { string: 1, seconds: 4 }), row = (sec) => FLOWS.map((_, j) => flow[Math.floor(sec * FLOW_RATE) * FLOWS.length + j]);
assert.ok(flow.length === 4 * FLOW_RATE * FLOWS.length && flow.every(Number.isFinite) && sing(acoustic, { string: 1, seconds: 1 }).flow === null);
assert.ok(row(0.2)[0] > row(0.2)[6] && db(row(3)[0], row(0.2)[0]) > -45, '電流の大きさ');
console.log(`  ok   音: 巻き数・線の太さ・可変抵抗器が効き、回路の答えと電流が合う（3 秒後の電流 ${db(row(3)[0], row(0.2)[0]).toFixed(0)} dB）`);

/* 弦と木: 弦は伸びが変わる。木は実物と同じく、ソリッドではわずかしか変わらない */
const fade = (w) => db(loud(w, 88200, 110250), loud(w, 4410, 26460));
const held = (more) => note(build('gt', 0, more), { seconds: 3 });
const base = held();
assert.ok(fade(held({ gtTone: tone(3) })) < fade(base) - 1, 'フラットワウンドは早く消える');
let [most, total] = [0, 0]; // 倍音ごとの違いの最大と、音全体の大きさの違いの最大
for (let b = 1; b < BODY_WOOD_NAMES.length; b++) { const w = held({ gtTone: tone(0, 0, b) }); total = Math.max(total, Math.abs(db(loud(w), loud(base)))); for (let n = 1; n <= 6; n++) most = Math.max(most, Math.abs(db(level(w, A * n), level(base, A * n)))); }
assert.ok(most > 0.1 && total < 1, `木による違いが、わずかでない: 倍音 ${most} 全体 ${total}`);
console.log(`  ok   音: 弦で伸びが変わる。木の違いは全体で最大 ${total.toFixed(1)} dB、1つの倍音で最大 ${most.toFixed(1)} dB`);
