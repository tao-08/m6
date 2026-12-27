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
    $add = static function (string $text, array $cells, array $remove) use (&$found): void {
        if ($remove) {
            $found[] = ['text' => $text, 'cells' => array_values($cells), 'remove' => $remove];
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
                    $add("{$name}の {$n} は{$other}との重なりにしか入りません。{$other}の残りのマスから {$n} を消せます", $at, $drop(array_diff($otherCells, $cells), [$n]));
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
                    $add("{$name}の {$k} マスは候補が {$key} だけです。{$name}の他のマスから {$key} を消せます", $at, $drop(array_diff($cells, $at), $digits));
                }
            }
            // k 個の数字の入る場所が合わせて k マス → そのマスに他の数字は入らない
            $few = array_filter(range(1, 9), static fn($n) => count($places($cells, $n)) >= 2 && count($places($cells, $n)) <= $k);
            foreach (nanpure_combos($few, $k) as $digits) {
                $at = array_unique(array_merge(...array_map(static fn($n) => $places($cells, $n), $digits)));
                if (count($at) === $k) {
                    $key = implode('・', $digits);
                    $add("{$name}で {$key} が入るのは同じ {$k} マスだけです。この {$k} マスから他の候補を消せます", $at, $drop($at, array_diff(range(1, 9), $digits)));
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
                    $add("{$from}で {$n} が入るのは、どれも{$to}の中だけです。{$to}の他のマスから {$n} を消せます", $at, $drop($rest, [$n]));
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
            $add("{$name($p)}が {$x} なら{$name($a)}が、{$y} なら{$name($b)}が {$z} になります。この 2 マスの両方と同じ行・列・ブロックにあるマスから {$z} を消せます",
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
            $add("{$name($p)}・{$name($a)}・{$name($b)}のどれかは必ず {$z} になります。3 マスすべてと同じ行・列・ブロックにあるマスから {$z} を消せます",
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
                        $add("{$name($chain[0])}が {$z} でなければ、" . implode('、', array_map($name, array_slice($chain, 1, -1))) . "と順に決まり、{$name($next)}が {$z} になります。両端の両方と同じ行・列・ブロックにあるマスから {$z} を消せます",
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
 * 段 = ['text' => 説明, 'cells' => 見る場所] と、図に描くもの（あるときだけ）:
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
        return $done($i, $solution[$i], [
            ['text' => "{$name($i)}に注目します", 'cells' => [$i]],
            ['text' => '候補は ' . implode('・', $cand[$i]) . ' です。1 つを仮に入れて進め、行き詰まったら戻します', 'cells' => [$i], 'cand' => [$i => $cand[$i]]],
            ['text' => "正しいのは {$solution[$i]} です", 'cells' => [$i], 'answer' => true],
        ]);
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
    $steps = [['text' => ($unit ? $unit[0] : $name($i)) . 'に注目します', 'cells' => $unit ? $unit[1] : [$i]]];
    $now = $start;
    foreach ($used as $e) {
        if (isset($e['chain'])) {
            array_push($steps, ...nanpure_chain_steps($board, $units, $e['chain']));
            $now = nanpure_remove($now, $e['remove']);
            continue;
        }
        $shown = array_unique(array_merge($e['cells'], array_column($e['remove'], 0)));
        $steps[] = ['text' => $e['text'], 'cells' => $e['cells'], 'cand' => array_intersect_key($now, array_flip($shown)),
            'remove' => array_values(array_filter($e['remove'], static fn($r) => in_array($r[1], $now[$r[0]], true)))];
        $now = nanpure_remove($now, $e['remove']);
    }
    if ($unit) {
        $steps[] = ['text' => "{$unit[0]}に {$n} が入るマスを探します。行・列・ブロックに {$n} があるマス" . ($used ? 'と、消したマス' : '') . 'は除きます',
            'cells' => array_merge($unit[1], array_keys($board, $n, true)),
            'cross' => array_values(array_filter($unit[1], static fn($j) => $j !== $i && $board[$j] === 0))];
        $steps[] = ['text' => "{$n} が入るのは{$name($i)}だけです", 'cells' => [$i], 'answer' => true];
    } else {
        $peers = [];
        foreach ($units as [, $cells]) {
            if (in_array($i, $cells, true)) {
                $peers = array_merge($peers, array_filter($cells, static fn($j) => $board[$j] !== 0));
            }
        }
        $gone = array_values(array_diff(range(1, 9), [$n]));
        $steps[] = ['text' => '同じ行・列・ブロックにある数字' . ($used ? 'と、ここまでで消した数字' : '') . 'を、候補から消します', 'cells' => array_merge([$i], array_values($peers)),
            'cand' => [$i => range(1, 9)], 'remove' => array_map(static fn($d) => [$i, $d], $gone)];
        $steps[] = ['text' => "残る候補は {$n} だけです", 'cells' => [$i], 'answer' => true];
    }
    return $done($i, $n, $steps);
}
