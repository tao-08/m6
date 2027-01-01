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

header('Content-Type: application/json; charset=utf-8');

$user = api_user(); // 未ログイン・POST 以外・CSRF 不一致はここで終わる
$body = api_body();
if (!is_array($body) || !is_string($body['name'] ?? null)) {
    fail(400, '送信内容が正しくありません');
}
$userId = (int)$user['user_id'];
$real = (string)$user['name'];
$name = mb_substr(trim((string)preg_replace('/\s+/u', ' ', $body['name'])), 0, 30);
$gameName = $name === '' || $name === $real ? null : $name;

$pdo = db();
if ($gameName !== null) {
    $st = $pdo->prepare('SELECT 1 FROM user_account WHERE user_id <> ? AND (name = ? OR game_name = ?) LIMIT 1');
    $st->execute([$userId, $gameName, $gameName]);
    if ($st->fetchColumn()) {
        fail(409, 'その名前はほかの人が使っています');
    }
}
$pdo->prepare('UPDATE user_account SET game_name = ? WHERE user_id = ?')->execute([$gameName, $userId]);
api_ok(['name' => $gameName ?? $real]);
