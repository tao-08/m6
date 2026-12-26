<?php
// ビリヤード（lib/billiards.php と lib/billiards_vs.php の DB に触らない部分）。run.php から呼ぶ（check() は run.php のもの）
declare(strict_types=1);

require_once __DIR__ . '/../lib/billiards_vs.php';

echo "ビリヤード\n";
$g = bl_new_game();
check('並べ方: 1 が先頭・9 が中央・10個が重ならない', [$g['balls'][1][0], $g['balls'][9][1],
    array_sum(array_map(static fn($i) => bl_free($g['balls'], $g['balls'][$i][0], $g['balls'][$i][1], $i) ? 1 : 0, range(0, 9)))], [1500.0, 500.0, 10]);

/** 手球と指定の球だけを置いた台 */
$table = static function (array $put): array {
    $balls = array_fill(0, 10, null);
    foreach ($put as $i => $p) {
        $balls[$i] = $p;
    }
    return ['balls' => $balls, 'turn' => 1, 'hand' => 0, 'foul' => false, 'n' => 0, 'over' => false, 'winner' => 0];
};
$toCorner = static fn(array $g, float $power = 0.5) => ['angle' => atan2(-1, -1), 'power' => $power, 'cue' => $g['balls'][0]];

$s = $table([0 => [400.0, 400.0], 9 => [200.0, 200.0], 1 => [1500.0, 700.0]]);
[$after, $shot] = bl_apply($s, $toCorner($s));
check('最小の番号以外に先に当てて 9 が落ちるとファウル・9 は戻る・相手の番で手球を置ける', [$shot['foul'], $after['over'], $after['balls'][9] !== null, $after['turn'], $after['hand']], [true, false, true, 2, BL_HAND_ANY]);

$s = $table([0 => [400.0, 400.0], 9 => [200.0, 200.0]]);
[$after] = bl_apply($s, $toCorner($s));
check('9 を正しく落とすと勝ち', [$after['over'], $after['winner'], $after['balls'][9]], [true, 1, null]);

$s = $table([0 => [400.0, 400.0], 1 => [200.0, 200.0], 9 => [1500.0, 700.0]]);
[$after] = bl_apply($s, $toCorner($s));
check('球を落とすと続けて打てる', [$after['turn'], $after['foul'], $after['over']], [1, false, false]);

$s = $table([0 => [200.0, 200.0], 1 => [1500.0, 700.0]]);
[$after] = bl_apply($s, $toCorner($s));
check('手球が落ちたらファウルで、台に戻る', [$after['foul'], bl_free($after['balls'], $after['balls'][0][0], $after['balls'][0][1], 0)], [true, true]);

$g = bl_new_game();
check('打ち方の確認: 強さ・数でない値・台の外・ブレイクの線より先は断る', [
    bl_shot_input($g, 0, 0, null), bl_shot_input($g, 0, 1.5, null), bl_shot_input($g, 'a', 0.5, null), bl_shot_input($g, NAN, 0.5, null),
    bl_shot_input($g, 0, 0.5, [-10, 100]), bl_shot_input($g, 0, 0.5, [900, 100]), bl_shot_input($g, 0, 0.5, ['x' => 1, 'y' => 2]),
], array_fill(0, 7, null));
check('手球を置けない番は、送られた位置を使わない', bl_shot_input(['hand' => 0] + $g, 0, 0.5, [100, 100])['cue'], $g['balls'][0]);

$v = ['phase' => 'play', 'seats' => [1 => 10, 2 => 20], 'at' => 0, 'start' => 0, 'shot' => null, 'active' => 0] + bl_new_game();
$here = [1 => false, 2 => false];
$next = blv_step($v, 60000, $here);
check('時間切れで相手の番（ブレイク前はブレイクのまま）', [blv_step($v, 59999, $here), $next['turn'], $next['hand'], $next['n']], [null, 2, BL_HAND_HEAD, 1]);
check('降参の報酬は打数に比例し、満額を超えない', [blv_finish($v, 1, 'resign')['result']['reward'], blv_finish(['n' => 99] + $v, 1, 'resign')['result']['reward']],
    [(int)round(casino_typical('billiards', 2) / 20), casino_typical('billiards', 2)]);
$players = [['user_id' => 10, 'age' => 0, 'name' => 'A'], ['user_id' => 20, 'age' => 0, 'name' => 'B']];
check('user_id を返さない', str_contains(json_encode(blv_view($v, $players, 99, 0)['seats']), '10'), false);
