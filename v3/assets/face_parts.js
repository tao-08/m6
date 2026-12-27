/*
 * =====================================================================
 *  assets/face_parts.js — 顔と体を描く部品（顔メーカー face.php）
 * =====================================================================
 *  「整数だけのデータ → SVG の文字列」に変える。DOM を使わないので node からも読める（tests/face.test.js）。
 *  文字列に入るのは、この中の固定の文字と、範囲に収めた整数から作った値だけ（外から来た文字列は入らない）。
 *
 *  顔の座標は 240×240。中心 x=120、頭のてっぺん y≈46、あご y≈188。
 *  頭の形は「上半分は全部同じ・下半分（ほほとあご）だけ違う」ので、どの髪型もどの輪郭にも合う。
 * ===================================================================== */
(function (root) {
  'use strict';

  // 項目と範囲 [最小, 最大, 初期値]。lib/face.php の FACE_FIELDS と同じ（tests/face.php が比べる）。JSON の書き方のまま直す
  const FIELDS = {
    "shape": [0, 7, 0], "skin": [0, 7, 1], "hair": [0, 29, 3], "hairColor": [0, 9, 1],
    "brow": [0, 11, 1], "browColor": [0, 9, 1], "browY": [-4, 4, 0], "browGap": [-4, 4, 0], "browSize": [-4, 4, 0], "browRot": [-4, 4, 0], "browStretch": [-3, 3, 0],
    "eye": [0, 23, 2], "eyeColor": [0, 6, 1], "eyeY": [-4, 4, 0], "eyeGap": [-4, 4, 0], "eyeSize": [-4, 4, 0], "eyeRot": [-4, 4, 0], "eyeStretch": [-3, 3, 0],
    "nose": [0, 11, 4], "noseY": [-4, 4, 0], "noseSize": [-4, 4, 0],
    "mouth": [0, 19, 0], "mouthColor": [0, 5, 0], "mouthY": [-4, 4, 0], "mouthSize": [-4, 4, 0], "mouthStretch": [-3, 3, 0],
    "beard": [0, 5, 0], "beardColor": [0, 9, 1], "beardY": [-4, 4, 0], "beardSize": [-4, 4, 0],
    "glasses": [0, 7, 0], "glassesColor": [0, 5, 0], "glassesY": [-4, 4, 0], "glassesSize": [-4, 4, 0],
    "mole": [0, 3, 0], "moleX": [-12, 12, 5], "moleY": [-12, 12, 3], "moleSize": [-4, 4, 0],
    "cheek": [0, 5, 1], "clothes": [0, 7, 1], "wear": [0, 5, 0],
    "like1": [0, 16, 0], "like2": [0, 16, 0], "like3": [0, 16, 0]
  };

  const LINE = '#6a4136';
  const HEAD_TF = 'translate(120 188) scale(1.1 0.98) translate(-120 -188)'; // 頭を少し横に広げて丸くする
  const SKINS = ['#ffe7d8', '#fdd9bf', '#f4c49c', '#e6ac7d', '#cd9063', '#aa714a', '#85563a', '#64402e'];
  const HAIRS = ['#34302f', '#54372a', '#80502f', '#b27b45', '#e6bd68', '#bd4e36', '#a3a3a8', '#eeeae4', '#46659b', '#df7f9d'];
  const EYES = ['#2d2422', '#6e4428', '#93702b', '#40805a', '#3d6fae', '#6d7484', '#8d3854'];
  const MOUTHS = ['#a94b40', '#d63f4b', '#e76f8c', '#e5764f', '#922f4c', '#7b4334'];
  const GLASSES = ['#3b3230', '#8a5a32', '#c8423f', '#3d67a8', '#c39a3a', '#9aa0a8'];
  const CLOTHES = ['#e0605a', '#4576bd', '#47a374', '#f3b843', '#8566bd', '#434a59', '#f2efea', '#ea94b6'];
  const COLORS = { skin: SKINS, hairColor: HAIRS, browColor: HAIRS, beardColor: HAIRS, eyeColor: EYES, mouthColor: MOUTHS, glassesColor: GLASSES, clothes: CLOTHES };

  const n = (v) => Math.round(v * 100) / 100;

  /** 2色を混ぜる（t = 0 で a、1 で b） */
  function mix(a, b, t) {
    const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    const x = p(a);
    const y = p(b);
    return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }

  /** 知らない項目を捨て、整数でない値・範囲の外は初期値にする */
  function normalize(data) {
    const out = {};
    for (const key in FIELDS) {
      const [min, max, def] = FIELDS[key];
      const v = data ? data[key] : undefined;
      out[key] = Number.isInteger(v) && v >= min && v <= max ? v : def;
    }
    return out;
  }

  const path = (d, fill, stroke = 'none', width = 0, extra = '') =>
    `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
  const line = (d, color, width, extra = '') => path(d, 'none', color, width, extra);
  const ellipse = (cx, cy, rx, ry, fill, extra = '') => `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}"${extra}/>`;
  const circle = (cx, cy, r, fill, extra = '') => ellipse(cx, cy, r, r, fill, extra);

  /* ----- 輪郭。右半分のこめかみ(182,112)からあご(120,bottom)までを、[中心からの x, y] で持ち、左は鏡写し ----- */
  const HEADS = [
    // まる
    [[62, 148, 38, 184, 0, 184]],
    // たまご
    [[61, 134, 56, 150, 46, 165], [34, 182, 17, 190, 0, 190]],
    // 面長
    [[62, 144, 58, 162, 46, 178], [34, 194, 17, 198, 0, 198]],
    // 四角
    [[62, 140, 60, 156, 56, 166], [50, 181, 36, 185, 0, 185]],
    // しゅっとしたあご
    [[60, 138, 46, 156, 28, 175], [16, 188, 8, 193, 0, 193]],
    // えら張り
    [[63, 130, 66, 142, 64, 156], [60, 174, 30, 188, 0, 188]],
    // ハート形
    [[66, 126, 58, 146, 36, 165], [22, 178, 10, 188, 0, 188]],
    // 下ぶくれ
    [[62, 124, 76, 138, 73, 156], [68, 180, 36, 187, 0, 187]],
  ];
  const CHIN = HEADS.map((s) => s[s.length - 1][5]);

  function headPath(shape) {
    const seg = HEADS[shape];
    let d = 'M 58 112 C 58 70 84 46 120 46 C 156 46 182 70 182 112';
    seg.forEach(([a, b, c, e, x, y]) => { d += ` C ${120 + a} ${b} ${120 + c} ${e} ${120 + x} ${y}`; });
    // 左側は、右側を逆順にたどって x を反転する
    for (let i = seg.length - 1; i >= 0; i--) {
      const [a, b, c, e] = seg[i];
      const [px, py] = i === 0 ? [62, 112] : [seg[i - 1][4], seg[i - 1][5]];
      d += ` C ${120 - c} ${e} ${120 - a} ${b} ${120 - px} ${py}`;
    }
    return d + ' Z';
  }

  /* ----- 髪。front = 顔の手前、back = 体の後ろ。型は {d: パス, extra: 上に足す線など} ----- */
  /** 円い範囲をふちに沿ってもこもこにする（パーマ・アフロ） */
  function scallop(cx, cy, rx, ry, count, bulge, from = 0, to = Math.PI * 2) {
    const pt = (i, k) => {
      const a = from + (to - from) * i / count;
      return `${n(cx + Math.cos(a) * rx * k)} ${n(cy + Math.sin(a) * ry * k)}`;
    };
    let d = `M ${pt(0, 1)}`;
    for (let i = 0; i < count; i++) d += ` Q ${pt(i + 0.5, bulge)} ${pt(i + 1, 1)}`;
    return d;
  }

  // よく使う外側の形（左の下から頭のてっぺんを通って右の下へ）
  const cap = (leftY, rightY = leftY) => `M 52 ${leftY} C 45 66 74 33 120 33 C 166 33 195 66 188 ${rightY}`;
  const longBack = 'M 50 112 C 42 58 76 30 120 30 C 164 30 198 58 190 112 C 196 150 200 190 204 222 C 190 234 160 232 150 222 L 90 222 C 80 232 50 234 36 222 C 40 190 44 150 50 112 Z';
  const bobBack = 'M 49 112 C 41 58 76 30 120 30 C 164 30 199 58 191 112 C 196 140 202 166 192 178 C 182 190 162 186 154 176 L 86 176 C 78 186 58 190 48 178 C 38 166 44 140 49 112 Z';
  const blunt = `${cap(122)} C 184 128 177 126 173 120 C 174 108 172 96 168 88 C 140 80 100 80 72 88 C 68 96 66 108 67 120 C 63 126 56 128 52 122 Z`;
  const parted = (y) => `${cap(y)} C 182 ${y + 6} 174 ${y + 2} 173 ${y - 8} C 176 110 174 100 170 92 C 150 86 130 74 120 52 C 110 74 90 86 70 92 C 66 100 64 110 67 ${y - 8} C 66 ${y + 2} 58 ${y + 6} 52 ${y} Z`;
  const swept = (y) => `${cap(y)} C 182 ${y + 5} 175 ${y + 2} 173 ${y - 8} C 176 108 172 90 162 80 C 140 92 104 98 72 94 C 68 102 66 110 67 ${y - 8} C 65 ${y + 2} 58 ${y + 5} 52 ${y} Z`;
  const tied = 'M 57 116 C 48 66 76 34 120 34 C 164 34 192 66 183 116 C 180 104 176 90 166 80 C 154 88 136 84 126 66 C 112 82 92 88 74 84 C 66 92 60 104 57 116 Z';
  const sideLocks = (bottom) => [
    `M 62 80 C 50 100 46 140 48 ${bottom - 4} C 52 ${bottom + 5} 64 ${bottom + 5} 73 ${bottom - 3} C 65 ${bottom - 20} 62 112 72 90 Z`,
    `M 178 80 C 190 100 194 140 192 ${bottom - 4} C 188 ${bottom + 5} 176 ${bottom + 5} 167 ${bottom - 3} C 175 ${bottom - 20} 178 112 168 90 Z`,
  ];
  const braid = (x) => Array.from({ length: 6 }, (_, i) => ({ x: x + (i % 2 ? 2 : -2), y: 140 + i * 13, r: 11 - i * 0.7 }));

  const HAIRSTYLES = [
    {}, // スキンヘッド
    { buzz: 'M 59 108 C 57 68 84 44 120 44 C 156 44 183 68 181 108 C 177 98 174 90 167 82 C 150 72 134 70 120 70 C 106 70 90 72 73 82 C 66 90 63 98 59 108 Z' }, // 坊主
    { front: ['M 56 112 C 48 68 74 38 120 36 C 168 36 194 68 184 112 C 179 104 178 90 170 80 L 156 84 L 148 72 L 134 82 L 122 70 L 108 82 L 96 72 L 84 84 L 74 78 C 64 88 62 100 56 112 Z'] }, // ベリーショート
    { front: ['M 52 128 C 44 66 74 34 120 34 C 166 34 196 66 188 128 C 182 130 176 126 174 120 C 176 108 174 96 170 90 C 150 80 130 92 112 86 C 98 94 82 90 72 90 C 66 98 64 110 66 120 C 64 126 58 130 52 128 Z'], strands: ['M 112 86 C 112 70 118 58 130 52', 'M 146 85 C 148 72 154 64 162 62'] }, // ショート
    { front: ['M 54 118 C 44 62 76 32 122 32 C 170 32 196 66 186 118 C 181 112 180 96 172 86 C 146 82 112 70 96 48 C 92 66 82 82 70 90 C 62 96 60 106 54 118 Z'], strands: ['M 96 48 C 98 42 102 38 108 36', 'M 112 62 C 130 66 148 74 162 80'] }, // 七三
    { front: [parted(128)], strands: ['M 120 52 C 118 42 120 38 122 34'] }, // センター分け
    { front: ['M 54 116 L 42 94 L 58 90 L 48 64 L 72 66 L 70 36 L 94 46 L 106 20 L 124 40 L 148 18 L 154 46 L 184 34 L 178 62 L 200 68 L 184 88 L 198 104 L 186 118 L 176 110 L 170 82 L 156 92 L 148 74 L 132 88 L 120 70 L 104 88 L 94 72 L 80 90 L 72 82 L 64 112 Z'] }, // ツンツン
    { front: ['M 50 118 C 40 62 72 30 120 30 C 168 30 200 62 190 118 C 186 130 174 128 171 116 C 172 104 170 96 166 90 C 138 98 102 98 74 90 C 70 96 68 104 69 116 C 66 128 54 130 50 118 Z'], strands: ['M 98 94 C 100 76 108 62 122 56', 'M 140 94 C 140 78 146 68 156 62'] }, // マッシュ
    { front: ['M 57 110 C 50 62 78 32 120 32 C 162 32 190 62 183 110 C 178 94 176 84 168 76 C 154 66 138 70 120 62 C 102 70 86 66 72 76 C 64 84 62 94 57 110 Z'], strands: ['M 80 68 C 88 50 100 42 114 38', 'M 120 62 C 122 48 132 40 144 38', 'M 154 68 C 160 58 166 56 172 60'] }, // オールバック
    { front: ['M 56 118 C 48 84 58 58 74 50 C 66 22 108 4 148 14 C 180 24 184 42 170 46 C 188 62 192 90 184 118 C 178 108 178 94 172 84 C 146 72 108 82 82 66 C 70 78 64 96 56 118 Z'], strands: ['M 82 56 C 88 32 122 22 156 32', 'M 98 62 C 108 46 134 40 162 46'] }, // リーゼント
    { back: [scallop(120, 94, 82, 76, 18, 1.14) + ' Z'], fringe: ['M 56 110 C 52 62 80 38 120 38 C 160 38 188 62 184 110', 'Q 172 108 172 96 Q 170 80 156 82 Q 148 68 132 76 Q 120 64 106 76 Q 90 68 84 82 Q 68 80 68 96 Q 68 108 56 110'] }, // アフロ
    { front: [scallop(120, 100, 68, 64, 11, 1.17, Math.PI * 0.95, Math.PI * 2.05) + ' Q 180 108 168 94 Q 160 74 142 84 Q 130 66 116 82 Q 98 68 90 86 Q 72 78 72 94 Q 62 112 53 112 Z'], strands: ['M 90 62 q 10 -10 18 0 q -4 8 -10 3', 'M 134 56 q 10 -8 16 2 q -4 7 -9 2'] }, // パーマ
    { buzz: 'M 59 108 C 58 72 82 50 120 50 C 158 50 182 72 181 108 C 176 94 170 84 160 78 C 140 72 100 72 80 78 C 70 84 64 94 59 108 Z', front: ['M 96 74 C 86 52 94 30 112 21 C 126 13 144 15 150 27 C 142 26 140 30 141 33 C 153 42 153 60 144 74 C 134 66 128 68 120 70 C 112 68 106 66 96 74 Z'], strands: ['M 106 58 C 110 42 120 32 134 27'] }, // ソフトモヒカン
    { back: [bobBack], front: [blunt], locks: sideLocks(160) }, // ボブ
    { back: ['M 50 112 C 42 58 76 30 120 30 C 164 30 198 58 190 112 C 194 134 194 154 184 164 L 56 164 C 46 154 46 134 50 112 Z'], front: [swept(140)], strands: ['M 108 92 C 134 88 150 78 158 62'] }, // ショートボブ
    { back: ['M 50 112 C 42 58 76 30 120 30 C 164 30 198 58 190 112 C 192 140 192 156 198 166 C 204 176 214 178 220 176 C 208 196 180 192 168 180 L 72 180 C 60 192 32 196 20 176 C 26 178 36 176 42 166 C 48 156 48 140 50 112 Z'], front: [swept(130)] }, // 外はね
    { back: [longBack], front: [blunt], locks: sideLocks(188) }, // ロング ぱっつん
    { back: [longBack], front: [parted(124)], locks: sideLocks(186) }, // ロング センター分け
    { back: ['M 50 112 C 40 58 76 30 120 30 C 164 30 200 58 190 112 C 210 134 184 144 202 164 C 220 184 192 194 204 212 C 192 232 168 222 160 210 L 80 210 C 72 222 48 232 36 212 C 48 194 20 184 38 164 C 56 144 30 134 50 112 Z'], front: [swept(124)], strands: ['M 56 130 C 66 148 46 162 58 180', 'M 184 130 C 174 148 194 162 182 180'] }, // ロングウェーブ
    { back: ['M 150 48 C 196 20 232 62 218 112 C 208 146 226 168 210 200 C 188 184 180 154 188 118 C 192 88 180 66 158 62 Z'], front: [tied], ties: [[164, 52]] }, // ポニーテール
    { back: ['M 62 78 C 28 70 12 104 20 134 C 28 164 12 184 24 204 C 50 196 62 172 56 140 C 52 112 60 96 72 92 Z', 'M 178 78 C 212 70 228 104 220 134 C 212 164 228 184 216 204 C 190 196 178 172 184 140 C 188 112 180 96 168 92 Z'], front: [parted(116)], ties: [[58, 82], [182, 82]] }, // ツインテール
    { back: [scallop(120, 30, 25, 22, 1, 1) + ' C 150 58 90 58 95 30 C 95 1 145 1 145 30 Z'], front: [tied], ties: [[120, 42]] }, // お団子
    { back: ['M 70 22 C 92 22 98 44 90 58 C 80 72 54 70 48 54 C 42 38 52 22 70 22 Z', 'M 170 22 C 148 22 142 44 150 58 C 160 72 186 70 192 54 C 198 38 188 22 170 22 Z'], front: [parted(118)] }, // ダブルお団子
    { front: [swept(122)], braids: [braid(56), braid(184)] }, // おさげ
    { front: ['M 56 122 C 46 70 70 38 120 36 C 170 38 194 70 184 122 L 174 122 C 176 104 172 90 164 82 C 156 66 148 56 144 54 C 140 66 130 74 120 76 C 110 74 100 66 96 54 C 92 56 84 66 76 82 C 68 90 64 104 66 122 Z'] }, // M字
    { back: ['M 50 112 C 42 58 76 30 120 30 C 164 30 198 58 190 112 C 194 140 192 158 204 176 L 188 176 L 196 200 L 174 190 L 172 210 L 156 186 L 84 186 L 68 210 L 66 190 L 44 200 L 52 176 L 36 176 C 48 158 46 140 50 112 Z'], front: ['M 52 132 C 44 66 72 32 120 32 C 168 32 196 66 188 132 L 178 118 L 174 134 C 174 112 172 98 164 86 L 152 98 L 146 82 L 130 100 L 122 80 L 100 98 L 98 82 L 78 96 C 66 104 68 120 66 134 L 62 118 Z'] }, // ウルフ
    { back: [longBack], front: [`${cap(122)} C 184 126 177 124 173 118 C 174 104 172 92 168 84 L 164 108 C 158 102 154 92 152 82 L 143 106 C 137 100 135 90 134 80 L 122 106 C 117 98 115 90 115 80 L 101 106 C 96 98 96 90 97 80 L 84 108 C 79 100 78 92 76 84 C 68 96 66 108 67 118 C 63 124 56 126 52 122 Z`], locks: sideLocks(186) }, // シースルー
    { front: ['M 50 130 C 36 66 70 30 120 30 C 170 30 204 66 190 130 C 180 140 170 128 170 118 C 160 107 150 116 140 109 C 130 118 118 108 108 114 C 96 106 86 118 70 111 C 70 128 60 140 50 130 Z'] }, // 目にかかるマッシュ
    { back: [bobBack], front: ['M 52 130 C 42 60 76 32 122 32 C 170 32 198 66 188 130 C 182 132 176 128 174 118 C 176 98 170 84 162 76 C 158 96 140 124 106 136 C 92 140 76 140 66 132 C 62 136 56 134 52 130 Z'], strands: ['M 150 66 C 140 92 120 112 92 126'] }, // 片目かくれ
    { front: ['M 55 116 C 46 62 76 34 120 34 C 164 34 194 62 185 116 L 174 100 L 168 112 L 158 82 L 146 104 L 136 78 L 118 108 L 112 80 L 94 104 L 90 80 L 72 108 L 68 96 Z'] }, // 束感
  ];

  /** 髪の後ろ側と手前側の SVG */
  function hairLayers(p) {
    const style = HAIRSTYLES[p.hair];
    const color = HAIRS[p.hairColor];
    const edge = mix(color, '#1c1210', 0.3);
    const shine = mix(color, '#ffffff', 0.28);
    let back = '';
    let front = '';
    for (const d of style.back || []) back += path(d, mix(color, '#1c1210', 0.1), edge, 2.2);
    if (style.buzz) front += path(style.buzz, color, edge, 1.2, ' fill-opacity=".75"');
    for (const d of style.locks || []) front += path(d, color, edge, 2.2);
    for (const d of style.front || []) front += path(d, color, edge, 2.2);
    if (style.fringe) {
      front += path(`${style.fringe[0]} ${style.fringe[1]} Z`, color) + line(`M 184 110 ${style.fringe[1]}`, edge, 2.2);
    }
    for (const chain of style.braids || []) {
      for (const b of chain) front += circle(b.x, b.y, b.r * 1.15, color, ` stroke="${edge}" stroke-width="2.2"`);
      const last = chain[chain.length - 1];
      front += circle(last.x, last.y + last.r + 3, 6.5, '#e0605a', ` stroke="${edge}" stroke-width="2"`);
    }
    for (const d of style.strands || []) front += line(d, edge, 2.6, ' opacity=".5"');
    for (const [x, y] of style.ties || []) front += circle(x, y, 8, '#e0605a', ` stroke="${edge}" stroke-width="2.2"`);
    if (p.hair !== 0 && p.hair !== 1) {
      const top = p.hair === 9 ? 'M 92 30 C 108 18 134 18 152 24' : p.hair === 10 ? 'M 74 50 C 84 36 100 28 114 27' : p.hair === 12 ? 'M 108 34 C 112 30 118 30 122 34' : 'M 76 60 C 83 50 93 44 104 42';
      front += line(top, shine, 7, ' opacity=".75"');
    }
    return { back, front };
  }

  /* ----- 目。右目（外側が +x）を原点に描き、左目は鏡写し。s は光の位置を両目で同じ向きにするための符号 -----
   * 小さく表示しても見分けられるように、太い線と単純な面だけで描く */
  const ink = (c) => mix(c, '#140c0a', 0.45);
  const glint = (x, y, r, s) => circle(x * s, y, r, '#fff');
  const dot = (c, rx, ry, s, y = 0) => ellipse(0, y, rx, ry, ink(c)) + glint(-rx * 0.32, y - ry * 0.42, rx * 0.34, s);
  const stroke = (d, w = 4.6) => line(d, '#2e1d1a', w);
  const ball = (rx, ry) => ellipse(0, 0, rx, ry, '#fff', ' stroke="#2e1d1a" stroke-width="3.2"');

  const EYE_DRAW = [
    (c) => circle(0, 0, 6.2, ink(c)),
    (c, s) => dot(c, 6, 10.5, s),
    (c, s) => dot(c, 8, 9.5, s),
    (c, s) => dot(c, 11, 12, s) + glint(3.5, 5, 2.2, s),
    (c, s) => path('M -10 -3 L 10 -3 C 10 14 -10 14 -10 -3 Z', ink(c)) + glint(-3, 1.5, 2.4, s),
    (c, s) => dot(c, 7.5, 8.5, s) + stroke('M -11 -3 C -6 -11 5 -10 14 -11'),
    (c, s) => dot(c, 7.5, 8.5, s) + stroke('M -12 -9 C -4 -11 7 -10 13 0'),
    (c) => stroke('M -10 1 L 10 1', 5.4),
    (c) => stroke('M -11 5 Q 0 -13 11 5', 5),
    (c) => stroke('M -11 -4 Q 0 13 11 -4', 5),
    (c) => path('M -12 -1 L 12 -1 C 12 -10 -12 -10 -12 -1 Z', ink(c), ink(c), 3) + circle(0, 2, 5.5, ink(c)),
    (c) => ball(12, 12) + circle(0, 0, 3.8, ink(c)),
    (c, s) => dot(c, 7.5, 9, s) + stroke('M 5 -7 L 12 -13 M 8 -2 L 16 -5 M 0 -9 L 3 -16', 3.4),
    (c) => path('M -12 4 C -6 -7 5 -9 14 -8 C 9 5 -3 8 -12 4 Z', ink(c), ink(c), 2),
    (c, s) => ball(12.5, 9.5) + dot(c, 6.5, 7, s),
    (c, s) => path('M -12 -2 L 12 -2 C 12 14 -12 14 -12 -2 Z', '#fff', '#2e1d1a', 3) + circle(0, 4, 5.2, ink(c)) + stroke('M -14 -2 L 14 -2', 5),
    (c) => ball(11, 11.5) + circle(4.5, 2, 5, ink(c)),
    (c, s) => dot(c, 12, 13, s) + glint(3.8, 3.5, 3, s) + glint(-4, 6, 1.8, s),
    (c, s) => dot(c, 7, 7.5, s, 3) + stroke('M -11 -9 L 11 -3', 5),
    (c) => stroke('M 8 -9 L -8 0 L 8 9', 4.8),
    (c, s) => path('M 0 -13 L 3.6 -4.5 L 13 -4 L 6 2.5 L 8.5 12 L 0 6.8 L -8.5 12 L -6 2.5 L -13 -4 L -3.6 -4.5 Z', ink(c), ink(c), 2) + glint(-2.5, -1.5, 2, s),
    (c, s) => path('M 0 11 C -18 -1 -12 -14 -5 -11 C -2 -10 0 -7 0 -6 C 0 -7 2 -10 5 -11 C 12 -14 18 -1 0 11 Z', mix(c, '#ff3d6e', 0.6)) + glint(-5.5, -4.5, 2.6, s),
    (c, s) => ellipse(0, 0, 10, 12, ink(c)) + path('M -7 4 Q 0 12 7 4 Q 0 8 -7 4 Z', mix(c, '#9fd8ff', 0.75), mix(c, '#9fd8ff', 0.75), 2) + glint(-3, -5, 3.8, s) + glint(4, 0, 1.6, s),
    (c, s) => dot(c, 7.5, 9, s) + stroke('M 4 8 L 9 14 M -2 10 L -2 16 M 8 3 L 15 7', 3.2),
  ];

  /* ----- 眉。右の眉（外側が +x） ----- */
  const BROW_DRAW = [
    () => '',
    (c) => line('M -11 2 Q 0 -6 11 1', c, 6),
    (c) => line('M -11 0 L 11 -1', c, 10),
    (c) => line('M -12 2 Q 0 -5 12 0', c, 3.8),
    (c) => path('M -12 6 L 11 -7 L 13 0 L -9 11 Z', c, c, 3),
    (c) => line('M -11 -5 Q -1 -2 11 5', c, 6),
    (c) => path('M -12 -5 L 12 -5 L 12 4 L -12 4 Z', c, c, 3),
    (c) => ellipse(-3, 0, 8, 6, c),
    (c) => line('M -11 4 L 3 -5 L 12 2', c, 5.4),
    (c) => line('M -10 2 C -7 -14 8 -14 12 0', c, 4.6),
    (c) => path('M -14 4 L -10 -5 L -4 -3 L 0 -9 L 5 -5 L 14 -5 L 11 4 L 0 2 L -7 8 Z', c, c, 2.5),
    (c) => line('M -6 0 L 6 -1', c, 7.5),
  ];

  /* ----- 鼻。原点は鼻の中心。c = 線の色、f = 肌の少し濃い色 ----- */
  const NOSE_DRAW = [
    () => '',
    (c) => circle(0, 1, 4.2, c),
    (c) => line('M -7 0 Q 0 7 7 0', c, 4.4),
    (c) => line('M 2 -10 L -6 5 L 4 6', c, 4.2),
    (c, f) => path('M -9 2 C -9 -9 9 -9 9 2 C 9 11 -9 11 -9 2 Z', f) + line('M -9 2 C -7 11 7 11 9 2', c, 4.2),
    (c, f) => ellipse(0, 0, 10, 9, f, ` stroke="${c}" stroke-width="3.4"`),
    (c, f) => path('M 0 -10 L 10 7 Q 0 10 -10 7 Z', f, c, 3.4),
    (c) => line('M 1 -19 C 1 -9 -2 -3 -7 4 Q -1 10 8 5', c, 4),
    (c) => ellipse(-5, 2, 3.4, 3, c) + ellipse(5, 2, 3.4, 3, c),
    (c, f) => path('M -5 -9 C -6 -3 -16 -1 -14 7 C -12 13 -4 11 0 10 C 4 11 12 13 14 7 C 16 -1 6 -3 5 -9', f, c, 3.4),
    (c, f) => path('M -4 -15 L 11 6 L -6 8 Z', f, c, 3.6),
    (c) => line('M -13 -2 Q -14 7 -6 5 Q 0 11 6 5 Q 14 7 13 -2', c, 3.8),
  ];

  /* ----- 口。原点は口の中心。c = 口の色 ----- */
  const INSIDE = '#8a3038';
  const TONGUE = '#f58f98';
  const rim = (c) => mix(c, '#2a0a0a', 0.3);
  const open = (d, c) => path(d, INSIDE, rim(c), 3.6);
  const MOUTH_DRAW = [
    (c) => line('M -18 -4 Q 0 15 18 -4', c, 5),
    (c) => line('M -9 -1 Q 0 8 9 -1', c, 4.6),
    (c) => open('M -18 -5 L 18 -5 C 17 21 -17 21 -18 -5 Z', c) + ellipse(0, 10, 9, 5, TONGUE),
    (c) => path('M -19 -6 Q 0 -2 19 -6 C 15 16 -15 16 -19 -6 Z', '#fff', rim(c), 3.8),
    (c) => open('M 0 -8 C 10 -8 10 9 0 9 C -10 9 -10 -8 0 -8 Z', c),
    (c) => line('M -13 1 L 13 1', c, 5),
    (c) => line('M -14 7 Q 0 -9 14 7', c, 5),
    (c) => line('M -15 -3 Q -11 9 0 -1 Q 11 9 15 -3', c, 4.6),
    (c) => path('M -7 2 C -7 18 9 18 9 2 Z', TONGUE, rim(c), 3) + line('M -15 -3 Q 0 8 15 -3', c, 4.8),
    (c) => path('M -18 -8 Q 0 -5 18 -8 Q 21 1 16 8 Q 0 12 -16 8 Q -21 1 -18 -8 Z', '#fff', rim(c), 3.8) + line('M -18 0 L 18 0', rim(c), 3),
    (c) => line('M -14 3 Q 4 10 15 -8', c, 5),
    (c) => line('M -15 3 Q -8 -7 0 1 Q 8 9 15 -2', c, 4.8),
    (c) => open('M 0 -9 L 13 8 Q 0 12 -13 8 Z', c),
    (c) => line('M -4 -10 Q 9 -6 -3 0 Q 9 6 -4 10', c, 4.6),
    (c) => path('M -17 0 C -11 -12 -3 -8 0 -5 C 3 -8 11 -12 17 0 C 9 14 -9 14 -17 0 Z', c, rim(c), 2.4) + line('M -15 0 Q 0 4 15 0', rim(c), 2.8),
    (c) => path('M -6 0 C -5 -7 5 -7 6 0 C 5 7 -5 7 -6 0 Z', c, rim(c), 2.4),
    (c) => open('M -26 -7 Q 0 -1 26 -7 C 23 28 -23 28 -26 -7 Z', c) + path('M -22 -5 Q 0 0 22 -5 L 20 3 Q 0 6 -20 3 Z', '#fff'),
    (c) => open('M 0 -12 C 16 -12 15 17 0 17 C -15 17 -16 -12 0 -12 Z', c) + ellipse(0, 10, 7, 4, TONGUE),
    (c) => path('M -16 -7 Q 0 -12 16 -7 Q 18 10 0 11 Q -18 10 -16 -7 Z', c, rim(c), 2.6) + line('M -14 -1 L 14 -1', mix(c, '#ffffff', 0.45), 3),
    (c) => path('M 3 2 L 8 15 L 13 0 Z', '#fff', rim(c), 2.4) + line('M -18 -4 Q 0 13 18 -4', c, 5),
  ];

  /* ----- ひげ。顔の座標のまま描く。chin = あごの y ----- */
  function beard(p, clip) {
    if (p.beard === 0) return '';
    const c = HAIRS[p.beardColor];
    const edge = mix(c, '#1c1210', 0.3);
    const chin = CHIN[p.shape];
    const scale = 1 + p.beardSize * 0.08;
    const dy = p.beardY * 3;
    const move = (pivotY, body) => `<g transform="translate(120 ${n(pivotY + dy)}) scale(${n(scale)}) translate(-120 ${-pivotY})">${body}</g>`;
    if (p.beard === 1) { // 無精ひげ
      let dots = '';
      for (let row = 0; row < 4; row++) {
        for (let i = -5; i <= 5; i++) {
          const x = 120 + i * 7.4 + (row % 2) * 3.7;
          const y = 171 + row * 5 - Math.abs(i) * 1.6;
          if (y < chin - 4) dots += circle(x, y, 1.1, c);
        }
      }
      return move(172, `<g opacity=".6">${dots}</g>`);
    }
    if (p.beard === 2) return move(152, path('M 120 148 C 126 145 138 147 142 156 C 134 154 126 156 120 153 C 114 156 106 154 98 156 C 102 147 114 145 120 148 Z', c, edge, 2));
    if (p.beard === 3) return move(152, path('M 120 150 C 128 144 136 158 146 154 C 152 151 152 146 148 144 C 160 144 158 164 142 163 C 132 163 128 155 120 155 C 112 155 108 163 98 163 C 82 164 80 144 92 144 C 88 146 88 151 94 154 C 104 158 112 144 120 150 Z', c, edge, 1.8));
    if (p.beard === 4) return move(chin - 12, path(`M 104 ${chin - 15} Q 120 ${chin - 22} 136 ${chin - 15} C 136 ${chin - 2} 128 ${chin + 9} 120 ${chin + 9} C 112 ${chin + 9} 104 ${chin - 2} 104 ${chin - 15} Z`, c, edge, 2.4));
    // もじゃもじゃ: ほほから下を顔の形で切り抜き、あごの下にふくらみを足す
    return move(165, `<g clip-path="url(#${clip})">${path('M 40 122 C 62 130 68 156 92 152 Q 120 140 148 152 C 172 156 178 130 200 122 L 200 230 L 40 230 Z', c, edge, 3)}</g>`
      + path(`M 84 ${chin - 9} Q 88 ${chin + 8} 102 ${chin + 3} Q 108 ${chin + 15} 120 ${chin + 8} Q 132 ${chin + 15} 138 ${chin + 3} Q 152 ${chin + 8} 156 ${chin - 9} Z`, c, edge, 2.6));
  }

  /* ----- めがね。レンズの中心は左右 ±28 ----- */
  const lensPair = (shape) => `<g transform="translate(148 0)">${shape}</g><g transform="translate(92 0) scale(-1 1)">${shape}</g>`;
  function glasses(p) {
    if (p.glasses === 0) return '';
    const c = GLASSES[p.glassesColor];
    const lens = (d, w, fill = '#dff3ff', op = 0.2) => path(d, fill, 'none', 0, ` fill-opacity="${op}"`) + line(d, c, w);
    const shine = line('M -10 -5 L -5 -10', '#fff', 2.4, ' opacity=".8"');
    const rim = [null,
      () => lens('M 0 -17 C 23 -17 23 17 0 17 C -23 17 -23 -17 0 -17 Z', 3),
      () => lens('M -18 -12 Q 0 -15 18 -12 Q 20 0 17 12 Q 0 14 -17 12 Q -20 0 -18 -12 Z', 3),
      () => lens('M -18 -10 L 18 -10 C 18 18 -18 18 -18 -10 Z', 1.6) + line('M -19 -10 L 19 -10', c, 4.6),
      () => lens('M -18 -10 C -10 -16 12 -16 19 -10 C 20 8 10 16 0 16 C -12 16 -20 6 -18 -10 Z', 3.4),
      () => lens('M -19 0 C -19 -12 19 -12 19 0 C 19 11 -19 11 -19 0 Z', 2.4),
      () => lens('M -20 -13 Q 0 -17 21 -13 Q 20 13 6 15 Q -16 17 -19 4 Z', 5.4),
      () => lens('M -20 -12 Q 0 -16 22 -12 Q 20 14 3 15 Q -17 16 -20 -12 Z', 3, '#2b2a33', 0.92),
    ][p.glasses]();
    const scale = 1 + p.glassesSize * 0.07;
    return `<g transform="translate(120 ${120 + p.glassesY * 3}) scale(${n(scale)}) translate(-120 0)">`
      + lensPair(rim + shine + line('M 18 -6 Q 30 -8 37 -10', c, 3))
      + line('M 110 -5 Q 120 -11 130 -5', c, 3) + '</g>';
  }

  /* ----- ほほ ----- */
  function cheeks(p) {
    const skin = SKINS[p.skin];
    const pink = mix(skin, '#ff4f6a', 0.42);
    const both = (body) => `<g transform="translate(160 143)">${body}</g><g transform="translate(80 143) scale(-1 1)">${body}</g>`;
    switch (p.cheek) {
      case 1: return both(ellipse(0, 0, 13, 8, pink, ' opacity=".35"') + ellipse(0, 0, 8, 5, pink, ' opacity=".4"'));
      case 2: return both(circle(0, 0, 9, pink, ' opacity=".85"'));
      case 3: return both(ellipse(0, 0, 13, 8, pink, ' opacity=".35"') + line('M -7 4 L -3 -4 M 0 4 L 4 -4 M 7 4 L 11 -4', mix(skin, '#c02a45', 0.6), 2));
      case 4: return both([[-9, -3], [-2, 2], [5, -4], [8, 3], [0, -6]].map(([x, y]) => circle(x - 4, y, 1.7, mix(skin, '#8a4a22', 0.55))).join(''));
      case 5: return both(line('M 0 0 C 3 -1 3 4 -1 4 C -6 4 -6 -5 1 -6 C 9 -7 11 6 0 8', mix(skin, '#ff3355', 0.55), 2.2));
      default: return '';
    }
  }

  function mole(p) {
    if (p.mole === 0) return '';
    const x = 120 + p.moleX * 5;
    const y = 140 + p.moleY * 5;
    const r = (p.mole === 2 ? 5.6 : 3.6) * (1 + p.moleSize * 0.14);
    const c = '#4f2f27';
    return p.mole === 3 ? circle(x - r * 1.6, y, r * 0.85, c) + circle(x + r * 1.6, y + r, r * 0.85, c) : circle(x, y, r, c);
  }

  /** 左右対称の部品（眉・目）。kind = 'brow' | 'eye' */
  function pair(p, kind, draw, baseY, baseGap) {
    const gap = baseGap + p[kind + 'Gap'] * 2.5;
    const y = baseY + p[kind + 'Y'] * 3;
    const s = 1 + p[kind + 'Size'] * 0.09;
    const sy = s * (1 + p[kind + 'Stretch'] * 0.14);
    const tf = `rotate(${p[kind + 'Rot'] * 7}) scale(${n(s)} ${n(sy)})`;
    return `<g transform="translate(${n(120 + gap)} ${y}) ${tf}">${draw(1)}</g>`
      + `<g transform="translate(${n(120 - gap)} ${y}) scale(-1 1) ${tf}">${draw(-1)}</g>`;
  }

  /** 鼻の線と塗りの色。濃い肌は暗い色を混ぜないと見えない */
  const noseColors = (i) => (i < 5 ? [mix(SKINS[i], '#8a3018', 0.68), mix(SKINS[i], '#c4634a', 0.22)] : [mix(SKINS[i], '#140502', 0.75), mix(SKINS[i], '#2a0e06', 0.22)]);
  const skinEdge = (skin) => mix(skin, '#6e3020', 0.55);

  function ears(skin) {
    const one = path('M 0 -12 C 14 -15 15 8 6 12 C 2 14 -2 11 -4 8 Z', skin, skinEdge(skin), 2.2);
    return `<g transform="translate(178 126)">${one}</g><g transform="translate(62 126) scale(-1 1)">${one}</g>`;
  }

  /** 服の形。body = 服の外形のパス、x=120 と y（えりの下）を基準に飾りを描く。low = すその y */
  function shirt(p, body, y, low) {
    const c = CLOTHES[p.clothes];
    const edge = mix(c, '#1c1018', 0.4);
    const light = mix(c, '#ffffff', 0.55);
    const accent = p.clothes === 6 ? '#3f4450' : '#ffffff';
    const id = `fw${++seq}`;
    let out = path(body, c, edge, 2.6);
    const collar = line(`M 106 ${y - 2} Q 120 ${y + 12} 134 ${y - 2}`, light, 5);
    switch (p.wear) {
      case 1: // パーカー
        out += path(`M 98 ${y - 4} Q 100 ${y + 18} 120 ${y + 20} Q 140 ${y + 18} 142 ${y - 4} Q 132 ${y + 6} 120 ${y + 7} Q 108 ${y + 6} 98 ${y - 4} Z`, mix(c, '#1c1018', 0.16), edge, 2.4)
          + line(`M 113 ${y + 16} L 112 ${y + 36} M 127 ${y + 16} L 128 ${y + 36}`, accent, 3.4)
          + line(`M 100 ${low - 6} L 108 ${low - 20} L 132 ${low - 20} L 140 ${low - 6}`, edge, 2.4);
        break;
      case 2: // シャツ
        out += path(`M 106 ${y - 4} L 120 ${y + 6} L 108 ${y + 16} L 100 ${y} Z M 134 ${y - 4} L 120 ${y + 6} L 132 ${y + 16} L 140 ${y} Z`, p.clothes === 6 ? '#dfe4ee' : '#fff', edge, 2)
          + line(`M 120 ${y + 8} L 120 ${low}`, edge, 2)
          + [18, 29, 40].filter((d) => y + d < low).map((d) => circle(125, y + d, 2.4, edge)).join('');
        break;
      case 3: // バンドT（架空のマーク）
        out += collar + circle(120, y + 27, 15, '#2b2a33')
          + path(`M 124 ${y + 15} L 111 ${y + 29} L 119 ${y + 29} L 115 ${y + 40} L 130 ${y + 24} L 121 ${y + 24} Z`, '#ffd447');
        break;
      case 4: // ボーダー
        out += `<clipPath id="${id}"><path d="${body}"/></clipPath><g clip-path="url(#${id})">${[14, 28, 42, 56].map((d) => line(`M 30 ${y + d} L 210 ${y + d}`, accent, 6)).join('')}</g>`
          + line(body, edge, 2.6) + collar;
        break;
      case 5: // オーバーオール
        out += line(`M 104 ${y - 4} L 108 ${y + 18} M 136 ${y - 4} L 132 ${y + 18}`, '#3f5f8f', 7)
          + path(`M 103 ${y + 16} L 137 ${y + 16} L 141 ${low + 4} L 99 ${low + 4} Z`, '#4f76ac', '#2f466a', 2.4)
          + circle(109, y + 20, 3, '#ffd447') + circle(131, y + 20, 3, '#ffd447');
        break;
      default:
        out += collar;
    }
    return out;
  }

  /** 肩と服（胸から上の絵） */
  function bust(p) {
    const skin = SKINS[p.skin];
    return path('M 109 170 L 109 204 Q 120 214 131 204 L 131 170 Z', mix(skin, '#9a4a30', 0.14), skinEdge(skin), 2.2)
      + shirt(p, 'M 62 244 C 64 214 80 200 108 196 Q 120 208 132 196 C 160 200 176 214 178 244 Z', 199, 244);
  }

  let seq = 0;

  /**
   * 顔の SVG。layer: 'bust' = 胸から上（背景つき）／ 'head' = 体に載せる頭 ／ 'back' = 体の後ろに描く髪
   * opts.size で width / height を付ける（画像にするとき）
   */
  function render(data, opts = {}) {
    const p = normalize(data);
    const layer = opts.layer || 'bust';
    const clip = `fc${++seq}`;
    const skin = SKINS[p.skin];
    const head = headPath(p.shape);
    const defs = `<defs><clipPath id="${clip}"><path d="${head}"/></clipPath></defs>`;
    const hair = hairLayers(p);
    const scaled = (inner) => `<g transform="${HEAD_TF}">${inner}</g>`;
    let body = '';
    if (layer === 'back') {
      body = scaled(hair.back);
    } else {
      const [noseColor, noseFill] = noseColors(p.skin);
      const browColor = mix(HAIRS[p.browColor], '#1c1210', 0.25);
      const face = ears(skin)
        + path(head, skin, skinEdge(skin), 2.4)
        + cheeks(p)
        + beard(p, clip)
        + `<g transform="translate(120 ${142 + p.noseY * 3}) scale(${n(1.05 + p.noseSize * 0.11)})">${NOSE_DRAW[p.nose](noseColor, noseFill)}</g>`
        + (p.beard === 5 ? ellipse(120, 164 + p.mouthY * 3, 24 * (1 + p.mouthSize * 0.09), 14, skin) : '')
        + `<g transform="translate(120 ${164 + p.mouthY * 3}) scale(${n(1 + p.mouthSize * 0.09)} ${n((1 + p.mouthSize * 0.09) * (1 + p.mouthStretch * 0.16))})">${MOUTH_DRAW[p.mouth](MOUTHS[p.mouthColor])}</g>`
        + (p.beard === 2 || p.beard === 3 ? beard(p, clip) : '')
        + pair(p, 'eye', (s) => EYE_DRAW[p.eye](EYES[p.eyeColor], s), 122, 28)
        + mole(p)
        + hair.front
        + pair(p, 'brow', () => BROW_DRAW[p.brow](browColor), 99, 29)
        + glasses(p);
      body = layer === 'head' ? scaled(face)
        : `<rect width="240" height="240" fill="#f8ecd9"/>${circle(120, 118, 106, '#fdf6e8')}${scaled(hair.back)}${bust(p)}${scaled(face)}`;
    }
    const size = opts.size ? ` width="${opts.size}" height="${opts.size}"` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"${size}>${defs}${body}</svg>`;
  }

  /* ----- 全身（頭の大きい2〜3頭身）。頭と同じ座標で、足の裏が y=BODY.foot ----- */
  const BODY = {
    foot: 282,
    view: [0, 0, 240, 290],
    shoulder: [89, 196], // 右腕は x を 240 - x にする
    hip: [105, 236],
    limbBox: [-22, -12, 44, 72],
  };

  const svg = (box, size, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" width="${box[2] * size}" height="${box[3] * size}">${body}</svg>`;

  /** 胴・腕・脚の SVG。腕と脚は付け根が原点。scale は画像の大きさ（座標1あたりの px） */
  function body(data, scale = 1) {
    const p = normalize(data);
    const skin = SKINS[p.skin];
    const c = CLOTHES[p.clothes];
    const edge = mix(c, '#1c1018', 0.4);
    const pants = p.clothes === 5 ? '#7b8499' : p.wear === 5 ? '#4f76ac' : '#4d5670';
    return {
      torso: svg(BODY.view, scale,
        path('M 111 176 L 129 176 L 129 196 L 111 196 Z', mix(skin, '#9a4a30', 0.14), skinEdge(skin), 2.2)
        + shirt(p, 'M 104 188 Q 120 196 136 188 C 148 194 151 214 152 242 Q 120 252 88 242 C 89 214 92 194 104 188 Z', 191, 244)),
      arm: svg(BODY.limbBox, scale,
        circle(0, 37, 8, skin, ` stroke="${skinEdge(skin)}" stroke-width="2.2"`)
        + path('M -8.5 0 C -8.5 -10 8.5 -10 8.5 0 L 8 32 Q 0 37 -8 32 Z', c, edge, 2.4)),
      leg: svg(BODY.limbBox, scale,
        path('M -10 0 L 10 0 L 9 38 L -9 38 Z', pants, mix(pants, '#000000', 0.4), 2.4)
        + path('M -11 36 Q 0 31 11 36 L 12 43 Q 12 47 7 47 L -7 47 Q -12 47 -12 43 Z', '#6b4436', '#3f2620', 2.2)),
    };
  }

  /* ----- 好きなもの。80×80（中心が原点）。番号は 0 が「なし」 ----- */
  const O = '#5a3a30'; // 物の輪郭
  const shapeOf = (d, fill, w = 3) => path(d, fill, O, w);
  const disc = (x, y, r, fill, w = 3) => circle(x, y, r, fill, ` stroke="${O}" stroke-width="${w}"`);
  const ITEM_DRAW = [
    () => '',
    () => shapeOf('M -26 6 Q -38 -4 -31 -16 Q -26 -10 -21 0 Z', '#d99a5b') // 犬
      + shapeOf('M -20 12 L -21 30 L -13 30 L -11 16 M 4 16 L 5 30 L 13 30 L 12 12', '#d99a5b')
      + shapeOf('M -24 4 C -24 -8 14 -8 16 6 C 16 22 -24 22 -24 4 Z', '#e8ae6c')
      + disc(16, -8, 17, '#e8ae6c') + shapeOf('M 6 -22 Q -6 -20 0 -2 Q 8 -4 11 -18 Z', '#a9663a')
      + ellipse(24, -2, 10, 8, '#fbe6c6') + circle(31, -4, 3.6, O) + circle(20, -12, 2.8, O)
      + line('M 4 6 Q 14 12 26 7', '#d9433f', 5),
    () => shapeOf('M 14 28 Q 34 30 30 8 Q 26 10 24 20 Q 20 22 12 20 Z', '#9aa0aa') // 猫
      + shapeOf('M -18 30 C -20 -2 18 -2 16 30 Z', '#b6bcc6')
      + shapeOf('M -20 -14 L -18 -34 L -6 -25 L 6 -25 L 18 -34 L 20 -14 C 22 8 -22 8 -20 -14 Z', '#b6bcc6')
      + circle(-8, -12, 2.8, O) + circle(8, -12, 2.8, O) + line('M -6 -4 Q -3 0 0 -4 Q 3 0 6 -4', O, 2.6)
      + line('M -8 24 L -8 30 M 6 24 L 6 30', O, 2.6),
    () => ellipse(0, 24, 32, 7, '#cfe0f0', ` stroke="${O}" stroke-width="2.5"`) // ケーキ
      + shapeOf('M -24 -4 L 24 -12 L 24 20 L -24 22 Z', '#ffe3a8') + line('M -24 9 L 24 5', '#f4788a', 5)
      + shapeOf('M -24 -4 Q -10 -20 24 -12 Q 20 -4 14 -7 Q 10 0 4 -5 Q -2 2 -8 -3 Q -16 3 -24 -4 Z', '#fffaf4')
      + shapeOf('M 0 -30 C 10 -34 16 -24 6 -14 C -6 -18 -10 -28 0 -30 Z', '#e8434c') + shapeOf('M -2 -30 L 4 -36 L 8 -28 Z', '#5aaa55', 2),
    () => shapeOf('M -6 -18 Q -26 -36 -24 -16 Q -18 -10 -4 -14 Z M 6 -18 Q 26 -36 24 -16 Q 18 -10 4 -14 Z', '#3f8a54') // 風呂敷
      + shapeOf('M -30 12 C -34 -12 -12 -18 0 -18 C 12 -18 34 -12 30 12 C 26 34 -26 34 -30 12 Z', '#4a9d61')
      + disc(0, -18, 7, '#3f8a54')
      + [[-16, -2], [8, -4], [-4, 14], [18, 14], [-20, 18]].map(([x, y]) => line(`M ${x} ${y} q 8 -6 9 2 q -1 6 -7 2`, '#e9f4df', 2.6)).join(''),
    () => shapeOf('M 6 -30 C -22 -26 -30 8 -8 22 C 6 30 22 26 28 14 C 2 18 -12 -8 6 -30 Z', '#ffd65c') // 寝る
      + line('M 8 -24 L 20 -24 L 8 -12 L 20 -12 M 24 -6 L 32 -6 L 24 2 L 32 2', '#5b76c8', 4),
    () => line('M -8 -20 q -6 -7 0 -12 M 6 -20 q -6 -7 0 -12', '#b9a69c', 3.4) // コーヒー
      + line('M 16 -4 q 18 0 12 14 q -4 8 -14 6', O, 5)
      + shapeOf('M -24 -14 L 18 -14 L 15 24 Q -3 34 -21 24 Z', '#f6f1ea')
      + ellipse(-3, -14, 21, 5, '#6e4128', ` stroke="${O}" stroke-width="2.5"`) + line('M -21 4 Q -3 10 15 4', '#d9594c', 7),
    () => line('M 2 -12 L 30 -34 M 10 -10 L 36 -26', '#b5793f', 4) // ラーメン
      + shapeOf('M -32 -6 C -30 40 30 40 32 -6 Z', '#d9433f') + ellipse(0, -6, 32, 11, '#f6c65a', ` stroke="${O}" stroke-width="3"`)
      + line('M -20 -6 q 5 -5 10 0 t 10 0', '#fff3c4', 3) + disc(12, -7, 7, '#fff', 2) + line('M 9 -7 q 3 -4 6 0 q -2 3 -4 1', '#e8637a', 2)
      + line('M -24 12 Q 0 20 24 12', '#fff', 3),
    () => shapeOf('M -15 2 L 15 2 L 0 36 Z', '#d99a4e') + line('M -9 8 L 6 22 M 9 8 L -6 22', '#a96f30', 2) // アイス
      + disc(0, -2, 17, '#f59ab5') + disc(0, -21, 14, '#fff0c9') + circle(-5, -26, 3, '#fff'),
    () => shapeOf('M 0 -18 Q -16 -28 -34 -20 L -34 22 Q -16 14 0 24 Q 16 14 34 22 L 34 -20 Q 16 -28 0 -18 Z', '#4576bd') // 読書
      + shapeOf('M 0 -16 Q -14 -24 -29 -18 L -29 15 Q -14 10 0 18 Q 14 10 29 15 L 29 -18 Q 14 -24 0 -16 Z', '#fffdf7', 2)
      + line('M 0 -15 L 0 18 M -23 -9 L -7 -7 M -23 0 L -7 2 M 7 -7 L 23 -9 M 7 2 L 23 0', '#b9a69c', 2.4),
    () => shapeOf('M -18 -28 Q -18 -34 -12 -34 L 12 -34 Q 18 -34 18 -28 L 18 28 Q 18 34 12 34 L -12 34 Q -18 34 -18 28 Z', '#3f4450') // スマホ
      + path('M -13 -26 L 13 -26 L 13 22 L -13 22 Z', '#8fd0f5') + circle(0, 28, 3, '#cfd6e2') + path('M -13 10 L -3 -2 L 4 8 L 8 4 L 13 10 L 13 22 L -13 22 Z', '#5aaa55'),
    () => shapeOf('M -14 -16 L -8 -26 L 8 -26 L 14 -16 Z', '#8a8f9c') + shapeOf('M -34 -16 L 34 -16 L 34 22 L -34 22 Z', '#5b606e') // カメラ
      + disc(0, 3, 15, '#dfe4ee') + disc(0, 3, 8, '#2f4f7a', 2) + circle(-3, 0, 2.6, '#fff') + path('M 19 -11 L 29 -11 L 29 -4 L 19 -4 Z', '#ffd447'),
    () => shapeOf('M -22 -16 Q 0 -22 22 -16 C 40 -10 40 28 26 24 C 18 22 16 10 8 10 L -8 10 C -16 10 -18 22 -26 24 C -40 28 -40 -10 -22 -16 Z', '#8566bd') // ゲーム
      + line('M -22 -4 L -10 -4 M -16 -10 L -16 2', '#fff', 4.6) + circle(14, -7, 4, '#ffd447') + circle(24, 0, 4, '#f4788a'),
    () => disc(0, 0, 28, '#fff') + shapeOf('M 0 -11 L 11 -3 L 7 10 L -7 10 L -11 -3 Z', '#33313a', 2) // サッカー
      + line('M 0 -11 L 0 -27 M 11 -3 L 26 -9 M 7 10 L 17 23 M -7 10 L -17 23 M -11 -3 L -26 -9', '#33313a', 3),
    () => [-22, 22].map((x) => disc(x, 14, 17, 'none', 5) + circle(x, 14, 3, O)).join('') // 自転車
      + line('M -22 14 L -6 -10 L 14 -10 L 2 14 L -22 14 M 2 14 L -9 -15 M 22 14 L 12 -18 L 22 -22', '#d9433f', 5) + line('M -15 -16 L -2 -16', O, 6),
    () => line('M -2 4 L -10 34 M 2 4 L 2 34 M 4 4 L 14 32', '#4f9a50', 4) // 花
      + [[-17, -8, '#f4788a'], [16, -10, '#ffd447'], [0, -22, '#8f7bd8']].map(([x, y, col]) => [0, 72, 144, 216, 288]
        .map((a) => disc(n(x + Math.cos(a * Math.PI / 180) * 8), n(y + Math.sin(a * Math.PI / 180) * 8), 6.5, col, 2)).join('') + circle(x, y, 5, '#fff3c4')).join('')
      + shapeOf('M -12 14 L 14 14 L 8 28 L -6 28 Z', '#fbe0e6', 2.5),
    () => shapeOf('M 2 -6 L 24 -32 L 31 -26 L 10 2 Z', '#8a5a36', 2.6) // ギター
      + shapeOf('M -4 -8 C 8 -12 16 0 9 8 C 16 16 8 34 -10 34 C -28 34 -34 18 -26 8 C -34 -2 -20 -14 -4 -8 Z', '#e8873a')
      + disc(-10, 12, 8, '#3f2620', 2) + line('M -18 24 L -2 8 L 26 -28', '#fff3e0', 2),
  ];
  const itemBody = (id) => ITEM_DRAW[id]();
  /** 好きなもの1つの絵（部屋で持つ・作る画面の見本） */
  function item(id, size = 80) {
    const i = Number.isInteger(id) && id > 0 && id < ITEM_DRAW.length ? id : 0;
    return svg([-40, -40, 80, 80], size / 80, itemBody(i));
  }

  /* ----- 選ぶときの小さな絵 ----- */
  const CROPS = {
    shape: '40 40 160 165', skin: '40 40 160 165', hair: '8 0 224 232', brow: '66 76 108 48', eye: '68 98 104 48',
    nose: '96 118 48 44', mouth: '88 142 64 44', beard: '56 104 128 108', glasses: '64 94 112 52', mole: '60 90 120 110',
    cheek: '56 104 128 76', clothes: '50 160 140 84', wear: '50 160 140 84',
  };

  /** 部品 key を value にしたときの小さな絵。色は今の顔に合わせ、位置と大きさは初期値で描く */
  function thumb(key, value, current) {
    if (key.startsWith('like')) return item(value);
    const c = normalize(current);
    const p = normalize({});
    for (const k of ['skin', 'hairColor', 'browColor', 'eyeColor', 'mouthColor', 'beardColor', 'glassesColor', 'clothes', 'wear']) p[k] = c[k];
    Object.assign(p, { hair: 0, brow: 0, cheek: 0 });
    if (key === 'hair') Object.assign(p, { shape: c.shape });
    if (key === 'nose') Object.assign(p, { mouth: c.mouth });
    p[key] = value;
    const skin = SKINS[p.skin];
    const bg = `<rect x="-20" y="-20" width="280" height="280" fill="${skin}"/>`;
    let inner;
    if (key === 'brow') inner = bg + pair(p, 'brow', () => BROW_DRAW[p.brow](mix(HAIRS[p.browColor], '#1c1210', 0.25)), 100, 28);
    else if (key === 'eye') inner = bg + pair(p, 'eye', (s) => EYE_DRAW[p.eye](EYES[p.eyeColor], s), 122, 27);
    else if (key === 'nose') inner = bg + `<g transform="translate(120 140) scale(1.2)">${NOSE_DRAW[p.nose](...noseColors(p.skin))}</g>`;
    else if (key === 'mouth') inner = bg + `<g transform="translate(120 163)">${MOUTH_DRAW[p.mouth](MOUTHS[p.mouthColor])}</g>`;
    else {
      if (key === 'beard' || key === 'mole' || key === 'glasses' || key === 'cheek') Object.assign(p, { eye: 0, nose: 2, mouth: 1 });
      if (key === 'clothes' || key === 'wear') Object.assign(p, { hair: c.hair });
      const full = render(p);
      if (key === 'clothes' || key === 'wear') return full.replace('viewBox="0 0 240 240"', `viewBox="${CROPS[key]}"`);
      const head = render(p, { layer: 'head' });
      inner = (key === 'hair' ? `<g transform="${HEAD_TF}">${hairLayers(p).back}</g>` : '') + head.slice(head.indexOf('>') + 1, -6);
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${CROPS[key]}">${inner}</svg>`;
  }

  /** ランダムな顔。rand は 0 以上 1 未満を返す関数。似顔絵らしくまとまるように、変わった部品は時々だけ */
  function random(rand = Math.random) {
    const int = (min, max) => min + Math.floor(rand() * (max - min + 1));
    const pick = (list) => list[int(0, list.length - 1)];
    const often = (chance, common, key) => (rand() < chance ? pick(common) : int(FIELDS[key][0], FIELDS[key][1]));
    const p = {};
    for (const key in FIELDS) {
      const [min, max, def] = FIELDS[key];
      if (/(Y|Gap|Size|Rot|Stretch|X)$/.test(key)) p[key] = rand() < 0.75 ? def : Math.max(min, Math.min(max, def + int(-1, 1)));
      else p[key] = int(min, max);
    }
    p.skin = often(0.85, [0, 1, 1, 2, 3], 'skin');
    p.hair = often(0.9, [2, 3, 4, 5, 6, 7, 8, 9, 11, 13, 14, 15, 17, 18, 19, 20, 22, 23, 25, 26, 26, 27, 27, 28, 29, 29], 'hair');
    p.hairColor = often(0.85, [0, 0, 1, 1, 2, 3], 'hairColor');
    p.browColor = p.hairColor;
    p.beardColor = p.hairColor;
    p.brow = often(0.85, [1, 1, 2, 3, 5, 9, 11], 'brow');
    p.eye = often(0.85, [0, 1, 2, 2, 3, 4, 5, 6, 8, 12, 14, 17, 22, 23], 'eye');
    p.eyeColor = often(0.75, [0, 1], 'eyeColor');
    p.nose = often(0.85, [1, 2, 3, 4, 4, 6], 'nose');
    p.mouth = often(0.85, [0, 0, 1, 2, 3, 7, 14, 16, 19], 'mouth');
    p.mouthColor = often(0.8, [0, 0, 2], 'mouthColor');
    p.cheek = often(0.85, [0, 1, 1, 1, 2, 3], 'cheek');
    if (rand() < 0.8) p.glasses = 0;
    if (rand() < 0.9) p.beard = 0;
    if (rand() < 0.85) p.mole = 0;
    // 好きなもの: 1〜2こ。重ならないようにする
    p.like1 = int(1, FIELDS.like1[1]);
    p.like2 = rand() < 0.5 ? 0 : (p.like1 % FIELDS.like2[1]) + 1;
    p.like3 = 0;
    return p;
  }

  const FaceParts = { FIELDS, COLORS, BODY, counts: {
    shape: HEADS.length, skin: SKINS.length, hair: HAIRSTYLES.length, brow: BROW_DRAW.length, eye: EYE_DRAW.length, nose: NOSE_DRAW.length, mouth: MOUTH_DRAW.length, like1: ITEM_DRAW.length,
  }, mix, normalize, render, thumb, random, body, item };

  if (typeof module !== 'undefined' && module.exports) module.exports = FaceParts;
  else root.FaceParts = FaceParts;
})(this);
