// 駅名標の絵を描く。make.js がブラウザの中で使う。並びと番号は v3/assets/train_view3d_sign.js
const { LINES, FACES, W, H, around, spot } = trainSign;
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

/** 板の絵。left と right は板に向かって左右の駅、way は矢印（-1 = 左、1 = 右） */
function paint(g, line, own, left, right, way) {
  const [color] = LINES[line];
  const [name, no] = own;
  const [kana, roman, chinese, hangul, zones, code] = STATIONS[name];
  const text = (s, x, y, size, { fill = '#17181a', weight = 700, align = 'center', max, face = '' } = {}) => {
    g.fillStyle = fill;
    g.font = `${weight} ${size}px "Noto Sans${face}", "Noto Sans JP"`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillText(s, x, y, max);
  };
  const badge = (x, y, size, n) => { // 駅の番号。線の色の枠
    g.fillStyle = color; g.beginPath(); g.roundRect(x, y, size, size, size * 0.2); g.fill();
    const b = size * 0.13;
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x + b, y + b, size - b * 2, size - b * 2, size * 0.1); g.fill();
    text(line, x + size / 2, y + size * 0.33, size * 0.32, { face: ' JP' });
    text(String(n).padStart(2, '0'), x + size / 2, y + size * 0.65, size * 0.42, { weight: 900, face: ' JP' });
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
    text(code, c - edge - 29, 9, 12, { fill: '#fff', weight: 900, face: ' JP' });
    badge(c - edge - 46, 15, 34, no); // 札の下の端から少し出る
  } else badge(c - edge - 46, 7, 35, no);
  text(chinese, c + edge + 10, 15, 14, { weight: 500, align: 'left', face: ' SC' });
  text(hangul, c + edge + 10, 34, 14, { weight: 500, align: 'left', face: ' KR' });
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

/** 全部の面を 1 枚に描く */
function sheet(canvas) {
  [canvas.width, canvas.height] = trainSign.IMAGE;
  const g = canvas.getContext('2d', { alpha: false });
  g.fillStyle = '#f8f9f6'; g.fillRect(0, 0, canvas.width, canvas.height);
  Object.entries(FACES).forEach(([line, names]) => names.forEach((name) => {
    for (const eastLeft of [true, false]) for (const east of [true, false]) {
      const near = around(name, line);
      const [x, y] = spot(name, line, eastLeft, east);
      const [left, right] = eastLeft ? [near[2], near[0]] : [near[0], near[2]];
      g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, W, H); g.clip();
      paint(g, line, near[1], left, right, eastLeft === east ? -1 : 1);
      g.restore();
    }
  }));
}
