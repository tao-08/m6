<?php
/**
 * =====================================================================
 *  snare.php — スネアを叩く（実物の3D。打面を押した位置と強さで音が変わる）
 * =====================================================================
 *  形は assets/snare_model.js、画面の動きは assets/snare.js、音は assets/snare_play.js。
 *  POST を受けず、DB にも書かない。公開の範囲は楽器の音と同じ（INSTRUMENT_SOUND_ADMIN_ONLY）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/instrument_modules.php';
instrument_sound_open() ? require_login() : require_admin();

const SNARES = ['carbonply' => 'カーボンプライメイプル', 'lm402' => 'LM402']; // assets/snare_model.js の SNARE_KINDS

render_header('スネアを叩く', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/snare.css') ?>">
<nav class="crumbs"><a href="tools?tab=game&amp;sub=instrument">ツール</a> / スネアを叩く</nav>
<h1 class="display display--sm">スネアを叩く</h1>

<div class="snare" id="snare" data-voice="<?= asset_url('assets/snare_voice.js') ?>">
    <div class="tabs tabs--filter" role="group" aria-label="スネア">
        <?php foreach (SNARES as $kind => $name): ?>
        <label class="tab"><input type="radio" name="kind" value="<?= h($kind) ?>"<?= $kind === array_key_first(SNARES) ? ' checked' : '' ?>><?= h($name) ?></label>
        <?php endforeach; ?>
    </div>
    <div class="snare__stage" data-stage>
        <button type="button" class="icon-btn snare__reset" data-reset aria-label="最初の向きに戻す" title="最初の向きに戻す"><?= icon('restart_alt') ?></button>
    </div>
    <div class="snare__controls">
        <div class="tabs tabs--filter" role="group" aria-label="打ち方">
            <label class="tab"><input type="radio" name="how" value="head" checked>打面</label>
            <label class="tab"><input type="radio" name="how" value="rimshot">リムショット</label>
        </div>
        <div class="tabs tabs--filter" role="group" aria-label="スナッピー">
            <label class="tab"><input type="radio" name="wires" value="on" checked>スナッピーオン</label>
            <label class="tab"><input type="radio" name="wires" value="off">オフ</label>
        </div>
        <label class="snare__force"><span>強さ</span><input type="range" min="0.1" max="1" step="0.01" value="0.7" data-force></label>
    </div>
</div>
<script type="importmap"><?= instrument_import_map(['amp_panel', 'snare_model', 'snare_play', 'snare_sound']) ?></script>
<script type="module" src="<?= asset_url('assets/snare.js') ?>"></script>
<?php render_footer();
