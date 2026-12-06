<?php
/**
 * =====================================================================
 *  admin_roles.php — 係の管理（管理者のみ）
 * =====================================================================
 *  係（role テーブル。プロフィールの「新しい係」で増える）
 *    名前の変更・統合・削除。統合は member_role を統合先に付け替えてから消す。
 *    削除 … 誰かに付いている係は消せない（member_role の外部キーが ON DELETE RESTRICT）
 *    順番 … ↑↓ で role.sort_order を入れ替える
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/admin_masters.php';
require_admin();

$pdo = db();

if (is_post()) {
    verify_csrf();
    $action = (string)($_POST['action'] ?? '');

    // ↑↓ の並び替え。テーブル名は SQL に直接入るので、固定の名前だけを渡す
    if ($action === 'move') {
        $id = (int)($_POST['role_id'] ?? 0);
        move_sort_order($pdo, 'role', 'role_id', $id, ($_POST['dir'] ?? '') === 'up');
        redirect('admin_roles#row-' . $id); // 動かした行の所に戻る（続けて押しやすいように）
    }

    // ================= 係（会場とほぼ同じ） =================
    $id = (int)($_POST['role_id'] ?? 0);
    $st = $pdo->prepare('SELECT r.name, (SELECT COUNT(*) FROM member_role mr WHERE mr.role_id = r.role_id) AS used
        FROM role r WHERE r.role_id = ?');
    $st->execute([$id]);
    $target = $st->fetch();

    if (!$target) {
        flash('係が見つかりません', 'error');
    } elseif ($action === 'rename') {
        $name = trim((string)($_POST['name'] ?? ''));
        $dup = $pdo->prepare('SELECT 1 FROM role WHERE name = ? AND role_id <> ?');
        $dup->execute([$name, $id]);
        if ($name === '' || mb_strlen($name) > 30) {
            flash('係の名前は1〜30文字で入力してください', 'error');
        } elseif ($dup->fetchColumn()) {
            flash("「{$name}」という係はすでにあります。統合を使ってください", 'error');
        } elseif ($name !== $target['name']) {
            $pdo->prepare('UPDATE role SET name = ? WHERE role_id = ?')->execute([$name, $id]);
            flash("「{$target['name']}」を「{$name}」に変更しました");
        }
    } elseif ($action === 'merge') {
        $toId = (int)($_POST['to_id'] ?? 0);
        $st = $pdo->prepare('SELECT name FROM role WHERE role_id = ?');
        $st->execute([$toId]);
        $toName = $st->fetchColumn();
        if ($toName === false || $toId === $id) {
            flash('別々の係を選んでください', 'error');
        } else {
            // 会場のように UPDATE で付け替えると、両方の係を持っている人のところで主キー (member_id, role_id) が重なってエラーになる。
            // なので INSERT IGNORE で統合先の行を作り（重なる人は飛ばす）、元の行はあとでまとめて消す
            $pdo->beginTransaction();
            try {
                $pdo->prepare('INSERT IGNORE INTO member_role (member_id, role_id)
                    SELECT member_id, ? FROM member_role WHERE role_id = ?')->execute([$toId, $id]);
                $pdo->prepare('DELETE FROM member_role WHERE role_id = ?')->execute([$id]);
                $pdo->prepare('DELETE FROM role WHERE role_id = ?')->execute([$id]);
                $pdo->commit();
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
            flash("「{$target['name']}」を「{$toName}」に統合しました。{$target['used']} 人を付け替えました");
        }
    } elseif ($action === 'delete') {
        if ((int)$target['used'] > 0) {
            flash("「{$target['name']}」は {$target['used']} 人に付いているので削除できません", 'error');
        } else {
            $pdo->prepare('DELETE FROM role WHERE role_id = ?')->execute([$id]);
            flash("「{$target['name']}」を削除しました");
        }
    }
    redirect('admin_roles');
}

// 係ごとに「何人に付いているか」
$roles = $pdo->query('SELECT r.role_id, r.name, COUNT(mr.member_id) AS used
    FROM role r LEFT JOIN member_role mr ON mr.role_id = r.role_id
    GROUP BY r.role_id, r.name, r.sort_order
    ORDER BY r.sort_order, r.name')->fetchAll();

// 係ごとに付いている人（行を押すと名前が出る）
$people = [];
foreach ($pdo->query('SELECT mr.role_id, m.member_id, m.name FROM member_role mr JOIN member m ON m.member_id = mr.member_id
    ORDER BY m.entry_year, m.name') as $p) {
    $people[(int)$p['role_id']][] = $p;
}

render_header('係');

// 行の中（PC）とスマホのシートで同じフォームを使う
$renameForm = function (array $r): void { ?>
    <form method="post" class="row-form"><?= csrf_field() ?>
        <input type="hidden" name="action" value="rename">
        <input type="hidden" name="role_id" value="<?= (int)$r['role_id'] ?>">
        <input autocomplete="off" name="name" value="<?= h($r['name']) ?>" maxlength="30" required aria-label="係の名前">
        <button class="btn btn--ghost btn--sm" type="submit">名前を変更</button>
    </form>
<?php };
$mergeForm = function (array $r) use ($roles): void {
    if (count($roles) < 2) return; ?>
    <form method="post" class="row-form" data-confirm="「<?= h($r['name']) ?>」を選んだ係に統合します。「<?= h($r['name']) ?>」は消えて元に戻せません。よろしいですか？"><?= csrf_field() ?>
        <input type="hidden" name="action" value="merge">
        <input type="hidden" name="role_id" value="<?= (int)$r['role_id'] ?>">
        <select name="to_id" required aria-label="統合先の係">
            <option value="">統合先を選択</option>
            <?php foreach ($roles as $to): if ($to['role_id'] === $r['role_id']) continue; ?>
                <option value="<?= (int)$to['role_id'] ?>"><?= h($to['name']) ?></option>
            <?php endforeach; ?>
        </select>
        <button class="btn btn--ghost btn--sm" type="submit">統合</button>
    </form>
<?php };
$deleteForm = function (array $r): void {
    if ((int)$r['used'] > 0) {
        echo trash_disabled('付いている人がいるため削除できません');
        return;
    } ?>
    <form method="post" class="inline-form" data-confirm="「<?= h($r['name']) ?>」を削除します。よろしいですか？"><?= csrf_field() ?>
        <input type="hidden" name="action" value="delete">
        <input type="hidden" name="role_id" value="<?= (int)$r['role_id'] ?>">
        <button class="btn-trash" type="submit" aria-label="「<?= h($r['name']) ?>」を削除" title="削除"><?= icon('delete') ?></button>
    </form>
<?php };
?>
<section class="hero">
    <div>
        <?= admin_crumbs() ?>
        <h1 class="display display--sm">係</h1>
        <p class="muted">名前の変更・統合・削除ができます。付いている人がいる係は削除できません。</p>
    </div>
    <dl class="stats"><div><dt>係</dt><dd><?= count($roles) ?></dd></div></dl>
</section>

<div class="card table-card">
    <div class="table-scroll table-scroll--flush">
    <table class="table table--edit table--rowedit">
        <thead><tr>
            <th>順番</th><th>係の名前</th><th class="num"><span class="only-wide">付いている人</span><span class="only-narrow label-icon" <?= tip_attr('付いている人') ?> aria-label="付いている人"><?= icon('group') ?></span></th>
            <th class="only-wide">他の係に統合</th><th class="only-wide"></th><th class="only-narrow"></th>
        </tr></thead>
        <tbody>
        <?php foreach ($roles as $ri => $r): ?>
            <?php $rid = (int)$r['role_id']; $has = !empty($people[$rid]); ?>
            <tr id="row-<?= $rid ?>"<?= $has ? ' data-row-expand="people-' . $rid . '"' : '' ?>>
                <td><?= move_buttons('role_id', (int)$r['role_id'], $r['name'], $ri, count($roles)) ?></td>
                <td>
                    <div class="only-wide"><?php $renameForm($r); ?></div>
                    <span class="only-narrow rowedit-name"><?= h($r['name']) ?></span>
                </td>
                <td class="num">
                    <?php if ($has): ?>
                        <button class="rowedit-count" type="button" data-row-expand-btn aria-expanded="false" aria-controls="people-<?= $rid ?>"
                            aria-label="「<?= h($r['name']) ?>」に付いている人を表示"><?= (int)$r['used'] ?><?= icon('expand_more') ?></button>
                    <?php else: ?>0<?php endif; ?>
                </td>
                <td class="only-wide"><?php $mergeForm($r); ?></td>
                <td class="num only-wide"><?php $deleteForm($r); ?></td>
                <td class="num only-narrow"><?= row_edit_button('edit-role-' . (int)$r['role_id'], $r['name']) ?></td>
            </tr>
            <?php if ($has): ?>
                <tr class="rowedit-detail" id="people-<?= $rid ?>" hidden><td colspan="6"><div class="chip-list">
                    <?php foreach ($people[$rid] as $p): ?>
                        <a class="chip" href="member?id=<?= (int)$p['member_id'] ?>"><?= h($p['name']) ?></a>
                    <?php endforeach; ?>
                </div></td></tr>
            <?php endif; ?>
        <?php endforeach; ?>
        <?php if (!$roles): ?>
            <tr><td colspan="6" class="muted">まだ係がありません（プロフィールの「新しい係」で作れます）</td></tr>
        <?php endif; ?>
        </tbody>
    </table>
    </div>
</div>

<?php foreach ($roles as $r): ?>
    <?= sheet_open('edit-role-' . (int)$r['role_id'], $r['name']) ?>
        <div class="sheet__group"><span class="sheet__label">名前</span><?php $renameForm($r); ?></div>
        <?php if (count($roles) > 1): ?>
            <div class="sheet__group"><span class="sheet__label">他の係に統合</span><?php $mergeForm($r); ?></div>
        <?php endif; ?>
        <div class="sheet__foot"><span class="muted">付いている人 <?= (int)$r['used'] ?></span><?php $deleteForm($r); ?></div>
    <?= sheet_close() ?>
<?php endforeach; ?>
<?php render_footer();
