<?php
/** ビリヤードの台（3D）と打つ操作（billiards.php と billiards_vs.php）。中身は assets/billiards_table.js */
?>
<div class="bl-table" data-table hidden>
    <div class="bl-wrap">
        <canvas class="bl-canvas" data-canvas tabindex="0" role="img" aria-label="ビリヤード台"></canvas>
        <div class="bl-tools">
            <button type="button" class="icon-btn" data-act="camera" aria-label="視点の切り替え" title="視点の切り替え"><?= icon('cameraswitch') ?></button>
            <button type="button" class="icon-btn" data-act="guide" aria-label="跳ね返りガイド" title="跳ね返りガイド" aria-pressed="false"><?= icon('timeline') ?></button>
            <button type="button" class="icon-btn" data-act="sound" aria-label="効果音" title="効果音" aria-pressed="true"><?= icon('volume_up') ?></button>
            <button type="button" class="icon-btn" data-act="full" aria-label="全画面" title="全画面"><?= icon('fullscreen') ?></button>
        </div>
        <p class="rv-pass" data-note role="status"></p>
    </div>
    <div class="bl-controls" data-controls>
        <input type="range" min="0.03" max="1" step="0.01" value="0.35" data-power aria-label="強さ">
        <button type="button" class="btn btn--primary solo-big" data-act="shoot" disabled>打つ</button>
    </div>
</div>
