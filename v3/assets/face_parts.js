/*
 * =====================================================================
 *  assets/face_parts.js — アビーコレクションの項目の定義と、顔の平らな部品（face.php）
 * =====================================================================
 *  「整数だけのデータ → SVG の文字列」に変える。DOM も three.js も使わないので node からも読める（tests/face.test.js）。
 *  SVG は眉・目・鼻・口・ひげ・ほほ・ほくろだけの透明な絵で、assets/face_model.js が頭の前面に貼る。
 *  文字列に入るのは、この中の固定の文字と、範囲に収めた整数から作った値だけ（外から来た文字列は入らない）。
 *  塗りは平ら（グラデーション・つや・影なし）。歯は描かない。
 * ===================================================================== */
(function (root) {
  'use strict';

  // 項目と範囲 [最小, 最大, 初期値]。lib/face.php の FACE_FIELDS と同じ（tests/face.php が比べる）。JSON の書き方のまま直す
  const FIELDS = {
    "shape": [0, 7, 0], "skin": [0, 7, 1], "hairFront": [0, 32, 3], "hairBack": [0, 25, 0], "hairColor": [0, 16, 1], "dye": [0, 3, 0], "dyeColor": [0, 16, 4],
    "brow": [0, 11, 1], "browColor": [0, 16, 1], "browY": [-4, 4, 0], "browGap": [-4, 4, 0], "browSize": [-4, 4, 0], "browRot": [-4, 4, 0], "browStretch": [-3, 3, 0],
    "eye": [0, 63, 0], "eyeColor": [0, 6, 0], "eyeY": [-4, 4, 0], "eyeGap": [-4, 4, 0], "eyeSize": [-4, 4, 0], "eyeRot": [-4, 4, 0], "eyeStretch": [-3, 3, 0],
    "nose": [0, 11, 1], "noseY": [-4, 4, 0], "noseSize": [-4, 4, 0],
    "mouth": [0, 27, 0], "mouthColor": [0, 5, 0], "mouthY": [-4, 4, 0], "mouthSize": [-4, 4, 0], "mouthStretch": [-3, 3, 0],
    "beard": [0, 5, 0], "beardColor": [0, 16, 1], "beardY": [-4, 4, 0], "beardSize": [-4, 4, 0],
    "glasses": [0, 7, 0], "glassesColor": [0, 7, 0], "lens": [0, 2, 0], "glassesY": [-4, 4, 0], "glassesSize": [-4, 4, 0],
    "mole": [0, 3, 0], "moleX": [-12, 12, 6], "moleY": [-12, 12, 2], "moleSize": [-4, 4, 0],
    "cheek": [0, 5, 0],
    "top": [0, 27, 0], "topColor": [0, 11, 5], "bottom": [0, 12, 0], "bottomColor": [0, 11, 4], "shoe": [0, 7, 0], "shoeColor": [0, 11, 0], "hat": [0, 7, 0], "hatColor": [0, 12, 3],
    "like1": [0, 19, 0], "like2": [0, 19, 0], "like3": [0, 19, 0],
    "gtShape": [0, 24, 0], "gtColor": [0, 50, 3], "gtBack": [0, 51, 0], "gtGuard": [0, 5, 2], "gtGuardColor": [0, 23, 2], "gtNeck": [0, 16, 0], "gtHead": [0, 61, 0], "gtWood": [0, 77, 0],
    "gtGrain": [0, 29, 0], "gtNeckGrain": [0, 3, 2], "gtBoardGrain": [0, 3, 2], "gtNeckFinish": [0, 3, 0], "gtBodyFinish": [0, 3, 0], "gtGrainDepth": [0, 3, 1], "gtGrainBody": [0, 1, 1], "gtGrainHead": [0, 1, 0], "gtHotei": [0, 1, 0], "gtMetallic": [0, 2, 0], "gtAge": [0, 5, 0], "gtArm": [0, 20, 0], "gtLine": [0, 1, 0], "gtMetal": [0, 4, 0], "gtTail": [0, 5, 0], "gtBind": [0, 59, 0], "gtBindBody": [0, 1, 1], "gtBindHead": [0, 1, 0], "gtInlay": [0, 7, 1], "gtInlayColor": [0, 5, 0], "gtFret": [0, 5, 0], "gtFHole": [0, 1, 0], "gtLid": [0, 1, 0], "gtPuF": [0, 11, 0], "gtPuC": [0, 11, 0], "gtPuR": [0, 11, 0], "gtPuColor": [0, 12, 0], "gtPuColorC": [0, 12, 0], "gtPuColorR": [0, 12, 0], "gtPuRing": [0, 8, 0], "gtPeg": [0, 8, 0], "gtPegButton": [0, 7, 0], "gtPegColor": [0, 9, 0], "gtKnob": [0, 26, 0], "gtKnobs": [0, 28901801, 0], "gtKnobColor": [0, 17, 0], "gtKnobColors": [0, 18400817, 0], "gtTip": [0, 9, 0], "gtTips": [0, 9513, 0], "gtScrewColor": [0, 16515072, 0], "gtFit": [0, 15650, 0], "gtOff": [0, 31, 0], "gtTone": [0, 221337237, 0],
    "baShape": [0, 13, 0], "baColor": [0, 50, 4], "baGuard": [0, 5, 2], "baGuardColor": [0, 23, 1], "baNeck": [0, 16, 1], "baHead": [0, 61, 0], "baWood": [0, 77, 0],
    "baGrain": [0, 29, 0], "baNeckGrain": [0, 3, 2], "baBoardGrain": [0, 3, 2], "baNeckFinish": [0, 3, 0], "baBodyFinish": [0, 3, 0], "baGrainDepth": [0, 3, 1], "baGrainBody": [0, 1, 1], "baGrainHead": [0, 1, 0], "baHotei": [0, 1, 0], "baMetallic": [0, 2, 0], "baAge": [0, 5, 0], "baLine": [0, 1, 0], "baMetal": [0, 4, 0], "baBind": [0, 59, 0], "baBindBody": [0, 1, 1], "baBindHead": [0, 1, 0], "baInlay": [0, 7, 1], "baInlayColor": [0, 5, 0], "baFret": [0, 5, 0], "baFHole": [0, 1, 0], "baPuF": [0, 6, 0], "baPuR": [0, 6, 0], "baPuColor": [0, 6, 0], "baPuColorR": [0, 7, 0], "baFence": [0, 1, 0], "baWrap": [0, 1, 0], "baRest": [0, 1, 0], "baPeg": [0, 4, 0], "baPegButton": [0, 4, 0], "baPegColor": [0, 9, 0], "baKnob": [0, 26, 0], "baKnobs": [0, 28901801, 0], "baKnobColor": [0, 17, 0], "baKnobColors": [0, 18400817, 0], "baTip": [0, 9, 0], "baScrewColor": [0, 16515072, 0], "baFit": [0, 5456, 0], "baOff": [0, 31, 0], "baTone": [0, 221337237, 0],
    "kbShape": [0, 5, 0], "kbColor": [0, 11, 0], "kbPanel": [0, 11, 0], "kbStand": [0, 2, 0]
  };

  const LINE_W = 2.2;
  /** 楽器の色。最後の2つは木の色と、中央から外へ濃くなる色（サンバースト） */
  const INSTRUMENT_COLORS = ['#2b2b30', '#f4f2ee', '#f0dfb4', '#d13f3c', '#2f5fae', '#7fc4e3', '#4f9a63', '#f1c232', '#ea8fb2', '#8a62c0', '#b9783f', '#e0912f', '#96101f', '#2a7093', '#e0671f', '#ec7a14', '#6e1620', '#d7edf7', '#dfc27e', '#cbb08c', '#c99038', '#5a6a70', '#1f6288', '#cb6468', '#5a68b0',
    '#d9ae72', '#85381a', '#6b4a30', '#4a2a22', '#e6cd7a', '#a00212', // 25〜30 は NECK_COLORS と同じ色（メイプル、マホガニー、ウォルナット、ローズウッド、TVイエロー、チェリー）
    '#2c4a63', // 31 は藍と木の色が混ざる染め
    '#1a8f7b', // 32 ターコイズ
    '#50c878', // 33 エメラルドグリーン
    '#2f524c', // 34 シャーウッドグリーン
    '#93ccb8', // 35 シーフォーム
    '#eaa61c', // 36 2トーンサンバースト
    '#e8a050', // 37 フェイデッドバースト
    '#e23c08', // 38 グレッチオレンジ
    '#ff7a3a', // 39 ファイヤーグロー
    '#12458f', // 40 ブルーバースト
    '#16247a', // 41 コバルトバースト
    '#527cac', // 42 ブルーベリーバースト
    '#c6d4ea', // 43 ブルーミスト
    '#f4c8ce', // 44 ピンクミスト
    '#f3e1ce', // 45 イエローミスト
    '#ead9b2', '#e1c49e', '#d09a52', '#bd8a5e', // 46〜49 は工房の胴の木（白木、アルダーの淡色（パシフィカの実物の写真に合わせた）、飴色、アルダーの濃色）
    '#80a1bd']; // 50 アイスブルー。実物の写真に合わせた色で、メタリック薄と合わせるとフェンダーのアイスブルーメタリックになる
  // 木目（gtGrain・baGrain）: 0 なし, 1 虎杢, 2 ナチュラル（柾目）, 3 板目, 4 キルト, 5 バーズアイ, 6 波杢, 7 縮み杢, 8 斑杢, 9 さざ波杢, 10 白縞虎杢, 11 大虎杢, 12 布袋柄, 13 淡虎杢, 14・15 アルダー, 16・17 アッシュ, 18・19 メイプル, 20 マホガニー板目, 21 ウォルナット板目, 22 ローズウッド板目, 23 マホガニー柾目, 24 ウォルナット柾目, 25 ローズウッド柾目, 26 アッシュ大板目, 27 アッシュ細柾目, 28 メイプル太柾目, 29 メイプル細板目（6〜11 は染めて光る杢）。濃さ（GrainDepth）: 0 薄め, 1 標準, 2 濃いめ, 3 極薄
  // Hotei（布袋柄）は木目に重ねる白黒の線。前は木目の 12 番だったので、12 は Hotei へ移す
  // NeckGrain（ネックとヘッド）・BoardGrain（指板）は木目の濃さ: 0 なし, 1〜3 = GRAIN_DEPTHS の 0〜2。楽器シミュレーターだけで使う
  // NeckFinish（ネックと、塗ってある指板の塗装）: 0 形ごとの標準（guitar_rules.js の neckFinishOf）, 1 グロス, 2 サテン, 3 オイル。楽器シミュレーターだけで使う
  // BodyFinish（ボディと、ボディの色のヘッド）: 0 形ごとの標準（bodyFinishOf）, 1 グロス, 2 サテン, 3 マット
  /*
   * 付け替えられる部品（楽器シミュレーターだけで使う。描き方は guitar_choice.js）。0 はどれも形ごとの標準
   * gtPeg（ペグの裏の形）: 1 クルーソン, 2 密閉, 3 グローバー, 4 PRS, 5 ロック式, 6 歯車の見えるロック式, 7 オープンバック, 8 ギアレス。baPeg: 1 オープンギア, 2 密閉, 3 軽量, 4 軽量のオープンギア
   * gtPegButton（つまみ）: 1 楕円, 2 キーストーン, 3 半月, 4 インペリアル, 5 角, 6 台形, 7 豆の形。baPegButton: 1 クローバー, 2 蝶, 3 Y, 4 丸
   * PegColor: 1 パーツの色, 2 白, 3 アイボリー, 4 黒, 5 琥珀, 6 エボニー, 7 銀, 8 金
   * Knob: 1 なし, 2 ストラト, 3 ウィッチハット, 4 トップハット, 5 トップハット（金属の円板）, 6 スピード, 7 透明, 8 花形, 9 ドーム, 10 平らな金属, 11 アバロン, 12 木, 13 チキンヘッド, 14 透明の12面, 15 サイコロの目 1, 16 ガイコツ, 17 アビー（文字の A）, 18〜22 サイコロの目 2〜6, 23 2段, 24 つば付きの金属, 25 溝入りスピード, 26 ベル
   * KnobColor: 1 黒, 2 白, 3 アイボリー, 4 金, 5 銀, 6 琥珀, 7 赤, 8 茶, 9 青, 10 ミント, 11 オイルスリック, 12 緑, 13 黄, 14 オレンジ, 15 ピンク, 16 紫, 17 ブラックニッケル。Tip（スイッチの先）: 1 なし, 2 黒, 3 白, 4 アイボリー, 5 琥珀, 6 赤, 7 銀, 8 金, 9 オイルスリック。KnobColors・gtTips は、場所ごとに替えた色（guitar_choice.js の spotAt）。ScrewColor（部品を留めるネジ）: 部品ごとの 0 パーツと同じ, 1 銀, 2 金, 3 黒, 4 オイルスリック, 5 白 をまとめた番号（guitar_screws.js）。
   * Tone（音だけに効く、ボディの木・弦の種類・弦の太さ）: 10進数の1桁ずつにまとめた番号（instrument_sound.js の TONES）。見た目は変わらない
   * Fit（ブリッジ・ピン・ナット・板・ヘッドの形）: 10進数の1桁ずつにまとめた番号。1の位から Bridge・Pin・Nut・Plate・HeadShape（guitar_choice.js の FITS）。保存する文字列を短くするため、部品を足すときは次の桁を使う。
   * Off（付けない部品）: 2進数の1桁ずつにまとめた番号。1の位から Peg・Bridge・String・Pin・Guard（instrument_stage.js の OFF）。楽器シミュレーターだけで使う
   * Bridge（ベースだけ）: 1 ビンテージ, 2 バダス, 3 ハイマス, 4 ブロック, 5 バビッツ, 6 独立型。Pin: 1 フェンダー, 2 ギブソン, 3 大型, 4 シャーラー, 5 ダンロップ。Nut: 1 白, 2 牛骨, 3 黒, 4 真ちゅう, 5 ローラー, 6 ロック式（5・6 はエレキギターだけ）。Plate（ネックを留める板）: 1 四角, 2 曲線, 3 3点止め, 4 座金, 5 Aロゴ
   */
  const KNOB_NONE = 1;
  const TIP_NONE = 1;
  // GrainBody・GrainHead、BindBody・BindHead は、選んだ木目とバインディングをボディ・ヘッドに付けるか
  /*
   * バインディング（gtBind・baBind）: 0 なし。ほかは 種類 × 10 + 色。種類と色を1つの番号にまとめ、保存する文字列を長くしない
   * 種類: 0 一重, 1 二重線（ES-345 の白・黒・白）, 2 多層（レスポール・カスタム）, 3 点線（リッケンバッカー 660）, 4 ヘリンボーン, 5 サイド（胴の側面だけ。表の角のすぐ下を回る）
   * 色: 1 白, 2 クリーム, 3 黒, 4 飴色, 5 べっ甲, 6 赤, 7 ゴールドラメ, 8 アバロン, 9 木
   */
  const BIND_COLORS = [null, '#ffffff', '#f1e3bd', '#1b1b20', '#e3b668', '#4a2412', '#a01c1e', '#c98a2c', '#8f9a86', '#dba45c'];
  const bindOf = (v) => ({ color: v % 10, type: Math.floor(v / 10) });
  const NATURAL_GRAIN = 2;
  const WOOD_GRAINS = [2, 3, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29]; // 胴の表だけでなく、裏とネックにも出る木目
  // 指板のインレイ（gtInlay・baInlay）: 0 なし, 1 ドット, 2 台形, 3 ブロック, 4 半円, 5 シャークフィン, 6 ダイヤ, 7 バード。色（InlayColor）: 0 白, 1 黒, 2 クリーム, 3 ホワイトパール, 4 オーロラパール, 5 金
  const GRAIN_DEPTHS = [0.55, 1, 1.5, 0.28]; // 薄め、普通、濃いめ、極薄。保存は番号なので末尾に足す
  // ネックの色（gtWood・baWood）。0 は形ごとの標準、木の後ろに塗装が続く
  const NECK_WOODS = ['#d9ae72', '#bc7b44', '#85381a', '#6b4a30', '#4a2a22']; // メイプル、ナチュラル、マホガニー、ウォルナット、ローズウッド
  const NECK_NATURALS = ['#dca366', '#965a2e']; // 明るめと暗めのナチュラル。保存は番号なので末尾に置く
  // 指板の色（gtNeck・baNeck）。4 から後ろはローステッドメイプル、ライトナチュラル、ダークナチュラル、パーフェロー、エボニー
  const BOARD_COLORS = ['#d9ae72', '#4f332a', '#ebd2a7', '#5a4a42', '#a8703f', '#dca366', '#965a2e', '#7c5233', '#241d1b'];
  // ヘッドの色（gtHead・baHead）の 4 から後ろは木の色。NECK_COLORS の番号
  const HEAD_WOODS = [1, 2, 9, 10, 3, 4, 5];
  const NECK_COLORS = [null, ...NECK_WOODS, '#e6cd7a', '#a00212', '#1f1c22', ...NECK_NATURALS, null, '#f4f2ee', '#c8322f', '#2a579f', '#7ac0e0', '#4a925d', '#de661e', '#e88aae', '#855dbb', '#e1c49e']; // TVイエロー、チェリー、黒。11 はボディの色。12 からは白・赤・青・水色・緑・オレンジ・ピンク・紫。20 は木（INSTRUMENT_COLORS の 47 と同じ色）
  // ネックとヘッドには、胴の色もそのまま塗れる。gtWood は NECK_PICK + 胴の色の番号、gtHead は HEAD_PICK + 胴の色の番号（保存する文字列を長くしないように2桁まで）
  const NECK_PICK = NECK_COLORS.length;
  const HEAD_PICK = 4 + HEAD_WOODS.length;
  // 番号を保存しているので、間に挟んだ木の番号（71〜76）が動かないよう、50 から後ろの胴の色は木の後ろに続ける
  const FIRST_PAINTS = 50;
  NECK_COLORS.push(...INSTRUMENT_COLORS.slice(0, FIRST_PAINTS));
  // その後ろは、胴にだけあった木のネック（アルダー3色、アッシュ3色）。指板（gtNeck の 9 から）には、マホガニーとウォルナットも続ける
  const NECK_WOOD_PICK = NECK_COLORS.length;
  const BODY_ONLY_WOODS = [19, 47, 49, 25, 46, 48].map((i) => INSTRUMENT_COLORS[i]);
  NECK_COLORS.push(...BODY_ONLY_WOODS, ...INSTRUMENT_COLORS.slice(FIRST_PAINTS));
  BOARD_COLORS.push(...BODY_ONLY_WOODS, INSTRUMENT_COLORS[26], INSTRUMENT_COLORS[27]);
  /*
   * 形ごとに合う楽器の初期値（形を選んだときに画面が入れる。利用者が自分で変えた項目は入れ替えない）。
   * gt の形: 0 ダブルカット, 1 薄型の片側カット, 2 厚型の片側カット, 3 左右がずれた形, 4 小さめのずれた形, 5 箱に近い中空, 6 とがった2本角,
   *          7 V 型, 8 角ばった変形, 9 丸みのあるダブルカット, 10 アコースティック, 11 短い角, 12 ナッシュビル, 13 角の細いダブルカット,
   *          14 ムスタング, 15 パシフィカ, 16〜19 リッケンバッカー（330, 360, 620, 660）, 20 ヘッドの無い形（ドナー HLX-500）, 21・22 レスポール・スペシャル（片側、ダブルカッタウェイ）, 23 ホワイトファルコン, 24 テネシーローズ
   * ba の形: 0 ダブルカット, 1 左右がずれた形, 2 大きなピックガード, 3 バイオリン型, 4 長い角の5弦, 5 角ばった変形, 6 曲線の形, 7 角の丸いダブルカット
   */
  /*
   * ブリッジ一式（項目の名前は gtArm のまま）。0 形の固定の駒（アームなし）, 1 ビグスビー, 2 形に合う揺れるブリッジ（レスポールなどはフロイドローズ型）,
   * 3 フロイドローズ, 4 テレの6連サドル, 5 チューンOマチック, 6 ラップアラウンド,
   * 7 ムスタング型, 8 ロッキングバーブリッジ（丸棒。グレッチはビグスビーと組）, 9 バーブリッジA（段の付いたストップテール）, 10 マエストロ, 11 バーブリッジB（一体の金属）,
   * 12 トラピーズ, 13 裏通し, 14 ショートヴァイブローラ, 15 V プレート, 16 TP-6, 17 レストレム, 18 サイドウェイ, 19 フリクエンセーター, 20 リッケンバッカーの R 型（12 からは guitar_tail_parts.js の TAIL）。
   * 形ごとに、実物か現実的な改造で付けられるものだけ。先頭がその形の標準。lib/face.php の FACE_BRIDGES と同じ
   */
  const BRIDGES = [
    [2, 0, 1, 3, 11, 8], [0, 4, 1, 2, 3, 11, 8], [0, 6, 9, 11, 8, 12, 13, 16, 17, 1, 10, 14, 2], [2, 7, 0, 5, 8, 1, 11, 9], [0], [0, 6, 9, 11, 8, 12, 19, 16, 17, 1, 10, 14, 18, 2], [0, 6, 9, 11, 8, 12, 13, 16, 17, 1, 10, 14, 18, 2],
    [0, 6, 9, 11, 8, 13, 15, 16, 17, 1, 10, 2], [0, 6, 9, 11, 8, 13, 16, 17, 1, 2], [2, 0, 9, 11, 8, 5, 13, 16, 1, 3], [0], [0, 6, 9, 11, 8, 12, 13, 16, 17, 1, 10, 14], [1, 0, 12, 19, 8], [2, 0, 3, 11, 8],
    [7, 0, 4, 5, 8, 1, 11], [2, 0, 1, 3, 11, 8], [0, 12], [0, 12], [0, 12], [0, 20], [0], [6, 0, 9, 11, 8], [6, 0, 9, 11, 8], [1, 0, 12, 19, 8], [8, 1, 0, 12, 19],
  ];
  /** アームの付くブリッジか。ジャズマスター（3）とムスタング（14）は、駒だけを替えても後ろの揺れる弦留めを残す */
  const hasArm = (p) => [1, 2, 3, 7, 10, 14, 17, 18].includes(p.gtArm) || (p.gtArm === 5 && [3, 14].includes(p.gtShape)) || (p.gtArm === 8 && [3, 12, 14, 23, 24].includes(p.gtShape));
  /** コレクションでアームを付けるときのブリッジ */
  const armBridge = (shape) => [2, 7, 1].find((v) => BRIDGES[shape].includes(v)) || 0;
  /** 5弦のベース（8〜11）の、もとの4弦の形。標準の色や部品は4弦と同じ */
  const BASE_BA = [0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 6, 12, 13];
  const SHAPE_DEFAULTS = {
    gt: [2, 1, 1, 2, 2, 1, 2, 2, 2, 0, 2, 2, 1, 0, 2, 2, 2, 2, 2, 2, 0, 2, 2, 1, 1].map((Guard, i) => ({ Guard, Arm: { 0: 2, 3: 2, 9: 2, 12: 1, 13: 2, 14: 7, 15: 2, 21: 6, 22: 6, 23: 1, 24: 8 }[i] || 0, Line: 0, Head: i === 10 ? 10 : [2, 5, 6, 7, 8, 9, 11, 13, 21, 22].includes(i) ? 2 : [12, 16, 17, 18, 19, 23, 24].includes(i) ? 1 : 0, Neck: [12, 20, 23].includes(i) ? 8 : i && i !== 4 ? 1 : 0, Metal: { 9: 2, 12: 1, 13: 2, 20: 2, 23: 1 }[i] || 0, Color: [11, 3, 15, 0, 3, 3, 0, 30, 10, 6, 10, 13, 14, 4, 17, 4, 39, 2, 0, 39, 25, 29, 1, 1, 0][i], GuardColor: { 14: 13, 15: 0, 16: 0, 17: 0, 18: 0, 19: 20, 0: 0, 1: 0, 3: 0, 5: 1, 6: 1, 7: 0, 8: 0, 9: 1, 10: 15, 12: 22, 21: 1, 22: 1, 23: 20, 24: 23 }[i] ?? 2, Grain: { 5: 2, 7: 2, 8: 2, 9: 10, 17: 2, 20: 2 }[i] ?? 0, GrainHead: i === 17 ? 1 : 0, Wood: { 9: 8, 10: 3, 11: 11, 12: 11, 16: 11, 18: 11, 19: 11, 20: 2, 21: 11, 22: 11, 23: 11, 24: 11 }[i] || 0, Bind: { 2: 2, 5: 2, 9: 2, 10: 3, 11: 2, 12: 1, 13: 1, 17: 1, 18: 1, 19: 31, 23: 27, 24: 2 }[i] || 0, BindBody: [11, 13].includes(i) ? 0 : 1, BindHead: [11, 12, 13, 23].includes(i) ? 1 : 0, Inlay: { 2: 2, 4: 0, 6: 2, 9: 7, 11: 0, 12: 4, 13: 5, 17: 5, 18: 5, 19: 5, 23: 4, 24: 4 }[i] ?? 1, InlayColor: i === 9 ? 4 : i > 22 ? 3 : i === 0 ? 1 : 0, FHole: [5, 12, 16, 17, 23, 24].includes(i) ? 1 : 0, PuF: { 9: 3, 11: 3 }[i] ?? 0, PuC: 0, PuR: { 9: 3, 11: 3 }[i] ?? 0, PuColor: i === 9 ? 2 : 0, PuRing: i === 9 ? 1 : 0, Back: i === 9 ? 29 : 0 })),
    ba: BASE_BA.map((i) => ({ Guard: [2, 2, 2, 1, 0, 1, 0, 2][i] ?? 2, Line: 0, Head: i === 6 || i > 11 ? 1 : i === 7 ? 2 : 0, Neck: 1, Metal: i === 6 ? 2 : 0, Color: [11, 18, 0, 4, 4, 4, 12, 1][i] ?? (i === 13 ? 39 : 0), GuardColor: [12, 1, 1, 1, 1, 1, 1, 1][i] ?? 0, Grain: { 1: 2, 6: 1 }[i] ?? 0, GrainHead: 0, Wood: i > 11 ? 11 : 0, Bind: { 3: 2, 12: 1, 13: 31 }[i] || 0, BindBody: 1, BindHead: 0, Inlay: { 3: 0, 4: 0, 5: 0, 12: 5, 13: 5 }[i] ?? 1, InlayColor: 0, FHole: 0 })),
  };
  SHAPE_DEFAULTS.gt[9].Bind = 0; // PRS は選んだときはバインディングなし。前に保存した楽器は下の normalize でクリームのまま
  Object.assign(SHAPE_DEFAULTS.gt[11], { Bind: 52, BindBody: 1 }); // レブスターは側面にクリーム。前に保存した楽器は下の normalize でヘッドだけのまま
  const ACOUSTIC = 10; // gtShape。アームとラインは付けられない
  /*
   * top: 0 Tシャツ, 1 スウェット, 2 シャツ, 3 ジャケット, 4 しま, 5 パーカー, 6 ポロシャツ, 7 ベスト, 8 稲妻, 9 セーラー, 10 ポケット付き, 11 ふちの色が違うTシャツ,
   *      12 縄編み, 13 タートルネック, 14 カーディガン, 15 長いカーディガン, 16 テーラードジャケット, 17 半袖のワンピース, 18 シャツのワンピース, 19 ジャンパースカート,
   *      20 肩の落ちた大きなシャツ, 21 左右で丈の違う上着, 22 高いえりの短い上着, 23 ツイード風の上着, 24 リボンのブラウス, 25 リブの半袖ニット,
   *      26 袖の色が違うTシャツ, 27 丸い絵のTシャツ
   * bottom: 0 パンツ, 1 短いパンツ, 2 太いパンツ, 3 スカート, 4 格子, 5 長いスカート, 6 短いスカート, 7 短いひだのスカート, 8 短い台形のスカート,
   *         9 ひだの入った太いパンツ, 10 すそが広がる細身のスカート, 11 細かいひだのスカート, 12 折り目のある細いパンツ
   */
  const DRESSES = [17, 18, 19]; // top。下（bottom）は使わない
  const VIOLIN = 3;    // baShape。ラインは付けられない
  // f字孔を付け外しできる形（実物にf字孔のある型があるもの）。lib/face.php の FACE_F_HOLES と同じ
  // ピックアップを選べる形（lib/face.php の FACE_PICKUP_GT と同じ）。gtPuF・gtPuC・gtPuR（フロント・センター・リア）: 0 形のまま, 1 なし, 2 シングル, 3 ハム, 4 P90, 5 フィルタートロン, 6 シングルサイズのハム, 7 ワイドレンジ, 8 ジャガー, 9 P-90 ドッグイヤー, 10 ジャズマスター, 11 カバー付きシングル
  // gtPuColor（選んだピックアップの色）: 0 種類ごとの標準, 1 金属カバー, 2 黒, 3 ゼブラ, 4 白, 5 クリーム, 6 オイルスリック。カバー付きシングルだけ: 8 ベージュ, 9 赤, 10 青, 11 金, 12 銀。位置ごとの 7 は種類ごとの標準
  const PICKUP_SHAPES = [0, 1, 2, 3, 6, 7, 8, 9, 11, 13, 14, 15, 21, 22];
  // gtPuRing（ピックアップの土台の色）: 0 形のまま, 1 黒, 2 クリーム, 3 白, 4 パーツの色, 5 金, 6 銀, 7 なし, 8 オイルスリック。
  // 土台が元からある形（枠・台座）か、土台が付く種類（ハム・P90・フィルタートロン）を選んだときだけ持つ
  const PICKUP_RING_SHAPES = [2, 5, 6, 7, 8, 9, 11, 12, 13, 15, 23, 24];
  const PICKUP_RING_TYPES = [3, 4, 5];
  const hasPickupRing = (p) => PICKUP_RING_SHAPES.includes(p.gtShape) || [p.gtPuF, p.gtPuC, p.gtPuR].some((v) => PICKUP_RING_TYPES.includes(v));
  // 枠を外せない形（中空・セミアコ: ES-335、グレッチ）。gtPuRing の「なし」を選べない。lib/face.php の FACE_FIXED_RING_GT と同じ
  const FIXED_RING_SHAPES = [5, 12, 23, 24];
  // ベースでピックアップを選べる形（lib/face.php の FACE_PICKUP_BA と同じ）。baPuF・baPuR（フロント・リア）: 0 形のまま, 1 なし, 2 スプリット, 3 シングル, 4 ハム, 5 ソープバー, 6 メタルフレーム
  // baPuColor（選んだピックアップの色）: gtPuColor と同じ番号。3 は使わない
  const PICKUP_SHAPES_BA = [0, 1, 2, 6, 7, 8, 9, 10, 11];
  // 装備。baFence = ピックアップフェンス（付けられる形だけ。lib/face.php の FACE_FENCE_BA と同じ）、baWrap = フレットラップ、baRest = 黒いフィンガーレスト（木のものが元から付く ’51 では持たない）
  const FENCE_SHAPES = [0, 1, 8, 9];
  const hasWoodRest = (p) => p.baShape === 0 && p.baGuard === 4;
  const LID_GT = [0]; // 裏蓋（gtLid）を付け外しできる gtShape。lib/face.php の FACE_LID_GT と同じ
  const F_HOLES = { gtShape: [0, 1, 2, 5, 9, 12, 16, 17, 23, 24], baShape: [0, 1, 8, 9] };
  const HEADLESS_GT = [20]; // ヘッドの無い gtShape。ヘッドの色・木目・バインディングを選ばせない
  // ピックガードの大小を選べない形。値は「あり」の番号（0 は付けられない）。ほかの番号は「あり」にそろえる。lib/face.php の FACE_GUARD_ONLY と同じ
  const GUARD_ONLY = { gt: { 8: 2, 10: 2, 12: 1, 13: 0, 14: 2, 15: 2, 16: 2, 17: 2, 18: 2, 19: 2, 20: 0, 21: 2, 22: 2, 23: 1, 24: 1 }, ba: { 0: 2, 1: 2, 6: 0, 8: 2, 9: 2, 11: 0, 12: 2, 13: 2 } };
  // 「なし・小・大」に加えて選べるピックガード（4 と 5）。テレキャスター 4 = カスタム、ジャズマスター 4 = プリセットなし、ドレッドノート 4 = ハミングバード・5 = ダブ、ムスタング 4 = 現行型・5 = スイッチなし、プレシジョンベース 4 = 51年型。
  // ほかの形では「あり」にそろえる。形は guitar_shapes.js の variants、lib/face.php の FACE_GUARD_EXTRA と同じ
  const GUARD_EXTRA = { gt: { 1: [4], 3: [4], 10: [4, 5], 14: [4, 5] }, ba: { 0: [4] } };
  const GUARD_LARGE = 2;
  /** その形で選べるピックガードの番号。空なら付けられない */
  const guardsOf = (pre, shape) => {
    const only = GUARD_ONLY[pre][shape];
    return only === 0 ? [] : [0, ...(only ? [only] : [1, GUARD_LARGE]), ...(GUARD_EXTRA[pre][shape] || [])];
  };
  /** ピックガードを、その形で選べる番号にそろえる */
  const fitGuard = (pre, shape, guard) => (!guard || guardsOf(pre, shape).includes(guard) ? guard : GUARD_ONLY[pre][shape] ?? GUARD_LARGE);
  // 4 と 5 のピックガードの標準の色（黒、縁のないべっ甲）。ほかは形ごとの色
  const EXTRA_COLORS = { gt: { 1: 1, 10: 15 }, ba: { 0: 1 } };
  const guardColorOf = (pre, shape, guard) => (guard > GUARD_LARGE && EXTRA_COLORS[pre][shape]) || SHAPE_DEFAULTS[pre][shape].GuardColor;
  /** 選んだ項目を、ほかの形へも引き継ぐか。4 と 5 のピックガードは形ごとの型なので引き継がない */
  const carries = (key, value) => !(key.endsWith('Guard') && value > GUARD_LARGE);
  /** 色が標準のままで、自分で選んでいないか */
  const plainGuard = (p, pre, touched) => !touched.has(`${pre}GuardColor`) && p[`${pre}GuardColor`] === guardColorOf(pre, p[`${pre}Shape`], p[`${pre}Guard`]);
  /** 項目を変えた後の next を整える。4 と 5 は形ごとに別の型なので、ほかの形へ引き継がない。標準のままの色は、型に合わせて変える */
  const settleGuard = (next, before, changes, touched) => {
    for (const pre of ['gt', 'ba']) {
      const [shape, guard, color] = ['Shape', 'Guard', 'GuardColor'].map((name) => pre + name);
      if (next[shape] !== before[shape]) {
        if (changes[guard] === undefined && next[guard] > GUARD_LARGE) next[guard] = SHAPE_DEFAULTS[pre][next[shape]].Guard;
      } else if (changes[guard] !== undefined && changes[color] === undefined && plainGuard(before, pre, touched)) next[color] = guardColorOf(pre, next[shape], next[guard]);
    }
    return next;
  };
  // まだ描き直していない形と、やめたピックガード（3 = 斜め）。選べず、保存もできない（描き直したら、ここから外す）。lib/face.php の FACE_HIDDEN と同じ
  const BIND_HEAD_CREAM = [2, 5, 6, 7, 8, 11]; // 前に保存したヘッドだけのバインディングがクリームの gtShape。ほかは白
  const HIDDEN_SHAPES = { gtShape: [4], baShape: [3, 4, 5], gtGuard: [3], baGuard: [3] };
  /* 短すぎて染め分けられない髪。前髪と後ろ髪の両方がここに入るときは、染め方を「なし」にする */
  const SHORT_FRONTS = [0, 1];
  const SHORT_BACKS = [0, 1, 21];
  const dyeable = (p) => !(SHORT_FRONTS.includes(p.hairFront) && SHORT_BACKS.includes(p.hairBack));
  /** よくある髪型 [前髪, 後ろ髪]。マッシュ、センター分け、スパイラル、そのほかの順 */
  const HAIR_STYLES = [
    [21, 17], [22, 18], [23, 17], [24, 19],
    [25, 20], [26, 22], [27, 21], [28, 20],
    [29, 23], [30, 24], [31, 23], [32, 25],
    [3, 0], [1, 0], [6, 2], [5, 9],
  ];
  const SKINS = ['#ffe3c6', '#ffd6ae', '#f8c493', '#eaac7b', '#d49362', '#b4764a', '#8c5938', '#6b432d'];
  const HAIRS = ['#2f2825', '#4f3729', '#7b4f2f', '#b98749', '#e4bd6e', '#b5513a', '#9b9ba2', '#e9e4da', '#4a699c', '#da7f9c',
    '#8d8074', '#c6a481', '#b92f3a', '#e8782c', '#46835f', '#7a54a6', '#232b47'];
  const EYES = ['#2b201d', '#6b4127', '#8a6a2c', '#35704f', '#35629c', '#636a7a', '#7e3350'];
  const MOUTHS = ['#9c4436', '#cf3f48', '#de6a85', '#d96d48', '#8c2d45', '#73402f'];
  const GLASSES = ['#2f2a29', '#7c5130', '#bd403e', '#39609c', '#bd9334', '#939aa4', '#d3d7de', '#e4f0f2']; // 後ろの2つはシルバーとクリア
  const RIMLESS = 7; // glasses。縁がないのでクリアは選べない
  const SILVER = 6;
  const CLEAR = 7;
  /** 帽子の色: 黒 白 グレー ベージュ 茶 赤 ピンク オレンジ 黄 緑 青 紺 紫 */
  const HATS = ['#35343c', '#f4f2ee', '#9a9aa4', '#e8c77d', '#8a5a3a', '#c4484a', '#e86f92', '#e8822f', '#f4c430', '#5a9457', '#4a86c8', '#3f5286', '#8660ae'];
  /** 帽子の種類ごとの色の初期値（形を選んだときに画面が入れる） */
  const HAT_DEFAULTS = [3, 3, 11, 0, 5, 6, 8, 5];
  const CLOTHES = ['#3b3b42', '#f4f2ee', '#f2e6cc', '#8b939f', '#3b5176', '#6a99c8', '#709a5e', '#c5a478', '#d2534e', '#efb544', '#e794ae', '#8a6dba'];
  /** 靴の色: 茶 黒 白 グレー ベージュ 赤 ピンク 黄 緑 青 紺 紫 */
  const SHOES = ['#55403a', '#35343c', '#f4f2ee', '#9a9aa4', '#d8b98a', '#c4484a', '#e794ae', '#efb544', '#5a9457', '#4a86c8', '#3f5286', '#8a6dba'];
  const COLORS = { shoeColor: SHOES, hatColor: HATS, skin: SKINS, hairColor: HAIRS, browColor: HAIRS, beardColor: HAIRS, eyeColor: EYES, mouthColor: MOUTHS, glassesColor: GLASSES, topColor: CLOTHES, bottomColor: CLOTHES };
  /** 部屋で一時的に使う表情（保存しない） */
  const MOODS = {
    smile: { eye: 55, mouth: 2 },
    surprise: { eye: 47, mouth: 17, browY: -2 },
    // 歌う顔。目と眉は本人のまま、口だけを開ける
    sing1: { sing: 1 },
    sing2: { sing: 2 },
    singShut: { sing: 2, eye: 54 },
    angry: { eye: 25, mouth: 6, brow: 2, browRot: -3 },
    sad: { eye: 16, mouth: 6, browRot: 3 },
    sleep: { eye: 54, mouth: 15 },
    blink: { eye: 54 },
  };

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
      out[key] = Number.isInteger(v) && v >= min && v <= max && !HIDDEN_SHAPES[key]?.includes(v) ? v : def;
    }
    for (const pre of ['gt', 'ba']) {
      const shape = out[`${pre}Shape`];
      if (out[`${pre}Bind`] % 10 === 0) out[`${pre}Bind`] = 0; // 色の無い番号は「なし」
      // フチ・インレイ・f字孔は、項目が無い（前に保存した顔）なら形の初期値にする
      for (const name of ['Bind', 'BindHead', 'Inlay', 'InlayColor', 'FHole']) if (!Number.isInteger(data?.[pre + name])) out[pre + name] = SHAPE_DEFAULTS[pre][shape][name];
      if (pre === 'gt' && [9, 11].includes(shape) && !Number.isInteger(data?.gtBind)) out.gtBind = 2;
      // PRS（gtShape 9）の鳥と虹色は、選んだときの初期値だけ。前に保存した楽器は白いドットのまま（lib/face.php の FACE_INLAYS には入れない）
      if (pre === 'gt' && shape === 9 && !Number.isInteger(data?.gtInlay)) out.gtInlay = 1;
      if (pre === 'gt' && shape === 9 && !Number.isInteger(data?.gtInlayColor)) out.gtInlayColor = 0;
      // バインディングの色がボディとヘッドで共通になる前は、ボディが「なし」でもヘッドに形ごとの色で付いた
      if (!Number.isInteger(data?.[`${pre}BindBody`])) {
        const headOnly = !out[`${pre}Bind`] && out[`${pre}BindHead`];
        if (headOnly) out[`${pre}Bind`] = pre === 'gt' && BIND_HEAD_CREAM.includes(shape) ? 2 : 1;
        out[`${pre}BindBody`] = headOnly ? 0 : Number.isInteger(data?.[`${pre}Bind`]) ? 1 : pre === 'gt' && shape === 11 ? 0 : SHAPE_DEFAULTS[pre][shape].BindBody;
      }
      // 木目が1つの項目になる前の「ナチュラル」を引き継ぐ。杢目も付いていたら杢目を残す
      if (data?.[`${pre}Natural`] === 1 && !out[`${pre}Grain`]) out[`${pre}Grain`] = NATURAL_GRAIN;
      // ヘッドの木目を選べる前は、ナチュラルと板目が木の色のヘッドにも出ていた
      if (!Number.isInteger(data?.[`${pre}GrainHead`])) out[`${pre}GrainHead`] = WOOD_GRAINS.includes(out[`${pre}Grain`]) && (out[`${pre}Head`] === 3 || (!out[`${pre}Head`] && !(pre === 'gt' && shape === ACOUSTIC))) ? 1 : 0;
      if (!F_HOLES[`${pre}Shape`].includes(shape)) out[`${pre}FHole`] = 0;
      if (out[`${pre}Grain`] === 12) [out[`${pre}Hotei`], out[`${pre}Grain`]] = [out[`${pre}GrainBody`], 0];
    }
    if (!PICKUP_SHAPES.includes(out.gtShape)) out.gtPuF = out.gtPuC = out.gtPuR = 0;
    if (!out.gtPuF && !out.gtPuC && !out.gtPuR) out.gtPuColor = out.gtPuColorC = out.gtPuColorR = 0;
    if (!hasPickupRing(out) || (out.gtPuRing === 7 && FIXED_RING_SHAPES.includes(out.gtShape))) out.gtPuRing = 0;
    if (!PICKUP_SHAPES_BA.includes(out.baShape)) out.baPuF = out.baPuR = 0;
    if (!out.baPuF && !out.baPuR) out.baPuColor = out.baPuColorR = 0;
    if (!FENCE_SHAPES.includes(out.baShape)) out.baFence = 0;
    if (hasWoodRest(out)) out.baRest = 0;
    if (out.gtShape === ACOUSTIC) out.gtArm = out.gtLine = 0;
    // その形に付かないブリッジは、揺れるものなら形に合うアームへ、ほかは標準の固定の駒へ
    if (!LID_GT.includes(out.gtShape)) out.gtLid = 0;
    if (!BRIDGES[out.gtShape].includes(out.gtArm)) out.gtArm = out.gtArm ? armBridge(out.gtShape) : 0;
    if (out.baShape === VIOLIN) out.baLine = 0;
    for (const pre of ['gt', 'ba']) out[`${pre}Guard`] = fitGuard(pre, out[`${pre}Shape`], out[`${pre}Guard`]);
    if (!dyeable(out)) out.dye = 0;
    if (!out.glasses) out.lens = 0;
    if (out.glasses === RIMLESS && out.glassesColor === CLEAR) out.glassesColor = SILVER;
    return out;
  }

  const path = (d, fill, stroke = 'none', width = 0, extra = '') =>
    `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
  const line = (d, color, width, extra = '') => path(d, 'none', color, width, extra);
  const ellipse = (cx, cy, rx, ry, fill, extra = '') => `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}"${extra}/>`;
  const circle = (cx, cy, r, fill, extra = '') => ellipse(cx, cy, r, r, fill, extra);
  const edged = (color, width = LINE_W) => ` stroke="${color}" stroke-width="${width}"`;
  /* ----- 目。右目（外側が +x）を原点に描き、左目は鏡写し。s は光の位置を両目で同じ向きにするための符号 ----- */
  const ink = (c) => mix(c, '#120a08', 0.3);
  const EYE_LINE = '#2b1d19';
  const glint = (x, y, r, s) => circle(x * s, y, r, '#fff');
  const oval = (c, rx, ry, y = 0) => ellipse(0, y, rx, ry, ink(c));
  const lash = (d, w = 4) => line(d, EYE_LINE, w);
  const sclera = (rx, ry) => ellipse(0, 0, rx, ry, '#fff', edged(EYE_LINE));

  const EYE_DRAW = [
    (c) => oval(c, 8.5, 12),
    (c, s) => oval(c, 8.5, 12) + glint(-2.6, -5, 3, s),
    (c) => oval(c, 9, 9),
    (c) => oval(c, 5.5, 6),
    (c, s) => oval(c, 5.8, 6.0) + glint(-1.7, -1.9, 1.8, s),
    (c, s) => oval(c, 5.6, 8.0) + glint(-1.6, -2.8, 1.8, s),
    (c, s) => oval(c, 11.5, 13) + glint(-3.5, -5, 4, s) + glint(3.5, 5, 2, s),
    (c, s) => oval(c, 10, 13) + glint(-3, -5, 4, s) + glint(3.5, 1, 2, s) + glint(-2, 6, 1.6, s),
    (c, s) => oval(c, 8.5, 11.5, 1) + glint(-2.6, -4, 2.8, s) + lash('M -7.5 -13.5 Q 0 -17.5 7.5 -13.5', 2.5),
    (c, s) => oval(c, 5.8, 6.2, 1.5) + glint(-1.6, -0.5, 1.6, s) + line('M -6.5 -8 Q 0 -11.5 6.5 -8', '#6f5c55', 2.3),
    (c, s) => oval(c, 8.2, 9.6, 1.5) + glint(-2.3, -2.0, 2.4, s) + lash('M -11 -9.5 C -4 -11.5 4 -11.5 11 -9.5', 4.0),
    (c, s) => oval(c, 8.5, 9.8, 1) + glint(-2.4, -2.5, 2.6, s) + lash('M -10.5 -4 C -4 -10.5 4.5 -10.5 11 -4.5', 3.8),
    (c, s) => oval(c, 8.2, 9.4, 1.5) + glint(-2.4, -1.8, 2.5, s) + lash('M -10.5 -7.5 C -3 -9.5 5 -6 11 -1', 3.8),
    (c, s) => oval(c, 8.2, 9.4, 1.5) + glint(-2.4, -1.8, 2.5, s) + lash('M -10.5 -2.5 C -3 -7 5 -10.5 11 -8.5', 3.8),
    (c, s) => oval(c, 8.6, 9.2, 1) + glint(-2.5, -2.0, 2.5, s) + glint(2.6, 3.6, 1.3, s) + lash('M -10 -5 C -4 -10.5 4 -10.5 10 -5', 2.8),
    (c) => oval(c, 8, 10, 1) + lash('M -10 -7 C -4 -11 5 -12 13 -13'),
    (c) => oval(c, 8, 10, 1) + lash('M -11 -13 C -3 -12 6 -10 12 -5'),
    (c, s) => oval(c, 6.2, 6.8, 1) + glint(-1.8, -1.2, 1.7, s) + lash('M -8.5 -6 C -2 -7.5 5 -4 10 1', 3.2),
    (c, s) => oval(c, 7.2, 7.5, -1) + glint(-2, -3.2, 2.0, s) + line('M -7.5 9 Q 0 12.5 7.5 9', '#6f5c55', 2.3) + line('M -9 -11 Q -1 -13 8 -9', '#6f5c55', 2.3),
    (c, s) => oval(c, 8.5, 12) + glint(-2.6, -5, 2.6, s) + lash('M 6 -9 L 13 -13 M 8 -3 L 15 -4', 3),
    (c, s) => oval(c, 8.5, 11, -1) + glint(-2.6, -5, 2.6, s) + lash('M 4 8 L 8 14 M -2 10 L -2 15 M 8 4 L 14 7', 2.6),
    (c, s) => oval(c, 9.8, 11.4, 0.5) + glint(-3.0, -3.5, 3.2, s) + glint(3.2, 3.0, 1.6, s) + lash('M -11.5 -5.5 C -5 -13 5 -13 12 -6', 4.4),
    (c, s) => oval(c, 8.5, 9.8, 1) + glint(-2.4, -2.5, 2.6, s) + lash('M -10.5 -4 C -4 -10.5 4.5 -10.5 11 -4.5', 3.8) + lash('M 9 -6.5 L 13.5 -11 M 11 -3 L 16 -5.5 M 11 0.5 L 15.5 0.5', 2.4),
    (c, s) => oval(c, 8.2, 9.4, 1.5) + glint(-2.4, -1.8, 2.5, s) + lash('M -10.5 -7.5 C -3 -9.5 5 -6 11 -1', 3.8) + lash('M 9 -3 L 14.5 -3.5 M 10.5 0 L 15 2', 2.4),
    (c) => path('M -10 -2 L 10 -2 C 10 14 -10 14 -10 -2 Z', ink(c)) + lash('M -12 -3 L 12 -3'),
    (c) => path('M -8 -1 L 8 -1 C 8 10 -8 10 -8 -1 Z', ink(c)) + lash('M -13 -2 L 13 -2', 4.6),
    (c, s) => path('M -6.5 -1 L 6.5 -1 C 6.5 7.5 -6.5 7.5 -6.5 -1 Z', ink(c)) + glint(-1.9, 1.5, 1.7, s) + lash('M -9.5 -1.5 L 9.5 -1.5', 3.6),
    (c, s) => path('M -9 -1 L 9 -1 C 9 10 -9 10 -9 -1 Z', ink(c)) + glint(-2.5, 2.5, 1.6, s) + lash('M -11 -1.5 L 11 -1.5', 3.6) + line('M -7 -7.5 Q 0 -10.5 7 -7.5', '#6f5c55', 2.2),
    (c, s) => path('M -10 -2 L 10 1 C 8 11 -8 10 -10 -2 Z', ink(c)) + glint(-2.5, 2.5, 1.7, s) + lash('M -12 -2.5 L 12 1.5', 4.2),
    (c) => path('M -11 -3 L 11 -3 C 11 13 -11 13 -11 -3 Z', '#fff', EYE_LINE, 2.6) + ellipse(0, 2, 5.2, 5.5, ink(c)) + lash('M -13 -3.5 L 13 -3.5', 4.4),
    (c, s) => path('M -12 -3.5 L 12 -3.5 C 12 11 -12 11 -12 -3.5 Z', '#fff', EYE_LINE, 2.5) + ellipse(0, 0.2, 4.0, 4.0, ink(c)) + glint(-1.2, -1.0, 1.2, s) + lash('M -13.5 -4 L 13.5 -4', 4.0),
    (c) => path('M -12 2 C -6 -8 6 -9 13 -5 C 8 6 -5 8 -12 2 Z', ink(c)),
    (c, s) => path('M -12 -2 L 13 -7 L 9 7 L -9 6 Z', ink(c)) + glint(-2, -1, 2.2, s) + lash('M -13 -2 L 15 -7.5', 3.8),
    (c, s) => path('M -13 2 C -5 -8 6 -8 13 -1 C 6 9 -5 9 -13 2 Z', '#fff', EYE_LINE, 2.6) + ellipse(0.5, 0.5, 5.2, 5.8, ink(c)) + glint(-1.6, -1.6, 1.6, s) + lash('M -13.5 1.5 C -5 -8.5 6.5 -8.5 14 -2', 4.2),
    (c) => path('M -13 0 C -5 -4.5 5 -4.5 13 -1 C 5 4.5 -5 4.5 -13 0 Z', '#fff', EYE_LINE, 2.4) + ellipse(0, 0, 4.0, 4.2, ink(c)) + lash('M -13.5 0 C -5 -5 6 -5 14 -1.5', 4.2),
    (c, s) => path('M -12.5 -1.5 L 12.5 -5.5 L 10.5 5.5 L -10.5 5 Z', '#fff', EYE_LINE, 2.4) + ellipse(0, 0.5, 4.8, 5.2, c) + ellipse(0, 0.5, 2.3, 2.5, ink(c)) + glint(-1.6, -1.4, 1.5, s) + lash('M -13.5 -1.5 L 15 -6', 4.2),
    (c, s) => path('M -12 2 C -5 -6 5 -10 12 -5 C 6 9 -5 10 -12 2 Z', '#fff', EYE_LINE, 2.5) + ellipse(0.5, 0.5, 5.2, 5.8, ink(c)) + glint(-1.4, -1.6, 1.7, s) + lash('M -12.5 2.5 C -5 -6.5 6 -11 15 -6', 4.3),
    (c, s) => path('M -11 2 C -5 -8 5 -8 11 -2 C 6 9.5 -5 9.5 -11 2 Z', '#fff', EYE_LINE, 2.4) + ellipse(0, 0.5, 5.5, 6.2, c) + ellipse(0, 0.5, 2.8, 3.2, ink(c)) + glint(-2, -2, 1.8, s) + lash('M -12 1 C -4 -10 7 -9 15 -8', 4.4),
    (c, s) => path('M -12 1 C -5 -8 5 -8 12 -1 C 5 7.5 -5 7.5 -12 1 Z', '#fff', EYE_LINE, 2.8) + ellipse(0, 0, 5.2, 5.8, c) + ellipse(0, 0, 2.7, 3.1, ink(c)) + glint(-1.8, -1.8, 1.6, s) + lash('M -12.5 1 C -5 -8.5 6 -8.5 14 -2', 4.0),
    (c, s) => path('M -13 2 C -6 -6 5 -7 13 -3 C 6 5.5 -5 6.5 -13 2 Z', '#fff', EYE_LINE, 2.3) + ellipse(1.0, 0, 4.6, 5.2, c) + ellipse(1.0, 0, 2.2, 2.6, ink(c)) + glint(-0.6, -1.6, 1.5, s) + lash('M -13.5 2 C -5 -6.5 6.5 -7.5 16 -6', 4.2),
    (c) => path('M -12 2 C -4 -6 5 -6 12 1 C 5 3.5 -4 3.5 -12 2 Z', '#fff', EYE_LINE, 2.4) + ellipse(0.5, -0.5, 3.8, 3.4, ink(c)) + lash('M -12.5 2 C -4 -6.5 5.5 -6.5 13.5 0', 4.0),
    (c) => sclera(11, 12) + circle(0, 1, 6.5, ink(c)),
    (c) => sclera(11.5, 11.5) + ellipse(0, 0.5, 8.0, 8.2, ink(c)),
    (c, s) => sclera(11.5, 11.5) + ellipse(0, 0.5, 8.0, 8.2, ink(c)) + glint(-2.6, -2.8, 2.8, s),
    (c, s) => sclera(11.5, 11.5) + ellipse(0, 0.5, 8.0, 8.2, ink(c)) + glint(-2.6, -2.8, 2.8, s) + glint(3.0, 3.2, 1.4, s),
    (c, s) => sclera(9.2, 13.0) + ellipse(0, 0.8, 6.2, 9.0, ink(c)) + glint(-2.2, -3.8, 2.4, s) + glint(2.4, 4.2, 1.3, s),
    (c) => sclera(12, 11) + circle(4.5, 1, 5.5, ink(c)),
    (c) => sclera(11, 12) + circle(0, 0, 3.6, ink(c)),
    (c, s) => sclera(10.5, 11) + circle(0, 1.5, 8, c) + circle(0, 1.5, 4, ink(c)) + glint(-2.5, -2, 2.4, s) + lash('M -12 -6 C -6 -14 6 -14 12 -6'),
    (c, s) => sclera(10.5, 11.5) + ellipse(0, 1, 6.8, 7.2, c) + ellipse(0, 1, 3.3, 3.6, ink(c)) + glint(-2.2, -2.5, 2.2, s) + lash('M -11.5 -5.5 C -5 -13.5 5 -13.5 11.5 -5.5', 4.2) + lash('M 4 10.5 L 6.5 15.5 M 8.5 8 L 12.5 12', 2.4),
    (c, s) => path('M -12 1 C -5 -8 5 -8 12 0 C 5 8.5 -5 8.5 -12 1 Z', '#fff', EYE_LINE, 2.5) + ellipse(0, 0.5, 5.6, 6.2, c) + ellipse(0, 0.5, 2.8, 3.1, ink(c)) + glint(-1.8, -1.8, 1.7, s) + lash('M -12.5 1 C -5 -8.5 6 -8.5 13.5 -0.5', 3.8) + line('M -8 -12 Q 0 -15.5 8 -11.5', '#6f5c55', 2.2),
    (c, s) => path('M -11 -3 C -4 -10 6 -7 12 2 C 5 10 -6 9 -11 -3 Z', '#fff', EYE_LINE, 2.5) + ellipse(-0.5, 1.5, 5.2, 5.6, ink(c)) + glint(-2.2, -0.5, 1.7, s) + lash('M -12 -3.5 C -4 -11 6.5 -7.5 14 1.5', 4.2),
    (c, s) => path('M -11.5 -1.5 C -4.5 -9 5.5 -6 12 2.5 C 5.5 10 -5.5 9.5 -11.5 -1.5 Z', '#fff', EYE_LINE, 2.4) + ellipse(0, 1.5, 5.8, 6.2, c) + ellipse(0, 1.5, 2.9, 3.2, ink(c)) + glint(-1.9, -0.5, 1.7, s) + lash('M -12 -2 C -4.5 -9.5 6 -6.5 13 2', 3.8) + line('M -8 -10.5 Q 0 -13.5 9 -7', '#6f5c55', 2.1),
    (c, s) => path('M -11.5 -1.5 C -4.5 -9 5.5 -6 11.5 2.2 C 5 9.8 -5.5 9.2 -11.5 -1.5 Z', '#fff', EYE_LINE, 2.4) + ellipse(-0.1, 1.5, 6.0, 6.3, c) + ellipse(-0.1, 1.5, 3.0, 3.2, ink(c)) + glint(-2.0, -0.7, 1.8, s) + glint(2.0, 3.3, 1.0, s) + lash('M -12 -2 C -4.5 -9.5 5.8 -6.2 11.5 2.2 L 18.5 2.2', 4.4),
    () => lash('M -10 1 L 10 1', 5),
    () => lash('M -11 5 Q 0 -11 11 5', 5),
    () => lash('M -11 5 Q 0 -10 11 5 M 10 3 L 15 3 M 8 -1 L 13 -5', 4),
    () => lash('M -11 -4 Q 0 11 11 -4', 5),
    () => lash('M -11 -3 C -4 6 5 7 11 2', 4.2) + lash('M 9 4 L 14 7 M 5 6 L 8.5 11', 2.5),
    () => lash('M 8 -9 L -8 0 L 8 9', 4.6),
    (c, s) => path('M -11.5 2 C -5 -9 5 -9 12 -2 C 5 9 -5 9 -11.5 2 Z', '#fff', EYE_LINE, 2.5) + ellipse(0, 0, 6.5, 7.2, c) + ellipse(0, 0, 2.3, 6.0, ink(c)) + glint(-2.2, -2.5, 1.8, s) + lash('M -12.5 1.5 C -5 -9.5 6 -9.5 14 -4', 4.0),
    (c, s) => oval(c, 9.5, 12.5) + path('M 0 -8 L 1.8 -2 L 7.5 0 L 1.8 2 L 0 8 L -1.8 2 L -7.5 0 L -1.8 -2 Z', '#fff') + glint(4.5, 6.5, 1.5, s),
    (c) => path('M 0 -13 L 3.6 -4.5 L 13 -4 L 6 2.5 L 8.5 12 L 0 6.8 L -8.5 12 L -6 2.5 L -13 -4 L -3.6 -4.5 Z', ink(c)),
    (c) => path('M 0 11 C -18 -1 -12 -14 -5 -11 C -2 -10 0 -7 0 -6 C 0 -7 2 -10 5 -11 C 12 -14 18 -1 0 11 Z', mix(c, '#e0345c', 0.65)),
  ];

  /* ----- 眉。右の眉（外側が +x） ----- */
  const BROW_DRAW = [
    () => '',
    (c) => line('M -11 2 Q 0 -6 12 1', c, 5),
    (c) => line('M -11 -1 L 11 -2', c, 8),
    (c) => line('M -12 1 Q 0 -4 12 0', c, 3),
    (c) => path('M -12 5 L 11 -6 L 13 0 L -9 9 Z', c),
    (c) => line('M -11 -4 Q -1 -2 11 4', c, 5),
    (c) => path('M -12 -4 L 12 -4 L 12 3 L -12 3 Z', c, c, 2),
    (c) => ellipse(-4, 0, 7, 5, c),
    (c) => line('M -11 3 L 3 -4 L 12 2', c, 4.6),
    (c) => line('M -10 3 C -7 -11 8 -11 12 1', c, 4),
    (c) => path('M -13 3 C -10 -6 3 -8 13 -3 L 12 3 C 5 1 -3 1 -12 7 Z', c),
    (c) => line('M -6 0 L 6 -1', c, 6),
  ];

  /* ----- 鼻。原点は鼻の中心。c = 線の色 ----- */
  const NOSE_DRAW = [
    () => '',
    (c) => circle(0, 0, 3.2, c),
    (c) => line('M -4 -1 Q 0 4 4 -1', c, 3),
    (c) => path('M 0 -5 L 5 4 L -5 4 Z', c, c, 2),
    (c) => line('M 1 -6 L -3 3 L 3 3', c, 3),
    (c) => line('M -1 -7 C -1 -1 7 1 3 5 Q 0 7 -3 4', c, 3),
    (c) => circle(-3.5, 0, 2.2, c) + circle(3.5, 0, 2.2, c),
    (c) => line('M -4 2 L 0 -4 L 4 2', c, 3),
    (c) => ellipse(0, 0, 7, 5.5, 'none', edged(c, 3)),
    (c) => line('M -8 -1 Q -8 5 -3 3 Q 0 6 3 3 Q 8 5 8 -1', c, 2.6),
    (c) => line('M 2 -14 C 2 -6 0 -1 -5 3 L 3 4', c, 3),
    (c) => line('M -6 1 Q 0 -4 6 1', c, 3),
  ];

  /* ----- 口。原点は口の中心。c = 口の色。歯は描かない ----- */
  const INSIDE = '#7c2c31';
  const TONGUE = '#f08084';
  const open = (d, c) => path(d, INSIDE, c, 2.6);
  const MOUTH_DRAW = [
    (c) => line('M -12 -3 Q 0 9 12 -3', c, 4.2),
    (c) => line('M -7 -1 Q 0 5 7 -1', c, 4),
    (c) => open('M -12 -3 L 12 -3 C 11 15 -11 15 -12 -3 Z', c) + ellipse(0, 7, 6.5, 3.5, TONGUE),
    (c) => open('M -16 -3 Q 0 1 16 -3 C 12 12 -12 12 -16 -3 Z', c) + ellipse(0, 5.5, 8, 2.8, TONGUE),
    (c) => open('M 0 -5 C 7 -5 7 7 0 7 C -7 7 -7 -5 0 -5 Z', c),
    (c) => line('M -10 0 L 10 0', c, 4.2),
    (c) => line('M -10 5 Q 0 -6 10 5', c, 4.2),
    (c) => line('M -11 -2 Q -8 6 0 -1 Q 8 6 11 -2', c, 3.6),
    (c) => path('M -5 2 C -5 13 7 13 7 2 Z', TONGUE, c, 2.4) + line('M -11 -2 Q 0 6 11 -2', c, 4),
    (c) => path('M -12 -2 Q 0 3 12 -2 Q 0 13 -12 -2 Z', INSIDE, c, 3),
    (c) => line('M -10 2 Q 3 7 11 -6', c, 4.2),
    (c) => line('M -11 2 Q -6 -5 0 1 Q 6 6 11 -1', c, 3.8),
    (c) => open('M 0 -6 L 10 7 Q 0 10 -10 7 Z', c),
    (c) => line('M -3 -7 Q 7 -4 -2 0 Q 7 4 -3 7', c, 3.4),
    (c) => path('M -12 0 C -8 -8 -2 -6 0 -3 C 2 -6 8 -8 12 0 C 6 9 -6 9 -12 0 Z', c) + line('M -10 0 Q 0 2 10 0', mix(c, '#2a0a0a', 0.4), 2),
    (c) => ellipse(0, 0, 3.6, 3.2, c),
    (c) => open('M -17 -4 Q 0 0 17 -4 C 15 20 -15 20 -17 -4 Z', c) + ellipse(0, 10, 8.5, 4.5, TONGUE),
    (c) => open('M 0 -8 C 11 -8 10 12 0 12 C -10 12 -11 -8 0 -8 Z', c) + ellipse(0, 7, 5, 3, TONGUE),
    (c) => path('M -10 -4 Q 0 -8 10 -4 Q 12 7 0 8 Q -12 7 -10 -4 Z', c) + line('M -9 0 L 9 0', mix(c, '#ffffff', 0.4), 2),
    (c) => open('M -12 7 C -9 -8 9 -8 12 7 Q 0 3 -12 7 Z', c),
    // 20: D むにっと猫口
    (c) => line('M -13 -1 Q -6.5 6 0 -0.5 Q 6.5 6 13 -1', c, 3.4),
    // 21: F あむっ（丸開き）
    (c) => open('M -10 -2 C -4 -6 4 -6 10 -2 C 11 10.5 -11 10.5 -10 -2 Z', c) + ellipse(0, 4.8, 5.6, 3.0, TONGUE),
    // 22: J うすめ微笑みリップ
    (c) => path('M -13 -1.5 C -7 -4 -2.5 -3.5 0 -1.2 C 2.5 -3.5 7 -4 13 -1.5 C 6.5 6.2 -6.5 6.2 -13 -1.5 Z', c) + line('M -12 -1.4 Q 0 2.6 12 -1.4', mix(c, '#2a0a0a', 0.38), 1.5),
    // 23: K 下唇だけナチュラル
    (c) => ellipse(0, 3.0, 7.5, 2.6, mix(c, '#ffffff', 0.38)) + line('M -11 -0.5 Q 0 1.8 11 -0.5', mix(c, '#2a0a0a', 0.3), 2.4),
    // 24: L ふっくらM字リップ
    (c) => path('M -12.5 -1 C -7 -5.8 -2.5 -5.5 0 -2.6 C 2.5 -5.5 7 -5.8 12.5 -1 C 6 7.2 -6 7.2 -12.5 -1 Z', c) + line('M -11.8 -0.8 C -5 1.8 5 1.8 11.8 -0.8', mix(c, '#2a0a0a', 0.38), 1.7) + line('M -3.5 4 Q 0 4.6 3.5 4', mix(c, '#ffffff', 0.55), 1.2),
    // 25: M ぽってり小さめ唇
    (c) => path('M -8.5 0 C -5 -5.5 -2 -5.5 0 -3 C 2 -5.5 5 -5.5 8.5 0 C 5.5 6.8 -5.5 6.8 -8.5 0 Z', c) + line('M -7.8 0.2 Q 0 1 7.8 0.2', mix(c, '#2a0a0a', 0.38), 1.6),
    // 26: N すまし横長リップ
    (c) => path('M -14 0.2 C -8 -3 -2 -3.2 0 -1.8 C 2 -3.2 8 -3 14 0.2 C 7 3.8 -7 3.8 -14 0.2 Z', c) + line('M -13 0.2 L 13 0.2', mix(c, '#2a0a0a', 0.38), 1.5),
    // 27: AA 微笑み＋外側えくぼ弧
    (c) => line('M -13 -2 Q 0 6 13 -2', c, 3.6) + line('M -16.5 -5.5 Q -19 -2 -16 1.5', c, 2.3) + line('M 16.5 -5.5 Q 19 -2 16 1.5', c, 2.3),
  ];

  /** 口の形ごとの幅の半分（歌うときも本人の口の幅にする） */
  const MOUTH_HALF = [12, 7, 12, 16, 7, 10, 10, 11, 11, 12, 11, 11, 10, 6, 12, 6, 17, 10, 12, 12, 13, 11, 13, 11, 13, 9, 14, 18];
  /** 歌っている口。open = 1 は小さく、2 は中くらいに開ける */
  function singMouth(width, open_, color) {
    const h = open_ === 1 ? 7 : 12;
    const w = width;
    return open(`M ${-w} -2 Q 0 -4 ${w} -2 C ${n(w * 0.8)} ${h} ${n(-w * 0.8)} ${h} ${-w} -2 Z`, color) + ellipse(0, h - 5, n(w * 0.45), open_ === 1 ? 1.6 : 2.8, TONGUE);
  }

  /* ----- ひげ。顔の座標のまま描く ----- */
  function beard(p) {
    if (p.beard === 0) return '';
    const c = HAIRS[p.beardColor];
    const chin = 191;
    const scale = 1 + p.beardSize * 0.08;
    const dy = p.beardY * 2;
    const move = (pivotY, body) => `<g transform="translate(120 ${n(pivotY + dy)}) scale(${n(scale)}) translate(-120 ${-pivotY})">${body}</g>`;
    if (p.beard === 1) { // 無精ひげ
      let dots = '';
      for (let row = 0; row < 3; row++) {
        for (let i = -4; i <= 4; i++) dots += circle(120 + i * 7 + (row % 2) * 3.5, chin - 13 + row * 4.5 - Math.abs(i) * 1.6, 1.1, c);
      }
      return move(chin - 10, `<g opacity=".65">${dots}</g>`);
    }
    if (p.beard === 2) return move(163, path('M 120 159 C 126 156 134 158 137 167 C 131 165 125 166 120 163 C 115 166 109 165 103 167 C 106 158 114 156 120 159 Z', c));
    if (p.beard === 3) return move(163, path('M 120 161 C 128 154 134 168 144 164 C 149 161 148 157 145 156 C 156 156 154 172 140 172 C 131 172 127 166 120 166 C 113 166 109 172 100 172 C 86 172 84 156 95 156 C 92 157 91 161 96 164 C 106 168 112 154 120 161 Z', c));
    if (p.beard === 4) return move(chin - 4, path(`M 107 ${chin - 8} Q 120 ${chin - 13} 133 ${chin - 8} Q 132 ${chin + 6} 120 ${chin + 7} Q 108 ${chin + 6} 107 ${chin - 8} Z`, c));
    return move(170, path('M 62 148 C 70 158 78 170 94 165 Q 120 156 146 165 C 162 170 170 158 178 148 C 176 176 156 198 120 200 C 84 198 64 176 62 148 Z', c)
      + path(`M 90 ${chin - 8} Q 96 ${chin + 8} 108 ${chin + 3} Q 120 ${chin + 12} 132 ${chin + 3} Q 144 ${chin + 8} 150 ${chin - 8} Z`, c));
  }

  /* ----- ほほ（薄い1色） ----- */
  function cheeks(p) {
    const skin = SKINS[p.skin];
    const pink = mix(skin, '#ff5a6e', 0.32);
    const dark = mix(skin, '#8a2a20', 0.45);
    const both = (body) => `<g transform="translate(161 158)">${body}</g><g transform="translate(79 158) scale(-1 1)">${body}</g>`;
    switch (p.cheek) {
      case 1: return both(ellipse(0, 0, 10, 6, pink));
      case 2: return both(circle(0, 0, 8, mix(skin, '#ff4560', 0.48)));
      case 3: return both(line('M -7 4 L -3 -4 M 0 4 L 4 -4 M 7 4 L 11 -4', dark, 2));
      case 4: return both([[-7, -2], [0, 2], [6, -3]].map(([x, y]) => circle(x - 3, y, 1.8, dark)).join(''));
      case 5: return both(line('M 0 0 C 3 -1 3 4 -1 4 C -6 4 -6 -5 1 -6 C 9 -7 11 6 0 8', mix(skin, '#e0304c', 0.55), 2.2));
      default: return '';
    }
  }

  function mole(p) {
    if (p.mole === 0) return '';
    const x = 120 + p.moleX * 4;
    const y = 160 + p.moleY * 4;
    const r = (p.mole === 2 ? 4 : 2.6) * (1 + p.moleSize * 0.14);
    const c = mix(SKINS[p.skin], '#1a0a06', 0.75);
    return p.mole === 3 ? circle(x - r * 1.6, y, r * 0.85, c) + circle(x + r * 1.6, y + r, r * 0.85, c) : circle(x, y, r, c);
  }

  /** 左右対称の部品（眉・目）。kind = 'brow' | 'eye' */
  function pair(p, kind, draw, baseY, baseGap) {
    const gap = baseGap + p[kind + 'Gap'] * 2.2;
    const y = baseY + p[kind + 'Y'] * 2.5;
    const s = 1 + p[kind + 'Size'] * 0.09;
    const sy = s * (1 + p[kind + 'Stretch'] * 0.14);
    const tf = `rotate(${p[kind + 'Rot'] * 7}) scale(${n(s)} ${n(sy)})`;
    return `<g transform="translate(${n(120 + gap)} ${y}) ${tf}">${draw(1)}</g>`
      + `<g transform="translate(${n(120 - gap)} ${y}) scale(-1 1) ${tf}">${draw(-1)}</g>`;
  }

  /* 濃い肌（6・7）は、暗い線が沈むので、目に明るいふちを付け、鼻と口は明るい側の色にする */
  const dim = (skin) => skin >= 6;
  const noseColor = (skin) => (dim(skin) ? mix(SKINS[skin], '#ffd2b0', 0.42) : mix(SKINS[skin], '#8a3a1c', 0.42));
  const mouthColor = (p) => (dim(p.skin) ? mix(MOUTHS[p.mouthColor], '#ffb4a0', 0.45) : MOUTHS[p.mouthColor]);
  const browColor = (p) => mix(HAIRS[p.browColor], '#1c1210', dim(p.skin) ? 0.55 : 0.15);
  const eyes = (p) => pair(p, 'eye', (s) => {
    const eye = EYE_DRAW[p.eye](EYES[p.eyeColor], s);
    return (dim(p.skin) ? `<g stroke="#f6e3d3" stroke-width="4.4" stroke-linejoin="round" stroke-linecap="round">${eye.replace(/fill="#[0-9a-f]{3,6}"/g, 'fill="#f6e3d3"').replace(/stroke="#[0-9a-f]{6}" /g, '')}</g>` : '') + eye;
  }, 138, 25);

  /** 絵に収める範囲 [x, y, 幅, 高さ]。顔の座標は中心 x=120、眉 y=114、目 y=138、鼻 y=155、口 y=171、あご y=190 */
  const FACE_BOX = [40, 66, 160, 160];

  /** 顔の部品だけの透明な SVG。opts.size = 画像の px、opts.mood = 一時的な表情（MOODS） */
  function render(data, opts = {}) {
    const p = { ...normalize(data), ...(MOODS[opts.mood] || {}) };
    const body = cheeks(p)
      + beard(p)
      + `<g transform="translate(120 ${155 + p.noseY * 2.5}) scale(${n(1 + p.noseSize * 0.11)})">${NOSE_DRAW[p.nose](noseColor(p.skin))}</g>`
      + (p.beard === 5 ? ellipse(120, 171 + p.mouthY * 2.5, 20 * (1 + p.mouthSize * 0.09), 11, SKINS[p.skin]) : '')
      + `<g transform="translate(120 ${171 + p.mouthY * 2.5}) scale(${n(1 + p.mouthSize * 0.09)} ${n((1 + p.mouthSize * 0.09) * (1 + p.mouthStretch * 0.16))})">${p.sing ? singMouth(MOUTH_HALF[p.mouth], p.sing, mouthColor(p)) : MOUTH_DRAW[p.mouth](mouthColor(p))}</g>`
      + (p.beard === 2 || p.beard === 3 ? beard(p) : '')
      + (p.glasses && p.lens === 2 ? '' : eyes(p)) // 黒いレンズの奥の目は描かない
      + mole(p)
      + pair(p, 'brow', () => BROW_DRAW[p.brow](browColor(p)), 114, 26);
    const size = opts.size ? ` width="${opts.size}" height="${opts.size}"` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${FACE_BOX.join(' ')}"${size}>${body}</svg>`;
  }

  /** ランダムな顔。rand は 0 以上 1 未満を返す関数。似顔絵らしくまとまるように、変わった部品は時々だけ */
  function random(rand = Math.random) {
    const int = (min, max) => min + Math.floor(rand() * (max - min + 1));
    const pick = (list) => list[int(0, list.length - 1)];
    const often = (chance, common, key) => (rand() < chance ? pick(common) : int(FIELDS[key][0], FIELDS[key][1]));
    const p = {};
    for (const key in FIELDS) {
      const [min, max, def] = FIELDS[key];
      if (/(Y|Gap|Size|Rot|Stretch|X)$/.test(key)) p[key] = rand() < 0.8 ? def : Math.max(min, Math.min(max, def + int(-1, 1)));
      else p[key] = int(min, max);
    }
    for (const [key, hidden] of Object.entries(HIDDEN_SHAPES)) p[key] = pick(Array.from({ length: FIELDS[key][1] + 1 }, (_, i) => i).filter((i) => !hidden.includes(i)));
    p.skin = often(0.85, [0, 1, 1, 2, 3], 'skin');
    p.hairFront = often(0.85, [3, 3, 4, 5, 6, 7, 8, 9, 12, 21, 22, 23, 24, 25, 27, 28, 29, 32], 'hairFront');
    p.hairBack = often(0.85, [0, 0, 1, 2, 4, 5, 6, 17, 17, 18, 20, 20, 22], 'hairBack');
    p.dye = rand() < 0.1 ? int(1, 3) : 0;
    p.dyeColor = p.dye === 3 ? 0 : 4;
    p.hairColor = often(0.9, [0, 1, 1, 1, 2, 2, 3], 'hairColor');
    p.browColor = p.hairColor;
    p.beardColor = p.hairColor;
    p.brow = often(0.85, [1, 1, 1, 3, 5, 9], 'brow');
    p.eye = often(0.85, [0, 0, 1, 1, 2, 55, 19, 56], 'eye');
    p.eyeColor = often(0.85, [0, 0, 1], 'eyeColor');
    p.nose = often(0.85, [1, 1, 2, 3, 4], 'nose');
    p.mouth = often(0.85, [0, 0, 0, 1, 2, 3, 9], 'mouth');
    p.mouthColor = often(0.8, [0, 0, 2], 'mouthColor');
    p.cheek = rand() < 0.3 ? 1 : 0;
    p.lens = rand() < 0.85 ? 0 : int(1, 2);
    if (rand() < 0.8) p.glasses = 0;
    if (rand() < 0.92) p.beard = 0;
    if (rand() < 0.9) p.mole = 0;
    if (rand() < 0.8) p.hat = 0;
    if (rand() < 0.6) p.hatColor = HAT_DEFAULTS[p.hat];
    // 好きなもの: 1〜2こ。重ならないようにする
    p.like1 = int(1, FIELDS.like1[1]);
    p.like2 = rand() < 0.5 ? 0 : (p.like1 % FIELDS.like2[1]) + 1;
    p.like3 = 0;
    // 楽器は形に合う初期値にする
    for (const pre of ['gt', 'ba']) {
      for (const [name, value] of Object.entries(SHAPE_DEFAULTS[pre][p[`${pre}Shape`]])) if (name !== 'Color' && name !== 'GuardColor') p[pre + name] = value; // 色はおまかせのまま
      if (rand() < 0.2) p[`${pre}Bind`] = int(0, 3);
      if (rand() < 0.2) p[`${pre}BindHead`] = int(0, 1);
      p[`${pre}Grain`] = rand() < 0.2 ? 1 : 0;
      p[`${pre}Wood`] = 0;
      p[`${pre}GrainDepth`] = 1;
      p[`${pre}GrainBody`] = 1;
      p[`${pre}GrainHead`] = 0;
      p[`${pre}Age`] = 0;
    }
    p.baPuF = p.baPuR = p.baPuColor = p.baPuColorR = p.baFence = p.baWrap = p.baRest = 0;
    p.gtPuF = p.gtPuC = p.gtPuR = p.gtPuColor = p.gtPuColorC = p.gtPuColorR = p.gtPuRing = 0; // ピックアップは形のまま
    return normalize(p);
  }

  const LATE_PICK = NECK_WOOD_PICK + BODY_ONLY_WOODS.length; // 50 から後ろの胴の色
  /** 胴の色の番号を、ネックの色の番号にする */
  const neckPickOf = (color) => (color < FIRST_PAINTS ? NECK_PICK + color : LATE_PICK + color - FIRST_PAINTS);
  /** ネックの色の番号が胴の色から選んだものなら、その胴の色の番号。違えば -1 */
  const neckPaintOf = (wood) => (wood >= LATE_PICK ? wood - LATE_PICK + FIRST_PAINTS : wood >= NECK_PICK && wood < NECK_WOOD_PICK ? wood - NECK_PICK : -1);
  const FaceParts = { neckPickOf, neckPaintOf, NECK_WOOD_PICK, LATE_PICK, NECK_PICK, HEAD_PICK, KNOB_NONE, TIP_NONE, HEADLESS_GT, GUARD_EXTRA, guardsOf, guardColorOf, settleGuard, carries, hasPickupRing, FIXED_RING_SHAPES, DRESSES, RIMLESS, SILVER, CLEAR, HAT_DEFAULTS, dyeable, SHORT_FRONTS, SHORT_BACKS, HAIR_STYLES, FIELDS, COLORS, INSTRUMENT_COLORS, NECK_WOODS, NECK_COLORS, BOARD_COLORS, HEAD_WOODS, WOOD_GRAINS, GRAIN_DEPTHS, SHAPE_DEFAULTS, BRIDGES, hasArm, armBridge, HIDDEN_SHAPES, BIND_COLORS, bindOf, F_HOLES, LID_GT, FENCE_SHAPES, hasWoodRest, PICKUP_SHAPES, PICKUP_SHAPES_BA, GUARD_ONLY, ACOUSTIC, VIOLIN, MOODS, FACE_BOX, counts: {
    skin: SKINS.length, brow: BROW_DRAW.length, eye: EYE_DRAW.length, nose: NOSE_DRAW.length, mouth: MOUTH_DRAW.length,
  }, mix, normalize, render, random };

  if (typeof module !== 'undefined' && module.exports) module.exports = FaceParts;
  else root.FaceParts = FaceParts;
})(this);
