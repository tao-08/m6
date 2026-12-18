<?php
/**
 * =====================================================================
 *  lib/playlist_import.php — 音楽アプリのプレイリストから曲を読み取る（songs_edit.php の取り込み欄）
 * =====================================================================
 *  どれも「曲名・アーティスト・（Spotify だけ）曲の ID」の配列を返す。戻り値の1曲 = ['title', 'artist', 'track']（track = 'spotify:ID' か null）
 *    Spotify       公開: 埋め込みページ（ログイン不要）。ログイン済み: API（非公開のプレイリストも読める）
 *    Apple Music   共有ページに入っている JSON-LD（公式 API は有料の開発者契約が要るため使わない）
 *    YouTube Music プレイリストの ID から YouTube のページを読む（music.youtube.com は中身が空の殻なので使えない）
 *    LINE MUSIC    ページが JavaScript で作られ、公開 API も無いので、スクショを AI に読ませる（playlist_from_images）
 *  ★ Spotify の埋め込み・Apple Music・YouTube は公式 API ではなくページの中身を読む。向こうの画面が変わると読めなくなる
 *    （そのときは null を返す → 画面が「読み取れませんでした」と出す）
 * =====================================================================
 */
declare(strict_types=1);
require_once __DIR__ . '/albums.php';
require_once __DIR__ . '/import/ai_reader.php'; // 画像の縮小（ai_prepare_image）と claude_json

const PLAYLIST_MAX = 15; // 曲は15曲まで（songs_edit.php の保存と同じ上限）

/** プレイリストの URL → [アプリ, ID（Apple Music はページのパス）]。対応していない URL は null */
function playlist_parse_url(string $url): ?array
{
    $p = parse_url(trim($url));
    if (!is_array($p) || ($p['scheme'] ?? '') !== 'https') {
        return null;
    }
    $host = strtolower((string)($p['host'] ?? ''));
    $path = (string)($p['path'] ?? '');
    parse_str((string)($p['query'] ?? ''), $q);
    if ($host === 'open.spotify.com' && preg_match('~/playlist/([0-9A-Za-z]{22})$~', $path, $m)) {
        return ['spotify', $m[1]];
    }
    if ($host === 'music.apple.com' && preg_match('~^/[a-z]{2}/playlist/(?:[^/]+/)?pl\.[\w.-]+$~', $path)) {
        return ['apple_music', $path];
    }
    $list = (string)($q['list'] ?? '');
    if (in_array($host, ['music.youtube.com', 'www.youtube.com', 'youtube.com', 'm.youtube.com'], true)
        && in_array($path, ['/playlist', '/watch'], true) && preg_match('/^[\w-]{10,64}$/', $list)) {
        return ['youtube_music', $list];
    }
    return null;
}

/** 1曲分に整える（曲名は100文字まで）。曲名が空なら null */
function playlist_song(mixed $title, mixed $artist = '', ?string $track = null): ?array
{
    $title = trim((string)$title);
    return $title === '' ? null : ['title' => mb_substr($title, 0, 100), 'artist' => trim((string)$artist), 'track' => $track];
}

/** ページの HTML を取る。取れなければ null（ブラウザのふりをしないと別のページが返るサービスがある） */
function playlist_http(string $url, array $headers = []): ?string
{
    $res = album_http($url, array_merge(['Accept-Language: ja'], $headers), null, 'Mozilla/5.0', 20);
    return $res !== null && $res['status'] === 200 && is_string($res['body'] ?? null) ? $res['body'] : null;
}

/** Spotify: ログインしていなくても読める埋め込みページ。公開のプレイリストだけ */
function playlist_spotify_embed(string $id): ?array
{
    $html = playlist_http('https://open.spotify.com/embed/playlist/' . $id);
    if ($html === null || !preg_match('~<script id="__NEXT_DATA__"[^>]*>(.*?)</script>~s', $html, $m)) {
        return null;
    }
    $list = json_decode($m[1], true)['props']['pageProps']['state']['data']['entity']['trackList'] ?? null;
    if (!is_array($list)) {
        return null;
    }
    $songs = [];
    foreach ($list as $t) {
        $uri = (string)($t['uri'] ?? '');
        $songs[] = playlist_song($t['title'] ?? '', $t['subtitle'] ?? '', preg_match('/^spotify:track:([0-9A-Za-z]{22})$/', $uri, $m2) ? 'spotify:' . $m2[1] : null);
    }
    return array_slice(array_values(array_filter($songs)), 0, PLAYLIST_MAX);
}

/** Spotify: ログイン済みの人の API。非公開のプレイリストも読める（2026年2月に tracks → items に名前が変わり、中身は item.track でなく item.item） */
function playlist_spotify_api(string $id, string $token): ?array
{
    $res = album_http('https://api.spotify.com/v1/playlists/' . $id . '/items?' . http_build_query(['limit' => 50, 'market' => SPOTIFY_MARKET]), ['Authorization: Bearer ' . $token], null, null, 15);
    if ($res === null || $res['status'] !== 200 || !is_array($res['json']['items'] ?? null)) {
        return null;
    }
    $songs = [];
    foreach ($res['json']['items'] as $it) {
        $t = is_array($it) ? ($it['item'] ?? $it['track'] ?? null) : null;
        if (!is_array($t) || ($t['type'] ?? 'track') !== 'track') {
            continue; // ポッドキャストなど
        }
        $artists = array_filter(array_map(static fn($a) => is_array($a) ? (string)($a['name'] ?? '') : '', (array)($t['artists'] ?? [])));
        $songs[] = playlist_song($t['name'] ?? '', implode(', ', $artists), spotify_valid_id((string)($t['id'] ?? '')) ? 'spotify:' . $t['id'] : null);
    }
    return array_slice(array_values(array_filter($songs)), 0, PLAYLIST_MAX);
}

/** Apple Music: 共有ページの JSON-LD（MusicPlaylist.track）。曲ごとのアーティストは入っていない */
function playlist_apple(string $path): ?array
{
    $html = playlist_http('https://music.apple.com' . $path);
    if ($html === null || !preg_match('~<script[^>]*ld\+json[^>]*>(.*?)</script>~s', $html, $m)) {
        return null;
    }
    $tracks = json_decode($m[1], true)['track'] ?? null;
    if (!is_array($tracks)) {
        return null;
    }
    $songs = array_map(static fn($t) => is_array($t) ? playlist_song($t['name'] ?? '') : null, $tracks);
    return array_slice(array_values(array_filter($songs)), 0, PLAYLIST_MAX);
}

/**
 * YouTube Music: プレイリストの ID から YouTube のページを読む。曲名は動画のタイトル、アーティストは投稿者名（「○○ - Topic」の Topic は外す）
 *   shortcut: 一般の動画の「歌手 - 曲名 (Official MV)」は整えない。保存前の確認画面で直してもらう
 */
function playlist_youtube(string $listId): ?array
{
    $html = playlist_http('https://www.youtube.com/playlist?list=' . $listId);
    // 2MB を超えるページなので、正規表現ではなく位置で切り出す（pcre.backtrack_limit に当たって読めないことがある）
    $from = $html === null ? false : strpos($html, 'ytInitialData = ');
    $to = $from === false ? false : strpos($html, '</script>', $from);
    if ($to === false) {
        return null;
    }
    $data = json_decode(rtrim(substr($html, $from + 16, $to - $from - 16), "; \n\r\t"), true);
    if (!is_array($data)) {
        return null;
    }
    $songs = [];
    $walk = static function (mixed $node) use (&$walk, &$songs): void {
        if (!is_array($node)) {
            return;
        }
        if (isset($node['lockupMetadataViewModel']['title']['content'])) {
            $md = $node['lockupMetadataViewModel'];
            $by = null;
            $meta = (array)($md['metadata'] ?? []); // array_walk_recursive は式でなく変数を渡す
            array_walk_recursive($meta, static function ($v, $k) use (&$by): void {
                if ($by === null && $k === 'content' && is_string($v)) {
                    $by = $v; // 最初の文字列 = 投稿者名
                }
            });
            $songs[] = playlist_song($md['title']['content'], preg_replace('/ - Topic$/', '', (string)$by));
        }
        foreach ($node as $child) {
            $walk($child);
        }
    };
    $walk($data);
    return array_slice(array_values(array_filter($songs)), 0, PLAYLIST_MAX);
}

/** URL から曲を読む。戻り値: 曲の配列 / 読めなければ文言（画面にそのまま出す） */
function playlist_from_url(string $url, ?string $spotifyToken): array|string
{
    $parsed = playlist_parse_url($url);
    if ($parsed === null) {
        return 'Spotify・Apple Music・YouTube Music のプレイリストのリンクを貼ってください';
    }
    [$app, $id] = $parsed;
    $songs = match ($app) {
        'spotify' => ($spotifyToken !== null ? playlist_spotify_api($id, $spotifyToken) : null) ?? playlist_spotify_embed($id),
        'apple_music' => playlist_apple($id),
        default => playlist_youtube($id),
    };
    return $songs ?: '読み取れませんでした。公開のプレイリストか確かめてください';
}

/** LINE MUSIC など: プレイリストのスクリーンショットを AI に読ませる。戻り値: 曲の配列 / 文言（失敗） */
function playlist_from_images(array $images): array|string
{
    $content = [];
    foreach ($images as $i => $img) {
        $prep = ai_prepare_image($img['path'], $img['name']);
        $content[] = ['type' => 'text', 'text' => '画像' . ($i + 1)];
        $content[] = ['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $prep['media_type'], 'data' => base64_encode($prep['data'])]];
    }
    $content[] = ['type' => 'text', 'text' => 'これらの画像に写っている曲を、上から順に JSON で答えてください。'];
    $str = ['type' => 'string'];
    $schema = ['type' => 'object', 'properties' => ['songs' => ['type' => 'array', 'items' => [
        'type' => 'object', 'properties' => ['title' => $str, 'artist' => $str], 'required' => ['title', 'artist'], 'additionalProperties' => false,
    ]]], 'required' => ['songs'], 'additionalProperties' => false];
    $system = '音楽アプリのプレイリスト画面のスクリーンショットから、曲名とアーティスト名を読み取る。'
        . '画面に見えている曲だけを、上から順に答える。複数枚のときは画像の順につなぎ、重なって2回写っている曲は1回だけにする。'
        . '表記は画面のまま（直さない）。アーティストが読めなければ空文字。広告・ボタン・プレイリスト名は曲に含めない。';
    try {
        $ai = claude_json($system, $content, $schema, 4000, 120, 'claude-haiku-5-5'); // 読み取りだけなので軽いモデルで足りる
    } catch (RuntimeException $e) {
        return $e->getMessage();
    }
    $songs = array_map(static fn($s) => is_array($s) ? playlist_song($s['title'] ?? '', $s['artist'] ?? '') : null, (array)($ai['songs'] ?? []));
    $songs = array_slice(array_values(array_filter($songs)), 0, PLAYLIST_MAX);
    return $songs ?: '曲を読み取れませんでした';
}

/* =====================================================================
 *  Spotify にログイン（非公開のプレイリストを読む）— spotify_login.php / spotify_callback.php
 *    トークンはセッションに置くだけ（DB には保存しない。1時間で切れたらもう一度ログイン）
 * ===================================================================== */

/** コールバックの URL。Spotify のダッシュボードに同じ文字列を登録しておく。config.php の spotify.redirect_uri で上書きできる */
function spotify_redirect_uri(): string
{
    $set = (string)(config('spotify')['redirect_uri'] ?? '');
    if ($set !== '') {
        return $set;
    }
    $dir = rtrim(str_replace('\\', '/', dirname((string)($_SERVER['SCRIPT_NAME'] ?? ''))), '/');
    return 'https://' . ($_SERVER['HTTP_HOST'] ?? '') . $dir . '/spotify_callback';
}

/** ログイン中の人の Spotify トークン。ログインしていない・期限切れなら null */
function spotify_user_token(): ?string
{
    $s = $_SESSION['spotify_user'] ?? null;
    return is_array($s) && (int)($s['expires'] ?? 0) > time() ? (string)$s['token'] : null;
}
