<?php
// 一人用リバーシのルール（lib/reversi.php）。run.php から呼ぶ（check() は run.php のもの）
declare(strict_types=1);

require_once __DIR__ . '/../lib/reversi.php';

echo "リバーシ\n";
$start = rv_new_board();
check('初手の合法手', rv_legal($start, 1), [19, 26, 37, 44]);
check('返る石', rv_flips($start, 1, 19), [27]);
check('打った後の石の数', rv_count(rv_put($start, 1, 19)), [4, 1]);
check('置けない所（空きでも返せない・石がある・盤の外）', [rv_flips($start, 1, 0), rv_flips($start, 1, 27), rv_flips($start, 1, 64)], [[], [], []]);
$wrap = array_fill(0, 64, 0);
$wrap[7] = 1;
$wrap[8] = 2;
check('行の端をまたいで返さない', rv_flips($wrap, 1, 9), []);
// 上の行は「空・白・黒」、下の行は角から「黒・白・空」。黒が 0 に打つと白は打てず、黒はまだ打てる
$pass = array_fill(0, 64, 0);
$pass[1] = $pass[57] = 2;
$pass[2] = $pass[56] = 1;
[, $steps, $over] = rv_turn($pass, 1, 0);
check('相手が打てなければパス', [array_column($steps, 'pass'), $over], [[2], false]);
[, $steps, $over] = rv_turn(rv_put($pass, 1, 0), 1, 58);
check('両者とも打てなければ終局', [count($steps), $over], [1, true]);
check('点数（勝ち・負け・引き分け）', [rv_score(3, 40, 24), rv_score(3, 24, 40), rv_score(2, 32, 32)], [4800, 0, 0]);
$after = rv_put($start, 1, 19);
check('CPU の手はどの強さでも合法', array_map(static fn($l) => in_array(rv_cpu($after, $l), rv_legal($after, 2), true), [1, 2, 3, 4]), [true, true, true, true]);
// 普通: 黒丸の内側に打てればそこに、角が取れれば角に打つ
$in = [27, 18, 19, 20, 21, 26, 29, 34, 37, 42, 43, 44, 45];
$corner = array_fill(0, 64, 0);
$corner[1] = 1;
$corner[2] = 2; // 白は 0（角）に打てる
$corner[27] = 1;
$corner[28] = 2; // 白は 26（内側）にも打てる
$inner = $kado = true;
for ($i = 0; $i < 50; $i++) {
    $inner = $inner && in_array(rv_cpu($after, 2), $in, true);
    $kado = $kado && rv_cpu($corner, 2) === 0;
}
check('普通: 内側を優先し、角は必ず取る', [$inner, $kado], [true, true]);
// 最強の盤（ビット）の計算が、配列の計算と同じになる
$same = true;
for ($g = 0; $g < 5; $g++) {
    for ($bb = rv_new_board(), $side = 1, $passes = 0; $passes < 2; $side = 3 - $side) {
        [$me, $op] = array_map(static fn($s) => array_reduce(array_keys($bb, $s, true), static fn($x, $i) => $x | 1 << $i, 0), [$side, 3 - $side]);
        $bits = static fn(array $list) => array_reduce($list, static fn($x, $i) => $x | 1 << $i, 0);
        $legal = rv_legal($bb, $side);
        $same = $same && rv_bit_moves($me, $op) === $bits($legal);
        foreach ($legal as $at) {
            $same = $same && rv_bit_flips($me, $op, 1 << $at) === $bits(rv_flips($bb, $side, $at));
        }
        $passes = $legal ? 0 : $passes + 1;
        $bb = $legal ? rv_put($bb, $side, $legal[array_rand($legal)]) : $bb;
    }
}
check('最強: ビットの計算が配列と一致', $same, true);

// 1 局を最後まで（黒は弱い: 白黒を入れ替えて rv_cpu に打たせる）
$b = $start;
$side = 1;
for ($passes = 0; $passes < 2; $side = 3 - $side) {
    if (!rv_legal($b, $side)) {
        $passes++;
        continue;
    }
    $passes = 0;
    $at = $side === 2 ? rv_cpu($b, 3) : rv_cpu(array_map(static fn($s) => $s ? 3 - $s : 0, $b), 1);
    $b = rv_put($b, $side, $at);
}
check('1 局が終局まで進む', [array_sum(rv_count($b)) <= 64, rv_legal($b, 1), rv_legal($b, 2)], [true, [], []]);

// 待った: トレーニングの対局だけ、人の最後の手の前に戻る
$g = ['board' => $start, 'n' => 0, 'over' => false, 'practice' => true];
check('待った: 打つ前は戻せない', rv_undo($g), null);
$g = rv_log($g, 19);
[$g['board']] = rv_turn($g['board'], 1, 19);
$g['n']++;
$undone = rv_undo($g);
check('待った: 盤が戻り、操作の回数は進む', [$undone['board'], $undone['log'], $undone['n'], $undone['practice']], [$start, [], 2, true]);
check('待った: トレーニングでない対局は戻せない', rv_undo(['practice' => false] + $g), null);
check('待った: 終局後は戻せない', rv_undo(['over' => true] + $g), null);
// 手の分析（端末側）の重みが、CPU の重みとずれていない
preg_match('/const WEIGHTS = \[(.*?)\];/s', (string)file_get_contents(__DIR__ . '/../assets/reversi_analyze.js'), $m);
preg_match_all('/-?\d+/', $m[1] ?? '', $w);
check('手の分析: 重みが RV_WEIGHTS と同じ', array_map('intval', $w[0]), RV_WEIGHTS);
