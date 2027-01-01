<?php
/**
 * =====================================================================
 *  pinball.php — ミッドナイトパーク（tools.php から入る 3D のピンボール）
 * =====================================================================
 *  盤面は assets/pinball/layout.js、ルールと物理は game.js、3D は view.js、操作と記録は main.js。ここでは枠とランキングを出す。
 *  点数は api_pinball_score.php へ送る。名前は h() でエスケープする。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/solo_game.php';
$user = require_login();

$rankingData = solo_rankings(db(), 'pinball', (int)$user['user_id']);

// import の先にも ?v=更新時刻 を付ける。付けないと .htaccess の1年キャッシュで、直しても古いファイルが混ざる
$imports = [];
foreach (['pinball/layout', 'pinball/art', 'pinball/game', 'pinball/view', 'pinball/sound', 'toon/vendor/three.core', 'toon/vendor/three.module'] as $f) {
    $imports["./assets/$f.js"] = './' . htmlspecialchars_decode(asset_url("assets/$f.js"), ENT_QUOTES);
}

render_header('ミッドナイトパーク', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/ranking.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/game_end.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/pinball.css') ?>">
<script type="importmap"><?= json_encode(['imports' => $imports], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?></script>
<h1 class="pinball-sr">ミッドナイトパーク</h1>
<div class="pinball-layout">
    <div class="pinball-app" id="pinball-app">
        <div class="pinball-board">
            <b class="pinball-score" data-score aria-label="点数">0</b>
            <span class="pinball-balls" data-ball <?= tip_attr('残りの球') ?>></span>
            <button type="button" class="icon-btn" data-act="rules" aria-label="ルール" title="ルール"><?= icon('help') ?></button>
            <button type="button" class="icon-btn" data-act="mute" aria-label="音を消す" title="音を消す"><?= icon('volume_up') ?></button>
            <button type="button" class="icon-btn" data-act="pause" aria-label="一時停止" title="一時停止 (Esc)" disabled><?= icon('pause') ?></button>
            <p class="pinball-line" aria-live="polite"><b data-line></b><span data-sub></span></p>
            <dl class="pinball-stats">
                <div><dt>得点</dt><dd data-field>×1</dd></div>
                <div><dt>ボーナス</dt><dd data-bonus>×1</dd></div>
                <div><dt>JACKPOT</dt><dd data-jackpot></dd></div>
            </dl>
            <div class="pinball-power" data-power role="meter" aria-label="電力" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"></div>
        </div>
        <div class="pinball-stage" data-stage>
            <canvas role="img" aria-label="ピンボールの盤面"></canvas>
            <div class="pinball-pops" data-pops aria-hidden="true"></div>
            <div class="pinball-overlay" data-overlay>
                <p data-nogl hidden>この端末では3Dを表示できません</p>
                <div data-over hidden>
                    <p class="pinball-over__score" data-final></p>
                    <p data-rank></p>
                    <p data-result></p>
                    <p class="pinball-over__err" data-error hidden></p>
                    <button type="button" class="btn" data-act="retry" hidden><?= icon('restart_alt') ?> 再送信</button>
                </div>
                <button type="button" class="btn btn--primary pinball-big" data-act="start"><?= icon('play_arrow') ?> <span data-start-text>開始</span></button>
            </div>
        </div>
    </div>

    <?php $rankingId = 'pinball-ranking'; require __DIR__ . '/partials/ranking_card.php'; ?>
</div>
<?= sheet_open('pinball-rules', 'ルール') ?>
<div class="pinball-rules">
    <h4>操作</h4>
    <ul>
        <li><?= icon('touch_app') ?><span>画面の左右を押してフリッパー</span></li>
        <li><?= icon('upload') ?><span>長押しして離すと打ち出し</span></li>
        <li class="pinball-rules__keys"><?= icon('keyboard') ?><span><kbd>Z</kbd> <kbd>/</kbd> フリッパー　<kbd>Space</kbd> 打ち出し　<kbd>Esc</kbd> 一時停止</span></li>
    </ul>
    <h4>得点</h4>
    <ul>
        <li><?= icon('view_week') ?><span>SHOW の的を4枚倒すと得点倍率アップ</span></li>
        <li><?= icon('stars') ?><span>上の3レーンをそろえるとボーナス倍率とバンパーの得点アップ</span></li>
        <li><?= icon('bolt') ?><span>お化け屋敷に3回入るとマルチボール。光る道でジャックポット、4本そろえるとスーパージャックポット</span></li>
    </ul>
    <h4>ミッション</h4>
    <ul>
        <li><?= icon('confirmation_number') ?><span>チケット売り場で開始。電力が切れる前に復旧。6件目と12件目の復旧でパレード</span></li>
    </ul>
    <dl data-missions></dl>
</div>
<?= sheet_close() ?>
<script src="<?= asset_url('assets/ranking.js') ?>" defer></script>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/pinball/main.js') ?>" type="module"></script>
<?php render_footer();
