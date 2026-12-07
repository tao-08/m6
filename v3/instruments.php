<?php
/**
 * =====================================================================
 *  instruments.php — 楽器（管理者のみ）
 * =====================================================================
 *  楽器（instrument テーブル）の 色・略称・正式名称 の変更、並び替え、削除、初期設定に戻す。
 *  PC は表の中でそのまま編集。スマホは「≡・ラベルと名前・使用数・✎」の1行にして、✎ → 下から出るシートで編集する
 *  （係・会場と同じ部品: row_edit_button / sheet_open / setupSheets、並び替えは sort_handle → api_sort_order.php）
 *
 *  組み込みの楽器（LOCKED_INSTRUMENTS = Vo / Gt / Ba / Dr / Key / Cho / etc）
 *    色だけ変えられる（ユーザーの決定）。略称はプログラムが直接探しているので変えられず、削除もできない。
 *    色が NULL のあいだは assets/app.css の色。色を変えると --inst-vo などで上書きする（lib/bootstrap.php の instrument_color_css）
 *
 *  それ以外の楽器（Perc / Vn / Sax / Prog / Harm と、名簿の取り込みで「etc」から追加された楽器）
 *    追加 … 表の一番上の行（スマホは ＋ のシート）。create_instrument（lib/repository.php）で作る
 *    削除 … 使われていない楽器はそのまま消す。
 *            出演記録・TAB 譜で使われている楽器は、統合先を選んで「付け替えてから」消す（lib/repository.php の merge_instrument）
 *
 *  保存 … 色・略称・正式名称は form[data-autoform] の自動保存（assets/app_form.js の setupAutoform → action=save）
 *  初期設定 … instrument.default_*（migrations/167_instrument_default.sql を流した時点の値）。
 *            「初期設定に戻す」で 正式名称・略称・色・並び順 をその値に戻す。あとから追加した楽器（default_name が NULL）は触らない
 *
 *  セキュリティ:
 *    ・POST は verify_csrf() で CSRF トークンを確認（よそのサイトからフォームを送らせる攻撃を防ぐ）
 *    ・SQL は全部プリペアドステートメント（? に値を入れる）で、SQL インジェクションを防ぐ
 *    ・画面に出す文字は全部 h()（htmlspecialchars）を通して XSS を防ぐ
 *    ・色は is_hex_color() で '#rrggbb' の形だけを通す（<style> に直接書くため）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/admin_masters.php';
require_once __DIR__ . '/lib/history.php'; // 変更履歴（lib/history_master.php）
require_once __DIR__ . '/lib/autosave.php'; // 自動保存（form[data-autoform]）の 204 / 422
require_admin();

const INSTRUMENT_DEFAULT_COLOR = '#6c6a75'; // 色を決めていない楽器の灰色（app.css の --other と同じ）
$pdo = db();

/**
 * 楽器が何か所で使われているか（出演記録 + TAB 譜 + パートのカード）。
 * サブクエリ（SELECT の中の SELECT）で楽器ごとに数える。楽器は十数行なので軽い
 */
const INSTRUMENT_USED_SQL = '(SELECT COUNT(*) FROM band_member bm WHERE bm.instrument_id = i.instrument_id)
    + (SELECT COUNT(*) FROM song_tab t WHERE t.instrument_id = i.instrument_id)
    + (SELECT COUNT(*) FROM song_part p WHERE p.instrument_id = i.instrument_id)';

if (is_post()) {
    verify_csrf();
    $action = (string)($_POST['action'] ?? '');
    $id = (int)($_POST['instrument_id'] ?? 0);
    $auto = autosave_requested($_SERVER); // 色・略称・正式名称の自動保存（追加・削除・初期設定に戻すはボタンのまま）

    if ($action === 'add') {
        // ---- 楽器の追加（action=save と同じ検証。ここは1回で全項目を送る） ----
        $short = trim(tt_width((string)($_POST['short_name'] ?? '')));
        $name = trim((string)($_POST['name'] ?? ''));
        $color = strtolower((string)($_POST['color'] ?? ''));
        $dup = $pdo->prepare('SELECT 1 FROM instrument WHERE short_name = ?');
        $dup->execute([$short]);
        if ($short === '' || mb_strlen($short) > 10 || $name === '' || mb_strlen($name) > 30) {
            flash('略称は1〜10文字、正式名称は1〜30文字で入力してください', 'error');
        } elseif (instrument_locked($short) || $dup->fetchColumn()) {
            flash("略称「{$short}」の楽器はすでにあります", 'error'); // Vo などと同じ略称は、消した後でも使わせない（プログラムが探す略称なので）
        } elseif (!is_hex_color($color)) {
            flash('色が正しくありません', 'error');
        } else {
            // 表示順は「その他」の手前に入り、後ろの楽器の番号がずれるので、全行の変更前を残す（行だけ）
            $op = change_master_begin($pdo, 'instrument', "楽器「{$name}（{$short}）」を追加", [], true, true);
            $new = create_instrument($pdo, $short, $name);
            $pdo->prepare('UPDATE instrument SET color = ? WHERE instrument_id = ?')->execute([$color, $new['instrument_id']]);
            change_master_created($pdo, $op, 'instrument', (int)$new['instrument_id']);
            flash("「{$name}（{$short}）」を追加しました");
            redirect('instruments#row-' . $new['instrument_id']);
        }
        redirect('instruments');
    }

    if ($action === 'reset') {
        // ---- 初期設定に戻す（正式名称・略称・色・並び順）----
        // あとから追加した楽器が、初期設定の略称を使っていたら戻せない（略称は UNIQUE）
        $clash = $pdo->query('SELECT i.short_name FROM instrument i WHERE i.default_name IS NULL
            AND EXISTS (SELECT 1 FROM instrument d WHERE d.default_name IS NOT NULL AND d.default_short_name = i.short_name)')->fetchAll(PDO::FETCH_COLUMN);
        if ($clash) {
            flash('略称「' . implode('」「', $clash) . '」の楽器があるため戻せません。先に略称を変えてください', 'error');
            redirect('instruments');
        }
        change_master_begin($pdo, 'instrument', '楽器を初期設定に戻す', [], true, true);
        $pdo->beginTransaction();
        try {
            // 略称を入れ替えた楽器どうし（A→B, B→A）が UNIQUE でぶつからないよう、いったん仮の略称（~ID）にしてから戻す
            $pdo->exec("UPDATE instrument SET short_name = CONCAT('~', instrument_id)
                WHERE default_name IS NOT NULL AND BINARY short_name <> BINARY default_short_name");
            $pdo->exec('UPDATE instrument SET name = default_name, short_name = default_short_name, color = default_color, sort_order = default_sort_order
                WHERE default_name IS NOT NULL');
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        flash('初期設定に戻しました');
        redirect('instruments');
    }

    $st = $pdo->prepare('SELECT i.instrument_id, i.short_name, i.name, i.color, ' . INSTRUMENT_USED_SQL . ' AS used
        FROM instrument i WHERE i.instrument_id = ?');
    $st->execute([$id]);
    $target = $st->fetch();
    $fail = function (string $message) use ($auto): void {
        $auto ? autosave_fail($message) : flash($message, 'error');
    };

    if (!$target) {
        $fail('楽器が見つかりません');
    } elseif ($action === 'save') {
        // ---- 色・略称・正式名称（自動保存。3つまとめて送られてくる）----
        $locked = instrument_locked($target['short_name']);
        // 組み込みの楽器は色だけ。略称・正式名称は送られても使わない
        $short = $locked ? $target['short_name'] : trim(tt_width((string)($_POST['short_name'] ?? '')));
        $name = $locked ? $target['name'] : trim((string)($_POST['name'] ?? ''));
        $color = strtolower((string)($_POST['color'] ?? ''));
        $dup = $pdo->prepare('SELECT 1 FROM instrument WHERE short_name = ? AND instrument_id <> ?');
        $dup->execute([$short, $id]);
        if ($short === '' || mb_strlen($short) > 10) {
            $fail('略称は1〜10文字で入力してください');
        } elseif ((!$locked && instrument_locked($short)) || $dup->fetchColumn()) {
            $fail("略称「{$short}」の楽器はすでにあります");
        } elseif ($name === '' || mb_strlen($name) > 30) {
            $fail('正式名称は1〜30文字で入力してください');
        } elseif (!is_hex_color($color)) { // <style> に直接書く値なので、'#rrggbb' の形だけを通す（XSS 対策）
            $fail('色が正しくありません');
        } else {
            // 組み込みの楽器は、app.css の色のままなら NULL のまま（ダークモードの手で決めた色を残す）
            $builtin = BUILTIN_INSTRUMENT_COLORS[instrument_class($target['short_name'])] ?? null;
            if ($locked && $target['color'] === null && $color === $builtin) {
                $color = null;
            }
            if ($short !== $target['short_name'] || $name !== $target['name'] || $color !== $target['color']) {
                change_master_begin($pdo, 'instrument', "楽器「{$target['name']}（{$target['short_name']}）」を変更", [$id], false, true);
            }
            $pdo->prepare('UPDATE instrument SET short_name = ?, name = ?, color = ? WHERE instrument_id = ?')->execute([$short, $name, $color, $id]);
            if ($auto) {
                autosave_done();
            }
            flash("「{$name}（{$short}）」を保存しました");
        }
    } elseif (instrument_locked($target['short_name'])) {
        // 画面ではボタンを出していないが、フォームを書き換えて送られても止める（サーバー側でも必ず確かめる）
        flash("「{$target['name']}」は削除できません", 'error');
    } elseif ($action === 'delete') {
        $used = (int)$target['used'];
        if ($used === 0) {
            change_master_begin($pdo, 'instrument', "楽器「{$target['name']}（{$target['short_name']}）」を削除", [$id], false, true);
            $pdo->prepare('DELETE FROM instrument WHERE instrument_id = ?')->execute([$id]);
            flash("「{$target['name']}（{$target['short_name']}）」を削除しました");
        } else {
            // 使われている楽器 → 統合先に付け替えてから消す
            $toId = (int)($_POST['to_id'] ?? 0);
            $to = $pdo->prepare('SELECT short_name, name FROM instrument WHERE instrument_id = ?');
            $to->execute([$toId]);
            $toRow = $to->fetch();
            if (!$toRow || $toId === $id) {
                flash('統合先の楽器を選んでください', 'error');
            } else {
                change_master_begin($pdo, 'instrument', "楽器「{$target['name']}」を「{$toRow['name']}（{$toRow['short_name']}）」に統合", [$id, $toId]); // 出演記録・曲ごとの演奏者・TAB 譜・パートの付き先ごと、変更前を残す
                merge_instrument($pdo, $id, $toId);
                flash("「{$target['name']}」を「{$toRow['name']}（{$toRow['short_name']}）」に統合して削除しました（{$used} 件を付け替え）");
            }
        }
    }
    redirect('instruments#row-' . $id);
}

// ---- 一覧 ----
$list = $pdo->query('SELECT i.instrument_id, i.short_name, i.name, i.color, ' . INSTRUMENT_USED_SQL . ' AS used
    FROM instrument i ORDER BY i.sort_order, i.instrument_id')->fetchAll();

// 初期設定から変わっている楽器があるか（無ければ「初期設定に戻す」を押せなくする）。大文字小文字の違いも変更として数える（BINARY）
$changed = (int)$pdo->query('SELECT COUNT(*) FROM instrument WHERE default_name IS NOT NULL AND NOT (
    BINARY name <=> BINARY default_name AND BINARY short_name <=> BINARY default_short_name
    AND BINARY color <=> BINARY default_color AND sort_order <=> default_sort_order)')->fetchColumn() > 0;

/** 楽器の今の色（'#rrggbb'）。NULL は 組み込みなら app.css の色、追加した楽器ならグレー */
function instrument_color_of(array $ins): string
{
    if (is_hex_color($ins['color'])) {
        return strtolower($ins['color']);
    }
    return BUILTIN_INSTRUMENT_COLORS[instrument_class($ins['short_name'])] ?? INSTRUMENT_DEFAULT_COLOR;
}

/**
 * 表示（プレビュー）: 実際の楽器ラベル（.part）を、ライト・ダークの両方で出す。色・略称を変えると app_admin.js の setupInstrumentPreview がその場で更新する。
 *   --pv に色を入れるだけ。ダークの自動調整（明るさを .78 以上に）は CSS 側で、本番のラベルと同じ式（lib/bootstrap.php の instrument_color_css）
 *   組み込みの楽器で色が NULL のあいだは、app.css の本物の色を出す（ダーク側は data-theme="dark" で手で決めた色。色を変えると JS が inst-pv--custom を付ける）
 */
function instrument_preview(?array $ins): string
{
    $short = $ins ? $ins['short_name'] : '—';
    $cls = $ins ? instrument_class($short) : 'other';
    $custom = !$ins || !isset(BUILTIN_INSTRUMENT_COLORS[$cls]) || is_hex_color($ins['color']);
    $label = '<span class="part' . ($custom ? '' : ' part--' . h($cls)) . '" data-inst-preview-label>' . h($short) . '</span>';
    return '<span class="inst-pv' . ($custom ? ' inst-pv--custom' : '') . '" data-inst-preview style="--pv:' . h($ins ? instrument_color_of($ins) : INSTRUMENT_DEFAULT_COLOR) . '" aria-hidden="true">'
        . '<span class="inst-pv__bg inst-pv__bg--light">' . $label . '</span>'
        . '<span class="inst-pv__bg inst-pv__bg--dark"' . ($custom ? '' : ' data-theme="dark"') . '>' . $label . '</span></span>';
}

/**
 * 色・略称・正式名称の欄。$ins = null は追加用（$formId のフォームに form 属性で属させる）。
 * $labeled = true はシートの中（欄ごとに見出しを付ける。入力済みだとプレースホルダーが見えず、どの欄か分からないため）
 *   色: type="color" = ブラウザのカラーピッカー。値は必ず '#rrggbb'（小文字）で送られる。自前のポップアップは app_admin.js の setupInstrumentColorPicker。
 *       隣の色コードの欄は name が無いので送られない（打った色は setupInstrumentHex がピッカーに写す）
 */
function instrument_fields(?array $ins, bool $labeled, string $formId = ''): string
{
    $form = $formId !== '' ? ' form="' . h($formId) . '"' : '';
    $color = $ins ? instrument_color_of($ins) : INSTRUMENT_DEFAULT_COLOR;
    $who = $ins ? '「' . $ins['name'] . '」の' : '追加する楽器の';
    $wrap = fn(string $label, string $html) => $labeled
        ? '<div class="sheet__group"><span class="sheet__label">' . $label . '</span>' . $html . '</div>' : $html;
    $out = $wrap('色', '<span class="inst-admin__colorbox">'
        . '<input type="color" name="color" value="' . h($color) . '"' . $form . ' aria-label="' . h($who . '色') . '" class="inst-admin__color" data-inst-color>'
        . '<input type="text" value="' . h($color) . '" maxlength="7" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="' . h($who . '色コード') . '" class="inst-admin__hex" data-inst-hex>'
        . '</span>');
    if ($ins && instrument_locked($ins['short_name'])) {
        // 組み込みの楽器は色だけ変えられる（disabled は送られない。押せないので、乗せる・タップの説明は外側の span に付ける）
        $fixed = fn(string $label, string $value, string $cls) => $wrap($label, '<span class="inst-admin__fixed" ' . tip_attr('変更できません') . ' tabindex="0">'
            . '<input value="' . h($value) . '" disabled aria-label="' . $label . '" class="' . $cls . '"></span>');
        return $out . $fixed('略称', $ins['short_name'], 'inst-admin__short') . $fixed('正式名称', $ins['name'], 'inst-admin__name');
    }
    $out .= $wrap('略称', '<input autocomplete="off" name="short_name" value="' . h($ins['short_name'] ?? '') . '" maxlength="10" required' . $form
        . ($ins ? '' : ' placeholder="略称"') . ' aria-label="略称" class="inst-admin__short">');
    $out .= $wrap('正式名称', '<input autocomplete="off" name="name" value="' . h($ins['name'] ?? '') . '" maxlength="30" required' . $form
        . ($ins ? ' data-sheet-title' : ' placeholder="正式名称"') . ' aria-label="正式名称" class="inst-admin__name">');
    return $out;
}

/** 自動保存のフォーム（PC の行の中と、スマホのシートで同じものを出す。もう片方への反映は app_admin.js の setupInstrumentSync） */
function instrument_save_form(array $ins, bool $labeled): string
{
    $iid = (int)$ins['instrument_id'];
    return '<form method="post" class="' . ($labeled ? 'inst-form' : 'inst-form inst-form--row') . '" data-autoform data-inst-form="' . $iid . '">' . csrf_field()
        . '<input type="hidden" name="action" value="save"><input type="hidden" name="instrument_id" value="' . $iid . '">'
        . instrument_fields($ins, $labeled)
        . '<button class="btn btn--ghost btn--sm" type="submit" data-autoform-hide>保存</button></form>';
}

/** 削除（使われている楽器は統合先を選んで削除）。組み込みの楽器はグレーのゴミ箱 */
function instrument_delete_form(array $ins, array $list): string
{
    $iid = (int)$ins['instrument_id'];
    $used = (int)$ins['used'];
    if (instrument_locked($ins['short_name'])) {
        return trash_disabled('この楽器は削除できません');
    }
    $hidden = csrf_field() . '<input type="hidden" name="action" value="delete"><input type="hidden" name="instrument_id" value="' . $iid . '">';
    if ($used === 0) {
        return '<form method="post" class="inline-form" data-confirm="「' . h($ins['name']) . '（' . h($ins['short_name']) . '）」を削除します。よろしいですか？">' . $hidden
            . '<button class="btn-trash" type="submit" aria-label="「' . h($ins['name']) . '」を削除" title="削除">' . icon('delete') . '</button></form>';
    }
    // 使われている楽器: 統合先を選んでから削除（出演記録・TAB 譜は統合先に付け替わる）
    $options = '<option value="">統合先</option>';
    foreach ($list as $to) {
        if ((int)$to['instrument_id'] !== $iid) {
            $options .= '<option value="' . (int)$to['instrument_id'] . '">' . h($to['short_name'] . ' ' . $to['name']) . '</option>';
        }
    }
    return '<form method="post" class="row-form inst-admin__merge" data-confirm="「' . h($ins['name']) . '」の ' . $used . ' 件を選んだ楽器に付け替えて削除します。元に戻せません。よろしいですか？">' . $hidden
        . '<select name="to_id" required aria-label="統合先の楽器">' . $options . '</select>'
        . '<button class="btn-trash" type="submit" aria-label="「' . h($ins['name']) . '」を統合して削除" title="統合して削除">' . icon('merge') . '</button></form>';
}

render_header('楽器');
?>
<section class="hero">
    <div>
        <?= admin_crumbs() ?>
        <h1 class="display display--sm">楽器</h1>
        <div class="hero__actions">
            <form method="post" data-confirm="すべての楽器を初期設定に戻します。よろしいですか？"><?= csrf_field() ?>
                <input type="hidden" name="action" value="reset">
                <button class="btn btn--ghost btn--sm" type="submit"<?= $changed ? '' : ' disabled' ?>><?= icon('restart_alt') ?> 初期設定に戻す</button>
            </form>
        </div>
    </div>
    <dl class="stats"><div><dt>楽器</dt><dd><?= count($list) ?></dd></div></dl>
</section>

<div class="card table-card">
    <div class="table-scroll table-scroll--flush">
    <table class="table table--edit table--rowedit inst-admin">
        <!-- 追加の行（並び替えの tbody の外に置く）: 入力欄は form="inst-add" 属性で、下のフォームに属させる（表の中にフォームを広げられないため） -->
        <tbody class="only-wide">
        <tr id="row-new" data-inst-box>
            <td></td>
            <td><?= instrument_preview(null) ?></td>
            <td><div class="inst-form inst-form--row"><?= instrument_fields(null, false, 'inst-add') ?></div></td>
            <td></td>
            <td class="num"><button class="btn btn--sm" type="submit" form="inst-add" aria-label="楽器を追加" title="追加"><?= icon('add') ?></button></td>
        </tr>
        </tbody>
        <tbody class="only-narrow">
        <tr><td colspan="4"><button class="btn btn--sm" type="button" data-sheet-open="add-inst" aria-label="楽器を追加" title="追加"><?= icon('add') ?></button></td></tr>
        </tbody>
        <tbody data-sort-save="instrument">
        <?php foreach ($list as $ins):
            $iid = (int)$ins['instrument_id'];
        ?>
            <tr id="row-<?= $iid ?>" data-sort-id="<?= $iid ?>" data-inst-box data-inst-id="<?= $iid ?>">
                <td><?= sort_handle($ins['name']) ?></td>
                <td>
                    <span class="only-wide"><?= instrument_preview($ins) ?></span>
                    <span class="only-narrow inst-admin__chip"><span class="part part--<?= h(instrument_class($ins['short_name'])) ?>" data-inst-chip><?= h($ins['short_name']) ?></span><span class="rowedit-name"><?= h($ins['name']) ?></span></span>
                </td>
                <td class="only-wide"><?= instrument_save_form($ins, false) ?></td>
                <td class="num"><span class="muted inst-admin__used" <?= tip_attr('使用数') ?> tabindex="0"><?= (int)$ins['used'] ?></span></td>
                <td class="num only-wide"><?= instrument_delete_form($ins, $list) ?></td>
                <td class="num only-narrow"><?= row_edit_button('edit-inst-' . $iid, $ins['name']) ?></td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table>
    <form method="post" id="inst-add"><?= csrf_field() ?><input type="hidden" name="action" value="add"></form>
    </div>
</div>

<?= sheet_open('add-inst', '楽器を追加') ?>
    <form method="post" class="inst-form" data-inst-box><?= csrf_field() ?>
        <input type="hidden" name="action" value="add">
        <div class="sheet__group"><?= instrument_preview(null) ?></div>
        <?= instrument_fields(null, true) ?>
        <div class="sheet__foot"><button class="btn btn--primary btn--sm" type="submit"><?= icon('add') ?> 追加</button></div>
    </form>
<?= sheet_close() ?>

<?php foreach ($list as $ins):
    $iid = (int)$ins['instrument_id']; ?>
    <?= sheet_open('edit-inst-' . $iid, $ins['name']) ?>
        <div data-inst-box data-inst-id="<?= $iid ?>">
            <div class="sheet__group"><?= instrument_preview($ins) ?></div>
            <?= instrument_save_form($ins, true) ?>
        </div>
        <div class="sheet__foot"><?= instrument_delete_form($ins, $list) ?></div>
    <?= sheet_close() ?>
<?php endforeach; ?>
<?php render_footer();
