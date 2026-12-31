<?php
/**
 * =====================================================================
 *  api_game_name.php — ゲームのランキングに出すニックネームを変える API（JSON を返す）
 * =====================================================================
 *  ランキングの自分の名前を押して入力すると、assets/ranking.js が呼ぶ。ブロックパズル・イントロクイズ共通（user_account.game_name）
 *  リクエスト（POST, JSON）: {"name": "ニックネーム"}  … 空・本名と同じなら本名に戻す（NULL）
 *  レスポンス（JSON）     : {"name": "表示する名前"}
 *  エラー                : {"error": "..."}（400 / 401 / 405 / 409）
 *  ほかの人の本名・ニックネームと同じ名前は使えない（なりすまし防止）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/ranking.php'; // game_name_save()

header('Content-Type: application/json; charset=utf-8');

$user = api_user(); // 未ログイン・POST 以外・CSRF 不一致はここで終わる
$body = api_body();
if (!is_array($body) || !is_string($body['name'] ?? null)) {
    fail(400, '送信内容が正しくありません');
}
$name = game_name_save(db(), (int)$user['user_id'], (string)$user['name'], $body['name']);
if ($name === null) {
    fail(409, 'その名前はほかの人が使っています');
}
api_ok(['name' => $name]);
