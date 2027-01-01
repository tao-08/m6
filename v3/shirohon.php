<?php
/**
 * =====================================================================
 *  shirohon.php — 白本の取り込み・確認・公開・閲覧
 * =====================================================================
 *  ・取り込み、直し、公開は幹部と管理者だけ
 *  ・公開した白本は、そのスペシャルコンテンツを見られる人が全ページ見られる
 *  ・PDF か、1ページ1枚の画像（ファイル名の順）。PDF はブラウザでページに分け（assets/shirohon.js）、1ページずつ送って読み取る
 *  ・?id=N&p=ページ&f=jpg|pdf でページのファイルを出す
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/autosave.php';
require_once __DIR__ . '/lib/shirohon.php';
$user = require_login();
$pdo = db();
$editor = is_executive();
$id = (int)($_GET['id'] ?? $_POST['id'] ?? 0);
$action = is_post() ? (string)($_POST['action'] ?? '') : '';

if ($action !== '') {
    verify_csrf();
}
// 自分のメンバーページの表示・非表示（本人だけ）
if ($action === 'hide') {
    $me = (int)($user['member_id'] ?? 0);
    if ($me > 0) {
        $sql = !empty($_POST['hide']) ? 'INSERT IGNORE INTO shirohon_hide (member_id) VALUES (?)' : 'DELETE FROM shirohon_hide WHERE member_id = ?';
        $pdo->prepare($sql)->execute([$me]);
    }
    redirect($me > 0 ? 'member?id=' . $me : './');
}
if ($action !== '' && !$editor) {
    error_page(403);
}

$book = null;
if ($id > 0) {
    $st = $pdo->prepare('SELECT c.*, s.published FROM shirohon s JOIN special_content c ON c.special_id = s.special_id
        WHERE s.special_id = ? AND ' . special_visible_sql('c'));
    $st->execute([$id]);
    $book = $st->fetch() ?: null;
    if (!$book || (!$book['published'] && !$editor)) {
        not_found_page($book ? 'まだ公開されていません' : '白本が見つかりません', 'special');
    }
}

// ページのファイル
if ($book && isset($_GET['p'])) {
    $st = $pdo->prepare('SELECT file_name, pdf_name FROM shirohon_page WHERE special_id = ? AND page_no = ?');
    $st->execute([$id, (int)$_GET['p']]);
    $row = $st->fetch();
    $pdf = ($_GET['f'] ?? '') === 'pdf';
    $name = (string)($row[$pdf ? 'pdf_name' : 'file_name'] ?? '');
    $path = LIVE_IMAGE_DIR . '/' . $name;
    if (!preg_match('/^[0-9a-f]{16}\.(jpg|pdf)$/', $name) || !is_file($path)) {
        http_response_code(404);
        exit;
    }
    session_write_close();
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, max-age=86400');
    header('Content-Type: ' . ($pdf ? 'application/pdf' : 'image/jpeg'));
    header('Content-Length: ' . filesize($path));
    readfile($path);
    exit;
}

if ($action === 'create') {
    $title = mb_substr(trim(mb_scrub((string)($_POST['title'] ?? ''))), 0, 100);
    $year = (int)($_POST['year'] ?? 0);
    if ($title === '' || $year < 1950 || $year > 2100) {
        flash('タイトルと年度を入力してください', 'error');
        redirect('shirohon');
    }
    $pdo->beginTransaction();
    $pdo->prepare('INSERT INTO special_content (fiscal_year, title, user_id) VALUES (?, ?, ?)')->execute([$year, $title, (int)$user['user_id']]);
    $id = (int)$pdo->lastInsertId();
    $pdo->prepare('UPDATE special_content SET url = ? WHERE special_id = ?')->execute(['shirohon?id=' . $id, $id]);
    $pdo->prepare('INSERT INTO shirohon (special_id) VALUES (?)')->execute([$id]);
    special_save_years($pdo, $id, (array)($_POST['years'] ?? []));
    $pdo->commit();
    redirect('shirohon?id=' . $id);
}

// 1ページ分を受け取って読み取る（assets/shirohon.js）
if ($action === 'page' && $book) {
    header('Content-Type: application/json; charset=utf-8');
    require_once __DIR__ . '/lib/api.php';
    $page = (int)($_POST['page'] ?? 0);
    if ($page < 1 || $page > 500) {
        fail(422, 'ページ番号が正しくありません');
    }
    try {
        $jpg = live_image_store($_FILES['jpg'] ?? [])['file_name'];
        $pdfFile = $_FILES['pdf'] ?? null;
        $pdfName = $pdfFile && live_upload_is_pdf($pdfFile) && $pdfFile['size'] <= LIVE_PDF_MAX_BYTES ? live_pdf_store($pdfFile)['file_name'] : null;
    } catch (RuntimeException $e) {
        fail(422, $e->getMessage());
    }
    session_write_close(); // 読み取りを待つ間、ほかの画面を止めない
    $error = null;
    try {
        $read = shirohon_read(LIVE_IMAGE_DIR . '/' . $jpg);
    } catch (RuntimeException $e) {
        $read = ['kind' => 'other', 'name' => '', 'ranks' => []]; // ページは残す。確認画面で手で直せる
        $error = $e->getMessage();
    }
    $index = load_member_index($pdo);
    $pdo->prepare('DELETE FROM shirohon_page WHERE special_id = ? AND page_no = ?')->execute([$id, $page]);
    $pdo->prepare('INSERT INTO shirohon_page (special_id, page_no, kind, name, member_id, file_name, pdf_name) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([$id, $page, $read['kind'], $read['name'], shirohon_match($index, $read['name'])['id'] ?? null, $jpg, $pdfName]);
    shirohon_save_ranks($pdo, $id, $page, $read['ranks'], $index);
    api_ok(['error' => $error]);
}

// 全ページを送り終えたら、名前をまとめて補完する（3学年は全ページがそろわないと分からない）
if ($action === 'complete' && $book) {
    header('Content-Type: application/json; charset=utf-8');
    require_once __DIR__ . '/lib/api.php';
    $pdo->beginTransaction();
    $done = shirohon_complete($pdo, $id, (int)($_POST['count'] ?? 0));
    $pdo->commit();
    api_ok(['done' => $done]);
}

// 確認画面の自動保存（1ページ分）
if ($action === 'save' && $book) {
    $page = (int)($_POST['page'] ?? 0);
    $kind = in_array($_POST['kind'] ?? '', ['profile', 'ranking', 'other'], true) ? $_POST['kind'] : 'other';
    $name = $kind === 'profile' ? mb_substr(trim(mb_scrub((string)($_POST['name'] ?? ''))), 0, 50) : '';
    $ranks = [];
    foreach ((array)($_POST['category'] ?? []) as $i => $category) {
        $ranks[] = ['category' => $category, 'rank' => $_POST['rank'][$i] ?? 0, 'name' => $_POST['rank_name'][$i] ?? ''];
    }
    $ranks = shirohon_clean(['ranks' => $kind === 'ranking' ? $ranks : []])['ranks'];
    $index = load_member_index($pdo);
    $st = $pdo->prepare('SELECT name, read_name FROM shirohon_page WHERE special_id = ? AND page_no = ?');
    $st->execute([$id, $page]);
    if ($old = $st->fetch()) {
        $pdo->beginTransaction();
        $st = $pdo->prepare('SELECT name, read_name FROM shirohon_rank WHERE special_id = ? AND page_no = ?');
        $st->execute([$id, $page]);
        $read = $st->fetchAll(PDO::FETCH_KEY_PAIR);
        $pdo->prepare('UPDATE shirohon_page SET kind = ?, name = ?, member_id = ?, read_name = ? WHERE special_id = ? AND page_no = ?')
            ->execute([$kind, $name, shirohon_match($index, $name)['id'] ?? null, $name === $old['name'] ? $old['read_name'] : '', $id, $page]);
        shirohon_save_ranks($pdo, $id, $page, $ranks, $index, $read);
        $pdo->commit();
    }
    if (autosave_requested($_SERVER)) {
        autosave_done();
    }
    redirect('shirohon?id=' . $id . '&edit=1');
}

if ($action === 'publish' && $book) {
    $on = !empty($_POST['on']) ? 1 : 0;
    $pdo->prepare('UPDATE shirohon SET published = ? WHERE special_id = ?')->execute([$on, $id]);
    flash($on ? '公開しました' : '非公開にしました');
    redirect('shirohon?id=' . $id);
}

$pages = [];
$ranks = [];
if ($book) {
    $st = $pdo->prepare('SELECT * FROM shirohon_page WHERE special_id = ? ORDER BY page_no');
    $st->execute([$id]);
    $pages = $st->fetchAll();
    $st = $pdo->prepare('SELECT * FROM shirohon_rank WHERE special_id = ? ORDER BY page_no, category, rank_no, name');
    $st->execute([$id]);
    foreach ($st as $r) {
        $ranks[(int)$r['page_no']][] = $r;
    }
}
$edit = $book && $editor && (!$book['published'] || isset($_GET['edit']));

render_header($book ? (string)$book['title'] : '白本', 'tools');
?>
<nav class="crumbs"><a href="special">スペシャルコンテンツ</a></nav>
<h1 class="display display--sm"><?= h($book ? $book['title'] : '白本') ?></h1>

<?php if (!$book): ?>
    <?php if (!$editor): ?>
        <p class="muted">取り込めるのは幹部と管理者です</p>
    <?php else: $fy = current_fiscal_year(); ?>
        <form method="post" class="card form-card">
            <?= csrf_field() ?>
            <input type="hidden" name="action" value="create">
            <label class="field"><span>タイトル</span><input type="text" name="title" maxlength="100" value="白本" required></label>
            <label class="field"><span>年度</span><input type="number" name="year" min="1950" max="2100" value="<?= $fy ?>" required></label>
            <div class="field"><span>見られる入部年度</span>
                <?php for ($y = $fy; $y > $fy - 7; $y--): ?>
                    <label class="check"><input type="checkbox" name="years[]" value="<?= $y ?>"><?= $y ?></label>
                <?php endfor; ?>
            </div>
            <div class="form-actions"><button class="btn btn--primary btn--sm">次へ</button></div>
        </form>
    <?php endif; ?>
<?php else: ?>
    <?php if ($editor): ?>
        <div class="toolbar">
            <label class="btn"><?= icon('upload_file') ?> PDF・画像<input type="file" accept=".pdf,application/pdf,image/jpeg,image/png" multiple hidden data-shirohon-file></label>
            <?php if ($pages): ?>
                <form method="post">
                    <?= csrf_field() ?>
                    <input type="hidden" name="action" value="publish">
                    <input type="hidden" name="id" value="<?= $id ?>">
                    <input type="hidden" name="on" value="<?= $book['published'] ? 0 : 1 ?>">
                    <button class="btn <?= $book['published'] ? 'btn--ghost' : 'btn--primary' ?>"><?= $book['published'] ? '非公開にする' : '公開' ?></button>
                </form>
                <?php if ($book['published']): ?><a class="btn btn--ghost" href="shirohon?id=<?= $id ?><?= $edit ? '' : '&edit=1' ?>"><?= icon($edit ? 'visibility' : 'edit') ?> <?= $edit ? '表示' : '編集' ?></a><?php endif; ?>
            <?php endif; ?>
            <span class="muted small" data-shirohon-status></span>
        </div>
    <?php endif; ?>

    <?php if ($edit): $index = load_member_index($pdo); ?>
        <?= render_suggest_datalist('member-names', array_column($index, 'name')) ?>
        <?php
        // 名前の注意: 当たる人がいない／自動で補完した／ほかの人と学年が離れている
        $entry = array_column($index, 'year', 'id');
        $years = shirohon_years($index, array_merge(array_column($pages, 'name'), ...array_map(static fn($rows) => array_column($rows, 'name'), array_values($ranks))));
        $warn = static function (array $row) use ($entry, $years): string {
            if (($row['name'] ?? '') === '') {
                return '';
            }
            $year = $entry[(int)$row['member_id']] ?? 0;
            [$class, $mark, $tip] = match (true) {
                $row['member_id'] === null => ['shirohon__miss', 'error', '該当するメンバーがいません'],
                $row['read_name'] !== '' => ['shirohon__done', 'warning', '「' . $row['read_name'] . '」を補完しました。確認してください'],
                $year && $years && !in_array($year, $years, true) => ['shirohon__done', 'warning', 'ほかの人と学年が離れています。確認してください'],
                default => ['', '', ''],
            };
            return $class === '' ? '' : ' <span class="' . $class . '" data-tip="' . h($tip) . '">' . icon($mark) . '</span>';
        };
        $nameInput = static fn(string $field, array $row): string => '<input type="text" name="' . $field . '" maxlength="50" value="' . h((string)$row['name']) . '" data-suggest-list="member-names" autocomplete="off" aria-label="名前">' . $warn($row);
        $done = count(array_filter(array_merge($pages, ...array_values($ranks)), static fn($r) => $r['read_name'] !== ''));
        // 振り分けの一覧: 押すとそのページの直しへ。当たる人がいない名前があるページには印
        ?>
        <?php if ($done): ?><p class="small shirohon__done"><?= icon('warning') ?> <?= $done ?>件の名前を自動で補完しました。確認してください</p><?php endif; ?>
        <ul class="card shirohon__list">
            <?php foreach ($pages as $p): $no = (int)$p['page_no']; $rows = $ranks[$no] ?? [];
                $what = match ($p['kind']) {
                    'profile' => '自己紹介 ' . $p['name'],
                    'ranking' => 'ランキング ' . implode('・', array_unique(array_column($rows, 'category'))),
                    default => 'その他',
                };
                $marks = array_filter(array_map($warn, $p['kind'] === 'profile' ? [$p] : $rows)); ?>
                <li><a href="#p<?= $no ?>"><?= $no ?>ページ</a> <?= h($what) ?><?= implode('', array_unique($marks)) ?></li>
            <?php endforeach; ?>
        </ul>
        <?php foreach ($pages as $p): $no = (int)$p['page_no']; ?>
            <div class="card shirohon__edit" id="p<?= $no ?>">
                <a href="shirohon?id=<?= $id ?>&amp;p=<?= $no ?>&amp;f=jpg" target="_blank" rel="noopener"><img src="shirohon?id=<?= $id ?>&amp;p=<?= $no ?>&amp;f=jpg" alt="<?= $no ?>ページ" loading="lazy"></a>
                <form method="post" action="shirohon?id=<?= $id ?>" data-autoform class="form-card">
                    <?= csrf_field() ?>
                    <input type="hidden" name="action" value="save">
                    <input type="hidden" name="page" value="<?= $no ?>">
                    <label class="field"><span><?= $no ?>ページ</span>
                        <select name="kind">
                            <?php foreach (['profile' => '自己紹介', 'ranking' => 'ランキング', 'other' => 'その他'] as $k => $label): ?>
                                <option value="<?= $k ?>"<?= $p['kind'] === $k ? ' selected' : '' ?>><?= $label ?></option>
                            <?php endforeach; ?>
                        </select>
                    </label>
                    <?php // 種類を変えたらすぐ欄が切り替わるように両方出し、CSS で片方を隠す ?>
                    <label class="field shirohon__profile"><span>名前</span><span class="shirohon__name"><?= $nameInput('name', $p) ?></span></label>
                    <div class="shirohon__ranking">
                        <?php foreach (array_merge($ranks[$no] ?? [], [['category' => '', 'rank_no' => '', 'name' => '', 'member_id' => null, 'read_name' => '']]) as $r): ?>
                            <div class="field shirohon__rank">
                                <input type="text" name="category[]" maxlength="40" value="<?= h($r['category']) ?>" aria-label="部門">
                                <input type="number" name="rank[]" min="1" max="255" value="<?= h((string)$r['rank_no']) ?>" aria-label="順位">
                                <span class="shirohon__name"><?= $nameInput('rank_name[]', $r) ?></span>
                            </div>
                        <?php endforeach; ?>
                    </div>
                    <div class="form-actions"><button class="btn btn--sm">保存</button></div>
                </form>
            </div>
        <?php endforeach; ?>
    <?php else: ?>
        <div class="shirohon__book">
            <?php foreach ($pages as $p): ?>
                <img src="shirohon?id=<?= $id ?>&amp;p=<?= (int)$p['page_no'] ?>&amp;f=jpg" alt="<?= (int)$p['page_no'] ?>ページ" loading="lazy">
            <?php endforeach; ?>
        </div>
    <?php endif; ?>
    <?php if ($editor): ?>
        <div hidden data-shirohon data-id="<?= $id ?>" data-csrf="<?= h(csrf_token()) ?>" data-count="<?= count($pages) ?>"
            data-pdfjs="<?= asset_url('assets/vendor/pdfjs/pdf.min.js') ?>" data-worker="<?= asset_url('assets/vendor/pdfjs/pdf.worker.min.js') ?>"
            data-pdflib="<?= asset_url('assets/vendor/pdf-lib.min.js') ?>"></div>
        <script src="<?= asset_url('assets/shirohon.js') ?>" defer></script>
    <?php endif; ?>
<?php endif; ?>
<?php render_footer();
