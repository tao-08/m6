<?php
/**
 * =====================================================================
 *  api_instrument_favorite.php — 楽器シミュレーターのお気に入りを登録する / 外す API（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON）:  {"kind": "gt", "parts": {"gtShape": 0, …, "screws": 0}, "on": true}
 *  レスポンス（JSON）      :  {"favorites": [{"kind": "gt", "parts": {…}}, …]}（本人の分。新しい順）
 *  エラー                 :  {"error": "..."}（400 / 401 / 405 / 409 = 上限）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/instrument_favorite.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user(); // 未ログイン・POST 以外・CSRF 不一致はここで JSON のエラーを返して終わる
$userId = (int)$user['user_id'];

$body = api_body();
$kind = $body['kind'] ?? null;
$parts = instrument_favorite_clean($kind, $body['parts'] ?? null);
$on = $body['on'] ?? null;
if ($parts === null || !is_bool($on)) {
    fail(400, '送信内容が正しくありません');
}

$pdo = db();
try {
    if (!instrument_favorite_set($pdo, $userId, $kind, $parts, $on)) {
        fail(409, 'お気に入りは' . INSTRUMENT_FAVORITE_MAX . '件までです');
    }
    $favorites = instrument_favorite_list($pdo, $userId) ?? [];
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : 'お気に入りを保存できませんでした');
}

api_ok(['favorites' => $favorites]);
