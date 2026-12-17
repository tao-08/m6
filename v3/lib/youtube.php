<?php
/**
 * =====================================================================
 *  lib/youtube.php — YouTube のプレイリストを読んで、動画をバンドに割り当てる
 * =====================================================================
 *  プレイリストの中身は YouTube Data API v3 の playlistItems で取る（config.php の youtube.api_key が要る）。
 *    HTML を読む方法はキー不要だが、YouTube がページの作りを変えた日に動かなくなるので使わない。
 *    無料枠は1日 10,000 ユニット。playlistItems は 50本ごとに 1 ユニット。
 *
 *  動画とバンドは「タイトルにバンド名が入っているか」で結び付ける（並び順は出演順とは限らないので使わない）。
 *    「12月 SEKAI NO OWARI」「12月スピッツ」「12月ライブ Fall Out Boy」→ 記号・空白・大文字小文字をそろえて部分一致
 *    「12月エルレ（鈴木）」のような略称は、artist.php でアーティストの別称（エルレ → ELLEGARDEN）を登録すれば当たる
 *  自動で決めきれないもの（1バンドに2本ある・同じ名前のバンドが2組ある）は、確認画面（live_youtube.php）で人が選ぶ。
 * =====================================================================
 */
declare(strict_types=1);

require_once __DIR__ . '/albums.php';       // album_http（通信）・album_match_key（表記ゆれをそろえる）
require_once __DIR__ . '/import/text.php';  // band_split_suffix（「ヨルシカ(安田)」→ ヨルシカ / 安田）

/** 読み込むページ数の上限（50本 × 10 = 500本）。変なプレイリストで延々と通信しないように */
const YOUTUBE_MAX_PAGES = 10;

/** YouTube の動画 ID（11文字の英数字と - _）か */
function youtube_video_id_valid(string $id): bool
{
    return (bool)preg_match('/^[A-Za-z0-9_-]{11}$/', $id);
}

/** 動画 ID から、保存する URL を作る（ID は検証済みのものだけ渡す） */
function youtube_watch_url(string $videoId): string
{
    return 'https://www.youtube.com/watch?v=' . $videoId;
}

/**
 * 動画の URL から動画 ID を取り出す。動画の URL でなければ null
 *   https://www.youtube.com/watch?v=ID / https://youtu.be/ID
 */
function youtube_video_id(string $url): ?string
{
    if (!youtube_url_valid($url)) {
        return null;
    }
    $parts = parse_url($url);
    if (strtolower($parts['host'] ?? '') === 'youtu.be') {
        $id = ltrim($parts['path'] ?? '', '/');
    } else {
        parse_str($parts['query'] ?? '', $q);
        $id = $q['v'] ?? '';
    }
    return is_string($id) && youtube_video_id_valid($id) ? $id : null;
}

/**
 * URL からプレイリストの ID（list=…）を取り出す。プレイリストの URL でなければ null
 *   https://www.youtube.com/playlist?list=PLxxxx / https://www.youtube.com/watch?v=xxx&list=PLxxxx のどちらも OK
 */
function youtube_playlist_id(string $url): ?string
{
    if (!youtube_url_valid($url)) {
        return null;
    }
    parse_str((string)parse_url($url, PHP_URL_QUERY), $q); // parse_str: "a=1&b=2" → ['a' => '1', 'b' => '2']
    $list = $q['list'] ?? '';
    return is_string($list) && preg_match('/^[A-Za-z0-9_-]{2,64}$/', $list) ? $list : null;
}

/**
 * プレイリストの動画を全部取ってくる。
 *   戻り値: [['video_id' => 'JHxMHX59ASY', 'title' => '12月 SEKAI NO OWARI'], ...]（プレイリストの順）
 *   非公開・削除済みの動画は飛ばす（見られないリンクを入れても意味がないので）
 * @throws RuntimeException キーが無い・通信できない・プレイリストが見つからない
 */
function youtube_playlist_items(string $playlistId): array
{
    $key = (string)(config('youtube')['api_key'] ?? '');
    if ($key === '') {
        throw new RuntimeException(error_detail('YouTube は現在使えません', 'config.php の youtube.api_key が未設定です'));
    }
    $videos = [];
    $pageToken = '';
    for ($page = 0; $page < YOUTUBE_MAX_PAGES; $page++) {
        // http_build_query: 配列 → "a=1&b=2"（値は自動で URL エンコードされる）
        $query = http_build_query(['part' => 'snippet,status', 'maxResults' => 50, 'playlistId' => $playlistId]
            + ($pageToken !== '' ? ['pageToken' => $pageToken] : []));
        // キーは URL ではなくヘッダーで渡す（アクセスログに残らないように）
        $res = album_http('https://www.googleapis.com/youtube/v3/playlistItems?' . $query, ['X-Goog-Api-Key: ' . $key]);
        if ($res === null) {
            throw new RuntimeException('YouTube に接続できませんでした。時間をおいてもう一度試してください');
        }
        if ($res['status'] === 404) {
            throw new RuntimeException('プレイリストが見つかりません（非公開になっていないか確認してください）');
        }
        if ($res['status'] !== 200 || !is_array($res['json'])) {
            $reason = $res['json']['error']['message'] ?? ('HTTP ' . $res['status']);
            throw new RuntimeException('YouTube からプレイリストを読めませんでした（' . $reason . '）');
        }
        foreach ($res['json']['items'] ?? [] as $item) {
            $id = (string)($item['snippet']['resourceId']['videoId'] ?? '');
            $privacy = $item['status']['privacyStatus'] ?? '';
            if (!youtube_video_id_valid($id) || !in_array($privacy, ['public', 'unlisted'], true)) {
                continue;
            }
            $videos[] = ['video_id' => $id, 'title' => (string)($item['snippet']['title'] ?? '')];
        }
        $pageToken = (string)($res['json']['nextPageToken'] ?? '');
        if ($pageToken === '') {
            break;
        }
    }
    return $videos;
}

/**
 * 動画を検索する（TAB の音源選び用。search.list は1回 100 ユニットと重いので、呼ぶ側でキャッシュする）
 *   戻り値: [['video_id' => ..., 'title' => ..., 'channel' => ...], ...]（埋め込みできる動画だけ・関連度順）
 * @throws RuntimeException キーが無い・通信できない
 */
function youtube_search(string $q, int $max = 8): array
{
    $key = (string)(config('youtube')['api_key'] ?? '');
    if ($key === '') {
        throw new RuntimeException(error_detail('YouTube は現在使えません', 'config.php の youtube.api_key が未設定です'));
    }
    $query = http_build_query(['part' => 'snippet', 'type' => 'video', 'videoEmbeddable' => 'true', 'maxResults' => $max, 'q' => $q]);
    $res = album_http('https://www.googleapis.com/youtube/v3/search?' . $query, ['X-Goog-Api-Key: ' . $key]);
    if ($res === null) {
        throw new RuntimeException('YouTube に接続できませんでした。時間をおいてもう一度試してください');
    }
    if ($res['status'] !== 200 || !is_array($res['json'])) {
        $reason = $res['json']['error']['message'] ?? ('HTTP ' . $res['status']);
        throw new RuntimeException('YouTube を検索できませんでした（' . $reason . '）');
    }
    $videos = [];
    foreach ($res['json']['items'] ?? [] as $item) {
        $id = (string)($item['id']['videoId'] ?? '');
        if (!youtube_video_id_valid($id)) {
            continue;
        }
        // search.list のタイトルは &#39; などの HTML エンティティ入りで返ってくるので戻す（表示は JS が textContent で入れる）
        $dec = static fn($s) => html_entity_decode((string)$s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $videos[] = ['video_id' => $id, 'title' => $dec($item['snippet']['title'] ?? ''), 'channel' => $dec($item['snippet']['channelTitle'] ?? '')];
    }
    return $videos;
}

/**
 * 概要欄の文字からチャプターを取り出す（通信なし → tests/run.php でテストできる）
 *   YouTube の条件: 先頭が 0:00 で、3つ以上。満たさなければ空配列（チャプターとして扱われない動画）
 *   戻り値: [['t' => ミリ秒, 'l' => 'イントロ'], ...]
 */
function youtube_parse_chapters(string $description): array
{
    $chapters = [];
    foreach (preg_split('/\R/u', $description) ?: [] as $line) {
        // 「0:00 イントロ」「1:02:03 - サビ」「▶ 2:10 Aメロ」。行頭の記号と、時刻のあとの区切りは捨てる
        if (!preg_match('/^[\s\p{P}\p{S}]*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[\s\p{P}\p{S}]*(.+)$/u', $line, $m)) {
            continue;
        }
        $label = trim($m[4]);
        $sec = ((int)$m[1] * 60 + (int)$m[2]) * 60 + (int)$m[3];
        if ($label === '' || (int)$m[3] > 59 || ($m[1] !== '' && (int)$m[2] > 59) || $sec * 1000 > 36000000) {
            continue;
        }
        $chapters[] = ['t' => $sec * 1000, 'l' => $label];
    }
    if (count($chapters) < 3 || $chapters[0]['t'] !== 0) {
        return [];
    }
    return array_slice($chapters, 0, 100);
}

/**
 * 動画の概要欄の文字を取る。videos.list は 1 ユニット
 *   キーが無い・通信できない・動画が見つからないときは null
 */
function youtube_description(string $videoId): ?string
{
    $key = (string)(config('youtube')['api_key'] ?? '');
    if ($key === '' || !youtube_video_id_valid($videoId)) {
        return null;
    }
    $res = album_http('https://www.googleapis.com/youtube/v3/videos?' . http_build_query(['part' => 'snippet', 'id' => $videoId]), ['X-Goog-Api-Key: ' . $key]);
    if ($res === null || $res['status'] !== 200 || !is_array($res['json']) || !isset($res['json']['items'][0])) {
        return null;
    }
    return (string)($res['json']['items'][0]['snippet']['description'] ?? '');
}

/**
 * 動画のチャプター（概要欄のタイムスタンプ）を取る
 *   戻り値: チャプターの配列（無ければ []）。キーが無い・通信できないときは null（「無かった」と区別する）
 */
function youtube_chapters(string $videoId): ?array
{
    $description = youtube_description($videoId);
    return $description === null ? null : youtube_parse_chapters($description);
}

/**
 * 概要欄の文字から曲名を取り出す（通信なし → tests/run.php でテストできる）
 *   ① タイムスタンプの行（「0:00 曲名」「12:30 - 曲名 / アーティスト」）→ あればこちらだけ使う
 *   ② 無ければ「曲名 / アーティスト」の形の行（2行以上）
 *   ③ それも無ければ、曲名だけの行が3行以上並ぶ概要欄（行頭の「1.」は外す）。短い文章が並んだだけのものも拾う
 *   曲名は「/」の前。MC・休憩などの行と、URL の入った行は飛ばす。戻り値: 曲名の配列（最大15曲 = 保存の上限）
 *   shortcut: 「アーティスト / 曲名」の順で書いた概要欄は逆に読む。必要なら順番を選ばせる
 */
function youtube_parse_songs(string $description): array
{
    $timed = [];
    $slashed = [];
    foreach (preg_split('/\R/u', $description) ?: [] as $line) {
        if (str_contains($line, 'http')) {
            continue;
        }
        if (preg_match('/^[\s\p{P}\p{S}]*(?:\d{1,2}:)?\d{1,2}:\d{2}[\s\p{P}\p{S}]*(.+)$/u', $line, $m)) {
            $timed[] = $m[1];
        } elseif (preg_match('/^\s*(?:[\d０-９]+[.．)）]\s*)?(.+?)\s+[\/／]\s+.+$/u', $line, $m)) {
            $slashed[] = $m[1];
        }
    }
    $labels = $timed ?: (count($slashed) >= 2 ? $slashed : []);
    if (!$labels) {
        // ③ 曲名だけを1行ずつ並べた概要欄。3〜30行で、全行が短く、URL・@・# が無いときだけ
        $lines = array_values(array_filter(array_map('trim', preg_split('/\R/u', $description) ?: []), 'strlen'));
        $plain = count($lines) >= 3 && count($lines) <= 30;
        foreach ($lines as $l) {
            $plain = $plain && mb_strlen($l) <= 50 && !preg_match('~https?://|[@＠#＃]~u', $l);
        }
        $labels = $plain ? array_map(fn($l) => preg_replace('/^[\d０-９]+[.．)）]\s*/u', '', $l), $lines) : [];
    }
    $titles = [];
    foreach ($labels as $label) {
        $title = trim(preg_split('/\s+[\/／]\s+/u', $label)[0]);
        if ($title === '' || mb_strlen($title) > 100 || preg_match('/^(MC|オープニング|エンディング|イントロ|開演|休憩|挨拶|自己紹介|転換)/iu', $title)) {
            continue;
        }
        $titles[] = $title;
    }
    return array_slice($titles, 0, 15);
}

/**
 * 動画をバンドに割り当てる（DB も通信も使わない、純粋な計算だけ → tests/run.php でテストできる）
 *
 * @param array $videos [['video_id' => ..., 'title' => ...], ...]
 * @param array $bands  [band_id => ['name' => 'ELLEGARDEN(鈴木)', 'names' => ['ELLEGARDEN', 'エルレ', ...]], ...]
 *                      names = タイトルの中で探す名前（バンド名の括弧の前・アーティスト名・アーティストの別称）
 * @return array{bands: array<int, string[]>, auto: array<int, string[]>, unmatched: string[]}
 *   bands[band_id] = そのバンドの候補の動画 ID（プレイリストの順）
 *   auto[band_id]  = 迷わず決められた動画 ID の一覧（その動画を取り合うバンドがいないもの。複数でもよい）
 *   unmatched      = どのバンドにも当たらなかった動画 ID
 */
function youtube_match_bands(array $videos, array $bands): array
{
    // バンドごとに「探す名前」と「括弧の中（代表者名）」を比べやすい形にしておく
    $prepared = [];
    foreach ($bands as $id => $b) {
        [$core, $suffix] = band_split_suffix($b['name']);
        $keys = [];
        foreach ([$core, ...($b['names'] ?? [])] as $n) {
            $k = album_match_key((string)$n);
            if (mb_strlen($k) >= 2) { // 1文字の名前は、どのタイトルにも入っていそうなので使わない
                $keys[$k] = true;
            }
        }
        // "171" のような数字だけの名前は配列のキーにすると int になるので、文字列に戻す
        $prepared[$id] = ['keys' => array_map('strval', array_keys($keys)), 'suffix' => album_match_key($suffix)];
    }

    $result = ['bands' => array_fill_keys(array_keys($bands), []), 'unmatched' => []];
    $owners = []; // video_id => その動画が候補になったバンドの数
    foreach ($videos as $v) {
        $title = album_match_key($v['title']);
        // タイトルに名前が入っているバンドを集める。値は当たった名前の長さ（長いほど確か）
        $hits = [];
        foreach ($prepared as $id => $p) {
            foreach ($p['keys'] as $k) {
                if (str_contains($title, $k)) {
                    $hits[$id] = max($hits[$id] ?? 0, mb_strlen($k));
                }
            }
        }
        // 同じ名前のバンドが2組（エルレ(岩崎) と エルレ(鈴木)）→ 括弧の中の名前がタイトルにある方に絞る
        if (count($hits) > 1) {
            $bySuffix = array_filter($hits, fn($len, $id) => $prepared[$id]['suffix'] !== ''
                && str_contains($title, $prepared[$id]['suffix']), ARRAY_FILTER_USE_BOTH);
            if ($bySuffix) {
                $hits = $bySuffix;
            }
        }
        // まだ2組以上なら、長い名前で当たった方（「Mrs. GREEN APPLE」と「GREEN」なら前者）
        if (count($hits) > 1) {
            $best = max($hits);
            $hits = array_filter($hits, fn($len) => $len === $best);
        }
        if (!$hits) {
            $result['unmatched'][] = $v['video_id'];
            continue;
        }
        // それでも決まらないときは全部の候補に入れる（確認画面で人が選ぶ）
        foreach (array_keys($hits) as $id) {
            $result['bands'][$id][] = $v['video_id'];
        }
        $owners[$v['video_id']] = count($hits);
    }
    // 自動で入れてよいのは「他のバンドの候補になっていない」動画だけ。1バンドに複数の動画を入れられるので、候補が何本あっても全部入れる
    $result['auto'] = [];
    foreach ($result['bands'] as $id => $ids) {
        $own = array_values(array_filter($ids, fn($vid) => ($owners[$vid] ?? 0) === 1));
        if ($own) {
            $result['auto'][$id] = $own;
        }
    }
    return $result;
}

/**
 * 動画のチャプター（audio_key 'y:動画ID'）の曲の番号に当てる曲（SE 以外・セトリ順）。video_chapters.php と api_shuffle.php で共通
 *   動画が1本なら全曲、2本以上ならその動画に割り当てた曲（song.video_no）だけ
 */
function video_chapter_songs(array $songs, int $no, int $videoCount): array
{
    $songs = array_filter($songs, static fn($s) => !$s['is_se'] && ($videoCount < 2 || (int)$s['video_no'] === $no));
    return array_values($songs);
}

/**
 * バンドの動画の URL（1本目 = band.youtube_url、2本目以降 = band_video。migrations/150）
 *   $bands: band_id と youtube_url を持つ行。戻り値: [band_id => [url, ...]]（リンクの無いバンドは入らない）
 *   並びの番号がそのまま song.video_no（0 = 1本目）
 */
function band_video_urls(PDO $pdo, array $bands): array
{
    $urls = [];
    foreach ($bands as $b) {
        if (($b['youtube_url'] ?? null) !== null && youtube_url_valid((string)$b['youtube_url'])) {
            $urls[(int)$b['band_id']] = [(string)$b['youtube_url']];
        }
    }
    if ($urls) {
        $st = $pdo->prepare('SELECT band_id, url FROM band_video WHERE band_id IN (' . implode(',', array_fill(0, count($urls), '?')) . ') ORDER BY band_id, sort_order');
        $st->execute(array_keys($urls));
        foreach ($st as $r) {
            $urls[(int)$r['band_id']][] = (string)$r['url']; // 保存のときに youtube_url_valid を通したものだけ
        }
    }
    return $urls;
}

/**
 * ライブの YouTube のリンク（1つ目 = live.youtube_url、2つ目以降 = live_video。migrations/176）
 *   $lives: live_id と youtube_url を持つ行。戻り値: [live_id => [url, ...]]（リンクの無いライブは入らない）
 */
function live_video_urls(PDO $pdo, array $lives): array
{
    $urls = [];
    foreach ($lives as $l) {
        if (($l['youtube_url'] ?? null) !== null && youtube_url_valid((string)$l['youtube_url'])) { // DB を直接いじられても変なリンクを出さない
            $urls[(int)$l['live_id']] = [(string)$l['youtube_url']];
        }
    }
    if ($urls) {
        $st = $pdo->prepare('SELECT live_id, url FROM live_video WHERE live_id IN (' . implode(',', array_fill(0, count($urls), '?')) . ') ORDER BY live_id, sort_order');
        $st->execute(array_keys($urls));
        foreach ($st as $r) {
            if (youtube_url_valid((string)$r['url'])) {
                $urls[(int)$r['live_id']][] = (string)$r['url'];
            }
        }
    }
    return $urls;
}

/** 全部の再生リストの動画を1つにまとめる: video_id => タイトル（同じ動画は1つ） @throws RuntimeException */
function youtube_playlists_videos(array $urls): array
{
    $videos = [];
    foreach (array_unique(array_filter(array_map('youtube_playlist_id', $urls))) as $id) {
        foreach (youtube_playlist_items($id) as $v) {
            $videos[$v['video_id']] = $v['title'];
        }
    }
    return $videos;
}

/** タイトルを保存するキー: 動画 ID。動画の無いリンク（…/playlist?list=…）は再生リストの ID */
function youtube_title_key(string $url): ?string
{
    return youtube_video_id($url) ?? youtube_playlist_id($url);
}

/** 動画・再生リストの ID → タイトル（youtube_title に保存してある分だけ） */
function youtube_titles(PDO $pdo, array $urls): array
{
    $ids = array_values(array_unique(array_filter(array_map('youtube_title_key', $urls))));
    if (!$ids) {
        return [];
    }
    $st = $pdo->prepare('SELECT video_id, title FROM youtube_title WHERE video_id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')');
    $st->execute($ids);
    return $st->fetchAll(PDO::FETCH_KEY_PAIR);
}

/** タイトルをまだ持っていない動画だけ、oEmbed（API キー不要・無料枠を使わない）で取って保存する。取れなければ飛ばす（番号で出す） */
function youtube_titles_fetch(PDO $pdo, array $urls): void
{
    $have = youtube_titles($pdo, $urls);
    $ins = $pdo->prepare('INSERT IGNORE INTO youtube_title (video_id, title) VALUES (?, ?)');
    foreach (array_unique(array_filter($urls, static fn($u) => youtube_title_key($u) !== null)) as $url) {
        $id = youtube_title_key($url);
        if (isset($have[$id])) {
            continue;
        }
        $link = youtube_video_id($url) !== null ? youtube_watch_url($id) : 'https://www.youtube.com/playlist?list=' . $id;
        $res = album_http('https://www.youtube.com/oembed?' . http_build_query(['url' => $link, 'format' => 'json']));
        $title = trim(is_string($res['json']['title'] ?? null) ? $res['json']['title'] : '');
        if ($title !== '') {
            $ins->execute([$id, mb_substr($title, 0, 200)]);
        }
    }
}

/**
 * バンドの YouTube のアイコン。1本ならそのリンク。2本以上なら、押す・乗せると動画の一覧（スペシャルコンテンツのポップアップと同じ）
 *   $key はページ内で一意な文字（band-12）
 */
function band_youtube_html(array $urls, array $titles, string $key, string $class, string $label): string
{
    if (!$urls) {
        return '';
    }
    if (count($urls) === 1) {
        return '<a class="' . h($class) . '" href="' . h($urls[0]) . '" target="_blank" rel="noopener noreferrer" aria-label="' . h($label) . '" title="YouTube で見る">' . youtube_icon() . '</a>';
    }
    $id = 'yt-' . $key;
    $links = '';
    foreach (array_values($urls) as $i => $u) {
        $links .= '<a class="special-link" href="' . h($u) . '" target="_blank" rel="noopener noreferrer">' . youtube_icon()
            . '<span>' . h($titles[(string)youtube_title_key($u)] ?? ($i + 1) . '本目') . '</span></a>';
    }
    // <h3>・<p> の中にも置くので <div> ではなく <span>（special_button_html と同じ）
    return '<button type="button" class="' . h($class) . '" data-tip data-tip-from="#' . h($id) . '" aria-label="' . h($label) . '">' . youtube_icon() . '</button>'
        . '<span id="' . h($id) . '" class="special-list" hidden>' . $links . '</span>';
}

/**
 * フォームで送られた動画のタイトルの先頭（「9月」→「9月 バンド名」。scripts/yt_pipeline.py・バンドページの「動画を送る」）
 *   live.yt_title があればそれ。無ければライブ名から「ライブ」を除いたもの（「9月ライブ」→「9月」）。除いて空ならライブ名
 */
function live_yt_title(?string $ytTitle, string $liveName): string
{
    if ($ytTitle !== null && trim($ytTitle) !== '') {
        return trim($ytTitle);
    }
    $s = trim(str_replace(['卒業ライブ', 'ライブ'], ['卒ラ', ''], $liveName));
    return $s !== '' ? $s : $liveName;
}

/** フォームから上げた動画（yt_upload_video）のタイトル・概要欄・サムネイルを直せるか: そのバンドのメンバーか幹部 */
function yt_video_can_edit(PDO $pdo, array $user, int $bandId): bool
{
    if (is_executive()) {
        return true;
    }
    if (($user['member_id'] ?? null) === null) {
        return false;
    }
    $st = $pdo->prepare('SELECT 1 FROM band_member WHERE band_id = ? AND member_id = ? LIMIT 1');
    $st->execute([$bandId, (int)$user['member_id']]);
    return (bool)$st->fetchColumn();
}
