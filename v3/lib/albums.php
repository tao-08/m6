<?php
/**
 * =====================================================================
 *  lib/albums.php — 「好きなアルバム」の検索・取得の入口
 * =====================================================================
 *  アルバムの情報は外部のサービスから取ってくる。今使えるのは2つ:
 *    spotify … lib/spotify.php。日本語の表記がきれい。ただし config.php にキーが要る
 *    itunes  … lib/itunes.php。キー不要。邦楽のアルバム名がローマ字のことがある
 *
 *  どちらを使うかはここで決める（呼び出す側は気にしなくていい）:
 *    Spotify のキーがある → Spotify で探す。Spotify が失敗したら iTunes で探し直す
 *    キーが無い           → iTunes で探す
 *  → Spotify が止まっても（Premium が切れた等）、検索ごと使えなくなることはない
 *
 *  どのサービスから取ったアルバムも、次の同じ形にそろえて返す:
 *    ['source' => 'spotify', 'album_id' => '4aawyAB9vmqN3uQ7FjRGTy', 'title' => '...',
 *     'artist_name' => '...', 'artwork_url' => 'https://...', 'release_year' => 1969 または null]
 *
 *  1枚のアルバムは「source + album_id」で決まる（iTunes と Spotify で ID の形が違うため）。
 *  HTML やフォームでは "spotify:4aawyAB9vmqN3uQ7FjRGTy" のように : でつないだ1つの文字列（キー）で扱う。
 * =====================================================================
 */
declare(strict_types=1);

require_once __DIR__ . '/itunes.php';
require_once __DIR__ . '/spotify.php';

/** 1人が登録できる「好きなアルバム」の上限枚数 */
const FAVORITE_ALBUM_LIMIT = 30;

/** 通信の待ち時間の上限（秒）。外部サービスが遅いときにページごと固まるのを防ぐ */
const ALBUM_HTTP_TIMEOUT_SEC = 5;

/**
 * 外部の API に HTTP で問い合わせて、返ってきた JSON を配列にして返す。
 *   $postBody を渡すと POST、渡さなければ GET。
 *   戻り値: ['status' => 200, 'json' => [...], 'retry_after' => 待つ秒数（Retry-After ヘッダー。無ければ null）]。通信そのものに失敗したら null
 *
 * @param string[] $headers 追加のヘッダー（'Authorization: Bearer xxx' など）
 * @param string|null $userAgent 省略時は AbbeyRoad.online。外部APIが識別情報を要求するときだけ指定する
 */
function album_http(string $url, array $headers = [], ?string $postBody = null, ?string $userAgent = null, int $timeoutSec = ALBUM_HTTP_TIMEOUT_SEC): ?array
{
    $timeoutSec = max(5, min(60, $timeoutSec)); // 外部APIごとに延長できるが、最大60秒に制限
    $headers[] = 'User-Agent: ' . ($userAgent !== null && trim($userAgent) !== '' ? trim($userAgent) : 'AbbeyRoad.online'); // 「誰が叩いているか」の名乗り（マナー）

    // レンタルサーバーによって「cURL は使えるが file_get_contents で URL は開けない」
    // （allow_url_fopen = Off）ことがあるので、cURL があれば cURL を優先して使う。
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        $options = [
            CURLOPT_RETURNTRANSFER => true,                   // 結果を画面に出さず、戻り値として受け取る
            CURLOPT_TIMEOUT        => $timeoutSec,                 // 全体の待ち時間の上限
            CURLOPT_CONNECTTIMEOUT => 3,                      // 接続するまでの待ち時間の上限
            CURLOPT_FOLLOWLOCATION => true,                   // リダイレクトされたら付いていく（HTTPS のみ・最大3回）
            CURLOPT_PROTOCOLS      => CURLPROTO_HTTPS,        // 最初から HTTPS 以外は開かない
            CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,       // リダイレクト先も HTTPS 以外は開かない
            CURLOPT_MAXREDIRS      => 3,
            CURLOPT_HTTPHEADER     => $headers,
        ];
        if ($postBody !== null) {
            $options[CURLOPT_POST] = true;
            $options[CURLOPT_POSTFIELDS] = $postBody;
        }
        $retryAfter = null;
        $options[CURLOPT_HEADERFUNCTION] = static function ($ch, string $line) use (&$retryAfter): int {
            if (stripos($line, 'retry-after:') === 0 && ctype_digit(trim(substr($line, 12)))) {
                $retryAfter = (int)trim(substr($line, 12));
            }
            return strlen($line);
        };
        curl_setopt_array($ch, $options);
        $body = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        // ※ curl_close() は PHP 8.0 から何もしない関数になり、PHP 8.5 で非推奨。
        //   変数が使われなくなった時点で自動で閉じられるので、呼ばない。
        if ($body === false) {
            error_log('External API cURL failure: errno=' . curl_errno($ch) . ' error=' . substr(curl_error($ch), 0, 300));
            return null;
        }
    } else {
        // stream_context_create: file_get_contents に「通信の設定」を渡すための入れ物
        $http = [
            'timeout'       => $timeoutSec,
            'ignore_errors' => true, // 404 などでも警告を出さずに中身を返させる
            'follow_location' => 0,  // リダイレクトは追わない（別のホストへ飛ばされるのを防ぐ）
            'header'        => implode("\r\n", $headers) . "\r\n",
        ];
        if ($postBody !== null) {
            $http['method'] = 'POST';
            $http['content'] = $postBody;
        }
        // @ は「警告を画面に出さない」記号。失敗は戻り値 false で判断する。
        $body = @file_get_contents($url, false, stream_context_create(['http' => $http]));
        if ($body === false) {
            return null;
        }
        // $http_response_header: file_get_contents が自動で作る変数。[0] が "HTTP/1.1 200 OK" の行
        preg_match('/\s(\d{3})\s/', $http_response_header[0] ?? '', $m);
        $status = (int)($m[1] ?? 0);
        $retryAfter = null;
        foreach ($http_response_header ?? [] as $line) {
            if (stripos($line, 'retry-after:') === 0 && ctype_digit(trim(substr($line, 12)))) {
                $retryAfter = (int)trim(substr($line, 12));
            }
        }
    }

    // json_decode(文字列, true): JSON → PHP の連想配列。壊れた JSON なら null になる
    return ['status' => $status, 'json' => json_decode($body, true), 'retry_after' => $retryAfter, 'body' => $body];
}

/** source と album_id を1つの文字列（キー）にする。例: "spotify:4aawyAB9vmqN3uQ7FjRGTy" */
function album_key(string $source, string $albumId): string
{
    return $source . ':' . $albumId;
}

/**
 * フォームや JS から送られてきたキーを [source, album_id] に分ける。
 * 形がおかしければ null（ブラウザから来た値は信用しない）。
 */
function album_parse_key(mixed $key): ?array
{
    if (!is_string($key)) {
        return null;
    }
    // explode(区切り, 文字列, 2): 最初の : で2つに分ける
    $parts = explode(':', $key, 2);
    if (count($parts) !== 2) {
        return null;
    }
    [$source, $albumId] = $parts;
    $ok = match ($source) {
        'spotify' => spotify_valid_id($albumId),
        'itunes'  => itunes_valid_id($albumId),
        default   => false,
    };
    return $ok ? [$source, $albumId] : null;
}

/**
 * アルバムを検索する。
 * 戻り値: ['albums' => アルバムの配列（0件なら []。全部失敗したら null）,
 *          'source' => 実際に使ったサービス, 'fell_back' => Spotify が失敗して iTunes に切り替えたか]
 */
function album_search(string $term): array
{
    if (spotify_enabled()) {
        $albums = spotify_search_albums($term);
        if ($albums !== null) {
            return ['albums' => $albums, 'source' => 'spotify', 'fell_back' => false];
        }
    }
    return ['albums' => itunes_search_albums($term), 'source' => 'itunes', 'fell_back' => spotify_enabled()];
}

/**
 * source と album_id からアルバム1件を取り直す（保存するとき用）。
 * 見つからない・通信失敗なら null。
 */
function album_lookup(string $source, string $albumId): ?array
{
    return match ($source) {
        'spotify' => spotify_lookup_album($albumId),
        'itunes'  => itunes_lookup_album($albumId),
        default   => null,
    };
}

/** そのアルバムのページ（Spotify / Apple Music）の URL。表示するアルバムからリンクするため */
function album_page_url(string $source, string $albumId): string
{
    return match ($source) {
        'spotify' => 'https://open.spotify.com/album/' . rawurlencode($albumId),
        default   => 'https://music.apple.com/jp/album/' . rawurlencode($albumId),
    };
}

/* =====================================================================
 *  「見ている人の音楽アプリ」でアルバムを開く
 * ---------------------------------------------------------------------
 *  プロフィール編集で選んだアプリ（member.music_app）で、マイアルバムのリンクを開く。
 *
 *    アプリ \ 登録元     spotify                      itunes
 *    Spotify             アルバムのページ（直接）     Spotify で検索した一番上へ（album_go.php 経由）
 *    Apple Music         iTunes で検索した一番上へ    アルバムのページ（直接）
 *    YouTube Music       YouTube Music の検索ページ   同左
 *    LINE MUSIC          LINE MUSIC の検索ページ      同左
 *    選んでいない        登録元のページ               同左
 *
 *  「一番上へ」は、ページを表示するときではなく、リンクが押されたときに album_go.php が検索する
 *  （30枚ぶんを毎回検索するとページが遅くなるため）。結果は album_link_cache に覚えておく。
 *  YouTube Music・LINE MUSIC は誰でも使える検索APIが無いので、検索ページを開く。
 * ===================================================================== */

/** 「別のアプリで見つからなかった」という覚え書きを、何日で捨てて探し直すか（後から配信が始まることがあるため） */
const ALBUM_NOT_FOUND_RETRY_DAYS = 30;

/** 選べる音楽アプリ。キーは DB に保存する値、値は画面に出す名前 */
const MUSIC_APPS = [
    'spotify'       => 'Spotify',
    'apple_music'   => 'Apple Music',
    'youtube_music' => 'YouTube Music',
    'line_music'    => 'LINE MUSIC',
];

/**
 * 音楽アプリのアイコン（24×24 の SVG）。CSS で color を付けると、その色で塗られる（fill="currentColor"）。
 *   Spotify / Apple Music / YouTube Music は公式ロゴ（Simple Icons https://simpleicons.org/ 、CC0 で配布されている形）。
 *   LINE MUSIC は Simple Icons に無いので、公式サイトからダウンロードしたロゴ画像（PNG）を、同じ形の SVG に描き直したもの。
 * 自分で書いた固定の文字列なので、出力するときに h() は通さない（ユーザーの入力は混ざらない）。
 */
const MUSIC_APP_ICONS = [
    'spotify' => '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/></svg>',
    'apple_music' => '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><defs><linearGradient id="am-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fb5c74"/><stop offset="1" stop-color="#fa233b"/></linearGradient></defs><rect width="24" height="24" rx="5.4" fill="url(#am-grad)"/><path fill="#ffe1e7" d="M17.571 10.114v5.712c0 .417-.058.827-.244 1.206-.29.59-.76.962-1.388 1.14-.35.1-.706.157-1.07.173-.95.045-1.773-.6-1.943-1.536a1.88 1.88 0 011.038-2.022c.323-.16.67-.25 1.018-.324.378-.082.758-.153 1.134-.24.274-.063.457-.23.51-.516a.904.904 0 00.02-.193c0-1.815 0-3.63-.002-5.443a.725.725 0 00-.026-.185c-.04-.15-.15-.243-.304-.234-.16.01-.318.035-.475.066-.76.15-1.52.303-2.28.456l-2.325.47-1.374.278c-.016.003-.032.01-.048.013-.277.077-.377.203-.39.49-.002.042 0 .086 0 .13-.002 2.602 0 5.204-.003 7.805 0 .42-.047.836-.215 1.227-.278.64-.77 1.04-1.434 1.233-.35.1-.71.16-1.075.172-.96.036-1.755-.6-1.92-1.544-.14-.812.23-1.685 1.154-2.075.357-.15.73-.232 1.108-.31.287-.06.575-.116.86-.177.383-.083.583-.323.6-.714v-.15c0-2.96 0-5.922.002-8.882 0-.123.013-.25.042-.37.07-.285.273-.448.546-.518.255-.066.515-.112.774-.165.733-.15 1.466-.296 2.2-.444l2.27-.46c.67-.134 1.34-.27 2.01-.403.22-.043.442-.088.663-.106.31-.025.523.17.554.482.008.073.012.148.012.223.002 1.91.002 3.822 0 5.732z"/></svg>',
    'youtube_music' => '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 0C5.376 0 0 5.376 0 12s5.376 12 12 12 12-5.376 12-12S18.624 0 12 0zm0 19.104c-3.924 0-7.104-3.18-7.104-7.104S8.076 4.896 12 4.896s7.104 3.18 7.104 7.104-3.18 7.104-7.104 7.104zm0-13.332c-3.432 0-6.228 2.796-6.228 6.228S8.568 18.228 12 18.228s6.228-2.796 6.228-6.228S15.432 5.772 12 5.772zM9.684 15.54V8.46L15.816 12l-6.132 3.54z"/></svg>',
    'line_music' => '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect width="24" height="24" rx="5.4" fill="#0ee071"/><path fill="#fff" fill-rule="evenodd" transform="translate(12 12.2) scale(.0166) translate(-771.5 -832)" d="M651 498L1105 416Q1127 414 1127 436V473Q1127 492 1107 497L655 578Q631 581 631 558V524Q631 502 651 498ZM653 660L1105 578Q1127 576 1127 598V1038A148 148 0 0 1 831 1038A148 148 0 0 1 979 890H1047V670L711 731V1102A148 148 0 0 1 416 1102A148 148 0 0 1 564 954H631V686Q631 664 653 660ZM631 1034H564A68 68 0 1 0 631 1102ZM1047 970H979A68 68 0 1 0 1047 1038Z"/></svg>',
];

/**
 * 「聴く」を押したときに開くアプリ（アイコンと名前を出すため）。
 *   見ている人が選んだアプリ。選んでいなければ紐付け元（spotify → Spotify、itunes → Apple Music）
 */
function listen_app(?string $viewerApp, string $source): string
{
    return $viewerApp ?? ($source === 'spotify' ? 'spotify' : 'apple_music');
}

/** そのメンバーが選んだ音楽アプリ。選んでいない・メンバーと紐付いていないなら null */
function member_music_app(PDO $pdo, ?int $memberId): ?string
{
    if (!$memberId) {
        return null;
    }
    $st = $pdo->prepare('SELECT music_app FROM member WHERE member_id = ?');
    $st->execute([$memberId]);
    $app = $st->fetchColumn();
    // isset($配列[キー]): MUSIC_APPS に載っている値だけ通す（DB の値も念のため確かめる）
    return is_string($app) && isset(MUSIC_APPS[$app]) ? $app : null;
}

/**
 * アルバム名の「本体」だけにする。別のサービスで探すとき、余計な飾りがあると見つからないため。
 *   "IRIS OUT - Single" → "IRIS OUT"、"CAMERA TALK (Remastered 2006)" → "CAMERA TALK"
 */
function album_title_core(string $title): string
{
    // iTunes が付ける " - Single" / " - EP"
    $title = preg_replace('/\s+-\s+(Single|EP)\z/u', '', $title);
    // かっこの中（リマスター・デラックス版などの注記）。() [] （） <> ＜＞ 〈〉 【】 を消す
    //   例: "JP<2016 リマスター>" と "JP<2016デジタル・リマスター>" → どちらも "JP"
    $core = trim(preg_replace('/\s*[(\[（<＜〈【][^)\]）>＞〉】]*[)\]）>＞〉】]\s*/u', ' ', $title));
    return $core !== '' ? $core : trim($title); // 全部かっこだったときは元のまま
}

/** 別のアプリで探すときの検索語:「アルバム名 アーティスト名」 */
function album_search_query(array $album): string
{
    $title = album_title_core($album['title']);
    // アルバム名にアーティスト名が入っているとき（"andymori / andymori" など）は足さない。
    //   Spotify は "andymori andymori" のように同じ単語が2回並ぶと0件になるため（実際に確認済み）
    if (album_title_has_artist($album)) {
        return $title;
    }
    return $title . ' ' . $album['artist_name'];
}

/** アルバム名にアーティスト名が入っているか（"andymori / andymori" など。検索語にアーティスト名を足さないケース） */
function album_title_has_artist(array $album): bool
{
    $artistKey = album_match_key($album['artist_name']);
    return $artistKey !== '' && str_contains(album_match_key(album_title_core($album['title'])), $artistKey);
}

/**
 * 同じ名前のアルバムが何枚もあるとき（オリジナル版・リマスター版・完全版など）、登録したものに一番近い版を選ぶ。
 *   発売年が同じ → +2点、かっこの注記まで含めて名前が同じ → +1点。同点なら先に出てきた方（検索の上位）
 */
function album_pick_edition(array $album, array $candidates): string
{
    $fullKey = album_match_key($album['title']);
    $best = null;
    $bestScore = -1;
    foreach ($candidates as $c) {
        $score = 0;
        if (!empty($album['release_year']) && (int)($c['release_year'] ?? 0) === (int)$album['release_year']) {
            $score += 2;
        }
        if (album_match_key($c['title']) === $fullKey) {
            $score += 1;
        }
        if ($score > $bestScore) { // > なので、同点のときは先に出てきた方が残る
            $best = $c;
            $bestScore = $score;
        }
    }
    return album_page_url($best['source'], $best['album_id']);
}

/** アルバム名がローマ字（半角英数字と記号だけ）か。片方だけローマ字なら「表記の違い」とみなすのに使う */
function album_is_roman(string $title): bool
{
    return (bool)preg_match('/\A[\x20-\x7E]*\z/', mb_convert_kana(album_title_core($title), 'as'));
}

/**
 * アルバム名の中の英単語（3文字以上）を取り出す。「ローマ字 + 英語」と「日本語 + 英語」の名前を比べるため。
 *   "東方永夜抄 ～ Imperishable Night. サウンドトラック" → ['imperishable', 'night']
 *   "Touhou Eiyasho - Imperishable Night. SoundTrack"   → ['touhou', 'eiyasho', 'imperishable', 'night']
 *   soundtrack や remaster のような「どのアルバムにも付く飾りの言葉」は、一致しても同じアルバムの証拠にならないので除く
 */
function album_title_words(string $title): array
{
    $noise = ['the', 'and', 'soundtrack', 'original', 'remaster', 'remastered', 'edition', 'deluxe', 'version',
        'live', 'single', 'album', 'best', 'vol', 'disc', 'bonus', 'track', 'tracks', 'expanded', 'anniversary', 'complete'];
    preg_match_all('/[a-z0-9]{3,}/', mb_strtolower(mb_convert_kana($title, 'as')), $m);
    return array_values(array_unique(array_diff($m[0], $noise)));
}

/**
 * 名前を比べるための形にそろえる（表記ゆれを無くす）。
 *   "FLIPPER'S GUITAR" と "Flipper's Guitar"、全角の "ＡＢＣ" と "abc" を同じとみなすため
 *   mb_convert_kana: 'a' 全角英数→半角、's' 全角スペース→半角、'K' 半角カナ→全角カナ、'V' 濁点をくっつける
 */
function album_match_key(string $name): string
{
    $name = mb_strtolower(mb_convert_kana($name, 'asKV'));
    // アクセントを外す（Spotify は Måneskin、iTunes の曲は Maneskin）。intl が無いサーバーでも動くよう表で置き換える
    static $plain = null;
    $plain ??= array_combine(mb_str_split('àáâãäåāèéêëēìíîïīòóôõöøōùúûüūýÿñçšžłđ'), str_split('aaaaaaaeeeeeiiiiiooooooouuuuuyyncszld'));
    $name = strtr($name, $plain);
    // \p{P} = 句読点・記号、\p{S} = その他の記号。空白と一緒に全部消す
    return preg_replace('/[\s\p{P}\p{S}]+/u', '', $name);
}

/** そのアプリの検索ページの URL（$q = 検索語）。アルバム・曲の両方で使う（album_search_url / track_search_url） */
function music_search_url(string $app, string $q): string
{
    return match ($app) {
        'spotify'       => 'https://open.spotify.com/search/' . rawurlencode($q),
        'apple_music'   => 'https://music.apple.com/jp/search?term=' . rawurlencode($q),
        'youtube_music' => 'https://music.youtube.com/search?q=' . rawurlencode($q),
        default         => 'https://music.line.me/webapp/search?query=' . rawurlencode($q),
    };
}

/** そのアプリの検索ページの URL（YouTube Music・LINE MUSIC と、「一番上」が見つからなかったとき用） */
function album_search_url(string $app, array $album): string
{
    return music_search_url($app, album_search_query($album));
}

/**
 * マイアルバムのリンク先。上の表のとおり。
 *   $app    見ている人のアプリ（null = 選んでいない）
 *   $album  ['source', 'album_id', 'title', 'artist_name']
 *   $cached album_link_cache を調べた結果。false = まだ調べていない、null = 調べたけど無かった、文字列 = 見つかった URL
 */
function album_listen_url(?string $app, array $album, string|false|null $cached = false): string
{
    $native = ['spotify' => 'spotify', 'apple_music' => 'itunes']; // アプリ → そのアプリの登録元
    if ($app === null || ($native[$app] ?? null) === $album['source']) {
        return album_page_url($album['source'], $album['album_id']); // 選んでいない or 登録元と同じアプリ → 直接
    }
    if (!isset($native[$app])) {
        return album_search_url($app, $album); // YouTube Music・LINE MUSIC → 検索ページ
    }
    // Spotify ⇔ Apple Music をまたぐとき
    return match (true) {
        is_string($cached) => $cached,                                   // 前に見つけた URL
        $cached === null   => album_search_url($app, $album),            // 前に探して見つからなかった
        default            => 'album_go?album=' . rawurlencode(album_key($album['source'], $album['album_id'])), // 押されたら探す
    };
}

/**
 * 押すとアルバムのモーダル（partials/album_modal.php）が開く要素に付ける属性。assets/app_album.js の setupAlbumModal が読む。
 *   $listenApp  アイコンを出すアプリ（MUSIC_APPS のキー）/ $listenUrl  そのアイコンの行き先
 *   検索は全体の検索（search?q=）へ。アルバム名で探す
 */
/**
 * モーダルは大きく出すので、保存済みの小さいジャケット（200〜300px）を高画質版にする。
 *   iTunes は 600px、Spotify は 640px の同じ画像に書き換える（songs.php の songs_large_art と同じ）
 */
function album_large_art(?string $art): ?string
{
    return $art === null ? null : str_replace('/ab67616d00001e02', '/ab67616d0000b273', preg_replace('/\d+x\d+bb/', '600x600bb', $art));
}

function album_open_attrs(string $title, ?int $year, ?string $art, string $listenApp, string $listenUrl, string $artist = ''): string
{
    $art = album_large_art($art);
    return ' data-album-open data-album-title="' . h($title) . '" data-album-artist="' . h($artist) . '" data-album-year="' . ($year ? (int)$year : '')
        . '" data-album-art="' . h($art) . '" data-album-app="' . h($listenApp) . '" data-album-url="' . h($listenUrl) . '"';
}

/**
 * $app（spotify / apple_music）でアルバムを検索して、同じアルバムらしい一番上の結果の URL を返す。
 *   戻り値: URL / null（それらしいものが無かった）/ false（検索できなかった。通信エラーやキーが無い → 覚えておかない）
 *
 *  取り違え防止: 上から順に見て、次の順で選ぶ。どれにも当たらなければ採用しない（→ 検索ページを開く）
 *    ① アルバム名もアーティスト名も一致するもの
 *    ② アルバム名が一致するもの（"オアシス" と "Oasis" のように、アーティストの表記がサービスで違うことがあるため）
 *    ③ 一番上の結果が、アーティスト名が一致して、アルバム名が「ローマ字 ⇔ 日本語」の違いだけらしいもの
 *       （Apple はアルバム名をローマ字で登録していることがある: "Oyasumi Monster" ⇔ "おやすみモンスター"）
 *    アーティストだけ一致して、アルバム名が同じ文字の種類で違う、は採用しない（同じアーティストの別のアルバムなので）
 */
function album_find_on(string $app, array $album): string|false|null
{
    if ($app !== 'spotify' && $app !== 'apple_music') {
        return null;
    }

    // 段階A: 「アルバム名 アーティスト名」で検索して、上位の結果から選ぶ
    $query = album_search_query($album);
    $results = $app === 'spotify'
        ? (spotify_enabled() ? spotify_search_albums($query) : null)
        : itunes_search_albums($query, 10);
    if ($results === null) {
        return false;
    }
    $found = album_match_in_results($album, $results);
    if ($found !== null) {
        return $found;
    }

    // 段階B: 検索に出てこないとき（Apple でローマ字名になっているアルバムなど）は、アーティストのアルバム一覧から探す
    $catalog = $app === 'spotify'
        ? spotify_artist_albums($album['artist_name'])
        : itunes_artist_albums($album['artist_name']);
    if ($catalog === null) {
        return false;
    }
    return album_match_in_catalog($album, $catalog);
}

/**
 * 段階A: 検索結果の中から、同じアルバムらしいものを選ぶ（通信しない。tests/run.php でテストできる）。
 *   ①②③ は album_find_on の説明を参照。見つからなければ null
 */
function album_match_in_results(array $album, array $results): ?string
{
    $artistKey = album_match_key($album['artist_name']);
    $titleKey = album_match_key(album_title_core($album['title']));
    if ($titleKey === '') {
        return null;
    }
    $sameBoth = [];  // ① の候補
    $titleOnly = []; // ② の候補
    foreach ($results as $r) {
        if (album_match_key(album_title_core($r['title'])) !== $titleKey) {
            continue;
        }
        // Spotify は「A, B」のように複数アーティストをつないでいるので、1人ずつ比べる
        $artists = array_map('album_match_key', explode(', ', $r['artist_name']));
        if (in_array($artistKey, $artists, true)) {
            $sameBoth[] = $r;
        } else {
            $titleOnly[] = $r;
        }
    }
    if ($sameBoth) {
        return album_pick_edition($album, $sameBoth); // ①
    }
    // ② は「検索語にアーティスト名が入っている」から安全と言える（上位に別人の同名アルバムは来にくい）。
    //   アルバム名にアーティスト名が入っていて検索語から外したときは使わない
    //   （例: "NEE / NEE" を "NEE" だけで探すと、DREAMS COME TRUE の "Nee - Single" が上に来る。実際に起きた）
    if ($titleOnly && !album_title_has_artist($album)) {
        return album_pick_edition($album, $titleOnly); // ②
    }

    // ③ 一番上の結果だけを見る
    $top = $results[0] ?? null;
    if ($top === null) {
        return null;
    }
    $topArtists = array_map('album_match_key', explode(', ', $top['artist_name']));
    // 片方だけローマ字なら「表記の違い」
    if (in_array($artistKey, $topArtists, true) && album_is_roman($album['title']) !== album_is_roman($top['title'])) {
        return album_page_url($top['source'], $top['album_id']);
    }
    return null;
}

/**
 * 段階B: アーティストのアルバム一覧の中から、同じアルバムらしいものを選ぶ（通信しない。tests/run.php でテストできる）。
 *   一覧は全部そのアーティストのアルバムなので、「同じアーティストの別のアルバム」を選ばないよう、条件は厳しめ:
 *    (a) アルバム名の本体が一致
 *    (b) 発売年が同じ かつ 英単語が2つ以上共通（"東方永夜抄 ～ Imperishable Night." ⇔ "Touhou Eiyasho - Imperishable Night."）
 *    (c) 発売年が同じ かつ 名前が「ローマ字 ⇔ 日本語」の違い かつ その年のアルバムがその1枚だけ
 *   見つからなければ null
 */
function album_match_in_catalog(array $album, array $catalog): ?string
{
    $titleKey = album_match_key(album_title_core($album['title']));
    $year = $album['release_year'] ?? null;
    $words = album_title_words($album['title']);

    // (a) 同じ名前が何枚もあるとき（リマスター版・完全版など）は album_pick_edition で一番近い版を選ぶ
    $sameTitle = array_values(array_filter($catalog,
        static fn(array $c): bool => $titleKey !== '' && album_match_key(album_title_core($c['title'])) === $titleKey));
    if ($sameTitle) {
        return album_pick_edition($album, $sameTitle);
    }
    if (!$year) {
        return null; // (b)(c) は発売年が分からないと使えない
    }
    // array_filter: 発売年が同じものだけ残す
    $sameYear = array_values(array_filter($catalog, static fn(array $c): bool => (int)($c['release_year'] ?? 0) === (int)$year));
    foreach ($sameYear as $c) { // (b)
        // array_intersect: 両方に入っている単語
        if (count(array_intersect($words, album_title_words($c['title']))) >= 2) {
            return album_page_url($c['source'], $c['album_id']);
        }
    }
    if (count($sameYear) === 1 && album_is_roman($album['title']) !== album_is_roman($sameYear[0]['title'])) { // (c)
        return album_page_url($sameYear[0]['source'], $sameYear[0]['album_id']);
    }
    return null;
}

/**
 * アーティスト（複数でもよい）のアルバムをマイアルバムに入れているメンバー。artist.php と band.php で使う。
 *   $artistIds … artist.artist_id。本名と別称（artist_alias）の両方で探す
 *   返り値: ['albums' => [['album' => 行, 'members' => [[member_id, name], ...]], ...], 'people' => 入れている人数]
 *
 *   マイアルバムには artist_id が無く、Spotify / iTunes のアーティスト名（文字列）しか無い。
 *   album_match_key で表記ゆれ（大文字小文字・全角半角・記号）をそろえて、本名か別称と一致する行を拾う。
 *   SQL の = では表記ゆれと「A, B」（Spotify の複数アーティスト）を拾えないので、PHP で絞る
 *   （行数は 人数 × 最大30枚 なので全部読んでも軽い）
 */
function fan_albums(PDO $pdo, array $artistIds): array
{
    $artistIds = array_values(array_unique(array_map('intval', $artistIds)));
    if ($artistIds === []) {
        return ['albums' => [], 'people' => 0];
    }
    $in = implode(',', array_fill(0, count($artistIds), '?'));
    $st = $pdo->prepare("SELECT name FROM artist WHERE artist_id IN ($in)
        UNION SELECT name FROM artist_alias WHERE artist_id IN ($in)");
    $st->execute(array_merge($artistIds, $artistIds));
    $artistKeys = [];
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $n) {
        $artistKeys[album_match_key($n)] = true;
    }

    $albums = []; // [アルバムのキー] = ['album' => 行, 'members' => [...]]
    $people = []; // 入れている人の member_id（1人が何枚入れていても1人）
    $rows = $pdo->query('SELECT f.source, f.album_id, f.title, f.artist_name, f.artwork_url, f.release_year,
            m.member_id, m.name
        FROM member_favorite_album f
        JOIN member m ON m.member_id = f.member_id
        ORDER BY f.release_year, m.name')->fetchAll();
    foreach ($rows as $r) {
        $hit = false;
        // 名前まるごと（"Crosby, Stills, Nash & Young" のように名前自体に ", " がある人用）＋ ", " で分けた1人ずつ
        foreach (array_merge([$r['artist_name']], explode(', ', $r['artist_name'])) as $one) {
            if (isset($artistKeys[album_match_key($one)])) {
                $hit = true;
                break;
            }
        }
        if (!$hit) {
            continue;
        }
        $k = album_key($r['source'], $r['album_id']);
        $albums[$k] ??= ['album' => $r, 'members' => []]; // ??=: まだ無ければ入れる
        $albums[$k]['members'][] = ['member_id' => (int)$r['member_id'], 'name' => $r['name']];
        $people[(int)$r['member_id']] = true;
    }
    // 入れている人が多いアルバムを先に（同じ人数なら発売年順のまま。usort は PHP 8 から安定ソート）
    usort($albums, static fn(array $a, array $b): int => count($b['members']) <=> count($a['members']));
    return ['albums' => $albums, 'people' => count($people)];
}

/**
 * マイアルバムのアーティスト名 → 1人ずつ検索ページへのリンク（押すとその名前で検索）。
 *   Spotify の複数アーティスト「A, B」は1人ずつのリンクにする（間の「, 」はそのまま文字で残す）
 */
function album_artist_links(string $artistName): string
{
    $links = [];
    foreach (explode(', ', $artistName) as $one) {
        $links[] = '<a class="album__artist" href="search?' . h(http_build_query(['q' => $one])) . '">' . h($one) . '</a>';
    }
    return implode(', ', $links);
}

/**
 * マイアルバムを「アルバム名の本体 + アーティスト名」で引けるようにした一覧（楽曲データベースのモーダルで、収録アルバムを入れている人を出す用）。
 *   曲のアルバムにはマイアルバムの ID（source + album_id）が無いので、album_match_key で表記ゆれをそろえて名前で突き合わせる。
 *   返り値: [['title' => アルバム名の本体のキー, 'artists' => [アーティスト名のキー => true], 'member_id' => int, 'name' => string], ...]
 */
function favorite_album_index(PDO $pdo): array
{
    $index = [];
    $rows = $pdo->query('SELECT f.title, f.artist_name, m.member_id, m.name
        FROM member_favorite_album f JOIN member m ON m.member_id = f.member_id
        ORDER BY m.name')->fetchAll();
    foreach ($rows as $r) {
        $index[] = [
            'title' => album_match_key(album_title_core($r['title'])),
            'artists' => album_artist_keys($r['artist_name']),
            'member_id' => (int)$r['member_id'], 'name' => $r['name'],
        ];
    }
    return $index;
}

/** アーティスト名のキー（名前まるごと + 「, 」で分けた1人ずつ。fan_albums と同じ数え方）の集合 */
function album_artist_keys(string $artistName): array
{
    $keys = [];
    foreach (array_merge([$artistName], explode(', ', $artistName)) as $one) {
        $k = album_match_key($one);
        if ($k !== '') {
            $keys[$k] = true;
        }
    }
    return $keys;
}

/**
 * favorite_album_index() の中から、このアルバム（名前 + アーティスト）をマイアルバムにしている人を返す。[['member_id', 'name'], ...]
 *   アーティストは、どれか1人でも一致すれば同じとみなす（Spotify の「A, B」対策）。曲のアーティストが分からないときはアルバム名だけで比べる
 * @param string[] $artistNames 曲のアーティスト名の候補（トラックのもの・セットリストのもの）
 */
function fans_of_album(array $index, string $albumTitle, array $artistNames): array
{
    $titleKey = album_match_key(album_title_core($albumTitle));
    if ($titleKey === '') {
        return [];
    }
    $want = [];
    foreach ($artistNames as $n) {
        $want += album_artist_keys((string)$n);
    }
    $fans = [];
    foreach ($index as $f) {
        if ($f['title'] === $titleKey && (!$want || array_intersect_key($want, $f['artists']))) {
            $fans[$f['member_id']] = ['member_id' => $f['member_id'], 'name' => $f['name']];
        }
    }
    return array_values($fans);
}

/**
 * マイアルバムのアーティスト名・アルバム名で探す（検索ページ）。返り値は fan_albums() と同じ形
 *   ['albums' => [['album' => 行, 'members' => [[member_id, name], ...]], ...], 'people' => 入れている人数]
 * @param string $like LIKE の形（'%キーワード%'。% _ \ はエスケープ済み）
 */
function albums_by_artist_name(PDO $pdo, string $like): array
{
    $st = $pdo->prepare('SELECT f.source, f.album_id, f.title, f.artist_name, f.artwork_url, f.release_year, m.member_id, m.name
        FROM member_favorite_album f
        JOIN member m ON m.member_id = f.member_id
        WHERE f.artist_name LIKE ? OR f.title COLLATE utf8mb4_unicode_520_ci LIKE ?
        ORDER BY f.release_year, m.name');
    $st->execute([$like, $like]);
    $albums = [];
    $people = [];
    foreach ($st as $r) {
        $k = album_key($r['source'], $r['album_id']);
        $albums[$k] ??= ['album' => $r, 'members' => []];
        $albums[$k]['members'][] = ['member_id' => (int)$r['member_id'], 'name' => $r['name']];
        $people[(int)$r['member_id']] = true;
    }
    // 入れている人が多いアルバムを先に（fan_albums と同じ）
    usort($albums, static fn(array $a, array $b): int => count($b['members']) <=> count($a['members']));
    return ['albums' => $albums, 'people' => count($people)];
}

/**
 * fan_albums() の形の結果を2つ合わせる（同じアルバム・同じ人は1回だけ）。入れている人が多いアルバムを先に
 */
function merge_fan_albums(array $a, array $b): array
{
    $albums = [];
    $people = [];
    foreach ([...$a['albums'], ...$b['albums']] as $fa) {
        $k = album_key($fa['album']['source'], $fa['album']['album_id']);
        $albums[$k] ??= ['album' => $fa['album'], 'members' => []];
        foreach ($fa['members'] as $m) {
            $albums[$k]['members'][$m['member_id']] = $m; // member_id をキーにして重複を消す
            $people[$m['member_id']] = true;
        }
    }
    $albums = array_map(static fn($fa) => ['album' => $fa['album'], 'members' => array_values($fa['members'])], array_values($albums));
    usort($albums, static fn(array $x, array $y): int => count($y['members']) <=> count($x['members']));
    return ['albums' => $albums, 'people' => count($people)];
}

/**
 * fan_albums() の結果をカードにする（見た目は member.php のマイアルバムと同じ .albums。スマホでは横に3枚）
 *   $withArtist … アルバム名の下にアーティスト名も出す（オムニバスのバンドのように、何組ものアーティストのアルバムが混ざるとき。
 *                  1組しかないアーティストページでは毎回同じ名前になるので出さない）
 */
function fan_albums_html(array $fans, string $title, ?string $viewerApp, bool $withArtist = false): string
{
    if (!$fans['albums']) {
        return '';
    }
    $html = '<section class="card album-box"><div class="album-head">'
        . '<h2 class="section-title section-title--card" style="margin:0">' . h($title) . '</h2>'
        . '<span class="muted small">' . (int)$fans['people'] . '人</span></div><ul class="albums">';
    foreach ($fans['albums'] as $fa) {
        $a = $fa['album'];
        $names = [];
        foreach ($fa['members'] as $m) {
            $names[] = '<a class="album__fan" href="member?id=' . (int)$m['member_id'] . '#albums">' . h($m['name']) . '</a>';
        }
        // 見ている人の音楽アプリで開く（アプリをまたぐときは album_go が押されたときに探す）
        // アルバム名は聴くページへ、アーティスト名は検索へ（リンクの中にリンクは入れられないので、別々の <a> にする）
        // ジャケットもアルバム名も、押すとアルバムのモーダル（同じ属性）
        $openAttrs = album_open_attrs($a['title'], $a['release_year'] ? (int)$a['release_year'] : null, $a['artwork_url'], listen_app($viewerApp, $a['source']), album_listen_url($viewerApp, $a), (string)$a['artist_name']);
        $html .= '<li class="album">'
            // member.php（他の人のページ）と同じ: ジャケットもリンクにして、乗せたら浮く・下のタイトルに下線。
            // 下のタイトルと行き先が同じなので、キーボード・読み上げでは1つ分にまとめる
            . '<a class="album__art-link" href="' . h(album_listen_url($viewerApp, $a)) . '" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true"' . $openAttrs . '>'
            . '<img class="album__art" src="' . h($a['artwork_url']) . '" alt="" loading="lazy" width="600" height="600"></a>'
            . '<div class="album__meta">'
            . '<a class="album__title" href="' . h(album_listen_url($viewerApp, $a)) . '" target="_blank" rel="noopener"' . $openAttrs . '>' . h($a['title']) . '</a>'
            . ($withArtist
                // member.php のマイアルバムと同じ「アーティスト · 年」の1行
                ? '<span class="muted small">' . album_artist_links($a['artist_name'])
                    . ($a['release_year'] ? '<span class="album__year"> · ' . (int)$a['release_year'] . '</span>' : '') . '</span>'
                : ($a['release_year'] ? '<span class="muted small album__year">' . (int)$a['release_year'] . '</span>' : ''))
            // 「・」は CSS（.album__fan::before）で付ける。名前の途中では折り返さず、行の頭に来た「・」は隠す
            . '</div><span class="small album__fans"><span>' . implode('', $names) . '</span></span></li>';
    }
    return $html . '</ul></section>';
}
