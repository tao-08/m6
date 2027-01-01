<?php
/** 楽器のプレビュー（ギャラリーと「サウンドシミュレーター」）と、その JS。使う側が $mine（本人の楽器か）と $editable（メモと公開を変えられるか）を用意する。$lazy = JS はまだ読まない */
?>
<?= sheet_open('igal-view', 'プレビュー', true) ?>
    <a class="icon-btn icon-btn--sm igal-view__member" data-view-member aria-label="メンバーページ" title="メンバーページ" hidden><?= icon('person') ?></a>
    <div class="igal-view__stage" data-view-stage>
        <button type="button" class="icon-btn igal-view__full" data-view-full aria-pressed="false" aria-label="全画面" title="全画面"><?= icon('fullscreen') ?></button>
        <button type="button" class="icon-btn igal-view__mode" data-view-mode aria-label="モード: ビュー" title="モード: ビュー" hidden><?= icon('visibility') ?></button>
        <button type="button" class="icon-btn igal-view__xray" data-view-xray aria-pressed="false" aria-label="中の配線" title="中の配線" hidden><?= icon('cable') ?></button>
        <button type="button" class="icon-btn igal-view__reset" data-view-reset aria-label="最初の向きに戻す" title="最初の向きに戻す" hidden><?= icon('restart_alt') ?></button>
        <div class="igal-view__looks" data-view-looks>
            <button type="button" class="icon-btn is-active" data-look="gloss" aria-pressed="true" aria-label="光沢" title="光沢"><?= icon('flare') ?></button>
            <button type="button" class="icon-btn is-active" data-look="light" aria-pressed="true" aria-label="照明" title="照明"><?= icon('lightbulb') ?></button>
        </div>
        <div class="isim-stage__pop" data-view-pop hidden></div>
    </div>
    <p class="igal-view__memo igal__maker muted" data-view-maker></p>
    <?php if ($editable): ?>
    <?php require __DIR__ . '/instrument_memo.php'; ?>
    <?php else: ?>
    <p class="igal-view__memo muted small" data-view-memo></p>
    <?php endif; ?>
    <div class="form-actions"><button type="button" class="btn btn--sm" data-view-play hidden><?= icon('music_note') ?> 演奏する</button><a class="btn btn--primary btn--sm" href="instrument_sim" data-view-copy<?= $mine ? ' data-mine' : '' ?>><?= icon('edit') ?> 楽器をコピーして編集</a></div>
    <form method="post" action="instrument_gallery" class="form-actions" data-view-disown data-confirm="所有者を外しますか？" hidden>
        <?= csrf_field() ?>
        <input type="hidden" name="action" value="disown">
        <input type="hidden" name="kind">
        <input type="hidden" name="parts">
        <button type="submit" class="btn btn--ghost btn--sm">所有者を外す</button>
    </form>
<?= sheet_close() ?>
<?php if (instrument_sound_open()): ?>
<dialog class="room" id="igal-room" tabindex="-1" autofocus data-see="home" aria-label="演奏する">
    <div class="room__stage" data-room-stage>
        <button type="button" class="icon-btn room__btn room__btn--back" data-room-back aria-label="閉じる"><?= icon('close') ?></button>
        <div class="room__tools">
            <button type="button" class="icon-btn room__btn room__edit" data-room-go="edit" aria-label="編集" title="編集"><?= icon('edit') ?></button>
            <a class="icon-btn room__btn room__sim" href="instrument_sim" data-view-copy<?= $mine ? ' data-mine' : '' ?> aria-label="シミュレーターで編集" title="シミュレーターで編集"><?= icon('build') ?></a>
            <button type="button" class="icon-btn room__btn" data-room-xray aria-pressed="false" aria-label="中の配線" title="中の配線" hidden><?= icon('cable') ?></button>
            <button type="button" class="icon-btn room__btn" data-room-jack aria-label="ジャックを替える" title="ジャックを替える" hidden><?= icon('cable') ?></button>
            <button type="button" class="icon-btn room__btn" data-room-view aria-pressed="false" aria-label="ビュー" title="ビュー" hidden><?= icon('visibility') ?></button>
        </div>
    </div>
    <div data-room-body></div>
    <div class="room__bar" data-room-bar>
        <div class="tabs" role="group" aria-label="操作するもの">
            <button type="button" class="tab" data-room-go="inst">楽器</button>
            <button type="button" class="tab room__whole" data-room-go="guitar">ギター</button>
            <button type="button" class="tab room__split" data-room-go="guitar" data-room-part="board">指板</button>
            <button type="button" class="tab room__split" data-room-go="guitar" data-room-part="pick">ピック</button>
            <button type="button" class="tab room__split" data-room-go="guitar" data-room-part="knobs">コントロール</button>
            <button type="button" class="tab" data-room-go="amp">アンプ</button>
            <button type="button" class="tab" data-room-go="pedal">エフェクター</button>
            <button type="button" class="tab" data-room-go="edit">カスタム</button>
        </div>
    </div>
    <?php foreach (['fender', 'marshall', 'dsl', 'orange', 'vox', 'jc', 'svt', 'hartke', 'bassman'] as $kind): ?><i hidden data-photo="<?= $kind ?>" data-src="<?= asset_url("assets/amps/{$kind}.webp") ?>"></i><?php endforeach; ?>
</dialog>
<?php endif; ?>
<?php if (empty($lazy)): ?>
<?= instrument_module_head('instrument_gallery', ['instrument_build', 'instrument_real', 'instrument_oil', 'instrument_knob', 'instrument_cut', 'instrument_surface', 'instrument_inner', 'instrument_stickers', 'instrument_stage', 'instrument_xray', 'instrument_play', 'instrument_room', 'instrument_cable', 'instrument_pick', 'instrument_neck', 'instrument_turn', 'instrument_strings', 'instrument_arm', 'instrument_bend', 'instrument_circuit', 'instrument_tape', 'instrument_pedal_front', 'pedal_model', 'pedal_board', 'pedal_board_data', 'instrument_amp_view', 'instrument_amp_layout', 'instrument_amp_flat', 'instrument_amp_whole', 'instrument_amp_front', 'amp_panel', 'amp_cloth', 'instrument_amp_twin', 'instrument_amp_ac30', 'instrument_amp_jc', 'instrument_amp_svt', 'instrument_amp_bassman', 'instrument_amp_orange', 'instrument_amp_hartke', 'instrument_amp_2203', 'instrument_amp_dsl', 'instrument_amp_3d', 'instrument_sound', 'instrument_box_data', 'instrument_voice', 'instrument_amp']) ?>
<script src="<?= asset_url('assets/face_parts.js') ?>"></script>
<script type="module" src="<?= asset_url('assets/instrument_gallery.js') ?>"></script>
<?php else: // 後から import() するページ（lib/member_collect.php）。importmap は1ページに1つなので、楽器と顔の JS をまとめて入れる ?>
<script type="importmap"><?= instrument_import_map(array_map(static fn(string $path): string => basename($path, '.js'),
    glob(__DIR__ . '/../assets/{instrument,amp,pedal,face}_*.js', GLOB_BRACE) ?: [])) ?></script>
<script src="<?= asset_url('assets/face_parts.js') ?>"></script>
<?php endif; ?>
