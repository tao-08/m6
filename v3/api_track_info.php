<?php
/**
 * =====================================================================
 *  api_track_info.php — 紐付けた曲1つの情報（JSON を返す）
 * =====================================================================
 *  セッティングシート（assets/setting_sheet.js）が、DB で紐付け済みの曲の「分数」（曲の長さ）を埋めるのに呼ぶ。
 *  曲の長さは DB に保存していないので、Spotify / iTunes に聞き直す。
 *
 *  リクエスト（GET）: ?key=spotify:xxxx
 *  レスポンス（JSON）: {"title": "...", "artist_name": "...", "artwork_url": "https://...", "duration": 秒 / null}
 *                     失敗したら {"error": "..."}
 *
 *  中身を読むだけで何も変えないので GET（CSRF 対策のトークンは要らない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/tracks.php';

header('Content-Type: application/json; charset=utf-8');

// API なのでログイン画面へのリダイレクトではなく、エラーの JSON を返す
require_once __DIR__ . '/lib/tabs.php';
if (current_user() === null && !guest_take('#g_trackinfo', 60)) { // 未ログインも使える（白紙のセッティングシート）。外部 API を使うので1時間あたりの回数制限つき
    fail(429, '検索が多すぎます。しばらくたってからもう一度お試しください');
}

// キーの形を確かめる（ブラウザから来た値は信用しない）
$key = album_parse_key($_GET['key'] ?? null);
if ($key === null) {
    fail(400, '曲の指定が正しくありません');
}

$t = track_lookup($key[0], $key[1]);
if ($t === null) {
    fail(502, '曲の情報を取得できませんでした'); // 502 = この先のサーバー（Spotify / iTunes）がうまく答えなかった
}

echo json_encode([
    'title'       => $t['title'],
    'artist_name' => $t['artist_name'],
    'artwork_url' => $t['artwork_url'],
    'duration'    => isset($t['duration_ms']) ? (int)round($t['duration_ms'] / 1000) : null,
], JSON_UNESCAPED_UNICODE);
