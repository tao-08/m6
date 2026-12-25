<?php
/**
 * =====================================================================
 *  api_casino.php — アビーカジノ（casino.php）の API（JSON を返す）
 * =====================================================================
 *  勝敗も残高もサーバーで決める（lib/casino.php）。返事には必ず account を入れる。
 *
 *  リクエスト（POST, JSON。CSRF は X-CSRF-Token ヘッダー）: {"action": "...", ...}
 *    state {}                          → rounds: {blackjack: BJ|null, hilo: HL|null, muff: MF|null}
 *    bonus / borrow {}・repay {amount}・buy / sell {item}・wear {item|null}
 *    slot {bet}                        → reels: [id, id, id], payout
 *    roulette {bets: [{kind, value, amount}]} → number, payout, wins: [当たった bets の添字]
 *    blackjack {bet}・blackjack_act {move: hit|stand|double, n} → round: BJ
 *    hilo {bet}・hilo_act {move: high|low|cash, n}             → round: HL
 *    muff {bet, muffs: 3|5|10}・muff_act {move: open, cell: 0〜24, n} / {move: cash, n} → round: MF
 *    chinchiro {bet}                   → dealer, player: {rolls, hand, point}, outcome: win|lose, payout
 *    rankings {}                       → rankings: {total, worst, month, best, last_month_top}
 *  勝負が終わった返事には play（参加報酬の額）も入る
 *  account = {cash, debt, total, assets, items, wear, bonus, borrow}
 *  n = その勝負の手数。違う n と、進行中の勝負があるときの新規は 409
 *  エラー: {"error": "..."}（400 / 401 / 405 / 409 / 500）。SQL はすべてプリペアドステートメント。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/casino.php';

header('Content-Type: application/json; charset=utf-8');

$userId = (int)api_user()['user_id'];
session_write_close(); // 連打してもほかの画面を待たせない（二重払いは口座の行のロックで防ぐ）

$body = api_body();
if (!is_array($body)) {
    fail(400, '送信内容が正しくありません');
}

try {
    $pdo = db();
    $out = casino_act($pdo, $userId, $body);
    api_ok($out + ['account' => casino_account_view($pdo, $userId)]);
} catch (CasinoError $e) {
    fail($e->getCode(), $e->getMessage());
} catch (Throwable $e) {
    fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
