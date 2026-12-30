<?php
/**
 * =====================================================================
 *  api_pinball_score.php — ミッドナイトパークの開始と、点数の記録（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON）:  {"action": "start"} → {"token": "…"}
 *                             {"action": "finish", "token": "…", "score": 12000}
 *                             → {"best", "month_best", "ranking", "mine", "month_ranking", "month_mine", "last_month_top"}
 *  エラー:  {"error": "..."}（400 / 401 / 405 / 500）
 *  点数の確認のしかたは lib/pinball.php。アビーは配らない。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/pinball.php';
require_once __DIR__ . '/lib/solo_game.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user();
$userId = (int)$user['user_id'];
$body = api_body();
$action = is_array($body) ? ($body['action'] ?? null) : null;
$_SESSION['pinball'] ??= [];

if ($action === 'start') {
    api_ok(['token' => pinball_issue($_SESSION['pinball'], time())]);
}

$token = is_array($body) ? ($body['token'] ?? null) : null;
$score = is_array($body) ? ($body['score'] ?? null) : null;
if ($action !== 'finish' || !is_string($token) || !is_int($score)) {
    fail(400, '送信内容が正しくありません');
}
$now = time();
$seconds = pinball_take($_SESSION['pinball'], $token, $now);
if ($seconds === null || !pinball_score_ok($score, $seconds)) {
    fail(400, 'この記録は保存できません');
}
try {
    $pdo = db();
    [$best, $monthBest] = solo_save_best($pdo, 'pinball', $userId, $score);
    $rankings = solo_rankings($pdo, 'pinball', $userId);
} catch (PDOException $e) {
    pinball_restore($_SESSION['pinball'], $token, $now - $seconds);
    fail(500, config('debug') ? $e->getMessage() : '記録を保存できませんでした');
}
api_ok(['best' => $best, 'month_best' => $monthBest] + $rankings);
