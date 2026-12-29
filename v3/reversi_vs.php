<?php
/**
 * =====================================================================
 *  reversi_vs.php — 部員どうしのリバーシ（reversi.php の「対戦」タブ）
 * =====================================================================
 *  ?room= が無ければトップ（部屋の作成・一覧）、あれば部屋（待機 → 対局 → 結果。参加者以外は観戦）。
 *  進行と判定はすべて api_reversi_vs.php。画面の描画は assets/reversi_vs.js。この画面は表示するだけ（POST を受けない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/solo_game.php';
require_once __DIR__ . '/lib/casino.php';
$user = require_login();

$roomId = max(0, (int)filter_input(INPUT_GET, 'room', FILTER_VALIDATE_INT));
$rankingData = solo_rankings(db(), 'reversi', (int)$user['user_id']);

render_header('リバーシ', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/ranking.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/game_end.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/solo_game.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/reversi.css') ?>">
<?php if ($roomId): ?><link rel="stylesheet" href="<?= asset_url('assets/versus_chat.css') ?>"><?php endif; ?>
<h1 class="solo-sr">リバーシ</h1>
<div class="solo-layout">
    <div class="solo-app" id="reversi-vs" data-room="<?= $roomId ?>">
        <?php if (!$roomId): ?>
            <?php $reversiTab = 'reversi_vs'; require __DIR__ . '/partials/reversi_tabs.php'; ?>
            <button type="button" class="btn btn--primary solo-big rv-create" data-act="create"><?= icon('add') ?> 部屋を作成</button>
            <?= casino_rate_html('reversi') ?>
            <ul class="rv-rooms" data-rooms aria-label="部屋"></ul>
            <p class="muted small rv-empty" data-empty hidden>部屋はありません</p>
        <?php else: ?>
            <p class="solo-error" data-offline role="status" hidden><?= icon('cloud_off') ?> 通信できません</p>
            <div class="card rv-wait" data-wait hidden>
                <p data-wait-text></p>
                <span class="loading__spinner" data-spin aria-hidden="true"></span>
                <button type="button" class="btn btn--primary solo-big" data-act="join">対戦する</button>
                <?php require __DIR__ . '/partials/versus_push.php'; ?>
                <a class="btn" href="tools?tab=game&amp;sub=battle" data-wait-back hidden><?= icon('arrow_back') ?> 待機したまま戻る</a>
                <button type="button" class="btn btn--ghost" data-act="leave">退出</button>
                <a class="btn btn--ghost" href="reversi_vs" data-wait-home>トップへ戻る</a>
            </div>
            <div class="solo-stats" data-stats hidden>
                <?php foreach ([1 => ['black', '黒'], 2 => ['white', '白']] as $side => [$color, $label]): ?>
                    <span class="rv-count rv-player" data-side="<?= $side ?>">
                        <span class="rv-chip rv-chip--<?= $color ?>" aria-hidden="true"></span><span class="solo-sr"><?= $label ?></span>
                        <span class="rv-name" data-name></span>
                        <span class="tag rv-power" data-power hidden></span>
                        <span class="tag" data-away hidden>離席</span>
                        <span data-count></span>
                    </span>
                <?php endforeach; ?>
            </div>
            <div class="rv-time" data-time aria-hidden="true" hidden><span></span></div>
            <div class="rv-wrap" data-wrap hidden>
                <!-- マスは assets/reversi_board.js が作る -->
                <div class="rv-board" data-board></div>
                <p class="rv-pass" data-pass role="status"></p>
            </div>
            <div class="rv-actions" data-actions hidden>
                <button type="button" class="btn" data-act="resign">降参</button>
                <span class="tag" data-watching>観戦中</span>
                <a class="btn btn--ghost" href="reversi_vs" data-watch-home>トップへ戻る</a>
            </div>
            <div class="solo-result" data-result role="status" hidden>
                <p class="solo-result__title" data-title></p>
                <p class="muted small" data-reason></p>
                <p class="solo-result__score" data-score></p>
                <p class="solo-result__best" data-best></p>
                <p data-rank></p>
                <a class="btn btn--primary solo-big" href="reversi_vs">トップへ戻る</a>
            </div>
            <div class="rv-wait" data-stopped hidden>
                <p data-stopped-text></p>
                <a class="btn btn--ghost" href="reversi_vs">トップへ戻る</a>
            </div>
            <?php $chatGame = 'reversi'; require __DIR__ . '/partials/versus_chat.php'; ?>
        <?php endif; ?>
    </div>

    <?php $rankingId = 'reversi-ranking'; require __DIR__ . '/partials/ranking_card.php'; ?>
</div>
<script src="<?= asset_url('assets/ranking.js') ?>" defer></script>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/reversi_board.js') ?>" defer></script>
<?php if ($roomId): ?><script src="<?= asset_url('assets/versus_chat.js') ?>" defer></script><?php endif; ?>
<script src="<?= asset_url('assets/reversi_vs.js') ?>" defer></script>
<?php render_footer();
