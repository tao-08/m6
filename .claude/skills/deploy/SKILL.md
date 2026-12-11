---
name: deploy
description: 本番サーバーへ反映する。「デプロイして」と言われたとき、または本番反映・公開を頼まれたときに使う。GitHub Actions の Deploy ワークフローを gh で起動する。
---

# デプロイ（本番反映）

- ドライランは省略する（ユーザー指示）。「デプロイして」で直接本番実行: `powershell -NoProfile -File scripts/deploy.ps1 -Prod`（起動〜完了待ち〜結果表示まで約20秒）
- ドライランが必要なときだけ `-Prod` なしで実行。失敗理由は jobs / annotations API で確認（ログ本体はプロキシで取れない）
- 未コミットの変更があれば、先にコミットして main に push してから実行する
- gh は winget で導入済み。PATH に無いときはスクリプトが自動で読み直す
- ワークフロー: `.github/workflows/deploy.yml`。最初に `php v3/tests/run.php` を実行し、失敗すると本番に上がらない。原因は手元で同じコマンドを実行して確認する
- 本番に上がるのは main ブランチの `v3/` だけ。作業ブランチの変更は main にマージしてからデプロイする
- `config.php` は本番サーバー専用。デプロイ対象から除外されている（絶対に上書きしない）
- FTP の接続情報は GitHub Secrets（FTP_SERVER / FTP_USER / FTP_PASSWORD / FTP_DIR、任意で FTP_PROTOCOL / FTP_PORT）。Claude は値を見ない・入力しない
