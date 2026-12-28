#!/usr/bin/env bash
# 配信する JS・CSS から、コメントと余分な空白だけを除く（Deploy が「コメントを除く」を選んだときに使う）
#   使い方: scripts/strip-assets.sh <アセットのフォルダ>   例: scripts/strip-assets.sh v3/assets
#   ・変数名や処理は変えない（--minify-whitespace だけ。名前の短縮はしない）
#   ・ソース（Git）は変えない。Deploy の作業用コピーだけを書き換える
#   ・1つでも失敗したら止まる（Deploy は本番に進まない）
set -euo pipefail

dir="${1:?フォルダを指定してください}"
# esbuild は最初に一度だけ入れて使い回す（ファイルごとに npx を起動すると 1分ほど余計にかかる）
esbuild="${ESBUILD:-}"
if [ -z "$esbuild" ]; then
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  npm install --prefix "$tmp" --no-save --no-audit --no-fund --silent esbuild@0.25.10
  esbuild="$tmp/node_modules/.bin/esbuild"
fi

before=0
after=0
while IFS= read -r -d '' f; do
  case "$f" in *.min.js|*.min.css) continue ;; esac
  a=$(wc -c < "$f")
  $esbuild "$f" --minify-whitespace --legal-comments=none --allow-overwrite --outfile="$f" --log-level=warning
  b=$(wc -c < "$f")
  before=$((before + a))
  after=$((after + b))
done < <(find "$dir" -type f \( -name '*.js' -o -name '*.css' \) -print0)

echo "JS・CSS: ${before} → ${after} バイト"
