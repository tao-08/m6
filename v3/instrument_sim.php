<?php
/**
 * =====================================================================
 *  instrument_sim.php — 楽器シミュレーター（tools.php から入る）。楽器工房（instrument_workshop.php）もこの画面を使う
 * =====================================================================
 *  アビーコレクションの楽器定義（assets/face_parts.js・face_instrument_meta.js）と
 *  3D描画（assets/face_items.js）をそのまま参照する単体のツール。
 *  コレクション側の楽器を変更すると、このページにもそのまま反映される。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
$workshop ??= false; // true = 楽器工房
require_login();
require_once __DIR__ . '/lib/instrument_favorite.php';
require_once __DIR__ . '/lib/instrument_modules.php';
require_once __DIR__ . '/lib/instrument_sticker.php';
require_once __DIR__ . '/lib/instrument_shot.php';
// null = 表がまだ無いので、お気に入りを出さない
$favorites = instrument_favorite_list(db(), (int)current_user()['user_id']);
// false = 展示の列がまだ無い（migrations/202 の前）ので「展示する」を出さない
$canExhibit = instrument_exhibit_ready(db());

$stickers = instrument_sticker_list(db(), (int)current_user()['user_id'], is_admin()); // null = 表がまだ無いので、画像を追加させない

$title = $workshop ? '楽器工房' : '楽器シミュレーター';
render_header($title, 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/instrument_sim.css') ?>">
<?= instrument_module_head('instrument_sim', ['instrument_build', 'instrument_real', 'instrument_oil', 'instrument_knob', 'instrument_cut', 'instrument_surface', 'instrument_inner', 'instrument_stickers', 'instrument_play', 'instrument_pick', 'instrument_turn', 'instrument_strings', 'instrument_arm', 'instrument_bend', 'instrument_circuit', 'instrument_tape', 'instrument_amp_view', 'instrument_amp_layout', 'instrument_amp_flat', 'instrument_amp_whole', 'instrument_amp_front', 'amp_panel', 'amp_cloth', 'instrument_amp_twin', 'instrument_amp_ac30', 'instrument_amp_jc', 'instrument_amp_svt', 'instrument_amp_bassman', 'instrument_amp_orange', 'instrument_amp_hartke', 'instrument_amp_2203', 'instrument_amp_dsl', 'instrument_amp_3d', 'instrument_sound', 'instrument_box_data', 'instrument_voice', 'instrument_amp', 'instrument_stage', 'instrument_xray', 'instrument_making', 'instrument_steps', 'instrument_effects',
    ...array_map(static fn (string $path): string => basename($path, '.js'), glob(__DIR__ . '/assets/instrument_fx_*.js'))]) ?>

<?php if (!$workshop): ?>
<nav class="crumbs"><a href="tools?tab=game&amp;sub=instrument">ツール</a> / <?= h($title) ?></nav>
<?php endif; ?>
<h1 class="display display--sm<?= $workshop ? ' isim-title' : '' ?>"><?= h($title) ?></h1>
<?php if (!$workshop): ?>
<div class="toolbar">
    <a class="btn btn--sm" href="instrument_gallery"><?= icon('account_balance') ?> ギャラリー</a>
    <a class="btn btn--sm" href="instrument_workshop"><?= icon('handyman') ?> 楽器工房</a>
    <?php require __DIR__ . '/partials/instrument_request.php'; ?>
</div>
<?php endif; ?>

<div class="isim" id="isim" data-thumbs="<?= instrument_shot_version() ?>"<?= instrument_sound_attrs() ?><?= $workshop ? ' data-workshop' : '' ?><?php if ($favorites !== null): ?> data-favorites="<?= h(json_encode($favorites)) ?>"<?php endif; ?><?php if ($stickers !== null): ?> data-stickers="<?= h(json_encode($stickers)) ?>" data-sticker-max="<?= INSTRUMENT_STICKER_MAX ?>"<?php endif; ?>>
    <div class="isim-slot" data-slot><?php /* スマホで小窓にしている間、元の場所の高さを保つ */ ?>
    <div class="isim-stage" data-stage tabindex="0" role="group" aria-label="3Dプレビュー">
        <button type="button" class="icon-btn isim-stage__fold" data-act="fold" aria-expanded="true" aria-label="プレビューをたたむ" title="プレビューをたたむ"><?= icon('keyboard_arrow_up') ?></button>
        <button type="button" class="icon-btn isim-stage__full" data-act="full" aria-pressed="false" aria-label="全画面" title="全画面"><?= icon('fullscreen') ?></button>
        <div class="isim-stage__looks" data-looks>
            <button type="button" class="icon-btn" data-act="mode" data-mode="view" aria-label="モード: ビュー" title="モード: ビュー"><?= icon('visibility') ?></button>
            <button type="button" class="icon-btn is-active" data-look="gloss" aria-pressed="true" aria-label="光沢" title="光沢"><?= icon('flare') ?></button>
            <button type="button" class="icon-btn is-active" data-look="light" aria-pressed="true" aria-label="照明" title="照明"><?= icon('lightbulb') ?></button>
            <button type="button" class="icon-btn" data-act="xray" aria-pressed="false" aria-label="中の配線" title="中の配線" hidden><?= icon('cable') ?></button>
            <button type="button" class="icon-btn isim-sound" data-act="sound" aria-pressed="true" aria-label="効果音" title="効果音"><?= icon('volume_up') ?></button>
        </div>
        <div class="isim-stage__pop" data-mode-pop hidden></div>
        <div class="isim-stage__tools">
            <?php if ($favorites !== null): ?>
            <button type="button" class="icon-btn isim-fav" data-act="favorite" aria-pressed="false" aria-label="お気に入り" title="お気に入り"><?= icon('favorite') ?></button>
            <?php endif; ?>
            <button type="button" class="icon-btn" data-act="play" aria-label="音を鳴らす" title="音を鳴らす"><?= icon('music_note') ?></button>
            <button type="button" class="icon-btn" data-act="zoom-out" aria-label="縮小" title="縮小"><?= icon('zoom_out') ?></button>
            <button type="button" class="icon-btn" data-act="zoom-in" aria-label="拡大" title="拡大"><?= icon('zoom_in') ?></button>
        </div>
    </div>
    <div class="isim-actions">
        <button type="button" class="icon-btn" data-act="reset" aria-label="最初の向きに戻す" title="最初の向きに戻す" hidden><?= icon('restart_alt') ?></button>
        <button type="button" class="icon-btn" data-act="random" aria-label="おまかせ" title="おまかせ"><?= icon('shuffle') ?></button>
        <button type="button" class="icon-btn" data-act="png" aria-label="画像を保存" title="画像を保存"><?= icon('download') ?></button>
    </div>
    </div>

    <div class="isim-controls">
        <div class="isim-editing card" data-editing role="group" aria-label="編集中の楽器" hidden>
            <span class="isim-editing__name"><?= icon('edit') ?> <span data-editing-name></span></span>
            <button type="button" class="btn btn--sm" data-editing-overwrite><?= icon('save') ?> 上書き</button>
            <button type="button" class="btn btn--sm btn--primary" data-editing-add><?= icon('add') ?> <span data-editing-add-label></span></button>
            <button type="button" class="icon-btn icon-btn--sm" data-editing-end aria-label="編集を終了" title="編集を終了"><?= icon('close') ?></button>
        </div>
        <div class="isim-favs" data-favs role="group" aria-label="お気に入り" hidden></div>
        <div class="tabs isim-tabs" data-tabs role="group" aria-label="楽器の種類"></div>
        <div class="isim-progress" data-steps hidden>
            <div class="isim-progress__view" data-step-bar role="progressbar" aria-label="工程" aria-valuemin="1"><div class="isim-progress__track" data-step-track></div></div>
            <span class="isim-progress__count muted small" data-step-count></span>
        </div>
        <div class="isim-step-nav" data-step-nav hidden></div>
        <div class="tabs isim-sections" data-sections role="group" aria-label="設定の種類" hidden></div>
        <div class="isim-panel" data-panel></div>
    </div>
</div>

<?= sheet_open('isim-more-sheet', 'さらに表示', true) ?>
    <div data-more></div>
<?= sheet_close() ?>
<?php if ($favorites !== null): ?>
<?= sheet_open('isim-fav-sheet', 'お気に入り', true) ?>
    <?php require __DIR__ . '/partials/instrument_memo.php'; ?>
    <div class="isim-memo__actions">
        <button type="button" class="btn" data-fav-delete aria-label="削除" title="削除"><?= icon('delete') ?></button>
        <button type="button" class="btn" data-fav-overwrite><?= icon('save') ?> 上書き</button>
        <button type="button" class="btn btn--primary" data-fav-load><?= icon('edit') ?> 呼び出す</button>
    </div>
<?= sheet_close() ?>
<?= sheet_open('isim-ask-sheet', 'ギャラリーに公開しますか？', true) ?>
    <div class="isim-memo__actions">
        <button type="button" class="btn" data-ask="0">しない</button>
        <button type="button" class="btn btn--primary" data-ask="1"><?= icon('public') ?> する</button>
    </div>
<?= sheet_close() ?>
<?php endif; ?>

<script src="<?= asset_url('assets/face_parts.js') ?>"></script>
<script type="module" src="<?= asset_url('assets/instrument_sim.js') ?>"></script>
<?php render_footer();
