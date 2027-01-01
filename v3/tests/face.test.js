// アビーコレクションの定義と部屋の割り振り（assets/face_parts.js・face_rooms.js）。node tests/face.test.js
'use strict';
const assert = require('node:assert');
const Parts = require('../assets/face_parts.js');
const Rooms = require('../assets/face_rooms.js');

let count = 0;
const test = (name, fn) => { fn(); count++; console.log(`  ok   ${name}`); };
const range = (n, from = 1) => Array.from({ length: n }, (_, i) => i + from);

test('どの項目のどの値でも顔の絵が作れる', () => {
  for (const [key, [min, max]] of Object.entries(Parts.FIELDS)) {
    for (let v = min; v <= max; v++) assert.ok(!/undefined|NaN|\[object/.test(Parts.render({ [key]: v })), key + v);
  }
  for (const mood of Object.keys(Parts.MOODS)) assert.ok(Parts.render({}, { mood }).startsWith('<svg'));
});

test('整数でない値と範囲の外は初期値にし、知らないキーは捨てる', () => {
  const p = Parts.normalize({ eye: 1.5, mouth: 999, skin: '2', x: 1, like1: 16 });
  assert.deepStrictEqual([p.eye, p.mouth, p.skin, p.x, p.like1], [0, 0, 1, undefined, 16]);
});

test('ピックガードは、その形で選べる番号にそろえる（tests/face.php と同じ表）', () => {
  for (const [pre, rows] of Object.entries(require('./face_guards.json'))) {
    for (const [shape, row] of Object.entries(rows)) {
      const got = range(6, 0).map((v) => Parts.normalize({ [`${pre}Shape`]: Number(shape), [`${pre}Guard`]: v })[`${pre}Guard`]).join('');
      assert.strictEqual(got, row, `${pre}Shape ${shape}`);
      for (const v of Parts.guardsOf(pre, Number(shape))) assert.strictEqual(Number(row[v]), v); // 選べる番号は変わらない
    }
  }
});

test('追加のピックガードはほかの形へ引き継がず、標準の色は型に合わせて変わる', () => {
  const none = new Set();
  const start = Parts.normalize({ gtShape: 10, gtGuard: 2, gtGuardColor: 15 });
  const bass = Parts.normalize({ baShape: 0, baGuard: 2, baGuardColor: 12 });
  const pick = (before, changes, touched = none) => Parts.settleGuard({ ...before, ...changes }, before, changes, touched);
  const bird = pick(start, { gtGuard: 4 });
  const old = pick(bass, { baGuard: 4 });
  assert.deepStrictEqual([old.baGuardColor, pick(old, { baGuard: 2 }).baGuardColor], [1, 12]);
  assert.deepStrictEqual([bird.gtGuardColor, pick(bird, { gtGuard: 2 }).gtGuardColor], [15, 15]);
  assert.strictEqual(pick(bird, { gtShape: 1 }).gtGuard, Parts.SHAPE_DEFAULTS.gt[1].Guard);
  assert.strictEqual(pick({ ...start, gtGuardColor: 3 }, { gtGuard: 4 }).gtGuardColor, 3);
  assert.strictEqual(pick(bass, { baGuard: 4 }, new Set(['baGuardColor'])).baGuardColor, 12);
});

test('おまかせはいつも範囲の中', () => {
  let seed = 7;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 300; i++) {
    const p = Parts.random(rand);
    assert.deepStrictEqual(Parts.normalize(p), p);
    assert.ok(p.like2 === 0 || p.like2 !== p.like1);
  }
});

test('髪型: 見本の組み合わせは範囲の中で重ならず、短すぎる髪は染め分けない', () => {
  const styles = Parts.HAIR_STYLES;
  assert.ok(styles.length >= 10 && styles.length <= 16);
  assert.strictEqual(new Set(styles.map(String)).size, styles.length);
  for (const [f, b] of styles) assert.deepStrictEqual([Parts.normalize({ hairFront: f, hairBack: b }).hairFront, Parts.normalize({ hairFront: f, hairBack: b }).hairBack], [f, b]);
  assert.strictEqual(Parts.normalize({ hairFront: 1, hairBack: 21, dye: 1 }).dye, 0);
  assert.strictEqual(Parts.normalize({ glasses: Parts.RIMLESS, glassesColor: Parts.CLEAR }).glassesColor, Parts.SILVER);
  assert.strictEqual(Parts.normalize({ lens: 2 }).lens, 0);
  assert.strictEqual(Parts.normalize({ hairFront: 21, hairBack: 17, dye: 3 }).dye, 3);
});

test('部屋: 1人は1つの部屋だけ、メンバー以外は公園の後ろ、同じ日は同じ', () => {
  const a = Rooms.assign(range(60), '2026-05-01', ['ねこ', 'いぬ']);
  const all = [...a.park, ...a.studio, ...a.live, ...a.ramen];
  assert.strictEqual(new Set(all).size, 62);
  assert.deepStrictEqual(a.park.slice(-2).sort(), ['いぬ', 'ねこ']);
  assert.ok(![...a.studio, ...a.live, ...a.ramen].some((k) => typeof k === 'string'));
  assert.deepStrictEqual(a, Rooms.assign(range(60).reverse(), '2026-05-01', ['いぬ', 'ねこ']));
  assert.notDeepStrictEqual(a, Rooms.assign(range(60), '2026-05-02', ['ねこ', 'いぬ']));
});

test('部屋: ラーメンが好きな人は上限の半分までラーメン屋へ先に入る', () => {
  const fans = range(20);
  const a = Rooms.assign(range(60), '2026-05-01', [], fans);
  assert.ok(a.ramen.filter((id) => fans.includes(id)).length >= 8);
  assert.strictEqual(new Set([...a.park, ...a.studio, ...a.live, ...a.ramen]).size, 60);
  assert.deepStrictEqual(Rooms.ramenPlan([0, 7, 0, 0]), ['ramen', 'ramen', 'talk', 'soup']);
});

test('版: その人の版のどれか1つ', () => {
  const seen = new Set();
  for (let d = 1; d <= 28; d++) seen.add(Rooms.versionOf([5, 3, 9], `2026-05-${d}`, 2));
  assert.deepStrictEqual([...seen].sort(), [3, 5, 9]);
});

test('区切り: 上限を超えず、足りない組は先頭で埋める', () => {
  const a = Rooms.pageOf(range(45), 20, 2);
  assert.deepStrictEqual([a.items.length, a.pages, a.page, a.items[0]], [20, 3, 2, 41]);
  assert.strictEqual(Rooms.pageOf(range(3), 20, 5).items.length, 3);
});

test('組分け: 5人以内で、同じ組に同じ楽器が無い', () => {
  const roles = [null, 'gt', 'gt', 'gt', 'vo', 'dr', 'ba', null, 'key', 'gt', 'vo', 'vo'];
  const bands = Rooms.bands(roles.map((role, i) => ({ i, role })));
  assert.strictEqual(bands.flat().length, roles.length);
  for (const b of bands) {
    assert.ok(b.length <= 5);
    assert.strictEqual(new Set(b.map((m) => m.role)).size, b.length);
  }
  const s = Rooms.stage(range(25).map((i) => ({ i, role: i % 3 ? 'gt' : 'vo' })));
  assert.strictEqual(s.band.length, 5);
  assert.strictEqual(s.crowd.length, 20);
});

test('担当: 組み合わせごとの立つ位置・持つ楽器・歌うか', () => {
  const part = (ids) => { const p = Rooms.partFor(ids); return [p.role, p.play, p.sing]; };
  const cases = [
    [[1], ['vo', 'vo', true]], [[2], ['gt', 'gt', false]], [[1, 2], ['vo', 'gt', true]], [[1, 3], ['ba', 'ba', true]],
    [[1, 4], ['dr', 'dr', true]], [[1, 5], ['key', 'key', true]], [[2, 6], ['gt', 'gt', false]], [[6], ['vo', 'vo', true]],
    [[1, 2, 6], ['vo', 'gt', true]], [[7], ['dr', 'dr', false]], [[9], [null, null, false]], [[1, 9], ['vo', 'vo', true]], [null, [null, null, false]],
  ];
  for (const [ids, want] of cases) assert.deepStrictEqual(part(ids), want, JSON.stringify(ids));
});

const playing = (list) => list.map((ids, i) => ({ i, ...Rooms.partFor(ids) }));
const slotsOf = (band) => band.flatMap((m) => (m.sing && m.role !== 'vo' ? [m.role, 'vo'] : [m.role]));
const check = (band) => assert.strictEqual(new Set(slotsOf(band)).size, slotsOf(band).length, JSON.stringify(slotsOf(band)));

test('担当: ギターボーカルは中央で弾き、ギターの人は別に立てる', () => {
  for (const make of [(p) => Rooms.bands(p)[0], (p) => Rooms.stage(p).band]) {
    const band = make(playing([[1, 2], [2], [3], [4], [5]]));
    check(band);
    assert.deepStrictEqual(band.map((m) => `${m.role}:${m.play}:${m.sing}`).sort(), ['ba:ba:false', 'dr:dr:false', 'gt:gt:false', 'key:key:false', 'vo:gt:true']);
  }
});

test('担当: ベースボーカルはベースと歌の両方の枠を使う', () => {
  for (const make of [(p) => Rooms.bands(p)[0], (p) => Rooms.stage(p).band]) {
    const band = make(playing([[1, 3], [2], [4], [5]]));
    check(band);
    assert.deepStrictEqual(band.map((m) => `${m.role}:${m.play}:${m.sing}`).sort(), ['ba:ba:true', 'dr:dr:false', 'gt:gt:false', 'key:key:false']);
  }
});

test('担当: 歌う人や同じ楽器が重なっても、全員がどこかの組に入り、枠は重ならない', () => {
  const people = playing([[1, 2], [1, 2], [1, 3], [1, 3], [1, 4], [1, 5], [1], [2], [3], null, [6], [1, 2]]);
  const bands = Rooms.bands(people);
  assert.strictEqual(bands.flat().length, people.length);
  for (const band of bands) check(band);
  const { band, crowd } = Rooms.stage(people);
  check(band);
  assert.strictEqual(band.length + crowd.length, people.length);
});

test('公園: ピクニックは食べ物の好きな人が先。ほかのことをする人は座らない', () => {
  const people = [[1], [3], [5], [14], [6], [0], [0], [8], [7], [3]].map((likes, key) => ({ key, likes }));
  const plan = Rooms.parkPlan(people, '2026-05-01');
  const seated = plan.filter((p) => p.action === 'picnic');
  assert.ok(seated.length >= 2 && seated.length <= 4);
  assert.ok(seated.every((p) => p.like === 0 || Rooms.FOODS.includes(p.like)));
  assert.deepStrictEqual(seated.map((p) => p.seat).sort(), range(seated.length, 0));
  assert.deepStrictEqual([plan[0].action, plan[2].action, plan[3].action], ['leash', 'sleep', 'bicycle']);
  assert.ok(plan.every((p) => p.action));
});

test('公園: 人数が少ない日は、ブランコとすべり台を先に使う', () => {
  for (const n of [2, 3, 5, 8]) {
    const plan = Rooms.parkPlan(range(n).map((key) => ({ key, likes: [] })), 'd');
    assert.strictEqual(plan.filter((p) => p.action === 'swing' || p.action === 'slide').length, Math.min(3, n));
    assert.ok(plan.filter((p) => p.action === 'picnic').length !== 1);
  }
});

test('スタジオ: 1部屋は5人までの1組で、人数はそろい、全員が1回だけ出る', () => {
  const kinds = [[1, 2], [2], [3], [4], [5], [1], [1, 3], null, [1, 4]];
  for (const n of range(62)) {
    const people = playing(range(n).map((i) => kinds[(i * 7) % kinds.length]));
    const bands = Rooms.bands(people);
    assert.ok(bands.length >= Math.ceil(n / 5));
    assert.strictEqual(new Set(bands.flat().map((m) => m.person.i)).size, n);
    const sizes = bands.map((b) => b.length);
    if (n) assert.ok(Math.max(...sizes) <= 5 && Math.max(...sizes) - Math.min(...sizes) <= 1, `${n}: ${sizes}`);
    for (const band of bands) check(band);
    assert.deepStrictEqual(Rooms.bands(people), bands);
  }
  assert.deepStrictEqual([0, 1, 2, 25, 26, 27].map(Rooms.studioName), ['Ast', 'Bst', 'Cst', 'Zst', 'AAst', 'ABst']);
});

test('公園: 歩いて回る人と自転車は、道に入る数まで', () => {
  const of = (like) => Rooms.parkPlan(range(20).map((key) => ({ key, likes: [like] })), 'd').map((p) => p.action);
  assert.ok(of(1).filter((a) => ['walk', 'run', 'leash', 'furoshiki'].includes(a)).length <= 6);
  assert.ok(of(14).filter((a) => a === 'bicycle').length <= 5);
});

test('公園: 1人なら座り、だれもいなければ何も無い。遊具は定員まで', () => {
  assert.strictEqual(Rooms.parkPlan([{ key: 1, likes: [] }], 'd')[0].action, 'picnic');
  assert.strictEqual(Rooms.parkPlan([{ key: 1, likes: [1] }], 'd')[0].action, 'leash');
  assert.deepStrictEqual(Rooms.parkPlan([], 'd'), []);
  const plan = Rooms.parkPlan(range(20).map((key) => ({ key, likes: [] })), 'd');
  const n = (a) => plan.filter((p) => p.action === a).length;
  assert.ok(n('swing') <= 2 && n('slide') <= 1 && n('bench') <= 2 && n('picnic') === 3);
});

test('シークレット: 自分はどのページにも先頭に出て、ほかは1回ずつ', () => {
  const faces = range(30).map((id) => ({ id }));
  const a = Rooms.secretPage(faces, 7, 12, 0);
  const b = Rooms.secretPage(faces, 7, 12, 1);
  assert.deepStrictEqual([a.items[0].id, b.items[0].id, a.items.length, b.items.length, a.pages], [7, 7, 12, 12, 3]);
});

console.log(`${count} 件成功`);
