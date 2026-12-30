<?php
// ミッドナイトパーク（lib/pinball.php）のテスト。run.php から require して、run.php の check() を使う
declare(strict_types=1);

require_once __DIR__ . '/../lib/pinball.php';

echo "ミッドナイトパーク\n";

$store = [];
$token = pinball_issue($store, 100);
check('合言葉: 使うと遊んでいた秒数が返る', pinball_take($store, $token, 160), 60);
check('合言葉: 2 回目は使えない', pinball_take($store, $token, 170), null);
check('合言葉: 出していないものは使えない', pinball_take($store, 'x', 170), null);
$first = pinball_issue($store, 0);
for ($i = 0; $i < PINBALL_TOKENS; $i++) {
    pinball_issue($store, $i);
}
check('合言葉: 古いものは捨てる', [count($store), isset($store[$first])], [PINBALL_TOKENS, false]);
check('点数: ふつうの点は通る', pinball_score_ok(120050, 90), true);
check('点数: 時間に対して大きすぎる点は通さない', pinball_score_ok(PINBALL_BURST + PINBALL_PER_SEC * 10 + 50, 10), false);
check('点数: 10 点単位でない・0・早すぎる終了は通さない', [pinball_score_ok(1001, 90), pinball_score_ok(0, 90), pinball_score_ok(500, 1)], [false, false, false]);
