<?php
/**
 * =====================================================================
 *  api_playlist_import.php — プレイリストの曲を読み取る API（JSON を返す）。ログインしていれば誰でも
 * =====================================================================
 *  songs_edit.php の取り込み欄（assets/playlist_import.js）が fetch() で呼ぶ。読み取るだけで、保存はしない
 *  リクエスト（POST）:
 *    url=…        Spotify・Apple Music・YouTube Music のプレイリストのリンク
 *    images[]     LINE MUSIC など: スクリーンショット（AI が読む。1人1日の回数に数える）
 *  返事: {"songs": [{title, artist, track}]} / {"error": "..."}
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/playlist_import.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user();

if (!empty($_FILES['images'])) {
    $images = api_ai_images(); // 1枚10MB・AI_MAX_IMAGES 枚まで
    $images || fail(400, '画像がありません');
    claude_enabled() || fail(503, 'AI は設定されていません');
    api_ai_take($user);
    session_write_close(); // AI の返事は数十秒かかる。同じ人の別タブを待たせない
    $songs = playlist_from_images($images);
} else {
    $songs = playlist_from_url((string)($_POST['url'] ?? ''));
}
is_string($songs) && fail(502, $songs);
api_ok(['songs' => $songs]);
