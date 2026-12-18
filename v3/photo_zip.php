<?php
/**
 * photo_zip.php — 選んだライブの画像・バンドの画像を ZIP で落とす（photo_sort.php のダウンロードから）
 *   POST ids=画像ID をカンマ区切り（ライブの画像は l12 の形）、folders=1 なら「ライブ/日程/バンド」のフォルダに分ける（無ければファイル名に並べる）
 *   PDF は入れない。ログインしていれば誰でも（画像を見られる人 = attach_image.php と同じ）
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/live_image.php';
require_once __DIR__ . '/lib/zip.php';
require_login();
if (!is_post()) {
    not_found_page('画像がありません');
}
verify_csrf();

$ids = ['' => [], 'l' => []];
foreach (explode(',', (string)($_POST['ids'] ?? '')) as $v) {
    if (preg_match('/^(l?)([1-9]\d*)$/', $v, $m)) {
        $ids[$m[1]][] = (int)$m[2];
    }
}
$in = static fn(array $a): string => implode(',', array_fill(0, count($a), '?'));
$rows = [];
if ($ids['l']) {
    $st = db()->prepare("SELECT i.file_name, l.name AS live_name, l.live_id, l.fiscal_year
        FROM live_image i
        JOIN live l ON l.live_id = i.live_id
        WHERE i.image_id IN (" . $in($ids['l']) . ") AND i.file_name LIKE '%.jpg'
        ORDER BY l.live_id, i.sort_order, i.image_id");
    $st->execute($ids['l']);
    $rows = $st->fetchAll();
}
if ($ids['']) {
    $st = db()->prepare("SELECT b.play_order, b.name, i.file_name, l.name AS live_name, l.live_id, l.fiscal_year, d.label
        FROM band_image i
        JOIN band b ON b.band_id = i.band_id
        JOIN live_day d ON d.live_day_id = b.live_day_id
        JOIN live l ON l.live_id = d.live_id
        WHERE i.image_id IN (" . $in($ids['']) . ") AND i.file_name LIKE '%.jpg'
        ORDER BY d.held_on, d.live_day_id, b.play_order, i.sort_order, i.image_id");
    $st->execute($ids['']);
    $rows = array_merge($rows, $st->fetchAll());
}
if (!$rows) {
    not_found_page('画像がありません');
}

// ファイル名に使えない文字は _ にする
$safe = static fn(string $s): string => trim((string)preg_replace('/[\\\\\/:*?"<>|\x00-\x1F]+/u', '_', $s), ' .');
$sep = empty($_POST['folders']) ? '_' : '/';
// 同じ名前のライブ（年度違い）を一緒に選んだときは、混ざらないように年度を付ける
$lives = [];
foreach ($rows as $r) {
    $lives[$r['live_name']][$r['live_id']] = true;
}
foreach ($rows as &$r) {
    if (count($lives[$r['live_name']]) > 1) {
        $r['live_name'] = fmt_year($r['fiscal_year']) . ' ' . $r['live_name'];
    }
}
unset($r);
$files = [];
$count = [];
$bytes = 0;
foreach ($rows as $r) {
    $dir = implode($sep, isset($r['play_order']) // 無ければライブの画像
        ? [$safe($r['live_name']), $safe($r['label']), sprintf('%02d %s', $r['play_order'], $safe($r['name']))]
        : [$safe($r['live_name'])]); // ライブの画像はライブのフォルダ直下
    $count[$dir] = ($count[$dir] ?? 0) + 1;
    $path = LIVE_IMAGE_DIR . '/' . basename($r['file_name']);
    $bytes += (int)@filesize($path);
    $files[$dir . $sep . sprintf('%02d.jpg', $count[$dir])] = $path;
}
if ($bytes > 3_900_000_000 || count($files) > 60000) { // zip_stream の上限（lib/zip.php）
    not_found_page('一度に選べる量を超えています');
}

session_write_close(); // 長いダウンロードのあいだ、ほかのページを待たせない
@set_time_limit(0);
while (ob_get_level()) {
    ob_end_clean();
}
header('Content-Type: application/zip');
header('Content-Disposition: attachment; filename="photos.zip"');
zip_stream($files, static function (string $chunk): void {
    echo $chunk;
    flush();
});
