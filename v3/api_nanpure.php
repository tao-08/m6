<?php
/**
 * =====================================================================
 *  api_nanpure.php — ナンプレ（nanpure.php）の API（JSON を返す）
 * =====================================================================
 *  ★ 答えはブラウザに渡さない。問題・答え・残りのハートは $_SESSION['nanpure'] に持つ。
 *    時間はサーバーの時計で、問題を作ったときから数える。メモと元に戻すはブラウザだけに持つ。
 *
 *  リクエスト（POST, JSON。CSRF は X-CSRF-Token ヘッダー）: {"action": "...", ...}
 *    start {level: 1〜5}            → view
 *    put   {game, board: [81], cell?} … cell の数字が違えばハートが減る（やり直しは cell を送らない）。
 *                                     board が答えと同じならクリア → view + wrong
 *    hint  {game, board: [81]}      … ハートを 1 個（残り 1 個なら 0.5 個）使って、次の 1 マスの考え方を出す（出ている間は使い直しても減らない） → view
 *    study {game}                   … ハートを使い切った盤を解説モードにする（ヒントは何度でも。点数・アビー・記録は付かない） → view
 *    pause {game} / resume {game}   … 時間を止める・動かす → view
 *    state {}                       → {view: view か null}
 *  view = {game, level, puzzle, lives, seconds, over, result, hint, paused, study}
 *    hint = null か {cell, n, steps: [{name, text, cells}]}。そのマスが正しく埋まると null
 *    result = 終わるまで null。{won, seconds, score, base, best, month_best}。base = ハートのボーナスを足す前の点数
 *    over のときはランキングも足す。勝った返事には、もらったアビー abby: {n, key} も足す
 *  エラー: {"error": "..."}（400 / 401 / 405 / 500）。SQL はすべてプリペアドステートメント。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/nanpure.php';
require_once __DIR__ . '/lib/solo_game.php';
require_once __DIR__ . '/lib/casino.php';
require_once __DIR__ . '/lib/playtime.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user();

/** 遊べる難易度の一覧（条件つきの難易度は、先に指定の難易度をクリアした人だけ） */
function nanpure_unlocked_levels(PDO $pdo, int $userId): array
{
    $cleared = [];
    try {
        $st = $pdo->prepare('SELECT level FROM nanpure_clear WHERE user_id = ?');
        $st->execute([$userId]);
        $cleared = array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
    } catch (PDOException $e) {
        error_log('nanpure_clear: ' . $e->getMessage());
    }
    $out = [];
    foreach (NANPURE_LEVELS as $n => $lv) {
        if (!isset($lv['requires']) || in_array($lv['requires'], $cleared, true)) {
            $out[] = $n;
        }
    }
    return $out;
}

/** クリアした難易度を記録する（表がまだ無い間もゲームは止めない） */
function nanpure_mark_cleared(PDO $pdo, int $userId, int $level): void
{
    try {
        $pdo->prepare('INSERT IGNORE INTO nanpure_clear (user_id, level, cleared_at) VALUES (?, ?, NOW())')
            ->execute([$userId, $level]);
    } catch (PDOException $e) {
        error_log('nanpure_clear: ' . $e->getMessage());
    }
}

/** ランキング（ベストスコアは nanpure_best、月間・先月の1位は solo_best）。表がまだ無い間は solo_best を使う */
function nanpure_rankings(PDO $pdo, int $userId): array
{
    try {
        return solo_rankings($pdo, 'nanpure', $userId, 'nanpure_best');
    } catch (PDOException $e) {
        error_log('nanpure_best: ' . $e->getMessage());
        return solo_rankings($pdo, 'nanpure', $userId);
    }
}

/** ベストスコアを nanpure_best に保存する。更新したら true、表がまだ無いときは null */
function nanpure_save_alltime_best(PDO $pdo, int $userId, int $score): ?bool
{
    if ($score <= 0) {
        return false;
    }
    try {
        $month = ranking_month_start();
        $st = $pdo->prepare('SELECT MAX(score) FROM nanpure_best WHERE user_id = ? FOR UPDATE');
        $st->execute([$userId]);
        $prev = (int)($st->fetchColumn() ?: 0);
        $best = $score > $prev;
        if ($best) {
            $pdo->prepare('INSERT INTO nanpure_best (user_id, month_start, score, updated_at) VALUES (?, ?, ?, NOW())
                ON DUPLICATE KEY UPDATE
                    updated_at = IF(VALUES(score) > score, VALUES(updated_at), updated_at),
                    score = GREATEST(score, VALUES(score))')
                ->execute([$userId, $month, $score]);
        }
        return $best;
    } catch (PDOException $e) {
        error_log('nanpure_best: ' . $e->getMessage());
        return null;
    }
}

/** ブラウザに渡すゲームの状態。答えは入れない */
function nanpure_view(PDO $pdo, int $userId, array $g): array
{
    $view = [
        'game'     => $g['id'],
        'level'    => $g['level'],
        'puzzle'   => $g['puzzle'],
        'lives'    => $g['lives'],
        'seconds'  => $g['over'] ? $g['result']['seconds'] : nanpure_elapsed($g, microtime(true)),
        'paused'   => !$g['over'] && ($g['paused_at'] ?? null) !== null,
        'over'     => $g['over'],
        'result'   => $g['result'],
        'hint'     => $g['hint'] ?? null,
        'study'    => $g['study'] ?? false,
        'unlocked' => nanpure_unlocked_levels($pdo, $userId),
    ];
    return $g['over'] ? $view + nanpure_rankings($pdo, $userId) : $view;
}

$body = api_body();
if (!is_array($body)) {
    fail(400, '送信内容が正しくありません');
}
$userId = (int)$user['user_id'];
$pdo = db();

try {
    switch ($body['action'] ?? null) {
        case 'start':
            $level = $body['level'] ?? null;
            if (!is_int($level) || !isset(NANPURE_LEVELS[$level])) {
                fail(400, '送信内容が正しくありません');
            }
            if (isset(NANPURE_LEVELS[$level]['requires']) && !in_array($level, nanpure_unlocked_levels($pdo, $userId), true)) {
                fail(403, '鬼むずをクリアすると遊べます');
            }
            [$puzzle, $solution] = nanpure_generate(NANPURE_LEVELS[$level]['clues'], $level);
            $g = ['id' => bin2hex(random_bytes(16)), 'level' => $level, 'puzzle' => $puzzle, 'solution' => $solution,
                'lives' => NANPURE_LIVES, 'started_at' => microtime(true), 'over' => false, 'result' => null, 'hint' => null];
            play_tick($g, $g['started_at']);
            $_SESSION['nanpure'] = $g;
            api_ok(nanpure_view($pdo, $userId, $g));

        case 'state':
            $g = $_SESSION['nanpure'] ?? null;
            api_ok(['view' => $g === null ? null : nanpure_view($pdo, $userId, $g)]);

        case 'pause':
        case 'resume':
            $g = $_SESSION['nanpure'] ?? null;
            $id = $body['game'] ?? null;
            if (!is_array($g) || !is_string($id) || !hash_equals($g['id'], $id)) {
                fail(400, '最初からやり直してください');
            }
            if (!$g['over']) {
                if ($body['action'] === 'pause') {
                    play_tick($g, microtime(true));
                    nanpure_pause($g, microtime(true));
                } else {
                    nanpure_resume($g, microtime(true));
                }
                $_SESSION['nanpure'] = $g;
            }
            api_ok(nanpure_view($pdo, $userId, $g));

        case 'study':
            $g = $_SESSION['nanpure'] ?? null;
            $id = $body['game'] ?? null;
            if (!is_array($g) || !is_string($id) || !hash_equals($g['id'], $id) || !nanpure_enter_study($g, microtime(true))) {
                fail(400, '最初からやり直してください');
            }
            $_SESSION['nanpure'] = $g;
            api_ok(nanpure_view($pdo, $userId, $g));

        case 'hint':
        case 'put':
            $g = $_SESSION['nanpure'] ?? null;
            $id = $body['game'] ?? null;
            if (!is_array($g) || !is_string($id) || !hash_equals($g['id'], $id) || $g['over']) {
                fail(400, '最初からやり直してください');
            }
            $board = $body['board'] ?? null;
            $cell = $body['cell'] ?? null;
            if (!is_array($board) || !array_is_list($board) || count($board) !== 81
                || array_filter($board, static fn($n) => !is_int($n) || $n < 0 || $n > 9)
                || ($cell !== null && (!is_int($cell) || $cell < 0 || $cell > 80))) {
                fail(400, '送信内容が正しくありません');
            }
            play_tick($g, microtime(true));
            $study = $g['study'] ?? false;
            if ($body['action'] === 'hint') {
                if (($g['hint'] ?? null) === null) {
                    if (!$study && $g['lives'] < 1) {
                        fail(400, 'ハートが足りません');
                    }
                    $right = array_map(static fn($n, $s) => $n === $s ? $n : 0, $board, $g['solution']);
                    $g['hint'] = nanpure_hint($right, $g['solution']) ?? fail(400, '送信内容が正しくありません');
                    if (!$study) {
                        $g['lives'] -= $g['lives'] > 1 ? 1 : 0.5;
                    }
                    $_SESSION['nanpure'] = $g;
                }
                api_ok(nanpure_view($pdo, $userId, $g));
            }
            $wrong = $cell !== null && $board[$cell] !== 0 && $board[$cell] !== $g['solution'][$cell];
            // ハートが 0 以下になる間違いで終了（ヒントでは 0 にならない）
            $lost = false;
            if ($wrong && !$study) {
                $g['lives']--;
                $lost = $g['lives'] <= 0;
                $g['lives'] = max(0, $g['lives']);
            }
            if (($g['hint'] ?? null) !== null && $board[$g['hint']['cell']] === $g['hint']['n']) {
                $g['hint'] = null;
            }
            $won = $board === $g['solution'];
            $abby = 0;
            $unlockedExpert = false;
            if ($won || $lost) {
                $seconds = nanpure_elapsed($g, microtime(true));
                $score = $won && !$study ? nanpure_score($g['level'], $seconds, $g['lives']) : 0;
                // 保存に失敗したら、状態を進めずエラーにする（セッションはこのあとで書く）
                [$best, $monthBest] = [false, false];
                if ($won && !$study) {
                    $unlockedBefore = nanpure_unlocked_levels($pdo, $userId);
                    $pdo->beginTransaction();
                    [$soloBest, $monthBest] = solo_save_best($pdo, 'nanpure', $userId, $score);
                    $alltimeBest = nanpure_save_alltime_best($pdo, $userId, $score);
                    $best = $alltimeBest ?? $soloBest;
                    $abby = casino_reward($pdo, $userId, 'nanpure', $score);
                    $pdo->commit();
                    play_log($pdo, 'nanpure', $g['level'], $g['active']);
                    $unlockedExpert = (int)$g['level'] === 5 && !in_array(6, $unlockedBefore, true);
                    nanpure_mark_cleared($pdo, $userId, (int)$g['level']);
                }
                $g['over'] = true;
                $g['result'] = ['won' => $won, 'seconds' => $seconds, 'score' => $score, 'base' => $won && !$study ? nanpure_score($g['level'], $seconds) : 0, 'best' => $best, 'month_best' => $monthBest];
            }
            $_SESSION['nanpure'] = $g;
            api_ok(nanpure_view($pdo, $userId, $g) + ['wrong' => $wrong, 'unlocked_expert' => $unlockedExpert] + casino_abby($abby, $g['id'], $g['result']['score'] ?? null));

        default:
            fail(400, '送信内容が正しくありません');
    }
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
