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
            <button type="button" class="icon-btn" data-act="rules" data-tutorial-open="pinball-rules" aria-label="ルール" title="ルール"><?= icon('help') ?></button>
            <button type="button" class="icon-btn" data-act="mute" aria-label="音を消す" title="音を消す"><?= icon('volume_up') ?></button>
            <button type="button" class="icon-btn" data-act="pause" aria-label="一時停止" title="一時停止 (Esc)" disabled><?= icon('pause') ?></button>
            <p class="pinball-line" aria-live="polite"><b data-line></b><span data-sub></span></p>
            <?php // 2段に固定する。折り返しで段が増えると、遊んでいる途中に盤面がずれる ?>
            <dl class="pinball-stats">
                <div><dt>得点</dt><dd data-field>×1</dd></div>
                <div><dt>ボーナス</dt><dd data-bonus>×1</dd></div>
                <div class="pinball-save" data-save-box hidden><dt>ボールセーブ：</dt><dd data-save></dd></div>
            </dl>
            <dl class="pinball-stats">
                <div><dt>BONUS STOCK</dt><dd data-stock>0</dd></div>
                <div><dt>JACKPOT</dt><dd data-jackpot></dd></div>
            </dl>
            <div class="pinball-power" data-power role="meter" aria-label="電力" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"></div>
        </div>
        <div class="pinball-stage" data-stage>
            <canvas role="img" aria-label="ピンボールの盤面"></canvas>
            <div class="pinball-lights" data-restored role="img" aria-label="復旧 0/12"></div>
            <div class="pinball-lights" aria-hidden="true"></div>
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
<?php
// 盤面の名前。並び順 = map.webp の番号
$parts = ['エントランスレーン', 'バンパー', 'ミラーハウス', '赤コースター', '青コースター', '景品コーナー', '射的', 'チケット売り場', 'お化け屋敷',
    '左フリップボード', '右フリップボード', 'SHOWターゲット', 'POWERターゲット', 'LUCKターゲット', 'レッドランプターゲット', 'スターマーカー',
    'フリッパーレーンランプ', 'キックバック', 'リトライ'];
// ルール（1要素 = 1ページ）。見た目と動きはチュートリアルと同じ部品（assets/app_tutorial.js）
$rules = [
    'このゲームについて' => '<p>停電した夜の遊園地を、ボールで復旧するピンボール。</p><p>3球でどこまで得点を伸ばせるか。</p>'
        . '<img class="pinball-rules__map" src="' . h(asset_url('assets/pinball/map.webp')) . '" width="720" height="980" alt="番号を付けた盤面">'
        . '<ol class="pinball-rules__names"><li>' . implode('</li><li>', array_map('h', $parts)) . '</li></ol>',
    '操作' => '<ul><li>画面の左右を押してフリッパー</li><li>長押しして離すと打ち出し</li>'
        . '<li class="pinball-rules__keys">PCは <kbd>Z</kbd> と <kbd>/</kbd> でフリッパー、<kbd>Space</kbd> で打ち出し、<kbd>Esc</kbd> で一時停止</li></ul>',
    '得点' => '<ul><li>SHOW のターゲットを4枚倒すと得点倍率アップ</li><li>上の3レーンをそろえるとボーナス倍率とバンパーの得点アップ</li>'
        . '<li>お化け屋敷に3回入るとマルチボール。光る道でジャックポット、球が3個以上の間に4本そろえるとスーパージャックポット</li></ul>',
    'ミッション' => '<p>チケット売り場で開始。電力が切れる前に復旧。6件目と12件目の復旧でパレード</p><dl data-missions></dl>',
];
?>
<dialog class="modal tutorial pinball-rules" id="pinball-rules" data-tutorial-dialog data-tutorial-done="閉じる" aria-labelledby="pinball-rules-title-0">
    <?php $i = 0; foreach ($rules as $title => $body): ?>
    <section class="tutorial__slide" data-tutorial-slide <?= $i === 0 ? '' : 'hidden' ?>>
        <div class="tutorial__text">
            <p class="tutorial__step"><?= $i + 1 ?> / <?= count($rules) ?></p>
            <h2 class="modal__title" id="pinball-rules-title-<?= $i++ ?>"><?= h($title) ?></h2>
            <?= $body // 上の固定の文だけ ?>
        </div>
    </section>
    <?php endforeach; ?>
    <div class="tutorial__nav">
        <button type="button" class="btn btn--ghost" data-tutorial-skip>閉じる</button>
        <div class="tutorial__dots" role="tablist" aria-label="ページ">
            <?php for ($i = 0; $i < count($rules); $i++): ?>
            <button type="button" class="tutorial__dot" data-tutorial-dot="<?= $i ?>" aria-label="<?= $i + 1 ?>ページ目"<?= $i === 0 ? ' aria-current="true"' : '' ?>></button>
            <?php endfor; ?>
        </div>
        <div class="tutorial__btns">
            <button type="button" class="btn" data-tutorial-prev hidden><?= icon('chevron_left') ?>戻る</button>
            <button type="button" class="btn btn--primary" data-tutorial-next>次へ<?= icon('chevron_right') ?></button>
        </div>
    </div>
</dialog>
<script src="<?= asset_url('assets/ranking.js') ?>" defer></script>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/pinball/main.js') ?>" type="module"></script>
<?php render_footer();
