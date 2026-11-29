# AbbeyRoad.online v3 — 合理的な DB 設計版

v2（既存の `local_abbeydb` に合わせた版）と**画面・機能は同じ**まま、DB を一から設計し直した版。
「同じアプリを、DB の設計だけ変えたらコードがどう変わるか」を v2 と見比べて勉強できるようにしてある。

- DB: `abbey_v3`（`schema.sql` を流す。local_abbeydb とは別の DB）
- 設計の理由は `schema.sql` のコメントに全部書いてある

## ER 図

```
live ──< live_day ──< band >── band_member ──< member ── user_account
            │          │  │        │    ╲
          venue   artist  │   instrument ╲
                          └──< song ──< song_performer（曲ごとに誰が何を弾いたか）
```

| テーブル | 主キー | ポイント |
| --- | --- | --- |
| `live` | live_id | `UNIQUE(fiscal_year, name)`、年度は `SMALLINT` + `CHECK` |
| `live_day` | live_day_id | `UNIQUE(live_id, label)`、日付・会場は不明なら `NULL`、`ON DELETE CASCADE` |
| `venue` | venue_id | `UNIQUE(name)` |
| `artist` | artist_id | **新設**。「ヨルシカ（安田）」と「ヨルシカ（八木）」が同じヨルシカだと DB が分かる |
| `band` | band_id | `UNIQUE(live_day_id, play_order)`、開始/終了時刻、`CHECK(end_time > start_time)` |
| `instrument` | instrument_id | `sort_order` で表示順を DB が持つ。「ギターボーカル」は作らない |
| `band_member` | **(band_id, member_id, instrument_id)** | 唯一の中間テーブル。兼任は2行 |
| `member` | member_id | `UNIQUE(name)`、ふりがな・入部年度は不明なら `NULL` |
| `song` | song_id | **新設**。セットリスト。`UNIQUE(band_id, track_no)` |
| `song_performer` | **(song_id, member_id, instrument_id)** | **新設**。外部キーを `band_member(band_id, member_id, instrument_id)` に張り、「バンドにいない人・楽器」を曲の演奏者にできないことを DB が保証 |
| `member_favorite_album` | **(member_id, sort_order)** | **新設**。好きなアルバム（最大30枚）。Spotify（キーが無い・失敗したら iTunes）から取った内容をスナップショット保存。`UNIQUE(member_id, source, album_id)` |
| `band_like` | **(band_id, user_id)** | **新設**。バンドのお気に入り（❤）。画面には数だけ出す（匿名）。複合主キーで1人1バンド1回 |
| `user_account` | user_id | `UNIQUE(login_id)`、`UNIQUE(member_id)`（1メンバー1アカウント）、`is_admin` は `NOT NULL` |

## v2（local_abbeydb）から何を変えたか・なぜか

| local_abbeydb | v3 | 理由 |
| --- | --- | --- |
| `band_member` と `band_member_instrument` の2つ | `band_member` 1つ（楽器込み） | 同じ事実を2か所に書くと食い違う（正規化） |
| 中間テーブルに主キーなし | 複合主キー | 同じ行の二重登録を DB が拒否する |
| 楽器マスタに「ギターボーカル」 | Vo と Gt の2行 | 組み合わせをマスタに入れると「Vo の人数」が数えにくい |
| アーティストの概念なし | `artist` テーブル | 「よくコピーされるアーティスト」が `GROUP BY` 1発。`artist.php` が作れる |
| 日付不明を `0000-00-00` | `NULL` | 「値がない」は NULL。0000-00-00 は MySQL の設定次第でエラーになる |
| `YEAR` 型の年度（0000 が入る） | `SMALLINT` + `CHECK` | ありえない値を DB が拒否する |
| 出演時刻を保存しない | `band.start_time / end_time` | 休憩を時刻の隙間から計算できる（休憩は保存しない） |
| `ON DELETE` 指定なし | `CASCADE` / `SET NULL` / `RESTRICT` | 消すときの動きを DB が保証。PHP で「孫→子→親」の順に消さなくていい |
| `is_admin` が NULL 可 | `BOOLEAN NOT NULL DEFAULT FALSE` | NULL と 0 の2種類の「管理者じゃない」をなくす |
| `name_kana` が NOT NULL（初期値なし） | NULL 可 | 不明なものに '' を入れさせない |
| UNIQUE なし（venue / live / 日程） | UNIQUE あり | 「探して無ければ作る」を `INSERT IGNORE` 1文で書ける |

### コードが短くなったところ（v2 と見比べてみよう）
- `lib/repository.php` の `delete_live_day()` / `merge_members()` / `attach_members()`
- `stats.php` の「よくコピーされるアーティスト」（PHP での集計 → SQL の GROUP BY）
- `live.php` の楽器の並び順（PHP の配列 → `ORDER BY i.sort_order`）

### 逆に注意が必要になったところ
- `renumber_bands()`: 出演順が UNIQUE なので、並べ替えは「いったん +1000 に逃がしてから振り直す」2段階
- `live_edit.php`: UNIQUE 違反（SQLSTATE 23000）を catch してメッセージにしている
- `INSERT IGNORE` は UNIQUE 以外のエラー（外部キー違反など）も黙って無視する。入れる値は事前にチェックすること

## 曲（セットリスト）と曲ごとの演奏者

- ライブ詳細の各バンドの「♪ 曲を登録」→ `songs_edit.php`
- 1曲 = 1枚のカード。メンバーごとに ☑（演奏したか）と楽器1・楽器2（ギターボーカルなら Vo と Gt）
- 曲だけ持ち替えた楽器は `band_member` にも自動で足される（`song_performer` の外部キーを満たすため）
- ライブ詳細ではセットリストを開くと、「Aは不参加」「B: Key」など**いつもと違うところだけ**表示
- バンド編集でメンバーを外すと、その人の曲ごとの記録も `ON DELETE CASCADE` で消える
  → そのためバンド編集は「全部消して入れ直す」ではなく「差分だけ更新」（`sync_band_members()`）に変えた

すでに `abbey_v3` を作ってある人は `migrations/002_songs.sql`・`migrations/003_drop_meeting_time.sql` を順に追加で流すこと。
それ以降も `migrations/` のファイルを番号順に流す（例: アーティストの別名は `migrations/010_artist_alias.sql`）。

## 取り込みプレビューの Key / その他 列

名簿の「Key./その他」列は、セルごとにキーボード・コーラス・パーカッション・ヴァイオリン・サックス・その他から楽器を選べる。
1つのセルに2人いて楽器が違うときは `村田侑斗、丸野友多郎(Sax)` のように名前の後ろに書く。

## 集計（stats.php）

- 個人: 最多出演 / 最多演奏曲数（曲が登録されていればその人が弾いた曲数、無ければバンドの曲数）/ 1日の最多掛け持ち / レパートリーの広さ / 楽器別出演数ランキング
- 組み合わせ・その他: よく組むペア / よく組むトリオ / トリ回数 / よく演奏される曲 / コピーされたアーティスト ランキング / 会場

## セットアップ

1. phpMyAdmin で DB `abbey_v3`（照合順序 `utf8mb4_general_ci`）を作り、`schema.sql` をインポート
2. `config.sample.php` を `config.php` にコピーし、`local` と `production` の DB 接続情報を書く
3. `http://localhost/m6/v3/` → 新規登録（最初の人が管理者）→「取り込み」でタイムテーブルと名簿を入れる

### 本番サーバーへのアップロード

`config.php` にはローカルと本番の両方の設定が入っているので、`v3/` フォルダを**そのまま**アップロードすればよい。

- どちらの設定を使うかは `lib/bootstrap.php` の `app_env()` が決める（Windows → `local`、それ以外 → `production`）
- 本番も Windows だったり、自動判定を変えたいときは、サーバー側で環境変数 `APP_ENV` を `local` / `production` に設定する
- 判定に `Host` ヘッダー（`$_SERVER['HTTP_HOST']`）は使わない。外から書き換えられるので、本番が local 設定（debug ON）で動いてしまう
- DB の中身はアップロードでは移らない。phpMyAdmin でローカルの `abbey_v3` をエクスポート → 本番でインポートする

## バックアップ（DB・3日おき・30日分）

GitHub Actions（`.github/workflows/backup.yml`）が3日おきに本番の `backup_dump.php` を呼び、DB 全体のダンプを**暗号化して**アーティファクトに30日間残す。
このリポジトリは公開なので、アーティファクトは誰でも落とせる。ダンプにはパスワードのハッシュ・メールアドレスが入るため、暗号化は必須。
DB の外にあるファイル（掲示板などの添付画像・型紙の PDF）はこのバックアップに入らない。

### 初回の設定（1回だけ）

合言葉を2つ作る（32文字以上の乱数。PowerShell）。

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | % { $_.ToString('x2') })
```

1. `BACKUP_TOKEN` … 本番の `config.php` の `'backup_token' => '…'` と、GitHub の Secrets に**同じ値**を入れる（`gh secret set BACKUP_TOKEN`）
2. `BACKUP_PASSPHRASE` … 暗号化の合言葉。GitHub の Secrets（`gh secret set BACKUP_PASSPHRASE`）に入れ、**パスワード管理アプリなど GitHub の外にも必ず控える**（失くすと復元できない）
3. Actions タブ → Backup → Run workflow で1回手動実行して、成功するのを確かめる

`backup_token` が空・32文字未満のあいだは、`backup_dump.php` は何を送られても 404 を返す。

### 復元

アーティファクト（`abbey-日付.sql.gz.gpg`）を落として、復号 → 展開 → 流し込む。**流す先の DB のテーブルは DROP されて作り直される**ので、必ず先に中身を確認する。

```bash
gpg --pinentry-mode loopback -d -o dump.sql.gz abbey-20261024-1800.sql.gz.gpg   # 合言葉を聞かれる
gunzip -c dump.sql.gz | mysql -u ユーザー -p データベース名
```

Windows の PowerShell には `gpg` が入っていない。Git for Windows に付いているので、Git Bash で実行するか、`& "<Gitのフォルダ>\usr\bin\gpg.exe" …` とフルパスで呼ぶ。

phpMyAdmin から戻すときは、`gunzip` した `.sql` をインポートする。

## ライブ動画の自動アップロード

バンドページの「動画を送る」→ Google フォームで動画を受け取る → GitHub Actions（`.github/workflows/yt_pipeline.yml`・`scripts/yt_pipeline.py`）が1時間ごとに:

- YouTube に限定公開で上げる（名前はバンド名）。ライブごとの再生リスト（名前はライブ名・限定公開）に足す
- `動画ID.mp3` にして MP3 のフォルダへ置き、バンドに YouTube と MP3 を貼る（`api_yt_upload.php`）
- ドライブの空きが 5GB を切ったら、処理が済んだ動画を古い順に完全に消す。済んでいない動画は消さない

進み具合は回答シートの右端の「YouTube」「処理」「削除」列に書かれる。失敗した行は次の回にやり直す（「処理」を空にすれば最初から）。

**制限**: YouTube への動画のアップロードは1日100本まで。API で上げた動画は、YouTube の [API の審査](https://support.google.com/youtube/contact/yt_api_form) が通るまで**非公開**になる（通るまでは YouTube Studio で限定公開に直す）。15分を超える動画はチャンネルの電話番号確認が要る。

### 初回の設定（1回だけ）

すべて**フォームの持ち主・YouTube チャンネルと同じ Google アカウント**で行う（違うと動画を消せない）。

1. YouTube … https://www.youtube.com/verify で電話番号確認
2. MP3 のフォルダ … 今の「MP3 を紐付け」のフォルダを使う（「リンクを知っている全員」に共有済み）。URL の `folders/` の後ろが `MP3_FOLDER_ID`
3. Google フォーム … 質問は2つ
   - 記述式「バンド」（必須）
   - ファイルのアップロード「ライブ動画」（必須・動画のみ・ファイル数 1・最大 10GB）
   - 「回答」タブ → スプレッドシートにリンク。シートの URL の `/d/` と `/edit` の間が `SHEET_ID`
   - ⋮ →「事前入力したリンクを取得」→ バンドに適当に入れて「リンクを取得」。`?` より前が `form_url`、`entry.数字` が `band_entry`
4. Google Cloud（予定の「Google で連携」と同じプロジェクトでよい）
   - 「ライブラリ」で YouTube Data API v3・Google Drive API・Google Sheets API を有効にする
   - OAuth 同意画面の公開ステータスを「本番環境」にする（「テスト」のままだと7日で止まる）
   - 認証情報 → OAuth クライアント ID（ウェブ アプリケーション）。承認済みのリダイレクト URI に `https://developers.google.com/oauthplayground`
5. リフレッシュトークン … https://developers.google.com/oauthplayground → ⚙ で「Use your own OAuth credentials」に4のクライアントを入れる → スコープ欄に
   `https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/youtube https://www.googleapis.com/auth/spreadsheets` を入れて Authorize（YouTube のチャンネルを選ぶ）→ 「Exchange authorization code for tokens」→ Refresh token
6. 合言葉 … バックアップと同じやり方で乱数を作り、本番の `config.php` の `yt_upload.token` と Secrets の `YT_UPLOAD_TOKEN` に同じ値。`config.php` に `form_url`・`band_entry` も入れる（`config.sample.php`）
7. Secrets … `gh secret set` で `GOOGLE_CLIENT_ID`・`GOOGLE_CLIENT_SECRET`・`GOOGLE_REFRESH_TOKEN`・`YT_UPLOAD_TOKEN`・`SHEET_ID`・`MP3_FOLDER_ID`
8. `migrations/162_live_yt_playlist.sql` を本番 DB で流す → デプロイ → 試しに1本送って、Actions タブ → YouTube upload → Run workflow

機能の一覧・PDF 対応・コードを読む順番は v2 の README と同じ。v3 だけの追加は `artist.php`（アーティスト別の歴代コピー一覧・表記ゆれの統合）。
