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

## ビリヤード（billiards.php・billiards_vs.php）

- 9ボール。球の動き・反則・CPU の打ち方はすべて PHP（`lib/billiards.php`）が計算し、画面（`assets/billiards_table.js`、three.js）は返ってきたコマを再生するだけ。勝つとアビーが付くので、ブラウザには勝敗を決めさせない
- 対戦の部屋は `billiards_room` / `billiards_player` / `billiards_chat`（`migrations/196_billiards_room.sql`）。作りはリバーシの対戦と同じ
- 音（`assets/billiards_sound.js`）は、PHP がコマと一緒に返す「当たった時刻・種類・強さ」に合わせて鳴らす
- 勝ちのアビーは、自分の打数が少ないほど多い（`casino_billiards_pt`。12打で想定額、最大1.5倍）。対戦の降参にはこの増額を付けない
- 跳ね返りガイドは、CPU 戦では画面のボタン、対戦では部屋を作る人が決める

## アビーコレクション（face.php）
- パーツを選んで3Dの顔を作る。作った顔は公園・スタジオ・ライブに出る。定義と検証は `lib/face.php`、API は `api_face.php`、絵と部屋は `assets/face_*.js`（three.js はトゥーンの `assets/toon/vendor/` を使う）
- 表 `face`（`migrations/197_face.sql`）。だれの顔かは `member_id` か `name`（メンバー以外）のどちらか一方。絵は持たず、整数だけの `parts` を保存する
- 非公開（`is_private`）の顔は、取り出す SQL の条件で作った本人以外に返さない。管理者も同じ
- 上限は1人100体、同じ相手には10体（`FACE_MAX`・`FACE_PER_PERSON`）。上書きは作った人だけ。削除は作った人と、公開の顔は描かれた本人と管理者も
- 好きなもののリクエストは問い合わせ（分類「要望」）に入る
- 部屋は公園（すべり台・ブランコ・ピクニック）・スタジオ（1部屋に1組・5人まで。人数に合わせて Ast・Bst・Cst… と増える）・ライブ・ラーメン屋・シークレット（非公開の顔と自分。非公開がある人にだけ出る）。指やマウスで見る角度と位置を変えられ、地面の近くまで寄れる（`assets/face_world.js`・`face_rooms.js`）
- 写真はブラウザの中だけで作り（`face_camera.js`・`face_photo.js`）、サーバーへ送らない
- ギターとベースは `assets/guitar_*.js`。形のデータは `guitar_shapes.js`（ヘッドは `guitar_head_data.js`）、組み立ては `guitar_build.js`、部品は種類ごとのファイル（各ファイルの先頭に担当を書いてある）。キーボードと持ち物は `face_items.js`。ドラム・アンプとスタジオの部屋は `face_stage_gear.js`（壁とドラムの色は `STUDIO_LOOKS`）。ファイルを足したら `lib/instrument_modules.php` にも足す。`curves` を持つ形は SVG の path をそのまま使う（胴は 1000 が 1）。ヘッドも `curves` に `head`・`pegs`・`buttons`・`nut` を足すと差し替わる
- 楽器シミュレーターのステッカーは、部員が追加した画像を全員で使う（1人12枚、消せるのは本人と管理者）。画像は `storage/stickers/`、表は `instrument_sticker`。本番に出したら `migrations/203_instrument_sticker.sql` を流す（流すまでは「画像を追加」が出ない）。貼った位置は端末に保存し、お気に入りの楽器の分は `instrument_favorite.stickers` にも保存してギャラリーに出す（`migrations/204_instrument_favorite_stickers.sql` を流すまでは出ない）。組み合わせを保存する列は `migrations/205_instrument_favorite_parts.sql` と `206_instrument_favorite_parts.sql` で広げる
- 楽器シミュレーター（`instrument_sim.php`）はコレクションと同じ楽器データを、リアル表示（`p.real`。材質と照明は `assets/instrument_real.js`、ネジは常に描く）で描く。材質は `guitar_paint.js` の `finishOf`（色 → 質感）と、胴の塗装に付ける `finish: 'body'` で決まる。部品の色を足したら `finishOf` も確かめる。曲線の形に `real`（実物の写真で測った弦の長さ・フレットの数・ネックの幅、必要なら胴の輪郭）を書くと、コレクションでは使わずシミュレーターだけその寸法で描く
- 楽器の音（楽器シミュレーターの「サウンド」・ギャラリーの「演奏する」・`instrument_play.php`）は録音を使わず、弦の動きを1秒 44,100 コマで計算して鳴らす。楽器の項目 → 弦・木・ピックアップの数字は `assets/instrument_sound.js`、数字 → 波形は `assets/instrument_voice.js`（Worker）、弾く画面は `assets/instrument_play.js`。押してすぐ鳴るように、出だしだけを先に計算して流し、続きは流している間に差し替える（`assets/instrument_tape.js`。テストは `node v3/tests/instrument_tape.test.mjs`）。回路の絵は `assets/instrument_circuit.js`、ピックガードや胴を透かして3Dの配線を光らせるのは `assets/instrument_xray.js`（どちらも、計算した電流の大きさで光る。配線の道は `guitar_inside.js` の `flow`）。3D のつまみとピックアップの切り替えを動かすのは `assets/instrument_turn.js`（つまみの役目の並びは `guitar_wiring.js` の `pots`。PRS の小さい切り替えやグレッチのトーンの切り替えなど、ピックアップを選ぶ以外の切り替えは `instrument_sound.js` の `switchesOf`）、3D の弦を弾いて揺らすのは `assets/instrument_strings.js`。演奏の画面では、ギターとアンプの間にエフェクターを入れられる（3D は `assets/instrument_pedal_front.js` と `pedal_model.js`、音は `assets/instrument_pedal.js`）。管理者だけに戻すときは `lib/instrument_modules.php` の `INSTRUMENT_SOUND_ADMIN_ONLY` を true にする。形やピックアップを足したら `instrument_sound.js` の表にも足す。木による音の差は実物どおりわずかにしてあり、大きくしない。同じ種類の木の重さの違い（平均の ±20%）は `DENSE`。弦の種類・太さ・木材は `gtTone` / `baTone` の1つの数にまとめる。テストは `node v3/tests/instrument_sound.test.mjs`
- f字孔のある形（グレッチ・ES-335・リッケンバッカー・シンラインなど）の胴は、表板・裏板・中の空気・真ん中の木・ネックの揺れをまとめて先に解き、表（`assets/instrument_box_data.js`）にしてある。弦の減り方と、ピックアップが表板ごと揺れる分に効く。表は `tools/instrument_box/` で作り直す（形・板の厚み・真ん中の木の幅を変えたとき）
- アーム（ビグスビー・シンクロ・フロイドローズなど）は 3D の腕をつかんで動かす（`assets/instrument_arm.js`）。弦ごとの高さは `assets/instrument_bend.js` の計算。動く部品の範囲は、描くときに `b.moving('arm'・'rock'・'spring', …)` で囲み、軸を `b.hinge` に書く。新しいアームを描いたら両方を足す（`tests/instrument_sound.test.mjs` が抜けを見つける）
- サウンドのアンプは `assets/instrument_amp.js`（AudioWorklet）。全部の弦を混ぜた後の電圧に対して、真空管（Koren の式。JC は FET）・トーン回路・位相反転と帰還・出力段と電源・出力トランス・スピーカーを1コマずつ解く。毎コマ動く中心の計算だけは C（`assets/instrument_amp.c`）で書き、WebAssembly にして `instrument_amp.js` の `CORE` に埋め込む。C を直したら `php v3/tests/build_amp.php`（clang と lld が要る）。アンプの追加は `AMPS` と `CAB` に足す。箱は、密閉なら中の空気のばね（共振が上がる）、背面開放なら裏の音の打ち消しとして解く。コーンの高い音の出方は、メーカーの周波数特性のグラフに合わせてある（`CONES`）。プレゼンスと AC30 のカットも回路のつまみ。帰還は1コマ遅らせると発振するので、出力段の式と一緒に解いている。「アンプの中」の絵は `assets/instrument_amp_view.js`。`createAmp` の `probe` が返す実際の電流を 1/100 の速さで流す（アンプを足したら `LAYOUT` にも足す。配置は実物の写真を測った表で、アンプごとに `assets/instrument_amp_<名前>.js` の `SPACE_*`。同じ表から、平面は `assets/instrument_amp_flat.js`、3D は `assets/instrument_amp_3d.js` が描く。「透視」は `assets/instrument_amp_whole.js` が外側の3D（`amp_panel.js`）を透かし、中身とスピーカーを入れる。入れる位置は `PLACE`。3D は選んだときだけ読み込む）。つまみを回す実物の3Dは、形が `assets/amp_panel.js`、画面への組み込みが `assets/instrument_amp_front.js`。実物に無いつまみだけスライダーで出す。HA3500 は `hartkeAmp` で、オペアンプの段も回路図の抵抗とコンデンサのまま解く（部品 `O` = 理想のオペアンプ。電源での頭打ちは段の外で付ける）。箱はバスレフ（`CAB` の `vents`）。JCM2000 は DSL100 で、`knobs.mode`（clean・crunch・lead1・lead2）で回路のつなぎ方が変わる。入力のジャックは `AMPS[kind].jacks`（印字の名前・効くつまみ・ギターから見た抵抗・違う所の回路）で、`knobs.jack` に id を渡すと回路を組み直す。ギターの側には、その抵抗を `load` として渡す（`instrument_voice.js`）。中の絵は、挿したジャックの列だけに信号が流れる（別の列の値は `aside` が `probe` の後ろに足す。混ざった後の道は `other`）。リバーブ・揺れ・ブライト（`reverb`・`speed`・`depth`・`sway`・`bright`）は `AMPS[kind].jacks[jack].knobs` にある物だけが効く。段で切り替わる物は `AMPS[kind].switches`（並びはその段の印字、`''` は切。1つだけなら入・切）。JC-120 は、原音と揺れる音を左右のスピーカーに分け、空気の中で混ざる遅れと大きさ（`airOf`）を足して左右2つの音で出す。`AudioWorkletNode` の `outputChannelCount` は `[2]`。テストは `node v3/tests/instrument_amp_eq.test.mjs`（EQ と実機の測定の比較）、`node v3/tests/instrument_amp.test.mjs`
- 歪みのエフェクター（OD-3・BD-2）の音は `assets/instrument_pedal.js`（AudioWorklet の `isim-pedal`）。アンプの手前に置き、`{ kind, knobs: { level, tone, drive }, on, scale }` を送る。`scale` はアンプに送る値と同じ。回路図の抵抗・コンデンサ・ダイオード・FET・トランジスタを、部品の番号のまま網（`Net`）に並べて1コマずつ解く。毎コマ動く計算は `assets/instrument_pedal.c`（直したら `php v3/tests/build_amp.php`）。機種の追加は `PEDALS`。つなぎ間違いは ngspice に同じ回路を書いて見つける。テストは `node v3/tests/instrument_pedal.test.mjs`
- 楽器工房（`instrument_workshop.php`。画面は `instrument_sim.php` と同じ）: 工程と保存は `assets/instrument_steps.js`（順番はネックの付け方で変わる。`ORDERS`）、途中の姿と動きは `assets/instrument_making.js`、胴の中（ザグリ・電装）は `assets/guitar_inside.js`。どの端子からどこへ線を引くかは `assets/guitar_wiring.js`（出典と推定の区別もここ。形を足したらここにも足す。テストは `node v3/tests/instrument_wiring.test.mjs`）。`guitar_build.js` は `p.making` のとき、`b.part('名前')` で面ごとに部品の名前を持つ。部品の描き方を足したら、どの工程で付く部品かを `b.part` で書く。組み立て中の楽器は端末の `isim-state` に、普段の編集とは別に保存する
- 項目を足すときは `assets/face_parts.js` の `FIELDS` と `lib/face.php` の `FACE_FIELDS` を同時に直す（`tests/face.php` が比べる）。部屋の割り振り・写真の構図・人物の組み立てのテストは `node v3/tests/face.test.js`・`face_photo.test.js`・`face_model.test.mjs`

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

## バックアップ（DB とファイル・1日おき・30日分）

GitHub Actions（`.github/workflows/backup.yml`）が1日おきに本番の `backup_dump.php` を呼び、DB 全体のダンプと、DB の外にあるファイル（`storage/live_images/` の添付画像・`assets/sheets/uploads/` の型紙）を**暗号化して**アーティファクトに30日間残す。
このリポジトリは公開なので、アーティファクトは誰でも落とせる。ダンプにはパスワードのハッシュ・メールアドレスが入るため、暗号化は必須。
`storage/drive_cache/`（Google ドライブの音源のキャッシュ）は取り直せるので入れない。
`storage/audio/`（サーバーに置いた音源の元ファイル）は大きすぎて GitHub に載せられないので、**このバックアップに入らない**。サーバーだけが保管先なので、別に写しを取ること。

## サーバーに置く音源

- 置き場: `storage/audio/<ID>.orig`（元のファイル。ダウンロードはこれ）と `.dat`（再生用の作業コピー。初めて流すとき 160k に置き換わる）。ID は `loc_` + 24 桁。実装は `lib/audio_store.php`
- 受け皿: `storage/audio_inbox/<ライブID>/`。FTP/SSH で置くか、ライブ編集 →「ファイルをバンドに割り当て」のアップロードで入る。割り当てると `storage/audio/` へ移る（`live_drive.php`）
- バンドから外しても `.orig` は消さない（手で消す）
- ドライブからの移行: `php lib/migrate_audio_to_server.php`（見るだけ）→ `--run`（実行。`--limit=N` で試し）。ドライブのファイルは消さない
- YouTube 自動投稿の MP3 は `api_yt_mp3.php` でここへ送る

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

ファイルは同じアーティファクトの `abbey-日付.tar.gz.gpg`。復号して `v3/` で展開する（同じ名前のファイルは上書きされる）。

```bash
gpg --pinentry-mode loopback -d -o files.tar.gz abbey-20261024-1800.tar.gz.gpg
tar -xzf files.tar.gz -C v3
```

## ライブ動画の自動アップロード

バンドページの「動画をアップロード」→ Google フォームで動画を受け取る → GitHub Actions（`.github/workflows/yt_pipeline.yml`・`scripts/yt_pipeline.py`）が30分ごとに:

- 送られた動画（1回答に1本）を YouTube に限定公開で上げる。フォームの「サムネイル」があれば付ける（チャンネルの電話番号確認が要る。付けられなければ付けずに進む）。タイトルはフォームの「動画タイトル」（「動画を送る」で「9月 バンド名」が入っている。先頭の「9月」はライブの編集画面で変えられる。初期値はライブ名から「ライブ」を除いたもの）、概要欄はフォームの「概要欄」（「動画を送る」でセトリが入っている）。空ならサイトのセトリ（「1. 曲名」。SE は除く。上げたときに無ければ「処理」を「セトリ待ち」にして、入ったら書く）。ライブの編集で貼った再生リストに足す（貼っていなければ、ライブ名の再生リストを限定公開で作る）
- どの動画も `動画ID.mp3` にして MP3 のフォルダへ置き、バンドに YouTube と MP3 を貼る（`api_yt_upload.php`）。要らない音源はバンドの編集で外す
- フォームから上げた動画は、バンド編集の「フォームから送った動画」でタイトル・概要欄・サムネイルを直せる（そのバンドのメンバーと幹部だけ。`api_yt_video.php`）。サイトのタイトルはすぐ変わり、YouTube には次の回（30分以内）に反映する。それまで「反映待ち」が付く。サイトで直した動画は、あとでセトリが入っても概要欄を上書きしない
- ドライブの空きが 5GB を切ったら、処理が済んだ動画を古い順に完全に消す。済んでいない動画は消さない

進み具合は回答シートの右端の「YouTube」「処理」「削除」列に書かれる。失敗した行は次の回にやり直す（「処理」を空にすれば最初から）。

**制限**: YouTube への動画のアップロードは1日100本まで。API で上げた動画は、YouTube の [API の審査](https://support.google.com/youtube/contact/yt_api_form) が通るまで**非公開**になる（通るまでは YouTube Studio で限定公開に直す）。15分を超える動画はチャンネルの電話番号確認が要る。

### 初回の設定（1回だけ）

`bash scripts/yt_setup_wizard.sh`（Git Bash）が順に案内する。アカウントは2つ使う。

- **サークルのアカウント**（毎年変わらないもの）… フォーム・ドライブ・MP3 のフォルダ・Google Cloud。違うアカウントでフォームを作ると動画を消せない
- **その年の YouTube チャンネルのアカウント** … 1 と 5 の YouTube のトークンだけ。毎年替えるときは `bash scripts/yt_setup_wizard.sh --youtube`

1. YouTube … https://www.youtube.com/verify で電話番号確認
2. MP3 のフォルダ … 今の「MP3 を紐付け」のフォルダを使う（「リンクを知っている全員」に共有済み）。持ち主が別ならサークルのアカウントを編集者で共有に足す。URL の `folders/` の後ろが `MP3_FOLDER_ID`
3. Google フォーム … 質問は5つ（質問文の「バンド」「タイトル」「概要」「動画」「サムネ」で列を見分ける。動画が2本以上なら1本ずつ送る）
   - 記述式「バンド」（必須）
   - 記述式「動画タイトル」（任意。空ならサイトの初期値）
   - 段落「概要欄」（任意。空ならサイトのセトリ）
   - ファイルのアップロード「動画」（必須・動画のみ・ファイル数 1・最大 10GB）
   - ファイルのアップロード「サムネイル」（任意・画像のみ・ファイル数 1・最大 10MB）
   - 「回答」タブ → スプレッドシートにリンク。シートの URL の `/d/` と `/edit` の間が `SHEET_ID`
   - ⋮ →「事前入力したリンクを取得」→ バンドに test、動画タイトルに title、概要欄に desc と入れて「リンクを取得」。`?` より前が `form_url`、`entry.数字=test` が `band_entry`、`entry.数字=title` が `title_entry`、`entry.数字=desc` が `desc_entry`
4. Google Cloud（サークルのアカウントのプロジェクト）
   - 「ライブラリ」で YouTube Data API v3・Google Drive API・Google Sheets API を有効にする
   - OAuth 同意画面の公開ステータスを「本番環境」にする（「テスト」のままだと7日で止まる）
   - 認証情報 → OAuth クライアント ID（ウェブ アプリケーション）。承認済みのリダイレクト URI に `https://developers.google.com/oauthplayground`
5. リフレッシュトークンを2つ … https://developers.google.com/oauthplayground → ⚙ で「Use your own OAuth credentials」に4のクライアントを入れる → スコープ欄に入れて Authorize →「Exchange authorization code for tokens」→ Refresh token
   - `GOOGLE_REFRESH_TOKEN` … サークルのアカウントで `https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/spreadsheets`
   - `GOOGLE_YT_REFRESH_TOKEN` … YouTube のアカウントで `https://www.googleapis.com/auth/youtube`（出たらチャンネルを選ぶ）
6. 合言葉 … バックアップと同じやり方で乱数を作り、本番の `config.php` の `yt_upload.token` と Secrets の `YT_UPLOAD_TOKEN` に同じ値。`config.php` に `form_url`・`band_entry`・`title_entry`・`desc_entry` も入れる（`config.sample.php`）
7. Secrets … `gh secret set` で `GOOGLE_CLIENT_ID`・`GOOGLE_CLIENT_SECRET`・`GOOGLE_REFRESH_TOKEN`・`GOOGLE_YT_REFRESH_TOKEN`・`YT_UPLOAD_TOKEN`・`SHEET_ID`・`MP3_FOLDER_ID`
8. `migrations/162_live_yt_playlist.sql`・`migrations/164_yt_video_edit.sql` を本番 DB で流す → デプロイ → 試しに1本送って、Actions タブ → YouTube upload → Run workflow
9. 送信ですぐ動かす … `bash scripts/yt_setup_wizard.sh --trigger`。フォームに Apps Script（`scripts/yt_form_trigger.gs`）を付け、送信されたらワークフローを起動する。トークンは GitHub の細かい権限のトークン（tao-08/m6 の Actions の読み書きだけ・期限なし。期限なしなので Actions 以外の権限は付けない）を、Apps Script のスクリプト プロパティ `GITHUB_TOKEN` に入れる。GitHub の定期実行は数十分遅れたり飛ばされたりするので、30分ごとの実行は取りこぼしの保険として残す

### 引き継ぎ（代替わり・YouTube のチャンネルを替えるとき）

YouTube のトークンは、作るときに選んだ**チャンネル**と**作った人**に結び付いている。次のときは、新しい代の人が `--youtube` を実行してトークンを作り直す（2ステップ・5分ほど）。

```powershell
cd abbey.online
& "C:\Program Files\Git\bin\bash.exe" scripts/yt_setup_wizard.sh --youtube
```

PowerShell には `bash` が無いので、Git の bash を場所を書いて呼ぶ（Git の入れ場所に合わせる）。`v3` の中で実行するときは `../scripts/yt_setup_wizard.sh`。

| 変わること | `--youtube` |
|---|---|
| 別のチャンネルに替える（同じ Google アカウントの別のブランドチャンネルも） | **必要**。新しいチャンネルを選ぶ。しないと古いチャンネルに上がり続ける |
| トークンを作った人が、チャンネルのオーナー・管理者から外れる | **必要**。外す**前に**新しい代の人が実行する。外したあとは止まる |
| 同じチャンネルのまま、管理する人を足す | 不要 |
| サークルのアカウントのパスワードを変える | 不要 |
| GitHub のトークンが漏れた・消した（止まると Apps Script からフォームの持ち主にエラーのメールが届く） | `--youtube` ではなく `--trigger` をやり直す。漏れたら先に GitHub でトークンを消す。止まっているあいだも30分ごとの実行で遅れて上がる |
| リポジトリ（tao-08/m6）を別のアカウントに移す | `--trigger` をやり直す。Apps Script の `WORKFLOW_URL` のリポジトリ名も直す |
| GitHub のトークンを作った人が、リポジトリを触れなくなる | `--trigger` をやり直す（新しい代の人のトークンにする） |
| Apps Script の `setup` を実行した人が、フォームを編集できなくなる | 送信のトリガーはその人のアカウントで動くので止まる。外す**前に**、新しい代の人がフォームのスクリプト エディタで `setup` を実行する。前の人のトリガーは前の人にしか消せないので、前の人に「トリガー」画面で消してもらう（残っていても、1回の送信で2回動くだけで壊れはしない）。止まっているあいだも30分ごとの実行で遅れて上がる |
| サークルのアカウントそのものを替える | `--youtube` では済まない。フォーム・ドライブ・シートがそのアカウントのものなので、初回の設定からやり直す |

- フォーム・ドライブ・シート・MP3 のフォルダは、チャンネルを替えてもそのまま使う
- 再生リストは、新しいライブから新しいチャンネルに自動で作られる。チャンネルを替えたあとに前のライブの動画が送られたら、再生リストには足さずに進む
- 止まったかどうかは、Actions タブ → YouTube upload が赤くなっているかで見る。替えたあとは試しに1本送って確かめる

機能の一覧・PDF 対応・コードを読む順番は v2 の README と同じ。v3 だけの追加は `artist.php`（アーティスト別の歴代コピー一覧・表記ゆれの統合）。

## 写真当てクイズ（quiz.php・quiz_play.php）

- 合宿の班対抗クイズ。出題者は部員（`quiz.php`）、回答する端末はログインなし（`quiz_play.php`、参加コード6桁）
- 本番に出す前に `migrations/201_photo_quiz.sql` を本番 DB で流す
- 回答は端末ごとに持つ。通常は班で最後に打った内容、早押しは班で最初に送信した内容が班の回答（2つ目以降も残す）。早押しの順番は、届いた順ではなく押した時刻（端末の時計をサーバーに合わせたもの）で決める
- 電波が悪くても写真がそろって出るように、写真は出題の前に全端末へ配り、出題では開始の時刻だけを伝える。通信はポーリング（出題中1秒、待機中2秒）
- 写真は `quiz_photos/` に乱数の名前で置き、Apache がそのまま配る。30台が一斉に受け取っても PHP の同時実行数の上限（10）に当たらないようにするため。URL を知っていればログインなしで開ける
- 写真は、最後の出題から7日（出題していないクイズは作成から30日）で自動削除。バックアップには入らない
