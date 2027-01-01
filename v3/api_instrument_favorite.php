<?php
/**
 * =====================================================================
 *  api_instrument_favorite.php — 楽器シミュレーターのお気に入りを登録する / 外す API（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON）:  {"kind": "gt", "parts": {"gtShape": 0, …, "screws": 0}, "on": true}
 *                             登録に "stickers": [...] を付けると、貼ったステッカーも保存する
 *  ステッカーの保存       :  {"kind": "gt", "parts": {…}, "stickers": [...]}（"on" なし）
 *  レスポンス（JSON）      :  {"favorites": [{"kind": "gt", "parts": {…}}, …]}（本人の分。新しい順）
 *  メモと展示の保存（data-autoform のフォーム）: POST kind, parts（JSON の文字列）, memo, exhibit（0/1）, owner（所有者の member_id。空 = 制作者）, owner_text（サークル外の名前）, show_maker（0/1） → 204
 *                             管理者は by（制作者の user_id）を付けると、公開中のほかの人の楽器も保存できる
 *  上書き                 :  {"kind": "gt", "parts": 元の項目, "to": 今の項目, "stickers": [...]}（"on" なし）→ レスポンスは一覧
 *  エラー                 :  {"error": "..."}（400 / 401 / 404 / 405 / 409 = 上限・同じ楽器が登録済み）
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
        if (isset($_POST['by'])) { // 管理者がほかの人の楽器を編集する。公開中の楽器だけ
            $userId = (int)$_POST['by'];
            $shown = array_filter(is_admin() ? instrument_favorite_list(db(), $userId) ?? [] : [],
                static fn(array $r): bool => $r['kind'] === $kind && $r['parts'] === $parts && ($r['exhibit'] ?? false));
            if (!$shown) {
                autosave_fail('公開中の楽器だけ編集できます');
            }
        }
        if (!instrument_favorite_memo(db(), $userId, $kind, $parts, $memo)) {
            autosave_fail('お気に入りが見つかりません');
        }
        $before = instrument_shown_owner(db(), $userId, $kind, $parts);
        // owner = メンバーの member_id、owner_text = 候補に無い名前（サークル外）。どちらも空なら制作者
        if (isset($_POST['owner']) && instrument_owner_ready(db())
            && !instrument_favorite_owner(db(), $userId, $kind, $parts, $_POST['owner'] === '' ? null : (int)$_POST['owner'],
                is_string($_POST['owner_text'] ?? null) ? $_POST['owner_text'] : null)) {
            autosave_fail('所有者の名前は' . INSTRUMENT_OWNER_NAME_MAX . '文字までで入力してください');
        }
        if (isset($_POST['show_maker']) && instrument_owner_ready(db())) {
            instrument_favorite_show_maker(db(), $userId, $kind, $parts, $_POST['show_maker'] === '1');
        }
        if (isset($_POST['exhibit']) && instrument_exhibit_ready(db())) {
            instrument_favorite_exhibit(db(), $userId, $kind, $parts, $_POST['exhibit'] === '1');
        }
        $after = instrument_shown_owner(db(), $userId, $kind, $parts);
        if ($after !== null && $after !== $before) {
            instrument_owner_notify(db(), $userId, $after, ($_POST['show_maker'] ?? '1') === '1');
        }
    } catch (PDOException $e) {
        autosave_fail(config('debug') ? $e->getMessage() : 'メモを保存できませんでした');
    }
    autosave_done();
}

$body = api_body();
$kind = $body['kind'] ?? null;
if (isset($body['to'])) { // 登録の中身を今の楽器で上書き（メモ・公開は残す）
    $from = instrument_favorite_clean($kind, $body['parts'] ?? null);
    $to = instrument_favorite_clean($kind, $body['to']);
    $stickers = isset($body['stickers']) ? instrument_stickers_clean($body['stickers']) : null;
    if ($from === null || $to === null || (isset($body['stickers']) && $stickers === null)) {
        fail(400, '送信内容が正しくありません');
    }
    try {
        $result = instrument_favorite_overwrite(db(), $userId, $kind, $from, $to, $stickers);
    } catch (PDOException $e) {
        fail(500, config('debug') ? $e->getMessage() : 'お気に入りを保存できませんでした');
    }
    if ($result === 'missing') {
        fail(404, 'お気に入りが見つかりません');
    }
    if ($result === 'exists') {
        fail(409, 'その楽器はすでにお気に入りにあります');
    }
    api_ok(['favorites' => instrument_favorite_list(db(), $userId) ?? []]);
}
$parts = instrument_favorite_clean($kind, $body['parts'] ?? null);
$on = $body['on'] ?? null;
$exhibit = $body['exhibit'] ?? null; // 登録するときの公開（省くと公開）
$stickers = isset($body['stickers']) ? instrument_stickers_clean($body['stickers']) : null;
if ($parts === null || (isset($body['stickers']) && $stickers === null) || (!is_bool($on) && ($on !== null || $stickers === null)) || ($exhibit !== null && !is_bool($exhibit))) {
    fail(400, '送信内容が正しくありません');
}

$pdo = db();
try {
    if ($on === null) {
        if (instrument_stickers_ready($pdo) && !instrument_favorite_stickers($pdo, $userId, $kind, $parts, $stickers)) {
            fail(404, 'お気に入りが見つかりません');
        }
    } elseif (!instrument_favorite_set($pdo, $userId, $kind, $parts, $on, $stickers, $exhibit)) {
        fail(409, 'お気に入りは' . INSTRUMENT_FAVORITE_MAX . '件までです');
    }
    $favorites = instrument_favorite_list($pdo, $userId) ?? [];
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : 'お気に入りを保存できませんでした');
}

api_ok(['favorites' => $favorites]);
