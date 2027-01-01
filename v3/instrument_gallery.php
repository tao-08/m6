<?php
/**
 * =====================================================================
 *  instrument_gallery.php — ギャラリー（楽器が横に流れる。下に種類ごとの一覧）
 * =====================================================================
 *  みんなのギャラリーは、楽器シミュレーターのお気に入りで鍵を開けた（公開にした）ものだけを出す。
 *  マイギャラリー（?tab=mine）は、公開・非公開に関係なく本人のお気に入りをすべて出す。
 *  所有者が決まっている楽器は所有者の名前で出る。タブは所有者の学年で絞り込む。
 *  管理者は、みんなのギャラリーの楽器（公開中だけ）の所有者・メモ・公開を変えられる。
 *  POST は所有者を外す（所有者本人）と、楽器のリクエスト（partials/instrument_request.php）。問い合わせの「要望」として保存する。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/inquiry.php';
require_once __DIR__ . '/lib/instrument_favorite.php';
require_once __DIR__ . '/lib/instrument_modules.php';
require_once __DIR__ . '/lib/instrument_shot.php';
$user = require_login();

if (is_post()) {
    verify_csrf();
    if (($_POST['action'] ?? '') === 'disown') {
        $kind = $_POST['kind'] ?? null;
        $parts = instrument_favorite_clean($kind, json_decode(is_string($_POST['parts'] ?? null) ? $_POST['parts'] : '', true), true);
        if ($parts !== null) {
            instrument_favorite_disown(db(), (int)($user['member_id'] ?? 0), $kind, $parts);
            flash('所有者を外しました');
        }
        redirect('instrument_gallery');
    }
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
// みんなのギャラリーの絞り込み（?who=、学年指定は ?entry= の入部年度）
$thisYear = current_fiscal_year();
$myEntry = my_entry_year();
$tabs = INSTRUMENT_GALLERY_TABS;
if ($myEntry === null) {
    unset($tabs['near']);
}
$who = is_string($_GET['who'] ?? null) && isset($tabs[$_GET['who']]) ? $_GET['who'] : 'all';
$years = $who === 'grade' ? array_map('intval', db()->query('SELECT DISTINCT entry_year FROM member WHERE entry_year IS NOT NULL ORDER BY entry_year')->fetchAll(PDO::FETCH_COLUMN)) : [];
$year = filter_var($_GET['entry'] ?? null, FILTER_VALIDATE_INT);
if (!in_array($year, $years, true)) {
    $year = in_array($myEntry, $years, true) ? $myEntry : ($years ? end($years) : null);
}
// 非公開の楽器が出るのはマイギャラリーだけ。本人の user_id はセッションから取る
$items = $mine
    ? array_map(static fn(array $it): array => $it + ['name' => '', 'owner' => (int)$user['user_id']], instrument_favorite_list(db(), (int)$user['user_id']) ?? [])
    : instrument_gallery(db(), null, (int)($user['member_id'] ?? 0), is_admin(),
        static fn(?int $entry): bool => instrument_gallery_in_tab($who, $entry, $thisYear, $year, $myEntry));
$items = instrument_shot_attach($items);
$editAll = !$mine && is_admin(); // 管理者は、公開中の楽器を誰の分でも編集できる
$editable = $mine || $editAll;
$canExhibit = $editable && instrument_exhibit_ready(db());
$kinds = ['gt' => 'ギター', 'ba' => 'ベース', 'kb' => 'キーボード'];
/** マイギャラリーの公開・非公開の印 */
$state = static fn(array $it, int $i): string => $mine && isset($it['exhibit'])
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

<?php if (!$mine): ?>
<form method="get" class="stats-filter" action="instrument_gallery">
    <div class="tabs tabs--filter" role="radiogroup" aria-label="所有者">
        <?php foreach ($tabs as $value => $label): ?>
        <label class="tab"><input type="radio" name="who" value="<?= $value ?>" data-autosubmit<?= $who === $value ? ' checked' : '' ?>><?= h($label) ?></label>
        <?php endforeach; ?>
    </div>
    <?php if ($who === 'grade' && $years): ?>
    <div class="year-slot year-slot--grade" data-slot-input tabindex="0" role="spinbutton" aria-label="学年" title="上下にドラッグで学年を切り替え"><div class="year-slot__reel">
        <?php foreach ($years as $y): $g = grade_of($y); ?>
        <?= grade_slot_item((string)$y, ($g !== null ? h(grade_label($g)) : '') . sprintf("<small>'%02d</small>", $y % 100), (string)$year) ?>
        <?php endforeach; ?>
    </div><input type="hidden" name="entry" value="<?= (int)$year ?>"></div>
    <?php endif; ?>
</form>
<?php endif; ?>

<?php if (!$items): ?>
<div class="empty card"><p class="empty__title"><?= $mine ? 'お気に入りの楽器はまだありません' : ($who === 'all' ? '公開された楽器はまだありません' : '該当する楽器はありません') ?></p></div>
<?php else: ?>
<div class="igal" id="igal" tabindex="0" role="region" aria-label="<?= $mine ? 'お気に入りの楽器' : '公開中の楽器' ?>"<?= instrument_sound_attrs() ?> data-me="<?= (int)$user['user_id'] ?>" data-me-name="<?= h($user['name']) ?>" data-items="<?= h(json_encode($items, JSON_UNESCAPED_UNICODE)) ?>">
    <ul class="igal__track">
        <?php foreach ($items as $i => $it): ?>
        <li class="igal__item">
            <button type="button" class="igal__open" data-index="<?= $i ?>">
                <img class="igal__img" data-shot="<?= $i ?>"<?php if (isset($items[$i]['shot'])): ?> src="<?= h($items[$i]['shot']) ?>"<?php endif; ?> alt="<?= h($mine ? 'お気に入りの楽器' : ($it['name'] === '' ? '楽器' : $it['name'] . 'の楽器')) ?>" width="360" height="480">
                <span class="igal__name"<?= $mine ? ' data-shape="' . $i . '"' : '' ?>><?= h($it['name']) ?></span>
                <?= $state($it, $i) ?>
                <?php if (isset($it['maker'])): ?><span class="igal__maker muted">制作者: <?= h($it['maker']) ?></span><?php endif; ?>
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
                    <img class="igal-row__img" data-shot="<?= $i ?>"<?php if (isset($items[$i]['shot'])): ?> src="<?= h($items[$i]['shot']) ?>"<?php endif; ?> alt="" width="54" height="72">
                    <span class="igal-row__text">
                        <span class="igal__name" data-shape="<?= $i ?>"></span>
                        <?php if (!$mine): ?><span class="muted small"><?= h($it['name']) ?></span><?php endif; ?>
                        <?php if (isset($it['maker'])): ?><span class="igal__maker muted">制作者: <?= h($it['maker']) ?></span><?php endif; ?>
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
<?php require __DIR__ . '/partials/instrument_view.php'; ?>
<?php endif; ?>
<?php render_footer();
