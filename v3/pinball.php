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
    'このゲームについて' => '<p>停電した夜の遊園地を、ミッションをクリアしながら復旧するピンボールです。</p><p>ミッションをクリアしていくと役職が上がります。目指せ伝説の支配人！</p>'
        . '<img class="pinball-rules__map" src="' . h(asset_url('assets/pinball/map.webp')) . '" width="720" height="980" alt="番号を付けた盤面">'
        . '<ol class="pinball-rules__names"><li>' . implode('</li><li>', array_map('h', $parts)) . '</li></ol>',
    '操作' => '<ul>'
        . '<li>画面の左右を押してフリッパー</li>'
        . '<li class="pinball-rules__keys">PCは <kbd>Z</kbd> と <kbd>/</kbd> でフリッパー、<kbd>Space</kbd> で打ち出し、<kbd>Esc</kbd> で一時停止</li>'
        . '<li>持ち球は3球。右上の ● が残りの球として表示されます</li>'
        . '<li>フリッパーを押すと、上の3レーンの点灯位置が変わります</li>'
        . '<li>打ち出し時、点滅中のエントランスレーンに最初に入ると SKILL SHOT。100,000点獲得でき、達成ごとに100,000点ずつ増加します</li>'
        . '</ul>',
    'ギミック' => '<ul>'
        . '<li><b>チケット売り場</b>：ミッション開始。ミッション中に入ると電力が50回復する</li>'
        . '<li><b>POWERターゲット</b>：電力が15（10秒）回復する</li>'
        . '<li><b>左フリップボード</b>：ボーナス倍率 +1</li>'
        . '<li><b>右フリップボード</b>：JACKPOT+25,000</li>'
        . '<li><b>赤コースター</b>：得点を獲得。通るたびに獲得点が10,000点ずつ増え、最大50,000点</li>'
        . '<li><b>青コースター</b>：景品コーナーへ行き、JACKPOT・得点倍率・50,000 or ミッションターゲット1個減・バンパー強化・100,000 or EXTRA BALL から1つ獲得</li>'
        . '<li><b>フリッパーレーンランプ</b>：電力が6回復し、通過から8秒以内はフリップボードとコースターの獲得ボーナスが2倍に</li>'
        . '<li><b>お化け屋敷</b>：1回目と2回目は、+25,000・ジャックポット +50,000・得点倍率アップ・ボーナス倍率アップ・キックバック・ボールセーブのどれかを獲得。3回目はマルチボールがスタート。</li>'
        . '<li><b>ミラーハウス</b>：片方の穴に入るともう片方から出る</li>'
        . '</ul>',
    'マルチボール' => '<ul>'
        . '<li>お化け屋敷に3回入るとボールが2球追加される</li>'
        . '<li>ランプが点灯しているレーン・フリップボードを通過するとジャックポット獲得。</li>'
        . '<li>点灯箇所を全て通過し、球が3個以上残っているときにお化け屋敷に入ると、ジャックポットの4倍のスーパージャックポット獲得！</li>'
        . '<li>ジャックポットは50,000点からスタート。バンパー、射的ターゲット、右フリップボード通過で増え、最大500,000点</li>'
        . '<li>球が1つになると終了</li>'
        . '</ul>',
    'ミス時の救済' => '<ul>'
        . '<li><b>キックバック</b>：左の外レーンに落ちた球を打ち返す。1回で消灯。SHOW ターゲット4枚、お化け屋敷のランダムボーナス、新規ボール打ち出し時に獲得</li>'
        . '<li><b>リトライ</b>：POWER のターゲット3枚で点灯。右の外レーンに落ちても打ち直しができる。</li>'
        . '<li><b>ボールセーブ</b>：ボール打ち出し時12秒以内に落とした球が戻る。マルチボール、スターボーナス、お化け屋敷でも発動</li>'
        . '<li><b>エキストラボール</b>：球が1つ増える。ミッション4件達成ごと、景品コーナーで1ゲーム1回、LUCKY BONUSで獲得</li>'
        . '</ul>',
    '得点' => '<ul>'
        . '<li><b>得点倍率</b>：SHOW のターゲットを4枚倒すと +1。最大×5。30秒ごとに1段下がる</li>'
        . '<li><b>バンパー</b>：当てると500点。上の3レーンをそろえると 1,000、2,000、4,000点に強化</li>'
        . '<li><b>コンボ</b>：フリップボードかコースターレーンを5秒以内に続けて駆け上がると 5,000点×連続数。最大50,000点</li>'
        . '<li><b>花火タイム</b>：レッドランプターゲット4枚を倒すと、20秒間ボーナス以外の得点が3倍になります</li>'
        . '<li><b>LUCKY BONUS</b>：LUCKターゲットを4枚倒しミラーハウスに、+100,000、ジャックポット、得点×5、花火タイム、EXTRA BALL のうち1つが獲得できます。</li>'
        . '<li>赤いコースターを通ると、コースター上の提灯を獲得</li>'
        . '<li><b>スターボーナス</b>：スターマーカーを5つすべて通ると獲得し、 20,000点、40,000点、60,000点と獲得ごとに得点が増加します。さらに電力満タンとボールセーブ10秒獲得。</li>'
        . '<li><b>HURRY UP</b>：射的ターゲットに3回当てると 120,000点からカウントスタート。時間経過で得点が減り、10,000点を切る前にチケット売り場に入るとボーナス獲得。</li>'
        . '</ul>',
    'BONUS STOCK' => '<ul>'
        . '<li>球を落としたときに、たまったBONUS STOCK×ボーナス倍率が獲得できます</li>'
        . '<li>ボーナス点は遊園地内の様々ギミックやターゲットを倒すと獲得できます。ミッション達成は +10,000</li>'
        . '<li>ボーナス倍率は、左のフリップボード通過か上部のエントランスレーンで +1。最大×9</li>'
        . '<li>球を落とすと、ボーナス点と倍率はリセット</li>'
        . '</ul>',
    'ミッション' => '<p>チケット売り場で開始。電力が切れると挑戦中のミッションは失敗。6件目と12件目の復旧でパレード</p><dl data-missions></dl>'
        . '<ul>'
        . '<li>次のミッションは、フリッパー上の三角のバンパーに当てると切り替わる</li>'
        . '<li>電力は約1分で切れて停電し、ミッション失敗。POWERターゲットで15、フリッパーレーンランプで6、チケット売り場で50回復。スターボーナスで全回復</li>'
        . '<li>達成で 100,000点。復旧した数が増えるほど +50,000点</li>'
        . '<li>パレードは45秒。マルチボールになり、ジャックポットが2倍。6件目は 500,000点、12件すべては 2,000,000点</li>'
        . '<li>12件すべて復旧すると次の周。必要な回数が増える</li>'
        . '</ul>',
    '役職' => '<p>復旧した数の合計で上がる。</p>'
        . '<ul>'
        . '<li>0件：見習い</li>'
        . '<li>1件：案内係</li>'
        . '<li>2件：中堅キャスト</li>'
        . '<li>4件：ベテランキャスト</li>'
        . '<li>6件：キャストリーダー</li>'
        . '<li>8件：副支配人</li>'
        . '<li>10件：支配人</li>'
        . '<li>12件：伝説の支配人</li>'
        . '</ul>',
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
