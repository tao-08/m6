<?php
/**
 * =====================================================================
 *  api_toon.php — スプラッシュトゥーン（music_toon.php）のポイントの API（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON。CSRF は X-CSRF-Token ヘッダー）: {"action": "...", ...}
 *    start   {level: "easy"|"normal"|"hard"|"max"} … CPU 戦の開始を $_SESSION['toon'] に記録する → {game}
 *    win     {game} … 勝ち。1つの開始につき1回だけ受け付ける → {points, abby} + ランキング
 *    ranking {}     → ランキング（lib/toon.php の toon_rankings）
 *  エラー: {"error": "..."}（400 / 401 / 405 / 500）。SQL はすべてプリペアドステートメント。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/toon.php';
require_once __DIR__ . '/lib/casino.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user();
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
            if (!is_string($level) || !isset(TOON_POINTS[$level])) {
                fail(400, '送信内容が正しくありません');
            }
            $_SESSION['toon'] = ['id' => bin2hex(random_bytes(16)), 'level' => $level, 'at' => microtime(true)];
            api_ok(['game' => $_SESSION['toon']['id']]);

        case 'win':
            $id = $body['game'] ?? null;
            $points = is_string($id) ? toon_claim($_SESSION['toon'] ?? null, $id, microtime(true)) : null;
            if ($points === null) {
                fail(400, 'ポイントを記録できませんでした');
            }
            $diff = isset($body['diff']) && is_numeric($body['diff']) ? max(0.0, min(100.0, (float)$body['diff'])) : 0.0;
            $pdo->beginTransaction(); // 失敗したら例外になり、開始の記録は残る
            toon_add($pdo, $userId, $points);
            $abby = casino_reward($pdo, $userId, 'toon', casino_toon_pt($_SESSION['toon']['level'], $diff));
            $pdo->commit();
            unset($_SESSION['toon']); // 同じ人の通信はセッションのロックで1つずつ進むので、二重には足されない
            api_ok(['points' => $points] + toon_rankings($pdo, $userId) + casino_abby($abby));

        case 'ranking':
            api_ok(toon_rankings($pdo, $userId));

        default:
            fail(400, '送信内容が正しくありません');
    }
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
