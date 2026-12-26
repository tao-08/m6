<?php
/**
 * =====================================================================
 *  api_mines.php — マインスイーパー（mines.php）の API（JSON を返す）
 * =====================================================================
 *  ★ 終わるまで地雷の位置はブラウザに渡さない。ゲームの状態は $_SESSION['mines'] に持つ
 *    （地雷は最初に開けたときに置く。時間もサーバーの時計で、最初に開けたときから数える）。
 *
 *  リクエスト（POST, JSON。CSRF は X-CSRF-Token ヘッダー）: {"action": "...", ...}
 *    start {level: 1〜3}            → view
 *    open  {game, cells: [番号…]}   … 1〜8 マス。開き済みのマスは無視 → view（opened は今回開いた分）
 *    state {}                       → {view: view（opened は全部）か null}
 *  view = {game, level, w, h, mines: 地雷の数, seconds, over, opened: [[番号, 数字]…], result}
 *    result = 終わるまで null。{won, seconds, score, best, month_best, mines: [地雷の番号], hit}
 *    over のときはランキングも足す。勝った返事には、もらったアビー abby: {n, key} も足す
 *  エラー: {"error": "..."}（400 / 401 / 405 / 500）。SQL はすべてプリペアドステートメント。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/mines.php';
require_once __DIR__ . '/lib/solo_game.php';
require_once __DIR__ . '/lib/casino.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user();

/** ブラウザに渡すゲームの状態。$opened = 渡すマス。地雷の位置は result（終わった後）にしか無い */
function mines_view(PDO $pdo, int $userId, array $g, array $opened): array
{
    $lv = MINES_LEVELS[$g['level']];
    $seconds = $g['over'] ? $g['result']['seconds']
        : ($g['started_at'] === null ? 0 : round(microtime(true) - $g['started_at'], 1));
    $view = [
        'game'    => $g['id'],
        'level'   => $g['level'],
        'w'       => $lv['w'],
        'h'       => $lv['h'],
        'mines'   => $lv['mines'],
        'seconds' => $seconds,
        'over'    => $g['over'],
        'opened'  => array_map(null, array_keys($opened), array_values($opened)),
        'result'  => $g['result'],
    ];
    return $g['over'] ? $view + solo_rankings($pdo, 'mines', $userId) : $view;
}

$body = api_body();
if (!is_array($body)) {
    fail(400, '送信内容が正しくありません');
}
$userId = (int)$user['user_id'];
$pdo = db();

try {
    switch ($body['action'] ?? null) {
        case 'start':
            $level = $body['level'] ?? null;
            if (!is_int($level) || !isset(MINES_LEVELS[$level])) {
                fail(400, '送信内容が正しくありません');
            }
            $g = ['id' => bin2hex(random_bytes(16)), 'level' => $level, 'mines' => null, 'opened' => [],
                'started_at' => null, 'over' => false, 'result' => null];
            $_SESSION['mines'] = $g;
            api_ok(mines_view($pdo, $userId, $g, []));

        case 'state':
            $g = $_SESSION['mines'] ?? null;
            api_ok(['view' => $g === null ? null : mines_view($pdo, $userId, $g, $g['opened'])]);

        case 'open':
            $g = $_SESSION['mines'] ?? null;
            $id = $body['game'] ?? null;
            if (!is_array($g) || !is_string($id) || !hash_equals($g['id'], $id) || $g['over']) {
                fail(400, '最初からやり直してください');
            }
            ['w' => $w, 'h' => $h, 'mines' => $count] = MINES_LEVELS[$g['level']];
            $cells = $body['cells'] ?? null;
            if (!is_array($cells) || !array_is_list($cells) || count($cells) < 1 || count($cells) > 8) {
                fail(400, '送信内容が正しくありません');
            }
            foreach ($cells as $c) {
                if (!is_int($c) || $c < 0 || $c >= $w * $h) {
                    fail(400, '送信内容が正しくありません');
                }
            }
            $cells = array_values(array_filter($cells, static fn($c) => !isset($g['opened'][$c])));
            if (!$cells) {
                api_ok(mines_view($pdo, $userId, $g, []));
            }
            $now = microtime(true);
            $g['mines'] ??= mines_place($w, $h, $count, $cells[0]);
            $g['started_at'] ??= $now;
            play_tick($g, $now);
            $new = mines_open($g['mines'], $w, $h, $g['opened'], $cells);
            $g['opened'] += $new;
            $hit = null;
            foreach ($cells as $c) {
                if (isset($g['mines'][$c])) {
                    $hit = $c;
                    break;
                }
            }
            $won = $hit === null && mines_won($g['opened'], $w, $h, $count);
            $abby = 0;
            if ($won || $hit !== null) {
                $seconds = round($now - $g['started_at'], 1);
                $score = $won ? mines_score($g['level'], $seconds) : 0;
                // 保存に失敗したら、状態を進めずエラーにする（セッションはこのあとで書く）
                [$best, $monthBest] = [false, false];
                if ($won) {
                    $pdo->beginTransaction();
                    [$best, $monthBest] = solo_save_best($pdo, 'mines', $userId, $score);
                    $abby = casino_reward($pdo, $userId, 'mines', casino_mines_pt($g['level'], $seconds));
                    play_log($pdo, 'mines', $g['level'], $g['active']);
                    $pdo->commit();
                }
                $g['over'] = true;
                $g['result'] = ['won' => $won, 'seconds' => $seconds, 'score' => $score, 'best' => $best,
                    'month_best' => $monthBest, 'mines' => array_keys($g['mines']), 'hit' => $hit];
            }
            $_SESSION['mines'] = $g;
            api_ok(mines_view($pdo, $userId, $g, $new) + casino_abby($abby, $g['id'], $g['result']['score'] ?? null));

        default:
            fail(400, '送信内容が正しくありません');
    }
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
