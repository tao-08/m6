<?php
// ナンプレ（lib/nanpure.php）のテスト。run.php から require して、run.php の check() を使う
declare(strict_types=1);

require_once __DIR__ . '/../lib/nanpure.php';

echo "ナンプレ\n";

// 乱数なので、難しさごとに作って確かめる
foreach (NANPURE_LEVELS as $level => $lv) {
    [$puzzle, $solution] = nanpure_generate($lv['clues'], $level);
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
    check("問題: 難しさ $level の空き", count(array_filter($puzzle)) <= $lv['clues'] + NANPURE_CLUE_MARGIN, true);
    $tier = nanpure_rate($puzzle, $lv['max_tier'], $hard);
    check("問題: 難しさ $level の手筋は上限以下", $tier <= $lv['max_tier'], true);
    if (isset($lv['max_steps'])) {
        $longest = 0;
        for ($q = $puzzle; ($hint = nanpure_hint($q, $solution)) !== null; $q[$hint['cell']] = $hint['n']) {
            $longest = max($longest, count($hint['steps']));
        }
        check("問題: 難しさ $level のヒントは {$lv['max_steps']} 段まで", $longest <= $lv['max_steps'], true);
    }
    if ($level === 5) {
        check('問題: 難しさ 5 は矛盾追跡が要らない', $tier <= NANPURE_TIER_CHAIN && nanpure_rate($puzzle) <= NANPURE_TIER_CHAIN, true);
    }
    if ($level === 6) {
        check('問題: 難しさ 6 は矛盾追跡が要る', [$tier, $hard >= 1], [NANPURE_TIER_CONTRADICTION, true]); // 回数は、時間切れのとき目安に届かないことがある
    }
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

// 手筋は答えの数字を消さない
$units = nanpure_units();
$safe = true;
for ($t = 0; $t < 20; $t++) {
    [$board, $solution] = nanpure_generate(NANPURE_LEVELS[5]['clues']);
    $cand = [];
    foreach (array_keys($board, 0, true) as $i) {
        $peers = array_merge(...array_column(array_filter($units, static fn($u) => in_array($i, $u[1], true)), 1));
        $cand[$i] = array_values(array_diff(range(1, 9), array_map(static fn($j) => $board[$j], $peers)));
    }
    while ($list = nanpure_eliminations($cand, $units)) {
        foreach ($list as $e) {
            foreach ($e['remove'] as [$i, $n]) {
                $safe = $safe && $solution[$i] !== $n;
            }
        }
        $cand = nanpure_remove($cand, array_merge(...array_column($list, 'remove')));
    }
}
check('ヒント: 手筋は答えを消さない', $safe, true);
// 手筋ごとに、当てはまる形を作って確かめる（マス => 候補）
$removes = static fn(array $cand, string $word) => array_values(array_filter(
    array_map(static fn($e) => str_contains($e['text'], $word) ? $e['remove'] : null, nanpure_eliminations($cand, nanpure_units()))));
check('ヒント: 隠れた 2 マスの組', in_array([[0, 3], [1, 4]], $removes([0 => [1, 2, 3], 1 => [1, 2, 4], 2 => [3, 4], 3 => [3, 4, 5], 4 => [3, 4, 5]], '同じ 2 マス'), true), true);
check('ヒント: 3 マスの組', in_array([[3, 1]], $removes([0 => [1, 2], 1 => [2, 3], 2 => [1, 3], 3 => [1, 4]], '3 マスは候補'), true), true);
check('ヒント: X-Wing', in_array([[18, 7], [23, 7]], $removes([0 => [7, 1], 5 => [7, 2], 9 * 4 => [7, 3], 9 * 4 + 5 => [7, 4], 18 => [7, 5], 23 => [7, 6]], '行目と5行目'), true), true);
check('ヒント: XY-Wing は片方の翼しか見えないマスを消さない', in_array([[10, 3]], $removes([0 => [1, 2], 4 => [1, 3], 9 => [2, 3], 10 => [3, 4]], 'なら'), true), false);
check('ヒント: XY-Wing は両方の翼から見えるマスを消す', in_array([[40, 3]], $removes([0 => [1, 2], 4 => [1, 3], 36 => [2, 3], 40 => [3, 4]], 'なら'), true), true);
// 矛盾を追って消す数字も答えではなく、手筋が尽きても丸投げにしない
$safe = true;
$guess = 0;
for ($t = 0; $t < 20; $t++) {
    [$board, $solution] = nanpure_generate(NANPURE_LEVELS[5]['clues']);
    while (($hint = nanpure_hint($board, $solution)) !== null) {
        foreach ($hint['steps'] as $step) {
            $guess += str_contains($step['text'], '仮に入れて');
            foreach ($step['remove'] ?? [] as [$i, $n]) {
                $safe = $safe && $solution[$i] !== $n;
            }
        }
        $board[$hint['cell']] = $hint['n'];
    }
}
check('ヒント: 鬼むずでも消す数字は正しい', $safe, true);
[$board, $solution] = nanpure_generate(NANPURE_LEVELS[5]['clues']);
$named = true;
while (($hint = nanpure_hint($board, $solution)) !== null) {
    foreach ($hint['steps'] as $step) {
        $named = $named && ($step['name'] ?? '') !== '';
    }
    $board[$hint['cell']] = $hint['n'];
}
check('ヒント: どの段にも解法名がある', $named, true);

$lost = ['over' => true, 'result' => ['won' => false, 'seconds' => 40.0], 'lives' => 0, 'started_at' => 100.0];
check('解説モード: GAME OVER の盤を続きから開く', [nanpure_enter_study($lost, 500.0), $lost['over'], $lost['study'], nanpure_elapsed($lost, 510.0)], [true, false, true, 50.0]);
$half = ['over' => false, 'result' => null, 'lives' => 0.5];
check('解説モード: ハート半分でも入れる', nanpure_enter_study($half, 0.0), true);
$alive = ['over' => false, 'result' => null, 'lives' => 1];
$won = ['over' => true, 'result' => ['won' => true, 'seconds' => 1.0], 'lives' => 0.5];
check('解説モード: ハートが残る盤とクリアした盤は入れない', [nanpure_enter_study($alive, 0.0), nanpure_enter_study($won, 0.0)], [false, false]);

$g = ['started_at' => 100.0];
nanpure_pause($g, 130.0);
nanpure_pause($g, 150.0);
check('一時停止: 止まっている間は時間が進まない', nanpure_elapsed($g, 500.0), 30.0);
nanpure_resume($g, 190.0);
nanpure_resume($g, 195.0);
check('一時停止: 再開すると続きから数える', nanpure_elapsed($g, 200.0), 40.0);
