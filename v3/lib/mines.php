<?php
/**
 * =====================================================================
 *  lib/mines.php — マインスイーパーの盤の計算（DB に触らない）
 * =====================================================================
 *  マスの番号は 左上 = 0 から右へ、行ごと（番号 = 行 × 幅 + 列）。
 *  地雷の集合は [番号 => true]、開いたマスは [番号 => 周りの地雷の数]。
 * =====================================================================
 */
declare(strict_types=1);

/** w・h = 盤の幅と高さ、mines = 地雷の数、max = 満点、par = 点数が満点の半分になる秒数 */
const MINES_LEVELS = [
    1 => ['w' => 9, 'h' => 9, 'mines' => 10, 'max' => 6000, 'par' => 60],
    2 => ['w' => 16, 'h' => 16, 'mines' => 40, 'max' => 40000, 'par' => 240],
    3 => ['w' => 16, 'h' => 30, 'mines' => 99, 'max' => 200000, 'par' => 600],
];

/** 周りのマスの番号（盤の端では反対側に回り込まない） */
function mines_neighbors(int $i, int $w, int $h): array
{
    $x = $i % $w;
    $y = intdiv($i, $w);
    $out = [];
    for ($ny = max(0, $y - 1); $ny <= min($h - 1, $y + 1); $ny++) {
        for ($nx = max(0, $x - 1); $nx <= min($w - 1, $x + 1); $nx++) {
            if ($nx !== $x || $ny !== $y) {
                $out[] = $ny * $w + $nx;
            }
        }
    }
    return $out;
}

/** 地雷を置く。最初に開けるマスとその周りには置かない（最初の 1 手で必ず広く開く） */
function mines_place(int $w, int $h, int $count, int $first): array
{
    $safe = array_flip([$first, ...mines_neighbors($first, $w, $h)]);
    $free = array_values(array_filter(range(0, $w * $h - 1), static fn($i) => !isset($safe[$i])));
    $mines = [];
    for ($n = 0; $n < $count; $n++) {
        $k = random_int($n, count($free) - 1); // 選んだマスを前に寄せて、2 回選ばないようにする
        $mines[$free[$k]] = true;
        $free[$k] = $free[$n];
    }
    return $mines;
}

/** マスを開ける。今回開いた [番号 => 数字] を返す。地雷と開き済みのマスは飛ばす */
function mines_open(array $mines, int $w, int $h, array $opened, array $cells): array
{
    $new = [];
    $stack = $cells; // 再帰だと広い空白で深くなるので、積んで順に処理する
    while ($stack) {
        $i = array_pop($stack);
        if (isset($mines[$i]) || isset($opened[$i]) || isset($new[$i])) {
            continue;
        }
        $around = mines_neighbors($i, $w, $h);
        $new[$i] = count(array_filter($around, static fn($j) => isset($mines[$j])));
        if ($new[$i] === 0) {
            array_push($stack, ...$around);
        }
    }
    return $new;
}

/** 地雷以外を全部開けたら勝ち */
function mines_won(array $opened, int $w, int $h, int $count): bool
{
    return count($opened) === $w * $h - $count;
}

function mines_score(int $level, float $seconds): int
{
    ['max' => $max, 'par' => $par] = MINES_LEVELS[$level];
    return max(1, (int)round($max * $par / ($par + max(0.0, $seconds))));
}
