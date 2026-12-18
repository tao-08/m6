<?php
/**
 * =====================================================================
 *  api_playlist_import.php — プレイリストの曲を読み取る API（JSON を返す）。ログインしていれば誰でも
 * =====================================================================
 *  songs_edit.php の取り込み欄（assets/playlist_import.js）が fetch() で呼ぶ。読み取るだけで、保存はしない
 *  リクエスト（POST）:
 *    url=…        Spotify・Apple Music・YouTube Music のプレイリストのリンク
 *    spotify=ID   Spotify にログイン済みのとき、選んだ自分のプレイリスト
 *    list=1       Spotify にログイン済みのとき、自分のプレイリストの一覧
 *    images[]     LINE MUSIC など: スクリーンショット（AI が読む。1人1日の回数に数える）
 *  返事: {"songs": [{title, artist, track}]} / {"playlists": [{id, name}]} / {"error": "..."}
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/playlist_import.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user();
$token = spotify_user_token();

if (!empty($_POST['list']) || !empty($_POST['spotify'])) {
    $token !== null || fail(401, 'Spotify にログインしてください');
}
if (!empty($_POST['list'])) {
    $res = album_http('https://api.spotify.com/v1/me/playlists?limit=50', ['Authorization: Bearer ' . $token], null, null, 15);
    is_array($res['json']['items'] ?? null) || fail(502, 'プレイリストを取得できませんでした');
    api_ok(['playlists' => array_values(array_map(
        static fn($p) => ['id' => (string)$p['id'], 'name' => (string)($p['name'] ?? '')],
        array_filter($res['json']['items'], static fn($p) => is_array($p) && spotify_valid_id((string)($p['id'] ?? '')))
    ))]);
}

if (!empty($_FILES['images'])) {
    $images = api_ai_images(); // 1枚10MB・AI_MAX_IMAGES 枚まで
    $images || fail(400, '画像がありません');
    claude_enabled() || fail(503, 'AI は設定されていません');
    api_ai_take($user);
    session_write_close(); // AI の返事は数十秒かかる。同じ人の別タブを待たせない
    $songs = playlist_from_images($images);
} elseif (!empty($_POST['spotify'])) {
    $id = (string)$_POST['spotify'];
    spotify_valid_id($id) || fail(400, 'プレイリストが正しくありません');
    $songs = playlist_spotify_api($id, $token) ?? '読み取れませんでした';
} else {
    $songs = playlist_from_url((string)($_POST['url'] ?? ''), $token);
}
is_string($songs) && fail(502, $songs);
api_ok(['songs' => $songs]);
