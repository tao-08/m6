#!/usr/bin/env node
/*
 * =====================================================================
 *  check-js-deps.mjs — JS ファイル間依存の静的チェック
 * =====================================================================
 *  使い方:  node scripts/check-js-deps.mjs
 *  終了コード: 問題なし = 0 / 依存漏れあり = 1
 *
 *  何を見るか
 *    partials/header.php の JS 振り分け（ページごとに読む app 系 JS を絞る仕組み）
 *    のせいで、「そのページでは読まれないファイルに定義された関数」を呼んでしまう
 *    事故（ReferenceError）を、実機なしで検出する。
 *
 *    手順は3つ。
 *      1. v3/assets/*.js の全部から「グローバル関数の登録簿」を作る
 *         （function 名前() の宣言と window.名前 = の代入が対象）
 *      2. header.php から振り分け表（core / ページ別 extra / フォールバック）を読み取る
 *      3. ページごとに「読まれるファイルの集合」を作り、その集合の中の各ファイルが
 *         登録簿にある関数を呼んでいたら、定義側のファイルも集合に含まれるか確かめる
 *         （ページ専用 JS も、PAGE_SCRIPTS の表で対象ページの集合に加える）
 *
 *  限界（正直なところ）
 *    ・正規表現ベースの近似チェック。ローカル変数や引数と同名の関数は
 *      「そのファイルで宣言あり」とみなして見逃す側に倒してある。
 *    ・関数「呼び出し」だけが対象。定数・変数の参照（例: app.js の reduceMotion）は
 *      見ていない。ただし const/let のトップレベル宣言は読み込み順が守られれば
 *      全スクリプト共有になるため、core の app.js に置く限り安全という前提。
 *    ・新しいページ専用 JS を足したら、下の PAGE_SCRIPTS にも1行足すこと。
 * =====================================================================
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = path.join(root, 'v3', 'assets');
const headerPhp = fs.readFileSync(path.join(root, 'v3', 'partials', 'header.php'), 'utf8');

/* ---------- 1. グローバル関数の登録簿 ---------- */
const registry = new Map(); // 関数名 -> 定義ファイル
const fileSrc = new Map();  // ファイル名 -> ソース
for (const f of fs.readdirSync(assetsDir).filter((x) => x.endsWith('.js'))) {
  const src = fs.readFileSync(path.join(assetsDir, f), 'utf8');
  fileSrc.set(f, src);
  for (const m of src.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)) {
    if (!registry.has(m[1])) registry.set(m[1], f);
  }
  for (const m of src.matchAll(/window\.([A-Za-z_$][\w$]*)\s*=/g)) {
    if (!registry.has(m[1])) registry.set(m[1], f);
  }
}

/* ---------- 2. header.php の振り分け表を読み取る ---------- */
const grabArray = (re, label) => {
  const m = headerPhp.match(re);
  if (!m) throw new Error(`header.php から ${label} を読み取れませんでした（書式が変わった？）`);
  return [...m[1].matchAll(/'([\w-]+)'/g)].map((x) => x[1]);
};
const coreJs = grabArray(/\$coreJs\s*=\s*\[([^\]]*)\]/, 'coreJs');
const allJs = grabArray(/\$allJs\s*=\s*\[([^\]]*)\]/, 'allJs');
const fallbackJs = grabArray(/array_merge\(\$needJs, \[([^\]]*)\]\)/, 'フォールバック');
const extraJs = {};
for (const m of headerPhp.matchAll(/'([\w.]+\.php)'\s*=>\s*\[([^\]]*)\]/g)) {
  extraJs[m[1]] = [...m[2].matchAll(/'([\w-]+)'/g)].map((x) => x[1]);
}

/* ---------- ページ専用 JS（header の app 系とは別にページが読むもの） ---------- */
const PAGE_SCRIPTS = {
  'studio_info.php': ['studio_info.js'],
  'tab.php': ['tab.js'],
  'practice.php': ['practice.js'],
  'player.php': ['player.js'],
  'setting_sheet.php': ['setting_sheet.js', 'sheet_editor.js'],
  'sheet_templates.php': ['sheet_editor.js'],
  'tt_builder.php': ['tt_builder.js'],
  'studio.php': ['studio.js'],
  'eat.php': ['eat.js'],
  'block.php': ['block.js'],
  'band_survey.php': ['band_survey.js'],
  'intro.php': ['intro.js'],
  'intro_previews.php': ['intro_previews.js'],
  'live_youtube.php': ['ytplayer.js'],
  'setlist_jobs.php': ['setlist_detect.js'],
  'sched.php': ['sched.js'],
  'sched_me.php': ['sched.js'],
  'sched_poll.php': ['sched.js'],
  'sched_settings.php': ['sched.js'],
};
// ログイン中の全ページ: 曲カードのモーダルが開くときに songs.js が遅れて読まれる
const LAZY_ANYWHERE = ['songs.js'];

/* ---------- 3. ページごとに依存漏れを調べる ---------- */
// コメントだけを消す。文字列まで消すと、テンプレート文字列の中の \${ } や
// 文字列の中の引用符で対応が崩れて、実在する関数宣言まで消えてしまう（実際に踏んだ）。
// 文字列の中に書かれた「名前(」は誤検出の余地として残るが、宣言の見落としよりは安全。
const stripNoise = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\/\/[^\n]*/g, '');

function checkScenario(label, scriptNames) {
  const loaded = new Set(scriptNames.map((n) => (n.endsWith('.js') ? n : `${n}.js`)));
  const problems = [];
  for (const fname of loaded) {
    const src = fileSrc.get(fname);
    if (!src) { problems.push(`${label}: ${fname} が assets にありません`); continue; }
    const clean = stripNoise(src);
    const declaredLocally = new Set();
    for (const m of clean.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)) declaredLocally.add(m[1]);
    for (const m of clean.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g)) declaredLocally.add(m[1]);
    // 引数（function の引数リスト・アロー関数の引数・分割代入の中）も「そのファイルのもの」とみなす
    const paramLists = [
      ...clean.matchAll(/function\s*[\w$]*\s*\(([^)]*)\)/g),
      ...clean.matchAll(/\(([^()]*)\)\s*=>/g),
      ...clean.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*=>/g),
    ];
    for (const m of paramLists) {
      for (const id of (m[1] ?? '').matchAll(/[A-Za-z_$][\w$]*/g)) declaredLocally.add(id[0]);
    }
    // オブジェクト/クラスのメソッド定義（行頭の `名前(...) {` ）も宣言とみなす
    for (const m of clean.matchAll(/^\s*(?:async\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/gm)) declaredLocally.add(m[1]);
    for (const m of clean.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(/g)) {
      const name = m[1];
      if (declaredLocally.has(name)) continue;
      const defFile = registry.get(name);
      if (defFile && defFile !== fname && !loaded.has(defFile)) {
        problems.push(`${label}: ${fname} が ${name}() を呼ぶが、定義元の ${defFile} がこのページでは読まれない`);
      }
    }
  }
  return problems;
}

let allProblems = [];
const scenarios = [];
for (const [page, extra] of Object.entries(extraJs)) {
  const pageScripts = PAGE_SCRIPTS[page] ?? [];
  // ログイン中（app_player あり・遅延読みの songs.js あり）
  scenarios.push([`${page}（ログイン中）`, [...coreJs, 'app_player', ...extra, ...pageScripts, ...LAZY_ANYWHERE]]);
  // 未ログインで開けるページもあるので、app_player なしも見る（ページ専用 JS はログイン前提のものが多いので付けない）
  scenarios.push([`${page}（未ログイン）`, [...coreJs, ...extra]]);
}
// 振り分け表に無いページ（管理画面など）= フォールバックで全部読み
scenarios.push(['（表に無いページ＝全部読み）', [...coreJs, 'app_player', ...fallbackJs, 'setting_sheet.js', 'sheet_editor.js', 'player.js', ...LAZY_ANYWHERE]]);

for (const [label, set] of scenarios) {
  allProblems = allProblems.concat(checkScenario(label, [...new Set(set)]));
}

allProblems = [...new Set(allProblems)];
if (allProblems.length) {
  console.log(`NG: ${allProblems.length} 件の依存漏れ`);
  for (const p of allProblems) console.log('  - ' + p);
  process.exit(1);
}
console.log(`OK: ${scenarios.length} 通りのページ構成で、未定義関数の呼び出しは見つかりませんでした`);
console.log(`    core = ${coreJs.join(', ')} / 振り分け表 = ${Object.keys(extraJs).length} ページ`);
