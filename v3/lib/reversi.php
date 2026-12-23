<?php
/**
 * =====================================================================
 *  lib/reversi.php — 一人用リバーシのルールとコンピューター（DB にもセッションにも触らない）
 * =====================================================================
 *  盤は長さ 64 の配列（0=空 1=黒=人 2=白=コンピューター）。左上が 0、行優先。
 * =====================================================================
 */
declare(strict_types=1);

/** 位置の重み。角は返されないので高く、角の隣は相手に角を渡しやすいので低い */
const RV_WEIGHTS = [
    100, -20, 10,  5,  5, 10, -20, 100,
    -20, -50, -2, -2, -2, -2, -50, -20,
     10,  -2,  1,  1,  1,  1,  -2,  10,
      5,  -2,  1,  0,  0,  1,  -2,   5,
      5,  -2,  1,  0,  0,  1,  -2,   5,
     10,  -2,  1,  1,  1,  1,  -2,  10,
    -20, -50, -2, -2, -2, -2, -50, -20,
    100, -20, 10,  5,  5, 10, -20, 100,
];
const RV_EXACT_EMPTIES = 8; // 強いは、空きがこれ以下なら最後まで読む

function rv_new_board(): array
{
    $b = array_fill(0, 64, 0);
    $b[27] = $b[36] = 2;
    $b[28] = $b[35] = 1;
    return $b;
}

/** $at に $side が打ったときに返る石の番号。打てなければ [] */
function rv_flips(array $b, int $side, int $at): array
{
    // 各マスから 8 方向に並ぶ番号を先に作る（盤の端で止まるので、行の回り込みが起きない）
    static $rays = null;
    if ($rays === null) {
        for ($i = 0; $i < 64; $i++) {
            foreach ([[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]] as [$dr, $dc]) {
                $ray = [];
                for ($r = intdiv($i, 8) + $dr, $c = $i % 8 + $dc; $r >= 0 && $r < 8 && $c >= 0 && $c < 8; $r += $dr, $c += $dc) {
                    $ray[] = $r * 8 + $c;
                }
                if (count($ray) > 1) {
                    $rays[$i][] = $ray;
                }
            }
        }
    }
    if (($b[$at] ?? null) !== 0) {
        return [];
    }
    $other = 3 - $side;
    $out = [];
    foreach ($rays[$at] as $ray) {
        if ($b[$ray[0]] !== $other) {
            continue;
        }
        $line = [];
        foreach ($ray as $i) {
            if ($b[$i] !== $other) {
                if ($b[$i] === $side) {
                    array_push($out, ...$line);
                }
                break;
            }
            $line[] = $i;
        }
    }
    return $out;
}

/** $side が打てる番号 */
function rv_legal(array $b, int $side): array
{
    $out = [];
    for ($i = 0; $i < 64; $i++) {
        if ($b[$i] === 0 && rv_flips($b, $side, $i)) {
            $out[] = $i;
        }
    }
    return $out;
}

/** $side が $at に打ったあとの盤（打てる番号を渡すこと） */
function rv_put(array $b, int $side, int $at): array
{
    foreach (rv_flips($b, $side, $at) as $i) {
        $b[$i] = $side;
    }
    $b[$at] = $side;
    return $b;
}

/** [黒の数, 白の数] */
function rv_count(array $b): array
{
    $n = array_count_values($b);
    return [$n[1] ?? 0, $n[2] ?? 0];
}

/** 勝ちなら 石の差 × 強さ。負け・引き分けは 0 */
function rv_score(int $level, int $black, int $white): int
{
    return max(0, $black - $white) * $level;
}

/** $side から見た盤の良さ（位置の重み + 打てる場所の数の差） */
function rv_eval(array $b, int $side): int
{
    $v = 0;
    foreach ($b as $i => $s) {
        if ($s !== 0) {
            $v += $s === $side ? RV_WEIGHTS[$i] : -RV_WEIGHTS[$i];
        }
    }
    return $v + 5 * (count(rv_legal($b, $side)) - count(rv_legal($b, 3 - $side)));
}

/** 重みの高い手（角）から調べると、αβ で省ける枝が増える */
function rv_order(array $moves): array
{
    usort($moves, static fn($x, $y) => RV_WEIGHTS[$y] <=> RV_WEIGHTS[$x]);
    return $moves;
}

/** αβ 探索（$side の手番）。終局まで届いたら石の差で評価する（途中の評価より必ず優先されるように大きくする） */
function rv_search(array $b, int $side, int $depth, int $alpha, int $beta, bool $passed = false): int
{
    if ($depth <= 0) {
        return rv_eval($b, $side);
    }
    $moves = rv_legal($b, $side);
    if (!$moves) {
        if ($passed) {
            $n = rv_count($b);
            return ($n[$side - 1] - $n[2 - $side]) * 1000;
        }
        return -rv_search($b, 3 - $side, $depth, -$beta, -$alpha, true);
    }
    foreach (rv_order($moves) as $at) {
        $v = -rv_search(rv_put($b, $side, $at), 3 - $side, $depth - 1, -$beta, -$alpha);
        if ($v >= $beta) {
            return $v;
        }
        $alpha = max($alpha, $v);
    }
    return $alpha;
}

/** コンピューター（白）の手。打てる場所があるときに呼ぶ。$level: 1=弱い 2=普通 3=強い */
function rv_cpu(array $b, int $level): int
{
    $moves = rv_legal($b, 2);
    if ($level === 1) {
        return $moves[random_int(0, count($moves) - 1)];
    }
    $depth = $level === 2 ? 2 : 4;
    if ($level === 3 && count(array_keys($b, 0, true)) <= RV_EXACT_EMPTIES) {
        $depth = 64;
    }
    $best = -1000000;
    $picks = [];
    foreach (rv_order($moves) as $at) {
        // 下限を最善より 1 下げると、同点の手も正しい値で分かる（同点はランダムに選ぶ）
        $v = -rv_search(rv_put($b, 2, $at), 1, $depth - 1, -1000000, -($best - 1));
        if ($v > $best) {
            $best = $v;
            $picks = [$at];
        } elseif ($v === $best) {
            $picks[] = $at;
        }
    }
    return $picks[random_int(0, count($picks) - 1)];
}

/**
 * 人の手（打てる番号）と、続くコンピューターの手をまとめて進める。[盤, 手順, 終局したか] を返す。
 *   手順は {by, at, flips} か {pass: 打てない側}。人が打てない間はコンピューターが続けて打つ
 */
function rv_turn(array $b, int $level, int $at): array
{
    $steps = [];
    $move = static function (int $side, int $at) use (&$b, &$steps): void {
        $steps[] = ['by' => $side, 'at' => $at, 'flips' => rv_flips($b, $side, $at)];
        $b = rv_put($b, $side, $at);
    };
    $move(1, $at);
    while (true) {
        if (rv_legal($b, 2)) {
            $move(2, rv_cpu($b, $level));
            if (rv_legal($b, 1)) {
                return [$b, $steps, false];
            }
            if (!rv_legal($b, 2)) {
                return [$b, $steps, true];
            }
            $steps[] = ['pass' => 1];
        } elseif (rv_legal($b, 1)) {
            $steps[] = ['pass' => 2];
            return [$b, $steps, false];
        } else {
            return [$b, $steps, true];
        }
    }
}
