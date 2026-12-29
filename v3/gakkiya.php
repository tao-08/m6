<?php
/**
 * =====================================================================
 *  gakkiya.php — たくさん稼げ！楽器屋バイト（tools.php から入る対戦ゲーム）
 * =====================================================================
 *  ?room= が無ければトップ（1人で遊ぶ・部屋の作成・一覧・ランキング）、あれば待機画面。
 *  試合の画面は gakkiya_play.php。待機の進行は api_gakkiya.php、描画は assets/gakkiya_lobby.js。
 *  この画面自体は表示するだけ（POST を受けない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/gakkiya.php';
$user = require_login();

$roomId = max(0, (int)filter_input(INPUT_GET, 'room', FILTER_VALIDATE_INT));
$rankingData = ranking_payload(db(), 'gakkiya_month', 'gakkiya_month', '', (int)$user['user_id']);

render_header('たくさん稼げ！楽器屋バイト', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/ranking.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/solo_game.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/reversi.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/gakkiya_lobby.css') ?>">
<h1 class="<?= $roomId ? 'solo-sr' : 'display display--sm' ?>">たくさん稼げ！楽器屋バイト<?php if (!$roomId): ?> <span class="tag label-inline">ベータ版</span><?php endif; ?></h1>
<div class="solo-layout">
    <div class="solo-app" id="gakkiya-lobby" data-room="<?= $roomId ?>">
        <?php if (!$roomId): ?>
            <div class="rv-actions">
                <a class="btn solo-big" href="gakkiya_play"><?= icon('play_arrow') ?> 1人で遊ぶ</a>
                <button type="button" class="btn btn--primary solo-big" data-sheet-open="gakkiya-create"><?= icon('add') ?> 部屋を作成</button>
            </div>
            <ul class="rv-rooms" data-rooms aria-label="部屋"></ul>
            <p class="muted small rv-empty" data-empty hidden>部屋はありません</p>
        <?php else: ?>
            <p class="solo-error" data-offline role="status" hidden><?= icon('cloud_off') ?> 通信できません</p>
            <div class="card rv-wait" data-wait hidden>
                <ol class="gky-seats" data-seats aria-label="参加者"></ol>
                <p data-wait-text role="status"></p>
                <button type="button" class="btn btn--primary solo-big" data-act="join" hidden>対戦する</button>
                <button type="button" class="btn btn--primary solo-big" data-act="start" hidden>開始</button>
                <?php require __DIR__ . '/partials/versus_push.php'; ?>
                <a class="btn" href="tools?tab=game&amp;sub=battle" data-wait-back hidden><?= icon('arrow_back') ?> 待機したまま戻る</a>
                <button type="button" class="btn btn--ghost" data-act="leave" hidden>退出</button>
                <a class="btn btn--ghost" href="gakkiya" data-wait-home hidden>トップへ戻る</a>
            </div>
            <div class="rv-wait" data-stopped hidden>
                <p data-stopped-text></p>
                <a class="btn btn--ghost" href="gakkiya">トップへ戻る</a>
            </div>
        <?php endif; ?>
    </div>

    <?php if (!$roomId) { $rankingId = 'gakkiya-ranking'; require __DIR__ . '/partials/ranking_card.php'; } ?>
</div>

<?php if (!$roomId): ?>
<?= sheet_open('gakkiya-create', '部屋を作成') ?>
<form id="gakkiya-create-form">
    <p>CPUの強さ</p>
    <div class="tabs tabs--filter" role="radiogroup" aria-label="CPUの強さ">
        <?php foreach (GKY_LEVELS as $key => $label): ?>
            <label class="tab"><input type="radio" name="level" value="<?= h($key) ?>"<?= $key === 'normal' ? ' checked' : '' ?>><?= h($label) ?></label>
        <?php endforeach; ?>
    </div>
    <div class="form-actions"><button type="submit" class="btn btn--primary">作成</button></div>
</form>
<?= sheet_close() ?>
<script src="<?= asset_url('assets/ranking.js') ?>" defer></script>
<?php endif; ?>
<script src="<?= asset_url('assets/gakkiya_lobby.js') ?>" defer></script>
<?php render_footer();
