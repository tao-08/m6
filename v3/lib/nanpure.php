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
function nanpure_score(int $level, float $seconds, float $hearts = 0): int
{
    ['par' => $par, 'ref' => $ref] = NANPURE_LEVELS[$level];
    $rate = (100 + ($hearts >= NANPURE_LIVES ? NANPURE_PERFECT_PERCENT : NANPURE_HEART_PERCENT * $hearts)) / 100;
    return max(1, (int)round($ref * 2 * $par / ($par + max(0.0, $seconds)) * $rate));
}

/* ---------------------------------------------------------------------
 *  ヒント: 人が解くときの手筋で、次に埋まる 1 マスと、そこまでの考え方を出す
 * ------------------------------------------------------------------- */

/** 行・列・ブロックの 27 組。[名前, マス 9 個]。見つけやすいブロックを先に並べる */
function nanpure_units(): array
{
    $boxName = ['左上', '上中央', '右上', '左中央', '中央', '右中央', '左下', '下中央', '右下'];
    $boxes = $rows = $cols = [];
    for ($u = 0; $u < 9; $u++) {
        $k = range(0, 8);
        $boxes[] = [$boxName[$u] . 'のブロック', array_map(static fn($i) => intdiv($u, 3) * 27 + $u % 3 * 3 + intdiv($i, 3) * 9 + $i % 3, $k)];
        $rows[] = [($u + 1) . '行目', array_map(static fn($i) => $u * 9 + $i, $k)];
        $cols[] = [($u + 1) . '列目', array_map(static fn($i) => $i * 9 + $u, $k)];
    }
    return array_merge($boxes, $rows, $cols);
}

/** 1 つに決まるマス。[マス, 数字, 組か null]。組の中で数字の場所が 1 つ → マスの候補が 1 つ の順に探す。無ければ null */
function nanpure_single(array $cand, array $units): ?array
{
    foreach ($units as $unit) {
        for ($n = 1; $n <= 9; $n++) {
            $at = array_values(array_filter($unit[1], static fn($i) => in_array($n, $cand[$i] ?? [], true)));
            if (count($at) === 1) {
                return [$at[0], $n, $unit];
            }
        }
    }
    foreach ($cand as $i => $list) {
        if (count($list) === 1) {
            return [$i, reset($list), null];
        }
    }
    return null;
}

/** 候補を減らせる手筋を全部挙げる。1 つ = ['text' => 説明, 'cells' => 見る場所, 'remove' => [[マス, 数字]]] */
function nanpure_eliminations(array $cand, array $units): array
{
    $found = [];
    foreach ($units as $a => [$name, $cells]) {
        // この組で数字の入れる場所が、別の組との重なりに収まる → 別の組の残りから消せる
        for ($n = 1; $n <= 9; $n++) {
            $at = array_values(array_filter($cells, static fn($i) => in_array($n, $cand[$i] ?? [], true)));
            if (count($at) < 2) {
                continue;
            }
            foreach ($units as $b => [$other, $otherCells]) {
                if ($a === $b || array_diff($at, $otherCells)) {
                    continue;
                }
                $remove = [];
                foreach (array_diff($otherCells, $cells) as $i) {
                    if (in_array($n, $cand[$i] ?? [], true)) {
                        $remove[] = [$i, $n];
                    }
                }
                if ($remove) {
                    $found[] = ['text' => "{$name}の {$n} は{$other}との重なりにしか入りません。{$other}の残りのマスから {$n} を消せます", 'cells' => $at, 'remove' => $remove];
                }
            }
        }
        // 2 マスの候補が同じ 2 つ → その 2 つは他のマスに入らない
        $pairs = [];
        foreach ($cells as $i) {
            if (count($cand[$i] ?? []) === 2) {
                $pairs[implode('・', $cand[$i])][] = $i;
            }
        }
        foreach ($pairs as $key => $at) {
            if (count($at) !== 2) {
                continue;
            }
            $digits = array_values($cand[$at[0]]);
            $remove = [];
            foreach (array_diff($cells, $at) as $i) {
                foreach (array_intersect($cand[$i] ?? [], $digits) as $n) {
                    $remove[] = [$i, $n];
                }
            }
            if ($remove) {
                $found[] = ['text' => "{$name}の 2 マスは候補が {$key} だけです。同じ組の他のマスから {$key} を消せます", 'cells' => $at, 'remove' => $remove];
            }
        }
    }
    return $found;
}

function nanpure_remove(array $cand, array $remove): array
{
    foreach ($remove as [$i, $n]) {
        $cand[$i] = array_values(array_diff($cand[$i], [$n]));
    }
    return $cand;
}

/**
 * ['cell' => マス, 'n' => 数字, 'steps' => [['text', 'cells'], …]]。空きが無ければ null。
 * $board は正しい数字だけの盤。最後の段で数字を明かす
 */
function nanpure_hint(array $board, array $solution): ?array
{
    $units = nanpure_units();
    $cand = [];
    foreach ($board as $i => $n) {
        if ($n !== 0) {
            continue;
        }
        $used = [];
        foreach ($units as [, $cells]) {
            if (in_array($i, $cells, true)) {
                foreach ($cells as $j) {
                    $used[] = $board[$j];
                }
            }
        }
        $cand[$i] = array_values(array_diff(range(1, 9), $used));
    }
    if (!$cand) {
        return null;
    }
    $start = $cand;
    $used = [];
    while (!($single = nanpure_single($cand, $units)) && ($list = nanpure_eliminations($cand, $units))) {
        $used[] = $list[0];
        $cand = nanpure_remove($cand, $list[0]['remove']);
    }
    $name = static fn(int $i) => (intdiv($i, 9) + 1) . '行' . ($i % 9 + 1) . '列';
    if (!$single) {
        // shortcut: ここより難しい手筋は持たず、仮置きとして案内する。増やすなら nanpure_eliminations に足す
        uasort($cand, static fn($a, $b) => count($a) <=> count($b));
        $i = array_key_first($cand);
        return ['cell' => $i, 'n' => $solution[$i], 'steps' => [
            ['text' => "{$name($i)}に注目します", 'cells' => [$i]],
            ['text' => '候補は ' . implode('・', $cand[$i]) . ' です。1 つを仮に入れて進め、行き詰まったら戻します', 'cells' => [$i]],
            ['text' => "正しいのは {$solution[$i]} です", 'cells' => [$i]],
        ]];
    }
    [$i, $n, $unit] = $single;
    // 答えに必要のない手筋は外す
    for ($k = count($used) - 1; $k >= 0; $k--) {
        $rest = $used;
        array_splice($rest, $k, 1);
        $try = array_reduce($rest, static fn($c, $e) => nanpure_remove($c, $e['remove']), $start);
        $fits = $unit
            ? array_values(array_filter($unit[1], static fn($j) => in_array($n, $try[$j] ?? [], true))) === [$i]
            : $try[$i] === [$n];
        if ($fits) {
            $used = $rest;
        }
    }
    $steps = [['text' => ($unit ? $unit[0] : $name($i)) . 'に注目します', 'cells' => $unit ? $unit[1] : [$i]]];
    foreach ($used as $e) {
        $steps[] = ['text' => $e['text'], 'cells' => $e['cells']];
    }
    if ($unit) {
        $steps[] = ['text' => "{$unit[0]}に {$n} が入るマスを探します。行・列・ブロックに {$n} があるマスは除きます",
            'cells' => array_merge($unit[1], array_keys($board, $n, true))];
        $steps[] = ['text' => "{$n} が入るのは{$name($i)}だけです", 'cells' => [$i]];
    } else {
        $peers = [];
        foreach ($units as [, $cells]) {
            if (in_array($i, $cells, true)) {
                $peers = array_merge($peers, array_filter($cells, static fn($j) => $board[$j] !== 0));
            }
        }
        $steps[] = ['text' => '同じ行・列・ブロックにある数字を、候補から消していきます', 'cells' => array_merge([$i], $peers)];
        $steps[] = ['text' => "残る候補は {$n} だけです", 'cells' => [$i]];
    }
    return ['cell' => $i, 'n' => $n, 'steps' => $steps];
}
