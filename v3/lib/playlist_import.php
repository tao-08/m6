<?php
/**
 * =====================================================================
 *  lib/playlist_import.php — 音楽アプリのプレイリストから曲を読み取る（songs_edit.php の取り込み欄）
 * =====================================================================
 *  どれも「曲名・アーティスト・（Spotify だけ）曲の ID」の配列を返す。戻り値の1曲 = ['title', 'artist', 'track']（track = 'spotify:ID' か null）
 *    Spotify       埋め込みページ（ログイン不要。公開のプレイリストだけ）
 *    Apple Music   共有ページに入っている JSON-LD（公式 API は有料の開発者契約が要るため使わない）
 *    YouTube Music プレイリストの ID から YouTube のページを読む（music.youtube.com は中身が空の殻なので使えない）
 *    LINE MUSIC    共有ページが読み込む Web アプリの API（music.line.me/api2/playlist/ID.v2。ログイン不要）。短縮リンク lin.ee は転送先から ID を取る
 *    スクショ      どのアプリでも、プレイリストの画面を AI に読ませる（playlist_from_images）
 *  ★ Spotify の埋め込み・Apple Music・YouTube・LINE MUSIC は公式 API ではなくページ（や Web アプリの API）を読む。向こうの画面が変わると読めなくなる
 *    （そのときは null を返す → 画面が「読み取れませんでした」と出す）
 * =====================================================================
 */
declare(strict_types=1);
require_once __DIR__ . '/albums.php';
require_once __DIR__ . '/import/ai_reader.php'; // 画像の縮小（ai_prepare_image）と claude_json

const PLAYLIST_MAX = 100; // 読み取る曲の上限。取り込める曲は15曲まで（songs_edit.php の保存の上限。どの曲を入れるかは画面で選ぶ）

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
    if ($host === 'lin.ee' && preg_match('~^/([0-9A-Za-z]{4,20})$~', $path, $m)) {
        return ['line_short', $m[1]]; // 短縮リンク。転送先から ID を取る（playlist_line_resolve）
    }
    $lineId = preg_match('~^/webapp/playlist/([0-9A-Za-z]{20,64})$~', $path, $m) ? $m[1] : (string)($q['playlistId'] ?? '');
    if ($host === 'music.line.me' && preg_match('/^[0-9A-Za-z]{20,64}$/', $lineId)) {
        return ['line_music', $lineId];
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

/** LINE MUSIC の短縮リンク（lin.ee）→ プレイリスト ID。転送先の URL（playlistId=…）から取る。取れなければ null */
function playlist_line_resolve(string $code): ?string
{
    if (!function_exists('curl_init')) {
        return null;
    }
    $ch = curl_init('https://lin.ee/' . $code);
    curl_setopt_array($ch, [CURLOPT_NOBODY => true, CURLOPT_HEADER => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_TIMEOUT => 10, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_USERAGENT => 'Mozilla/5.0']);
    $head = curl_exec($ch);
    if (!is_string($head) || !preg_match('/^location:\s*(\S+)/im', $head, $m)) {
        return null;
    }
    $target = parse_url($m[1]);
    parse_str((string)($target['query'] ?? ''), $q);
    return strtolower((string)($target['host'] ?? '')) === 'music.line.me' && preg_match('/^[0-9A-Za-z]{20,64}$/', (string)($q['playlistId'] ?? '')) ? $q['playlistId'] : null;
}

/** LINE MUSIC: 共有ページが読み込む API。公開のプレイリストだけ（非公開は返らない）。非公式なので、変わったら null → スクショに切り替えてもらう */
function playlist_line(string $id): ?array
{
    $res = album_http('https://music.line.me/api2/playlist/' . $id . '.v2', [], null, 'Mozilla/5.0', 15);
    $pl = $res['json']['response']['result']['playlist'] ?? null;
    if ($res === null || $res['status'] !== 200 || !is_array($pl) || ($pl['isPublic'] ?? true) === false || !is_array($pl['tracks'] ?? null)) {
        return null;
    }
    $songs = array_map(static fn($t) => is_array($t) ? playlist_song($t['trackTitle'] ?? '', $t['artists'][0]['artistName'] ?? '') : null, $pl['tracks']);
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
function playlist_from_url(string $url): array|string
{
    $parsed = playlist_parse_url($url);
    if ($parsed === null) {
        return 'Spotify・Apple Music・YouTube Music・LINE MUSIC のプレイリストのリンクを貼ってください';
    }
    [$app, $id] = $parsed;
    if ($app === 'line_short') {
        [$app, $id] = ['line_music', playlist_line_resolve($id) ?? ''];
    }
    $songs = match ($app) {
        'spotify' => playlist_spotify_embed($id),
        'apple_music' => playlist_apple($id),
        'line_music' => $id !== '' ? playlist_line($id) : null,
        default => playlist_youtube($id),
    };
    return $songs ?: '読み取れませんでした。公開のプレイリストか確かめてください';
}

/** スクリーンショット: プレイリストの画面を AI に読ませる（どのアプリでも）。戻り値: 曲の配列 / 文言（失敗） */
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
