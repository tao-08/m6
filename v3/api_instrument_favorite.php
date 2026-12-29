<?php
/**
 * =====================================================================
 *  api_instrument_favorite.php — 楽器シミュレーターのお気に入りを登録する / 外す API（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON）:  {"kind": "gt", "parts": {"gtShape": 0, …, "screws": 0}, "on": true}
 *                             登録に "stickers": [...] を付けると、貼ったステッカーも保存する
 *  ステッカーの保存       :  {"kind": "gt", "parts": {…}, "stickers": [...]}（"on" なし）
 *  レスポンス（JSON）      :  {"favorites": [{"kind": "gt", "parts": {…}}, …]}（本人の分。新しい順）
 *  メモと展示の保存（data-autoform のフォーム）: POST kind, parts（JSON の文字列）, memo, exhibit（0/1） → 204
 *  エラー                 :  {"error": "..."}（400 / 401 / 405 / 409 = 上限）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/autosave.php';
require_once __DIR__ . '/lib/instrument_favorite.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user(); // 未ログイン・POST 以外・CSRF 不一致はここで JSON のエラーを返して終わる
$userId = (int)$user['user_id'];

if (autosave_requested($_SERVER)) {
    $kind = $_POST['kind'] ?? null;
    $parts = instrument_favorite_clean($kind, json_decode(is_string($_POST['parts'] ?? null) ? $_POST['parts'] : '', true));
    $memo = instrument_memo_clean($_POST['memo'] ?? null);
    if ($parts === null) {
        autosave_fail('送信内容が正しくありません');
    }
    if ($memo === null) {
        autosave_fail('メモは' . INSTRUMENT_MEMO_MAX . '文字までで入力してください');
    }
    try {
        if (!instrument_favorite_memo(db(), $userId, $kind, $parts, $memo)) {
            autosave_fail('お気に入りが見つかりません');
        }
        if (isset($_POST['exhibit']) && instrument_exhibit_ready(db())) {
            instrument_favorite_exhibit(db(), $userId, $kind, $parts, $_POST['exhibit'] === '1');
        }
    } catch (PDOException $e) {
        autosave_fail(config('debug') ? $e->getMessage() : 'メモを保存できませんでした');
    }
    autosave_done();
}

$body = api_body();
$kind = $body['kind'] ?? null;
$parts = instrument_favorite_clean($kind, $body['parts'] ?? null);
$on = $body['on'] ?? null;
$stickers = isset($body['stickers']) ? instrument_stickers_clean($body['stickers']) : null;
if ($parts === null || (isset($body['stickers']) && $stickers === null) || (!is_bool($on) && ($on !== null || $stickers === null))) {
    fail(400, '送信内容が正しくありません');
}

$pdo = db();
try {
    if ($on === null) {
        if (instrument_stickers_ready($pdo) && !instrument_favorite_stickers($pdo, $userId, $kind, $parts, $stickers)) {
            fail(404, 'お気に入りが見つかりません');
        }
    } elseif (!instrument_favorite_set($pdo, $userId, $kind, $parts, $on, $stickers)) {
        fail(409, 'お気に入りは' . INSTRUMENT_FAVORITE_MAX . '件までです');
    }
    $favorites = instrument_favorite_list($pdo, $userId) ?? [];
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : 'お気に入りを保存できませんでした');
}

api_ok(['favorites' => $favorites]);
