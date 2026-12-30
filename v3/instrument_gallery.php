<?php
/**
 * =====================================================================
 *  instrument_gallery.php — ギャラリー（公開された楽器が横に流れる）
 * =====================================================================
 *  楽器シミュレーターのお気に入りで鍵を開けた（公開にした）ものだけを出す。
 *  POST は楽器のリクエスト（partials/instrument_request.php）。問い合わせの「要望」として保存する。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/inquiry.php';
require_once __DIR__ . '/lib/instrument_favorite.php';
require_once __DIR__ . '/lib/instrument_modules.php';
$user = require_login();

if (is_post()) {
    verify_csrf();
    $body = trim((string)($_POST['body'] ?? ''));
    if ($body === '' || mb_strlen($body) > 500) {
        flash('内容は1〜500文字で入力してください', 'error');
    } elseif (!inquiry_send(db(), $user, '要望', "【楽器のリクエスト】\n" . $body, false)) {
        flash('送信回数が多すぎます。しばらくたってからもう一度送ってください', 'error');
    } else {
        flash('リクエストを送信しました');
    }
    redirect('instrument_gallery');
}

$items = instrument_gallery(db());

render_header('ギャラリー', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/instrument_gallery.css') ?>">
<nav class="crumbs"><a href="tools?tab=game&amp;sub=instrument">ツール</a> / ギャラリー</nav>
<h1 class="display display--sm">ギャラリー</h1>
<div class="toolbar">
    <a class="btn btn--sm btn--primary" href="instrument_sim"><?= icon('music_note') ?> 作る</a>
    <?php require __DIR__ . '/partials/instrument_request.php'; ?>
</div>

<?php if (!$items): ?>
<div class="empty card"><p class="empty__title">公開された楽器はまだありません</p></div>
<?php else: ?>
<div class="igal" id="igal" tabindex="0" role="region" aria-label="公開中の楽器" data-items="<?= h(json_encode($items, JSON_UNESCAPED_UNICODE)) ?>">
    <ul class="igal__track">
        <?php foreach ($items as $it): ?>
        <li class="igal__item">
            <button type="button" class="igal__open">
                <img class="igal__img" alt="<?= h($it['name'] . 'の楽器') ?>" width="360" height="480">
                <span class="igal__name"><?= h($it['name']) ?></span>
                <?php if ($it['memo'] !== ''): ?><span class="igal__memo muted small"><?= h($it['memo']) ?></span><?php endif; ?>
            </button>
        </li>
        <?php endforeach; ?>
    </ul>
</div>
<?= sheet_open('igal-view', 'プレビュー', true) ?>
    <div class="igal-view__stage" data-view-stage>
        <button type="button" class="icon-btn igal-view__full" data-view-full aria-pressed="false" aria-label="全画面" title="全画面"><?= icon('fullscreen') ?></button>
        <button type="button" class="icon-btn igal-view__reset" data-view-reset aria-label="最初の向きに戻す" title="最初の向きに戻す" hidden><?= icon('restart_alt') ?></button>
        <div class="igal-view__looks" data-view-looks>
            <button type="button" class="icon-btn is-active" data-look="gloss" aria-pressed="true" aria-label="光沢" title="光沢"><?= icon('flare') ?></button>
            <button type="button" class="icon-btn is-active" data-look="light" aria-pressed="true" aria-label="照明" title="照明"><?= icon('lightbulb') ?></button>
        </div>
    </div>
    <p class="igal-view__memo muted small" data-view-memo></p>
    <div class="form-actions"><a class="btn btn--primary btn--sm" href="instrument_sim" data-view-copy><?= icon('content_copy') ?> コピーして編集</a></div>
<?= sheet_close() ?>
<script type="importmap"><?= instrument_import_map(['instrument_build', 'instrument_real', 'instrument_surface', 'instrument_stickers']) ?></script>
<script src="<?= asset_url('assets/face_parts.js') ?>"></script>
<script type="module" src="<?= asset_url('assets/instrument_gallery.js') ?>"></script>
<?php endif; ?>
<?php render_footer();
