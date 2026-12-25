<?php
/**
 * =====================================================================
 *  lib/crane.php — クレーンゲーム（crane.php）の景品の選び方と点数（DB にもセッションにも触らない）
 * =====================================================================
 *  物理演算はブラウザで動くので、取れたかどうかはサーバーで確かめられない。
 *  1ゲームに置く景品と点数はサーバーが決め、ブラウザからは点数を受け取らず、取った景品の id から計算する。
 *  置いていない景品と、ありえない速さは弾く。
 *  点数は、よく取られる景品は下がり、取られない景品は上がる（crane_points）。
 *  id は assets/crane/prizes.js と同じにする（tests/solo_crane.php が照合する）。
 * =====================================================================
 */
declare(strict_types=1);

const CRANE_TRIES = 5;
const CRANE_TRY_SEC = 5; // 1回にかかる秒数の下限（アームが下りて戻るまでで約7秒）
const CRANE_SAME_MAX = 2; // 同じ景品を置く数の上限
/** 組ごとに1ゲームで置く数（合計24） */
const CRANE_GROUPS = ['plush' => 10, 'snack' => 6, 'goods' => 4, 'gear' => 3, 'rare' => 1];

/**
 * 景品の id => [基本の点数, 組, 置いた1個が取られる割合の見込み]
 *   基本の点数は、自動の操作で測った取りにくさから決めた（取りにくいものほど高い）。
 *   見込みは同じ測定の割合を、1ゲームで24個のうち約2個取れる大きさにそろえたもの。
 */
const CRANE_PRIZES = [
    'penguin'   => [100, 'plush', 0.115],
    'tofu'      => [100, 'plush', 0.120],
    'bear'      => [100, 'plush', 0.116],
    'rabbit'    => [100, 'plush', 0.123],
    'shrimp'    => [100, 'plush', 0.127],
    'melon'     => [100, 'plush', 0.117],
    'onigiri'   => [140, 'plush', 0.074],
    'peach'     => [120, 'plush', 0.087],
    'donut'     => [110, 'plush', 0.100],
    'dice'      => [110, 'plush', 0.099],
    'sticks'    => [120, 'snack', 0.091],
    'cookies'   => [120, 'snack', 0.087],
    'chips'     => [170, 'snack', 0.055],
    'candy'     => [180, 'snack', 0.050],
    'gummy'     => [170, 'snack', 0.057],
    'choco'     => [150, 'snack', 0.067],
    'ramune'    => [180, 'snack', 0.048],
    'juice'     => [200, 'snack', 0.040],
    'bag'       => [100, 'goods', 0.140],
    'mug'       => [220, 'goods', 0.037],
    'clock'     => [170, 'goods', 0.056],
    'duck'      => [170, 'goods', 0.057],
    'furoshiki' => [110, 'goods', 0.101],
    'guitar'    => [120, 'gear', 0.084],
    'amp'       => [120, 'gear', 0.085],
    'pedal'     => [200, 'gear', 0.044],
    'snare'     => [150, 'gear', 0.062],
    'capsule'   => [500, 'rare', 0.033],
];

const CRANE_STAT_WEIGHT = 60; // 実際の記録が少ないうちは見込みに寄せる（置いた数にして何個分か）
const CRANE_POINT_CURVE = .8; // 取られやすさの差を点数に反映する強さ
const CRANE_POINT_RANGE = [.5, 2.5]; // 基本の点数の何倍まで動くか

/** 1ゲームに置く景品の id の一覧を、組ごとの数だけ毎回ばらばらに選ぶ */
function crane_lineup(): array
{
    $lineup = [];
    foreach (CRANE_GROUPS as $group => $count) {
        $pool = [];
        foreach (CRANE_PRIZES as $id => [, $of]) {
            if ($of === $group) {
                array_push($pool, ...array_fill(0, CRANE_SAME_MAX, $id));
            }
        }
        for ($i = 0; $i < $count; $i++) {
            $j = random_int($i, count($pool) - 1);
            [$pool[$i], $pool[$j]] = [$pool[$j], $pool[$i]];
            $lineup[] = $pool[$i];
        }
    }
    return $lineup;
}

/**
 * 景品ごとの点数 [id => 点数]。$stats は実際の記録 [id => [置いた数, 取られた数]]。記録が無ければ基本の点数。
 *   みんなが見込みより上手・下手な分（全体の倍率）は除き、景品どうしの取りにくさの差だけで動かす。
 */
function crane_points(array $stats): array
{
    $won = $expected = $prior = 0;
    foreach (CRANE_PRIZES as $id => [, , $share]) {
        [$placed, $got] = $stats[$id] ?? [0, 0];
        $won += $got;
        $expected += $placed * $share;
        $prior += CRANE_STAT_WEIGHT * $share;
    }
    $overall = ($won + $prior) / ($expected + $prior);

    $points = [];
    foreach (CRANE_PRIZES as $id => [$base, , $share]) {
        [$placed, $got] = $stats[$id] ?? [0, 0];
        if ($expected == 0) {
            $points[$id] = $base;
            continue;
        }
        $rate = ($got + CRANE_STAT_WEIGHT * $share) / ($placed + CRANE_STAT_WEIGHT);
        $times = ($share * $overall / $rate) ** CRANE_POINT_CURVE;
        $times = max(CRANE_POINT_RANGE[0], min(CRANE_POINT_RANGE[1], $times));
        $points[$id] = (int)round($base * $times / 10) * 10;
    }
    return $points;
}

/**
 * 取った景品の id の一覧から点数を出す。$points はそのゲームを始めたときの点数。
 * $lineup に無い id や、置いた数より多いものがあれば null
 */
function crane_score(mixed $prizes, array $lineup, array $points): ?int
{
    if (!is_array($prizes) || !array_is_list($prizes)) {
        return null;
    }
    $score = 0;
    $left = array_count_values($lineup);
    foreach ($prizes as $id) {
        if (!is_string($id) || !isset($points[$id]) || ($left[$id] ?? 0) < 1) {
            return null;
        }
        $left[$id]--;
        $score += $points[$id];
    }
    return $score;
}
