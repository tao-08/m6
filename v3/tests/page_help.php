<?php
// 「このページの使い方」（lib/page_help.php）のテスト。run.php から require して、run.php の check() を使う
declare(strict_types=1);

require_once __DIR__ . '/../lib/page_help.php';

echo "このページの使い方\n";

// 説明を付けないページ（ログインしていない人が開くページと、規約。右上のメニューが出ないか、本文がそのまま説明になる）
$exempt = ['contact_guest', 'login', 'password_reset', 'privacy', 'quiz_play', 'register', 'terms'];

$pages = [];
foreach (glob(__DIR__ . '/../*.php') as $f) {
    if (str_contains((string)file_get_contents($f), 'render_header(')) {
        $pages[] = basename($f, '.php');
    }
}
$pages[] = 'instrument_workshop'; // instrument_sim.php を読み込むだけで、render_header は書かれていない
$helps = array_map(static fn($f) => basename($f, '.php'), glob(__DIR__ . '/../lib/help/*.php'));
check('どのページにも説明がある（足りないページは lib/help/<名前>.php を作る）', array_values(array_diff($pages, $helps, $exempt)), []);
check('無くなったページの説明が残っていない', array_values(array_diff($helps, $pages)), []);

$broken = [];
foreach ($helps as $name) {
    $help = page_help($name, true, true);
    if (($help['title'] ?? '') === '' || !$help['sections']) {
        $broken[] = $name;
    }
}
check('どの説明にも題名と中身がある', $broken, []);
check('幹部の分は幹部でない人に出さない', page_help('studio', false, false), null);
check('ページ名以外は読まない', page_help('../bootstrap', true, true), null);
