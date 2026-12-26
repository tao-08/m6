<?php
/**
 * =====================================================================
 *  crane.php — クレーンゲーム（tools.php から入る）
 * =====================================================================
 *  動きは assets/crane/（main.js から読み込む。物理演算 sim.js・景品 prizes.js / models.js・描画 view.js・効果音 sound.js）、記録は api_crane.php。
 *  three.js はスプラッシュトゥーンと同じファイルを使う。
 *  ここでは枠とランキングを出す。この画面自体は表示するだけ（POST を受けない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/solo_game.php';
require_once __DIR__ . '/lib/crane.php';
require_once __DIR__ . '/lib/casino.php';
$user = require_login();

$rankingData = solo_rankings(db(), 'crane', (int)$user['user_id']);

// import の先にも ?v=更新時刻 を付ける。付けないと .htaccess の1年キャッシュで、直しても古いファイルが混ざる
$imports = [];
foreach (['crane/prizes', 'crane/models', 'crane/sim', 'crane/view', 'crane/sound', 'crane/vendor/rapier', 'toon/vendor/three.core', 'toon/vendor/three.module'] as $f) {
    $imports["./assets/$f.js"] = './' . htmlspecialchars_decode(asset_url("assets/$f.js"), ENT_QUOTES);
}

render_header('クレーンゲーム', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/ranking.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/game_end.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/solo_game.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/crane/crane.css') ?>">
<script type="importmap"><?= json_encode(['imports' => $imports], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?></script>
<h1 class="solo-sr">クレーンゲーム</h1>
<div class="solo-layout">
    <div class="solo-app" id="crane-app" data-tries="<?= CRANE_TRIES ?>" data-base="<?= h(json_encode(array_map(static fn(array $p): int => $p[0], CRANE_PRIZES))) ?>">
        <?= casino_rate_html('crane') ?>
        <div class="crane-stage" data-stage aria-busy="true">
            <canvas data-view aria-label="クレーンゲームの箱の中" role="img"></canvas>
            <div class="crane-hud">
                <span class="crane-tries" data-tries role="img"></span>
                <b class="crane-score" data-score-now>0</b>
            </div>
            <button type="button" class="icon-btn crane-sound" data-act="sound" aria-label="効果音" title="効果音" aria-pressed="true"><?= icon('volume_up') ?></button>
            <ul class="crane-tray" data-tray aria-label="取った景品"></ul>
            <div class="crane-shutter" data-shutter aria-hidden="true"></div>
            <span class="crane-loading" data-loading role="status" aria-label="読み込み中"></span>
        </div>
        <div class="crane-pad" data-controls>
            <div class="crane-dpad" role="group" aria-label="アームの移動">
                <button type="button" data-dir="up" aria-label="奥"><?= icon('arrow_upward') ?></button>
                <button type="button" data-dir="left" aria-label="左"><?= icon('arrow_back') ?></button>
                <button type="button" data-dir="right" aria-label="右"><?= icon('arrow_forward') ?></button>
                <button type="button" data-dir="down" aria-label="手前"><?= icon('arrow_downward') ?></button>
            </div>
            <div class="crane-tools">
                <button type="button" class="icon-btn icon-btn--lg" data-sheet-open="crane-prizes" aria-label="景品の点数" title="景品の点数"><?= icon('redeem') ?></button>
                <button type="button" class="icon-btn icon-btn--lg" data-act="camera" aria-pressed="false" aria-label="横から見る" title="横から見る"><?= icon('cameraswitch') ?></button>
            </div>
            <button type="button" class="crane-drop" data-act="drop" aria-label="アームを下ろす" disabled><?= icon('vertical_align_bottom') ?></button>
        </div>
        <p class="solo-error" data-error role="alert" hidden></p>
        <button type="button" class="btn solo-big" data-act="retry" hidden><?= icon('restart_alt') ?> 再送信</button>
        <div class="solo-result" data-result role="status" hidden>
            <p class="solo-result__score" data-score></p>
            <p class="solo-result__best" data-best></p>
            <p data-rank></p>
            <button type="button" class="btn btn--primary solo-big" data-act="again"><?= icon('restart_alt') ?> もう一度</button>
        </div>
        <?= sheet_open('crane-prizes', '景品の点数', true) ?>
        <ul class="crane-prizes" data-prizes></ul>
        <?= sheet_close() ?>
        <template data-moved="up"><span class="crane-moved crane-moved--up" role="img" aria-label="値上がり"><?= icon('arrow_upward') ?></span></template>
        <template data-moved="down"><span class="crane-moved crane-moved--down" role="img" aria-label="値下がり"><?= icon('arrow_downward') ?></span></template>
    </div>

    <?php $rankingId = 'crane-ranking'; require __DIR__ . '/partials/ranking_card.php'; ?>
</div>
<script src="<?= asset_url('assets/ranking.js') ?>" defer></script>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/crane/main.js') ?>" type="module"></script>
<?php render_footer();
