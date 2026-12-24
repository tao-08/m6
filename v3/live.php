<?php
/**
 * =====================================================================
 *  live.php?id=ライブID — ライブ詳細（日程ごとのタイムテーブル）
 * =====================================================================
 *  SQL を3回に分けている:
 *    1. 日程（live_day）一覧
 *    2. その全日程のバンド（band）
 *    3. その全バンドのメンバーと楽器（band_member）
 *  セットリストはバンド詳細（band.php）で見る。ここはタイムテーブルの一覧だけ。
 *  「バンドごとに SQL を1回ずつ投げる」と、バンド30組なら30回になって遅い（N+1問題）。
 *  まとめて取ってから PHP の配列で振り分けるほうが速い。
 *
 *  休憩は DB に保存していない。前のバンドの終了時刻と次の開始時刻に隙間があれば「BREAK」と表示する
 *  （計算で出せるものは保存しない = 正規化）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/comments.php';
require_once __DIR__ . '/lib/live_image.php';
require_once __DIR__ . '/lib/special.php';
require_once __DIR__ . '/lib/youtube.php'; // バンドの YouTube が2本以上あるときの一覧
require_once __DIR__ . '/lib/drive.php'; // バンドに紐付けた Google ドライブのファイル
$user = require_login();

$liveId = (int)($_GET['id'] ?? 0); // (int) で数字以外が来ても 0 になる
$pdo = db();
$st = $pdo->prepare('SELECT * FROM live WHERE live_id = ?');
$st->execute([$liveId]);
$live = $st->fetch();
if (!$live) {
    not_found_page('ライブが見つかりません');
}

$liveImages = live_images($pdo, [$liveId])[$liveId] ?? []; // 添付画像（最大10枚）
comments_handle_post('live', $liveId, 'live?id=' . $liveId); // コメントの投稿・削除

// ---- 1. 日程 ----
$st = $pdo->prepare('SELECT d.*, v.name AS venue_name, v.website_url FROM live_day d
    LEFT JOIN venue v ON v.venue_id = d.venue_id
    WHERE d.live_id = ? ORDER BY d.held_on IS NULL, d.held_on, d.live_day_id');
//                       ↑ 日付が NULL の日程を最後にする（IS NULL は NULL なら 1、それ以外は 0）
$st->execute([$liveId]);
$days = $st->fetchAll();

// ---- 2. バンド（日程ごとに振り分け） ----
//   setlist_count: 登録済みの曲数（セトリ登録済バッジ用）。相関サブクエリなので SQL の回数は増えない
$st = $pdo->prepare('SELECT b.*, a.name AS artist_name,
        (SELECT COUNT(*) FROM song s WHERE s.band_id = b.band_id AND s.is_se = 0) AS setlist_count,
        (SELECT COUNT(*) FROM song s WHERE s.band_id = b.band_id AND s.is_se = 0 AND s.track_id IS NOT NULL) AS linked_count,
        EXISTS (SELECT 1 FROM song se WHERE se.band_id = b.band_id AND se.is_se = 1 AND NOT ' . setlist_hidden_sql('b') . ') AS has_se
    FROM band b
    JOIN live_day d ON d.live_day_id = b.live_day_id
    LEFT JOIN artist a ON a.artist_id = b.artist_id
    WHERE d.live_id = ? ORDER BY b.play_order');
$st->execute([$liveId]);
$bandsByDay = [];
$allBandIds = [];
$omnibusIds = []; // オムニバスのバンドだけ、あとで曲のアーティストをまとめて取る（バンドごとに SQL を投げない）
foreach ($st as $b) { // PDOStatement はそのまま foreach で1行ずつ回せる
    $bandsByDay[$b['live_day_id']][] = $b;
    $allBandIds[] = (int)$b['band_id'];
    if ($b['is_omnibus']) {
        $omnibusIds[] = (int)$b['band_id'];
    }
}
$omnibusArtists = omnibus_artists_by_band($pdo, $omnibusIds);
// お気に入り（❤）の数と自分が付けたか。全バンド分を1回の SQL で取る
$likes = band_likes($pdo, $allBandIds, (int)$user['user_id']);
// コメントの数（バンドごと）。一覧の行にコメントアイコンを出すため。これも全バンド分を1回の SQL で取る（行ごとに SQL を投げない）
$commentCounts = band_comment_counts($pdo, $allBandIds);
// ドライブのファイル（バンドごと）。これも全バンド分を1回の SQL で取る
$driveByBand = drive_load_files($pdo, $allBandIds);
$mixIds = band_mix_ids($pdo, $allBandIds); // ミックスのあるバンド（MIX の印）
// バンドの YouTube（2本以上なら一覧のポップアップ。タイトルはその分だけ取る）
$ytByBand = band_video_urls($pdo, array_merge([], ...array_values($bandsByDay)));
$ytTitles = youtube_titles($pdo, array_merge([], ...array_values(array_filter($ytByBand, static fn($u) => count($u) > 1))));
// 休憩・転換など（timetable_edit.php で登録したもの / 取り込みで「バンドではない枠」だったもの）
$breaksByDay = load_breaks_by_day($pdo, $liveId);

// ---- 3. メンバー（バンドごと → 楽器ごとに振り分け） ----
// 楽器の並び順は instrument.sort_order（DB が持っている）で ORDER BY
$st = $pdo->prepare('SELECT bm.band_id, m.member_id, m.name, bm.instrument_id, i.short_name, i.name AS instrument_name, i.sort_order
    FROM band_member bm
    JOIN member m ON m.member_id = bm.member_id
    JOIN instrument i ON i.instrument_id = bm.instrument_id
    JOIN band b ON b.band_id = bm.band_id
    JOIN live_day d ON d.live_day_id = b.live_day_id
    WHERE d.live_id = ?
    ORDER BY i.sort_order, m.name');
$st->execute([$liveId]);
// 「Vo/Gt」のまとめは同じバンドの中だけで考える（別のバンドで Vo と Gt をやった人をまとめないように、先にバンドごとに分ける）
$rowsByBand = [];
foreach ($st as $m) {
    $rowsByBand[$m['band_id']][] = $m;
}
$lineups = array_map('lineup_by_part', $rowsByBand); // [band_id][並び順] = ['short' => 'Vo/Gt', 'segments' => [Vo, Gt], 'members' => [...]]

// 日程ごとの組数: 総バンド数（live_day.total_bands）が入っていればそちら（タイムテーブルが一部しか無い日程用）
//   総バンド数は登録済みより少なくならない（live_edit.php で止める / band_edit.php で追いつかせる）が、念のため max
$dayTotal = static fn(array $d): int => max(count($bandsByDay[$d['live_day_id']] ?? []), (int)$d['total_bands']);
$totalBands = array_sum(array_map($dayTotal, $days));

// 「← 前のライブ / 次のライブ →」: ライブを開催順（年度 → 最初の日程の日付）に並べて、前後を取る（band.php と同じやり方）
//   ライブは多くても数百件なので全部取ってきて PHP で探す。日付未設定のライブはその年度の最後
$siblings = $pdo->query('SELECT l.live_id, l.name,
        (SELECT MIN(d.held_on) FROM live_day d WHERE d.live_id = l.live_id) AS first_day
    FROM live l
    ORDER BY l.fiscal_year, first_day IS NULL, first_day, l.live_id')->fetchAll();
$pos = array_search($liveId, array_map('intval', array_column($siblings, 'live_id')), true);
$prevLive = $pos !== false && $pos > 0 ? $siblings[$pos - 1] : null;
$nextLive = $pos !== false && $pos < count($siblings) - 1 ? $siblings[$pos + 1] : null;
render_header($live['name'], 'lives');
?>
<nav class="crumbs"><a href="./">ライブ</a><span>/</span><?= h(fmt_year($live['fiscal_year'])) ?></nav>
<section class="hero hero--live">
    <div>
        <p class="eyebrow"><?= h(fmt_year($live['fiscal_year'])) ?> · <?= count($days) ?> DAYS · <?= $totalBands ?> BANDS</p>
        <h1 class="display"><?= h($live['name']) ?></h1>
        <?php if ($liveImages): // サムネイルを押すとモーダルで大きく見られる（assets/app_admin.js の setupLiveImages） ?>
            <ul class="live-thumbs no-print">
                <?php foreach ($liveImages as $im): ?>
                    <li><button type="button" class="live-thumbs__btn" data-live-img="<?= (int)$im['image_id'] ?>" data-taken="<?= $im['taken_at'] ? h(fmt_date(substr($im['taken_at'], 0, 10)) . ' ' . substr($im['taken_at'], 11, 5)) : '' ?>" aria-label="画像を表示">
                        <img src="live_image?id=<?= (int)$im['image_id'] ?>&amp;t=1" alt="" loading="lazy"></button></li>
                <?php endforeach; ?>
            </ul>
            <dialog class="modal live-modal" data-live-modal>
                <img alt="" data-live-modal-img>
                <p class="live-modal__bar">
                    <span class="muted small" data-live-modal-taken></span>
                    <a class="btn btn--sm" href="#" download data-live-modal-dl aria-label="ダウンロード" title="ダウンロード"><?= icon('download') ?></a>
                    <button type="button" class="btn btn--ghost btn--sm" data-live-modal-close aria-label="閉じる" title="閉じる"><?= icon('close') ?></button>
                </p>
            </dialog>
        <?php endif; ?>
    </div>
    <?php /* このライブでできること（YouTube・編集）。印刷時は CSS で隠す */ ?>
    <div class="hero__actions no-print">
        <?php $liveUrls = live_video_urls($pdo, [$live])[$liveId] ?? []; ?>
        <?= band_youtube_html($liveUrls, count($liveUrls) > 1 ? youtube_titles($pdo, $liveUrls) : [], 'live', 'btn btn--sm btn--youtube', 'YouTube で見る') ?>
        <?php if ($mixIds): // ライブ一覧のカードと同じ並び: YouTube → MIX → スペシャル ?><?= mix_tag() ?><?php endif; ?>
        <?php $special = special_button_html('live', special_load($pdo)['live'][(int)$liveId] ?? [], 'btn btn--sm btn--special'); ?>
        <?= $special ?>
        <?php if ($special !== '' || $mixIds || $liveUrls): // 編集ボタンは2段目から ?><span class="hero__break"></span><?php endif; ?>
        <a class="btn btn--sm" href="photo_sort?live=<?= (int)$liveId ?>" aria-label="写真を振り分ける" title="写真を振り分ける"><?= icon('add_photo_alternate') ?></a>
        <a class="btn btn--sm" href="live_edit?id=<?= (int)$liveId ?>"><?= icon('edit') ?> <span>ライブ<span class="pc-only">を</span>編集</span></a>
        <?php // スマホでは「を」を消して「ライブ編集」「タイムテーブル編集」にし、YouTube と3つを1段に収める ?>
        <a class="btn btn--sm" href="timetable_edit?id=<?= (int)$liveId ?>"><?= icon('schedule') ?> <span>タイムテーブル<span class="pc-only">を</span>編集</span></a>
        <?php if (is_admin()): // このライブの変更履歴（元に戻す）。並びを1段に収めるためアイコンだけ ?>
            <a class="btn btn--sm" href="history?live=<?= (int)$liveId ?>" aria-label="このライブの変更履歴" title="このライブの変更履歴"><?= icon('history') ?></a>
        <?php endif; ?>
    </div>
</section>

<?php $hasBands = (bool)array_filter($bandsByDay); ?>
<?php if (count($days) > 1 || $hasBands): // PC は日程タブの横に縮小ボタン（スマホは右下に浮かせるボタン。どちらも同じ [data-timeline-compact]） ?>
<div class="day-bar no-print">
<?php if (count($days) > 1): ?>
<?php /* 日程タブ。JS が動けばタブ切り替え、動かなければ全日程が縦に並ぶ */ ?>
<div class="tabs tabs--days" role="tablist">
    <?php foreach ($days as $i => $d): ?>
        <a href="#day-<?= (int)$d['live_day_id'] ?>" class="tab<?= $i === 0 ? ' is-active' : '' ?>" data-tab>
            <?= h($d['label']) ?><small><?= h(fmt_date($d['held_on'])) ?></small>
        </a>
    <?php endforeach; ?>
</div>
<?php endif; ?>
<?php if ($mixIds): // MIX のバンドだけ表示（assets/app_list.js の setupMixFilter） ?>
    <button type="button" class="compact-btn compact-btn--mix" data-mix-filter aria-pressed="false" aria-label="MIX のバンドだけ表示" title="MIX のバンドだけ表示"><?= mix_tag() ?></button>
<?php endif; ?>
<?php if ($hasBands): ?>
    <button type="button" class="compact-btn" data-timeline-compact aria-pressed="false" aria-label="縮小" title="縮小"><?= icon('unfold_less') ?></button>
<?php endif; ?>
</div>
<?php endif; ?>

<?php foreach ($days as $i => $d):
    $bands = $bandsByDay[$d['live_day_id']] ?? [];
    $songs = array_sum(array_map(static fn($b) => (int)$b['song_count'], $bands)); ?>
<section class="day" id="day-<?= (int)$d['live_day_id'] ?>" <?= $i > 0 && count($days) > 1 ? 'data-hidden' : '' ?>>
    <div class="day__info card">
        <div>
            <p class="eyebrow"><?= h($d['label']) ?></p>
            <h2 class="day__date"><?= h(fmt_date($d['held_on']) ?: '日付未設定') ?><?= upcoming_tag($d['held_on']) ?></h2>
        </div>
        <dl class="facts">
            <div><dt>会場</dt><dd>
                <?php if ($d['venue_name'] && $d['website_url'] && preg_match('#^https?://#', $d['website_url'])): ?>
                    <?php /* URL は https:// で始まるものだけリンクにする（javascript: などを埋め込まれないように） */ ?>
                    <a href="venue?id=<?= (int)$d['venue_id'] ?>"><?= h($d['venue_name']) ?></a>
                    <a href="<?= h($d['website_url']) ?>" target="_blank" rel="noopener" aria-label="サイト"><?= icon('open_in_new', 'icon--sm') ?></a>
                <?php elseif ($d['venue_name']): ?><a href="venue?id=<?= (int)$d['venue_id'] ?>"><?= h($d['venue_name']) ?></a>
                <?php else: ?>—<?php endif; ?>
            </dd></div>
            <?php /* 総バンド数より登録が少ない日程は「登録済み / 総バンド数」 */ ?>
            <div><dt>バンド</dt><dd><?= count($bands) ?><?= $dayTotal($d) > count($bands) ? ' / ' . $dayTotal($d) : '' ?></dd></div>
            <div><dt>曲数</dt><dd><?= $songs ?></dd></div>
            <?php if ($d['note']): ?><div><dt>メモ</dt><dd><?= h($d['note']) ?></dd></div><?php endif; ?>
        </dl>
    </div>

    <ol class="timeline">
        <?php
        // 休憩が1つも登録されていない日程は、前のバンドの終了から次のバンドの開始までの空きを休憩として出す
        $breaks = $breaksByDay[(int)$d['live_day_id']] ?? gap_breaks($bands, 'BREAK');
        // 同じ名前の休憩が続くとき（休憩・休憩など）は1つにまとめて出す
        foreach (merge_same_breaks(timetable_rows($bands, $breaks)) as $r):
            if ($r['type'] === 'break'):
                $k = $r['row']; ?>
                <li class="slot slot--break">
                    <div class="slot__time"><?= h(fmt_time($k['start_time'])) ?><span><?= h(fmt_time($k['end_time'])) ?></span></div>
                    <div class="slot__body"><span class="break-label"><?= h($k['name']) ?></span></div>
                </li>
            <?php continue;
            endif;
            $bi = $r['key'];
            $b = $r['row'];
            $lineup = $lineups[$b['band_id']] ?? [];
            $memberIds = [];
            foreach ($lineup as $part) {
                foreach ($part['members'] as $m) {
                    $memberIds[] = (int)$m['member_id'];
                }
            }
            $isMine = $user['member_id'] && in_array($user['member_id'], $memberIds, true);
            // 最後 = トリ。ただし総バンド数まで登録されていない日程は、登録済みの最後が本当の最後ではないのでトリにしない。出演順が未確定（order_unset）の日程も同じ
            $isLast = $bi === count($bands) - 1 && count($bands) >= $dayTotal($d) && !$d['order_unset']; ?>
            <li class="slot<?= $isLast ? ' slot--headliner' : '' ?><?= $isMine ? ' slot--mine' : '' ?><?= isset($mixIds[(int)$b['band_id']]) ? ' slot--mix' : '' ?>">
                <?php /* 左の列: 出演順の番号 → 開始 → 終了（時刻が無いバンドは番号だけ）。
                     番号をカードの中ではなくここに置いて、バンド名に横幅を回す（なるべく1行で出す） */ ?>
                <div class="slot__time">
                    <span class="slot__no"><?= sprintf('%02d', (int)$b['play_order']) ?></span>
                    <?php if ($b['start_time']): ?><?= h(fmt_time($b['start_time'])) ?><span><?= h(fmt_time($b['end_time'])) ?></span><?php endif; ?>
                </div>
                <div class="slot__body">
                    <div class="slot__head">
                        <?php /* 左: バンド名とタグ（入りきらなければタグが名前の下に回る） / 右: ❤ */ ?>
                        <div class="slot__title">
                        <?php // 長い名前は文字を小さくして、なるべく1行に収める（スマホだけ。CSS の .slot__name--long / --xlong）
                        //   mb_strwidth: 全角を2・半角を1と数えた幅（「King Gnu」と「ヨルシカ」の見た目の長さを同じものさしで比べる）
                        $nameWidth = mb_strwidth($b['name']); ?>
                        <h3 class="slot__name<?= $nameWidth > 22 ? ' slot__name--xlong' : ($nameWidth > 16 ? ' slot__name--long' : '') ?>"><a href="band?id=<?= (int)$b['band_id'] ?>"><?= h($b['name']) ?></a></h3>
                        <?php if ($isLast): ?><span class="tag tag--tori" aria-label="トリ" title="トリ">🐔</span><?php endif; ?>
                        <?php if ($b['needs_check']): ?><a class="tag tag--flag no-print" href="band?id=<?= (int)$b['band_id'] ?>" title="確認待ち: <?= h(implode(' / ', check_reason_labels((int)$b['needs_check']))) ?>" aria-label="確認待ち"><?= icon('flag', 'icon--fill') ?></a><?php endif; ?>
                        <?php if ($isMine): ?><span class="tag tag--mine">出演</span><?php endif; ?>
                        <?= band_youtube_html($ytByBand[(int)$b['band_id']] ?? [], $ytTitles, 'band-' . (int)$b['band_id'], 'slot__yt no-print', '「' . $b['name'] . '」を YouTube で見る') ?>
                        <?php if (isset($mixIds[(int)$b['band_id']])): // YouTube の右 ?><?= mix_tag() ?><?php endif; ?>
                        <?php // ドライブのファイル: 押すとこのカードの下にファイルの一覧（プレーヤー・写真・リンク）が開く（JS: setupDrivePlayer）
                        //   区分（YouTube・MIX）のあるファイルは YouTube のアイコンと MIX の印で足りるので、区分なしのファイルだけ
                        $driveFiles = array_values(array_filter($driveByBand[(int)$b['band_id']] ?? [], fn($f) => !$f['is_mix'] && $f['video_id'] === null)); ?>
                        <?php if ($driveFiles): ?>
                            <button type="button" class="slot__drive no-print" data-drive-toggle aria-expanded="false" aria-label="「<?= h($b['name']) ?>」のファイル（<?= count($driveFiles) ?>）" title="ファイル"><?= drive_icon() ?><span class="slot__drive-count"><?= count($driveFiles) ?></span></button>
                        <?php endif; ?>
                        </div>
                        <?php // コメントが付いているバンドだけ、❤ のすぐ左に吹き出し（中に件数）。0 件なら comment_badge() が空文字を返すので何も出ない。
                        //   位置は CSS の .slot__head > .cmt-badge（右端へ寄せる）。.slot__title の外に置くのは、名前が長くて折り返しても ❤ の横に固定するため ?>
                        <?= comment_badge((int)$b['band_id'], $commentCounts[(int)$b['band_id']] ?? 0, 'no-print') ?>
                        <?= like_button((int)$b['band_id'], $likes[(int)$b['band_id']] ?? null, 'slot__like no-print') // 行の右端（CSS の margin-left: auto） ?>
                    </div>
                    <?php if ($lineup): ?>
                        <?= lineup_html($lineup, $user['member_id']) // サポート（1曲だけ出た人）は最後の「サポート」枠 ?>
                    <?php else: ?>
                        <p class="muted small">メンバー未登録</p>
                    <?php endif; ?>
                    <p class="slot__meta">
                        <?= band_artist_links($b, $omnibusArtists) // オムニバスなら曲のアーティストを全部 ?>
                        <?php if ($memberIds): ?><span><?= count(array_unique($memberIds)) ?>名</span><?php endif; ?>
                        <?php if ($b['song_count'] !== null): // NULL = 曲数不明なら出さない ?><span><?= (int)$b['song_count'] ?>曲</span><?php endif; ?>
                        <?php if ($b['has_se']): ?><span class="se-mark" title="SE">SE</span><?php endif; ?>
                        <?= setlist_badge((int)$b['setlist_count'], (int)$b['song_count'], (int)$b['linked_count']) ?>
                        <?php if ($b['note']): ?><span class="band-note"><?= icon('sticky_note_2') ?> <?= h($b['note']) ?></span><?php endif; ?>
                    </p>
                    <?php if ($driveFiles): ?>
                        <?php /* 開く枠。中身は <template> に入れておき、ボタンを押したときだけ枠に写す。
                             <template> の中は画面に出ず、iframe も画像も読み込まれない（バンドが20組でもページが重くならない） */ ?>
                        <div class="drive-panel no-print" data-drive-player hidden></div>
                        <template data-drive-tpl><?= drive_files_html($driveFiles) ?></template>
                    <?php endif; ?>
                </div>
            </li>
        <?php endforeach; ?>
    </ol>
    <?php if (!$bands): ?><p class="muted">バンドが登録されていません</p><?php endif; ?>
    <?php
    // 名簿・タイムテーブルが足りない日程だけ、ファイルから追加するボタンを出す（import.php?day=◯ → lib/import/attach.php）
    //   足りない = メンバーが2人以下のバンドがある（名簿で入れ直せる）
    //   タイムテーブル未登録 = 開始時刻が入ったバンドが1つも無い（バンドが0組の日程も含む）
    $noRoster = array_filter($bands, static function ($b) use ($lineups) {
        $ids = [];
        foreach ($lineups[$b['band_id']] ?? [] as $part) {
            foreach ($part['members'] as $m) {
                $ids[(int)$m['member_id']] = true;
            }
        }
        return count($ids) <= 2;
    });
    $noTimetable = !array_filter($bands, static fn($b) => $b['start_time'] !== null); ?>
    <p class="no-print add-band">
        <a class="btn btn--ghost btn--sm" href="band_edit?day=<?= (int)$d['live_day_id'] ?>">＋ バンドを追加</a>
        <?php if ($noRoster || $noTimetable): // どちらかが足りない日程（バンドが0組も含む）に、1つのボタンで出す ?>
            <a class="btn btn--ghost btn--sm" href="import?day=<?= (int)$d['live_day_id'] ?>"><?= icon('group_add') ?> 名簿・タイムテーブルを追加</a>
        <?php endif; ?>
    </p>
</section>
<?php endforeach; ?>

<?php if ($mixIds): // スマホは右下に浮かせる（縮小ボタンの上） ?>
    <button type="button" class="compact-fab compact-fab--mix no-print" data-mix-filter aria-pressed="false" aria-label="MIX のバンドだけ表示" title="MIX のバンドだけ表示"><?= mix_tag() ?></button>
<?php endif; ?>
<?php if ($hasBands): // 縮小 = 左の順番・時刻はそのまま、カードをバンド名だけにする（画面の右下に浮かせる。JS: setupTimelineCompact。全日程が連動） ?>
    <button type="button" class="compact-fab no-print" data-timeline-compact aria-pressed="false" aria-label="縮小" title="縮小"><?= icon('unfold_less') ?></button>
<?php endif; ?>

<?php comments_render('live', $liveId, $user); ?>

<?php if ($prevLive || $nextLive): ?>
    <?php /* 前後のライブ。見た目は band.php の前後のバンドと同じ（band-pager） */ ?>
    <nav class="band-pager no-print" aria-label="前後のライブ">
        <?php foreach ([['prev', $prevLive, 'chevron_left', '前のライブ'], ['next', $nextLive, 'chevron_right', '次のライブ']] as [$dir, $l, $arrow, $label]): ?>
            <?php if ($l): ?>
                <a class="band-pager__link band-pager__link--<?= $dir ?>" href="live?id=<?= (int)$l['live_id'] ?>" rel="<?= $dir ?>">
                    <?= icon($arrow) ?>
                    <span class="band-pager__text">
                        <span class="band-pager__label"><?= $label ?><?= $l['first_day'] ? '（' . h(fmt_date($l['first_day'])) . '）' : '' ?></span>
                        <span class="band-pager__name"><?= h($l['name']) ?></span>
                    </span>
                </a>
            <?php else: ?>
                <span></span>
            <?php endif; ?>
        <?php endforeach; ?>
    </nav>
<?php endif; ?>
<?php render_footer();
