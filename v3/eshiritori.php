<?php
/**
 * =====================================================================
 *  eshiritori.php — 絵しりとり（tools.php から入る対戦ゲーム）
 * =====================================================================
 *  ?room= が無ければトップ（部屋の作成・募集中の一覧）、あれば部屋（待機 → 対戦 → 結果）。
 *  進行と判定はすべて api_eshiritori.php。画面の描画は assets/eshiritori.js。
 *  この画面自体は表示するだけ（POST を受けない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/eshiritori.php';
require_login();

$roomId = max(0, (int)filter_input(INPUT_GET, 'room', FILTER_VALIDATE_INT));

render_header('絵しりとり', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/game_end.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/eshiritori.css') ?>">
<h1 class="display display--sm">絵しりとり<?php if (!$roomId): ?> <span class="tag label-inline">ベータ版</span><?php endif; ?></h1>

<div id="esr" class="esr" data-room="<?= $roomId ?>" data-letters="<?= h(ESR_LETTERS) ?>" data-size="<?= ESR_SIZE ?>">
    <?php if (!$roomId): ?>
        <button type="button" class="btn btn--primary" data-sheet-open="esr-create"><?= icon('add') ?> 部屋を作成</button>
        <ul class="esr-list" id="esr-rooms" aria-label="待機中の部屋"></ul>
        <p class="muted small" id="esr-empty" hidden>待機中の部屋はありません</p>
    <?php endif; ?>
</div>

<?php if ($roomId): ?><div class="esr-push" id="esr-push" hidden><?php require __DIR__ . '/partials/versus_push.php'; ?></div><?php endif; ?>

<?php if (!$roomId): ?>
<?= sheet_open('esr-create', '部屋を作成') ?>
<form id="esr-create-form">
    <div class="tabs tabs--filter" role="radiogroup" aria-label="周回数">
        <?php foreach (ESR_LAPS as $n): ?>
            <label class="tab"><input type="radio" name="laps" value="<?= $n ?>"<?= $n === 1 ? ' checked' : '' ?>><?= $n ?>周</label>
        <?php endforeach; ?>
    </div>
    <div class="form-actions"><button type="submit" class="btn btn--primary">作成</button></div>
</form>
<?= sheet_close() ?>
<?php endif; ?>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/eshiritori.js') ?>" defer></script>
<?php render_footer();
