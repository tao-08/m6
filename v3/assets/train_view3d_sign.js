/* =====================================================================
 *  assets/train_view3d_sign.js — 電車の運転ゲームの立体の眺め、ホームの駅名標
 * =====================================================================
 *  屋根からつり下げた、内側が光る横長の板。線路と平行に向き、裏表にある。
 *  形・色・つり方・矢印の向きは、中野・四ツ谷・千駄ケ谷・信濃町の実物の写真に合わせた。事業者のロゴは入れない。
 *  矢印は、その面に向いた線路の電車が進む方の駅を指す。
 *  絵は 1 枚（SHEET）にまとめ、使う駅の分だけ、場所を取ったときに描く。
 *  駅を足すときは STATIONS と LINES の両方に足す。
 * ===================================================================== */
const trainSign = (() => {
  'use strict';
  const SHEET = [1024, 2560]; // 510 × 122 の絵が 2 列 × 20 段
  const [W, H] = [510, 122];
  const [LONG, TALL] = [2.7, 2.7 * H / W]; // 板の大きさ（m）
  const KU = ['区'];
  const YAMA = ['山', '区'];
  // [かな, ローマ字, 中国語, ハングル, 運賃の区域の印, 3 文字の略号]
  const STATIONS = {
    高円寺: ['こうえんじ', 'Kōenji', '高圆寺', '고엔지', KU],
    中野: ['なかの', 'Nakano', '中野', '나카노', KU],
    東中野: ['ひがしなかの', 'Higashi-Nakano', '东中野', '히가시나카노', KU],
    大久保: ['おおくぼ', 'Ōkubo', '大久保', '오쿠보', KU],
    新宿: ['しんじゅく', 'Shinjuku', '新宿', '신주쿠', YAMA, 'SJK'],
    代々木: ['よよぎ', 'Yoyogi', '代代木', '요요기', YAMA],
    千駄ケ谷: ['せんだがや', 'Sendagaya', '千驮谷', '센다가야', YAMA],
    信濃町: ['しなのまち', 'Shinanomachi', '信浓町', '시나노마치', YAMA],
    四ツ谷: ['よつや', 'Yotsuya', '四谷', '요츠야', YAMA],
    市ケ谷: ['いちがや', 'Ichigaya', '市谷', '이치가야', YAMA],
    飯田橋: ['いいだばし', 'Iidabashi', '饭田桥', '이다바시', YAMA],
    水道橋: ['すいどうばし', 'Suidōbashi', '水道桥', '스이도바시', YAMA],
    御茶ノ水: ['おちゃのみず', 'Ochanomizu', '御茶之水', '오차노미즈', YAMA],
    秋葉原: ['あきはばら', 'Akihabara', '秋叶原', '아키하바라', YAMA, 'AKB'],
    浅草橋: ['あさくさばし', 'Asakusabashi', '浅草桥', '아사쿠사바시', KU],
    新大久保: ['しんおおくぼ', 'Shin-Ōkubo', '新大久保', '신오쿠보', YAMA],
    原宿: ['はらじゅく', 'Harajuku', '原宿', '하라주쿠', YAMA],
    神田: ['かんだ', 'Kanda', '神田', '간다', YAMA, 'KND'],
    東京: ['とうきょう', 'Tōkyō', '东京', '도쿄', YAMA, 'TYO'],
  };
  // 線ごとの色と、西から順の [駅, 番号]。null は並びの切れ目
  const LINES = {
    JC: ['#f15a22', [['高円寺', 7], ['中野', 6], ['新宿', 5], ['四ツ谷', 4], ['御茶ノ水', 3], ['神田', 2], ['東京', 1]]],
    JB: ['#ffd400', [['中野', 7], ['東中野', 8], ['大久保', 9], ['新宿', 10], ['代々木', 11], ['千駄ケ谷', 12], ['信濃町', 13], ['四ツ谷', 14], ['市ケ谷', 15], ['飯田橋', 16], ['水道橋', 17], ['御茶ノ水', 18], ['秋葉原', 19], ['浅草橋', 20]]],
    JY: ['#80c241', [['新大久保', 16], ['新宿', 17], ['代々木', 18], ['原宿', 19], null, ['秋葉原', 3], ['神田', 2], ['東京', 1]]],
    JK: ['#00b2e5', [['秋葉原', 28], ['神田', 27], ['東京', 26]]],
  };
  const FONT = '"Hiragino Sans", "Noto Sans CJK JP", "Noto Sans JP", sans-serif';
  const clean = (name) => name.replace('ヶ', 'ケ');

  /** 駅と、その東西のとなりの駅。[西, 自分, 東]。端の先は undefined */
  function around(name, line) {
    const list = LINES[line][1];
    const i = list.findIndex((s) => s && s[0] === clean(name));
    return i < 0 ? null : [list[i - 1], list[i], list[i + 1]];
  }

  /** 板の絵。left と right は板に向かって左右の駅、way は矢印（-1 = 左、1 = 右） */
  function paint(g, line, own, left, right, way) {
    const [color] = LINES[line];
    const [name, no] = own;
    const [kana, roman, chinese, hangul, zones, code] = STATIONS[name];
    const text = (s, x, y, size, { fill = '#17181a', weight = 700, align = 'center', max } = {}) => {
      g.fillStyle = fill;
      g.font = `${weight} ${size}px ${FONT}`;
      g.textAlign = align;
      g.textBaseline = 'middle';
      g.fillText(s, x, y, max);
    };
    const badge = (x, y, size, n) => { // 駅の番号。線の色の枠
      g.fillStyle = color; g.beginPath(); g.roundRect(x, y, size, size, size * 0.2); g.fill();
      const b = size * 0.13;
      g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x + b, y + b, size - b * 2, size - b * 2, size * 0.1); g.fill();
      text(line, x + size / 2, y + size * 0.33, size * 0.32);
      text(String(n).padStart(2, '0'), x + size / 2, y + size * 0.65, size * 0.42, { weight: 900 });
    };
    g.fillStyle = '#f8f9f6'; g.fillRect(0, 0, W, H);

    const c = W / 2;
    // 駅名。2 文字の駅は間を空ける
    const big = [...name];
    const step = { 2: 58, 3: 44, 4: 37 }[big.length];
    big.forEach((s, i) => text(s, c + (i - (big.length - 1) / 2) * step, 25, big.length > 3 ? 36 : 39, { weight: 900 }));
    const edge = (big.length - 1) / 2 * step + 21;
    if (code) { // 略号のある駅は、番号の上に黒い札
      g.fillStyle = '#17181a'; g.beginPath(); g.roundRect(c - edge - 48, 2, 38, 45, 6); g.fill();
      text(code, c - edge - 29, 9, 12, { fill: '#fff', weight: 900 });
      badge(c - edge - 46, 15, 34, no); // 札の下の端から少し出る
    } else badge(c - edge - 46, 7, 35, no);
    text(chinese, c + edge + 10, 15, 14, { weight: 500, align: 'left' });
    text(hangul, c + edge + 10, 34, 14, { weight: 500, align: 'left' });
    zones.forEach((z, i) => {
      const x = W - 14 - (zones.length - i) * 22;
      g.fillStyle = '#17181a'; g.fillRect(x, 8, 20, 20);
      g.fillStyle = '#fff'; g.fillRect(x + 2, 10, 16, 16);
      text(z, x + 10, 18.5, 14, { weight: 900 });
    });
    text(kana, c, 54, 14);

    // 緑の帯。進む方の端は矢印
    const [top, low] = [64, 89];
    const mid = (top + low) / 2;
    g.fillStyle = '#008c45';
    g.beginPath();
    g.moveTo(way < 0 ? 36 : 0, top); g.lineTo(way > 0 ? W - 36 : W, top);
    if (way > 0) g.lineTo(W - 12, mid);
    g.lineTo(way > 0 ? W - 36 : W, low); g.lineTo(way < 0 ? 36 : 0, low);
    if (way < 0) g.lineTo(12, mid);
    g.fill();
    g.fillStyle = color; g.fillRect(c - 13, top, 26, low - top);
    text(roman, c, 106, 20);
    [[left, 'left', way < 0], [right, 'right', way > 0]].forEach(([next, align, on]) => {
      if (!next) return;
      const x = (d) => (align === 'left' ? d : W - d);
      text(next[0], x(on ? 40 : 18), mid + 1, on ? 22 : 18, { fill: '#fff', align });
      text(STATIONS[next[0]][1], x(on ? 42 : 18), 104, 14, { weight: 500, align, max: 120 });
      if (on) badge(align === 'left' ? 13 : W - 37, 92, 24, next[1]);
    });
  }

  /** 使う絵を貯める入れ物。cell(駅, 線, 東が左に見えるか, 東へ進むか) が絵の場所 [u0, v0, u1, v1] を返す */
  function book(g) {
    const [SW, SH] = SHEET;
    const cells = new Map();
    g.fillStyle = '#f8f9f6'; g.fillRect(0, 0, SW, SH);
    return {
      cells,
      cell(name, line, eastLeft, east) {
        const near = around(name, line);
        if (!near) return null;
        const key = [clean(name), line, eastLeft, east].join();
        if (!cells.has(key)) {
          const n = cells.size;
          const [x, y] = [n % 2 * (W + 2) + 1, Math.floor(n / 2) * (H + 6) + 3];
          if (y + H > SH) return null;
          const [left, right] = eastLeft ? [near[2], near[0]] : [near[0], near[2]];
          g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, W, H); g.clip();
          paint(g, line, near[1], left, right, eastLeft === east ? -1 : 1);
          g.restore();
          cells.set(key, [x / SW, 1 - (y + H) / SH, (x + W) / SW, 1 - y / SH]);
        }
        return cells.get(key);
      },
    };
  }

  return { STATIONS, LINES, SHEET, LONG, TALL, around, book };
})();

if (typeof module !== 'undefined') module.exports = trainSign;
