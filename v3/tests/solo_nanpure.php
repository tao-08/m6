<?php
// ナンプレ（lib/nanpure.php）のテスト。run.php から require して、run.php の check() を使う
declare(strict_types=1);

require_once __DIR__ . '/../lib/nanpure.php';

echo "ナンプレ\n";

// 乱数なので、難しさごとに作って確かめる
foreach (NANPURE_LEVELS as $level => $lv) {
    [$puzzle, $solution] = nanpure_generate($lv['clues']);
    $ok = count($puzzle) === 81 && count($solution) === 81;
    for ($u = 0; $u < 9; $u++) {
        $row = array_map(static fn($k) => $solution[$u * 9 + $k], range(0, 8));
        $col = array_map(static fn($k) => $solution[$k * 9 + $u], range(0, 8));
        $box = array_map(static fn($k) => $solution[intdiv($u, 3) * 27 + $u % 3 * 3 + intdiv($k, 3) * 9 + $k % 3], range(0, 8));
        foreach ([$row, $col, $box] as $unit) {
            sort($unit);
            $ok = $ok && $unit === range(1, 9);
        }
    }
    foreach ($puzzle as $i => $n) {
        $ok = $ok && ($n === 0 || $n === $solution[$i]);
    }
    $found = null;
    check("問題: 難しさ $level は正しい盤で、答えが1つ", [$ok, nanpure_solve($puzzle, 2, $found), $found === $solution], [true, 1, true]);
    // 鬼むず（24 個）は届かないことがあるので、少しの超過は許す
    check("問題: 難しさ $level の空き", count(array_filter($puzzle)) <= $lv['clues'] + 2, true);
}

check('点数: 目安ちょうど', [nanpure_score(2, 180), nanpure_score(5, 900)], [2000, 25000]);
check('点数: 0 秒は 2 倍', nanpure_score(4, 0), 20000);
check('点数: 長くても 1 以上', nanpure_score(1, 1e9), 1);
check('点数: ハートのボーナスは 1個 10%、2個 20%、ノーミス 35%', [nanpure_score(2, 180, 1), nanpure_score(2, 180, 2), nanpure_score(2, 180, 3)], [2200, 2400, 2700]);
check('点数: 半分のハートは 5%', nanpure_score(2, 180, 0.5), 2100);

// ヒントだけで最後まで埋められて、毎回正しい
foreach (NANPURE_LEVELS as $level => $lv) {
    [$board, $solution] = nanpure_generate($lv['clues']);
    $ok = true;
    while ($ok && ($hint = nanpure_hint($board, $solution)) !== null) {
        $ok = $board[$hint['cell']] === 0 && $solution[$hint['cell']] === $hint['n'] && count($hint['steps']) >= 3;
        $board[$hint['cell']] = $hint['n'];
    }
    check("ヒント: 難しさ $level は最後まで正しい", [$ok, $board === $solution], [true, true]);
}
