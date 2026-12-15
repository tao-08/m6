<?php
/**
 * =====================================================================
 *  history.php — 変更履歴と「元に戻す」（管理者のみ）
 * =====================================================================
 *  ・誰が・いつ・何を変えたかを新しい順に出す（1ページ50件。?live=ID でそのライブだけ）
 *  ・「この変更の前に戻す」で、その操作で変わったバンド・日程・ライブを変更前の状態に戻す
 *    戻す前の状態も履歴に残るので、戻したこともまた戻せる
 *  記録のしくみ・戻し方は lib/history.php
 *  1年より古い履歴は自動で消える（CHANGE_KEEP_DAYS）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/history.php';
require_admin();

$pdo = db();
const HISTORY_PER_PAGE = 50;

// ---------- 元に戻す ----------
if (is_post()) {
    verify_csrf();
    $opId = (int)($_POST['op_id'] ?? 0);
    try {
        $result = restore_change_op($pdo, $opId);
    } catch (RuntimeException $e) {
        flash($e->getMessage(), 'error'); // 戻せない理由（日程が無い・同じ名前のライブがある など）
        redirect('history' . (isset($_POST['live']) && ctype_digit((string)$_POST['live']) ? '?live=' . (int)$_POST['live'] : ''));
    }
    flash('#' . $opId . ' の変更の前に戻しました'
        . ($result['skipped'] ? '。削除済みのメンバーや保管期間を過ぎたファイルで、戻せなかった行が ' . $result['skipped'] . ' 件あります' : ''));
    redirect($result['live_id'] !== null ? 'live?id=' . $result['live_id'] : 'history');
}

/**
 * 戻すと何がどう変わるか（change_preview の結果）を出す。確認画面と、一覧の「変わったもの」を開いたときの両方で使う
 */
function render_history_preview(array $preview, bool $asLog = false): void
{
    $typeNames = change_type_names();
    // $asLog: 一覧用。その変更の「変更前 → 変更後」として見せる（変更前 = 戻した後、変更後 = その変更の直後。次にそれを変えた操作の変更前で、無ければ現在）
    $kinds = $asLog ? ['change' => '変更', 'delete' => '追加', 'revive' => '削除'] : ['change' => '変更', 'delete' => '削除', 'revive' => '復活'];
    $same = array_filter($preview, static fn($p) => $p['kind'] === 'same');
    $name = static fn(array $p) => $p['url'] !== null ? '<a href="' . h($p['url']) . '">' . h($p['label']) . '</a>' : h($p['label']);
    ?>
    <div class="history-preview">
        <?php foreach ($preview as $p): if ($p['kind'] === 'same') continue; ?>
            <section class="card history-unit history-unit--<?= h($p['kind']) ?>">
                <h2 class="history-unit__title"><span class="tag tag--<?= h($p['kind']) ?>"><?= h($kinds[$p['kind']]) ?></span>
                    <span class="muted small"><?= h($typeNames[$p['type']]) ?></span> <?= $name($p) ?></h2>
                <?php if ($asLog): ?>
                <?php elseif ($p['kind'] === 'delete'): ?>
                    <p class="small"><?php if (change_is_master($p['type'])): ?>この変更で追加されたものなので、<strong>消えます</strong>。<?php else: ?>この変更で追加されたものなので、<strong>中のバンド・メンバー・セットリストごと消えます</strong>。<?php endif; ?></p>
                <?php elseif ($p['kind'] === 'revive'): ?>
                    <p class="small">今は削除されています。変更前の状態で<strong>同じ ID のまま復活します</strong>。</p>
                <?php endif; ?>
                <?php if ($p['changes']): ?>
                    <div class="table-scroll table-scroll--flush">
                        <table class="table history-diff">
                            <?php if (!$asLog): // 一覧は「赤 → 緑」の色で分かるので見出し行を出さない ?><thead><tr><th>項目</th><th>現在</th><th>戻した後</th></tr></thead><?php endif; ?>
                            <tbody>
                                <?php foreach ($p['changes'] as [$item, $now, $after]):
                                    // 左の列 = 消える側（赤）、右の列 = 残る側（緑）。一覧は「変更前 → 変更後」なので、変更前（$after）が左
                                    [$old, $new] = $asLog ? [$after, $now] : [$now, $after]; ?>
                                    <tr><th scope="row"><?= h($item) ?></th><td class="history-diff__now"><?= change_cell_html($old) ?></td><td class="history-diff__after"><?= change_cell_html($new) ?></td></tr>
                                <?php endforeach; ?>
                            </tbody>
                        </table>
                    </div>
                <?php endif; ?>
            </section>
        <?php endforeach; ?>
        <?php if ($same): ?>
            <p class="muted small">ほかの <?= count($same) ?> 件（<?= implode('・', array_map($name, array_slice(array_values($same), 0, 5))) ?><?= count($same) > 5 ? ' など' : '' ?>）は変更なしです</p>
        <?php endif; ?>
        <?php if (count($same) === count($preview)): ?>
            <p><?= icon('info') ?> 変更なし</p>
        <?php endif; ?>
    </div>
    <?php
}

// ---------- 一覧の「変わったもの」を開いたときに読み込む部分（?op=ID&part=1）: 確認画面と同じ比べる表だけ返す ----------
if (ctype_digit((string)($_GET['op'] ?? '')) && isset($_GET['part'])) {
    render_history_preview(change_preview($pdo, (int)$_GET['op'], true), true);
    exit;
}

$liveFilter = ctype_digit((string)($_GET['live'] ?? '')) ? (int)$_GET['live'] : null;
$backUrl = 'history' . ($liveFilter !== null ? '?live=' . $liveFilter : '');
// ---------- 確認画面（?op=ID）: 戻すと今の状態から何が変わるかを見せてから戻す ----------
if (ctype_digit((string)($_GET['op'] ?? ''))) {
    $opId = (int)$_GET['op'];
    $st = $pdo->prepare('SELECT o.*, u.name AS user_name FROM change_op o LEFT JOIN user_account u ON u.user_id = o.user_id WHERE o.op_id = ?');
    $st->execute([$opId]);
    $op = $st->fetch();
    if (!$op) {
        flash('その変更履歴は見つかりません', 'error');
        redirect($backUrl);
    }
    if (change_actor_hidden($pdo, $opId, $op['user_id'] !== null ? (int)$op['user_id'] : null)) {
        $op['user_name'] = '匿名';
    }
    // この後に、同じバンド・日程・ライブを変えた操作（戻すと、それも取り消される）
    $st = $pdo->prepare('SELECT DISTINCT o.op_id, o.user_id, o.action, o.summary, o.created_at, u.name AS user_name FROM change_unit a
        JOIN change_unit b ON b.unit_type = a.unit_type AND b.unit_id = a.unit_id AND b.op_id > a.op_id
        JOIN change_op o ON o.op_id = b.op_id
        LEFT JOIN user_account u ON u.user_id = o.user_id
        WHERE a.op_id = ? ORDER BY o.op_id');
    $st->execute([$opId]);
    $later = $st->fetchAll();
    foreach ($later as &$l) {
        if (change_actor_hidden($pdo, (int)$l['op_id'], $l['user_id'] !== null ? (int)$l['user_id'] : null)) {
            $l['user_name'] = '匿名';
        }
    }
    unset($l);
    $preview = change_preview($pdo, $opId);
    // 記録だけの種類（メンバー・飲食店の口コミ）だけの操作は戻せない
    $canRestore = (bool)array_filter($preview, static fn($p) => !change_is_master($p['type']) || change_master_restorable($p['type']));

    render_header('元に戻す前の確認');
    ?>
    <section class="hero">
        <div>
            <?= admin_crumbs('変更履歴', 'history') ?>
            <h1 class="display display--sm">元に戻す内容</h1>
            <p><span class="tag"><?= h(CHANGE_ACTIONS[$op['action']] ?? $op['action']) ?></span>
                <span class="muted small mono">#<?= $opId ?></span>
                <span class="small"><?= h(fmt_datetime($op['created_at'])) ?> · <?= $op['user_name'] !== null ? h($op['user_name']) : '退会ユーザー' ?></span></p>
            <p><?= h($op['summary']) ?></p>
            <p>
                <?php foreach (['change' => '変更', 'delete' => '削除', 'revive' => '復活'] as $pk => $pl): $pn = count(array_filter($preview, static fn($p) => $p['kind'] === $pk)); if ($pn): ?>
                    <span class="tag tag--<?= $pk ?>"><?= $pl ?> <?= $pn ?></span>
                <?php endif; endforeach; ?>
            </p>
            <?php if ($canRestore): ?><p class="muted small">「元に戻す」を押すと、今の状態が下の「戻した後」になります。</p><?php endif; ?>
        </div>
    </section>

    <?php if ($later): ?>
        <div class="flash flash--warn">
            <p><?= icon('warning', 'flag-icon') ?> この後に、同じバンド・日程への変更が <?= count($later) ?> 件あります。戻すと、それも取り消されます。</p>
            <ul class="small">
                <?php foreach ($later as $l): ?>
                    <li>#<?= (int)$l['op_id'] ?> <?= h(CHANGE_ACTIONS[$l['action']] ?? $l['action']) ?> · <?= h(fmt_datetime($l['created_at'])) ?> · <?= $l['user_name'] !== null ? h($l['user_name']) : '退会ユーザー' ?> · <?= h($l['summary']) ?></li>
                <?php endforeach; ?>
            </ul>
        </div>
    <?php endif; ?>

    <?php render_history_preview($preview); ?>

    <?php if ($canRestore): ?>
    <form method="post" class="form-actions history-confirm">
        <?= csrf_field() ?><input type="hidden" name="op_id" value="<?= $opId ?>">
        <?php if ($liveFilter !== null): ?><input type="hidden" name="live" value="<?= $liveFilter ?>"><?php endif; ?>
        <a class="btn btn--ghost" href="<?= h($backUrl) ?>">やめる</a>
        <button class="btn btn--primary" type="submit"><?= icon('undo') ?> 元に戻す</button>
    </form>
    <?php endif; ?>
    <?php
    render_footer();
    exit;
}

// ---------- 一覧 ----------
$page = max(1, (int)($_GET['page'] ?? 1));
// 種類の絞り込み（決まった値だけ受け付ける）
$kindGroups = [
    'band' => ['バンド', ['band_add', 'band_edit', 'band_delete', 'setlist', 'flag_check', 'timetable', 'youtube', 'drive']],
    'live' => ['ライブ', ['live_add', 'live_edit', 'live_merge', 'day_delete', 'day_rename', 'import', 'img_live_edit']],
    'member' => ['メンバー', ['member_edit']],
    'eat' => ['飲食店', ['eat_review_edit']],
    'account' => ['アカウント', ['account_edit']],
    'board' => ['掲示板', ['board_category_edit', 'board_thread_edit', 'board_post_edit', 'comment_edit']],
    'tab' => ['TAB', ['song_part_edit', 'song_meta_edit', 'song_link_edit', 'img_song_tab_edit', 'img_song_meta_edit']],
    'other' => ['その他', ['role_edit', 'venue_edit', 'instrument_edit', 'artist_edit', 'song_catalog_edit', 'sheet_template_edit',
        'notice_edit', 'special_edit', 'img_notice_edit', 'img_band_edit', 'img_band_audio_edit', 'img_venue_edit', 'restore']], // 係・会場・楽器・アーティスト・曲カタログ・型紙・元に戻した記録
];
$kind = isset($kindGroups[(string)($_GET['kind'] ?? '')]) ? (string)$_GET['kind'] : '';
$conds = [];
$params = [];
if ($liveFilter !== null) {
    $conds[] = 'o.live_id = ?';
    $params[] = $liveFilter;
}
if ($kind !== '') {
    $acts = $kindGroups[$kind][1];
    $conds[] = 'o.action IN (' . implode(',', array_fill(0, count($acts), '?')) . ')';
    array_push($params, ...$acts);
}
$where = $conds ? 'WHERE ' . implode(' AND ', $conds) : '';

// 1件多く取って「次のページがあるか」を知る
$st = $pdo->prepare("SELECT o.*, u.name AS user_name, r.name AS restored_name
    FROM change_op o
    LEFT JOIN user_account u ON u.user_id = o.user_id
    LEFT JOIN user_account r ON r.user_id = o.restored_by
    $where
    ORDER BY o.op_id DESC
    LIMIT " . (HISTORY_PER_PAGE + 1) . ' OFFSET ' . (($page - 1) * HISTORY_PER_PAGE));
$st->execute($params);
$ops = $st->fetchAll();
$hasMore = count($ops) > HISTORY_PER_PAGE;
$ops = array_slice($ops, 0, HISTORY_PER_PAGE);
foreach ($ops as &$o) {
    if (change_actor_hidden($pdo, (int)$o['op_id'], $o['user_id'] !== null ? (int)$o['user_id'] : null)) {
        $o['user_name'] = '匿名';
    }
}
unset($o);

$units = [];    // op_id => そのとき変わったバンド・日程・ライブ（中身はシートを開いたときに読む）
$laterOf = [];  // op_id => その後に、同じバンド・日程・ライブを変えた操作の数（戻すとそれも消える）
if ($ops) {
    $ids = array_map(static fn($o) => (int)$o['op_id'], $ops);
    $in = implode(',', array_fill(0, count($ids), '?'));
    $st = $pdo->prepare("SELECT op_id, unit_type, unit_id FROM change_unit WHERE op_id IN ($in)");
    $st->execute($ids);
    foreach ($st->fetchAll() as $u) {
        $units[(int)$u['op_id']][] = $u;
    }
    $st = $pdo->prepare("SELECT a.op_id, COUNT(DISTINCT b.op_id) AS n FROM change_unit a
        JOIN change_unit b ON b.unit_type = a.unit_type AND b.unit_id = a.unit_id AND b.op_id > a.op_id
        WHERE a.op_id IN ($in) GROUP BY a.op_id");
    $st->execute($ids);
    $laterOf = array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
}

$filterName = null;
if ($liveFilter !== null) {
    $filterName = change_label($pdo, 'live', $liveFilter);
}
$tabUrl = static fn(string $k) => 'history?' . http_build_query(array_filter(['live' => $liveFilter, 'kind' => $k !== '' ? $k : null]));
$pageUrl = static fn(int $p) => 'history?' . http_build_query(array_filter(['live' => $liveFilter, 'kind' => $kind !== '' ? $kind : null, 'page' => $p > 1 ? $p : null]));

render_header('変更履歴');
?>
<section class="hero">
    <div>
        <?= admin_crumbs() ?>
        <h1 class="display display--sm">変更履歴 <span class="info-tip" <?= tip_attr('1年より前の履歴は自動で消えます') ?>><?= icon('info', 'icon--sm') ?></span></h1>
        <?php if ($liveFilter !== null): ?>
            <p><?= icon('filter_alt') ?> <?= h($filterName) ?> の履歴だけ表示中 · <a href="history">すべて表示</a></p>
        <?php endif; ?>
    </div>
</section>

<nav class="tabs tabs--static no-print" aria-label="種類">
    <?php foreach (['' => ['すべて']] + $kindGroups as $k => [$label]): ?>
        <a class="tab<?= $k === $kind ? ' is-active' : '' ?>" href="<?= h($tabUrl((string)$k)) ?>"<?= $k === $kind ? ' aria-current="page"' : '' ?>><?= h($label) ?></a>
    <?php endforeach; ?>
</nav>

<?php if (!$ops): ?>
    <div class="empty card"><p class="empty__title">変更履歴はありません</p><?php if ($page > 1): ?><p><a href="<?= h($pageUrl(1)) ?>">最初のページへ</a></p><?php endif; ?></div>
<?php else: ?>
    <?php // 日付ごとに1枚のカード。行を押すと中央のモーダル（#history-sheet）に「変更前 → 変更後」を読み込む（app_admin.js の setupHistorySheet）
    $days = [];
    foreach ($ops as $o) {
        $days[substr((string)$o['created_at'], 0, 10)][] = $o;
    }
    $thisYear = date('Y'); ?>
    <div class="history-layout">
    <div class="history-layout__list">
    <?php foreach ($days as $day => $dayOps): ?>
        <h2 class="history-day"><?= substr($day, 0, 4) !== $thisYear ? h(substr($day, 0, 4)) . '/' : '' ?><?= h(fmt_date($day)) ?></h2>
        <ol class="card history-list">
            <?php foreach ($dayOps as $o):
                $id = (int)$o['op_id'];
                $later = $laterOf[$id] ?? 0;
                $hasUnits = !empty($units[$id]);
                // 記録だけの種類（メンバー・飲食店の口コミ）だけの操作は、戻すボタンを出さない
                $canRestore = $hasUnits && array_filter($units[$id], static fn($u) => !change_is_master($u['unit_type']) || change_master_restorable($u['unit_type']));
                // 何の項目が変わったか。件数が多い操作（取り込みなど）は重いので出さない
                $items = [];
                if ($hasUnits && count($units[$id]) <= 30) {
                    try {
                        $items = change_op_items(change_preview($pdo, $id, true));
                    } catch (Throwable $e) { // 古い履歴が読めないなどで、一覧全体を止めない（中身はシートを開けば分かる）
                        error_log('history items #' . $id . ': ' . $e->getMessage());
                    }
                }
                $tag = '<span class="tag">' . h(CHANGE_ACTIONS[$o['action']] ?? $o['action']) . '</span>';
                $who = $o['user_name'] !== null ? h($o['user_name']) : '<span class="muted">削除済みのユーザー</span>';
                $time = date('G:i', strtotime((string)$o['created_at']));
                $restored = $o['restored_at'] ? fmt_datetime($o['restored_at']) . ' に' . ($o['restored_name'] !== null ? $o['restored_name'] . ' が' : '') . '戻しました' : null; ?>
                <li class="history-row<?= $restored ? ' is-restored' : '' ?>">
                    <?php if ($hasUnits): ?><button type="button" class="history-row__main" data-history-op="<?= $id ?>" data-diff-src="history?op=<?= $id ?>&amp;part=1"><?php else: ?><div class="history-row__main"><?php endif; ?>
                        <span class="history-row__summary"><?= h($o['summary']) ?></span>
                        <span class="history-row__meta"><?= $tag ?> <span><?= $who ?> · <?= h($time) ?><?php if ($items): ?> · <?= h(implode('・', $items)) ?><?php endif; ?></span>
                            <?php if ($restored): ?><span class="history-row__restored" <?= tip_attr($restored) ?>><?= icon('undo') ?></span><?php endif; ?></span>
                    <?php if ($hasUnits): ?></button><?php else: ?></div><?php endif; ?>
                    <?php if ($hasUnits): ?>
                        <template data-history-foot>
                            <?php if ($restored): ?><p class="muted small"><?= icon('undo') ?> <?= h($restored) ?></p><?php endif; ?>
                            <div class="history-sheet__actions">
                                <span class="muted small"><span class="mono">#<?= $id ?></span><?= $later ? ' · この後の変更 ' . $later . ' 件' : '' ?></span>
                                <?php if ($canRestore): ?>
                                <!-- 押すと確認画面（戻すと何がどう変わるか）へ。戻すのはそこで -->
                                <a class="btn btn--sm btn--ghost" href="history?<?= h(http_build_query(array_filter(['op' => $id, 'live' => $liveFilter]))) ?>"><?= icon('undo') ?> この変更の前に戻す</a>
                                <?php endif; ?>
                            </div>
                        </template>
                    <?php endif; ?>
                </li>
            <?php endforeach; ?>
        </ol>
    <?php endforeach; ?>
    </div>
    <?php // 広い画面は右の欄に、狭い画面は中央のモーダルに、同じ中身を出す（app_admin.js の setupHistorySheet） ?>
    <aside class="card history-pane" id="history-pane" aria-live="polite">
        <h2 class="history-pane__title modal__title"></h2>
        <div class="history-sheet__meta"></div>
        <div class="history-sheet__diff"></div>
        <div class="history-sheet__foot"></div>
    </aside>
    </div>
    <?php // 狭い画面（1000px 未満）で開く中央のモーダル。広い画面は右の欄（#history-pane）を使う ?>
    <?= sheet_open('history-sheet', '', true) ?>
        <div class="history-sheet__meta"></div>
        <div class="history-sheet__diff"></div>
        <div class="history-sheet__foot"></div>
    <?= sheet_close() ?>
    <nav class="history-pager" aria-label="ページ">
        <?php if ($page > 1): ?><a class="btn btn--ghost btn--sm" href="<?= h($pageUrl($page - 1)) ?>">← 新しい履歴</a><?php else: ?><span></span><?php endif; ?>
        <?php if ($hasMore): ?><a class="btn btn--ghost btn--sm" href="<?= h($pageUrl($page + 1)) ?>">古い履歴 →</a><?php endif; ?>
    </nav>
<?php endif; ?>
<?php render_footer();
