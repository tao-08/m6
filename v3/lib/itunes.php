<?php
/**
 * =====================================================================
 *  lib/itunes.php — iTunes Search API でアルバムを探す
 * =====================================================================
 *  iTunes Search API = Apple が公開している「iTunes Store のカタログを検索できる窓口（API）」。
 *    ・APIキー（利用登録）が要らない
 *    ・URL を叩くと JSON（機械が読みやすい文字列）で結果が返ってくる
 *    ・ただし邦楽でも、アルバム名がローマ字で登録されていることがある（例: 魚図鑑 → Sakana Zukan）。
 *      これは Apple のデータそのものの表記なので、lang=ja_jp などを付けても直らない
 *
 *  今は Spotify のキーが無いとき・Spotify が失敗したときの予備（lib/albums.php が切り替える）。
 *
 *  使う窓口は2つ:
 *    検索   https://itunes.apple.com/search?term=アルバム名&entity=album&country=jp
 *    ID指定 https://itunes.apple.com/lookup?id=1441164426&country=jp
 *
 *  ★ 「クライアント（ブラウザ）を信用するな」
 *    保存するとき、ブラウザからはアルバムの ID だけを受け取り、
 *    タイトルや画像URLはサーバーが lookup で取り直す（itunes_lookup_album）。
 *    → 画面のHTMLを書き換えて「変なサイトの画像URL」を送り込まれても保存されない。
 * =====================================================================
 */
declare(strict_types=1);

/** iTunes のアルバムID（collectionId）は数字だけ */
function itunes_valid_id(string $id): bool
{
    return (bool)preg_match('/\A[1-9][0-9]{0,19}\z/', $id);
}

/**
 * iTunes の API を叩いて、返ってきた JSON の results 部分（配列）を返す。
 * 通信に失敗したら null（呼び出し側で「今は検索できません」と出す）。
 *
 * @param string $endpoint 'search' か 'lookup'
 * @param array  $params   URL の ? 以降に付ける値（['term' => 'abbey road', ...]）
 * @param bool   $patient  1分の上限なら空くまで（最大約60秒）待つ。裏で動く曲の検出用。10分の休止中は待たない
 */
function itunes_request(string $endpoint, array $params, bool $patient = false): ?array
{
    // http_build_query: 配列 → "term=abbey+road&entity=album" 形式の文字列。
    //   日本語や記号も自動でエンコード（URL で使える文字に変換）してくれる。
    $giveUp = time() + 61;
    while (($wait = itunes_gate()) === ITUNES_FULL && $patient && time() < $giveUp) {
        sleep(3);
    }
    if ($wait !== null) {
        itunes_why($wait);
        return null;
    }
    $res = album_http('https://itunes.apple.com/' . $endpoint . '?' . http_build_query($params));
    $results = $res['json']['results'] ?? null;
    if ($res === null || $res['status'] !== 200 || !is_array($results)) {
        if ($res !== null && in_array($res['status'], [403, 429], true)) {
            itunes_gate(true);
        }
        itunes_why($res === null ? '応答なし' : 'HTTP ' . $res['status']);
        return null;
    }
    return $results;
}

const ITUNES_PER_MINUTE = 17;      // Apple の上限は IP ごとに1分約20回。サーバー全体（全員の閲覧・一括調査・歌詞検索）で数える
const ITUNES_PAUSE_MINUTES = 10;   // 403・429 が来たら叩くのをやめる。叩き続けると制限が解けない
const ITUNES_FULL = '1分あたりの回数の上限';

/**
 * サーバー全体で、いま iTunes を叩いてよいか。よければ回数に数えて null、だめなら理由。
 * $limited = true … 制限に当たったので、しばらく止める
 * 回数は一時フォルダーのファイルに置く（全リクエストで共有。flock で同時に書かない）
 */
function itunes_gate(bool $limited = false): ?string
{
    $fp = @fopen(sys_get_temp_dir() . '/abbey_itunes_gate.json', 'c+');
    if ($fp === false) {
        return null; // 数えられないときは止めない
    }
    flock($fp, LOCK_EX);
    $d = json_decode((string)stream_get_contents($fp), true);
    $now = time();
    $times = array_values(array_filter((array)($d['times'] ?? []), static fn($t): bool => is_int($t) && $t > $now - 60));
    $until = (int)($d['until'] ?? 0);
    $why = null;
    if ($limited) {
        $until = $now + ITUNES_PAUSE_MINUTES * 60;
    } elseif ($until > $now) {
        $why = '回数制限のため休止中。あと' . (int)ceil(($until - $now) / 60) . '分';
    } elseif (count($times) >= ITUNES_PER_MINUTE) {
        $why = ITUNES_FULL;
    } else {
        $times[] = $now;
    }
    ftruncate($fp, 0);
    rewind($fp);
    fwrite($fp, (string)json_encode(['times' => $times, 'until' => $until]));
    flock($fp, LOCK_UN);
    fclose($fp);
    return $why;
}

/** 最後に iTunes に繋がらなかった理由（管理者の画面に出す。本番だけ繋がらないときの切り分け用） */
function itunes_why(?string $set = null): string
{
    static $why = '';
    if ($set !== null) {
        $why = $set;
        error_log('iTunes: ' . $set);
    }
    return $why;
}

/**
 * iTunes の結果1件を、このサイトで使う形（lib/albums.php の説明を参照）にそろえる。
 * 使えないデータ（アルバムでない・画像がない・URLが怪しい）なら null。
 */
function itunes_normalize_album(array $r): ?array
{
    // lookup の結果にはアルバム以外（曲など）が混ざることがあるので、アルバムだけ通す
    if (($r['wrapperType'] ?? '') !== 'collection') {
        return null;
    }
    $id = (string)($r['collectionId'] ?? '');
    $title = trim((string)($r['collectionName'] ?? ''));
    $artist = trim((string)($r['artistName'] ?? ''));
    $art = (string)($r['artworkUrl100'] ?? '');
    if (!itunes_valid_id($id) || $title === '' || $art === '') {
        return null;
    }

    // 画像URLの末尾 ".../100x100bb.jpg" の数字を 600x600 に書き換えると高画質版になる（定番の小技）
    //   preg_replace(正規表現, 置き換え後, 対象): パターンに合う部分を置き換える
    //   \d+ は「数字1文字以上」。100x100bb → 600x600bb
    $art = preg_replace('/\d+x\d+bb/', '600x600bb', $art);

    // 念のため「Apple の画像サーバー（*.mzstatic.com）の https URL」以外は受け付けない（多重の防御）
    //   parse_url: URL を scheme / host / path などに分解する
    $parts = parse_url($art);
    $host = strtolower((string)($parts['host'] ?? ''));
    if (($parts['scheme'] ?? '') !== 'https' || !str_ends_with($host, '.mzstatic.com')) {
        return null;
    }

    // releaseDate は "1969-09-26T07:00:00Z" のような文字列。先頭4文字が年
    $year = (int)substr((string)($r['releaseDate'] ?? ''), 0, 4);

    return [
        'source'       => 'itunes',
        'album_id'     => $id,
        // DB の列の長さを超えないように切る（mb_substr は日本語を文字単位で数える）
        'title'        => mb_substr($title, 0, 255),
        'artist_name'  => mb_substr($artist, 0, 255),
        'artwork_url'  => $art,
        'release_year' => ($year >= 1900 && $year <= 2100) ? $year : null,
    ];
}

/**
 * アルバムを検索する。
 * 戻り値: 正常なら アルバムの配列（0件なら []）、通信失敗なら null
 */
function itunes_search_albums(string $term, int $limit = 12): ?array
{
    $results = itunes_request('search', [
        'term'    => $term,
        'entity'  => 'album', // アルバムだけ探す（曲やアプリを除外）
        'country' => 'jp',    // 日本のストア（邦楽が見つかりやすい）
        'limit'   => $limit,
    ]);
    if ($results === null) {
        return null;
    }
    // array_map で1件ずつ整形 → array_filter で null（使えない結果）を捨てる
    // → array_values で番号を 0,1,2... に振り直す
    return array_values(array_filter(array_map('itunes_normalize_album', $results)));
}

/**
 * アーティストのアルバム一覧（Apple Music で「検索しても出てこない」アルバムを探すとき用。lib/albums.php の album_find_on）。
 *   Apple はアルバム名をローマ字で登録していることがあり（例: 東方永夜抄 → "Touhou Eiyasho - Imperishable Night. SoundTrack"）、
 *   日本語の名前で検索しても出てこない。アーティストの一覧からなら見つけられる。
 *   ① アーティストを名前で検索 → ② 名前が一致したアーティストの全アルバム（lookup は1回で200枚まで取れる）
 * 戻り値: アルバムの配列（アーティストが見つからなければ []）、通信失敗なら null
 */
function itunes_artist_albums(string $artistName): ?array
{
    // アーティストの ID を集める。2通りで探す:
    //   ・アーティスト検索で名前が一致したもの
    //   ・アルバム検索で、アルバムのアーティスト名が一致したもの
    //   アーティスト検索だけだと見つからないことがある。上海アリス幻樂団は、アーティスト検索では
    //   英語名 "Team Shanghai Alice" で返ってくるのに、アルバムには "上海アリス幻樂団" と書かれている（実際に確認済み）
    $key = album_match_key($artistName);
    $ids = [];
    foreach ([['entity' => 'musicArtist', 'limit' => 5], ['entity' => 'album', 'limit' => 25]] as $opt) {
        $results = itunes_request('search', ['term' => $artistName, 'country' => 'jp'] + $opt);
        if ($results === null) {
            return null;
        }
        foreach ($results as $r) {
            if (is_array($r) && album_match_key((string)($r['artistName'] ?? '')) === $key && (int)($r['artistId'] ?? 0) > 0) {
                $ids[(int)$r['artistId']] = true; // キーにして重複を消す
            }
        }
    }

    $albums = [];
    // 同じ名前の別人がいることがあるので、2人まで見る
    foreach (array_slice(array_keys($ids), 0, 2) as $artistId) {
        $results = itunes_request('lookup', ['id' => $artistId, 'entity' => 'album', 'country' => 'jp', 'limit' => 200]);
        if ($results === null) {
            return null;
        }
        // lookup の結果の先頭はアーティスト自身（wrapperType = artist）なので、normalize が捨ててくれる
        foreach ($results as $r) {
            $album = is_array($r) ? itunes_normalize_album($r) : null;
            if ($album !== null) {
                $albums[] = $album;
            }
        }
    }
    return $albums;
}

/**
 * アーティストの曲名（人気順・重複なし・200曲まで）。動画から曲を検出するとき、Gemini に選ばせる一覧（lib/gemini_setlist.php）
 *   「(Live ver.)」などの付け足しは消して、同じ曲を1つにする。見つからない・通信失敗なら []
 */
function itunes_artist_titles(string $artistName): array
{
    return array_map('strval', array_keys(itunes_artist_tracks($artistName))); // 「1980」などの曲名は配列のキーで数値になるので戻す
}

/**
 * itunes_artist_titles の中身: [曲名 => 試聴の URL（無ければ ''）]。曲の検出の聴き比べ（lib/gemini_setlist.php）も試聴を使う
 *   同じアーティストを1回の処理で2回引くので覚えておく
 */
function itunes_artist_tracks(string $artistName): array
{
    static $memo = [];
    if (isset($memo[$artistName])) {
        return $memo[$artistName];
    }
    $key = album_match_key($artistName);
    $titles = [];
    // 日本のストアに無い洋楽がある（Pavement など）。1曲も無ければアメリカのストアで探す
    foreach (['jp' => ['lang' => 'ja_jp'], 'us' => []] as $country => $opt) {
        $results = array_filter(itunes_request('search', ['term' => $artistName, 'attribute' => 'artistTerm', 'entity' => 'song', 'country' => $country, 'limit' => 200] + $opt, true) ?? [], 'is_array');
        $names = array_map(static fn($r) => (string)($r['artistName'] ?? ''), $results);
        $want = in_array($key, array_map('album_match_key', $names), true) ? $key : '';
        if ($want === '' && $names) {
            // 日本のストアはカタカナ名のことがある（NUMBER GIRL → ナンバーガール、Radiohead → レディオヘッド）。結果の過半数を占めるアーティストを本人とみなす
            $count = array_count_values($names);
            arsort($count);
            if (reset($count) * 2 > count($names)) {
                $want = album_match_key((string)key($count));
            }
        }
        foreach ($results as $r) {
            if ($want === '' || album_match_key((string)($r['artistName'] ?? '')) !== $want) {
                continue; // 名前が一部だけ合う別のアーティスト
            }
            $t = trim((string)preg_replace('/\s*[(（\[][^)）\]]*(ver|version|remaster|live|mix|edit|inst|バージョン)[^)）\]]*[)）\]]/iu', '', (string)($r['trackName'] ?? '')));
            if ($t !== '' && ($titles[$t] ?? '') === '') { // 同じ曲名が何度も出たら、試聴がある方を残す
                $titles[$t] = (string)($r['previewUrl'] ?? '');
            }
        }
        if ($titles) {
            break;
        }
    }
    return $memo[$artistName] = $titles;
}

/**
 * アルバムID（collectionId）から1件を取り直す（保存するとき用）。
 * 見つからない・通信失敗なら null。
 */
function itunes_lookup_album(string $albumId): ?array
{
    if (!itunes_valid_id($albumId)) {
        return null;
    }
    $results = itunes_request('lookup', ['id' => $albumId, 'country' => 'jp']);
    foreach ($results ?? [] as $r) {
        $album = is_array($r) ? itunes_normalize_album($r) : null;
        if ($album !== null && $album['album_id'] === $albumId) {
            return $album;
        }
    }
    return null;
}

/* =====================================================================
 *  曲（トラック）— 曲の編集画面の🔍検索で使う（lib/tracks.php から呼ぶ）
 *    検索   https://itunes.apple.com/search?term=曲名&entity=song&country=jp
 *    ID指定 https://itunes.apple.com/lookup?id=曲ID&country=jp
 *    曲の ID（trackId）もアルバムと同じく数字だけなので、itunes_valid_id で確かめられる
 * ===================================================================== */

/** iTunes の曲1件をこのサイトの形にそろえる。曲でない・画像がない・URLが怪しいなら null */
function itunes_normalize_track(array $r): ?array
{
    if (($r['wrapperType'] ?? '') !== 'track' || ($r['kind'] ?? '') !== 'song') {
        return null; // ミュージックビデオなどは除く
    }
    $id = (string)($r['trackId'] ?? '');
    $title = trim((string)($r['trackName'] ?? ''));
    $art = (string)($r['artworkUrl100'] ?? '');
    if (!itunes_valid_id($id) || $title === '' || $art === '') {
        return null;
    }
    // 小さく出すので 200x200 で十分（高解像度の画面でもぼやけない大きさ）
    $art = preg_replace('/\d+x\d+bb/', '200x200bb', $art);
    $parts = parse_url($art);
    $host = strtolower((string)($parts['host'] ?? ''));
    if (($parts['scheme'] ?? '') !== 'https' || !str_ends_with($host, '.mzstatic.com')) {
        return null; // Apple の画像サーバー以外の URL は受け付けない（アルバムと同じ）
    }
    $year = (int)substr((string)($r['releaseDate'] ?? ''), 0, 4);
    return [
        'source'       => 'itunes',
        'track_id'     => $id,
        'title'        => mb_substr($title, 0, 255),
        'artist_name'  => mb_substr(trim((string)($r['artistName'] ?? '')), 0, 255),
        'album_title'  => mb_substr(trim((string)($r['collectionName'] ?? '')), 0, 255),
        'artwork_url'  => $art,
        'release_year' => ($year >= 1900 && $year <= 2100) ? $year : null,
        'preview_url'  => itunes_preview_url((string)($r['previewUrl'] ?? '')), // 30秒試聴（band.php の ▶。無い曲もある）
        // 曲の長さ（ミリ秒）。セッティングシートの「分数」に使う（DB には保存しない）
        'duration_ms'  => is_int($r['trackTimeMillis'] ?? null) && $r['trackTimeMillis'] > 0 ? $r['trackTimeMillis'] : null,
    ];
}

/**
 * 試聴の音源 URL（previewUrl）。https で、Apple の配信サーバー（audio-ssl.itunes.apple.com など）のものだけ通す。
 *   <audio src> に入れるので、変なサイトの URL を鳴らさない（画像の URL と同じ考え方）。それ以外・空なら null
 */
function itunes_preview_url(string $url): ?string
{
    $parts = parse_url($url);
    $host = strtolower((string)($parts['host'] ?? ''));
    if (($parts['scheme'] ?? '') !== 'https' || strlen($url) > 500
        || !(str_ends_with($host, '.apple.com') || str_ends_with($host, '.mzstatic.com'))) {
        return null;
    }
    return $url;
}

/** 曲を検索する。正常なら曲の配列（0件なら []）、通信失敗なら null */
function itunes_search_tracks(string $term, int $limit = 10): ?array
{
    $tracks = itunes_search_tracks_in($term, $limit, 'jp');
    if ($tracks === null) {
        return null;
    }
    // 日本のストアは洋楽のアーティスト名がカタカナのことがある（Pavement → ペイヴメント）。検索語のアーティスト名と合う曲が無ければ、
    //   アメリカのストアを見て、そちらで合えばそちらを使う（歌詞検索などがアーティスト名で照合するため）
    $hasArtist = static function (array $tracks) use ($term): bool {
        foreach ($tracks as $t) {
            $artist = trim(explode(', ', $t['artist_name'])[0]);
            if ($artist !== '' && mb_stripos($term, $artist) !== false) {
                return true;
            }
        }
        return false;
    };
    if ($hasArtist($tracks)) {
        return $tracks;
    }
    $us = itunes_search_tracks_in($term, $limit, 'us');
    return $us && $hasArtist($us) ? $us : $tracks;
}

/** itunes_search_tracks の1つの国のストア版 */
function itunes_search_tracks_in(string $term, int $limit, string $country): ?array
{
    $results = itunes_request('search', ['term' => $term, 'entity' => 'song', 'country' => $country, 'limit' => $limit]);
    if ($results === null) {
        return null;
    }
    return array_values(array_filter(array_map(
        static fn($r) => is_array($r) ? itunes_normalize_track($r) : null,
        $results
    )));
}

/**
 * アーティストの曲（1アーティスト200曲まで）を、アーティスト ID の lookup で取る。見つからない・通信失敗なら []
 *   iTunes の曲検索は曲名を英語で持つ曲がある（ELLEGARDEN「スターフィッシュ」は「Starfish」でしか出ない）。一覧なら日本語の曲名で入っている
 *   同じ名前のアーティストが複数あることがある（mao sasagawa は3つ）ので、名前が合うものは全部見る。
 *   曲のアーティスト名はアーティストのページの名前にそろえる（Mao Sasagawa の曲が「笹川真生」、Måneskin の曲が「Maneskin」のことがある）
 */
function itunes_artist_songs(string $artistName): array
{
    $key = album_match_key($artistName);
    $songs = [];
    foreach (itunes_request('search', ['term' => $artistName, 'entity' => 'musicArtist', 'country' => 'jp', 'limit' => 5]) ?? [] as $a) {
        if (is_array($a) && album_match_key((string)($a['artistName'] ?? '')) === $key && itunes_valid_id((string)($a['artistId'] ?? ''))) {
            foreach (itunes_request('lookup', ['id' => (string)$a['artistId'], 'entity' => 'song', 'country' => 'jp', 'limit' => 200]) ?? [] as $r) {
                $t = is_array($r) ? itunes_normalize_track($r) : null;
                if ($t !== null) {
                    $songs[] = ['artist_name' => (string)$a['artistName']] + $t;
                }
            }
        }
    }
    return $songs;
}

/** 曲ID の lookup。日本のストアに無ければアメリカのストア（itunes_search_tracks で見つけた曲を取り直せるように）。通信失敗なら null */
function itunes_lookup_song(string $trackId): ?array
{
    $results = itunes_request('lookup', ['id' => $trackId, 'country' => 'jp']);
    return $results === [] ? itunes_request('lookup', ['id' => $trackId, 'country' => 'us']) : $results;
}

/** 曲ID（trackId）から1件を取り直す（保存するとき用）。見つからない・通信失敗なら null */
function itunes_lookup_track(string $trackId): ?array
{
    if (!itunes_valid_id($trackId)) {
        return null;
    }
    foreach (itunes_lookup_song($trackId) ?? [] as $r) {
        $track = is_array($r) ? itunes_normalize_track($r) : null;
        if ($track !== null && $track['track_id'] === $trackId) {
            return $track;
        }
    }
    return null;
}
