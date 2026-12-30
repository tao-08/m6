/* =====================================================================
 *  assets/train_view3d_sign.js — 電車の運転ゲームの立体の眺め、ホームの駅名標
 * =====================================================================
 *  屋根からつり下げた、内側が光る横長の板。線路と平行に向き、裏表にある。
 *  形・色・つり方・矢印の向きは、中野・四ツ谷・千駄ケ谷・信濃町の実物の写真に合わせた。事業者のロゴは入れない。
 *  矢印は、その面に向いた線路の電車が進む方の駅を指す。
 *  絵は train_sign.webp（全部の面）。どの端末でも同じ字になるように、tools/train_sign/make.js で先に描いておく。
 *  使う面だけを SHEET に写して貼る。駅を足すときは LINES・FACES と tools/train_sign/paint.js の STATIONS に足して、画像を作り直す。
 * ===================================================================== */
const trainSign = (() => {
  'use strict';
  const [W, H] = [510, 122];                   // 1 面の大きさ（px）
  const [LONG, TALL] = [2.7, 2.7 * H / W];     // 板の大きさ（m）
  const SHEET = [1024, 2560];                  // 使う面を写す先。2 列 × 20 段
  // 線ごとの色と、西から順の [駅, 番号]。null は並びの切れ目
  const LINES = {
    JC: ['#f15a22', [['高円寺', 7], ['中野', 6], ['新宿', 5], ['四ツ谷', 4], ['御茶ノ水', 3], ['神田', 2], ['東京', 1]]],
    JB: ['#ffd400', [['中野', 7], ['東中野', 8], ['大久保', 9], ['新宿', 10], ['代々木', 11], ['千駄ケ谷', 12], ['信濃町', 13], ['四ツ谷', 14], ['市ケ谷', 15], ['飯田橋', 16], ['水道橋', 17], ['御茶ノ水', 18], ['秋葉原', 19], ['浅草橋', 20]]],
    JY: ['#80c241', [['新大久保', 16], ['新宿', 17], ['代々木', 18], ['原宿', 19], null, ['秋葉原', 3], ['神田', 2], ['東京', 1]]],
    JK: ['#00b2e5', [['秋葉原', 28], ['神田', 27], ['東京', 26]]],
  };
  // 絵のある駅。1 駅が 4 面（東の駅が左か右か × 矢印が東か西か）で、画像の 1 段
  const FACES = {
    JC: ['中野', '新宿', '四ツ谷', '御茶ノ水', '神田', '東京'],
    JB: ['東中野', '大久保', '新宿', '代々木', '千駄ケ谷', '信濃町', '四ツ谷', '市ケ谷', '飯田橋', '水道橋', '御茶ノ水', '秋葉原'],
    JY: ['新宿', '代々木', '神田'],
    JK: ['神田'],
  };
  const ROWS = Object.entries(FACES).flatMap(([line, names]) => names.map((name) => line + name));
  const IMAGE = [(W + 2) * 4, (H + 6) * ROWS.length];
  const clean = (name) => name.replace('ヶ', 'ケ');

  /** 駅と、その東西のとなりの駅。[西, 自分, 東]。端の先は undefined */
  function around(name, line) {
    const list = LINES[line][1];
    const i = list.findIndex((s) => s && s[0] === clean(name));
    return i < 0 ? null : [list[i - 1], list[i], list[i + 1]];
  }

  /** 画像の中の場所（左上の px）。絵がなければ null */
  function spot(name, line, eastLeft, east) {
    const row = ROWS.indexOf(line + clean(name));
    return row < 0 ? null : [((eastLeft ? 0 : 2) + (east ? 0 : 1)) * (W + 2) + 1, row * (H + 6) + 3];
  }

  /** 使う面を写す入れ物。cell(駅, 線, 東が左に見えるか, 東へ進むか) が写した場所 [u0, v0, u1, v1] を返す。image がなければ無地 */
  function book(g, image) {
    const [SW, SH] = SHEET;
    const cells = new Map();
    g.fillStyle = '#f8f9f6'; g.fillRect(0, 0, SW, SH);
    return {
      cell(name, line, eastLeft, east) {
        const from = spot(name, line, eastLeft, east);
        if (!from) return null;
        const key = from.join();
        if (!cells.has(key)) {
          const n = cells.size;
          const [x, y] = [n % 2 * (W + 2) + 1, Math.floor(n / 2) * (H + 6) + 3];
          if (y + H > SH) return null;
          if (image) g.drawImage(image, ...from, W, H, x, y, W, H);
          cells.set(key, [x / SW, 1 - (y + H) / SH, (x + W) / SW, 1 - y / SH]);
        }
        return cells.get(key);
      },
    };
  }

  return { LINES, FACES, IMAGE, SHEET, W, H, LONG, TALL, around, spot, book };
})();

if (typeof module !== 'undefined') module.exports = trainSign;
