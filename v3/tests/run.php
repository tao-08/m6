<?php
// 取り込み処理の簡易テスト:  php v2/tests/run.php
declare(strict_types=1);

function config($key = null) { return null; }
require __DIR__ . '/../lib/import/parsers.php';
require __DIR__ . '/../lib/albums.php'; // itunes.php と spotify.php も読み込まれる
const DAY_LABELS = ['1日目', '2日目', '3日目', '教室ライブ']; // lib/bootstrap.php の定数（テストでは bootstrap を読まないので同じものを置く）
function youtube_url_valid(string $url): bool { return true; } // lib/bootstrap.php の関数（テストでは bootstrap を読まないので仮のもの）
require __DIR__ . '/../lib/youtube.php';
require __DIR__ . '/../lib/drive.php';

$failed = 0;
function check(string $label, mixed $actual, mixed $expected): void
{
    global $failed;
    if ($actual === $expected) {
        echo "  ok   {$label}\n";
        return;
    }
    $failed++;
    echo "  FAIL {$label}\n       expected: " . json_encode($expected, JSON_UNESCAPED_UNICODE)
        . "\n       actual:   " . json_encode($actual, JSON_UNESCAPED_UNICODE) . "\n";
}

echo "削除したファイルの保管\n";
require_once __DIR__ . '/../lib/live_image.php';
$trashName = bin2hex(random_bytes(8)) . '.jpg';
if (!is_dir(LIVE_IMAGE_DIR)) {
    mkdir(LIVE_IMAGE_DIR, 0775, true);
}
file_put_contents(LIVE_IMAGE_DIR . '/' . $trashName, 'x');
file_put_contents(LIVE_IMAGE_DIR . '/t_' . $trashName, 'x');
live_image_trash($trashName);
check('削除すると元の場所から消える', is_file(LIVE_IMAGE_DIR . '/' . $trashName), false);
check('戻せる（サムネイルも）', [live_image_untrash($trashName), is_file(LIVE_IMAGE_DIR . '/t_' . $trashName)], [true, true]);
live_image_trash($trashName);
touch(LIVE_IMAGE_DIR . '/trash/' . $trashName, time() - (LIVE_TRASH_DAYS + 1) * 86400);
touch(LIVE_IMAGE_DIR . '/trash/t_' . $trashName, time() - (LIVE_TRASH_DAYS + 1) * 86400);
live_trash_purge();
check('30日を過ぎると戻せない', live_image_untrash($trashName), false);

echo "text helpers\n";
check('全角括弧の吸収', band_key('ヨルシカ（安田）'), band_key('ヨルシカ(安田)'));
check('大文字小文字・空白', band_key('KingGnu'), band_key('King Gnu'));
check('代表者付き名称', band_split_suffix('ハンブレッダーズ（郡山）'), ['ハンブレッダーズ', '郡山']);
check('姓名間スペースは1人', split_member_names('岩﨑 太一'), ['岩﨑太一']);
check('中黒区切り', split_member_names('山田太郎・佐藤花子'), ['山田太郎', '佐藤花子']);
check('空白区切りの2人', split_member_names('山田太郎 佐藤花子'), ['山田太郎', '佐藤花子']);
check('空白3つは姓名ずつ2人', split_member_names('林 咲太 石川 陽暉'), ['林咲太', '石川陽暉']);
check('空白3つでも括弧つきは1人', split_member_names('林 咲太 石川 陽暉(Gt)'), ['林咲太石川陽暉(Gt)']);
check('空白2つは1人のまま', split_member_names('林 咲太 石川陽暉'), ['林咲太石川陽暉']);
check('未定は無視', split_member_names('未定'), []);
check('ローマ字の名前は1人', split_member_names('Jung Yeonwoo'), ['Jung Yeonwoo']);
check('ローマ字の名前+楽器は1人', split_member_names('CHOI JEONGIN(Vn)'), ['CHOI JEONGIN(Vn)']);
check('ローマ字の名前を読点で2人', split_member_names('LEE JUNGHOO、日野佑香'), ['LEE JUNGHOO', '日野佑香']);
$r = parse_roster([['バンド名', 'Vo(Gt.)', 'Gt.1', 'Ba.', 'Dr.', '曲数', '人数'], ['X', '山田太郎', '山田 太郎', '佐藤花子', '鈴木一郎', '3', '9']]);
check('名簿の人数: 同じ人が2つの欄にいても1人（人数の列は使わない）', $r['bands'][0]['member_count'], 3);
check('名簿の曲数は読む', $r['bands'][0]['song_count'], 3);
check('見出しの日本語', array_map('normalize_part', ['ボーカル（ギタボ）', 'ギター１', 'バッキング', 'リード', 'ベース', 'ドラム', 'キーボード']), ['Vo', 'Gt', 'Gt', 'Gt', 'Ba', 'Dr', 'Key']);
check('異体字', member_key('岩﨑太一'), member_key('岩崎太一'));
$ph = fn(string $t, float $y, float $x0, float $x1) => ['text' => $t, 'yc' => $y, 'x0' => $x0, 'x1' => $x1];
check('PDF の折り返しは詰める', pdf_join_cell([$ph('GENERATION（谷', 10, 100, 160), $ph('ヶ崎）', 20, 100, 120)]), 'GENERATION（谷ヶ崎）');
check('PDF の縦に2人は分ける', pdf_join_cell([$ph('伊藤和奏', 10, 110, 131), $ph('小坂知都乃（Vn.）', 20, 98, 143)]), '伊藤和奏 小坂知都乃（Vn.）');
$wd = fn(string $t, float $x0, float $x1, float $y) => ['text' => $t, 'x0' => $x0, 'x1' => $x1, 'y0' => $y, 'y1' => $y + 5];
$pdfCols = null;
check('PDF で隣の欄にはみ出して接した文字を分ける', pdf_words_to_rows([
    $wd('バンド名', 10, 30, 10), $wd('Ba.', 100, 110, 10), $wd('Dr.', 150, 160, 10),
    $wd('GOING', 5, 15, 30), $wd('UNDER', 16.4, 26, 30), $wd('奥山航太郎', 92, 117, 30), $wd('小豆畑健吾・東哲平・福地龍之介', 117.2, 192, 30),
], $pdfCols), [['バンド名', 'Ba.', 'Dr.'], ['GOING UNDER', '奥山航太郎', '小豆畑健吾・東哲平・福地龍之介']]);
$pdfCols = null;
check('PDF の左寄せの短いバンド名を番号列に入れない', pdf_words_to_rows([
    $wd('バンド名', 128, 157, 56), $wd('Vo(Gt.)', 200, 225, 56),
    $wd('1', 68, 72, 71), $wd('kobore', 89, 114, 71), $wd('斉藤弘汰', 200, 230, 71),
    $wd('3', 68, 72, 86), $wd('People', 89, 114, 86), $wd('In', 116, 122, 86), $wd('The', 124, 136, 86), $wd('Box', 138, 152, 86), $wd('室田紘志', 200, 230, 86),
], $pdfCols), [['', 'バンド名', 'Vo(Gt.)'], ['1', 'kobore', '斉藤弘汰'], ['3', 'People In The Box', '室田紘志']]);
$pdfCols = null;
check('PDF で右の欄にはみ出して重なった長いバンド名を分ける', pdf_words_to_rows([
    $wd('バンド名', 127, 155, 108), $wd('Vo(Gt.)', 185, 209, 108), $wd('Gt.1', 235, 249, 108),
    $wd('1', 94, 98, 128), $wd('THEE', 108.7, 127.6, 128), $wd('MICHELLE', 129.7, 166.4, 128), $wd('GUN', 168.6, 184.6, 128),
    $wd('長谷川優', 183.4, 210.8, 128), $wd('ELEPHANT', 186.6, 224.9, 128), $wd('齋藤恭平', 228.1, 255.6, 128),
    $wd('2', 94, 98, 148), $wd('ハンブレ', 108.7, 135.9, 148), $wd('斉藤弘汰', 183.4, 210.8, 148), $wd('金井梨花', 228.1, 255.6, 148),
    $wd('3', 94, 98, 168), $wd('マカえん', 108.7, 135.9, 168), $wd('斉藤弘汰', 183.4, 210.8, 168), $wd('藤本祥太', 228.1, 255.6, 168),
    $wd('4', 94, 98, 188), $wd('羊文学', 108.7, 129.3, 188), $wd('黒澤梅乃', 183.4, 210.8, 188), $wd('鹿間裕己', 228.1, 255.6, 188),
], $pdfCols), [['', 'バンド名', 'Vo(Gt.)', 'Gt.1'], ['1', 'THEE MICHELLE GUN ELEPHANT', '長谷川優', '齋藤恭平'],
    ['2', 'ハンブレ', '斉藤弘汰', '金井梨花'], ['3', 'マカえん', '斉藤弘汰', '藤本祥太'], ['4', '羊文学', '黒澤梅乃', '鹿間裕己']]);
check('PDF の康熙部首（⾧→長）', split_member_names("\u{2FA7}谷川優"), ['長谷川優']);
check('パート見出し', array_map('normalize_part', ['Vo(Gt.)', 'Gt.1', 'Gt2', 'Ba.', 'Dr.', 'Key./その他', '曲数']), ['Vo', 'Gt', 'Gt', 'Ba', 'Dr', 'Key', null]);
check('時刻（1セル）', extract_times('13:30〜14:00'), ['13:30', '14:00']);
check('誤字候補', names_look_similar(member_key('清水啓之介'), member_key('清水啓乃介')), true);
check('苗字だけ', names_look_similar(member_key('皆川'), member_key('皆川桜')), true);
check('別人', names_look_similar(member_key('斉藤豪'), member_key('斉藤弘汰')), false);
check('アーティスト: 記号・空白・全角の違い', artists_look_similar(artist_key('Mrs. GREEN APPLE'), artist_key('ｍｒｓ green apple')), true);
check('アーティスト: 先頭の The', artists_look_similar(artist_key('The BAWDIES'), artist_key('BAWDIES')), true);
check('アーティスト: 1文字違い', artists_look_similar(artist_key('Official髭男dism'), artist_key('Offical髭男dism')), true);
check('アーティスト: 括弧付き', artists_look_similar(artist_key('ヨルシカ'), artist_key('ヨルシカ(安田)')), true);
check('アーティスト: 別物', artists_look_similar(artist_key('YUI'), artist_key('YUKI')), false);
check('アーティスト: 短すぎる頭一致は拾わない', artists_look_similar(artist_key('Mr.'), artist_key('Mrs. GREEN APPLE')), false);

echo "timetable\n";
$tt = parse_timetable([
    ['', '', '', 'ライブハウス2日目', '会場', '新宿テスト', ''],
    ['時間', '', '持ち時間', 'バンド名', '曲数', '人数', 'key'],
    ['11:00', '', '', '集合', '', '', ''],
    ['11:30', '11:50', '20', 'バンドA', '3', '4', ''],
    ['11:50', '12:20', '30', '休憩', '', '', ''],
    ['12:20', '12:50', '30', 'バンドB(山田)', '4', '5', '私物(エレピ)'],
]);
check('ライブ名', $tt['live_name'], 'ライブハウス');
check('日程ラベル', $tt['label'], '2日目');
check('会場', $tt['venue'], '新宿テスト');
check('バンド数', count(array_filter($tt['slots'], fn($s) => $s['is_band'])), 2);
check('休憩はバンドではない', $tt['slots'][1]['is_band'], false);
check('終了時刻', $tt['slots'][2]['end_time'], '12:50');
check('中にライブ名があればファイル名は使わない', apply_filename_hints($tt, '2024年度_文化祭_1日目.pdf')['live_name'], 'ライブハウス');
check('中に日程があればファイル名の日目は使わない', apply_filename_hints($tt, '2024年度_文化祭_1日目.pdf')['label'], '2日目');
check('中に無い年はファイル名から', apply_filename_hints($tt, '2024年度_文化祭_1日目.pdf')['hint_year'], 2024);

echo "filename hints\n";
$header = [['時間', '', '持ち時間', 'バンド名', '曲数', '人数'], ['11:30', '11:50', '20', 'バンドA', '3', '4']];
$bare = parse_timetable($header); // タイトル・日付・会場が何も無いタイムテーブル
$h = apply_filename_hints($bare, '2024年度_文化祭ライブ_2日目_タイムテーブル(最終版).pdf');
check('ファイル名からライブ名', $h['live_name'], '文化祭ライブ');
check('ファイル名から日程', $h['label'], '2日目');
check('ファイル名から年度', [$h['hint_year'], $h['hint_fiscal']], [2024, true]);
$h = apply_filename_hints($bare, '20241206 クリスマスライブ.csv');
check('8桁の日付', [$h['hint_year'], $h['month'], $h['day'], $h['live_name']], [2024, 12, 6, 'クリスマスライブ']);
$h = apply_filename_hints($bare, '新歓ライブ 2025 4.12 TT.xlsx');
check('西暦と月日', [$h['hint_year'], $h['hint_fiscal'], $h['month'], $h['day'], $h['live_name']], [2025, false, 4, 12, '新歓ライブ']);
$h = apply_filename_hints($bare, 'ライブ.xlsx［3日目］');
check('シート名から日程', [$h['label'], $h['live_name'], $h['hint_year']], ['3日目', 'ライブ', null]);
$t = parse_timetable([['2023年度 追いコンライブ', '3月10日'], ...$header]);
check('タイトルの年度はライブ名から外す', [$t['live_name'], $t['hint_year'], $t['hint_fiscal']], ['追いコンライブ', 2023, true]);
check('数字だけの「12月」を年にしない', find_year_hint('12月ライブ')['year'], null);

echo "roster\n";
$roster = parse_roster([
    ['バンド名', 'Vo(Gt.)', 'Gt.1', 'Gt.2', 'Ba.', 'Dr.', 'Key.', '曲数', 'マイク', 'Key'],
    ['バンドA', '山田太郎', '', '', '佐藤花子', '鈴木一郎', '', '3', '2', ''],
    ['バンドB（山田）', '山田太郎', '高橋次郎', '', '山田太郎', '鈴木一郎', '田中三郎', '4', '1', '私物'],
    ['バンドB（伊藤）', '伊藤四郎', '', '', '佐藤花子', '鈴木一郎', '', '4', '1', ''],
]);
check('パート列', array_column($roster['columns'], 'part'), ['Vo', 'Gt', 'Gt', 'Ba', 'Dr', 'Key']);
$roster = $roster['bands'];
check('メンバー数', count($roster[1]['members']), 5);
check('入力欄用のセル', $roster[1]['cells'][1], '山田太郎');
check('兼任（Vo と Ba）', array_column(array_filter($roster[1]['members'], fn($m) => $m['name'] === '山田太郎'), 'part'), ['Vo', 'Ba']);
check('照合: 完全一致', match_roster_band(['band_name' => 'バンドA', 'song_count' => 3, 'member_count' => 3], $roster), 0);
check('照合: 括弧の表記ゆれ', match_roster_band(['band_name' => 'バンドB(山田)', 'song_count' => 4, 'member_count' => 5], $roster), 1);
check('照合: 括弧なし→代表者で特定不可', match_roster_band(['band_name' => 'バンドB', 'song_count' => 4, 'member_count' => 5], $roster), null);
check('照合: 括弧の中に2人', match_roster_band(['band_name' => 'バンドB（伊藤・佐藤）', 'song_count' => 4, 'member_count' => 3], $roster), 2);
check('照合: 括弧の中の2人目がいない', match_roster_band(['band_name' => 'バンドB（伊藤・高橋）', 'song_count' => 4, 'member_count' => 3], $roster), null);
$slot = fn(string $n, int $songs, ?int $people) => ['band_name' => $n, 'song_count' => $songs, 'member_count' => $people];
check('残り物: 曲数と人数が同じ相手が1つ', match_leftover_bands(['0:1' => $slot('ASIAN KUNG-FU GENERATION', 3, 3)], [0 => $roster[0], 2 => $roster[2]]), ['0:1' => 0]);
check('残り物: 候補が2つなら決めない', match_leftover_bands(['0:1' => $slot('別名', 4, null)], [1 => $roster[1], 2 => $roster[2]]), []);
check('残り物: 枠が2つ同じ条件なら決めない', match_leftover_bands(['0:1' => $slot('別名1', 3, 3), '0:2' => $slot('別名2', 3, 3)], [0 => $roster[0]]), []);

echo "excel\n";
// fixtures/timetable.xlsx: 「1日目」「名簿」「メモ」(見出し無し)「隠し」(非表示) の4シート
$sheets = read_table_sheets(__DIR__ . '/fixtures/timetable.xlsx', 'live.xlsx');
check('使うシートだけ読む', array_keys($sheets), ['live.xlsx［1日目］', 'live.xlsx［名簿］']);
$rows = $sheets['live.xlsx［1日目］'];
check('日付セル → 「10月5日」', $rows[0][0], '10月5日');
check('時刻セル（h:mm）', $rows[3][0], '11:30');
check('時刻セル（h時mm分）', $rows[3][1], '11:50');
check('数値セル', $rows[3][2], '20');
check('書式が混ざった文字列', $rows[3][3], 'King Gnu');
check('空セルを詰めない', $rows[1], ['時間', '', '持ち時間', 'バンド名', '曲数', '人数', 'key']);
check('ふりがなは読まない', $sheets['live.xlsx［名簿］'][1][1], '山田太郎');
$tt = parse_timetable($rows);
check('Excel→タイムテーブル', [$tt['month'], $tt['day'], $tt['slots'][0]['start_time'], $tt['slots'][0]['end_time']], [10, 5, '11:30', '11:50']);

echo "itunes\n";
// iTunes の返事（の一部）を真似したデータで、整形処理が正しいかを確かめる（通信はしない）
$sample = [
    'wrapperType' => 'collection', 'collectionId' => 1441164426, 'collectionName' => 'Abbey Road (Remastered)',
    'artistName' => 'The Beatles', 'releaseDate' => '1969-09-26T07:00:00Z',
    'artworkUrl100' => 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/cc/source/100x100bb.jpg',
];
$norm = itunes_normalize_album($sample);
check('iTunesのキー', album_key($norm['source'], $norm['album_id']), 'itunes:1441164426');
check('ジャケットを600x600に', $norm['artwork_url'], 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/cc/source/600x600bb.jpg');
check('発売年', $norm['release_year'], 1969);
check('曲（アルバム以外）は捨てる', itunes_normalize_album(['wrapperType' => 'track'] + $sample), null);
check('Apple以外の画像URLは拒否', itunes_normalize_album(['artworkUrl100' => 'https://evil.example.com/100x100bb.jpg'] + $sample), null);
check('httpは拒否', itunes_normalize_album(['artworkUrl100' => 'http://is1.mzstatic.com/100x100bb.jpg'] + $sample), null);
check('なりすましドメインは拒否', itunes_normalize_album(['artworkUrl100' => 'https://mzstatic.com.evil.example/100x100bb.jpg'] + $sample), null);

echo "spotify
";
// Spotify の返事（の一部）を真似したデータ（通信はしない）
$sp = [
    'id' => '0ETFjACtuP2ADo6LFhL6HN', 'name' => '魚図鑑', 'release_date' => '2018-03-28',
    'artists' => [['name' => 'サカナクション'], ['name' => 'ゲスト']],
    'images' => [['url' => 'https://i.scdn.co/image/ab67616d0000b273aaaa', 'width' => 640], ['url' => 'https://i.scdn.co/image/small', 'width' => 64]],
];
$spNorm = spotify_normalize_album($sp);
check('Spotifyのキー', album_key($spNorm['source'], $spNorm['album_id']), 'spotify:0ETFjACtuP2ADo6LFhL6HN');
check('一番大きい画像', $spNorm['artwork_url'], 'https://i.scdn.co/image/ab67616d0000b273aaaa');
check('複数アーティストはつなぐ', $spNorm['artist_name'], 'サカナクション, ゲスト');
check('年だけの発売日', spotify_normalize_album(['release_date' => '1969'] + $sp)['release_year'], 1969);
check('Spotify以外の画像URLは拒否', spotify_normalize_album(['images' => [['url' => 'https://evil.example.com/a.jpg']]] + $sp), null);
check('なりすましドメインは拒否', spotify_normalize_album(['images' => [['url' => 'https://i.scdn.co.evil.example/a.jpg']]] + $sp), null);
check('おかしなIDは拒否', spotify_normalize_album(['id' => '../../me'] + $sp), null);
check('画像なしは捨てる', spotify_normalize_album(['images' => []] + $sp), null);

echo "album keys
";
check('Spotifyのキーを分解', album_parse_key('spotify:0ETFjACtuP2ADo6LFhL6HN'), ['spotify', '0ETFjACtuP2ADo6LFhL6HN']);
check('iTunesのキーを分解', album_parse_key('itunes:1441164426'), ['itunes', '1441164426']);
check('知らないサービスは拒否', album_parse_key('evil:1441164426'), null);
check('iTunesのIDに文字は拒否', album_parse_key('itunes:12ab'), null);
check('SpotifyのIDの長さ違いは拒否', album_parse_key('spotify:abc'), null);
check('末尾の改行は拒否', album_parse_key("spotify:0ETFjACtuP2ADo6LFhL6HN
"), null);
check('文字列以外は拒否', album_parse_key(['spotify', 'x']), null);

echo "music apps\n";
$sp = ['source' => 'spotify', 'album_id' => '0ETFjACtuP2ADo6LFhL6HN', 'title' => '魚図鑑', 'artist_name' => 'サカナクション'];
$it = ['source' => 'itunes', 'album_id' => '1358578519', 'title' => 'IRIS OUT - Single', 'artist_name' => '米津玄師'];
check('未設定は登録元のページ', album_listen_url(null, $sp), 'https://open.spotify.com/album/0ETFjACtuP2ADo6LFhL6HN');
check('同じアプリは直接', album_listen_url('apple_music', $it), 'https://music.apple.com/jp/album/1358578519');
check('またぐときはまず album_go', album_listen_url('apple_music', $sp), 'album_go?album=spotify%3A0ETFjACtuP2ADo6LFhL6HN');
check('見つかっていたら直接', album_listen_url('apple_music', $sp, 'https://music.apple.com/jp/album/1'), 'https://music.apple.com/jp/album/1');
check('見つからなかったら検索ページ', album_listen_url('spotify', $it, null), 'https://open.spotify.com/search/IRIS%20OUT%20%E7%B1%B3%E6%B4%A5%E7%8E%84%E5%B8%AB');
check('YouTube Music は検索ページ', album_listen_url('youtube_music', $sp), 'https://music.youtube.com/search?q=%E9%AD%9A%E5%9B%B3%E9%91%91%20%E3%82%B5%E3%82%AB%E3%83%8A%E3%82%AF%E3%82%B7%E3%83%A7%E3%83%B3');
check('LINE MUSIC は検索ページ', album_listen_url('line_music', $sp), 'https://music.line.me/webapp/search?query=%E9%AD%9A%E5%9B%B3%E9%91%91%20%E3%82%B5%E3%82%AB%E3%83%8A%E3%82%AF%E3%82%B7%E3%83%A7%E3%83%B3');
check('- Single を除く', album_title_core('IRIS OUT - Single'), 'IRIS OUT');
check('かっこの注記を除く', album_title_core('CAMERA TALK (Remastered 2006)'), 'CAMERA TALK');
check('<> の注記を除く', album_title_core('JP<2016 リマスター>'), 'JP');
check('全部かっこなら元のまま', album_title_core('(What)'), '(What)');
check('大文字小文字と記号の違い', album_match_key("FLIPPER'S GUITAR"), album_match_key("Flipper's Guitar"));
check('全角英数字の違い', album_match_key('ＡＢＣ　１２３'), album_match_key('abc 123'));
check('別の名前は別', album_match_key('くるり') === album_match_key('ゆず'), false);
check('アクセントの違い', [album_match_key('Måneskin'), album_match_key('BEYONCÉ')], ['maneskin', 'beyonce']);
check('濁点は消さない', album_match_key('が') === album_match_key('か'), false);

echo "album matching\n";
// 通信はしない。検索結果・アーティストのアルバム一覧を配列で作って、選び方だけ確かめる
$mk = fn(string $source, string $id, string $title, string $artist, ?int $year) => ['source' => $source, 'album_id' => $id, 'title' => $title, 'artist_name' => $artist, 'release_year' => $year];
check('アルバム名=アーティスト名なら検索語は1回だけ', album_search_query($mk('itunes', '1', 'andymori', 'andymori', 2009)), 'andymori');
check('普通は「アルバム名 アーティスト名」', album_search_query($mk('itunes', '1', 'GAME', 'Perfume', 2008)), 'GAME Perfume');
check('英単語（飾り語は除く）', album_title_words('Touhou Eiyasho - Imperishable Night. SoundTrack'), ['touhou', 'eiyasho', 'imperishable', 'night']);
check('日本語の中の英単語', album_title_words('東方永夜抄 ～ Imperishable Night. サウンドトラック'), ['imperishable', 'night']);

$nee = $mk('spotify', '0ETFjACtuP2ADo6LFhL6HN', 'NEE', 'NEE', 2021);
check('検索語からアーティストを外したときは、別人の同名アルバムを選ばない',
    album_match_in_results($nee, [$mk('itunes', '1444855531', 'Nee - Single', 'DREAMS COME TRUE', 2010)]), null);
$oasis = $mk('itunes', '1', '(What\'s the Story) Morning Glory?', 'オアシス', 1995);
check('アーティストの表記違いでも、アルバム名が同じなら選ぶ',
    album_match_in_results($oasis, [$mk('spotify', '2zw9FrFHDh3IlHKg6osNdo', "(What's The Story) Morning Glory?", 'Oasis', 1995)]), 'https://open.spotify.com/album/2zw9FrFHDh3IlHKg6osNdo');
check('同じ名前が複数なら発売年が同じ版',
    album_match_in_results($oasis, [$mk('spotify', '3UsWuvyuXkospeI9nLdVem', "(What's The Story) Morning Glory (Remastered, Deluxe)", 'オアシス', 2014), $mk('spotify', '2zw9FrFHDh3IlHKg6osNdo', "(What's The Story) Morning Glory?", 'オアシス', 1995)]),
    'https://open.spotify.com/album/2zw9FrFHDh3IlHKg6osNdo');
check('一番上がローマ字表記違いなら選ぶ',
    album_match_in_results($mk('spotify', '1', 'おやすみモンスター', 'GOING UNDER GROUND', 2007), [$mk('itunes', '1512387976', 'Oyasumi Monster', 'GOING UNDER GROUND', 2007)]), 'https://music.apple.com/jp/album/1512387976');
check('同じアーティストでも同じ文字の種類の別名は選ばない',
    album_match_in_results($mk('spotify', '1', 'ハートビート', 'GOING UNDER GROUND', 2001), [$mk('itunes', '9', 'ホーム', 'GOING UNDER GROUND', 2001)]), null);

$touhou = $mk('spotify', '0jaGJ0LfrD2jXvmuJ3RpRH', '東方永夜抄 ～ Imperishable Night. サウンドトラック', '上海アリス幻樂団', 2004);
$catalog = [
    $mk('itunes', '1580546929', 'Hifu Nightmare Diary - Violet Detector. SoundTrack', '上海アリス幻樂団', 2018),
    $mk('itunes', '1581516007', 'Touhou Eiyasho - Imperishable Night. SoundTrack', '上海アリス幻樂団', 2004),
    $mk('itunes', '1581516008', 'Touhou Youyoumu - Perfect Cherry Blossom. SoundTrack', '上海アリス幻樂団', 2003),
];
check('一覧から: 発売年と英単語2つで選ぶ', album_match_in_catalog($touhou, $catalog), 'https://music.apple.com/jp/album/1581516007');
check('一覧から: 発売年が違えば選ばない', album_match_in_catalog(['release_year' => 2005] + $touhou, $catalog), null);
check('一覧から: その年に1枚だけならローマ字表記違いで選ぶ',
    album_match_in_catalog($mk('spotify', '1', '金字塔', '中村一義', 1997), [$mk('itunes', '5', 'Kinjitou', '中村一義', 1997), $mk('itunes', '6', 'Shudaika', '中村一義', 1998)]), 'https://music.apple.com/jp/album/5');
check('一覧から: その年に2枚あればローマ字表記違いでは選ばない',
    album_match_in_catalog($mk('spotify', '1', '金字塔', '中村一義', 1997), [$mk('itunes', '5', 'Kinjitou', '中村一義', 1997), $mk('itunes', '7', 'Ikiru', '中村一義', 1997)]), null);

echo "song titles\n";
// 版違いを同じ曲にまとめる（lib/tracks.php の song_title_key）。
// ほとんどは Spotify / iTunes に実際にある曲名（40アーティスト・約4000曲と、有名曲の検索結果で確かめた）
require_once __DIR__ . '/../lib/tracks.php';
check('歌詞検索: 1行1曲の答えを読む', lyrics_parse_lines("1. NUM-AMI-DABUTZ | NUMBER GIRL | high
説明の行
- **水色の街** | スピッツ | Medium
曲 | | low
X | Y | maybe"), [
    ['title' => 'NUM-AMI-DABUTZ', 'artist' => 'NUMBER GIRL', 'confidence' => 'high'],
    ['title' => '水色の街', 'artist' => 'スピッツ', 'confidence' => 'medium'],
]);
$same = [
    // (2020 Remaster) の書き方いろいろ
    'Let It Be' => ['Let It Be (2020 Remaster)', 'Let It Be (Remastered 2020)', 'Let It Be - 2020 Remaster', 'Let It Be -2020 Remaster-',
        'Let It Be [2020 Remaster]', 'Let It Be【2020 Remaster】', 'Let It Be（2020 リマスター）', 'Let It Be ～2020 Remaster～',
        'Let It Be (2020 Remastered Version)', 'Let It Be (2020 Digital Remaster)', 'Let It Be - Remastered 2020', 'Let It Be 2020 Remaster',
        'Let It Be Remastered 2009', 'Let It Be ‐ 2020 Remaster', 'Let It Be – 2020 Remaster', 'Let It Be / 2020 Remaster',
        'Let It Be - Single Version / 2021 Mix', 'Let It Be (Single Version) [2021 Mix]', 'Let It Be (Take 28)',
        'Let It Be (feat. Paul McCartney) [Live at Shea Stadium, Queens, NY - July 2008]', 'Let It Be (Apple Studio - Remastered)', 'ＬＥＴ ＩＴ ＢＥ'],
    'Lemon' => ['Lemon - Acoustic ver.', 'Lemon (Piano Ver.)', 'Lemon(「アンナチュラル」より) [inst version]', 'Lemon ~ドラマ「アンナチュラル」主題歌~ (オルゴール)',
        'Lemon Originally Performed By 米津玄師(オルゴール)', 'Lemon(カラオケ)[原曲歌手:米津玄師]', 'Lemon -Album ver.-', 'Lemon Piano Version'],
    'Hotel California' => ['Hotel California (Eagles) 1976', 'Hotel California[Eagles] (from Guitar☆Man LIVE #001)', 'Hotel California - Live; 1999 Remaster'],
    'Bohemian Rhapsody' => ['Bohemian Rhapsody - Live At The Montreal Forum / November 1981', 'Bohemian Rhapsody (Operatic Section / 2011 A Cappella Mix)'],
    'Smells Like Teen Spirit' => ['Smells Like Teen Spirit - 1992/Live at Reading'],
    'Love Story' => ['Love Story (Taylor’s Version)', "Love Story (Taylor's Version) - Elvira Remix", 'Love Story - Taylor Swift Cover - Piano Version'],
    'Wonderwall' => ['Wonderwall - Unplugged', "Wonderwall - Live at Knebworth, 10 August '96"],
    'Basket Case' => ['Basket Case - Live at The Point, Dublin, Ireland - March 2003'],
    'Bling-Bang-Bang-Born' => ['Bling - Bang - Bang - Born (Mashle) [Sped Up]', 'Bling-Bang-Bang-Born - Slowed & Reverb', 'Bling-Bang-Bang-Born (マッシュル-MASHLE- OP)'],
    'Paradise Has No Border' => ['Paradise Has No Border -SKY-HI Remix-', 'Paradise Has No Border feat.さかなクン [2020 Remaster]', 'Paradise Has No Border - feat.NO BORDER ALL STARS',
        '「Paradise Has No Border」(キリン氷結)ORIGINAL COVER'],
    'Link' => ['Link -KISS Mix-/- Remastered 2022'],
    'Pretender' => ['Pretender ~映画「コンフィデンスマンJP」主題歌~(オルゴール)', 'Pretender(ONLINE LIVE 2020 - Arena Travelers -) - Live', 'Pretender Instrumental'],
    'ピースサイン' => ['ピースサイン - Peace Sign'],
    'がらくた' => ['がらくた - JUNK'],
    '天体観測' => ['天体観測 - BUMP OF CHICKEN TOUR 2024 Sphery Rendezvous at The Kanazawa Theatre', '天体観測 (2022 Rerecording Version)',
        '天体観測 オリジナルアーティスト: BUMP OF CHICKEN (カラオケ)', '天体観測 Originally Performed By  BUMP OF CHICKEN (アンティークオルゴール)'],
    'ひこうき雲' => ['ひこうき雲 (Instrumental Version) 『風立ちぬ』より', 'ひこうき雲 - 2022 mix'],
    '群青日和' => ['群青日和 - Bon Voyageより', '群青日和 (Dynamite outより)'],
    '愛にできることはまだあるかい' => ['愛にできることはまだあるかい (Movie edit) 映画『天気の子』主題歌(バック演奏編)', '愛にできることはまだあるかい - サンライトLIVE 2 (Cover)',
        '愛にできることはまだあるかい（『天気の子』より） - Piano Echoes Ver.'],
    'シルエット' => ['シルエット-TV SIZE-', 'シルエット New Go-Line ver. - From THE FIRST TAKE'],
    'ないものねだり' => ['ないものねだり +1Key(原曲歌手:KANA-BOON)', 'ないものねだり -5Key(原曲歌手:KANA-BOON)', 'ないものねだり - Revenge THE FIRST TAKE (feat. もっさ)'],
    '道なき道、反骨の。' => ['道なき道、反骨の。feat.Ken Yokoyama'],
    'めくったオレンジ' => ['めくったオレンジ feat.尾崎世界観(クリープハイプ)'],
    'ミュージック・アワー' => ['ミュージック・アワー  Ver.164'],
    'ムーンライトステーション' => ['ムーンライトステーション remixed by Dux Content from London'],
    '君の中で踊りたい' => ['君の中で踊りたい 2023'],
    'いとをかし' => ['いとをかし album ver.'],
    '丸ノ内サディスティック' => ['丸ノ内サディスティック ～Marunouchi Sadistic～ - Miso Remix', '丸ノ内サディスティック (EXPO Ver.)'],
    'チェリー' => ['チェリー（オルゴールver.）', 'チェリー(オリジナルアーティスト:スピッツ)[ガイドメロディ無しカラオケ]', 'チェリー - Cover Ver.'],
    'Highway Star' => ['Highway Star〜エレキギターソロ〜 (Cover)', 'Highway Star (Live in Osaka, Japan, 8/16/1972) - Steven Wilson Remix'],
    'Ame(B)' => ['Ame(B) -SAKANATRIBE × ATM version-'],
];
foreach ($same as $base => $variants) {
    foreach ($variants as $v) {
        check("同じ曲: {$v}", song_title_key($v), song_title_key($base));
    }
}
check('アーティスト名がくっついている', song_title_key('First Love/宇多田ヒカル(オルゴール)', '宇多田ヒカル'), song_title_key('First Love'));
check('アーティスト名がくっついている（スラッシュ）', song_title_key('ハナミズキ/一青窈', '一青窈'), song_title_key('ハナミズキ'));
check('曲名=アーティスト名でも消えない', song_title_key('andymori', 'andymori'), 'andymori');

// 別の曲を同じにしない
$different = [
    ['Bling-Bang-Bang-Born', 'Bling'],                  // 曲名そのものに - がある
    ['Hello - Goodbye', 'Hello'],
    ['Ame(A)', 'Ame(B)'],                               // かっこの中の1〜2文字は曲名の一部
    ['Live Forever', 'Forever'],
    ['1980', '1981'],                                   // 西暦だけの曲名は残る
    // ※ "20/20" と "2020"、"¡Viva la Gloria!" と "¿Viva la Gloria?" のように記号だけが違う別の曲は、見分けられない（限界）
    ['Ex-fan des sixties', 'Ex'],
    ['1/3の純情な感情', '1'],
];
foreach ($different as [$a, $b]) {
    check("別の曲: {$a} ≠ {$b}", song_title_key($a) === song_title_key($b), false);
}
check('西暦だけの曲名はそのまま', song_title_key('1980'), '1980');
check('先頭のかっこは曲名の一部', song_title_key("(I Can't Get No) Satisfaction (Live)"), song_title_key("I Can't Get No Satisfaction"));

echo "track matching\n";
$tr = fn(string $source, string $id, string $title, string $artist) => ['source' => $source, 'track_id' => $id, 'title' => $title, 'artist_name' => $artist];
$letItBe = $tr('spotify', '7iN1s7xHE4ifF5povM6A48', 'Let It Be - Remastered 2009', 'The Beatles');
check('版の注記まで同じものを優先', track_match_in_results($letItBe, [
    $tr('itunes', '1', 'Let It Be (Live)', 'The Beatles'), $tr('itunes', '2', 'Let It Be (Remastered 2009)', 'The Beatles')]), 'https://music.apple.com/jp/song/2');
check('無ければ同じ曲の別の版', track_match_in_results($letItBe, [$tr('itunes', '1', 'Let It Be (Live)', 'The Beatles')]), 'https://music.apple.com/jp/song/1');
check('アーティストが違えば選ばない', track_match_in_results($letItBe, [$tr('itunes', '3', 'Let It Be', 'Glee Cast')]), null);
check('Spotify の複数アーティスト表記', track_match_in_results($tr('itunes', '9', 'Fin (feat. クリープハイプ)', '10-FEET'),
    [$tr('spotify', '4uLU6hMCjMI75M1A2tKUQC', 'Fin', '10-FEET, クリープハイプ')]), 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
check('またぐときは song_go', track_listen_url('apple_music', $letItBe), 'song_go?track=spotify%3A7iN1s7xHE4ifF5povM6A48');
check('同じアプリは直接', track_listen_url('spotify', $letItBe), 'https://open.spotify.com/track/7iN1s7xHE4ifF5povM6A48');
$pv = fn(string $id, string $title, ?string $url) => $tr('itunes', $id, $title, 'The Beatles') + ['preview_url' => $url];
check('試聴: 同じ曲らしいものを選ぶ', track_pick_in_results($letItBe, [$pv('1', 'Let It Be (Live)', 'https://a.apple.com/1.m4a'),
    $pv('2', 'Let It Be (Remastered 2009)', 'https://a.apple.com/2.m4a')])['preview_url'], 'https://a.apple.com/2.m4a');
check('試聴: Spotify の複数アーティストは最初の1人で比べる', track_pick_in_results($tr('spotify', 'x', 'Arcades (feat. NENE)', 'KID FRESINO, NENE'),
    [$tr('itunes', '1', 'Arcades (feat. NENE)', 'KID FRESINO')])['track_id'], '1');
check('試聴は Apple の配信サーバーだけ', itunes_preview_url('https://audio-ssl.itunes.apple.com/itunes-assets/a.m4a'), 'https://audio-ssl.itunes.apple.com/itunes-assets/a.m4a');
check('試聴: 偽物のホストは通さない', itunes_preview_url('https://apple.com.example.com/a.m4a'), null);
check('試聴: http は通さない', itunes_preview_url('http://audio-ssl.itunes.apple.com/a.m4a'), null);

echo "roster choices\n";
require_once __DIR__ . '/../lib/import/planner.php';
require_once __DIR__ . '/../lib/repository.php'; // resolve_day_label（手入力の区切りの日程名チェック）
$rb = fn(string $name, array $members) => ['band_name' => $name, 'members' => array_map(fn($m) => ['name' => $m[0], 'part' => $m[1]], $members)];
check('同名はボーカルで区別', roster_choices(['rosters' => [['file' => '名簿.pdf', 'bands' => [
    $rb('ELLEGARDEN', [['岩崎太一', 'Vo'], ['山田花子', 'Gt']]),
    $rb('ヨルシカ', [['佐藤一郎', 'Vo']]),
    $rb('ELLEGARDEN', [['鈴木一郎', 'Vo'], ['田中次郎', 'Ba']]),
]]]]), ['ELLEGARDEN（Vo 岩崎太一）' => '0:0', 'ヨルシカ' => '0:1', 'ELLEGARDEN（Vo 鈴木一郎）' => '0:2']);
check('Vo が空なら最初の人', array_keys(roster_choices(['rosters' => [['file' => 'a.pdf', 'bands' => [
    $rb('ENTH', [['高橋', 'Gt'], ['伊藤', 'Dr']]), $rb('ENTH', [['渡辺', 'Vo']]),
]]]])), ['ENTH（高橋）', 'ENTH（Vo 渡辺）']);
$cols = [1 => ['part' => 'Vo'], 2 => ['part' => 'Gt'], 3 => ['part' => 'Gt'], 4 => ['part' => 'Ba'], 5 => ['part' => 'Dr']];
check('ギター2人埋まり・Ba 空ならベースボーカル', guess_vocal_role($cols,
    ['cells' => [1 => '八木毬有', 2 => '木村剛', 3 => '郡山桃子', 4 => '', 5 => '煙山諒芽'], 'extras' => []], '八木毬有', true), 'ba');
check('Ba 空なら人数に関係なくベースボーカル', guess_vocal_role($cols,
    ['cells' => [1 => 'A', 2 => 'B', 3 => '', 4 => '', 5 => 'C'], 'extras' => [], 'member_count' => 4], 'A', true), 'ba');
check('Gt.1 も Ba も空ならベースボーカル（SHANK）', guess_vocal_role($cols,
    ['cells' => [1 => 'A', 2 => '', 3 => 'B', 4 => '', 5 => 'C'], 'extras' => []], 'A', true), 'ba');
check('ギターが全員いない4人編成はギターボーカル', guess_vocal_role($cols + [6 => ['part' => 'Key']],
    ['cells' => [1 => 'A', 2 => '', 3 => '', 4 => 'B', 5 => 'C', 6 => 'D'], 'extras' => [], 'member_count' => 4], 'A', true), 'gt');
check('Ba がいて Gt.1 が空ならギターボーカル', guess_vocal_role($cols,
    ['cells' => [1 => 'A', 2 => '', 3 => 'B', 4 => 'D', 5 => 'C'], 'extras' => []], 'A', true), 'gt');
check('ボーカルも同じならファイル名', array_keys(roster_choices(['rosters' => [
    ['file' => 'a.pdf', 'bands' => [$rb('ENTH', [['渡辺', 'Vo']])]],
    ['file' => 'b.pdf', 'bands' => [$rb('ENTH', [['渡辺', 'Vo']])]],
]])), ['ENTH（Vo 渡辺）（a.pdf）', 'ENTH（Vo 渡辺）（b.pdf）']);

echo "youtube\n";
check('概要欄: 曲名だけの羅列', youtube_parse_songs("ファイト!!\nPEAKE'D YELLOW\n世界を終わらせて"), ['ファイト!!', "PEAKE'D YELLOW", '世界を終わらせて']);
check('概要欄: 行頭の番号は外す', youtube_parse_songs("1. ワンルーム\n2.予感\n3 閃光"), ['ワンルーム', '予感', '3 閃光']);
check('概要欄: URL・長文が混じる羅列は拾わない', youtube_parse_songs("曲A\n曲B\nhttps://x.example/\n曲C"), []);
check('概要欄: 2行だけは拾わない', youtube_parse_songs("曲A\n曲B"), []);
// 2025年度 12月ライブのプレイリストの実際のタイトル（並びは出演順ではない）
$yv = fn(string $id, string $title) => ['video_id' => str_pad($id, 11, '_'), 'title' => $title];
$yb = fn(string $name, array $names = []) => ['name' => $name, 'names' => $names];
$ym = youtube_match_bands([
    $yv('seka', '12月 SEKAI NO OWARI'), $yv('spitz', '12月スピッツ'), $yv('fob', '12月 Fall Out Boy'),
    $yv('mrs', '12月ライブ Mrs. GREEN APPLE'), $yv('sekamix', '12月ライブ SEKAI NO OWARI (mixed)'),
    $yv('elle', '12月エルレ（鈴木）'), $yv('other', '12月 打ち上げ'),
], [
    1 => $yb('SEKAI NO OWARI'), 2 => $yb('スピッツ'), 3 => $yb('FALL OUT BOY'), 4 => $yb('Mrs. GREEN APPLE'),
    5 => $yb('ELLEGARDEN(岩崎)', ['ELLEGARDEN', 'エルレ']), 6 => $yb('ELLEGARDEN(鈴木)', ['ELLEGARDEN', 'エルレ']),
]);
check('空白なし・大文字小文字の違いも当たる', [$ym['auto'][2] ?? null, $ym['auto'][3] ?? null, $ym['auto'][4] ?? null],
    [['spitz______'], ['fob________'], ['mrs________']]);
check('2本あるバンドは両方を自動で選ぶ', [$ym['bands'][1], $ym['auto'][1] ?? null], [['seka_______', 'sekamix____'], ['seka_______', 'sekamix____']]);
check('別名＋括弧の名前で同名バンドを区別', [$ym['auto'][6] ?? null, $ym['bands'][5]], [['elle_______'], []]);
check('どれにも当たらない動画', $ym['unmatched'], ['other______']);
$ym = youtube_match_bands([$yv('elle', '12月 エルレ')], [5 => $yb('ELLEGARDEN(岩崎)', ['エルレ']), 6 => $yb('ELLEGARDEN(鈴木)', ['エルレ'])]);
check('括弧の名前が無ければ両方の候補にして自動では決めない', [$ym['bands'][5], $ym['bands'][6], $ym['auto']], [['elle_______'], ['elle_______'], []]);

echo "drive\n";
// URL の形ごとに ID を取り出せるか（共有リンクの「リンクをコピー」で出る形・アカウント切り替え後の形・古い形）
$did = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';
check('フォルダの共有リンク', drive_folder_id("https://drive.google.com/drive/folders/{$did}?usp=sharing"), $did);
check('アカウント切り替え後のフォルダ', drive_folder_id("https://drive.google.com/drive/u/1/folders/{$did}"), $did);
check('ファイルのリンクはフォルダではない', drive_folder_id("https://drive.google.com/file/d/{$did}/view"), null);
check('ファイルの共有リンク', drive_file_id("https://drive.google.com/file/d/{$did}/view?usp=drive_link"), $did);
check('古い open?id= の形', drive_file_id("https://drive.google.com/open?id={$did}"), $did);
check('http は不可', drive_file_id("http://drive.google.com/file/d/{$did}/view"), null);
check('偽物のホストは不可', drive_file_id("https://drive.google.com.example.com/file/d/{$did}/view"), null);
check('保存する URL は組み立て直す', drive_file_url($did), "https://drive.google.com/file/d/{$did}/view");
check('拡張子を外す', drive_strip_ext('12月 スピッツ.wav'), '12月 スピッツ');
// ファイルをバンドに割り当てる（フォルダ名 ＋ ファイル名で比べる）
$dm = drive_match_files([
    ['file_id' => 'fileSpitzWav', 'name' => 'スピッツ(山田).wav', 'folder' => ''],
    ['file_id' => 'fileSpitzJpg', 'name' => 'スピッツ(山田).jpg', 'folder' => '写真'],
    ['file_id' => 'fileMrsLine1', 'name' => 'ライン.wav', 'folder' => 'Mrs. GREEN APPLE'],
    ['file_id' => 'fileGroup001', 'name' => '集合写真.jpg', 'folder' => '写真'],
    ['file_id' => 'fileWav00001', 'name' => 'mix.wav', 'folder' => ''],
], [1 => $yb('スピッツ(山田)'), 2 => $yb('Mrs. GREEN APPLE'), 3 => $yb('WAV')]);
check('直下とサブフォルダのファイルが両方当たる', $dm['bands'][1], ['fileSpitzWav', 'fileSpitzJpg']);
check('フォルダ名でも当たる', $dm['bands'][2], ['fileMrsLine1']);
check('拡張子はバンド名に当たらない', $dm['bands'][3], []);
check('どれにも当たらないファイル', $dm['unmatched'], ['fileGroup001', 'fileWav00001']);
// YouTube の音声のファイル（動画ID.mp3）を、その動画を貼っているバンドに割り当てる
$ym = drive_yt_match([
    ['file_id' => 'fileYtA00001', 'name' => 'abcdefghijk.mp3'],
    ['file_id' => 'fileYtB00001', 'name' => '-bcdefghijk.MP3'],
    ['file_id' => 'fileYtC00001', 'name' => 'zzzzzzzzzzz.mp3'],
    ['file_id' => 'fileYtD00001', 'name' => 'メモ.txt'],
], [1 => ['abcdefghijk'], 2 => ['-bcdefghijk', 'abcdefghijk']]);
check('動画 ID のファイルがバンドに当たる', array_column($ym['bands'][1], 'video_id'), ['abcdefghijk']);
check('同じ動画を貼った2つのバンドに入る', array_column($ym['bands'][2], 'file_id'), ['fileYtA00001', 'fileYtB00001']);
check('当たらないファイル名を返す', $ym['unmatched'], ['zzzzzzzzzzz.mp3', 'メモ.txt']);
// 種類 → 表示の仕方
check('種類の振り分け', [drive_kind('audio/wav'), drive_kind('video/mp4'), drive_kind('image/jpeg'), drive_kind('application/pdf')], ['media', 'media', 'image', 'other']);
function h($s) { return htmlspecialchars((string)$s, ENT_QUOTES); } // lib/bootstrap.php の関数（テスト用の仮のもの）
function icon($n, $c = '') { return "<i class=\"$c\">$n</i>"; } // lib/bootstrap.php の関数（テスト用の仮のもの）
check('タイトルがあればタイトル、無ければファイル名', [drive_file_title(['name' => 'mix_v3.wav', 'title' => '本番ミックス']), drive_file_title(['name' => 'mix_v3.wav', 'title' => null])], ['本番ミックス', 'mix_v3']);
check('種類のアイコン（色付き）', [drive_type_icon('audio/wav'), drive_type_icon('application/pdf'), drive_type_icon('application/vnd.google-apps.document')],
    ['<i class="file-icon file-icon--audio">audio_file</i>', '<i class="file-icon file-icon--pdf">picture_as_pdf</i>', '<i class="file-icon file-icon--other">description</i>']);

echo "manual timetable\n";
$mplan = ['rosters' => [['file' => 'a.pdf', 'bands' => [
    $rb('ENTH', [['渡辺', 'Vo']]) + ['song_count' => 4, 'member_count' => 3],
    $rb('ENTH', [['高橋', 'Vo']]) + ['song_count' => 5, 'member_count' => 3],
    $rb('SHANK', [['庵原', 'Vo']]) + ['song_count' => null, 'member_count' => 3],
]]]];
[$mt, $refs] = build_manual_timetables($mplan, [
    ['pick' => '0:0', 'songs' => '3'],                 // 区切りより上は 1日目
    ['divider' => '教室ライブ'],
    ['pick' => '0:2', 'songs' => ''],
    ['divider' => '1日目'],                            // 同じ日程の区切りがもう一度出てきたら、その日の続き
    ['pick' => 'break:休憩', 'songs' => ''],
    ['pick' => '0:1', 'songs' => ''],
    ['pick' => '', 'songs' => '9'],
]);
check('手入力: 日程（教室ライブも）', array_column($mt, 'label'), ['1日目', '教室ライブ']);
check('手入力: 上からの並び順', array_column($mt[0]['slots'], 'band_name'), ['ENTH', '休憩', 'ENTH']);
check('手入力: 同じ名前でも選んだ名簿に対応', $refs, ['0:0' => '0:0', '0:2' => '0:1', '1:0' => '0:2']);
check('手入力: 曲数（入力 > 名簿）', array_column($mt[0]['slots'], 'song_count'), [3, null, 5]);
check('手入力: 休憩はバンドではない', $mt[0]['slots'][1]['is_band'], false);
$err = static function (array $rows) use ($mplan): string {
    try {
        build_manual_timetables($mplan, $rows);
        return '';
    } catch (RuntimeException $e) {
        return $e->getMessage();
    }
};
check('手入力: 同じバンドを2回', $err([['pick' => '0:0'], ['pick' => '0:0']]), '「ENTH（Vo 渡辺）」を2回選んでいます。1つの行だけにしてください');
check('手入力: 曲数が数字でない', $err([['pick' => '0:0', 'songs' => '-1']]), '「ENTH（Vo 渡辺）」の曲数は0〜255の数字で入力してください');
check('手入力: 名簿に無い値', $err([['pick' => '9:9']]), '1行目: 選んだバンドが名簿にありません');
check('手入力: 区切りの日程名が空', $err([['divider' => ''], ['pick' => '0:0']]), '1行目の区切り: 新しい日程名は1〜50文字で入力してください（「#」で始まる名前は使えません）');
check('手入力: 区切りの日程名が # 始まり', $err([['divider' => '#1'], ['pick' => '0:0']]), '1行目の区切り: 新しい日程名は1〜50文字で入力してください（「#」で始まる名前は使えません）');
[$mt] = build_manual_timetables($mplan, [
    ['divider' => '野外ライブ'], ['pick' => '0:0'],   // 新しく作った日程名は、いつもの日程名の後ろ
    ['divider' => '2日目'], ['pick' => '0:1'],
    ['divider' => '4日目'], ['pick' => '0:2'],
]);
check('手入力: 新しい日程名の区切り', array_column($mt, 'label'), ['2日目', '野外ライブ', '4日目']);
check('手入力: 休憩だけ', $err([['pick' => 'break:休憩']]), '名簿のバンドを1つ以上選んでください');

echo "tab\n";
// 流れる TAB 譜（lib/tabs.php）。チューニングの検証と、届いた JSON のお掃除
require_once __DIR__ . '/../lib/tabs.php';
check('チューニング: 6弦ギター', tab_tuning_valid('E A D G B E'), true);
check('チューニング: シャープ・フラット', tab_tuning_valid('D# G# C# F# A# D#'), true);
check('チューニング: 3本は少なすぎる', tab_tuning_valid('E A D'), false);
check('チューニング: 8本は多すぎる', tab_tuning_valid('E A D G B E E E'), false);
check('チューニング: 音名でない', tab_tuning_valid('E A D G B X'), false);
check('チューニング: 小文字は不可', tab_tuning_valid('e a d g b e'), false);
check('チューニング: 弦の数', tab_string_count('B E A D G'), 5);
$trow = ['tab_id' => 3, 'song_key' => 't:b7|x', 'track_source' => null, 'track_id' => null, 'title' => 'Original', 'artist_name' => null,
    'part' => 'Gt1', 'instrument_id' => 2, 'tuning' => 'E A D G B E', 'bpm' => '120.00', 'beats_per_bar' => 4, 'steps_per_beat' => 4,
    'offset_ms' => 0, 'youtube_id' => null, 'created_by' => 1, 'data' => '{"bars":[{"n":[[0,1,3]]}]}'];
$tclean = tab_snapshot_clean(tab_snapshot_json($trow));
check('履歴: snapshot を通して戻せる', [$tclean['part'], $tclean['bpm'], $tclean['data']], ['Gt1', 120.0, ['bars' => [['n' => [[0, 1, 3]]]]]]);
check('履歴: data が配列で入る', json_decode(tab_snapshot_json($trow), true)['data'], ['bars' => [['n' => [[0, 1, 3]]]]]);
check('履歴: 範囲外の音符は復元しない', tab_snapshot_clean(tab_snapshot_json(['data' => '{"bars":[{"n":[[0,9,3]]}]}'] + $trow)), null);
check('履歴: おかしな BPM は復元しない', tab_snapshot_clean(tab_snapshot_json(['bpm' => '999'] + $trow)), null);
check('履歴: 壊れた JSON', tab_snapshot_clean('{'), null);
check('履歴: カポ・リンクも通る', (static function () use ($trow) {
    $c = tab_snapshot_clean(tab_snapshot_json(['capo' => 2, 'links' => '[{"u":"https://example.com/a","l":" 譜面 "}]'] + $trow));
    return [$c['capo'], $c['links']];
})(), [2, [['u' => 'https://example.com/a', 'l' => '譜面']]]);
check('履歴: カポが範囲外', tab_snapshot_clean(tab_snapshot_json(['capo' => 13] + $trow)), null);
check('履歴: リンクが http は復元しない', tab_snapshot_clean(tab_snapshot_json(['links' => '[{"u":"http://example.com"}]'] + $trow)), null);
check('メモ: 改行をそろえ、制御文字を取る', tab_sanitize_memo("a\r\nb\x00\x07\tc\r\n\n"), "a\nb\tc");
check('メモ: 空・null は空文字', [tab_sanitize_memo(null), tab_sanitize_memo('')], ['', '']);
check('メモ: 文字列でないと不可', tab_sanitize_memo(['x']), false);
check('メモ: 20000文字まで', [tab_sanitize_memo(str_repeat('あ', 20000)) !== false, tab_sanitize_memo(str_repeat('あ', 20001))], [true, false]);
check('履歴: メモも通る', tab_snapshot_clean(tab_snapshot_json(['memo' => "強く\n弾く"] + $trow))['memo'], "強く\n弾く");
check('リンク: https のみ・ラベル省略可', tab_sanitize_links([['u' => 'https://tabs.example.com/x?y=1']]), [['u' => 'https://tabs.example.com/x?y=1']]);
check('リンク: javascript: は不可', tab_sanitize_links([['u' => 'javascript:alert(1)']]), null);
check('リンク: 空白入りは不可', tab_sanitize_links([['u' => 'https://example.com/a b']]), null);
check('リンク: ホストなしは不可', tab_sanitize_links([['u' => 'https://']]), null);
check('リンク: 11個は不可', tab_sanitize_links(array_fill(0, 11, ['u' => 'https://example.com'])), null);
check('リンク: ラベルは30文字まで', mb_strlen(tab_sanitize_links([['u' => 'https://example.com', 'l' => str_repeat('あ', 40)]])[0]['l']), 30);
check('練習: 並べ替え・ラベル20文字', (static function () {
    $p = tab_sanitize_practice(['m' => [['t' => 5000, 'e' => null, 'l' => 'b'], ['t' => 1000, 'e' => 2000, 'l' => str_repeat('い', 30)]], 'ab' => [1000, 2000], 'bpm' => 90]);
    return [array_column($p['m'], 't'), mb_strlen($p['m'][0]['l']), $p['ab'], $p['bpm']];
})(), [[1000, 5000], 20, [1000, 2000], 90.0]);
check('練習: 空でも通る', tab_sanitize_practice([]), ['m' => [], 'ab' => null, 'bpm' => null, 'metro' => null]);
check('練習: メトロノームの設定', tab_sanitize_practice(['metro' => ['on' => true, 'vol' => 0.456, 'sub' => 3, 'count' => 2]])['metro'], ['on' => true, 'vol' => 0.46, 'sub' => 3, 'count' => 2]);
check('練習: メトロノームの細分が範囲外', tab_sanitize_practice(['metro' => ['sub' => 5]]), null);
check('練習: メトロノームの音量が範囲外', tab_sanitize_practice(['metro' => ['vol' => 1.5]]), null);
check('練習: メトロノームのカウントが範囲外', tab_sanitize_practice(['metro' => ['count' => 3]]), null);
check('練習: メトロノームの on が真偽値でない', tab_sanitize_practice(['metro' => ['on' => 'yes']]), null);
check('練習: 終点が開始より前', tab_sanitize_practice(['m' => [['t' => 5000, 'e' => 1000]]]), null);
check('練習: A が B より後', tab_sanitize_practice(['ab' => [3000, 1000]]), null);
check('練習: マーカー101個', tab_sanitize_practice(['m' => array_fill(0, 101, ['t' => 0])]), null);
check('練習: BPM の範囲外', tab_sanitize_practice(['bpm' => 10]), null);
check('チューニング候補はすべて正しい', (static function () {
    foreach (TAB_TUNINGS as $n => $set) {
        foreach ($set as $notes) {
            if (!tab_tuning_valid($notes) || tab_string_count($notes) !== $n) {
                return false;
            }
        }
    }
    return true;
})(), true);
check('曲キー: 紐付けた曲は album_key', tab_song_key('spotify', 'abc123', 5, 1, 'Lemon', 'x'), 'spotify:abc123');
check('曲キー: 表記ゆれは同じ曲', tab_song_key(null, null, 5, 1, 'Lemon', '米津玄師'), tab_song_key(null, null, 5, 2, 'Lemon - Acoustic ver.', '米津玄師'));
check('曲キー: アーティストが違えば別の曲', tab_song_key(null, null, 5, 1, 'Lemon', null) === tab_song_key(null, null, 6, 1, 'Lemon', null), false);
$bk = tab_song_key(null, null, null, 7, 'Original Song', null);
check('曲キー: アーティスト無しはバンドの曲', str_starts_with($bk, 't:b7|'), true);
check('曲キー: 形の検査', [tab_key_valid($bk), tab_key_valid('spotify:4iV5W9uYEdYUVa79Axb7Rh'), tab_key_valid('t:x1|a'), tab_key_valid('foo')], [true, true, false, false]);
$d = tab_sanitize_data(['bars' => [
    ['s' => " Aメロ\n ", 't' => 1500, 'n' => [[4, 2, 5], [0, 5, 0], [4, 2, 7], [0, 1, -1]]],
    ['s' => '', 't' => null, 'n' => []],
    ['s' => str_repeat('あ', 30)],
]], 6, 16);
check('TAB: 音符は step→弦の順・同じ位置は後勝ち', $d['bars'][0]['n'], [[0, 1, -1], [0, 5, 0], [4, 2, 7]]);
check('TAB: セクション名は制御文字を除く', $d['bars'][0]['s'], 'Aメロ');
check('TAB: タップ時刻は残る', $d['bars'][0]['t'], 1500);
check('TAB: 空のセクション名・null の時刻は項目ごと省く', $d['bars'][1], ['n' => []]);
check('TAB: セクション名は20文字まで', mb_strlen($d['bars'][2]['s']), 20);
$one = static fn(array $bar) => tab_sanitize_data(['bars' => [$bar]], 6, 16);
check('TAB: 弦の範囲外', $one(['n' => [[0, 6, 1]]]), null);
check('TAB: step の範囲外', $one(['n' => [[16, 0, 1]]]), null);
check('TAB: フレットの範囲外', $one(['n' => [[0, 0, 25]]]), null);
check('TAB: 文字列の数字は不可', $one(['n' => [[0, 0, '3']]]), null);
check('TAB: 時刻が負', $one(['t' => -1, 'n' => []]), null);
check('TAB v2: 音の長さ（省略 = 1）', $one(['n' => [[0, 1, 3, 4], [4, 2, 5], [8, 3, 0, 1]]])['bars'][0]['n'], [[0, 1, 3, 4], [4, 2, 5], [8, 3, 0]]);
check('TAB v2: 長さは小節の終わりで切る', $one(['n' => [[14, 0, 3, 8]]])['bars'][0]['n'], [[14, 0, 3, 2]]);
check('TAB v2: 長さが0以下は不可', $one(['n' => [[0, 0, 3, 0]]]), null);
check('TAB v2: 要素が5個は不可', $one(['n' => [[0, 0, 3, 1, 1]]]), null);
check('TAB v2: 休符（同じ位置は後勝ち・並べ替え・長さを切る）', $one(['r' => [[8, 4], [0, 2], [8, 99]]])['bars'][0]['r'], [[0, 2], [8, 8]]);
check('TAB v2: 休符が無ければ項目ごと省く', array_key_exists('r', $one(['n' => []])['bars'][0]), false);
check('TAB v2: 休符の位置が範囲外', $one(['r' => [[16, 1]]]), null);
check('TAB v2: 休符の形がおかしい', $one(['r' => [[0]]]), null);
$dr = static fn(array $bar) => tab_sanitize_data(['bars' => [$bar]], 8, 16, 'drum');
check('ドラム: 奏法 1〜3 はどのレーンでも', $dr(['n' => [[0, 0, 1], [0, 3, 2], [4, 7, 3]]])['bars'][0]['n'], [[0, 0, 1], [0, 3, 2], [4, 7, 3]]);
check('ドラム: オープン（4）は HH だけ', [$dr(['n' => [[0, 2, 4]]]) !== null, $dr(['n' => [[0, 3, 4]]])], [true, null]);
check('ドラム: 0 やミュートは不可', [$dr(['n' => [[0, 0, 0]]]), $dr(['n' => [[0, 0, -1]]])], [null, null]);
check('ドラム: レーンの範囲外', $dr(['n' => [[0, 8, 1]]]), null);
require_once __DIR__ . '/../lib/tab_ai.php';
$ai = tab_ai_clean_bars([
    ['s' => 'サビ', 'n' => [[0, 0, 3], [4, 9, 1], [20, 0, 1], [2, 1, 30], [8, 2, 5, 4], [1, 1, null]], 'r' => [[12, 2], [99, 1]]],
    'ゴミ',
    ['s' => null, 'n' => []],
], 6, 16);
check('AI の返事: 範囲外の音符・休符だけ捨てる', [$ai['bars'][0]['n'], $ai['bars'][0]['r'], $ai['dropped']], [[[0, 0, 3], [8, 2, 5, 4]], [[12, 2]], 5]);
check('AI の返事: 形のおかしい小節は空の小節になる', [count($ai['bars']), $ai['bars'][1], isset($ai['bars'][2]['s'])], [3, ['n' => []], false]);
check('AI の返事: 整えたあと厳密な検査も通る', tab_sanitize_data(['bars' => $ai['bars']], 6, 16) !== null, true);
check('AI の返事: 配列でなければ空', tab_ai_clean_bars('x', 6, 16), ['bars' => [], 'dropped' => 0]);
check('コード名: 通る形', array_map('tab_chord_valid', ['C', 'Am', 'G7', 'Cmaj7', 'F#m7b5', 'Bb', 'D/F#', 'Asus4', 'A7sus4', 'Dadd9', 'C7(#9)', 'Gdim7', 'N.C.', 'Am7/G', 'EmM7', 'Bm7-5', 'E7b9']), array_fill(0, 17, true));
check('コード名: 通らない形', array_map('tab_chord_valid', ['', 'H', 'c', 'Hello', 'C major', 'Am7 ', 'Dsus9', 'C/', 'あ', 'A7sus4sus4sus4x', str_repeat('C', 17), 'N.C', "C\n", 5, null]), array_fill(0, 15, false));
check('TAB コード: 並べ替え・同じ位置は後勝ち', $one(['c' => [[8, 'G'], [0, 'Am'], [8, 'D/F#']]])['bars'][0]['c'], [[0, 'Am'], [8, 'D/F#']]);
check('TAB コード: 歌詞のような文字は不可', $one(['c' => [[0, 'こんにちは']]]), null);
check('TAB コード: 位置が範囲外', $one(['c' => [[16, 'C']]]), null);
check('TAB コード: コードだけの小節（音符なし）', $one(['c' => [[0, 'C']]])['bars'][0], ['n' => [], 'c' => [[0, 'C']]]);
check('TAB コード: ドラム譜では捨てる', array_key_exists('c', tab_sanitize_data(['bars' => [['c' => [[0, 'C']]]]], 8, 16, 'drum')['bars'][0]), false);
check('ドラム: チューニング（レーン）の検査', [tab_tuning_valid_for('drum', 'CR RD HH SD T1 T2 FT BD'), tab_tuning_valid_for('drum', 'HH SD BD'), tab_tuning_valid_for('drum', 'HH HH SD'), tab_tuning_valid_for('drum', 'HH SD XX'), tab_tuning_valid_for('drum', 'HH SD'), tab_tuning_valid_for('string', 'E A D G B E')], [true, true, false, false, false, true]);
check('履歴: 部分 TAB・ドラムの列も通る', (static function () use ($trow) {
    $c = tab_snapshot_clean(tab_snapshot_json(['kind' => 'drum', 'tuning' => 'HH SD BD', 'first_bar' => 49, 'is_partial' => 1, 'data' => '{"bars":[{"n":[[0,1,2]]}]}'] + $trow));
    return [$c['kind'], $c['first_bar'], $c['is_partial'], $c['data']['bars'][0]['n']];
})(), ['drum', 49, 1, [[0, 1, 2]]]);
check('履歴: 開始小節が範囲外', tab_snapshot_clean(tab_snapshot_json(['first_bar' => 1000] + $trow)), null);
check('TAB: 小節が0個', tab_sanitize_data(['bars' => []], 6, 16), null);
check('TAB: 形が違う', tab_sanitize_data('x', 6, 16), null);
check('TAB: 小節が多すぎる', tab_sanitize_data(['bars' => array_fill(0, TAB_MAX_BARS + 1, ['n' => []])], 6, 16), null);

echo "song version rank\n";
check('版: オリジナル・アルバム', song_version_rank('SOIL', 'Squall'), 0);
check('版: シングル（アルバム名 = 曲名）', song_version_rank('Squall', 'Squall'), 1);
check('版: シングル（- Single）', song_version_rank('daybreak - Single', 'daybreak'), 1);
check('版: 両A面シングル', song_version_rank('ファンファーレ / 春夏秋冬', 'ファンファーレ'), 1);
check('版: ベスト盤', song_version_rank('ELLEGARDEN BEST 1999-2008', '風の日'), 2);
check('版: シングル集', song_version_rank('CYCLE HIT 1991-1997 Spitz Complete Single Collection', 'ロビンソン'), 2);
check('版: 曲名の注記がライブ', song_version_rank('RUMBLE', 'CISCO - Live'), 2);
check('版: 曲名に Live を含むだけならそのまま', song_version_rank('Definitely Maybe', 'Live Forever'), 0);
check('版: アルバム不明', song_version_rank(null, 'Lemon'), 3);

echo "track search order\n";
// テスト用の曲を短く作る関数（必要な項目だけ）。$type は Spotify の album_type（iTunes の結果なら null）
$tr = fn(string $title, string $artist, string $album, ?int $year, ?string $type = null) =>
    ['title' => $title, 'artist_name' => $artist, 'album_title' => $album, 'release_year' => $year, 'album_type' => $type];
$order = fn(array $tracks) => array_map(static fn($t) => $t['album_title'], track_sort_by_version($tracks));
check('検索順: 同じ曲の中でオリジナル・アルバムが上', $order([
    $tr('Lemon', '米津玄師', 'Lemon', 2018, 'single'),
    $tr('Lemon', '米津玄師', 'STRAY SHEEP', 2020, 'album'),
]), ['STRAY SHEEP', 'Lemon']);
check('検索順: 別のアーティストのカバーは本家を追い越さない', $order([
    $tr('Lemon', '米津玄師', 'Lemon', 2018, 'single'),
    $tr('Lemon', 'カバーする人', 'カバーアルバム', 2021, 'album'),
    $tr('Lemon', '米津玄師', 'STRAY SHEEP', 2020, 'album'),
]), ['STRAY SHEEP', 'Lemon', 'カバーアルバム']);
check('検索順: 版の注記違いも同じ曲（リマスターは下、古い盤が上）', $order([
    $tr('Let It Be - Remastered 2009', 'The Beatles', 'Let It Be (Remastered)', 2009, 'album'),
    $tr('Let It Be', 'The Beatles', 'Let It Be', 1970, 'album'),
]), ['Let It Be', 'Let It Be (Remastered)']);
check('検索順: Spotify の compilation は名前に BEST が無くても下げる', $order([
    $tr('ロビンソン', 'スピッツ', 'ある編集盤', 1999, 'compilation'),
    $tr('ロビンソン', 'スピッツ', 'ハチミツ', 1995, 'album'),
]), ['ハチミツ', 'ある編集盤']);
check('検索順: 違う曲どうしは検索の順のまま', $order([
    $tr('Squall', 'ELLEGARDEN', 'Squall', 2003, 'single'),
    $tr('風の日', 'ELLEGARDEN', 'ELLEGARDEN BEST 1999-2008', 2008, 'compilation'),
]), ['Squall', 'ELLEGARDEN BEST 1999-2008']);
check('検索順: リマスター盤のアルバムはシングルより上', $order([
    $tr('Let It Be', 'The Beatles', 'Let It Be', 1970, 'single'),
    $tr('Let It Be - Remastered 2009', 'The Beatles', 'Let It Be (Remastered)', 2009, 'album'),
]), ['Let It Be (Remastered)', 'Let It Be']);
check('検索順: リマスター盤でもベスト盤（compilation）はシングルより下', $order([
    $tr('Let It Be', 'The Beatles', 'Let It Be', 1970, 'single'),
    $tr('Let It Be', 'The Beatles', '1 (Remastered)', 2000, 'compilation'),
]), ['Let It Be', '1 (Remastered)']);
check('検索順: リマスターのライブ盤はシングルより下', $order([
    $tr('Yesterday', 'The Beatles', 'Yesterday', 1965, 'single'),
    $tr('Yesterday', 'The Beatles', 'Live (Remastered)', 2010, 'album'),
]), ['Yesterday', 'Live (Remastered)']);
check('検索順: オリジナルとリマスターが両方あればオリジナルが上', $order([
    $tr('Let It Be', 'The Beatles', 'Let It Be (Remastered)', 2009, 'album'),
    $tr('Let It Be', 'The Beatles', 'Let It Be', 1970, 'album'),
]), ['Let It Be', 'Let It Be (Remastered)']);
check('検索順: 複数アーティスト（feat.）は先頭の人で同じ曲とみなす', $order([
    $tr('曲X', 'A, B', '曲X', 2019, 'single'),
    $tr('曲X', 'A', 'アルバムY', 2020, 'album'),
]), ['アルバムY', '曲X']);

echo "timetable from live（予定のライブから下書き → 反映する内容）\n";
require_once __DIR__ . '/../lib/tt_live.php';
check('持ち時間: 開始と終了の差（秒つきの TIME でも）', tt_diff_min('18:00:00', '18:20:00'), 20);
check('持ち時間: 片方が無ければ null', tt_diff_min(null, '18:20'), null);
check('持ち時間: 終了が開始より前は null', tt_diff_min('18:20', '18:00'), null);
check('持ち時間: 10時間を超えたら null', tt_diff_min('09:00', '20:00'), null);
// 1日目: A(18:00-18:20) → 転換(18:20-18:30) → B(18:30-18:50) / 2日目: C（時間なし）
$ttBands = [
    ['band_id' => 1, 'live_day_id' => 10, 'name' => 'A', 'play_order' => 1, 'song_count' => 3, 'start_time' => '18:00:00', 'end_time' => '18:20:00'],
    ['band_id' => 2, 'live_day_id' => 10, 'name' => 'B', 'play_order' => 2, 'song_count' => null, 'start_time' => '18:30:00', 'end_time' => '18:50:00'],
    ['band_id' => 3, 'live_day_id' => 11, 'name' => 'C', 'play_order' => 1, 'song_count' => null, 'start_time' => null, 'end_time' => null],
];
$ttMembers = [
    ['band_id' => 1, 'name' => '山田', 'short_name' => 'Vo'], ['band_id' => 1, 'name' => '山田', 'short_name' => 'Gt'],
    ['band_id' => 1, 'name' => '佐藤', 'short_name' => 'Dr'],
];
$ttBreaks = [['live_day_id' => 10, 'after_order' => 1, 'seq' => 0, 'name' => '転換', 'start_time' => '18:20:00', 'end_time' => '18:30:00']];
$ttBuilt = tt_live_state_from_rows(5, '9月ライブ', [10, 11], $ttBands, $ttMembers, $ttBreaks);
$ttState = $ttBuilt['state'];
check('下書き: 日数はライブの日程の数', $ttState['dayCount'], 2);
check('下書き: どのライブ・日程・バンドかを覚える', $ttState['live'], ['id' => 5, 'days' => [10, 11], 'bands' => ['b0' => 1, 'b1' => 2, 'b2' => 3], 'labels' => ['1日目', '2日目']]);
check('下書き: 1日目の並び（集合 → A → 転換 → B）', array_column($ttState['days'][0]['rows'], 'id'), ['xc1', 'b0', 'xl0k1', 'b1']);
check('下書き: 持ち時間は今の開始・終了から', array_column($ttState['days'][0]['rows'], 'min'), [30, 20, 10, 20]);
check('下書き: 集合時間は最初の開始の30分前', $ttState['days'][0]['call'], '17:30');
check('下書き: 時間が無い日の集合時間は空', $ttState['days'][1]['call'], '');
check('下書き: 同じ人が2つの楽器でも1人（パートは Vo/Gt）', [$ttState['bands']['b0']['cnt'], $ttState['bands']['b0']['members'][0]['p']], [2, 'Vo/Gt']);
check('下書き: メンバー未登録の人数は空欄', $ttState['bands']['b1']['cnt'], null);
check('下書き: 日程希望は全日OKから始める', $ttState['bands']['b2']['avail'], [1, 2]);
check('下書き: 休憩の行', $ttState['days'][0]['rows'][2], ['id' => 'xl0k1', 't' => 'break', 'x' => '転換', 'min' => 10]);
// 非表示 → 表示に戻すと元の位置へ（直前の行が消えていたら、出られる最初の日の先頭へ）
$ttHide = $ttState;
tt_apply_op($ttHide, ['op' => 'hide', 'b' => 'b0', 'on' => true]);
tt_apply_op($ttHide, ['op' => 'hide', 'b' => 'b0', 'on' => false]);
check('非表示: 戻すと元の位置', array_column($ttHide['days'][0]['rows'], 'id'), ['xc1', 'b0', 'xl0k1', 'b1']);
tt_apply_op($ttHide, ['op' => 'hide', 'b' => 'b1', 'on' => true]);
tt_apply_op($ttHide, ['op' => 'del', 'id' => 'xl0k1']);
tt_apply_op($ttHide, ['op' => 'hide', 'b' => 'b1', 'on' => false]);
check('非表示: 直前の行が無ければ先頭', array_column($ttHide['days'][0]['rows'], 'id'), ['b1', 'xc1', 'b0']);
// 集合時間を入れた日に集合の行が無ければ先頭に足す（あれば足さない）
$ttCall = $ttState;
array_shift($ttCall['days'][1]['rows']); // 2日目の集合行を消しておく
tt_apply_op($ttCall, ['op' => 'call', 'day' => 2, 't' => '17:00']);
check('集合: 行が無ければ先頭に30分で足す', $ttCall['days'][1]['rows'][0], ['id' => 'xc2', 't' => 'text', 'x' => '集合', 'min' => 30]);
$ttN = count($ttCall['days'][0]['rows']);
tt_apply_op($ttCall, ['op' => 'call', 'day' => 1, 't' => '17:00']);
check('集合: 行があれば足さない', count($ttCall['days'][0]['rows']), $ttN);
// 集合の行は動かせず、ほかの行はその上へ入れられない
check('集合: 集合の行は動かせない', tt_apply_op($ttCall, ['op' => 'move', 'id' => 'xc2', 'day' => 2, 'index' => 1]), false);
tt_apply_op($ttCall, ['op' => 'move', 'id' => 'b2', 'day' => 2, 'index' => 0]);
check('集合: 先頭へ動かしても集合の下', array_column($ttCall['days'][1]['rows'], 'id')[0], 'xc2');
$ttArr = tt_live_arrangement($ttState);
check('反映: 1日目のバンドは時間つきで並び順どおり', $ttArr['days'][0]['bands'], [
    ['band_id' => 1, 'start' => '18:00', 'end' => '18:20', 'songs' => 3],
    ['band_id' => 2, 'start' => '18:30', 'end' => '18:50', 'songs' => null],
]);
check('反映: 休憩は「1組の後」', $ttArr['days'][0]['breaks'], [['after' => 1, 'seq' => 0, 'name' => '転換', 'start' => '18:20', 'end' => '18:30']]);
check('反映: 集合は休憩にしない・時間が無ければ null', [$ttArr['days'][1]['bands'], $ttArr['days'][1]['breaks']], [[['band_id' => 3, 'start' => null, 'end' => null, 'songs' => null]], []]);
check('反映: 下書きに入っているバンド', $ttArr['placed'], [1, 2, 3]);
// 日をまたいで動かす（C を1日目の最後へ）→ 1日目は3組、2日目は空
$ttMoved = $ttState;
$ttMoved['days'][1]['rows'] = [$ttState['days'][1]['rows'][0]];
$ttMoved['days'][0]['rows'][] = ['id' => 'b2', 'min' => 15];
$ttMovedArr = tt_live_arrangement($ttMoved);
check('反映: 別の日へ動かしたバンドは動かした先の日に入る', [array_column($ttMovedArr['days'][0]['bands'], 'band_id'), $ttMovedArr['days'][1]['bands']], [[1, 2, 3], []]);
check('反映: 動かしたバンドの時間は並びの続き', $ttMovedArr['days'][0]['bands'][2]['start'], '18:50');
// 非表示のバンドは入れない（反映しても今の位置のまま）
$ttHidden = $ttState;
$ttHidden['bands']['b1']['off'] = true;
$ttHidden['days'][0]['rows'] = array_values(array_filter($ttHidden['days'][0]['rows'], fn($r) => $r['id'] !== 'b1'));
check('反映: 非表示のバンドは入れない', tt_live_arrangement($ttHidden)['placed'], [1, 3]);
// 日付をまたぐと終了が開始より前になる → CHECK 制約に引っかかるので終了は捨てる
$ttMidnight = $ttState;
$ttMidnight['days'][1] = ['call' => '23:50', 'rows' => [['id' => 'b2', 'min' => 20]]];
check('反映: 日付をまたぐ終了は捨てる', tt_live_arrangement($ttMidnight)['days'][1]['bands'][0], ['band_id' => 3, 'start' => '23:50', 'end' => null, 'songs' => null]);
// 「集合」以外のテキスト行（昼食・撤収）は休憩として入る
$ttText = $ttState;
$ttText['days'][1] = ['call' => '12:00', 'rows' => [['id' => 'b2', 'min' => 20], ['id' => 'x9', 't' => 'text', 'x' => '撤収', 'min' => 10]]];
check('反映: 撤収などのテキスト行は休憩として入る', tt_live_arrangement($ttText)['days'][1]['breaks'], [['after' => 1, 'seq' => 0, 'name' => '撤収', 'start' => '12:20', 'end' => '12:30']]);
// 日数の固定: 予定のライブから作った下書き（live がある）は変えられない。名簿から作った下書きは変えられる
$ttOp = $ttState;
check('日数: 予定のライブから作った下書きは変えられない', tt_apply_op($ttOp, ['op' => 'dayCount', 'n' => 1]), false);
$ttPlain = tt_new_state('名簿ライブ', [['bands' => [['band_name' => 'X', 'members' => [], 'song_count' => null, 'member_count' => null]]]]);
check('日数: 名簿から作った下書きは変えられる', tt_apply_op($ttPlain, ['op' => 'dayCount', 'n' => 1]), true);

// 開催日・会場: 登録済みの値を入れる。予定ライブ由来は変えられない（名簿由来は変えられる）
$ttDated = tt_live_state_from_rows(5, '9月ライブ', [10, 11], $ttBands, $ttMembers, $ttBreaks,
    [10 => ['date' => '2026-10-30', 'venue' => '新大久保CLUB Voice'], 11 => ['date' => '', 'venue' => '']]);
check('日付・会場: 登録済みの開催日と会場を入れる', [$ttDated['state']['days'][0]['date'], $ttDated['state']['days'][0]['venue']], ['2026-10-30', '新大久保CLUB Voice']);
check('日付・会場: 未定の日は空欄', [$ttDated['state']['days'][1]['date'], $ttDated['state']['days'][1]['venue']], ['', '']);
$ttFixed = $ttDated['state'];
check('日付・会場: 予定ライブ由来は開催日を変えられない', tt_apply_op($ttFixed, ['op' => 'date', 'day' => 1, 'x' => '2026-11-01']), false);
check('日付・会場: 予定ライブ由来は会場を変えられない', tt_apply_op($ttFixed, ['op' => 'venue', 'day' => 1, 'x' => '別の会場']), false);
$ttPlainDate = tt_new_state('名簿ライブ', [['bands' => []]]);
check('日付・会場: 名簿由来は開催日を変えられる', tt_apply_op($ttPlainDate, ['op' => 'date', 'day' => 1, 'x' => '2026-11-01']), true);
check('日付・会場: 名簿由来は会場を変えられる', tt_apply_op($ttPlainDate, ['op' => 'venue', 'day' => 1, 'x' => '新大久保CLUB Voice']), true);
check('日付・会場: 入った日付は CSV の日付欄に出る', str_contains(tt_csv($ttDated['state'], 0), '2026/10/30'), true);

// 日のラベル: 1日だけの「1日目」は付けない。教室ライブなど他の名前は1日だけでも付ける
check('ラベル: 1日だけで1日目は付けない', tt_day_suffix(['dayCount' => 1], 0), '');
check('ラベル: 1日だけでも教室ライブは付ける', tt_day_suffix(['dayCount' => 1, 'live' => ['labels' => ['教室ライブ']]], 0), '教室ライブ');
check('ラベル: 2日あれば1日目も付ける', tt_day_suffix(['dayCount' => 2], 0), '1日目');
check('ラベル: 予定ライブの日程名をそのまま使う', tt_day_label(['live' => ['labels' => ['教室ライブ']]], 0), '教室ライブ');
check('ラベル: 名簿の下書きは位置の既定名', tt_day_label(['dayCount' => 2], 1), '2日目');
$ttLbl = tt_live_state_from_rows(6, '9月ライブ', [20], [], [], [], [20 => ['label' => '教室ライブ', 'date' => '', 'venue' => '']]);
check('ラベル: 下書きに日程名を保存する', $ttLbl['state']['live']['labels'], ['教室ライブ']);
$ttCsvOne = tt_csv($ttLbl['state'], 0);
check('ラベル: 1日だけの教室ライブはCSVのタイトルに出る', str_contains($ttCsvOne, '9月ライブ教室ライブ'), true);
$ttOneDay = tt_live_state_from_rows(7, '9月ライブ', [21], [], [], [], [21 => ['label' => '1日目', 'date' => '', 'venue' => '']]);
check('ラベル: 1日だけの1日目はCSVのタイトルに出ない', str_contains(tt_csv($ttOneDay['state'], 0), '9月ライブ1日目'), false);

echo "css tokens\n";
// トークン化済みの値（角丸・文字サイズ・時間・影）の直書きを防ぐ。定義は assets/app.css の :root
require_once __DIR__ . '/css_tokens.php';
$cssBad = fn(string $css) => array_column(css_token_scan($css), 'prop');
check('直書き: 角丸', $cssBad('.a { border-radius: 8px; }'), ['border-radius']);
check('直書き: 文字サイズ', $cssBad('.a { font-size: 14px; }'), ['font-size']);
check('直書き: font の中の文字サイズ', $cssBad('.a { font: 700 14px/1.4 var(--font); }'), ['font']);
check('直書き: 時間', $cssBad('.a { transition: opacity .15s ease; }'), ['transition']);
check('直書き: cubic-bezier の中のカンマで切らない', $cssBad('.a { transition: transform .2s cubic-bezier(.2, .8, .2, 1); }'), ['transition']);
check('直書き: 切替の待ち時間', $cssBad('.a { transition: visibility 0s linear .12s; }'), ['transition']);
check('直書き: 影', $cssBad('.a { box-shadow: 0 8px 24px rgb(0 0 0 / .18); }'), ['box-shadow']);
check('直書き: @media の中も見る', $cssBad('@media (max-width: 760px) { .a { font-size: 14px; } }'), ['font-size']);
check('許可: トークン', $cssBad('.a { border-radius: var(--r-md); font-size: var(--fs-md); transition: opacity var(--t-fast) ease; box-shadow: var(--shadow-pop); }'), []);
check('許可: 本体がトークンなら待ち時間は数字でよい', $cssBad('.a { animation: rise var(--t-base) .08s ease-out backwards; }'), []);
check('許可: font の行の高さ', $cssBad('.a { font: 700 var(--fs-2xs)/16px var(--font); }'), []);
check('許可: 丸・細い角丸・0', $cssBad('.a { border-radius: 50%; } .b { border-radius: 2px; } .c { border-radius: 0; }'), []);
check('許可: アイコンの大きさ', $cssBad('.a .icon { font-size: 20px; }'), []);
check('許可: 可変サイズ', $cssBad('.a { font-size: clamp(26px, 5vw, 36px); }'), []);
check('許可: 0.4秒以上の演出', $cssBad('.a { animation: spin 1s linear infinite; }'), []);
check('許可: 内側の影', $cssBad('.a { box-shadow: inset 0 0 0 1px rgb(0 0 0 / .1); }'), []);
check('許可: コメントの中', $cssBad('.a { /* border-radius: 8px; */ color: red; }'), []);
check('トークンの定義は検出しない', $cssBad(':root { --r-md: 10px; --fs-md: 15px; --t-fast: .15s; --shadow-pop: 0 8px 24px rgb(0 0 0 / .18); }'), []);
foreach (glob(__DIR__ . '/../assets/*.css') as $cssFile) {
    // 失敗したら、どのセレクタのどの値かが expected / actual に出る
    check('直書きなし: ' . basename($cssFile), css_token_scan((string)file_get_contents($cssFile)), []);
}

// アイコンの規格: トークンと規格のブロックが app.css にあること。
// スタジオ割の CSS では .icon の vertical-align / 行頭アイコンの個別の高さ合わせを書かない（規格に任せる）
echo "icon standard\n";
$appCss = (string)file_get_contents(__DIR__ . '/../assets/app.css');
check('アイコン規格: トークン定義', preg_match('/--ctl-h:\s*\d+px;\s*--icon-sz-sm:.*--icon-sz:.*--icon-sz-lg:/s', $appCss) === 1, true);
check('アイコン規格: 規格のブロック', str_contains($appCss, 'アイコンの規格') && str_contains($appCss, ':is(.icon-lead,'), true);
$iconOwn = [];
foreach (['studio.css'] as $f) {
    $css = (string)preg_replace('~/\*.*?\*/~s', '', (string)file_get_contents(__DIR__ . '/../assets/' . $f));
    preg_match_all('/([^{}]*)\{([^{}]*)\}/', $css, $rules, PREG_SET_ORDER);
    foreach ($rules as [, $sel, $body]) {
        if (str_contains($sel, '.icon') && preg_match('/vertical-align\s*:/', $body)) {
            $iconOwn[] = $f . ': ' . trim((string)preg_replace('/\s+/', ' ', $sel));
        }
    }
}
check('アイコン規格: 個別の vertical-align なし（studio.css）', $iconOwn, []);

// アイコン名: リテラルで書いた icon('名前') が lib/icon_names.php に入っているか（無いとフォントが絵にせず、名前の文字のまま出る）
$iconList = require __DIR__ . '/../lib/icon_names.php';
check('アイコン名一覧はアルファベット順', $iconList === (function ($a) { sort($a, SORT_STRING); return $a; })($iconList), true);
$iconMissing = [];
$srcFiles = array_merge(glob(__DIR__ . '/../*.php'), glob(__DIR__ . '/../lib/*.php'), glob(__DIR__ . '/../partials/*.php'), glob(__DIR__ . '/../assets/*.js'));
foreach ($srcFiles as $f) {
    $src = (string)file_get_contents($f);
    preg_match_all('/\bicon(?:El)?\(\s*[\'"]([a-z][a-z0-9_]*)[\'"]/', $src, $m1);
    preg_match_all('/class="[^"]*\bicon\b[^"]*"[^>]*>\s*([a-z][a-z0-9_]*)\s*</', $src, $m2);
    foreach (array_merge($m1[1], $m2[1]) as $n) {
        if (!in_array($n, $iconList, true)) {
            $iconMissing[$n] = basename($f);
        }
    }
}
check('アイコン名: lib/icon_names.php に足し忘れなし', $iconMissing, []);

// ---------------------------------------------------------------------
//  スタ連の日程調整（lib/sched.php の計算部分。DB を使わない関数だけ）
// ---------------------------------------------------------------------
echo "\nsched\n";
if (!function_exists('grade_of')) {
    // lib/bootstrap.php の関数（テスト用の仮のもの。年度を 2026 に固定）
    function grade_of(?int $entryYear): ?int { return $entryYear === null ? null : 2026 - $entryYear + 1; }
}
require_once __DIR__ . '/../lib/sched.php';
date_default_timezone_set('Asia/Tokyo');
check('祝日: 2026 春分の日', isset(sched_holidays(2026)['2026-03-20']), true);
check('祝日: 2026 秋分の日', isset(sched_holidays(2026)['2026-09-23']), true);
check('祝日: 2026 国民の休日（敬老と秋分の間）', isset(sched_holidays(2026)['2026-09-22']), true);
check('祝日: 2026 振替休日（5/3 が日曜 → 5/6）', isset(sched_holidays(2026)['2026-05-06']), true);
check('祝日: 2027 成人の日（1月第2月曜）', isset(sched_holidays(2027)['2027-01-11']), true);
check('曜日区分: 平日 / 土 / 日 / 祝', [sched_day_type('2026-11-20'), sched_day_type('2026-11-21'), sched_day_type('2026-11-22'), sched_day_type('2026-11-23')], [1, 3, 4, 4]);
$ss = ['periods' => SCHED_DEFAULT_PERIODS, 'terms' => SCHED_DEFAULT_TERMS, 'breaks' => SCHED_DEFAULT_BREAKS, 'jo' => 3.0];
check('学期: 秋の授業日 / 冬休み / 夏休み / 祝日（授業あり）/ 日曜 / 休業に入れた祝日', [sched_term_of('2026-11-20', $ss), sched_term_of('2026-12-28', $ss), sched_term_of('2026-08-10', $ss), sched_term_of('2026-11-23', $ss), sched_term_of('2026-11-22', $ss), sched_term_of('2026-11-03', ['breaks' => [['2026-10-29', '2026-11-03']]] + $ss)], [2, null, null, 2, null, null]);
check('キャンパス: 選択 > 学年（1・2年 和泉 / 3年〜 駿河台）', [sched_member_campus(2, 2026), sched_member_campus(null, 2025), sched_member_campus(null, 2024), sched_member_campus(null, null)], [2, 1, 2, 1]);
check('キャンパス: 学部（総合数理・国際日本 → 中野 / 理工・農 → 生田。学年は問わない）・選択が学部より優先・他の学部は学年どおり', [
    sched_member_campus(null, 2026, '総合数理学部'), sched_member_campus(null, 2020, '国際日本学部'),
    sched_member_campus(null, 2026, '農学部'), sched_member_campus(null, 2020, '理工学部'),
    sched_member_campus(1, 2020, '農学部'), sched_member_campus(2, 2026, '総合数理学部'),
    sched_member_campus(null, 2024, '法学部'), sched_member_campus(null, 2026, null),
], [3, 3, 4, 4, 1, 2, 2, 1]);
// 移動時間: 和泉キャンパス → 新宿（直線 約5.6km）は 30分、すぐ近くは徒歩 10分、座標なしは 30分
$izumi = [35.670834, 139.648285];
check('移動: 和泉 → 新宿駅あたり = 30分', sched_travel_estimate(sched_distance_km($izumi[0], $izumi[1], 35.6909, 139.7003)), 30);
check('移動: 駿河台 → 神保町あたり = 10分', sched_travel_estimate(sched_distance_km(35.697712, 139.761398, 35.6959, 139.7577)), 10);
check('移動: 座標なし = 30分 / 同じ場所 = 0分', [sched_travel_estimate(null), sched_travel_estimate(0.0)], [30, 0]);
$tv = sched_travel_fn(['campus:和泉' => $izumi, 'studio:1' => [35.6909, 139.7003]], ['campus:和泉|studio:9' => 45]);
check('移動: 上書きの表が優先 / 場所不明は0分', [$tv('campus:和泉', 'studio:9'), $tv(null, 'studio:1'), $tv('campus:和泉', 'studio:1')], [45, 0, 30]);
// 遅刻の計算: 10:00 開始・120分。キャンパスの授業が 9:00-10:40、移動 30分 → 11:10 着 = 70分遅れ
$t0 = 600;
$zero = static fn($a, $b) => 0;
$thirty = static fn($a, $b) => ($a === null || $b === null) ? 0 : 30;
check('遅刻: 予定なし = 0分', sched_member_late([], $t0, 120, 'studio:1', $thirty, 0), 0);
check('遅刻: 授業＋移動で70分遅れ（上限90分なら来られる）', sched_member_late([[540, 640, 'campus:和泉']], $t0, 120, 'studio:1', $thirty, 90), 70);
check('遅刻: 上限30分なら来られない', sched_member_late([[540, 640, 'campus:和泉']], $t0, 120, 'studio:1', $thirty, 30), null);
check('遅刻: 練習の途中で予定（早退は扱わない）', sched_member_late([[660, 700, null]], $t0, 120, 'studio:1', $zero, 90), null);
check('遅刻: 練習の直後の予定は、移動の分だけかぶれば来られない', sched_member_late([[720, 800, 'campus:和泉']], $t0, 120, 'studio:1', $thirty, 90), null);
check('遅刻: 練習の直後の予定でも、場所不明なら来られる', sched_member_late([[720, 800, null]], $t0, 120, 'studio:1', $thirty, 0), 0);
check('早退: 練習の途中で予定 → 上限内なら早退（遅刻0・早退60）', sched_member_times([[660, 700, null]], $t0, 120, 'studio:1', $zero, 90), [0, 60]);
check('早退: 上限30分なら来られない', sched_member_times([[660, 700, null]], $t0, 120, 'studio:1', $zero, 30), null);
check('早退: 遅刻も早退も要る人は来られない（欠席扱い）', sched_member_times([[540, 640, null], [690, 740, null]], $t0, 120, 'studio:1', $zero, 90), null);
// 候補: 2人・1日・10:00〜14:00 の 2時間。A は 11:00〜12:00 が埋まり → 12:00〜14:00 だけ全員そろう
$d = '2026-11-21';
$base = sched_day_abs($d);
$cand = sched_candidates([
    'dates' => [$d], 'day_start' => 600, 'day_end' => 840, 'length' => 120, 'late_max' => 0,
    'members' => [1 => 'A', 2 => 'B'], 'busy' => [1 => [[$base + 660, $base + 720, null]]],
    'studios' => [5 => ['place' => 'studio:5']], 'practices' => [], 'travel' => $zero,
]);
check('候補: 埋まりを避けた窓1つ', array_map(static fn($w) => [$w['from'], $w['to'], $w['starts'], array_keys($w['studios'])], $cand), [[720, 840, [720], [5]]]);
// 遅刻 OK（60分）にすると、10:00 開始（A が 12:00 着 = 120分遅れ）は無理、11:00 開始（60分遅れ）・11:30 開始（30分遅れ）はOK
$cand = sched_candidates([
    'dates' => [$d], 'day_start' => 600, 'day_end' => 840, 'length' => 120, 'late_max' => 60,
    'members' => [1 => 'A', 2 => 'B'], 'busy' => [1 => [[$base + 600, $base + 720, null]]],
    'studios' => [5 => ['place' => 'studio:5']], 'practices' => [], 'travel' => $zero,
]);
// 660・690 開始は「Aだけ遅刻」で条件が同じ → 1つの窓（遅れの分は窓の中のスタジオに開始時刻ごとに入る）。720 開始は全員そろう窓
check('候補: 全員そろう枠が先、遅刻の枠は後（遅刻の同じ枠は1つの窓）', array_map(static fn($w) => [$w['from'], $w['starts'], $w['late_members']], $cand), [[720, [720], []], [660, [660, 690], [1]]]);
check('候補: 遅れの分は開始時刻ごと・並べ替え用は最小', [$cand[1]['studios'][5]['late'], $cand[1]['late_min'], $cand[0]['studios'][5]['late']], [[660 => [1 => 60], 690 => [1 => 30]], 30, []]);
// 連続: 同じスタジオで 12:00 に終わる決定済みの練習（共通メンバー1 → ◎）
$cand = sched_candidates([
    'dates' => [$d], 'day_start' => 600, 'day_end' => 900, 'length' => 120, 'late_max' => 0,
    'members' => [1 => 'A', 2 => 'B'], 'busy' => [1 => [[$base + 600, $base + 720, 'studio:5']]],
    'studios' => [5 => ['place' => 'studio:5']], 'travel' => $zero,
    'practices' => [['id' => 9, 'title' => 'X', 'status' => 3, 'date' => $d, 's' => $base + 600, 'e' => $base + 720, 'studio_id' => 5, 'members' => [1]]],
]);
// 720 開始（連続◎）と、遅れ・欠席・注意が同じ 750・780 開始は1つの窓。連続はスタジオの中の開始時刻ごとに入る
check('候補: 連続◎ の窓が先頭', [$cand[0]['from'], $cand[0]['starts'], $cand[0]['adj'], $cand[0]['studios'][5]['adj']], [720, [720, 750, 780], 2, [720 => ['level' => 2, 'with' => ['X']]]]);
// スタジオが2つ同じ条件 → 窓は1つで、studios が2つ入る
$cand = sched_candidates([
    'dates' => [$d], 'day_start' => 600, 'day_end' => 840, 'length' => 120, 'late_max' => 0,
    'members' => [1 => 'A', 2 => 'B'], 'busy' => [],
    'studios' => [5 => ['place' => 'studio:5'], 7 => ['place' => 'studio:7']], 'practices' => [], 'travel' => $zero,
]);
check('候補: スタジオ2つが同じ条件なら窓1つ・studios 2つ', [count($cand), array_keys($cand[0]['studios']), $cand[0]['starts']], [1, [5, 7], [600, 630, 660, 690, 720]]);
// 欠席: B は 10:00〜14:00 ずっと埋まり。absent_max = 1 のときだけ「Bが欠席」の窓が出る（0 では出ない）
$busyB = [2 => [[$base + 600, $base + 840, null]]];
$args = [
    'dates' => [$d], 'day_start' => 600, 'day_end' => 840, 'length' => 120, 'late_max' => 0,
    'members' => [1 => 'A', 2 => 'B', 3 => 'C'], 'busy' => $busyB,
    'studios' => [5 => ['place' => 'studio:5']], 'practices' => [], 'travel' => $zero,
];
check('候補: absent_max = 0 では1人来られない枠は出ない', sched_candidates($args), []);
$cand = sched_candidates($args + ['absent_max' => 1]);
check('候補: absent_max = 1 で欠席つきの窓が出る', array_map(static fn($w) => [$w['absent'], $w['starts']], $cand), [[[2], [600, 630, 660, 690, 720]]]);
// 欠席が2人（A と B が埋まり）なら、absent_max = 1 でも出ない
check('候補: 来られない人が2人なら absent_max = 1 でも出ない', sched_candidates(['busy' => $busyB + [1 => [[$base + 600, $base + 840, null]]]] + $args + ['absent_max' => 1]), []);
$calNow = static fn(string $d) => new DateTimeImmutable($d);
check('学年暦の通知: 3/24 まで無し・3/25 から・知らせ済み・更新済みは無し', [
    sched_calendar_reminder_year($calNow('2027-03-24'), null, null),
    sched_calendar_reminder_year($calNow('2027-03-25'), '2026-04-01 10:00:00', '2026'),
    sched_calendar_reminder_year($calNow('2027-03-30'), null, '2027'),
    sched_calendar_reminder_year($calNow('2027-03-30'), '2027-03-26 09:00:00', null),
    sched_calendar_reminder_year($calNow('2027-04-02'), '2026-04-01 10:00:00', '2026'),
    sched_calendar_reminder_year($calNow('2027-11-17'), '2026-04-01 10:00:00', '2026'),
], [null, 2027, null, null, 2027, null]);
require_once __DIR__ . '/../lib/sched_calendar.php';
$calOk = sched_cal_normalize(['terms' => [['term' => 2, 'from' => '2026-09-20', 'to' => '2027-01-23'], ['term' => 1, 'from' => '2026-04-10', 'to' => '2026-07-22']],
    'breaks' => [['from' => '2026-12-25', 'to' => '2027-01-07'], ['from' => '2026-02-30', 'to' => '2026-03-01'], ['from' => '2026-05-02', 'to' => '2026-05-01']], 'notes' => [' 確認 ', '']]);
check('学年暦AI: 春秋にそろえる・壊れた休業は捨てる・notes を整える', [array_keys($calOk['terms']), $calOk['terms'][1], $calOk['breaks'], $calOk['notes']],
    [[1, 2], ['2026-04-10', '2026-07-22'], [['2026-12-25', '2027-01-07']], ['確認']]);
// 2026年度学年暦そのまま: 臨時休業 5/1〜5/2・大学祭週間 10/29〜11/3・臨時休業 12/23〜24 + 冬季休業 12/25〜1/7（続くので1つに）・臨時休業 1/16（単発）
$calBr = sched_cal_normalize(['terms' => [['term' => 1, 'from' => '2026-04-10', 'to' => '2026-07-22'], ['term' => 2, 'from' => '2026-09-20', 'to' => '2027-01-23']],
    'breaks' => [['from' => '2027-01-16', 'to' => '2027-01-16'], ['from' => '2026-12-25', 'to' => '2027-01-07'], ['from' => '2026-10-29', 'to' => '2026-11-03'],
        ['from' => '2026-12-23', 'to' => '2026-12-24'], ['from' => '2026-05-01', 'to' => '2026-05-02']], 'notes' => []]);
check('学年暦AI: 臨時休業・大学祭週間も休業に入る（日付順・続く休業は1つ）', $calBr['breaks'],
    [['2026-05-01', '2026-05-02'], ['2026-10-29', '2026-11-03'], ['2026-12-23', '2027-01-07'], ['2027-01-16', '2027-01-16']]);
$calMany = [];
for ($i = 1; $i <= 8; $i++) { $calMany[] = ['from' => sprintf('2026-05-%02d', $i * 3), 'to' => sprintf('2026-05-%02d', $i * 3)]; } // 離れた8件
$calManyOut = sched_cal_normalize(['terms' => [['term' => 1, 'from' => '2026-04-10', 'to' => '2026-07-22'], ['term' => 2, 'from' => '2026-09-20', 'to' => '2027-01-23']], 'breaks' => $calMany, 'notes' => []]);
check('学年暦AI: 休業は上限まで・あふれたら notes で知らせる', [count($calManyOut['breaks']), count($calManyOut['notes'])], [SCHED_MAX_BREAKS, 1]);
// 休業が上限まで入っても、保存する JSON は VARCHAR(255) に収まる
check('学年暦AI: 休業が上限でも JSON は255文字以内', strlen((string)json_encode(['terms' => $calBr['terms'], 'breaks' => array_fill(0, SCHED_MAX_BREAKS, ['2026-12-25', '2027-01-07'])])) <= 255, true);
$calErr = false;
try { sched_cal_normalize(['terms' => [['term' => 1, 'from' => '2026-04-10', 'to' => '2026-07-22']], 'breaks' => [], 'notes' => []]); } catch (RuntimeException $e) { $calErr = true; }
check('学年暦AI: 秋学期が無ければエラー', $calErr, true);
require_once __DIR__ . '/../lib/sched_navitime.php';
$navRoute = sched_nav_parse(json_decode((string)file_get_contents(__DIR__ . '/fixtures/navitime_route.json'), true)); // 明大前 → 神保町（京王線・京王新線・都営新宿線）
$navNames = static fn(array $st) => array_map(static fn($x) => $x['from']['name'] . '>' . $x['to']['name'] . ($x['whole'] ? '*' : ''), $st);
check('NAVITIME: 経路の読み取り（時間・運賃・乗車区間）', [$navRoute['min'], $navRoute['fare'], count($navRoute['moves']), $navRoute['moves'][0]['from']['name'], end($navRoute['moves'])['to']['name']], [34, 380, 3, '明大前', '神保町']);
$navPass = ['ids' => ['00008602', '00002919', '00004254'], 'moves' => []]; // 定期: 明大前〜新宿（京王線・京王新線）。途中駅の判定は下の実データのテストで
check('NAVITIME: 移動時間 = 徒歩・乗車の合計 + 乗換 × 分（明大前→神保町は乗換1回）', [$navRoute['sum'], $navRoute['transfers'], sched_nav_door_minutes($navRoute, 3), sched_nav_door_minutes($navRoute, 0)], [23, 1, 26, 23]);
check('NAVITIME: 定期の範囲を除いた区間', [
    $navNames(sched_nav_stretches($navRoute['moves'], $navPass)),
    $navNames(sched_nav_stretches($navRoute['moves'], ['ids' => [], 'moves' => []])),
    sched_nav_stretches($navRoute['moves'], ['ids' => sched_nav_station_ids($navRoute), 'moves' => []]),
], [['新宿>神保町'], ['明大前>神保町*'], []]);
require_once __DIR__ . '/../lib/sched_fare.php';
$fOrigin = [35.6685, 139.6504]; $fStudio = [35.6958, 139.7578];
$navAlt = ['min' => 50, 'fare' => 300, 'lines' => ['別の経路'], 'moves' => [['from' => $navRoute['moves'][0]['from'], 'to' => end($navRoute['moves'])['to']]]]; // 運賃が安い別の経路（定期は効かない）
$fRoutes = static function (array $a, array $b) use ($navRoute, $navAlt, $fOrigin, $fStudio) {
    if ($a === $fOrigin && $b === $fStudio) { return [$navRoute, $navAlt]; }
    return [['min' => 10, 'fare' => 220, 'lines' => [], 'moves' => []]]; // 定期外の区間（新宿〜神保町）の再検索
};
check('定期外の運賃: 定期なし=最安の経路の全額 / 定期が一部=残りの区間 / 定期が効かない=全額 / 徒歩だけ=0', [
    sched_nav_fare($fRoutes, $fOrigin, $fStudio, null),
    sched_nav_fare($fRoutes, $fOrigin, $fStudio, $navPass),
    sched_nav_fare($fRoutes, $fOrigin, $fStudio, ['ids' => [], 'moves' => []]),
    sched_nav_fare(static fn($a, $b) => [['min' => 8, 'fare' => null, 'lines' => [], 'moves' => []]], $fOrigin, $fStudio, null),
    sched_nav_fare(static fn($a, $b) => [], $fOrigin, $fStudio, null),
], [300, 220, 300, 0, null]);
$fBusy = [[600, 700, 'campus:和泉', 'class', '2限'], [900, 1000, 'campus:和泉', 'class', '4限'], [300, 400, null, 'manual', '']];
check('定期外の運賃: 前後2時間以内に授業があれば学校（行きと帰りを別々に判定）', [
    sched_fare_legs($fBusy, 780, 120, 120),  // 授業(〜700)の80分後に開始 → 行きは学校 / 終了880 → 授業(900〜)が20分後 → 帰りも学校
    sched_fare_legs($fBusy, 1100, 60, 120),  // 授業(〜1000)の100分後 → 行きは学校 / 終了1160 → 後ろに授業なし → 帰りは自宅
    sched_fare_legs($fBusy, 1300, 60, 120),  // 授業から2時間より後 → どちらも自宅
    sched_fare_legs([[600, 700, null, 'manual', '']], 720, 60, 120),
    sched_fare_legs($fBusy, 1200, 60, 120), sched_fare_legs($fBusy, 1200, 60, 240), // 授業の終わり(1000)の200分後: 設定2時間なら自宅 / 4時間なら学校
], [['campus:和泉', 'campus:和泉'], ['campus:和泉', 'home'], ['home', 'home'], ['home', 'home'], ['home', 'home'], ['campus:和泉', 'home']]);
// サブのキャンパスの授業（場所キーが 'campus:中野'）が後ろにあれば、帰りはそのキャンパス。行きは直前の授業（和泉）
check('定期外の運賃: 授業の場所キーがそのまま出発地・帰着地になる（サブのキャンパスの授業）', [
    sched_fare_legs([[600, 700, 'campus:和泉', 'class', '2限'], [900, 1000, 'campus:中野', 'class', '4限']], 780, 120, 120),
], [['campus:和泉', 'campus:中野']]);
check('スタジオの目安: 往復の運賃の1人平均・片道の所要時間の最短〜最長（不明の人は除く）', [
    sched_studio_trip_stats([['fare' => 200, 'min' => 25], ['fare' => 300, 'min' => 40], null, ['fare' => null, 'min' => 30]]),
    sched_studio_trip_stats([null, null]),
    sched_studio_trip_stats([]),
], [
    ['fare' => 500, 'lo' => 25, 'hi' => 40, 'known' => 3, 'total' => 4], // (400 + 600) / 2
    ['fare' => null, 'lo' => null, 'hi' => null, 'known' => 0, 'total' => 2],
    ['fare' => null, 'lo' => null, 'hi' => null, 'known' => 0, 'total' => 0],
]);
check('スタジオの最寄り駅: アクセスから 駅名（JR・駅は除く）と徒歩の分を全部取り出す（徒歩はその駅の後ろ）/ 駅が無ければ []', array_map('sched_studio_access', [
    '神保町駅 A5出口 徒歩3分（JR御茶ノ水駅 徒歩10分）', 'JR新宿駅 南口 徒歩5分', 'JR新宿駅東南口 徒歩1分', '下北沢駅 徒歩3分（小田急線・京王井の頭線）', '明大前駅 徒歩３分', '', 'バス停前',
    '御茶ノ水駅（徒歩5分）・新御茶ノ水駅', '新宿駅 徒歩5分 / JR新宿駅 徒歩7分',
]), [
    [['station' => '神保町', 'walk' => 3], ['station' => '御茶ノ水', 'walk' => 10]],
    [['station' => '新宿', 'walk' => 5]], [['station' => '新宿', 'walk' => 1]],
    [['station' => '下北沢', 'walk' => 3]], [['station' => '明大前', 'walk' => 3]], [], [],
    [['station' => '御茶ノ水', 'walk' => 5], ['station' => '新御茶ノ水', 'walk' => null]],
    [['station' => '新宿', 'walk' => 5]], // 同じ駅は最初の1つ
]);
check('駅名の書き方をそろえる（JR・駅・空白・全角英数・半角カナ）', array_map('sched_station_norm', [
    'ＪＲ 高円寺駅', 'jr新宿', '下北沢', ' 明大前駅 ', 'ｼﾓｷﾀ', 'メトロ御茶ノ水',
]), ['高円寺', '新宿', '下北沢', '明大前', 'シモキタ', 'メトロ御茶ノ水']);
// 実データ: 定期 = 東中神〜御茶ノ水（青梅線 → 中央線特快）。途中駅の新宿までは定期の中、高尾（逆方向）は外
$navLoad = static fn(string $n) => sched_nav_parse(json_decode((string)file_get_contents(__DIR__ . '/fixtures/navitime_' . $n . '.json'), true));
$navPassSpec = sched_nav_pass_spec($navLoad('pass'));
$navInside = $navLoad('inside');
$navBeyond = $navLoad('beyond');
check('NAVITIME: 定期の途中駅（東中神〜御茶ノ水の定期で、新宿まで）は定期の中 / 高尾は外', [
    sched_nav_covered($navInside['moves'], $navPassSpec),
    sched_nav_stretches($navInside['moves'], $navPassSpec),
    count($navInside['moves']),
    array_map(static fn($x) => $x['whole'], sched_nav_stretches($navBeyond['moves'], $navPassSpec)),
    sched_nav_covered($navBeyond['moves'], $navPassSpec),
    count(sched_nav_stretches($navInside['moves'], ['ids' => [], 'moves' => []])),
], [[0, 1], [], 2, [false], [0], 1]);
check('NAVITIME: 出発は次の平日の昼', sched_nav_time(new DateTimeImmutable('2027-03-26 20:00', new DateTimeZone('Asia/Tokyo'))), '2027-03-29T12:00:00');
check('部屋: 広さの目安 / 不明', [sched_room_fit(15.0, 5, 3.0), sched_room_fit(12.0, 5, 3.0), sched_room_fit(null, 5, 3.0)], ['ok', 'small', 'unknown']);
check('レンタルのジャンル: 名前から推測（付属品 → ドラム → アンプ → キーボード → エフェクター → 楽器 → その他）', array_map('studio_rental_genre_guess', [
    'エレキギター（Stratocaster）', 'アコースティックエレキギター', 'Jazz Bass', 'ベースアンプ', 'JC-120', 'ツインペダル', 'コンガ', 'Zildjian China Cymbal 18',
    'シンセ（JUNO-DS61）', 'Keyboard', 'エフェクター（BD-2）', 'ワウ（Cry Baby）', 'ギターシールド', 'DI（SansAmp Bass Driver DI）', 'SM58', 'メトロノーム',
]), [1, 1, 1, 2, 2, 3, 3, 3, 4, 4, 5, 5, 9, 9, 9, 9]);
check('レンタルのジャンル: 保存した値が優先 / 10個以下はタブなし / 超えたらジャンルの順', [
    studio_rental_genre(['name' => 'SM58', 'genre' => 1]), studio_rental_genre(['name' => 'SM58', 'genre' => null]), studio_rental_genre(['name' => 'SM58', 'genre' => 7]),
    studio_rental_tabs(array_fill(0, 10, ['name' => 'SM58', 'genre' => null])),
    array_keys(studio_rental_tabs([...array_fill(0, 9, ['name' => 'SM58', 'genre' => null]), ['name' => 'シンセ', 'genre' => null], ['name' => 'ギター', 'genre' => null]])),
], [1, 9, 9, null, [1, 4, 9]]);
require_once __DIR__ . '/../lib/sched_ical.php';
check('iCal URL: webcal → https / Google OK / 他のホストは不可 / ポート付きは不可', [
    sched_ical_normalize('webcal://p12-caldav.icloud.com/published/2/abc'),
    sched_ical_normalize('https://calendar.google.com/calendar/ical/x%40gmail.com/private-1/basic.ics') !== null,
    sched_ical_normalize('https://evil.example.com/a.ics'),
    sched_ical_normalize('https://calendar.google.com:8443/a.ics'),
    sched_ical_normalize('http://calendar.google.com/a.ics'),
], ['https://p12-caldav.icloud.com/published/2/abc', true, null, null, null]);
check('iCal: 重なりをまとめる', sched_merge_spans([[60, 90], [0, 30], [20, 60]]), [[0, 90]]);
// タイトル（3つ目）: 重なる予定は「 / 」でつなぐ（同じタイトルは1つ）。タイトルが無ければ2要素のまま
check('iCal: 重なる2件のタイトルは「A / B」・同じタイトルは1つ・離れた予定は別々', sched_merge_spans([[20, 60, 'B'], [0, 30, 'A'], [40, 50, 'A'], [100, 120, 'C']]), [[0, 60, 'A / B'], [100, 120, 'C']]);
check('iCal: くっつくだけの予定は、タイトルが違えば別々・同じならまとめる', sched_merge_spans([[0, 1440, '合宿'], [1440, 2880, '旅行'], [2880, 4320, '旅行'], [5000, 5100, '']]), [[0, 1440, '合宿'], [1440, 4320, '旅行'], [5000, 5100]]);
$d0 = sched_day_abs('2026-11-21');
check('iCal: 終日の予定と時間指定の予定は、重なっても別々のまま（時間指定が終日に飲み込まれない）', sched_merge_spans([[$d0, $d0 + 1440, '旅行'], [$d0 + 600, $d0 + 720, '授業'], [$d0 + 650, $d0 + 800, 'バイト']]), [[$d0, $d0 + 1440, '旅行'], [$d0 + 600, $d0 + 800, '授業 / バイト']]);
defined('APP_URL') || define('APP_URL', 'https://abbeyroad.online/'); // 本番は config.php が決める
$evc = ['poll_id' => 7, 'title' => '定例', 'studio_id' => 3, 'studio' => 'スタジオノア 立川店', 'studio_short' => 'ノア', 'room' => 'Aスタ', 'address' => '東京都立川市', 'names' => ['甲', '乙']];
check('書式: 初期の書式（タイトルはバンド名 略称 部屋。略称を空にしたら略称なし）', [sched_event_text(SCHED_EVENT_DEFAULTS + ['short' => [3 => 'ぼく用']], $evc)['title'], sched_event_text(SCHED_EVENT_DEFAULTS + ['short' => [3 => '']], $evc)['title']], ['定例 ぼく用 Aスタ', '定例 Aスタ']);
check('書式: 初期の書式の場所・メモ', sched_event_text(SCHED_EVENT_DEFAULTS + ['short' => []], $evc), ['title' => '定例 ノア Aスタ', 'location' => 'スタジオノア 立川店 Aスタ 東京都立川市', 'details' => "メンバー: 甲・乙\n" . APP_URL . 'sched_poll?id=7']);
check('書式: {スタジオ略称} は 自分で決めたもの（空なら空）→ スタジオ情報の略称 → スタジオ名 の順', [
    sched_event_text(['title' => '{スタジオ略称}', 'location' => '', 'details' => '', 'short' => [3 => 'ぼく用']], $evc)['title'],
    sched_event_text(['title' => '{スタジオ略称}', 'location' => '', 'details' => '', 'short' => [3 => '']], $evc)['title'],
    sched_event_text(['title' => '{スタジオ略称}', 'location' => '', 'details' => '', 'short' => []], $evc)['title'],
    sched_event_text(['title' => '{スタジオ略称}', 'location' => '', 'details' => '', 'short' => [9 => '別のスタジオ']], ['studio_short' => null] + $evc)['title'],
], ['ぼく用', '', 'ノア', 'スタジオノア 立川店']);
check('書式: 旧名 {タイトル}{スタジオ}{短縮} も同じ意味で使える', sched_event_text(['title' => '{タイトル} {短縮}', 'location' => '{スタジオ}', 'details' => '', 'short' => [3 => 'ノア']], $evc), ['title' => '定例 ノア', 'location' => 'スタジオノア 立川店', 'details' => '']);
check('書式: タイトルに {URL} と書かれていても、さらには置き換えない・スタジオ未定の場所は空', [
    sched_event_text(['title' => '{バンド名}', 'location' => '{スタジオ名}', 'details' => '', 'short' => []], ['title' => '{URL}', 'studio' => null] + $evc),
], [['title' => '{URL}', 'location' => '', 'details' => '']]);
check('書式: 入力を整える（初期と同じは NULL・タイトルの空は NULL・場所とメモの空は空文字、改行・長さ・旧名は新名に）', [
    sched_event_clean('title', '{バンド名} {スタジオ略称} {部屋}'), sched_event_clean('title', '{タイトル} {短縮} {部屋}'), sched_event_clean('title', "  {短縮}
練習 "), sched_event_clean('location', '  '), sched_event_clean('details', ''), sched_event_clean('title', ' '), mb_strlen((string)sched_event_clean('title', str_repeat('あ', 300))),
], [null, null, '{スタジオ略称} 練習', '', '', null, 100]);
check('iCal: タイトルが空なら2要素のまま・空と有りが混ざれば有りだけ残る', sched_merge_spans([[0, 30, ''], [30, 60, ''], [100, 120, ''], [110, 130, 'D']]), [[0, 60], [100, 130, 'D']]);
// .ics の読み取り（vendor/ に sabre/vobject があるときだけ。GitHub Actions には vendor が無いので飛ばす）
if (is_file(__DIR__ . '/../vendor/autoload.php')) {
    require_once __DIR__ . '/../vendor/autoload.php';
    $ics = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"
        // 毎週土曜 10:00-12:00（JST）の繰り返し。2回目（11/28）は例外で削除（EXDATE）
        . "BEGIN:VEVENT\r\nUID:a\r\nDTSTART;TZID=Asia/Tokyo:20261121T100000\r\nDTEND;TZID=Asia/Tokyo:20261121T120000\r\nRRULE:FREQ=WEEKLY;COUNT=3\r\nEXDATE;TZID=Asia/Tokyo:20261128T100000\r\nSUMMARY:バイト\r\nEND:VEVENT\r\n"
        // 終日の予定（「空き時間」でも、その日をまるごと取り込む）
        . "BEGIN:VEVENT\r\nUID:b\r\nDTSTART;VALUE=DATE:20261122\r\nDTEND;VALUE=DATE:20261123\r\nTRANSP:TRANSPARENT\r\nSUMMARY:合宿\r\nEND:VEVENT\r\n"
        // 2日間の終日の予定（DTEND は終わりの次の日）
        . "BEGIN:VEVENT\r\nUID:d\r\nDTSTART;VALUE=DATE:20261201\r\nDTEND;VALUE=DATE:20261203\r\nSUMMARY:旅行\r\nEND:VEVENT\r\n"
        // 「空き」として登録した予定（取り込まない）
        . "BEGIN:VEVENT\r\nUID:c\r\nDTSTART:20261122T030000Z\r\nDTEND:20261122T040000Z\r\nTRANSP:TRANSPARENT\r\nEND:VEVENT\r\n"
        . "END:VCALENDAR\r\n";
    $from = sched_day_abs('2026-11-20');
    $got = array_map(static fn($s) => [sched_abs_to_dt($s[0]), sched_abs_to_dt($s[1])], sched_ical_parse($ics, $from, $from + 20 * 1440));
    check('iCal: 繰り返し・例外日・終日・空き', $got, [
        ['2026-11-21 10:00:00', '2026-11-21 12:00:00'], ['2026-11-22 00:00:00', '2026-11-23 00:00:00'],
        ['2026-12-01 00:00:00', '2026-12-03 00:00:00'], ['2026-12-05 10:00:00', '2026-12-05 12:00:00'],
    ]);
    check('iCal: タイトル（SUMMARY）を読む', array_column(sched_ical_parse($ics, $from, $from + 20 * 1440), 2), ['バイト', '合宿', '旅行', 'バイト']);
}
// Google 連携（ネットにつながない部分だけ）: 予定 → 埋まりの変換・許可画面の URL・権限・カレンダーの選び方
require_once __DIR__ . '/../lib/sched_google.php';
$gf = sched_day_abs('2026-11-20');
$gev = static fn(array $e) => sched_google_events_to_spans([$e], $gf, $gf + 30 * 1440);
$gspan = static fn(array $r) => array_map(static fn($x) => [sched_abs_to_dt($x[0]), sched_abs_to_dt($x[1]), $x[2] ?? null], $r);
check('google: 終日は、空き時間（transparent）でも、その日をまるごと埋まりにする（タイトルつき）',
    $gspan($gev(['summary' => '合宿', 'transparency' => 'transparent', 'start' => ['date' => '2026-11-22'], 'end' => ['date' => '2026-11-23']])),
    [['2026-11-22 00:00:00', '2026-11-23 00:00:00', '合宿']]);
check('google: 2日の終日（end.date は終わりの次の日）',
    $gspan($gev(['summary' => '旅行', 'start' => ['date' => '2026-12-01'], 'end' => ['date' => '2026-12-03']])),
    [['2026-12-01 00:00:00', '2026-12-03 00:00:00', '旅行']]);
check('google: 時間指定は UTC との差つきの時刻を読む（JST と UTC のどちらの書き方でも同じ）', [
    $gspan($gev(['summary' => 'バイト', 'start' => ['dateTime' => '2026-11-21T10:00:00+09:00'], 'end' => ['dateTime' => '2026-11-21T12:00:00+09:00']])),
    $gspan($gev(['summary' => 'バイト', 'start' => ['dateTime' => '2026-11-21T01:00:00Z'], 'end' => ['dateTime' => '2026-11-21T03:00:00Z']])),
], [[['2026-11-21 10:00:00', '2026-11-21 12:00:00', 'バイト']], [['2026-11-21 10:00:00', '2026-11-21 12:00:00', 'バイト']]]);
$gtimed = ['start' => ['dateTime' => '2026-11-21T10:00:00+09:00'], 'end' => ['dateTime' => '2026-11-21T12:00:00+09:00']];
check('google: 時間指定の空き時間（transparent）・キャンセル・このサイトが書いた練習（abbeySched）・辞退・勤務地は取り込まない', [
    $gev(['transparency' => 'transparent'] + $gtimed),
    $gev(['status' => 'cancelled'] + $gtimed),
    $gev(['summary' => 'スタ連 A', 'extendedProperties' => ['private' => ['abbeySched' => '12']]] + $gtimed),
    $gev(['attendees' => [['self' => true, 'responseStatus' => 'declined']]] + $gtimed),
    $gev(['eventType' => 'workingLocation', 'start' => ['date' => '2026-11-21'], 'end' => ['date' => '2026-11-22']]),
], [[], [], [], [], []]);
check('google: 重なる予定は1つにまとめてタイトルをつなぐ・範囲の外は切り詰める・終了が無い時間指定は無視', $gspan(sched_google_events_to_spans([
    ['summary' => 'A', 'start' => ['dateTime' => '2026-11-21T10:00:00+09:00'], 'end' => ['dateTime' => '2026-11-21T11:00:00+09:00']],
    ['summary' => 'B', 'start' => ['dateTime' => '2026-11-21T10:30:00+09:00'], 'end' => ['dateTime' => '2026-11-21T12:00:00+09:00']],
    ['summary' => '前から続く', 'start' => ['date' => '2026-11-18'], 'end' => ['date' => '2026-11-21']],
    ['summary' => '終了なし', 'start' => ['dateTime' => '2026-11-25T10:00:00+09:00']],
], $gf, $gf + 30 * 1440)), [['2026-11-20 00:00:00', '2026-11-21 00:00:00', '前から続く'], ['2026-11-21 10:00:00', '2026-11-21 12:00:00', 'A / B']]);
$gu = sched_google_auth_url('STATE1', 'verifier-abc', ['client_id' => 'cid.apps.googleusercontent.com']);
parse_str((string)parse_url($gu, PHP_URL_QUERY), $gq);
check('google: 許可画面の URL に PKCE（S256）・offline・2つのスコープ・state が入る', [
    str_starts_with($gu, 'https://accounts.google.com/o/oauth2/v2/auth?'), $gq['code_challenge'] === sched_google_challenge('verifier-abc'), $gq['code_challenge_method'],
    $gq['access_type'], $gq['prompt'], $gq['state'], $gq['response_type'], $gq['client_id'], $gq['redirect_uri'], $gq['scope'],
], [true, true, 'S256', 'offline', 'consent', 'STATE1', 'code', 'cid.apps.googleusercontent.com', 'https://abbeyroad.online/sched_google',
    'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly']);
check('google: PKCE の challenge は verifier の SHA-256 の base64url（RFC 7636 の例）', sched_google_challenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
check('google: verifier は 43 文字以上の base64url', [strlen(sched_google_new_verifier()) >= 43, preg_match('/^[A-Za-z0-9_-]+$/', sched_google_new_verifier())], [true, 1]);
check('google: 許可された権限に2つとも入っているか', [
    sched_google_scopes_ok('https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events'),
    sched_google_scopes_ok('https://www.googleapis.com/auth/calendar.events'), sched_google_scopes_ok(''),
], [true, false, false]);
check('google: 取り込むカレンダー = 表示中で、削除されておらず、祝日・誕生日でないもの', sched_google_pick_calendars([
    ['id' => 'me@example.com', 'primary' => true, 'selected' => true, 'deleted' => false],
    ['id' => 'band@group.calendar.google.com', 'primary' => false, 'selected' => true, 'deleted' => false],
    ['id' => 'hidden@group.calendar.google.com', 'primary' => false, 'selected' => false, 'deleted' => false],
    ['id' => 'gone@group.calendar.google.com', 'primary' => false, 'selected' => true, 'deleted' => true],
    ['id' => 'ja.japanese#holiday@group.v.calendar.google.com', 'primary' => false, 'selected' => true, 'deleted' => false],
    ['id' => 'addressbook#contacts@group.v.calendar.google.com', 'primary' => false, 'selected' => true, 'deleted' => false],
]), ['me@example.com', 'band@group.calendar.google.com']);
check('google: 選べるカレンダー = 削除されておらず、祝日・誕生日でないもの（表示中でなくても選べる）', array_column(sched_google_selectable([
    ['id' => 'me@example.com', 'name' => 'me', 'primary' => true, 'selected' => true, 'deleted' => false],
    ['id' => 'hidden@group.calendar.google.com', 'name' => 'h', 'primary' => false, 'selected' => false, 'deleted' => false],
    ['id' => 'gone@group.calendar.google.com', 'name' => 'g', 'primary' => false, 'selected' => true, 'deleted' => true],
    ['id' => 'ja.japanese#holiday@group.v.calendar.google.com', 'name' => 'j', 'primary' => false, 'selected' => true, 'deleted' => false],
]), 'id'), ['me@example.com', 'hidden@group.calendar.google.com']);
check('google: 設定が無ければ使えない（ボタンも出さない・同期もしない）', sched_google_available(), false);
// 購読するカレンダー: 予定2件 → VEVENT が2つ・UID が別々・カレンダー名と読み直しの合図が入る
$cal = sched_ics_calendar([
    ['id' => 1, 'title' => 'スタ連 A', 'start' => $base + 600, 'end' => $base + 720, 'location' => '', 'details' => '', 'stamp' => 1700000000],
    ['id' => 2, 'title' => 'スタ連 B', 'start' => $base + 900, 'end' => $base + 960, 'location' => '', 'details' => ''],
], 'スタ連');
check('ics_calendar: VEVENT が2つ・UID が別々', [substr_count($cal, "BEGIN:VEVENT\r\n"), preg_match_all('/^UID:sched-f[12]@/m', $cal)], [2, 2]);
check('ics_calendar: 名前と読み直しの合図・stamp を使う', [str_contains($cal, "X-WR-CALNAME:スタ連\r\n"), str_contains($cal, "REFRESH-INTERVAL;VALUE=DURATION:PT1H\r\n"), str_contains($cal, "DTSTAMP:20231114T221320Z\r\n")], [true, true, true]);
check('ics: 1件版には名前の行が入らない', str_contains(sched_ics(1, 'A', $base + 600, $base + 720, '', ''), 'X-WR-CALNAME'), false);
// 購読 URL の鍵（テストでは config.php を読まないので、鍵を直接渡す）
$fk = str_repeat('k', 32);
$tk = sched_feed_token(5, 0, $fk);
check('feed: 同じ入力は同じ鍵・長さ 32', [$tk === sched_feed_token(5, 0, $fk), strlen((string)$tk)], [true, 32]);
check('feed: 版が違えば別の鍵・部員が違えば別の鍵・秘密が違えば別の鍵', [$tk !== sched_feed_token(5, 1, $fk), $tk !== sched_feed_token(6, 0, $fk), $tk !== sched_feed_token(5, 0, str_repeat('x', 32))], [true, true, true]);
check('feed: 秘密の鍵が無ければ null', sched_feed_token(5, 0), null);
check('ics: 改行は CRLF・カンマはエスケープ',str_contains(sched_ics(1, 'A,B', $base + 600, $base + 720, '新宿', ''), "SUMMARY:A\\,B\r\n"), true);

// 画像から読み込んだ予定（AI の返事の整形・「追加」の検証）
require_once __DIR__ . '/../lib/sched_photo.php';
$pc = sched_photo_clean(['events' => [
    ['date' => '2026-11-21', 'all_day' => false, 'start' => '09:10', 'end' => '10:40', 'title' => '  バイト  '],   // 開始は切り下げ・終了は切り上げ
    ['date' => '2026-11-21', 'all_day' => false, 'start' => '09:10', 'end' => '10:40', 'title' => 'バイト'],       // 同じ予定（重なった画像）→ 1件
    ['date' => '2026-11-20', 'all_day' => true, 'start' => '13:00', 'end' => null, 'title' => '合宿'],            // 終日は 0:00〜24:00
    ['date' => '2026-11-22', 'all_day' => false, 'start' => '18:00', 'end' => null, 'title' => '飲み会'],         // 終了なし = null のまま
    ['date' => '2026-02-30', 'all_day' => true, 'start' => null, 'end' => null, 'title' => '存在しない日'],       // 捨てる
    ['date' => '2026-11-23', 'all_day' => false, 'start' => '25:00', 'end' => '26:00', 'title' => '読めない時刻'], // 時刻は null（行は残る）
], 'notes' => ['確認してください', '', 5]]);
check('photo: 整形（日付順・丸め・重複・終日・終了なし・不正な日付）', array_map(static fn($e) => [$e['date'], $e['all_day'], $e['start'], $e['end'], $e['title']], $pc['events']), [
    ['2026-11-20', true, 0, 1440, '合宿'],
    ['2026-11-21', false, 540, 660, 'バイト'],
    ['2026-11-22', false, 1080, null, '飲み会'],
    ['2026-11-23', false, null, null, '読めない時刻'],
]);
check('photo: notes は文字列だけ', $pc['notes'], ['確認してください']);
check('photo: タイトルは100文字まで', mb_strlen(sched_photo_clean(['events' => [['date' => '2026-11-20', 'all_day' => true, 'start' => null, 'end' => null, 'title' => str_repeat('あ', 150)]], 'notes' => []])['events'][0]['title']), 100);
check('photo: 24:00 の終了はそのまま', sched_photo_clean(['events' => [['date' => '2026-11-20', 'all_day' => false, 'start' => '23:00', 'end' => '24:00', 'title' => 'x']], 'notes' => []])['events'][0]['end'], 1440);
$pa = ['date' => '2026-11-20', 'start' => 540, 'end' => 600, 'title' => 'バイト'];
check('photo_add: 正しい予定は通る', sched_photo_normalize_add([$pa]), [$pa]);
check('photo_add: 30分刻みでない・開始 >= 終了・範囲外・実在しない日付・空・文字の時刻は null', [
    sched_photo_normalize_add([['start' => 545] + $pa]), sched_photo_normalize_add([['end' => 540] + $pa]), sched_photo_normalize_add([['end' => 1470] + $pa]),
    sched_photo_normalize_add([['date' => '2026-13-01'] + $pa]), sched_photo_normalize_add([]), sched_photo_normalize_add([['start' => '540'] + $pa]),
], [null, null, null, null, null, null]);
check('photo_add: 101件は null', sched_photo_normalize_add(array_fill(0, 101, $pa)), null);
// 終日の予定（予定ありに数えない）の判定: 0:00〜翌0:00（何日でも）だけ終日
check('終日: 1日・2日は終日、時刻つき・0:00〜23:30 は違う', [
    sched_busy_is_allday('2026-11-20 00:00:00', '2026-11-21 00:00:00'), sched_busy_is_allday('2026-11-20 00:00:00', '2026-11-22 00:00:00'),
    sched_busy_is_allday('2026-11-20 09:00:00', '2026-11-21 00:00:00'), sched_busy_is_allday('2026-11-20 00:00:00', '2026-11-20 23:30:00'),
], [true, true, false, false]);

echo "studio ai edit\n";
require_once __DIR__ . '/../lib/studio_ai.php';
// 今のデータ（DB から書き出した形）を作る。25:00〜29:00 の古い書き方・部屋ごとに分かれた同じ料金・名前に「／」を含むレンタルを入れておく
$sc = [
    'found' => true, 'info' => ['address' => '東京都千代田区1-1', 'access' => '神保町駅 徒歩3分'],
    'rooms' => [['name' => '1st', 'area_jo' => 12.0, 'size_note' => null], ['name' => '2st', 'area_jo' => null, 'size_note' => '2階']],
    'discounts' => [['name' => '学割', 'day_type' => 1]],
    'rates' => [
        ['rooms' => ['1st'], 'people' => null, 'day_type' => 1, 'start_min' => 600, 'end_min' => 1080, 'price' => 2000, 'discounts' => ['学割' => 1800]],
        ['rooms' => ['2st'], 'people' => null, 'day_type' => 1, 'start_min' => 600, 'end_min' => 1080, 'price' => 2000, 'discounts' => ['学割' => 1800]],
        ['rooms' => [], 'people' => 1, 'day_type' => 0, 'start_min' => 1500, 'end_min' => 1740, 'price' => 900, 'discounts' => []],
    ],
    'packs' => [['name' => '深夜', 'rooms' => ['1st', '2st'], 'people' => null, 'day_type' => 0, 'start_min' => 1380, 'end_min' => 2040, 'price' => 4000, 'discounts' => [], 'minutes' => null]],
    'rentals' => [['name' => 'エレキギター／ベース', 'price' => 140, 'per_hour' => 1]],
    'equipment' => [['rooms' => ['1st'], 'category' => 'ドラム', 'maker' => 'Pearl', 'model_name' => 'Export', 'note' => null, 'cabinet' => null, 'quantity' => 1],
        ['rooms' => ['1st'], 'category' => 'ギターアンプ', 'maker' => 'Marshall', 'model_name' => 'DSL100H', 'note' => null, 'cabinet' => '1980A', 'quantity' => 1]],
    'sources' => [], 'caution' => null,
];
$sh = studio_ai_to_schema($sc);
check('AI編集: 同じ料金の部屋は1行にまとめて AI に見せる', [count($sh['rates']), $sh['rates'][0]['rooms']], [2, ['1st', '2st']]);
check('AI編集: 時刻は HH:MM・古い25:00は1:00・日またぎは終了が前・バンドは target 0', [$sh['rates'][1]['start'], $sh['rates'][1]['end'], $sh['rates'][1]['target'], $sh['packs'][0]['start'], $sh['packs'][0]['end'], $sh['rates'][0]['target']], ['01:00', '05:00', 1, '23:00', '10:00', 0]);
check('AI編集: 空の欄は空文字・0（null は使わない）', [$sh['info']['phone'], $sh['rooms'][1]['area_jo'], $sh['rooms'][0]['size_note'], $sh['packs'][0]['minutes']], ['', 0.0, '', 0]);
check('機材: AI 用の形はメーカー・型番・メモに分かれ、戻すと同じ行になる', [$sh['equipment'][0]['maker'], $sh['equipment'][0]['model'], $sh['equipment'][0]['note'], studio_ai_normalize($sh, true)['equipment'] === $sc['equipment']], ['Pearl', 'Export', '', true]);
check('機材: 表示名はメーカーと型番を空白でつなぐ（片方が空ならもう片方だけ）', [equip_label(['maker' => 'Marshall', 'model_name' => 'JCM900']), equip_label(['maker' => null, 'model_name' => 'シンバルスタンド']), equip_label(['maker' => 'Ampeg', 'model_name' => '']), equip_label(['maker' => 'Marshall', 'model_name' => 'DSL100H', 'cabinet' => '1980A'])], ['Marshall JCM900', 'シンバルスタンド', 'Ampeg', 'Marshall DSL100H + 1980A']);
$cur = studio_ai_normalize($sh, true);
check('AI編集: 今のデータは normalize を通すと部屋ごとの行に戻る', count($cur['rates']), 3);
check('AI編集: 「／」入りのレンタル名は分けない（keepNames）', [count($cur['rentals']), count(studio_ai_normalize($sh)['rentals'])], [1, 2]);
$ai = $sh + ['found' => true, 'sources' => [], 'caution' => '', 'changed' => ['info', 'rooms', 'discounts', 'rates', 'packs', 'rentals', 'equipment']];
$diff = fn(array $a, array $claimed) => array_keys(studio_ai_edit_diff($cur, studio_ai_normalize($a, true), $claimed, ['学割' => true], $a));
check('AI編集: 何も変えていなければ、変更なし', $diff($ai, $ai['changed']), []);
$a2 = $ai;
$a2['rates'][0]['price'] = 2100;
check('AI編集: 料金を変えたら rates だけ変わる', $diff($a2, ['rates']), ['rates']);
check('AI編集: AI が「変えた」と言っていない項目は比べない（空で返ってきても削除扱いにしない）', $diff(['rentals' => []] + $ai, ['rates']), []);
$a3 = $ai;
$a3['rates'] = array_reverse($a3['rates']);
check('AI編集: 行の並びが変わっただけなら変更なし', $diff($a3, ['rates']), []);
$a4 = $ai;
$a4['rates'][0]['rooms'] = ['2st', '1st'];
check('AI編集: 部屋名の並びが違うだけなら変更なし', $diff($a4, ['rates']), []);
$a5 = ['info' => ['address' => '東京都千代田区1-1', 'access' => '', 'website_url' => 'https://example.com/'] + $ai['info']] + $ai;
$d5 = studio_ai_edit_diff($cur, studio_ai_normalize($a5, true), ['info'], [], $a5);
check('AI編集: info は今と違う欄だけ残す', $d5['info'] ?? null, ['website_url' => 'https://example.com/']);
$a6 = $ai;
$a6['rooms'] = [['name' => '1st', 'area_jo' => 0.0, 'size_note' => ''], ['name' => '3st', 'area_jo' => 8.0, 'size_note' => '']];
check('AI編集: rooms は新しい部屋だけ（空・0 は変えない扱い）', array_column(studio_ai_edit_diff($cur, studio_ai_normalize($a6, true), ['rooms'], [], $a6)['rooms'] ?? [], 'name'), ['3st']);
$a7 = $ai;
$a7['discounts'] = [];
check('AI編集: discounts に書かれていない区分は、料金に出てきても比べない', array_keys(studio_ai_edit_diff($cur, studio_ai_normalize($a7, true), ['discounts'], [], $a7)), []);
check('AI編集: 行を返したのに全部捨てられたら採用しない（全削除を防ぐ）', array_keys(studio_ai_edit_diff($cur, studio_ai_normalize(['rentals' => [['name' => 'x', 'price' => -1, 'per_hour' => true]]], true), ['rentals'], [], ['rentals' => [['x']]])), []);
check('AI編集: 空にする編集（パックを全部消す）は通る', array_keys(studio_ai_edit_diff($cur, studio_ai_normalize(['packs' => []] + $ai, true), ['packs'], [], ['packs' => []] + $ai)), ['packs']);
check('AI編集: スキーマに changed を足せる', (static function () {
    $s = studio_ai_schema();
    $s['properties']['changed'] = ['type' => 'array', 'items' => ['type' => 'string', 'enum' => array_keys(STUDIO_AI_SECTIONS)]];
    return array_keys($s['properties']);
})() === array_merge(['found'], array_keys(STUDIO_AI_SECTIONS), ['sources', 'caution', 'changed']), true);

// ---------------------------------------------------------------------
//  WAV を途中から流すヘッダー（lib/wav.php）
// ---------------------------------------------------------------------
echo "wav\n";
require_once __DIR__ . '/../lib/wav.php';
$wavFmt = pack('vvVVvv', 1, 2, 44100, 176400, 4, 16);
$wavHead = 'RIFF' . pack('V', 0) . 'WAVE' . 'fmt ' . pack('V', 16) . $wavFmt . 'LIST' . pack('V', 5) . "abcde\0" . 'data' . pack('V', 1000);
$wavInfo = wav_info($wavHead . str_repeat("\0", 1000));
check('WAV: 形式とデータの位置（奇数サイズの LIST を飛ばす）', $wavInfo, ['channels' => 2, 'rate' => 44100, 'byteRate' => 176400, 'align' => 4, 'bits' => 16, 'dataStart' => 12 + 24 + 14 + 8, 'dataSize' => 1000]);
check('WAV: RIFF でなければ null', wav_info(str_repeat('x', 100)), null);
check('WAV: PCM 以外（IEEE float など）は null', wav_info('RIFF' . pack('V', 0) . 'WAVE' . 'fmt ' . pack('V', 16) . pack('vvVVvv', 3, 2, 44100, 352800, 8, 32) . 'data' . pack('V', 8)), null);
check('WAV: data より前で途切れたら null', wav_info(substr($wavHead, 0, 50)), null);
$extFmt = pack('vvVVvv', 0xFFFE, 2, 48000, 192000, 4, 16) . pack('vvV', 22, 16, 3) . pack('v', 1) . str_repeat("\0", 14);
check('WAV: 拡張形式でも PCM なら読める', wav_info('RIFF' . pack('V', 0) . 'WAVE' . 'fmt ' . pack('V', 40) . $extFmt . 'data' . pack('V', 8))['rate'] ?? null, 48000);
$hdr = wav_header($wavInfo, 400);
check('WAV: ヘッダーは44バイト', strlen($hdr), 44);
check('WAV: 作ったヘッダーを読み直せる', wav_info($hdr . str_repeat("\0", 400)), array_merge($wavInfo, ['dataStart' => 44, 'dataSize' => 400]));
check('WAV: RIFF の大きさ', unpack('V', $hdr, 4)[1], 436);
$wavSize = $wavInfo['dataStart'] + 1000 + 20; // データのあとに 20 バイトの余分（LIST など）
$r = wav_resume($wavInfo, $wavSize, $wavInfo['dataStart'] + 402);
check('WAV: 途中から: サンプルの境界へ切り下げ', [$r[1] - $wavInfo['dataStart'], $r[2]], [400, 600]);
check('WAV: 途中から: ヘッダーの長さ = 残りのデータ', unpack('V', $r[0], 40)[1], 600);
check('WAV: データより前は先頭のデータから', wav_resume($wavInfo, $wavSize, 10)[1], $wavInfo['dataStart']);
check('WAV: データのあとの余分は流さない', wav_resume($wavInfo, $wavSize, $wavInfo['dataStart'] + 1000), null);
check('WAV: 申告がファイルより大きければ、ファイルの終わりまで', wav_resume($wavInfo, $wavInfo['dataStart'] + 500, $wavInfo['dataStart'] + 100)[2], 400);

// ---------------------------------------------------------------------
//  ドライブが答えなかったときの理由（lib/drive_cache.php）
// ---------------------------------------------------------------------
echo "drive_cache
";
check('理由: Google の JSON の reason', drive_upstream_reason('{"error":{"code":403,"errors":[{"reason":"userRateLimitExceeded","domain":"usageLimits"}],"status":"PERMISSION_DENIED"}}'), 'userRateLimitExceeded');
check('理由: errors が無ければ status', drive_upstream_reason('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}'), 'RESOURCE_EXHAUSTED');
check('理由: JSON でなければ本文の先頭を、使える文字だけで 80 文字まで', drive_upstream_reason("<html>
Bad <b>Gateway</b> \"key=AIza\"" . str_repeat('x', 200)), substr('htmlBad bGatewayb keyAIza' . str_repeat('x', 200), 0, 80));
check('理由: 空の本文は空', drive_upstream_reason(''), '');
check('キャッシュ: 大きさが分からなければ、あれば流す', [drive_cache_ok(__FILE__, 0), drive_cache_ok(__FILE__, filesize(__FILE__)), drive_cache_ok(__FILE__, 1), drive_cache_ok(__FILE__ . '.none', 0)], [true, true, false, false]);
$tmp = tempnam(sys_get_temp_dir(), 'shr');
file_put_contents($tmp, str_repeat('a', 100));
$o = [audio_orig_size($tmp)];
file_put_contents(audio_mark($tmp), '1000'); // 160 に置き換えた印（元は 1000 バイト）
$o[] = audio_orig_size($tmp);
$o[] = drive_cache_ok($tmp, 1000);
file_put_contents("$tmp.160q", 'ok'); // 前に 160k で下げた MIX（元が無い）: もう一度下げない
audio_shrink($tmp, true);
$o[] = filesize($tmp);
@unlink("$tmp.160q"); @unlink(audio_mark($tmp)); @unlink($tmp);
check('160 に置き換えた音源: 元の大きさは印から。キャッシュは元の大きさで合っていれば流す。160k で下げた MIX は作り直さない', $o, [100, 1000, true, 100]);
// MIX の音量: global_gain だけ書き換える。MPEG-1 Layer III 128k 44.1kHz ステレオ CRC なし（417 バイト）を2つ + ID3v1
$frame = static function (int $gain): string {
    $bits = str_repeat('0', 9 + 3 + 8) . str_repeat(str_repeat('0', 21) . sprintf('%08b', $gain) . str_repeat('0', 30), 4); // サイド情報 32 バイト
    $side = implode('', array_map(static fn($c) => chr(bindec($c)), str_split(str_pad($bits, 256, '0'), 8)));
    return "\xFF\xFB\x90\x00" . $side . str_repeat("\x55", 417 - 4 - 32);
};
$gIn = tempnam(sys_get_temp_dir(), 'gin');
$gOut = tempnam(sys_get_temp_dir(), 'gout');
file_put_contents($gIn, $frame(200) . $frame(2) . 'TAG' . str_repeat('t', 125));
$o = [audio_mp3_gain($gIn, $gOut, -3), file_get_contents($gOut) === $frame(197) . $frame(0) . 'TAG' . str_repeat('t', 125)];
file_put_contents($gIn, $frame(200) . "\xFF\xFB\xA0\x00" . substr($frame(200), 4)); // 途中でビットレートが変わる（VBR）
$o[] = audio_mp3_gain($gIn, $gOut, -3);
$o2 = [];
foreach ([$frame(200), substr($frame(200), 0, 36) . 'Xing' . str_repeat("\x55", 377), str_repeat('x', 417)] as $f) { // 128k CBR / VBR / MP3 でない
    file_put_contents($gIn, $f);
    $o2[] = audio_mp3_kbps($gIn);
}
@unlink($gIn); @unlink($gOut);
check('MP3 のビットレート（CBR だけ。もう 160k 以下なら ffmpeg を動かさない）', $o2, [128, null, null]);
// 落としながら流す（AudioLiveStream）: 少しずつ届いても、送る中身は落とし終えてから下げたもの（audio_mp3_gain）の from〜to と同じ
$file = "ID3\x03\x00\x00\x00\x00\x00\x14" . str_repeat('i', 20) . $frame(200) . $frame(150) . $frame(3) . $frame(200) . 'TAG' . str_repeat('t', 125);
file_put_contents($gIn, $file);
audio_mp3_gain($gIn, $gOut, AUDIO_MIX_GAIN_STEPS);
$want = (string)file_get_contents($gOut);
$live = static function (string $file, array $get, string $range = ''): array {
    $_GET = $get;
    $_SERVER['HTTP_RANGE'] = $range;
    $s = new AudioLiveStream(strlen($file), true);
    $e = error_reporting(E_ALL & ~E_WARNING); // CLI はもう出力しているので header() が警告を出す
    ob_start();
    foreach (str_split($file, 7) as $c) {
        $s->feed($c);
    }
    $s->end();
    error_reporting($e);
    return [$s->ok(), ob_get_clean()];
};
$at = static fn(int $q): int => (int)round(30 + $q / strlen($file) * (strlen($file) - 30));
$o3 = [$live($file, []) === [true, $want], $live($file, ['from' => '500', 'to' => '1200']) === [true, substr($want, $at(500), $at(1200) - $at(500) + 1)], $live(str_repeat('x', 2000), []), $live($file, [], 'bytes=500-')];
$_GET = [];
unset($_SERVER['HTTP_RANGE']);
@unlink($gIn); @unlink($gOut);
check('落としながら流す: 届いた分から下げて送る。from= / to= は落とし終えたあとと同じ位置。MP3 でない・Range の続きは流さない', $o3, [true, true, [false, ''], [false, '']]);
check('MIX の音量: 各フレームの global_gain だけ下げる（0 で止める）。最後のタグはそのまま。VBR は扱わない', $o, [true, true, false]);
check('MP3 の先頭のタグの長さ（from= の位置から外す）', [audio_id3_len("ID3    "), audio_id3_len("ID3    
"), audio_id3_len("ÿû       ")], [10 + 255, 30, 0]);

// ---------------------------------------------------------------------
//  マイグレーションの番号（migrations/）
// ---------------------------------------------------------------------
echo "board poll\n";
require_once __DIR__ . '/../lib/board.php';
check('投票: 空欄は捨てる', board_poll_labels(['A', ' ', 'B', '']), ['A', 'B']);
check('投票: 1個だけなら投票なし', board_poll_labels(['A', '']), []);
check('投票: 11個目以降は捨てる', board_poll_labels(array_map('strval', range(1, 11))), array_map('strval', range(1, 10)));
check('投票: 25文字まで', mb_strlen(board_poll_labels([str_repeat('あ', 30), 'B'])[0]), 25);
check('投票: 配列でなくても落ちない', board_poll_labels('x'), []);

echo "board report\n";
check('通報の信号: 0件の他人の書き込みは旗（data-n=0）', str_contains(board_signal_html(5, [], false), 'data-n="0"'), true);
check('通報の信号: 3件でも赤までの2段', str_contains(board_signal_html(5, ['count' => 3, 'mine' => false], false), 'data-n="2"'), true);
check('通報の信号: 自分の書き込みの0件は出さない', board_signal_html(5, [], true), '');
check('通報の信号: 自分の書き込みは押せない', str_contains(board_signal_html(5, ['count' => 1], true), '<button'), false);
check('通報の信号: 通報済みは取り消せる', str_contains(board_signal_html(5, ['count' => 1, 'mine' => true], false), 'is-mine'), true);

echo "gemini setlist\n";
require_once __DIR__ . '/../lib/gemini_setlist.php';
if (!function_exists('h')) { function h(?string $s): string { return htmlspecialchars((string)$s, ENT_QUOTES); } }
if (!function_exists('youtube_icon')) { function youtube_icon(): string { return '<svg></svg>'; } }
$ytA = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';
$ytB = 'https://youtu.be/bbbbbbbbbbb';
check('動画のアイコン: 無ければ出さない', band_youtube_html([], [], 'k', 'c', 'L'), '');
check('動画のアイコン: 1本ならリンク', str_starts_with(band_youtube_html([$ytA], [], 'k', 'c', 'L'), '<a '), true);
$ytHtml = band_youtube_html([$ytA, $ytB], ['aaaaaaaaaaa' => 'A <1>'], 'k', 'c', 'L');
check('動画のアイコン: 2本なら一覧のポップアップ', [str_contains($ytHtml, 'data-tip-from="#yt-k"'), str_contains($ytHtml, 'A &lt;1&gt;'), str_contains($ytHtml, '2本目')], [true, true, true]);
check('分けた動画の指示: 1本目は続きの指示なし', [str_contains(gemini_setlist_part_prompt(1, 2), '冒頭'), str_contains(gemini_setlist_part_prompt(1, 2), '途中で切れて')], [false, true]);
check('分けた動画の指示: 最後は切れた曲の指示なし', [str_contains(gemini_setlist_part_prompt(2, 2), '冒頭'), str_contains(gemini_setlist_part_prompt(2, 2), '途中で切れて')], [true, false]);
check('曲: 演奏順・わからない曲は曲名を空で残す', gemini_setlist_songs(['songs' => [
    ['title' => ' 花束 ', 'artist' => 'サンボマスター', 'confident' => true, 'candidates' => [['title' => 'x', 'artist' => '']]],
    ['title' => '', 'artist' => '', 'confident' => false, 'candidates' => []],
    ['title' => '花束', 'artist' => 'サンボマスター'],
]]), [['title' => '花束', 'start' => null, 'candidates' => [], 'artist' => 'サンボマスター'], ['title' => '', 'start' => null, 'candidates' => [], 'artist' => ''], ['title' => '花束', 'start' => null, 'candidates' => [], 'artist' => 'サンボマスター']]);
check('曲: 自信が低い曲は候補を5つまで・曲名が空なら第1候補', gemini_setlist_songs(['songs' => [
    ['title' => '', 'confident' => false, 'candidates' => [['title' => 'A', 'artist' => 'a'], ['title' => ' '], ['title' => 'B'], ['title' => 'C', 'artist' => 'c'], ['title' => 'D'], ['title' => 'E'], ['title' => 'F']]],
]]), [['title' => 'A', 'start' => null, 'candidates' => [['title' => 'A', 'artist' => 'a'], ['title' => 'B', 'artist' => ''], ['title' => 'C', 'artist' => 'c'], ['title' => 'D', 'artist' => ''], ['title' => 'E', 'artist' => '']], 'artist' => '']]);
check('曲: 形が違っても落ちない', [gemini_setlist_songs(['songs' => 'x']), gemini_setlist_songs(['songs' => ['x', ['title' => ['y'], 'confident' => false, 'candidates' => 'z']]])], [[], [['title' => '', 'start' => null, 'candidates' => [], 'artist' => '']]]);
check('曲: 始まる時刻を秒にする（読めなければ null）', array_column(gemini_setlist_songs(['songs' => [['title' => 'A', 'start' => '3:05'], ['title' => 'B', 'start' => '1:02:03'], ['title' => 'C', 'start' => 'x'], ['title' => 'D', 'start' => 65]]]), 'start'), [185, 3723, null, null]);
$gs = static fn(string ...$t): array => array_map(static fn($x) => ['title' => $x, 'start' => null, 'candidates' => []], $t);
$guess = ['title' => 'G', 'start' => null, 'candidates' => [['title' => 'G', 'artist' => '']]];
check('2回目: 特定できない曲（空・候補つき）があれば流す', [gemini_setlist_has_unknown([]), gemini_setlist_has_unknown($gs('A', '')), gemini_setlist_has_unknown([...$gs('A'), $guess]), gemini_setlist_has_unknown($gs('A', 'B'))], [true, true, true, false]);
check('2回目: 候補つきの曲も置き換える', gemini_setlist_fill([$guess, ...$gs('B')], $gs('X', 'Y')), $gs('X', 'B'));
check('2回目: 1回目が候補だけならそのまま', gemini_setlist_fill([$guess], $gs('X')), $gs('X'));
check('2回目: 空の曲だけ埋める', gemini_setlist_fill($gs('A', '', 'C'), $gs('X', 'B', 'Y')), $gs('A', 'B', 'C'));
check('2回目: 1回目が全部空ならそのまま', gemini_setlist_fill($gs('', ''), $gs('', '', '遙か彼方')), $gs('', '', '遙か彼方'));
check('2回目: 曲数が違えば埋めない', gemini_setlist_fill($gs('A', ''), $gs('X', 'B', 'C')), $gs('A', ''));
$moreCands = array_map(static fn($t) => ['title' => $t], range('B', 'K'));
check('1曲だけ: 候補を10まで・空の曲名は捨てる・形が違っても落ちない', [gemini_setlist_one_candidates(['candidates' => [['title' => 'A', 'artist' => 'x'], ['title' => ''], ...$moreCands]]), gemini_setlist_one_candidates(['candidates' => 'x']), gemini_setlist_one_candidates([])], [[['title' => 'A', 'artist' => 'x'], ...array_map(static fn($t) => ['title' => $t, 'artist' => ''], range('B', 'J'))], [], []]);

echo "band survey\n";
require_once __DIR__ . '/../lib/band_survey.php';
$bsRows = [['A', '山田', 1], ['B', '山田', 2], ['C', '山田', 3], ['A', '佐藤', 2], ['B', '佐藤', 1], ['C', '鈴木', null], ['C', '田中', 1]];
$bsSum = array_column(band_survey_summarize($bsRows), null, 'band');
check('希望調査: A の優先度', $bsSum['A']['heat'], 0.5);
check('希望調査: B の優先度', $bsSum['B']['heat'], 0.75);
check('希望調査: C は n=1 の田中を除く', $bsSum['C']['heat'], 0.0);
check('希望調査: C は全員が下位', $bsSum['C']['low_all'], true);
check('希望調査: A は下位でない', $bsSum['A']['low_all'], false);
check('希望調査: C の回答数', [$bsSum['C']['answered'], $bsSum['C']['total']], [2, 3]);
check('希望調査: 優先度の高い順', array_column(band_survey_summarize($bsRows), 'band'), ['B', 'A', 'C']);
check('希望調査: 連番なら OK', [band_survey_check_ranks(['A' => 2, 'B' => 1]), band_survey_check_ranks([])], [null, null]);
check('希望調査: 重複順位はエラー', band_survey_check_ranks(['A' => 1, 'B' => 1]), '順位が 1〜2 の連番になっていません');
check('希望調査: セルの優先度', [band_survey_score(1, 3), band_survey_score(3, 3), band_survey_score(1, 1), band_survey_score(null, 3)], [1.0, 0.0, 1.0, null]);
$bsRoster = band_survey_tidy_roster(['columns' => ['Vo', 'Gt'], 'bands' => [
    ['band' => 'A', 'cells' => [['山田 太郎'], ['佐藤']]],
    ['band' => 'B', 'cells' => [['山田太郎'], ['佐藤', '山田太郎']]],
    ['band' => 'B', 'cells' => [['鈴木'], []]],
]]);
check('希望調査: 名簿の表記ゆれをそろえ、同じ名前のバンドは1人目を付けて分ける', array_column($bsRoster['bands'], 'band'), ['A', 'B(山田 太郎)', 'B(鈴木)']);
check('希望調査: バンドのメンバー（同じ人は1回）', band_survey_band_members($bsRoster['bands'][1]), ['山田 太郎', '佐藤']);
check('希望調査: 人ごとのバンド', band_survey_people($bsRoster), [['山田 太郎', ['A', 'B(山田 太郎)']], ['佐藤', ['A', 'B(山田 太郎)']], ['鈴木', ['B(鈴木)']]]);
check('希望調査: 名前を直すと同じ人にまとまる', band_survey_people(band_survey_rename($bsRoster, ['佐藤' => '山田 太郎']))[0], ['山田 太郎', ['A', 'B(山田 太郎)']]);
$bsAi = ['member' => '山田 太郎', 'line_name' => 'やまだ', 'ranks' => [['written' => 'えー', 'band' => 'A', 'rank' => 1], ['written' => 'びー', 'band' => 'B(鈴木)', 'rank' => 2]]];
$bsApply = band_survey_apply($bsRoster, $bsAi);
check('希望調査: 照合を名簿に当てはめる', [$bsApply['member'], $bsApply['ranks'], $bsApply['written']], ['山田 太郎', ['A' => 1], ['A' => 'えー']]);
check('希望調査: その人のバンドでないものは issues', $bsApply['issues'], ['「びー」が 山田 太郎 のバンドに見つかりません']);
check('希望調査: 選び直した人で当てはめ直す', band_survey_apply($bsRoster, $bsAi, '鈴木')['ranks'], ['B(鈴木)' => 2]);
check('希望調査: 分けたバンドは (…) なしでも決まる', band_survey_find_band(['andymori(白石)', 'King Gnu(岩﨑)'], 'king gnu', 'キングヌー'), 'King Gnu(岩﨑)');
check('希望調査: 同じ名前が2つなら決めない', band_survey_find_band(['A(1)', 'A(2)'], 'A'), null);
check('希望調査: 名前もバンドも決め手がなければ候補', band_survey_apply($bsRoster, ['member' => '謎'] + $bsAi), ['member' => '', 'ranks' => [], 'written' => [], 'issues' => ['回答した人を1人に決められません'], 'candidates' => ['山田 太郎', '佐藤', '鈴木']]);
check('希望調査: 選んだ人が名簿にない', band_survey_apply($bsRoster, $bsAi, '謎')['issues'], ['回答した人が名簿に見つかりません']);
$bsGuess = band_survey_tidy_roster(['columns' => ['Vo'], 'bands' => [
    ['band' => 'P', 'cells' => [['X', 'Y']]], ['band' => 'Q', 'cells' => [['X']]], ['band' => 'R', 'cells' => [['X']]], ['band' => 'S', 'cells' => [['Y']]],
]]);
$bsGuessAi = ['member' => '', 'line_name' => '', 'ranks' => [['written' => 'p', 'band' => '', 'rank' => 1], ['written' => 'Q', 'band' => 'Q', 'rank' => 2], ['written' => 'R', 'band' => 'R', 'rank' => 3]]];
check('希望調査: 名前がなくてもバンドで1人に決まる', band_survey_apply($bsGuess, $bsGuessAi)['ranks'], ['P' => 1, 'Q' => 2, 'R' => 3]);
check('希望調査: AI の人がバンドで負けていれば選び直す', band_survey_apply($bsGuess, ['member' => 'Y'] + $bsGuessAi)['member'], 'X');
$bsOff = band_survey_set_off(['roster' => $bsRoster, 'targets' => ['佐藤'], 'ranks' => ['佐藤' => ['A' => 1, 'B(山田 太郎)' => 2]]], 'A', true);
check('希望調査: 一時削除したバンドを抜いて順位を詰める', band_survey_live_ranks($bsOff), ['佐藤' => ['B(山田 太郎)' => 1]]);
check('希望調査: 一時削除したバンドは集計しない', band_survey_rows($bsOff), [['B(山田 太郎)', '佐藤', 1]]);
check('希望調査: 一時削除を外す・名簿にないバンドは付けない', [band_survey_set_off($bsOff, 'A', false)['off'], band_survey_set_off($bsOff, '謎', true)['off']], [[], ['A']]);
check('希望調査: 集計用の行は対象の人だけ', band_survey_rows(['roster' => $bsRoster, 'targets' => ['佐藤', '鈴木'], 'ranks' => ['佐藤' => ['A' => 1]]]), [['A', '佐藤', 1], ['B(山田 太郎)', '佐藤', null], ['B(鈴木)', '鈴木', null]]);
$bsData = ['roster' => ['columns' => ['Vo', 'Gt'], 'bands' => [
    ['band' => 'A', 'cells' => [['山田'], ['未定']]],
    ['band' => 'B', 'cells' => [['山田'], ['佐藤']]],
    ['band' => 'C', 'cells' => [['山田'], []]],
]], 'targets' => ['山田', '佐藤'], 'ranks' => ['山田' => ['A' => 1, 'B' => 2, 'C' => 3], '佐藤' => ['B' => 1]]];
check('希望調査: 「未定」は人に数えない', band_survey_band_members($bsData['roster']['bands'][0]), ['山田']);
check('希望調査: 順位を詰める', band_survey_pack_ranks(['A' => 1, 'C' => 3]), ['A' => 1, 'C' => 2]);
$bsSet = band_survey_set_cell($bsData, 0, 1, '未定', '鈴木', true);
check('希望調査: 未定に人を足す', [$bsSet['roster']['bands'][0]['cells'][1], $bsSet['targets']], [['鈴木'], ['山田', '佐藤', '鈴木']]);
$bsSet = band_survey_set_cell($bsData, 1, 0, '山田', '', false);
check('希望調査: 外すと順位が消えて詰まる', [$bsSet['roster']['bands'][1]['cells'][0], $bsSet['ranks']['山田']], [[], ['A' => 1, 'C' => 2]]);
$bsSet = band_survey_set_cell($bsData, 1, 1, '佐藤', '田中', false);
check('希望調査: 入れ替えると前の人は対象と順位から外れる', [$bsSet['roster']['bands'][1]['cells'][1], $bsSet['targets'], isset($bsSet['ranks']['佐藤'])], [['田中'], ['山田'], false]);
check('希望調査: 名簿にいる人は表記をそろえる', band_survey_set_cell($bsData, 2, 1, '', '佐 藤', true)['roster']['bands'][2]['cells'][1], ['佐藤']);
$bsMerge = band_survey_merge($bsData, ['columns' => ['Vo'], 'bands' => [['band' => 'A', 'cells' => [['山田']]], ['band' => 'C', 'cells' => [['山田']]]]], ['山田']);
check('希望調査: 名簿を読み直すと同じ人・バンドの回答が残る', $bsMerge['ranks'], ['山田' => ['A' => 1, 'C' => 2]]);
check('希望調査: 対象でない人の回答は issues', band_survey_apply($bsRoster, $bsAi, null, ['佐藤'])['issues'], ['山田 太郎 は調査の対象ではありません']);

echo "stats filter\n";
require_once __DIR__ . '/../lib/stats_filter.php';
$sfBase = ['who' => 'all', 'fEntry' => 2024, 'efrom' => 2022, 'eto' => 2025, 'period' => 'all', 'fYear' => 2025, 'pfrom' => 2019, 'pto' => 2025];
check('絞り込みなしは URL に何も足さない', stats_filter_query($sfBase), []);
check('学年別・単年度', stats_filter_query(['who' => 'grade', 'period' => 'year'] + $sfBase), ['who' => 'grade', 'entry' => 2024, 'period' => 'year', 'year' => 2025]);
check('範囲指定・期間指定', stats_filter_query(['who' => 'custom', 'period' => 'range'] + $sfBase), ['who' => 'custom', 'efrom' => 2022, 'eto' => 2025, 'period' => 'range', 'pfrom' => 2019, 'pto' => 2025]);

echo "migrations\n";
$migDup = [];
foreach (glob(__DIR__ . '/../migrations/*.sql') as $f) {
    $n = (int) basename($f); // 先頭の連番
    $migDup[$n][] = basename($f);
}
// 本番に流した記録とずれるのでリネームしない。新しい番号の重複だけ禁止する
$migDup = array_filter($migDup, fn($v, $n) => count($v) > 1 && !in_array($n, [3, 114], true), ARRAY_FILTER_USE_BOTH);
check('番号の重複なし（003・114は許可）', array_map(fn($v) => implode(', ', $v), $migDup), []);

echo "backup files (tar)\n";
require_once __DIR__ . '/../lib/backup.php';
$tmp = sys_get_temp_dir() . '/abbey_tar_' . bin2hex(random_bytes(4));
mkdir("$tmp/src/a/b", 0777, true);
mkdir("$tmp/src/c", 0777, true);
$want = ['a/b/x.jpg' => random_bytes(1000), 'a/b/y.pdf' => str_repeat('z', 512), 'c/e.png' => ''];
foreach ($want as $k => $v) {
    file_put_contents("$tmp/src/$k", $v);
}
$tar = '';
backup_files("$tmp/src", function (string $s) use (&$tar): void { $tar .= $s; }, ['a/b', 'c']);
check('512 の倍数', strlen($tar) % 512, 0);
file_put_contents("$tmp/t.tar", $tar);
(new PharData("$tmp/t.tar"))->extractTo("$tmp/out");
$got = [];
foreach ($want as $k => $_) {
    $got[$k] = @file_get_contents("$tmp/out/$k");
}
check('展開すると元と同じ', $got, $want);
foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($tmp, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST) as $f) {
    $f->isDir() ? rmdir((string)$f) : unlink((string)$f);
}
rmdir($tmp);

echo "autosave\n";
require_once __DIR__ . '/../lib/autosave.php';
check('自動保存: ヘッダーあり', autosave_requested(['HTTP_X_AUTOSAVE' => '1']), true);
check('自動保存: ヘッダーなし', autosave_requested([]), false);
check('自動保存: 1以外は通常の送信', autosave_requested(['HTTP_X_AUTOSAVE' => '0']), false);

echo "追加先の日程の割り当て\n";
require_once __DIR__ . '/../lib/import/attach.php';
$days = [
    ['live_day_id' => '10', 'label' => '1日目', 'held_on' => '2025-12-06'],
    ['live_day_id' => '11', 'label' => '2日目', 'held_on' => '2025-12-07'],
    ['live_day_id' => '12', 'label' => '3日目', 'held_on' => null],
];
check('月日で割り当て（順不同）', attach_assign_days([['month' => 12, 'day' => 7, 'label' => ''], ['month' => 12, 'day' => 6, 'label' => '']], $days, 10), [0 => 11, 1 => 10]);
check('日程名で割り当て', attach_assign_days([['month' => null, 'day' => null, 'label' => '3日目'], ['month' => null, 'day' => null, 'label' => '2日目']], $days, 10), [0 => 12, 1 => 11]);
check('決まらないものは開いた日程、その次は未割り当て', attach_assign_days([['month' => null, 'day' => null, 'label' => ''], ['month' => null, 'day' => null, 'label' => '']], $days, 11), [0 => 11, 1 => null]);

echo "タイムテーブル作成: ライブで消えたバンド\n";
require_once __DIR__ . '/../lib/tt_live.php';
$ts = ['bands' => ['b0' => ['name' => 'A'], 'b1' => ['name' => 'B']], 'live' => ['bands' => ['b0' => 10, 'b1' => 11]],
    'days' => [['rows' => [['id' => 'xc1'], ['id' => 'b0'], ['id' => 'b1']]], ['rows' => []]]];
check('消えたバンドの数', tt_live_drop_bands($ts, [11]), 1);
check('下書きの bands から消える', array_keys($ts['bands']), ['b0']);
check('live.bands からも消える', array_keys($ts['live']['bands']), ['b0']);
check('日程の行からも消える（集合は残る）', array_column($ts['days'][0]['rows'], 'id'), ['xc1', 'b0']);

$ts = ['dayCount' => 2, 'bands' => ['b0' => ['name' => 'A']], 'live' => ['days' => [5, 6], 'bands' => ['b0' => 10]],
    'days' => [['rows' => [['id' => 'xc1'], ['id' => 'b0']]], ['rows' => [['id' => 'xc2']]]]];
check('追加バンドの数', tt_live_add_bands($ts, [['band_id' => 20, 'live_day_id' => 6, 'name' => 'C', 'song_count' => 3]],
    [['band_id' => 20, 'name' => '山田太郎', 'short_name' => 'Vo'], ['band_id' => 20, 'name' => '山田太郎', 'short_name' => 'Gt']]), 1);
check('追加バンドは次の番号 b1', array_keys($ts['bands']), ['b0', 'b1']);
check('追加バンドのメンバーは1人・パートは Vo/Gt', [$ts['bands']['b1']['cnt'], $ts['bands']['b1']['members'][0]['p']], [1, 'Vo/Gt']);
check('追加バンドは2日目の最後の行へ', array_column($ts['days'][1]['rows'], 'id'), ['xc2', 'b1']);
check('live.bands に覚える', $ts['live']['bands']['b1'], 20);
check('下書きに無い日程のバンドは足さない', tt_live_add_bands($ts, [['band_id' => 30, 'live_day_id' => 99, 'name' => 'Z', 'song_count' => null]], []), 0);

echo "サーバーに置く音源\n";
require_once __DIR__ . '/../lib/drive_cache.php';
check('loc_ の ID だけサーバーの音源', [audio_is_local('loc_' . str_repeat('a', 24)), audio_is_local('abcdefghij'), audio_is_local('loc_zz')], [true, false, false]);
check('拡張子から mime（大文字も）・音源以外は null', [audio_store_mime('a.MP3'), audio_store_mime('a.jpg')], ['audio/mpeg', null]);
$testLive = 999999001; // 実在しないライブ ID（受け皿のフォルダ名にだけ使う）
$inbox = audio_inbox_dir($testLive);
mkdir($inbox . '/サブ', 0775, true);
file_put_contents($inbox . '/a.mp3', 'xx');
file_put_contents($inbox . '/サブ/b.wav', 'yyy');
file_put_contents($inbox . '/memo.txt', 'z');
$found = audio_inbox_files($testLive);
check('受け皿: 音源だけ・サブフォルダも', array_map(fn($f) => [$f['folder'], $f['name']], $found), [['', 'a.mp3'], ['サブ', 'b.wav']]);
check('読み直しても同じ ID', array_column(audio_inbox_files($testLive), 'file_id'), array_column($found, 'file_id'));
check('割り当てると storage/audio/ へ移る', [audio_inbox_adopt($found[0]), is_file(audio_orig_path($found[0]['file_id'])), is_file($found[0]['path'])], [true, true, false]);
check('もう移してあっても true', audio_inbox_adopt($found[0]), true);
check('再生用コピーを .orig から作る', [audio_store_ensure($found[0]['file_id'], 2), (string)file_get_contents(drive_cache_path($found[0]['file_id']))], [null, 'xx']);
check('元が無ければ 404', audio_store_ensure('loc_' . str_repeat('b', 24), 2)[2], 404);
foreach ([audio_orig_path($found[0]['file_id']), drive_cache_path($found[0]['file_id']), drive_cache_path($found[0]['file_id']) . '.lock', $inbox . '/サブ/b.wav', $inbox . '/memo.txt'] as $f) {
    @unlink($f);
}
@rmdir($inbox . '/サブ');
@rmdir($inbox);

echo "プレイリストのリンク\n";
require_once __DIR__ . '/../lib/playlist_import.php';
check('Spotify', playlist_parse_url('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc'), ['spotify', '37i9dQZF1DXcBWIGoYBM5M']);
check('Apple Music', playlist_parse_url('https://music.apple.com/jp/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb'), ['apple_music', '/jp/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb']);
check('YouTube Music（music.youtube.com）', playlist_parse_url('https://music.youtube.com/playlist?list=PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj&si=x'), ['youtube_music', 'PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj']);
check('YouTube の動画の URL でも list があれば', playlist_parse_url('https://www.youtube.com/watch?v=abc&list=PLMC9KNkIncKtPzgY-5rmhvj7fax8fdxoj')[0] ?? null, 'youtube_music');
check('http は読まない', playlist_parse_url('http://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'), null);
check('別のホストは読まない', playlist_parse_url('https://evil.example/playlist/37i9dQZF1DXcBWIGoYBM5M'), null);
check('LINE MUSIC（共有ページ）', playlist_parse_url('https://music.line.me/webapp/playlist/upi7nLrdtfvhxjzl8KfHkJmSoN3E6jdmMeCe'), ['line_music', 'upi7nLrdtfvhxjzl8KfHkJmSoN3E6jdmMeCe']);
check('LINE MUSIC（転送先の URL）', playlist_parse_url('https://music.line.me/app/playlistEnd?playlistId=upi7nLrdtfvhxjzl8KfHkJmSoN3E6jdmMeCe&cc=JP'), ['line_music', 'upi7nLrdtfvhxjzl8KfHkJmSoN3E6jdmMeCe']);
check('LINE MUSIC（短縮リンク）', playlist_parse_url('https://lin.ee/oP1U6uv'), ['line_short', 'oP1U6uv']);
check('LINE MUSIC の別の画面は読まない', playlist_parse_url('https://music.line.me/webapp/home'), null);
check('曲名が空なら捨てる', playlist_song('  '), null);

echo "gemini decision（聴き比べ）\n";
require_once __DIR__ . '/../lib/gemini_decision.php';
$dm = static fn(string $c, float $conf, array $same) => ['m' => ['choice' => $c, 'confidence' => $conf]] + $same;
check('自信が高く、同じ曲とも言えれば確定', gemini_decision_pick($dm('p2', 0.95, ['same2' => ['noul' => 0.9]]), 3), 1);
check('下限ちょうど（0.85・0.7）は確定', gemini_decision_pick($dm('p1', 0.85, ['same1' => ['noul' => 0.7]]), 3), 0);
check('choice の自信が足りなければ回す', gemini_decision_pick($dm('p1', 0.84, ['same1' => ['noul' => 0.99]]), 3), null);
check('同じ曲かが足りなければ回す', gemini_decision_pick($dm('p1', 0.99, ['same1' => ['noul' => 0.69]]), 3), null);
check('どれでもない（other）は回す', gemini_decision_pick($dm('other', 0.99, []), 3), null);
check('選んだ試聴の same が無ければ回す', gemini_decision_pick($dm('p3', 0.99, ['same1' => ['noul' => 0.99]]), 3), null);
check('試聴の数を超える番号は回す', gemini_decision_pick($dm('p4', 0.99, ['same4' => ['noul' => 0.99]]), 3), null);
check('答えが空なら回す', gemini_decision_pick([], 3), null);

echo "大富豪\n";
require_once __DIR__ . '/../lib/daifugo.php';
$dfgOn = array_merge(array_fill_keys(array_keys(DFG_RULES), true), ['yagiri_nokaidan' => false, 'kinshi_spade3' => false, 'blind' => false, 'start_loser' => false, 'start_renmei' => false]);
// 札は「スート*13 + 強さ」。♠: 0=3, 1=4, 2=5, 5=8, 8=J, 12=2 / ♥は +13 / 52・53 = ジョーカー
$dfg = static fn(array $hands, array $over = []) => $over + ['phase' => 'play', 'at' => 0, 'games' => 3, 'game' => 1, 'rules' => $dfgOn, 'seats' => [1, null, null, null],
    'hands' => $hands, 'points' => [0, 0, 0, 0], 'prev' => null, 'place' => [null, null, null, null], 'passed' => [false, false, false, false],
    'field' => null, 'turn' => 0, 'rev' => false, 'back' => false, 'lock' => null, 'last' => null, 'swap' => null, 'got' => [[], [], [], []], 'result' => null, 'todo' => null, 'ccw' => false, 'nlock' => false, 'out' => []];
$dfgPlay = static fn(array $s, array $cards) => dfg_act($s, $s['turn'], 'play', $cards, 100);
$h = [[0, 20], [1, 21], [2, 22], [3, 23]];
check('組: ジョーカーは数字の代わり', dfg_combos([4, 52], true, false), [['type' => 'set', 'rank' => 4, 'n' => 2]]);
check('組: ジョーカーだけは 13', dfg_combos([52, 53], true, false)[0]['rank'], 13);
check('階段: 穴埋め', dfg_combos([2, 4, 52], true, false), [['type' => 'seq', 'rank' => 2, 'n' => 3]]);
check('階段: 余りは強い側（一番強い札の外も可）、革命中は下へ', [dfg_combos([4, 5, 52], true, false)[0]['rank'], dfg_combos([11, 12, 52], true, false)[0]['rank'], dfg_combos([4, 5, 52], true, true)[0]['rank']], [4, 11, 3]);
check('階段: 届かない・別スート・オフはだめ', [dfg_combos([0, 3, 52], true, false), dfg_combos([0, 1, 15], true, false), dfg_combos([0, 1, 2], false, false)], [[], [], []]);
$f = $dfg($h, ['field' => ['cards' => [5], 'by' => 3, 'type' => 'set', 'rank' => 5, 'n' => 1]]);
check('強さ: 上だけ・革命で逆・11バックで戻る', [dfg_judge([6], $f) !== null, dfg_judge([4], $f), dfg_judge([4], ['rev' => true] + $f) !== null, dfg_judge([4], ['rev' => true, 'back' => true] + $f)], [true, null, true, null]);
check('ジョーカー単独は革命中も最強', dfg_judge([52], ['rev' => true] + $f) !== null, true);
$s = $dfgPlay($dfg([[5, 20], [1], [2], [3]]), [5]);
check('8切り: 流れて出した人が親', [$s['field'], $s['turn'], $s['last']['note'], $s['last']['cleared'], $s['last']['cards']], [null, 0, '8切り', true, [5]]);
$joker = ['cards' => [52], 'by' => 3, 'type' => 'set', 'rank' => 13, 'n' => 1];
$s = $dfgPlay($dfg([[0, 20], [1], [2], [3]], ['field' => $joker, 'lock' => [2], 'rev' => true]), [0]);
check('スペ3返し: しばり・向きを無視して流す', [$s['turn'], $s['field'], $s['last']['note']], [0, null, 'スペ3返し']);
$s = $dfgPlay($dfg([[1, 20], [2, 15], [3, 21], [4, 22]], ['field' => ['cards' => [0], 'by' => 3, 'type' => 'set', 'rank' => 0, 'n' => 1]]), [1]);
check('しばり: 同じスートで lock', [$s['lock'], $s['last']['note'], dfg_judge([15], $s), dfg_judge([2], $s) !== null], [[0], 'しばり', null, true]);
$s = $dfgPlay($dfg([[1, 20], [2, 21], [3, 22], [4, 23]]), [1]);
foreach ([1, 2, 3] as $seat) {
    $s = dfg_pass($s, $seat, 100);
}
check('全員パスで流れて親が決まる', [$s['turn'], $s['field'], $s['passed'], $s['last']['cleared']], [0, null, [false, false, false, false], true]);
$s = $dfgPlay($dfg([[10], [1, 2], [3, 4], [6, 7]]), [10]);
$s = dfg_pass(dfg_pass(dfg_pass($s, 1, 1), 2, 1), 3, 1);
check('上がった人の札が流れたら次の席が親', [$s['place'][0], $s['turn'], $s['field']], [1, 1, null]);
$s = $dfgPlay($dfg([[10], [1, 2], [3, 4], [6, 7]], ['prev' => [2, 3, 1, 4], 'game' => 2]), [10]);
check('都落ち: 前の1位は最下位で手札を捨てる', [$s['place'], $s['hands'][2], $s['last']['note'], $s['turn']], [[1, null, 4, null], [], '都落ち', 1]);
$sw = $dfg([[0, 1, 26], [3, 4, 6], [7, 8, 9], [10, 11, 52]], ['phase' => 'swap', 'seats' => [1, 2, 3, 4], 'prev' => [1, 2, 3, 4], 'swap' => [null, null], 'turn' => null]);
$sw = dfg_act($sw, 0, 'swap', [0, 1], 5);
check('交換: 片方だけでは適用しない', [$sw['phase'], $sw['hands'][0]], ['swap', [0, 1, 26]]);
check('交換: 枚数違いは理由を返す', dfg_act($sw, 1, 'swap', [3, 4], 5), '枚数が違います');
$sw = dfg_act($sw, 1, 'swap', [3], 9);
check('交換: 適用', [$sw['phase'], $sw['hands'], $sw['got'][0], $sw['turn'], $sw['at']], ['play', [[26, 11, 52], [4, 6, 9], [7, 8, 3], [10, 0, 1]], [11, 52], 0, 9]);
$sw = $dfg([[0, 1, 26], [3, 4, 6], [7, 8, 9], [10, 11, 52]], ['phase' => 'swap', 'seats' => [1, 2, 3, 4], 'prev' => [1, 2, 3, 4], 'swap' => [null, null], 'turn' => null]);
check('♦3スタート: 交換後の持ち主から', dfg_act(dfg_act($sw, 0, 'swap', [0, 26], 5), 1, 'swap', [3], 9)['turn'], 3);
$s = dfg_deal(['game' => 2, 'games' => 3, 'rules' => $dfgOn, 'seats' => [null, null, null, null], 'points' => [0, 0, 0, 0], 'prev' => [1, 2, 3, 4]], 0);
check('♦3スタート: 2ゲーム目も', [$s['phase'], in_array(26, $s['hands'][$s['turn']], true)], ['play', true]);
$s = $dfgPlay($dfg([[10], [], [], [6, 7]], ['place' => [null, 1, 2, null]]), [10]);
check('順位点と最下位', [$s['phase'], $s['points'], array_column($s['result'], 'gain')], ['result', [1000, 3000, 2000, 0], [3000, 2000, 1000, 0]]);
$s = $dfg($h, ['seats' => [1, 2, null, null]]);
$aw = [false, false, false, false];
check('時間切れ: 人は 30000ms（親は一番弱い1枚）', [dfg_step($s, 29999, $aw), dfg_step($s, 30000, $aw)['last']['cards']], [null, [0]]);
check('時間切れ: 離れた人は 5000ms', [dfg_step($s, 4999, [true] + $aw), dfg_step($s, 5000, [true, false, false, false])['turn']], [null, 1]);
check('人が全員離れていたら計り直すだけ', dfg_step($s, 99999, [true, true, false, false]), ['at' => 99999] + $s);
$cpu = ['turn' => 2, 'rules' => ['skip5' => false, 'bomb12' => false] + $dfgOn] + $s; // CPU が親で出して、そのまま次の番になる
check('CPU は 1500ms', [dfg_step($cpu, 1499, $aw), dfg_step($cpu, 1500, $aw)['turn']], [null, 3]);
check('月間に足す数（CPU と 0 点は書かない）', dfg_month_gains(['seats' => [7, 8, null, 9], 'points' => [9000, 5000, 5000, 0]]), [7 => 9000, 8 => 5000]);
$dfgPl = [['user_id' => 1, 'seat' => 0, 'age' => 0, 'name' => 'a'], ['user_id' => 2, 'seat' => 1, 'age' => 40, 'name' => 'b']];
$v = dfg_view($dfg([[0], [11], [24], [37]], ['seats' => [1, 2, null, null]]), $dfgPl, 1, 0);
check('view: 自分の札だけ', [$v['hand'], array_column($v['seats'], 'count'), preg_match('/\b(11|24|37)\b/', json_encode([$v['hand'], $v['playable'], $v['field'], $v['last'], $v['swap'], $v['got'], $v['seats']]))], [[0], [1, 1, 1, 1], 0]);
check('view: 名前・ホスト・離席', [array_column($v['seats'], 'name'), array_column($v['seats'], 'host'), $v['seats'][1]['away']], [['a', 'b', 'CPU 1', 'CPU 2'], [true, false, false, false], true]);
// ---- 5スキップ・9リバース（札: 2='5', 4='7', 5='8', 6='9', 7='10'。♥は +13）
$rest = [[1, 40], [3, 41], [8, 42]]; // 席1〜3の手札
$s = $dfgPlay($dfg([[2, 20], ...$rest]), [2]);
check('5スキップ: 1人飛ばす（passed にしない）', [$s['turn'], $s['passed'], $s['last']['note']], [2, [false, false, false, false], '5スキップ']);
check('5スキップ: 2枚で2人', $dfgPlay($dfg([[2, 15, 20], ...$rest]), [2, 15])['turn'], 3);
check('5スキップ: ジョーカーと組なら2枚分', $dfgPlay($dfg([[2, 52, 20], ...$rest]), [2, 52])['turn'], 3);
$s = $dfgPlay($dfg([[2, 15, 28, 20], ...$rest]), [2, 15, 28]);
check('5スキップ: 一周したら流れて出した人が親', [$s['turn'], $s['field'], $s['last']['cleared']], [0, null, true]);
check('5スキップ: パス済み・上がった人は数えない', [
    $dfgPlay($dfg([[2, 20], ...$rest], ['passed' => [false, true, false, false]]), [2])['turn'],
    $dfgPlay($dfg([[2, 20], [], [3], [8]], ['place' => [null, 1, null, null]]), [2])['turn'],
], [3, 3]);
$s = $dfgPlay($dfg([[6, 20], ...$rest]), [6]);
check('9リバース: 逆順', [$s['ccw'], $s['turn'], dfg_pass($s, 3, 1)['turn'], $s['last']['note']], [true, 3, 2, '9リバース']);
$s2 = $dfgPlay($dfg([[6, 19, 20], ...$rest]), [6, 19]);
check('9リバース: 2枚でも1回', [$s2['ccw'], $s2['turn']], [true, 3]);
$s = dfg_pass(dfg_pass(dfg_pass($s, 3, 1), 2, 1), 1, 1);
check('9リバース: 流れても続く', [$s['ccw'], $s['field'], $s['turn']], [true, null, 0]);
$s = $dfgPlay($dfg([[10], [1, 2], [3, 4], [6, 7]], ['ccw' => true]), [10]);
$s = dfg_pass(dfg_pass(dfg_pass($s, 3, 1), 2, 1), 1, 1);
check('9リバース: 上がった人の次の親も逆向き', [$s['place'][0], $s['turn'], $s['field']], [1, 3, null]);
check('9を含む階段で逆になり、5と同時なら逆にしてから飛ばす', [
    $dfgPlay($dfg([[4, 5, 6, 20], ...$rest]), [4, 5, 6])['ccw'],
    $dfgPlay($dfg([[2, 3, 4, 5, 6, 20], ...$rest], ['rules' => ['yagiri' => false, 'nana7' => false] + $dfgOn]), [2, 3, 4, 5, 6])['turn'],
], [true, 2]);
// ---- 砂嵐
$trio = static fn(array $cards, int $rank) => ['cards' => $cards, 'by' => 3, 'type' => 'set', 'rank' => $rank, 'n' => 3];
$f = $dfg($h, ['field' => $trio([12, 25, 38], 12)]);
$s = $dfgPlay(['hands' => [[0, 13, 26, 20], ...$rest]] + $f, [0, 13, 26]);
check('砂嵐: 2の3枚組に勝って流す', [$s['field'], $s['turn'], $s['last']['note']], [null, 0, '砂嵐']);
check('砂嵐: 革命中・しばり中・ジョーカー2枚', [
    dfg_judge([0, 13, 26], ['rev' => true, 'field' => $trio([1, 14, 27], 1)] + $f) !== null,
    dfg_judge([0, 13, 26], ['lock' => [1, 2, 3]] + $f) !== null,
    dfg_judge([0, 52, 53], $f)['suna'] ?? false,
], [true, true, true]);
check('砂嵐: 1枚・2枚・階段の場にも出せる', [
    dfg_judge([0, 13, 26], ['field' => ['cards' => [12], 'by' => 3, 'type' => 'set', 'rank' => 12, 'n' => 1]] + $f)['suna'] ?? false,
    dfg_judge([0, 13, 26], ['field' => ['cards' => [12, 25], 'by' => 3, 'type' => 'set', 'rank' => 12, 'n' => 2]] + $f)['suna'] ?? false,
    dfg_judge([0, 52, 53], ['field' => ['cards' => [5, 6, 7], 'by' => 3, 'type' => 'seq', 'rank' => 5, 'n' => 3]] + $f)['suna'] ?? false,
], [true, true, true]);
check('砂嵐: ルール切ではだめ', dfg_judge([0, 13, 26], ['rules' => ['suna' => false] + $dfgOn] + $f), null);
// ---- 連盟公式ルール
$seq8 = ['type' => 'seq', 'rank' => 4, 'n' => 3];
$official = ['yagiri_nokaidan' => true, 'kinshi_spade3' => true] + $dfgOn;
check('階段は8切りなし', [dfg_cuts([4, 5, 6], $seq8, $official), dfg_cuts([4, 5, 6], $seq8, $dfgOn), dfg_cuts([5], ['type' => 'set', 'rank' => 5, 'n' => 1], $official)], [false, true, true]);
$one3 = ['type' => 'set', 'rank' => 0, 'n' => 1];
check('禁止上がり: ♠3の1枚と8を含む階段', [
    dfg_foul_cards([0], $one3, $official, false), dfg_foul_cards([0], $one3, $dfgOn, false), dfg_foul_cards([13], $one3, $official, false),
    dfg_foul_cards([4, 5, 6], $seq8, $official, false),
], [true, false, false, false]);
$s = dfg_deal(['games' => 1, 'rules' => ['blind' => true] + $dfgOn, 'seats' => [1, null, null, null], 'game' => 1, 'points' => [0, 0, 0, 0], 'prev' => null, 'start' => 0], 0);
check('ブラインドカード: 13枚ずつ・ジョーカーは抜かない', [array_map('count', $s['hands']), count(array_intersect([52, 53], array_merge(...$s['hands'])))], [[13, 13, 13, 13], 2]);
$top = static fn(array $cards, bool $rev = false) => dfg_top(dfg_combos($cards, true, $rev)[0], $rev);
check('最強の組: A-2-JK・革命中の3-4-JK・ジョーカー2枚・6枚', [
    $top([11, 12, 52]), $top([0, 1, 52], true), $top([52, 53]), $top([4, 17, 30, 43, 52, 53]), $top([10, 11, 12]), $top([4, 5, 52]),
], [true, true, true, true, false, false]);
$renmei = ['start_loser' => true, 'start_renmei' => true] + $dfgOn;
check('ゲーム開始: 最初は最初の席、次から大貧民', [
    dfg_starter(['rules' => $renmei, 'prev' => null, 'hands' => [[], [26], [], []]]), dfg_starter(['rules' => $renmei, 'prev' => [1, 2, 4, 3], 'hands' => [[26], [], [], []]]),
    dfg_starter(['rules' => $dfgOn, 'prev' => null, 'hands' => [[], [26], [], []]]),
], [0, 2, 1]);
$sw4 = $dfg([[0, 1, 26], [3, 4, 6], [7, 8, 21], [10, 11, 52]], ['phase' => 'swap', 'seats' => [1, 2, 3, 4], 'prev' => [1, 2, 3, 4], 'swap' => [null, null, null, null], 'turn' => null]);
check('交換: 下位は強い札しか渡せない', [dfg_act($sw4, 3, 'swap', [10, 52], 1), dfg_tribute([7, 8, 21], 1)], ['強い札から渡してください', [[], [8, 21]]]);
foreach ([[0, [0, 1]], [1, [3]], [2, [21]], [3, [11, 52]]] as [$seat, $give]) {
    $sw4 = dfg_act($sw4, $seat, 'swap', $give, 5);
}
check('交換: 下位が選んだマークを渡す', [$sw4['phase'], $sw4['got'][1], $sw4['sent'][2], $sw4['sent'][0], $sw4['got'][0]], ['play', [21], [21], [0, 1], [11, 52]]);
$fx = dfg_fx([], ['type' => 'give', 'by' => 0, 'to' => 1, 'hits' => [0 => [5, 6]]])['fx'];
check('渡した札の中身は本人と相手だけ', array_map(static fn($me) => dfg_fx_view($fx, $me)['cards'], [0, 1, 2, null]), [[5, 6], [5, 6], [], []]);
$two = $dfg([[4, 52, 53, 20], [1], [2], [3]], ['rules' => ['suna' => false] + $dfgOn]);
check('場が空のジョーカー2枚入りは、3枚組と階段を選べる', [dfg_judge([4, 52, 53], $two)['type'], dfg_judge([4, 52, 53], $two, true)['type'], dfg_act($two, 0, 'play', [4, 52, 53], 1, true)['field']['type'] ?? null], ['set', 'seq', 'seq']);
// ---- 7渡し・10捨て
$s = $dfgPlay($dfg([[4, 20, 21], ...$rest], ['seats' => [1, 2, null, null]]), [4]);
check('7渡し: 選ぶのを待つ', [$s['turn'], $s['field']['cards'], $s['todo']['give'], $s['at'], $s['last']['note']], [0, [4], 1, 100, '7渡し']);
check('7渡し: 枚数違いと play・pass は断る', [dfg_act($s, 0, 'give', [20, 21], 1), dfg_act($s, 0, 'give', [1], 1), dfg_act($s, 0, 'play', [20], 1), dfg_act($s, 0, 'pass', [], 1)],
    ['枚数が違います', '枚数が違います', '先に札を選んでください', '先に札を選んでください']);
$v = dfg_view($s, $dfgPl, 1, 100);
$v2 = dfg_view($s, $dfgPl, 2, 100);
$w = dfg_view($s, $dfgPl, 99, 100);
$wp = dfg_view($s, $dfgPl, 99, 100, true);
check('観戦: 手札は見るを選んだときだけ、席にいる人には効かない', [$w['me'], $w['hand'], isset($w['hands']), count($wp['hands']), isset(dfg_view($s, $dfgPl, 1, 100, true)['hands'])], [null, [], false, 4, false]);
check('view: todo は本人だけ', [$v['todo'], $v['playable'], $v['can_pass'], $v2['todo']], [['type' => 'give', 'n' => 1], [20, 21], false, null]);
$g = dfg_act($s, 0, 'give', [21], 200);
check('7渡し: 次の人に渡して got に入る', [$g['hands'][0], $g['hands'][1], $g['got'][1], $g['turn'], $g['todo']], [[20], [1, 40, 21], [21], 1, null]);
check('view: 渡した札は本人と相手にしか見えない', [dfg_view($g, $dfgPl, 2, 200)['got'], preg_match('/\b21\b/', json_encode(array_diff_key(dfg_view($g, $dfgPl, 1, 200), ['rules' => 0, 'fx' => 0])))], [[21], 0]);
$t = dfg_step($s, 30100, [false, false, false, false]);
check('7渡し: 時間切れは弱い札を渡す', [dfg_step($s, 30099, [false, false, false, false]), $t['hands'][0], $t['turn']], [null, [21], 1]);
$s = $dfgPlay($dfg([[4, 17, 20], ...$rest], ['passed' => [false, true, false, false]]), [4, 17]);
$g = dfg_act($s, 0, 'give', [20], 1);
check('7渡し: 手札が足りなければあるだけ、渡して上がれる', [dfg_todo($s, 0)['n'], $g['place'][0], $g['hands'][1]], [1, 1, [1, 40, 20]]);
$s = $dfgPlay($dfg([[4, 5, 6, 20, 21], ...$rest]), [4, 5, 6]);
$g = dfg_act($s, 0, 'give', [20], 1);
check('7-8-9 の階段: 逆向きに渡し終えてから流れる', [$s['field'] !== null, $s['last']['cleared'], $g['hands'][3], $g['field'], $g['turn'], $g['last']['cleared']], [true, false, [8, 42, 20], null, 0, true]);
$s = $dfgPlay($dfg([[7, 20, 21], ...$rest]), [7]);
$g = dfg_act($s, 0, 'give', [21], 1);
check('10捨て: 選んで捨てる', [dfg_todo($s, 0), $g['hands'], $g['got'][1], $g['turn']], [['type' => 'drop', 'n' => 1], [[20], ...$rest], [], 1]);
check('10捨て: 時間切れ・手札なしなら待たない', [dfg_step($s, 30100, [false, false, false, false])['hands'][0], $dfgPlay($dfg([[7], ...$rest]), [7])['place'][0]], [[21], 1]);
// ---- 禁止上がり
$out = static fn(int $c, array $over = []) => $dfgPlay($dfg([[$c], ...$rest], $over), [$c]);
check('禁止: 8・2・ジョーカー・逆なら3', [$out(5)['place'][0], $out(12)['place'][0], $out(52)['place'][0], $out(0, ['rev' => true])['place'][0]], [4, 4, 4, 4]);
check('禁止: 逆のときの2は禁止でない・note', [$out(12, ['rev' => true])['place'][0], $out(12)['last']['note']], [1, '禁止上がり']);
check('禁止: 2人目は空きの一番下', $dfgPlay($dfg([[12], [], [3, 9], [8, 10]], ['place' => [null, 4, null, null]]), [12])['place'][0], 3);
$king = ['prev' => [2, 3, 1, 4], 'game' => 2];
check('禁止した人は1位にならず、都落ちも起きない', [$out(12, $king)['place'], $out(12, $king)['hands'][2]], [[4, null, null, null], [3, 41]]);
$s = $dfgPlay($dfg([[10], [1, 2], [], [6, 7]], ['place' => [null, null, 4, null]] + $king), [10]);
check('都落ち: 禁止済みの前の1位は上書きしない', $s['place'], [1, null, 4, null]);
$s = $dfgPlay($dfg([[10], [1, 2], [3, 4], []], ['place' => [null, null, null, 4]] + $king), [10]);
check('都落ち: 空いている一番下に落ちる', [$s['place'], $s['phase']], [[1, 2, 3, 4], 'result']);
check('禁止: 渡して上がっても出した札で判定', dfg_act($dfgPlay($dfg([[4, 12], ...$rest]), [4]), 0, 'give', [12], 1)['place'][0], 1);
$last = $dfg([[12], [3, 9], [8, 10], [6, 7]], ['field' => ['cards' => [11], 'by' => 3, 'type' => 'set', 'rank' => 11, 'n' => 1], 'seats' => [null, null, null, null]]);
check('CPU は禁止の手を避けてパスする', [dfg_cpu($last, 0), dfg_cpu(['field' => null] + $last, 0)], [null, [12]]);
// ---- 階段革命
check('階段革命: 入・切', [
    $dfgPlay($dfg([[0, 1, 2, 3, 20], ...$rest]), [0, 1, 2, 3])['rev'],
    $dfgPlay($dfg([[0, 1, 2, 3, 20], ...$rest], ['rules' => ['kaidankaku' => false] + $dfgOn]), [0, 1, 2, 3])['rev'],
], [true, false]);
// ---- 保存済みの部屋
$old = ['rules' => ['yagiri' => false], 'phase' => 'play'] + array_diff_key($dfg($h), ['todo' => 0, 'ccw' => 0]);
$new = dfg_fill($old);
check('古い保存: 足りないキーだけ補う', [$new['rules']['yagiri'], $new['rules']['nana7'], $new['todo'], $new['ccw'], array_key_exists('todo', dfg_fill(['phase' => 'wait', 'rules' => []]))], [false, false, null, false, false]);
// ---- 数しばり
$one = static fn(int $card, int $rank) => ['field' => ['cards' => [$card], 'by' => 3, 'type' => 'set', 'rank' => $rank, 'n' => 1]];
$s = $dfgPlay($dfg([[23, 20], ...$rest], $one(9, 9)), [23]);
check('数しばり: 立つ・続き以外を断る・ジョーカーは出せる', [$s['nlock'], $s['last']['note'], dfg_judge([11], $s) !== null, dfg_judge([12], $s), dfg_judge([52], $s) !== null], [true, '数しばり', true, null, true]);
check('数しばり: 流れると消える', dfg_pass(dfg_pass(dfg_pass($s, 1, 1), 2, 1), 3, 1)['nlock'], false);
check('5,6,ジョーカーは 567 と 456', array_column(dfg_combos([2, 3, 52], true, false), 'rank'), [2, 1]);
$f = $dfg($h, ['nlock' => true, 'field' => ['cards' => [13, 14, 15], 'by' => 3, 'type' => 'seq', 'rank' => 0, 'n' => 3]]);
check('数しばり: 階段は続きの読み方', dfg_judge([2, 3, 52], $f)['rank'] ?? null, 1);
$f = $dfg($h, ['rev' => true, 'nlock' => true] + $one(9, 9));
check('数しばり: 革命中は下へ', [dfg_judge([21], $f) !== null, dfg_judge([20], $f)], [true, null]);
check('数しばり: 革命中に立つ', $dfgPlay($dfg([[23, 20], ...$rest], ['rev' => true] + $one(11, 11)), [23])['nlock'], true);
// ---- エンペラー
$emp = [0, 14, 28, 42];
$s = $dfgPlay($dfg([[...$emp, 20], ...$rest]), $emp);
check('エンペラー: 出すと革命・場は残る・しばらない', [$s['field']['type'], $s['rev'], $s['last']['note'], $s['lock']], ['emp', true, '革命', null]);
$f = $dfg($h);
check('エンペラー: ジョーカー1枚・同じマークはだめ・切ならだめ', [
    dfg_judge([0, 14, 28, 52], $f)['type'] ?? null,
    dfg_judge([0, 2, 14, 42], $f),
    dfg_judge($emp, ['rules' => ['emperor' => false] + $dfgOn] + $f),
], ['emp', null, null]);
$f = $dfg($h, ['field' => ['cards' => $emp, 'by' => 3, 'type' => 'emp', 'rank' => 0, 'n' => 4]]);
check('エンペラー: 強いものだけ重ねる・普通の組の場には出せない', [
    dfg_judge([1, 15, 29, 43], $f) !== null,
    dfg_judge([13, 1, 15, 29], $f),
    dfg_judge($emp, $dfg($h, ['field' => ['cards' => [5, 18, 31, 44], 'by' => 3, 'type' => 'set', 'rank' => 5, 'n' => 4]])),
], [true, null, null]);
check('エンペラー: 出せる組に入る', in_array($emp, array_column(dfg_moves([...$emp, 7], $dfg($h)), 'cards'), true), true);
// ---- 下剋上
$low = ['prev' => [4, 1, 2, 3], 'game' => 2];
$s = $dfgPlay($dfg([[10], [1, 2], [3, 4], [6, 7]], $low), [10]);
check('下剋上: その場で終わり順位が逆（都落ちより優先）', [$s['phase'], $s['place'], $s['points'], $s['last']['note'], $s['hands'][1]], ['result', [1, 4, 3, 2], [3000, 0, 1000, 2000], '下剋上', [1, 2]]);
$s = $dfgPlay($dfg([[10], [], [3, 4], [6, 7]], ['prev' => [4, 3, 2, 1], 'place' => [null, 4, null, null]] + $low), [10]);
check('下剋上: 先に付いた順位も上書き', $s['place'], [1, 2, 3, 4]);
check('下剋上: 大貧民でなければ普通', $dfgPlay($dfg([[10], [1, 2], [3, 4], [6, 7]], ['prev' => [1, 4, 2, 3], 'game' => 2]), [10])['phase'], 'play');
// ---- 12ボンバー（♠Q=9, ♥Q=22, ♠K=10, ♠3=0, ♠4=1）
$bh = [[9, 22, 0, 20], [13, 1, 21], [10, 23], [26, 3]];
$s = $dfgPlay($dfg($bh), [9, 22]);
check('ボンバー: Qの枚数だけ指定を待つ', [dfg_todo($s, 0), $s['turn'], $s['last']['note']], [['type' => 'bomb', 'n' => 2], 0, '12ボンバー']);
check('ボンバー: 数・重複・ジョーカー・play は断る', [dfg_act($s, 0, 'bomb', [0], 1), dfg_act($s, 0, 'bomb', [0, 0], 1), dfg_act($s, 0, 'bomb', [0, 13], 1), dfg_act($s, 0, 'play', [0], 1)],
    ['数が違います', '数が違います', '数が違います', '先に札を選んでください']);
$g = dfg_act($s, 0, 'bomb', [0, 1], 1);
check('ボンバー: 自分も含め全員が捨てる', [$g['hands'], $g['turn'], $g['last']['bomb']], [[[20], [21], [10, 23], [3]], 1, [0, 1]]);
$g = dfg_act($dfgPlay($dfg([[9, 0], [13, 1], [10, 23], [26, 3]]), [9]), 0, 'bomb', [0], 1);
check('ボンバー: 自分が上がり切ると禁止上がり・ほかは普通に上がる', [$g['place'], $g['last']['note']], [[4, null, null, null], '禁止上がり']);
$g = dfg_act($dfgPlay($dfg([[9, 0], [13], [10, 23], [26, 3]], ['rules' => ['kinshi' => false] + $dfgOn]), [9]), 0, 'bomb', [0], 1);
check('ボンバー: 禁止がオフなら出した人から順に上がり', $g['place'], [1, 2, null, null]);
$g = dfg_act($dfgPlay($dfg([[9], [13, 1], [10, 23], [26, 3]]), [9]), 0, 'bomb', [0], 1);
check('ボンバー: 最後の Q でも指定できて、禁止上がり', [$g['place'][0], $g['hands'][1]], [4, [1]]);
$t = dfg_step($s, 30100, [false, false, false, false]);
check('ボンバー: 時間切れは自動で指定', [count($t['last']['bomb']), $t['todo']], [2, null]);
$v = dfg_view($s, $dfgPl, 1, 100);
check('ボンバー: 指定中は札を選ばせない', [$v['todo'], $v['playable']], [['type' => 'bomb', 'n' => 2], []]);
// CPU の考え方。相手の札は見ず、残りの手数が減る手を選ぶ
$dfgBase = $dfg([[1], [15, 16], [17, 18], [19, 21]], ['rules' => DFG_RULES]);
$one = static fn(int $c): array => ['cards' => [$c], 'by' => 3, 'type' => 'set', 'rank' => $c % 13, 'n' => 1];
$cpu = static fn(array $hand, array $over = []) => dfg_cpu(['hands' => [$hand] + $dfgBase['hands']] + $over + $dfgBase, 0);
check('CPU: 8で親を取ってから最後の1枚を出す', $cpu([1, 5]), [5]);
check('CPU: 8切りが無ければ8は特別扱いしない', dfg_win([5], ['type' => 'set', 'rank' => 5, 'n' => 1], dfg_eye(['rules' => ['yagiri' => false] + DFG_RULES] + $dfgBase, 0), false) < 0.2, true);
check('CPU: ペアを崩さずに返す', $cpu([1, 14, 29, 10, 23, 24], ['field' => $one(0)]), [29]);
$hand = [16, 43, 24, 25, 9, 33];
check('CPU: ♥5に♥6を選んで、しばる（しばり無しなら♣7）', [$cpu($hand, ['field' => $one(15), 'rules' => ['shibari' => true] + DFG_RULES]), $cpu($hand, ['field' => $one(15)])], [[16], [43]]);
$eye = dfg_eye(['out' => [11, 24, 37, 50, 12, 25, 38, 51, 52, 53]] + $dfgBase, 0);
check('CPU: 上の札がすべて出ていれば、K は必ず親を取れる', dfg_win([10], ['type' => 'set', 'rank' => 10, 'n' => 1], $eye, false), 1.0);
check('CPU: 手放すのは、ペアの片方でなく弱い1枚', dfg_shed(['hands' => [[1, 14, 28, 10, 23]] + $dfgBase['hands']] + $dfgBase, 0, 1), [28]);
$hand = [1, 14, 29, 10, 23, 24, 12];
check('CPU: 相手の札の中身で手が変わらない', $cpu($hand, ['field' => $one(0)]), dfg_cpu(['hands' => [$hand, [51, 52], [53, 38], [25, 50]], 'field' => $one(0)] + $dfgBase, 0));
// CPU だけで1対戦（5ゲーム）を、全ルールオンで 50 回、ルールをランダムに入切して 50 回。札が重複せず、手数の上限内で終わること
$dfgBad = 0;
for ($t = 0; $t < 100; $t++) {
    $s = dfg_start([null, null, null, null], 5, $t < 50 ? $dfgOn : array_map(static fn() => (bool)random_int(0, 1), $dfgOn), 0);
    $seen = [];
    for ($i = 1, $now = 0; $i < 3000 && $s['phase'] !== 'end'; $i++) {
        $s = dfg_step($s, $now += 10000, [false, false, false, false]);
        if ($s === null) {
            break;
        }
        if ($i === 1 || $s['last'] === null) {
            $seen = [];
        }
        $seen = array_merge($seen, $s['last']['cards'] ?? []);
        $held = array_merge(...$s['hands']);
        $places = $s['place'];
        sort($places);
        // 出た札と手札は重ならない（配り直し直後は出た札なし）。ゲームの終わりは順位が 1〜4
        if (count($held) !== count(array_unique($held)) || array_intersect($held, $seen)
            || (in_array($s['phase'], ['result', 'end'], true) && $places !== [1, 2, 3, 4])) {
            $dfgBad++;
            break;
        }
    }
    if ($s === null || $s['phase'] !== 'end' || $s['game'] !== 5 || array_sum($s['points']) !== 31000) {
        $dfgBad++;
    }
}
check('CPU だけの対戦が最後まで進む', $dfgBad, 0);
echo "対戦の印とトースト\n";
require_once __DIR__ . '/../lib/versus.php';
$vsRow = static fn(int $room, string $phase, int $user, int $age) => ['room_id' => $room, 'phase' => $phase, 'user_id' => $user, 'age' => $age, 'name' => "u$user"];
$vs = ['daifugo' => versus_group([$vsRow(1, 'wait', 1, 40), $vsRow(1, 'wait', 2, 0), $vsRow(2, 'play', 3, 5), $vsRow(3, 'wait', 9, 31)], 4)];
check('いる人だけ・誰もいない部屋は除く', array_map(fn($r) => [$r['id'], $r['host'], $r['open']], $vs['daifugo']), [[1, 'u2', true], [2, 'u3', false]]);
check('印: 待機中を優先・対戦中・なし', [versus_marks($vs), versus_marks(['daifugo' => [$vs['daifugo'][1]]]), versus_marks(['daifugo' => []])], [['daifugo' => '待機中'], ['daifugo' => '対戦中'], []]);
check('トースト: ほかの人に出す', versus_waiting($vs, 5), [['key' => 'daifugo:1', 'url' => 'daifugo?room=1', 'text' => 'u2が大富豪で待機しています']]);
check('トースト: 自分の部屋・自分が対戦中は出さない', [versus_waiting($vs, 2), versus_waiting($vs, 3)], [[], []]);
check('満員の部屋には参加できない', versus_group([$vsRow(1, 'wait', 1, 0), $vsRow(1, 'wait', 2, 0)], 2)[0]['open'], false);
check('チャット: 前後の空白と改行・全角空白は空白1つ', versus_chat_text(" \nやあ\r\n　　よろしく\t　"), 'やあ よろしく');
check('チャット: 全角空白だけは送れない', versus_chat_text('　　'), null);
check('チャット: 100文字まで', [versus_chat_text(str_repeat('あ', 100)), versus_chat_text(str_repeat('あ', 101))], [str_repeat('あ', 100), null]);
check('チャット: 文字列以外・不正な UTF-8 は送れない', [versus_chat_text(1), versus_chat_text(['a']), versus_chat_text(null), versus_chat_text("\xff")], [null, null, null, null]);
check('チャット: 送れる場面はチャットがあるゲーム分ある', array_keys(VERSUS_CHAT_PHASES), array_values(array_diff(array_keys(VERSUS_GAMES), ['gakkiya', 'toon']))); // 楽器屋バイトとスプラトゥーンにはチャットが無い
$vsKeep = static fn(string $phase, int $age) => count(versus_group([$vsRow(1, $phase, 1, $age) + ['keep' => 600]], 4));
check('通知を受け取れる人の待機は10分（対戦中は30秒）', [$vsKeep('wait', 599), $vsKeep('wait', 601), $vsKeep('play', 31)], [1, 0, 0]);
$vsMine = static fn(string $phase, int $age, int $hidden, ?int $start = null) => versus_mine_shown(['phase' => $phase, 'age' => $age, 'keep' => 30, 'hidden' => $hidden, 'start' => $start], 1000000);
check('浮かせる待機中: 待機が切れたら出さない', [$vsMine('wait', 30, 0), $vsMine('wait', 31, 1)], [true, false]);
check('浮かせる待機中: 始まった対戦は、開くまで・10分まで', [$vsMine('play', 99, 1, 400001), $vsMine('play', 0, 0, 400001), $vsMine('play', 0, 1, 400000)], [true, false, false]);
$vsP = static fn(int $user, int $age, bool $hidden) => ['user_id' => $user, 'age' => $age, 'hidden' => $hidden];
check('通知の相手: 本人と見ている人は除く', versus_away_users([$vsP(1, 99, true), $vsP(2, 0, false), $vsP(3, 0, true), $vsP(4, 16, false), $vsP(5, 15, false)], 1), [3, 4]);
$g = ['turn' => 0] + dfg_start([1, 2, null, null], 1, DFG_RULES, 0);
$gone = [true, false, false, false];
check('大富豪: 離れた人も開始から60秒は待つ', [dfg_step($g, 59999, $gone), dfg_step($g, 60000, $gone) !== null], [null, true]);
$late = ['at' => 100000] + $g;
check('大富豪: 猶予のあとは 5 秒', [dfg_step($late, 104999, $gone), dfg_step($late, 105000, $gone) !== null], [null, true]);
unset($g['start']);
check('大富豪: start の無い部屋は今までどおり', [dfg_step($g, 4999, $gone), dfg_step($g, 5000, $gone) !== null], [null, true]);

require_once __DIR__ . '/../lib/cpu_match.php';
check('CPU戦の記録: 決めた形だけ受け付ける', [cpu_match_valid('toon', 'max', 'win', '52%-38%'), cpu_match_valid('daifugo', '', 'draw', '2位'), cpu_match_valid('toon', 'x', 'win', ''), cpu_match_valid('mines', '', 'win', ''), cpu_match_valid('reversi', '2', 'x', ''), cpu_match_valid('reversi', '2', 'lose', str_repeat('a', 31))], [true, true, false, false, false, false]);

require __DIR__ . '/solo_chord.php';
require __DIR__ . '/solo_reversi.php';
require __DIR__ . '/solo_reversi_vs.php';
require __DIR__ . '/solo_gakkiya.php';
require __DIR__ . '/solo_mines.php';
require __DIR__ . '/solo_casino.php';
require __DIR__ . '/solo_toon.php';
require __DIR__ . '/solo_crane.php';
require __DIR__ . '/solo_billiards.php';
require __DIR__ . '/solo_nanpure.php';
require __DIR__ . '/solo_pinball.php';
require __DIR__ . '/solo_quiz.php';
require __DIR__ . '/face.php';
require __DIR__ . '/instrument_favorite.php';
require __DIR__ . '/page_scripts.php';
require __DIR__ . '/page_help.php';

// 大富豪の途中終了（席は CPU が引き継ぐ）
require_once __DIR__ . '/../lib/daifugo.php';
$q = dfg_start([1, 2, null, null], 3, DFG_RULES, 0);
$n = dfg_quit($q, 0, 100);
check('途中終了: 席は CPU になり、手札と手番はそのまま', [$n['seats'], $n['hands'] === $q['hands'], $n['turn'] === $q['turn']], [[null, 2, null, null], true, true]);
$q = dfg_deal(['game' => 2, 'prev' => [4, 3, 2, 1]] + $q, 0); // 席0 = 大貧民、席1 = 貧民が人で、交換の番
$n = dfg_quit(dfg_quit($q, 0, 100), 1, 200);
check('途中終了: 交換を選んでいなくても対戦へ進む', [$q['phase'], $n['phase'], array_sum(array_map('count', $n['hands']))], ['swap', 'play', 54]);

echo "白本\n";
require_once __DIR__ . '/../lib/shirohon.php';
$ms = [];
foreach ([['斉藤弘汰', 2025, 'さいとうこうた'], ['垰田圭吾', 2025], ['日野佑香', 2026], ['村田侑斗', 2026], ['村田侑人', 2026], ['田中太郎', 2010], ['田中次郎', 2027]] as $i => [$n, $y]) {
    $ms[member_key($n)] = ['id' => $i + 1, 'name' => $n, 'year' => $y, 'kana' => $n === '斉藤弘汰' ? 'さいとうこうた' : '', 'bands' => 0];
}
$years = shirohon_years($ms, ['斉藤弘汰', '垰田圭吾', '日野佑香', '村田侑斗', '田中次郎', '田中次郎', '田中太郎']);
sort($years);
check('3学年 = 一致した部員に多い入部年度', array_slice($years, 0, 2), [2025, 2026]);
check('3学年そろわなければ絞らない', shirohon_years($ms, ['斉藤弘汰', '日野佑香']), []);
$years = [2025, 2026, 2027];
$r = static fn(string $n): array => shirohon_resolve($ms, $years, $n);
check('空白と異体字をそろえて当てる', $r('齋藤 弘汰'), ['齋藤 弘汰', 1, '']);
check('読み違い・ふりがなは補完する', [$r('垣田圭吾'), $r('さいとうこうた')], [['垰田圭吾', 2, '垣田圭吾'], ['斉藤弘汰', 1, 'さいとうこうた']]);
check('3学年の外の人は、中の近い人にする', $r('田中太郎'), ['田中次郎', 7, '田中太郎']);
check('同じ近さが2人・近い人がいなければ決めない', [$r('村田侑仁'), $r('わこちん')], [['村田侑仁', null, ''], ['わこちん', null, '']]);
$c = shirohon_clean(['kind' => 'ranking', 'name' => 'x', 'ranks' => [['category' => 'まじめ', 'rank' => 1, 'name' => 'A'], ['category' => 'まじめ', 'rank' => 1, 'name' => 'A'], ['category' => '', 'rank' => 1, 'name' => 'B'], ['category' => '癒し', 'rank' => 0, 'name' => 'C']]]);
check('読み取り結果の重複・欠けた行は捨てる', [$c['name'], count($c['ranks'])], ['', 1]);
$c = shirohon_clean(['kind' => 'ranking', 'ranks' => [['category' => 'ニコイチ', 'rank' => 1, 'name' => '山田太郎 & 佐藤花子']]]);
check('「A&B」は2人に分ける', array_column($c['ranks'], 'name'), ['山田太郎', '佐藤花子']);

echo $failed ?"\n{$failed} 件失敗\n" : "\nすべて成功\n";
exit($failed ? 1 : 0);
