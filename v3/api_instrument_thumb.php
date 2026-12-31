<?php
/**
 * api_instrument_thumb.php — 端末で描いたシミュレーターの見本を残す（POST, multipart: v, key, image = PNG）→ {} / {"error": "..."}
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/instrument_shot.php';

header('Content-Type: application/json; charset=utf-8');

api_user(); // 未ログイン・POST 以外・CSRF 不一致はここで JSON のエラーを返して終わる
try {
    instrument_thumb_save($_POST['v'] ?? null, $_POST['key'] ?? null, $_FILES['image'] ?? null);
} catch (RuntimeException $e) {
    fail(400, $e->getMessage());
}
api_ok([]);
