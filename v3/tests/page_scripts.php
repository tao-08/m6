<?php
// ページに要る app_*.js の選び方（lib/page_scripts.php）のテスト。run.php から require して、run.php の check() を使う
declare(strict_types=1);

require_once __DIR__ . '/../lib/page_scripts.php';

echo "ページに要る JS\n";

$core = array_keys(array_filter(PAGE_SCRIPTS, static fn($m) => $m === true));
$with = static fn(string $html): array => array_values(array_diff(page_scripts($html), $core));
check('目印が無ければ、いつも読むものだけ', page_scripts('<p>なし</p>'), $core);
check('属性の目印', $with('<button data-like="3">'), ['app_board']);
check('名前の一部が同じだけなら読まない', $with('<button data-like-count data-preview-fab data-live-x>'), []);
check('コメントの中は数えない', $with('<!-- <b data-like> -->'), []);
check('本文の文字は数えない', $with('<p>data-likeとkings</p>'), []);
check('クラスの目印', $with('<ol class="card kings">'), ['app_album']);
check('曲のモーダルを開くリンク', $with('<a href="songs?open=x">'), ['app_songs', 'app_album']);

// ---- 目印の足し忘れ ----
//   選んで読むファイルが document から探す目印（querySelector・クリックの closest / matches）が、PAGE_SCRIPTS に載っているか。
//   setup の最初の目印が載っていれば残りは同じ画面に出るので、setup ごとに「1つも載っていない」ものを失敗にする
$src = [];
foreach (glob(__DIR__ . '/../assets/*.js') as $f) {
    $s = (string)file_get_contents($f);
    $src[basename($f, '.js')] = preg_replace(['~/\*.*?\*/~s', '~(^|\s)//[^\n]*~'], ['', '$1'], $s);
}
preg_match('/const SETUPS = \[(.*?)\];/s', $src['app'], $m);
preg_match_all("/'(setup\w+)'/", $m[1] ?? '', $names);
$orphans = [];
foreach (PAGE_SCRIPTS as $name => $marks) {
    if ($marks === true) {
        continue;
    }
    preg_match_all('/^function (setup\w+)\((.*?)^}/ms', $src[$name], $fns, PREG_SET_ORDER);
    foreach ($fns as [$body, $fn]) {
        preg_match_all('/(?:document\.querySelector(?:All)?|\.(?:closest|matches)\??\.?)\(([^)]*)\)/', $body, $calls);
        preg_match_all('/\[(data-[a-z-]+)|(\.[a-z][\w-]+)/', implode(' ', $calls[1]), $m);
        $found = array_unique(array_filter([...$m[1], ...$m[2]]));
        if (in_array($fn, $names[1], true) && $found && !array_intersect($found, $marks)) {
            $orphans[] = "$name.$fn: " . implode(' ', $found);
        }
    }
}
check('setup ごとの目印が PAGE_SCRIPTS にある', $orphans, []);

// ---- 読まれないかもしれないファイルの関数を、ほかのファイルが呼んでいないか ----
$owner = []; // 関数名 => 選んで読むファイル
foreach (PAGE_SCRIPTS as $name => $marks) {
    if ($marks !== true) {
        preg_match_all('/^(?:async )?(?:function\*?|const|let)\s+(\w+)/m', $src[$name], $m);
        $owner += array_fill_keys($m[1], $name);
    }
}
$allowed = [ // 呼ぶ側と必ず一緒に読まれるもの（理由は PAGE_SCRIPTS のコメント）
    'app_import → app_timetable', 'setting_sheet → app_songs', 'setting_sheet → app_admin', 'sheet_editor → app_admin',
    'player → app_player', 'player → app_album', // player.php が自分で読む
];
$bad = [];
foreach ($src as $file => $s) {
    preg_match_all('/(?<![\w.$?\'"])(\w+)\(/', $s, $m);
    foreach (array_unique($m[1]) as $fn) {
        $to = $owner[$fn] ?? null;
        if ($to !== null && $to !== $file && !in_array("$file → $to", $allowed, true) && !preg_match('/\b(?:function|const|let)\s+' . $fn . '\b/', $s)) {
            $bad[] = "$file → $to: $fn()";
        }
    }
}
check('共有の関数は、いつも読むファイルにある', $bad, []);

// 起動の一覧（app.js の SETUPS）の名前に、書き間違いがないか
$defined = [];
foreach (array_keys(PAGE_SCRIPTS) as $name) {
    preg_match_all('/^function (setup\w+)\(/m', $src[$name], $fns);
    $defined = [...$defined, ...$fns[1]];
}
check('SETUPS にあるのに関数が無いもの', array_values(array_diff($names[1], $defined)), []);

// ---- <html> のクラス ----
check('何も無ければクラスを付けない', root_classes('<p>なし</p>'), []);
check('投稿の一覧と保存ボタン', root_classes('<div class="board-posts comments__list"></div><form class="songs-form">'), ['has-save', 'has-posts']);
preg_match('/const ROOT_STATES = \{(.*?)\n\};/s', $src['app_ui'], $m);
preg_match_all("/^\s*'([\w-]+)':/m", $m[1] ?? '', $states);
check('ROOT_CLASSES の名前が ROOT_STATES にある', array_values(array_diff(array_keys(ROOT_CLASSES), $states[1])), []);
$css = preg_replace('~/\*.*?\*/~s', '', (string)file_get_contents(__DIR__ . '/../assets/app.css'));
check('app.css に html:has() / body:has() が無い（画面全体の計算し直しで遅い）', preg_match_all('/(?:html|body|:root)[\w.-]*:has\(/', $css), 0);
