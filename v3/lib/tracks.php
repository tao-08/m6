<?php
/**
 * =====================================================================
 *  lib/tracks.php — 曲（トラック）の検索・取得・聴くリンクの入口（lib/albums.php の曲版）
 * =====================================================================
 *  曲の編集画面で🔍検索して、Spotify / iTunes の曲を song に紐付ける。
 *  使うサービスの決め方はアルバムと同じ（Spotify のキーがあれば Spotify、失敗したら iTunes）。
 *
 *  どのサービスから取った曲も、次の同じ形にそろえて返す:
 *    ['source' => 'spotify', 'track_id' => '...', 'title' => '曲名', 'artist_name' => '...',
 *     'album_title' => '...', 'artwork_url' => 'https://...', 'release_year' => 2018 または null]
 *
 *  1曲は「source + track_id」で決まる。キーの形（"spotify:xxxx"）と ID のチェックはアルバムと同じなので、
 *  album_key() / album_parse_key() をそのまま使う。
 * =====================================================================
 */
declare(strict_types=1);

require_once __DIR__ . '/albums.php';

/**
 * 曲を検索する。戻り値は album_search と同じ形:
 *   ['tracks' => 曲の配列（全部失敗したら null）, 'source' => 実際に使ったサービス]
 *   $limit 何件まで取るか。並べ替え（track_sort_by_version）の前に多めに取りたいときは大きくする
 */
function track_search(string $term, int $limit = 10): array
{
    if (spotify_enabled()) {
        $tracks = spotify_search_tracks($term, $limit);
        if ($tracks !== null) {
            track_cache_put($tracks);
            return ['tracks' => $tracks, 'source' => 'spotify'];
        }
    }
    $tracks = itunes_search_tracks($term, $limit);
    track_cache_put($tracks ?? []);
    return ['tracks' => $tracks, 'source' => 'itunes'];
}

/** 検索で見つけた曲を覚えておく日数 */
const TRACK_CACHE_DAYS = 7;

/** 覚えておく場所のファイル（公開フォルダの外 = サーバーの一時フォルダ）。1曲1ファイル */
function track_cache_path(string $source, string $trackId): string
{
    return sys_get_temp_dir() . '/abbey_track_' . md5(album_key($source, $trackId)) . '.json';
}

/**
 * 検索で見つけた曲を一時フォルダに覚えておく。保存するときの取り直し（track_lookup）に使う。
 *   Spotify の「曲ID で取る」API は検索とは別に回数を数えられ、使い切ると何時間も取れなくなる。
 *   検索で取れた曲は、同じ内容をそのまま使えば、取り直しの通信が要らない
 */
function track_cache_put(array $tracks): void
{
    foreach ($tracks as $t) {
        if (is_array($t) && isset($t['source'], $t['track_id'])) {
            @file_put_contents(track_cache_path((string)$t['source'], (string)$t['track_id']), json_encode($t), LOCK_EX);
        }
    }
}

/** track_cache_put で覚えた曲。無い・古い・壊れているなら null */
function track_cache_get(string $source, string $trackId): ?array
{
    $path = track_cache_path($source, $trackId);
    if (!is_file($path) || filemtime($path) < time() - TRACK_CACHE_DAYS * 86400) {
        return null;
    }
    $t = json_decode((string)@file_get_contents($path), true);
    return is_array($t) && ($t['source'] ?? null) === $source && ($t['track_id'] ?? null) === $trackId ? $t : null;
}

/** リマスター系の言葉（track_sort_by_version で、オリジナルの再発盤とみなす目印） */
const TRACK_REMASTER_WORDS = '/(?<![a-z])(?:remaster\w*|deluxe|expanded|anniversary|edition)(?![a-z])|リマスター|記念|完全版/iu';
/** これがあれば再発盤ではなく別物（ベスト・ライブ・カバー等）。SONG_REISSUE_WORDS からリマスター系を除いたもの */
const TRACK_NOT_ORIGINAL_WORDS = '/(?<![a-z])(?:best|greatest|hits|collection|complete|singles|anthology|essential|selection|live|tour|concert'
    . '|unplugged|acoustic|remix(?:es)?|instrumental|karaoke|tribute|cover)(?![a-z])|ベスト|ライブ|ライヴ|コレクション|カバー|トリビュート|オルゴール|カラオケ/iu';

/**
 * 検索結果を「同じ曲の中では、オリジナル・アルバムの版が上」になるように並べ替える（api_track_search.php から呼ぶ）。
 *
 *  ★ なぜ「全体をアルバム順に並べ替える」のではなく「同じ曲の中だけ」並べ替えるのか
 *    Spotify / iTunes の検索結果は「検索語に合っている順（関連度順）」に並んでいる。
 *    全体を版の順位だけで並べ替えると、「Lemon 米津玄師」で探したのに、
 *    別のアーティストのカバー（そのアーティストのオリジナル・アルバム収録 = 順位0）が、本家のシングル（順位1）より上に来てしまう。
 *    そこで、検索サイトでよく使う「グループ化してから並べ替える」方式にする:
 *      ① 同じ曲（アーティスト + 曲名の本体）ごとにグループに分ける
 *      ② グループの並びは、検索結果で最初に出てきた順のまま（= 関連度を壊さない）
 *      ③ グループの中だけ「メインにふさわしい順」に並べる
 *    例: [Lemon(シングル), カバーA, Lemon(STRAY SHEEP)] → [Lemon(STRAY SHEEP), Lemon(シングル), カバーA]
 *
 *  グループの中の並び（楽曲データベース songs.php のメインの選び方と同じ基準）:
 *    1. 版の順位（song_version_rank）が小さい方。0 オリジナル・アルバム → 0.5 リマスター／デラックス盤のアルバム → 1 シングル → 2 ベスト・ライブ等 → 3 アルバム不明
 *       Spotify の結果は、Spotify 公式の分類（album_type）も使って順位を補う:
 *         'compilation'（コンピ・ベスト盤）なら最低でも 2、'single'（シングル・EP）なら最低でも 1
 *         → アルバム名に "BEST" などの言葉が無いベスト盤も、Spotify が compilation に分類していれば下げられる
 *    2. 発売年が古い方（リマスター盤・再発盤より、最初に出た盤を上に）。発売年が分からないものは後ろ
 *    3. それでも同じなら、もともとの検索結果の順（関連度が高い方）
 *
 *  $tracks lib/tracks.php の先頭の説明の形の曲の配列（Spotify なら 'album_type' も入っている）
 *  戻り値: 同じ曲たちを並べ替えた配列（件数は変わらない）
 */
function track_sort_by_version(array $tracks): array
{
    $groups = []; // グループのキー => そのグループに入る曲の配列。PHP の配列は「入れた順」を覚えているので、② が自然に守られる
    foreach ($tracks as $i => $t) {
        // Spotify は「A, B」のように複数アーティストをつないでいるので、最初の1人（メインのアーティスト）で比べる
        //   explode(区切り, 文字列): 区切りで分けて配列にする。[0] で先頭だけ使う
        $artist = explode(', ', $t['artist_name'])[0];
        // 同じ曲のキー: アーティスト名 + 曲名の本体（"Lemon - Acoustic ver." も "Lemon"）。どちらも比べやすい形（album_match_key）にそろえる
        //   "\0"（何も無い文字）でつなぐのは、「アーティスト名の最後」と「曲名の最初」がくっついて別の組み合わせと同じキーになるのを防ぐため
        $key = album_match_key($artist) . "\0" . song_title_key($t['title'], $artist);

        $rank = song_version_rank($t['album_title'], $t['title'], $artist);
        // Spotify の公式の分類で補う。max(a, b): 大きい方 → 「その順位より上には行かせない」
        $rank = match ($t['album_type'] ?? null) {
            'compilation' => max($rank, 2),
            'single'      => max($rank, 1),
            // Spotify が 'album' と分類しているなら、曲名と同じ名前でもシングルではない（"Let It Be" 収録の "Let It Be" など、表題曲のアルバム）
            'album'       => $rank === 1 ? 0 : $rank,
            default       => $rank, // 'album' や iTunes の結果（album_type が無い）はそのまま
        };
        // リマスター／デラックス盤の「アルバム」は、シングル（1）より上の 0.5 にする。
        //   配信ではオリジナル・アルバムがリマスター盤しか無いことが多い（ビートルズなど）。そのままだと順位2でシングルに負けてしまう。
        //   条件: 順位2のまま ＋ リマスター系の言葉がある ＋ ベスト・ライブ等の言葉が無い ＋ Spotify が compilation / single と分類していない
        //   （アルバム名だけでなく、曲名の後ろの注記 "Let It Be - Remastered 2009" も見る）
        $note = $t['album_title'] . ' ' . mb_substr($t['title'], mb_strlen(song_title_core($t['title'], $artist)));
        if ($rank === 2 && !in_array($t['album_type'] ?? null, ['compilation', 'single'], true)
            && preg_match(TRACK_REMASTER_WORDS, $note) && !preg_match(TRACK_NOT_ORIGINAL_WORDS, $note)) {
            $rank = 0.5;
        }

        // 並べ替えに使う値を「配列」にまとめておく（ソートキー）。前の要素から順に比べられる:
        //   [順位, 発売年が無いか(true が後ろ), 発売年, 元の順番]
        //   PHP の <=>（宇宙船演算子）は配列どうしを比べると、先頭の要素から順に比べてくれる（songs.php と同じ書き方）
        $year = $t['release_year'] ?? null;
        $groups[$key][] = ['sort' => [$rank, $year === null, (int)$year, $i], 'track' => $t];
    }

    $sorted = [];
    foreach ($groups as $versions) {
        // usort(配列, 比べ方): 「比べ方」の関数で並べ替える。関数は a が前なら負、後ろなら正、同じなら 0 を返す（<=> がそれを返す）
        usort($versions, static fn(array $a, array $b): int => $a['sort'] <=> $b['sort']);
        // array_column(配列, 'track'): 各要素の 'track' だけを取り出した配列にする
        // ...（スプレッド構文）: 配列を展開して、1件ずつ $sorted の後ろに足す
        array_push($sorted, ...array_column($versions, 'track'));
    }
    return $sorted;
}

/**
 * 「曲名 アーティスト」で検索して、曲名とアーティスト名が完全一致する曲を返す（セッティングシートからの自動紐付け用）。
 *   🔍ボタン（api_track_search.php）と同じ検索・同じ並べ替えで、上から見て最初に一致したもの = メインの版
 *   アーティスト: Spotify は共演を「A, B」と返すので、全体か「, 」で分けた1人分が完全一致すればよい
 * @return array|null 曲（lib/tracks.php 先頭の形）。見つからない・通信失敗なら null
 */
function track_find_exact(string $title, string $artist): ?array
{
    $title = trim($title);
    $artist = trim($artist);
    if ($title === '' || $artist === '') {
        return null;
    }
    ['tracks' => $tracks] = track_search("$title $artist", 10);
    foreach (track_sort_by_version($tracks ?? []) as $t) {
        if ($t['title'] === $title && ($t['artist_name'] === $artist || in_array($artist, explode(', ', $t['artist_name']), true))) {
            return $t;
        }
    }
    return null;
}

/** source と track_id から1曲を取り直す（保存するとき用）。見つからない・通信失敗なら null */
function track_lookup(string $source, string $trackId): ?array
{
    $cached = track_cache_get($source, $trackId); // 検索で見つけた曲は、取り直さずそのまま使う
    if ($cached !== null) {
        return $cached;
    }
    return match ($source) {
        'spotify' => spotify_lookup_track($trackId),
        'itunes'  => itunes_lookup_track($trackId),
        default   => null,
    };
}

/** その曲のページ（Spotify / Apple Music）の URL */
function track_page_url(string $source, string $trackId): string
{
    return match ($source) {
        'spotify' => 'https://open.spotify.com/track/' . rawurlencode($trackId),
        default   => 'https://music.apple.com/jp/song/' . rawurlencode($trackId),
    };
}

/**
 * 曲名の「本体」だけにする。版違いを同じ曲として扱うため（集計・別のアプリで探すとき）。
 * Spotify / iTunes の実際の曲名を約900件集めて確かめた（tests/run.php の "song titles" にも主なものを入れてある）。
 * 消すのは次の注記:
 *   ① 曲名の後ろに出てきた最初のかっこから後ろ全部   "Let It Be (feat. X) [Live at Shea Stadium - July 2008]" → "Let It Be"
 *        () [] <> 〈〉 【】 《》 『』 「」 {}（全角も）。かっこの後ろの "1976" や "『風立ちぬ』より" もまとめて消える
 *        先頭のかっこは曲名の一部とみなして中身を残す   "(I Can't Get No) Satisfaction"、"「Paradise Has No Border」(…)"
 *   ② ~ から後ろ（〜 ～ も）、~xxx~                  "Lemon ~ドラマ「アンナチュラル」主題歌~"、"Highway Star〜エレキギターソロ〜"
 *   ③ 最後の -xxx-                                    "Lemon -Album ver.-"、"シルエット-TV SIZE-"、"Paradise Has No Border -SKY-HI Remix-"
 *   ④ 「 - 」「 / 」の後ろが注記らしいとき（song_cut_note）  "Let It Be - Remastered 2009"、"ピースサイン - Peace Sign"
 *        - は片側だけスペースでも区切りとみなす  "Link -KISS Mix-/- Remastered 2022"
 *   ⑤ feat. / Originally Performed By / オリジナルアーティスト / 原曲歌手 から後ろ  "道なき道、反骨の。feat.Ken Yokoyama"
 *   ⑥ カラオケのキー変更 "+1Key"、日本語の曲名の後ろの英字の注記 "シルエット New Go-Line ver."、
 *        再録音の西暦 "君の中で踊りたい 2023"
 *   ⑦ 最後にくっついたアーティスト名（$artist を渡したとき）  "First Love/宇多田ヒカル" → "First Love"
 * 全部消えて空になる曲名は、元のまま返す。
 * まとめられないもの: 「Let It Be」と「レット・イット・ビー」のような、英語とカタカナの違い（読みを変換する辞書が要る）
 * 間違えてまとめるもの（40アーティスト・約4000曲で確かめて見つかったもの）:
 *   記号だけが違う別の曲 "¡Viva la Gloria!" と "¿Viva la Gloria? (Little Girl)"、
 *   曲名の一部が西暦の曲 "tokyo 2012" → "tokyo"。どちらも同じアーティストに「その名前の別の曲」があるときだけ問題になる
 */
function song_title_core(string $title, ?string $artist = null): string
{
    // 全角英数・記号を半角に（（）→()、－→-、：→:）。いろいろなダッシュと波ダッシュもそろえる
    //   ※ 全角の ～ は mb_convert_kana の 'a' では変わらない（PHP の仕様）ので、下の str_replace でそろえる
    $t = trim(mb_convert_kana($title, 'as'));
    $t = str_replace(['～', '〜', '‐', '‑', '–', '—', '―', '−'], ['~', '~', '-', '-', '-', '-', '-', '-'], $t);
    $open = '(\[<〈【《『「{';
    $close = ')\]>〉】》』」}';
    $nonAscii = '(?<=[^\x00-\x7F])'; // 直前が日本語などの文字（英字の注記が、スペース無しでくっついているとき用）

    // ① 先頭のかっこは中身を残し、その後ろで最初に出てきたかっこから後ろを消す
    $lead = '';
    if (preg_match("/\A[$open]([^$open$close]*)[$close]/u", $t, $m)) {
        $lead = $m[1] . ' ';
        $t = substr($t, strlen($m[0]));
    }
    // かっこの中が英数字1〜2文字だけなら曲名の一部（"Ame(A)" と "Ame(B)" は別の曲。サカナクションに実際にある）
    while (preg_match("/[$open]\s*([a-z0-9]{1,2})\s*[$close]/iu", $t, $m, PREG_OFFSET_CAPTURE)
        && !preg_match("/[$open]/u", substr($t, 0, $m[0][1]))) { // それより前に別のかっこが無いときだけ
        $t = substr_replace($t, ' ' . $m[1][0] . ' ', $m[0][1], strlen($m[0][0]));
    }
    $t = $lead . preg_replace("/\s*[$open].*\z/su", '', $t);
    $t = preg_replace('/\s+~.*\z|~[^~]+~\s*\z/u', '', $t);                                         // ②
    $t = song_cut_note($t, '/\s+-\s*|\s*-\s+/u');                                                  // ④（片側だけスペースの - も区切り）
    $t = song_cut_note($t, '#\s+/\s+#u');
    $t = preg_replace("/(?:\s+|$nonAscii)-\S(?:.*\S)?-[\s\/]*\z/u", '', $t);                    // ③
    $t = preg_replace("/(?:\s+|$nonAscii)(?:feat\.|ft\.|feat(?![a-z])|featuring(?![a-z])|originally performed by"
        . '|オリジナルアーティスト|オリジナル歌手|原曲歌手).*\z/iu', '', $t);                       // ⑤
    $t = preg_replace('/\s*[+-]\d+\s*key\s*\z/iu', '', $t);                                         // ⑥ カラオケのキー変更
    // ⑥ 日本語の曲名の後ろに、かっこ無しで続く英字の注記 "シルエット New Go-Line ver."、"ミュージック・アワー Ver.164"
    if (preg_match('/(?<=[\p{Han}\p{Hiragana}\p{Katakana}ー])\s*([\x20-\x7E]+)\z/u', $t, $m) && preg_match(SONG_NOTE_WORDS, $m[1])) {
        $t = substr($t, 0, -strlen($m[0]));
    }
    // ⑥ 区切り無しで最後に付いた注記（英語の曲名でも）。曲名の最後に来ることがまず無い言葉だけ
    //   "Let It Be 2020 Remaster"、"Yesterday Remastered 2009"、"Lemon Piano Version"、"Pretender Instrumental"
    $t = preg_replace('/\s+(?:(?:19|20)\d{2}\s+)?(?:digital\s+)?remaster(?:ed|ing)?(?:\s+(?:19|20)\d{2})?(?:\s+version)?\s*\z/iu', '', $t);
    $t = preg_replace('/\s+(?:\S+\s+)?(?:version|ver\.?)(?:\s*[\d.]+)?\s*\z/iu', '', $t);
    $t = preg_replace('/\s+(?:instrumental|karaoke|inst\.)\s*\z/iu', '', $t);
    // ⑥ 再録音で後ろに付いた西暦 "君の中で踊りたい 2023"（曲名が西暦だけの "1980" は、最後の「空なら元のまま」で残る）
    $t = preg_replace('/\s+(?:19[5-9]\d|20[0-3]\d)\z/u', '', $t);
    if ($artist !== null && trim($artist) !== '') {                                                // ⑦
        $a = preg_quote(trim(mb_convert_kana($artist, 'as')), '/');
        $t = preg_replace('/(?:\s+|\s*[\/:-]\s*)' . $a . '\s*\z/iu', '', $t);
    }
    $t = trim($t);
    return album_match_key($t) !== '' ? $t : trim($title);
}

/**
 * 版違い・注記によく出てくる言葉（「 - 」「 / 」の後ろがこれを含んでいたら注記とみなす）。
 *   英単語は前後が英字でないときだけ一致させる（"live" が "Oliver" に当たらないように）。
 *   ※ \b（単語の境目）は使わない。PHP の /u 付きの正規表現ではカタカナも「単語の文字」になり、
 *     "サンライトLIVE" の LIVE の前に境目が無いことになって拾えないため（実際に起きた）
 */
const SONG_NOTE_WORDS = '/(?<![a-z])(?:remaster\w*|live|ver|version|mix|remix|edit|mono|stereo|acoustic|unplugged|instrumental|inst'
    . '|karaoke|demo|take|single|album|radio|extended|original|bonus|sessions?|rehearsal|re-?record\w*|from|feat|cover|tv|size'
    . '|short|full|revisited|reprise|slowed|reverb|sped up|nightcore|piano|orchestra|strings|english|japanese|spanish|korean|op|ed'
    . '|theme|soundtrack|ost|outtakes?|alternate|anniversary|deluxe|music box|a ?cappella|tour|concert|studio|key)(?![a-z])'
    . '|ライブ|ライヴ|バージョン|ヴァージョン|リマスター|弾き語り|アコースティック|主題歌|挿入歌|オープニング|エンディング|カラオケ'
    . '|オルゴール|ピアノ|インスト|生演奏|完全版|ミックス|リミックス|テーマ|英語|日本語|カバー|再録|アレンジ|より\z/iu';

/**
 * 曲名を「 - 」や「 / 」で区切り、注記らしい区切りから後ろを消す（song_title_core の ④）。
 *   注記とみなすのは、区切りの後ろが次のどれかのとき:
 *     ・SONG_NOTE_WORDS の言葉を含む   "Let It Be - Remastered 2009"、"Wonderwall - Unplugged"、"群青日和 - Bon Voyageより"
 *     ・西暦（1950〜2039）を含む        "Smells Like Teen Spirit - 1992/Live at Reading"
 *     ・前と比べて「日本語 ⇔ 英語だけ」が入れ替わっている（邦題 - 英題）  "ピースサイン - Peace Sign"
 *   どれでもなければ曲名の一部として残す  "Bling - Bang - Bang - Born"、"Hello - Goodbye"
 */
function song_cut_note(string $title, string $separator): string
{
    $parts = preg_split($separator, $title);
    $kept = $parts[0];
    for ($i = 1, $n = count($parts); $i < $n; $i++) {
        $part = $parts[$i];
        $isNote = preg_match(SONG_NOTE_WORDS, $part)
            || preg_match('/(?<!\d)(?:19[5-9]\d|20[0-3]\d)(?!\d)/', $part)
            || song_has_japanese($kept) !== song_has_japanese($part);
        if ($isNote) {
            break; // ここから後ろは注記
        }
        $kept .= ' - ' . $part; // 区切りの記号の違いは album_match_key で消えるので、- でつなぎ直してよい
    }
    return $kept;
}

/** ひらがな・カタカナ・漢字を含むか */
function song_has_japanese(string $s): bool
{
    return (bool)preg_match('/[\p{Hiragana}\p{Katakana}\p{Han}]/u', $s);
}

/**
 * 集計用のキー: 曲名の本体を比べやすい形にしたもの（大文字小文字・空白・記号・全角半角の違いを無くす）。
 * "Lemon" と "Lemon - Acoustic ver." と "ＬＥＭＯＮ（Piano Ver.）" が同じキーになる。
 */
function song_title_key(string $title, ?string $artist = null): string
{
    return album_match_key(song_title_core($title, $artist));
}

/** 別のアプリで探すときの検索語:「曲名 アーティスト名」 */
function track_search_query(array $track): string
{
    return song_title_core($track['title'], $track['artist_name']) . ' ' . $track['artist_name'];
}

/** そのアプリの検索ページの URL（YouTube Music・LINE MUSIC と、見つからなかったとき用） */
function track_search_url(string $app, array $track): string
{
    return music_search_url($app, track_search_query($track));
}

/**
 * 曲のリンク先。考え方は album_listen_url と同じ表（lib/albums.php）:
 *   アプリを選んでいない・紐付け元と同じアプリ → その曲のページ（直接）
 *   YouTube Music・LINE MUSIC                → 検索ページ
 *   Spotify ⇔ Apple Music をまたぐ            → 覚えていればその URL、無ければ song_go.php（押されたら探す）
 *   $track  ['source', 'track_id', 'title', 'artist_name']
 *   $cached track_link_cache を調べた結果。false = まだ調べていない、null = 調べたけど無かった、文字列 = 見つかった URL
 */
function track_listen_url(?string $app, array $track, string|false|null $cached = false): string
{
    $native = ['spotify' => 'spotify', 'apple_music' => 'itunes'];
    if ($app === null || ($native[$app] ?? null) === $track['source']) {
        return track_page_url($track['source'], $track['track_id']);
    }
    if (!isset($native[$app])) {
        return track_search_url($app, $track);
    }
    return match (true) {
        is_string($cached) => $cached,
        $cached === null   => track_search_url($app, $track),
        default            => 'song_go?track=' . rawurlencode(album_key($track['source'], $track['track_id'])),
    };
}

/**
 * $app（spotify / apple_music）で曲を検索して、同じ曲らしい結果の URL を返す（song_go.php から呼ぶ）。
 *   戻り値: URL / null（それらしいものが無かった）/ false（検索できなかった → 覚えておかない）
 *
 *  取り違え防止: 曲名の本体が一致するものだけを見て、
 *    ① アーティスト名も一致するもの → その中で曲名がかっこの注記まで同じものを優先
 *    ② アーティスト名がどれも一致しない → 採用しない（同名の別の曲かもしれないので、検索ページを開く）
 */
function track_find_on(string $app, array $track): string|false|null
{
    if ($app !== 'spotify' && $app !== 'apple_music') {
        return null;
    }
    $query = track_search_query($track);
    $results = $app === 'spotify'
        ? (spotify_enabled() ? spotify_search_tracks($query) : null)
        : itunes_search_tracks($query);
    if ($results === null) {
        return false;
    }
    return track_match_in_results($track, $results);
}

/** 検索結果の中から同じ曲らしいものを選んで、その曲のページの URL を返す（通信しない）。見つからなければ null */
function track_match_in_results(array $track, array $results): ?string
{
    $r = track_pick_in_results($track, $results);
    return $r === null ? null : track_page_url($r['source'], $r['track_id']);
}

/** 検索結果の中から同じ曲らしいもの（結果の1件そのまま）を選ぶ。選び方は track_find_on の説明のとおり */
function track_pick_in_results(array $track, array $results): ?array
{
    $titleKey = song_title_key($track['title'], $track['artist_name']);
    $fullKey = album_match_key($track['title']);
    $artistKey = album_match_key(explode(', ', $track['artist_name'])[0]); // Spotify の「KID FRESINO, NENE」は最初の1人で比べる
    if ($titleKey === '') {
        return null;
    }
    $best = null;
    foreach ($results as $r) {
        // Spotify は「A, B」のように複数アーティストをつないでいるので、1人ずつ比べる
        $artists = array_map('album_match_key', explode(', ', $r['artist_name']));
        if (song_title_key($r['title'], $r['artist_name']) !== $titleKey || !in_array($artistKey, $artists, true)) {
            continue;
        }
        if (album_match_key($r['title']) === $fullKey) {
            return $r; // 版の注記まで同じ → これで決まり
        }
        $best ??= $r; // ??= は「まだ無ければ入れる」→ 検索の上位を残す
    }
    return $best;
}

/**
 * 30秒試聴の音源 URL を iTunes で探す（api_track_preview.php から呼ぶ）。
 *   iTunes で紐付けた曲 → その曲を lookup。Spotify で紐付けた曲 → iTunes で同じ曲らしいものを探す（取り違え防止は track_find_on と同じ）
 *   戻り値: URL / null（無かった）/ false（通信できなかった → 覚えておかない）
 *   ※ Spotify の API は2024年11月から、新しいアプリには試聴の URL（preview_url）を返さなくなったので、試聴は iTunes だけ
 */
function track_preview_find(array $track): string|false|null
{
    if ($track['source'] === 'itunes') {
        $results = itunes_lookup_song((string)$track['track_id']);
        if ($results === null) {
            return false;
        }
        foreach ($results as $r) {
            $t = is_array($r) ? itunes_normalize_track($r) : null;
            if ($t !== null && $t['track_id'] === $track['track_id']) {
                return $t['preview_url'];
            }
        }
        return null;
    }
    $results = itunes_search_tracks(track_search_query($track));
    if ($results === null) {
        return false;
    }
    // 同じ曲らしいものの中で試聴があるものを選ぶ（いちばん合う版に試聴が無いこともあるので、無いものを外してから選ぶ）
    //   ライブ版は後回し（RADWIMPS はスタジオ版が iTunes に無くライブ版だけある曲がある。曲名の注記が違っても同じ曲とみなすので拾ってしまう）。
    //   どこにもライブ版以外が無ければライブ版。登録した曲がライブ版なら区別しない
    $isLive = static fn(array $t) => (bool)preg_match('/(?<![a-z])(?:live|tour|concert)(?![a-z])|ライブ|ツアー/iu', $t['title'] . ' ' . ($t['album_title'] ?? '')); // 呼び出し元によってはアルバム名が無い
    $liveOk = $isLive($track);
    $withPreview = static fn(array $rs, bool $live) => array_values(array_filter($rs, static fn($r) => $r['preview_url'] !== null && ($live || $liveOk || !$isLive($r))));
    // 探す場所を順に: 検索結果 → アーティストの曲一覧（検索で出ない曲。itunes_artist_songs の説明）→ 英語の名前で曲一覧
    //   Spotify が日本語で返した名前（マイ・ブラッディ・ヴァレンタイン、クリープハイプ → iTunes は CreepHyp）は、英語の名前で探し直す。
    //   iTunes 側も日本語のバンド（スピッツ）があるので、最初からは英語にしない
    $sources = [
        static fn() => [$track, $results],
        static fn() => [$track, itunes_artist_songs(explode(', ', $track['artist_name'])[0])],
        static function () use ($track): ?array {
            if (!preg_match('/[^\x00-\x7F]/', $track['artist_name'])
                || ($en = spotify_track_artist_en((string)$track['track_id'])) === null || album_match_key($en) === album_match_key($track['artist_name'])) {
                return null;
            }
            return [['artist_name' => $en] + $track, itunes_artist_songs($en)];
        },
    ];
    $lists = []; // 1回目に取った一覧を2回目（ライブ版も入れる）で使い回す（iTunes を叩き直さない）
    foreach ([false, true] as $live) {
        foreach ($sources as $i => $get) {
            $lists[$i] ??= $get() ?? [$track, []];
            $found = track_pick_in_results($lists[$i][0], $withPreview($lists[$i][1], $live));
            if ($found !== null) {
                return $found['preview_url'];
            }
        }
    }
    return null;
}

/**
 * 検索結果の曲それぞれの試聴の音源 URL（曲の編集の「曲を探す」の候補の ▶ 用。api_track_search.php から呼ぶ）。
 *   候補はまだ track に入っていないので、▶ は api_track_preview に頼れない。URL をここで渡す。
 *   戻り値: 結果と同じ順の配列。URL = ある / false = 無い / null = わからない（▶ を出さない）
 *   ・iTunes の結果 → 結果に入っている preview_url でわかる（通信しない）
 *   ・Spotify の結果 → 覚えてある試聴（track_preview）を見る。覚えていない曲は、同じ検索語で iTunes を1回だけ検索して、
 *     同じ曲らしいもの（取り違え防止は track_pick_in_results）に試聴があればその URL。
 *     見つからなかった曲は、曲名＋アーティストで iTunes を探し直す（遅くなるので最初の5曲だけ。それ以降は null）
 */
function track_preview_marks(PDO $pdo, array $tracks, string $q): array
{
    $keys = array_map(static fn($t) => album_key($t['source'], $t['track_id']), $tracks);
    $cache = track_preview_cache_for($pdo, array_filter($keys, static fn($k) => str_starts_with($k, 'spotify:')));
    $marks = [];
    $itunes = null; // iTunes の検索結果（試聴があるものだけ）。要るときに1回だけ検索する
    $retry = 0;     // 曲ごとの探し直しの回数
    foreach ($tracks as $i => $t) {
        if ($t['source'] === 'itunes') {
            $marks[] = $t['preview_url'] ?? false;
            continue;
        }
        if (array_key_exists($keys[$i], $cache)) {
            $marks[] = $cache[$keys[$i]] ?? false;
            continue;
        }
        $itunes ??= array_values(array_filter(itunes_search_tracks($q, 25) ?? [], static fn($r) => $r['preview_url'] !== null));
        $url = track_pick_in_results($t, $itunes)['preview_url'] ?? null;
        // 検索語での一致で見つからなかった曲は、曲名＋アーティストで iTunes を探し直す。遅くなるので最初の5曲だけ
        if ($url === null && $retry < 5) {
            $retry++;
            $found = track_preview_find($t);
            $url = $found === false ? null : ($found ?? false); // false（通信できなかった）は「わからない」、null は「無い」
        }
        $marks[] = $url;
    }
    return $marks;
}

/**
 * 1 曲の試聴を iTunes で探して、結果を track_preview に覚える（api_track_preview.php・イントロクイズ・保存時の下調べで共通）。
 *   戻り値は track_preview_find と同じ: URL / null（無かった。「無い」と覚える）/ false（通信できなかった。覚えない）
 *   ON DUPLICATE KEY UPDATE: 同時に2か所から覚えようとしても、エラーにせず後勝ちで上書きする
 */
function track_preview_remember(PDO $pdo, array $track): string|false|null
{
    $url = track_preview_find($track);
    if ($url === false) {
        return false;
    }
    $pdo->prepare('INSERT INTO track_preview (source, track_id, preview_url) VALUES (?, ?, ?)
            ON DUPLICATE KEY UPDATE preview_url = VALUES(preview_url), checked_at = CURRENT_TIMESTAMP')
        ->execute([$track['source'], $track['track_id'], $url]);
    return $url;
}

/**
 * まだ一度も試聴を調べていない曲（track_preview に行が無い曲。SE は除く。同じ曲は 1 つ）。
 *   $bandId を渡すと、そのバンドのセトリの曲だけ。$limit = 取る数（0 なら数えるだけ使う track_preview_pending_count を使う）
 *   ORDER BY RAND(): 通信に失敗した曲が毎回先頭に来て、同じ曲で止まり続けるのを避ける（曲は数百なので軽い）
 */
function track_preview_pending(PDO $pdo, int $limit, ?int $bandId = null): array
{
    $st = $pdo->prepare('SELECT DISTINCT t.source, t.track_id, t.title, t.artist_name
        FROM song s
        JOIN track t ON t.source = s.track_source AND t.track_id = s.track_id
        LEFT JOIN track_preview p ON p.source = t.source AND p.track_id = t.track_id
        WHERE s.is_se = 0 AND p.track_id IS NULL AND (? IS NULL OR s.band_id = ?)
        ORDER BY RAND() LIMIT ' . max(1, $limit));
    $st->execute([$bandId, $bandId]);
    return $st->fetchAll();
}

/**
 * 試聴の一括調査（intro_previews.php）のカード用の一覧。同じ曲は 1 つ。SE は除く。曲名順
 *   $state = 'pending'（まだ調べていない）/ 'missing'（調べたが試聴が無かった）
 *   戻り値: [['source', 'track_id', 'title', 'artist_name', 'artwork_url'], …]（最大 $limit 件）
 *   $state は SQL に入れず、下で条件を選ぶだけ（入力値は渡さない）
 */
function track_preview_cards(PDO $pdo, string $state, int $limit): array
{
    $where = $state === 'pending' ? 'p.track_id IS NULL' : 'p.track_id IS NOT NULL AND p.preview_url IS NULL';
    return $pdo->query('SELECT DISTINCT t.source, t.track_id, t.title, t.artist_name, t.artwork_url
        FROM song s
        JOIN track t ON t.source = s.track_source AND t.track_id = s.track_id
        LEFT JOIN track_preview p ON p.source = t.source AND p.track_id = t.track_id
        WHERE s.is_se = 0 AND ' . $where . '
        ORDER BY t.title, t.artist_name LIMIT ' . max(1, $limit))->fetchAll();
}

/** 調べたが試聴が無かった曲の数（track_preview_cards の 'missing' と同じ条件。同じ曲は 1 曲） */
function track_preview_missing_count(PDO $pdo): int
{
    return (int)$pdo->query('SELECT COUNT(DISTINCT t.source, t.track_id)
        FROM song s
        JOIN track t ON t.source = s.track_source AND t.track_id = s.track_id
        JOIN track_preview p ON p.source = t.source AND p.track_id = t.track_id AND p.preview_url IS NULL
        WHERE s.is_se = 0')->fetchColumn();
}

/** まだ一度も試聴を調べていない曲の数（track_preview_pending と同じ条件。同じ曲は 1 曲） */
function track_preview_pending_count(PDO $pdo): int
{
    return (int)$pdo->query('SELECT COUNT(DISTINCT t.source, t.track_id)
        FROM song s
        JOIN track t ON t.source = s.track_source AND t.track_id = s.track_id
        LEFT JOIN track_preview p ON p.source = t.source AND p.track_id = t.track_id
        WHERE s.is_se = 0 AND p.track_id IS NULL')->fetchColumn();
}

/**
 * 覚えてある試聴の URL をまとめて読む（band.php の表示用。通信しない）。
 *   戻り値: [キー => URL または null（無かった）]。覚えていない曲・探し直す時期の曲は入らない
 */
function track_preview_cache_for(PDO $pdo, array $keys): array
{
    // 曲ごとに1回ずつ問い合わせると、曲が N 曲あれば N 回になる（N+1 問題）。
    // 「(source, track_id) のどれか」を OR でつないで、まとめて1回で読む。値は ? に入れる（SQL に直接書かない）
    $keys = array_values(array_unique($keys));
    $found = [];
    foreach (array_chunk($keys, 200) as $chunk) { // 長くなりすぎないよう200曲ずつ
        $where = [];
        $params = [];
        foreach ($chunk as $key) {
            [$source, $trackId] = explode(':', $key, 2);
            $where[] = '(source = ? AND track_id = ?)';
            array_push($params, $source, $trackId);
        }
        $st = $pdo->prepare('SELECT source, track_id, preview_url FROM track_preview
            WHERE (' . implode(' OR ', $where) . ')
            AND (preview_url IS NOT NULL OR checked_at > NOW() - INTERVAL ' . ALBUM_NOT_FOUND_RETRY_DAYS . ' DAY)');
        $st->execute($params);
        foreach ($st->fetchAll() as $row) {
            $found[$row['source'] . ':' . $row['track_id']] = $row['preview_url'];
        }
    }
    // 戻り値の並び・キーは今までと同じ（渡されたキーの順。覚えていない曲は入れない）
    $cache = [];
    foreach ($keys as $key) {
        if (array_key_exists($key, $found)) {
            $cache[$key] = $found[$key];
        }
    }
    return $cache;
}

/**
 * 紐付けた曲の「別のアプリで見つけた URL」の覚え書きを、まとめて読む（ページを表示するとき用）。
 *   $keys "spotify:xxxx" の配列。戻り値: [キー => URL または null（見つからなかった）]。覚えていない曲は入らない
 */
function track_link_cache_for(PDO $pdo, ?string $app, array $keys): array
{
    if (($app !== 'spotify' && $app !== 'apple_music') || !$keys) {
        return [];
    }
    // track_preview_cache_for と同じ理由で、曲ごとではなくまとめて1回で読む
    $keys = array_values(array_unique($keys));
    $found = [];
    foreach (array_chunk($keys, 200) as $chunk) {
        $where = [];
        $params = [];
        foreach ($chunk as $key) {
            [$source, $trackId] = explode(':', $key, 2);
            $where[] = '(source = ? AND track_id = ?)';
            array_push($params, $source, $trackId);
        }
        $params[] = $app;
        $st = $pdo->prepare('SELECT source, track_id, url FROM track_link_cache
            WHERE (' . implode(' OR ', $where) . ') AND app = ?
            AND (url IS NOT NULL OR checked_at > NOW() - INTERVAL ' . ALBUM_NOT_FOUND_RETRY_DAYS . ' DAY)');
        $st->execute($params);
        foreach ($st->fetchAll() as $row) {
            $found[$row['source'] . ':' . $row['track_id']] = $row['url'];
        }
    }
    $cache = [];
    foreach ($keys as $key) {
        if (array_key_exists($key, $found)) {
            $cache[$key] = $found[$key];
        }
    }
    return $cache;
}

/** 曲の情報を track テーブルに入れる（もうあれば最新の内容で上書き）。曲を紐付けて保存するとき用 */
function save_track(PDO $pdo, array $t): void
{
    $pdo->prepare('INSERT INTO track (source, track_id, title, artist_name, album_title, artwork_url, release_year)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE title = VALUES(title), artist_name = VALUES(artist_name),
                album_title = VALUES(album_title), artwork_url = VALUES(artwork_url), release_year = VALUES(release_year)')
        ->execute([$t['source'], $t['track_id'], $t['title'], $t['artist_name'], $t['album_title'], $t['artwork_url'], $t['release_year']]);
}

/**
 * 版違いの中から「メイン（オリジナル・アルバムの版）」を自動で選ぶための順位。小さいほどメインにふさわしい。
 *   0 … オリジナル・アルバム
 *   1 … シングル（アルバム名 = 曲名、または " - Single" / " - EP"）
 *   2 … ベスト・ライブ・リマスター・デラックス盤など（アルバム名か曲名の注記で判断）
 *   3 … アルバムが分からない（紐付けなし）
 * 同じ順位どうしは、発売年が古い方 → 演奏回数が多い方（呼ぶ側で比べる）
 */
const SONG_REISSUE_WORDS = '/(?<![a-z])(?:best|greatest|hits|collection|complete|singles|anthology|essential|selection|live|remaster\w*|deluxe'
    . '|edition|anniversary|expanded|tour|concert|unplugged|acoustic|remix(?:es)?|instrumental|karaoke|tribute|cover)(?![a-z])'
    . '|ベスト|ライブ|ライヴ|リマスター|コレクション|記念|完全版|カバー|トリビュート|オルゴール|カラオケ/iu';

function song_version_rank(?string $album, string $title, ?string $artist = null): int
{
    $album = trim((string)$album);
    if ($album === '') {
        return 3;
    }
    if (preg_match(SONG_REISSUE_WORDS, $album) || preg_match(SONG_REISSUE_WORDS, mb_substr($title, mb_strlen(song_title_core($title, $artist))))) {
        return 2; // 曲名の注記（"Let It Be - Remastered 2009" の " - Remastered 2009"）も見る
    }
    if (preg_match('/\s-\s(?:single|ep)\z/iu', $album)) {
        return 1;
    }
    // 両A面シングル "ファンファーレ / 春夏秋冬" も、どれかが曲名ならシングル
    $titleKey = song_title_key($title, $artist);
    foreach (preg_split('#\s*[/／]\s*#u', $album) as $part) {
        if (song_title_key($part, $artist) === $titleKey) {
            return 1;
        }
    }
    return 0;
}

/**
 * 歌詞検索の Gemini の答え（1行に「曲名 | アーティスト | 確信度」）を候補の配列にする。
 * 番号・記号の行頭や、形の合わない行（説明など）は読み飛ばす。
 */
function lyrics_parse_lines(string $text): array
{
    $out = [];
    foreach (preg_split('/\R/u', $text) ?: [] as $line) {
        $parts = array_map('trim', explode('|', $line));
        if (count($parts) < 3) continue;
        $title = trim(preg_replace('/^\s*(?:\d+[.)．、]|[-*・])\s*/u', '', $parts[0]) ?? '', " *`「」");
        $artist = trim($parts[1], " *`");
        $confidence = strtolower(trim($parts[2], " *`"));
        if ($title === '' || $artist === '' || !in_array($confidence, ['high', 'medium', 'low'], true)) continue;
        $out[] = ['title' => $title, 'artist' => $artist, 'confidence' => $confidence];
    }
    return $out;
}
