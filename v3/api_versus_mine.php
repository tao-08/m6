<?php
/**
 * =====================================================================
 *  api_versus_mine.php — 自分が待機している対戦の部屋を返し、待機を続ける API（assets/versus_wait.js が定期的に呼ぶ）
 * =====================================================================
 *  リクエスト（POST, JSON）: {} / レスポンス: {"rooms": [{"key", "url", "name", "started", "others": [名前, …]}, …]}（lib/versus.php の versus_mine）
 *  名前は生のまま（JS は textContent で入れる）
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
    $rooms = versus_mine(db(), $userId);
    versus_keep_waiting(db(), $userId, $rooms);
    api_ok(['rooms' => $rooms]);
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
