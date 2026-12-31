<?php
/**
 * instrument_thumb?v=版&k=名前 — 楽器シミュレーターの見本を出す（ログインしている人だけ）。
 * k が無ければ、いまの版で残してある名前の一覧を JSON で出す
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/instrument_shot.php';
require_login();
session_write_close(); // 一覧で何枚も同時に読むので、セッションの順番待ちをさせない

[$v, $k] = [$_GET['v'] ?? '', $_GET['k'] ?? null];
if ($k === null) {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($v === instrument_shot_version() ? instrument_thumb_keys() : []);
    exit;
}
if (!is_string($v) || !is_string($k) || !preg_match('/^[0-9a-f]{12}$/', $v) || !preg_match('/^[0-9a-f]{32}$/', $k)
    || !is_file($path = INSTRUMENT_THUMB_DIR . "/$v/$k.png")) {
    http_response_code(404);
    exit;
}
header('Content-Type: image/png');
header('Content-Length: ' . filesize($path));
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, max-age=2592000, immutable'); // 版が変わると URL が変わる
readfile($path);
