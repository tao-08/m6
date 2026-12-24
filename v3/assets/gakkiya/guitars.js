// 楽器の絵。items.webp は横4×縦3で、0〜7 がエレキ、8 がグレッチ、9・10 がアコギ、11 がドラム。単位は1マス
export const INK = '#33261c', GOLD = '#e8b923';
const TILT = 25 * Math.PI / 180; // ネックは右上
const CELL = 256;

export function circle(c, x, y, r, fill) {
  c.fillStyle = fill;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
}
export function box(c, x, y, w, h, fill, r = 0.08) {
  c.fillStyle = fill;
  c.beginPath(); c.roundRect(x, y, w, h, r); c.fill();
}

const sheet = new Image();
// decode() は画面が描かれるまで終わらないことがあるので、load を待つ
const loaded = new Promise((ok, ng) => { sheet.onload = ok; sheet.onerror = ng; });
sheet.src = new URL(`./items.webp${new URL(import.meta.url).search}`, import.meta.url);
await loaded;

function sprite(c, n, size) {
  c.drawImage(sheet, n % 4 * CELL, Math.floor(n / 4) * CELL, CELL, CELL, -size / 2, -size / 2, size, size);
}
export const ELECTRICS = 8, GRETSCH = 8;
export function drawGuitar(c, n) { c.save(); c.rotate(TILT); sprite(c, n, 1.36); c.restore(); }
export function drawDrum(c) { sprite(c, 11, 0.86); }
