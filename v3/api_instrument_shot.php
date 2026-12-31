<?php
/**
 * api_instrument_shot.php — 端末で描いた楽器の一覧の絵を残す（POST, multipart: key, image = PNG）→ {} / {"error": "..."}
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/instrument_shot.php';

header('Content-Type: application/json; charset=utf-8');

api_user(); // 未ログイン・POST 以外・CSRF 不一致はここで JSON のエラーを返して終わる
try {
    instrument_shot_save($_POST['key'] ?? null, $_FILES['image'] ?? null);
} catch (RuntimeException $e) {
    fail(400, $e->getMessage());
}
api_ok([]);
