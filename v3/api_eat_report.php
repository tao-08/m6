<?php
/**
 * =====================================================================
 *  api_eat_report.php — おすすめ飲食店の口コミを通報する / 通報を取り消す API（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON）:  通報  {"post_id": 12, "reason": 2}（post_id = eat_review_id。reason は BOARD_REPORT_REASONS のキー）
 *                              取消  {"post_id": 12, "cancel": true}
 *  レスポンス（JSON）      :  {"count": 2, "mine": true}
 *  エラー                 :  {"error": "..."}（400 / 401 / 403 / 404 / 405）
 *  自分の口コミは通報できない（403）。
 *  （キー名を post_id にしているのは、掲示板の通報と assets/app_board.js の setupBoardReport を共用するため）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/eat.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user();
if (!user_take('#u_eatrep', (int)$user['user_id'], 20, 'HOUR')) { // 通報と取り消しを繰り返して、口コミの投稿者に何度も通知を送らせない
    fail(429, '操作が多すぎます。しばらくしてからやり直してください');
}
$body = api_body();
$reviewId = is_int($body['post_id'] ?? null) ? $body['post_id'] : 0;
$cancel = ($body['cancel'] ?? false) === true;
$reason = is_int($body['reason'] ?? null) ? $body['reason'] : 0;
if ($reviewId <= 0 || (!$cancel && !isset(BOARD_REPORT_REASONS[$reason]))) {
    fail(400, '通報の指定が正しくありません');
}
$userId = (int)$user['user_id'];

$pdo = db();
$st = $pdo->prepare('SELECT r.eat_review_id, r.user_id, p.eat_place_id, p.name, p.campus
    FROM eat_review r JOIN eat_place p ON p.eat_place_id = r.eat_place_id WHERE r.eat_review_id = ?');
$st->execute([$reviewId]);
$row = $st->fetch();
if (!$row) {
    fail(404, '口コミが見つかりません');
}
if ((int)$row['user_id'] === $userId) {
    fail(403, '自分の口コミは通報できません');
}
try {
    $pdo->beginTransaction();
    $count = $cancel ? eat_report_cancel($pdo, $reviewId, $userId) : eat_report_add($pdo, $row, $userId, $reason);
    $pdo->commit();
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    fail(500, config('debug') ? $e->getMessage() : '通報を保存できませんでした');
}
echo json_encode(['count' => $count, 'mine' => !$cancel], JSON_UNESCAPED_UNICODE);
