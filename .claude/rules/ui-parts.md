---
paths:
  - "v3/**/*.php"
  - "v3/assets/**"
---
# UI 部品の基準

## ポップアップ（ツールチップ）
- ラベル・アイコンの説明は `title=` ではなく `data-tip`（PHP は `tip_attr('説明')`）で付ける。PC は乗せる、スマホはタップでフェード表示。外れたらすぐ消える
- 実装は v3/assets/app_ui.js の `setupTip`、見た目は `.album-tip`。新しく作らず必ずこれを使う
- 長い補足は `data-tip-from="#id"`（リンク付き）、複数の中身は `[data-tip-body]` を使う
- **操作ボタン（削除・閉じる・検索・追加など、押すと何か実行されるもの）には付けない**。押すたびに出てじゃまになるため。説明は `aria-label` と（PC用の）`title` のままにする
- `data-tip` を付けてよいのは「ラベル・状態アイコン・補足の ⓘ」など、押しても何も実行されないもの（楽器ラベル、セトリ ✓、メダル、ほか◯人 など）
- 押せない要素（span 等）に付けたら CSS で `cursor` を指定する（iOS でタップが届かないため）

## ラベル（上下中央揃え）
- 楽器ラベル・タグ・ピル・チップ・✓バッジの高さと中央揃えは v3/assets/app.css 末尾の「ラベルの規格」で一括管理する（`--label-h-sm/--label-h/--label-h-lg`）
- 新しいラベルのクラスを作ったら、そのリスト（`:is(...)`）に足す。個別に `line-height` や上下 `padding` で高さを合わせない
- 文中に置くラベルは `.label-inline` を足す（文字サイズに追従して行の中央に揃う）
- 日本語が上に寄って見える分は規格側で `padding-top: max(1px, .1em)` を足して補正済み。個別に補正しない

## 入力欄
- 入力欄（input / select / textarea）の見た目は、全部の input ではなく v3/assets/app.css の「`.search, .field input, ...`」のリストに入った入れ物の中だけに付く
- `.field` 以外の新しい入れ物に入力欄を置いたら、そのリストに `.新しいクラス input` を足す。個別に枠・角丸・余白を書かない（足し忘れるとブラウザ標準の見た目になる）

## タブ
- 切り替えのタブは `.tabs > .tab` で作る。選択中は `.is-active`（リンク・JS で切り替える `<button>`）か、中のラジオを checked（絞り込みは `.tabs--filter` + `<label class="tab"><input type="radio">`、即送信は `data-autosubmit`）
- 赤い丸が滑る動きは v3/assets/app_ui.js の `setupTabGlide` が全ページの `.tabs` に自動で付ける。個別に背景やアニメを書かない
- 丸ボタンの並び（ラジオの `.check` など）で選ばせる所はタブにそろえる

## 画面の組み方
- **スマホが基準**。まず幅 390px で成り立たせ、そのあと PC
- スマホで横に滑らせる表を作らない。閲覧だけの表は `.table--cards`、入力が多い表はカード化か `✎` → 下から出るシート（`row_edit_button` / `sheet_open`）
- 一覧に詳細を展開しない。人数は `people_count()` のポップアップにする
- 並べ替えは `app_sortable.js` の `createSortable`（表は `data-sort-save`）
- 入力欄にはラベルを付ける。プレースホルダーだけにしない（入力済みだと区別できない）
- 新しい見た目を発明しない。似た画面を 1 つ開いて合わせる
