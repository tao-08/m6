<?php
/**
 * =====================================================================
 *  pinball.php — アビスダイバー（tools.php から入る深海のピンボール）
 * =====================================================================
 *  盤面とルールは assets/pinball_core.js、描画と操作は assets/pinball.js。ここでは枠とランキングを出す。
 *  点数は api_pinball_score.php へ送る。名前は h() でエスケープする。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/solo_game.php';
$user = require_login();

$rankingData = solo_rankings(db(), 'pinball', (int)$user['user_id']);

render_header('アビスダイバー', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/ranking.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/game_end.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/pinball.css') ?>">
<h1 class="pinball-sr">アビスダイバー</h1>
<div class="pinball-layout">
    <div class="pinball-app" id="pinball-app">
        <div class="pinball-hud">
            <b class="pinball-score" data-score aria-label="点数">0</b>
            <span class="pinball-mult" data-mult <?= tip_attr('得点の倍率') ?>>×1</span>
            <span class="pinball-balls" data-balls <?= tip_attr('残りの球') ?>>●●●</span>
            <button type="button" class="icon-btn" data-act="mute" aria-label="音を消す" title="音を消す"><?= icon('volume_up') ?></button>
            <button type="button" class="icon-btn" data-act="pause" aria-label="一時停止" title="一時停止 (Esc)" hidden><?= icon('pause') ?></button>
            <div class="pinball-fuel" data-fuel role="meter" aria-label="燃料" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100">
                <span aria-hidden="true">⛽</span><span class="pinball-fuel__track"><i data-fuel-bar></i></span>
            </div>
            <p class="pinball-mission" data-mission aria-live="polite"></p>
        </div>
        <div class="pinball-stage" data-stage>
            <canvas role="img" aria-label="ピンボールの盤面"></canvas>
            <div class="pinball-overlay" data-overlay>
                <div data-over hidden>
                    <p class="pinball-over__title">GAME OVER</p>
                    <p class="pinball-over__score" data-final></p>
                    <p data-result></p>
                    <p class="pinball-over__err" data-error hidden></p>
                    <button type="button" class="btn" data-act="retry" hidden><?= icon('restart_alt') ?> 再送信</button>
                </div>
                <button type="button" class="btn btn--primary pinball-big" data-act="start"><span class="icon" aria-hidden="true">play_arrow</span> <span>開始</span></button>
            </div>
        </div>
    </div>

    <?php $rankingId = 'pinball-ranking'; require __DIR__ . '/partials/ranking_card.php'; ?>
</div>
<script src="<?= asset_url('assets/ranking.js') ?>" defer></script>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/pinball_core.js') ?>" defer></script>
<script src="<?= asset_url('assets/pinball.js') ?>" defer></script>
<?php render_footer();
