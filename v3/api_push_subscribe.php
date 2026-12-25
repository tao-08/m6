<?php
/**
 * =====================================================================
 *  api_push_subscribe.php — この端末のプッシュ通知を 登録 / 解除 する API（JSON を返す）
 * =====================================================================
 *  account.php の「アプリ通知オン」・「対戦の通知」（partials/versus_push.php）を押すと、JavaScript（assets/app_ui.js の setupPush）が fetch() で呼ぶ。
 *
 *  リクエスト（POST, JSON）:
 *    登録: {"action": "subscribe",   "endpoint": "https://...", "p256dh": "...", "auth": "..."}
 *    解除: {"action": "unsubscribe", "endpoint": "https://..."}
 *    対戦の通知: {"action": "versus", "on": true | false}（端末の登録は変えない。user_account.push_versus）
 *  レスポンス（JSON）      :  {"ok": true}
 *  エラー                 :  {"error": "..."}（400 / 401 / 405 / 503）
 *
 *  同じ端末（endpoint）は 1 行だけ。ほかの人が使っていた端末でログインし直したら、持ち主を今の人に付け替える。
 *  解除できるのは自分の端末だけ（user_id も条件に入れる）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require __DIR__ . '/lib/push.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user(); // 未ログイン・POST 以外・CSRF 不一致はここで JSON のエラーを返して終わる
if (!push_enabled()) {
    fail(503, 'プッシュ通知はまだ使えません');
}

$body = api_body();
$action = is_array($body) && is_string($body['action'] ?? null) ? $body['action'] : '';
$userId = (int)$user['user_id'];
$pdo = db();
if ($action === 'versus') {
    if (!is_bool($body['on'] ?? null)) {
        fail(400, '操作が正しくありません');
    }
    try {
        $pdo->prepare('UPDATE user_account SET push_versus = ? WHERE user_id = ?')->execute([(int)$body['on'], $userId]);
    } catch (PDOException $e) {
        fail(500, config('debug') ? $e->getMessage() : '通知の設定を保存できませんでした');
    }
    echo json_encode(['ok' => true]);
    exit;
}
$endpoint = is_array($body) && is_string($body['endpoint'] ?? null) ? $body['endpoint'] : '';
if (!push_endpoint_allowed($endpoint)) {
    fail(400, '通知の送り先が正しくありません');
}
$hash = hash('sha256', $endpoint);

try {
    if ($action === 'subscribe') {
        $p256dh = is_string($body['p256dh'] ?? null) ? $body['p256dh'] : '';
        $auth = is_string($body['auth'] ?? null) ? $body['auth'] : '';
        // 端末の鍵は base64url（英数字と - _）。長さも枠に収める
        if (!preg_match('/^[A-Za-z0-9_-]{16,255}$/', $p256dh) || !preg_match('/^[A-Za-z0-9_-]{8,64}$/', $auth)) {
            fail(400, '通知の鍵が正しくありません');
        }
        $pdo->prepare(
            'INSERT INTO push_subscription (user_id, endpoint, endpoint_hash, p256dh, auth) VALUES (?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), endpoint = VALUES(endpoint), p256dh = VALUES(p256dh), auth = VALUES(auth)'
        )->execute([$userId, $endpoint, $hash, $p256dh, $auth]);
    } elseif ($action === 'unsubscribe') {
        $pdo->prepare('DELETE FROM push_subscription WHERE endpoint_hash = ? AND user_id = ?')->execute([$hash, $userId]);
    } else {
        fail(400, '操作が正しくありません');
    }
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : '通知の設定を保存できませんでした');
}

echo json_encode(['ok' => true]);
