<?php
/**
 * =====================================================================
 *  lib/toon.php — スプラッシュトゥーン（music_toon.php）のポイントとランキング
 * =====================================================================
 *  CPU 戦に勝つと、強さに応じたポイントを toon_month（部員ごと・月ごとの合計。migrations/187）に足す。負けと引き分けは 0。
 *  試合の計算はブラウザでするので、サーバーは「開始を記録した試合か」「1試合分の時間がたったか」「まだ受け取っていないか」を確かめる。
 *  shortcut: 開始して時間を待ってから嘘の勝ちを送る人は防げない。問題になったら、操作の記録を送らせてサーバーで試合を再現する
 * =====================================================================
 */
declare(strict_types=1);

require_once __DIR__ . '/ranking.php';

const TOON_POINTS = ['easy' => 1, 'normal' => 3, 'hard' => 7, 'max' => 15]; // 強さ（assets/toon/bot.js の LEVELS）=> ポイント
const TOON_SECONDS = 120; // 1試合の長さ（assets/toon/sim.js の MATCH_TIME）。開始前の3秒は、通信の遅れの分として数えない

/** 勝ちとして受け付けるポイント。受け付けないときは null。$game = $_SESSION['toon']（開始していなければ null） */
function toon_claim(?array $game, string $id, float $now): ?int
{
    if ($game === null || !hash_equals($game['id'], $id) || $now - $game['at'] < TOON_SECONDS) {
        return null;
    }
    return TOON_POINTS[$game['level']];
}

/** 今月の合計に足す */
function toon_add(PDO $pdo, int $userId, int $points): void
{
    $pdo->prepare('INSERT INTO toon_month (user_id, month_start, score, updated_at) VALUES (?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE score = score + VALUES(score), updated_at = VALUES(updated_at)')
        ->execute([$userId, ranking_month_start(), $points]);
}

/** 月間と年間のランキング。キーは lib/ranking.php の ranking_payload で、ranking / mine が年間（1〜12月の合計） */
function toon_rankings(PDO $pdo, int $userId): array
{
    $year = date('Y-01-01');
    $yearTable = "(SELECT user_id, SUM(score) AS score, MAX(updated_at) AS updated_at FROM toon_month WHERE month_start >= '$year' GROUP BY user_id)";
    return ranking_payload($pdo, $yearTable, 'toon_month', '', $userId);
}
