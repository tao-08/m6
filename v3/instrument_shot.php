<?php
/** instrument_shot?v=版&k=名前 — 楽器の一覧の絵を出す（ログインしている人だけ） */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/instrument_shot.php';
require_login();
session_write_close(); // 一覧で何枚も同時に読むので、セッションの順番待ちをさせない

[$v, $k] = [$_GET['v'] ?? '', $_GET['k'] ?? ''];
if (!is_string($v) || !is_string($k) || !preg_match('/^[0-9a-f]{12}$/', $v) || !preg_match('/^[0-9a-f]{40}$/', $k)
    || !is_file($path = INSTRUMENT_SHOT_DIR . "/$v/$k.png")) {
    http_response_code(404);
    exit;
}
header('Content-Type: image/png');
header('Content-Length: ' . filesize($path));
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, max-age=2592000, immutable'); // 版が変わると URL が変わる
readfile($path);
