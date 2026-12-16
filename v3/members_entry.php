<?php
/**
 * =====================================================================
 *  members_entry.php — メンバープロフィールの一括編集（管理者のみ）
 * =====================================================================
 *  入学年度・ふりがなはアカウント登録（register.php）や本人の編集でしか入らないので、
 *  名簿の取り込みで作られた人はほぼ全員「未登録（NULL）」になっている。
 *  入学年度が未登録のままだと、集計・メンバー一覧の学年の絞り込みに出てこない。
 *  1人ずつ member.php を開くのは大変なので、ここで表にまとめて直せるようにした。
 *
 *  ・表の保存で送られてくるのは entry[メンバーID] = 年度、kana[メンバーID] = ふりがな（空欄 = 未登録に戻す）
 *  ・JS が「変えた欄」だけを送る（form の data-send-changed。assets/app.js）。全員分を送ると入力欄が
 *    PHP の max_input_vars（初期値 1000）を超えて、後ろの人の分が黙って捨てられるため
 *  ・それでも上限を超えたとき（JS が動かない等）のために、フォームの一番最後に complete=1 を置いてある。
 *    これが届いていなければ途中で切れているので、何も保存しない（半端な保存で退会などが外れるのを防ぐ）
 *  ・変わった人だけ UPDATE する。全員分をトランザクションで1回にまとめるので、途中で失敗したら全部取り消し
 *  ・行の左のチェックは選択。チェックすると下に一括操作（年度を指定・退会済み・現役・統合・削除）が出る。
 *    統合は2人以上を選んで #merge-sheet で残す人のボタンを押す（keep = 残すメンバーID）。処理は members_merge と同じ merge_members()
 *    別のフォーム（#bulk-form）で ids[] = メンバーID と action を送り、押したらすぐ保存する。
 *    削除は出演0の人だけ（画面を開いたあとに出演が入った人も消さない）
 *  ・「1年以上出ていない人を選択」ボタンは、data-inactive の付いた人を選択するだけ（保存はしない。JS）
 *    対象: 退会していない、卒業生ではない（1〜4年）人で、最後にライブに出た日が1年以上前の人。
 *          一度も出ていない人は、メンバーとして登録されてから1年以上たっていたら対象。
 *          入学年度が未登録の人は、卒業生かどうか分からないので対象にしない
 *  ・「初出演」は入学年度の目安。1年生で出るとは限らないので、自動では保存しない（JS で空欄に入れるだけ）
 *
 *
 *  表示の絞り込み（?show=）
 *    unknown … 入学年度かふりがなが未登録の人だけ（初期値）
 *    all     … 全員
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/history.php'; // 変更履歴（lib/history_master.php）
require_once __DIR__ . '/lib/repository.php'; // merge_members()
require_admin();

$pdo = db();
$thisYear = current_fiscal_year();
$minYear = 1950;
$kanaMax = 50; // member.name_kana VARCHAR(50)

$show = ($_GET['show'] ?? 'unknown') === 'all' ? 'all' : 'unknown';
$self = 'members_entry' . ($show === 'all' ? '?show=all' : '');
$unknownWhere = 'entry_year IS NULL OR name_kana IS NULL';

if (is_post()) {
    verify_csrf();
    // 統合（#merge-sheet のボタン）: 選んだ人（ids[]）を keep の1人にまとめる
    if (isset($_POST['keep'])) {
        $keep = (int)$_POST['keep'];
        $ids = array_map('intval', is_array($_POST['ids'] ?? null) ? $_POST['ids'] : []);
        $names = array_intersect_key($pdo->query('SELECT member_id, name FROM member')->fetchAll(PDO::FETCH_KEY_PAIR), array_flip($ids));
        if (!isset($names[$keep]) || count($names) < 2) {
            flash('2人以上を選んでください', 'error');
            redirect($self);
        }
        $froms = array_values(array_diff(array_keys($names), [$keep]));
        change_master_begin($pdo, 'member', 'メンバー ' . count($names) . "人を「{$names[$keep]}」に統合", [$keep, ...$froms]);
        $pdo->beginTransaction();
        try {
            foreach ($froms as $from) {
                merge_members($pdo, $from, $keep);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        if (in_array($_SESSION['user']['member_id'] ?? null, $froms, true)) {
            $_SESSION['user']['member_id'] = $keep;
        }
        flash(count($names) . "人を「{$names[$keep]}」に統合しました");
        redirect($self);
    }
    // 一括操作（#bulk-form）: チェックした人（ids[]）に、押したボタン（action）の操作をする
    $action = $_POST['action'] ?? '';
    if (in_array($action, ['year', 'retire', 'restore', 'delete'], true)) {
        $ids = array_map('intval', is_array($_POST['ids'] ?? null) ? $_POST['ids'] : []);
        $year = trim(is_string($_POST['year'] ?? null) ? $_POST['year'] : '');
        if ($action === 'year' && !(ctype_digit($year) && (int)$year >= $minYear && (int)$year <= $thisYear)) {
            flash("入学年度は{$minYear}〜{$thisYear}の西暦4桁で入力してください", 'error');
            redirect($self);
        }
        // 存在しない人は対象にしない。削除は出演記録がある人も対象にしない
        $targets = [];
        foreach ($pdo->query('SELECT member_id, EXISTS (SELECT 1 FROM band_member bm WHERE bm.member_id = m.member_id) AS played
                FROM member m')->fetchAll() as $r) {
            if (in_array((int)$r['member_id'], $ids, true) && !($action === 'delete' && $r['played'])) {
                $targets[] = (int)$r['member_id'];
            }
        }
        if (!$targets) {
            flash($action === 'delete' ? '削除できる人が選ばれていません。出演がある人は削除できません' : '人が選ばれていません', 'error');
            redirect($self);
        }
        [$sql, $params, $label] = match ($action) {
            'year'    => ['UPDATE member SET entry_year = ? WHERE member_id = ?', [(int)$year], "入学年度を{$year}に変更"],
            'retire'  => ['UPDATE member SET retired = 1 WHERE member_id = ?', [], '退会済みに変更'],
            'restore' => ['UPDATE member SET retired = 0 WHERE member_id = ?', [], '現役に変更'],
            'delete'  => ['DELETE FROM member WHERE member_id = ?', [], '削除'],
        };
        $count = count($targets);
        change_master_begin($pdo, 'member', "メンバー {$count}人を{$label}", $targets, false, $action !== 'delete');
        $update = $pdo->prepare($sql);
        $pdo->beginTransaction();
        try {
            foreach ($targets as $id) {
                $update->execute([...$params, $id]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        if ($action === 'delete' && in_array($_SESSION['user']['member_id'] ?? null, $targets, true)) {
            $_SESSION['user']['member_id'] = null;
        }
        $skipped = count(array_unique($ids)) - $count;
        flash("{$count}人を{$label}しました" . ($action === 'delete' && $skipped > 0 ? "。出演がある{$skipped}人は削除していません" : ''));
        redirect($self);
    }
    if (($_POST['complete'] ?? '') !== '1') {
        flash('一度に送れる量を超えたため、保存していません。ページを再読み込みして、もう一度入力してください', 'error');
        redirect($self);
    }
    // entry=文字列 のように形を変えて送られてきたら何もしない
    $entryInput = is_array($_POST['entry'] ?? null) ? $_POST['entry'] : [];
    $kanaInput = is_array($_POST['kana'] ?? null) ? $_POST['kana'] : [];

    // 今の値と比べて「変わった人」だけ集める
    $current = [];
    foreach ($pdo->query('SELECT member_id, entry_year, name_kana FROM member') as $r) {
        $current[(int)$r['member_id']] = [
            'entry' => $r['entry_year'] === null ? null : (int)$r['entry_year'],
            'kana'  => $r['name_kana'],
        ];
    }

    $entryChanges = [];
    $kanaChanges = [];
    $errors = [];
    foreach ($entryInput as $id => $value) {
        $id = (int)$id;
        if (!array_key_exists($id, $current)) {
            continue; // 存在しないメンバー（消された・書き換えられた）は無視
        }
        $value = trim((string)$value);
        if ($value === '') {
            $year = null;
        } elseif (ctype_digit($value) && (int)$value >= $minYear && (int)$value <= $thisYear) {
            $year = (int)$value;
        } else {
            $errors[] = "「{$value}」は入学年度に使えません。{$minYear}〜{$thisYear} の西暦4桁で入力してください";
            continue;
        }
        if ($year !== $current[$id]['entry']) {
            $entryChanges[$id] = $year;
        }
    }
    foreach ($kanaInput as $id => $value) {
        $id = (int)$id;
        if (!array_key_exists($id, $current)) {
            continue;
        }
        $value = trim((string)$value);
        if (mb_strlen($value) > $kanaMax) {
            $errors[] = "ふりがなは{$kanaMax}文字以内にしてください";
            continue;
        }
        $kana = $value !== '' ? $value : null; // 空欄は '' ではなく NULL（schema.sql の方針）
        if ($kana !== $current[$id]['kana']) {
            $kanaChanges[$id] = $kana;
        }
    }

    if ($errors) {
        foreach (array_unique($errors) as $e) {
            flash($e, 'error');
        }
        flash('エラーがあるため、何も保存していません', 'error');
        redirect($self);
    }

    if ($entryChanges || $kanaChanges) {
        $updateEntry = $pdo->prepare('UPDATE member SET entry_year = ? WHERE member_id = ?');
        $updateKana = $pdo->prepare('UPDATE member SET name_kana = ? WHERE member_id = ?');
        $op = change_master_begin($pdo, 'member', 'メンバー ' . count(array_unique([...array_keys($entryChanges), ...array_keys($kanaChanges)])) . '人の入学年度・ふりがなを変更',
            [...array_keys($entryChanges), ...array_keys($kanaChanges)], false, true);
        $pdo->beginTransaction();
        try {
            foreach ($entryChanges as $id => $year) {
                $updateEntry->execute([$year, $id]);
            }
            foreach ($kanaChanges as $id => $kana) {
                $updateKana->execute([$kana, $id]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        $done = [];
        if ($entryChanges) {
            $done[] = '入学年度 ' . count($entryChanges) . '人';
        }
        if ($kanaChanges) {
            $done[] = 'ふりがな ' . count($kanaChanges) . '人';
        }
        flash(implode('・', $done) . 'を保存しました');
    } else {
        flash('変更はありませんでした', 'info');
    }
    redirect($self);
}

// ---- 一覧 ----
//   first_year: 初めて出演したライブの年度（入学年度の目安）
//   linked: アカウントと紐付いているか（紐付いている人は本人がプロフィールで直せる）
//   last_on: 最後にライブに出た日（開催日が未登録の日程は、その年度の初め 4/1 とみなす）
$list = $pdo->query('SELECT m.member_id, m.name, m.name_kana, m.entry_year, m.retired, m.created_at,
        (SELECT MAX(COALESCE(ld.held_on, MAKEDATE(lm.fiscal_year, 91))) FROM (' . MEMBERSHIP_SQL . ') bm
            JOIN band b ON b.band_id = bm.band_id
            JOIN live_day ld ON ld.live_day_id = b.live_day_id
            JOIN live lm ON lm.live_id = ld.live_id
            WHERE bm.member_id = m.member_id) AS last_on,
        (SELECT MIN(lm.fiscal_year) FROM (' . MEMBERSHIP_SQL . ') bm
            JOIN band b ON b.band_id = bm.band_id
            JOIN live_day ld ON ld.live_day_id = b.live_day_id
            JOIN live lm ON lm.live_id = ld.live_id
            WHERE bm.member_id = m.member_id) AS first_year,
        (SELECT COUNT(DISTINCT bm.band_id) FROM band_member bm WHERE bm.member_id = m.member_id) AS bands,
        EXISTS (SELECT 1 FROM user_account ua WHERE ua.member_id = m.member_id) AS linked
    FROM member m' . ($show === 'unknown' ? ' WHERE ' . $unknownWhere : '') . '
    ORDER BY first_year IS NULL, first_year DESC, m.name')->fetchAll();

// 「1年以上出ていない現役」か（上のコメントの対象の決まり）
$yearAgo = date('Y-m-d', strtotime('-1 year'));
$isInactive = static function (array $m) use ($yearAgo): bool {
    $grade = grade_of($m['entry_year'] !== null ? (int)$m['entry_year'] : null);
    if ((int)$m['retired'] === 1 || $grade === null || $grade > 4) {
        return false; // 入学年度が未登録・卒業生（OB）・入学年度が未来
    }
    return $m['last_on'] !== null ? $m['last_on'] <= $yearAgo : substr($m['created_at'], 0, 10) <= $yearAgo;
};
$unknownCount = (int)$pdo->query("SELECT COUNT(*) FROM member WHERE {$unknownWhere}")->fetchColumn();

render_header('メンバープロフィールの一括編集');
?>
<section class="hero">
    <div>
        <?= admin_crumbs() ?>
        <h1 class="display display--sm">メンバープロフィールの一括編集</h1>
        <p class="muted">入学年度が空の人は、集計と学年の絞り込みに出ません。ふりがなは並び順と検索に使います。</p>
    </div>
    <dl class="stats"><div><dt>未登録</dt><dd><?= $unknownCount ?></dd></div></dl>
</section>

<nav class="tabs tabs--static no-print" aria-label="表示する人">
    <a class="tab<?= $show === 'unknown' ? ' is-active' : '' ?>" href="members_entry"<?= $show === 'unknown' ? ' aria-current="page"' : '' ?>>未登録項目あり</a>
    <a class="tab<?= $show === 'all' ? ' is-active' : '' ?>" href="members_entry?show=all"<?= $show === 'all' ? ' aria-current="page"' : '' ?>>全員</a>
</nav>

<?php if (!$list): ?>
    <div class="empty card"><p class="muted">入学年度・ふりがなが未登録の人はいません。<a href="members_entry?show=all">全員を見る</a></p></div>
<?php else: ?>
<form method="post" id="entry-form" action="<?= h($self) ?>" data-send-changed data-unsaved>
    <?= csrf_field() ?>
    <div class="card table-card"><?php // 保存ボタン（.sticky-actions）はカードの外。カードは横スクロールの入れ物なので、中に置くと画面の下に貼り付かない ?>
    <div class="table-scroll table-scroll--flush">
    <table class="table table--edit table--entry">
        <thead><tr><th aria-label="選択"></th><th class="nowrap">名前</th><th class="only-wide">ふりがな</th><th class="only-wide">入学年度</th><th class="num hide-sm">初出演</th><th class="num hide-sm">出演数</th><th class="hide-sm">アカウント</th><th class="only-narrow"></th></tr></thead>
        <tbody>
        <?php foreach ($list as $m):
            $first = $m['first_year'] !== null ? (int)$m['first_year'] : null;
            $id = (int)$m['member_id']; ?>
            <tr data-name="<?= h($m['name']) ?>" data-bands="<?= (int)$m['bands'] ?>" data-last="<?= $m['last_on'] !== null ? h(date('Y年n月', strtotime($m['last_on']))) : '' ?>">
                <!-- tabindex="-1": Tab キーでふりがな → 入学年度 → 次の人… と入力欄だけを移動できるように、名前のリンクは飛ばす -->
                <td class="entry__select"><input type="checkbox" name="ids[]" form="bulk-form" value="<?= $id ?>"<?= $isInactive($m) ? ' data-inactive' : '' ?> tabindex="-1"
                        aria-label="<?= h($m['name']) ?>を選択"></td>
                <td class="nowrap entry__name">
                    <small class="entry__kana-show only-narrow" data-entry-show="kana"><?= h($m['name_kana'] ?? '') ?></small>
                    <a class="strong" tabindex="-1" href="member?id=<?= $id ?>"><?= h($m['name']) ?></a>
                    <?php if ((int)$m['retired'] === 1): ?><span class="tag label-inline">退会</span><?php endif; ?>
                </td>
                <!-- 入力欄は form="entry-form" で表の form に属する。スマホは ✎ で下のシートに移して編集し、閉じたら戻す（JS: setupEntrySheet） -->
                <td class="only-wide entry__kana">
                    <div data-entry-slot="kana"><input type="text" name="kana[<?= $id ?>]" form="entry-form" maxlength="<?= $kanaMax ?>" autocomplete="off"
                           value="<?= h($m['name_kana'] ?? '') ?>"
                           aria-label="<?= h($m['name']) ?>のふりがな"></div>
                </td>
                <td class="only-wide entry__year">
                    <!-- data-hint: 「初出演の年度で空欄を埋める」ボタンが使う値 -->
                    <div data-entry-slot="year"><input type="number" class="input-year" name="entry[<?= $id ?>]" form="entry-form"
                           min="<?= $minYear ?>" max="<?= $thisYear ?>" inputmode="numeric"
                           value="<?= $m['entry_year'] !== null ? (int)$m['entry_year'] : '' ?>"
                           placeholder="<?= $first ?? '' ?>"
                           <?= $first !== null ? 'data-hint="' . $first . '"' : '' ?>
                           aria-label="<?= h($m['name']) ?>の入学年度"></div>
                </td>
                <td class="num hide-sm"><?= $first !== null ? $first . '年度' : '<span class="muted small">—</span>' ?></td>
                <td class="num hide-sm"><?= (int)$m['bands'] ?></td>
                <td class="hide-sm"><?= $m['linked'] ? '<span class="tag">紐付け済み</span>' : '<span class="muted small">なし</span>' ?></td>
                <td class="only-narrow entry__year-show" data-entry-show="year"><?= $m['entry_year'] !== null ? "'" . sprintf('%02d', (int)$m['entry_year'] % 100) : '—' ?></td>
                <td class="only-narrow entry__linked"><?= $m['linked'] ? '<span class="tag">紐付け済み</span>' : '' ?></td>
                <td class="only-narrow entry__edit"><?= row_edit_button('entry-sheet', $m['name']) ?></td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table>
    </div>
    <div class="form-actions entry-actions">
        <button class="btn btn--sm" type="button" data-check-inactive title="最後の出演から1年以上たった現役を選択します。保存はされません">1年以上出ていない人を選択</button>
        <button class="btn btn--sm" type="button" data-fill-hint title="空欄の人に初出演の年度を入れます。保存はされません">初出演の年度を入力</button>
    </div>
    </div>
    <input type="hidden" name="complete" value="1"><!-- 一番最後に置く（届いていなければ途中で切れている） -->
    <div class="sticky-actions entry-save">
        <div class="entry-bulk"><?php // 選択があるときだけ出る（app.css）。年度のボタンを先頭に置く: 年度の欄で Enter を押すと最初のボタンになる ?>
            <input type="number" name="year" form="bulk-form" min="<?= $minYear ?>" max="<?= $thisYear ?>" inputmode="numeric" placeholder="入学年度" aria-label="指定する入学年度">
            <button class="btn btn--sm" type="submit" form="bulk-form" name="action" value="year" data-confirm="選択した人の入学年度を変更します。よろしいですか？">年度を指定</button>
            <button class="btn btn--sm" type="submit" form="bulk-form" name="action" value="retire" data-confirm="選択した人を退会済みにします。よろしいですか？">退会済みにする</button>
            <button class="btn btn--sm" type="submit" form="bulk-form" name="action" value="restore" data-confirm="選択した人を現役にします。よろしいですか？">現役にする</button>
            <button class="btn btn--sm" type="button" data-sheet-open="merge-sheet">統合</button>
            <button class="btn btn--ghost btn--danger btn--sm" type="submit" form="bulk-form" name="action" value="delete" data-confirm="選択した人を削除します。元に戻せません。よろしいですか？"><?= icon('delete') ?> 削除</button>
        </div>
        <button class="btn btn--primary" type="submit">保存</button>
    </div>
</form>
<form method="post" id="bulk-form" action="<?= h($self) ?>" data-confirm="" data-dirty-check="entry-form">
    <?= csrf_field() ?>
</form>
<?php // 「統合」で開く。選んだ人のボタンを JS（setupEntrySheet）が並べる ?>
<?= sheet_open('merge-sheet', '残す人', true) ?>
    <div class="sheet__group" data-merge-list></div>
<?= sheet_close() ?>
<?php // スマホの ✎ で開くシート。1つだけ置き、開くときに行の入力欄をそのまま移す（保存は表の form のまま）。閉じたら行に戻す ?>
<?= sheet_open('entry-sheet', '') ?>
    <div class="sheet__group"><span class="sheet__label">ふりがな</span><div data-sheet-slot="kana"></div></div>
    <div class="sheet__group"><span class="sheet__label">入学年度</span><div data-sheet-slot="year"></div></div>
    <div class="sheet__group"><span class="sheet__label">最終出演</span><span data-entry-last></span></div>
<?= sheet_close() ?>
<?php endif; ?>
<?php render_footer();
