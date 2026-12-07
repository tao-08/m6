<?php
/**
 * =====================================================================
 *  artist.php?id=アーティストID — そのアーティストをコピーしたバンドの歴代一覧
 * =====================================================================
 *  artist テーブルを分けたから作れるページ（v3 で追加）。
 *  「ヨルシカ（安田）」「ヨルシカ（八木）」も artist_id が同じなので、WHERE 1つで全部出る。
 *  バンド名の文字列で LIKE 検索するより正確（「ヨルシカ」を含む別称のバンドを拾わない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/history.php'; // 変更履歴（lib/history_master.php）
require_once __DIR__ . '/lib/albums.php';
require_once __DIR__ . '/lib/claude.php';
require_once __DIR__ . '/lib/tracks.php'; // song_version_rank（メインの版の選び方）
require_once __DIR__ . '/lib/tabs.php'; // 曲名から楽曲データベースへ（tab_song_key）
$user = require_login();

$pdo = db();
$artistId = (int)($_GET['id'] ?? 0);
$st = $pdo->prepare('SELECT * FROM artist WHERE artist_id = ?');
$st->execute([$artistId]);
$artist = $st->fetch();
if (!$artist) {
    error_page(404, 'アーティストが見つかりません');
}

// このアーティストのバンド（数え方は lib/bootstrap.php の artist_plays_sql()。一覧・集計・検索と同じ）
//   ふつうのバンド    : band.artist_id がこのアーティスト
//   オムニバスのバンド: band.artist_id は見ない。セットリストにこのアーティストの曲（song.artist_id）が1曲でもあれば入る
//     2曲やっていてもバンドは1回だけ（= 1回コピーした、と数える）
$bandWhere = 'b.band_id IN (SELECT p.band_id FROM (' . artist_plays_sql() . ') p WHERE p.artist_id = ?)';
$st = $pdo->prepare('SELECT b.band_id, b.name, d.live_day_id, d.label, d.held_on, l.live_id, l.fiscal_year, l.name AS live_name
    FROM band b
    JOIN live_day d ON d.live_day_id = b.live_day_id
    JOIN live l ON l.live_id = d.live_id
    WHERE ' . $bandWhere . '
    ORDER BY d.held_on DESC, l.fiscal_year DESC');
$st->execute([$artistId]);
$bands = $st->fetchAll();

// メンバー: バンドごとに「楽器ラベル + 名前」を1人1行（楽器の並び順 → 名前順。member_lineups_by_band）
$st = $pdo->prepare('SELECT bm.band_id, m.member_id, m.name, i.short_name, i.name AS instrument_name, i.sort_order
    FROM band b
    JOIN band_member bm ON bm.band_id = b.band_id
    JOIN member m ON m.member_id = bm.member_id
    JOIN instrument i ON i.instrument_id = bm.instrument_id
    WHERE ' . $bandWhere . '
    ORDER BY i.sort_order, m.name');
$st->execute([$artistId]);
$lineups = member_lineups_by_band($st);
// よく演奏するメンバーの名前の右の「Gt × 3」: 同じ行をもう一度読み、1パート1行（Vo と Gt は「Vo/Gt」）にして人ごとに数える（member.php のよく組むメンバーと同じ）
//   Gt/Cho は Gt として数える（Cho はコーラスだけで出たときだけ数える）
$st->execute([$artistId]);
$playerParts = []; // [member_id] = [パート, ...]
foreach (lineup_parts_by_band($st, true, 'drop') as $p) {
    $playerParts[(int)$p['member_id']][] = $p;
}
$playerTally = array_map(static fn($parts) => sort_tally_by_count(tally_parts($parts)), $playerParts);

// よく演奏するメンバー（上位15位）: このアーティストのバンドに何回入っていたか（同じバンドで2パートやっても1回）。
//   最初は上位5人だけ見せて、残りは「さらに表示」（member.php のよく組むメンバーと同じ JS: setupPartnerBox）
$st = $pdo->prepare('SELECT m.member_id, m.name, COUNT(DISTINCT b.band_id) AS n
    FROM band b
    JOIN band_member bm ON bm.band_id = b.band_id
    JOIN member m ON m.member_id = bm.member_id
    WHERE ' . $bandWhere . '
    GROUP BY m.member_id
    ORDER BY n DESC, m.name
    LIMIT 15');
$st->execute([$artistId]);
$topPlayers = $st->fetchAll();

// セットリスト: バンドごとに曲順で全曲。オムニバスのバンドでは、別のアーティストの曲をグレーで目立たなくする（other）
$setlists = []; // [band_id] = [['title' => 曲名, 'other' => 別のアーティストの曲か], ...]
$st = $pdo->prepare('SELECT s.band_id, s.title, s.is_se, (b.is_omnibus = 1 AND NOT COALESCE(s.artist_id = ?, 0)) AS other,
        s.track_source, s.track_id, COALESCE(s.artist_id, b.artist_id) AS key_artist_id, ka.name AS key_artist_name
    FROM band b
    JOIN song s ON s.band_id = b.band_id
    LEFT JOIN artist ka ON ka.artist_id = COALESCE(s.artist_id, b.artist_id) -- 曲キーの計算用（band.php と同じ決め方）
    WHERE ' . $bandWhere . '
      AND NOT ' . setlist_hidden_sql('b') . ' -- 出演まで非公開のバンドの曲は出さない（lib/repository.php）
    ORDER BY s.track_no');
$st->execute([$artistId, $artistId]);
foreach ($st as $s) {
    $setlists[(int)$s['band_id']][] = ['title' => $s['title'], 'other' => (bool)$s['other'], 'se' => (bool)$s['is_se'],
        'key' => tab_allowed() && !$s['is_se'] ? tab_song_key($s['track_source'], $s['track_id'], $s['key_artist_id'] === null ? null : (int)$s['key_artist_id'], (int)$s['band_id'], $s['title'], $s['key_artist_name']) : null];
}

// よく演奏される曲（上位15位）: 曲名ごとに何バンドが演奏したか。オムニバスのバンドはこのアーティストの曲だけ数える
$st = $pdo->prepare('SELECT s.title, COUNT(DISTINCT b.band_id) AS n
    FROM band b
    JOIN song s ON s.band_id = b.band_id
    WHERE ' . $bandWhere . '
      AND s.is_se = 0
      AND (b.is_omnibus = 0 OR s.artist_id = ?)
      AND NOT ' . setlist_hidden_sql('b') . '
    GROUP BY s.title
    ORDER BY n DESC, s.title
    LIMIT 15');
$st->execute([$artistId, $artistId]);
$topSongs = $st->fetchAll();

// ジャケット: 曲名ごとに、紐付いた版の中から楽曲データベースと同じ基準のメイン（song_version_rank → 発売年が古い）を選ぶ
//   同じ行から楽曲データベースへのリンク用の曲キーも決める（セットリストの曲名リンクと同じ tab_song_key）
$topArt = [];  // 曲名 => artwork_url
$topKey = [];  // 曲名 => 曲キー（tab_allowed() でないときは空）
if ($topSongs) {
    $titles = array_column($topSongs, 'title');
    $st = $pdo->prepare('SELECT s.title, s.band_id, s.track_source, s.track_id, COALESCE(s.artist_id, b.artist_id) AS key_artist_id, ka.name AS key_artist_name,
            t.artwork_url, t.album_title, t.release_year
        FROM band b
        JOIN song s ON s.band_id = b.band_id
        LEFT JOIN artist ka ON ka.artist_id = COALESCE(s.artist_id, b.artist_id)
        LEFT JOIN track t ON t.source = s.track_source AND t.track_id = s.track_id
        WHERE ' . $bandWhere . '
          AND s.is_se = 0
          AND (b.is_omnibus = 0 OR s.artist_id = ?)
          AND NOT ' . setlist_hidden_sql('b') . '
          AND s.title IN (' . implode(',', array_fill(0, count($titles), '?')) . ')');
    $st->execute([$artistId, $artistId, ...$titles]);
    $best = [];
    foreach ($st as $r) {
        $art = is_string($r['artwork_url']) && str_starts_with($r['artwork_url'], 'https://') ? $r['artwork_url'] : null;
        $score = [$art === null, song_version_rank($r['album_title'], $r['title'], $artist['name']), $r['release_year'] === null, (int)$r['release_year']];
        if (!isset($best[$r['title']]) || $score < $best[$r['title']]) {
            $best[$r['title']] = $score;
            $topArt[$r['title']] = $art;
            if (tab_allowed()) {
                $topKey[$r['title']] = tab_song_key($r['track_source'], $r['track_id'], $r['key_artist_id'] === null ? null : (int)$r['key_artist_id'],
                    (int)$r['band_id'], $r['title'], $r['key_artist_name']);
            }
        }
    }
}

// 管理者はアーティスト名を直せる（表記ゆれで2つできたときは名前をそろえれば…ではなく、下の統合を使う）
$others = [];
if (is_admin()) {
    if (is_post()) {
        verify_csrf();
        $action = $_POST['action'] ?? '';
        if ($action === 'rename') {
            $name = trim((string)($_POST['name'] ?? ''));
            $kana = trim((string)($_POST['name_kana'] ?? ''));
            $st = $pdo->prepare('SELECT 1 FROM artist WHERE name = ? AND artist_id <> ?');
            $st->execute([$name, $artistId]);
            if ($name === '' || mb_strlen($name) > 100 || $st->fetchColumn()) {
                flash('名前が空か、同じ名前のアーティストが既にあります（その場合は統合してください）', 'error');
            } elseif (mb_strlen($kana) > 100) {
                flash('ふりがなは100文字以内にしてください', 'error');
            } else {
                if ($name !== $artist['name'] || $kana !== (string)($artist['name_kana'] ?? '')) {
                    change_master_begin($pdo, 'artist', "アーティスト「{$artist['name']}」を変更", [$artistId], false, true);
                }
                // ふりがなは空なら NULL（member_edit.php と同じ）
                $pdo->prepare('UPDATE artist SET name = ?, name_kana = ? WHERE artist_id = ?')
                    ->execute([$name, $kana !== '' ? $kana : null, $artistId]);
                flash('アーティスト名・ふりがなを変更しました');
            }
        } elseif ($action === 'merge') {
            // このアーティストを、別のアーティストに付け替えてから消す（lib/repository.php の merge_artist）
            // 統合先は名前で入力する（候補から選ぶ）。名前がぴったり一致するアーティストだけ受け付ける
            $st = $pdo->prepare('SELECT artist_id FROM artist WHERE name = ?');
            $st->execute([trim((string)($_POST['to_name'] ?? ''))]);
            $to = (int)$st->fetchColumn(); // 見つからなければ 0
            if ($to === 0) {
                flash('統合先のアーティストが見つかりません。候補から選んでください', 'error');
            } elseif ($to !== $artistId) {
                change_master_begin($pdo, 'artist', "アーティスト「{$artist['name']}」を「{$_POST['to_name']}」に統合", [$artistId, $to]); // バンド・曲・別称の付き先ごと、変更前を残す
                $pdo->beginTransaction();
                merge_artist($pdo, $artistId, $to); // バンド・オムニバスの曲・別称を付け替えてから消す
                $pdo->commit();
                flash('アーティストを統合しました');
                redirect('artist?id=' . $to);
            }
        } elseif ($action === 'delete') {
            // バンドにも曲にも1つも使われていないアーティストだけ消せる（使われていたら統合を使う）
            //   外部キーは ON DELETE SET NULL なので DB は止めてくれない → ここで必ず数える
            //   別称（artist_alias）は ON DELETE CASCADE で一緒に消える
            $st = $pdo->prepare('SELECT (SELECT COUNT(*) FROM band WHERE artist_id = ?) + (SELECT COUNT(*) FROM song WHERE artist_id = ?)');
            $st->execute([$artistId, $artistId]);
            if ((int)$st->fetchColumn() > 0) {
                flash('このアーティストはバンドか曲で使われているので削除できません（表記ゆれなら統合してください）', 'error');
            } else {
                change_master_begin($pdo, 'artist', "アーティスト「{$artist['name']}」を削除", [$artistId]);
                $pdo->prepare('DELETE FROM artist WHERE artist_id = ?')->execute([$artistId]);
                flash("「{$artist['name']}」を削除しました");
                redirect('artists');
            }
        } elseif ($action === 'alias_add') {
            // 別称: マイアルバムのアーティスト名が別の表記（オアシス など）でも、このアーティストとして拾うため
            $alias = trim((string)($_POST['alias'] ?? ''));
            // 本名・ほかのアーティストの名前と同じ別称は付けない（どのアーティストか分からなくなる）
            // どのアーティストが使っているかも取る（演奏0回のアーティストは検索に出ないので、名前を出さないと見つけられない）
            $st = $pdo->prepare('SELECT artist_id, name FROM artist WHERE name = ?
                UNION SELECT a.artist_id, a.name FROM artist_alias al JOIN artist a ON a.artist_id = al.artist_id WHERE al.name = ? LIMIT 1');
            $st->execute([$alias, $alias]);
            $owner = $st->fetch();
            if ($alias === '' || mb_strlen($alias) > 255 || album_match_key($alias) === '') {
                flash('別称を入力してください', 'error');
            } elseif ($owner) {
                flash('「' . $alias . '」は既にアーティスト「' . $owner['name'] . '」（ID ' . $owner['artist_id'] . '）'
                    . ($owner['name'] === $alias ? 'の名前' : 'の別称') . 'として使われています。同じアーティストなら、そのアーティストをこのアーティストに統合してください', 'error');
            } else {
                change_master_begin($pdo, 'artist', "アーティスト「{$artist['name']}」に別称「{$alias}」を追加", [$artistId]);
                $pdo->prepare('INSERT INTO artist_alias (name, artist_id) VALUES (?, ?)')->execute([$alias, $artistId]);
                flash('別称「' . $alias . '」を追加しました');
            }
        } elseif ($action === 'alias_delete') {
            // artist_id も条件に入れる: 別のアーティストの別称を、このページから消せないように
            change_master_begin($pdo, 'artist', "アーティスト「{$artist['name']}」の別称「" . (string)($_POST['alias'] ?? '') . '」を削除', [$artistId]);
            $pdo->prepare('DELETE FROM artist_alias WHERE name = ? AND artist_id = ?')
                ->execute([(string)($_POST['alias'] ?? ''), $artistId]);
            flash('別称を削除しました');
        }
        redirect('artist?id=' . $artistId);
    }
    $others = $pdo->query('SELECT artist_id, name FROM artist ORDER BY name')->fetchAll();
    // 別称の入力候補: マイアルバムに出てくるアーティスト名（表記をそのまま選べるように）
    $albumArtistNames = $pdo->query('SELECT DISTINCT artist_name FROM member_favorite_album ORDER BY artist_name')
        ->fetchAll(PDO::FETCH_COLUMN);
}

// ---- 別称（オアシス など） ----
$st = $pdo->prepare('SELECT name FROM artist_alias WHERE artist_id = ? ORDER BY name');
$st->execute([$artistId]);
$aliases = $st->fetchAll(PDO::FETCH_COLUMN);

// ---- このアーティストのアルバムをマイアルバムに入れているメンバー（本名と別称で探す。lib/albums.php の fan_albums） ----
$fans = fan_albums($pdo, [$artistId]);
$viewerApp = member_music_app($pdo, $user['member_id']);

render_header($artist['name'], 'artists');
?>
<nav class="crumbs"><a href="stats">集計</a><span>/</span>アーティスト</nav>
<section class="hero">
    <div>
        <p class="eyebrow">Artist</p>
        <h1 class="display"><?= h($artist['name']) ?></h1>
        <?php // ふりがな（member.php と同じく名前のすぐ下）と、その右に別称（別称は管理者だけ）
        $kanaLine = array_filter([($artist['name_kana'] ?? '') !== '' ? h($artist['name_kana']) : '', $aliases && is_admin() ? '別称: ' . h(implode('、', $aliases)) : '']); ?>
        <?php if ($kanaLine): ?><p class="muted small"><?= implode('　', $kanaLine) ?></p><?php endif; ?>
        <p class="muted"><a class="meta-link"href="songs?q=<?= rawurlencode($artist['name']) ?>">サークルで <?= count($bands) ?> 回演奏されました<span aria-hidden="true"> ›</span></a></p>
    </div>
</section>

<?= fan_albums_html($fans, 'マイアルバムに入れているメンバー', $viewerApp) // lib/albums.php ?>

<!-- よく演奏するメンバー: 最初は上位5人だけ。見出しの ▸ か「さらに表示」で15位まで（JS: setupPartnerBox） -->
<?php if ($topPlayers): ?>
<section id="top-players" class="card album-box partner-box top-players" data-partner-box data-shown="5" data-more-label="さらに表示">
    <div class="album-head">
        <button type="button" class="album-box__toggle" data-partner-toggle aria-expanded="false" aria-controls="top-players">
            <span class="album-box__chevron" aria-hidden="true">▸</span>
            よく演奏するメンバー
        </button>
    </div>
    <?php $playerRanks = tie_ranks($topPlayers, static fn($p) => (int)$p['n']); // 同じ回数は同じ順位 ?>
    <ol class="ranking">
        <?php foreach ($topPlayers as $k => $p): ?>
            <li data-rank="<?= $playerRanks[$k] ?>">
                <a href="member?id=<?= (int)$p['member_id'] ?>"><?= h($p['name']) ?></a>
                <!-- このアーティストのバンドで、その人が何を何回やったか -->
                <?= part_marks($playerTally[(int)$p['member_id']] ?? [], true, 'partbar--partner') ?>
                <span class="pill"><?= (int)$p['n'] ?>回</span>
            </li>
        <?php endforeach; ?>
    </ol>
    <button type="button" class="btn btn--ghost btn--sm album-box__more" data-partner-more hidden>さらに表示</button>
</section>
<?php endif; ?>

<?php if ($topSongs): ?>
<section id="top-songs" class="card album-box partner-box top-players" data-partner-box data-shown="5" data-more-label="さらに表示">
    <div class="album-head">
        <button type="button" class="album-box__toggle" data-partner-toggle aria-expanded="false" aria-controls="top-songs">
            <span class="album-box__chevron" aria-hidden="true">▸</span>
            よく演奏される曲
        </button>
    </div>
    <?php $songRanks = tie_ranks($topSongs, static fn($s) => (int)$s['n']); ?>
    <ol class="ranking">
        <?php foreach ($topSongs as $k => $s): ?>
            <li data-rank="<?= $songRanks[$k] ?>"><?= isset($topArt[$s['title']])
                ? '<img class="songs-row__art" src="' . h($topArt[$s['title']]) . '" alt="" width="44" height="44" loading="lazy">'
                : '<span class="songs-row__art songs-row__art--none" aria-hidden="true">' . icon('music_note') . '</span>' ?><span><?= isset($topKey[$s['title']]) ? '<a href="songs?open=' . h(rawurlencode($topKey[$s['title']])) . '">' . h($s['title']) . '</a>' : h($s['title']) ?></span> <span class="pill"><?= (int)$s['n'] ?>回</span></li>
        <?php endforeach; ?>
    </ol>
    <button type="button" class="btn btn--ghost btn--sm album-box__more" data-partner-more hidden>さらに表示</button>
</section>
<?php endif; ?>

<h2 class="section-title">演奏履歴</h2>
<div class="card table-card">
    <div class="table-scroll table-scroll--flush">
    <!-- バンド名の下にライブ・日程・日付（.band-cell）。スマホはカード型（.table--cards）で、メンバーとセットリストを横に並べる
         ⚠ 実機で確かめるまで管理者だけ（$newTable）。全員に出すときは else 側（元の4列）を消す -->
    <?php $newTable = is_admin(); ?>
    <table class="table<?= $newTable ? ' table--cards' : '' ?>">
        <thead><tr><?= $newTable ? '<th>バンド</th>' : '<th>ライブ</th><th>バンド名</th>' ?><th>メンバー</th><th>セットリスト</th></tr></thead>
        <tbody>
        <?php foreach ($bands as $b): $bandId = (int)$b['band_id'];
            $isMine = $newTable && $user['member_id'] && in_array((int)$user['member_id'], array_map('intval', array_column($lineups[$bandId] ?? [], 'member_id')), true); // 自分が出たバンド ?>
            <tr<?= $isMine ? ' class="is-me"' : '' ?>>
                <?php if (!$newTable): ?>
                <td class="nowrap"><a href="live?id=<?= (int)$b['live_id'] ?>#day-<?= (int)$b['live_day_id'] ?>"><span class="live-year"><?= h(fmt_year($b['fiscal_year'])) ?> </span><?= h($b['live_name']) ?></a>
                    <div class="muted small"><?= h($b['label']) ?> <?= h(fmt_date($b['held_on'])) ?></div>
                    <?= upcoming_tag($b['held_on']) ?></td>
                <td class="strong"><a href="band?id=<?= $bandId ?>"><?= h($b['name']) ?></a></td>
                <?php else: ?>
                <td class="band-cell cards__title">
                    <div class="band-cell__live"><a href="live?id=<?= (int)$b['live_id'] ?>#day-<?= (int)$b['live_day_id'] ?>"><span class="live-year"><?= h(fmt_year($b['fiscal_year'])) ?> </span><?= h($b['live_name']) ?> <?= h($b['label']) ?></a></div>
                    <div class="band-cell__date"><a class="band-cell__name" href="band?id=<?= $bandId ?>"><?= h($b['name']) ?></a><?= $isMine ? ' <span class="tag tag--mine label-inline">出演</span>' : '' ?>
                        <span class="nowrap"><?= h(fmt_date($b['held_on'])) ?> <?= upcoming_tag($b['held_on']) // まだ来ていないライブは日付の横に「予定」 ?></span></div></td>
                <?php endif; ?>
                <td class="cards__half">
                    <?php if (!empty($lineups[$bandId])): ?>
                        <ul class="artist-lineup">
                            <?php foreach ($lineups[$bandId] as $m): ?>
                                <li><?= part_badge($m) ?>
                                    <a href="member?id=<?= (int)$m['member_id'] ?>"><?= h($m['name']) ?></a></li>
                            <?php endforeach; ?>
                        </ul>
                    <?php else: ?><span class="muted">—</span><?php endif; ?>
                </td>
                <td class="cards__half">
                    <?php if (!empty($setlists[$bandId])): ?>
                        <ol class="artist-setlist">
                            <?php $songNo = 0; // SE は番号を振らない（曲だけ 1, 2, 3...）
                            foreach ($setlists[$bandId] as $song):
                                if (!$song['se']) {
                                    $songNo++;
                                } ?>
                                <li<?= $song['se'] ? ' class="is-se"' : ($song['other'] ? ' class="is-other"' : '') ?><?= $song['se'] ? '' : ' value="' . $songNo . '"' ?>><?= $song['key'] !== null ? '<a href="songs?open=' . h(rawurlencode($song['key'])) . '">' . h($song['title']) . '</a>' : h($song['title']) ?></li>
                            <?php endforeach; ?>
                        </ol>
                    <?php else: ?><span class="muted">—</span><?php endif; ?>
                </td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table>
    </div>
</div>

<?php if (is_admin()): ?>
<details class="card edit-box" style="margin-top:18px">
    <summary><?= icon('edit') ?> アーティストを編集（管理者）</summary>
    <form method="post" class="form-grid edit-box__form">
        <?= csrf_field() ?><input type="hidden" name="action" value="rename">
        <!-- 候補: ほかのアーティスト名（表記をそろえるときの参考。同じ名前にすると弾かれるので、そのときは下の統合を使う） -->
        <label class="field field--wide"><span>名前</span><input name="name" value="<?= h($artist['name']) ?>" maxlength="100" required data-suggest-list="artist-names" autocomplete="off"></label>
        <label class="field field--wide"><span>ふりがな（任意）</span><input name="name_kana" value="<?= h($artist['name_kana'] ?? '') ?>" maxlength="100" autocomplete="off"></label>
        <?php if (claude_enabled()): // AI の読みは入力欄に入れるだけ。確かめてから下のボタンで保存する（api_artist_kana.php / app_admin.js の setupKanaAi） ?>
            <div class="form-actions field--wide"><button class="btn btn--ghost btn--sm" type="button" data-kana-ai>AI で読みを入れる</button><span class="muted small" data-kana-ai-status></span></div>
        <?php endif; ?>
        <div class="form-actions field--wide"><button class="btn btn--sm" type="submit">名前・ふりがなを変更</button></div>
    </form>
    <!-- 別称: マイアルバムのアーティスト名がこの表記でも、このアーティストのアルバムとして上に出す -->
    <div class="edit-box__form">
        <p class="muted small">別称（マイアルバムで「オアシス」のように別の表記になっているときに登録）</p>
        <?php foreach ($aliases as $al): ?>
            <form method="post" style="display:inline-flex;gap:6px;align-items:center;margin:0 12px 6px 0">
                <?= csrf_field() ?><input type="hidden" name="action" value="alias_delete">
                <input type="hidden" name="alias" value="<?= h($al) ?>">
                <span><?= h($al) ?></span>
                <button class="btn btn--ghost btn--sm" type="submit" aria-label="別称「<?= h($al) ?>」を削除">×</button>
            </form>
        <?php endforeach; ?>
    </div>
    <form method="post" class="form-grid edit-box__form">
        <?= csrf_field() ?><input type="hidden" name="action" value="alias_add">
        <!-- data-suggest-list: 打つと、マイアルバムに出てくるアーティスト名を候補に出す（assets/app_form.js の setupSuggest） -->
        <label class="field field--wide"><span>別称を追加</span><input name="alias" maxlength="255" required data-suggest-list="album-artist-names" autocomplete="off"></label>
        <?= render_suggest_datalist('album-artist-names', $albumArtistNames) ?>
        <div class="form-actions field--wide"><button class="btn btn--sm" type="submit">別称を追加</button></div>
    </form>
    <form method="post" class="form-grid edit-box__form" data-confirm="このアーティストのバンドを選んだアーティストに付け替えて、このアーティストを消します。">
        <?= csrf_field() ?><input type="hidden" name="action" value="merge">
        <label class="field field--wide"><span>表記ゆれで重複している場合: 統合先</span>
            <input name="to_name" required data-suggest-list="artist-names" autocomplete="off" placeholder="アーティスト名を入力して候補から選ぶ"></label>
        <div class="form-actions field--wide"><button class="btn btn--sm btn--danger" type="submit">統合する</button></div>
    </form>
    <!-- 削除: バンドの記録が1つもないときだけ出す（artist.php の delete でも、バンド・曲で使われていたら止める） -->
    <?php if (!$bands): ?>
        <form method="post" class="form-actions edit-box__form" data-confirm="「<?= h($artist['name']) ?>」を削除します（別称も消えます）。元に戻せません。よろしいですか？">
            <?= csrf_field() ?><input type="hidden" name="action" value="delete">
            <button class="btn btn--ghost btn--danger btn--sm" type="submit"><?= icon('delete') ?> このアーティストを削除</button>
        </form>
    <?php endif; ?>
    <!-- 名前・統合先の候補（自分以外のアーティスト） -->
    <?= render_suggest_datalist('artist-names', array_column(array_filter($others, static fn($o) => (int)$o['artist_id'] !== $artistId), 'name')) ?>
</details>
<?php endif; ?>
<?php render_footer();
