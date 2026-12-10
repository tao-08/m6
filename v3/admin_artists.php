<?php
/**
 * =====================================================================
 *  admin_artists.php — アーティストの管理（管理者のみ）
 * =====================================================================
 *  アーティスト（artist テーブル）
 *    名前の変更 … artist.name は UNIQUE なので、他のアーティストと同じ名前にはできない（→ 統合を使う）
 *    統合       … 統合先のアーティスト名を入れる。バンド・オムニバスの曲・別称を付け替えてから消す（merge_artist）
 *    オムニバスにする … チェックしたアーティストをコピー元にしているバンドを、まとめてオムニバスにする（make_bands_omnibus）。
 *                  「ボカロバンド」のような、アーティストではない名前で登録されたバンドを片付けるため
 *                  直後だけ「元に戻す」が出る（omnibus_undo。変わったバンドと曲をセッションに覚えておく）
 *    削除       … どのバンド・曲にも使われていないアーティストだけ
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/admin_masters.php';
require_once __DIR__ . '/lib/history.php'; // 変更履歴（lib/history_master.php）
require_once __DIR__ . '/lib/artist_edit.php'; // 名前・ふりがな・別称の保存
require_once __DIR__ . '/lib/autosave.php'; // 自動保存（form[data-autoform]）の 204 / 422
require_admin();

$pdo = db();

// 並べ替え: 列 => [比べる列, 最初に押したときの向き]
const ARTIST_SORTS = ['name' => ['a.name', 'asc'], 'used' => ['used', 'desc'], 'setlist' => ['setlist', 'desc']];
// 選んだ並べ替えはセッションに覚えておく（統合・削除のあとに戻ってきても同じ並びのまま）
if (is_string($_GET['sort'] ?? null) && isset(ARTIST_SORTS[$_GET['sort']])) {
    $_SESSION['admin_artist_sort'] = [$_GET['sort'], in_array($_GET['dir'] ?? '', ['asc', 'desc'], true) ? $_GET['dir'] : ARTIST_SORTS[$_GET['sort']][1]];
}
// ?save_sort: 見出しを押して JS が並べ替えたときに、覚えるためだけに送ってくる。ページは返さない
if (isset($_GET['save_sort'])) {
    http_response_code(204);
    exit;
}

if (is_post()) {
    verify_csrf();
    $action = (string)($_POST['action'] ?? '');
    // 直前のオムニバス化の「元に戻す」に使う記録。ほかの操作をしたら消す（戻すのは直後だけ）
    $undo = $_SESSION['artist_omnibus_undo'] ?? null;
    unset($_SESSION['artist_omnibus_undo']);

    // ================= アーティスト =================
    if ($action === 'artist_save') {
        // 名前・ふりがな・別称の自動保存（行ごとの form[data-autoform data-autoform-blur]）。DB の今の値と違う項目だけ保存する
        //   名前だけ直したのに、ふりがなまで古い値で上書きしてしまわないため。保存できなかった項目があれば、そこで止めて理由を返す
        $id = (int)($_POST['artist_id'] ?? 0);
        $cur = $pdo->prepare('SELECT name, COALESCE(name_kana, \'\') AS name_kana FROM artist WHERE artist_id = ?');
        $cur->execute([$id]);
        $now = $cur->fetch();
        $error = null;
        if (!$now) {
            $error = 'アーティストが見つかりません';
        } else {
            $al = $pdo->prepare('SELECT name FROM artist_alias WHERE artist_id = ? ORDER BY name');
            $al->execute([$id]);
            $oldAliases = $al->fetchAll(PDO::FETCH_COLUMN);
            try {
                foreach (['name', 'name_kana', 'aliases'] as $field) {
                    if (!isset($_POST[$field]) || !is_string($_POST[$field])) {
                        continue;
                    }
                    $value = trim($_POST[$field]);
                    if ($field === 'aliases') {
                        $list = artist_alias_list($value);
                        sort($list);
                        if ($list === $oldAliases) {
                            continue;
                        }
                    } elseif ($value === (string)$now[$field]) {
                        continue;
                    }
                    artist_edit_field($pdo, $id, $field, $value);
                }
            } catch (InvalidArgumentException $e) {
                $error = $e->getMessage();
            }
        }
        if (autosave_requested($_SERVER)) {
            $error === null ? autosave_done() : autosave_fail($error);
        }
        if ($error !== null) {
            flash($error, 'error');
        }
        redirect('admin_artists');
    }
    if ($action === 'omnibus_undo') {
        // オムニバスにする前の形に戻す: バンドのコピー元を戻し、オムニバス化で書き込んだ曲のアーティストを NULL（= バンドと同じ）に戻す
        //   その後に統合・削除されたアーティストには戻せないので、そのバンドは飛ばす
        if (!is_array($undo)) {
            flash('元に戻せる操作がありません', 'error');
            redirect('admin_artists');
        }
        $pdo->beginTransaction();
        try {
            $n = 0;
            $back = $pdo->prepare('UPDATE band b JOIN artist a ON a.artist_id = ? SET b.is_omnibus = 0, b.artist_id = a.artist_id
                WHERE b.band_id = ? AND b.is_omnibus = 1');
            foreach ($undo['bands'] as $bandId => $artistId) {
                $back->execute([(int)$artistId, (int)$bandId]);
                $n += $back->rowCount();
            }
            if ($undo['songs']) {
                $in = implode(',', array_fill(0, count($undo['songs']), '?'));
                $pdo->prepare("UPDATE song SET artist_id = NULL WHERE song_id IN ($in)")->execute(array_map('intval', $undo['songs']));
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        flash("バンド {$n} 組を元に戻しました");
        redirect('admin_artists');
    }
    if ($action === 'omnibus') {
        // チェックボックスは name="artist_ids[]" なので配列で届く（配列でなければ何もしない）
        $ids = is_array($_POST['artist_ids'] ?? null) ? $_POST['artist_ids'] : [];
        if (!$ids) {
            flash('オムニバスにするアーティストにチェックを入れてください', 'error');
        } else {
            $pdo->beginTransaction();
            try {
                // 元に戻すために、変わるバンド（band_id => コピー元）と、アーティストを書き込まれる曲を先に覚えておく（make_bands_omnibus と同じ条件）
                $ids = array_values(array_unique(array_map('intval', $ids)));
                $in = implode(',', array_fill(0, count($ids), '?'));
                $st = $pdo->prepare("SELECT band_id, artist_id FROM band WHERE is_omnibus = 0 AND artist_id IN ($in)");
                $st->execute($ids);
                $bands = $st->fetchAll(PDO::FETCH_KEY_PAIR);
                $st = $pdo->prepare("SELECT s.song_id FROM song s JOIN band b ON b.band_id = s.band_id
                    WHERE b.is_omnibus = 0 AND b.artist_id IN ($in) AND s.artist_id IS NULL");
                $st->execute($ids);
                $songs = $st->fetchAll(PDO::FETCH_COLUMN);
                $n = make_bands_omnibus($pdo, $ids);
                $pdo->commit();
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
            if ($n > 0) {
                $_SESSION['artist_omnibus_undo'] = ['bands' => $bands, 'songs' => $songs, 'n' => $n, 'shown' => false];
            } else {
                flash('オムニバスにするバンドがありませんでした', 'error');
            }
        }
        redirect('admin_artists');
    }
    $id = (int)($_POST['artist_id'] ?? 0);
    $st = $pdo->prepare('SELECT a.name, (SELECT COUNT(*) FROM (' . artist_plays_sql() . ') p WHERE p.artist_id = a.artist_id) AS used
        FROM artist a WHERE a.artist_id = ?');
    $st->execute([$id]);
    $target = $st->fetch();

    if (!$target) {
        flash('アーティストが見つかりません', 'error');
    } elseif ($action === 'merge') {
        // 統合先は名前で受け取る（アーティストは数百あるので、行ごとに <select> を置くと重い。datalist で候補を出す）
        $toName = trim((string)($_POST['to_name'] ?? ''));
        $st = $pdo->prepare('SELECT artist_id FROM artist WHERE name = ?');
        $st->execute([$toName]);
        $toId = (int)$st->fetchColumn();
        if ($toId === 0 || $toId === $id) {
            flash('統合先を一覧にある別のアーティストから選んでください', 'error');
        } else {
            change_master_begin($pdo, 'artist', "アーティスト「{$target['name']}」を「{$toName}」に統合", [$id, $toId]); // バンド・曲・別称の付き先ごと、変更前を残す
            $pdo->beginTransaction();
            try {
                merge_artist($pdo, $id, $toId);
                $pdo->commit();
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
            flash("「{$target['name']}」を「{$toName}」に統合しました。バンド {$target['used']} 組を付け替えました");
        }
    } elseif ($action === 'delete') {
        if ((int)$target['used'] > 0) {
            flash("「{$target['name']}」は {$target['used']} 組のバンドで使われているので削除できません", 'error');
        } else {
            change_master_begin($pdo, 'artist', "アーティスト「{$target['name']}」を削除", [$id]);
            $pdo->prepare('DELETE FROM artist WHERE artist_id = ?')->execute([$id]);
            flash("「{$target['name']}」を削除しました");
        }
    }
    redirect('admin_artists');
}

// アーティストごとに「何組のバンドがコピーしたか」（オムニバスは曲ごとのアーティストで数える）
//   setlist = そのうちセットリストを登録し終えたバンドの数（曲数がタイムテーブルの曲数以上。setlist_badge と同じ基準）
// 並べ替え（?sort=name|used|setlist&dir=asc|desc。覚えるのはファイルの最初）。
//   SQL は名前の順で取って（_i）、ほかの並びは PHP で作る。見出しを押したら JS が再読み込みなしで並べ替える（sort_positions）
[$sort, $dir] = $_SESSION['admin_artist_sort'] ?? ['name', ARTIST_SORTS['name'][1]];
$artists = $pdo->query('SELECT a.artist_id, a.name, a.name_kana, COUNT(p.band_id) AS used,
        COUNT(CASE WHEN b.song_count > 0 AND b.song_count <= (SELECT COUNT(*) FROM song s WHERE s.band_id = b.band_id AND s.is_se = 0) THEN 1 END) AS setlist
    FROM artist a
    LEFT JOIN (' . artist_plays_sql() . ') p ON p.artist_id = a.artist_id
    LEFT JOIN band b ON b.band_id = p.band_id
    GROUP BY a.artist_id, a.name, a.name_kana
    ORDER BY a.name')->fetchAll();
// 別称（artist_id => [別称, ...]）。別称の入力欄に「、」区切りで入れる
$aliasesBy = [];
foreach ($pdo->query('SELECT artist_id, name FROM artist_alias ORDER BY name') as $r) {
    $aliasesBy[(int)$r['artist_id']][] = $r['name'];
}
foreach ($artists as $i => &$a) {
    $a['_i'] = $i;
}
unset($a);
// 名前は DB の並び（_i）。バンド・セットリストは数 → 同じなら名前の順
$artistCmp = static function (array $a, array $b, string $sort, string $dir): int {
    $cmp = $sort === 'name' ? $a['_i'] <=> $b['_i'] : (int)$a[$sort] <=> (int)$b[$sort];
    return ($dir === 'desc' ? -$cmp : $cmp) ?: $a['_i'] <=> $b['_i'];
};
usort($artists, static fn($a, $b) => $artistCmp($a, $b, $sort, $dir));
$positions = sort_positions($artists, sort_keys(array_map(static fn($c) => $c[1], ARTIST_SORTS), false), $artistCmp);

// ---- 名前が似ているアーティストのペア（members_merge と同じ作り。全部 × 全部を比べる） ----
$artistPairs = [];
$byName = $artists;
usort($byName, static fn($x, $y) => strcmp($x['name'], $y['name'])); // 並べ替えに関係なく、ペアの順番は名前順
$keys = array_map(static fn($a) => artist_key($a['name']), $byName);
for ($i = 0; $i < count($byName); $i++) {
    for ($j = $i + 1; $j < count($byName); $j++) {
        if (artists_look_similar($keys[$i], $keys[$j])) {
            $artistPairs[] = [$byName[$i], $byName[$j]];
        }
    }
}

// オムニバス化の直後だけ「元に戻す」を出す（1回表示したら、再読み込みでは出さない）
$undoBar = null;
if (isset($_SESSION['artist_omnibus_undo']) && !$_SESSION['artist_omnibus_undo']['shown']) {
    $undoBar = (int)$_SESSION['artist_omnibus_undo']['n'];
    $_SESSION['artist_omnibus_undo']['shown'] = true;
}

render_header('アーティスト');
?>
<section class="hero">
    <div>
        <?= admin_crumbs() ?>
        <h1 class="display display--sm">アーティスト</h1>
        <p class="muted">名前・ふりがな・別称は欄を離れると保存されます。統合、削除、オムニバス化もできます。</p>
    </div>
    <dl class="stats"><div><dt>アーティスト</dt><dd><?= count($artists) ?></dd></div></dl>
</section>

<?php if ($undoBar !== null): ?>
<form method="post" class="card undo-bar no-print"><?= csrf_field() ?>
    <input type="hidden" name="action" value="omnibus_undo">
    <span>バンド <?= $undoBar ?> 組をオムニバスにしました</span>
    <button class="btn btn--sm" type="submit"><?= icon('undo') ?>元に戻す</button>
</form>
<?php endif; ?>

<?php if ($artistPairs): ?>
<details class="similar-pairs no-print">
    <summary class="section-title">名前が似ているアーティスト <span class="muted small"><?= count($artistPairs) ?></span></summary>
    <div class="merge-list">
        <?php foreach ($artistPairs as [$a, $b]): ?>
            <div class="card merge-item">
                <div class="merge-item__names">
                    <a href="artist?id=<?= (int)$a['artist_id'] ?>" class="strong"><?= h($a['name']) ?></a> <span class="muted small"><?= (int)$a['used'] ?>バンド</span>
                    <span class="muted"><?= icon('swap_horiz') ?></span>
                    <a href="artist?id=<?= (int)$b['artist_id'] ?>" class="strong"><?= h($b['name']) ?></a> <span class="muted small"><?= (int)$b['used'] ?>バンド</span>
                </div>
                <div class="merge-item__actions">
                    <!-- 「◯◯に統合」= そっちの名前を残す。もう片方のバンド・曲が付け替わり、もう片方の名前は別称として残る -->
                    <?php foreach ([[$b, $a], [$a, $b]] as [$from, $to]): ?>
                        <form method="post" data-confirm="「<?= h($from['name']) ?>」を「<?= h($to['name']) ?>」に統合します。「<?= h($from['name']) ?>」は消えて、別称として残ります。元に戻せません。"><?= csrf_field() ?>
                            <input type="hidden" name="action" value="merge">
                            <input type="hidden" name="artist_id" value="<?= (int)$from['artist_id'] ?>">
                            <input type="hidden" name="to_name" value="<?= h($to['name']) ?>">
                            <button class="btn btn--sm" type="submit">「<?= h($to['name']) ?>」に統合</button>
                        </form>
                    <?php endforeach; ?>
                </div>
            </div>
        <?php endforeach; ?>
    </div>
</details>
<?php endif; ?>

<h2 class="section-title">すべてのアーティスト</h2>
<!-- 絞り込みの欄は一般のアーティスト一覧（artists.php）と同じ .search。候補は検索ページと同じポップアップ（data-suggest-local。名前・ふりがな・別称で当たる） -->
<div class="toolbar no-print">
    <input type="search" autocomplete="off" class="search" placeholder="アーティスト名で検索" data-filter="[data-artist-row]" data-suggest-local="[data-artist-row]" aria-label="アーティスト名で検索">
</div>
<!-- 行の中にも名前の変更などのフォームがある（フォームは入れ子にできない）ので、チェックボックスは form="omnibus-form" でこのフォームに属させる -->
<form method="post" id="omnibus-form" class="form-actions omnibus-bar only-wide no-print"
      data-confirm="チェックしたアーティストのバンドをオムニバスにします。"><?= csrf_field() ?>
          <input type="hidden" name="action" value="omnibus">
    <span class="muted small"><b data-omnibus-count>0</b>件選択</span>
    <button class="btn btn--primary btn--sm" type="submit" data-omnibus-submit disabled>バンドをオムニバスにする</button>
</form>

<div class="card table-card">
    <div class="table-scroll table-scroll--flush">
    <table class="table table--edit artist-table" data-client-sort data-sort-save="admin_artists?save_sort=1" data-sort-current="<?= h($sort) ?>" data-dir-current="<?= h($dir) ?>">
        <thead><tr><th>オムニバス</th><?= sort_button_th('name', 'アーティスト名', $sort, $dir, 'asc') ?><th>ふりがな</th><th>別称</th><?= sort_button_th('used', 'バンド', $sort, $dir, 'desc', 'num') ?><?= sort_button_th('setlist', 'セットリスト', $sort, $dir, 'desc') ?><th>他のアーティストに統合</th><th></th><th class="only-narrow"></th></tr></thead>
        <tbody>
        <?php foreach ($artists as $i => $a): ?>
            <tr id="row-<?= (int)$a['artist_id'] ?>" data-pos="<?= h(json_encode($positions[$i])) ?>" data-artist-row data-text="<?= h($a['name']) ?>" data-kana="<?= h($a['name_kana'] ?? '') ?>" data-alias="<?= h(implode('、', $aliasesBy[(int)$a['artist_id']] ?? [])) ?>" data-used="<?= (int)$a['used'] ?>">
                <td><input type="checkbox" name="artist_ids[]" value="<?= (int)$a['artist_id'] ?>" form="omnibus-form" data-omnibus-check aria-label="「<?= h($a['name']) ?>」のバンドをオムニバスにする"<?= (int)$a['used'] === 0 ? ' disabled ' . tip_attr('バンドがありません') : '' ?>></td>
                <?php // 名前・ふりがな・別称: 保存ボタンは無い。欄を離れると、行ごとの form#artist-form-ID（下の artist-forms）が自動保存する。欄は form 属性でそのフォームに属する（スマホはシートに移っても属したまま） ?>
                <?php $af = 'artist-form-' . (int)$a['artist_id']; ?>
                <td><?php $aliasText = implode('、', $aliasesBy[(int)$a['artist_id']] ?? []); $kanaLine = trim(($a['name_kana'] ?? '') . ($aliasText !== '' ? "（{$aliasText}）" : '')); ?><small class="only-narrow rowedit-kana"><?= h($kanaLine) ?></small><span class="only-narrow rowedit-name"><?= h($a['name']) ?></span><div class="only-wide" data-artist-slot="name"><input class="autosave" name="name" form="<?= $af ?>" autocomplete="off" value="<?= h($a['name']) ?>" maxlength="100" required aria-label="アーティスト名"></div></td>
                <td data-artist-slot="name_kana"><input class="autosave" name="name_kana" form="<?= $af ?>" autocomplete="off" value="<?= h($a['name_kana'] ?? '') ?>" maxlength="100" aria-label="ふりがな"></td>
                <td data-artist-slot="aliases"><input class="autosave" name="aliases" form="<?= $af ?>" autocomplete="off" value="<?= h(implode('、', $aliasesBy[(int)$a['artist_id']] ?? [])) ?>" aria-label="別称"></td>
                <td class="num"><a href="artist?id=<?= (int)$a['artist_id'] ?>"><?= (int)$a['used'] ?></a></td>
                <td>
                    <?php if ((int)$a['used'] > 0 && (int)$a['setlist'] === (int)$a['used']): // 全部のバンドが登録済 → ✓ ?>
                        <?= check_badge('セットリスト登録済み（全' . (int)$a['used'] . '組）', 'セットリスト') ?>
                    <?php elseif ((int)$a['setlist'] > 0): ?>
                        <span class="muted small"><?= (int)$a['setlist'] ?>/<?= (int)$a['used'] ?> 組</span>
                    <?php endif; ?>
                </td>
                <td data-artist-slot="merge">
                    <form method="post" class="row-form" data-confirm="「<?= h($a['name']) ?>」を入力したアーティストに統合します。「<?= h($a['name']) ?>」は消えて、別称として残ります。元に戻せません。"><?= csrf_field() ?>
                        <input type="hidden" name="action" value="merge">
                        <input type="hidden" name="artist_id" value="<?= (int)$a['artist_id'] ?>">
                        <input autocomplete="off" name="to_name" list="dl-artists" required placeholder="統合先" aria-label="統合先のアーティスト">
                        <button class="btn btn--ghost btn--sm" type="submit">統合</button>
                    </form>
                </td>
                <td class="num" data-artist-slot="delete">
                    <?php if ((int)$a['used'] > 0): ?>
                        <?= trash_disabled('使用されているため削除できません') ?>
                    <?php else: ?>
                        <form method="post" class="inline-form" data-confirm="「<?= h($a['name']) ?>」を削除します。よろしいですか？"><?= csrf_field() ?>
                            <input type="hidden" name="action" value="delete">
                            <input type="hidden" name="artist_id" value="<?= (int)$a['artist_id'] ?>">
                            <button class="btn-trash" type="submit" aria-label="「<?= h($a['name']) ?>」を削除" title="削除"><?= icon('delete') ?></button>
                        </form>
                    <?php endif; ?>
                </td>
                <td class="num only-narrow"><button class="btn-move btn-row-edit" type="button" data-artist-edit aria-label="「<?= h($a['name']) ?>」を編集" title="編集"><?= icon('edit') ?></button></td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table>
    </div>
</div>
<?php // 名前・ふりがな・別称の自動保存フォーム（行ごとに1つ。表の中には form を置けないので、欄が form 属性で属する）。data-autoform-blur = 欄を離れたときだけ保存（打ち途中の名前が検索・バンドに出ないように） ?>
<div hidden><?php foreach ($artists as $a): ?><form method="post" id="artist-form-<?= (int)$a['artist_id'] ?>" data-autoform data-autoform-blur><?= csrf_field() ?><input type="hidden" name="action" value="artist_save"><input type="hidden" name="artist_id" value="<?= (int)$a['artist_id'] ?>"></form><?php endforeach; ?></div>
<?php // スマホの ✎ で開くシート。アーティストは数百あるので1つだけ置き、開くときに行の入力欄・フォームをそのまま移す（JS: setupArtistSheet）。閉じたら行に戻す ?>
<?= sheet_open('artist-sheet', '') ?>
    <div class="sheet__group"><span class="sheet__label">名前</span><div data-sheet-slot="name"></div></div>
    <div class="sheet__group"><span class="sheet__label">ふりがな</span><div data-sheet-slot="name_kana"></div></div>
    <div class="sheet__group"><span class="sheet__label">別称</span><div data-sheet-slot="aliases"></div></div>
    <div class="sheet__group"><span class="sheet__label">他のアーティストに統合</span><div data-sheet-slot="merge"></div></div>
    <div class="sheet__foot">
        <form method="post" data-artist-omnibus data-confirm=""><?= csrf_field() ?>
            <input type="hidden" name="action" value="omnibus">
            <input type="hidden" name="artist_ids[]" value="">
            <button class="btn btn--ghost btn--sm" type="submit">バンドをオムニバスにする</button>
        </form>
        <div data-sheet-slot="delete"></div>
    </div>
<?= sheet_close() ?>
<!-- 統合先の入力候補 -->
<datalist id="dl-artists"><?php foreach ($artists as $a): ?><option value="<?= h($a['name']) ?>"><?php endforeach; ?></datalist>
<?php render_footer();
