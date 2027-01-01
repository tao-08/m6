<?php
/**
 * =====================================================================
 *  instrument_play.php — サウンドシミュレーター（代表的な機種。下はギャラリーの楽器）
 * =====================================================================
 *  選ぶと全画面の演奏の画面（assets/instrument_room.js）が開く。一覧の動きは assets/instrument_gallery.js、音は assets/instrument_play.js。
 *  鳴らないもの（キーボードと、弦を張っていない楽器）は出さない。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/instrument_favorite.php';
require_once __DIR__ . '/lib/instrument_modules.php';
require_once __DIR__ . '/lib/instrument_shot.php';
$user = instrument_sound_open() ? require_login() : require_admin();

const PLAY_PRESETS = ['gt' => [0, 1, 2, 6, 5, 12, 3, [3, ['gtGuard' => 1, 'gtColor' => 2]], 9, 10], 'ba' => [0, 1, 2, 12]]; // 形の番号（face_instrument_meta.js の SHAPE_NAMES）。配列は [形, 標準と違う項目]。gtGuard 1 はジャガー、gtColor 2 はクリーム
const PLAY_STRINGLESS = 7; // Off の桁のうち、弦が張れなくなるもの（ペグ・ブリッジ・弦。instrument_stage.js の OFF）

$presets = [];
foreach (PLAY_PRESETS as $kind => $shapes) {
    foreach ($shapes as $shape) {
        [$shape, $parts] = (array)$shape + [1 => []];
        // parts は絵の保存名にも入るので、ジャズマスターとジャガーの絵は別に残る
        $presets[] = ['kind' => $kind, 'preset' => $shape, 'name' => '', 'memo' => '', 'stickers' => []] + ($parts ? ['parts' => $parts] : []);
    }
}
$mine = ($_GET['tab'] ?? '') === 'mine';
$editable = false; // メモと公開はギャラリーで変える
// 非公開の楽器が出るのはマイギャラリーだけ。本人の user_id はセッションから取る
$shared = $mine
    ? array_map(static fn(array $it): array => $it + ['name' => '', 'owner' => (int)$user['user_id']], instrument_favorite_list(db(), (int)$user['user_id']) ?? [])
    : instrument_gallery(db());
$shared = array_values(array_filter($shared, static fn(array $it): bool => $it['kind'] !== 'kb' && (($it['parts'][$it['kind'] . 'Off'] ?? 0) & PLAY_STRINGLESS) === 0));
$items = instrument_shot_attach([...$presets, ...$shared]);
$from = count($presets);

render_header('サウンドシミュレーター', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/instrument_sim.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/instrument_gallery.css') ?>">
<nav class="crumbs"><a href="tools?tab=game&amp;sub=instrument">ツール</a> / サウンドシミュレーター</nav>
<h1 class="display display--sm">サウンドシミュレーター</h1>

<ul class="igal-grid card" id="igal-list" aria-label="代表的な機種">
    <?php foreach ($presets as $i => $it): ?>
    <li>
        <button type="button" class="igal__open" data-index="<?= $i ?>">
            <img class="igal__img" data-shot="<?= $i ?>"<?php if (isset($items[$i]['shot'])): ?> src="<?= h($items[$i]['shot']) ?>"<?php endif; ?> alt="" width="360" height="480">
            <span class="igal__name" data-shape="<?= $i ?>"></span>
        </button>
    </li>
    <?php endforeach; ?>
</ul>

<nav class="tabs" id="gallery" aria-label="ギャラリーの切り替え">
    <a class="tab<?= $mine ? '' : ' is-active' ?>" href="instrument_play#gallery"<?= $mine ? '' : ' aria-current="page"' ?>>みんなのギャラリー</a>
    <a class="tab<?= $mine ? ' is-active' : '' ?>" href="instrument_play?tab=mine#gallery"<?= $mine ? ' aria-current="page"' : '' ?>>マイギャラリー</a>
</nav>
<?php if (!$shared): ?>
<div class="empty card"><p class="empty__title"><?= $mine ? 'お気に入りの楽器はまだありません' : '公開された楽器はまだありません' ?></p></div>
<?php endif; ?>
<div class="igal" id="igal" tabindex="0" role="region" aria-label="<?= $mine ? 'お気に入りの楽器' : '公開中の楽器' ?>" data-play<?= instrument_sound_attrs() ?> data-items="<?= h(json_encode($items, JSON_UNESCAPED_UNICODE)) ?>"<?= $shared ? '' : ' hidden' ?>>
    <ul class="igal__track">
        <?php foreach ($shared as $n => $it): $i = $from + $n; ?>
        <li class="igal__item">
            <button type="button" class="igal__open" data-index="<?= $i ?>">
                <img class="igal__img" data-shot="<?= $i ?>" <?php if (isset($items[$i]['shot'])): ?> src="<?= h($items[$i]['shot']) ?>"<?php endif; ?> alt="<?= h($mine ? 'お気に入りの楽器' : ($it['name'] === '' ? '楽器' : $it['name'] . 'の楽器')) ?>" width="360" height="480">
                <span class="igal__name"<?= $mine ? ' data-shape="' . $i . '"' : '' ?>><?= h($it['name']) ?></span>
                <span class="igal__memo muted small"><?= h($it['memo']) ?></span>
            </button>
        </li>
        <?php endforeach; ?>
    </ul>
</div>
<?php require __DIR__ . '/partials/instrument_view.php'; ?>
<?php render_footer();
