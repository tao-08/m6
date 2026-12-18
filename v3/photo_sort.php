<?php
/**
 * =====================================================================
 *  photo_sort.php — 写真を撮影時刻からバンドに振り分けてアップロードする（ライブの画像にも手で分けられる）
 * =====================================================================
 *    photo_sort.php?live=ライブID … そのライブの日程から選ぶ（ライブページから）
 *    photo_sort.php               … 撮影日と開催日が同じ日程を選ぶ（ツールから）
 *
 *  撮影時刻の読み取り・振り分けはブラウザ（assets/photo_sort.js）。残す写真だけを api_photo_sort.php に1枚ずつ送る。
 *  ここは表示するだけ（POST を受けない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/attach_image.php';
$user = require_login();

$liveId = (int)($_GET['live'] ?? 0);
$st = db()->prepare('SELECT d.live_day_id, d.label, d.held_on, l.live_id, l.name AS live_name, b.band_id, b.name, b.start_time, b.end_time,
        (SELECT COUNT(*) FROM band_image i WHERE i.band_id = b.band_id) AS images,
        (SELECT COUNT(*) FROM live_image x WHERE x.live_id = l.live_id) AS live_images
    FROM live_day d
    JOIN live l ON l.live_id = d.live_id
    JOIN band b ON b.live_day_id = d.live_day_id' . ($liveId ? ' WHERE d.live_id = ?' : '') . '
    ORDER BY d.held_on DESC, d.live_day_id, b.play_order');
$st->execute($liveId ? [$liveId] : []);
$rows = $st->fetchAll();

// バンドごとの楽器とメンバー（ライブページと同じ並び）
$st = db()->prepare('SELECT bm.band_id, m.member_id, m.name, bm.instrument_id, i.short_name, i.name AS instrument_name, i.sort_order
    FROM band_member bm
    JOIN member m ON m.member_id = bm.member_id
    JOIN instrument i ON i.instrument_id = bm.instrument_id' . ($liveId ? '
    JOIN band b ON b.band_id = bm.band_id
    JOIN live_day d ON d.live_day_id = b.live_day_id
    WHERE d.live_id = ?' : '') . '
    ORDER BY i.sort_order, m.name');
$st->execute($liveId ? [$liveId] : []);
$members = [];
foreach ($st as $m) {
    $members[(int)$m['band_id']][] = $m;
}
// メンバーのリンクは別のタブで開く（同じタブだと、選んだ写真が消える）
$lineup = static fn(int $bandId): string => isset($members[$bandId])
    ? str_replace('<a ', '<a target="_blank" ', lineup_html(lineup_by_part($members[$bandId]), $user['member_id'])) : '';

$days = [];
foreach ($rows as $r) {
    $id = (int)$r['live_day_id'];
    $days[$id] ??= ['id' => $id, 'date' => $r['held_on'], 'label' => $r['live_name'] . ' ' . $r['label'], 'dayLabel' => $r['label'],
        'live' => (int)$r['live_id'], 'liveImages' => (int)$r['live_images'], 'bands' => []];
    $days[$id]['bands'][] = ['id' => (int)$r['band_id'], 'name' => $r['name'], 'start' => $r['start_time'], 'end' => $r['end_time'], 'images' => (int)$r['images'],
        'lineup' => $lineup((int)$r['band_id'])];
}
if ($liveId && !$days) {
    not_found_page('バンドが登録されていません');
}
// ダウンロードできる画像: ライブ → ライブの画像・バンド → 写真。ids はライブの画像だけ頭に l（番号が別の表なので）
$st = db()->prepare("SELECT i.image_id, b.band_id, b.name, l.live_id, l.name AS live_name, d.label, d.held_on
    FROM band_image i
    JOIN band b ON b.band_id = i.band_id
    JOIN live_day d ON d.live_day_id = b.live_day_id
    JOIN live l ON l.live_id = d.live_id
    WHERE i.file_name LIKE '%.jpg'" . ($liveId ? ' AND d.live_id = ?' : '') . '
    ORDER BY d.held_on DESC, l.live_id, d.live_day_id, b.play_order, i.sort_order, i.image_id');
$st->execute($liveId ? [$liveId] : []);
$bandRows = $st->fetchAll();
$st = db()->prepare("SELECT i.image_id, l.live_id, l.name AS live_name,
        (SELECT MAX(d.held_on) FROM live_day d WHERE d.live_id = l.live_id) AS held_on
    FROM live_image i
    JOIN live l ON l.live_id = i.live_id
    WHERE i.file_name LIKE '%.jpg'" . ($liveId ? ' AND i.live_id = ?' : '') . '
    ORDER BY i.sort_order, i.image_id');
$st->execute($liveId ? [$liveId] : []);
$downloads = [];
foreach ($st as $r) { // ライブの画像は、バンドより先に並べる
    $downloads[(int)$r['live_id']] ??= ['name' => $r['live_name'], 'date' => $r['held_on'], 'groups' => [0 => ['name' => 'ライブの画像', 'src' => 'live_image?', 'prefix' => 'l']]];
    $downloads[(int)$r['live_id']]['groups'][0]['images'][] = (int)$r['image_id'];
}
foreach ($bandRows as $r) {
    $downloads[(int)$r['live_id']] ??= ['name' => $r['live_name'], 'date' => $r['held_on'], 'groups' => []];
    $downloads[(int)$r['live_id']]['groups'][(int)$r['band_id']] ??= ['name' => $r['label'] . ' ' . $r['name'], 'src' => 'attach_image?k=band&', 'prefix' => ''];
    $downloads[(int)$r['live_id']]['groups'][(int)$r['band_id']]['images'][] = (int)$r['image_id'];
}
uasort($downloads, static fn($a, $b) => strcmp((string)$b['date'], (string)$a['date']));

render_header('写真の振り分け', $liveId ? 'lives' : 'tools');
?>
<nav class="crumbs"><?php if ($liveId): ?><a href="live?id=<?= $liveId ?>">ライブ</a><?php else: ?><a href="tools">ツール</a><?php endif; ?><span>/</span>写真の振り分け</nav>
<h1 class="display display--sm">写真の振り分け</h1>
<div class="photo-sort" data-photo-sort data-max="<?= (int)ATTACH_KINDS['band']['max'] ?>" data-live-max="<?= LIVE_IMAGE_MAX ?>">
    <label class="btn">
        <?= icon('add_photo_alternate') ?> <span>写真を選ぶ</span>
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden data-ps-files>
    </label>
    <p class="muted small" data-ps-note role="status"></p>
    <div data-ps-result></div>
    <button type="button" class="btn" data-ps-send hidden><?= icon('upload') ?> <span>アップロード</span></button>
</div>
<?php if ($downloads): ?>
<details class="photo-fold" data-fold>
<summary><h2><?= icon('download') ?> ダウンロード<?= icon('expand_more', 'photo-fold__caret') ?></h2></summary>
<div data-fold-body>
<form class="photo-dl" method="post" action="photo_zip" target="_blank" data-photo-dl>
    <?= csrf_field() ?>
    <input type="hidden" name="ids" data-dl-ids>
    <?php foreach ($downloads as $live): ?>
        <details class="photo-fold" data-fold data-dl-group>
            <summary><input type="checkbox" data-dl-all aria-label="<?= h($live['name']) ?>"> <?= h($live['name']) ?><?= icon('expand_more', 'photo-fold__caret') ?></summary>
            <div data-fold-body>
            <?php foreach ($live['groups'] as $group): ?>
                <details class="photo-fold" data-fold data-dl-group>
                    <summary><input type="checkbox" data-dl-all aria-label="<?= h($group['name']) ?>"> <?= h($group['name']) ?> <span class="muted small"><?= count($group['images']) ?>枚</span><?= icon('expand_more', 'photo-fold__caret') ?></summary>
                    <div data-fold-body>
                    <ul class="photo-sort__list">
                        <?php foreach ($group['images'] as $id): ?>
                            <li class="photo-sort__item"><label><img src="<?= h($group['src']) ?>id=<?= $id ?>&amp;t=1" data-full="<?= h($group['src']) ?>id=<?= $id ?>" alt="" loading="lazy"><input type="checkbox" value="<?= $group['prefix'] . $id ?>" data-dl-photo aria-label="ダウンロードする"><button type="button" class="ps-zoom-btn" aria-label="拡大"><?= icon('zoom_in') ?></button></label></li>
                        <?php endforeach; ?>
                    </ul>
                    </div>
                </details>
            <?php endforeach; ?>
            </div>
        </details>
    <?php endforeach; ?>
    <p>
        <label><input type="checkbox" name="folders" value="1" checked> フォルダに分ける</label>
        <button type="submit" class="btn" disabled data-dl-send><?= icon('download') ?> <span data-dl-count>ダウンロード</span></button>
    </p>
</form>
</div>
</details>
<?php endif; ?>
<script type="application/json" data-ps-days><?= json_encode(array_values($days), JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<script src="<?= asset_url('assets/photo_sort.js') ?>" defer></script>
<?php render_footer();
