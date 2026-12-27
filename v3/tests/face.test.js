// 顔メーカーの定義と部屋の割り振り（assets/face_parts.js・face_rooms.js）。node tests/face.test.js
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

test('パート: 楽器の番号から決める', () => {
  assert.deepStrictEqual([1, 2, 3, 4, 5, 9, undefined].map(Rooms.roleOf), ['vo', 'gt', 'ba', 'dr', 'key', null, null]);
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

test('スタジオ: 定員までは1部屋、超える日はA・Bに分かれる', () => {
  const roles = ['gt', 'vo', 'ba', 'dr', 'key', null];
  const people = (n) => range(n).map((i) => ({ i, role: roles[i % (i % 2 ? 6 : 2)] }));
  const cap = Rooms.CAPS.studio;
  assert.strictEqual(Rooms.studios(people(cap), cap).length, 1);
  for (const n of [cap + 1, cap + 2, cap * 2]) {
    const [a, b] = Rooms.studios(people(n), cap);
    assert.strictEqual(new Set([...a, ...b].map((p) => p.i)).size, n);
    assert.strictEqual(a.length + b.length, n);
    assert.ok(Math.abs(a.length - b.length) <= 1 && a.length <= cap && b.length > 1);
    for (const role of roles.slice(0, 5)) assert.ok(Math.abs(a.filter((p) => p.role === role).length - b.filter((p) => p.role === role).length) <= 1, role);
    assert.deepStrictEqual(Rooms.studios(people(n), cap), [a, b]);
  }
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
