<?php
/**
 * =====================================================================
 *  api_versus_waiting.php — 今参加できる対戦の部屋を返す API（assets/versus_toast.js が定期的に呼ぶ）
 * =====================================================================
 *  リクエスト（POST, JSON）: {} / レスポンス: {"rooms": [{"key": "daifugo:12", "url": "daifugo?room=12", "text": "…"}, …]}
 *  自分がいる部屋は入れない。自分が対戦中なら空。名前は生のまま（JS は textContent で入れる）
 *  エラー: {"error": "..."}（401 / 405 / 500）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/versus.php';

header('Content-Type: application/json; charset=utf-8');

$userId = (int)api_user()['user_id'];
session_write_close(); // 定期的に呼ばれるので、ほかの画面を待たせない
try {
    api_ok(['rooms' => versus_waiting(versus_rooms(db()), $userId)]);
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
