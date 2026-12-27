/* アビーコレクションの写真（assets/face_photo.js）。node v3/tests/face_photo.test.js */
const assert = require('assert');
const Photo = require('../assets/face_photo.js');

let count = 0;
const test = (name, fn) => { fn(); count++; console.log(`  ok   ${name}`); };
const measure = (text, size) => Array.from(text).length * size;
/** 横に並んだ 20 個の点を持つ人。x から幅 w、ok は見えている数 */
const person = (name, nickname, x, ok = 20, w = 100) => ({ name, nickname, points: Array.from({ length: 20 }, (_, i) => ({ x: x + (w * i) / 19, y: 100, ok: i < ok })) });
const all = { x: 0, y: 0, w: 1000, h: 1600 };

test('顔の3分の1以上が見えている人だけ、左から順', () => {
  const people = [person('右', null, 700), person('隠れた', null, 100, 6), person('ぎりぎり', 'ぎり', 300, 7), person('後ろ姿', null, 500, 0)];
  assert.deepStrictEqual(Photo.names(people, all, 'name'), { list: ['ぎりぎり', '右'], missing: 0 });
  assert.deepStrictEqual(Photo.names(people, all, 'nick'), { list: ['ぎり'], missing: 1 });
  assert.deepStrictEqual(Photo.names(people, all, 'none'), { list: [], missing: 0 });
});

test('枠の外に切れた人の名前は残らない', () => {
  const people = [person('中', null, 400), person('端', null, 970)];
  assert.deepStrictEqual(Photo.names(people, all, 'name').list, ['中']);
});

const base = { photoW: 1000, photoH: 1600, measure };
test('枠なし: 文字が無ければ余白なし、コメントだけ・名前だけは詰める', () => {
  const people = [person('あ', null, 300)];
  const h = (o) => Photo.layout({ ...base, frame: 'none', people, ...o }).height;
  assert.strictEqual(h({}), 1600);
  assert.strictEqual(h({ comment: ' \n ' }), 1600);
  assert.strictEqual(h({ mode: 'nick' }), 1600); // ニックネームのある人がいない
  const comment = h({ comment: 'やあ' });
  const name = h({ mode: 'name' });
  assert.ok(comment > 1600 && name > 1600 && name < comment);
  assert.ok(h({ comment: 'やあ', mode: 'name' }) > comment);
});

test('枠なし: コメントが上、名前が下。上下の余白は同じ', () => {
  const plan = Photo.layout({ ...base, frame: 'none', people: [person('なまえ', null, 300)], mode: 'name', comment: 'ひとこと' });
  const [c, n] = plan.texts;
  assert.deepStrictEqual([c.text, n.text, c.size > n.size, c.y < n.y], ['ひとこと', 'なまえ', true, true]);
  assert.ok(Math.abs((c.y - c.size * 0.7 - plan.area.y) - (plan.area.y + plan.area.h - (n.y + n.size * 0.7))) <= 2);
});

test('インスタント: 文字が無くても下は広く、多いときは下だけ伸びる。写真に重ねない', () => {
  const empty = Photo.layout({ ...base, frame: 'white' });
  assert.ok(empty.area.h > empty.photo.x * 3);
  const many = Array.from({ length: 25 }, (_, i) => person(`とても長い名前の人${i}番目`, null, 20 + i * 36, 20, 20));
  const full = Photo.layout({ ...base, frame: 'black', people: many, mode: 'name', comment: 'あ'.repeat(60) });
  assert.ok(full.area.h > empty.area.h);
  for (const t of full.texts) {
    assert.ok(t.y - t.size / 2 >= full.photo.y + full.photo.sh && t.y + t.size / 2 <= full.height);
    assert.ok(measure(t.text, t.size) <= full.width);
  }
});

test('インスタント: 顔が残る位置で切り、切れた人は名前から外す', () => {
  const people = [person('左上', null, 100), person('右', null, 880, 20, 90)];
  people[0].points.forEach((p) => { p.y = 40; });
  people[1].points.forEach((p) => { p.y = 1500; });
  const plan = Photo.layout({ frame: 'white', photoW: 1000, photoH: 2000, people, mode: 'name', measure });
  assert.strictEqual(plan.photo.sw / plan.photo.sh < 0.75, true);
  assert.strictEqual(plan.list.length >= 1, true);
});

test('コメント: 60文字と改行2つまで。絵文字と記号はそのまま', () => {
  assert.strictEqual(Array.from(Photo.cleanComment('あ'.repeat(80))).length, 60);
  assert.strictEqual(Photo.cleanComment('a\nb\nc\nd').split('\n').length, 3);
  assert.strictEqual(Photo.cleanComment('<script>🎸'), '<script>🎸');
});

test('折り返し: 英単語は切らず、長い語は分け、句読点は行の頭に来ない', () => {
  const width = (t) => t.length * 10;
  assert.deepStrictEqual(Photo.wrap(['hello ', 'world'], 60, width), ['hello', 'world']);
  assert.ok(Photo.wrap(['aaaaaaaaaaaaaaaa'], 60, width).every((l) => l.length <= 6));
  const plan = Photo.layout({ ...base, frame: 'none', comment: 'あいうえおかきくけこさしすせそたちつて。', measure: (t, size) => t.length * size });
  assert.ok(plan.texts.every((t) => !t.text.startsWith('。')));
});

console.log(`${count} 件成功`);
