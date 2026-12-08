<?php
/**
 * =====================================================================
 *  api_shuffle.php — シャッフル再生する曲の一覧（JSON）。player.php の外枠が呼ぶ
 * =====================================================================
 *  YouTube は、MP3（YouTube の区分の音源。band_audio / band_drive_file の video_id。migrations/153）とセットリストとチャプター（audio_key 'y:動画ID'）がそろった動画だけ
 *  解析で入れて未確認のセトリ（band.setlist_unconfirmed）・チャプター（band_audio_unconfirmed）は流さない（migrations/160。band.php の「確認済みにする」で外れる）
 *    その MP3 を MIX と同じ区切り（MC・通し）で流す（yt = true。絞り込みは YouTube 側）。曲は video_chapter_songs
 *  リクエスト（GET）: ?scope=all | ?scope=live&id=ライブID | ?scope=band&id=バンドID | ?scope=member&id=メンバーID（その人が演奏した曲） | ?scope=artist&id=アーティストID（そのアーティストの曲）
 *  レスポンス: {"items": [{song_id, title, artist_id, artist, art, album, band_id, band, live_id, live, year, players, src, size, start_ms, end_ms, through_end_ms, mc_ms, mc_kind, intro_ms}, ...]}（並びはライブ・出演順・時間順 = シャッフルしないときの順。混ぜるのは JS）
 *  曲の区切りは音源のチャプター（band_audio_chapter。説明は migrations/130）:
 *    曲チャプターの n 番目 = SE を除いた n 番目の曲（band.php のプレーヤーと同じ数え方）。終わり = 次のチャプター（MC も含む）。最後は null（ファイルの最後まで）
 *    MC のチャプターから始まる区間は流さない（MC は自動で飛ぶ）
 *    通し: mc_ms = 曲のあとの最初の MC・SE（mc_kind = 'mc' | 'se'）。intro_ms = 1曲目より前の最初の MC・SE（冒頭。intro_kind = 'mc' | 'se'。その曲の前から流す。無ければ null）
 *  同じ曲が2つの音源にあるときは先のものだけ。MIX（a: / d:）を YouTube（y:）より先に読むので、MIX にある曲は MIX で、MIX にチャプターの無い曲だけ YouTube で流す。大きさがわからない音源（ドライブの size が NULL）は途中から流せないので除く
 *  art = 紐付けた曲のジャケット（無ければ null）。album = そのアルバム名（無ければ null）。artist = コピー元のアーティスト（オムニバスのバンドは曲ごと。オリジナルなどで無ければ null）
 *  players = 演奏者 [{id, name, parts: [{s: 楽器の略称, c: instrument_class, t: 楽器名}]}]（楽器の並び順）。曲ごとの登録が無い曲はバンドのメンバー全員
 *  ?lives=1: バンド・日付・YouTube かの組ごとに1つ（year, live_id, live, date, band_id, band, yt と曲数 n だけ）。絞り込みのモーダルとチップの曲数用
 *  読むだけなので GET（CSRF のトークンは要らない）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/live_image.php'; // LIVE_IMAGE_DIR・live_file_disk_name
require_once __DIR__ . '/lib/youtube.php';    // band_video_urls・youtube_video_id
require_once __DIR__ . '/lib/tracks.php';       // track_listen_url（ジャケットを押したときのアルバムのモーダル）
require_once __DIR__ . '/lib/audio_stream.php'; // audio_orig_size（音源は 160 に置き換えるので、data-size は元の大きさ）
require_once __DIR__ . '/lib/repository.php'; // setlist_hidden_sql
require_once __DIR__ . '/lib/tabs.php';          // tab_song_key（曲名を押すと楽曲データベースのモーダル）

header('Content-Type: application/json; charset=utf-8');
if (current_user() === null) {
    http_response_code(401);
    echo json_encode(['error' => 'ログインしてください'], JSON_UNESCAPED_UNICODE);
    exit;
}

$pdo = db();
$scope = (string)($_GET['scope'] ?? 'all');
$id = (int)($_GET['id'] ?? 0);
$where = match ($scope) {
    'live' => 'd.live_id = ?',
    'band' => 'b.band_id = ?',
    'member' => 'b.band_id IN (SELECT band_id FROM band_member WHERE member_id = ?)',
    'artist' => '(b.artist_id = ? OR b.band_id IN (SELECT band_id FROM song WHERE artist_id = ?))', // 曲ごとに絞るのは下
    default => '1 = 1',
};
$params = match ($scope) {
    'live', 'band', 'member' => [$id],
    'artist' => [$id, $id],
    default => [],
};

$st = $pdo->prepare("SELECT c.band_id, c.audio_key, c.kind, c.song_no, c.at_ms, b.name AS band, l.live_id, l.name AS live, l.fiscal_year, d.held_on
    FROM band_audio_chapter c
    JOIN band b ON b.band_id = c.band_id
    JOIN live_day d ON d.live_day_id = b.live_day_id
    JOIN live l ON l.live_id = d.live_id
    WHERE ($where) AND NOT " . setlist_hidden_sql('b') . " -- 出演まで非公開のバンドは流さない
    ORDER BY l.fiscal_year, l.live_id, d.held_on IS NULL, d.held_on, d.live_day_id, b.play_order, b.band_id, c.audio_key LIKE 'y:%', c.audio_key, c.at_ms, c.chapter_id"); // 出演順（live.php と同じ）→ MIX が先 → 時間順
$st->execute($params);
$groups = []; // "band_id|audio_key" => 時間順のチャプター
foreach ($st as $r) {
    $groups[$r['band_id'] . '|' . $r['audio_key']][] = $r;
}
// 範囲のバンド（出演順）。YouTube の曲の情報と、MIX と YouTube を混ぜて並べる順番に使う
$st = $pdo->prepare("SELECT b.band_id, b.name AS band, b.youtube_url, b.setlist_unconfirmed, b.artist_id, a.name AS artist, l.live_id, l.name AS live, l.fiscal_year, d.held_on
    FROM band b
    JOIN live_day d ON d.live_day_id = b.live_day_id
    JOIN live l ON l.live_id = d.live_id
    LEFT JOIN artist a ON a.artist_id = b.artist_id AND b.is_omnibus = 0
    WHERE ($where) AND NOT " . setlist_hidden_sql('b') . " -- 出演まで非公開のバンドは流さない
    ORDER BY l.fiscal_year, l.live_id, d.held_on IS NULL, d.held_on, d.live_day_id, b.play_order, b.band_id");
$st->execute($params);
$bandRows = [];
foreach ($st as $r) {
    $bandRows[(int)$r['band_id']] = $r + ['rank' => count($bandRows)];
}
$videoUrls = band_video_urls($pdo, array_values($bandRows)); // band_id => [URL, ...]（リンクのあるバンドだけ）
$bandIds = array_values(array_unique([...array_map(static fn($g) => (int)$g[0]['band_id'], $groups), ...array_keys($videoUrls)]));
if (!$bandIds) {
    echo json_encode(['items' => []]);
    exit;
}
$in = implode(',', array_fill(0, count($bandIds), '?'));
$st = $pdo->prepare("SELECT CONCAT(band_id, '|', audio_key) FROM band_audio_unconfirmed WHERE band_id IN ($in)");
$st->execute($bandIds);
$unconfirmed = array_flip($st->fetchAll(PDO::FETCH_COLUMN)); // "band_id|audio_key"（未確認のチャプター）

// セトリ（SE 以外・セトリ順）
$songs = [];
$st = $pdo->prepare("SELECT s.song_id, s.band_id, s.title, s.is_se, s.track_no, s.video_start, s.video_no, t.artwork_url, t.album_title,
    t.source, t.track_id, t.title AS track_title, t.artist_name AS track_artist, t.release_year, a.artist_id, a.name AS artist
    FROM song s
    JOIN band b ON b.band_id = s.band_id
    LEFT JOIN track t ON t.source = s.track_source AND t.track_id = s.track_id
    LEFT JOIN artist a ON a.artist_id = IF(b.is_omnibus = 1 OR s.is_se = 1, s.artist_id, b.artist_id)
    WHERE s.band_id IN ($in) AND NOT " . setlist_hidden_sql('b') . " ORDER BY s.band_id, s.track_no");
$st->execute($bandIds);
$ses = []; // バンドの SE（セトリの順。アーティストは曲ごと）。n 個目の SE のチャプター = n 個目の SE（assets/app_player.js と同じ当て方）
foreach ($st as $r) {
    if ($r['is_se']) $ses[(int)$r['band_id']][] = $r; else $songs[(int)$r['band_id']][] = $r;
}
// ジャケットを押したときのアルバムのモーダル（band.php のセトリの album_open_attrs と同じ中身）
$viewerApp = member_music_app($pdo, current_user()['member_id'] ?? null);
$albumOf = static fn(array $s): ?array => $s['source'] === null ? null : [
    'title' => (string)($s['album_title'] ?? $s['track_title']),
    'artist' => (string)$s['track_artist'],
    'year' => $s['release_year'] ? (int)$s['release_year'] : null,
    'art' => album_large_art($s['artwork_url']),
    'app' => listen_app($viewerApp, (string)$s['source']),
    'url' => track_listen_url($viewerApp, ['source' => $s['source'], 'track_id' => $s['track_id'], 'title' => $s['track_title'], 'artist_name' => $s['track_artist']]),
];
// SE の間に出す曲名・ジャケット
$seInfo = static fn(?array $s): ?array => $s === null ? null : [
    'alb' => $albumOf($s),
    'title' => (string)$s['title'],
    'art' => $s['artwork_url'] ? preg_replace('/\d+x\d+bb/', '300x300bb', (string)$s['artwork_url']) : null,
    'artist' => $s['artist'] !== null ? (string)$s['artist'] : null,
    'album' => $s['album_title'] !== null ? (string)$s['album_title'] : null,
];

// 演奏者: 曲ごと（song_performer）と、無いときに使うバンドのメンバー（band_member）。楽器の並び順（Vo が先頭）
$addPlayer = static function (?array &$list, array $r): void { // ?array: 初めての曲・バンドは null で来る
    $list[(int)$r['member_id']] ??= ['id' => (int)$r['member_id'], 'name' => (string)$r['name'], 'parts' => []];
    $list[(int)$r['member_id']]['parts'][] = ['s' => (string)$r['short_name'], 'c' => instrument_class((string)$r['short_name']), 't' => (string)$r['inst']];
};
$songPlayers = [];
$st = $pdo->prepare("SELECT sp.song_id, m.member_id, m.name, i.short_name, i.name AS inst FROM song_performer sp
    JOIN member m ON m.member_id = sp.member_id JOIN instrument i ON i.instrument_id = sp.instrument_id
    WHERE sp.band_id IN ($in) ORDER BY i.sort_order, m.member_id");
$st->execute($bandIds);
foreach ($st as $r) {
    $addPlayer($songPlayers[(int)$r['song_id']], $r);
}
$bandPlayers = [];
$st = $pdo->prepare("SELECT bm.band_id, m.member_id, m.name, i.short_name, i.name AS inst FROM band_member bm
    JOIN member m ON m.member_id = bm.member_id JOIN instrument i ON i.instrument_id = bm.instrument_id
    WHERE bm.band_id IN ($in) ORDER BY i.sort_order, m.member_id");
$st->execute($bandIds);
foreach ($st as $r) {
    $addPlayer($bandPlayers[(int)$r['band_id']], $r);
}

// 音源の URL と大きさ。バンドに紐付いたまま残っているものだけ
$src = []; // "band_id|audio_key" => [url, size]
$ytFile = []; // "band_id|y:動画ID" => [url, size]（YouTube の区分の音源。先のものだけ）
$st = $pdo->prepare("SELECT image_id, band_id, file_name, video_id FROM band_audio WHERE band_id IN ($in) ORDER BY sort_order, image_id");
$st->execute($bandIds);
foreach ($st as $r) {
    $path = LIVE_IMAGE_DIR . '/' . live_file_disk_name((string)$r['file_name']);
    if (is_file($path)) {
        $s = ['attach_image?k=band_audio&id=' . (int)$r['image_id'], audio_orig_size($path)];
        if ($r['video_id'] !== null) {
            $ytFile[$r['band_id'] . '|y:' . $r['video_id']] ??= $s;
        } else {
            $src[$r['band_id'] . '|a:' . $r['image_id']] = $s;
        }
    }
}
$st = $pdo->prepare("SELECT band_id, file_id, size, video_id FROM band_drive_file WHERE band_id IN ($in) AND mime_type LIKE 'audio/%' AND size IS NOT NULL ORDER BY sort_order");
$st->execute($bandIds);
foreach ($st as $r) {
    $s = ['drive_audio?band=' . (int)$r['band_id'] . '&f=' . rawurlencode((string)$r['file_id']), (int)$r['size']];
    if ($r['video_id'] !== null) {
        $ytFile[$r['band_id'] . '|y:' . $r['video_id']] ??= $s;
    } else {
        $src[$r['band_id'] . '|d:' . $r['file_id']] = $s;
    }
}

// YouTube のチャプター（'y:動画ID'）: [動画 ID, 何本目, 全部で何本]。流すのは YouTube の区分の音源（MP3）がある動画だけ
$ytKeys = [];
foreach ($videoUrls as $bandId => $urls) {
    foreach ($urls as $no => $url) {
        $vid = youtube_video_id($url);
        if ($vid !== null && isset($ytFile[$bandId . '|y:' . $vid])) {
            $src[$bandId . '|y:' . $vid] = $ytFile[$bandId . '|y:' . $vid];
            $ytKeys[$bandId . '|y:' . $vid] = [$vid, $no, count($urls)];
        }
    }
}

$items = [];
$seen = [];
foreach ($groups as $key => $chs) {
    $bandId = (int)$chs[0]['band_id'];
    if (!isset($src[$key]) || isset($unconfirmed[$key]) || !empty($bandRows[$bandId]['setlist_unconfirmed'])) {
        continue; // 音源が無い・未確認
    }
    $yt = $ytKeys[$key] ?? null;
    $list = $yt ? video_chapter_songs($songs[$bandId] ?? [], $yt[1], $yt[2]) : $songs[$bandId] ?? [];
    $seList = array_values(array_filter($ses[$bandId] ?? [], static fn($s) => !$yt || $yt[2] < 2 || (int)$s['video_no'] === $yt[1])); // shortcut: MIX の音源が2本以上でも分けない
    // 曲のチャプターが当たる曲: song_no（migrations/157）、無ければ前の曲 + 1。0 = 曲なし（番号は1つ数え、曲としては流さない）。app_player.js の render と同じ
    $blank = static fn($ch) => $ch['kind'] === 'song' && $ch['song_no'] !== null && (int)$ch['song_no'] === 0;
    $n = 0;
    $firstNo = null;
    $introSe = 0; // 1つ目の曲より前の SE のチャプターの数（冒頭の SE）
    foreach ($chs as $ch) {
        if ($ch['kind'] === 'song') {
            $firstNo ??= (int)($ch['song_no'] ?: 1);
        } elseif ($ch['kind'] === 'se' && $firstNo === null) {
            $introSe++;
        }
    }
    $start = (int)($list[($firstNo ?? 1) - 1]['track_no'] ?? PHP_INT_MAX);
    // 1つ目の曲より前の SE は、冒頭の SE のチャプターに当たる分（1つ目の曲の直前から）だけ残して飛ばす（録音が途中から始まるときのため）
    $seSkip = max(0, count(array_filter($seList, static fn($s) => (int)$s['track_no'] < $start)) - $introSe);
    $seNo = []; // チャプターの番号 => この音源の何個目の SE か
    foreach ($chs as $j => $ch) {
        if ($ch['kind'] === 'se') $seNo[$j] = $seSkip + count($seNo);
    }
    foreach ($chs as $i => $c) {
        if ($c['kind'] !== 'song') {
            continue;
        }
        $n = $c['song_no'] !== null && !$blank($c) ? (int)$c['song_no'] : $n + 1;
        $song = $blank($c) ? null : $list[$n - 1] ?? null;
        if ($song === null || isset($seen[$song['song_id']])) {
            continue; // チャプターが曲数より多い分・別の音源で出た曲は流さない
        }
        $players = $songPlayers[(int)$song['song_id']] ?? $bandPlayers[$bandId] ?? [];
        if ($scope === 'member' && !isset($players[$id])) {
            continue; // その人が演奏していない曲
        }
        if ($scope === 'artist' && (int)$song['artist_id'] !== $id) {
            continue; // 別のアーティストの曲（オムニバスのバンドなど）
        }
        $seen[$song['song_id']] = true;
        // 通し（曲間も流す）の終わり = 次の曲のチャプター（間の「終わり」・MC は越える）。後ろに曲が無ければ最初の「終わり」、それも無ければファイルの最後（null）
        // mc = 次の曲までの最初の MC のチャプター（その位置から曲名を「MC」に）。無ければ null
        $thru = null;
        $firstEnd = null;
        $mc = null;
        $mcKind = null;
        $mcJ = null;
        $intro = $introJ = $introKind = null; // 冒頭の MC・SE: この曲より前に曲のチャプターが無いときだけ
        for ($j = 0; $j < $i; $j++) {
            if ($chs[$j]['kind'] === 'song') { $intro = $introJ = $introKind = null; break; }
            if (($chs[$j]['kind'] === 'se' || $chs[$j]['kind'] === 'mc') && $intro === null) { $intro = (int)$chs[$j]['at_ms']; $introJ = $j; $introKind = $chs[$j]['kind']; }
        }
        for ($j = $i + 1; isset($chs[$j]); $j++) {
            $k = $chs[$j]['kind'];
            if ($blank($chs[$j])) $k = 'blank'; // 曲なしは通しで流し、曲名を「未登録」に（player.js の gapLabel）
            if ($k === 'song') { $thru = (int)$chs[$j]['at_ms']; break; }
            if (($k === 'mc' || $k === 'se' || $k === 'blank') && $mc === null) { $mc = (int)$chs[$j]['at_ms']; $mcKind = $k; $mcJ = $j; }
            else $firstEnd ??= (int)$chs[$j]['at_ms'];
        }
        if ($thru === null) {
            $thru = $firstEnd;
            if ($mc !== null && $thru !== null && $mc >= $thru) $mc = $mcKind = null; // 最後の曲の「終わり」より後の MC は流さない
        }
        $items[] = [
            'song_id'  => (int)$song['song_id'],
            'title'    => (string)$song['title'],
            'key'      => tab_song_key($song['source'], $song['track_id'], $song['artist_id'] !== null ? (int)$song['artist_id'] : null, $bandId, (string)$song['title'], $song['artist']), // band.php のセトリの曲名リンクと同じ
            'artist_id' => $song['artist_id'] !== null ? (int)$song['artist_id'] : null,
            'artist'   => $song['artist'] !== null ? (string)$song['artist'] : null,
            'art'      => $song['artwork_url'] ? preg_replace('/\d+x\d+bb/', '300x300bb', (string)$song['artwork_url']) : null, // band.php のセトリと同じ 300px 版
            'album'    => $song['album_title'] !== null ? (string)$song['album_title'] : null,
            'alb'      => $albumOf($song),
            'band_id'  => $bandId,
            'band'     => (string)$c['band'],
            'live_id'  => (int)$c['live_id'],
            'live'     => (string)$c['live'],
            'players'  => array_values($players),
            'year'     => (int)$c['fiscal_year'],
            'date'     => $c['held_on'], // 出演日（絞り込みでライブを日付順に並べる）
            'src'      => $src[$key][0],
            'size'     => $src[$key][1],
            'start_ms' => (int)$c['at_ms'],
            'end_ms'   => isset($chs[$i + 1]) ? (int)$chs[$i + 1]['at_ms'] : null,
            'through_end_ms' => $thru,
            'mc_ms'    => $mc,
            'mc_kind'  => $mcKind,
            'intro_ms' => $intro,
            'intro_kind' => $introKind,
            'intro_se' => $introKind === 'se' ? $seInfo($seList[$seNo[$introJ]] ?? null) : null,
            'mc_se'    => $mc !== null && $mcKind === 'se' ? $seInfo($seList[$seNo[$mcJ]] ?? null) : null,
            '_o'       => [$bandRows[$bandId]['rank'] ?? 0, (int)$song['track_no']],
        ] + ($yt ? ['yt' => substr($key, strpos($key, '|y:') + 3)] : []); // 動画ID（プレイヤーの YouTube の印から動画へ）
    }
}

// 出演順・セトリ順に（MIX と YouTube が混ざるため並べ直す）
usort($items, static fn($x, $y) => $x['_o'] <=> $y['_o']);
foreach ($items as &$it) {
    unset($it['_o']);
}
unset($it);
if (isset($_GET['lives'])) { // 絞り込み（player.js）が使う分だけ。サイト全体の一覧は 300KB を超え、本番は圧縮されない
    $lives = [];
    foreach ($items as $it) {
        $k = $it['band_id'] . '|' . $it['date'] . '|' . isset($it['yt']);
        $lives[$k] ??= ['year' => $it['year'], 'live_id' => $it['live_id'], 'live' => $it['live'], 'date' => $it['date'], 'band_id' => $it['band_id'], 'band' => $it['band'], 'n' => 0] + (isset($it['yt']) ? ['yt' => true] : []);
        $lives[$k]['n']++;
    }
    $items = array_values($lives);
}
echo json_encode(['items' => $items], JSON_UNESCAPED_UNICODE);
