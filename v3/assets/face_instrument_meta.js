/*
 * =====================================================================
 *  assets/face_instrument_meta.js — アビーコレクションの楽器UI定義（共有）
 * =====================================================================
 *  アビーコレクション（face.php）と楽器シミュレーター（instrument_sim.php）で共用する。
 *  ここや face_parts.js / guitar_*.js を変更すると両方に反映される。
 * ===================================================================== */
export const INSTRUMENTS = [['gt', 'ギター'], ['ba', 'ベース'], ['kb', 'キーボード']];
export const INSTRUMENT_COLOR_NAMES = ['黒', '白', 'クリーム', '赤', '青', '水色', '緑', '黄', 'ピンク', '紫', '木', 'サンバースト', '深紅', '青緑', 'オレンジ', '赤のバースト', '深い赤', 'ペールブルー', 'ナチュラルイエロー', 'ナチュラル', 'ゴールドトップ', 'チャコールバースト', 'ティールバースト', 'ローズバースト', 'インディゴバースト', 'メイプル', 'マホガニー', 'ウォルナット', 'ローズウッド', 'TVイエロー', 'チェリー', '藍染め', 'ターコイズ', 'エメラルドグリーン', 'シャーウッドグリーン', 'シーフォーム', '2トーンサンバースト', 'フェイデッドバースト', 'グレッチオレンジ', 'ファイヤーグロー', 'ブルーバースト', 'コバルトバースト', 'ブルーベリーバースト', 'ブルーミスト', 'ピンクミスト', 'イエローミスト', 'ホワイトウッド', 'ペールナチュラル', 'アンバー', 'アルダー', 'アイスブルー'];
// べっ甲の見本（深い赤・ワインレッド基調にわずかな琥珀が混ざるまだら模様）
const TORTOISE_SWATCH = 'radial-gradient(ellipse 18% 15% at 24% 30%, #e06819 0 18%, #b22d12 44%, #86160e 70%, transparent 88%), radial-gradient(ellipse 26% 20% at 68% 64%, #86160e 0 28%, #580c0a 62%, transparent 86%), radial-gradient(ellipse 22% 18% at 60% 24%, #b22d12 0 24%, #580c0a 60%, transparent 84%), radial-gradient(ellipse 24% 20% at 34% 74%, #2b0606 0 38%, transparent 74%), radial-gradient(ellipse 28% 22% at 50% 50%, #580c0a 0 42%, transparent 76%), #2b0606';
/** オイルスリックの見本 */
export const OIL_SWATCH = 'linear-gradient(135deg, #dcc04e, #d86fc4 24%, #8a50dc 42%, #3a62dc 58%, #28bfd4 78%, #5fd290)';
export const PICKGUARD_COLORS = ['#f4f2ee', '#2b2b30', '#f0dfb4', '#d13f3c', '#2f5fae', '#7fc4e3', '#4f9a63', '#f1c232', '#ea8fb2', '#8a62c0', '#8a4b2a', '#e9b8a0',
  // べっ甲。縁に白・黒・白の輪を重ねる
  `radial-gradient(circle closest-side, transparent 70%, #f4f2ee 72% 79%, #17150f 81% 85%, #f4f2ee 87% 94%, transparent 96%), ${TORTOISE_SWATCH}`,
  // ホワイトパール（淡いかけらの見本）
  'conic-gradient(from 20deg at 34% 38%, #ffffff 0 14%, #c4c8cb 0 31%, #eeeeeb 0 52%, #d6d8d9 0 70%, transparent 0), conic-gradient(from 200deg at 66% 64%, #d0d3d5 0 18%, #ffffff 0 36%, #bfc4c8 0 50%, #f3f3f0 0 68%, transparent 0), #e4e6e6',
  '#c3c8d2', // パーツと同じ（見本は guardSwatches が決める）
  TORTOISE_SWATCH,
  // マーブル2色と透明アクリル
  'radial-gradient(ellipse 60% 16% at 30% 30%, #55555e 0 30%, transparent 80%), radial-gradient(ellipse 50% 12% at 70% 55%, #3f3f48 0 25%, transparent 80%), radial-gradient(ellipse 55% 14% at 38% 78%, #7b7b85 0 30%, transparent 80%), #f2f2f5',
  'radial-gradient(ellipse 60% 16% at 30% 30%, #b14a78 0 20%, transparent 80%), radial-gradient(ellipse 50% 14% at 70% 58%, #16050f 0 30%, transparent 80%), radial-gradient(ellipse 55% 12% at 36% 80%, #8e2f58 0 30%, transparent 80%), #4a1230',
  'linear-gradient(135deg, #ffffff 0 18%, transparent 18% 30%, #ffffff 30% 36%, transparent 36%), #d3e4ec',
  // オーロラパール
  'conic-gradient(from 20deg at 32% 34%, #f4dfe8 0 18%, #f8f6f2 0 34%, #ddefe8 0 56%, #dfe5f5 0 74%, transparent 0), conic-gradient(from 210deg at 68% 66%, #f5eeda 0 20%, #e6dff2 0 42%, #f8f6f2 0 58%, #dcecf2 0 78%, transparent 0), #f1eef0',
  '#b9994f', OIL_SWATCH, '#d2ab4c', '#c3c8d2'];
// 並べる順。番号は保存した値なので変えず、後から足した白の無いべっ甲をべっ甲の隣に置く
export const PICKGUARD_ORDER = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 13, 19, 16, 17, 18, 22, 23, 20, 21, 14];
export const PICKGUARD_NAMES = ['白', '黒', 'クリーム', '赤', '青', '水色', '緑', '黄', 'ピンク', '紫', '茶', 'ベージュ', 'べっ甲・白バインディング', 'ホワイトパール', 'パーツと同じ', 'べっ甲', 'ホワイトマーブル', 'ワインマーブル', '透明', 'オーロラパール', 'アンティークゴールド', 'オイルスリック', '金', '銀'];
export const METALS = [['#c3c8d2', '銀'], ['#d2ab4c', '金'], ['#55565f', '黒'], ['#e2d5bb', 'ベージュ'], [OIL_SWATCH, 'オイルスリック']];
/** ピックガードの色の見本。「パーツと同じ」は、今のパーツの色で見せる。metal = gtMetal・baMetal */
export const guardSwatches = (metal) => PICKGUARD_COLORS.map((c, i) => (i === 14 ? METALS[metal][0] : c));
/**
 * テールピースのタブの「標準」に並べる番号（FaceParts.BRIDGES のうち、そのモデルで実際に売られたものと、よく使われるもの）。残りは「その他」に出す。
 * グレッチの 0 は純正の G カットアウト。3機種とも工場出荷はビグスビーだが、グレッチの定番なので入れる（ユーザーの指示）
 * ストラトは、アームなしを選べなくした（ユーザーの指示）。前に保存した楽器はそのまま描く
 * ES-355 だけのサイドウェイのように、別のモデルの組み合わせは入れない
 */
export const STANDARD_BRIDGES = {
  0: [2, 3], 1: [0, 4, 1, 3, 2], 2: [0, 6, 1, 16, 2], 3: [2, 0, 7, 5, 1], 5: [0, 12, 1, 10], 6: [0, 6, 1, 10, 14, 18, 2],
  7: [0, 15, 10, 2], 8: [0, 2], 9: [2, 9, 11, 3], 11: [0, 6, 12, 1], 12: [1, 8, 0], 13: [2, 0, 3], 14: [7, 0, 4, 5], 15: [2, 0, 3],
  16: [0, 12], 17: [0, 12], 18: [0], 19: [0], 20: [0], 21: [6, 0], 22: [6, 0], 23: [1, 8, 0], 24: [8, 1, 0],
};
/*
 * 編集画面の部品の欄に最初から並べる番号（標準のほかに4つ。標準と同じ物は飛ばすので、その分は5つ目から）。残りは「さらに表示」で選ぶ。並びは、そのモデルでよく使われる順。
 * 書いていない欄は、番号の並びの先頭から。付けられない番号は飛ばして、残りから足す（featured）
 */
const FEATURED = {
  gt: [
    [[0], { Peg: [1, 2, 5, 6, 3], PegButton: [1, 3, 6, 2, 7], Knob: [10, 9, 6, 8], Nut: [2, 1, 3, 6] }],
    [[13, 15], { Peg: [1, 2, 5, 6, 3], PegButton: [1, 3, 6, 2, 7], Knob: [2, 10, 9, 6, 8], Nut: [2, 1, 3, 6] }],
    [[1], { Peg: [1, 2, 5, 6, 3], PegButton: [1, 3, 6, 2, 7], Knob: [9, 2, 13, 8], Nut: [2, 1, 3, 4] }],
    [[3, 14], { Peg: [1, 2, 5, 7], PegButton: [1, 3, 6, 2, 7], Knob: [3, 2, 8, 9, 10], Nut: [2, 1, 3, 4] }],
    [[2, 5, 6, 7, 8], { Peg: [1, 3, 5, 2, 8], PegButton: [2, 3, 1, 7, 4], Knob: [5, 26, 4, 6, 7], Nut: [2, 1, 3, 4] }],
    [[21, 22], { Peg: [1, 3, 5, 2, 8], PegButton: [2, 3, 1, 7, 4], Knob: [4, 6, 7, 3], Nut: [2, 1, 3, 4] }],
    [[9], { Peg: [4, 5, 6, 3, 2], PegButton: [3, 1, 7, 6, 5], Knob: [7, 14, 6, 4, 9], Nut: [2, 3, 1, 5] }],
    [[11], { Peg: [3, 5, 2, 1], PegButton: [3, 2, 1, 6, 7], Knob: [9, 10, 5, 6], Nut: [2, 1, 3, 4] }],
    [[12, 23, 24], { Peg: [3, 7, 1, 5, 2], PegButton: [4, 3, 2, 1, 6], Knob: [9, 16, 15, 11], Nut: [2, 1, 4, 5] }],
    [[16, 17, 18, 19], { Peg: [1, 2, 3, 5], PegButton: [1, 2, 3, 4, 7], Knob: [5, 3, 6, 9], Nut: [2, 1, 3, 4] }],
    [[10], { Peg: [7, 3, 1, 2], PegButton: [3, 2, 1, 7, 4] }],
    [[20], { Knob: [9, 10, 6, 2] }],
  ],
  ba: [
    [[0, 1, 8, 9], { Knob: [9, 10, 8, 23], Bridge: [2, 3, 1, 4] }],
    [[2, 6, 7, 10, 11], { Knob: [9, 10, 8, 6], Bridge: [2, 3, 1, 4] }],
    [[12, 13], { Knob: [5, 3, 6, 9] }],
  ],
};
/** 標準と見た目が同じ番号 { 形: { 部品: 番号 } }。最初の枠を無駄にしないよう「さらに表示」に回す。部品の標準を変えたら tests/instrument_parts.test.mjs が知らせる */
export const SAME_AS_STANDARD = {
  gt: {
    0: { Peg: 1, PegButton: 1 }, 1: { Peg: 1, PegButton: 1 }, 2: { Peg: 1, PegButton: 2 }, 3: { PegButton: 1 }, 5: { Peg: 1, PegButton: 2, Knob: 5 }, 6: { Peg: 3, PegButton: 3, Knob: 5 }, 7: { Peg: 3, PegButton: 3 },
    8: { PegButton: 1 }, 9: { Peg: 4, PegButton: 3, Knob: 7 }, 10: { PegButton: 1 }, 11: { PegButton: 2 }, 12: { Peg: 3, PegButton: 3 }, 13: { PegButton: 5, Knob: 9 }, 14: { PegButton: 1, Knob: 8 }, 15: { PegButton: 3 },
    16: { PegButton: 5 }, 17: { PegButton: 5 }, 18: { PegButton: 5 }, 19: { PegButton: 1 }, 21: { PegButton: 1 }, 22: { PegButton: 1 }, 23: { PegButton: 4 }, 24: { Peg: 3, PegButton: 3 },
  },
  ba: {},
};
export const FEATURED_MAX = 5;
/** 欄に最初から並べる番号。name = 部品の名前、all = 付けられる番号（並び順）、chosen = 選んでいる番号。全部で6つまでなら、すべて返す */
export function featured(pre, shape, name, all, chosen) {
  if (all.length <= FEATURED_MAX + 1) return all;
  const first = name === 'Arm' ? STANDARD_BRIDGES[shape] : name === 'Pickup' && pre === 'gt' ? [0, 10, ...(shape === 3 ? [8] : [])] // ジャズマスターのピックアップは、どの形でも出す
    : [0, ...(FEATURED[pre].find(([shapes]) => shapes.includes(shape))?.[1][name] || [])];
  const same = SAME_AS_STANDARD[pre][shape]?.[name];
  const list = [...new Set([...first, ...all])].filter((i) => all.includes(i) && i !== same).slice(0, FEATURED_MAX);
  if (!list.includes(chosen)) list[FEATURED_MAX - 1] = chosen; // ほかから選んだ物は、最後の枠に出す
  return list;
}
/* 付け替えられる部品の名前と見本。番号は face_parts.js の Peg・PegButton・PegColor・Knob・KnobColor・Tip・Fit。見本の先頭（標準）は、その楽器の色を画面の側で足す */
export const PEG_NAMES = {
  gt: ['標準', 'クルーソン', '密閉', 'グローバー', 'PRS', 'ロック式', 'ロック式オープンギア', 'オープンバック', 'ギアレス'],
  ba: ['標準', 'オープンギア', '密閉', '軽量', '軽量オープンギア'],
};
export const PEG_BUTTON_NAMES = {
  gt: ['標準', '楕円', 'キーストーン', '半月', 'インペリアル', '八角', '台形', 'バタービーン'],
  ba: ['標準', 'クローバー', 'ウイング', 'Y型', '丸'],
};
export const PEG_COLOR_NAMES = ['標準', 'パーツと同じ', '白', 'アイボリー', '黒', '琥珀', 'エボニー', '銀', '金', 'オイルスリック'];
export const PEG_COLOR_SWATCHES = ['#f1eee4', '#e6dcaa', '#17171a', '#a4551a', '#2b1a14', '#c3c8d2', '#d2ab4c', OIL_SWATCH]; // 「白」から
export const KNOB_NAMES = ['標準', 'なし', 'ストラト', 'ウィッチハット', 'トップハット', 'トップハット・金属トップ', 'スピード', '透明スピード', 'ジャズベース', 'ドーム', 'フラット', 'アバロン', '木', 'チキンヘッド', '透明・多角形', 'サイコロ', 'ガイコツ', 'アビー', '', '', '', '', '', '2段', 'つば付き', '溝入りスピード', 'ベル']; // 空 = サイコロの目 2〜6。サイコロの見本にまとめる
export const KNOB_ORDER = [0, 1, 2, 3, 8, 4, 5, 26, 6, 25, 7, 14, 10, 9, 11, 23, 24, 12, 13, 15, 16, 17, 18, 19, 20, 21, 22]; // 樹脂、金属、変わった形の順
/** サイコロのノブの番号。目 1〜6 の順 */
export const DIE_KNOBS = [15, 18, 19, 20, 21, 22];
export const KNOB_COLOR_NAMES = ['標準', '黒', '白', 'アイボリー', '金', '銀', '琥珀', '赤', '茶', '青', 'ミント', 'オイルスリック', '緑', '黄', 'オレンジ', 'ピンク', '紫', 'ブラックニッケル'];
export const KNOB_COLOR_SWATCHES = ['#141212', '#f2f0e8', '#eedfb6', '#d2ab4c', '#c3c8d2', '#b8641c', '#a8171d', '#4a2618', '#2f5fae', '#c9e0cd', OIL_SWATCH, '#2e7d43', '#e8c02a', '#e07a1f', '#e58aa9', '#5f3a92', '#55565f'];
export const TIP_NAMES = ['標準', 'なし', '黒', '白', 'アイボリー', '琥珀', '赤', '銀', '金', 'オイルスリック'];
export const TIP_SWATCHES = ['linear-gradient(45deg, #fff 45%, #d13f3c 45% 55%, #fff 55%)', '#141216', '#f4f2ee', '#eedfb6', '#b8641c', '#a8171d', '#c3c8d2', '#d2ab4c', OIL_SWATCH];
export const BASS_BRIDGE_NAMES = ['標準', 'ビンテージ', 'バダス', 'ハイマス', 'ブロック', 'バビッツ', '独立型'];
export const PIN_NAMES = ['標準', 'フェンダー', 'ギブソン', '大型', 'シャーラー', 'ダンロップ'];
export const NUT_NAMES = ['標準', '白', '牛骨', '黒', '真ちゅう', 'ローラー', 'ロック式'];
export const NECK_PLATE_NAMES = ['標準', '四角', '曲線', '3点止め', '座金', 'Aロゴ'];
export const HEAD_SHAPE_NAMES = ['Normal', '角付きヘッド']; // シェイプの「モデル」で選ぶ
export const SCREW_COLOR_NAMES = ['パーツと同じ', '銀', '金', '黒', 'オイルスリック', '白'];
export const SCREW_SWATCHES = [...METALS.slice(0, 3).map(([hex]) => hex), OIL_SWATCH, '#f4f2ee'];
export const GUARD_SHAPE_NAMES = ['なし', '小', '大'];
export const NECK_SWATCHES = ['#d9ae72', '#4f332a', '#ebd2a7', '#5a4a42', '#a8703f', '#dca366', '#965a2e', '#7c5233', '#241d1b']; // FaceParts.BOARD_COLORS と同じ
export const NECK_NAMES = ['明るい木', '濃い木', '薄い木', 'グレーブラウン', 'ローステッドメイプル', 'ライトナチュラル', 'ダークナチュラル', 'パーフェロー', 'エボニー'];
/** 楽器工房で選ぶ、ネックの木（gtWood・baWood の番号）と指板の木（gtNeck・baNeck の番号）の名前 */
export const NECK_WOOD_NAMES = { 1: 'メイプル', 20: 'メイプル・淡色', 9: 'メイプル・飴色', 2: 'メイプル・濃色', 10: 'ローステッドメイプル', 3: 'マホガニー', 4: 'ウォルナット', 5: 'ローズウッド', 71: 'アルダー', 72: 'アルダー・淡色', 73: 'アルダー・濃色', 74: 'アッシュ', 75: 'アッシュ・淡色', 76: 'アッシュ・飴色' };
export const NECK_WOOD_ORDER = [20, 1, 9, 2, 10, 71, 72, 73, 74, 75, 76, 3, 4, 5];
export const BOARD_WOOD_NAMES = ['メイプル', 'ローズウッド', 'メイプル・淡色', 'ローズウッド・淡色', 'ローステッドメイプル', 'メイプル・飴色', 'ローステッドメイプル・濃色', 'パーフェロー', 'エボニー', 'アルダー', 'アルダー・淡色', 'アルダー・濃色', 'アッシュ', 'アッシュ・淡色', 'アッシュ・飴色', 'マホガニー', 'ウォルナット'];
export const BOARD_WOOD_ORDER = [0, 2, 5, 4, 6, 9, 10, 11, 12, 13, 14, 15, 16, 7, 1, 3, 8];
export const NECK_ORDER = [2, 0, 5, 4, 6, 7, 1, 3, 8]; // 明るい順
export const INLAY_NAMES = ['なし', 'ドット', '台形', 'ブロック', '半円', 'シャークフィン', 'ダイヤ', 'バード'];
export const INLAY_SWATCHES = ['#f4f2ee', '#2b2b30', '#f0dfb4', PICKGUARD_COLORS[13], PICKGUARD_COLORS[19], '#d2ab4c'];
export const INLAY_COLOR_NAMES = ['白', '黒', 'クリーム', 'ホワイトパール', 'オーロラパール', '金'];
export const GRAIN_NAMES = ['なし', '虎杢', 'ナチュラル', '板目', 'キルト', 'バーズアイ', '波杢', '縮み杢', '斑杢', 'さざ波杢', '白縞虎杢', '大虎杢', '布袋柄', '淡虎杢', '柾目', '淡板目', '粗板目', '粗柾目', '細柾目', '大板目', 'マホガニー板目', 'ウォルナット板目', 'ローズウッド板目', 'マホガニー柾目', 'ウォルナット柾目', 'ローズウッド柾目', 'アッシュ大板目', 'アッシュ細柾目', 'メイプル太柾目', 'メイプル細板目'];
export const GRAIN_ORDER = [0, 2, 3, 14, 15, 17, 16, 27, 26, 18, 19, 28, 29, 23, 20, 24, 21, 25, 22, 1, 13, 11, 10, 4, 5, 6, 7, 8, 9]; // 12（布袋柄）は重ねる柄（Hotei）へ移した // 裏とネックにも出るものを先に並べる
export const AGE_NAMES = ['なし', 'ウェザーチェック', 'エイジド・ライト', 'エイジド・ヘビー', 'エイジド・スーパーヘビー', 'ラメ'];
export const AGE_ORDER = [0, 5, 1, 2, 3, 4];
export const BODY_FINISH_NAMES = ['標準', 'グロス', 'サテン', 'マット'];
export const NECK_FINISH_NAMES = ['標準', 'グロス', 'サテン', 'オイル'];
export const GRAIN_DEPTH_NAMES = ['薄め', '普通', '濃いめ', '極薄'];
/*
 * ネックとヘッドの選択肢（{ list 見本, names, order }）。neck = 今のネックの色
 * 標準が木（レスポールのリアル以外）のときは、標準とメイプルが同じ色なので1つにまとめる
 */
/* 胴の色を、ネックとヘッドの色の欄に続けて出す。番号は at(胴の色の番号)。木の見本と同じ色は、選んでいなければ出さない */
const bodySwatches = (FaceParts) => FaceParts.INSTRUMENT_COLORS.map((c, i) => INSTRUMENT_BURST_SWATCHES[i] || c);
const bodyPicks = (FaceParts, at, value) => INSTRUMENT_COLOR_ORDER
  .filter((i) => at(i) === value || !FaceParts.NECK_COLORS.slice(0, FaceParts.NECK_PICK).includes(FaceParts.INSTRUMENT_COLORS[i])).map(at);
export function neckChoices(FaceParts, value, neck, own, color) {
  const list = FaceParts.NECK_COLORS.slice(0, FaceParts.NECK_PICK).map((c, i) => (i === 11 ? INSTRUMENT_BURST_SWATCHES[color] || FaceParts.INSTRUMENT_COLORS[color] : c || neck));
  const spread = (first, body) => body.reduce((all, v, i) => { all[FaceParts.neckPickOf(i)] = v; return all; }, first); // 番号の間に木が挟まる
  return {
    list: spread(list, bodySwatches(FaceParts)),
    names: spread([own ? '標準' : 'メイプル', 'メイプル', 'ナチュラル', 'マホガニー', 'ウォルナット', 'ローズウッド', 'TVイエロー', 'チェリー', '黒', 'ライトナチュラル', 'ダークナチュラル', 'ボディと同じ', '白', '赤', '青', '水色', '緑', 'オレンジ', 'ピンク', '紫', 'ペールナチュラル'], INSTRUMENT_COLOR_NAMES),
    order: [...[11, 20, 0, 1, 9, 2, 10, 3, 4, 5, 6, 7, 8, 12, 13, 14, 15, 16, 17, 18, 19].filter((i) => own || i !== (value === 1 ? 0 : 1)), ...bodyPicks(FaceParts, FaceParts.neckPickOf, value)],
  };
}
/** アコースティックの 0 は濃い木で、3 がネックと同じ。ほかの形はどちらもネックと同じなので1つにまとめる */
export function headChoices(FaceParts, parts, pre, neck) {
  const dark = pre === 'gt' && parts.gtShape === FaceParts.ACOUSTIC;
  const color = parts[`${pre}Color`];
  const woods = FaceParts.HEAD_WOODS; // 4 から後ろの木の色
  const after = woods.map((_, i) => i + 4);
  return {
    list: [dark ? '#3a2523' : neck, INSTRUMENT_BURST_SWATCHES[color] || FaceParts.INSTRUMENT_COLORS[color], '#1f1c22', neck, ...woods.map((i) => FaceParts.NECK_COLORS[i]), ...bodySwatches(FaceParts)],
    names: [dark ? '濃い木' : 'ネックと同じ', 'ボディと同じ', '黒', 'ネックと同じ', 'メイプル', 'ナチュラル', 'ライトナチュラル', 'ダークナチュラル', 'マホガニー', 'ウォルナット', 'ローズウッド', ...INSTRUMENT_COLOR_NAMES],
    order: [...(dark ? [3, 0] : [parts[`${pre}Head`] === 3 ? 3 : 0]), ...after, 1, 2, ...bodyPicks(FaceParts, (i) => FaceParts.HEAD_PICK + i, parts[`${pre}Head`])],
  };
}
// バインディングの色と種類。番号は face_parts.js の BIND_COLORS・bindOf
export const BIND_SWATCHES = ['linear-gradient(45deg, #fff 45%, #d13f3c 45% 55%, #fff 55%)', '#ffffff', '#f1e3bd', '#1b1b20', '#e3b668',
  'radial-gradient(circle at 30% 35%, #a8541c 0 18%, transparent 30%), radial-gradient(circle at 70% 65%, #8a3f16 0 16%, transparent 30%), #2e160c', '#a01c1e',
  'repeating-conic-gradient(#8a5514 0 7%, #e9b95a 0 11%, #b87a22 0 19%)', 'conic-gradient(#b9c6b4, #6f9a92, #c9b9c4, #87a58c, #d8d9c4, #6a8f9a, #b9c6b4)', '#dba45c'];
export const BIND_NAMES = ['なし', '白', 'クリーム', '黒', '飴色', 'べっ甲', '赤', 'ゴールドラメ', 'アバロン', '木'];
export const BIND_TYPE_NAMES = ['一重', '二重線', '多層', '点線', 'ヘリンボーン', 'サイド'];
/** 形の名前（楽器シミュレーター）。番号は gtShape・baShape。空は選べない形 */
export const SHAPE_NAMES = {
  gt: ['Stratocaster', 'Telecaster', 'Les Paul', 'Jazzmaster / Jaguar', '', 'ES-335', 'SG', 'Flying V', 'Explorer', 'PRS Custom 24', 'Dreadnought', 'YAMAHA Revstar', 'Gretsch Nashville', 'Jackson Dinky',
    'Mustang', 'YAMAHA Pacifica', 'Rickenbacker 330', 'Rickenbacker 360', 'Rickenbacker 620', 'Rickenbacker 660', 'Donner HLX-500', 'Les Paul Special', 'Les Paul Double Cut', 'Gretsch White Falcon', 'Gretsch Tennessee Rose'],
  ba: ['Precision Bass', 'Jazz Bass', 'StingRay', '', '', '', 'YAMAHA TRBX', 'YAMAHA BB', '', '', '', '', 'Rickenbacker 4003 / 4001', ''],
  kb: ['シンセサイザー', 'ステージピアノ', 'ショルキー'],
};

/** シェイプの欄に並べる順（番号は保存する値なので変えない）。フェンダー、ギブソン、ヤマハの形はそれぞれ固めて置く。書いていない種類は番号順 */
export const SHAPE_ORDER = { gt: [0, 1, 3, 14, 2, 4, 5, 6, 7, 8, 9, 10, 11, 15, 12, 13, 16, 17, 18, 19, 20, 21, 22, 23, 24] };

/** 1つの見本にまとめて、下の「モデル」で選ぶ形。models = [番号, モデル名]。先頭が見本の絵と、最初に選ばれる形 */
export const SHAPE_FAMILIES = {
  gt: [
    { name: 'Les Paul', models: [[2, 'Normal'], [21, 'Special'], [22, 'Double Cut']] },
    { name: 'Gretsch', models: [[12, 'Nashville'], [23, 'White Falcon'], [24, 'Tennessee Rose']] },
    { name: 'Rickenbacker 330 / 360', models: [[16, '330'], [17, '360']] },
    { name: 'Rickenbacker 620 / 660', models: [[18, '620'], [19, '660']] },
  ],
  // 鍵の数だけが違う形
  kb: [
    { name: 'シンセサイザー', models: [[0, '61鍵'], [3, '76鍵'], [4, '88鍵']] },
    { name: 'ステージピアノ', models: [[1, '61鍵'], [5, '88鍵']] },
  ],
};
export const familyOf = (pre, shape) => SHAPE_FAMILIES[pre]?.find((family) => family.models.some(([i]) => i === shape));

/** 年代で分かれるベース [[番号, 名前]…]。シェイプでは先頭の見本にまとめ、「バリエーション」で選ぶ。切り替えると、色や縁もその年代の標準になる */
const VERSION_PAIRS = [[[12, '4003'], [13, '4001']]];
export const versionsOf = (pre, shape) => (pre === 'ba' ? VERSION_PAIRS.find((pair) => pair.some(([i]) => i === shape)) : undefined);
/** 弦の数だけが違うベース [4弦, 5弦]。シェイプでは4弦の見本にまとめ、楽器シミュレーターの「バリエーション」で選ぶ */
const STRING_PAIRS = [[0, 8], [1, 9], [2, 10], [6, 11]];
export const stringPairOf = (pre, shape) => (pre === 'ba' ? STRING_PAIRS.find((pair) => pair.includes(shape)) : undefined);

export const KB_STAND_NAMES = ['X型', '4本脚', 'Z型'];

/**
 * ピックガードの欄の { names 名前（番号順）, order 選べる番号の並び, models }。番号は 0 なし, 1 小, 2 大, 4 と 5 は形ごとの型（FaceParts.GUARD_EXTRA）。
 * presets は、プリセットやスイッチ（presetName）のあり・なしだけが違う番号 [あり, なし]。モデルでは同じものとして扱う（modelOf）。楽器シミュレーターは、バリエーションの欄で選ぶ
 * order が空の形には付けられない。models は、ピックガードの違いが別のモデルになる形で、シェイプ欄に出す番号の並び
 */
const GUARD_NAMES = {
  gt: {
    1: { names: ['なし', 'Normal', 'Deluxe', '', 'Custom'], models: [1, 4, 2] },
    3: { names: ['なし', 'Jaguar', 'Jazzmaster'], models: [2, 1], presets: [2, 4], presetName: 'プリセット' },
    10: { names: ['なし', '', 'ティアドロップ', '', 'ハミングバード', 'ダブ'] },
    14: { names: ['なし', '', 'Normal', '', 'Player'], models: [2, 4], presets: [2, 5], presetName: 'スイッチ' },
  },
  ba: { 0: { names: ['なし', '', 'Standard', '', '’51'], models: [2, 4] } },
};
export function guardChoices(FaceParts, pre, shape) {
  const guards = FaceParts.guardsOf(pre, shape);
  const { names, models, presets, presetName } = GUARD_NAMES[pre]?.[shape] || { names: guards.length === 2 ? ['なし', 'あり', 'あり'] : GUARD_SHAPE_NAMES };
  return { names, models, presets, presetName, modelOf: (guard) => (presets?.includes(guard) ? presets[0] : guard), order: models ? [0, ...models] : guards };
}

// バースト（グラデーション）の色見本。番号は FaceParts.INSTRUMENT_COLORS の保存値と同じ
export const INSTRUMENT_BURST_SWATCHES = {
  11: 'radial-gradient(circle, #fd941a 0% 22%, #f57c0b 39%, #e75f0b 51%, #d14007 60%, #ac2007 67%, #710808 74%, #350202 80%, #0e0403 88%, #0b0605 100%)', // サンバースト
  36: 'radial-gradient(circle, #f99f23 0% 26%, #ea8c16 48%, #d37317 59%, #a85312 68%, #6a2708 75%, #391005 82%, #130705 89%, #0d0706 100%)', // 2トーンサンバースト
  37: 'radial-gradient(circle, #f0b256 0% 30%, #de8c48 62%, #c06c48 100%)', // フェイデッドバースト
  12: 'radial-gradient(circle, #b3182a 0% 32%, #7a0d18 68%, #34070d 100%)', // 深紅
  15: 'radial-gradient(circle, #ffc43e 0% 38%, #ffa835 56%, #f7702d 69%, #de4327 79%, #c2271b 86%, #aa1515 93%, #a81515 100%)', // 赤のバースト
  39: 'radial-gradient(circle, #ffdcaa 0% 18%, #ff7f45 50%, #f4482a 70%, #c3141a 100%)', // ファイヤーグロー
  40: 'radial-gradient(circle, #2f92dc 0% 18%, #1a6fc4 34%, #12458f 52%, #0e2350 68%, #0a0f1e 84%, #07090f 100%)', // ブルーバースト
  41: 'radial-gradient(circle, #2c4ad6 0% 24%, #2236b4 40%, #16247a 58%, #0b1130 80%, #05060d 100%)', // コバルトバースト
  42: 'radial-gradient(circle, #8cb4d2 0% 20%, #6f9cc4 38%, #527cac 58%, #38588a 78%, #273e66 100%)', // ブルーベリーバースト
  43: 'radial-gradient(circle, #c6d4ea 0% 40%, #dde4ee 56%, #f4f3f1 70%)', // ブルーミスト
  44: 'radial-gradient(circle, #f4c8ce 0% 40%, #f4dee0 56%, #f4f3f1 70%)', // ピンクミスト
  45: 'radial-gradient(circle, #f3e1ce 0% 40%, #f4e9dd 56%, #f4f3f1 70%)', // イエローミスト
  21: 'radial-gradient(circle, #959a84 0% 28%, #33485a 68%, #121c2b 100%)',
  22: 'radial-gradient(circle, #3f8dab 0% 28%, #1f6288 68%, #10293a 100%)',
  23: 'radial-gradient(circle, #dfa198 0% 28%, #cb6468 68%, #9c2632 100%)',
  24: 'radial-gradient(circle, #9da0cd 0% 28%, #3b4d9f 68%, #161f5c 100%)',
  32: 'radial-gradient(circle, #24a68c 0% 28%, #12776a 68%, #08463f 100%)', // ターコイズ
  31: 'repeating-linear-gradient(65deg, #1d3557 0 14%, #46708f 20%, #b99b62 25%, #2c4a63 31% 40%)', // 藍染め
};
export const instrumentColorSwatches = (colors, isBody = true) => colors.map((c, i) => (isBody && INSTRUMENT_BURST_SWATCHES[i]) || c);
/*
 * 布袋柄（gtHotei・baHotei）。胴の白い線を、正面写真の画素で並べた長方形 [左, 上, 右, 下]。胴の端で切れる線は外まで延ばしてある
 */
const G_PX = [
  [193, 40, 217, 220], [240, 40, 264, 153], [240, 127, 308, 153], [287, 127, 308, 268], [100, 192, 260, 213], [238, 187, 260, 240], [100, 240, 308, 268], [238, 240, 259, 556],
  [200, 313, 436, 340], [410, 303, 436, 357], [287, 357, 450, 385], [287, 357, 310, 556], [180, 383, 202, 515], [100, 487, 202, 515], [193, 530, 308, 556], [193, 530, 214, 607],
  [237, 550, 259, 607], [100, 583, 259, 609], [193, 607, 215, 713], [100, 637, 243, 663], [220, 637, 245, 693], [193, 693, 405, 717], [300, 650, 322, 693], [300, 650, 450, 676],
  [222, 717, 243, 940], [300, 717, 323, 940], [383, 697, 405, 860], [383, 722, 503, 750], [322, 765, 503, 790], [383, 810, 503, 837], [477, 733, 503, 940],
  [400, 350, 543, 378], [503, 350, 528, 593], [533, 400, 557, 492], [503, 567, 557, 593], [535, 567, 560, 730], [400, 647, 560, 672], [400, 707, 557, 733],
  [660, 395, 692, 627], [660, 597, 820, 627], [625, 653, 820, 683], [625, 653, 652, 940],
  [615, 0, 640, 207], [567, 200, 800, 233], [563, 70, 590, 313], [517, 183, 543, 378], [540, 287, 700, 313],
];
export const HOTEI_KIND = 100; // 質感の名前の木目の番号に足すと、布袋柄を重ねる
export const G_TONES = ['#101012', '#f3f1dd']; // 線の色。明るい塗装には黒、それ以外は白
/** 上の長方形を、胴の表の位置（m、y は上が正）の [左, 下, 右, 上] にしたもの */
export const G_RECTS = G_PX.map(([l, t, r, b]) => [(l - 410) * 0.000546, (860 - b) * 0.000546 - 0.2102, (r - 410) * 0.000546, (860 - t) * 0.000546 - 0.2102].map((v) => Number(v.toFixed(5))));

/*
 * 色を並べる順（白黒→暖色→寒色→木→バースト）。保存しているのは番号なので、INSTRUMENT_COLORS は並べ替えずに末尾へ足し、見せる順はここで変える
 */
export const INSTRUMENT_COLOR_ORDER = [
  0, 1, 2, 7, 20, 14, 38, 3, 30, 16, 8, 9, 4, 5, 17, 50, 13, 35, 6, 33, 34, // 黒、白、クリーム、黄、金、オレンジ、グレッチオレンジ、赤、ピンク、紫、青、緑、エメラルドグリーン
  46, 29, 18, 19, 47, 25, 48, 49, 10, 26, 27, 28, // 木（薄い→濃い）
  11, 36, 37, 15, 39, 12, 23, 24, 31, 40, 41, 42, 32, 22, 21, // バースト（暖色→寒色）
  44, 45, 43, // 縁が白い淡色
];
export const instrumentColorOrder = (len) => INSTRUMENT_COLOR_ORDER.filter((i) => i < len);

/* ピックアップの位置ごとの種類。番号は gtPuF・gtPuC・gtPuR と baPuF・baPuR */
export const PICKUP_NAMES = ['標準', 'なし', 'シングル', 'ハム', 'P-90', 'フィルタートロン', 'シングルサイズハム', 'ワイドレンジ', 'ジャガー', 'P-90 ドッグイヤー', 'ジャズマスター', 'カバー付きシングル'];
export const BASS_PICKUP_NAMES = ['標準', 'なし', 'スプリット', 'シングル', 'ハム', 'ソープバー', 'メタルフレーム'];
/** その形で選べる位置と名前。[項目名, 位置の名前, 選択肢の名前（'' は出さない）] */
export function pickupChoices(parts, kind, { PICKUP_SHAPES, PICKUP_SHAPES_BA }) {
  // もとから無い位置は「標準」と「なし」が同じなので「なし」にまとめる
  const merged = (names) => names.map((name, i) => (i === 0 ? 'なし' : i === 1 ? '' : name));
  if (kind === 'ba') {
    if (!PICKUP_SHAPES_BA.includes(parts.baShape)) return [];
    const empty = { baPuF: [2, 10], baPuR: [0, 8] }; // もとから片方に無い形
    return [['baPuF', 'フロント'], ['baPuR', 'リア']].map(([key, label]) => [key, label, empty[key].includes(parts.baShape) ? merged(BASS_PICKUP_NAMES) : BASS_PICKUP_NAMES]);
  }
  if (kind !== 'gt' || !PICKUP_SHAPES.includes(parts.gtShape)) return [];
  // センターが元からあるのはストラトだけ
  return [['gtPuF', 'フロント'], ['gtPuC', 'センター'], ['gtPuR', 'リア']].map(([key, label]) => [key, label, key === 'gtPuC' && parts.gtShape !== 0 ? merged(PICKUP_NAMES) : PICKUP_NAMES]);
}
