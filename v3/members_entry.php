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
 *  ・送られてくるのは entry[メンバーID] = 年度、kana[メンバーID] = ふりがな（空欄 = 未登録に戻す）、
 *    retired[メンバーID] = 0 / 1（退会済み。チェックを外すと何も送られないので、hidden の 0 を先に置いて、
 *    チェックしたら同じ名前の 1 で上書きされる。PHP は同じ名前なら後ろの値を使う）
 *  ・JS が「変えた欄」だけを送る（form の data-send-changed。assets/app.js）。全員分を送ると入力欄が
 *    PHP の max_input_vars（初期値 1000）を超えて、後ろの人の分が黙って捨てられるため
 *  ・それでも上限を超えたとき（JS が動かない等）のために、フォームの一番最後に complete=1 を置いてある。
 *    これが届いていなければ途中で切れているので、何も保存しない（半端な保存で退会などが外れるのを防ぐ）
 *  ・変わった人だけ UPDATE する。全員分をトランザクションで1回にまとめるので、途中で失敗したら全部取り消し
 *  ・「1年以上出ていない現役に退会のチェック」ボタンは、data-inactive の付いた人のチェックを入れるだけ（保存はしない。JS）
 *    対象: 卒業生ではない（1〜4年）人で、最後にライブに出た日が1年以上前の人。
 *          一度も出ていない人は、メンバーとして登録されてから1年以上たっていたら対象。
 *          入学年度が未登録の人は、卒業生かどうか分からないので対象にしない
 *  ・「初出演」は入学年度の目安。1年生で出るとは限らないので、自動では保存しない（JS で空欄に入れるだけ）
 *
 *  表示の絞り込み（?show=）
 *    unknown … 入学年度かふりがなが未登録の人だけ（初期値）
 *    all     … 全員
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/history.php'; // 変更履歴（lib/history_master.php）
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
    if (($_POST['complete'] ?? '') !== '1') {
        flash('一度に送れる量を超えたため、保存していません。ページを再読み込みして、もう一度入力してください', 'error');
        redirect($self);
    }
    // entry=文字列 のように形を変えて送られてきたら何もしない
    $entryInput = is_array($_POST['entry'] ?? null) ? $_POST['entry'] : [];
    $kanaInput = is_array($_POST['kana'] ?? null) ? $_POST['kana'] : [];
    $retiredInput = is_array($_POST['retired'] ?? null) ? $_POST['retired'] : [];

    // 今の値と比べて「変わった人」だけ集める
    $current = [];
    foreach ($pdo->query('SELECT member_id, entry_year, name_kana, retired FROM member') as $r) {
        $current[(int)$r['member_id']] = [
            'entry'   => $r['entry_year'] === null ? null : (int)$r['entry_year'],
            'kana'    => $r['name_kana'],
            'retired' => (int)$r['retired'],
        ];
    }

    $entryChanges = [];
    $kanaChanges = [];
    $retiredChanges = [];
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

    foreach ($retiredInput as $id => $value) {
        $id = (int)$id;
        if (!array_key_exists($id, $current)) {
            continue;
        }
        $retired = (int)($value === '1'); // '1' 以外（0 や書き換えられた値）は「退会していない」
        if ($retired !== $current[$id]['retired']) {
            $retiredChanges[$id] = $retired;
        }
    }

    if ($errors) {
        foreach (array_unique($errors) as $e) {
            flash($e, 'error');
        }
        flash('エラーがあったので、何も保存していません', 'error');
        redirect($self);
    }

    if ($entryChanges || $kanaChanges || $retiredChanges) {
        $updateEntry = $pdo->prepare('UPDATE member SET entry_year = ? WHERE member_id = ?');
        $updateKana = $pdo->prepare('UPDATE member SET name_kana = ? WHERE member_id = ?');
        $updateRetired = $pdo->prepare('UPDATE member SET retired = ? WHERE member_id = ?');
        $op = change_master_begin($pdo, 'member', 'メンバー ' . count(array_unique([...array_keys($entryChanges), ...array_keys($kanaChanges), ...array_keys($retiredChanges)])) . '人の入学年度・ふりがな・退会を変更',
            [...array_keys($entryChanges), ...array_keys($kanaChanges), ...array_keys($retiredChanges)], false, true);
        $pdo->beginTransaction();
        try {
            foreach ($entryChanges as $id => $year) {
                $updateEntry->execute([$year, $id]);
            }
            foreach ($kanaChanges as $id => $kana) {
                $updateKana->execute([$kana, $id]);
            }
            foreach ($retiredChanges as $id => $retired) {
                $updateRetired->execute([$retired, $id]);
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
        if ($retiredChanges) {
            $done[] = '退会 ' . count($retiredChanges) . '人';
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
        EXISTS (SELECT 1 FROM user_account ua WHERE ua.member_id = m.member_id) AS linked
    FROM member m' . ($show === 'unknown' ? ' WHERE ' . $unknownWhere : '') . '
    ORDER BY first_year IS NULL, first_year DESC, m.name')->fetchAll();

// 「1年以上出ていない現役」か（上のコメントの対象の決まり）
$yearAgo = date('Y-m-d', strtotime('-1 year'));
$isInactive = static function (array $m) use ($yearAgo): bool {
    $grade = grade_of($m['entry_year'] !== null ? (int)$m['entry_year'] : null);
    if ($grade === null || $grade > 4) {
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
    <a class="tab<?= $show === 'unknown' ? ' is-active' : '' ?>" href="members_entry"<?= $show === 'unknown' ? ' aria-current="page"' : '' ?>>未登録の人だけ</a>
    <a class="tab<?= $show === 'all' ? ' is-active' : '' ?>" href="members_entry?show=all"<?= $show === 'all' ? ' aria-current="page"' : '' ?>>全員</a>
</nav>

<?php if (!$list): ?>
    <div class="empty card"><p class="muted">入学年度・ふりがなが未登録の人はいません。<a href="members_entry?show=all">全員を見る</a></p></div>
<?php else: ?>
<form method="post" id="entry-form" action="<?= h($self) ?>" class="card table-card" data-send-changed data-unsaved>
    <?= csrf_field() ?>
    <div class="table-scroll table-scroll--flush">
    <table class="table table--edit table--entry">
        <thead><tr><th class="nowrap">名前</th><th class="only-wide">ふりがな</th><th class="only-wide">入学年度</th><th class="num hide-sm">初出演</th><th class="hide-sm">アカウント</th><th class="only-wide">退会</th><th class="only-narrow"></th></tr></thead>
        <tbody>
        <?php foreach ($list as $m):
            $first = $m['first_year'] !== null ? (int)$m['first_year'] : null;
            $id = (int)$m['member_id']; ?>
            <tr data-name="<?= h($m['name']) ?>" data-last="<?= $m['last_on'] !== null ? h(date('Y年n月', strtotime($m['last_on']))) : '' ?>"<?= (int)$m['retired'] === 1 ? ' class="is-retired"' : '' ?>>
                <!-- tabindex="-1": Tab キーでふりがな → 入学年度 → 次の人… と入力欄だけを移動できるように、名前のリンクは飛ばす -->
                <td class="nowrap entry__name">
                    <small class="entry__kana-show only-narrow" data-entry-show="kana"><?= h($m['name_kana'] ?? '') ?></small>
                    <a class="strong" tabindex="-1" href="member?id=<?= $id ?>"><?= h($m['name']) ?></a>
                    <span class="tag entry__retired-tag only-narrow">退会</span>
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
                <td class="hide-sm"><?= $m['linked'] ? '<span class="tag">紐付け済み</span>' : '<span class="muted small">なし</span>' ?></td>
                <!-- 退会のチェックは tabindex="-1"（Tab でふりがな・入学年度を続けて入力するときに止まらないように） -->
                <td class="only-wide entry__retired">
                    <div data-entry-slot="retired">
                    <input type="hidden" name="retired[<?= $id ?>]" form="entry-form" value="0">
                    <input type="checkbox" name="retired[<?= $id ?>]" form="entry-form" value="1"<?= (int)$m['retired'] === 1 ? ' checked' : '' ?><?= $isInactive($m) ? ' data-inactive' : '' ?> tabindex="-1"
                           aria-label="<?= h($m['name']) ?>は退会済み"></div>
                </td>
                <td class="only-narrow entry__year-show" data-entry-show="year"><?= $m['entry_year'] !== null ? "'" . sprintf('%02d', (int)$m['entry_year'] % 100) : '—' ?></td>
                <td class="only-narrow entry__edit"><?= row_edit_button('entry-sheet', $m['name']) ?></td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table>
    </div>
    <input type="hidden" name="complete" value="1"><!-- 一番最後に置く（届いていなければ途中で切れている） -->
    <div class="form-actions entry-actions">
        <button class="btn btn--sm" type="button" data-check-inactive title="最後の出演から1年以上たった現役に退会のチェックを入れます。保存はされません">1年以上出ていない人を退会に</button>
        <button class="btn btn--sm" type="button" data-fill-hint title="空欄の人に初出演の年度を入れます。保存はされません">初出演の年度を入力</button>
        <button class="btn btn--primary btn--sm" type="submit">保存</button>
    </div>
</form>
<?php // スマホの ✎ で開くシート。1つだけ置き、開くときに行の入力欄をそのまま移す（保存は表の form のまま）。閉じたら行に戻す ?>
<?= sheet_open('entry-sheet', '') ?>
    <div class="sheet__group"><span class="sheet__label">ふりがな</span><div data-sheet-slot="kana"></div></div>
    <div class="sheet__group"><span class="sheet__label">入学年度</span><div data-sheet-slot="year"></div></div>
    <div class="sheet__group"><span class="sheet__label">最終出演</span><span data-entry-last></span></div>
    <div class="sheet__group"><label class="sheet__label entry__retired-label"><span data-sheet-slot="retired"></span>退会</label></div>
<?= sheet_close() ?>
<?php endif; ?>
<?php render_footer();
