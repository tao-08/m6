<?php
/**
 * =====================================================================
 *  reversi.php — 一人用リバーシ（tools.php から入る）
 * =====================================================================
 *  自分が黒で先手、相手は CPU（よわい・ふつう・つよい・さいきょう）。勝つと 石の差 × 強さ × 100 が点数。
 *  盤と点数は api_reversi.php、画面の動きは assets/reversi.js。ここでは枠とランキングを出すだけ（POST を受けない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/solo_game.php';
require_once __DIR__ . '/lib/casino.php';
$user = require_login();

$rankingData = solo_rankings(db(), 'reversi', (int)$user['user_id']);

render_header('リバーシ', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/ranking.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/game_end.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/solo_game.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/reversi.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/cpu_match.css') ?>">
<h1 class="solo-sr">リバーシ</h1>
<div class="solo-layout">
    <div class="solo-app" id="reversi-app">
        <?php $reversiTab = 'reversi'; require __DIR__ . '/partials/reversi_tabs.php'; ?>
        <div class="rv-setup" data-setup>
            <div class="tabs tabs--filter" role="radiogroup" aria-label="強さ">
                <?php foreach ([1 => 'よわい', 2 => 'ふつう', 3 => 'つよい', 4 => 'さいきょう'] as $level => $label): ?>
                    <label class="tab"><input type="radio" name="level" value="<?= $level ?>"<?= $level === 2 ? ' checked' : '' ?>><?= h($label) ?></label>
                <?php endforeach; ?>
            </div>
            <div class="rv-actions" data-training-slot>
                <button type="button" class="btn btn--sm" data-training aria-pressed="false"><?= icon('school') ?> トレーニング</button>
                <span class="small muted" data-training-note hidden>記録・アビーなし</span>
            </div>
            <button type="button" class="btn btn--primary solo-big" data-act="start" disabled><?= icon('play_arrow') ?> 開始</button>
            <?= casino_rate_html('reversi', 2) ?>
        </div>
        <div class="solo-stats" data-stats hidden>
            <span class="rv-count" data-side="1"><span class="rv-chip rv-chip--black" aria-hidden="true"></span><span class="solo-sr">黒</span><span data-count>2</span></span>
            <span class="rv-count" data-side="2"><span class="rv-chip rv-chip--white" aria-hidden="true"></span><span class="solo-sr">白</span><span data-count>2</span></span>
            <button type="button" class="icon-btn" data-act="quit" aria-label="やめる" title="やめる"><?= icon('close') ?></button>
        </div>
        <div class="rv-wrap">
            <div class="rv-axis rv-axis--col" aria-hidden="true"><?php foreach (range('A', 'H') as $c): ?><span><?= $c ?></span><?php endforeach; ?></div>
            <div class="rv-axis rv-axis--row" aria-hidden="true"><?php foreach (range(1, 8) as $r): ?><span><?= $r ?></span><?php endforeach; ?></div>
            <!-- マスは assets/reversi.js が作る -->
            <div class="rv-board" data-board></div>
            <p class="rv-pass" data-pass role="status"></p>
        </div>
        <div class="rv-actions" data-play hidden>
            <button type="button" class="btn btn--sm" data-act="undo" disabled><?= icon('undo') ?> 待った</button>
        </div>
        <section class="card rv-review" data-review data-worker="<?= asset_url('assets/reversi_analyze.js') ?>" aria-label="手の分析" hidden>
            <div class="rv-mini" data-review-board aria-hidden="true"></div>
            <div class="rv-review__body">
                <div class="rv-review__head">
                    <span data-review-title></span>
                    <button type="button" class="icon-btn" data-review-prev aria-label="前の手" title="前の手"><?= icon('chevron_left') ?></button>
                    <button type="button" class="icon-btn" data-review-next aria-label="次の手" title="次の手"><?= icon('chevron_right') ?></button>
                </div>
                <p class="rv-review__grade" data-review-grade role="status"></p>
                <p data-review-reason></p>
                <p class="rv-review__key"><span class="is-mine">自分</span><span class="is-best" data-review-best>おすすめ</span><span data-review-depth></span></p>
            </div>
            <p class="rv-review__total" data-review-total></p>
        </section>
        <p class="solo-error" data-error role="alert" hidden><span data-error-text></span><button type="button" class="btn btn--sm" data-act="retry"><?= icon('restart_alt') ?> 再送信</button></p>
        <div class="solo-result" data-result role="status" hidden>
            <p class="solo-result__title" data-title></p>
            <p class="solo-result__score" data-score></p>
            <p class="solo-result__best" data-best></p>
            <p data-rank></p>
            <button type="button" class="btn btn--primary solo-big" data-act="again"><?= icon('restart_alt') ?> もう一度</button>
        </div>
    </div>

    <?php $rankingId = 'reversi-ranking'; require __DIR__ . '/partials/ranking_card.php'; ?>
</div>
<script src="<?= asset_url('assets/ranking.js') ?>" defer></script>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/reversi_board.js') ?>" defer></script>
<script src="<?= asset_url('assets/reversi_review.js') ?>" defer></script>
<script src="<?= asset_url('assets/cpu_match.js') ?>" defer></script>
<script src="<?= asset_url('assets/reversi.js') ?>" defer></script>
<?php render_footer();
