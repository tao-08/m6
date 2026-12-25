<?php
/**
 * partials/versus_push.php — 「対戦の通知」のボタン（tools.php のゲームのタブ・大富豪・リバーシ・楽器屋バイトの待機画面）
 *   オン・オフと、アプリ化の案内は assets/app_ui.js の setupPush。プッシュが使えないときは何も出さない。1ページに1つだけ置く
 */
require_once __DIR__ . '/../lib/push.php';
if (!push_enabled()) {
    return;
}
$st = db()->prepare('SELECT push_versus FROM user_account WHERE user_id = ?');
$st->execute([(int)current_user()['user_id']]);
?>
<label class="versus-push" data-push="<?= h(push_public_key()) ?>" data-push-versus="<?= (int)$st->fetchColumn() ?>" hidden>
    <input type="checkbox" data-push-toggle><span class="versus-push__on"><?= icon('notifications_active') ?></span><span class="versus-push__off"><?= icon('notifications_off') ?></span>対戦の通知
</label>
