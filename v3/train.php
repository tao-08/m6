<?php
/**
 * =====================================================================
 *  train.php — 電車の運転ゲーム（tools.php から入る）
 * =====================================================================
 *  中央線快速の新宿 → 四ツ谷を運転して、時刻どおりに停止位置へ止める。
 *  走りと点数は assets/train.js、眺めの描画は assets/train_view.js。ここでは枠だけを出す。
 *  記録は残さない（POST を受けない・DB を使わない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_login();

render_header('電車の運転', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/game_end.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/solo_game.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/train.css') ?>">
<h1 class="solo-sr">電車の運転</h1>
<div class="solo-app train-app" id="train-app">
    <div class="train-stage">
        <canvas data-view role="img" aria-label="運転席からの眺め"></canvas>
        <div class="train-hud train-hud--time">
            <b data-clock aria-label="現在の時刻"></b>
            <span><?= icon('flag') ?><span data-due aria-label="到着の時刻"></span></span>
        </div>
        <div class="train-hud train-hud--dist"><b data-dist aria-label="停止位置まで"></b></div>
        <div class="train-gauge" data-gauge hidden>
            <b data-gap></b>
            <span class="train-gauge__bar" aria-hidden="true"><i class="train-gauge__goal">▼</i><i class="train-gauge__me" data-me></i></span>
        </div>
        <div class="train-hud train-hud--speed">
            <span class="train-limit" data-limit aria-label="制限速度"></span>
            <b data-speed aria-label="速度"></b><small>km/h</small>
        </div>
        <div class="train-hud train-hud--next" data-next hidden></div>
        <div class="train-start" data-start>
            <p data-route></p>
            <button type="button" class="btn btn--primary solo-big" data-act="start"><?= icon('play_arrow') ?> 出発</button>
        </div>
    </div>
    <div class="train-desk" data-desk>
        <div class="train-lever" data-lever role="slider" tabindex="0" aria-label="ハンドル" aria-orientation="vertical"></div>
        <div class="train-buttons">
            <button type="button" class="train-btn train-btn--brake" data-step="-1" aria-label="ブレーキを強める"><?= icon('keyboard_arrow_up') ?>ブレーキ</button>
            <button type="button" class="train-btn" data-act="neutral">切</button>
            <button type="button" class="train-btn train-btn--power" data-step="1" aria-label="加速を強める"><?= icon('keyboard_arrow_down') ?>加速</button>
        </div>
    </div>
    <div class="solo-result" data-result role="status" hidden>
        <p class="solo-result__score" data-score></p>
        <dl class="train-detail" data-detail></dl>
        <button type="button" class="btn btn--primary solo-big" data-act="again"><?= icon('restart_alt') ?> もう一度</button>
    </div>
</div>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/train_view.js') ?>" defer></script>
<script src="<?= asset_url('assets/train.js') ?>" defer></script>
<?php render_footer();
