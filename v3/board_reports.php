<?php
/**
 * =====================================================================
 *  board_reports.php — 掲示板の通報と、匿名・名義の本名の開示請求（管理者のみ）
 * =====================================================================
 *  通報が2件になった匿名・名義の書き込みは、開示請求（board_post.disclosure = 1）としてここに出る。
 *    許可 … disclosure = 2。その書き込みの本名が全員に出る（board_thread.php）。書き込んだ人にお知らせする。取り消せない
 *    却下 … disclosure = 3。匿名のまま
 *  通報した人と理由は管理者にだけ見える（捨て垢の通報を見分けるため）。値は全部 h() を通して出す。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php'; // fmt_datetime()
require __DIR__ . '/lib/board.php';
$admin = require_admin();
$pdo = db();

if (is_post()) {
    verify_csrf();
    $postId = (int)($_POST['post_id'] ?? 0);
    $action = (string)($_POST['action'] ?? '');
    if (in_array($action, ['approve', 'reject'], true)) {
        // 請求中（disclosure = 1）のものだけ。二重に押されても1回しか通らない。開示とお知らせは一緒に確定する
        $pdo->beginTransaction();
        try {
            $st = $pdo->prepare('UPDATE board_post SET disclosure = ? WHERE post_id = ? AND disclosure = 1');
            $st->execute([$action === 'approve' ? 2 : 3, $postId]);
            if ($st->rowCount() && $action === 'approve') {
                $st = $pdo->prepare('SELECT p.user_id, p.thread_id, t.title FROM board_post p JOIN board_thread t ON t.thread_id = p.thread_id WHERE p.post_id = ?');
                $st->execute([$postId]);
                if (($p = $st->fetch()) && $p['user_id'] !== null) {
                    $pdo->prepare('INSERT INTO notice (user_id, target_user_id, category_id, is_important, title, body, link_url) VALUES (?, ?, ?, 1, ?, ?, ?)')
                        ->execute([(int)$admin['user_id'], (int)$p['user_id'], board_notice_category(), 'あなたの投稿の名前が開示されました',
                            '[[board_thread?id=' . (int)$p['thread_id'] . '|' . $p['title'] . ']] のあなたの書き込みは、通報により名前が開示されました',
                            'board_thread?id=' . (int)$p['thread_id'] . '&page=' . board_post_page((int)$p['thread_id'], $postId) . '#p' . $postId]);
                }
                $done = true;
            } else {
                $done = $st->rowCount() > 0;
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        flash($done ? ($action === 'approve' ? '開示しました' : '却下しました') : '処理できませんでした', $done ? 'success' : 'error');
    }
    redirect('board_reports');
}

// 請求中を先に、そのあと処理済み（新しい通報の順。50件まで）
$st = $pdo->query('SELECT p.post_id, p.thread_id, p.body, p.anonymous, p.display_name, p.disclosure, p.deleted_at, t.title, u.name AS author,
        (SELECT MAX(r.created_at) FROM board_report r WHERE r.post_id = p.post_id) AS last_report
    FROM board_post p
    JOIN board_thread t ON t.thread_id = p.thread_id
    LEFT JOIN user_account u ON u.user_id = p.user_id
    WHERE p.disclosure > 0
    ORDER BY (p.disclosure = 1) DESC, last_report DESC LIMIT 50');
$rows = $st->fetchAll();
$reports = [];
if ($rows) {
    $in = implode(',', array_fill(0, count($rows), '?'));
    $st = $pdo->prepare("SELECT r.post_id, r.reason, r.created_at, u.name FROM board_report r LEFT JOIN user_account u ON u.user_id = r.user_id
        WHERE r.post_id IN ($in) ORDER BY r.created_at");
    $st->execute(array_map(static fn($r) => (int)$r['post_id'], $rows));
    foreach ($st->fetchAll() as $r) {
        $reports[(int)$r['post_id']][] = $r;
    }
}
const DISCLOSURE_LABELS = [1 => '請求中', 2 => '開示済み', 3 => '却下'];


/** 通報1件のカード。請求中なら許可・却下のボタンも出す */
function report_card(array $r, array $reports): void
{
    $link = 'board_thread?id=' . (int)$r['thread_id'] . '&page=' . board_post_page((int)$r['thread_id'], (int)$r['post_id']) . '#p' . (int)$r['post_id'];
    $disclosure = (int)$r['disclosure'];
    $tagClass = [1 => ' tag--mine', 2 => ' tag--ok', 3 => ''][$disclosure];
    $body = (string)$r['body'];
    ?>
        <article class="card board-post">
            <div class="muted small board-post__meta board-post__meta--wrap">
                <span class="tag<?= $tagClass ?>"><?= h(DISCLOSURE_LABELS[$disclosure]) ?></span>
                <a href="<?= h($link) ?>"><?= h($r['title']) ?></a>
                <strong><?= h($r['anonymous'] ? '匿名' : (string)$r['display_name']) ?></strong>
                <span>本名 <?= h($r['author'] ?? '退会ユーザー') ?></span>
                <?php if ($r['deleted_at'] !== null): ?><span>削除済み</span><?php endif; ?>
            </div>
            <p class="board-post__body"><?= nl2br(h(mb_substr($body, 0, 300))) ?><?php if (mb_strlen($body) > 300): ?>… <a href="<?= h($link) ?>">全文を見る</a><?php endif; ?></p>
            <ul class="modal__list small">
                <?php foreach ($reports[(int)$r['post_id']] ?? [] as $rep): ?>
                    <li><?= h($rep['name'] ?? '退会ユーザー') ?> <span class="muted"><?= h(BOARD_REPORT_REASONS[(int)$rep['reason']] ?? '') ?>　<?= h(fmt_datetime($rep['created_at'])) ?></span></li>
                <?php endforeach; ?>
            </ul>
            <?php if ($disclosure === 1): ?>
            <div class="form-actions">
                <form method="post" onsubmit="return confirm('名前を全員に開示します。取り消せません。開示しますか？')">
                    <?= csrf_field() ?><input type="hidden" name="post_id" value="<?= (int)$r['post_id'] ?>"><input type="hidden" name="action" value="approve">
                    <button class="btn btn--primary btn--sm" type="submit">許可</button>
                </form>
                <form method="post" onsubmit="return confirm('この通報を却下します。取り消せません。却下しますか？')">
                    <?= csrf_field() ?><input type="hidden" name="post_id" value="<?= (int)$r['post_id'] ?>"><input type="hidden" name="action" value="reject">
                    <button class="btn btn--ghost btn--sm" type="submit">却下</button>
                </form>
            </div>
            <?php endif; ?>
        </article>
    <?php
}

$openRows = array_filter($rows, static fn($r) => (int)$r['disclosure'] === 1);
$doneRows = array_filter($rows, static fn($r) => (int)$r['disclosure'] !== 1);

render_header('通報');
?>
<section class="hero">
    <div>
        <?= admin_crumbs() ?>
        <h1 class="display display--sm">通報</h1>
    </div>
    <dl class="stats"><div><dt>請求中</dt><dd><?= count($openRows) ?></dd></div></dl>
</section>

<?php if (!$rows): ?>
    <div class="empty card"><p class="empty__title">開示請求はありません</p></div>
<?php else: ?>
    <?php if ($openRows): ?>
    <div class="board-posts">
        <?php foreach ($openRows as $r): report_card($r, $reports); endforeach; ?>
    </div>
    <?php else: ?>
    <div class="empty card"><p class="empty__title">請求中の通報はありません</p></div>
    <?php endif; ?>
    <?php if ($doneRows): ?>
    <details class="similar-pairs">
        <summary class="section-title">処理済み <span class="muted small"><?= count($doneRows) ?></span></summary>
        <div class="board-posts">
            <?php foreach ($doneRows as $r): report_card($r, $reports); endforeach; ?>
        </div>
    </details>
    <?php endif; ?>
<?php endif; ?>
<?php render_footer();
