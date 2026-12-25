<?php
/**
 * =====================================================================
 *  api_crane.php — クレーンゲーム（crane.php）の API（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON。CSRF は X-CSRF-Token ヘッダー）: {"action": "...", ...}
 *    start  {}                          → {game}
 *    finish {game, prizes: [景品の id…]} → {score, best, month_best} とランキング
 *      同じゲームをもう一度送っても、記録は1回だけ（通信が切れたあとの再送信のため、前と同じ結果を返す）
 *  ゲームの id と始めた時刻は $_SESSION['crane'] に持つ。点数の決まりは lib/crane.php。
 *  エラー: {"error": "..."}（400 / 401 / 405 / 500）。SQL はすべてプリペアドステートメント。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/crane.php';
require_once __DIR__ . '/lib/solo_game.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user();
$body = api_body();
if (!is_array($body)) {
    fail(400, '送信内容が正しくありません');
}
$userId = (int)$user['user_id'];

try {
    switch ($body['action'] ?? null) {
        case 'start':
            $_SESSION['crane'] = ['id' => bin2hex(random_bytes(16)), 'at' => microtime(true), 'result' => null];
            api_ok(['game' => $_SESSION['crane']['id']]);

        case 'finish':
            $g = $_SESSION['crane'] ?? null;
            $id = $body['game'] ?? null;
            if (!is_array($g) || !is_string($id) || !hash_equals($g['id'], $id)) {
                fail(400, '最初からやり直してください');
            }
            if ($g['result'] === null) {
                $score = crane_score($body['prizes'] ?? null);
                if ($score === null || microtime(true) - $g['at'] < CRANE_TRIES * CRANE_TRY_SEC) {
                    fail(400, '送信内容が正しくありません');
                }
                [$best, $monthBest] = solo_save_best(db(), 'crane', $userId, $score);
                $_SESSION['crane']['result'] = $g['result'] = ['score' => $score, 'best' => $best, 'month_best' => $monthBest];
            }
            api_ok($g['result'] + solo_rankings(db(), 'crane', $userId));

        default:
            fail(400, '送信内容が正しくありません');
    }
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : '記録を保存できませんでした');
}
