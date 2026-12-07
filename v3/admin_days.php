<?php
/**
 * =====================================================================
 *  admin_days.php — 日程名の管理（管理者のみ）
 * =====================================================================
 *  日程名（専用のテーブルは無い。live_day.label の文字そのもの）
 *    名前の変更 … その日程名の live_day.label を全部書きかえる。既にある日程名にすると、それと1つにまとまる（= 統合）
 *                  ただし同じライブに両方の日程名があると UNIQUE(live_id, label) にぶつかるので、変更できない
 *    標準の日程名（DAY_LABELS）… 取り込みが日程を見分けるのに使っているので変えられない
 *    削除       … 日程名は「使われている日程」があるから一覧に出ている。使われなくなれば一覧から自然に消える
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/admin_masters.php';
require_once __DIR__ . '/lib/history.php'; // 変更履歴（lib/history.php）
require_admin();

$pdo = db();

if (is_post()) {
    verify_csrf();
    $action = (string)($_POST['action'] ?? '');

    // ================= 日程名 =================
    $old = (string)($_POST['label'] ?? '');
    $st = $pdo->prepare('SELECT COUNT(*) FROM live_day WHERE label = ?');
    $st->execute([$old]);
    $used = (int)$st->fetchColumn();

    if ($action !== 'rename' || $used === 0 || str_starts_with($old, '#')) {
        flash('日程名が見つかりません', 'error');
    } elseif (in_array($old, DAY_LABELS, true)) {
        flash("「{$old}」は標準の日程名なので変更できません", 'error');
    } else {
        // ライブ編集・取り込みと同じチェック（1〜50文字・「#」で始まらない）
        [$new, $error] = resolve_day_label('__new__', (string)($_POST['name'] ?? ''), []);
        if ($error !== null) {
            flash($error, 'error');
        } elseif ($new !== $old) {
            // 同じライブに「変更前」と「変更後」の日程が両方あると、1つのライブに同じ日程名が2つになってしまう
            //   UNIQUE(live_id, label) が UPDATE を止めてくれるので、その例外（23000）をメッセージにする
            // 変更前の日程（日程名が変わる全部）を残す。ライブ履歴の「日程」と同じ形なので、ライブ履歴から戻せる
            $ids = $pdo->prepare('SELECT live_day_id FROM live_day WHERE label = ?');
            $ids->execute([$old]);
            $op = change_begin($pdo, 'day_rename', "日程名「{$old}」を「{$new}」に変更");
            foreach ($ids->fetchAll(PDO::FETCH_COLUMN) as $dayId) {
                change_capture($pdo, $op, 'day', (int)$dayId);
            }
            try {
                $up = $pdo->prepare('UPDATE live_day SET label = ? WHERE label = ?');
                $up->execute([$new, $old]);
                flash("日程名「{$old}」を「{$new}」に変更しました。日程 {$up->rowCount()} 件");
            } catch (PDOException $e) {
                $pdo->prepare('DELETE FROM change_op WHERE op_id = ?')->execute([$op]); // 変更できなかったので、記録も消す
                if ($e->getCode() !== '23000') {
                    throw $e;
                }
                flash("「{$old}」と「{$new}」の両方の日程があるライブがあるので変更できません。先にライブ編集で日程を直してください", 'error');
            }
        }
    }
    redirect('admin_days');
}

// 日程名ごとの日程の数。いつもの日程名（DAY_LABELS）は使われていなくても出し、その順で先頭に並べる
$dayCounts = $pdo->query("SELECT label, COUNT(*) FROM live_day WHERE label NOT LIKE '#%' GROUP BY label")->fetchAll(PDO::FETCH_KEY_PAIR);
$days = [];
foreach (day_labels($pdo) as $label) {
    $days[] = ['label' => $label, 'used' => (int)($dayCounts[$label] ?? 0), 'builtin' => in_array($label, DAY_LABELS, true)];
}

render_header('日程名');

// 行の中（PC）とスマホのシートで同じフォームを使う。既にある日程名にすると統合されるので、確認を出す
$renameForm = function (array $d): void { ?>
    <form method="post" class="row-form" data-confirm="日程名「<?= h($d['label']) ?>」を変更します。既にある日程名にすると統合されます。よろしいですか？"><?= csrf_field() ?>
        <input type="hidden" name="action" value="rename">
        <input type="hidden" name="label" value="<?= h($d['label']) ?>">
        <input autocomplete="off" name="name" value="<?= h($d['label']) ?>" maxlength="50" required aria-label="日程名" list="dl-day-labels">
        <button class="btn btn--ghost btn--sm" type="submit">名前を変更</button>
    </form>
<?php };
?>
<section class="hero">
    <div>
        <?= admin_crumbs() ?>
        <h1 class="display display--sm">日程名</h1>
        <p class="muted">標準の日程名は変更できません。既にある日程名に変えると統合されます。</p>
    </div>
    <dl class="stats"><div><dt>日程名</dt><dd><?= count($days) ?></dd></div></dl>
</section>

<div class="card table-card">
    <div class="table-scroll table-scroll--flush">
    <table class="table table--edit table--rowedit">
        <thead><tr>
            <th>日程名</th><th class="num"><span class="only-wide">使われている日程</span><span class="only-narrow label-icon" <?= tip_attr('使われている日程') ?> aria-label="使われている日程"><?= icon('event') ?></span></th>
            <th class="only-narrow"></th>
        </tr></thead>
        <tbody>
        <?php foreach ($days as $i => $d): ?>
            <tr>
                <td>
                    <?php if ($d['builtin']): ?>
                        <span class="strong"><?= h($d['label']) ?></span> <span class="muted small">標準</span>
                    <?php else: ?>
                        <div class="only-wide"><?php $renameForm($d); ?></div>
                        <span class="only-narrow rowedit-name"><?= h($d['label']) ?></span>
                    <?php endif; ?>
                </td>
                <td class="num"><?= $d['used'] ?></td>
                <td class="num only-narrow"><?= $d['builtin'] ? '' : row_edit_button('edit-day-' . $i, $d['label']) ?></td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table>
    </div>
</div>

<?php foreach ($days as $i => $d): if ($d['builtin']) continue; ?>
    <?= sheet_open('edit-day-' . $i, $d['label']) ?>
        <div class="sheet__group"><span class="sheet__label">名前</span><?php $renameForm($d); ?></div>
    <?= sheet_close() ?>
<?php endforeach; ?>
<!-- 日程名の変更欄の入力候補（既にある日程名を選ぶと、そこに統合される） -->
<datalist id="dl-day-labels"><?php foreach ($days as $d): ?><option value="<?= h($d['label']) ?>"><?php endforeach; ?></datalist>
<?php render_footer();
