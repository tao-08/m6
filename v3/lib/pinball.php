<?php
/**
 * =====================================================================
 *  lib/pinball.php — ミッドナイトパーク（pinball.php・api_pinball_score.php）の記録の確認
 * =====================================================================
 *  点数はブラウザが計算するので、改ざんは完全には防げない。そのため次の 2 つだけ確かめ、アビー（カジノの通貨）は配らない。
 *    ・始めるときにサーバーが合言葉（token）を出し、1 回だけ使える。好きなときに点数だけ送ることはできない
 *    ・始めてからの時間に対して大きすぎる点数は受け付けない
 *  合言葉はセッションに持つ。ランキングは solo_best（lib/solo_game.php）の 'pinball'。
 * =====================================================================
 */
declare(strict_types=1);

const PINBALL_MAX_SCORE = 2000000000;
const PINBALL_BURST = 50000000;   // スーパージャックポットが重なったときの分
const PINBALL_PER_SEC = 1000000;   // 1 秒あたりの上限
const PINBALL_MIN_SEC = 5;        // 3 球を落とすのに最低かかる時間
const PINBALL_TOKENS = 3;         // 同時に開けるタブの数

/** 合言葉を作って $store に入れる。古いものから捨てる */
function pinball_issue(array &$store, int $now): string
{
    $token = bin2hex(random_bytes(16));
    $store[$token] = $now;
    $store = array_slice($store, -PINBALL_TOKENS, null, true);
    return $token;
}

/** 合言葉を戻す（保存に失敗したとき。もう一度送れるように） */
function pinball_restore(array &$store, string $token, int $started): void
{
    $store[$token] = $started;
}

/** 合言葉を使う。遊んでいた秒数を返す。無い・使い済みなら null */
function pinball_take(array &$store, string $token, int $now): ?int
{
    if (!isset($store[$token])) {
        return null;
    }
    $seconds = $now - (int)$store[$token];
    unset($store[$token]);
    return $seconds;
}

/** ありえる点数か。点数は 10 点単位 */
function pinball_score_ok(int $score, int $seconds): bool
{
    return $score > 0 && $score <= PINBALL_MAX_SCORE && $score % 10 === 0
        && $seconds >= PINBALL_MIN_SEC && $score <= PINBALL_BURST + PINBALL_PER_SEC * $seconds;
}
