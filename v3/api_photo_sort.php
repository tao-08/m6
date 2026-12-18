<?php
/**
 * api_photo_sort.php — 振り分けた写真を1枚、バンドかライブの添付画像に足す（assets/photo_sort.js から）
 *   POST band_id か live_id, images[]（1枚）。CSRF は X-CSRF-Token ヘッダー。ログインしていれば誰でも（band_edit.php・live_edit.php と同じ）
 *   {"ok":true} / {"error":"..."}
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/attach_image.php';

header('Content-Type: application/json; charset=utf-8');
$user = api_user();
$pdo = db();
$bandId = (int)($_POST['band_id'] ?? 0);
$liveId = (int)($_POST['live_id'] ?? 0); // あればライブの画像
$uploads = live_image_uploads($_FILES['images'] ?? null);
if (count($uploads) !== 1) {
    fail(400, '画像を選んでください');
}

$newFiles = [];
try {
    $pdo->beginTransaction();
    // バンド・ライブの行を押さえて、同時に送られても上限を超えないようにする
    $st = $pdo->prepare($liveId ? 'SELECT 1 FROM live WHERE live_id = ? FOR UPDATE' : 'SELECT 1 FROM band WHERE band_id = ? FOR UPDATE');
    $st->execute([$liveId ?: $bandId]);
    if (!$st->fetchColumn()) {
        throw new RuntimeException($liveId ? 'ライブが見つかりません' : 'バンドが見つかりません');
    }
    $max = $liveId ? LIVE_IMAGE_MAX : ATTACH_KINDS['band']['max'];
    $current = $liveId ? (live_images($pdo, [$liveId])[$liveId] ?? []) : (attach_images($pdo, 'band', [$bandId])[$bandId] ?? []);
    if (count($current) >= $max) {
        throw new RuntimeException('画像は ' . $max . ' 枚までです');
    }
    if ($liveId) {
        $saved = live_image_store($uploads[0]);
        $newFiles[] = $saved['file_name'];
        $order = $current ? max(array_column($current, 'sort_order')) : 0;
        $pdo->prepare('INSERT INTO live_image (live_id, file_name, taken_at, sort_order) VALUES (?, ?, ?, ?)')
            ->execute([$liveId, $saved['file_name'], $saved['taken_at'], $order + 1]);
    } else {
        attach_add($pdo, 'band', $bandId, $uploads, (int)$user['user_id'], $newFiles);
    }
    $pdo->commit();
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    array_map('live_image_unlink', $newFiles);
    if ($e instanceof RuntimeException && !$e instanceof PDOException) {
        fail(400, $e->getMessage());
    }
    error_log((string)$e);
    fail(500, '画像を保存できませんでした');
}
api_ok(['ok' => true]);
