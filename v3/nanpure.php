<?php
/**
 * =====================================================================
 *  nanpure.php — ナンプレ（tools.php から入る）
 * =====================================================================
 *  問題と判定は api_nanpure.php（答えはブラウザに渡らない）、画面の動きは assets/nanpure.js。
 *  ここでは枠とランキングを出す。この画面自体は表示するだけ（POST を受けない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/nanpure.php';
require_once __DIR__ . '/lib/solo_game.php';
require_once __DIR__ . '/lib/casino.php';
$user = require_login();

$userId = (int)$user['user_id'];
$pdo = db();
try {
    $rankingData = solo_rankings($pdo, 'nanpure', $userId, 'nanpure_best');
} catch (PDOException $e) {
    error_log('nanpure_best: ' . $e->getMessage());
    $rankingData = solo_rankings($pdo, 'nanpure', $userId);
}
$clearedLevels = [];
try {
    $st = $pdo->prepare('SELECT level FROM nanpure_clear WHERE user_id = ?');
    $st->execute([$userId]);
    $clearedLevels = array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
} catch (PDOException $e) {
    error_log('nanpure_clear: ' . $e->getMessage());
}

render_header('ナンプレ', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/ranking.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/game_end.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/solo_game.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/nanpure.css') ?>">
<h1 class="solo-sr">ナンプレ</h1>
<div class="solo-layout">
    <div class="solo-app" id="nanpure-app">
        <div class="tabs tabs--filter nanpure-levels" role="radiogroup" aria-label="難しさ">
            <?php foreach (NANPURE_LEVELS as $n => $lv): ?>
                <?php $locked = isset($lv['requires']) && !in_array($lv['requires'], $clearedLevels, true); ?>
                <label class="tab"<?= isset($lv['requires']) ? ' data-requires="' . (int)$lv['requires'] . '"' : '' ?><?= $locked ? ' hidden' : '' ?>><input type="radio" name="level" value="<?= $n ?>"<?= $n === 2 ? ' checked' : '' ?>><?= h($lv['name']) ?></label>
            <?php endforeach; ?>
        </div>
        <?= casino_rate_html('nanpure', 2) ?>
        <div class="solo-stats">
            <span class="nanpure-lives" data-lives role="img" aria-label="残りのハート">
                <?= str_repeat(icon('favorite'), NANPURE_LIVES) ?>
            </span>
            <span class="tag tag--plan" data-study hidden>解説モード</span>
            <span aria-label="経過秒"><?= icon('timer') ?><b data-time>0</b></span>
            <button type="button" class="icon-btn icon-btn--lg" data-act="pause" aria-label="一時停止" title="一時停止"><?= icon('pause') ?></button>
            <button type="button" class="icon-btn icon-btn--lg" data-act="restart" aria-label="新しい問題" title="新しい問題"><?= icon('restart_alt') ?></button>
        </div>
        <div class="nanpure-stage">
            <div class="nanpure-board" data-board></div>
            <button type="button" class="btn btn--primary solo-big" data-act="resume" hidden><?= icon('play_arrow') ?> 再開</button>
        </div>
        <button type="button" class="btn btn--primary solo-big" data-act="start" hidden>はじめる</button>
        <div class="nanpure-tools">
            <button type="button" class="icon-btn icon-btn--lg" data-act="undo" aria-label="元に戻す" title="元に戻す"><?= icon('undo') ?></button>
            <button type="button" class="icon-btn icon-btn--lg" data-act="redo" aria-label="やり直す" title="やり直す"><?= icon('redo') ?></button>
            <button type="button" class="icon-btn icon-btn--lg" data-act="erase" aria-label="消す" title="消す"><?= icon('ink_eraser') ?></button>
            <button type="button" class="icon-btn icon-btn--lg nanpure-memo" data-act="memo" aria-pressed="false" aria-label="メモ" title="メモ"><?= icon('edit') ?></button>
            <button type="button" class="icon-btn icon-btn--lg" data-act="hint" aria-label="ヒント" title="ヒント"><?= icon('lightbulb') ?></button>
            <button type="button" class="icon-btn icon-btn--lg" data-act="sound" aria-label="効果音" title="効果音" aria-pressed="true"><?= icon('volume_up') ?></button>
        </div>
        <dialog class="modal nanpure-hint" data-hint aria-label="ヒント">
            <div class="modal__body">
                <div class="nanpure-mini" data-hint-board aria-hidden="true"></div>
                <span class="tag tag--plan" data-hint-name></span>
                <p data-hint-text aria-live="polite"></p>
                <div class="nanpure-hint__nav">
                    <button type="button" class="icon-btn icon-btn--lg" data-act="hint-back" aria-label="前へ" title="前へ"><?= icon('chevron_left') ?></button>
                    <span data-hint-page></span>
                    <button type="button" class="icon-btn icon-btn--lg" data-act="hint-next" aria-label="次へ" title="次へ"><?= icon('chevron_right') ?></button>
                    <button type="button" class="icon-btn icon-btn--lg nanpure-hint__close" data-act="hint-close" aria-label="閉じる" title="閉じる"><?= icon('close') ?></button>
                </div>
            </div>
        </dialog>
        <div class="nanpure-pad" data-pad>
            <?php for ($n = 1; $n <= 9; $n++): ?>
                <button type="button" class="nanpure-num" data-n="<?= $n ?>" aria-pressed="false"><?= $n ?><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16" pathLength="100"/></svg></button>
            <?php endfor; ?>
        </div>
        <p class="solo-error" data-error hidden></p>
        <button type="button" class="btn solo-big" data-act="retry" hidden><?= icon('restart_alt') ?> 再送信</button>
        <div class="solo-result" data-result role="status" hidden>
            <p class="solo-result__title" data-title></p>
            <p class="nanpure-bonus" data-bonus></p>
            <p class="solo-result__score" data-score></p>
            <p data-seconds></p>
            <p class="solo-result__best" data-best></p>
            <p data-rank></p>
            <button type="button" class="btn solo-big" data-act="study" hidden><?= icon('lightbulb') ?> 解説モード</button>
            <button type="button" class="btn btn--primary solo-big" data-act="again"><?= icon('restart_alt') ?> もう一度</button>
        </div>
    </div>

    <?php $rankingId = 'nanpure-ranking'; require __DIR__ . '/partials/ranking_card.php'; ?>
</div>
<script src="<?= asset_url('assets/ranking.js') ?>" defer></script>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/nanpure.js') ?>" defer></script>
<?php render_footer();
