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
const RV_MASTER_SEC = 0.5;  // 最強が1手に使う時間
const RV_MASTER_EMPTIES = 12; // 最強は、空きがこれ以下なら最後まで読む（時間内に終わらなければ途中の深さの手）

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

/** 勝ちなら 石の差 × 強さ × 100。負け・引き分けは 0 */
function rv_score(int $level, int $black, int $white): int
{
    return max(0, $black - $white) * $level * 100;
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

/* ---------- 最強。盤を整数2つ（自分の石・相手の石。ビット i = マス i）で持つ ---------- */

/** 右シフト。PHP の >> は符号ビットを引き延ばすので、その分を消す */
function rv_shr(int $x, int $n): int
{
    return ($x >> $n) & (PHP_INT_MAX >> ($n - 1));
}

function rv_bits(int $x): int
{
    return substr_count(decbin($x), '1');
}

/** $me が打てるマス */
function rv_bit_moves(int $me, int $op): int
{
    $out = 0;
    foreach ([1 => $op & 0x7E7E7E7E7E7E7E7E, 7 => $op & 0x7E7E7E7E7E7E7E7E, 9 => $op & 0x7E7E7E7E7E7E7E7E, 8 => $op] as $n => $m) {
        $keep = PHP_INT_MAX >> ($n - 1);
        $l = $m & ($me << $n);
        $r = $m & ($me >> $n) & $keep;
        for ($i = 0; $i < 5 && ($l | $r); $i++) {
            $l |= $m & ($l << $n);
            $r |= $m & ($r >> $n) & $keep;
        }
        $out |= ($l << $n) | (($r >> $n) & $keep);
    }
    return $out & ~($me | $op);
}

/** $at（ビット）に打ったときに返る石 */
function rv_bit_flips(int $me, int $op, int $at): int
{
    $out = 0;
    foreach ([1 => $op & 0x7E7E7E7E7E7E7E7E, 7 => $op & 0x7E7E7E7E7E7E7E7E, 9 => $op & 0x7E7E7E7E7E7E7E7E, 8 => $op] as $n => $m) {
        $line = 0;
        for ($p = $at << $n; $p & $m; $p <<= $n) {
            $line |= $p;
        }
        if ($p & $me) {
            $out |= $line;
        }
        $line = 0;
        for ($p = rv_shr($at, $n); $p & $m; $p = rv_shr($p, $n)) {
            $line |= $p;
        }
        if ($p & $me) {
            $out |= $line;
        }
    }
    return $out;
}

/** [角のビット, 斜め隣, 縦横の隣2つ] を4隅ぶん */
function rv_corners(): array
{
    static $c = null;
    return $c ??= array_map(static fn($q) => [1 << $q[0], 1 << $q[1], (1 << $q[2]) | (1 << $q[3])],
        [[0, 9, 1, 8], [7, 14, 6, 15], [56, 49, 57, 48], [63, 54, 62, 55]]);
}

/** $me から見た良さ。打てる場所の差と角。角の隣は、その角が空いている間だけ損とみなす */
function rv_bit_eval(int $me, int $op): int
{
    $v = 10 * (rv_bits(rv_bit_moves($me, $op)) - rv_bits(rv_bit_moves($op, $me)));
    foreach (rv_corners() as [$corner, $x, $c]) {
        if ($me & $corner) {
            $v += 120;
        } elseif ($op & $corner) {
            $v -= 120;
        } else {
            $v += (($op & $x ? 50 : 0) - ($me & $x ? 50 : 0)) + 15 * (rv_bits($op & $c) - rv_bits($me & $c));
        }
    }
    return $v;
}

/** αβ 探索。$until（hrtime）を過ぎたら例外で抜ける */
function rv_bit_search(int $me, int $op, int $depth, int $alpha, int $beta, int $until, bool $passed = false): int
{
    static $order = null; // 重みの高いマスから調べる
    $order ??= array_map(static fn($i) => 1 << $i, rv_order(range(0, 63)));
    if ($depth <= 0) {
        return rv_bit_eval($me, $op);
    }
    if ($depth > 2 && hrtime(true) > $until) {
        throw new RuntimeException('時間切れ');
    }
    $moves = rv_bit_moves($me, $op);
    if ($moves === 0) {
        return $passed ? (rv_bits($me) - rv_bits($op)) * 1000 : -rv_bit_search($op, $me, $depth, -$beta, -$alpha, $until, true);
    }
    $next = [];
    $sort = [];
    foreach ($order as $at) {
        if ($moves & $at) {
            $f = rv_bit_flips($me, $op, $at);
            $next[] = [$op & ~$f, $me | $f | $at];
            if ($depth > 3) { // 深い所では、相手の打てる場所が少なくなる手から調べる
                $sort[] = rv_bits(rv_bit_moves($op & ~$f, $me | $f | $at));
            }
        }
    }
    if ($sort) {
        asort($sort);
        $next = array_map(static fn($i) => $next[$i], array_keys($sort));
    }
    foreach ($next as [$a, $b]) {
        $v = -rv_bit_search($a, $b, $depth - 1, -$beta, -$alpha, $until);
        if ($v >= $beta) {
            return $v;
        }
        $alpha = max($alpha, $v);
    }
    return $alpha;
}

/** 最強の手。浅い読みから始めて、時間内に読み終えた一番深い読みの手を返す */
function rv_master(array $b, array $moves, float $sec = RV_MASTER_SEC): int
{
    $until = hrtime(true) + (int)($sec * 1e9);
    $me = $op = 0;
    foreach ($b as $i => $s) {
        $me |= $s === 2 ? 1 << $i : 0;
        $op |= $s === 1 ? 1 << $i : 0;
    }
    $empties = count(array_keys($b, 0, true));
    shuffle($moves); // 同じ良さの手は毎回変える
    $moves = rv_order($moves);
    try {
        for ($depth = 2; $depth <= $empties; $depth = $depth >= 4 && $empties <= RV_MASTER_EMPTIES && $depth < $empties ? $empties : $depth + 1) {
            $best = -1000000;
            $top = $moves[0];
            foreach ($moves as $at) {
                $f = rv_bit_flips($me, $op, 1 << $at);
                $v = -rv_bit_search($op & ~$f, $me | $f | (1 << $at), $depth - 1, -1000000, -$best, $until);
                if ($v > $best) {
                    $best = $v;
                    $top = $at;
                }
            }
            $moves = [$top, ...array_diff($moves, [$top])]; // 良かった手から調べると、次の深さが速い
        }
    } catch (RuntimeException) {
        // 読み終えた深さまでの手を使う
    }
    return $moves[0];
}

/** コンピューター（白）の手。打てる場所があるときに呼ぶ。$level: 1=弱い 2=普通 3=強い 4=最強 */
function rv_cpu(array $b, int $level): int
{
    if ($level === 4) {
        return rv_master($b, rv_legal($b, 2));
    }
    $moves = rv_legal($b, 2);
    // 普通は、角が取れれば必ず取る。ほかは盤の黒丸の内側（中央の 4×4）に打てる限り、外へ出ない
    if ($level === 2) {
        $moves = array_values(array_intersect($moves, [0, 7, 56, 63])
            ?: array_filter($moves, static fn($i) => intdiv($i, 8) >= 2 && intdiv($i, 8) <= 5 && $i % 8 >= 2 && $i % 8 <= 5)
            ?: $moves);
    }
    // 普通は10手に2手をでたらめに打つ
    if ($level === 1 || ($level === 2 && random_int(1, 10) <= 2)) {
        return $moves[random_int(0, count($moves) - 1)];
    }
    $depth = $level === 2 ? 1 : 3;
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

/** 人が打つ前の盤と打った番号を、対局の記録に足す（待ったと分析に使う。盤は 64 文字にして小さく持つ） */
function rv_log(array $g, int $at): array
{
    $g['log'][] = [implode('', $g['board']), $at];
    return $g;
}

/** 待った。人の最後の手の前に戻す。戻せなければ null。できるのはトレーニング（practice。記録の対象外）にした対局だけ */
function rv_undo(array $g): ?array
{
    if ($g['over'] || empty($g['practice']) || empty($g['log'])) {
        return null;
    }
    [$board] = array_pop($g['log']);
    $g['board'] = array_map('intval', str_split($board));
    $g['n']++; // 手数は戻さない。戻すと、前に送った手が遅れて届いたときに通ってしまう
    return $g;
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
