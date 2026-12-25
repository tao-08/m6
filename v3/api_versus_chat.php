<?php
/**
 * =====================================================================
 *  api_versus_chat.php — 対戦の部屋のチャットの API（assets/versus_chat.js が定期的に呼ぶ）
 * =====================================================================
 *  リクエスト（POST, JSON）: {game, room, after, text?} / レスポンス: {"messages": [{id, name, me, text}, …]}
 *  text があれば送信してから、after より後の発言を id の順に返す（新しい方から100件まで）。
 *  読めるのも送れるのも参加者だけ。名前と本文は生のまま（JS は textContent で入れる）
 *  エラー: {"error": "..."}（400 / 401 / 403 / 404 / 405 / 409 / 429 / 500）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/versus.php';

header('Content-Type: application/json; charset=utf-8');

$userId = (int)api_user()['user_id'];
session_write_close(); // 定期的に呼ばれるので、ほかの画面を待たせない

$body = api_body();
$game = $body['game'] ?? null;
$roomId = $body['room'] ?? null;
$after = $body['after'] ?? null;
// $game は表の名前に使うので、チャットがあるゲーム（VERSUS_CHAT_PHASES のキー）だけを通す
if (!is_string($game) || !isset(VERSUS_CHAT_PHASES[$game]) || !is_int($roomId) || !is_int($after) || $after < 0) {
    fail(400, '送信内容が正しくありません');
}
$send = array_key_exists('text', $body);
$text = $send ? versus_chat_text($body['text']) : null;
if ($send && $text === null) {
    fail(400, '1〜100文字で入力してください');
}
$pdo = db();

/** エラーを返して終わる。トランザクション中なら取り消してから */
function vchat_fail(int $status, string $message): never
{
    if (db()->inTransaction()) {
        db()->rollBack();
    }
    fail($status, $message);
}

try {
    if ($send) {
        $pdo->beginTransaction();
    }
    // 送信は部屋の行をロックして部屋ごとに順番にする（後の id が先に確定すると、ポーリングが小さい id を取りこぼす）
    $st = $pdo->prepare("SELECT phase FROM {$game}_room WHERE room_id = ?" . ($send ? ' FOR UPDATE' : ''));
    $st->execute([$roomId]);
    $phase = $st->fetchColumn();
    if ($phase === false) {
        vchat_fail(404, '部屋が見つかりません');
    }
    $st = $pdo->prepare("SELECT 1 FROM {$game}_player WHERE room_id = ? AND user_id = ?");
    $st->execute([$roomId, $userId]);
    if (!$st->fetchColumn()) {
        vchat_fail(403, 'この対戦には参加していません');
    }
    if ($send) {
        if (!in_array($phase, VERSUS_CHAT_PHASES[$game], true)) {
            vchat_fail(409, '対戦中は送信できません');
        }
        $st = $pdo->prepare("SELECT COUNT(*) FROM {$game}_chat WHERE room_id = ? AND user_id = ? AND created_at > NOW() - INTERVAL 10 SECOND");
        $st->execute([$roomId, $userId]);
        if ((int)$st->fetchColumn() >= 5) {
            vchat_fail(429, '少し待ってから送信してください');
        }
        $pdo->prepare("INSERT INTO {$game}_chat (room_id, user_id, body, created_at) VALUES (?, ?, ?, NOW())")
            ->execute([$roomId, $userId, $text]);
        $pdo->commit();
    }

    $st = $pdo->prepare('SELECT c.chat_id, c.user_id, c.body, ' . ranking_name_cols() . "
        FROM {$game}_chat c JOIN user_account u ON u.user_id = c.user_id
        WHERE c.room_id = ? AND c.chat_id > ? ORDER BY c.chat_id DESC LIMIT 100");
    $st->execute([$roomId, $after]);
    api_ok(['messages' => array_map(static fn($r) => ['id' => (int)$r['chat_id'], 'name' => (string)$r['name'],
        'me' => (int)$r['user_id'] === $userId, 'text' => (string)$r['body']], array_reverse($st->fetchAll()))]);
} catch (Throwable $e) {
    vchat_fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
