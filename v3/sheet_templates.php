<?php
/**
 * =====================================================================
 *  sheet_templates.php — セッティングシートの型紙の登録・編集・削除
 *    登録はログインしている人なら誰でも。編集・削除は作った人と管理者だけ（can_edit_template）
 * =====================================================================
 *  ここで登録した型紙は sheet_template テーブルに入り、lib/setting_sheet.php の all_sheet_templates() が
 *  コードの型紙（SHEET_TEMPLATES）と合わせてセッティングシート作成の画面に出す。
 *
 *  ?id=3 … その型紙の編集。無ければ新規登録のフォーム
 *
 *  座標（config）は今は JSON を直接書く。あとで「PDF の上で枠をドラッグして置く」エディタに置き換える予定。
 *  書き方は lib/setting_sheet.php の上のコメントと、「コピー元」に選んだ型紙の中身を見本にする。
 *
 *  PDF のアップロードで確かめていること（どれか1つでもダメなら保存しない）:
 *    ・ちゃんとアップロードされたファイルか（is_uploaded_file）
 *    ・大きさ（SHEET_PDF_MAX_BYTES まで）
 *    ・中身が本当に PDF か（拡張子ではなく、ファイルの中身から種類を調べる finfo と、先頭の「%PDF-」）
 *    ・保存する名前はこちらで決める（ランダム）。送られてきたファイル名は使わない
 *      → 「../../index.php」のような名前で、ほかのファイルを上書きされない
 *  セット図の背景（stage_image）は、エディタ（assets/sheet_editor.js）が PDF のセット図の枠を切り抜いた PNG を
 *  stage_png（data URL）で送ってくる。これも中身が本当に PNG か確かめてから保存し、config.stage_image に入れる
 *  保存先 assets/sheets/uploads/ の .htaccess で、PDF と PNG 以外は開けないようにしてある
 *  （万一 PHP のファイルが置かれても、実行させない）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/history.php'; // 変更履歴（lib/history_master.php）
require_once __DIR__ . '/lib/setting_sheet.php';
require_once __DIR__ . '/lib/repository.php'; // render_suggest_datalist（会場名の入力候補）
$user = require_login();

const SHEET_PDF_MAX_BYTES = 5 * 1024 * 1024; // 5MB。会場のシートは1〜2ページなので十分
const SHEET_PNG_MAX_BYTES = 3 * 1024 * 1024; // セット図の背景の PNG
const SHEET_UPLOAD_DIR = 'assets/sheets/uploads';
// JS（assets/setting_sheet.js）が必ず読むキー。無いとセッティングシートの画面が動かない
// members（メンバー表）は無いシートもあるので必須にしない（あれば形を確かめる）
const SHEET_REQUIRED_KEYS = ['fields', 'stage', 'setlist'];

$pdo = db();

/**
 * アップロードされた PDF を確かめて保存し、保存先のパスを返す。
 * ダメなら理由の文字列を投げる（RuntimeException）。ファイルが選ばれていなければ null
 */
function save_sheet_pdf(array $file): ?string
{
    $err = $file['error'] ?? UPLOAD_ERR_NO_FILE;
    if ($err === UPLOAD_ERR_NO_FILE) {
        return null;
    }
    if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) {
        throw new RuntimeException('PDF が大きすぎます（5MB まで）');
    }
    if ($err !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
        throw new RuntimeException('PDF のアップロードに失敗しました。もう一度選んでください');
    }
    if ($file['size'] > SHEET_PDF_MAX_BYTES) {
        throw new RuntimeException('PDF が大きすぎます（5MB まで）');
    }
    // ファイル名の「.pdf」は誰でも付けられるので信用しない。中身から種類を調べる
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']);
    $head = (string)file_get_contents($file['tmp_name'], false, null, 0, 5);
    if ($mime !== 'application/pdf' || $head !== '%PDF-') {
        throw new RuntimeException('PDF ファイルを選んでください');
    }
    $dir = __DIR__ . '/' . SHEET_UPLOAD_DIR;
    if (!is_dir($dir) && !mkdir($dir, 0775, true)) {
        throw new RuntimeException('保存先のフォルダを作れませんでした');
    }
    $name = bin2hex(random_bytes(8)) . '.pdf'; // 名前はこちらで決める（推測されにくく、ぶつからない）
    if (!move_uploaded_file($file['tmp_name'], $dir . '/' . $name)) {
        throw new RuntimeException('PDF を保存できませんでした');
    }
    return SHEET_UPLOAD_DIR . '/' . $name;
}

/**
 * エディタが送ってきたセット図の背景（data:image/png;base64,...）を確かめて保存し、パスを返す。
 * 送られていなければ null
 */
function save_stage_png(string $dataUrl): ?string
{
    if ($dataUrl === '') {
        return null;
    }
    $prefix = 'data:image/png;base64,';
    if (!str_starts_with($dataUrl, $prefix) || strlen($dataUrl) > SHEET_PNG_MAX_BYTES * 4 / 3 + 100) {
        throw new RuntimeException('セット図の画像が読めません。PDF を選び直してください');
    }
    $bin = base64_decode(substr($dataUrl, strlen($prefix)), true); // true: base64 以外の文字があれば false
    // getimagesizefromstring: 画像として読めるか・種類は何か（中身から調べる）
    $info = $bin === false ? false : getimagesizefromstring($bin);
    if ($info === false || $info[2] !== IMAGETYPE_PNG) {
        throw new RuntimeException('セット図の画像が読めません。PDF を選び直してください');
    }
    $dir = __DIR__ . '/' . SHEET_UPLOAD_DIR;
    if (!is_dir($dir) && !mkdir($dir, 0775, true)) {
        throw new RuntimeException('保存先のフォルダを作れませんでした');
    }
    $name = bin2hex(random_bytes(8)) . '.png';
    if (file_put_contents($dir . '/' . $name, $bin) === false) {
        throw new RuntimeException('セット図の画像を保存できませんでした');
    }
    return SHEET_UPLOAD_DIR . '/' . $name;
}

/** config の JSON を確かめて、配列にして返す。ダメなら RuntimeException */
function parse_sheet_config(string $json): array
{
    $config = json_decode($json, true);
    if (!is_array($config) || array_is_list($config)) {
        throw new RuntimeException('座標（JSON）が読めません。{ } で囲んだ形で書いてください（' . json_last_error_msg() . '）');
    }
    $missing = array_diff(SHEET_REQUIRED_KEYS, array_keys($config));
    if ($missing) {
        throw new RuntimeException('座標（JSON）に ' . implode(' / ', $missing) . ' がありません');
    }
    // 中身も確かめる（エディタを通さずに空の {} などを送られても、作成画面が動かない型紙は保存しない）
    $isTable = static fn($t): bool => is_array($t)
        && (isset($t['top'], $t['row_h'], $t['rows']) || is_array($t['lines'] ?? null) || is_array($t['slots'] ?? null));
    $isBox = static fn($b): bool => is_array($b) && count($b) === 4 && count(array_filter($b, 'is_numeric')) === 4;
    $broken = [];
    if (array_key_exists('members', $config) && !$isTable($config['members'])) $broken[] = 'メンバー表（members）';
    if (!$isTable($config['setlist']) || !is_array($config['setlist']['title'] ?? null)) $broken[] = 'セットリスト（setlist）';
    if (!$isBox($config['stage'])) $broken[] = 'セット図の枠（stage）';
    // その他の項目の並び（extras_order）: 任意。['t:欄のキー', 'c:グループ', 'h:見出し', ...] の文字列の配列
    if (array_key_exists('extras_order', $config)) {
        $o = $config['extras_order'];
        if (!is_array($o) || !array_is_list($o) || count(array_filter($o, static fn($v): bool => is_string($v) && preg_match('/\A[cth]:/', $v) === 1)) !== count($o)) {
            $broken[] = 'その他の項目の並び（extras_order）';
        }
    }
    // 備え付けギターアンプ（gt_amps）: 任意。20文字までの文字列を 50 個まで
    unset($config['box_labels']); // 前の版の「四角の候補」。今は使わない
    if (array_key_exists('gt_amps', $config)) {
        $bl = $config['gt_amps'];
        if (!is_array($bl) || !array_is_list($bl) || count($bl) > 50
            || count(array_filter($bl, static fn($v): bool => is_string($v) && trim($v) !== '' && mb_strlen($v) <= 20)) !== count($bl)) {
            $broken[] = '備え付けギターアンプ（gt_amps）';
        }
    }
    // セット図に印刷済みの枠（stage_slots）: 任意。[{kind: 'amp' | 'spot', box: [左, 上, 右, 下]}, ...] を 30 個まで
    if (array_key_exists('stage_slots', $config)) {
        $ss = $config['stage_slots'];
        // options（アンプの枠のプルダウンの選択肢）: 任意。20文字までの文字列を 50 個まで
        $opOk = static fn($o): bool => is_array($o) && array_is_list($o) && count($o) <= 50
            && count(array_filter($o, static fn($v): bool => is_string($v) && trim($v) !== '' && mb_strlen($v) <= 20)) === count($o);
        $sOk = static fn($x): bool => is_array($x) && in_array($x['kind'] ?? null, ['amp', 'spot'], true) && $isBox($x['box'] ?? null)
            && (!array_key_exists('options', $x) || $opOk($x['options']));
        if (!is_array($ss) || !array_is_list($ss) || count($ss) > 30 || count(array_filter($ss, $sOk)) !== count($ss)) {
            $broken[] = 'セット図の印刷済みの枠（stage_slots）';
        }
    }
    if (isset($config['keys_on_slot']) && !is_bool($config['keys_on_slot'])) $broken[] = 'キーボードをアンプの枠に配置（keys_on_slot）';
    // 見出し（headings）: 任意。[{key: 'h1', label: 'SE'}, ...]。作成画面ではここから別のカードにする
    if (array_key_exists('headings', $config)) {
        $h = $config['headings'];
        $hOk = static fn($x): bool => is_array($x) && is_string($x['key'] ?? null) && preg_match('/\A[a-z0-9_]{1,20}\z/', $x['key']) === 1
            && is_string($x['label'] ?? '') && mb_strlen((string)($x['label'] ?? '')) <= 30;
        if (!is_array($h) || !array_is_list($h) || count(array_filter($h, $hOk)) !== count($h)) $broken[] = '見出し（headings）';
    }
    // 自動配置の範囲（stage_auto）: 任意。あるならセット図の枠の内側（エディタははみ出させないが、JSON を手で書いたとき用）
    if (array_key_exists('stage_auto', $config)) {
        $a = $config['stage_auto'];
        $s = $config['stage'];
        if (!$isBox($a) || !$isBox($s) || $a[0] < $s[0] || $a[1] < $s[1] || $a[2] > $s[2] || $a[3] > $s[3] || $a[2] <= $a[0] || $a[3] <= $a[1]) {
            $broken[] = '自動配置の枠（stage_auto。セット図の枠の内側に）';
        }
    }
    // 曲ごとの追加の列（setlist.cols）: [{key, label, col: [左, 右]}]。label は作成画面に出す名前（30文字まで）
    $isCol = static fn($c): bool => is_array($c) && count($c) === 2 && count(array_filter($c, 'is_numeric')) === 2;
    $cols = $config['setlist']['cols'] ?? [];
    $colOk = static fn($c): bool => is_array($c) && is_string($c['key'] ?? null) && preg_match('/\A[a-z0-9_]{1,20}\z/', $c['key'])
        && is_string($c['label'] ?? '') && mb_strlen((string)($c['label'] ?? '')) <= 30 && $isCol($c['col'] ?? null);
    if (!is_array($cols) || !array_is_list($cols) || count(array_filter($cols, $colOk)) !== count($cols)) $broken[] = 'セットリストの追加の列（setlist.cols）';
    if (isset($config['setlist']['time']) && !$isCol($config['setlist']['time'])) $broken[] = 'セットリストの分数の列（setlist.time）';
    if (isset($config['setlist']['sound_time']) && !is_bool($config['setlist']['sound_time'])) $broken[] = '音響の欄に分数を記載（setlist.sound_time）';
    if (isset($config['setlist']['mc']) && !$isCol($config['setlist']['mc'])) $broken[] = 'セットリストの MC の列（setlist.mc）';
    if (isset($config['setlist']['mc_text']) && (!is_string($config['setlist']['mc_text']) || mb_strlen($config['setlist']['mc_text']) > 10)) $broken[] = 'MC の印（setlist.mc_text。10文字まで）';
    if ($broken) {
        throw new RuntimeException(implode(' / ', $broken) . ' の書き方が足りません');
    }
    // label / venue_words / venues / pdf は上の欄で、stage_image はエディタの切り抜きで決めるので、JSON の中にあっても捨てる
    unset($config['label'], $config['venue_words'], $config['venues'], $config['pdf'], $config['stage_image']);
    return $config;
}

/** 誰も編集・削除できない型紙の PDF（サークル共通のセッティングシート。名前は変えられるので PDF で見分ける） */
const LOCKED_SHEET_PDFS = ['assets/sheets/club_common.pdf'];

/** この型紙を編集・削除してよいか = 管理者か、作った本人（共通のセッティングシートは誰もだめ） */
function can_edit_template(array $tpl, array $user): bool
{
    if (in_array($tpl['pdf_path'], LOCKED_SHEET_PDFS, true)) {
        return false;
    }
    return is_admin() || ($tpl['created_by'] !== null && (int)$tpl['created_by'] === (int)$user['user_id']);
}

/** アップロードした PDF・PNG を消す（uploads の中のものだけ。コードの型紙のファイルは消さない） */
function delete_sheet_pdf(?string $path): void
{
    if ($path !== null && str_starts_with($path, SHEET_UPLOAD_DIR . '/') && basename($path) === substr($path, strlen(SHEET_UPLOAD_DIR) + 1)) {
        @unlink(__DIR__ . '/' . $path); // @: 既に無くてもエラーにしない
    }
}

// ---- 編集する型紙（?id=） ----
$id = (int)($_GET['id'] ?? $_POST['template_id'] ?? 0);
$editing = null;
if ($id > 0) {
    $st = $pdo->prepare('SELECT * FROM sheet_template WHERE template_id = ?');
    $st->execute([$id]);
    $editing = $st->fetch() ?: null;
    if ($editing === null) {
        flash('そのテンプレートは見つかりません（削除された可能性があります）', 'error');
        redirect('sheet_templates');
    }
    // 他の人の型紙は開けない（URL の id を書き換えても、保存・削除の POST も含めてここで止まる）
    if (!can_edit_template($editing, $user)) {
        flash(in_array($editing['pdf_path'], LOCKED_SHEET_PDFS, true) ? '共通のセッティングシートは編集できません' : 'このテンプレートは作成者と管理者だけが編集できます', 'error');
        redirect('sheet_templates');
    }
}

// ---- 会場の一覧（プルダウン）と、この型紙につながっている会場 ----
$venues = $pdo->query('SELECT venue_id, name FROM venue ORDER BY sort_order, name')->fetchAll(PDO::FETCH_KEY_PAIR);
$linked = [];
if ($editing) {
    $st = $pdo->prepare('SELECT venue_id FROM sheet_template_venue WHERE template_id = ?');
    $st->execute([$id]);
    $linked = array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
}

// フォームの初期値（エラーで戻ったときは入力したものを残す）
$oldConfig = $editing ? (json_decode($editing['config'], true) ?: []) : [];
$oldStage = $oldConfig['stage_image'] ?? null; // 今のセット図の背景（差し替えたら消す）
unset($oldConfig['stage_image']); // JSON の欄には出さない（エディタが作るので、人が書くものではない）
$form = [
    'label'       => $editing['label'] ?? '',
    'venue_ids'   => $linked,
    'config'      => $editing ? json_encode($oldConfig, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : '',
];
$error = null;

if (is_post()) {
    verify_csrf();
    $action = (string)($_POST['action'] ?? '');

    if ($action === 'delete' && $editing) {
        change_master_begin($pdo, 'sheet_template', '型紙「' . $editing['label'] . '」を削除', [$id]);
        $pdo->prepare('DELETE FROM sheet_template WHERE template_id = ?')->execute([$id]);
        delete_sheet_pdf($editing['pdf_path']);
        delete_sheet_pdf($oldStage);
        flash('テンプレート「' . $editing['label'] . '」を削除しました');
        redirect('sheet_templates');
    }

    if ($action === 'save') {
        $form['label'] = trim((string)($_POST['label'] ?? ''));
        // venue_ids[] … 選んだ会場の ID。一覧に無い ID（消された会場・書き換えられた値）は捨てる。重複も1つに
        $form['venue_ids'] = array_values(array_unique(array_filter(
            array_map('intval', (array)($_POST['venue_ids'] ?? [])),
            fn($v) => isset($venues[$v])
        )));
        $form['config'] = (string)($_POST['config'] ?? '');
        $newPdf = null;
        $newPng = null;
        try {
            if ($form['label'] === '' || mb_strlen($form['label']) > 100) {
                throw new RuntimeException('名前を 100 文字以内で入れてください');
            }
            $config = parse_sheet_config($form['config']);
            $newPdf = save_sheet_pdf($_FILES['pdf'] ?? []);
            if ($newPdf === null && !$editing) {
                throw new RuntimeException('会場の PDF を選んでください');
            }
            $newPng = save_stage_png((string)($_POST['stage_png'] ?? ''));
            $config['stage_image'] = $newPng ?? $oldStage; // 送られてこなければ今の画像のまま（新規で無ければ背景なし）
            if ($config['stage_image'] === null) {
                unset($config['stage_image']);
            }
            $configJson = json_encode($config, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            // 型紙の行と会場のつながりは、どちらかだけ保存されると困るのでまとめて（トランザクション）
            $op = $editing ? change_master_begin($pdo, 'sheet_template', '型紙「' . $editing['label'] . '」を変更', [$id]) : change_master_begin($pdo, 'sheet_template', '型紙「' . $form['label'] . '」を追加', []);
            $pdo->beginTransaction();
            if ($editing) {
                $pdo->prepare('UPDATE sheet_template SET label = ?, pdf_path = ?, config = ? WHERE template_id = ?')
                    ->execute([$form['label'], $newPdf ?? $editing['pdf_path'], $configJson, $id]);
                $pdo->prepare('DELETE FROM sheet_template_venue WHERE template_id = ?')->execute([$id]);
            } else {
                $pdo->prepare('INSERT INTO sheet_template (label, pdf_path, config, created_by) VALUES (?, ?, ?, ?)')
                    ->execute([$form['label'], $newPdf, $configJson, $user['user_id']]);
                $id = (int)$pdo->lastInsertId();
            }
            $ins = $pdo->prepare('INSERT INTO sheet_template_venue (template_id, venue_id) VALUES (?, ?)');
            foreach ($form['venue_ids'] as $vid) {
                $ins->execute([$id, $vid]);
            }
            $pdo->commit();
            if ($editing) {
                change_master_discard_if_same($pdo, $op); // 何も変わらなかった保存は残さない
            } else {
                change_master_created($pdo, $op, 'sheet_template', $id);
            }
            if ($editing && $newPdf !== null) {
                delete_sheet_pdf($editing['pdf_path']); // 差し替えたら古い PDF は要らない（保存できてから消す）
            }
            if ($editing && $newPng !== null) {
                delete_sheet_pdf($oldStage);
            }
            flash('テンプレート「' . $form['label'] . '」を保存しました');
            redirect('sheet_templates?id=' . $id);
        } catch (RuntimeException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack(); // 途中で失敗したら、型紙の行も会場のつながりも保存しない
            }
            if ($newPdf !== null) {
                delete_sheet_pdf($newPdf); // 保存しなかったのに PDF だけ残らないように
            }
            delete_sheet_pdf($newPng);
            $error = $e->getMessage();
            flash($error, 'error'); // 画面上部のトーストにも出す（移動しない再表示でも気づけるように。header.php で表示）
        }
    }
}

// ---- 一覧 ----
// GROUP_CONCAT: つながっている会場の名前を「 / 」でつないで1つの文字にする（会場が無ければ NULL）
$rows = $pdo->query("SELECT t.template_id, t.label, t.updated_at, t.created_by, t.pdf_path, u.name AS creator,
                            GROUP_CONCAT(v.name ORDER BY v.sort_order, v.name SEPARATOR ' / ') AS venue_names
                       FROM sheet_template t
                       LEFT JOIN user_account u ON u.user_id = t.created_by
                       LEFT JOIN sheet_template_venue tv ON tv.template_id = t.template_id
                       LEFT JOIN venue v ON v.venue_id = tv.venue_id
                      GROUP BY t.template_id
                      ORDER BY t.label")->fetchAll();

// 「コピー元」の見本: 今ある型紙の座標（label などを除いたもの）。JS で JSON の欄に入れる
$samples = [];
foreach (all_sheet_templates() as $key => $tpl) {
    unset($tpl['label'], $tpl['venue_words'], $tpl['venues'], $tpl['pdf'], $tpl['stage_image']); // 背景の画像は会場ごとに違うので見本に含めない
    $samples[$key] = json_encode($tpl, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
$sampleLabels = array_map(fn($t) => $t['label'], all_sheet_templates());

render_header('セッティングシート編集', 'tools');
?>
<nav class="crumbs"><a href="tools">ツール</a></nav>
<h1 class="display display--sm">セッティングシート編集</h1>

<div class="card table-card">
    <div class="table-scroll table-scroll--flush">
    <table class="table table--cards">
        <thead><tr><th>名前</th><th>自動で選ぶ会場名</th><th>登録した人</th><th>更新</th><th></th></tr></thead>
        <tbody>
        <?php foreach ($rows as $r): ?>
            <tr<?= (int)$r['template_id'] === $id ? ' class="is-active"' : '' ?>>
                <td class="cards__title cards__title--row"><?= h($r['label']) ?></td>
                <td class="muted small cards__meta"><?= h($r['venue_names'] ?? '') ?></td>
                <td class="small cards__meta"><?= $r['creator'] === null ? '<span class="muted">削除済みのユーザー</span>' : h($r['creator']) ?></td>
                <td class="small cards__hide"><?= h(fmt_date($r['updated_at'])) ?></td>
                <td class="cards__action"><?php if (can_edit_template($r, $user)): ?><a class="btn btn--ghost btn--sm" href="sheet_templates?id=<?= (int)$r['template_id'] ?>">編集</a><?php endif; ?></td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table>
    </div>
</div>

<section class="sheet-tpl">
    <form method="post" enctype="multipart/form-data" class="sheet-tpl-form"<?= unsaved_attr() ?>>
        <?= csrf_field() ?>
        <input type="hidden" name="action" value="save">
        <?php if ($editing): ?><input type="hidden" name="template_id" value="<?= (int)$editing['template_id'] ?>"><?php endif; ?>
        <div class="card">
        <h2><?= $editing ? '「' . h($editing['label']) . '」の編集' : '新しいテンプレートを登録' ?></h2>
        <?php if ($editing): ?>
            <p class="small"><a href="sheet_templates">＋ 新しいテンプレートを登録する</a> ・ <a href="<?= h($editing['pdf_path']) ?>" target="_blank" rel="noopener">今の PDF を見る</a></p>
        <?php endif; ?>
        <?php if ($error !== null): ?>
            <div class="flash flash--error" data-form-error><?= h($error) ?></div>
            <!-- 保存に失敗するとページ移動せず再表示される（先頭に戻る）ので、エラーの場所まで動かす -->
            <script>document.querySelector('[data-form-error]')?.scrollIntoView({ block: 'center' });</script>
        <?php endif; ?>
        <div class="field" data-venue-picker>
            <span>自動選択用の会場名（登録された会場名のとき自動で選択されます。複数選択可）</span>
            <!-- 会場名を打つと候補が出る（app_form.js の setupSuggest）。候補を選ぶと下にチップが付く -->
            <input type="text" data-venue-input data-suggest-list="venue-names" autocomplete="off" placeholder="会場名を入力して選択…" aria-label="会場を選ぶ">
            <?= render_suggest_datalist('venue-names', array_values($venues)) ?>
            <!-- 選んだ会場。× で外す。送るのは中の hidden の venue_ids[] -->
            <span class="chip-list" data-venue-chips>
                <?php foreach ($form['venue_ids'] as $vid): ?>
                    <span class="chip" data-venue-name="<?= h($venues[$vid]) ?>"><input type="hidden" name="venue_ids[]" value="<?= (int)$vid ?>"><?= h($venues[$vid]) ?>
                        <button type="button" class="chip__x" data-venue-remove aria-label="外す">×</button></span>
                <?php endforeach; ?>
            </span>
            <?php if (!$venues): ?><span class="muted small">会場がまだありません<?= is_admin() ? '（<a href="admin_venues">会場</a>で追加）' : '' ?></span><?php endif; ?>
        </div>
        <!-- 会場を選ぶと、最初の会場の名前が自動で入る（登録済みの会場名なので表記揺れが無い）。書き換えたら、それからは自動で変えない -->
        <label class="field">表示用の会場名
            <input autocomplete="off" name="label" value="<?= h($form['label']) ?>" maxlength="100" required placeholder="例: 下北沢 〇〇" data-template-label>
        </label>
        <label class="field">セッティングシート PDF ファイル<?= $editing ? '（差し替える場合のみアップロード）' : '' ?>（5MB まで）
            <input type="file" name="pdf" accept="application/pdf,.pdf"<?= $editing ? '' : ' required' ?>>
        </label>
        <div class="field">
            <span>登録済みテンプレートから編集する</span>
            <span class="row">
                <select data-sample aria-label="見本にするテンプレート">
                    <option value="">テンプレートを選択</option>
                    <?php foreach ($sampleLabels as $key => $label): ?>
                        <option value="<?= h($key) ?>"><?= h($label) ?></option>
                    <?php endforeach; ?>
                </select>
                <button type="button" class="btn btn--ghost btn--sm" data-sample-copy>表示する</button>
            </span>
        </div>
        </div>

        <div class="card">
        <!-- 備え付けギターアンプ（型紙の gt_amps）。中身は sheet_editor.js の gtAmpsPanel() が作る -->
        <div class="field">
            <span>備え付けギターアンプ（自動配置は左から順）</span>
            <input autocomplete="off" type="text" maxlength="20" placeholder="アンプ名を入力して Enter…" aria-label="備え付けギターアンプを追加" data-gt-amps-input>
            <span class="chip-list" data-gt-amps></span>
        </div>

        <!-- 枠の配置エディタ（assets/sheet_editor.js） -->
        <div class="sheet-ed" data-sheet-editor>
            <div class="sheet-ed__bar">
                <!-- 表示倍率（ラジオ。見た目だけボタン風の .pick。1 = 枠の幅に合わせる。assets/sheet_editor.js の zoomRadios） -->
                <div class="pick pick--bar" role="radiogroup" aria-label="表示倍率" title="表示倍率">
                    <?php foreach (['1' => '1×', '1.5' => '1.5×', '2' => '2×', '3' => '3×'] as $zv => $zl): ?>
                        <label><input type="radio" name="ed-zoom" value="<?= $zv ?>" data-ed-zoom<?= (string)$zv === '1' ? ' checked' : '' ?>><span><?= $zl ?></span></label>
                    <?php endforeach; ?>
                </div>
                <!-- 中身は assets/sheet_editor.js の fillAddMenu() が作る（型紙にまだ無い欄だけ） -->
                <select data-ed-add aria-label="枠を追加"><option value="">＋ 枠を追加…</option></select>
                <!-- 要素の一覧（ポップアップ）。その他の項目の並び替え・入れ子もここで（sheet_editor.js の drawList） -->
                <button type="button" class="btn btn--ghost btn--sm" data-ed-list-btn aria-expanded="false" title="要素の一覧" aria-label="要素の一覧"><?= icon('list') ?></button>
                <!-- バンド名・日付・自由記入欄・固定の文字・選択肢の文字の大きさの倍率（型紙の font_scale）。枠に入らなければ自動で小さくなる -->
                <label class="ed-num" title="文字の大きさ（倍率）"><?= icon('format_size') ?>
                    <input type="number" data-ed-font step="0.1" min="0.3" max="5" value="1" aria-label="文字の大きさ（倍率）">
                </label>
                <span class="muted small sheet-ed__cursor" data-ed-cursor></span>
            </div>
            <p class="muted small" data-ed-note></p>
            <div class="ed-pop-anchor"><div class="ed-pop" data-ed-list hidden></div></div>
            <div class="sheet-ed__panel" data-ed-panel>
                <!-- 詳細設定: 選んでいる枠ごとの設定（列を足す・印刷済みのもの など）。sheet_editor.js の drawPanel() が消すボタンの右に置き、中身を作る -->
                <button type="button" class="btn btn--ghost btn--sm" data-ed-adv aria-expanded="false" title="詳細設定" aria-label="詳細設定" hidden><?= icon('tune') ?></button>
            </div>
            <div class="ed-adv" data-ed-adv-box hidden></div>
            <div class="sheet-ed__scroll">
                <div class="sheet-ed__wrap" data-ed-wrap>
                    <canvas data-ed-canvas></canvas>
                    <svg data-ed-svg aria-label="テンプレートの枠"></svg>
                </div>
            </div>
            <input type="hidden" name="stage_png" value="">
            <?= undo_redo_html() ?>
            <!-- 枠の下の行: 右にプレビューのボタン。
                 PC はここに並べ、プレビューを開いている間だけ「閉じる」を右下に浮かせる。スマホは浮かせる（app.css の .tpl-under） -->
            <div class="tpl-under">
                <!-- 浮いたプレビュー。中身は setting_sheet?tpl_preview=1 の <iframe>（初めて開いたときに JS が作る）。
                     保存前の型紙を postMessage で渡し、仮の値で書いた PDF を出す -->
                <button type="button" class="btn tpl-preview-btn" data-ed-preview aria-expanded="false"><?= icon('visibility') ?><span data-ed-preview-text>プレビュー</span></button>
            </div>
            <div class="tpl-preview" data-ed-preview-box hidden></div>
        </div>

        <details class="sheet-ed__json"<?= $error !== null ? ' open' : '' ?>>
            <summary>JSON で直接書く（行・列・選択肢を増やすとき）</summary>
            <p class="muted small">単位は pt、ページの左上が 0。fields / stage / setlist は必ず書く（members は無いシートなら省く）。書き方は lib/setting_sheet.php の上のコメントを見る</p>
            <textarea name="config" rows="18" spellcheck="false" class="mono" data-config aria-label="座標（JSON）"><?= h($form['config']) ?></textarea>
        </details>
        <div class="row">
            <button class="btn btn--primary" type="submit">保存</button>
        </div>
        </div>
    </form>
    <?php if ($editing): ?>
        <form method="post" data-confirm="テンプレート「<?= h($editing['label']) ?>」を削除しますか？PDF も削除されます。">
            <?= csrf_field() ?>
            <input type="hidden" name="action" value="delete">
            <input type="hidden" name="template_id" value="<?= (int)$editing['template_id'] ?>">
            <button class="btn btn--danger btn--sm" type="submit">このテンプレートを削除</button>
        </form>
    <?php endif; ?>
</section>

<script type="application/json" id="sheet-samples"><?= json_encode($samples, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<script>
// 会場の入力欄: 候補から選ぶと下にチップを足す（同じ会場は2回足さない）・× で外す
(() => {
    const picker = document.querySelector('[data-venue-picker]');
    const box = picker.querySelector('[data-venue-input]');
    const chips = picker.querySelector('[data-venue-chips]');
    const VENUES = <?= json_encode(array_flip($venues), JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_FORCE_OBJECT) ?>; // 会場名 → ID
    const label = document.querySelector('[data-template-label]');
    const touched = () => picker.closest('form').dispatchEvent(new Event('input', { bubbles: true })); // 「保存していない変更」の印
    // 型紙の名前 = 最初の会場の名前（自動）。名前の欄が空か、前に自動で入れた名前のままのときだけ入れ直す
    //   = 人が書き換えた名前は上書きしない
    const firstVenue = () => chips.querySelector('[data-venue-name]')?.dataset.venueName ?? '';
    let autoLabel = firstVenue();
    const syncLabel = () => {
        const next = firstVenue();
        if (label.value.trim() === '' || label.value === autoLabel) label.value = next;
        autoLabel = next;
    };
    const add = () => {
        const name = box.value.trim();
        if (!Object.hasOwn(VENUES, name)) return false; // 一覧に無い名前（打ちかけ）は足さない
        const id = String(VENUES[name]);
        if (!chips.querySelector(`input[value="${CSS.escape(id)}"]`)) {
            const chip = document.createElement('span');
            chip.className = 'chip';
            chip.dataset.venueName = name;
            const input = Object.assign(document.createElement('input'), { type: 'hidden', name: 'venue_ids[]', value: id });
            const x = Object.assign(document.createElement('button'), { type: 'button', className: 'chip__x', textContent: '×' });
            x.dataset.venueRemove = '';
            x.setAttribute('aria-label', '外す');
            chip.append(input, name, ' ', x); // 文字として入れるので、会場名に < があっても大丈夫
            chips.append(chip);
            syncLabel();
            touched();
        }
        box.value = '';
        return true;
    };
    // 候補を選んだとき: app.js が値を入れて input イベントを出す（isTrusted が false = 人が打った文字ではない）。
    // 打っている途中で会場名とぴったり同じになっても足さない（「ROKS」と「下高井戸G-ROKS」のように、長い名前を打っている途中かもしれないので）
    box.addEventListener('input', (e) => { if (!e.isTrusted) add(); });
    // 候補を使わずに最後まで打って、欄から出たとき
    box.addEventListener('change', add);
    chips.addEventListener('click', (e) => {
        if (!e.target.closest('[data-venue-remove]')) return;
        e.target.closest('.chip').remove();
        syncLabel();
        touched();
    });
})();

// 「この型紙の座標を入れる」: 見本の JSON を欄に入れる（書いてあるものは確認してから上書き）
document.querySelector('[data-sample-copy]').addEventListener('click', () => {
    const key = document.querySelector('[data-sample]').value;
    const box = document.querySelector('[data-config]');
    const samples = JSON.parse(document.getElementById('sheet-samples').textContent);
    if (!key || !samples[key]) return;
    if (box.value.trim() !== '' && !confirm('今書いてある座標を上書きしますか？')) return;
    box.value = samples[key];
    box.dispatchEvent(new Event('input')); // エディタ（sheet_editor.js）に「書き換わった」と知らせる
});
</script>
<?php
// エディタに渡すもの: 今の PDF（編集のとき）・pdf.js の場所・選択肢のグループ名
$editorData = [
    'pdf'          => $editing['pdf_path'] ?? null,
    'choiceLabels' => SHEET_CHOICE_LABELS,
    'pdfjs'        => [
        'lib'    => 'assets/vendor/pdfjs/pdf.min.js',
        'worker' => 'assets/vendor/pdfjs/pdf.worker.min.js',
        'cmaps'  => 'assets/vendor/pdfjs/cmaps/',
        'fonts'  => 'assets/vendor/pdfjs/standard_fonts/',
    ],
];
?>
<script type="application/json" id="sheet-editor-data"><?= json_encode($editorData, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<script src="<?= asset_url('assets/sheet_editor.js') ?>" defer></script>
<?php render_footer();
