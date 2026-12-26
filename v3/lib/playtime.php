<?php
/**
 * =====================================================================
 *  lib/playtime.php — ゲーム1回にかかった時間の記録（admin_playtime.php で見て、lib/casino.php の CASINO_MINUTES を直す）
 * =====================================================================
 *  操作の間が空いた分は数えない（放置して平均を伸ばせないように）。
 * =====================================================================
 */
declare(strict_types=1);

const PLAY_IDLE_SEC = 20;   // 操作の間が空いても、数えるのはこの秒数まで
const PLAY_MIN_SEC = 5;     // これより短い・長い記録は捨てる
const PLAY_MAX_SEC = 3600;

/** 操作のたびに呼ぶ。$g['active'] に、遊んでいた秒数がたまる（最初の呼び出しは 0 秒） */
function play_tick(array &$g, float $now): void
{
    $g['active'] = ($g['active'] ?? 0) + min(PLAY_IDLE_SEC, max(0, $now - ($g['seen'] ?? $now)));
    $g['seen'] = $now;
}

/** 記録する。失敗してもゲームは止めない（表がまだ無い間も遊べる） */
function play_log(PDO $pdo, string $game, int|string $level, float $seconds): void
{
    if ($seconds < PLAY_MIN_SEC || $seconds > PLAY_MAX_SEC) {
        return;
    }
    try {
        $pdo->prepare('INSERT INTO play_time (game, level, seconds, created_at) VALUES (?, ?, ?, NOW())')
            ->execute([$game, (string)$level, (int)round($seconds)]);
    } catch (PDOException $e) {
        error_log('play_time: ' . $e->getMessage());
    }
}

/** 中央値。空なら null */
function play_median(array $values): ?float
{
    if (!$values) {
        return null;
    }
    sort($values);
    $n = count($values);
    return ($values[intdiv($n - 1, 2)] + $values[intdiv($n, 2)]) / 2;
}
