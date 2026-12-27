<?php
/**
 * =====================================================================
 *  lib/billiards.php — 9ボールの物理・ルール・CPU（DB に触らない）
 * =====================================================================
 *  台は横 2000 × 縦 1000。球は 0 = 手球、1〜9。落ちた球の位置は null。
 *  打つ人（ブラウザ）が送るのは 向き・強さ・手球の位置（手球を置ける番のときだけ）で、結果はすべてここで計算する。
 *  対局の形: {balls, turn: 1|2, hand: BL_HAND_*, foul, n, over, winner}
 *  回転（ひねり・押し引き）は扱わない。反則は「手球が落ちた・何にも当たらない・最小の番号以外に先に当たった」の3つ。
 * =====================================================================
 */
declare(strict_types=1);

const BL_W = 2000.0;
const BL_H = 1000.0;
const BL_R = 24.0;
const BL_HEAD_X = 500.0;  // ブレイクで手球を置ける右端
const BL_FOOT = [1500.0, 500.0];
/** [x, y, 球の中心がこの距離に入れば落ちる] */
const BL_POCKETS = [
    [0.0, 0.0, 62.0], [1000.0, 0.0, 46.0], [2000.0, 0.0, 62.0],
    [0.0, 1000.0, 62.0], [1000.0, 1000.0, 46.0], [2000.0, 1000.0, 62.0],
];
const BL_MAX_SPEED = 7500.0;
const BL_FRICTION = 260.0;  // 一定の減速
const BL_DRAG = 0.55;       // 速いほど大きい減速
const BL_DT = 1 / 480;
const BL_MAX_STEPS = 9600;  // 20 秒
const BL_FRAME_STEPS = 8;   // 1 秒 60 コマ
const BL_FPS = 60;
/** 音の種類。並びは assets/billiards_table.js の SOUNDS と同じ */
const BL_SOUND_BALL = 0;
const BL_SOUND_CUSHION = 1;
const BL_SOUND_POCKET = 2;
const BL_HAND_NONE = 0;
const BL_HAND_ANY = 1;      // どこにでも置ける
const BL_HAND_HEAD = 2;     // ブレイク
/** CPU の強さ => 狙いのずれ（ラジアン） */
const BL_CPU_ERROR = [1 => 0.035, 2 => 0.012, 3 => 0.002];

/** ひし形に並べる。先頭が 1、中央が 9、残りは毎回入れ替える */
function bl_rack(): array
{
    $rest = [2, 3, 4, 5, 6, 7, 8];
    for ($i = count($rest) - 1; $i > 0; $i--) {
        $j = random_int(0, $i);
        [$rest[$i], $rest[$j]] = [$rest[$j], $rest[$i]];
    }
    $order = [1, $rest[0], $rest[1], $rest[2], 9, $rest[3], $rest[4], $rest[5], $rest[6]];
    $dx = BL_R * sqrt(3) + 0.2;
    $dy = BL_R + 0.1;
    $spots = [[0, 0], [1, -1], [1, 1], [2, -2], [2, 0], [2, 2], [3, -1], [3, 1], [4, 0]];
    $balls = [0 => [BL_HEAD_X - 100, BL_H / 2]];
    foreach ($spots as $i => [$col, $row]) {
        $balls[$order[$i]] = [round(BL_FOOT[0] + $col * $dx, 2), round(BL_FOOT[1] + $row * $dy, 2)];
    }
    ksort($balls);
    return $balls;
}

function bl_new_game(): array
{
    return ['balls' => bl_rack(), 'turn' => 1, 'hand' => BL_HAND_HEAD, 'foul' => false, 'n' => 0, 'strokes' => [1 => 0, 2 => 0], 'over' => false, 'winner' => 0];
}

/** 台に残っている最小の番号。無ければ 0 */
function bl_lowest(array $balls): int
{
    for ($i = 1; $i <= 9; $i++) {
        if ($balls[$i] !== null) {
            return $i;
        }
    }
    return 0;
}

/** $except 以外の球に重ならず、台の中か */
function bl_free(array $balls, float $x, float $y, int $except): bool
{
    if ($x < BL_R || $x > BL_W - BL_R || $y < BL_R || $y > BL_H - BL_R) {
        return false;
    }
    foreach ($balls as $i => $p) {
        if ($i !== $except && $p !== null && hypot($p[0] - $x, $p[1] - $y) < 2 * BL_R) {
            return false;
        }
    }
    foreach (BL_POCKETS as [$px, $py, $pr]) {
        if (hypot($px - $x, $py - $y) < $pr) {
            return false;
        }
    }
    return true;
}

/** $x, $y に近い順に、球を置ける場所を探す（置き直し・手球の戻し） */
function bl_spot(array $balls, float $x, float $y, int $ball): array
{
    for ($d = 0; $d < BL_W; $d += 10) {
        foreach ([[-$d, 0], [$d, 0], [0, -$d], [0, $d]] as [$ox, $oy]) {
            if (bl_free($balls, $x + $ox, $y + $oy, $ball)) {
                return [$x + $ox, $y + $oy];
            }
        }
    }
    return [$x, $y];
}

/**
 * 手球を打って、全部の球が止まるまで進める
 * 返り値: balls = 打ったあとの位置 / first = 手球が最初に当てた番号（0 = なし）/ potted = 落ちた番号（落ちた順）/
 *         frames = $record のときだけ、コマごとの [x0, y0, x1, y1, …]（落ちた球は -1）/
 *         sounds = $record のときだけ、当たった音の [コマ, BL_SOUND_*, 強さ 1〜100]
 */
function bl_simulate(array $balls, float $angle, float $power, bool $record = false): array
{
    $x = $y = $vx = $vy = [];
    foreach ($balls as $i => $p) {
        if ($p !== null) {
            $x[$i] = $p[0];
            $y[$i] = $p[1];
            $vx[$i] = $vy[$i] = 0.0;
        }
    }
    $speed = BL_MAX_SPEED * max(0.03, min(1.0, $power));
    $vx[0] = cos($angle) * $speed;
    $vy[0] = sin($angle) * $speed;
    $first = 0;
    $potted = [];
    $frames = [];
    $frame = static function () use (&$x, &$y): array {
        $f = [];
        for ($i = 0; $i <= 9; $i++) {
            $f[] = isset($x[$i]) ? (int)round($x[$i]) : -1;
            $f[] = isset($x[$i]) ? (int)round($y[$i]) : -1;
        }
        return $f;
    };
    if ($record) {
        $frames[] = $frame();
    }
    // 同じコマの同じ種類は、一番強い音だけ残す
    $sounds = [];
    $step = 0;
    $hit = static function (int $kind, float $v) use (&$sounds, &$step, $record): void {
        if ($record && $v >= 60) {
            $at = intdiv($step, BL_FRAME_STEPS);
            $sounds["$at-$kind"] = [$at, $kind, max($sounds["$at-$kind"][2] ?? 1, min(100, (int)ceil($v / 40)))];
        }
    };
    $min = 4 * BL_R * BL_R;
    for ($step = 1; $step <= BL_MAX_STEPS; $step++) {
        $moving = false;
        foreach ($x as $i => $_) {
            $v = hypot($vx[$i], $vy[$i]);
            if ($v <= 0.0) {
                continue;
            }
            $next = $v - (BL_FRICTION + BL_DRAG * $v) * BL_DT;
            if ($next <= 4.0) {
                $vx[$i] = $vy[$i] = 0.0;
                continue;
            }
            $moving = true;
            $vx[$i] *= $next / $v;
            $vy[$i] *= $next / $v;
            $x[$i] += $vx[$i] * BL_DT;
            $y[$i] += $vy[$i] * BL_DT;
        }
        if (!$moving) {
            break;
        }
        $ids = array_keys($x);
        $count = count($ids);
        for ($a = 0; $a < $count; $a++) {
            $i = $ids[$a];
            for ($b = $a + 1; $b < $count; $b++) {
                $j = $ids[$b];
                $dx = $x[$j] - $x[$i];
                $dy = $y[$j] - $y[$i];
                $d2 = $dx * $dx + $dy * $dy;
                if ($d2 >= $min || $d2 <= 0.0) {
                    continue;
                }
                if ($i === 0 && $first === 0) {
                    $first = $j;
                }
                // 触れた瞬間まで戻して、そこの向きで速度を交換する（めり込んだ位置の向きを使うと、薄い当たりほどずれる）
                $wx = $vx[$j] - $vx[$i];
                $wy = $vy[$j] - $vy[$i];
                $w2 = $wx * $wx + $wy * $wy;
                $dw = $dx * $wx + $dy * $wy;
                $back = 0.0;
                if ($dw < 0) {
                    $t = ($dw + sqrt($dw * $dw - $w2 * ($d2 - $min))) / $w2;
                    $back = $t <= BL_DT ? $t : 0.0;
                }
                $x[$i] -= $vx[$i] * $back;
                $y[$i] -= $vy[$i] * $back;
                $x[$j] -= $vx[$j] * $back;
                $y[$j] -= $vy[$j] * $back;
                $dx = $x[$j] - $x[$i];
                $dy = $y[$j] - $y[$i];
                $d = sqrt($dx * $dx + $dy * $dy);
                $nx = $dx / $d;
                $ny = $dy / $d;
                $push = max(0.0, (2 * BL_R - $d) / 2);
                $x[$i] -= $nx * $push;
                $y[$i] -= $ny * $push;
                $x[$j] += $nx * $push;
                $y[$j] += $ny * $push;
                $rel = -($wx * $nx + $wy * $ny);
                if ($rel > 0) {
                    $k = $rel * 0.98; // 反発 0.96
                    $hit(BL_SOUND_BALL, $rel);
                    $vx[$i] -= $k * $nx;
                    $vy[$i] -= $k * $ny;
                    $vx[$j] += $k * $nx;
                    $vy[$j] += $k * $ny;
                }
                $x[$i] += $vx[$i] * $back;
                $y[$i] += $vy[$i] * $back;
                $x[$j] += $vx[$j] * $back;
                $y[$j] += $vy[$j] * $back;
            }
        }
        foreach ($ids as $i) {
            foreach (BL_POCKETS as [$px, $py, $pr]) {
                if (($x[$i] - $px) ** 2 + ($y[$i] - $py) ** 2 < $pr * $pr) {
                    // 横のポケットは、口へ向かう球だけ落とす（クッション沿いに転がる球は通り過ぎる）
                    if ($px === BL_W / 2 && ($py > 0 ? $vy[$i] : -$vy[$i]) <= 0.5 * abs($vx[$i])) {
                        continue;
                    }
                    $potted[] = $i;
                    $hit(BL_SOUND_POCKET, max(400.0, hypot($vx[$i], $vy[$i])));
                    unset($x[$i], $y[$i], $vx[$i], $vy[$i]);
                    continue 2;
                }
            }
            if ($x[$i] < BL_R || $x[$i] > BL_W - BL_R) {
                $x[$i] = max(BL_R, min(BL_W - BL_R, $x[$i]));
                $hit(BL_SOUND_CUSHION, abs($vx[$i]));
                $vx[$i] *= -0.78;
                $vy[$i] *= 0.96;
            }
            if ($y[$i] < BL_R || $y[$i] > BL_H - BL_R) {
                $y[$i] = max(BL_R, min(BL_H - BL_R, $y[$i]));
                $hit(BL_SOUND_CUSHION, abs($vy[$i]));
                $vy[$i] *= -0.78;
                $vx[$i] *= 0.96;
            }
        }
        if ($record && $step % BL_FRAME_STEPS === 0) {
            $frames[] = $frame();
        }
    }
    if ($record) {
        $frames[] = $frame();
    }
    $out = [];
    for ($i = 0; $i <= 9; $i++) {
        $out[$i] = isset($x[$i]) ? [round($x[$i], 2), round($y[$i], 2)] : null;
    }
    return ['balls' => $out, 'first' => $first, 'potted' => $potted, 'frames' => $frames, 'sounds' => array_values($sounds)];
}

/**
 * ブラウザから届いた打ち方を確かめて、そろえた形にする。打てない内容なら null
 * $cue は手球を置ける番（hand > 0）のときだけ使う
 */
function bl_shot_input(array $g, mixed $angle, mixed $power, mixed $cue): ?array
{
    foreach ([$angle, $power] as $v) {
        if (!(is_int($v) || is_float($v)) || !is_finite((float)$v)) {
            return null;
        }
    }
    if (abs($angle) > 10 || $power <= 0 || $power > 1) {
        return null;
    }
    $pos = $g['balls'][0];
    if ($g['hand'] !== BL_HAND_NONE && $cue !== null) {
        if (!is_array($cue) || !array_is_list($cue) || count($cue) !== 2) {
            return null;
        }
        [$cx, $cy] = $cue;
        if (!(is_int($cx) || is_float($cx)) || !(is_int($cy) || is_float($cy)) || !is_finite((float)$cx) || !is_finite((float)$cy)) {
            return null;
        }
        if (!bl_free($g['balls'], (float)$cx, (float)$cy, 0) || ($g['hand'] === BL_HAND_HEAD && $cx > BL_HEAD_X)) {
            return null;
        }
        $pos = [(float)$cx, (float)$cy];
    }
    return ['angle' => (float)$angle, 'power' => (float)$power, 'cue' => $pos];
}

/** 打ったあとのルール。[次の対局, ブラウザで再生する内容] を返す。$shot = bl_shot_input() の戻り値 */
function bl_apply(array $g, array $shot): array
{
    $balls = $g['balls'];
    $balls[0] = $shot['cue'];
    $target = bl_lowest($balls);
    $r = bl_simulate($balls, $shot['angle'], $shot['power'], true);
    $foul = $r['balls'][0] === null || $r['first'] !== $target;
    $side = $g['turn'];
    $g['balls'] = $r['balls'];
    $g['n']++;
    $g['strokes'][$side] = ($g['strokes'][$side] ?? 0) + 1;
    $g['foul'] = $foul;
    if ($g['balls'][9] === null) {
        if (!$foul) {
            $g['over'] = true;
            $g['winner'] = $side;
        } else {
            $g['balls'][9] = bl_spot($g['balls'], BL_FOOT[0], BL_FOOT[1], 9);
        }
    }
    if ($g['balls'][0] === null) {
        $g['balls'][0] = bl_spot($g['balls'], BL_HEAD_X, BL_H / 2, 0);
    }
    $g['hand'] = $foul ? BL_HAND_ANY : BL_HAND_NONE;
    if (!$g['over'] && ($foul || !$r['potted'])) {
        $g['turn'] = 3 - $side;
    }
    return [$g, ['side' => $side, 'frames' => $r['frames'], 'sounds' => $r['sounds'], 'power' => $shot['power'], 'foul' => $foul]];
}

/* ---------- CPU ---------- */

/** a → b の間に、ほかの球が挟まっていないか */
function bl_clear(array $balls, array $a, array $b, array $skip): bool
{
    $dx = $b[0] - $a[0];
    $dy = $b[1] - $a[1];
    $len2 = $dx * $dx + $dy * $dy;
    foreach ($balls as $i => $p) {
        if ($p === null || in_array($i, $skip, true)) {
            continue;
        }
        $t = $len2 > 0 ? max(0.0, min(1.0, (($p[0] - $a[0]) * $dx + ($p[1] - $a[1]) * $dy) / $len2)) : 0.0;
        if (hypot($a[0] + $dx * $t - $p[0], $a[1] + $dy * $t - $p[1]) < 2 * BL_R) {
            return false;
        }
    }
    return true;
}

/** 最小の番号を各ポケットへ入れる打ち方の候補を、易しい順に。[[向き, 手球の位置], …] */
function bl_candidates(array $g): array
{
    $balls = $g['balls'];
    $t = bl_lowest($balls);
    $ball = $balls[$t];
    $out = [];
    foreach (BL_POCKETS as [$px, $py]) {
        $toPocket = hypot($px - $ball[0], $py - $ball[1]);
        $ux = ($px - $ball[0]) / $toPocket;
        $uy = ($py - $ball[1]) / $toPocket;
        $ghost = [$ball[0] - $ux * 2 * BL_R, $ball[1] - $uy * 2 * BL_R]; // 当てる瞬間の手球の位置
        $cue = $balls[0];
        if ($g['hand'] === BL_HAND_ANY) {
            foreach ([160, 260, 100] as $back) {
                $p = [$ghost[0] - $ux * $back, $ghost[1] - $uy * $back];
                if (bl_free($balls, $p[0], $p[1], 0)) {
                    $cue = $p;
                    break;
                }
            }
        }
        $toGhost = hypot($ghost[0] - $cue[0], $ghost[1] - $cue[1]);
        if ($toGhost < 1) {
            continue;
        }
        $cos = (($ghost[0] - $cue[0]) * $ux + ($ghost[1] - $cue[1]) * $uy) / $toGhost;
        if ($cos < 0.2 || !bl_clear($balls, $cue, $ghost, [0, $t]) || !bl_clear($balls, $ball, [$px, $py], [0, $t])) {
            continue;
        }
        $out[] = [($toGhost + $toPocket) / $cos, atan2($ghost[1] - $cue[1], $ghost[0] - $cue[0]), $cue];
    }
    usort($out, static fn($a, $b) => $a[0] <=> $b[0]);
    return array_map(static fn($c) => [$c[1], $c[2]], $out);
}

/** 打った結果の良さ。大きいほど良い */
function bl_rate(array $g, array $shot): int
{
    $balls = $g['balls'];
    $balls[0] = $shot['cue'];
    $r = bl_simulate($balls, $shot['angle'], $shot['power']);
    if ($r['balls'][0] === null || $r['first'] !== bl_lowest($balls)) {
        return 0;
    }
    if ($r['balls'][9] === null) {
        return 3;
    }
    return $r['potted'] ? 2 : 1;
}

/** CPU の打ち方。候補を実際に計算して一番良いものを選び、強さに応じて狙いをずらす */
function bl_cpu(array $g, int $level): array
{
    $cue = $g['balls'][0];
    $err = BL_CPU_ERROR[$level] * random_int(-1000, 1000) / 1000;
    if ($g['hand'] === BL_HAND_HEAD) { // ブレイク
        $one = $g['balls'][1];
        return ['angle' => atan2($one[1] - $cue[1], $one[0] - $cue[0]) + $err, 'power' => [1 => 0.7, 2 => 0.85, 3 => 0.98][$level], 'cue' => $cue];
    }
    $best = null;
    $rate = -1;
    foreach (array_slice(bl_candidates($g), 0, [1 => 2, 2 => 4, 3 => 6][$level]) as [$angle, $pos]) {
        foreach ([0.22, 0.35, 0.48] as $power) {
            $shot = ['angle' => $angle, 'power' => $power, 'cue' => $pos];
            $v = bl_rate($g, $shot);
            if ($v > $rate) {
                [$best, $rate] = [$shot, $v];
            }
            if ($rate >= 2) {
                break 2;
            }
        }
    }
    if ($rate < 1) { // 直接は狙えない: クッションを使って当たる向きを探す
        $start = random_int(0, 359);
        for ($i = 0; $i < 60; $i++) {
            $shot = ['angle' => deg2rad(($start + $i * 6) % 360), 'power' => 0.31, 'cue' => $cue];
            $v = bl_rate($g, $shot);
            if ($v > $rate) {
                [$best, $rate] = [$shot, $v];
            }
            if ($rate >= 1) {
                break;
            }
        }
    }
    $best['angle'] += $err;
    return $best;
}

/** CPU（手番の側）の番が終わるまで打たせる。[対局, 打った内容の一覧]。1回の返事を重くしないよう2打まで（続きは cpu で受け取る） */
function bl_cpu_turn(array $g, int $level): array
{
    $side = $g['turn'];
    $shots = [];
    while (!$g['over'] && $g['turn'] === $side && count($shots) < 2) {
        [$g, $shots[]] = bl_apply($g, bl_cpu($g, $level));
    }
    return [$g, $shots];
}
