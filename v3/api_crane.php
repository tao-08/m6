<?php
/**
 * =====================================================================
 *  api_crane.php — クレーンゲーム（crane.php）の API（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON。CSRF は X-CSRF-Token ヘッダー）: {"action": "...", ...}
 *    start  {}                          → {game, lineup: [この回に置く景品の id…], points: {id: 点数}}
 *    finish {game, prizes: [景品の id…]} → {score, best, month_best} とランキング
 *      同じゲームをもう一度送っても、記録と報酬は1回だけ（通信が切れたあとの再送信のため、前と同じ結果を返す）
 *      アビーがもらえたときは abby: {n, key, pt}（lib/casino.php の casino_abby）も返す
 *  ゲームの id・始めた時刻・置いた景品・点数は $_SESSION['crane'] に持つ。点数は始めたときのもので計算する。
 *  景品の選び方と点数の決まりは lib/crane.php。景品ごとの置いた数と取られた数は crane_prize_stat（migrations/194）に足し、
 *  次のゲームの点数に使う。表がまだ無ければ基本の点数で遊べて、記録も保存できる。
 *  エラー: {"error": "..."}（400 / 401 / 405 / 500）。SQL はすべてプリペアドステートメント。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/crane.php';
require_once __DIR__ . '/lib/solo_game.php';
require_once __DIR__ . '/lib/casino.php';

header('Content-Type: application/json; charset=utf-8');

/** 先月と今月の記録 [id => [置いた数, 取られた数]]。表がまだ無ければ空 */
function crane_stats(PDO $pdo): array
{
    try {
        $st = $pdo->prepare('SELECT prize, SUM(placed), SUM(won) FROM crane_prize_stat WHERE month_start IN (?, ?) GROUP BY prize');
        $st->execute([ranking_prev_month_start(), ranking_month_start()]);
        $stats = [];
        foreach ($st->fetchAll(PDO::FETCH_NUM) as [$id, $placed, $won]) {
            $stats[$id] = [(int)$placed, (int)$won];
        }
        return $stats;
    } catch (PDOException $e) {
        if ($e->getCode() !== '42S02') { // 42S02 = 表が無い
            throw $e;
        }
        return [];
    }
}

/** 終わったゲームの、景品ごとの置いた数と取った数を足す。表がまだ無ければ何もしない */
function crane_record(PDO $pdo, array $lineup, array $prizes): void
{
    $placed = array_count_values($lineup);
    ksort($placed); // 行を押さえる順をそろえて、デッドロックを避ける
    $won = array_count_values($prizes);
    $month = ranking_month_start();
    $values = [];
    foreach ($placed as $id => $n) {
        array_push($values, $month, $id, $n, $won[$id] ?? 0);
    }
    try {
        $pdo->prepare('INSERT INTO crane_prize_stat (month_start, prize, placed, won) VALUES '
            . implode(', ', array_fill(0, count($placed), '(?, ?, ?, ?)'))
            . ' ON DUPLICATE KEY UPDATE placed = placed + VALUES(placed), won = won + VALUES(won)')
            ->execute($values);
    } catch (PDOException $e) {
        if ($e->getCode() !== '42S02') {
            throw $e;
        }
    }
}

$user = api_user();
$body = api_body();
if (!is_array($body)) {
    fail(400, '送信内容が正しくありません');
}
$userId = (int)$user['user_id'];

try {
    switch ($body['action'] ?? null) {
        case 'start':
            $lineup = crane_lineup();
            $points = array_intersect_key(crane_points(crane_stats(db())), array_flip($lineup));
            $_SESSION['crane'] = ['id' => bin2hex(random_bytes(16)), 'at' => microtime(true), 'lineup' => $lineup, 'points' => $points, 'result' => null];
            api_ok(['game' => $_SESSION['crane']['id'], 'lineup' => $lineup, 'points' => $points]);

        case 'finish':
            $g = $_SESSION['crane'] ?? null;
            $id = $body['game'] ?? null;
            if (!is_array($g) || !isset($g['lineup'], $g['points']) || !is_string($id) || !hash_equals($g['id'], $id)) {
                fail(400, '最初からやり直してください');
            }
            if ($g['result'] === null) {
                $score = crane_score($body['prizes'] ?? null, $g['lineup'], $g['points']);
                if ($score === null || microtime(true) - $g['at'] < CRANE_TRIES * CRANE_TRY_SEC) {
                    fail(400, '送信内容が正しくありません');
                }
                $pdo = db();
                $pdo->beginTransaction();
                try {
                    [$best, $monthBest] = solo_save_best($pdo, 'crane', $userId, $score);
                    crane_record($pdo, $g['lineup'], $body['prizes']);
                    $abby = casino_reward($pdo, $userId, 'crane', $score);
                    $pdo->commit();
                } catch (PDOException $e) {
                    if ($pdo->inTransaction()) {
                        $pdo->rollBack();
                    }
                    throw $e;
                }
                $_SESSION['crane']['result'] = $g['result'] = ['score' => $score, 'best' => $best, 'month_best' => $monthBest]
                    + casino_abby($abby, $g['id'], $score);
            }
            api_ok($g['result'] + solo_rankings(db(), 'crane', $userId));

        default:
            fail(400, '送信内容が正しくありません');
    }
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : '記録を保存できませんでした');
}
