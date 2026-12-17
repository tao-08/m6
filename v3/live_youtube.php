<?php
/**
 * =====================================================================
 *  live_youtube.php?id=ライブID — プレイリストの動画を、そのライブのバンドに割り当てる
 * =====================================================================
 *  ライブの YouTube のリンク（live.youtube_url と live_video）がプレイリストのとき、全部の
 *  中の動画をタイトルでバンドに結び付けて（lib/youtube.php）、確認画面を出す。
 *  いきなり保存はしない（間違って上書きされても気づけないので）。人がプルダウンで確かめてから保存する。
 *
 *  選択肢の初期値:
 *    1. 今入っているリンク（前に人が選んだものを勝手に変えない）
 *    2. 迷わず決まった動画（ほかのバンドと取り合っていない候補は全部）
 *    3. どちらも無ければ「なし」（取り合いの候補だけのバンドは黄色くして、人に選ばせる）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/youtube.php';
require_once __DIR__ . '/lib/history.php'; // 変更履歴（元に戻すための「変更前の状態」を残す）
require_login();

$pdo = db();
$liveId = (int)($_GET['id'] ?? $_POST['live_id'] ?? 0);
$live = live_or_404($pdo, $liveId);

// このライブのバンド（日程順 → 出演順）
$bands = live_bands_by_id($pdo, $liveId, true);

// ---------- 保存 ----------
if (is_post()) {
    verify_csrf();
    $picks = is_array($_POST['v'] ?? null) ? $_POST['v'] : [];
    $existing = band_current_videos($pdo, $liveId); // band_id => 今のリンク（1本目 = band.youtube_url、2本目以降 = band_video）
    $setVideo = $pdo->prepare('UPDATE band SET youtube_url = ? WHERE band_id = ?');
    $delExtra = $pdo->prepare('DELETE FROM band_video WHERE band_id = ?');
    $addExtra = $pdo->prepare('INSERT INTO band_video (band_id, sort_order, url) VALUES (?, ?, ?)');
    $changed = 0;
    $op = null; // 変更履歴。実際に変わるバンドがあったときだけ作る
    $pdo->beginTransaction();
    try {
        // 回すのは DB から取った「このライブのバンド」だけ（POST の band_id を書き換えて他のライブのバンドを変えさせない）
        foreach ($bands as $id => $b) {
            if (!isset($picks[$id]) || !is_array($picks[$id])) {
                continue;
            }
            $before = $existing[$id] ?? [];
            $next = [];
            foreach ($picks[$id] as $pick) {
                if (!is_string($pick) || $pick === '') {
                    continue; // 「なし」
                }
                if (preg_match('/^keep:(\d+)$/', $pick, $m)) {
                    $url = $before[(int)$m[1]] ?? null; // 今のリンクのまま
                } elseif (youtube_video_id_valid($pick)) {
                    $url = youtube_watch_url($pick); // URL はこちらで組み立てる（送られてきた文字列をそのまま保存しない）
                } else {
                    continue; // 改造されたリクエスト。黙って無視する
                }
                if ($url !== null && !in_array($url, $next, true)) {
                    $next[] = $url;
                }
            }
            if ($next !== $before) {
                $op ??= change_begin($pdo, 'youtube', 'バンドの YouTube のリンク', $liveId);
                change_capture($pdo, $op, 'band', $id); // 変更前のリンクを履歴に残す
                $setVideo->execute([$next[0] ?? null, $id]);
                $delExtra->execute([$id]);
                foreach (array_slice($next, 1) as $i => $url) {
                    $addExtra->execute([$id, $i + 1, $url]);
                }
                $changed++;
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    // 2本以上のバンドは、一覧のポップアップに出すタイトルを取っておく（通信なので、コミットの後で）
    youtube_titles_fetch($pdo, array_merge([], ...array_values(array_filter(band_current_videos($pdo, $liveId), static fn($u) => count($u) > 1))));
    flash($changed ? "{$changed} バンドの YouTube のリンクを更新しました" : 'YouTube のリンクは変わっていません');
    redirect('live?id=' . $liveId);
}

// ---------- プレイリストを読んで割り当てる ----------
$error = null;
$videos = [];  // video_id => タイトル
$match = ['bands' => [], 'auto' => [], 'unmatched' => []];
$liveLinks = live_video_urls($pdo, [$live])[$liveId] ?? [];
if (!array_filter(array_map('youtube_playlist_id', $liveLinks))) {
    $error = 'このライブの YouTube のリンクがプレイリスト（…/playlist?list=…）ではありません。ライブを編集でプレイリストのリンクを入れてください';
} elseif (!$bands) {
    $error = 'このライブにはまだバンドが登録されていません';
} else {
    try {
        $videos = youtube_playlists_videos($liveLinks);
    } catch (RuntimeException $e) {
        $error = $e->getMessage();
    }
}

if ($error === null) {
    // タイトルの中で探す名前: バンド名・アーティスト名・アーティストの別称（lib/repository.php の band_match_input）
    $input = band_match_input($pdo, $liveId, $bands);
    $list = [];
    foreach ($videos as $id => $title) {
        $list[] = ['video_id' => $id, 'title' => $title];
    }
    $match = youtube_match_bands($list, $input);
}

$dayTotal = array_count_values(array_map(fn($b) => (int)$b['live_day_id'], $bands)); // 日程ごとのバンド数（「2/10」の分母）

// バンドごとの初期値と状態を決める（動画は複数。1つ目の欄 = band.youtube_url、2つ目以降 = band_video）
$existing = band_current_videos($pdo, $liveId);
$rows = [];
$used = []; // 初期値でどこかのバンドに入った動画
foreach ($bands as $id => $b) {
    $candidates = $match['bands'][$id] ?? [];
    $slots = []; // 欄ごとの選択値
    foreach ($existing[$id] ?? [] as $i => $url) {
        $vid = youtube_video_id($url);
        $slots[] = $vid !== null && isset($videos[$vid]) ? $vid : "keep:$i"; // プレイリストに無い動画は「今のまま」
    }
    if ($slots) {
        $status = 'current';
    } elseif (isset($match['auto'][$id])) {
        $slots = $match['auto'][$id];
        $status = 'auto';
    } else {
        $slots = [''];
        $status = $candidates ? 'pick' : 'none';
    }
    foreach ($slots as $sel) {
        if (isset($videos[$sel])) {
            $used[$sel] = true;
        }
    }
    $rows[$id] = ['band' => $b, 'candidates' => $candidates, 'slots' => $slots, 'status' => $status];
}
$leftover = array_diff_key($videos, $used); // どのバンドにも入っていない動画（確認用に下に並べる）
$autoCount = count(array_filter($rows, fn($r) => $r['status'] === 'auto'));
$pickCount = count(array_filter($rows, fn($r) => $r['status'] === 'pick'));

const YT_STATUS = [
    'current' => ['変更なし', 'pill'],
    'auto'    => ['自動選択', 'pill pill--ok'],
    'pick'    => ['候補から選択してください', 'pill pill--warn'],
    'none'    => ['未登録', 'pill muted'],
];

render_header('YouTube の動画を割り当て', 'lives'); ?>
<nav class="crumbs"><a href="live?id=<?= $liveId ?>"><?= h($live['name']) ?></a><span>/</span><a href="live_edit?id=<?= $liveId ?>">編集</a><span>/</span>YouTube</nav>
<h1 class="display display--sm">YouTube の動画をバンドに割り当て</h1>

<?php if ($error !== null): ?>
    <div class="flash flash--error"><?= h($error) ?></div>
    <p><a class="btn btn--ghost" href="live_edit?id=<?= $liveId ?>">ライブを編集に戻る</a></p>
<?php else: ?>
    <div class="flash flash--info">
        プレイリストの動画 <?= count($videos) ?> 本を読み込み、<?= $autoCount ?> バンドに自動で割り当てました。
        <?php if ($pickCount): ?><strong><?= $pickCount ?> バンドは候補から選択してください。</strong><?php endif; ?>
        確認してから「保存する」を押してください。
    </div>

    <form method="post" class="card form-card" data-yt-form<?= unsaved_attr() ?>>
        <?= csrf_field() ?>
        <input type="hidden" name="live_id" value="<?= $liveId ?>">
        <?php $cards = is_admin(); // ⚠ 実機で確かめるまで管理者だけ。全員に出すときは変数をやめて table--cards を常に付ける ?>
        <div class="table-scroll table-scroll--yt">
            <table class="table table--yt<?= $cards ? ' table--cards' : '' ?>">
                <thead><tr><th>日程</th><th>順</th><th>バンド名</th><th>動画</th><th>状態</th></tr></thead>
                <tbody>
                <?php foreach ($rows as $id => $r): $b = $r['band']; [$statusText, $statusClass] = YT_STATUS[$r['status']]; ?>
                    <tr<?= $r['status'] === 'pick' ? ' class="is-warn"' : '' ?>>
                        <td class="muted cards__meta"><?= h($b['label']) ?></td>
                        <td class="num cards__meta"><?php $total = $dayTotal[(int)$b['live_day_id']]; ?><?= $total > 1 ? (int)$b['play_order'] . '/' . $total : '' ?></td>
                        <td class="cards__title"><?= h($b['name']) ?></td>
                        <td class="cards__wide">
                            <div class="yt-picks">
                                <?php foreach ($r['slots'] as $n => $sel): ?>
                                    <div class="yt-pick"><select name="v[<?= $id ?>][]" aria-label="「<?= h($b['name']) ?>」の動画">
                                        <option value="">なし</option>
                                        <?php if (str_starts_with($sel, 'keep:')): ?>
                                            <option value="<?= h($sel) ?>" selected>今のリンクのまま（<?= h($existing[$id][(int)substr($sel, 5)]) ?>）</option>
                                        <?php endif; ?>
                                        <?php if ($r['candidates']): ?>
                                            <optgroup label="候補">
                                                <?php foreach ($r['candidates'] as $vid): ?>
                                                    <option value="<?= h($vid) ?>"<?= $vid === $sel ? ' selected' : '' ?>><?= h($videos[$vid]) ?></option>
                                                <?php endforeach; ?>
                                            </optgroup>
                                        <?php endif; ?>
                                        <optgroup label="プレイリストのほかの動画">
                                            <?php foreach ($videos as $vid => $title): if (in_array($vid, $r['candidates'], true)) continue; ?>
                                                <option value="<?= h($vid) ?>"<?= $vid === $sel ? ' selected' : '' ?>><?= h($title) ?></option>
                                            <?php endforeach; ?>
                                        </optgroup>
                                    </select><?php if ($n === array_key_last($r['slots'])): // ＋は一番下の欄の右。動画が1本も無いバンドは JS が隠す ?>
                                        <button class="btn btn--ghost btn--sm" type="button" data-yt-add aria-label="「<?= h($b['name']) ?>」に動画を追加" title="動画を追加"><?= icon('add') ?></button>
                                    <?php endif; ?></div>
                                <?php endforeach; ?>
                            </div>
                        </td>
                        <td class="cards__meta"><span class="<?= $statusClass ?>"><?= h($statusText) ?></span></td>
                    </tr>
                <?php endforeach; ?>
                </tbody>
            </table>
        </div>

        <!-- どのバンドにも選ばれていない動画。全部の動画を出しておき、選ばれているものは hidden にする
             プルダウンを変えるたびに JS（assets/app_player.js の setupYoutubeLeftover）が出し入れ・本数を数え直す
             画面の右下に浮かせて、スクロールしても見えるようにする -->
        <details class="yt-float" data-yt-leftover open<?= $leftover ? '' : ' hidden' ?>>
            <summary>未割り当て <span data-yt-left-count><?= count($leftover) ?></span> 本</summary>
            <ul class="yt-leftover">
                <?php foreach ($videos as $vid => $title): ?>
                    <li data-yt-video="<?= h($vid) ?>"<?= isset($leftover[$vid]) ? '' : ' hidden' ?>><a href="<?= h(youtube_watch_url($vid)) ?>" target="_blank" rel="noopener noreferrer"><?= h($title) ?></a></li>
                <?php endforeach; ?>
            </ul>
        </details>

        <div class="form-actions">
            <a class="btn btn--ghost" href="live?id=<?= $liveId ?>">キャンセル</a>
            <button class="btn btn--primary" type="submit">保存する</button>
        </div>
    </form>
<?php endif; ?>
<?php render_footer();
