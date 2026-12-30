<?php
/**
 * =====================================================================
 *  lib/solo_game.php — 一人用ゲーム（コード鍵盤・リバーシ・マインスイーパー・クレーンゲーム・ミッドナイトパーク）の記録とランキング
 * =====================================================================
 *  表は solo_best（ゲームごと・部員ごと・月ごとの自己ベスト。migrations/180）。並べ方・順位は lib/ranking.php。
 *  点数は各 API がサーバーで計算した値だけを渡すこと（ブラウザから届いた点数は渡さない）。
 *  ミッドナイトパークだけは盤面がブラウザにあるので、届いた点数を lib/pinball.php で確かめて渡す（アビーは配らない）。
 * =====================================================================
 */
declare(strict_types=1);

require_once __DIR__ . '/ranking.php';

const SOLO_GAMES = ['chord', 'reversi', 'mines', 'crane', 'nanpure', 'pinball'];

/**
 * 自己ベストを保存する。[ベストスコアを更新したか, 今月の自己ベストを更新したか] を返す。0 点は記録しない
 *   自分の行をロックして読んでから書く（同時に 2 回届いても、片方ずつ順に処理される）
 *   呼び出し側がトランザクションを張っていれば、その中で保存する（対局の終了と記録を同時に確定するため）
 */
function solo_save_best(PDO $pdo, string $game, int $userId, int $score): array
{
    if ($score <= 0) {
        return [false, false];
    }
    $month = ranking_month_start();
    $own = !$pdo->inTransaction();
    if ($own) {
        $pdo->beginTransaction();
    }
    try {
        $st = $pdo->prepare('SELECT month_start, score FROM solo_best WHERE game = ? AND user_id = ? FOR UPDATE');
        $st->execute([$game, $userId]);
        $scores = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
        $best = $score > max([0, ...array_values($scores)]);
        $monthBest = $score > ($scores[$month] ?? 0);
        if ($monthBest) {
            // SET は左から順に評価されるので、score は最後に書く
            $pdo->prepare('INSERT INTO solo_best (game, user_id, month_start, score, updated_at) VALUES (?, ?, ?, ?, NOW())
                ON DUPLICATE KEY UPDATE
                    updated_at = IF(VALUES(score) > score, VALUES(updated_at), updated_at),
                    score = GREATEST(score, VALUES(score))')
                ->execute([$game, $userId, $month, $score]);
        }
        if ($own) {
            $pdo->commit();
        }
    } catch (PDOException $e) {
        if ($own && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
    return [$best, $monthBest];
}

/** ランキング（ベストスコア・今月・先月の1位）。キーは lib/ranking.php の ranking_payload */
function solo_rankings(PDO $pdo, string $game, int $userId, ?string $bestTable = null): array
{
    if (!in_array($game, SOLO_GAMES, true)) { // 表の指定に直接入れるので、決まった名前だけ通す
        throw new InvalidArgumentException('unknown game');
    }
    $table = "(SELECT user_id, month_start, score, updated_at FROM solo_best WHERE game = '$game')";
    return ranking_payload($pdo, $bestTable ?? $table, $table, '', $userId);
}
