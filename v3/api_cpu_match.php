<?php
/**
 * api_cpu_match.php — CPU 戦の結果と強さの感想を受け付ける（assets/cpu_match.js が呼ぶ）
 *   POST(JSON): {"game", "level", "result": "win"|"lose"|"draw", "detail"} → {"id"}  … 試合が終わった
 *               {"id", "rating": 1〜5}                                               … その試合の感想（自分の試合だけ）
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/cpu_match.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user(); // 未ログイン・POST 以外・CSRF 不一致はここで終わる
$userId = (int)$user['user_id'];
$body = api_body();

if (isset($body['rating'])) {
    if (!is_int($body['id'] ?? null) || !is_int($body['rating']) || !isset(CPU_RATINGS[$body['rating']])) {
        fail(400, '送信内容が正しくありません');
    }
    db()->prepare('UPDATE cpu_match SET rating = ? WHERE match_id = ? AND user_id = ?')->execute([$body['rating'], $body['id'], $userId]);
    api_ok([]);
}

[$game, $level, $result, $detail] = [$body['game'] ?? null, $body['level'] ?? null, $body['result'] ?? null, $body['detail'] ?? null];
if (!cpu_match_valid($game, $level, $result, $detail)) {
    fail(400, '送信内容が正しくありません');
}
db()->prepare('INSERT INTO cpu_match (user_id, game, level, result, detail, created_at) VALUES (?, ?, ?, ?, ?, NOW())')
    ->execute([$userId, $game, $level, $result, $detail]);
api_ok(['id' => (int)db()->lastInsertId()]);
