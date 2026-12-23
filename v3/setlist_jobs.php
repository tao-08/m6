<?php
/**
 * =====================================================================
 *  setlist_jobs.php — 「YouTube から曲を検出」の途中経過の一覧（ログインしていれば誰でも。tools.php の運営ツールタブから入る）
 * =====================================================================
 *  api_setlist_detect.php が置く途中経過（lib/gemini_setlist.php の setlist_job_*）を全部並べる。
 *  順番待ち（cron の lib/cron_worker.php が動かす）・解析中・終わって確認待ち・失敗。確認待ちはバンドの曲編集を開くと確認画面へ進み、ここから消える。
 *  下に、YouTube かミックスのあるバンドのセットリストの登録状況（登録曲数/曲数・セットリストのバッジ）を 年度→ライブ で並べる
 *  「チャプター」タブ（?tab=chapter）: 年度→ライブ→動画・ミックスの音源（band_mix_audio）で、チャプターの状態（lib/chapter_job.php）を並べる。
 *    上に順番待ち・解析中・失敗の表。行と見出しに未確認（band_audio_unconfirmed）の旗。セットリストも同じく band.setlist_unconfirmed の旗
 *    ライブの「未解析を解析」は api_chapter_bulk.php を fetch で呼ぶ（assets/app_admin.js の setupChapterBulk）。画面は移らない
 *    確認済み（「確認済みにする」を押した・未確認の印が無い）の動画は青の ✓「確認済み」（check_badge）
 *    動画ごとに、YouTube の区分の MP3 があれば「MP3」の印（見出しは 全部の本数・解析済み・MP3 のある本数）
 *    上の「MP3 を紐付け」はドライブのフォルダの「動画ID.mp3」をバンドに紐付ける（api_yt_drive.php。setupYtDrive）
 *    紐付けたフォルダ（yt_drive_folder）は下に並べ、URL を直して「紐付け直す」・「紐付けを解除」ができる（migrations/158）
 *  表示するだけ（POST を受けない）。バンド名・エラー文は h() でエスケープする。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/gemini_setlist.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/youtube.php';
require_once __DIR__ . '/lib/chapter_job.php';
require_once __DIR__ . '/lib/drive.php';
require_login();

// 年度→ライブの一覧に使うバンド（曲の検出タブのセットリスト・チャプタータブ）。新しい年度・ライブから、ライブの中は出演順
$liveBands = static fn(PDO $pdo): array => $pdo->query('SELECT b.band_id, b.name, b.youtube_url, b.song_count, b.setlist_unconfirmed, l.live_id,
    (SELECT COUNT(*) FROM song s WHERE s.band_id = b.band_id AND s.is_se = 0) AS setlist_count,
    (SELECT COUNT(*) FROM song s WHERE s.band_id = b.band_id AND s.is_se = 0 AND s.track_id IS NOT NULL) AS linked_count, l.name AS live_name, l.fiscal_year
    FROM band b JOIN live_day d ON d.live_day_id = b.live_day_id JOIN live l ON l.live_id = d.live_id
    ORDER BY l.fiscal_year DESC, (SELECT MIN(x.held_on) FROM live_day x WHERE x.live_id = l.live_id) IS NULL, (SELECT MIN(x.held_on) FROM live_day x WHERE x.live_id = l.live_id) DESC, l.live_id DESC, d.held_on IS NULL, d.held_on, d.live_day_id, b.play_order, b.band_id')->fetchAll();

// 解析で入れて未確認のセトリ・チャプター（band.php の「確認済みにする」で外れる。migrations/160）の旗。見出しは名前の後ろ、バンドの行は解析の列に付ける。$n で数（曲の検出の見出し）
$unconfMark = static fn(bool $on, string $n = ''): string => $on ? ' <span class="unconf-mark" role="img" aria-label="未確認" ' . tip_attr('未確認') . '>'
    . icon('flag', 'icon--fill flag-icon') . ($n !== '' ? '<span class="unconf-mark__n">' . $n . '</span>' : '') . '</span>' : '';

$tab = in_array($_GET['tab'] ?? '', ['chapter'], true) ? (string)$_GET['tab'] : 'detect';
$tabNav = static function () use ($tab): void { // 見出しの直下: 説明とタブ ?>
    <p class="muted small"><?= check_badge('セットリスト登録済', 'セットリスト', false, 'label-inline') ?> と <?= check_badge('チャプター登録済', 'チャプター', false, 'check-badge--chapter label-inline') ?> の両方が付いたバンドは、プレイヤーで再生できます。</p>
    <nav class="tabs">
        <a class="tab<?= $tab === 'detect' ? ' is-active' : '' ?>" href="setlist_jobs">曲の解析</a>
        <a class="tab<?= $tab === 'chapter' ? ' is-active' : '' ?>" href="setlist_jobs?tab=chapter">チャプター</a>
    </nav>
<?php };

if ($tab === 'chapter') {
    chapter_unconfirmed_migrate();
    $pdo = db();
    $bands = $liveBands($pdo);
    $urls = band_video_urls($pdo, $bands);
    $mixes = band_mix_audio($pdo, array_column($bands, 'band_id'));
    $saved = []; // "band_id|音源キー" => true
    foreach ($pdo->query('SELECT DISTINCT band_id, audio_key FROM band_audio_chapter') as $r) {
        $saved[$r['band_id'] . '|' . $r['audio_key']] = true;
    }
    $unconf = array_flip($pdo->query("SELECT CONCAT(band_id, '|', audio_key) FROM band_audio_unconfirmed")->fetchAll(PDO::FETCH_COLUMN)); // "band_id|音源キー"
    $mp3 = []; // "band_id|動画ID" => true（YouTube の区分の MP3 がある。migrations/153）
    foreach ($pdo->query('SELECT band_id, video_id FROM band_drive_file WHERE video_id IS NOT NULL UNION SELECT band_id, video_id FROM band_audio WHERE video_id IS NOT NULL') as $r) {
        $mp3[$r['band_id'] . '|' . $r['video_id']] = true;
    }
    $hasSongs = array_flip($pdo->query('SELECT DISTINCT band_id FROM song')->fetchAll(PDO::FETCH_COLUMN));
    // 解析の状態。人が直した（edited）のに全部消したものは未解析、保存済みのやり直しの失敗は解析済み（api_chapter_bulk.php と同じ）
    $stateOf = static function (int $bandId, string $key, ?array $job) use ($saved): string {
        $state = $job['state'] ?? 'none';
        if ($state === 'edited' && !isset($saved[$bandId . '|' . $key])) {
            return 'none';
        }
        return in_array($state, ['none', 'error'], true) && isset($saved[$bandId . '|' . $key]) ? 'saved' : $state;
    };
    $years = []; // 年度 => ライブID => [name, videos => [[band, リンク, 名前の後ろ, state, error, MIX か, 音源キー, 未確認か]], done, mp3, unconf]
    $active = []; // 上の表: 順番待ち・解析中・失敗 [[band, リンク, 名前の後ろ, state, error, MIX か, 開始, 音源キー]]
    $addRow = static function (array $b, string $href, string $suffix, string $state, ?array $job, bool $isMix, string $key, bool $hasMp3) use (&$years, &$active, $saved, $unconf): void {
        $isUnconf = isset($unconf[$b['band_id'] . '|' . $key], $saved[$b['band_id'] . '|' . $key]); // band.php と同じく、チャプターがあるものだけ
        if ($isUnconf && in_array($state, ['saved', 'edited'], true)) {
            $state = $state === 'edited' ? 'editing' : 'review'; // 未確認: 未編集は確認待ち、編集したら編集中
        } elseif ($state === 'saved') {
            $state = 'edited'; // 確認済み: 編集しなかったものも ✓ にまとめて数える
        }
        $live = &$years[(int)$b['fiscal_year']][(int)$b['live_id']];
        $live['name'] = (string)$b['live_name'];
        $live['videos'][] = [$b, $href, $suffix, $state, (string)($job['error'] ?? ''), $isMix, $key, $isUnconf];
        $live['done'] = ($live['done'] ?? 0) + ($state === 'edited' ? 1 : 0);
        $live['mp3'] = ($live['mp3'] ?? 0) + ($hasMp3 ? 1 : 0);
        $live['unconf'] = ($live['unconf'] ?? 0) + ($isUnconf ? 1 : 0);
        if (in_array($state, ['queued', 'running', 'error'], true)) {
            $active[] = [$b, $href, $suffix, $state, (string)($job['error'] ?? ''), $isMix, (int)($job['at'] ?? 0), $key];
        }
    };
    foreach ($bands as $b) {
        $list = $urls[(int)$b['band_id']] ?? [];
        // セトリが無く、動画が全部 MP3 を持つ: 「未解析を解析」で曲も検出する（api_setlist_bulk.php と同じ条件）
        if ($list && !isset($hasSongs[$b['band_id']]) && (setlist_job_get((int)$b['band_id'])['state'] ?? 'error') === 'error'
            && !array_filter($list, static fn($u) => !isset($mp3[$b['band_id'] . '|' . youtube_video_id($u)]))) {
            $years[(int)$b['fiscal_year']][(int)$b['live_id']]['detect'] = true;
        }
        foreach ($list as $no => $url) {
            $vid = youtube_video_id($url);
            if ($vid === null) {
                continue;
            }
            $job = chapter_job_get($vid);
            $state = $stateOf((int)$b['band_id'], 'y:' . $vid, $job);
            $hasMp3 = isset($mp3[$b['band_id'] . '|' . $vid]);
            if (!$hasMp3 && in_array($state, ['none', 'error'], true)) {
                $state = 'nomp3'; // 聴かせる音源が無い（まとめて解析の対象外）
            }
            $addRow($b, 'video_chapters?band=' . (int)$b['band_id'] . '&v=' . $no, count($list) > 1 ? ' ' . ($no + 1) . '本目' : '', $state, $job, false, 'y:' . $vid, $hasMp3);
        }
        // ミックスの音源: チャプターはバンドのページの音源のカードで直す
        $mixList = $mixes[(int)$b['band_id']] ?? [];
        foreach ($mixList as $a) {
            $job = chapter_job_get(chapter_job_id($a['key']));
            $state = $stateOf((int)$b['band_id'], $a['key'], $job);
            $addRow($b, 'band?id=' . (int)$b['band_id'], count($mixList) > 1 ? ' ' . $a['title'] : '', $state, $job, true, $a['key'], false);
        }
    }
    // 見出しの数: 確認済み / 全部の本数（進み具合のバー）・MP3 のある本数
    usort($active, static fn($x, $y) => $y[6] <=> $x[6]);
    $counts = static fn(int $all, int $done, int $mp3): string => '<span class="chapter-counts muted small">'
        . '<span ' . tip_attr('確認済み') . '><span class="job-progress"><span style="width: ' . ($all ? round($done / $all * 100) : 0) . '%"></span></span>' . $done . '/' . $all . '</span>'
        . '<span ' . tip_attr('MP3 がある動画') . '><span class="tag label-inline">MP3</span>' . $mp3 . '</span></span>';
    $label = ['review' => '確認待ち', 'editing' => '編集中', 'running' => '解析中', 'queued' => '待機中', 'error' => '失敗', 'none' => '未解析', 'nomp3' => 'MP3 なし'];

    render_header('ライブ音源の編集状況', 'tools');
    ?>
    <h1 class="display display--sm">ライブ音源の編集状況</h1>
    <?php $tabNav(); ?>
    <?php // 「MP3 を紐付け」のフォーム。$folder = 紐付けたフォルダの ID（下の一覧で URL の編集・解除）。'' = 新しく紐付ける
    $ytDriveForm = static function (string $folder, string $name = ''): void { ?>
        <form class="yt-drive" data-yt-drive="<?= h($folder) ?>">
            <?php if ($folder !== ''): ?><span class="yt-drive__name" data-yt-drive-name><?= h($name) ?></span><?php endif; ?>
            <input type="url" name="url" required maxlength="500" inputmode="url" autocomplete="off" placeholder="https://drive.google.com/drive/folders/…" aria-label="MP3 のフォルダのリンク"<?= $folder !== '' ? ' value="https://drive.google.com/drive/folders/' . h($folder) . '"' : '' ?>>
            <button type="submit" class="btn btn--sm"><?= $folder !== '' ? '紐付け直す' : 'MP3 を紐付け' ?></button>
            <?php if ($folder !== ''): ?><button type="button" class="btn btn--sm btn--ghost" data-yt-drive-remove>紐付けを解除</button><?php endif; ?>
            <details class="yt-drive__miss small" data-yt-drive-miss hidden><summary></summary><ul></ul></details>
        </form>
    <?php };
    ?>
    <?php if (!$years): ?>
        <div class="empty card"><p class="empty__title">YouTube かミックスのあるバンドはありません</p></div>
    <?php endif; ?>
    <?php if (!$active): // 曲の解析タブと同じく、空でも欄を出す ?>
        <div class="empty card"><p class="empty__title">解析中のバンドはありません</p></div>
    <?php else: ?>
        <div class="table-scroll table-scroll--flush"><table class="table table--jobs">
            <thead><tr><th>バンド</th><th>ステータス</th><th class="only-wide">開始</th></tr></thead>
            <tbody>
            <?php foreach ($active as [$b, $href, $suffix, $state, $error, $isMix, $at, $key]): ?>
                <tr data-chapter-live="<?= (int)$b['live_id'] ?>">
                    <td><a href="<?= h($href) ?>"><?= h((string)$b['name'] . $suffix) ?><?= $isMix ? ' ' . mix_tag('label-inline') : '' ?></a></td>
                    <td><span class="job-state" data-chapter-state="<?= $state ?>"<?= $error !== '' ? ' ' . tip_attr($error) : '' ?>><?= $label[$state] ?><?= $state === 'running' && $at ? ' ' . (int)floor((time() - $at) / 60) . '分' : '' ?></span>
                        <?php if ($state === 'error'): // 再試行: 下の行の「解析」と同じ（assets/app_admin.js の setupChapterBulk） ?><button type="button" class="btn job-retry" data-chapter-one="<?= h($key) ?>" data-band="<?= (int)$b['band_id'] ?>" aria-label="再試行" title="再試行"><?= icon('refresh') ?></button><?php endif; ?></td>
                    <td class="only-wide"><?= $at ? date('n/j H:i', $at) : '' ?></td>
                </tr>
            <?php endforeach; ?>
            </tbody>
        </table></div>
    <?php endif; ?>
    <h2 class="section-title">チャプターの登録状況</h2>
    <div class="chapter-years">
    <?php $first = true; foreach ($years as $fy => $lives): ?>
        <details<?= $first ? ' open' : '' ?>>
            <?php $first = false; $all = array_sum(array_map(static fn($l) => count($l['videos']), $lives)); ?>
            <summary><?= h(fmt_year($fy)) ?><?= $unconfMark(($n = array_sum(array_column($lives, 'unconf'))) > 0, (string)$n) ?> <?= $counts($all, array_sum(array_column($lives, 'done')), array_sum(array_column($lives, 'mp3'))) ?><?= icon('expand_more') ?></summary>
            <?php foreach ($lives as $liveId => $l): ?>
                <details class="chapter-live" data-chapter-live="<?= $liveId ?>">
                    <summary><?= h($l['name']) ?><?= $unconfMark($l['unconf'] > 0, (string)$l['unconf']) ?> <?= $counts(count($l['videos']), $l['done'], $l['mp3']) ?><?= icon('expand_more') ?></summary>
                    <?php if (!empty($l['detect']) || array_filter($l['videos'], static fn($v) => in_array($v[3], ['none', 'error'], true))): ?>
                        <button type="button" class="btn btn--sm" data-chapter-bulk>未解析を解析</button>
                    <?php endif; ?>
                    <ul>
                    <?php foreach ($l['videos'] as [$b, $href, $suffix, $state, $error, $isMix, $key, $isUnconf]): ?>
                        <li<?= $state === 'nomp3' ? ' class="is-dim"' : '' ?>>
                            <span class="chapter-years__name"><a href="<?= h($href) ?>"><span class="chapter-years__text"><?= h((string)$b['name'] . $suffix) ?></span><?= $isMix ? ' ' . mix_tag('label-inline') : '' ?></a></span>
                            <span class="chapter-years__state"><?php // 旗・解析は、確認済み・状態のすぐ左 ?>
                            <?= $unconfMark($isUnconf) ?>
                            <?php if ($state === 'edited'): ?><?= check_badge('確認済み', '確認済み', false, 'check-badge--chapter') ?><?php else: ?>
                            <?php if (in_array($state, ['none', 'error'], true)): ?>
                                <button type="button" class="btn btn--sm btn--ghost" data-chapter-one="<?= h($key) ?>" data-band="<?= (int)$b['band_id'] ?>">解析</button>
                            <?php endif; ?>
                            <?php if ($state !== 'none'): // 未解析は「解析」ボタンだけ ?><span class="job-state" data-chapter-state="<?= $state ?>"<?= $error !== '' ? ' ' . tip_attr($error) . ' style="cursor: help"' : '' ?>><?= $label[$state] ?? '' ?></span><?php endif; ?>
                            <?php endif; ?>
                            </span>
                            <?= setlist_badge((int)$b['setlist_count'], (int)$b['song_count'], (int)$b['linked_count']) ?>
                        </li>
                    <?php endforeach; ?>
                    </ul>
                </details>
            <?php endforeach; ?>
        </details>
    <?php endforeach; ?>
    </div>
    <?php
    $folders = $pdo->query('SELECT folder_id, name FROM yt_drive_folder ORDER BY created_at, folder_id')->fetchAll(PDO::FETCH_KEY_PAIR);
    foreach ($folders as $f => $name) { // 161 より前に紐付けたフォルダは名前を取って入れる（読めなければ次に開いたときにもう一度）
        if ($name === null) {
            try {
                $folders[$f] = drive_folder_name((string)$f);
                $pdo->prepare('UPDATE yt_drive_folder SET name = ? WHERE folder_id = ?')->execute([$folders[$f], $f]);
            } catch (RuntimeException) {
            }
        }
    }
    ?>
    <details class="job-fold">
        <summary>MP3 の紐付け <span class="muted small"><?= count($folders) ?>フォルダ</span><?= icon('expand_more') ?></summary>
        <?php $ytDriveForm(''); ?>
        <section class="yt-drive-folders" data-yt-drive-folders<?= $folders ? '' : ' hidden' ?>>
            <h2>紐付けたフォルダ</h2>
            <div data-yt-drive-list>
                <?php foreach ($folders as $f => $name) { $ytDriveForm((string)$f, (string)$name); } ?>
            </div>
            <template data-yt-drive-row><?php $ytDriveForm('_'); ?></template>
        </section>
    </details>
    <?php
    render_footer();
    exit;
}

$jobs = [];
foreach (glob(ytdlp_dir() . '/detect-*.json') ?: [] as $file) {
    if (preg_match('/detect-(\d+)\.json$/', $file, $m) && ($job = setlist_job_get((int)$m[1])) !== null) {
        $jobs[(int)$m[1]] = $job;
    }
}
$names = [];
if ($jobs) {
    $st = db()->prepare('SELECT band_id, name FROM band WHERE band_id IN (' . implode(',', array_fill(0, count($jobs), '?')) . ')');
    $st->execute(array_keys($jobs));
    $names = $st->fetchAll(PDO::FETCH_KEY_PAIR);
}
foreach (array_diff_key($jobs, $names) as $id => $job) { // 削除・統合で消えたバンドの記録は、どの状態でも失敗として理由を出す
    $jobs[$id] = ['state' => 'error', 'error' => SETLIST_BAND_GONE, 'detail' => ''] + $job;
}
uasort($jobs, static fn($a, $b) => ((int)($b['at'] ?? 0)) <=> ((int)($a['at'] ?? 0)));
// セットリストの登録状況: YouTube かミックスのあるバンドを 年度 => ライブID => [name, bands, done]。登録済み = setlist_badge が出る（登録曲数 >= 曲数 > 0）
$bands = $liveBands(db());
$urls = band_video_urls(db(), $bands);
$setYears = [];
// チャプター登録済み: 確認済みで編集が終わったチャプターが1本でもある（動画は人が直したもの、ミックスは保存されていれば。チャプタータブと同じ）
chapter_unconfirmed_migrate();
$chapterDone = []; // band_id => true
foreach (db()->query('SELECT DISTINCT c.band_id, c.audio_key FROM band_audio_chapter c LEFT JOIN band_audio_unconfirmed u ON u.band_id = c.band_id AND u.audio_key = c.audio_key WHERE u.band_id IS NULL') as $r) {
    if (!str_starts_with($r['audio_key'], 'y:') || (chapter_job_get(chapter_job_id($r['audio_key']))['state'] ?? '') === 'edited') {
        $chapterDone[(int)$r['band_id']] = true;
    }
}
$ytOnly = ($_GET['yt'] ?? '') !== 'all'; // 「YouTube なしを非表示」: 既定でオン。外すと yt=all（下のチェックの隠し値）
foreach ($bands as $b) {
    if ($ytOnly && empty($urls[(int)$b['band_id']])) { // 外すと音源の無いバンドも出す
        continue;
    }
    // 曲が無く、検出していない（失敗を含む）バンドは行の「解析」で検出する。YouTube の MP3 が全部あればそれ、無ければ最初のミックス（api_setlist_detect.php の src）
    $b['detect'] = null;
    $sj = setlist_job_get((int)$b['band_id']);
    $b['job'] = $sj['state'] ?? null;
    $b['jobError'] = trim(($sj['error'] ?? '') . ' / ' . ($sj['detail'] ?? ''), ' /'); // 失敗の理由（上の表と同じ）
    if ((int)$b['setlist_count'] === 0 && in_array($b['job'], [null, 'error'], true)) {
        $ids = array_filter(array_map('youtube_video_id', $urls[(int)$b['band_id']] ?? []));
        if ($ids && !array_filter($ids, static fn($v) => band_video_mp3((int)$b['band_id'], $v) === null)) {
            $b['detect'] = '';
        } else {
            $b['detect'] = band_mix_audio(db(), [(int)$b['band_id']])[(int)$b['band_id']][0]['key'] ?? null;
        }
    }
    $live = &$setYears[(int)$b['fiscal_year']][(int)$b['live_id']];
    $live['name'] = (string)$b['live_name'];
    $live['bands'][] = $b;
    $live['done'] = ($live['done'] ?? 0) + ((int)$b['song_count'] > 0 && (int)$b['setlist_count'] >= (int)$b['song_count'] ? 1 : 0);
    $live['unconf'] = ($live['unconf'] ?? 0) + ($b['setlist_unconfirmed'] && $b['setlist_count'] ? 1 : 0); // band.php と同じく、曲があるものだけ
    unset($live);
}
$detectLabel = ['queued' => '待機中', 'running' => '解析中', 'done' => '確認待ち'];
$setCounts = static fn(int $all, int $done): string => '<span class="chapter-counts muted small"><span ' . tip_attr('登録済み') . '>'
    . '<span class="job-progress"><span style="width: ' . ($all ? round($done / $all * 100) : 0) . '%"></span></span>' . $done . '/' . $all . '</span></span>';

render_header('ライブ音源の編集状況', 'tools');
?>
<h1 class="display display--sm">ライブ音源の編集状況</h1>
<?php $tabNav(); ?>
<?php if (!$jobs): ?>
    <div class="empty card"><p class="empty__title">解析中のバンドはありません</p></div>
<?php else: ?>
    <div class="table-scroll table-scroll--flush"><table class="table table--jobs">
        <thead><tr><th>バンド</th><th>ステータス</th><th class="only-wide">速度</th><th class="only-wide">開始</th></tr></thead>
        <tbody>
        <?php foreach ($jobs as $id => $job): ?>
            <tr>
                <td><?php if (isset($names[$id])): ?><a href="songs_edit?band=<?= $id ?>"><?= h((string)$names[$id]) ?></a><?php else: ?>#<?= $id ?><?php endif; ?></td>
                <td><?php if ($job['state'] === 'running'): ?>
                    <span class="job-state" data-chapter-state="running">解析中 <?= (int)floor((time() - (int)$job['at']) / 60) ?>分</span>
                <?php elseif ($job['state'] === 'queued'): ?>
                    <span class="job-state" data-chapter-state="queued">待機中</span>
                <?php elseif ($job['state'] === 'done'): ?>
                    <span class="job-state" data-chapter-state="review">確認待ち</span>
                <?php else: ?>
                    <span class="job-state" data-chapter-state="error" <?= tip_attr(trim(($job['error'] ?? '') . ' / ' . ($job['detail'] ?? ''), ' /')) ?>>失敗</span>
                    <?php // 再試行: 通常の速度で検出し直す（assets/app_admin.js の setupDetectRetry）。消えたバンドには出さない ?>
                    <?php if (isset($names[$id])): ?><button type="button" class="btn job-retry" data-detect-retry="<?= $id ?>" data-src="<?= h((string)($job['src'] ?? '')) ?>" aria-label="再試行" title="再試行"><?= icon('refresh') ?></button><?php endif; ?>
                <?php endif; ?></td>
                <td class="only-wide" data-detect-flex><?= isset($job['flex']) ? ($job['flex'] ? '通常' : '高速') : '' ?></td>
                <td class="only-wide"><?= isset($job['at']) ? date('n/j H:i', (int)$job['at']) : '' ?></td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table></div>
<?php endif; ?>
<h2 class="section-title">セットリストの登録状況</h2>
<form method="get">
    <input type="hidden" name="yt" value="all">
    <label class="check"><input type="checkbox" name="yt" value=""<?= $ytOnly ? ' checked' : '' ?> data-autosubmit> YouTube なしを非表示</label>
</form>
<?php if ($setYears): ?>
    <div class="chapter-years">
    <?php $first = true; foreach ($setYears as $fy => $lives): ?>
        <details<?= $first ? ' open' : '' ?>>
            <?php $first = false; ?>
            <summary><?= h(fmt_year($fy)) ?><?= $unconfMark(($n = array_sum(array_column($lives, 'unconf'))) > 0, (string)$n) ?> <?= $setCounts(array_sum(array_map(static fn($l) => count($l['bands']), $lives)), array_sum(array_column($lives, 'done'))) ?><?= icon('expand_more') ?></summary>
            <?php foreach ($lives as $l): ?>
                <details class="chapter-live">
                    <summary><?= h($l['name']) ?><?= $unconfMark($l['unconf'] > 0, (string)$l['unconf']) ?> <?= $setCounts(count($l['bands']), $l['done']) ?><?= icon('expand_more') ?></summary>
                    <ul>
                    <?php foreach ($l['bands'] as $b): ?>
                        <li>
                            <span class="chapter-years__name"><a href="songs_edit?band=<?= (int)$b['band_id'] ?>"><span class="chapter-years__text"><?= h((string)$b['name']) ?></span></a></span>
                            <span class="chapter-years__act"><?php // 曲の検出は旗も解析の列に ?>
                            <?= $unconfMark($b['setlist_unconfirmed'] && $b['setlist_count']) ?>
                            <?php // チャプタータブと同じ: 解析が終わって見ていない＝確認待ち、保存したが確認済みにしていない＝編集中、確認済みは ✓ だけ ?>
                            <?php if (isset($detectLabel[$b['job']])): ?>
                                <span class="job-state" data-chapter-state="<?= $b['job'] === 'done' ? 'review' : h($b['job']) ?>"><?= $detectLabel[$b['job']] ?></span>
                            <?php elseif ($b['setlist_unconfirmed'] && $b['setlist_count']): ?>
                                <span class="job-state" data-chapter-state="editing">編集中</span>
                            <?php elseif ($b['detect'] !== null): $err = $b['job'] === 'error'; ?>
                                <button type="button" class="btn btn--sm btn--ghost" data-detect-retry="<?= (int)$b['band_id'] ?>" data-src="<?= h($b['detect']) ?>">解析</button>
                                <?php if ($err): ?><span class="job-state" data-chapter-state="error"<?= $b['jobError'] !== '' ? ' ' . tip_attr($b['jobError']) . ' style="cursor: help"' : '' ?>>失敗</span><?php endif; ?>
                            <?php elseif ((int)$b['setlist_count'] === 0 && !empty($urls[(int)$b['band_id']]) && in_array($b['job'], [null, 'error'], true)): // YouTube はあるが MP3 が無い（チャプタータブと同じ） ?>
                                <span class="job-state" data-chapter-state="nomp3">MP3 なし</span>
                            <?php endif; ?>
                            </span>
                            <span class="muted small"><?= (int)$b['setlist_count'] ?><?= (int)$b['song_count'] > 0 ? '/' . (int)$b['song_count'] : '' ?></span>
                            <?= setlist_badge((int)$b['setlist_count'], (int)$b['song_count'], (int)$b['linked_count']) ?>
                            <?= isset($chapterDone[(int)$b['band_id']]) ? check_badge('チャプター登録済', 'チャプター', false, 'check-badge--chapter') : '' ?>
                        </li>
                    <?php endforeach; ?>
                    </ul>
                </details>
            <?php endforeach; ?>
        </details>
    <?php endforeach; ?>
    </div>
<?php endif; ?>
<?php render_footer();
