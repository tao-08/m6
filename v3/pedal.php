<?php
/**
 * =====================================================================
 *  pedal.php — エフェクターを見る（実物の3D。外観・中・基板）
 * =====================================================================
 *  形は assets/pedal_model.js、基板は assets/pedal_board.js、画面の動きは assets/pedal.js。音は出さない。
 *  POST を受けず、DB にも書かない。公開の範囲は楽器の音と同じ（INSTRUMENT_SOUND_ADMIN_ONLY）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/instrument_modules.php';
instrument_sound_open() ? require_login() : require_admin();

const PEDALS = ['od3' => 'OverDrive', 'bd2' => 'Blues Driver']; // assets/pedal_model.js の PEDAL_KINDS
const VIEWS = ['out' => '外観', 'clear' => '透視', 'under' => '裏面', 'board' => '基板']; // 同じく show() の名前

render_header('エフェクターを見る', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/pedal.css') ?>">
<nav class="crumbs"><a href="tools?tab=game&amp;sub=instrument">ツール</a> / エフェクターを見る</nav>
<h1 class="display display--sm">エフェクターを見る</h1>

<div class="pedal" id="pedal">
    <div class="tabs tabs--filter" role="group" aria-label="エフェクター">
        <?php foreach (PEDALS as $kind => $name): ?>
        <label class="tab"><input type="radio" name="kind" value="<?= h($kind) ?>"<?= $kind === array_key_first(PEDALS) ? ' checked' : '' ?>><?= h($name) ?></label>
        <?php endforeach; ?>
    </div>
    <div class="tabs tabs--filter" role="group" aria-label="見る所">
        <?php foreach (VIEWS as $view => $name): ?>
        <label class="tab"><input type="radio" name="view" value="<?= h($view) ?>"<?= $view === array_key_first(VIEWS) ? ' checked' : '' ?>><?= h($name) ?></label>
        <?php endforeach; ?>
    </div>
    <div class="pedal__stage" data-stage>
        <output class="pedal__name" data-name hidden></output>
        <button type="button" class="icon-btn pedal__reset" data-reset aria-label="最初の向きに戻す" title="最初の向きに戻す"><?= icon('restart_alt') ?></button>
    </div>
</div>
<script type="importmap"><?= instrument_import_map(['amp_panel', 'amp_cloth', 'snare_model', 'pedal_model', 'pedal_board', 'pedal_board_data']) ?></script>
<script type="module" src="<?= asset_url('assets/pedal.js') ?>"></script>
<?php render_footer();
