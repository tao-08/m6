---
name: instrument-add
description: 楽器の3Dモデルを新しく作るとき（ギター・ベースの形、アンプ、スネア、エフェクターなど）、「このギターを追加して」と頼まれたときに使う。情報集め、写真の枚数、作り方、確認、報告の順を定める。直すだけなら instrument-fix。
---

# 楽器の3Dモデルを作る

コードを書く前に、下の「依頼テンプレート」をユーザーに貼って埋めてもらう。最初の依頼に書いてある項目は聞き直さない。
**機種**と**写真（または「探して」）**と**標準仕様（または「写真どおり」）**がそろうまで実装を始めない。
写真を自分で探した場合は、使う写真の一覧を見せて確認を取ってから作る。「探して作って」と頼まれたときは確認を待たず、一覧を見せながら進める。
始める前に [quality.md](quality.md)（これまでの指摘をまとめた合格基準）を読む。仕上げはこの基準で判定する。

## 進め方
1. 下の依頼テンプレートで情報を集める
2. 写真を集める（最低枚数は下の表）。仕様書・公式の図面があれば写真より優先する
3. 寸法を起こし、「実測・公式値／写真からの測定／推測」に分けて控える
4. 作る
5. `tools/render.mjs` で撮り、写真と並べて比べる。ずれが残る間は 4 に戻る
6. quality.md を1項目ずつ確認し、テストを流す
7. 比較画像を添付して報告する。推測した所は一覧にする
8. マージはユーザーの指示を待つ（main へのマージで本番に出る）

## モデルと分担
| 作業 | モデル |
|---|---|
| 写真探し・寸法調べ | Sonnet か Haiku |
| 3Dモデル作り・音の演算 | Opus（確認不要） |
| 画面の小さい直し | Sonnet（ごく小さければ Haiku） |
| Opus で直らない難問 | Fable（高いので、使う前に知らせる） |

ファイルが重ならない作業は別スレッドに分けて並行する。`guitar_build.js` など同じファイルを直す分け方はしない。時間のかかる作業は約5分ごとに「やったこと・次にやること・置いた前提」を短く書き、返事を待たず続ける。

## 写真の最低枚数
| 対象 | 枚数 |
|---|---|
| 胴・ヘッドの輪郭 | 別の個体の正面 4枚 |
| 部品（ブリッジ・ピックアップ・ノブなど） | 3枚 |
| 裏・接合部・横（厚みと角度） | 各2枚 |
| ザグリ・中の配線・空洞 | 3枚か公式の図 |

足りないときは作らずに止まるのでなく、足りない所を「推測」として報告する。1枚だけで形を決めない。

## 道具
```
node .claude/skills/instrument-add/tools/render.mjs gt 12 /tmp/shots            # 正面・背面・横・斜め・ヘッド・ブリッジ・接合部の9枚
node .claude/skills/instrument-add/tools/render.mjs gt 2 /tmp/shots '{"gtColor":8}' --bg=#ff00ff   # 部品指定。マゼンタの背景はすき間探し
node .claude/skills/instrument-add/tools/render.mjs ba 1 /tmp/shots --clay       # 灰色の粘土。面の筋や凸凹を探す
```
寄りたい角度が足りなければ `render.mjs` の `VIEWS` を足した写しで撮る。

## 依頼テンプレート

```
■ 機種（ギター／ベース、メーカー・型番・年式）:

■ 写真（同じ1本でそろえる。無ければ「探して」）
  ① 正面の全身  ② 背面の全身  ③ ヘッドの表と裏  ④ 横（胴の厚み・ネックとヘッドの角度）
  ⑤ ブリッジとテールピースの寄り  ⑥ ピックアップ・つまみ・スイッチの寄り
  ⑦ ネックと胴の接合部（裏と横）  ⑧ ジャック

■ 標準仕様（「写真どおり」でも可。違う所だけ書く）
  胴の色・木目 / ピックガード / ネック・指板・インレイ / ヘッドの色
  金具の色 / バインディング / ピックアップ / ブリッジ

■ 選べるようにするもの（不要なら「標準だけ」）
  ブリッジ（アーム・テールピース） / ピックアップ / ピックガード / f字孔

■ こだわる所・省いてよい所:
```

「〇〇系」と頼まれたら、縁・ピックアップ・弦留めの違いで分けるかを先に決める（例: リッケンバッカーは 330 / 360 / 620 / 660 の4つ）。番号は分けても、選ぶ欄では近い機種を1つの見本にまとめ、「モデル」で選ばせる（ユーザー指示 2026-12-30。`face_instrument_meta.js` の `SHAPE_FAMILIES`）。

## 写真を探す
- 取れた所: zZounds、Chicago Music Exchange、イシバシ楽器、MusicStreet、メーカー公式、Shopify の店の画像。取れなかった所: Fender 公式、Sweetwater、Reverb（403）、Wikimedia（429）
- 正面は歪みの無い大きい写真（長辺 1500px 以上）を基準にする。斜めの写真は厚みと段差の確認にだけ使う。傾きと遠近を疑う（横撮りを回した写真はせん断が3〜5%出ることがある）
- 寸法は公式の仕様から、弦長・ナット幅・胴の幅・厚み・フレット数を控える。写真と仕様で年式が違うと合わない

## 受け取ったら確認すること
聞かないと後で直しになった所。写真から読み取れないものだけ追加で聞く。

- 胴: 厚み、表のふくらみ、削り（コンター）、f字孔、裏の色とふた
- ネック: ボルトオン／セット／スルー、胴に対する角度、ヒールの形、フレット数、弦長
- ヘッド: 輪郭、角度、糸巻きの並び（片側6／3+3など）とつまみの形、ナットの上の板。ロゴは出さない（`HEAD_LOGOS`）
- ヘッドが無い形: 弦を留める金具、弦を巻く場所、枠などの付属品
- インレイ: 形のほかに、何フレットから始まるか（リッケンバッカーは3から）
- ブリッジ: 駒の形、弦を留める場所、アームの有無と形、付け替えの候補（実物か現実的な改造だけ）
- ピックアップ: 種類・数・位置、枠と土台、脇のネジ、入れ替えで胴や指板にぶつからないか
- ジャック: 位置と形（表の丸座金／横の丸カップ／横の四角い板／舟形）
- パーツ: つまみの形と位置、スイッチ、ピックガードの形（大小の違い、2枚重ねか）、ネジの位置
- 縁: 表と裏で丸みが違うか、バインディングが表・裏・穴のどこに付くか

解釈で補った所は、PR の返信に「写真で確認できず推測した所」として列挙する。

## 写真から形を起こす
1. 正面の写真を、弦が縦になるように回す。ナットとブリッジの駒の間（＝弦長）で縮尺を出し、1px が何 mm かを決める
2. `scale: 1.087` にすると、絵の 1 が実物の 1mm になる。原点は胴の基準点なので、駒の位置を `saddles` に入れて縦のずれを合わせる
3. 輪郭は、背景を抜いて曲線に近似する（C を20本以下）。写真に 10mm の方眼を重ねると、つまみやネジの位置を直接読める
4. 起こした線を写真に重ね、ずれが 1mm 程度になるまで直してからコードに入れる
5. 裏まで見える胴は、輪郭の最後をネックの下も曲線で閉じて始点に戻す。閉じないと、付け根に水平のとげが出る（`tuck`）

形の番号は保存されるので、末尾に足すだけにする（番号を詰めたり並べ替えたりしない）。
`gtShape`（ベースは `baShape`）で grep して、番号の一覧や分岐をすべて確認する。

- `v3/assets/face_parts.js`: `FIELDS` の最大値、`SHAPE_DEFAULTS`、`GUARD_ONLY`（大小を選べない形。0 は付けられない）、`HEADLESS_GT`、`BRIDGES`、`PICKUP_SHAPES`(`_BA`)、`PICKUP_RING_SHAPES`、`F_HOLES`、`BIND_HEAD_CREAM`
- `v3/lib/face.php`: 上と対になる定数（`FACE_FIELDS`、`FACE_BINDS_*`、`FACE_INLAYS`、`FACE_PICKUP_*`、`FACE_GUARD_ONLY`、`FACE_BRIDGES` など）。JS と食い違わせない
- `v3/assets/face_instrument_meta.js`: `SHAPE_NAMES`（英語の機種名）、`guardChoices`。色を足すときは名前・並び順・見本も
- `v3/assets/guitar_shapes_<メーカー>.js`: 形ごとの輪郭と部品を `export const 名前 = {...};` で書く（`fender`・`gibson`・`gretsch`・`rickenbacker`・`yamaha`・`musicman`・`other`）。新しいメーカーで機種が増えそうなら、ファイルを新しく作る
- `v3/assets/guitar_shapes.js`: 上の名前を import して、`GUITARS` / `BASSES` の末尾に足すだけ。形のデータは書かない
- `v3/assets/guitar_head_data.js`: ヘッドのデータ。`GUITAR_HEADS` / `BASS_HEADS` は `guitar_head.js`
- `v3/assets/guitar_rules.js`: 形の番号ごとの決まり（`HEAD_ANGLES`、`NECK_ANGLES`、`BOLT_ON`、`CONTOURED`、`SPRINGS`、`THICK_BOTTOM`、`BOARD_BINDS`、`FLOYD_SHAPES`、`FENDER_SHAPES`）
- `v3/assets/guitar_neck.js` の `REAL_SIZES`、`guitar_bridge.js` の `bridgeKind`、`guitar_back.js` の裏の部品。部品は種類ごとのファイルにあり、組み立ては `guitar_build.js`
- ファイルを足したら `v3/lib/instrument_modules.php` にも足す
- `v3/assets/instrument_sim.js` と `v3/assets/face.js`: ブリッジの名前など、番号を直接書いた分岐。選べない項目はどちらの画面でも隠す
- `v3/tests/face_guards.json`: その形で選べるピックガード
- `v3/tests/face_model.test.mjs`: 面の数を調べる形の一覧、f字孔が初めから付く形

### 使い回せる部品（`GUITARS` の項目）
`guardTier`（2枚重ねのピックガード）、`roundTop`（表だけ丸い縁）、`lids`（裏のふた）、`jackLook`（横に長い差し込み口）、`knobShape`、`slideSwitches`、`vibrato`、`rickTail` / `trapeze`（弦留め）、`headless`、ヘッドの `nameplate`、ピックアップの `higain` / `toaster`

テールピース（トラピーズ、裏通し、ヴァイブローラ、TP-6、レストレムなど）は `v3/assets/guitar_tail_parts.js`。寸法は実物の mm（弦の間隔 10.4mm を基準に形ごとに伸び縮みする）で、胴の丸みにも沿う。新しい形では `BRIDGES` に番号を足し、実際に売られた組み合わせは `STANDARD_BRIDGES`（face_instrument_meta.js）にも入れ、つまみやスイッチに当たらないかを正面から見る。

リアルでは、ピックアップの面のうち胴から 6mm より上だけが 8.5mm 下がる（`GUARD_DROP`）。下の面が 6mm 以下、上の面が 6mm 以上の板は裏返り、上の部品を隠す。

## 形のほかに足すもの
新しい形は見た目だけで終わらせない。シミュレーターと工房の両方で使えるようにする。
- 配線と役割: `guitar_wiring.js`（公式の配線図を探す。無ければ `guess: true`）
- 工房: 新しい部品は `b.part('名前')` で分ける（付けないと違う工程に出る）。ザグリは `guitar_inside.js`、差し込み口は `guitar_pocket.js`
- 標準の装備: 実物2機種以上で確かめる。選ぶ欄は標準を先頭にし、`sameAsStandard` / `standardName`（instrument_sim.js）に対応を足す
- 候補の絞り込み: `face_instrument_meta.js` の `STANDARD_BRIDGES`・`FEATURED`

## ギター・ベース以外
| 楽器 | 主なファイル | テスト |
|---|---|---|
| アンプ | `amp_panel.js`（3D）、`amp_cloth.js`（布）。布や形を変えたら `assets/amps/*.webp` も撮り直す | `amp_panel.test.mjs` |
| スネア | `snare_model.js`・`snare.js`・`snare.php` | `snare_model.test.mjs` |
| エフェクター | `pedal_model.js`・`pedal_board.js`・`pedal.php` | `pedal_model.test.mjs` |
| 鍵盤 | `keyboard_build.js`・`keyboard_shapes.js` | `face_model.test.mjs` |

依頼テンプレート・写真の枚数・quality.md の考え方は同じ。置き場所と操作の欄は既存の画面に合わせる。

## 仕上げの確認
- `php v3/tests/run.php`
- `.mjs` のテストは run.php にも Deploy にも含まれないので、手で流す: `face_model`・`instrument_outline`・`instrument_parts`・`instrument_wiring`・`bass_poles`・`board_end`・`guard_butt`（`node v3/tests/<名前>.test.mjs`）。`face_model` は8分以上かかるので裏で流し、終了コードを `tail` で隠さない
- 面の数の上限は `face_model.test.mjs` の値（6万6千、5弦・リッケンのベースは7万、グレッチは9万2千）。上限を上げる前に削れないかを見る
- 仕上がりを `render.mjs` で撮り、写真と並べて返信に添付する
- 選べるブリッジをすべて付けて、ピックガードや胴とぶつからないか見る
- `guitar_*.js` はアビーコレクションの人形と共通。人形の楽器も崩れていないか確認する
- Woody への反映は別の依頼

## 縁・面・ペグの指定（2026-12-30 追加）

- 縁の丸み: 斜めから撮った写真で必ず確かめる。体に合わせた削りのある形は標準だとストラト並みに丸くなるので、弱い形は `gentleEdge: [内側へ入る幅, 高さ]` を付ける
- 斜めに落とした面: `facets` に折れ目の線を渡す。`{ line, close, depth, wide }` で面ごとに深さと幅を変えられる。角の内側のように横へ閉じられない面は `close` を付ける。平らな面は `flat: true`、くぼませる面は付けない。裏の削りは `backFacets`（同じ書き方）
- ヒールの先が丸く張り出す形: `heelTip`。裏のストラップピン: `strapBack`。裏から切り欠いた所のジャック: `jackNotch`
- 裏の写真は必ず探す。削りの線、ネジ、ピン、ジャックは表の写真だけでは決まらない。木目の継ぎ目を削りの線と見間違えないよう、塗りつぶしの色の写真で確かめる
- 浮かせたピックガード: `guardTier` と `screws.guardTier`（柱とネジの位置）
- ペグ: ヘッドの定数に `tuner` を付ける（種類は `instrument_hardware.js` の `KINDS`・`BUTTONS`）。付けないと裏のペグが描かれない
- プレートの無いボルトオン: `heelCaps`。磁石の見えないピックアップ: `covered`・`coveredHum`

## 弦の数だけが違うベースを足すとき
- もとの4弦と同じメーカーのファイルに、違う所だけを `〜_5_CURVES` として書き、`guitar_shapes.js` の `FIVE_STRINGS` にもとの4弦の番号（`of`）と並べる。組み立ては4弦と同じ道を通る（`FIVE_OF`）。`REAL_SIZES` などの表へは足さず、寸法は `size` に書く
- ヘッドは `sides`（つまみの側）と `tilt`（傾き）を付ける。輪郭の曲線は10本くらいに抑える（30本だと面が約4,000増える）
- 選ぶ所はパーツの「バリエーション」。`face_instrument_meta.js` の `STRING_PAIRS` に組を足す
