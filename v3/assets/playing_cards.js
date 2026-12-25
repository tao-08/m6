/* =====================================================================
 *  assets/playing_cards.js — トランプの絵（SVG の文字列を返す）
 *  playingCardSvg(rank, suit)  rank: 1〜14（1 と 14 は A）、suit: 0♠ 1♥ 2♦ 3♣
 *  playingCardSvg(rank, suit, true) 数字とスートだけ（小さい札）
 *  スートの並びはバイシクルのポーカーサイズが手本。商標の図柄は使わない。
 *  座標は 245×350。下半分は中心で180度回したもの。
 * ===================================================================== */
const playingCardSvg = (() => {
  'use strict';
  const RED = '#d3122a';
  const BLACK = '#15151a';
  // 幅・高さ約100、中心が原点
  const SUITS = [
    'M0-50C10-28 46-8 46 16C46 32 34 40 23 40C14 40 7 36 3 29C4 40 8 46 14 50L-14 50C-8 46-4 40-3 29C-7 36-14 40-23 40C-34 40-46 32-46 16C-46-8-10-28 0-50Z',
    'M0 48C-12 26-46 6-46-20C-46-38-33-47-22-47C-11-47-3-40 0-29C3-40 11-47 22-47C33-47 46-38 46-20C46 6 12 26 0 48Z',
    'M0-54C7-33 21-11 41 0C21 11 7 33 0 54C-7 33-21 11-41 0C-21-11-7-33 0-54Z',
    'M-22-25a22 22 0 1 1 44 0a22 22 0 1 1-44 0ZM-46 9a22 22 0 1 1 44 0a22 22 0 1 1-44 0ZM2 9a22 22 0 1 1 44 0a22 22 0 1 1-44 0ZM-12-12H12V12H-12ZM-4 0L4 0C4 30 8 44 15 50L-15 50C-8 44-4 30-4 0Z',
  ];
  const LOGO_A = 'M5 218L0 217L129 1L229 1L204 218L136 218L139 182L89 182L68 218ZM140 97L123 126L145 125L148 84Z';
  const [L, C, R] = [76, 122.5, 169];
  const ROW = [54, 134.7, 215.3, 296]; // 4段のとき
  const SIDES = (...ys) => ys.flatMap((y) => [[L, y], [R, y]]);
  const PIPS = {
    2: [[C, 54], [C, 296]],
    3: [[C, 54], [C, 175], [C, 296]],
    4: SIDES(54, 296),
    5: [...SIDES(54, 296), [C, 175]],
    6: SIDES(54, 175, 296),
    7: [...SIDES(54, 175, 296), [C, 114.5]],
    8: [...SIDES(54, 175, 296), [C, 114.5], [C, 235.5]],
    9: [...SIDES(...ROW), [C, 175]],
    10: [...SIDES(...ROW), [C, 94.3], [C, 255.7]],
  };

  const color = (suit) => (suit === 1 || suit === 2 ? RED : BLACK);
  const pip = (suit, x, y, size, fill = color(suit)) =>
    `<path transform="translate(${x} ${y}) scale(${(y > 175 ? -1 : 1) * size / 100})" fill="${fill}" d="${SUITS[suit]}"/>`;
  const both = (half) => `${half}<g transform="rotate(180 122.500 175)">${half}</g>`;
  const logoA = (x, y, size, fill) =>
    `<path transform="translate(${x} ${y}) scale(${size / 229}) translate(-114.500 -109.500)" fill="${fill}" fill-rule="evenodd" d="${LOGO_A}"/>`;
  const wrap = (body) => `<svg viewBox="0 0 245 350" aria-hidden="true">${body}</svg>`;

  // 数字と文字。幅40・高さ54の線画（太さが均一で、角に四角い飾りが付く形）
  const NINE = 'M8 41Q10 50 19 50Q33 50 33 25Q33 4 20 4Q6 4 6 18Q6 31 19 31Q31 31 33 20';
  const GLYPHS = {
    2: 'M7 17Q7 4 20 4Q33 4 33 16Q33 25 20 34Q8 42 7 50H34V42',
    3: 'M7 14Q9 4 20 4Q32 4 32 15Q32 25 17 25Q34 25 34 37Q34 50 20 50Q8 50 6 39',
    4: 'M27 50V6L6 36H37M19 50H35',
    5: 'M32 4H11L9 25Q14 20 20 20Q34 20 34 35Q34 50 20 50Q8 50 6 40',
    6: 'M32 13Q30 4 21 4Q7 4 7 29Q7 50 20 50Q34 50 34 36Q34 23 21 23Q9 23 7 34',
    7: 'M6 13V4H34Q20 24 17 53',
    8: 'M20 25Q8 25 8 14.500Q8 4 20 4Q32 4 32 14.500Q32 25 20 25Q6 25 6 37.500Q6 50 20 50Q34 50 34 37.500Q34 25 20 25Z',
    9: NINE,
    10: 'M5 0V54M27 4C36 4 37 14 37 27S36 50 27 50S17 40 17 27S18 4 27 4Z',
    J: 'M27 4V36Q27 50 16 50Q6 50 6 37M17 4H37',
    Q: 'M20 4C31 4 33 14 33 26S31 48 20 48S7 38 7 26S9 4 20 4ZM18 37L34 53',
    K: 'M10 4V50M3 4H17M3 50H17M32 4L11 31M18 23L32 50M25 4H38M26 50H39',
  };
  // A だけはサイトのロゴの A。角の丸みにかからないように内側へ置く（絵札の枠は x = 39 あたりから）
  const mark = (name, suit) => (name === 'A' ? logoA(23, 42, 38, color(suit))
    : `<path transform="translate(11 17) scale(.72 .9)" fill="none" stroke="${color(suit)}" stroke-width="7" d="${GLYPHS[name]}"/>`) + pip(suit, 25, 83, 26);
  const index = (name, suit) => both(mark(name, suit));

  // 絵札は assets/casino/court/（Dmitry Fomin の English pattern playing cards、CC0。数字と大きいスートを外して配色を変えた）
  const court = (rank, suit) => `<image href="assets/casino/court/${{ 11: 'j', 12: 'q', 13: 'k' }[rank]}${suit}.svg" width="245" height="350"/>${both(pip(suit, 65, 49, 46))}`;

  // スペードの A の飾り。右半分は左半分を裏返したもの
  const leaf = (x, y, turn, len) => `<path stroke="none" transform="translate(${x} ${y}) rotate(${turn}) scale(${len / 20})" d="M0 0C-7-6-6-14 0-20C6-14 7-6 0 0Z"/>`;
  const mirror = (half) => `${half}<g transform="translate(245 0) scale(-1 1)">${half}</g>`;
  const ornament = `<g fill="${BLACK}" stroke="${BLACK}" stroke-width="3" stroke-linecap="round">${mirror(
    `<path fill="none" d="M122.500 66C112 48 90 44 80 56C73 66 82 77 91 71C97 66 92 58 86 61M70 60C58 64 54 78 62 84C69 88 75 80 69 76"/>
     <path fill="none" d="M118 284C102 300 72 298 62 282C56 270 67 260 76 266C83 272 77 281 70 277M60 272C46 266 42 250 50 243C58 238 64 247 58 251M100 293C92 308 74 312 66 304"/>
     <circle cx="100" cy="82" r="2.500"/><circle cx="54" cy="94" r="2.500"/><circle cx="43" cy="232" r="2.500"/><circle cx="57" cy="300" r="2.500"/>`
    + leaf(111, 53, -28, 17) + leaf(97, 48, -58, 14) + leaf(79, 57, -100, 13) + leaf(103, 293, -140, 17) + leaf(86, 295, -160, 15) + leaf(64, 285, -75, 15) + leaf(48, 256, -60, 12))}
    ${leaf(C, 66, 0, 30)}${leaf(C, 283, 180, 30)}<circle cx="122.500" cy="74" r="3"/></g>`;
  // スペードの中の白い線と唐草
  const inlay = `<path transform="translate(122.500 171) scale(1.480)" fill="none" stroke="#fff" stroke-width="1.700" d="${SUITS[0]}"/>
    <g fill="#fff" stroke="#fff" stroke-width="2.200" stroke-linecap="round">${mirror(
    `<path fill="none" d="M119 143C113 132 104 134 104 141C105 147 112 146 111 141M108 214C94 222 74 216 73 202C73 192 83 190 86 197C87 203 80 205 79 201"/>`
    + leaf(76, 190, 12, 15) + leaf(84, 212, -140, 10) + leaf(98, 217, -165, 10) + leaf(107, 131, 22, 11))}${leaf(C, 137, 0, 22)}${leaf(C, 214, 180, 26)}</g>`;
  const ace = (suit) => (suit === 0
    ? `${ornament}${pip(0, C, 174, 176)}${inlay}${logoA(C - 3, 178, 56, '#fff')}`
    : pip(suit, C, 175, 96));

  return (rank, suit, small) => {
    const n = rank === 14 ? 1 : rank;
    const name = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }[n] || String(n);
    if (small) return `<svg viewBox="-7 5 64 100" aria-hidden="true">${mark(name, suit)}</svg>`;
    const body = n === 1 ? ace(suit) : n > 10 ? court(n, suit) : PIPS[n].map(([x, y]) => pip(suit, x, y, n > 8 ? 54 : 58)).join('');
    return wrap(body + index(name, suit));
  };
})();
