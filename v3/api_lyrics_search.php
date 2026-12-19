<?php
/**
 * api_lyrics_search.php — Geminiで歌詞フレーズから曲を検索（ログインしていれば誰でも）。
 *
 * 検索（lib/lyrics_search.php の lyrics_search）は時間がかかる（約15秒。サーバーは約15秒で応答を切る）うえ、
 * 画面の PHP で待つと Entry Processes（上限10）がふさがるので、ここでは順番待ちに積んで id を返すだけ。
 * cron の lib/cron_worker.php が検索し、画面は action=poll で結果を取りにくる。
 *   action なし … 検索を積む（q・artist）。{state: running, id}
 *   poll        … 結果を取りにくる（id）。終われば検索の結果をそのまま返して消す
 *   ping        … セットリスト編集ページが開いている印。開いている間は cron が1秒ごとに順番待ちを見る
 *   match       … 候補1曲を iTunes（無ければ Spotify）と照合する。候補の ▶・選択が押されたときだけ
 * 歌詞本文は回答・表示・保存しない。
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/lyrics_search.php';

header('Content-Type: application/json; charset=utf-8');
$user = api_user();

$body = api_body();
$action = is_array($body) && is_string($body['action'] ?? null) ? $body['action'] : '';
$q = trim(is_array($body) && is_string($body['q'] ?? null) ? $body['q'] : '');
$requestedArtist = trim(is_array($body) && is_string($body['artist'] ?? null) ? $body['artist'] : '');
$requestedArtist = mb_substr($requestedArtist, 0, 100, 'UTF-8');

if ($action === 'ping') {
    lyrics_touch_active();
    api_ok(['ok' => true]);
}
// 候補1曲を iTunes / Spotify と照合する（▶・選択を押したとき）
if ($action === 'match') {
    $title = trim(is_string($body['title'] ?? null) ? $body['title'] : '');
    $artist = trim(is_string($body['artist_name'] ?? null) ? $body['artist_name'] : '');
    if ($title === '' || $artist === '' || mb_strlen($title, 'UTF-8') > 200 || mb_strlen($artist, 'UTF-8') > 200) {
        fail(400, '曲の指定が正しくありません');
    }
    api_ok(['track' => lyrics_match($title, $artist, $requestedArtist)]);
}
if ($action === 'poll') {
    $id = is_string($body['id'] ?? null) ? $body['id'] : '';
    if (!preg_match('/^[0-9a-f]{32}$/', $id)) fail(400, '検索の指定が正しくありません');
    [$status, $out] = lyrics_job_poll($id);
    http_response_code($status);
    echo json_encode(api_hide_detail($out), JSON_UNESCAPED_UNICODE);
    exit;
}
if (mb_strlen($q, 'UTF-8') < 3 || mb_strlen($q, 'UTF-8') > 100) {
    fail(400, '検索語は3〜100文字で入力してください');
}
api_ai_take($user);
api_ok(['state' => 'running', 'id' => lyrics_job_queue($q, $requestedArtist)]);

/**
 * Gemini の候補1曲を iTunes（無ければ Spotify）で探し、曲名とアーティストの両方が合う曲を返す。無ければ null
 * オムニバスでなければ、フォームのアーティスト名で探す（Gemini が別名で返しても）。
 * 同じ曲が複数のアルバムにあれば、オリジナル盤に近い版 → 発売年が古い版 → 照合スコアが高い版。
 */
function lyrics_match(string $title, string $artist, string $requestedArtist): ?array
{
    $isRequested = $requestedArtist === '' || lyrics_similarity($artist, $requestedArtist) >= 65;
    $searchArtist = $isRequested && $requestedArtist !== '' ? $requestedArtist : $artist;
    $term = $title . ' ' . $searchArtist;
    $itunesDown = false;

    // Apple Music だけで配信の曲は iTunes Search API に出ないので、Spotify でも探す
    foreach (['itunes', 'spotify'] as $source) {
        $found = $source === 'itunes' ? itunes_search_tracks($term, 10) : (spotify_enabled() ? spotify_search_tracks($term, 10) : null);
        if ($source === 'itunes' && $found === null) $itunesDown = true;
        $best = null;
        foreach (is_array($found) ? $found : [] as $track) {
            if (!is_array($track) || (string)$track['track_id'] === '') continue;
            $titleScore = lyrics_similarity(song_title_core((string)$track['title'], (string)$track['artist_name']), song_title_core($title, $artist));
            $artistScore = 0;
            foreach (array_map('trim', explode(', ', (string)$track['artist_name'])) as $actualArtist) {
                $artistScore = max($artistScore, lyrics_similarity($actualArtist, $searchArtist));
            }
            if ($titleScore < 75 || $artistScore < 65) continue;
            $mainArtist = trim(explode(', ', (string)$track['artist_name'])[0]);
            $rank = [
                song_version_rank((string)($track['album_title'] ?? ''), (string)$track['title'], $mainArtist),
                isset($track['release_year']) ? (int)$track['release_year'] : 9999,
                -(int)round($titleScore * 0.65 + $artistScore * 0.35),
            ];
            if ($best === null || $rank < $best[0]) $best = [$rank, $track];
        }
        if ($best !== null) {
            $t = $best[1];
            return [
                'source' => $source,
                'track_id' => (string)$t['track_id'],
                'title' => $t['title'],
                'artist_name' => $t['artist_name'],
                'album_title' => $t['album_title'],
                'artwork_url' => $t['artwork_url'],
                'preview_url' => $t['preview_url'] ?? null,
            ];
        }
    }
    if ($itunesDown) {
        fail(502, 'iTunes に接続できませんでした: ' . itunes_why());
    }
    return null;
}
