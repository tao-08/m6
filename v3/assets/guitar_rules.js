/* 楽器の3D: 形の番号と、全体で使う寸法。組み立ては guitar_build.js */

export const THICKNESS = 0.052; // 胴の厚み（面取りを含む）
export const MM = 1 / 920; // 実物の 1mm
/**
 * 台ごと傾くトレモロの、弦を支える所（1弦の駒）からの前後（mm）。front = 台のネック側の縁、pivot = 台を留めるネジか柱の列。ここを支点に傾く
 * rear = 引き上げられるように浮かせておく、台の後ろの高さ（ネジの所は胴に着いたまま、斜めになる）、float = 台を胴と平行に浮かせる高さ
 *  trem   台は縁からネジまで約4mm、前後40mm（Allparts と Gotoh の写真・寸法）。ナットからネジまで 25.25 ± 1/16 インチ（StewMac）なので、音程を合わせた駒までは 8〜11mm。後ろは Fender の調整の目安 1/8 インチ
 *  post2  2本の柱の形（ジャクソン）。柱は縁の近く。後ろの高さは trem と同じと置いた
 *  prs    台の絵の、ネジの列。平行に 1/16 インチ浮かせる（PRS の調整の手引き）
 *  floyd  公式の図面。台の縁の切り欠きが柱に掛かる
 */
export const TREMOLO = { trem: { front: 13.7, pivot: 9.6, rear: 3.2 }, post2: { front: 13.7, pivot: 8.6, rear: 3.2 }, prs: { front: 14.3, pivot: 10.4, float: 1.6 }, floyd: { front: 11.3, pivot: 7.9 } };
/** ブリッジの種類（bridgeKind）から、TREMOLO の寸法。台ごと傾かない形は undefined */
/** ジャズマスターとジャガーのブリッジ。胴の筒の底に足の先が載るだけで、弦と一緒に前後へ揺れる（フェンダーの特許 US2972923）。胴の表から足の先までの深さ（mm）は推測 */
export const SWAY_DEEP = 25;
export const tremoloOf = (kind, p) => TREMOLO[kind === 'trem' && p.gtShape === 13 ? 'post2' : kind];
/** 透明のスピードノブの外形（mm）。base・top = 底と上の半径、tall = 高さ、soft = 上の縁の丸み。中の構造は instrument_knob.js */
export const LENS = { base: 12.9, top: 12.1, tall: 12.3, soft: 0.3 };
/**
 * 透明な樹脂のノブの外側 [半径, 高さ]（mm）。底の縁から上の面の中心まで。hat は金属の板がはまるくぼみの縁まで。
 * 半径の比率は写真（トップハット3枚、ベル3枚）から、高さは不透明の同じ形にそろえた
 */
export const SHELLS = {
  hat: [[14, 0], [13.95, 0.7], [13.6, 1.1], [10.5, 3.75], [9.95, 4.4], [9.75, 5.4], [9.9, 14.9], [9.8, 15.6], [9.5, 15.95], [9.25, 16], [9, 15.8], [8.95, 15.3]],
  bell: [[12.9, 0], [12.88, 0.6], [12.6, 0.95], [9.95, 4.15], [9.1, 5.5], [8.6, 7.2], [8.4, 9], [8.35, 11.9], [8.2, 12.2], [7.95, 12.3], [0, 12.35]],
};
/** 縁を縦にえぐったスピードノブのえぐり [本数, 下の端, 幅の半分, 深さ]（mm） */
export const NOTCH = [12, 6.3, 1.5, 1.35];
/** 角ばった透明のノブの外形（mm）。12面で、半径は角まで。base・waist・top = 底・折れ目・上の半径、bend = 折れ目の高さ。3枚の写真の角の位置から、底の半径を 12.9mm と置いて求めた */
export const CUT = { base: 12.9, waist: 11.5, top: 10.8, bend: 5.7, tall: 12.95, soft: 0.35 };
export const LENS_BOX = 26; // ノブの中での位置を 0〜1 にする幅（mm）
/*
 * 弦の色と質感。巻き目は instrument_real.js の string（ベース）と string:fine（ギター）が描く。プレーン弦は巻き目がないので、金具と同じ質感にする
 * エレキは6〜4弦、アコースティックは6〜3弦が巻き弦（EXL110 の表記と、D-28 の写真）
 */
const CREAM = { hex: '#f4efe2', finish: 'metal' }; // デフォルメ
const NICKEL_WOUND = { hex: '#d4d5d7', finish: 'string' };
const NICKEL_FINE = { hex: '#d4d5d7', finish: 'string:fine' };
const BRONZE_FINE = { hex: '#efcdab', finish: 'string:fine' };
const PLAIN_STRING = { hex: '#c3c8d2', finish: 'metal' };
/** 低い弦から i 番目の弦の色と質感 */
export function stringSkin(p, bass, i) {
  if (!p.real) return CREAM;
  if (bass) return NICKEL_WOUND;
  if (p.gtShape === window.FaceParts.ACOUSTIC) return i < 4 ? BRONZE_FINE : PLAIN_STRING;
  return i < 3 ? NICKEL_FINE : PLAIN_STRING;
}
/*
 * ----- 胴の削りとネックの裏（リアルモードだけ） -----
 * 削りは、胴の面から盛った高さの変化として描く（腹の削り = 裏、肘の削り = 表）。ボルトオンの形にはネックプレートを付ける
 * 低音弦側 = 長いほうの角の側。肘は表の低音弦側の縁、腹は裏の同じ側（裏から見ると反対の側）
 */
export const CONTOURED = { gt: [0, 3, 15], ba: [0, 1, 2] }; // 削りのある形
export const ROUND_FRONT = { gt: [0, 3, 15], ba: [0, 1, 2] }; // 表の縁も裏と同じくらい丸い形（ストラト、ジャズマスター、プレベ、ジャズベ、スティングレイ）
export const BOLT_ON = { gt: [0, 1, 3, 13, 14, 15, 20], ba: [0, 1, 2, 7] }; // ネックプレートのある形（ネックスルーとセットネックは除く）
/** ピックアップもピックガードにネジで付く形。つまみやジャックが付くかは、板の輪郭の中にあるかで決まる（guitar_build.js の carry） */
export const PICKUPS_ON_GUARD = { gt: [0, 7, 14], ba: [] };
export const SPRINGS = { gt: [0, 15], ba: [] }; // 裏のバネの穴（ストラト、パシフィカ）
export const LES_PAUL = 2;
export const ES_335 = 5;
export const SPECIALS = [21, 22]; // gtShape。レスポール・スペシャル（片側と、ダブルカッタウェイ）。平らな胴
export const SG_NECK_END = 0.135; // SG の指板の端の高さ（ピックガードの上端）
export const THICK_BOTTOM = [LES_PAUL, 5]; // gtShape。胴の下半分が厚い形（レスポール、ES-335）
export const GRETSCHES = [12, 23, 24]; // gtShape。グレッチ（ナッシュビル、ホワイトファルコン、テネシーローズ）
export const ARCHTOP = { [LES_PAUL]: 11, 5: 13, 9: 11, 12: 11, 23: 12, 24: 10 }; // 中心線の頂点が縁より高い分（mm）。gtShape
export const ARCH_EDGE = 0.055; // 縁でドームを平らな面へなじませる幅
export const ARCH_CARVE = 0.065; // PRS の削り出しが、縁から立ち上がりきる幅
export const ARCH_RAMP = { 12: 0.07, 23: 0.07, 24: 0.07 }; // 縁からこの幅をほぼ直線で立ち上げ、内側を緩い天面にする形。gtShape
export const FLOAT_GUARD = [LES_PAUL, 5, ...GRETSCHES]; // gtShape。ピックガードを胴から浮かせて、金具で支える形
export const FLOAT_GAP = { [LES_PAUL]: 0.002, 5: 0.002, 12: 0.002, 23: 0.002, 24: 0.002 }; // 胴の中央でのすき間。縁へ向かって広がる。並びは gtShape。レスポール・ES-335・グレッチは、低くした指板とピックアップの枠より上に出ない高さ（目測）
export const FLOAT_GAP_BASE = 0.0055; // ほかの形（約5mm）
export const GUARD_OVER_RING = 0.0008; // グレッチの板を、枠の耳のネジの頂点から浮かせる量（板の下の面は 0.0005 低い）
export const PACIFICA = 15; // gtShape
export const RICKS = [16, 17, 18, 19]; // gtShape。リッケンバッカー
export const BLOCK_HEEL = [9, ...RICKS]; // gtShape。ネックの裏から段になって出る、塊のヒール
export const RICK_BASSES = [12, 13]; // baShape。4003 と 4001
export const PRS = 9; // gtShape。胴の裏の色（gtBack）を表と別に選べる
export const NECK_ANGLES = { 2: 5, 5: 4.7, 6: 4.25, 7: 4, 8: 3.5, 9: 3, 11: 2.5, 12: 3.5, 21: 1.5, 22: 3, 23: 3.5, 24: 3.5 }; // ネックが胴に対して後ろへ倒れる角度（度）。並びは gtShape。レスポール・SG・フライングV・エクスプローラーは Gibson の製品ページの Joint Angle（archive.gibson.jp の 2017 年）、レブスターは公式の図の側面を測った値（2.52 度）、レスポール スペシャルは、シングルカッタウェイが横からの写真の実測（1.4 度前後）、ダブルカッタウェイが図面の 3 度。ES-335 は横からの公式写真3本の実測（4.6〜4.9 度）、PRS は Custom 24 の図面の実測（2.98 度。guitarmaking.co.uk）、グレッチはナッシュビルの実物を横から撮った写真4枚の実測（3.45 度。カメラの向きも一緒に求めた）
// ヘッドがネックから後ろへ倒れる角度（度）。並びは gtShape / baShape の番号。0 にするとその形は真っすぐになる
export const HEAD_ANGLES = {
  //   0  1   2  3  4   5   6   7   8   9  10  11  12  13 14 15 16 17 18 19 20  21  22  23  24
  gt: [0, 0, 17, 0, 0, 17, 17, 17, 0, 10, 15, 12, 14, 0, 0, 0, 6, 6, 6, 6, 0, 17, 17, 14, 14],
  ba: [0, 0, 8, 8, 8, 8, 10, 0, 0, 0, 0, 0, 6, 6],
};
export const LP_HEEL = 0.06; // ヒールが胴から立ち上がる長さ
export const GOLD_TOP = 20; // gtColor の番号
export const METALLIC_DEEP = 1, METALLIC_LIGHT = 2; // gtMetallic・baMetallic の値。濃（照りと粒が強い）、薄（細かい粒で縁がにじんで光る）
export const LIGHT_PAINT = 3; // 「薄」の材質の種類（instrument_real.js の METALS_IN）。1 は濃、2 はゴールドトップ
/** 胴のメタリック塗装の材質の種類。0 = なし */
export function metalPaintOf(p, pre) {
  if (p[`${pre}Color`] === GOLD_TOP) return 2;
  const picked = p[`${pre}Metallic`] || 0;
  return picked === METALLIC_LIGHT ? LIGHT_PAINT : picked;
}
export const GLITTER = 5; // gtAge・baAge の「ラメ」
export const MAHOGANY = '#85381a';
// 指板の横のフチの色（リアル）。番号は gtShape。レスポール（Special と Double Cut も）・ES-335・SG・レブスターはクリーム、グレッチは型ごとの白、ほかは白。フライングVとエクスプローラーの実物にはフチが無い
export const BOARD_BINDS = { 2: '#f1e3bd', 5: '#f1e3bd', 6: '#f1e3bd', 11: '#f1e3bd', 12: '#ffffff', 13: '#ffffff', 17: '#ffffff', 18: '#ffffff', 19: '#ffffff', 21: '#f1e3bd', 22: '#f1e3bd', 23: '#f4ecd6', 24: '#efe3bf' };
export const BOARD_BIND = 0.0018; // その幅（約2mm）
/* 材質が描くネックと指板の木目の番号。実物の写真に合わせて樹種ごとに描き分ける */
export const NECK_KIND = 24; // メイプル。胴の木目（gtGrain）の番号より後ろ
const ROSE_KIND = 25, PAU_KIND = 26, EBONY_KIND = 27, ROAST_KIND = 28, WALNUT_KIND = 29;
const ALDER_KIND = 31, ASH_KIND = 32;
export const MAHOGANY_KIND = 30;
/** 指板の色（gtNeck・baNeck の番号）ごとの樹種 */
export const BOARD_KINDS = [NECK_KIND, ROSE_KIND, NECK_KIND, ROSE_KIND, ROAST_KIND, NECK_KIND, ROAST_KIND, PAU_KIND, EBONY_KIND, ALDER_KIND, ALDER_KIND, ALDER_KIND, ASH_KIND, ASH_KIND, ASH_KIND, 30, WALNUT_KIND]; // 30 はマホガニー
/** ネックとヘッドの木の色ごとの樹種。無い色はメイプル */
export const NECK_KINDS = { '#85381a': MAHOGANY_KIND, '#6b4a30': WALNUT_KIND, '#4a2a22': ROSE_KIND, '#965a2e': ROAST_KIND };
/** ネックの木目の種類。アッシュはメイプルと同じ色なので、胴にだけあった木は番号で決める。value = gtWood・baWood の番号 */
export const neckKindOf = (value, hex) => (value >= window.FaceParts.NECK_WOOD_PICK && value < window.FaceParts.LATE_PICK ? (value < window.FaceParts.NECK_WOOD_PICK + 3 ? ALDER_KIND : ASH_KIND) : NECK_KINDS[hex] || NECK_KIND);
/*
 * ネックの塗装。1 グロス（厚いラッカーやポリ）, 2 サテン（つや消しのポリ）, 3 オイル（オイルとワックス、または無塗装）
 * 形ごとの標準は、メーカーや販売店の仕様表に合わせる。ここに無い形はグロス
 */
const SATIN_NECKS = { gt: [10, 11, 13, 15, 20, 24], ba: [6, 7, 11] }; // ドレッドノート、レブスター、ディンキー、パシフィカ、HLX-500、テネシーローズ / TRBX、BB
const ROSE_NECK = 5; // gtWood・baWood の番号。ローズウッドのネックは塗らないことが多い
export function neckFinishOf(p, pre) {
  return p[`${pre}NeckFinish`] || (p[`${pre}Wood`] === ROSE_NECK ? 3 : SATIN_NECKS[pre].includes(p[`${pre}Shape`]) ? 2 : 1);
}
/** 質感の名前の最後に付ける艶の番号（instrument_real.js の SHEENS）。1〜3 は上の塗装、4 はオイルだけのローズウッド、5 はみがいたエボニー、6 と 7 は胴のサテンとマット */
const [SHEEN_ROSE, SHEEN_EBONY] = [4, 5];
/** 指板の艶。油の多いローズウッドの仲間とエボニーは塗らず、メイプルはネックと一緒に塗る。リッケンバッカーはローズウッドも塗る */
export function boardSheenOf(p, pre) {
  const kind = BOARD_KINDS[p[`${pre}Neck`]] ?? NECK_KIND;
  const painted = (pre === 'gt' ? RICKS : RICK_BASSES).includes(p[`${pre}Shape`]);
  if (kind === EBONY_KIND) return painted ? neckFinishOf(p, pre) : SHEEN_EBONY;
  return painted || kind === NECK_KIND || kind === ROAST_KIND ? neckFinishOf(p, pre) : SHEEN_ROSE;
}
const SATIN_BODIES = [20, 24]; // gtShape。HLX-500 と、テネシーローズ（チバユウスケモデルは半つやの黒）。ほかの形はグロス
/** 胴の艶の番号。グロスは 1 */
export function bodySheenOf(p, pre) {
  return [0, 1, 6, 7][p[`${pre}BodyFinish`] || bodyFinishStandard(p, pre)];
}
/** 形の標準の仕上げ（BODY_FINISH_NAMES の番号） */
export function bodyFinishStandard(p, pre) {
  return pre === 'gt' && SATIN_BODIES.includes(p.gtShape) ? 2 : 1;
}
/** 質感の名前に艶の番号を足す。グロスの塗りつぶしは胴の塗装と同じなので、そのまま（mark を渡すと必ず足す） */
export function withSheen(finish, sheen, mark = false) {
  const [base, spec = '0-1'] = finish.split(':');
  if (base === 'body' && sheen === 1 && !mark) return finish;
  return `${base}:${[...spec.split('-'), ...Array(7).fill('0')].slice(0, 7).join('-')}-${sheen}`;
}
/** 木目のパターン。同じパターンでも、板のどこから切り出すか（WOOD_SPOTS 通り）で見た目を変える。ずらす位置 [x, y] と、[年輪の数, 線の濃さ, 横の照り, 山形の強さ] */
const WOOD_CUTS = [
  { shift: [0, 0], trait: [1, 1, 1, 1] },
  { shift: [0.05, 1.3], trait: [1.5, 0.75, 1.7, 0.2] }, // 柾目寄り。線はほぼまっすぐで、照りが強い
  { shift: [-0.012, 2.7], trait: [0.65, 1.15, 0.6, 1.3] }, // 大きな山形が少しだけ
  { shift: [0.026, 4.1], trait: [1.3, 0.85, 0.8, 1.2] }, // 山形が片側に寄る
  { shift: [0.01, 5.3], trait: [0.6, 0.45, 1.3, 1] }, // ほとんど無地
  { shift: [-0.034, 6.9], trait: [0.95, 1.05, 0.5, 1.7] }, // うねって島になる
];
const WOOD_SPOTS = 8;
/** パターンの番号（woodCuts の返り値）から、ずらす位置と描き方 */
export function woodCut(n) {
  const { shift: [x, y], trait } = WOOD_CUTS[n % WOOD_CUTS.length];
  const spot = Math.floor(n / WOOD_CUTS.length);
  return { shift: [x + ((spot * 5) % WOOD_SPOTS - 3.5) * 0.003, y + spot * 9.7], trait };
}
/** その楽器のネックと指板のパターンの番号。形と胴の色から決めるので、同じ楽器はいつも同じ木目になる。ネックや指板の木を選び直しても変えない */
export function woodCuts(p, pre) {
  const pick = (salt) => {
    let h = salt;
    for (const v of [p[`${pre}Shape`], p[`${pre}Color`], 0, 0, 0]) { h = Math.imul(h ^ ((v || 0) + 1), 0x5bd1e995); h ^= h >>> 15; }
    return (h >>> 0) % (WOOD_CUTS.length * WOOD_SPOTS);
  };
  return { neck: pick(pre === 'ba' ? 311 : 97), board: pick(pre === 'ba' ? 877 : 541) };
}

// 頂点の色で木目を描く面の網目 [引いた絵, 大きい絵]。並びは木目の番号
export const GRAIN_MESH = [
  [0.015, [0.018, 0.008], [0.0085, 0.018], [0.0085, 0.014], [0.0095, 0.0095], [0.0085, 0.0085], [0.014, 0.0075], [0.012, 0.0075], [0.01, 0.0085], [0.012, 0.0075], [0.012, 0.005], [0.012, 0.005], [0.007, 0.007]],
  [0.0075, [0.01, 0.0034], [0.0036, 0.0075], [0.0038, 0.0065], [0.005, 0.005], [0.0038, 0.0038], [0.007, 0.0034], [0.006, 0.0036], [0.005, 0.004], [0.006, 0.0036], [0.006, 0.0032], [0.006, 0.0032], [0.0035, 0.0035]],
];
/** 頂点の色で描くときの木目の番号。樹種ごとの木目（14〜）は、近い柾目か板目で描く */
export const sketchGrain = (grain) => (grain > 13 ? ([15, 16, 19, 20, 21, 22].includes(grain) ? 3 : 2) : grain);
export const HEAD_BIND = 0.0018; // ヘッドのフチの幅
export const NECK_BODY = 11; // gtWood・baWood の番号
export const HEAD_JOIN = 0.06; // ネックスルーとセットネックで、ヘッドの裏へつなぐ長さ
export const GUARD_DROP = 0.0085; // リアルでピックガードの上の面を下げる深さ（厚みは約2mmになる）
export const GUARD_RIM = 0.0088; // 斜めに削ったべっ甲の縁の、外側の高さ（GUARD_DROP で下げる前）
export const GLUED_GUARDS = [5]; // gtShape。べっ甲の縁に、斜めの削りでなく多層の帯を貼る形（ES-335。実物は ES-355）
export const PLATE_TOP = 0.0032; // リアルの金属の板の上の面の高さ。ピックガードの模様より少し高い
export const BACK_LAYER = 0.014; // 裏の盛り（削りの深さ）
export const SCULPTED_THICKNESS = 0.049; // ストラトなどの胴の厚み。弦長 648mm の比で 45mm
export const FOREARM_DEPTH = 0.016; // 表の肘の削りの深さ（角で約15mm）
export const BOARD_ROUND = 6; // 指板の丸みの半径。ナットの幅に対する割合（42mm のとき約 250mm）
export const BOARD_DEEP = 0.0036; // 指板の厚み（3.3〜3.9mm）。実物は中央が約5mm でも、丸みで薄くなる横の面は約3〜4mm。面が平らなので横に合わせる。ネックの木はその下まで
/** 指板の縁の丸み（半径 mm）。外したネックの写真9枚で見た大きさ。ROLL = 上の縁、CORNER = 胴の側の角 */
export const BOARD_ROLL = 0.9;
export const BOARD_CORNER = 2.2;
export const SLOT_FLOOR = 0.6; // ナットの溝の底に残る指板の厚み（mm）
export const BOARD_SAG = 0.005; // ボルトオンの指板の端の張り出し（約5mm）
export const HEAD_THICK = 0.0155; // ボルトオンのヘッドの板の厚み（ネックは指板を含めて22mm）
export const HEAD_FACE = 0.0035; // ボルトオンのヘッドの表の面の高さ。指板の上の面から11.5mm下、裏はネックの裏より5mm後ろになる
export const HEAD_BLEND = 0.04; // ネックスルーとセットネックで、丸い断面から平らなヘッドへ変え始める、ナットからの距離
export const HEAD_EASE = 0.026; // ボルトオンのネックの裏が、ナットの手前で後ろへ下がり始める長さ
export const HEAD_RISE = 0.024; // ナットの先で、ヘッドの平らな面になるまでの長さの上限
export const HEAD_BACK = 0.0274; // ネックスルーとセットネックの、指板の下の木の厚み。ヘッドの裏もこの高さ
/** ネックの太さ（指板を含む、mm）。[1フレット, 12フレット]。フェンダー・ギブソン・PRS・ミュージックマンの公表値や実測の中ほど */
export const NECK_THICK = { gt: [20.8, 23], ba: [21.2, 23.8] };
export const LP_BOARD_DEEP = 0.005; // レスポールの指板の、横から見える厚み
export const HEEL_DEEP = 0.0264; // ボルトオンのネックは、胴に差し込む所が厚く、ヘッドへ向かって薄くなる
export const SHAFT_DEEP = 0.0184; // 指板の下の木の厚み（実物の寸法が無い形）
export const HEEL_FLARE = 0.09; // 差し込む所から薄くなりきるまでの長さ
export const HEEL_SIDES = 24; // ふたのあるヒールと、そこにつながるネックの断面の分け方
export const HEEL_EDGE = 0.45; // ヒールの脇は、プレートが乗るように縁の丸みを小さくする
export const FLOYD_SHAPES = [2, 5, 6, 7, 8]; // gtShape。アームを付けるとフロイドローズ型になる形（レスポール、ES-335、SG、V、エクスプローラー）
export const FENDER_SHAPES = [0, 1, 3, 14, 15]; // gtShape。短いビグスビーを付ける形。ほかは蝶番のある長い形
