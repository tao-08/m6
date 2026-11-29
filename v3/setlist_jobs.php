<?php
/**
 * =====================================================================
 *  setlist_jobs.php — 「YouTube から曲を検出」の途中経過の一覧（管理者のみ。tools.php のデータタブから入る）
 * =====================================================================
 *  api_setlist_detect.php が置く途中経過（lib/gemini_setlist.php の setlist_job_*）を全部並べる。
 *  順番待ち（cron の lib/cron_worker.php が動かす）・解析中・終わって確認待ち・失敗。確認待ちはバンドの曲編集を開くと確認画面へ進み、ここから消える。
 *  下に、曲の場面（song.video_start）が入ったバンドを並べる。開くとセットリスト編集の ▶ で秒が合っているか確かめられる
 *  その下に、YouTube かミックスのあるバンドのセットリストの登録状況（登録曲数/曲数・セットリストのバッジ）を 年度→ライブ で並べる
 *  「チャプター」タブ（?tab=chapter）: 年度→ライブ→動画・ミックスの音源（band_mix_audio）で、チャプターの状態（lib/chapter_job.php）を並べる。
 *    上に順番待ち・解析中・失敗の表。行と見出しに未確認（band_audio_unconfirmed）の旗。セットリストも同じく band.setlist_unconfirmed の旗
 *    ライブの「未解析を解析」は api_chapter_bulk.php を fetch で呼ぶ（assets/app_admin.js の setupChapterBulk）。画面は移らない
 *    解析のあと人がチャプターを直した動画は「解析済み」の代わりに緑の ✓「編集済み」（check_badge）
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
require_admin();

// 年度→ライブの一覧に使うバンド（曲の検出タブのセットリスト・チャプタータブ）。新しい年度・ライブから、ライブの中は出演順
$liveBands = static fn(PDO $pdo): array => $pdo->query('SELECT b.band_id, b.name, b.youtube_url, b.song_count, b.setlist_unconfirmed, l.live_id,
    (SELECT COUNT(*) FROM song s WHERE s.band_id = b.band_id AND s.is_se = 0) AS setlist_count,
    (SELECT COUNT(*) FROM song s WHERE s.band_id = b.band_id AND s.is_se = 0 AND s.track_id IS NOT NULL) AS linked_count, l.name AS live_name, l.fiscal_year
    FROM band b JOIN live_day d ON d.live_day_id = b.live_day_id JOIN live l ON l.live_id = d.live_id
    ORDER BY l.fiscal_year DESC, (SELECT MIN(x.held_on) FROM live_day x WHERE x.live_id = l.live_id) IS NULL, (SELECT MIN(x.held_on) FROM live_day x WHERE x.live_id = l.live_id) DESC, l.live_id DESC, d.held_on IS NULL, d.held_on, d.live_day_id, b.play_order, b.band_id')->fetchAll();

// 解析で入れて未確認のセトリ・チャプター（band.php の「確認済みにする」で外れる。migrations/160）の旗。$n を渡すと見出しの数
$unconfMark = static fn(?int $n = null): string => $n === 0 ? '' : '<span role="img" aria-label="未確認" ' . tip_attr('未確認') . ' style="cursor: help">'
    . icon('flag', 'icon--fill flag-icon') . ($n ?? '') . '</span>';

$tab = in_array($_GET['tab'] ?? '', ['chapter', 'usage'], true) ? (string)$_GET['tab'] : 'detect';
$tabNav = static function () use ($tab): void { ?>
    <nav class="tabs">
        <a class="tab<?= $tab === 'detect' ? ' is-active' : '' ?>" href="setlist_jobs">曲の検出</a>
        <a class="tab<?= $tab === 'chapter' ? ' is-active' : '' ?>" href="setlist_jobs?tab=chapter">チャプター</a>
        <a class="tab<?= $tab === 'usage' ? ' is-active' : '' ?>" href="setlist_jobs?tab=usage">使用量</a>
    </nav>
<?php };

// 「使用量」タブ: Gemini に送った回数とトークン数（lib/gemini_chapters.php の gemini_usage_log）。30日分を処理ごとに
if ($tab === 'usage') {
    $names = ['gemini_setlist' => '曲の検出', 'gemini_setlist_one' => '1曲の検出し直し', 'gemini_setlist_compare' => '聴き比べ',
        'gemini_setlist_check' => '歌詞で確認', 'gemini_setlist_lyrics' => '歌詞で確認', 'gemini_audio_chapters' => 'チャプター検出', 'api_lyrics_search' => '歌詞検索'];
    $sum = [];
    $since = time() - 30 * 86400;
    foreach (is_file($path = gemini_usage_path()) ? file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) : [] as $line) {
        $r = json_decode($line, true);
        if (!is_array($r) || (int)($r['t'] ?? 0) < $since) {
            continue;
        }
        $k = ($names[$r['f'] ?? ''] ?? (string)($r['f'] ?? '')) . "	" . ($r['m'] ?? '') . "	" . (int)($r['x'] ?? 0);
        $sum[$k] ??= ['n' => 0, 'a' => 0, 'p' => 0, 'o' => 0, 'th' => 0];
        $sum[$k]['n']++;
        foreach (['a', 'p', 'o', 'th'] as $c) $sum[$k][$c] += (int)($r[$c] ?? 0);
    }
    ksort($sum);
    render_header('解析の状況', 'tools');
    ?>
    <h1 class="display display--sm">解析の状況</h1>
    <?php $tabNav(); ?>
    <?php if (!$sum): ?>
        <div class="empty card"><p class="empty__title">30日以内の記録はありません</p></div>
    <?php else: ?>
        <p class="muted small">30日分。トークン数は1回あたりの平均</p>
        <div class="table-scroll table-scroll--flush"><table class="table">
            <thead><tr><th>処理</th><th>モデル</th><th>速度</th><th>回数</th><th>音声</th><th>文</th><th>出力</th><th>思考</th></tr></thead>
            <tbody>
            <?php foreach ($sum as $k => $s): [$label, $model, $flex] = explode("	", $k); ?>
                <tr>
                    <td><?= h($label) ?></td><td><?= h($model) ?></td><td><?= $flex ? '通常' : '高速' ?></td><td><?= $s['n'] ?></td>
                    <?php foreach (['a', 'p', 'o', 'th'] as $c): ?><td><?= number_format(intdiv($s[$c], $s['n'])) ?></td><?php endforeach; ?>
                </tr>
            <?php endforeach; ?>
            </tbody>
        </table></div>
    <?php endif; ?>
    <?php
    render_footer();
    exit;
}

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
    $active = []; // 上の表: 順番待ち・解析中・失敗 [[band, リンク, 名前の後ろ, state, error, MIX か, 開始]]
    $addRow = static function (array $b, string $href, string $suffix, string $state, ?array $job, bool $isMix, string $key, bool $hasMp3) use (&$years, &$active, $saved, $unconf): void {
        $isUnconf = isset($unconf[$b['band_id'] . '|' . $key], $saved[$b['band_id'] . '|' . $key]); // band.php と同じく、チャプターがあるものだけ
        $live = &$years[(int)$b['fiscal_year']][(int)$b['live_id']];
        $live['name'] = (string)$b['live_name'];
        $live['videos'][] = [$b, $href, $suffix, $state, (string)($job['error'] ?? ''), $isMix, $key, $isUnconf];
        $live['done'] = ($live['done'] ?? 0) + ($state === 'edited' ? 1 : 0);
        $live['mp3'] = ($live['mp3'] ?? 0) + ($hasMp3 ? 1 : 0);
        $live['unconf'] = ($live['unconf'] ?? 0) + ($isUnconf ? 1 : 0);
        if (in_array($state, ['queued', 'running', 'error'], true)) {
            $active[] = [$b, $href, $suffix, $state, (string)($job['error'] ?? ''), $isMix, (int)($job['at'] ?? 0)];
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
    // 見出しの数: 編集済み / 全部の本数（人が直した本数。進み具合のバー）・MP3 のある本数
    usort($active, static fn($x, $y) => $y[6] <=> $x[6]);
    $counts = static fn(int $all, int $done, int $mp3, int $unconfN): string => '<span class="chapter-counts muted small">'
        . '<span ' . tip_attr('編集済み') . '><span class="job-progress"><span style="width: ' . ($all ? round($done / $all * 100) : 0) . '%"></span></span>' . $done . '/' . $all . '</span>'
        . '<span ' . tip_attr('MP3 がある動画') . '><span class="tag label-inline">MP3</span>' . $mp3 . '</span>' . $unconfMark($unconfN) . '</span>';
    $label = ['saved' => '解析済み', 'running' => '解析中', 'queued' => '順番待ち', 'error' => '失敗', 'none' => '未解析', 'nomp3' => 'MP3 なし'];

    render_header('解析の状況', 'tools');
    ?>
    <h1 class="display display--sm">解析の状況</h1>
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
    <?php if ($active): ?>
        <div class="table-scroll table-scroll--flush"><table class="table">
            <thead><tr><th>バンド</th><th>ステータス</th><th>開始</th></tr></thead>
            <tbody>
            <?php foreach ($active as [$b, $href, $suffix, $state, $error, $isMix, $at]): ?>
                <tr>
                    <td><a href="<?= h($href) ?>"><?= h((string)$b['name'] . $suffix) ?><?= $isMix ? ' ' . mix_tag('label-inline') : '' ?></a></td>
                    <td><span class="job-state" data-chapter-state="<?= $state ?>"<?= $error !== '' ? ' ' . tip_attr($error) : '' ?>><?= $label[$state] ?><?= $state === 'running' && $at ? ' ' . (int)floor((time() - $at) / 60) . '分' : '' ?></span></td>
                    <td><?= $at ? date('n/j H:i', $at) : '' ?></td>
                </tr>
            <?php endforeach; ?>
            </tbody>
        </table></div>
    <?php endif; ?>
    <div class="chapter-years">
    <?php $first = true; foreach ($years as $fy => $lives): ?>
        <details<?= $first ? ' open' : '' ?>>
            <?php $first = false; $all = array_sum(array_map(static fn($l) => count($l['videos']), $lives)); ?>
            <summary><?= h(fmt_year($fy)) ?> <?= $counts($all, array_sum(array_column($lives, 'done')), array_sum(array_column($lives, 'mp3')), array_sum(array_column($lives, 'unconf'))) ?><?= icon('expand_more') ?></summary>
            <?php foreach ($lives as $liveId => $l): ?>
                <details class="chapter-live" data-chapter-live="<?= $liveId ?>">
                    <summary><?= h($l['name']) ?> <?= $counts(count($l['videos']), $l['done'], $l['mp3'], $l['unconf']) ?><?= icon('expand_more') ?></summary>
                    <?php if (!empty($l['detect']) || array_filter($l['videos'], static fn($v) => in_array($v[3], ['none', 'error'], true))): ?>
                        <button type="button" class="btn btn--sm" data-chapter-bulk>未解析を解析</button>
                    <?php endif; ?>
                    <ul>
                    <?php foreach ($l['videos'] as [$b, $href, $suffix, $state, $error, $isMix, $key, $isUnconf]): ?>
                        <li<?= $state === 'nomp3' ? ' class="is-dim"' : '' ?>>
                            <a href="<?= h($href) ?>"><?= h((string)$b['name'] . $suffix) ?><?= $isMix ? ' ' . mix_tag('label-inline') : '' ?></a>
                            <?= $isUnconf ? $unconfMark() : '' ?>
                            <?php if (in_array($state, ['none', 'error'], true)): ?>
                                <button type="button" class="btn btn--sm btn--ghost" data-chapter-one="<?= h($key) ?>" data-band="<?= (int)$b['band_id'] ?>">解析</button>
                            <?php endif; ?>
                            <?php if ($state === 'edited'): ?><?= check_badge('編集済み', '編集済み', false, 'check-badge--chapter') ?><?php else: ?>
                            <span class="job-state" data-chapter-state="<?= $state ?>"<?= $error !== '' ? ' ' . tip_attr($error) . ' style="cursor: help"' : '' ?>><?= $label[$state] ?? '' ?></span>
                            <?php endif; ?>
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
// 曲の場面が入ったバンド（場面のある曲数 / SE を除く曲数）
$seeks = db()->query('SELECT b.band_id, b.name, SUM(s.video_start IS NOT NULL) AS seek, SUM(s.is_se = 0) AS songs
    FROM song s JOIN band b ON b.band_id = s.band_id GROUP BY b.band_id, b.name HAVING seek > 0 ORDER BY b.name')->fetchAll();
uasort($jobs, static fn($a, $b) => ((int)($b['at'] ?? 0)) <=> ((int)($a['at'] ?? 0)));
// セットリストの登録状況: YouTube かミックスのあるバンドを 年度 => ライブID => [name, bands, done]。登録済み = setlist_badge が出る（登録曲数 >= 曲数 > 0）
$bands = $liveBands(db());
$urls = band_video_urls(db(), $bands);
$mixIds = band_mix_ids(db(), array_column($bands, 'band_id'));
$setYears = [];
foreach ($bands as $b) {
    if (empty($urls[(int)$b['band_id']]) && !isset($mixIds[(int)$b['band_id']])) {
        continue;
    }
    // 曲が無く、検出していない（失敗を含む）バンドは行の「解析」で検出する。YouTube の MP3 が全部あればそれ、無ければ最初のミックス（api_setlist_detect.php の src）
    $b['detect'] = null;
    $b['job'] = setlist_job_get((int)$b['band_id'])['state'] ?? null;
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
$detectLabel = ['queued' => '順番待ち', 'running' => '解析中', 'done' => '確認待ち'];
$setCounts = static fn(int $all, int $done, int $unconfN): string => '<span class="chapter-counts muted small"><span ' . tip_attr('登録済み') . '>'
    . '<span class="job-progress"><span style="width: ' . ($all ? round($done / $all * 100) : 0) . '%"></span></span>' . $done . '/' . $all . '</span>' . $unconfMark($unconfN) . '</span>';

render_header('解析の状況', 'tools');
?>
<h1 class="display display--sm">解析の状況</h1>
<?php $tabNav(); ?>
<?php if (!$jobs): ?>
    <div class="empty card"><p class="empty__title">検出中のバンドはありません</p></div>
<?php else: ?>
    <div class="table-scroll table-scroll--flush"><table class="table">
        <thead><tr><th>バンド</th><th>ステータス</th><th>速度</th><th>開始</th></tr></thead>
        <tbody>
        <?php foreach ($jobs as $id => $job): ?>
            <tr>
                <td><a href="songs_edit?band=<?= $id ?>"><?= h((string)($names[$id] ?? '#' . $id)) ?></a></td>
                <td><?php if ($job['state'] === 'running'): ?>
                    <span class="job-state" data-chapter-state="running">解析中 <?= (int)floor((time() - (int)$job['at']) / 60) ?>分</span>
                <?php elseif ($job['state'] === 'queued'): ?>
                    <span class="job-state" data-chapter-state="queued">順番待ち</span>
                <?php elseif ($job['state'] === 'done'): ?>
                    <span class="job-state" data-chapter-state="review">確認待ち</span>
                <?php else: ?>
                    <span class="job-state" data-chapter-state="error" <?= tip_attr(trim(($job['error'] ?? '') . ' / ' . ($job['detail'] ?? ''), ' /')) ?>>失敗</span>
                    <?php // 再試行: 通常の速度で検出し直す（assets/app_admin.js の setupDetectRetry） ?>
                    <button type="button" class="btn btn--sm btn--ghost" data-detect-retry="<?= $id ?>" data-src="<?= h((string)($job['src'] ?? '')) ?>" aria-label="再試行" title="再試行"><?= icon('refresh') ?></button>
                <?php endif; ?></td>
                <td data-detect-flex><?= isset($job['flex']) ? ($job['flex'] ? '通常' : '高速') : '' ?></td>
                <td><?= isset($job['at']) ? date('n/j H:i', (int)$job['at']) : '' ?></td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table></div>
<?php endif; ?>
<?php if ($seeks): ?>
    <details class="job-fold">
    <summary>曲の場面があるバンド <span class="muted small"><?= count($seeks) ?>組</span><?= icon('expand_more') ?></summary>
    <div class="table-scroll table-scroll--flush"><table class="table">
        <thead><tr><th>バンド</th><th>曲</th></tr></thead>
        <tbody>
        <?php foreach ($seeks as $b): ?>
            <tr>
                <td><a href="songs_edit?band=<?= (int)$b['band_id'] ?>"><?= h((string)$b['name']) ?></a></td>
                <td><?= (int)$b['seek'] ?> / <?= (int)$b['songs'] ?></td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table></div>
    </details>
<?php endif; ?>
<?php if ($setYears): ?>
    <h2>セットリスト</h2>
    <div class="chapter-years">
    <?php $first = true; foreach ($setYears as $fy => $lives): ?>
        <details<?= $first ? ' open' : '' ?>>
            <?php $first = false; ?>
            <summary><?= h(fmt_year($fy)) ?> <?= $setCounts(array_sum(array_map(static fn($l) => count($l['bands']), $lives)), array_sum(array_column($lives, 'done')), array_sum(array_column($lives, 'unconf'))) ?><?= icon('expand_more') ?></summary>
            <?php foreach ($lives as $l): ?>
                <details class="chapter-live">
                    <summary><?= h($l['name']) ?> <?= $setCounts(count($l['bands']), $l['done'], $l['unconf']) ?><?= icon('expand_more') ?></summary>
                    <ul>
                    <?php foreach ($l['bands'] as $b): ?>
                        <li>
                            <a href="songs_edit?band=<?= (int)$b['band_id'] ?>"><?= h((string)$b['name']) ?></a>
                            <?= $b['setlist_unconfirmed'] && $b['setlist_count'] ? $unconfMark() : '' ?>
                            <?php if (isset($detectLabel[$b['job']])): ?>
                                <span class="job-state chapter-years__act" data-chapter-state="<?= $b['job'] === 'done' ? 'review' : h($b['job']) ?>"><?= $detectLabel[$b['job']] ?></span>
                            <?php elseif ($b['detect'] !== null): ?>
                                <button type="button" class="btn btn--sm btn--ghost" data-detect-retry="<?= (int)$b['band_id'] ?>" data-src="<?= h($b['detect']) ?>">解析</button>
                            <?php endif; ?>
                            <span class="muted small"><?= (int)$b['setlist_count'] ?><?= (int)$b['song_count'] > 0 ? '/' . (int)$b['song_count'] : '' ?></span>
                            <?= setlist_badge((int)$b['setlist_count'], (int)$b['song_count'], (int)$b['linked_count']) ?>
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
