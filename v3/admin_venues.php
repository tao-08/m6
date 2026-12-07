<?php
/**
 * =====================================================================
 *  admin_venues.php — 会場の管理（管理者のみ）
 * =====================================================================
 *  会場（venue テーブル）
 *    名前の変更 … venue.name は UNIQUE なので、他の会場と同じ名前にはできない（→ 統合を使う）
 *    統合       … 使っている日程を統合先に付け替えてから消す
 *    削除       … 日程で使われている会場は消せない（外部キーは ON DELETE SET NULL なので DB は消させてくれるが、
 *                  消すとその日程の会場が「未設定」になってしまうため、ここで止めている）
 *    順番       … ≡ のドラッグで venue.sort_order を並べ替える（api_sort_order.php。会場リストの並びと同じ）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/admin_masters.php';
require_once __DIR__ . '/lib/history.php'; // 変更履歴（lib/history_master.php）
require_once __DIR__ . '/lib/attach_image.php';
require_once __DIR__ . '/lib/autosave.php'; // 自動保存（form[data-autoform]）の 204 / 422
require_admin();

$pdo = db();

if (is_post()) {
    verify_csrf();
    $action = (string)($_POST['action'] ?? '');
    $auto = autosave_requested($_SERVER); // 改名の自動保存（統合・削除はボタンのまま）。成功は 204、失敗は 422（lib/autosave.php）

    // ================= 会場 =================
    $id = (int)($_POST['venue_id'] ?? 0);
    $st = $pdo->prepare('SELECT v.name, (SELECT COUNT(*) FROM live_day d WHERE d.venue_id = v.venue_id) AS used
        FROM venue v WHERE v.venue_id = ?');
    $st->execute([$id]);
    $target = $st->fetch();

    if (!$target) {
        $auto ? autosave_fail('会場が見つかりません') : flash('会場が見つかりません', 'error');
    } elseif ($action === 'rename') {
        $name = trim((string)($_POST['name'] ?? ''));
        $dup = $pdo->prepare('SELECT 1 FROM venue WHERE name = ? AND venue_id <> ?');
        $dup->execute([$name, $id]);
        if ($name === '' || mb_strlen($name) > 50) {
            $auto ? autosave_fail('会場名は1〜50文字で入力してください') : flash('会場名は1〜50文字で入力してください', 'error');
        } elseif ($dup->fetchColumn()) {
            $auto ? autosave_fail("「{$name}」という会場はすでにあります。統合を使ってください") : flash("「{$name}」という会場はすでにあります。統合を使ってください", 'error');
        } elseif ($name !== $target['name']) {
            change_master_begin($pdo, 'venue', "会場「{$target['name']}」を「{$name}」に変更", [$id]);
            $pdo->prepare('UPDATE venue SET name = ? WHERE venue_id = ?')->execute([$name, $id]);
            $auto ? autosave_done() : flash("「{$target['name']}」を「{$name}」に変更しました");
        } elseif ($auto) {
            autosave_done(); // 名前が同じ（打ち直して元に戻った）
        }
    } elseif ($action === 'merge') {
        // 統合: この会場を使っている日程を統合先に付け替えてから、この会場を消す
        $toId = (int)($_POST['to_id'] ?? 0);
        $st = $pdo->prepare('SELECT name FROM venue WHERE venue_id = ?');
        $st->execute([$toId]);
        $toName = $st->fetchColumn();
        if ($toName === false || $toId === $id) {
            flash('別々の会場を選んでください', 'error');
        } else {
            // 付け替えと削除は「両方成功」か「両方なし」にしたいのでトランザクションにする。
            // 先に付け替える: 先に消すと ON DELETE SET NULL で日程の会場が空になってしまう
            $files = attach_files_of($pdo, 'venue', [$id]); // 画像の行は CASCADE で消えるので、ファイル名を先に集める
            change_master_begin($pdo, 'venue', "会場「{$target['name']}」を「{$toName}」に統合", [$id, $toId]); // 付け替える日程の ID ごと、変更前を残す
            $pdo->beginTransaction();
            try {
                $pdo->prepare('UPDATE live_day SET venue_id = ? WHERE venue_id = ?')->execute([$toId, $id]);
                $pdo->prepare('DELETE FROM venue WHERE venue_id = ?')->execute([$id]);
                $pdo->commit();
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
            array_map('live_image_unlink', $files);
            flash("「{$target['name']}」を「{$toName}」に統合しました。日程 {$target['used']} 件を付け替えました");
        }
    } elseif ($action === 'delete') {
        if ((int)$target['used'] > 0) {
            flash("「{$target['name']}」は {$target['used']} 件の日程で使われているので削除できません", 'error');
        } else {
            $files = attach_files_of($pdo, 'venue', [$id]);
            change_master_begin($pdo, 'venue', "会場「{$target['name']}」を削除", [$id]);
            $pdo->prepare('DELETE FROM venue WHERE venue_id = ?')->execute([$id]);
            array_map('live_image_unlink', $files);
            flash("「{$target['name']}」を削除しました");
        }
    }
    redirect('admin_venues');
}

$venues = $pdo->query('SELECT v.venue_id, v.name, COUNT(d.live_day_id) AS used
    FROM venue v LEFT JOIN live_day d ON d.venue_id = v.venue_id
    GROUP BY v.venue_id, v.name, v.sort_order
    ORDER BY v.sort_order, v.name')->fetchAll();

// 会場ごとに使っている日程（件数に乗せる・押すと日程のポップアップが出る）。新しい順
$days = [];
foreach ($pdo->query('SELECT d.venue_id, d.live_day_id, d.live_id, d.label, l.fiscal_year, l.name AS live_name
    FROM live_day d JOIN live l ON l.live_id = d.live_id
    WHERE d.venue_id IS NOT NULL
    ORDER BY d.held_on IS NULL, d.held_on DESC, l.fiscal_year DESC, d.live_day_id DESC') as $d) {
    $days[(int)$d['venue_id']][] = [
        'href' => 'live?id=' . (int)$d['live_id'] . '#day-' . (int)$d['live_day_id'],
        'name' => $d['fiscal_year'] . ' ' . $d['live_name'] . ' ' . $d['label'],
    ];
}

render_header('会場');

// 行の中（PC）とスマホのシートで同じフォームを使う
$renameForm = function (array $v): void { ?>
    <form method="post" class="row-form" data-autoform><?= csrf_field() ?>
        <input type="hidden" name="action" value="rename">
        <input type="hidden" name="venue_id" value="<?= (int)$v['venue_id'] ?>">
        <input autocomplete="off" name="name" value="<?= h($v['name']) ?>" maxlength="50" required aria-label="会場名" data-sheet-title>
        <button class="btn btn--ghost btn--sm" type="submit" data-autoform-hide>名前を変更</button>
    </form>
<?php };
$mergeForm = function (array $v) use ($venues): void {
    if (count($venues) < 2) return; ?>
    <form method="post" class="row-form" data-confirm="「<?= h($v['name']) ?>」を選んだ会場に統合します。「<?= h($v['name']) ?>」は消えて元に戻せません。よろしいですか？"><?= csrf_field() ?>
        <input type="hidden" name="action" value="merge">
        <input type="hidden" name="venue_id" value="<?= (int)$v['venue_id'] ?>">
        <select name="to_id" required aria-label="統合先の会場">
            <option value="">統合先を選択</option>
            <?php foreach ($venues as $to): if ($to['venue_id'] === $v['venue_id']) continue; ?>
                <option value="<?= (int)$to['venue_id'] ?>"><?= h($to['name']) ?></option>
            <?php endforeach; ?>
        </select>
        <button class="btn btn--ghost btn--sm" type="submit">統合</button>
    </form>
<?php };
$deleteForm = function (array $v): void {
    if ((int)$v['used'] > 0) {
        echo trash_disabled('使用されているため削除できません');
        return;
    } ?>
    <form method="post" class="inline-form" data-confirm="「<?= h($v['name']) ?>」を削除します。よろしいですか？"><?= csrf_field() ?>
        <input type="hidden" name="action" value="delete">
        <input type="hidden" name="venue_id" value="<?= (int)$v['venue_id'] ?>">
        <button class="btn-trash" type="submit" aria-label="「<?= h($v['name']) ?>」を削除" title="削除"><?= icon('delete') ?></button>
    </form>
<?php };
?>
<section class="hero">
    <div>
        <?= admin_crumbs() ?>
        <h1 class="display display--sm">会場</h1>
        <p class="muted">名前の変更・統合・削除ができます。使われている会場は削除できません。</p>
    </div>
    <dl class="stats"><div><dt>会場</dt><dd><?= count($venues) ?></dd></div></dl>
</section>

<div class="card table-card">
    <div class="table-scroll table-scroll--flush">
    <table class="table table--edit table--rowedit">
        <thead><tr>
            <th class="cell-handle">順番</th><th>会場名</th><th class="num"><span class="only-wide">使われている日程</span><span class="only-narrow label-icon" <?= tip_attr('使われている日程') ?> aria-label="使われている日程"><?= icon('event') ?></span></th>
            <th class="only-wide">他の会場に統合</th><th class="only-wide"></th><th class="only-narrow"></th>
        </tr></thead>
        <tbody data-sort-save="venue">
        <?php foreach ($venues as $v): ?>
            <tr id="row-<?= (int)$v['venue_id'] ?>" data-sort-id="<?= (int)$v['venue_id'] ?>">
                <td><?= sort_handle($v['name']) ?></td>
                <td>
                    <div class="only-wide"><?php $renameForm($v); ?></div>
                    <span class="only-narrow rowedit-name"><?= h($v['name']) ?></span>
                </td>
                <td class="num"><?= count_popup($days[(int)$v['venue_id']] ?? [], '件') ?></td>
                <td class="only-wide"><?php $mergeForm($v); ?></td>
                <td class="num only-wide"><?php $deleteForm($v); ?></td>
                <td class="num only-narrow"><?= row_edit_button('edit-venue-' . (int)$v['venue_id'], $v['name']) ?></td>
            </tr>
        <?php endforeach; ?>
        <?php if (!$venues): ?>
            <tr><td colspan="6" class="muted">まだ会場が登録されていません</td></tr>
        <?php endif; ?>
        </tbody>
    </table>
    </div>
</div>

<?php foreach ($venues as $v): ?>
    <?= sheet_open('edit-venue-' . (int)$v['venue_id'], $v['name']) ?>
        <div class="sheet__group"><span class="sheet__label">名前</span><?php $renameForm($v); ?></div>
        <?php if (count($venues) > 1): ?>
            <div class="sheet__group"><span class="sheet__label">他の会場に統合</span><?php $mergeForm($v); ?></div>
        <?php endif; ?>
        <div class="sheet__foot"><?php $deleteForm($v); ?></div>
    <?= sheet_close() ?>
<?php endforeach; ?>
<?php render_footer();
