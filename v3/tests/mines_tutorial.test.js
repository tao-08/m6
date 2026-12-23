// マインスイーパーのチュートリアルの手順どおりに解けるか:  node v3/tests/mines_tutorial.test.js
const assert = require('node:assert/strict');
const { SIZE, MINES, STEPS, around, count, open } = require('../assets/mines_tutorial.js');

let opened = new Set();
const flags = new Set();
for (const { act, at, hint } of STEPS) {
  if (act === 'open') {
    opened = open(opened, [at]);
  } else if (act === 'flag') {
    assert.ok(MINES.includes(at));
    // 説明どおり: hint の数字の周りで閉じているマスは at だけ
    assert.equal(count(hint), 1);
    assert.ok(opened.has(hint));
    assert.deepEqual(around(hint).filter((i) => !opened.has(i)), [at]);
    flags.add(at);
  } else {
    assert.ok(opened.has(at));
    assert.equal(around(at).filter((i) => flags.has(i)).length, count(at));
    const before = opened.size;
    opened = open(opened, around(at).filter((i) => !flags.has(i)));
    assert.ok(opened.size > before);
  }
  assert.ok(MINES.every((i) => !opened.has(i)));
}
assert.equal(opened.size, SIZE * SIZE - MINES.length); // 最後にクリアになる
assert.deepEqual([count(7), count(13), count(19)], [1, 2, 1]); // 説明に書いた数字
console.log('ok');
