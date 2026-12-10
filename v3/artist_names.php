<?php
/**
 * =====================================================================
 *  artist_names.php — 保存済みのアーティスト名を原表記にそろえる（管理者のみ）
 * =====================================================================
 *  曲（track）とマイアルバム（member_favorite_album）は、保存した時点の名前を持っている。
 *  検索を直しても、すでに保存した分はカタカナ（ザ・ビートルズ）のまま。
 *  ここで Spotify から取り直し、変わるものだけを「今の名前 → 新しい名前」で見せて、反映する。
 *
 *  GET  ?kind=track|album&offset=N&n=10|30|50|100 … その N 件目から n 件（既定30）を取り直して、変わるものを出す
 *  POST kind, ids[]               … 出した変更のうち、チェックのあるものを反映する（サーバーが取り直して書く）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/albums.php';
require_once __DIR__ . '/lib/tracks.php';
require_admin();

@set_time_limit(180); // 1件につき Spotify を2回呼ぶので、件数が多いと時間がかかる

// 取り直す対象: アーティスト名がカタカナだけのもの。漢字・ひらがな・英字・数字がある名前は、そのままでよいので除く
const AN_KATAKANA = "artist_name REGEXP '[ァ-ヶ]' AND artist_name NOT REGEXP '[ぁ-ゖ一-龥々a-zA-Z0-9]'";

$pdo = db();
$perPage = in_array((int)($_REQUEST['n'] ?? 0), [10, 30, 50, 100], true) ? (int)$_REQUEST['n'] : 30; // 1回に取り直す件数
$kind = ($_REQUEST['kind'] ?? 'track') === 'album' ? 'album' : 'track';

/** 保存済みの Spotify の行（id は "ID" 1つで行を指す文字列） */
function an_rows(PDO $pdo, string $kind, int $offset, int $limit): array
{
    if ($kind === 'track') {
        $sql = "SELECT track_id AS id, title, artist_name FROM track WHERE source = 'spotify' AND " . AN_KATAKANA . " ORDER BY track_id LIMIT ? OFFSET ?";
    } else {
        $sql = "SELECT album_id AS id, MAX(title) AS title, MAX(artist_name) AS artist_name FROM member_favorite_album WHERE source = 'spotify' AND " . AN_KATAKANA . " GROUP BY album_id ORDER BY album_id LIMIT ? OFFSET ?";
    }
    $st = $pdo->prepare($sql);
    $st->bindValue(1, $limit, PDO::PARAM_INT);
    $st->bindValue(2, $offset, PDO::PARAM_INT);
    $st->execute();
    return $st->fetchAll();
}

function an_total(PDO $pdo, string $kind): int
{
    $sql = $kind === 'track'
        ? "SELECT COUNT(*) FROM track WHERE source = 'spotify' AND " . AN_KATAKANA
        : "SELECT COUNT(DISTINCT album_id) FROM member_favorite_album WHERE source = 'spotify' AND " . AN_KATAKANA;
    return (int)$pdo->query($sql)->fetchColumn();
}

/** Spotify から取り直した新しい名前。取れなければ null */
function an_fresh(string $kind, string $id): ?string
{
    $x = $kind === 'track' ? spotify_lookup_track($id) : spotify_lookup_album($id);
    return $x === null ? null : (string)$x['artist_name'];
}

$done = null;
if (is_post()) {
    verify_csrf();
    $ids = array_filter((array)($_POST['ids'] ?? []), 'is_string');
    $n = 0;
    foreach ($ids as $id) {
        if (!spotify_valid_id($id)) {
            continue;
        }
        $name = an_fresh($kind, $id);
        if ($name === null || $name === '') {
            continue;
        }
        $cur = $pdo->prepare($kind === 'track'
            ? "SELECT artist_name FROM track WHERE source = 'spotify' AND track_id = ?"
            : "SELECT MAX(artist_name) FROM member_favorite_album WHERE source = 'spotify' AND album_id = ?");
        $cur->execute([$id]);
        if (count(explode(', ', $name)) !== count(explode(', ', (string)$cur->fetchColumn()))) {
            continue; // 人数が違うものは書き換えない（画面にも出していない）
        }
        $sql = $kind === 'track'
            ? "UPDATE track SET artist_name = ? WHERE source = 'spotify' AND track_id = ?"
            : "UPDATE member_favorite_album SET artist_name = ? WHERE source = 'spotify' AND album_id = ?";
        $pdo->prepare($sql)->execute([$name, $id]);
        $n++;
    }
    $done = $n;
}

$offset = max(0, (int)($_GET['offset'] ?? ($_POST['offset'] ?? 0)));
$total = an_total($pdo, $kind);
$changes = [];
$failed = 0;
$check = isset($_GET['check']); // 開いただけでは Spotify を呼ばない（回数制限を使い切らないため）
if ($check && spotify_enabled()) {
    foreach (an_rows($pdo, $kind, $offset, $perPage) as $r) {
        usleep(150000); // Spotify の回数制限（429）に当たりにくくする
        $new = an_fresh($kind, (string)$r['id']);
        if ($new === null) {
            $failed++;
            if (str_contains(spotify_why(), '回数制限') || str_contains(spotify_why(), '429')) {
                break; // 回数制限に当たったら、続けて叩かずにやめる（解除が遅れるため）
            }
        } elseif ($new !== '' && $new !== $r['artist_name'] && count(explode(', ', $new)) === count(explode(', ', (string)$r['artist_name']))) { // 人数が違うものは表記の違いではない（共演者の追加など）ので出さない
            $changes[] = $r + ['new' => $new];
        }
    }
}
$end = min($total, $offset + $perPage);

render_header('アーティスト名');
?>
<section class="hero">
    <div>
        <?= admin_crumbs() ?>
        <h1 class="display display--sm">アーティスト名</h1>
        <p class="muted">保存済みの名前を、Spotify の原表記に取り直します。</p>
    </div>
    <dl class="stats"><div><dt><?= $kind === 'track' ? '曲' : 'アルバム' ?></dt><dd><?= $total ?></dd></div></dl>
</section>

<nav class="tabs" aria-label="対象">
    <a class="tab <?= $kind === 'track' ? 'is-active' : '' ?>" href="artist_names?kind=track&amp;n=<?= $perPage ?>&amp;check=1">曲</a>
    <a class="tab <?= $kind === 'album' ? 'is-active' : '' ?>" href="artist_names?kind=album&amp;n=<?= $perPage ?>&amp;check=1">マイアルバム</a>
    <a class="tab" href="artist_names_pick">名前を選ぶ</a>
</nav>
<nav class="tabs" aria-label="件数">
    <?php foreach ([10, 30, 50, 100] as $n): ?>
        <a class="tab <?= $perPage === $n ? 'is-active' : '' ?>" href="artist_names?kind=<?= h($kind) ?>&amp;offset=<?= $offset ?>&amp;n=<?= $n ?>&amp;check=1"><?= $n ?>件</a>
    <?php endforeach; ?>
</nav>

<?php $until = max(spotify_blocked_until('search') ?? 0, spotify_blocked_until($kind === 'track' ? 'tracks' : 'albums') ?? 0) ?: null; ?>
<?php if ($until !== null): ?><p class="muted">回数制限中（<?= h(date('n/j H:i', $until)) ?>まで）</p><?php endif; ?>
<?php if ($done !== null): ?><p class="muted"><?= (int)$done ?>件を反映しました</p><?php endif; ?>

<div class="card table-card">
    <form method="post"><?= csrf_field() ?>
        <input type="hidden" name="kind" value="<?= h($kind) ?>">
        <input type="hidden" name="offset" value="<?= $offset ?>">
        <input type="hidden" name="n" value="<?= $perPage ?>">
        <div class="table-scroll table-scroll--flush">
        <table class="table">
            <thead><tr><th></th><th>タイトル</th><th>今</th><th>変更後</th></tr></thead>
            <tbody>
            <?php foreach ($changes as $c): ?>
                <tr>
                    <td><input type="checkbox" name="ids[]" value="<?= h((string)$c['id']) ?>" checked aria-label="反映する"></td>
                    <td><?= h((string)$c['title']) ?></td>
                    <td><?= h((string)$c['artist_name']) ?></td>
                    <td><strong><?= h($c['new']) ?></strong></td>
                </tr>
            <?php endforeach; ?>
            <?php if (!$changes): ?>
                <tr><td colspan="4" class="muted"><?= $total === 0 ? 'ありません' : ($check ? '変わるものはありません' : '「調べる」を押すと取り直します') ?></td></tr>
            <?php endif; ?>
            </tbody>
        </table>
        </div>
        <div class="form-actions">
            <span class="muted"><?= $total ? ($offset + 1) . '〜' . $end . '件目' : '' ?><?= $failed ? "・取れなかった{$failed}件（" . h(spotify_why() ?: '見つかりません') . '）' : '' ?></span>
            <?php if ($changes): ?><button class="btn" type="submit">反映</button><?php endif; ?>
            <?php if (!$check && $total): ?>
                <a class="btn" href="artist_names?kind=<?= h($kind) ?>&amp;offset=<?= $offset ?>&amp;n=<?= $perPage ?>&amp;check=1">調べる</a>
            <?php endif; ?>
            <?php if ($check && $end < $total): ?>
                <a class="btn btn--ghost" href="artist_names?kind=<?= h($kind) ?>&amp;offset=<?= $end ?>&amp;n=<?= $perPage ?>&amp;check=1">次の<?= $perPage ?>件</a>
            <?php endif; ?>
        </div>
    </form>
</div>
<?php render_footer();
