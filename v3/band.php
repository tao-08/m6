<?php
/**
 * =====================================================================
 *  band.php?id=バンドID — バンド詳細（メンバー・セットリスト）
 * =====================================================================
 *  ライブページ（live.php）はタイムテーブルの一覧に集中させて、
 *  セットリストや「編集」ボタンはこのページに置く。ライブページのバンド名からここへ来る。
 *
 *  SQL は4回（どれも WHERE band_id = ? で1バンド分だけ）:
 *    1. バンド本体（+ 日程・ライブ・会場・アーティスト）
 *    2. メンバーと楽器（band_member）
 *    3. 曲（song）+ 紐付けた曲（track）+ 曲ごとのアーティスト（オムニバス用）
 *    4. 曲ごとの演奏者（song_performer）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/tracks.php';
require_once __DIR__ . '/lib/drive.php'; // バンドに紐付けた Google ドライブのファイル
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/comments.php';
require_once __DIR__ . '/lib/history.php'; // 「確認済み」を誰が押したかを変更履歴に残す
require_once __DIR__ . '/lib/attach_image.php'; // バンドの添付画像（最大10枚）
require_once __DIR__ . '/lib/tabs.php';
require_once __DIR__ . '/lib/youtube.php'; // YouTube が2本以上あるときの一覧（band_youtube_html） // 曲ごとの TAB 譜へのリンク（tab_song_key）
require_once __DIR__ . '/lib/audio_stream.php'; // audio_orig_size（音源は 160 に置き換えるので、data-size は元の大きさ）
require_once __DIR__ . '/lib/chapter_job.php'; // 解析中なら開いたときに待つ
$user = require_login();

$bandId = (int)($_GET['id'] ?? 0);
$pdo = db();

// ---- 1. バンド本体 ----
$st = $pdo->prepare('SELECT b.*, a.name AS artist_name, d.live_id, d.label, d.held_on, d.total_bands, d.order_unset, l.name AS live_name, l.fiscal_year, l.yt_title,
        v.name AS venue_name, d.venue_id
    FROM band b
    JOIN live_day d ON d.live_day_id = b.live_day_id
    JOIN live l ON l.live_id = d.live_id
    LEFT JOIN venue v ON v.venue_id = d.venue_id
    LEFT JOIN artist a ON a.artist_id = b.artist_id
    WHERE b.band_id = ?');
$st->execute([$bandId]);
$band = $st->fetch();
if (!$band) {
    not_found_page('バンドが見つかりません');
}
$liveUrl = 'live?id=' . (int)$band['live_id'] . '#day-' . (int)$band['live_day_id'];

comments_handle_post('band', $bandId, 'band?id=' . $bandId); // コメントの投稿・削除

// 🚩「楽器の確認」の「確認した」ボタン（ログインしていれば誰でも外せる）
if (is_post() && ($_POST['action'] ?? '') === 'checked') {
    verify_csrf();
    $pdo->beginTransaction();
    try {
        // 誰が確認済みにしたかを履歴に残す（間違い・いたずらでも、履歴から旗を元に戻せる）
        $op = change_begin($pdo, 'flag_check', '「' . $band['name'] . '」の確認依頼を確認済みにした', (int)$band['live_id']);
        change_capture($pdo, $op, 'band', $bandId);
        $pdo->prepare('UPDATE band SET needs_check = 0 WHERE band_id = ?')->execute([$bandId]);
        save_check_members($pdo, $bandId, 0, []); // 「誰について」も消す
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    flash('確認済みにしました');
    redirect('band?id=' . $bandId);
}

// 解析で入れたセトリ・チャプターの「確認済みにする」と、間違えたときの「未確認に戻す」（未確認はシャッフル再生に流さない。migrations/160）
if (is_post() && in_array($_POST['action'] ?? '', ['confirm_setlist', 'confirm_chapters', 'unconfirm_setlist', 'unconfirm_chapters'], true)) {
    verify_csrf();
    $key = (string)($_POST['key'] ?? '');
    $undo = str_starts_with($_POST['action'], 'un');
    if (str_ends_with($_POST['action'], '_setlist')) {
        $pdo->prepare('UPDATE band SET setlist_unconfirmed = ? WHERE band_id = ?')->execute([$undo ? 1 : 0, $bandId]);
    } elseif ($undo) { // チャプターのある音源だけ戻せる
        $pdo->prepare('INSERT IGNORE INTO band_audio_unconfirmed (band_id, audio_key) SELECT DISTINCT band_id, audio_key FROM band_audio_chapter WHERE band_id = ? AND audio_key = ?')->execute([$bandId, $key]);
    } else {
        $pdo->prepare('DELETE FROM band_audio_unconfirmed WHERE band_id = ? AND audio_key = ?')->execute([$bandId, $key]);
    }
    flash($undo ? '未確認に戻しました' : '確認済みにしました');
    redirect('band?id=' . $bandId . ($key !== '' ? '#ch-' . rawurlencode(str_replace(':', '-', $key)) : ''));
}

// トリ = その日程で出演順が一番うしろ。組数（COUNT）は「7/14」の分母に使う（MAX だと欠番があるとずれる）
//   総バンド数（live_day.total_bands）が入っていれば分母はそちら。登録済みが総バンド数に足りない日程は、
//   登録済みの最後が本当の最後ではないのでトリにしない。出演順が未確定（order_unset）の日程も同じ
$st = $pdo->prepare('SELECT MAX(play_order), COUNT(*) FROM band WHERE live_day_id = ?');
$st->execute([$band['live_day_id']]);
[$maxOrder, $registered] = $st->fetch(PDO::FETCH_NUM);
$bandCount = max((int)$registered, (int)$band['total_bands']);
$isLast = (int)$maxOrder === (int)$band['play_order'] && (int)$registered >= $bandCount && !$band['order_unset'];

// 「← 前のバンド / 次のバンド →」: 同じライブのバンドを live.php と同じ順（日程 → 出演順）に並べて、前後を取る
//   日程をまたぐ（1日目のトリの次 = 2日目の1番目）。1ライブ数十組なので全部取ってきて PHP で探す
$st = $pdo->prepare('SELECT b.band_id, b.name, d.label
    FROM band b JOIN live_day d ON d.live_day_id = b.live_day_id
    WHERE d.live_id = ?
    ORDER BY d.held_on IS NULL, d.held_on, d.live_day_id, b.play_order');
$st->execute([$band['live_id']]);
$siblings = $st->fetchAll();
$pos = array_search($bandId, array_map('intval', array_column($siblings, 'band_id')), true);
$prevBand = $pos !== false && $pos > 0 ? $siblings[$pos - 1] : null;
$nextBand = $pos !== false && $pos < count($siblings) - 1 ? $siblings[$pos + 1] : null;

// ---- 2. メンバー（楽器ごとにまとめる。live.php と同じ形） ----
$st = $pdo->prepare('SELECT bm.band_id, m.member_id, m.name, i.short_name, i.name AS instrument_name, i.sort_order
    FROM band_member bm
    JOIN member m ON m.member_id = bm.member_id
    JOIN instrument i ON i.instrument_id = bm.instrument_id
    WHERE bm.band_id = ?
    ORDER BY i.sort_order, m.name');
$st->execute([$bandId]);
$rows = $st->fetchAll();
$lineup = lineup_by_part($rows); // [並び順] = ['short' => 'Vo/Gt', 'title' => 'ギターボーカル', 'segments' => [Vo, Gt], 'members' => [...]]
$memberIds = array_map('intval', array_column($rows, 'member_id'));
$isMine = $user['member_id'] && in_array($user['member_id'], $memberIds, true);
$bandImages = attach_images($pdo, 'band', [$bandId])[$bandId] ?? [];

// ---- 3. 曲 ----
// オムニバスのときだけ曲ごとのアーティストを出す。song.artist_id が NULL = バンドのアーティストと同じ
$st = $pdo->prepare('SELECT s.song_id, s.track_no, s.title, s.is_se, s.video_no, s.artist_id, a.name AS artist_name,
        t.source, t.track_id, t.title AS track_title, t.artist_name AS track_artist, t.artwork_url, t.album_title, t.release_year
    FROM song s
    LEFT JOIN artist a ON a.artist_id = s.artist_id
    LEFT JOIN track t ON t.source = s.track_source AND t.track_id = s.track_id
    WHERE s.band_id = ?
    ORDER BY s.track_no');
$st->execute([$bandId]);
$songs = [];
foreach ($st as $s) {
    $songs[$s['song_id']] = $s + ['players' => []];
}
// 出演まで非公開（lib/repository.php の band_setlist_visibility）。隠すときは曲を空にして、曲数だけ覚えておく
$setlistVis = band_setlist_visibility($pdo, $bandId);
$hiddenSongCount = 0;
if ($setlistVis['hidden']) {
    $hiddenSongCount = count(array_filter($songs, static fn($s) => !$s['is_se']));
    $songs = []; // ここで空にしておけば、下の演奏者・ジャケット・試聴の処理にも曲名が流れない
}

// ---- 4. 曲ごとの演奏者 ----
$st = $pdo->prepare('SELECT sp.song_id, sp.member_id, m.name, i.short_name, i.sort_order FROM song_performer sp
    JOIN song s ON s.song_id = sp.song_id
    JOIN member m ON m.member_id = sp.member_id
    JOIN instrument i ON i.instrument_id = sp.instrument_id
    WHERE s.band_id = ?
    ORDER BY i.sort_order'); // 楽器の並び順（Vo が先頭）。下の song_notes で「Vo/Gt」の順に並べるため
$st->execute([$bandId]);
foreach ($st as $r) {
    $songs[$r['song_id']]['players'][(int)$r['member_id']][] = $r;
}

/**
 * 曲ごとの「いつもと違うところ」だけを短い文にする。書き方は「楽器. 名前」でそろえる（Gt. 山田。フライヤーと同じで、ピリオドが区切り）
 *
 * 「いつも」= そのバンドの曲の中で一番多い楽器の組み合わせ（最頻値）。
 *   例: 4曲中3曲 Gt、1曲だけ Key → その1曲にだけ「鈴木: Key」と出す。
 * band_member（バンドでの担当）と比べないのは、曲で持ち替えた楽器も band_member に足されるため
 * （Gt と Key の両方が担当になり、どの曲も「いつもと違う」になってしまう）。
 *
 * 弾きながらのコーラス（Gt + Cho）は、基本を Gt として比べ、コーラスした曲にだけ「Cho. 〇〇・〇〇」と書く。
 *   （Gt/Cho の曲と Gt だけの曲で「いつもと違う」にならないように、Cho を外してから比べる）
 *   Vo 以外の2人以上が全員コーラスした曲は「Cho. All」。
 * 同期音源（Prog）も同じ扱い: 他の楽器と一緒に出していれば Prog を外して比べ、出した曲にだけ「Prog. 〇〇」と書く。
 */
function song_notes(array $songs, array $lineup): array
{
    // そのパートの楽器を実際に弾いた人（Vo と Gt の両方のパートにいる人が、ボーカルだけの曲に「Gt.」と出ないように）
    $playedPart = static fn(array $sp, array $song): array => array_filter($sp['members'], static fn($name, $memberId) => !array_diff($sp['plays'], array_column($song['players'][$memberId] ?? [], 'short_name')), ARRAY_FILTER_USE_BOTH);
    $total = count(array_filter($songs, static fn($s) => !$s['is_se'])); // 曲数（SE 以外）
    $names = [];
    $support = []; // サポート（1曲だけ出た人）。ほかの曲に「不参加」と書かず、出た曲に「Gt. 〇〇（サポート）」と書く
    $shared = []; // 通常メンバーが2人以上いるパート（Vo/Gt を交代で）。「不参加」ではなく、その曲に出た人を書く
    $sharedIds = [];
    foreach ($lineup as $part) {
        $main = [];
        $everyone = []; // サポートも含む（弾いた人数を数えるため）
        $helpersOfPart = [];
        foreach ($part['members'] as $m) {
            $everyone[(int)$m['member_id']] = $m['name'];
            if ($m['support']) {
                $support[(int)$m['member_id']] = true;
                $helpersOfPart[(int)$m['member_id']] = $m['name'];
            } else {
                $names[(int)$m['member_id']] = $m['name'];
                $main[(int)$m['member_id']] = $m['name'];
            }
        }
        if (count($main) >= 2) {
            $sp = ['short' => $part['short'], 'members' => $main, 'plays' => part_play_shorts($part), 'helpers' => $helpersOfPart];
            // 「不参加」は、3曲以上のバンドで1曲だけ出なかった人だけ（1曲だけ出たサポートの逆）。
            //   2曲以上出ない人がいるパートは交代で担当しているので、その曲に出た人を書く
            $rotating = false;
            foreach ($main as $memberId => $name) {
                $missed = 0;
                foreach ($songs as $song) {
                    if (!$song['is_se'] && !isset($song['players'][$memberId])) {
                        $missed++;
                    }
                }
                $rotating = $rotating || $missed >= 2 || ($missed >= 1 && $total < 3);
            }
            if ($rotating) {
                $shared[] = $sp;
                $sharedIds += $main;
            }
        }
    }
    // メンバーごとに「楽器の組み合わせ → 何曲あったか」を数える
    $counts = [];
    $sets = [];
    $chorus = []; // [song_id][member_id] = 名前（その曲で弾きながらコーラスした人）
    $prog = [];   // [song_id][member_id] = 名前（その曲で他の楽器と一緒に同期音源を出した人）
    foreach ($songs as $songId => $song) {
        foreach ($song['players'] as $memberId => $rows) {
            $shorts = array_column($rows, 'short_name'); // 楽器の並び順で入っている（Vo/Gt）
            // Gt + Prog → Gt として数えて、同期音源は別に覚えておく（Prog だけの人はそのまま）。Gt/Cho/Prog でもコーラスを判定できるように先に外す
            if (!isset($support[$memberId]) && count($shorts) >= 2 && in_array('Prog', $shorts, true)) {
                $prog[$songId][$memberId] = $rows[0]['name'];
                $shorts = array_values(array_diff($shorts, ['Prog']));
            }
            // Gt + Cho → Gt として数えて、コーラスは別に覚えておく（ボーカルの人・Cho だけの人はそのまま）
            if (!isset($support[$memberId]) && chorus_host($shorts) !== null) {
                $chorus[$songId][$memberId] = $rows[0]['name'];
                $shorts = array_values(array_diff($shorts, ['Cho']));
            }
            $sets[$songId][$memberId] = implode('/', $shorts);
            $counts[$memberId][$sets[$songId][$memberId]] = ($counts[$memberId][$sets[$songId][$memberId]] ?? 0) + 1;
        }
    }
    // 2曲以上出て全部ちがう楽器（Gt・Key・Vn）の人は「いつもの楽器」が無い → null（1曲目も含めて全曲にメモを出す）
    $usual = array_map(static function ($c) {
        // 一番多い組み合わせ（同じ曲数で並んでいれば全部）
        $top = array_keys($c, max($c));
        // 並んだうち、ほかの全部に含まれる組み合わせがあればそれがいつも（Gt と Vo/Gt・Key と Vo/Key が半分ずつ
        // → Gt / Key がいつも。Vo/Gt・Vo/Key の曲にだけ書く。1曲ずつでも同じ）
        foreach ($top as $base) {
            $baseParts = explode('/', $base);
            $inAll = true;
            foreach ($top as $other) {
                if (array_diff($baseParts, explode('/', $other))) {
                    $inAll = false;
                    break;
                }
            }
            if ($inAll) {
                return $base;
            }
        }
        if (count($c) >= 2 && max($c) === 1) {
            return null;
        }
        return $top[0]; // 含む・含まれるの関係が無い（Gt と Key が半分ずつなど）→ 先に出てきたほう
    }, $counts);

    // 出た曲が半分未満の人は、欠けた曲の「不参加」ではなく、出た曲に「Key. 〇〇」と書く（書く回数が少ないほう）
    $rare = array_filter($counts, static fn($c) => array_sum($c) * 2 < $total);
    $notes = [];
    $anyPlayers = (bool)array_filter(array_column($songs, 'players'));
    $everPlayed = []; // 1曲も出ない登録メンバーは、曲ごとに「不参加」と書かない
    $rank = []; // 楽器 → 並び順
    foreach ($songs as $song) {
        $everPlayed += $song['players'];
        foreach ($song['players'] as $rows) {
            $rank += array_column($rows, 'sort_order', 'short_name');
        }
    }
    foreach ($songs as $songId => $song) {
        if ($song['is_se']) {
            $notes[$songId] = []; // SE に演奏者はいない（「不参加」を出さない）
            continue;
        }
        if (!$song['players']) {
            $notes[$songId] = $anyPlayers ? ['演奏者未登録'] : []; // 「全員不参加」と出さない
            continue;
        }
        // 楽器の表示は「コーラスを外した楽器 → [member_id => 名前]」に集める（Gt と Gt/Cho は同じ行。同じ人は1回だけ）
        $groups = [];
        $add = static function (string $set, array $labels) use (&$groups): void {
            $base = implode('/', array_diff(explode('/', $set), ['Cho'])) ?: 'Cho';
            $groups[$base] = ($groups[$base] ?? []) + $labels;
        };
        // 交代で担当するパート: 全員が出た曲も書く（空欄を「全員いつもどおり」の意味だけにするため）
        foreach ($shared as $sp) {
            $present = $playedPart($sp, $song);
            if ($present) {
                $labels = $present;
                foreach ($playedPart(['members' => $sp['helpers']] + $sp, $song) as $memberId => $name) {
                    $labels[$memberId] = $name . '（サポート）';
                }
                $add($sp['short'], $labels);
            }
        }
        foreach ($sets[$songId] ?? [] as $memberId => $set) {
            $name = $song['players'][$memberId][0]['name'];
            if (isset($support[$memberId])) {
                $add($set, [$memberId => $name . '（サポート）']);
            } elseif ((isset($rare[$memberId]) || (array_key_exists($memberId, $usual) && $set !== $usual[$memberId]))) {
                $add($set, [$memberId => $name]);
            }
        }
        // この曲で楽器を弾きながらコーラスした人（サポート含む）
        $sings = array_filter($song['players'], static fn($rows) => chorus_host(array_column($rows, 'short_name')) !== null);
        // Vo 以外（サポートを除く）の2人以上が全員コーラスしたら、名前を並べずに「Cho. All」
        $canChorus = array_filter($song['players'], static fn($rows, $memberId) => !isset($support[$memberId])
            && !in_array('Vo', array_column($rows, 'short_name'), true), ARRAY_FILTER_USE_BOTH);
        $all = count($canChorus) >= 2 && count($chorus[$songId] ?? []) === count($canChorus);
        $cho = ($groups['Cho'] ?? []) + ($chorus[$songId] ?? []);
        unset($groups['Cho']);
        // コーラスした人が1つの楽器の行に全員収まるなら、「Cho. All」にせず「Gt/Cho. A・B」
        foreach ($groups as $labels) {
            $all = $all && (array_diff_key($labels, $sings) || array_diff_key($chorus[$songId], $labels));
        }
        // 楽器の順（Vo → Gt → …）にそろえる。その後ろに Cho → Prog → 不参加
        uksort($groups, static fn($a, $b) => ($rank[strtok($a, '/')] ?? PHP_INT_MAX) <=> ($rank[strtok($b, '/')] ?? PHP_INT_MAX));
        $parts = [];
        foreach ($groups as $base => $labels) {
            // 全員がコーラスした行は「Gt/Cho. A・B」。一部だけなら「Gt. A・B」にして、コーラスは後ろの Cho に書く
            if (!$all && !array_diff_key($labels, $sings)) {
                $base .= '/Cho';
                $cho = array_diff_key($cho, $labels);
            } elseif (!$all) {
                $cho += array_map(static fn($rows) => $rows[0]['name'], array_intersect_key($sings, $labels));
            }
            usort($labels, static fn($a, $b) => str_ends_with($a, '（サポート）') <=> str_ends_with($b, '（サポート）')); // サポートは後ろ
            $parts[] = $base . '. ' . implode('・', $labels);
        }
        if ($all || $cho) {
            $parts[] = 'Cho. ' . ($all ? 'All' : implode('・', $cho));
        }
        if (isset($prog[$songId])) {
            $parts[] = 'Prog. ' . implode('・', $prog[$songId]);
        }
        $absent = array_intersect_key(array_diff_key($names, $song['players'], $sharedIds, $rare), $everPlayed);
        if ($absent) {
            $parts[] = implode('・', $absent) . 'は不参加';
        }
        $notes[$songId] = $parts; // 1つずつ <span> にして、すき間を空けて並べる（「、」でつながない）
    }
    return $notes;
}
$notes = song_notes($songs, $lineup);

// ---- 曲ごとの TAB 譜（tab.php）。SE 以外の全曲にリンクを出す（Spotify / iTunes に紐付けていない曲も）----
//   曲の「曲キー」は PHP で計算して、TAB がある曲だけ 1 回の SQL でまとめて調べる（アイコンを塗る）。
//   アーティストは曲ごとの指定（オムニバス）→ なければバンドのアーティスト。tab.php?song= の計算と同じにすること
$tabKeys = [];
$tabAllowed = tab_allowed(); // ログイン者だけ（lib/tabs.php の tab_allowed）
foreach ($tabAllowed ? $songs : [] as $songId => $s) {
    if (!$s['is_se']) {
        $tabKeys[$songId] = tab_song_key($s['source'], $s['track_id'], $s['artist_id'] ?? $band['artist_id'], $bandId, $s['title'], $s['artist_name'] ?? $band['artist_name']);
    }
}

// 紐付けた曲の「聴く」リンク。見ている人の音楽アプリに合わせる（member.php のアルバムと同じ考え方）
$viewerApp = member_music_app($pdo, $user['member_id']);
$trackKeys = [];
foreach ($songs as $s) {
    if ($s['source'] !== null) {
        $trackKeys[] = album_key($s['source'], $s['track_id']);
    }
}
$linkCache = track_link_cache_for($pdo, $viewerApp, $trackKeys);
// 30秒試聴（▶）の音源。覚えてある曲は URL を HTML に入れておく（押したらすぐ鳴る）。まだの曲は data-lookup を付けておき、
//   ページを開いたあとに assets/app_songs.js の setupPreview が裏で 1 曲ずつ api_track_preview.php で探す（押されたときも同じ API で探す）
$previewCache = track_preview_cache_for($pdo, $trackKeys);

// ---- 演奏したアーティストをマイアルバムに入れているメンバー（artist.php と同じ部品。lib/albums.php） ----
//   ふつうはバンドのアーティスト1組。オムニバスなら曲ごとのアーティスト全部
$omnibus = $band['is_omnibus'] ? (omnibus_artists_by_band($pdo, [$bandId])[$bandId] ?? []) : [];
$fanArtists = $omnibus ? array_column($omnibus, 'name', 'artist_id')
    : ($band['artist_id'] !== null ? [(int)$band['artist_id'] => $band['artist_name']] : []);
$fans = fan_albums($pdo, array_keys($fanArtists));

render_header($band['name'], 'lives');
?>
<nav class="crumbs"><a href="./">ライブ</a><span>/</span><a href="<?= h($liveUrl) ?>"><?= h($band['live_name']) ?></a></nav>
<section class="hero">
    <div>
        <div class="band-title">
            <h1 class="display"><?= h($band['name']) ?></h1>
            <?= like_button($bandId, band_likes($pdo, [$bandId], (int)$user['user_id'])[$bandId] ?? null, 'like--lg no-print') ?>
        </div>
        <p class="band-meta">
            <?php if ($band['held_on']): ?><span><?= icon('event') ?> <?= h(fmt_date($band['held_on'])) ?></span><?php endif; ?>
            <a class="band-meta__live" href="<?= h($liveUrl) ?>"><?= h($band['live_name']) ?></a>
            <?php if ($band['label']): ?><span><?= h($band['label']) ?></span><?php endif; ?>
            <span class="band-meta__order" title="出演順"><?= (int)$band['play_order'] ?>/<?= (int)$bandCount ?></span>
            <?php if ($band['venue_name']): ?><span><?= icon('location_on') ?> <a href="venue?id=<?= (int)$band['venue_id'] ?>"><?= h($band['venue_name']) ?></a></span><?php endif; ?>
        </p>
        <p class="band-tags">
            <?php if ($isLast): ?><span class="tag tag--tori" aria-label="トリ" title="トリ">🐔</span><?php endif; ?>
            <?php if (band_mix_ids($pdo, [$bandId])): ?><?= mix_tag() ?><?php endif; ?>
            <?php if ($isMine): ?><span class="tag tag--mine">出演</span><?php endif; ?>
            <?= upcoming_tag($band['held_on']) ?>
            <?= band_artist_links($band, $band['is_omnibus'] ? omnibus_artists_by_band($pdo, [(int)$band['band_id']]) : []) // オムニバスなら曲のアーティストを全部 ?>
        </p>
    </div>
    <div class="hero__actions no-print">
        <?php if ($bandImages): // 追加・削除はバンド編集画面（band_edit.php）。サムネイルは編集ボタンの上 ?>
            <div class="hero__thumbs"><?= attach_thumbs_html('band', $bandImages) ?></div>
        <?php endif; ?>
        <?php $ytUrls = band_video_urls($pdo, [$band])[$bandId] ?? []; // 表示の前にもう一度チェック（DB を直接いじられても変なリンクを出さない） ?>
        <?= band_youtube_html($ytUrls, count($ytUrls) > 1 ? youtube_titles($pdo, $ytUrls) : [], 'band', 'btn btn--sm btn--youtube', 'YouTube で見る') ?>
        <?php
        // ライブ動画のフォーム（Google フォーム）をバンド ID 入りで開く。送った動画は scripts/yt_pipeline.py が YouTube に上げてここに貼る
        //   値は「ID バンド名」（名前は送る人の確認用。読むのは先頭の数字だけ）。出すのは本番の日から
        //   title_entry・desc_entry があれば、動画タイトルに「9月 バンド名」、概要欄にセトリ（「1. 曲名」。SE は除く）を入れておく（送る人が直せる）
        $ytForm = config('yt_upload') ?? [];
        $ytPrefill = ['usp' => 'pp_url', ($ytForm['band_entry'] ?? '') => $bandId . ' ' . $band['name']];
        if (($ytForm['title_entry'] ?? '') !== '') {
            $ytPrefill[$ytForm['title_entry']] = live_yt_title($band['yt_title'], $band['live_name']) . ' ' . $band['name'];
        }
        $ytSetlist = array_column(array_filter($songs, static fn($s) => !$s['is_se']), 'title');
        if (($ytForm['desc_entry'] ?? '') !== '' && $ytSetlist) {
            $ytPrefill[$ytForm['desc_entry']] = implode("\n", array_map(static fn($i, $t) => ($i + 1) . '. ' . $t, array_keys($ytSetlist), $ytSetlist));
        }
        ?>
        <?php if (($ytForm['form_url'] ?? '') !== '' && ($ytForm['band_entry'] ?? '') !== '' && ($band['held_on'] === null || $band['held_on'] <= date('Y-m-d'))): ?>
            <a class="btn btn--sm" href="<?= h($ytForm['form_url'] . '?' . http_build_query($ytPrefill)) ?>" target="_blank" rel="noopener"<?= $ytUrls ? ' data-confirm="アップロード済みの動画があります。追加でアップロードしますか？"' : '' ?>><?= icon('upload') ?> 動画をアップロード</a>
        <?php endif; ?>
        <a class="btn btn--sm" href="band_edit?id=<?= $bandId ?>"><?= icon('edit') ?> バンドを編集</a>
        <a class="btn btn--sm" href="songs_edit?band=<?= $bandId ?>"><?= icon('queue_music') ?> セットリストを<?= $songs ? '編集' : '登録' ?></a>
        <?php
        // YouTube のチャプター（video_chapters.php）は MP3 の無い動画だけ。MP3 があればファイルのカードで編集する。セトリを編集できる人だけ
        $ytNoMp3 = $setlistVis['hidden'] ? null : array_key_first(array_filter($ytUrls, static fn($u) => ($v = youtube_video_id($u)) !== null && band_video_mp3($bandId, $v) === null));
        ?>
        <?php if ($ytNoMp3 !== null): ?>
            <a class="btn btn--sm" href="video_chapters?band=<?= $bandId ?>&amp;v=<?= (int)$ytNoMp3 ?>"><?= icon('view_timeline') ?> チャプター編集</a>
        <?php endif; ?>
        <?php
        // 会場の PDF にバンド名・メンバー・セットリストを書き込む（setting_sheet.php）。
        //   出すのは、本番当日まで（開催日が今日以降）。本番の翌日からは終わったライブのシートは作らないので消す
        //   held_on は 'YYYY-MM-DD' の文字列。同じ形の文字列どうしなら、>= で日付の前後を比べられる
        //   （songs_edit.php の $canPrivate と同じ「当日までが対象」の条件）
        ?>
        <?php if ($band['held_on'] !== null && $band['held_on'] >= date('Y-m-d')): ?>
            <a class="btn btn--sm" href="setting_sheet?band=<?= $bandId ?>"><?= icon('description') ?> セッティングシート作成</a>
        <?php endif; ?>
    </div>
</section>

<?php if ($band['needs_check']): $checkWho = load_check_members($pdo, $bandId); ?>
    <!-- 🚩 取り込みで「楽器があやしい」と印が付いたバンド。直したら「確認した」で外す（バンド編集で保存しても外れる） -->
    <form method="post" class="flash flash--warn check-flag no-print">
        <?= csrf_field() ?>
        <input type="hidden" name="action" value="checked">
        <div class="check-flag__text">
            <p><?= icon('flag', 'icon--fill flag-icon') ?> 登録情報の確認依頼が届いています</p>
            <div class="chip-list chip-list--sm">
                <?php foreach (check_reason_labels((int)$band['needs_check']) as $text): ?><span class="chip chip--warn"><?= h($text) ?></span><?php endforeach; ?>
                <?php foreach ($checkWho as $id => $name): ?><span class="chip<?= (int)$id === (int)$user['member_id'] ? ' chip--me' : '' ?>"><?= icon('person') ?><?= h($name) ?></span><?php endforeach; ?>
            </div>
        </div>
        <button class="btn btn--sm" type="submit">確認済み</button>
    </form>
<?php endif; ?>

<section class="card band-section">
    <h2 class="section-title section-title--card">メンバー<?php if ($memberIds): ?> <small class="muted"><?= count(array_unique($memberIds)) ?>人</small><?php endif; ?></h2>
    <?php if ($lineup): ?>
        <?= lineup_html($lineup, $user['member_id']) // サポート（1曲だけ出た人）は最後の「サポート」枠 ?>
    <?php else: ?>
        <p class="muted small">メンバー未登録</p>
    <?php endif; ?>
    <?php if ($band['note']): ?><p class="band-note"><?= icon('sticky_note_2') ?> <?= h($band['note']) ?></p><?php endif; ?>
</section>

<section class="card band-section">
    <?php // 曲が未登録のときは band.song_count（タイムテーブルの曲数）を「予定」として出す。登録済みの曲数と混ぜない ?>
    <h2 class="section-title section-title--card">セットリスト <small class="muted"><?= $songs ? count(array_filter($songs, static fn($s) => !$s['is_se'])) . '曲' : ($hiddenSongCount ? $hiddenSongCount . '曲' : '') ?></small>
        <?php if ($setlistVis['pending']): ?><span class="tag" title="出演まで非公開"><?= icon('lock') ?> 非公開</span><?php endif; ?>
        <?php if ($songs): ?><?= confirm_button_html('confirm_setlist', '', (bool)$band['setlist_unconfirmed']) ?><?php endif; ?></h2>
    <?php if ($setlistVis['pending'] && !$setlistVis['hidden'] && $songs): // メンバー・管理者には見えている。いつ公開されるかを案内 ?>
        <p class="muted small"><?= icon('lock') ?> <?= $setlistVis['open_at'] ? h(fmt_datetime($setlistVis['open_at'])) . ' に公開されます。' : '公開する時刻が決まっていません（出演日が未登録）。' ?>メンバーと管理者だけに見えています。</p>
    <?php endif; ?>
    <?php if ($setlistVis['hidden']): ?>
        <!-- 非公開中: 曲名は出さない。登録済みかどうか（✓）と曲数だけ -->
        <p class="setlist-locked"><?= icon('lock') ?> セットリストは出演まで非公開です<?php if ($hiddenSongCount): ?>（<?= icon('check') ?> 登録済み <?= $hiddenSongCount ?>曲）<?php endif; ?></p>
        <?php if ($setlistVis['open_at']): ?><p class="muted small"><?= h(fmt_datetime($setlistVis['open_at'])) ?> ごろ公開されます</p><?php endif; ?>
    <?php elseif ($songs): ?>
        <?php if ($trackKeys): // 紐付けた曲が1曲でもあるときだけ（ジャケットも ▶ も、紐付けた曲にしか出ないので） ?>
            <p class="setlist-hint muted small no-print">ジャケットを押すとアルバムの詳細が開き、 <?= icon('play_circle') ?> で試聴できます。</p>
        <?php endif; ?>
        <div class="setlist"><ol>
            <?php $songNo = 0; // SE は番号を振らない（曲だけ 1, 2, 3...）
            foreach ($songs as $songId => $song):
                $isSe = (bool)$song['is_se'];
                if (!$isSe) {
                    $songNo++;
                }
                // オムニバスのときだけ、曲名の横にその曲のアーティスト（曲に付いていなければ出さない）
                $songArtist = $band['is_omnibus'] && !$isSe ? $song['artist_name'] : null;
                if ($isSe && $song['track_artist'] !== null) {
                    // SE: 紐付けた曲のアーティストがバンドのアーティストと違うときだけ、SE名の下に出す
                    $norm = static fn(string $n): string => mb_strtolower(trim($n));
                    $bandArtist = (string)($band['artist_name'] ?? $band['name']);
                    if ($norm($song['track_artist']) !== $norm($bandArtist)) {
                        $songArtist = $song['track_artist'];
                    }
                }
                // 曲名の下にアーティスト（縦に2段）。▶ はこの2段の右に来る
                //   曲名は楽曲データベースへのリンク（TAB 譜と同じ条件 = $tabKeys がある曲だけ。SE は無し）
                $nameHtml = isset($tabKeys[$songId])
                    ? '<a class="setlist__name" href="songs?open=' . h(rawurlencode($tabKeys[$songId])) . '">' . h($song['title']) . '</a>'
                    : '<span class="setlist__name">' . h($song['title']) . '</span>';
                $songText = $songArtist
                    ? '<span class="setlist__text">' . $nameHtml . '<span class="setlist__artist">' . h($songArtist) . '</span></span>'
                    : $nameHtml; // .setlist__name: 折り返したら少し小さくする（app_ui.js の setupSetlistNames） ?>
                <li<?= $isSe ? ' class="setlist__se"' : ' value="' . $songNo . '"' ?>>
                    <?php if ($song['source'] !== null):
                        // 紐付けた曲: 曲名はただの文字。ジャケットにマウスを乗せると音楽アプリのアイコンが重なって出て、押すと聴ける
                        $k = album_key($song['source'], $song['track_id']);
                        $track = ['source' => $song['source'], 'track_id' => $song['track_id'], 'title' => $song['track_title'], 'artist_name' => $song['track_artist']];
                        $listenApp = listen_app($viewerApp, $song['source']); ?>
                        <span class="setlist__song"><span class="setlist__artwrap"><img class="setlist__art" src="<?= h(preg_replace('/\d+x\d+bb/', '300x300bb', (string)$song['artwork_url'])) // 56px 表示だが、高解像度の画面でぼやけないよう 300px 版 ?>" alt="" loading="lazy" width="56" height="56"><button type="button" class="setlist__listen" aria-haspopup="dialog" aria-label="<?= h($song['title']) ?> の詳細" title="詳細"<?= album_open_attrs((string)($song['album_title'] ?? $song['track_title']), $song['release_year'] ? (int)$song['release_year'] : null, $song['artwork_url'], $listenApp, track_listen_url($viewerApp, $track, array_key_exists($k, $linkCache) ? $linkCache[$k] : false), (string)$song['track_artist']) ?>><?= icon('info') ?></button></span><?= $songText ?></span>
                        <?php if (!array_key_exists($k, $previewCache) || $previewCache[$k] !== null): // 「試聴が無かった」と覚えてある曲には出さない ?>
                            <button type="button" class="setlist__play no-print" data-preview="<?= h($k) ?>"<?php if (isset($previewCache[$k])): ?> data-preview-url="<?= h($previewCache[$k]) ?>"<?php elseif (!array_key_exists($k, $previewCache)): ?> data-lookup<?php endif; ?> aria-label="<?= h($song['title']) ?> を30秒試聴" title="30秒試聴"><?= icon('play_arrow', 'icon--fill') ?></button>
                        <?php endif; ?>
                    <?php else: ?>
                        <span class="setlist__song"><span class="setlist__art setlist__art--none"><?= icon('music_note') ?></span><?= $songText ?></span>
                    <?php endif; ?>
                    <?php if ($notes[$songId]): ?><span class="setlist__who"><?php foreach ($notes[$songId] as $note): ?><span class="setlist__note<?= str_ends_with($note, 'は不参加') || $note === '演奏者未登録' ? ' setlist__note--sub' : '' ?>"><?= h($note) ?></span><?php endforeach; ?></span><?php endif; ?>
                </li>
            <?php endforeach; ?>
        </ol></div>
    <?php else: ?>
        <p class="muted">まだ曲が登録されていません</p>
        <p class="no-print"><a class="btn btn--ghost btn--sm" href="songs_edit?band=<?= $bandId ?>"><?= icon('queue_music') ?> セットリストを登録</a></p>
    <?php endif; ?>
</section>

<?php $driveFiles = drive_load_files($pdo, [$bandId])[$bandId] ?? []; ?>
<?php $bandAudios = attach_images($pdo, 'band_audio', [$bandId])[$bandId] ?? []; ?>
<?php if ($driveFiles || $bandAudios): ?>
    <?php
    drive_backfill_sizes($pdo, $bandId, $driveFiles); // 容量が分からない音源は、ここで1回だけドライブに聞く
    // チャプター: 音源ごとの印と、曲の番号に当てるセットリストの曲名（SE 以外・セトリ順。非公開で隠すときは空）と SE 名
    $audioChapters = audio_chapters($pdo, $bandId);
    $chapterSongs = array_column(array_filter($songs, static fn($s) => !$s['is_se']), 'title');
    $chapterSes = array_column(array_filter($songs, static fn($s) => $s['is_se']), 'title');
    $seBefore = chapter_se_before($songs);
    $st = $pdo->prepare('SELECT audio_key FROM band_audio_unconfirmed WHERE band_id = ?');
    $st->execute([$bandId]);
    $unconfirmed = array_flip($st->fetchAll(PDO::FETCH_COLUMN));
    // YouTube の区分の音源は、動画のチャプター（'y:動画ID'）を共有する。曲・SE はその動画の分だけ（video_chapters.php と同じ）
    $ytNos = []; // 動画 ID => 何本目
    foreach ($ytUrls as $i => $u) {
        if (($v = youtube_video_id($u)) !== null) {
            $ytNos[$v] ??= $i;
        }
    }
    $chapterCtx = static function (string $key, ?string $vid) use ($bandId, $audioChapters, $chapterSongs, $chapterSes, $seBefore, $songs, $ytNos, $ytUrls, $unconfirmed): array {
        $ctx = ['band_id' => $bandId, 'key' => $key, 'chapters' => $audioChapters[$key] ?? [], 'songs' => $chapterSongs, 'ses' => $chapterSes, 'se_before' => $seBefore];
        if ($vid !== null && isset($ytNos[$vid])) {
            $no = $ytNos[$vid];
            $mine = array_filter($songs, static fn($s) => count($ytUrls) < 2 || (int)$s['video_no'] === $no);
            $ctx = ['key' => $key = 'y:' . $vid, 'chapters' => $audioChapters[$key] ?? [], 'songs' => array_column(video_chapter_songs($mine, $no, count($ytUrls)), 'title'),
                'ses' => array_column(array_filter($mine, static fn($s) => $s['is_se']), 'title'), 'se_before' => chapter_se_before($mine), 'video' => $vid] + $ctx;
        }
        return $ctx + ['unconfirmed' => $ctx['chapters'] ? isset($unconfirmed[$ctx['key']]) : null,'job' => chapter_job_get(chapter_job_id($ctx['key'])), 'editing' => ($_GET['chap'] ?? '') === $ctx['key']]; // ライブ音源の編集状況から開くと編集モード
    };
    ?>
    <!-- ファイル（セットリストの下）: 直接置いた MP3 → ドライブの音源 → そのほか。音源はチャプターを付けられるプレーヤー。バンドのページは1組だけなので最初から並べる（iframe・画像は loading="lazy" で画面に近づいてから読み込む） -->
    <section class="card band-section no-print">
        <h2 class="section-title section-title--card">ファイル <small class="muted"><?= count($driveFiles) + count($bandAudios) ?></small></h2>
        <?php foreach ($bandAudios as $a): ?>
            <?php $path = LIVE_IMAGE_DIR . '/' . live_file_disk_name((string)$a['file_name']); ?>
            <?= audio_player_html('attach_image?k=band_audio&id=' . (int)$a['image_id'], $a['title'] !== '' ? $a['title'] : 'MP3',
                is_file($path) ? audio_orig_size($path) : null, $chapterCtx('a:' . (int)$a['image_id'], $a['video_id']) + ['mix' => $a['video_id'] === null]) ?>
        <?php endforeach; ?>
        <?php foreach ($driveFiles as $f): ?>
            <?php if (str_starts_with((string)$f['mime_type'], 'audio/') && drive_id_valid((string)$f['file_id'])): ?>
                <?= audio_player_html('drive_audio?band=' . $bandId . '&f=' . rawurlencode((string)$f['file_id']), drive_file_title($f),
                    $f['size'] ? (int)$f['size'] : null, $chapterCtx('d:' . $f['file_id'], $f['video_id']) + ['mix' => (bool)$f['is_mix']]) ?>
            <?php endif; ?>
        <?php endforeach; ?>
        <?php $driveRest = drive_files_html($driveFiles, true); ?>
        <?php if ($driveRest !== ''): ?><div class="drive-panel"><?= $driveRest ?></div><?php endif; ?>
    </section>
<?php endif; ?>

<?= fan_albums_html($fans, 'マイアルバムに入れているメンバー', $viewerApp, count($fanArtists) > 1) // 見出しはアーティストページと同じ。何組もいるとき（オムニバス）はアーティスト名も ?>

<?php comments_render('band', $bandId, $user); ?>

<?php if ($prevBand || $nextBand): ?>
    <!-- 前後のバンド。日程が変わるときは「2日目」などを名前の上に出す -->
    <nav class="band-pager no-print" aria-label="前後のバンド">
        <?php foreach ([['prev', $prevBand, 'chevron_left', '前のバンド'], ['next', $nextBand, 'chevron_right', '次のバンド']] as [$dir, $b, $arrow, $label]): ?>
            <?php if ($b): ?>
                <a class="band-pager__link band-pager__link--<?= $dir ?>" href="band?id=<?= (int)$b['band_id'] ?>" rel="<?= $dir ?>">
                    <?= icon($arrow) ?>
                    <span class="band-pager__text">
                        <span class="band-pager__label"><?= $label ?><?= $b['label'] !== $band['label'] && $b['label'] ? '（' . h($b['label']) . '）' : '' ?></span>
                        <span class="band-pager__name"><?= h($b['name']) ?></span>
                    </span>
                </a>
            <?php else: ?>
                <span></span>
            <?php endif; ?>
        <?php endforeach; ?>
    </nav>
<?php endif; ?>
<?php render_footer();
