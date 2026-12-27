<?php
/**
 * =====================================================================
 *  api_billiards.php — 一人用ビリヤード（billiards.php）の API（JSON を返す）
 * =====================================================================
 *  対局はサーバーが $_SESSION['billiards'] に持つ。ブラウザからは打ち方だけを受け取り、結果は lib/billiards.php が計算する。
 *  人が 1、CPU が 2。
 *
 *  リクエスト（POST, JSON。CSRF は X-CSRF-Token ヘッダー）: {"action": "...", ...}
 *    start {level: 1|2|3}                  … 対局を始める → view
 *    shot  {game, n, angle, power, cue}    … 打つ（n = これまでの打数。cue は手球を置ける番だけ）→ view + shots
 *    cpu   {game, n}                       … CPU の番の続きを打たせる → view + shots
 *    state {}                              … 今の対局 → view。無ければ {view: null}
 *    quit  {}                              … 対局をやめる → {view: null}
 *  view = {game, level, n, balls, turn, hand, foul, over, winner}。勝った返事には、もらったアビー abby: {n, key} も足す
 *  エラー: {"error": "..."}（400 / 401 / 405 / 500）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/billiards.php';
require_once __DIR__ . '/lib/casino.php';

header('Content-Type: application/json; charset=utf-8');

$userId = (int)api_user()['user_id'];

/** ブラウザに渡す今の対局の形 */
function billiards_view(array $g): array
{
    return ['game' => $g['id'], 'level' => $g['level']] + array_intersect_key($g, array_flip(['n', 'balls', 'turn', 'hand', 'foul', 'over', 'winner']));
}

$body = api_body();
if (!is_array($body)) {
    fail(400, '送信内容が正しくありません');
}
$g = $_SESSION['billiards'] ?? null;

/** 画面の対局と同じか。n の一致を見るので、同じ打ち方が2回届いても1回だけ進む */
$same = static function () use ($body, &$g): void {
    $id = $body['game'] ?? null;
    if (!is_array($g) || !is_string($id) || !hash_equals($g['id'], $id) || ($body['n'] ?? null) !== $g['n'] || $g['over']) {
        fail(400, '最初からやり直してください');
    }
};

try {
    switch ($body['action'] ?? null) {
        case 'start':
            $level = $body['level'] ?? null;
            if (!in_array($level, [1, 2, 3], true)) {
                fail(400, '送信内容が正しくありません');
            }
            $g = ['id' => bin2hex(random_bytes(16)), 'level' => $level, 'seen' => microtime(true)] + bl_new_game();
            $_SESSION['billiards'] = $g;
            api_ok(billiards_view($g));

        case 'shot':
        case 'cpu':
            $same();
            if ($body['action'] === 'shot') {
                $shot = $g['turn'] === 1 ? bl_shot_input($g, $body['angle'] ?? null, $body['power'] ?? null, $body['cue'] ?? null) : null;
                if ($shot === null) {
                    fail(400, '打てません');
                }
                [$g, $first] = bl_apply($g, $shot);
                $shots = [$first];
            } else {
                if ($g['turn'] !== 2) {
                    fail(400, '最初からやり直してください');
                }
                $shots = [];
            }
            if (!$g['over'] && $g['turn'] === 2) {
                [$g, $cpu] = bl_cpu_turn($g, $g['level']);
                $shots = array_merge($shots, $cpu);
            }
            play_tick($g, microtime(true));
            $abby = 0;
            if ($g['over']) {
                db()->beginTransaction();
                $abby = $g['winner'] === 1 ? casino_reward(db(), $userId, 'billiards', casino_billiards_pt($g['level'], $g['strokes'][1])) : 0;
                play_log(db(), 'billiards', $g['level'], $g['active']);
                db()->commit();
            }
            $_SESSION['billiards'] = $g;
            api_ok(billiards_view($g) + ['shots' => $shots] + casino_abby($abby, $g['id']));

        case 'state':
            api_ok(is_array($g) ? billiards_view($g) : ['view' => null]);

        case 'quit':
            unset($_SESSION['billiards']);
            api_ok(['view' => null]);

        default:
            fail(400, '送信内容が正しくありません');
    }
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
