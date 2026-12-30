<?php
/**
 * =====================================================================
 *  instrument_sim.php — 楽器シミュレーター（tools.php から入る）
 * =====================================================================
 *  アビーコレクションの楽器定義（assets/face_parts.js・face_instrument_meta.js）と
 *  3D描画（assets/face_items.js）をそのまま参照する単体のツール。
 *  コレクション側の楽器を変更すると、このページにもそのまま反映される。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_login();
require_once __DIR__ . '/lib/instrument_favorite.php';
require_once __DIR__ . '/lib/instrument_modules.php';
require_once __DIR__ . '/lib/instrument_sticker.php';
// null = 表がまだ無いので、お気に入りを出さない
$favorites = instrument_favorite_list(db(), (int)current_user()['user_id']);
// false = 展示の列がまだ無い（migrations/202 の前）ので「展示する」を出さない
$canExhibit = instrument_exhibit_ready(db());

$stickers = instrument_sticker_list(db(), (int)current_user()['user_id'], is_admin()); // null = 表がまだ無いので、画像を追加させない

render_header('楽器シミュレーター', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/instrument_sim.css') ?>">
<script type="importmap"><?= instrument_import_map(['instrument_build', 'instrument_real', 'instrument_knob', 'instrument_cut', 'instrument_surface', 'instrument_stickers', 'instrument_play', 'instrument_sound', 'instrument_voice', 'instrument_stage', 'instrument_making', 'instrument_steps', 'instrument_effects',
    ...array_map(static fn (string $path): string => basename($path, '.js'), glob(__DIR__ . '/assets/instrument_fx_*.js'))]) ?></script>

<nav class="crumbs"><a href="tools?tab=game&amp;sub=instrument">ツール</a> / 楽器シミュレーター</nav>
<h1 class="display display--sm">楽器シミュレーター</h1>
<div class="toolbar">
    <a class="btn btn--sm" href="instrument_gallery"><?= icon('account_balance') ?> ギャラリー</a>
    <?php require __DIR__ . '/partials/instrument_request.php'; ?>
</div>

<div class="isim" id="isim" data-voice="<?= asset_url('assets/instrument_voice.js') ?>"<?php if ($favorites !== null): ?> data-favorites="<?= h(json_encode($favorites)) ?>"<?php endif; ?><?php if ($stickers !== null): ?> data-stickers="<?= h(json_encode($stickers)) ?>" data-sticker-max="<?= INSTRUMENT_STICKER_MAX ?>"<?php endif; ?>>
    <div class="isim-slot" data-slot><?php /* スマホで小窓にしている間、元の場所の高さを保つ */ ?>
    <div class="isim-stage" data-stage tabindex="0" role="group" aria-label="3Dプレビュー">
        <button type="button" class="icon-btn isim-stage__fold" data-act="fold" aria-expanded="true" aria-label="プレビューをたたむ" title="プレビューをたたむ"><?= icon('keyboard_arrow_up') ?></button>
        <button type="button" class="icon-btn isim-stage__full" data-act="full" aria-pressed="false" aria-label="全画面" title="全画面"><?= icon('fullscreen') ?></button>
        <button type="button" class="icon-btn isim-stage__reset" data-act="reset" aria-label="最初の向きに戻す" title="最初の向きに戻す" hidden><?= icon('restart_alt') ?></button>
        <div class="isim-stage__looks" data-looks>
            <button type="button" class="icon-btn is-active" data-look="gloss" aria-pressed="true" aria-label="光沢" title="光沢"><?= icon('flare') ?></button>
            <button type="button" class="icon-btn is-active" data-look="light" aria-pressed="true" aria-label="照明" title="照明"><?= icon('lightbulb') ?></button>
            <button type="button" class="icon-btn isim-sound" data-act="sound" aria-pressed="true" aria-label="効果音" title="効果音"><?= icon('volume_up') ?></button>
        </div>
        <div class="isim-stage__tools">
            <?php if ($favorites !== null): ?>
            <button type="button" class="icon-btn isim-fav" data-act="favorite" aria-pressed="false" aria-label="お気に入り" title="お気に入り"><?= icon('favorite') ?></button>
            <?php endif; ?>
            <button type="button" class="icon-btn" data-act="play" aria-label="音を鳴らす" title="音を鳴らす"><?= icon('music_note') ?></button>
            <button type="button" class="icon-btn" data-act="zoom-out" aria-label="縮小" title="縮小"><?= icon('zoom_out') ?></button>
            <button type="button" class="icon-btn" data-act="zoom-in" aria-label="拡大" title="拡大"><?= icon('zoom_in') ?></button>
            <button type="button" class="icon-btn" data-act="random" aria-label="おまかせ" title="おまかせ"><?= icon('shuffle') ?></button>
            <button type="button" class="icon-btn" data-act="png" aria-label="画像を保存" title="画像を保存"><?= icon('download') ?></button>
        </div>
    </div>
    </div>

    <div class="isim-controls">
        <div class="isim-favs" data-favs role="group" aria-label="お気に入り" hidden></div>
        <div class="isim-kinds">
            <div class="tabs isim-tabs" data-tabs role="group" aria-label="楽器の種類"></div>
            <button type="button" class="btn btn--sm isim-make" data-act="make" aria-pressed="false"><?= icon('handyman') ?> 1から組み立てる</button>
        </div>
        <div class="tabs isim-sections isim-steps" data-steps role="group" aria-label="工程" hidden></div>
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
    <form method="post" action="api_instrument_favorite.php" class="isim-memo" id="isim-memo" data-autoform data-autoform-no-undo>
        <?= csrf_field() ?>
        <input type="hidden" name="kind">
        <input type="hidden" name="parts">
        <label class="field"><span>メモ</span><textarea name="memo" rows="3" maxlength="<?= INSTRUMENT_MEMO_MAX ?>"></textarea></label>
        <?php if ($canExhibit): ?>
        <input type="hidden" name="exhibit" value="0">
        <div class="isim-exhibit">
            <label class="icon-btn isim-exhibit__lock" title="公開"><input type="checkbox" name="exhibit" value="1" aria-label="公開"><?= icon('lock', 'isim-exhibit__off') ?><?= icon('lock_open', 'isim-exhibit__on') ?></label>
            <span class="icon icon--sm isim-exhibit__tip"<?= tip_attr('公開すると、「みんなのギャラリー」に名前とメモが表示されます') ?>>info</span>
        </div>
        <?php endif; ?>
    </form>
    <div class="isim-memo__actions">
        <button type="button" class="btn" data-fav-delete aria-label="削除" title="削除"><?= icon('delete') ?></button>
        <button type="button" class="btn" data-fav-overwrite><?= icon('save') ?> 上書き</button>
        <button type="button" class="btn btn--primary" data-fav-load><?= icon('edit') ?> 呼び出す</button>
    </div>
<?= sheet_close() ?>
<?php endif; ?>

<p class="muted small isim-note">アビーコレクションと同じ楽器データを使って表示しています。</p>

<script src="<?= asset_url('assets/face_parts.js') ?>"></script>
<script type="module" src="<?= asset_url('assets/instrument_sim.js') ?>"></script>
<?php render_footer();
