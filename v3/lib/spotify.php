<?php
/**
 * =====================================================================
 *  lib/spotify.php — Spotify Web API でアルバムを探す
 * =====================================================================
 *  iTunes と違って、Spotify は「誰が使っているか」の登録（APIキー）が要る。
 *    1. https://developer.spotify.com/dashboard でアプリを作る
 *       ※ 2026年2月から、開発モードのアプリは「作った人が Spotify Premium に入っていること」が条件。
 *         Premium が切れると Spotify の検索は止まる（そのときは lib/albums.php が iTunes に切り替える）
 *    2. 表示された Client ID と Client secret を config.php の 'spotify' に書く
 *
 *  使う流れ（Client Credentials フロー = ユーザーのログイン無しで、アプリとして使う方式）:
 *    ① https://accounts.spotify.com/api/token に Client ID と secret を送る
 *       → 1時間だけ使える「アクセストークン」（通行証）がもらえる
 *    ② API を叩くときは、ヘッダーに Authorization: Bearer <トークン> を付ける
 *       検索   https://api.spotify.com/v1/search?q=アルバム名&type=album&market=JP
 *       ID指定 https://api.spotify.com/v1/albums/{id}?market=JP
 *
 *  トークンは毎回もらい直すと遅い & 叩きすぎになるので、ファイルに保存して1時間使い回す。
 *
 *  ★ Client secret は「パスワード」と同じ。config.php（git に入れない）にだけ書く。
 *    JavaScript やHTML に出したら、誰でも見られてしまうので絶対ダメ。
 * =====================================================================
 */
declare(strict_types=1);

/** どの国のカタログで探すか（日本で配信されているものに絞る） */
const SPOTIFY_MARKET = 'JP';

/** config.php に Spotify のキーが書いてあるか */
function spotify_enabled(): bool
{
    $c = config('spotify');
    return is_array($c) && ($c['client_id'] ?? '') !== '' && ($c['client_secret'] ?? '') !== '';
}

/** Spotify のアルバムIDは英数字22文字（例: 4aawyAB9vmqN3uQ7FjRGTy） */
function spotify_valid_id(string $id): bool
{
    // \A と \z は「文字列の先頭」と「本当の末尾」。$ だと末尾の改行を見逃すので \z を使う
    return (bool)preg_match('/\A[0-9A-Za-z]{22}\z/', $id);
}

/**
 * アクセストークンを返す。保存してあって、まだ1分以上使えるならそれを使う。
 * $refresh = true なら、保存してあるものを無視してもらい直す。失敗したら null。
 */
function spotify_token(bool $refresh = false): ?string
{
    $conf = config('spotify');
    // 保存先はサーバーの一時フォルダ（公開フォルダの中に置くと、URL を叩かれて盗まれる）
    $path = sys_get_temp_dir() . '/abbey_spotify_token_' . md5($conf['client_id']) . '.json';

    if (!$refresh && is_file($path)) {
        $saved = json_decode((string)@file_get_contents($path), true);
        if (is_string($saved['access_token'] ?? null) && (int)($saved['expires_at'] ?? 0) > time() + 60) {
            return $saved['access_token'];
        }
    }

    // Basic 認証: "ID:secret" を base64 という形式に変換してヘッダーに入れる（Spotify の決まり）
    $res = album_http(
        'https://accounts.spotify.com/api/token',
        [
            'Authorization: Basic ' . base64_encode($conf['client_id'] . ':' . $conf['client_secret']),
            'Content-Type: application/x-www-form-urlencoded',
        ],
        'grant_type=client_credentials'
    );
    $token = $res['json']['access_token'] ?? null;
    if ($res === null || $res['status'] !== 200 || !is_string($token)) {
        return null; // キーが間違っている・Premium が切れている・Spotify が落ちている など
    }

    $expiresAt = time() + (int)($res['json']['expires_in'] ?? 3600);
    // LOCK_EX: 書いている途中に別のアクセスが同じファイルを書かないようにする
    @file_put_contents($path, json_encode(['access_token' => $token, 'expires_at' => $expiresAt]), LOCK_EX);
    @chmod($path, 0600); // 自分（PHP）以外は読めないようにする（共用サーバー対策）
    return $token;
}

/** 最後に Spotify が失敗した理由（管理者の取り直し画面に出す）。$set があれば記録する */
function spotify_why(?string $set = null): string
{
    static $why = '';
    if ($set !== null) {
        $why = $set;
    }
    return $why;
}

/** 回数制限（429）を記録するファイル。API ごと（search / tracks / albums / artists）に別 */
function spotify_block_path(string $group): string
{
    return sys_get_temp_dir() . '/abbey_spotify_block_' . md5(config('spotify')['client_id'] ?? '') . '_' . $group;
}

/** その API が回数制限で止まっているなら、解除される時刻（UNIX 秒）。止まっていなければ null */
function spotify_blocked_until(string $group = 'search'): ?int
{
    $path = spotify_block_path($group);
    $until = is_file($path) ? (int)@file_get_contents($path) : 0;
    return $until > time() ? $until : null;
}

/**
 * Spotify の API を叩いて、返ってきた JSON（配列）を返す。失敗したら null。
 *   $path   'search' や 'albums/xxxx'
 *   $params URL の ? 以降に付ける値
 */
function spotify_request(string $path, array $params, string $lang = 'ja'): ?array
{
    // 回数制限（429）を食らった API は、Spotify が指定した時間（Retry-After）が過ぎるまで叩かない。
    //   叩き続けると解除が遅れることがある。API ごと（search / tracks / albums / artists）に数える
    $group = explode('/', $path)[0];
    $blockPath = spotify_block_path($group);
    if (($until = spotify_blocked_until($group)) !== null) {
        spotify_why('回数制限中（' . date('n/j H:i', $until) . 'まで）');
        return null;
    }
    $url = 'https://api.spotify.com/v1/' . $path . '?' . http_build_query($params);
    // 1回目は保存してあるトークンで。401（トークン切れ）が返ってきたら、もらい直して1回だけやり直す
    foreach ([false, true] as $refresh) {
        $token = spotify_token($refresh);
        if ($token === null) {
            spotify_why('トークンを取れません');
            return null;
        }
        // Accept-Language: ja … アーティスト名などを日本語の表記で返してもらう（試聴を探すときだけ英語: spotify_track_artist_en）
        $res = album_http($url, ['Authorization: Bearer ' . $token, 'Accept-Language: ' . $lang]);
        if ($res === null) {
            spotify_why('通信に失敗');
            return null;
        }
        if ($res['status'] === 401) {
            continue;
        }
        if ($res['status'] === 429 && ($res['retry_after'] ?? 0) <= 5 && !isset($retried)) { // 長く待たされるときはやり直さない
            $retried = true;
            sleep(2); // 回数制限。少し待って1回だけやり直す
            $res = album_http($url, ['Authorization: Bearer ' . $token, 'Accept-Language: ' . $lang]);
            if ($res === null) {
                spotify_why('通信に失敗');
                return null;
            }
        }
        if ($res['status'] === 429) {
            $wait = max(60, min(86400, (int)($res['retry_after'] ?? 60))); // 1分〜1日
            @file_put_contents($blockPath, (string)(time() + $wait), LOCK_EX);
            error_log('Spotify rate limited: ' . $group . ' retry_after=' . ($res['retry_after'] ?? '-'));
        }
        if ($res['status'] !== 200) {
            spotify_why('HTTP ' . $res['status']);
        }
        return $res['status'] === 200 && is_array($res['json']) ? $res['json'] : null;
    }
    return null;
}

/**
 * Spotify のアルバム1件を、このサイトで使う形（lib/albums.php の説明を参照）にそろえる。
 * 使えないデータ（ID がおかしい・画像がない・URLが怪しい）なら null。
 */
function spotify_normalize_album(array $a): ?array
{
    $id = (string)($a['id'] ?? '');
    $title = trim((string)($a['name'] ?? ''));
    // アーティストは複数いることがある（コラボ作品など）ので「, 」でつなぐ
    $artists = array_filter(array_map(
        static fn($artist) => is_array($artist) ? trim((string)($artist['name'] ?? '')) : '',
        is_array($a['artists'] ?? null) ? $a['artists'] : []
    ));
    // images は大きい順に並んでいる（640px, 300px, 64px）。一番大きいものを使う
    $art = (string)($a['images'][0]['url'] ?? '');
    if (!spotify_valid_id($id) || $title === '' || $art === '') {
        return null;
    }

    // 念のため「Spotify の画像サーバー（i.scdn.co）の https URL」以外は受け付けない（多重の防御）
    $parts = parse_url($art);
    if (($parts['scheme'] ?? '') !== 'https' || strtolower((string)($parts['host'] ?? '')) !== 'i.scdn.co') {
        return null;
    }

    // release_date は "1969-09-26" や "1969"（年しか分からない作品）。先頭4文字が年
    $year = (int)substr((string)($a['release_date'] ?? ''), 0, 4);

    return [
        'source'       => 'spotify',
        'album_id'     => $id,
        // DB の列の長さを超えないように切る（mb_substr は日本語を文字単位で数える）
        'title'        => mb_substr($title, 0, 255),
        'artist_name'  => mb_substr(implode(', ', $artists), 0, 255),
        'artwork_url'  => $art,
        'release_year' => ($year >= 1900 && $year <= 2100) ? $year : null,
    ];
}

/**
 * アルバムを検索する。
 * 戻り値: 正常なら アルバムの配列（0件なら []）、失敗なら null
 *   ※ 開発モードのアプリは1回の検索で最大10件まで（2026年2月の仕様変更）
 */
function spotify_search_albums(string $term, int $limit = 10): ?array
{
    $params = [
        'q'      => $term,
        'type'   => 'album', // アルバムだけ探す（曲やアーティストを除外）
        'market' => SPOTIFY_MARKET,
        'limit'  => $limit,
    ];
    $json = spotify_request('search', $params);
    $items = $json['albums']['items'] ?? null;
    if (!is_array($items)) {
        return null;
    }
    $items = spotify_original_artists($items, static fn() => spotify_request('search', $params, 'en')['albums']['items'] ?? []); // 洋楽は原表記
    // 結果に null が混ざることがあるので、配列のものだけ整形する
    $albums = array_map(static fn($a) => is_array($a) ? spotify_normalize_album($a) : null, $items);
    return array_values(array_filter($albums));
}

/**
 * アーティストのアルバム一覧（Spotify で「検索しても出てこない」アルバムを探すとき用。lib/albums.php の album_find_on）。
 *   ① アーティストを名前で検索 → ② 名前が一致したアーティストのアルバム一覧
 *   ※ 開発モードのアプリは1回10枚までしか取れない（limit=50 はエラーになる）ので、
 *     offset（何枚目から）をずらして最大5回 = 50枚まで取る
 * 戻り値: アルバムの配列（アーティストが見つからなければ []）、通信失敗なら null
 */
function spotify_artist_albums(string $artistName): ?array
{
    if (!spotify_enabled()) {
        return null;
    }
    $json = spotify_request('search', ['q' => $artistName, 'type' => 'artist', 'market' => SPOTIFY_MARKET, 'limit' => 5]);
    $artists = $json['artists']['items'] ?? null;
    if (!is_array($artists)) {
        return null;
    }
    $key = album_match_key($artistName);
    $albums = [];
    $tried = 0;
    foreach ($artists as $a) {
        // 名前が一致するアーティストだけ。同じ名前のアーティストが複数いることがある（上海アリス幻樂団など）ので、2人まで見る
        if (!is_array($a) || album_match_key((string)($a['name'] ?? '')) !== $key || $tried >= 2 || !spotify_valid_id((string)($a['id'] ?? ''))) {
            continue;
        }
        $tried++;
        for ($offset = 0; $offset < 50; $offset += 10) {
            $page = spotify_request('artists/' . $a['id'] . '/albums', [
                'include_groups' => 'album,single,compilation', // 参加作品（appears_on）は除く
                'market'         => SPOTIFY_MARKET,
                'limit'          => 10,
                'offset'         => $offset,
            ]);
            if ($page === null) {
                return null;
            }
            foreach ($page['items'] ?? [] as $item) {
                $album = is_array($item) ? spotify_normalize_album($item) : null;
                if ($album !== null) {
                    $albums[] = $album;
                }
            }
            if (empty($page['next'])) {
                break; // もう次のページが無い
            }
        }
    }
    return $albums;
}

/** アルバムID から1件を取り直す（保存するとき用）。見つからない・失敗なら null */
function spotify_lookup_album(string $albumId): ?array
{
    if (!spotify_valid_id($albumId)) {
        return null;
    }
    $json = spotify_request('albums/' . $albumId, ['market' => SPOTIFY_MARKET]);
    if (is_array($json)) {
        $json = spotify_original_artists([$json], static fn() => [spotify_request('albums/' . $albumId, ['market' => SPOTIFY_MARKET], 'en') ?? []])[0];
    }
    $album = is_array($json) ? spotify_normalize_album($json) : null;
    return ($album !== null && $album['album_id'] === $albumId) ? $album : null;
}

/* =====================================================================
 *  曲（トラック）— 曲の編集画面の🔍検索で使う（lib/tracks.php から呼ぶ）
 *    検索   https://api.spotify.com/v1/search?q=曲名&type=track&market=JP
 *    ID指定 https://api.spotify.com/v1/tracks/{id}?market=JP
 *    曲の ID もアルバムと同じ英数字22文字なので、spotify_valid_id で確かめられる
 * ===================================================================== */

/**
 * Spotify の曲1件を、このサイトで使う形（lib/tracks.php の説明を参照）にそろえる。
 * 使えないデータ（ID がおかしい・画像がない・URLが怪しい）なら null。
 */
function spotify_normalize_track(array $t): ?array
{
    $id = (string)($t['id'] ?? '');
    $title = trim((string)($t['name'] ?? ''));
    $artists = array_filter(array_map(
        static fn($artist) => is_array($artist) ? trim((string)($artist['name'] ?? '')) : '',
        is_array($t['artists'] ?? null) ? $t['artists'] : []
    ));
    $album = is_array($t['album'] ?? null) ? $t['album'] : [];
    // ジャケットは大きい順（640px, 300px, 64px）に並んでいる。小さく出すので 300px のもの（無ければ一番大きいもの）
    $images = is_array($album['images'] ?? null) ? $album['images'] : [];
    $art = (string)($images[1]['url'] ?? $images[0]['url'] ?? '');
    if (!spotify_valid_id($id) || $title === '' || $art === '') {
        return null;
    }
    $parts = parse_url($art);
    if (($parts['scheme'] ?? '') !== 'https' || strtolower((string)($parts['host'] ?? '')) !== 'i.scdn.co') {
        return null; // Spotify の画像サーバー以外の URL は受け付けない（アルバムと同じ）
    }
    $year = (int)substr((string)($album['release_date'] ?? ''), 0, 4);
    return [
        'source'       => 'spotify',
        'track_id'     => $id,
        'title'        => mb_substr($title, 0, 255),
        'artist_name'  => mb_substr(implode(', ', $artists), 0, 255),
        'album_title'  => mb_substr(trim((string)($album['name'] ?? '')), 0, 255),
        'artwork_url'  => $art,
        'release_year' => ($year >= 1900 && $year <= 2100) ? $year : null,
        // 曲の長さ（ミリ秒）。セッティングシートの「分数」に使う（DB には保存しない）
        'duration_ms'  => is_int($t['duration_ms'] ?? null) && $t['duration_ms'] > 0 ? $t['duration_ms'] : null,
        // アルバムの種類。Spotify が付けている公式の分類で、次の3つのどれか（DB には保存しない）:
        //   'album' … アルバム / 'single' … シングル・EP / 'compilation' … コンピ・ベスト盤
        //   検索結果を「オリジナル・アルバムが上」に並べ替えるときの手がかり（lib/tracks.php の track_sort_by_version）
        //   in_array(値, 候補, true): 候補のどれかと「型まで同じ」なら true。想定外の値は null にして使わない
        'album_type'   => in_array($album['album_type'] ?? null, ['album', 'single', 'compilation'], true) ? $album['album_type'] : null,
    ];
}

/**
 * 曲の最初のアーティストの英語の名前（マイ・ブラッディ・ヴァレンタイン → my bloody valentine）。取れなければ null
 *   iTunes の日本のストアは洋楽を英語名で持ち、カタカナでは検索できないので、試聴を探すときに使う（lib/tracks.php の track_preview_find）
 */
function spotify_track_artist_en(string $trackId): ?string
{
    if (!spotify_valid_id($trackId)) {
        return null;
    }
    $name = trim((string)(spotify_request('tracks/' . $trackId, ['market' => SPOTIFY_MARKET], 'en')['artists'][0]['name'] ?? ''));
    return $name === '' ? null : $name;
}

/**
 * 曲のアーティスト名を原表記にそろえる。$ja は日本語、$en は英語で取った同じ曲の配列（順番も同じ）。
 *   Spotify は言語で名前を変える: 'ja' だと洋楽がカタカナ（ザ・ビートルズ）、'en' だと邦楽がローマ字（Kenshi Yonezu）になる。
 *   そこで、アーティスト名・曲名・アルバム名（アルバムの結果では name）のどれかに漢字・ひらがなが入っていれば邦楽とみなして日本語、そうでなければ英語の名前を使う。
 */
function spotify_original_artists(array $ja, callable $fetchEn): array
{
    $isJa = static fn(string $s): bool => (bool)preg_match('/[\x{3041}-\x{3096}\x{3400}-\x{4DBF}\x{4E00}-\x{9FFF}]/u', $s);
    $isJaWork = static fn(string $s): bool => (bool)preg_match('/[\x{3041}-\x{3096}\x{30A1}-\x{30FA}\x{3400}-\x{4DBF}\x{4E00}-\x{9FFF}]/u', $s);
    // 曲名・アルバム名に日本語（カタカナも）があれば邦楽とみなす（カタカナだけのバンド名: スピッツ など。洋楽の曲名・アルバム名は日本語にならない）
    //   曲は録音コード（ISRC）の先頭が JP（日本で登録）でも邦楽とみなす。曲名が英語のカタカナ名バンドを守る
    $jaWork = static fn(array $t): bool => $isJaWork((string)($t['name'] ?? '') . ' ' . (string)($t['album']['name'] ?? ''))
        || str_starts_with(strtoupper((string)($t['external_ids']['isrc'] ?? '')), 'JP');
    // 英語の名前が要るのは、アーティスト名がカタカナだけ（漢字・ひらがなが無い）で、邦楽の目印も無いものだけ。
    //   それ以外は日本語のまま・英字のままなので、英語で取り直さない（Spotify の回数制限を節約する）
    $needsEn = static function ($t) use ($isJa, $jaWork): bool {
        if (!is_array($t) || !is_array($t['artists'] ?? null) || $jaWork($t)) {
            return false;
        }
        foreach ($t['artists'] as $a) {
            $n = is_array($a) ? (string)($a['name'] ?? '') : '';
            if ($n !== '' && !$isJa($n) && preg_match('/[\x{30A1}-\x{30FA}]/u', $n)) {
                return true;
            }
        }
        return false;
    };
    if (!array_filter($ja, $needsEn)) {
        return $ja;
    }
    $enById = [];
    foreach ($fetchEn() as $t) {
        if (is_array($t) && isset($t['id'])) {
            $enById[$t['id']] = $t;
        }
    }
    foreach ($ja as $i => $t) {
        $enArtists = $needsEn($t) ? ($enById[$t['id'] ?? ''] ?? [])['artists'] ?? null : null;
        if (!is_array($enArtists)) {
            continue; // 英語の結果が取れなかった曲は日本語のまま
        }
        foreach ($t['artists'] as $k => $a) {
            $name = (string)($enArtists[$k]['name'] ?? '');
            if (is_array($a) && $name !== '' && !$isJa((string)($a['name'] ?? ''))) {
                $ja[$i]['artists'][$k]['name'] = $name;
            }
        }
    }
    return $ja;
}

/**
 * 曲を検索する。正常なら曲の配列（0件なら []）、失敗なら null
 *
 * ★ Spotify は 2026年2月から、検索1回で取れるのが最大10件になった（それまでは50件）。
 *   10件より多く欲しいときは「offset（何件目から）」をずらしながら、10件ずつ何回かに分けて取る。
 *   こういう「少しずつ分けて取る」方式をページング（ページネーション）と呼ぶ。大量のデータを返す API では定番の作り。
 *   例: $limit = 20 → 1回目 offset=0（1〜10件目）、2回目 offset=10（11〜20件目）
 */
function spotify_search_tracks(string $term, int $limit = 10): ?array
{
    $tracks = [];
    for ($offset = 0; $offset < $limit; $offset += 10) {
        $params = [
            'q'      => $term,
            'type'   => 'track',
            'market' => SPOTIFY_MARKET,
            'limit'  => min(10, $limit - $offset), // min: 小さい方。最後の回は残りの件数だけ頼む（limit=15 なら 10件 → 5件）
            'offset' => $offset,
        ];
        $json = spotify_request('search', $params);
        if (is_array($json['tracks']['items'] ?? null)) {
            $json['tracks']['items'] = spotify_original_artists($json['tracks']['items'], static fn() => spotify_request('search', $params, 'en')['tracks']['items'] ?? []);
        }
        $items = $json['tracks']['items'] ?? null;
        if (!is_array($items)) {
            // 1回目で失敗 → 検索できなかった（null）。2回目以降で失敗 → それまでに取れた分だけ返す（候補が少し減るだけ）
            return $offset === 0 ? null : array_values(array_filter($tracks));
        }
        foreach ($items as $t) {
            $tracks[] = is_array($t) ? spotify_normalize_track($t) : null;
        }
        if (count($items) < 10 || empty($json['tracks']['next'])) {
            break; // もう次が無い（ヒットが少ない検索語）→ 無駄な通信をしない
        }
    }
    // array_filter で null（使えない結果）を捨て、array_values で番号を 0,1,2... に振り直す
    return array_values(array_filter($tracks));
}

/** 曲ID から1件を取り直す（保存するとき用）。見つからない・失敗なら null */
function spotify_lookup_track(string $trackId): ?array
{
    if (!spotify_valid_id($trackId)) {
        return null;
    }
    // market は付けない（付けると日本で聴けない曲が別の版に差し替わり、id が変わる。linked_from は 2026年2月に廃止された）。
    //   画像・曲名・アーティスト名は market に関係なく同じ
    $json = spotify_request('tracks/' . $trackId, []);
    if (is_array($json)) {
        $json = spotify_original_artists([$json], static fn() => [spotify_request('tracks/' . $trackId, [], 'en') ?? []])[0];
    }
    $track = is_array($json) ? spotify_normalize_track($json) : null;
    if ($track === null) {
        error_log('Spotify track lookup failed: id=' . $trackId . ' why=' . spotify_why() . ' keys=' . (is_array($json) ? implode(',', array_keys($json)) : '-'));
        return null;
    }
    $track['track_id'] = $trackId; // 要求した id のまま保存する（検索結果で紐付けた id と同じにする）
    return $track;
}
