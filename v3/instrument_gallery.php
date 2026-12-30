<?php
/**
 * =====================================================================
 *  instrument_gallery.php — ギャラリー（楽器が横に流れる。下に種類ごとの一覧）
 * =====================================================================
 *  みんなのギャラリーは、楽器シミュレーターのお気に入りで鍵を開けた（公開にした）ものだけを出す。
 *  マイギャラリー（?tab=mine）は、公開・非公開に関係なく本人のお気に入りをすべて出す。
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

$mine = ($_GET['tab'] ?? '') === 'mine';
// 非公開の楽器が出るのはマイギャラリーだけ。本人の user_id はセッションから取る
$items = $mine
    ? array_map(static fn(array $it): array => $it + ['name' => ''], instrument_favorite_list(db(), (int)$user['user_id']) ?? [])
    : instrument_gallery(db());
$canExhibit = $mine && instrument_exhibit_ready(db());
$kinds = ['gt' => 'ギター', 'ba' => 'ベース', 'kb' => 'キーボード'];
/** マイギャラリーの公開・非公開の印 */
$state = static fn(array $it, int $i): string => isset($it['exhibit'])
    ? '<span class="igal__state muted" data-state="' . $i . '" role="img" aria-label="' . ($it['exhibit'] ? '公開' : '非公開') . '">' . icon($it['exhibit'] ? 'lock_open' : 'lock') . '</span>'
    : '';

render_header('ギャラリー', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/instrument_sim.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/instrument_gallery.css') ?>">
<nav class="crumbs"><a href="tools?tab=game&amp;sub=instrument">ツール</a> / ギャラリー</nav>
<h1 class="display display--sm">ギャラリー</h1>
<div class="toolbar">
    <a class="btn btn--sm btn--primary" href="instrument_sim"><?= icon('music_note') ?> 作る</a>
    <?php require __DIR__ . '/partials/instrument_request.php'; ?>
</div>

<nav class="tabs" aria-label="ギャラリーの切り替え">
    <a class="tab<?= $mine ? '' : ' is-active' ?>" href="instrument_gallery"<?= $mine ? '' : ' aria-current="page"' ?>>みんなのギャラリー</a>
    <a class="tab<?= $mine ? ' is-active' : '' ?>" href="instrument_gallery?tab=mine"<?= $mine ? ' aria-current="page"' : '' ?>>マイギャラリー</a>
</nav>

<?php if (!$items): ?>
<div class="empty card"><p class="empty__title"><?= $mine ? 'お気に入りの楽器はまだありません' : '公開された楽器はまだありません' ?></p></div>
<?php else: ?>
<div class="igal" id="igal" tabindex="0" role="region" aria-label="<?= $mine ? 'お気に入りの楽器' : '公開中の楽器' ?>" data-voice="<?= asset_url('assets/instrument_voice.js') ?>" data-amps="<?= asset_url('assets/instrument_amp.js') ?>" data-items="<?= h(json_encode($items, JSON_UNESCAPED_UNICODE)) ?>">
    <ul class="igal__track">
        <?php foreach ($items as $i => $it): ?>
        <li class="igal__item">
            <button type="button" class="igal__open" data-index="<?= $i ?>">
                <img class="igal__img" data-shot="<?= $i ?>" alt="<?= h($mine ? 'お気に入りの楽器' : $it['name'] . 'の楽器') ?>" width="360" height="480">
                <span class="igal__name"<?= $mine ? ' data-shape="' . $i . '"' : '' ?>><?= h($it['name']) ?></span>
                <?= $state($it, $i) ?>
                <span class="igal__memo muted small" data-memo="<?= $i ?>"><?= h($it['memo']) ?></span>
            </button>
        </li>
        <?php endforeach; ?>
    </ul>
</div>
<div class="igal-list" id="igal-list">
    <?php foreach ($kinds as $kind => $label): ?>
    <?php $of = array_filter($items, static fn(array $it): bool => $it['kind'] === $kind); if (!$of) continue; ?>
    <details class="igal-fold card">
        <summary><?= h($label) ?> <span class="muted small"><?= count($of) ?></span></summary>
        <ul class="igal-fold__list">
            <?php foreach ($of as $i => $it): ?>
            <li>
                <button type="button" class="igal-row" data-index="<?= $i ?>">
                    <img class="igal-row__img" data-shot="<?= $i ?>" alt="" width="54" height="72">
                    <span class="igal-row__text">
                        <span class="igal__name" data-shape="<?= $i ?>"></span>
                        <?php if (!$mine): ?><span class="muted small"><?= h($it['name']) ?></span><?php endif; ?>
                        <span class="igal-row__memo muted small" data-memo="<?= $i ?>"><?= h($it['memo']) ?></span>
                    </span>
                    <?= $state($it, $i) ?>
                </button>
            </li>
            <?php endforeach; ?>
        </ul>
    </details>
    <?php endforeach; ?>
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
    <div class="igal-view__play" data-view-board hidden></div>
    <?php if ($mine): ?>
    <?php require __DIR__ . '/partials/instrument_memo.php'; ?>
    <?php else: ?>
    <p class="igal-view__memo muted small" data-view-memo></p>
    <?php endif; ?>
    <div class="form-actions"><button type="button" class="btn btn--sm" data-view-play aria-pressed="false"><?= icon('music_note') ?> 演奏する</button><a class="btn btn--primary btn--sm" href="instrument_sim" data-view-copy<?= $mine ? ' data-mine' : '' ?>><?= icon('edit') ?> 編集</a></div>
<?= sheet_close() ?>
<script type="importmap"><?= instrument_import_map(['instrument_build', 'instrument_real', 'instrument_knob', 'instrument_cut', 'instrument_surface', 'instrument_stickers', 'instrument_stage', 'instrument_play', 'instrument_sound', 'instrument_voice', 'instrument_amp']) ?></script>
<script src="<?= asset_url('assets/face_parts.js') ?>"></script>
<script type="module" src="<?= asset_url('assets/instrument_gallery.js') ?>"></script>
<?php endif; ?>
<?php render_footer();
