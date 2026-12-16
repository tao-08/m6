<?php
/**
 * =====================================================================
 *  api_yt_mp3.php?band=バンドID&video=動画ID — YouTube 自動投稿（scripts/yt_pipeline.py）が作った MP3 を、サーバーに置く
 * =====================================================================
 *  人が開くページではない。入口は api_yt_upload.php と同じ: POST だけ・合言葉（config.php の yt_upload.token）をヘッダー X-Upload-Token で受け取る。
 *  本文は MP3 のバイト列そのまま（multipart ではない。PHP のアップロードの上限に掛からない）。
 *  置いた先は storage/audio/<ID>.orig（lib/audio_store.php）。ID は動画 ID から決まるので、同じ動画を送り直すと同じファイルを上書きする
 *  → {"file_id": "loc_…", "name": "動画ID.mp3", "size": バイト数}。このあと api_yt_upload.php の "mp3" にそのまま渡す
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/youtube.php';
require_once __DIR__ . '/lib/drive_cache.php'; // drive_cache_derived（audio_store.php も読み込む）

const YT_MP3_MAX_FAILURES = 10;
const YT_MP3_TOKEN_MIN = 32;
const YT_MP3_MAX_BYTES = 1024 ** 3; // 1GB（160k なら数十時間ぶん。壊れた送信で一杯にしない）

$expected = (string)(config('yt_upload')['token'] ?? '');
if (!is_post() || strlen($expected) < YT_MP3_TOKEN_MIN || too_many_failures('#yt_upload', YT_MP3_MAX_FAILURES)) {
    error_page(404);
}
if (!hash_equals($expected, (string)($_SERVER['HTTP_X_UPLOAD_TOKEN'] ?? ''))) {
    record_failure('#yt_upload');
    error_page(404);
}
session_write_close();
@set_time_limit(0);
header('Content-Type: application/json; charset=utf-8');

$videoId = (string)($_GET['video'] ?? '');
youtube_video_id_valid($videoId) || fail(400, '動画が正しくありません');
$st = db()->prepare('SELECT 1 FROM band WHERE band_id = ?');
$st->execute([(int)($_GET['band'] ?? 0)]);
$st->fetchColumn() || fail(400, 'バンドがありません');

$id = 'loc_' . substr(sha1('yt|' . $videoId), 0, 24);
$dest = audio_orig_path($id);
if (!is_dir($dir = audio_store_dir())) {
    @mkdir($dir, 0775, true);
}
$in = fopen('php://input', 'rb');
$out = @fopen($dest . '.part', 'wb');
$out || fail(500, '保存できませんでした');
$n = (int)stream_copy_to_stream($in, $out, YT_MP3_MAX_BYTES + 1);
fclose($out);
if ($n <= 0 || $n > YT_MP3_MAX_BYTES || !rename($dest . '.part', $dest)) {
    @unlink($dest . '.part');
    fail(400, 'MP3 を受け取れませんでした');
}
foreach ([$dat = audio_store_dir() . '/' . $id . '.dat', ...drive_cache_derived($dat)] as $f) { // 前の中身の再生用コピーは作り直す
    @unlink($f);
}
api_ok(['file_id' => $id, 'name' => $videoId . '.mp3', 'size' => $n]);
