<?php
/**
 * =====================================================================
 *  api_yt_video.php — フォームから YouTube に上げた動画のタイトル・概要欄・サムネイルを直す API（JSON を返す）
 * =====================================================================
 *  バンド編集のモーダル（band_edit.php・assets/app_ui.js の setupYtVideoEdit）から fetch() で呼ぶ。
 *  サイトは YouTube を操作できないので、yt_upload_video に入れて pending = 1 にするだけ。
 *  scripts/yt_pipeline.py が次の回（1時間ごと）に api_yt_upload.php で受け取って YouTube に反映する。
 *  直せるのはそのバンドのメンバーと幹部（lib/youtube.php の yt_video_can_edit）
 *
 *  リクエスト（POST, multipart/form-data。CSRF は X-CSRF-Token ヘッダー）:
 *    video_id=動画 ID  title=タイトル  description=概要欄  [thumb=画像ファイル]
 *  レスポンス: {"ok": true, "title": 保存したタイトル}   エラー: {"error": "..."}
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/youtube.php';
require_once __DIR__ . '/lib/live_image.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user();
$pdo = db();
$videoId = (string)($_POST['video_id'] ?? '');
youtube_video_id_valid($videoId) || fail(400, '動画が正しくありません');
$st = $pdo->prepare('SELECT band_id, title, thumb_file FROM yt_upload_video WHERE video_id = ?');
$st->execute([$videoId]);
$row = $st->fetch() ?: fail(404, '動画がありません');
yt_video_can_edit($pdo, $user, (int)$row['band_id']) || fail(403, 'このバンドのメンバーと幹部だけが編集できます');

$title = trim(str_replace(["\r", "\n"], ' ', (string)($_POST['title'] ?? '')));
$desc = str_replace("\r\n", "\n", (string)($_POST['description'] ?? ''));
$title !== '' || fail(400, 'タイトルを入力してください');
mb_strlen($title) <= 100 || fail(400, 'タイトルは100文字以内で入力してください');
strlen($desc) <= 4900 || fail(400, '概要欄が長すぎます');
preg_match('/[<>]/', $title . $desc) && fail(400, '< と > は使えません'); // YouTube が受け付けない

$thumb = null;
if (($_FILES['thumb']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
    try {
        $thumb = live_image_store($_FILES['thumb'])['file_name'];
    } catch (RuntimeException $e) {
        fail(400, $e->getMessage());
    }
}

$pdo->beginTransaction();
$pdo->prepare('UPDATE yt_upload_video SET title = ?, description = ?, thumb_file = COALESCE(?, thumb_file), pending = 1, edited_at = NOW() WHERE video_id = ?')
    ->execute([$title, $desc, $thumb, $videoId]);
$pdo->prepare('UPDATE band_drive_file SET title = ? WHERE video_id = ? AND (title IS NULL OR title = ?)') // 音源の名前も（バンド編集で別の名前にしていなければ）
    ->execute([$title, $videoId, $row['title']]);
$pdo->prepare('INSERT INTO youtube_title (video_id, title) VALUES (?, ?) ON DUPLICATE KEY UPDATE title = VALUES(title)')->execute([$videoId, $title]);
$pdo->commit();
if ($thumb !== null && $row['thumb_file'] !== null) { // まだ反映していない前のサムネイルは要らない
    live_image_unlink($row['thumb_file']);
}
api_ok(['ok' => true, 'title' => $title]);
