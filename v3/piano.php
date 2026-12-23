<?php
/**
 * =====================================================================
 *  piano.php — ピアノのレッスン（tools.php から入る）
 * =====================================================================
 *  クラシックの右手のメロディーを区切りごとに「練習・ゆっくり・少し速く・目標」の順で弾く。
 *  曲・判定・音・画面の動きは assets/piano.js。ここでは枠だけを出す（一覧のカードと鍵盤は JS が描く）。
 *  進み具合はブラウザ（localStorage）だけに残し、サーバーには送らない。
 *  この画面は表示するだけ（POST を受けない・DB を使わない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_login();

render_header('ピアノ', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/piano.css') ?>">
<div id="piano-app">
    <div class="piano-list" data-view="list">
        <h1 class="display display--sm">ピアノ <span class="tag label-inline">ベータ版</span></h1>
        <div class="piano-songs" data-songs></div>
    </div>

    <div class="piano-play" data-view="play" hidden>
        <div class="piano-row">
            <button type="button" class="icon-btn" data-act="back" aria-label="曲の一覧" title="曲の一覧"><?= icon('arrow_back') ?></button>
            <h2 class="piano-title ellipsis" data-title></h2>
            <div class="tabs">
                <?php foreach (['0' => '1', '1' => '2', '2' => '3', '3' => '4', 'all' => 'すべて'] as $v => $label): ?>
                    <button type="button" class="tab" data-sec="<?= h((string)$v) ?>"><?= h($label) ?></button>
                <?php endforeach; ?>
            </div>
        </div>
        <div class="piano-row">
            <div class="tabs">
                <?php foreach (['練習', 'ゆっくり', '少し速く', '目標'] as $v => $label): ?>
                    <button type="button" class="tab" data-stage="<?= (int)$v ?>"><?= h($label) ?><?= icon('check') ?></button>
                <?php endforeach; ?>
            </div>
            <button type="button" class="btn btn--primary btn--sm piano-go" data-act="go"></button>
        </div>
        <div class="piano-mid">
            <div class="piano-strip" data-strip></div>
            <div class="piano-panel">
                <span class="piano-phase" data-phase aria-live="polite"></span>
                <b class="piano-count" data-count aria-hidden="true"></b>
                <span class="piano-passed" data-passed role="img" aria-label="達成" hidden><?= icon('check') ?></span>
                <span data-result aria-live="polite"></span>
                <button type="button" class="btn btn--sm" data-act="again" hidden>もう一度</button>
                <button type="button" class="btn btn--primary btn--sm" data-act="next" hidden>次へ</button>
            </div>
        </div>
        <div class="piano-keys" data-keys></div>
    </div>
</div>
<script src="<?= asset_url('assets/piano.js') ?>" defer></script>
<?php render_footer();
