<?php
/**
 * =====================================================================
 *  api_reversi.php — 一人用リバーシ（reversi.php）の API（JSON を返す）
 * =====================================================================
 *  盤と点数はサーバーが $_SESSION['reversi'] に持つ（ブラウザからは打つ場所だけを受け取る）。ルールは lib/reversi.php。
 *
 *  リクエスト（POST, JSON。CSRF は X-CSRF-Token ヘッダー）: {"action": "...", ...}
 *    start {level: 1|2|3|4, training}  … 対局を始める（training = トレーニングで始める）→ view
 *    move  {game, n, at}    … 人が打つ（n = これまでの操作の回数。待ったも数える）→ view + steps
 *    undo  {game, n}        … 待った。人の最後の手の前に戻す（トレーニングの対局だけ）→ view
 *    training {game}        … 途中の対局をトレーニングにする。元には戻せない → view
 *    state {}               … 今の対局 → view。無ければ {view: null}
 *    quit  {}               … 対局をやめる → {view: null}
 *  view = {game, level, n, board, legal, log, practice, over, result: null | {black, white, outcome, score, best, month_best}}
 *    log = [[人が打つ前の盤（64 文字）, 打った番号], ...]、practice = トレーニングにしたか（点数もアビーも付かない）
 *    over のときは solo_rankings のキーも足す。勝った返事には、もらったアビー abby: {n, key} も足す
 *  エラー: {"error": "..."}（400 / 401 / 405 / 500）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/solo_game.php';
require_once __DIR__ . '/lib/reversi.php';
require_once __DIR__ . '/lib/casino.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user();

/** ブラウザに渡す今の対局の形 */
function reversi_view(array $g, int $userId): array
{
    $view = [
        'game'   => $g['id'],
        'level'  => $g['level'],
        'n'      => $g['n'],
        'board'  => $g['board'],
        'legal'  => $g['over'] ? [] : rv_legal($g['board'], 1),
        'log'    => $g['log'] ?? [],
        'practice' => $g['practice'] ?? false,
        'over'   => $g['over'],
        'result' => $g['result'],
    ];
    return $g['over'] ? $view + solo_rankings(db(), 'reversi', $userId) : $view;
}

$body = api_body();
if (!is_array($body)) {
    fail(400, '送信内容が正しくありません');
}
$userId = (int)$user['user_id'];
$g = $_SESSION['reversi'] ?? null;

try {
    switch ($body['action'] ?? null) {
        case 'start':
            $level = $body['level'] ?? null;
            if (!in_array($level, [1, 2, 3, 4], true)) {
                fail(400, '送信内容が正しくありません');
            }
            $g = ['id' => bin2hex(random_bytes(16)), 'level' => $level, 'board' => rv_new_board(), 'n' => 0, 'over' => false, 'result' => null, 'seen' => microtime(true),
                'practice' => ($body['training'] ?? null) === true];
            $_SESSION['reversi'] = $g;
            api_ok(reversi_view($g, $userId));

        case 'move':
            $id = $body['game'] ?? null;
            $at = $body['at'] ?? null;
            // n の一致を見るので、同じ手が 2 回届いても 1 回だけ進む
            if (!is_array($g) || !is_string($id) || !hash_equals($g['id'], $id) || ($body['n'] ?? null) !== $g['n'] || $g['over']) {
                fail(400, '最初からやり直してください');
            }
            if (!is_int($at) || !in_array($at, rv_legal($g['board'], 1), true)) {
                fail(400, 'そこには打てません');
            }
            $g = rv_log($g, $at);
            [$g['board'], $steps, $g['over']] = rv_turn($g['board'], $g['level'], $at);
            $g['n']++;
            play_tick($g, microtime(true));
            $abby = 0;
            if ($g['over']) {
                [$black, $white] = rv_count($g['board']);
                $practice = $g['practice'] ?? false;
                $score = $practice ? 0 : rv_score($g['level'], $black, $white);
                // 保存に失敗したら、状態を進めずエラーにする
                db()->beginTransaction();
                [$best, $monthBest] = solo_save_best(db(), 'reversi', $userId, $score);
                $abby = !$practice && $black > $white ? casino_reward(db(), $userId, 'reversi', casino_reversi_pt($g['level'], $black - $white)) : 0;
                play_log(db(), 'reversi', $g['level'], $g['active']);
                db()->commit();
                $g['result'] = ['black' => $black, 'white' => $white, 'outcome' => $black > $white ? 'win' : ($black < $white ? 'lose' : 'draw'),
                    'score' => $score, 'best' => $best, 'month_best' => $monthBest];
            }
            $_SESSION['reversi'] = $g;
            api_ok(reversi_view($g, $userId) + ['steps' => $steps] + casino_abby($abby, $g['id'], $g['result']['score'] ?? null));

        case 'training':
            $id = $body['game'] ?? null;
            if (!is_array($g) || !is_string($id) || !hash_equals($g['id'], $id) || $g['over']) {
                fail(400, '最初からやり直してください');
            }
            $g['practice'] = true;
            $_SESSION['reversi'] = $g;
            api_ok(reversi_view($g, $userId));

        case 'undo':
            $id = $body['game'] ?? null;
            if (!is_array($g) || !is_string($id) || !hash_equals($g['id'], $id) || ($body['n'] ?? null) !== $g['n']) {
                fail(400, '最初からやり直してください');
            }
            $g = rv_undo($g) ?? fail(400, '戻せる手がありません');
            play_tick($g, microtime(true));
            $_SESSION['reversi'] = $g;
            api_ok(reversi_view($g, $userId));

        case 'state':
            api_ok(is_array($g) ? reversi_view($g, $userId) : ['view' => null]);

        case 'quit':
            unset($_SESSION['reversi']);
            api_ok(['view' => null]);

        default:
            fail(400, '送信内容が正しくありません');
    }
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
