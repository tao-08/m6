<?php
/**
 * =====================================================================
 *  lib/crane.php — クレーンゲーム（crane.php）の点数（DB にもセッションにも触らない）
 * =====================================================================
 *  物理演算はブラウザで動くので、取れたかどうかはサーバーで確かめられない。
 *  点数は受け取らず、取った景品の id から計算し、ありえない数と速さだけを弾く。
 *  id と置く数は assets/crane/prizes.js と同じにする（tests/solo_crane.php が照合する）。
 * =====================================================================
 */
declare(strict_types=1);

const CRANE_TRIES = 5;
const CRANE_TRY_SEC = 5; // 1回にかかる秒数の下限（アームが下りて戻るまでで約7秒）

/** 景品の id => [点数, 1ゲームで置く数]。取りにくいものほど高い */
const CRANE_PRIZES = [
    'penguin' => [100, 3],
    'tofu'    => [100, 3],
    'bear'    => [100, 3],
    'rabbit'  => [120, 3],
    'sticks'  => [200, 2],
    'cookies' => [180, 2],
    'chips'   => [180, 2],
    'candy'   => [150, 2],
    'bag'     => [100, 1],
    'donut'   => [120, 2],
    'capsule' => [500, 1],
];

/** 取った景品の id の一覧から点数を出す。知らない id や、置いた数より多いものがあれば null */
function crane_score(mixed $prizes): ?int
{
    if (!is_array($prizes) || !array_is_list($prizes)) {
        return null;
    }
    $score = 0;
    $count = [];
    foreach ($prizes as $id) {
        if (!is_string($id) || !isset(CRANE_PRIZES[$id])) {
            return null;
        }
        [$point, $stock] = CRANE_PRIZES[$id];
        $count[$id] = ($count[$id] ?? 0) + 1;
        if ($count[$id] > $stock) {
            return null;
        }
        $score += $point;
    }
    return $score;
}
