<?php
/**
 * instrument_sticker.php?id=番号 — 部員が追加したステッカーの画像を出す（ログインしている人だけ）
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/instrument_sticker.php';
require_login();
session_write_close(); // 一覧で何枚も同時に読むので、セッションの順番待ちをさせない

$st = db()->prepare('SELECT file_name FROM instrument_sticker WHERE sticker_id = ?');
$st->execute([(int)($_GET['id'] ?? 0)]);
$name = (string)$st->fetchColumn();
$path = INSTRUMENT_STICKER_DIR . '/' . $name;
if (!preg_match('/^[0-9a-f]{16}\.webp$/', $name) || !is_file($path)) {
    http_response_code(404);
    exit;
}
header('Content-Type: image/webp');
header('Content-Length: ' . filesize($path));
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, max-age=2592000, immutable'); // 画像は差し替えず消すだけ
readfile($path);
