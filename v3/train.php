<?php
/**
 * =====================================================================
 *  train.php — 電車の運転ゲーム（tools.php から入る）
 * =====================================================================
 *  路線を選んで運転し、時刻どおりに停止位置へ止める。今は中央線快速の中野 → 東京（新宿・四ツ谷・御茶ノ水・神田に停車）と、中央線各駅停車の秋葉原 → 新宿（すべての駅に停車）。
 *  走りと点数は assets/train.js、音は assets/train_sound.js、眺めの描画は assets/train_view3d.js（描けない端末は train_view.js）。ここでは枠だけを出す。
 *  記録は残さない（POST を受けない・DB を使わない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_login();

// 車内放送の音声。{ ファイル名: URL }
$voices = [];
foreach (glob(__DIR__ . '/assets/train_sound/*.mp3') as $file) {
    $voices[basename($file, '.mp3')] = html_entity_decode(asset_url('assets/train_sound/' . basename($file)));
}

render_header('電車シミュレーター', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/game_end.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/solo_game.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/train.css') ?>">
<h1 class="solo-sr">電車シミュレーター</h1>
<div class="solo-app train-app" id="train-app">
    <div class="train-stage">
        <canvas data-view data-three="<?= asset_url('assets/toon/vendor/three.module.js') ?>" data-sign="<?= asset_url('assets/train_sign.webp') ?>" role="img" aria-label="運転席からの眺め"></canvas>
        <div class="train-hud train-hud--time">
            <span class="train-station"><small>停車</small><b data-station></b></span>
            <span class="train-station train-station--by" data-by hidden><small>通過</small><b data-by-name></b><i data-by-dist></i></span>
            <b data-clock aria-label="現在の時刻"></b>
            <span data-due aria-label="到着の時刻"></span>
        </div>
        <div class="train-side">
            <div class="train-hud train-hud--score"><b data-points aria-label="走行中の点数">0</b><small>点</small></div>
            <ul class="train-hud train-tasks" data-tasks aria-label="目標"></ul>
        </div>
        <div class="train-gauge" data-gauge hidden>
            <b data-gap></b>
            <svg data-scale aria-hidden="true"></svg>
        </div>
        <div class="train-dash">
            <svg class="train-dial" viewBox="0 0 100 100" data-dial aria-hidden="true"></svg>
            <span class="train-limit" data-limit aria-label="制限速度"></span>
            <div class="train-readout">
                <p class="train-dist"><small>停止位置まで</small><b data-dist></b></p>
                <p class="train-eta"><small data-eta-label>到着まで</small><b data-eta></b></p>
            </div>
        </div>
        <div class="train-hud train-hud--next" data-next hidden></div>
        <b class="solo-sr" data-speed-text aria-label="速度"></b>
        <div class="train-sky" aria-hidden="true"></div>
        <span class="train-life" role="img" aria-label="持ち点"><i data-life></i></span>
        <div class="train-chips">
            <b data-pass hidden></b>
            <b data-horn hidden>笛</b>
        </div>
        <div class="train-door" data-door hidden></div>
        <div class="train-pops" data-pops aria-live="polite"></div>
        <button type="button" class="train-zoom" data-act="big" aria-label="大画面" title="大画面">⛶</button>
        <button type="button" class="train-zoom train-mute" data-act="mute" data-voice="<?= h(json_encode($voices)) ?>" aria-label="消音" title="消音" aria-pressed="false"><?= icon('volume_up') ?></button>
        <div class="train-start" data-start>
            <div class="train-lines" data-lines role="group" aria-label="路線"></div>
            <div class="train-range">
                <select data-from aria-label="出発駅"></select>
                <?= icon('arrow_forward') ?>
                <select data-to aria-label="到着駅"></select>
            </div>
            <div class="train-weather" hidden role="group" aria-label="天気と時間">
                <button type="button" class="is-on" data-weather="day" aria-label="昼">☀️</button>
                <button type="button" data-weather="dusk" aria-label="夕方">🌇</button>
                <button type="button" data-weather="night" aria-label="夜">🌙</button>
                <button type="button" data-weather="rain" aria-label="雨">🌧️</button>
            </div>
            <button type="button" class="btn btn--primary solo-big" data-act="start"><?= icon('play_arrow') ?> 出発</button>
            <div class="train-weather train-grade" role="group" aria-label="グラフィック">
                <span class="train-grade__name">グラフィック</span>
                <button type="button" data-grade="0">高</button>
                <button type="button" data-grade="1">中</button>
            </div>
        </div>
    </div>
    <div class="train-desk" data-desk>
        <div class="train-lever" data-lever role="slider" tabindex="0" aria-label="ハンドル" aria-orientation="vertical"></div>
        <div class="train-acts">
            <button type="button" class="train-btn" data-do="checks" hidden>👉 喚呼</button>
            <button type="button" class="train-btn" data-do="horns">警笛</button>
        </div>
        <div class="train-buttons">
            <button type="button" class="train-btn train-btn--brake" data-step="-1" aria-label="ブレーキを強める"><?= icon('keyboard_arrow_up') ?>ブレーキ</button>
            <button type="button" class="train-btn" data-act="neutral">切</button>
            <button type="button" class="train-btn train-btn--power" data-step="1" aria-label="加速を強める"><?= icon('keyboard_arrow_down') ?>加速</button>
        </div>
    </div>
    <div class="solo-result" data-result role="status" hidden>
        <p class="solo-result__score" data-score></p>
        <dl class="train-detail" data-detail></dl>
        <button type="button" class="btn solo-big" data-act="resume" hidden></button>
        <button type="button" class="btn btn--primary solo-big" data-act="again"><?= icon('restart_alt') ?> もう一度</button>
        <p class="train-credit"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a></p>
    </div>
</div>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/train_view.js') ?>" defer></script>
<script src="<?= asset_url('assets/train_view3d_sign.js') ?>" defer></script>
<script src="<?= asset_url('assets/train_view3d_east.js') ?>" defer></script>
<script src="<?= asset_url('assets/train_view3d_local.js') ?>" defer></script>
<script src="<?= asset_url('assets/train_view3d_yoyogi.js') ?>" defer></script>
<script src="<?= asset_url('assets/train_view3d_tokyo.js') ?>" defer></script>
<script src="<?= asset_url('assets/train_view3d_nakano.js') ?>" defer></script>
<script src="<?= asset_url('assets/train_view3d_city_data.js') ?>" defer></script>
<script src="<?= asset_url('assets/train_view3d_city.js') ?>" defer></script>
<script src="<?= asset_url('assets/train_view3d.js') ?>" defer></script>
<script src="<?= asset_url('assets/train_sound.js') ?>" defer></script>
<script src="<?= asset_url('assets/train.js') ?>" defer></script>
<?php render_footer();
