<?php
// スプラッシュトゥーンのポイント（lib/toon.php の DB に触らない部分）。run.php から呼ぶ（check() は run.php のもの）
declare(strict_types=1);

require_once __DIR__ . '/../lib/toon.php';

echo "スプラッシュトゥーンのポイント\n";
$game = static fn(string $level) => ['id' => 'abc', 'level' => $level, 'at' => 1000.0];
check('強さごとのポイント', array_map(static fn($l) => toon_claim($game($l), 'abc', 1123.0), ['easy', 'normal', 'hard', 'max']), [1, 3, 7, 15]);
check('1試合分の時間がたつまで受け付けない', [toon_claim($game('max'), 'abc', 1119.9), toon_claim($game('max'), 'abc', 1120.0)], [null, 15]);
check('開始していない・別の試合は受け付けない', [toon_claim(null, 'abc', 9999.0), toon_claim($game('max'), 'abd', 9999.0)], [null, null]);
$js = (string)file_get_contents(__DIR__ . '/../assets/toon/bot.js');
check('強さの名前と試合の長さはゲームとそろっている', [array_filter(array_keys(TOON_POINTS), static fn($l) => !str_contains($js, "\n  $l: {")),
    str_contains((string)file_get_contents(__DIR__ . '/../assets/toon/sim.js'), 'MATCH_TIME = ' . TOON_SECONDS . ';')], [[], true]);
