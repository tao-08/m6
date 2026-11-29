<?php
/**
 * =====================================================================
 *  api_yt_drive.php — ドライブのフォルダの「動画ID.mp3」を、その動画を貼っているバンドに YouTube の区分でまとめて紐付ける API（JSON）。管理者だけ
 * =====================================================================
 *  setlist_jobs.php の「チャプター」タブのフォームが fetch() で呼ぶ（assets/app_admin.js の setupYtDrive）
 *  MP3 は scripts/takeout_to_mp3.ps1 で作り、「リンクを知っている全員」に共有したフォルダに置く
 *  リクエスト（POST, JSON）: {"url": "フォルダのリンク", "old": "編集前のフォルダ ID（編集のときだけ）"}
 *    old があれば、古いフォルダを解除してから新しいフォルダを紐付ける（URL の編集）
 *  返す: {"count": 紐付けた数, "folder": フォルダ ID, "name": フォルダ名か null, "unmatched": [{"name": ファイル名, "video_id": 動画 ID か null, "title": 動画のタイトルか null}, ...]}
 *    unmatched はバンドにもスペシャルコンテンツにも無い動画だけ。タイトルは youtube_title（無ければ oEmbed で取って保存）
 *  紐付けの解除: {"remove": "フォルダ ID"} → {"count": 外したファイルの数}（drive_remove_yt_folder）
 *  紐付けたフォルダは yt_drive_folder に残り、setlist_jobs.php のチャプタータブの下に並ぶ（migrations/158）
 *  名前は動画のタイトル（youtube_title。名前を付け直したものは触らない）。チャプターは動画と共有する（audio_chapters_to_video）
 *  もう紐付けてあるファイルは区分だけ直すので、何回押してもよい（バンドに YouTube を貼ってから押し直せば入る）
 *  エラー: {"error": "..."}（400 / 401 / 403 / 405 / 502）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/drive.php';

header('Content-Type: application/json; charset=utf-8');
api_user('is_admin', '管理者のみ使えます');

$body = api_body();
$body = is_array($body) ? $body : [];
$pdo = db();
if (isset($body['remove'])) {
    $remove = (string)$body['remove'];
    drive_id_valid($remove) || fail(400, 'フォルダが正しくありません');
    $pdo->beginTransaction();
    $n = drive_remove_yt_folder($pdo, $remove);
    $pdo->commit();
    api_ok(['count' => $n]);
}
$folderId = drive_folder_id((string)($body['url'] ?? '')) ?? fail(400, 'ドライブのフォルダのリンクを入れてください');
$old = (string)($body['old'] ?? '');
if ($old !== '' && !drive_id_valid($old)) {
    fail(400, 'フォルダが正しくありません');
}
try {
    $files = drive_folder_tree($folderId);
} catch (RuntimeException $e) {
    fail(502, $e->getMessage());
}
if (!$files) { // 共有していないフォルダは、エラーではなく空で返ってくる
    fail(400, 'フォルダの中を読めません。「リンクを知っている全員」に共有してください');
}
$bands = $pdo->query('SELECT band_id, youtube_url FROM band WHERE youtube_url IS NOT NULL')->fetchAll();
$videos = array_map(static fn($urls) => array_values(array_filter(array_map('youtube_video_id', $urls))), band_video_urls($pdo, $bands));
$match = drive_yt_match($files, $videos);
$pdo->beginTransaction();
if ($old !== '' && $old !== $folderId) { // 新しいフォルダを読めてから外す（読めなければ古いまま残る）
    drive_remove_yt_folder($pdo, $old);
}
try {
    $folderName = drive_folder_name($folderId);
} catch (RuntimeException) {
    $folderName = null; // 名前が取れなくても紐付けは続ける（一覧を開いたときに取り直す）
}
$pdo->prepare('INSERT INTO yt_drive_folder (folder_id, name) VALUES (?, ?) ON DUPLICATE KEY UPDATE name = COALESCE(VALUES(name), name)')->execute([$folderId, $folderName]);
foreach ($match['bands'] as $bandId => $list) {
    drive_add_yt($pdo, $bandId, $list, $folderId);
    audio_chapters_to_video($pdo, $bandId);
}
$pdo->commit();
@set_time_limit(0); // タイトルを初めて取るときは1本ずつ oEmbed に聞く
// 名前は動画のタイトルにする（ファイル名は「動画ID.mp3」）。名前を付け直したものはそのまま
$linked = array_merge([], ...array_values($match['bands']));
$linkedUrls = array_map(static fn($f) => youtube_watch_url($f['video_id']), $linked);
youtube_titles_fetch($pdo, $linkedUrls);
$titles = youtube_titles($pdo, $linkedUrls);
$setTitle = $pdo->prepare("UPDATE band_drive_file SET title = ? WHERE file_id = ? AND video_id = ? AND (title IS NULL OR title = '')");
foreach ($linked as $f) {
    if (isset($titles[$f['video_id']])) {
        $setTitle->execute([mb_substr($titles[$f['video_id']], 0, 100), $f['file_id'], $f['video_id']]);
    }
}
$special = []; // スペシャルコンテンツの動画 ID => true
foreach ($pdo->query('SELECT url FROM special_content WHERE url IS NOT NULL') as $r) {
    if (($v = youtube_video_id((string)$r['url'])) !== null) {
        $special[$v] = true;
    }
}
$miss = [];
foreach ($match['unmatched'] as $name) {
    $vid = preg_match('/^([A-Za-z0-9_-]{11})\.mp3$/i', $name, $m) ? $m[1] : null;
    if ($vid === null || !isset($special[$vid])) {
        $miss[] = ['name' => $name, 'video_id' => $vid];
    }
}
$urls = array_map(static fn($m) => youtube_watch_url($m['video_id']), array_filter($miss, static fn($m) => $m['video_id'] !== null));
youtube_titles_fetch($pdo, $urls);
$titles = youtube_titles($pdo, $urls);
$miss = array_map(static fn($m) => $m + ['title' => $titles[$m['video_id']] ?? null], $miss);
api_ok(['count' => array_sum(array_map('count', $match['bands'])), 'folder' => $folderId, 'name' => $folderName, 'unmatched' => $miss]);
