<?php
/**
 * =====================================================================
 *  lib/nanpure.php — ナンプレの問題作りと点数（DB に触らない）
 * =====================================================================
 *  盤は 81 個の整数（左上 = 0、行ごと。0 = 空き）。
 * =====================================================================
 */
declare(strict_types=1);

/** 手筋の難しさ（低いほどやさしい）。nanpure_rate() が返す */
const NANPURE_TIER_HIDDEN = 0;        // 隠れたシングル
const NANPURE_TIER_NAKED = 1;         // 裸のシングル
const NANPURE_TIER_LOCKED = 2;        // 重なり（ブロックと行・列の共通部分）
const NANPURE_TIER_PAIR = 3;          // 2マスの組（隠れたペア・裸のペア）
const NANPURE_TIER_TRIPLE = 4;        // 3マスの組（隠れたトリプル・裸のトリプル）
const NANPURE_TIER_FISH = 5;          // X-Wing・Swordfish
const NANPURE_TIER_CHAIN = 6;         // XY-Wing・XYZ-Wing・XYチェーン
const NANPURE_TIER_CONTRADICTION = 7; // 矛盾追跡
const NANPURE_TIER_GUESS = 8;         // 純粋な仮置き（どの難易度でも出さない）

/** clues = 最初に埋まっているマスの目安、min_tier / max_tier = 必要な手筋の範囲、min_hard = 矛盾追跡が要る回数の下限、max_steps = ヒント1回の段数の上限、par = 目安の秒数、ref = 目安ちょうどで解いたときの点数 */
const NANPURE_LEVELS = [
    1 => ['name' => 'かんたん',   'clues' => 45, 'min_tier' => NANPURE_TIER_HIDDEN, 'max_tier' => NANPURE_TIER_HIDDEN,        'par' => 120, 'ref' => 800],
    2 => ['name' => 'ふつう',     'clues' => 36, 'min_tier' => NANPURE_TIER_NAKED,  'max_tier' => NANPURE_TIER_LOCKED,        'par' => 180, 'ref' => 2000],
    3 => ['name' => 'ちょいむず', 'clues' => 32, 'min_tier' => NANPURE_TIER_LOCKED, 'max_tier' => NANPURE_TIER_PAIR,          'par' => 360, 'ref' => 4000],
    4 => ['name' => 'むずかしい', 'clues' => 24, 'min_tier' => NANPURE_TIER_PAIR,   'max_tier' => NANPURE_TIER_CHAIN,         'par' => 600, 'ref' => 10000],
    5 => ['name' => '鬼むず',     'clues' => 22, 'min_tier' => NANPURE_TIER_FISH,   'max_tier' => NANPURE_TIER_CHAIN,         'max_steps' => 13, 'par' => 900, 'ref' => 25000],
    6 => ['name' => 'スーパーアルティメットエキスパート', 'clues' => 22, 'min_tier' => NANPURE_TIER_CONTRADICTION, 'max_tier' => NANPURE_TIER_CONTRADICTION, 'min_hard' => 2, 'par' => 1500, 'ref' => 60000, 'requires' => 5],
];
const NANPURE_CLUE_MARGIN = 2; // 目安のヒント数を、ここまでは超えてよい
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

/**
 * [問題, 答え]。答えが1つのまま、$clues 個になるまで空ける。
 * $level を指定したときは、NANPURE_LEVELS[$level] の手筋範囲（min_tier〜max_tier）に収まる問題を選ぶ。
 */
function nanpure_generate(int $clues, ?int $level = null): array
{
    if ($level === null || !isset(NANPURE_LEVELS[$level])) {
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

    ['min_tier' => $minTier, 'max_tier' => $maxTier] = NANPURE_LEVELS[$level];
    $minHard = NANPURE_LEVELS[$level]['min_hard'] ?? 0;
    $maxSteps = NANPURE_LEVELS[$level]['max_steps'] ?? null;
    $hard = 0;
    $maxTries = $level <= 2 ? 40 : 300;
    $deadline = microtime(true) + ($minHard > 0 ? 6 : 4); // 遅いサーバーでも届くように長めに取る。ふつうは 1 秒もかからない
    $limit = $deadline + 14; // 矛盾追跡の回数やヒントの長さに条件がある難易度で、満たす盤がまだ無いときだけ、ここまで延ばす
    $digFloor = $level === 1 ? $clues : max(20, $clues - 12);
    $best = null;
    $bestRank = null;
    $leastExcess = 81;

    for ($try = 0; $try < $maxTries; $try++) {
        $enough = $bestRank !== null && $bestRank[0] === 0 && $bestRank[1] === 0 && $bestRank[2] === 0; // 控えが手筋の範囲に収まり、ヒントも長くない
        if (microtime(true) >= (($minHard > 0 || $maxSteps !== null) && !$enough ? $limit : $deadline)) {
            break;
        }
        $solution = null;
        nanpure_solve(array_fill(0, 81, 0), 1, $solution);
        $puzzle = $solution;
        $left = 81;
        $order = range(0, 80);
        shuffle($order);
        $tier = NANPURE_TIER_HIDDEN;
        $checked = false;

        foreach ($order as $pos => $i) {
            if ($left <= $digFloor) {
                break;
            }
            $n = $puzzle[$i];
            $puzzle[$i] = 0;
            if (nanpure_solve($puzzle, 2) === 1) {
                $left--;
                if ($left <= $clues && ($left === $clues || ($clues - $left) % 2 === 0)) {
                    $tier = nanpure_rate($puzzle, $maxTier, $hard);
                    $checked = true;
                    if ($tier >= $minTier && $tier <= $maxTier && $hard >= $minHard
                        && ($maxSteps === null || nanpure_hints_fit($puzzle, $solution, $maxSteps))) {
                        return [$puzzle, $solution];
                    }
                    if ($tier > $maxTier) {
                        break;
                    }
                }
            } else {
                $puzzle[$i] = $n;
            }
        }
        // 空けきれずヒントが多く残った盤は選ばない。時間切れのときの控えとして、いちばん少ないものだけを残す
        $excess = max(0, $left - $clues - NANPURE_CLUE_MARGIN);
        if ($excess > 0 && $excess >= $leastExcess) {
            continue;
        }
        if (!$checked) {
            $tier = nanpure_rate($puzzle, $maxTier, $hard);
        }
        $long = (int)($maxSteps !== null && $tier <= $maxTier && !nanpure_hints_fit($puzzle, $solution, $maxSteps));
        if ($excess === 0 && !$long && $tier >= $minTier && $tier <= $maxTier && $hard >= $minHard) {
            return [$puzzle, $solution];
        }
        $over = $tier > $maxTier ? 1 : 0;
        $dist = $tier < $minTier ? ($minTier - $tier) : ($tier > $maxTier ? ($tier - $maxTier) : 0);
        $rank = [$over, $long, $dist, max(0, $minHard - $hard), abs($left - $clues)];
        if ($bestRank === null || $rank < $bestRank) {
            [$best, $bestRank] = [[$puzzle, $solution], $rank];
        }
        if ($over === 0) {
            $leastExcess = min($leastExcess, $excess);
        }
    }
    return $best;
}

/** ヒントの順に解いたとき、どのヒントも $maxSteps 段以内なら true */
function nanpure_hints_fit(array $board, array $solution, int $maxSteps): bool
{
    $units = nanpure_units();
    $peers = nanpure_peers($units);
    $cand = [];
    foreach (array_keys($board, 0, true) as $i) {
        $cand[$i] = array_values(array_diff(range(1, 9), array_map(static fn($j) => $board[$j], array_keys($peers[$i]))));
    }
    while ($cand) {
        // すぐに決まるマスのヒントは短いので、作らずに埋める
        if ($single = nanpure_single($cand, $units)) {
            [$i, $n] = $single;
        } else {
            $hint = nanpure_hint($board, $solution);
            if (count($hint['steps']) > $maxSteps) {
                return false;
            }
            ['cell' => $i, 'n' => $n] = $hint;
        }
        nanpure_place($board, $cand, $peers, $i, $n);
    }
    return true;
}

/* ---------------------------------------------------------------------
 *  難易度判定: ビットマスクで高速に手筋をたどり、必要な最大の手筋段階を返す
 * ------------------------------------------------------------------- */

function nanpure_bit_count(int $mask): int
{
    $count = 0;
    while ($mask !== 0) {
        $mask &= $mask - 1;
        $count++;
    }
    return $count;
}

function nanpure_single_bit_digit(int $mask): int
{
    for ($n = 1; $n <= 9; $n++) {
        if ($mask === (1 << $n)) {
            return $n;
        }
    }
    return 0;
}

/** ビットマスクの候補配列を、ヒント系関数が使う [マス => [数字, ...]] に変換する */
function nanpure_cand_to_array(array $cand): array
{
    $out = [];
    for ($i = 0; $i < 81; $i++) {
        $m = $cand[$i];
        if ($m === 0) {
            continue;
        }
        $digits = [];
        for ($n = 1; $n <= 9; $n++) {
            if ($m & (1 << $n)) {
                $digits[] = $n;
            }
        }
        $out[$i] = $digits;
    }
    return $out;
}

/** 2マスの組・3マスの組（裸の組・隠れた組）で候補を消す。1つでも消えたら true */
function nanpure_rate_tuples(array &$cand, array $unitCells, int $k): bool
{
    $changed = false;
    foreach ($unitCells as $cells) {
        $small = [];
        foreach ($cells as $i) {
            $c = nanpure_bit_count($cand[$i]);
            if ($c >= 2 && $c <= $k) {
                $small[] = $i;
            }
        }
        foreach (nanpure_combos($small, $k) as $at) {
            $union = 0;
            foreach ($at as $i) {
                $union |= $cand[$i];
            }
            if (nanpure_bit_count($union) === $k) {
                foreach ($cells as $j) {
                    if (!in_array($j, $at, true) && ($cand[$j] & $union)) {
                        $cand[$j] &= ~$union;
                        $changed = true;
                    }
                }
            }
        }

        $few = [];
        $places = [];
        for ($n = 1; $n <= 9; $n++) {
            $bit = 1 << $n;
            $at = [];
            foreach ($cells as $i) {
                if ($cand[$i] & $bit) {
                    $at[] = $i;
                }
            }
            $places[$n] = $at;
            $c = count($at);
            if ($c >= 2 && $c <= $k) {
                $few[] = $n;
            }
        }
        foreach (nanpure_combos($few, $k) as $digits) {
            $at = [];
            $mask = 0;
            foreach ($digits as $n) {
                $mask |= 1 << $n;
                foreach ($places[$n] as $i) {
                    $at[$i] = true;
                }
            }
            if (count($at) === $k) {
                foreach (array_keys($at) as $j) {
                    if ($cand[$j] & ~$mask) {
                        $cand[$j] &= $mask;
                        $changed = true;
                    }
                }
            }
        }
    }
    return $changed;
}

/** X-Wing（k=2）・Swordfish（k=3）で候補を消す。1つでも消えたら true */
function nanpure_rate_fish(array &$cand, array $unitCells, int $k): bool
{
    $changed = false;
    foreach ([[9, 18], [18, 9]] as [$base, $cover]) {
        for ($n = 1; $n <= 9; $n++) {
            $bit = 1 << $n;
            $few = [];
            $linePos = [];
            for ($x = 0; $x < 9; $x++) {
                $at = [];
                foreach ($unitCells[$base + $x] as $i) {
                    if ($cand[$i] & $bit) {
                        $at[] = $i;
                    }
                }
                $linePos[$x] = $at;
                $c = count($at);
                if ($c >= 2 && $c <= $k) {
                    $few[] = $x;
                }
            }
            foreach (nanpure_combos($few, $k) as $picked) {
                $at = [];
                foreach ($picked as $x) {
                    foreach ($linePos[$x] as $i) {
                        $at[$i] = true;
                    }
                }
                $lines = [];
                for ($c = 0; $c < 9; $c++) {
                    foreach ($unitCells[$cover + $c] as $i) {
                        if (isset($at[$i])) {
                            $lines[] = $c;
                            break;
                        }
                    }
                }
                if (count($lines) !== $k) {
                    continue;
                }
                foreach ($lines as $c) {
                    foreach ($unitCells[$cover + $c] as $j) {
                        if (!isset($at[$j]) && ($cand[$j] & $bit)) {
                            $cand[$j] &= ~$bit;
                            $changed = true;
                        }
                    }
                }
            }
        }
    }
    return $changed;
}

/**
 * 盤を解くのに必要な最大の手筋段階（NANPURE_TIER_*）を返す。
 * $maxTier を超える手筋が必要になった時点で打ち切ってその段階を返す。
 * $hard には、矛盾追跡を使った回数が入る。
 */
function nanpure_rate(array $board, int $maxTier = NANPURE_TIER_GUESS, ?int &$hard = null): int
{
    $hard = 0;
    static $units = null;
    static $unitCells = null;
    static $peerCells = null;
    if ($units === null) {
        $units = nanpure_units();
        $unitCells = array_column($units, 1);
        $peers = nanpure_peers($units);
        $peerCells = [];
        for ($i = 0; $i < 81; $i++) {
            $list = array_keys($peers[$i]);
            $peerCells[$i] = array_values(array_filter($list, static fn($j) => $j !== $i));
        }
    }

    $cand = array_fill(0, 81, 0);
    for ($i = 0; $i < 81; $i++) {
        if ($board[$i] !== 0) {
            continue;
        }
        $used = 0;
        foreach ($peerCells[$i] as $j) {
            if ($board[$j] !== 0) {
                $used |= 1 << $board[$j];
            }
        }
        $cand[$i] = 0x3FE & ~$used;
    }

    $place = static function (int $i, int $n) use (&$board, &$cand, $peerCells): void {
        $board[$i] = $n;
        $cand[$i] = 0;
        $bit = 1 << $n;
        foreach ($peerCells[$i] as $j) {
            $cand[$j] &= ~$bit;
        }
    };

    $reached = NANPURE_TIER_HIDDEN;
    while (true) {
        $placed = false;
        foreach ($unitCells as $cells) {
            for ($n = 1; $n <= 9; $n++) {
                $bit = 1 << $n;
                $at = -1;
                $hits = 0;
                foreach ($cells as $i) {
                    if ($cand[$i] & $bit) {
                        $at = $i;
                        $hits++;
                        if ($hits > 1) {
                            break;
                        }
                    }
                }
                if ($hits === 1) {
                    $place($at, $n);
                    $placed = true;
                    break 2;
                }
            }
        }
        if ($placed) {
            continue;
        }

        for ($i = 0; $i < 81; $i++) {
            $m = $cand[$i];
            if ($m !== 0 && ($m & ($m - 1)) === 0) {
                if ($reached < NANPURE_TIER_NAKED) {
                    $reached = NANPURE_TIER_NAKED;
                }
                if ($reached > $maxTier) {
                    return $reached;
                }
                $place($i, nanpure_single_bit_digit($m));
                $placed = true;
                break;
            }
        }
        if ($placed) {
            continue;
        }

        $emptyLeft = false;
        for ($i = 0; $i < 81; $i++) {
            if ($board[$i] === 0) {
                if ($cand[$i] === 0) {
                    return NANPURE_TIER_GUESS;
                }
                $emptyLeft = true;
            }
        }
        if (!$emptyLeft) {
            return $reached;
        }

        if ($maxTier < NANPURE_TIER_LOCKED) {
            return NANPURE_TIER_LOCKED;
        }
        $changed = false;
        foreach ($unitCells as $a => $cells) {
            for ($n = 1; $n <= 9; $n++) {
                $bit = 1 << $n;
                $at = [];
                foreach ($cells as $i) {
                    if ($cand[$i] & $bit) {
                        $at[] = $i;
                    }
                }
                if (count($at) < 2 || count($at) > 3) {
                    continue;
                }
                foreach ($unitCells as $b => $other) {
                    if ($a === $b || array_diff($at, $other)) {
                        continue;
                    }
                    foreach ($other as $j) {
                        if (($cand[$j] & $bit) && !in_array($j, $at, true)) {
                            $cand[$j] &= ~$bit;
                            $changed = true;
                        }
                    }
                }
            }
        }
        if ($changed) {
            if ($reached < NANPURE_TIER_LOCKED) {
                $reached = NANPURE_TIER_LOCKED;
            }
            continue;
        }

        if ($maxTier < NANPURE_TIER_PAIR) {
            return NANPURE_TIER_PAIR;
        }
        if (nanpure_rate_tuples($cand, $unitCells, 2)) {
            if ($reached < NANPURE_TIER_PAIR) {
                $reached = NANPURE_TIER_PAIR;
            }
            continue;
        }

        if ($maxTier < NANPURE_TIER_TRIPLE) {
            return NANPURE_TIER_TRIPLE;
        }
        if (nanpure_rate_tuples($cand, $unitCells, 3)) {
            if ($reached < NANPURE_TIER_TRIPLE) {
                $reached = NANPURE_TIER_TRIPLE;
            }
            continue;
        }

        if ($maxTier < NANPURE_TIER_FISH) {
            return NANPURE_TIER_FISH;
        }
        if (nanpure_rate_fish($cand, $unitCells, 2) || nanpure_rate_fish($cand, $unitCells, 3)) {
            if ($reached < NANPURE_TIER_FISH) {
                $reached = NANPURE_TIER_FISH;
            }
            continue;
        }

        if ($maxTier < NANPURE_TIER_CHAIN) {
            return NANPURE_TIER_CHAIN;
        }
        $candArr = nanpure_cand_to_array($cand);
        $elims = nanpure_eliminations($candArr, $units);
        if ($elims) {
            $removed = false;
            foreach ($elims[0]['remove'] as [$i, $n]) {
                if ($cand[$i] & (1 << $n)) {
                    $cand[$i] &= ~(1 << $n);
                    $removed = true;
                }
            }
            if ($removed) {
                if ($reached < NANPURE_TIER_CHAIN) {
                    $reached = NANPURE_TIER_CHAIN;
                }
                continue;
            }
        }

        if ($maxTier < NANPURE_TIER_CONTRADICTION) {
            return NANPURE_TIER_CONTRADICTION;
        }
        $contra = nanpure_contradiction($board, $candArr, $units);
        if ($contra !== null) {
            $removed = false;
            foreach ($contra['remove'] as [$i, $n]) {
                if ($cand[$i] & (1 << $n)) {
                    $cand[$i] &= ~(1 << $n);
                    $removed = true;
                }
            }
            if ($removed) {
                $hard++;
                if ($reached < NANPURE_TIER_CONTRADICTION) {
                    $reached = NANPURE_TIER_CONTRADICTION;
                }
                continue;
            }
        }

        return NANPURE_TIER_GUESS;
    }
}

/* 一時停止: 止まっている間は時間に数えない。$g はセッションのゲーム */
function nanpure_elapsed(array $g, float $now): float
{
    return round(($g['paused_at'] ?? $now) - $g['started_at'], 1);
}

function nanpure_pause(array &$g, float $now): void
{
    $g['paused_at'] ??= $now;
}

function nanpure_resume(array &$g, float $now): void
{
    if (($g['paused_at'] ?? null) !== null) {
        $g['started_at'] += $now - $g['paused_at'];
        $g['paused_at'] = null;
        $g['seen'] = $now; // 止まっていた分は、遊んだ時間にも入れない
    }
}

/**
 * 解説モードに切り替える。ハートを使い切った盤（GAME OVER か、ヒントに足りない残り）だけ。切り替えたら true。
 * 解説モードはヒントがいくらでも見られ、点数もアビーも記録も付かない
 */
function nanpure_enter_study(array &$g, float $now): bool
{
    if ($g['over'] ? $g['result']['won'] : $g['lives'] >= 1) {
        return false;
    }
    if ($g['over']) {
        [$g['started_at'], $g['paused_at']] = [$now - $g['result']['seconds'], null];
        [$g['over'], $g['result']] = [false, null];
    }
    $g['study'] = true;
    return true;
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

function nanpure_cell_name(int $i): string
{
    return (intdiv($i, 9) + 1) . '行' . ($i % 9 + 1) . '列';
}

/** マス => 同じ行・列・ブロックのマス（自分も含む） */
function nanpure_peers(array $units): array
{
    static $peers = [];
    if (!$peers) {
        foreach ($units as [, $cells]) {
            foreach ($cells as $i) {
                $peers[$i] = ($peers[$i] ?? []) + array_fill_keys($cells, true);
            }
        }
    }
    return $peers;
}

/* ---------- 矛盾を追う: 1 マスを仮に決め、決まるマスを順にたどって行き詰まりを示す ---------- */

/** $grid と $cand に数字を置く */
function nanpure_place(array &$grid, array &$cand, array $peers, int $i, int $n): void
{
    $grid[$i] = $n;
    unset($cand[$i]);
    foreach ($peers[$i] as $j => $_) {
        if (isset($cand[$j]) && in_array($n, $cand[$j], true)) {
            $cand[$j] = array_values(array_diff($cand[$j], [$n]));
        }
    }
}

/** 行き詰まり。['text' => 説明, 'cells' => 場所] か null */
function nanpure_conflict(array $grid, array $cand, array $units): ?array
{
    foreach ($cand as $i => $list) {
        if (!$list) {
            return ['text' => nanpure_cell_name($i) . 'に入る数字がなくなります', 'cells' => [$i]];
        }
    }
    foreach ($units as [$name, $cells]) {
        $has = [];
        foreach ($cells as $i) {
            if ($grid[$i] !== 0) {
                $has[$grid[$i]] = true;
            } else {
                $has += array_fill_keys($cand[$i], true);
            }
        }
        for ($n = 1; $n <= 9; $n++) {
            if (!isset($has[$n])) {
                return ['text' => "{$name}に {$n} が入る場所がなくなります", 'cells' => $cells];
            }
        }
    }
    return null;
}

/**
 * $i を $v と仮定する。$moves が null なら決まるマスを順にたどり、あればその手だけをたどる。
 * 行き詰まれば [手（[マス, 数字, 組の番号か null]）, 行き詰まり]、行き詰まらなければ null
 */
function nanpure_follow(array $grid, array $cand, array $units, int $i, int $v, ?array $moves = null): ?array
{
    $peers = nanpure_peers($units);
    nanpure_place($grid, $cand, $peers, $i, $v);
    $done = [];
    while (true) {
        if ($moves === null) {
            if ($bad = nanpure_conflict($grid, $cand, $units)) {
                return [$done, $bad];
            }
            $single = nanpure_single($cand, $units);
            if ($single === null) {
                return null;
            }
            [$c, $n, $unit] = $single;
            $u = $unit === null ? null : array_search($unit, $units, true);
        } else {
            if (!$moves) {
                $bad = nanpure_conflict($grid, $cand, $units);
                return $bad ? [$done, $bad] : null;
            }
            [$c, $n, $u] = array_shift($moves);
            $fits = isset($cand[$c]) && ($u === null
                ? $cand[$c] === [$n]
                : array_values(array_filter($units[$u][1], static fn($j) => in_array($n, $cand[$j] ?? [], true))) === [$c]);
            if (!$fits) {
                return null;
            }
        }
        $done[] = [$c, $n, $u];
        nanpure_place($grid, $cand, $peers, $c, $n);
    }
}

/** 候補の少ないマスから試し、いちばん短い矛盾を「候補を消す手筋」にして返す。無ければ null */
function nanpure_contradiction(array $board, array $cand, array $units): ?array
{
    $bySize = [];
    foreach ($cand as $i => $list) {
        $bySize[count($list)][] = $i;
    }
    ksort($bySize);
    foreach ($bySize as $cells) {
        $best = null;
        foreach ($cells as $i) {
            foreach ($cand[$i] as $v) {
                $hit = nanpure_follow($board, $cand, $units, $i, $v);
                if ($hit && ($best === null || count($hit[0]) < count($best[2]))) {
                    $best = [$i, $v, $hit[0]];
                }
            }
        }
        if ($best === null) {
            continue;
        }
        [$i, $v, $moves] = $best;
        // 行き詰まりに関係のない手は外す
        for ($k = count($moves) - 1; $k >= 0; $k--) {
            $rest = $moves;
            array_splice($rest, $k, 1);
            if (nanpure_follow($board, $cand, $units, $i, $v, $rest)) {
                $moves = $rest;
            }
        }
        [, $bad] = nanpure_follow($board, $cand, $units, $i, $v, $moves);
        return ['text' => '', 'cells' => [$i], 'remove' => [[$i, $v]], 'chain' => ['cell' => $i, 'n' => $v, 'moves' => $moves, 'bad' => $bad]];
    }
    return null;
}

/** $items から $k 個を選ぶ組み合わせ */
function nanpure_combos(array $items, int $k): array
{
    if ($k === 0) {
        return [[]];
    }
    $out = [];
    foreach (array_values($items) as $at => $item) {
        foreach (nanpure_combos(array_slice($items, $at + 1), $k - 1) as $rest) {
            $out[] = [$item, ...$rest];
        }
    }
    return $out;
}

/**
 * 候補を減らせる手筋を全部挙げる。やさしい順（重なり → 2 マスの組 → 3 マスの組 → X-Wing・Swordfish → XY-Wing → XYZ-Wing → XY チェーン）。
 * 1 つ = ['text' => 説明, 'cells' => 見る場所, 'remove' => [[マス, 数字]]]
 */
function nanpure_eliminations(array $cand, array $units): array
{
    $found = [];
    $add = static function (string $tech, string $text, array $cells, array $remove) use (&$found): void {
        if ($remove) {
            $found[] = ['name' => $tech, 'text' => $text, 'cells' => array_values($cells), 'remove' => $remove];
        }
    };
    // $cells のうち候補に $digits を持つマスから、その数字を消す
    $drop = static function (array $cells, array $digits) use ($cand): array {
        $remove = [];
        foreach ($cells as $i) {
            foreach (array_intersect($cand[$i] ?? [], $digits) as $n) {
                $remove[] = [$i, $n];
            }
        }
        return $remove;
    };
    $places = static fn(array $cells, int $n) => array_values(array_filter($cells, static fn($i) => in_array($n, $cand[$i] ?? [], true)));

    // この組で数字の入れる場所が、別の組との重なりに収まる → 別の組の残りから消せる
    foreach ($units as $a => [$name, $cells]) {
        for ($n = 1; $n <= 9; $n++) {
            $at = $places($cells, $n);
            if (count($at) < 2) {
                continue;
            }
            foreach ($units as $b => [$other, $otherCells]) {
                if ($a !== $b && !array_diff($at, $otherCells)) {
                    $add('重なり', "{$name}の {$n} は{$other}との重なりにしか入りません。{$other}の残りのマスから {$n} を消せます", $at, $drop(array_diff($otherCells, $cells), [$n]));
                }
            }
        }
    }

    foreach ([2, 3] as $k) {
        foreach ($units as [$name, $cells]) {
            // k マスの候補が合わせて k 個 → その数字は他のマスに入らない
            $small = array_filter($cells, static fn($i) => count($cand[$i] ?? []) >= 2 && count($cand[$i]) <= $k);
            foreach (nanpure_combos($small, $k) as $at) {
                $digits = array_unique(array_merge(...array_map(static fn($i) => $cand[$i], $at)));
                sort($digits);
                if (count($digits) === $k) {
                    $key = implode('・', $digits);
                    $add($k === 2 ? '裸のペア' : '裸のトリプル', "{$name}の {$k} マスは候補が {$key} だけです。{$name}の他のマスから {$key} を消せます", $at, $drop(array_diff($cells, $at), $digits));
                }
            }
            // k 個の数字の入る場所が合わせて k マス → そのマスに他の数字は入らない
            $few = array_filter(range(1, 9), static fn($n) => count($places($cells, $n)) >= 2 && count($places($cells, $n)) <= $k);
            foreach (nanpure_combos($few, $k) as $digits) {
                $at = array_unique(array_merge(...array_map(static fn($n) => $places($cells, $n), $digits)));
                if (count($at) === $k) {
                    $key = implode('・', $digits);
                    $add($k === 2 ? '隠れたペア' : '隠れたトリプル', "{$name}で {$key} が入るのは同じ {$k} マスだけです。この {$k} マスから他の候補を消せます", $at, $drop($at, array_diff(range(1, 9), $digits)));
                }
            }
        }
    }

    // X-Wing・Swordfish: k 個の行で数字の場所が同じ k 列に収まる → その列の他の行から消せる（行と列を入れ替えても同じ）
    foreach ([2, 3] as $k) {
        foreach ([[9, 18], [18, 9]] as [$base, $cover]) { // nanpure_units() は 9〜17 が行、18〜26 が列
            for ($n = 1; $n <= 9; $n++) {
                $few = array_filter(range(0, 8), static fn($x) => count($places($units[$base + $x][1], $n)) >= 2 && count($places($units[$base + $x][1], $n)) <= $k);
                foreach (nanpure_combos($few, $k) as $picked) {
                    $at = array_merge(...array_map(static fn($x) => $places($units[$base + $x][1], $n), $picked));
                    $lines = array_values(array_filter(range(0, 8), static fn($c) => (bool)array_intersect($units[$cover + $c][1], $at)));
                    if (count($lines) !== $k) {
                        continue;
                    }
                    $from = implode('と', array_map(static fn($x) => $units[$base + $x][0], $picked));
                    $to = implode('と', array_map(static fn($c) => $units[$cover + $c][0], $lines));
                    $rest = array_diff(array_merge(...array_map(static fn($c) => $units[$cover + $c][1], $lines)), $at);
                    $rest = array_diff($rest, array_merge(...array_map(static fn($x) => $units[$base + $x][1], $picked)));
                    $add($k === 2 ? 'X-Wing' : 'Swordfish', "{$from}で {$n} が入るのは、どれも{$to}の中だけです。{$to}の他のマスから {$n} を消せます", $at, $drop($rest, [$n]));
                }
            }
        }
    }

    // XY-Wing: 軸 {x,y} と、軸が見える 2 マス {x,z}・{y,z} → 2 マスの両方から見えるマスに z は入らない
    $peers = nanpure_peers($units);
    $pairCells = array_keys(array_filter($cand, static fn($list) => count($list) === 2));
    $name = static fn(int $i) => nanpure_cell_name($i);
    foreach ($pairCells as $p) {
        $wings = array_filter($pairCells, static fn($i) => $i !== $p && isset($peers[$p][$i]) && count(array_intersect($cand[$i], $cand[$p])) === 1);
        foreach (nanpure_combos($wings, 2) as [$a, $b]) {
            $x = array_values(array_intersect($cand[$p], $cand[$a]))[0];
            $y = array_values(array_intersect($cand[$p], $cand[$b]))[0];
            $z = array_values(array_diff($cand[$a], $cand[$p]))[0];
            if ($x === $y || $z !== array_values(array_diff($cand[$b], $cand[$p]))[0]) {
                continue;
            }
            $both = array_filter(array_keys($cand), static fn($i) => $i !== $p && $i !== $a && $i !== $b && isset($peers[$a][$i], $peers[$b][$i]));
            $add('XY-Wing', "{$name($p)}が {$x} なら{$name($a)}が、{$y} なら{$name($b)}が {$z} になります。この 2 マスの両方と同じ行・列・ブロックにあるマスから {$z} を消せます",
                [$p, $a, $b], $drop($both, [$z]));
        }
    }

    // XYZ-Wing: 軸 {x,y,z} と {x,z}・{y,z} → 3 マスすべてから見えるマスに z は入らない
    foreach (array_keys(array_filter($cand, static fn($list) => count($list) === 3)) as $p) {
        $wings = array_filter($pairCells, static fn($i) => isset($peers[$p][$i]) && !array_diff($cand[$i], $cand[$p]));
        foreach (nanpure_combos($wings, 2) as [$a, $b]) {
            $same = array_values(array_intersect($cand[$a], $cand[$b]));
            if (count($same) !== 1) {
                continue;
            }
            $z = $same[0];
            $all = array_filter(array_keys($cand), static fn($i) => $i !== $p && $i !== $a && $i !== $b && isset($peers[$p][$i], $peers[$a][$i], $peers[$b][$i]));
            $add('XYZ-Wing', "{$name($p)}・{$name($a)}・{$name($b)}のどれかは必ず {$z} になります。3 マスすべてと同じ行・列・ブロックにあるマスから {$z} を消せます",
                [$p, $a, $b], $drop($all, [$z]));
        }
    }

    // XY チェーン: 候補が 2 つのマスをたどり、始まりが z でなければ終わりが z → 両端から見えるマスに z は入らない
    foreach ($pairCells as $first) {
        foreach ($cand[$first] as $z) {
            $walk = static function (array $path, int $out) use (&$walk, $cand, $peers, $pairCells, $z, $drop, $add, $name): void {
                $end = $path[count($path) - 1];
                foreach ($pairCells as $next) {
                    if (!isset($peers[$end][$next]) || in_array($next, $path, true) || !in_array($out, $cand[$next], true)) {
                        continue;
                    }
                    $new = array_values(array_diff($cand[$next], [$out]))[0];
                    $chain = [...$path, $next];
                    if ($new === $z && count($chain) >= 4 && $path[0] < $next) {
                        $both = array_filter(array_keys($cand), static fn($i) => !in_array($i, $chain, true) && isset($peers[$chain[0]][$i], $peers[$next][$i]));
                        $add('XYチェーン', "{$name($chain[0])}が {$z} でなければ、" . implode('、', array_map($name, array_slice($chain, 1, -1))) . "と順に決まり、{$name($next)}が {$z} になります。両端の両方と同じ行・列・ブロックにあるマスから {$z} を消せます",
                            $chain, $drop($both, [$z]));
                    }
                    if (count($chain) < 6) {
                        $walk($chain, $new);
                    }
                }
            };
            $walk([$first], array_values(array_diff($cand[$first], [$z]))[0]);
        }
    }
    return $found;
}

/** $steps を順に当てた候補。どれかの根拠が成り立たなくなれば null */
function nanpure_replay(array $board, array $cand, array $units, array $steps): ?array
{
    foreach ($steps as $step) {
        if (isset($step['chain'])) {
            ['cell' => $i, 'n' => $v, 'moves' => $moves] = $step['chain'];
            if (!nanpure_follow($board, $cand, $units, $i, $v, $moves)) {
                return null;
            }
            $cand = nanpure_remove($cand, $step['remove']);
            continue;
        }
        $now = null;
        foreach (nanpure_eliminations($cand, $units) as $e) {
            if ($e['text'] === $step['text'] && $e['cells'] === $step['cells']) {
                $now = $e;
                break;
            }
        }
        if ($now === null) {
            return null;
        }
        $cand = nanpure_remove($cand, $now['remove']);
    }
    return $cand;
}

function nanpure_remove(array $cand, array $remove): array
{
    foreach ($remove as [$i, $n]) {
        $cand[$i] = array_values(array_diff($cand[$i], [$n]));
    }
    return $cand;
}

/** 矛盾を追う手を、1 手ずつの段にする。trial = 仮に置いた数字 */
function nanpure_chain_steps(array $board, array $units, array $chain): array
{
    ['cell' => $i, 'n' => $v, 'moves' => $moves, 'bad' => $bad] = $chain;
    $start = nanpure_cell_name($i);
    $trial = [[$i, $v]];
    $steps = [['text' => "ここで {$start}が {$v} だと仮定して、先を調べます", 'cells' => [$i], 'trial' => $trial]];
    foreach ($moves as [$c, $n, $u]) {
        $trial[] = [$c, $n];
        $where = nanpure_cell_name($c);
        $steps[] = ['text' => $u === null ? "{$where}に入る数字は {$n} だけになります" : "{$units[$u][0]}で {$n} が入るのは{$where}だけになります",
            'cells' => [$c], 'trial' => $trial];
    }
    $filled = array_column($trial, 0);
    $steps[] = ['text' => "{$bad['text']}。だから{$start}は {$v} ではありません", 'cells' => $bad['cells'], 'trial' => $trial,
        'cross' => array_values(array_filter($bad['cells'], static fn($j) => $board[$j] === 0 && !in_array($j, $filled, true)))];
    return $steps;
}

/**
 * ['cell' => マス, 'n' => 数字, 'board' => 盤, 'steps' => [段, …]]。空きが無ければ null。
 * $board は正しい数字だけの盤。最後の段で数字を明かす。
 * 段 = ['name' => 解法名, 'text' => 説明, 'cells' => 見る場所] と、図に描くもの（あるときだけ）:
 *   cand = [マス => 候補], remove = [[マス, 消す数字]], cross = 数字が入らないマス, trial = [[マス, 仮の数字]], answer = true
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
    while (!($single = nanpure_single($cand, $units))) {
        $e = nanpure_eliminations($cand, $units)[0] ?? nanpure_contradiction($board, $cand, $units);
        if ($e === null) {
            break;
        }
        $used[] = $e;
        $cand = nanpure_remove($cand, $e['remove']);
    }
    $name = static fn(int $i) => (intdiv($i, 9) + 1) . '行' . ($i % 9 + 1) . '列';
    $done = static fn(int $i, int $n, array $steps) => ['cell' => $i, 'n' => $n, 'board' => $board, 'steps' => $steps];
    if (!$single) {
        // shortcut: ここより難しい手筋は持たず、仮置きとして案内する。増やすなら nanpure_eliminations に足す
        uasort($cand, static fn($a, $b) => count($a) <=> count($b));
        $i = array_key_first($cand);
        return $done($i, $solution[$i], array_map(static fn($s) => ['name' => '仮置き'] + $s, [
            ['text' => "{$name($i)}に注目します", 'cells' => [$i]],
            ['text' => '候補は ' . implode('・', $cand[$i]) . ' です。1 つを仮に入れて進め、行き詰まったら戻します', 'cells' => [$i], 'cand' => [$i => $cand[$i]]],
            ['text' => "正しいのは {$solution[$i]} です", 'cells' => [$i], 'answer' => true],
        ]));
    }
    [$i, $n, $unit] = $single;
    // 答えに必要のない手筋は外す
    for ($k = count($used) - 1; $k >= 0; $k--) {
        $rest = $used;
        array_splice($rest, $k, 1);
        $try = nanpure_replay($board, $start, $units, $rest);
        $fits = $try !== null && ($unit
            ? array_values(array_filter($unit[1], static fn($j) => in_array($n, $try[$j] ?? [], true))) === [$i]
            : $try[$i] === [$n]);
        if ($fits) {
            $used = $rest;
        }
    }
    $last = $unit ? '隠れたシングル' : '裸のシングル';
    // 最初の段には、答えまでに使う解法を順に並べる
    $all = implode('・', array_unique([...array_map(static fn($e) => isset($e['chain']) ? '矛盾追跡' : $e['name'], $used), $last]));
    $steps = [['name' => $all, 'text' => ($unit ? $unit[0] : $name($i)) . 'に注目します', 'cells' => $unit ? $unit[1] : [$i]]];
    $now = $start;
    foreach ($used as $e) {
        if (isset($e['chain'])) {
            array_push($steps, ...array_map(static fn($s) => ['name' => '矛盾追跡'] + $s, nanpure_chain_steps($board, $units, $e['chain'])));
            $now = nanpure_remove($now, $e['remove']);
            continue;
        }
        $shown = array_unique(array_merge($e['cells'], array_column($e['remove'], 0)));
        $steps[] = ['name' => $e['name'], 'text' => $e['text'], 'cells' => $e['cells'], 'cand' => array_intersect_key($now, array_flip($shown)),
            'remove' => array_values(array_filter($e['remove'], static fn($r) => in_array($r[1], $now[$r[0]], true)))];
        $now = nanpure_remove($now, $e['remove']);
    }
    if ($unit) {
        $steps[] = ['name' => $last, 'text' => "{$unit[0]}に {$n} が入るマスを探します。行・列・ブロックに {$n} があるマス" . ($used ? 'と、消したマス' : '') . 'は除きます',
            'cells' => array_merge($unit[1], array_keys($board, $n, true)),
            'cross' => array_values(array_filter($unit[1], static fn($j) => $j !== $i && $board[$j] === 0))];
        $steps[] = ['name' => $last, 'text' => "{$n} が入るのは{$name($i)}だけです", 'cells' => [$i], 'answer' => true];
    } else {
        $peers = [];
        foreach ($units as [, $cells]) {
            if (in_array($i, $cells, true)) {
                $peers = array_merge($peers, array_filter($cells, static fn($j) => $board[$j] !== 0));
            }
        }
        $gone = array_values(array_diff(range(1, 9), [$n]));
        $steps[] = ['name' => $last, 'text' => '同じ行・列・ブロックにある数字' . ($used ? 'と、ここまでで消した数字' : '') . 'を、候補から消します', 'cells' => array_merge([$i], array_values($peers)),
            'cand' => [$i => range(1, 9)], 'remove' => array_map(static fn($d) => [$i, $d], $gone)];
        $steps[] = ['name' => $last, 'text' => "残る候補は {$n} だけです", 'cells' => [$i], 'answer' => true];
    }
    return $done($i, $n, $steps);
}
