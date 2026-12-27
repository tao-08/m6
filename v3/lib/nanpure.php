<?php
/**
 * =====================================================================
 *  lib/nanpure.php — ナンプレの問題作りと点数（DB に触らない）
 * =====================================================================
 *  盤は 81 個の整数（左上 = 0、行ごと。0 = 空き）。
 * =====================================================================
 */
declare(strict_types=1);

/** clues = 最初に埋まっているマスの数、par = 目安の秒数、ref = 目安ちょうどで解いたときの点数 */
// shortcut: 難しさは空きマスの数だけで決める。解き方の手筋で分けたくなったら、ソルバーで判定する
const NANPURE_LEVELS = [
    1 => ['name' => 'かんたん', 'clues' => 45, 'par' => 120, 'ref' => 800],
    2 => ['name' => 'ふつう', 'clues' => 36, 'par' => 180, 'ref' => 2000],
    3 => ['name' => 'ちょいむず', 'clues' => 32, 'par' => 360, 'ref' => 4000],
    4 => ['name' => 'むずかしい', 'clues' => 28, 'par' => 600, 'ref' => 10000],
    5 => ['name' => '鬼むず', 'clues' => 24, 'par' => 900, 'ref' => 25000],
];
const NANPURE_LIVES = 3;
const NANPURE_HEART_PERCENT = 10; // 残ったハート1個ごとに点数に足す割合
const NANPURE_PERFECT_PERCENT = 35; // ノーミスのときだけ、合計でこの割合を足す

/** 解の数を $limit まで数える。$solution には最初に見つけた解が入る。候補が少ないマスから、数字を乱順で試す */
function nanpure_solve(array $board, int $limit, ?array &$solution = null): int
{
    $rows = $cols = $boxes = array_fill(0, 9, 0);
    $empty = [];
    foreach ($board as $i => $n) {
        if ($n === 0) {
            $empty[] = $i;
            continue;
        }
        [$r, $c, $b] = [intdiv($i, 9), $i % 9, intdiv($i, 27) * 3 + intdiv($i % 9, 3)];
        $rows[$r] |= 1 << $n;
        $cols[$c] |= 1 << $n;
        $boxes[$b] |= 1 << $n;
    }
    $count = 0;
    $search = static function () use (&$search, &$board, &$rows, &$cols, &$boxes, &$empty, &$count, &$solution, $limit): void {
        if (!$empty) {
            $solution ??= $board;
            $count++;
            return;
        }
        $pick = null;
        $list = [];
        foreach ($empty as $k => $i) {
            $used = $rows[intdiv($i, 9)] | $cols[$i % 9] | $boxes[intdiv($i, 27) * 3 + intdiv($i % 9, 3)];
            $free = [];
            for ($n = 1; $n <= 9; $n++) {
                if (!($used & (1 << $n))) {
                    $free[] = $n;
                }
            }
            if ($pick === null || count($free) < count($list)) {
                [$pick, $list] = [$k, $free];
                if (count($list) < 2) {
                    break;
                }
            }
        }
        $i = $empty[$pick];
        [$r, $c, $b] = [intdiv($i, 9), $i % 9, intdiv($i, 27) * 3 + intdiv($i % 9, 3)];
        unset($empty[$pick]);
        shuffle($list);
        foreach ($list as $n) {
            $bit = 1 << $n;
            $board[$i] = $n;
            $rows[$r] |= $bit;
            $cols[$c] |= $bit;
            $boxes[$b] |= $bit;
            $search();
            $rows[$r] &= ~$bit;
            $cols[$c] &= ~$bit;
            $boxes[$b] &= ~$bit;
            $board[$i] = 0;
            if ($count >= $limit) {
                break;
            }
        }
        $empty[$pick] = $i;
    };
    $search();
    return $count;
}

/** [問題, 答え]。答えが1つのまま、$clues 個になるまで空ける（届かなければ作り直して、いちばん少ないもの） */
function nanpure_generate(int $clues): array
{
    $best = null;
    $bestLeft = 82;
    for ($try = 0; $try < 8 && $bestLeft > $clues; $try++) {
        $solution = null;
        nanpure_solve(array_fill(0, 81, 0), 1, $solution);
        $puzzle = $solution;
        $left = 81;
        $order = range(0, 80);
        shuffle($order);
        foreach ($order as $i) {
            if ($left <= $clues) {
                break;
            }
            $n = $puzzle[$i];
            $puzzle[$i] = 0;
            if (nanpure_solve($puzzle, 2) === 1) {
                $left--;
            } else {
                $puzzle[$i] = $n;
            }
        }
        if ($left < $bestLeft) {
            [$best, $bestLeft] = [[$puzzle, $solution], $left];
        }
    }
    return $best;
}

/** 目安ちょうどで ref、速いほど増えて最大 2 倍。$hearts（残ったハート）の分を足す */
function nanpure_score(int $level, float $seconds, int $hearts = 0): int
{
    ['par' => $par, 'ref' => $ref] = NANPURE_LEVELS[$level];
    $rate = (100 + ($hearts === NANPURE_LIVES ? NANPURE_PERFECT_PERCENT : NANPURE_HEART_PERCENT * $hearts)) / 100;
    return max(1, (int)round($ref * 2 * $par / ($par + max(0.0, $seconds)) * $rate));
}
