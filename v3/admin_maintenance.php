<?php
/**
 * admin_maintenance.php — メンテナンス中の表示を切り替える（管理者専用）
 *   中は管理者以外が全ページでメンテナンス画面になる（lib/maintenance.php）。
 *   開始は確認が要るので、自動保存（data-autoform）ではなくボタン + data-confirm
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
$me = require_admin();

if (is_post()) {
    verify_csrf();
    $until = maintenance_parse_until(trim((string)($_POST['until'] ?? '')));
    $message = trim((string)($_POST['message'] ?? ''));
    if ($until === null) {
        flash('終了予定の日時が正しくありません', 'error');
    } elseif (mb_strlen($message) > MAINTENANCE_MESSAGE_MAX) {
        flash('メッセージは' . MAINTENANCE_MESSAGE_MAX . '文字までです', 'error');
    } else {
        maintenance_set(($_POST['on'] ?? '0') === '1', $until, $message, $me['user_id']);
        flash('保存しました');
    }
    redirect('admin_maintenance');
}

$state = maintenance_state();
$untilValue = h(str_replace(' ', 'T', $state['until']));

render_header('メンテナンス');
?>
<section class="hero">
    <div>
        <?= admin_crumbs() ?>
        <h1 class="display display--sm">メンテナンス</h1>
    </div>
</section>

<?php if (!$state['on']): ?>
<form method="post" class="card form-card" data-confirm="メンテナンスを開始します。管理者以外はログイン画面以外にアクセスできなくなります。">
    <?= csrf_field() ?><input type="hidden" name="on" value="1">
    <div class="field">
        <label for="maint-until">終了予定</label>
        <input id="maint-until" type="datetime-local" name="until" value="<?= $untilValue ?>">
    </div>
    <div class="field">
        <label for="maint-message">メッセージ</label>
        <input id="maint-message" name="message" value="<?= h($state['message']) ?>" maxlength="<?= MAINTENANCE_MESSAGE_MAX ?>" autocomplete="off">
    </div>
    <div class="form-actions"><button class="btn btn--primary btn--sm" type="submit">メンテナンスを開始</button></div>
</form>
<?php else: ?>
<div class="toolbar">
    <span class="strong"><?= icon('build') ?> メンテナンス中です</span>
    <form method="post" class="inline-form">
        <?= csrf_field() ?><input type="hidden" name="on" value="0">
        <button class="btn btn--primary btn--sm" type="submit">メンテナンスを終了</button>
    </form>
</div>
<form method="post" class="card form-card">
    <?= csrf_field() ?><input type="hidden" name="on" value="1">
    <div class="field">
        <label for="maint-until">終了予定</label>
        <input id="maint-until" type="datetime-local" name="until" value="<?= $untilValue ?>">
    </div>
    <div class="field">
        <label for="maint-message">メッセージ</label>
        <input id="maint-message" name="message" value="<?= h($state['message']) ?>" maxlength="<?= MAINTENANCE_MESSAGE_MAX ?>" autocomplete="off">
    </div>
    <div class="form-actions"><button class="btn btn--sm" type="submit">保存</button></div>
</form>
<?php endif; ?>
<?php render_footer();
