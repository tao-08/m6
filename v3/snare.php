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
const PARTS = ['batterHoop' => '打面フープ', 'batterHead' => '打面ヘッド', 'wires' => 'スナッピー', 'resoHoop' => '裏面フープ', 'resoHead' => '裏面ヘッド']; // 同じく parts の名前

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
    <div class="tabs tabs--filter" role="group" aria-label="操作">
        <label class="tab"><input type="radio" name="mode" value="play" checked>叩く</label>
        <label class="tab"><input type="radio" name="mode" value="tune">チューニング</label>
        <label class="tab"><input type="radio" name="mode" value="parts">取り外し</label>
    </div>
    <div class="snare__stage" data-stage>
        <button type="button" class="icon-btn snare__reset" data-reset aria-label="最初の向きに戻す" title="最初の向きに戻す"><?= icon('restart_alt') ?></button>
    </div>
    <div class="snare__controls" data-panel="play">
        <div class="tabs tabs--filter" role="group" aria-label="打ち方">
            <label class="tab"><input type="radio" name="how" value="head" checked>打面</label>
            <label class="tab"><input type="radio" name="how" value="rimshot">リムショット</label>
        </div>
        <button type="button" class="btn snare__toggle" data-wires aria-pressed="true">スナッピー</button>
        <label class="snare__range"><span>強さ</span><input type="range" min="0.1" max="1" step="0.01" value="0.7" data-force></label>
    </div>
    <div class="snare__controls" data-panel="tune" hidden>
        <div class="tabs tabs--filter" role="group" aria-label="締める所">
            <label class="tab"><input type="radio" name="side" value="batter" checked>打面</label>
            <label class="tab"><input type="radio" name="side" value="reso">裏面</label>
            <label class="tab"><input type="radio" name="side" value="strainer">ストレイナー</label>
        </div>
        <div class="snare__bolts">
            <div class="snare__bolts" data-for="bolts">
                <button type="button" class="btn snare__toggle" data-all aria-pressed="true">すべて</button>
                <button type="button" class="icon-btn" data-bolt="-1" aria-label="前のボルト" title="前のボルト"><?= icon('chevron_left') ?></button>
                <output class="snare__number" data-number aria-label="ボルト">1</output>
                <button type="button" class="icon-btn" data-bolt="1" aria-label="次のボルト" title="次のボルト"><?= icon('chevron_right') ?></button>
            </div>
            <button type="button" class="btn snare__toggle" data-wires data-for="strainer" aria-pressed="true" hidden>スナッピー</button>
            <button type="button" class="btn" data-hit>叩く</button>
        </div>
        <div class="snare__range">
            <button type="button" class="icon-btn" data-step="-1" aria-label="緩める" title="緩める"><?= icon('remove') ?></button>
            <input type="range" min="0" max="4" step="0.05" value="1.5" data-turn aria-label="締め具合">
            <button type="button" class="icon-btn" data-step="1" aria-label="締める" title="締める"><?= icon('add') ?></button>
            <output class="snare__value" data-value></output>
        </div>
        <button type="button" class="btn" data-standard>標準に戻す</button>
    </div>
    <div class="snare__controls" data-panel="parts" hidden>
        <?php foreach (PARTS as $part => $name): ?>
        <button type="button" class="btn snare__toggle" data-part="<?= h($part) ?>" aria-pressed="true"><?= h($name) ?></button>
        <?php endforeach; ?>
    </div>
</div>
<script type="importmap"><?= instrument_import_map(['amp_panel', 'amp_cloth', 'snare_model', 'snare_air', 'snare_play', 'snare_room', 'snare_sound']) ?></script>
<script type="module" src="<?= asset_url('assets/snare.js') ?>"></script>
<?php render_footer();
