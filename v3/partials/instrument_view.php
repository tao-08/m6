<?php
/** 楽器のプレビュー（ギャラリーと「楽器を弾く」）と、その JS。使う側が $mine（本人の楽器か）と $editable（メモと公開を変えられるか）を用意する */
?>
<?= sheet_open('igal-view', 'プレビュー', true) ?>
    <div class="igal-view__stage" data-view-stage>
        <button type="button" class="icon-btn igal-view__full" data-view-full aria-pressed="false" aria-label="全画面" title="全画面"><?= icon('fullscreen') ?></button>
        <button type="button" class="icon-btn igal-view__xray" data-view-xray aria-pressed="false" aria-label="中の配線" title="中の配線" hidden><?= icon('cable') ?></button>
        <button type="button" class="icon-btn igal-view__reset" data-view-reset aria-label="最初の向きに戻す" title="最初の向きに戻す" hidden><?= icon('restart_alt') ?></button>
        <div class="igal-view__looks" data-view-looks>
            <button type="button" class="icon-btn is-active" data-look="gloss" aria-pressed="true" aria-label="光沢" title="光沢"><?= icon('flare') ?></button>
            <button type="button" class="icon-btn is-active" data-look="light" aria-pressed="true" aria-label="照明" title="照明"><?= icon('lightbulb') ?></button>
        </div>
    </div>
    <div class="igal-view__play" data-view-board hidden></div>
    <?php if ($editable): ?>
    <?php require __DIR__ . '/instrument_memo.php'; ?>
    <?php else: ?>
    <p class="igal-view__memo muted small" data-view-memo></p>
    <?php endif; ?>
    <div class="form-actions"><button type="button" class="btn btn--sm" data-view-play aria-pressed="false" hidden><?= icon('music_note') ?> 演奏する</button><a class="btn btn--primary btn--sm" href="instrument_sim" data-view-copy<?= $mine ? ' data-mine' : '' ?>><?= icon('edit') ?> 編集</a></div>
<?= sheet_close() ?>
<script type="importmap"><?= instrument_import_map(['instrument_build', 'instrument_real', 'instrument_oil', 'instrument_knob', 'instrument_cut', 'instrument_surface', 'instrument_inner', 'instrument_stickers', 'instrument_stage', 'instrument_xray', 'instrument_play', 'instrument_turn', 'instrument_strings', 'instrument_arm', 'instrument_bend', 'instrument_circuit', 'instrument_amp_view', 'instrument_amp_flat', 'instrument_amp_whole', 'instrument_amp_front', 'amp_panel', 'instrument_amp_twin', 'instrument_amp_ac30', 'instrument_amp_jc', 'instrument_amp_svt', 'instrument_amp_bassman', 'instrument_amp_orange', 'instrument_amp_hartke', 'instrument_amp_2203', 'instrument_amp_dsl', 'instrument_amp_3d', 'instrument_sound', 'instrument_box_data', 'instrument_voice', 'instrument_amp']) ?></script>
<script src="<?= asset_url('assets/face_parts.js') ?>"></script>
<script type="module" src="<?= asset_url('assets/instrument_gallery.js') ?>"></script>
