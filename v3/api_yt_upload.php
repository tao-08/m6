<?php
/**
 * =====================================================================
 *  api_yt_upload.php — フォームで送られたライブ動画を YouTube に上げる処理（scripts/yt_pipeline.py）が呼ぶ API（JSON）
 * =====================================================================
 *  人が開くページではない。GitHub Actions（.github/workflows/yt_pipeline.yml）が30分ごとに呼ぶ。
 *  入口は backup_dump.php と同じ: POST だけ・合言葉（config.php の yt_upload.token）をヘッダー X-Upload-Token で受け取る。
 *    合言葉が無い・短い・違うときは 404。間違いが続いたら受け付けない
 *  リクエスト（POST, JSON）:
 *    {"band": id}                                     → {"band_name", "live_id", "live_name", "title": 動画タイトルの初期値（「9月 バンド名」）,
 *                                                       "playlist": 再生リスト ID か null（ライブの編集で貼った再生リストを先に。無ければ yt_playlist_id）, "setlist": [曲名…]（SE は除く）,
 *                                                       "edited": [サイトで直した動画 ID…]（セトリで概要欄を上書きしない）, "yt_playlist": live.yt_playlist_id}
 *    {"live": id, "playlist": "再生リスト ID"}          → live.yt_playlist_id に入れる（もう入っていれば変えない）。ライブのプレイリストのリンクが空なら、そこにも入れる→ {"playlist": 入っている ID}
 *      "replace": "前の ID" があれば、YouTube で消された前の ID と差し替える（リンクが前の ID ならそれも）
 *    {"band": id, "video_id": "動画 ID", "title": "動画のタイトル", "description": "概要欄",
 *     "mp3": {"file_id", "name", "size"}, "folder": "MP3 を置いたフォルダ ID"}
 *      → 動画をバンドの YouTube の後ろに足し（同じ動画が貼ってあれば足さない）、MP3 を YouTube の区分で紐付ける（api_yt_drive.php と同じ）→ {"ok": true}
 *      yt_upload_video にも入れる（バンド編集のモーダルで直せるようになる）
 *    {"edits": true}                                 → サイトで直して YouTube に反映待ちの動画 {"edits": [{"video_id", "title", "description", "thumb": bool, "edited_at"}…]}
 *    {"thumb": "動画 ID"}                             → 反映待ちのサムネイル {"jpeg": base64}
 *    {"applied": "動画 ID", "edited_at": "…"}          → 反映した。その後にまた直されていなければ反映待ちを外し、サムネイルのファイルを消す → {"ok": true}
 *  エラー: {"error": "..."}（400）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/drive.php';
require_once __DIR__ . '/lib/audio_store.php';
require_once __DIR__ . '/lib/youtube.php';
require_once __DIR__ . '/lib/live_image.php'; // サイトで直したサムネイルの置き場所

const YT_UPLOAD_MAX_FAILURES = 10;
const YT_UPLOAD_TOKEN_MIN = 32;

$expected = (string)(config('yt_upload')['token'] ?? '');
if (!is_post() || strlen($expected) < YT_UPLOAD_TOKEN_MIN || too_many_failures('#yt_upload', YT_UPLOAD_MAX_FAILURES)) {
    error_page(404);
}
if (!hash_equals($expected, (string)($_SERVER['HTTP_X_UPLOAD_TOKEN'] ?? ''))) {
    record_failure('#yt_upload');
    error_page(404);
}
session_write_close();
header('Content-Type: application/json; charset=utf-8');

$body = api_body();
$body = is_array($body) ? $body : [];
$pdo = db();

if (isset($body['edits'])) {
    $rows = $pdo->query('SELECT video_id, title, description, thumb_file IS NOT NULL AS thumb, edited_at FROM yt_upload_video WHERE pending = 1 ORDER BY edited_at')->fetchAll();
    api_ok(['edits' => array_map(static fn($r) => ['thumb' => (bool)$r['thumb']] + $r, $rows)]);
}
if (isset($body['thumb']) || isset($body['applied'])) {
    $vid = (string)($body['thumb'] ?? $body['applied']);
    youtube_video_id_valid($vid) || fail(400, '動画が正しくありません');
    $st = $pdo->prepare('SELECT thumb_file, edited_at FROM yt_upload_video WHERE video_id = ?');
    $st->execute([$vid]);
    $row = $st->fetch() ?: fail(400, '動画がありません');
    if (isset($body['thumb'])) {
        $path = LIVE_IMAGE_DIR . '/' . $row['thumb_file'];
        ($row['thumb_file'] !== null && is_file($path)) || fail(400, 'サムネイルがありません');
        api_ok(['jpeg' => base64_encode((string)file_get_contents($path))]);
    }
    $st = $pdo->prepare('UPDATE yt_upload_video SET pending = 0, thumb_file = NULL WHERE video_id = ? AND edited_at = ?');
    $st->execute([$vid, (string)($body['edited_at'] ?? '')]);
    if ($st->rowCount() > 0 && $row['thumb_file'] !== null) { // 反映のあいだに直されたときは、新しいほうを次の回に反映する
        live_image_unlink($row['thumb_file']);
    }
    api_ok(['ok' => true]);
}

if (isset($body['live'])) {
    $pid = (string)($body['playlist'] ?? '');
    preg_match('/^[A-Za-z0-9_-]{10,64}$/', $pid) || fail(400, '再生リストが正しくありません');
    $old = (string)($body['replace'] ?? '');
    if ($old !== '') {
        $pdo->prepare('UPDATE live SET yt_playlist_id = ? WHERE live_id = ? AND yt_playlist_id = ?')->execute([$pid, (int)$body['live'], $old]);
        $pdo->prepare('UPDATE live SET youtube_url = NULL WHERE live_id = ? AND youtube_url = ?')
            ->execute([(int)$body['live'], 'https://www.youtube.com/playlist?list=' . $old]);
    }
    $pdo->prepare('UPDATE live SET yt_playlist_id = ? WHERE live_id = ? AND yt_playlist_id IS NULL')->execute([$pid, (int)$body['live']]);
    $st = $pdo->prepare('SELECT yt_playlist_id FROM live WHERE live_id = ?');
    $st->execute([(int)$body['live']]);
    $pid = $st->fetchColumn() ?: fail(400, 'ライブがありません');
    // ライブの「YouTubeプレイリストのリンク」が空なら入れる（ライブのページに出て、動画をバンドに割り当てる画面も使える）
    $pdo->prepare("UPDATE live SET youtube_url = ? WHERE live_id = ? AND (youtube_url IS NULL OR youtube_url = '')")
        ->execute(['https://www.youtube.com/playlist?list=' . $pid, (int)$body['live']]);
    api_ok(['playlist' => $pid]);
}

$st = $pdo->prepare('SELECT b.band_id, b.name, b.youtube_url, l.live_id, l.name AS live_name, l.yt_playlist_id, l.yt_title, l.youtube_url AS live_url
    FROM band b JOIN live_day d ON d.live_day_id = b.live_day_id JOIN live l ON l.live_id = d.live_id WHERE b.band_id = ?');
$st->execute([(int)($body['band'] ?? 0)]);
$band = $st->fetch() ?: fail(400, 'バンドがありません');
$bandId = (int)$band['band_id'];

if (!isset($body['video_id'])) {
    $st = $pdo->prepare('SELECT title FROM song WHERE band_id = ? AND is_se = 0 ORDER BY track_no');
    $st->execute([$bandId]);
    $setlist = $st->fetchAll(PDO::FETCH_COLUMN);
    $st = $pdo->prepare('SELECT video_id FROM yt_upload_video WHERE band_id = ? AND edited_at IS NOT NULL');
    $st->execute([$bandId]);
    api_ok(['band_name' => $band['name'], 'live_id' => (int)$band['live_id'], 'live_name' => $band['live_name'],
        'title' => live_yt_title($band['yt_title'], $band['live_name']) . ' ' . $band['name'], 'playlist' => youtube_playlist_id((string)$band['live_url']) ?? $band['yt_playlist_id'],
        'setlist' => $setlist, 'edited' => $st->fetchAll(PDO::FETCH_COLUMN), 'yt_playlist' => $band['yt_playlist_id']]);
}

$videoId = (string)$body['video_id'];
youtube_video_id_valid($videoId) || fail(400, '動画が正しくありません');
$folder = (string)($body['folder'] ?? '');
$mp3 = is_array($body['mp3'] ?? null) ? $body['mp3'] : [];
drive_id_valid((string)($mp3['file_id'] ?? '')) || fail(400, 'MP3 が正しくありません');
$local = audio_is_local((string)$mp3['file_id']); // api_yt_mp3.php で置いた MP3（ドライブのフォルダは無い）
$local ? (is_file(audio_orig_path((string)$mp3['file_id'])) || fail(400, 'MP3 がありません')) : (drive_id_valid($folder) || fail(400, 'フォルダが正しくありません'));

$pdo->beginTransaction();
$urls = band_video_urls($pdo, [$band])[$bandId] ?? [];
if (!in_array($videoId, array_map('youtube_video_id', $urls), true)) { // 途中で止まってやり直したときに二重に貼らない
    $url = youtube_watch_url($videoId);
    if ($band['youtube_url'] === null) {
        $pdo->prepare('UPDATE band SET youtube_url = ? WHERE band_id = ?')->execute([$url, $bandId]);
    } else {
        $pdo->prepare('INSERT INTO band_video (band_id, sort_order, url)
            SELECT ?, COALESCE(MAX(sort_order), 0) + 1, ? FROM band_video WHERE band_id = ?')->execute([$bandId, $url, $bandId]);
    }
}
$title = trim((string)($body['title'] ?? ''));
if ($title !== '') {
    $pdo->prepare('INSERT IGNORE INTO youtube_title (video_id, title) VALUES (?, ?)')->execute([$videoId, mb_substr($title, 0, 200)]);
}
$pdo->prepare('INSERT IGNORE INTO yt_upload_video (video_id, band_id, title, description) VALUES (?, ?, ?, ?)')
    ->execute([$videoId, $bandId, mb_substr($title, 0, 100), (string)($body['description'] ?? '')]);
if (!$local) {
    $pdo->prepare('INSERT IGNORE INTO yt_drive_folder (folder_id) VALUES (?)')->execute([$folder]); // 名前は解析の状況を開いたときに入る（migrations/161）
}
drive_add_yt($pdo, $bandId, [[
    'file_id' => (string)$mp3['file_id'], 'name' => $videoId . '.mp3', 'mime_type' => 'audio/mpeg',
    'size' => isset($mp3['size']) ? (int)$mp3['size'] : null, 'video_id' => $videoId,
]], $local ? '' : $folder);
if ($title !== '') { // 音源の名前も動画のタイトルにする（ファイル名は「動画ID.mp3」）。バンド編集で付けた名前は変えない
    $pdo->prepare('UPDATE band_drive_file SET title = ? WHERE band_id = ? AND file_id = ? AND title IS NULL')
        ->execute([mb_substr($title, 0, 100), $bandId, (string)$mp3['file_id']]);
}
$pdo->commit();
api_ok(['ok' => true]);
