<?php
/**
 * =====================================================================
 *  api_instrument_sticker.php — 楽器シミュレーターのステッカーを追加する / 消す API（JSON を返す）
 * =====================================================================
 *  追加（POST, multipart）:  image = 画像ファイル → {"id": 5, "stickers": [...]}
 *  削除（POST, JSON）     :  {"remove": 5}        → {"stickers": [...]}
 *    stickers = 全員の分 [{"id": 5, "name": "追加した人", "mine": true, "removable": true}, …]
 *  エラー                 :  {"error": "..."}（400 / 401 / 403 / 405 / 409 = 上限）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/instrument_sticker.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user(); // 未ログイン・POST 以外・CSRF 不一致はここで JSON のエラーを返して終わる
$userId = (int)$user['user_id'];
$pdo = db();
$out = [];
try {
    if (isset($_FILES['image'])) {
        if (!is_string($_FILES['image']['tmp_name'] ?? null)) {
            fail(400, '送信内容が正しくありません');
        }
        $out['id'] = instrument_sticker_add($pdo, $userId, $_FILES['image']);
        if ($out['id'] === null) {
            fail(409, '追加できる画像は1人' . INSTRUMENT_STICKER_MAX . '枚までです');
        }
    } else {
        $id = api_body()['remove'] ?? null;
        if (!is_int($id)) {
            fail(400, '送信内容が正しくありません');
        }
        if (!instrument_sticker_remove($pdo, $id, $userId, is_admin())) {
            fail(403, 'この画像は削除できません');
        }
    }
    $out['stickers'] = instrument_sticker_list($pdo, $userId, is_admin()) ?? [];
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : '画像を保存できませんでした');
} catch (RuntimeException $e) { // 画像の検査で断った理由。PDOException も RuntimeException なので後に置く
    fail(400, $e->getMessage());
}
api_ok($out);
