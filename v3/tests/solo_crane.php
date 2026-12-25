<?php
// クレーンゲーム（lib/crane.php）のテスト。run.php から require して、run.php の check() を使う
declare(strict_types=1);

require_once __DIR__ . '/../lib/crane.php';

echo "クレーンゲーム\n";

check('点数: 何も取れなければ 0', crane_score([]), 0);
check('点数: 合計', crane_score(['penguin', 'capsule', 'penguin']), 700);
check('点数: 知らない景品', crane_score(['penguin', 'x']), null);
check('点数: 置いた数より多い', crane_score(['capsule', 'capsule']), null);
check('点数: 一覧でないもの', [crane_score(null), crane_score('penguin'), crane_score(['a' => 'penguin'])], [null, null, null]);
check('点数: 文字列でない id', [crane_score([1]), crane_score([['penguin']])], [null, null]);

preg_match_all("/^\s*(\w+): \{ name: '[^']*', stock: (\d+),/m", (string)file_get_contents(__DIR__ . '/../assets/crane/prizes.js'), $m);
check('景品の id と数が prizes.js と同じ', array_combine($m[1], array_map('intval', $m[2])), array_map(static fn(array $p): int => $p[1], CRANE_PRIZES));
