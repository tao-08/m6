<?php
/**
 * =====================================================================
 *  billiards.php — 一人用ビリヤード（9ボール。tools.php から入る）
 * =====================================================================
 *  相手は CPU（よわい・ふつう・つよい）。勝つとアビーがもらえる。
 *  球の動きと判定は api_billiards.php、画面の動きは assets/billiards.js。ここは枠を出すだけ（POST を受けない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/casino.php';
require_login();

render_header('ビリヤード', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/game_end.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/solo_game.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/reversi.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/billiards.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/cpu_match.css') ?>">
<h1 class="solo-sr">ビリヤード</h1>
<div class="solo-layout bl-layout">
    <div class="solo-app bl-app" id="billiards-app">
        <?php $billiardsTab = 'billiards'; require __DIR__ . '/partials/billiards_tabs.php'; ?>
        <div class="rv-setup" data-setup>
            <div class="tabs tabs--filter" role="radiogroup" aria-label="強さ">
                <?php foreach ([1 => 'よわい', 2 => 'ふつう', 3 => 'つよい'] as $level => $label): ?>
                    <label class="tab"><input type="radio" name="level" value="<?= $level ?>"<?= $level === 2 ? ' checked' : '' ?>><?= h($label) ?></label>
                <?php endforeach; ?>
            </div>
            <button type="button" class="btn btn--primary solo-big" data-act="start" disabled><?= icon('play_arrow') ?> 開始</button>
            <?= casino_rate_html('billiards', 2) ?>
        </div>
        <div class="solo-stats" data-stats hidden>
            <span class="rv-count" data-side="1">あなた</span>
            <span class="rv-count" data-side="2">CPU</span>
            <button type="button" class="icon-btn" data-act="quit" aria-label="やめる" title="やめる"><?= icon('close') ?></button>
        </div>
        <?php require __DIR__ . '/partials/billiards_table.php'; ?>
        <p class="solo-error" data-error role="alert" hidden><span data-error-text></span><button type="button" class="btn btn--sm" data-act="retry"><?= icon('restart_alt') ?> 再送信</button></p>
        <div class="solo-result" data-result role="status" hidden>
            <p class="solo-result__title" data-title></p>
            <button type="button" class="btn btn--primary solo-big" data-act="again"><?= icon('restart_alt') ?> もう一度</button>
        </div>
    </div>
</div>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/cpu_match.js') ?>" defer></script>
<script type="module" src="<?= asset_url('assets/billiards_table.js') ?>"></script>
<script src="<?= asset_url('assets/billiards.js') ?>" defer></script>
<?php render_footer();
