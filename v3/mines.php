<?php
/**
 * =====================================================================
 *  mines.php — マインスイーパー（tools.php から入る）
 * =====================================================================
 *  盤と判定は api_mines.php（地雷の位置は終わるまでブラウザに渡らない）、画面の動きは assets/mines.js。
 *  ここでは枠とランキングを出す。この画面自体は表示するだけ（POST を受けない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/solo_game.php';
require_once __DIR__ . '/lib/casino.php';
$user = require_login();

$rankingData = solo_rankings(db(), 'mines', (int)$user['user_id']);

render_header('マフスイーパー', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/ranking.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/game_end.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/solo_game.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/mines.css') ?>">
<h1 class="solo-sr">マフスイーパー</h1>
<div class="solo-layout">
    <div class="solo-app" id="mines-app">
        <div class="tabs tabs--filter mines-levels" role="radiogroup" aria-label="難しさ">
            <label class="tab"><input type="radio" name="level" value="1" checked>初級</label>
            <label class="tab"><input type="radio" name="level" value="2">中級</label>
            <label class="tab"><input type="radio" name="level" value="3">上級</label>
        </div>
        <?= casino_rate_html('mines', 1) ?>
        <div class="solo-stats">
            <span aria-label="残りのビッグマフ"><?= icon('flag') ?><b data-left>0</b></span>
            <button type="button" class="icon-btn icon-btn--lg mines-flagmode" data-act="flagmode" aria-pressed="false" aria-label="旗を立てる" title="旗を立てる"><?= icon('flag') ?></button>
            <span aria-label="経過秒"><?= icon('timer') ?><b data-time>0</b></span>
            <button type="button" class="icon-btn icon-btn--lg" data-act="restart" aria-label="最初から" title="最初から"><?= icon('restart_alt') ?></button>
            <button type="button" class="icon-btn icon-btn--lg" data-learn-open aria-label="使い方" title="使い方"><?= icon('help') ?></button>
        </div>
        <div class="mines-scroll"><div class="mines-board" data-board></div></div>
        <p class="solo-error" data-error hidden></p>
        <button type="button" class="btn solo-big" data-act="retry" hidden><?= icon('restart_alt') ?> 再送信</button>
        <div class="solo-result" data-result role="status" hidden>
            <p class="solo-result__title" data-title></p>
            <p class="solo-result__score" data-score></p>
            <p data-seconds></p>
            <p class="solo-result__best" data-best></p>
            <p data-rank></p>
            <button type="button" class="btn btn--primary solo-big" data-act="again"><?= icon('restart_alt') ?> もう一度</button>
        </div>
        <!-- チュートリアル（assets/mines_tutorial.js）。出ている間は上をすべて隠す -->
        <section class="mines-learn" data-learn aria-label="使い方" hidden>
            <div class="mines-learn__head">
                <b data-learn-step></b>
                <button type="button" class="icon-btn icon-btn--lg" data-learn-close aria-label="閉じる" title="閉じる"><?= icon('close') ?></button>
            </div>
            <div class="mines-learn__text" role="status">
                <img src="<?= asset_url('assets/big_muff.svg') ?>" alt="ビッグマフ" width="48" height="60">
                <div>
                    <p data-learn-text></p>
                    <p data-learn-how>枠のついたマスを<span class="mines-learn__touch">長押し</span><span class="mines-learn__mouse">右クリック</span>するか、旗のボタンを押してからマスを押すと、旗が立ちます。</p>
                </div>
            </div>
            <div class="mines-board" data-learn-board></div>
            <button type="button" class="icon-btn icon-btn--lg mines-flagmode" data-learn-flag aria-pressed="false" aria-label="旗を立てる" title="旗を立てる"><?= icon('flag') ?></button>
            <button type="button" class="btn btn--primary solo-big" data-learn-done hidden>はじめる</button>
        </section>
    </div>

    <?php $rankingId = 'mines-ranking'; require __DIR__ . '/partials/ranking_card.php'; ?>
</div>
<script src="<?= asset_url('assets/ranking.js') ?>" defer></script>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/mines.js') ?>" defer></script>
<script src="<?= asset_url('assets/mines_tutorial.js') ?>" defer></script>
<?php render_footer();
