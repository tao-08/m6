<?php
/**
 * =====================================================================
 *  api_eat_search.php — おすすめ飲食店の「お店を探す」API（JSON を返す）
 * =====================================================================
 *  eat.php の投稿フォームの🔍から、assets/eat.js が呼ぶ。
 *
 *  リクエスト（POST・JSON）: {"q": "ラーメン", "campus": "駿河台"}
 *  レスポンス（JSON）: {"places": [{"id": Place ID, "name", "address", "km", "genre": 推測したジャンル / null}, ...]}
 *                     検索できなかったら {"error": "..."}
 *
 *  読むだけの API だが POST + CSRF にしている。
 *    Google の検索は回数で料金がかかるので、ほかのサイトに仕込まれたリンクやタグから勝手に呼ばれないようにする。
 *  ここで返した id は、投稿のときにサーバーが Google から取り直す（eat.php → eat_place_details）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/eat.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user(); // 401（未ログイン）→ 405（POST 以外）→ CSRF の順に確かめる

$body = api_body();
$q = is_array($body) ? mb_substr(trim((string)($body['q'] ?? '')), 0, 60) : '';
$campus = is_array($body) ? eat_campus((string)($body['campus'] ?? '')) : null;
if ($campus === null) {
    fail(400, 'キャンパスを選んでください');
}
if ($q === '') {
    api_ok(['places' => []]);
}
if (!eat_search_allowed()) {
    fail(429, '検索が多すぎます。しばらくたってからもう一度お試しください');
}
if (!user_take('#u_eats', (int)$user['user_id'], 60, 'HOUR')) {
    fail(429, '検索の回数が上限に達しました');
}
session_write_close(); // Google の応答を待つ間、同じ人のほかの画面を待たせない（回数の記録は上で済んでいる）

try {
    api_ok(['places' => eat_search($q, $campus)]);
} catch (RuntimeException $e) {
    fail(502, $e->getMessage());
}
