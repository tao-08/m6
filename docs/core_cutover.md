# コアサーバー切り替え

移行先: コアサーバー CORE-MINI（`tao@m48.coreserver.jp`）。2026-12-16 に `abbeyroad.online` を現行サーバーから切り替えた。
凡例: 👤 = ユーザーの操作（ログイン・パスワードが要る）、🤖 = Claude の操作。

## 構成（コア）

| 項目 | 内容 |
|---|---|
| サイトのフォルダ | `~/public_html/abbeyroad.online/`（`v3/` の中身。将来、別サイトを同居させる場合は `~/public_html/` の下に別のフォルダを作る） |
| PHP | 画面は `php85`（8.5.13）。コマンドラインは `/usr/local/bin/php85cli`（`php` は 7.4 なので使わない） |
| DB | `tao_abbeyroad`（ユーザーも `tao_abbeyroad`）。接続は `config.php` の `production`（サーバーだけにある。デプロイで上書きしない） |
| DNS | カラフルボックス（`ns1.cbsv.jp`・`ns2.cbsv.jp`）。A は `202.172.26.49`。MX は `abbeyroad.online` 自身（A に追従） |
| メール | SPF `ip4:202.172.26.49` を追加済み。SPF・DKIM・DMARC がすべて pass。受信は `contact@abbeyroad.online` のメールボックス |
| デプロイ | `main` への push → GitHub Actions の FTPS。Secrets（`FTP_*`）はコアの情報。`FTP_DIR` は `/public_html/abbeyroad.online/` |
| 定期処理（cron） | コアは **1 時間に 1 回まで**。`~/cron_worker.sh`（毎時 0 分。起動すると約 59 分のあいだ毎分 `lib/cron_worker.php` を動かす。ロックで二重起動を防ぐ）と、`~/eat_hours_cron.sh`（毎日 4 時）をパネルの「CRONジョブ」に登録 |
| バックアップ | GitHub Actions の Backup（2 日に 1 回）が `https://abbeyroad.online/backup_dump` を呼ぶ。`login_attempt` は含まれない |

## 切り替えの順番（次に同じことをするとき）

1. 👤 現行の管理者ページ → 「メンテナンス」で開始する
2. 🤖 Backup を手動実行（`gh workflow run backup.yml`）。復号して、最後が `-- backup complete` か確かめる
3. 🤖 コアの `~/migrate/` に置く。👤 `setup_db.sh` を実行（DB のパスワードを入力）。🤖 `login_attempt` を `schema.sql` から作り、全表の行数をダンプと照合する
4. 👤 DNS で `abbeyroad.online` と `www` の A を `202.172.26.49` に変える（TTL は 300 秒にしておくと戻しやすい）
5. 👤 反映後、コアの「ドメイン設定」で `abbeyroad.online` を追加する（反映前は「IPアドレスを当サーバに向けて下さい」と出て失敗する）。PHP 8.5・SSL を設定する
6. 👤 セッションを移す（任意）。現行の `storage/sessions/sess_*` を、コアの `/public_html/abbeyroad.online/storage/sessions` に FTP で入れる。移さなければ全員が再ログインになる
7. 👤 管理者でログインして確認し、メンテナンスを終了する
8. 👤 現行の cron を止めてから、コアの cron を登録する（二重に動くと通知が 2 回届く）
9. 👤 GitHub の Secrets をコアに向ける。🤖 Deploy のドライランで確認してから push する

## つまずいたところ

- バックアップに `login_attempt` が入らない。復元後に作らないとログインが 500 になる
- サーバー間コピーは、本番ドメインのサイトを作ってからしか使えない。ドメイン追加は DNS を向けたあとにしかできない
- サーバー間コピーのホストに `abbeyroad.online` を入れると、コア自身に接続して「パスワードが違う」になる。現行は `tky-tada001.cbsv.jp`
- 公開フォルダがシンボリックリンクだと、パネルのフォルダ選択で選べない。実フォルダにする
- FTP ソフトのコピー先がこのリポジトリの `v3/` になり、セッションのファイル（公開してはいけない）が混ざった。`.gitignore` に `sess_*` を足した

## 切り替え後に残ること

- `www.abbeyroad.online` は、コアに未登録（404）。使うなら「ドメイン設定」で同じ公開フォルダに追加する
- DNS の TTL を 3600 秒に戻す。SPF から旧 IP `ip4:183.90.180.51` と `include:_spf.cbsv.jp` を外す
- 外部サービスの API キーに IP 制限があれば、コアの IP `202.172.26.49` を足す（Gemini・Google Maps・ACRCloud・NAVITIME など）
- 現行は、しばらく止めずに残す。契約をやめる前に、DB・添付ファイルを GitHub 以外にも保存する
- コアの `~/migrate/` を掃除する
- `cron_worker.sh` の 1 時間続く処理を、コアが途中で止めないか、登録後に確認する
