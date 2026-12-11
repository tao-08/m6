---
paths:
  - "v3/**/*.php"
  - "v3/assets/app_form.js"
  - "v3/assets/studio_info.js"
---
# 自動保存の基準

- 設定・名前の変更のような小さな編集は、保存ボタンを置かず `<form data-autoform>` にする。実装は v3/assets/app_form.js の `setupAutoform`、PHP 側の部品は v3/lib/autosave.php。**新しく自動保存を作らず、必ずこれを使う**
- 付けたフォームには、右下の状態アイコン（保存済み・保存中・未保存・失敗）と、左下の元に戻す・やり直し（Ctrl+Z / Ctrl+Y）が自動で付く。JS は足さない
- PHP は `autosave_requested($_SERVER)` のとき、保存後に `flash()` + `redirect()` の代わりに `autosave_done()`（204）を呼ぶ。失敗は `autosave_fail('文')`（422）。プルダウンのように選んだ値そのものが断られる欄は `autosave_fail('文', true)` で画面を元の値に戻す。`verify_csrf()` は今までどおり先に呼ぶ
- 保存ボタンは JS が動かないときの保険として残す。`.form-actions` の中なら自動で隠れる。それ以外の場所は `data-autoform-hide` を付ける
- **統合・削除・パスワード変更など、元に戻せない操作や確認が要る操作には使わない**（ボタン + `data-confirm` のまま）。名前の変更が統合になる画面（admin_days）も対象外
- 入力欄の中に `name="action"` の hidden があるとき、`form.action` はその欄を指す。JS で送り先を読むときは `getAttribute('action')` を使う
- 古い独自の自動保存（`form[data-autosave]`・`bindAutosave`・`api_artist_save`）は廃止済み。すべて `data-autoform` に統一した
- オプション: `data-autoform-no-undo`（同じページに別の元に戻すがあるとき。時間割・スタジオ情報）、`data-autoform-blur`（打っている間は送らず、欄を離れたときだけ保存。アーティスト名）
- 欄が表の中など form の外にあるときは、`form="フォームのid"` で属させる（イベントは JS が拾う。アーティスト）
- 保存の前後に独自の処理が要る画面は、フォームの `autoformHooks`（hold / wait / begin / after / end）と `window.autoform`（touch / flush / state / resync / enqueue）を使う。例は studio_info.js
- 導入済み: account.php（設定）、users.php（権限・紐付け・招待コード）、admin_venues.php（会場名）、instruments.php、sched_me.php（時間割）、studio_info.php、admin_artists.php（名前・ふりがな・別称）
