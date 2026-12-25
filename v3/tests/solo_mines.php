<?php
// マインスイーパー（lib/mines.php）のテスト。run.php から require して、run.php の check() を使う
declare(strict_types=1);

require_once __DIR__ . '/../lib/mines.php';

echo "マインスイーパー\n";

// 地雷の数と、最初のマス（角・端・中）の周りに置かないこと。乱数なので何度か回す
foreach (MINES_LEVELS as $level => $lv) {
    ['w' => $w, 'h' => $h, 'mines' => $count] = $lv;
    $ok = true;
    foreach ([0, $w - 1, $w * ($h - 1), $w * $h - 1, $w, intdiv($w * $h, 2)] as $first) {
        for ($n = 0; $n < 20; $n++) {
            $m = mines_place($w, $h, $count, $first);
            $safe = [$first, ...mines_neighbors($first, $w, $h)];
            $ok = $ok && count($m) === $count && min(array_keys($m)) >= 0 && max(array_keys($m)) < $w * $h
                && !array_intersect($safe, array_keys($m));
        }
    }
    check("地雷の数と最初の周り: 難しさ $level", $ok, true);
}

// 4x3 の盤。地雷は右端の列の上（番号 3）
//   0  1  2  *
//   4  5  6  7
//   8  9 10 11
check('左右の端は回り込まない', mines_neighbors(4, 4, 3), [0, 1, 5, 8, 9]);
check('数字', mines_open([3 => true], 4, 3, [], [2]), [2 => 1]);
$new = mines_open([3 => true], 4, 3, [], [0]);
ksort($new);
check('連鎖', $new, [0 => 0, 1 => 0, 2 => 1, 4 => 0, 5 => 0, 6 => 1, 7 => 1, 8 => 0, 9 => 0, 10 => 0, 11 => 0]);
check('開き済みと地雷は開けない', mines_open([3 => true], 4, 3, [2 => 1], [2, 3]), []);
check('勝ち', mines_won($new, 4, 3, 1), true);
check('まだ勝ちでない', mines_won([2 => 1], 4, 3, 1), false);

check('点数: 0 秒は満点', mines_score(1, 0), 6000);
check('点数: par 秒は半分', mines_score(3, 600), 100000);
check('点数: 長くても 1 以上', mines_score(1, 1e9), 1);
