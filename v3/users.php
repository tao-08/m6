<?php
/**
 * =====================================================================
 *  users.php — ユーザー管理（管理者のみ）
 * =====================================================================
 *  ・権限（一般 / 幹部 / 管理者）の変更
 *  ・メンバーとの紐付け（どのアカウントがどのメンバーか。選び直し・解除もここ）
 *    紐付けると、アカウント名はメンバー名に自動でそろう（sync_account_names()）
 *  ・アカウントの無効化（投稿者名・履歴を残す）
 *  ・招待コード（新規登録とパスワード再設定の合言葉）の変更（app_setting テーブル。lib/bootstrap.php の invite_code()）
 *  「最後の管理者」が自分の権限を外してしまうと誰も管理できなくなるので、それだけは止める。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/history.php'; // 変更履歴（lib/history_master.php）
require_once __DIR__ . '/lib/repository.php'; // sync_account_names()
require_once __DIR__ . '/lib/autosave.php'; // 自動保存（form[data-autoform]）の 204 / 422
$me = require_admin();

$pdo = db();

if (is_post()) {
    verify_csrf();
    $auto = autosave_requested($_SERVER); // 自動保存: flash / redirect の代わりに 204、使えない値は 422 + 画面を戻す（lib/autosave.php）
    // 招待コードの変更は「どのユーザーか」が無いので、先に処理して終わる
    if (($_POST['action'] ?? '') === 'invite_code') {
        $code = trim((string)($_POST['invite_code'] ?? ''));
        if ($code === '' || mb_strlen($code) > 50) {
            $auto ? autosave_fail('招待コードは1〜50文字で入力してください') : flash('招待コードは1〜50文字で入力してください', 'error'); // 空だと誰でも登録できてしまう
        } else {
            change_begin($pdo, 'account_edit', '招待コードを変更'); // コードそのものは記録しない
            set_invite_code($code, $me['user_id']);
            clear_failures('#invite'); // 古いコードでの失敗の記録で、新しいコードまで止まらないように
            $auto ? autosave_done() : flash('招待コードを変更しました');
        }
        redirect(users_url($_GET)); // フォームは今の URL（並び順付き）に送られる
    }
    $userId = (int)($_POST['user_id'] ?? 0);
    $action = $_POST['action'] ?? '';
    // 管理者の行をロックして数える（同時に2人が外し合って管理者が0人になるのを防ぐ。トランザクションの中で呼ぶ）
    $lockedAdminCount = static fn(): int => count($pdo->query('SELECT user_id FROM user_account WHERE is_admin = 1 FOR UPDATE')->fetchAll());
    $st = $pdo->prepare('SELECT * FROM user_account WHERE user_id = ?');
    $st->execute([$userId]);
    $target = $st->fetch();

    if (!$target) {
        $auto ? autosave_fail('ユーザーが見つかりません', true) : flash('ユーザーが見つかりません', 'error');
    } elseif ($target['deactivated_at'] !== null && in_array($action, ['set_role', 'link'], true)) {
        $auto ? autosave_fail('退会済みアカウントは変更できません', true) : flash('退会済みアカウントは変更できません', 'error');
    } elseif ($action === 'set_role') {
        // 権限は 一般 / 幹部 / 管理者 の3段階（管理者は幹部の権限もすべて持つので、管理者のときは is_executive を 0 にそろえる）
        $role = (string)($_POST['role'] ?? '');
        if (!in_array($role, ['member', 'executive', 'admin'], true)) {
            $auto ? autosave_fail('権限を選択してください', true) : flash('権限を選択してください', 'error');
        } else {
            $pdo->beginTransaction();
            try {
                $blocked = $role !== 'admin' && $target['is_admin'] && $lockedAdminCount() <= 1;
                if (!$blocked) {
                    $roleNames = ['member' => '一般', 'executive' => '幹部', 'admin' => '管理者'];
                    if ($role !== ($target['is_admin'] ? 'admin' : ($target['is_executive'] ? 'executive' : 'member'))) {
                        change_master_begin($pdo, 'account', "{$target['name']} さんの権限を「{$roleNames[$role]}」に変更", [$userId]);
                    }
                    $pdo->prepare('UPDATE user_account SET is_admin = ?, is_executive = ? WHERE user_id = ?')
                        ->execute([(int)($role === 'admin'), (int)($role === 'executive'), $userId]);
                }
                $pdo->commit();
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
            if ($blocked) {
                $auto ? autosave_fail('最後の管理者は外せません。先に別の人を管理者にしてください', true) : flash('最後の管理者は外せません。先に別の人を管理者にしてください', 'error');
            } elseif ($userId === $me['user_id']) {
                $_SESSION['user']['admin'] = $role === 'admin';
                $_SESSION['user']['executive'] = $role === 'executive';
                $auto ? autosave_done() : flash("{$target['name']} さんの権限を変更しました");
            } else {
                $auto ? autosave_done() : flash("{$target['name']} さんの権限を変更しました");
            }
        }
    } elseif ($action === 'link') {
        $memberId = (int)($_POST['member_id'] ?? 0);
        if ($memberId === 0) {
            change_master_begin($pdo, 'account', "{$target['name']} さんのメンバー紐付けを外す", [$userId]);
            $pdo->prepare('UPDATE user_account SET member_id = NULL WHERE user_id = ?')->execute([$userId]);
            $auto ? autosave_done() : flash("{$target['name']} さんのメンバー紐付けを外しました");
        } else {
            // 存在するメンバーで、しかも他のアカウントがまだ使っていないこと（member_id は UNIQUE）
            $st = $pdo->prepare('SELECT m.name FROM member m WHERE m.member_id = ?
                AND NOT EXISTS (SELECT 1 FROM user_account u WHERE u.member_id = m.member_id AND u.user_id <> ?)');
            $st->execute([$memberId, $userId]);
            $memberName = $st->fetchColumn();
            if ($memberName === false) {
                $auto ? autosave_fail('別のアカウントが紐付いているメンバーは選べません', true) : flash('別のアカウントが紐付いているメンバーは選べません', 'error');
            } else {
                change_master_begin($pdo, 'account', "{$target['name']} さんを「{$memberName}」と紐付け", [$userId]);
                $pdo->prepare('UPDATE user_account SET member_id = ? WHERE user_id = ?')->execute([$memberId, $userId]);
                sync_account_names($pdo, $memberId); // アカウント名をメンバー名にそろえる
                $auto ? autosave_done() : flash("{$target['name']} さんを「{$memberName}」と紐付けました");
            }
        }
    } elseif ($action === 'deactivate') {
        if ($userId === $me['user_id']) {
            flash('自分自身は退会処理できません', 'error');
        } elseif ($target['deactivated_at'] !== null) {
            flash('このアカウントは退会済みです', 'error');
        } else {
            $pdo->beginTransaction();
            try {
                if (!empty($target['is_admin']) && $lockedAdminCount() <= 1) {
                    $pdo->rollBack();
                    flash('最後の管理者は退会処理できません', 'error');
                    redirect(users_url($_GET));
                }
                change_master_begin($pdo, 'account', "{$target['name']} さんを退会処理", [$userId]); // 退会は戻せない（認証情報を消すため）。記録だけ
                // 投稿・出演履歴の user_id と name は維持し、認証情報と連携情報だけを無効化する。
                $pdo->prepare('UPDATE user_account
                    SET login_id = ?, password_hash = ?, password_changed_at = NOW(),
                        email = NULL, is_admin = 0, is_executive = 0,
                        push_board = 0, push_important = 0, push_notice = 0,
                        deactivated_at = NOW()
                    WHERE user_id = ?')
                    ->execute([
                        '~withdrawn-' . (int)$userId,
                        password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT),
                        $userId,
                    ]);
                $pdo->prepare('DELETE FROM push_subscription WHERE user_id = ?')->execute([$userId]);
                $pdo->commit();
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
            // Google連携は部員単位で保存されるため、無効化するアカウントの member_id に紐づく連携を解除する。
            if ($target['member_id'] !== null) {
                require_once __DIR__ . '/lib/sched_google.php';
                sched_google_disconnect($pdo, (int)$target['member_id']);
                // iCal URL も連携用の秘密情報なので消し、取り込んだ予定枠を削除する。
                $pdo->prepare('UPDATE sched_profile SET ical_url = NULL, ical_fetched_at = NULL, ical_error = NULL WHERE member_id = ?')
                    ->execute([(int)$target['member_id']]);
                $pdo->prepare('DELETE FROM sched_busy WHERE member_id = ? AND source = 1')
                    ->execute([(int)$target['member_id']]);
            }
            flash("{$target['name']} さんを退会処理しました");
        }
    }
    redirect(users_url($_GET)); // フォームは今の URL（並び順付き）に送られる
}

// 並び順: ?sort=entry|name&dir=asc|desc（決まった値だけ受け付ける）。並べ替えは PHP でやる（sort_positions と同じ比べ方にするため）
const USER_SORTS = ['entry' => 'asc', 'name' => 'asc']; // 列 => 最初に押したときの向き
$sort = is_string($_GET['sort'] ?? null) && isset(USER_SORTS[$_GET['sort']]) ? $_GET['sort'] : '';
$dir = $sort === '' ? '' : (($_GET['dir'] ?? '') === 'desc' ? 'desc' : 'asc');

// no_band: 紐付け先のメンバーが1バンドにも出ていない（紐付け間違いの疑い → ⚠ を出す）
// 名前の順は DB の並び（ORDER BY u.name）をそのまま使う（_i）
$users = $pdo->query('SELECT u.user_id, u.login_id, u.name, u.is_admin, u.is_executive, u.member_id, u.deactivated_at, m.name AS member_name, m.entry_year,
        (u.member_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM band_member bm WHERE bm.member_id = u.member_id)) AS no_band
    FROM user_account u LEFT JOIN member m ON m.member_id = u.member_id ORDER BY u.name, u.user_id')->fetchAll();
foreach ($users as $i => &$u) {
    $u['_i'] = $i;
}
unset($u);
// いつもの並び（''）: 管理者が上 → 登録順。入学年: 不明な人は向きに関係なく一番下
$userCmp = static function (array $a, array $b, string $sort, string $dir): int {
    if ($sort === '') { // 退会済みは一番下
        return (($a['deactivated_at'] !== null) <=> ($b['deactivated_at'] !== null))
            ?: ((int)$b['is_admin'] <=> (int)$a['is_admin']) ?: ((int)$a['user_id'] <=> (int)$b['user_id']);
    }
    if ($sort === 'entry' && ($a['entry_year'] === null) !== ($b['entry_year'] === null)) {
        return ($a['entry_year'] === null) <=> ($b['entry_year'] === null);
    }
    $cmp = $sort === 'entry' ? (int)$a['entry_year'] <=> (int)$b['entry_year'] : $a['_i'] <=> $b['_i'];
    return ($dir === 'desc' ? -$cmp : $cmp) ?: ((int)$a['user_id'] <=> (int)$b['user_id']);
};
usort($users, static fn($a, $b) => $userCmp($a, $b, $sort, $dir));
$positions = sort_positions($users, sort_keys(USER_SORTS, true), $userCmp);

// プルダウンの選択肢: まだ誰とも紐付いていないメンバー（各シートでは、その人の今のメンバーも足して出す）
//   no_band はシートで選び直したとき、一覧の ⚠ を付け外しするのに使う
$freeMembers = $pdo->query('SELECT m.member_id, m.name,
        NOT EXISTS (SELECT 1 FROM band_member bm WHERE bm.member_id = m.member_id) AS no_band
    FROM member m
    WHERE NOT EXISTS (SELECT 1 FROM user_account u WHERE u.member_id = m.member_id)
    ORDER BY m.name')->fetchAll();

$invite = invite_code();
$activeCount = count(array_filter($users, static fn($u) => $u['deactivated_at'] === null));
const USER_ROLES = ['member' => '一般', 'executive' => '幹部', 'admin' => '管理者'];
$roleOf = static fn(array $u): string => $u['is_admin'] ? 'admin' : ($u['is_executive'] ? 'executive' : 'member');
// 一覧の権限: 一般は空（ほとんどの人が一般なので、幹部・管理者だけ目立たせる）
$roleTag = static fn(string $role): string => $role === 'member' ? '' : USER_ROLES[$role];
$noBandTip = '1バンドにも出ていません。紐付け先を確認してください';

render_header('アカウント管理');
?>
<section class="hero">
    <div>
        <?= admin_crumbs() ?>
        <h1 class="display display--sm">アカウント管理</h1>
        <?php if ($invite === ''): ?>
            <p class="muted"><?= icon('warning') ?> 招待コードが未設定のため、誰でも新規登録できます。</p>
        <?php endif; ?>
    </div>
    <dl class="stats"><div><dt>有効</dt><dd><?= $activeCount ?></dd></div><div><dt>退会済み</dt><dd><?= count($users) - $activeCount ?></dd></div></dl>
</section>

<!-- 招待コード: 管理者はサークルの LINE などで共有するので、そのまま見えてよい（ログインのパスワードとは別物） -->
<form method="post" class="card form-card invite-form" data-autoform>
    <?= csrf_field() ?><input type="hidden" name="action" value="invite_code">
    <div class="field">
        <span><label for="invite-code">招待コード</label><button type="button" class="info-tip" data-tip="新規登録とパスワード再設定に使う合言葉です" aria-label="補足を表示"><?= icon('info') ?></button></span>
        <input id="invite-code" name="invite_code" value="<?= h($invite) ?>" maxlength="50" required autocomplete="off">
    </div>
    <div class="form-actions"><button class="btn btn--primary btn--sm" type="submit">保存</button></div>
</form>

<!-- 一覧は見るだけ。メンバー・権限・退会処理は ✎ で開くシート（PC・スマホ共通。setupSheets）。スマホはログインID・メンバーの列を隠す -->
<div class="card table-card">
    <div class="table-scroll table-scroll--flush">
    <table class="table table--users table--rowedit" data-client-sort data-sort-current="<?= h($sort) ?>" data-dir-current="<?= h($dir) ?>">
        <thead><tr><?= sort_button_th('entry', '入学年', $sort, $dir, 'asc') ?><?= sort_button_th('name', '名前', $sort, $dir, 'asc') ?><th class="only-wide">ログインID</th><th class="only-wide">メンバー</th><th>権限</th><th></th></tr></thead>
        <tbody>
        <?php foreach ($users as $i => $u): ?>
            <?php $uid = (int)$u['user_id']; $active = $u['deactivated_at'] === null; $key = 'user-' . $uid; ?>
            <tr<?= $uid === $me['user_id'] ? ' class="is-me"' : '' ?> data-pos="<?= h(json_encode($positions[$i])) ?>">
                <td class="muted"><?= $u['entry_year'] !== null ? (int)$u['entry_year'] : '—' ?></td>
                <td>
                    <span class="users__name">
                        <?php if ($u['member_id'] && $active): ?>
                            <a class="strong" href="member?id=<?= (int)$u['member_id'] ?>" data-sheet-href="<?= h($key) ?>-member"><?= h($u['name']) ?></a>
                        <?php else: ?>
                            <span class="strong"><?= h($u['name']) ?></span>
                        <?php endif; ?>
                        <?php if ($active): ?>
                            <span class="users__warn" <?= tip_attr($noBandTip) ?> data-sheet-warn="<?= h($key) ?>-member"<?= $u['no_band'] ? '' : ' hidden' ?>><?= icon('warning') ?></span>
                        <?php else: ?>
                            <span class="tag">退会済み</span>
                        <?php endif; ?>
                    </span>
                </td>
                <td class="muted only-wide"><?= $active ? h($u['login_id']) : '—' ?></td>
                <td class="only-wide" data-sheet-shown="<?= h($key) ?>-member"><?= h($u['member_name'] ?? '—') ?></td>
                <td><?php if ($active): ?><span class="tag users__role" data-sheet-shown="<?= h($key) ?>-role"><?= h($roleTag($roleOf($u))) ?></span><?php endif; ?></td>
                <td class="num"><?= $active ? row_edit_button($key, $u['name']) : '' ?></td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table>
    </div>
</div>

<?php foreach ($users as $u): ?>
    <?php if ($u['deactivated_at'] !== null) continue; ?>
    <?php $uid = (int)$u['user_id']; $key = 'user-' . $uid; $role = $roleOf($u); ?>
    <?= sheet_open($key, $u['name']) ?>
        <p class="muted small"><?= h($u['login_id']) ?></p>
        <!-- 選ぶとすぐ保存（data-autoform）。「紐付けない」を選ぶと解除。一覧の表示は setupSheets が data-sheet-show でそろえる -->
        <form method="post" data-autoform><?= csrf_field() ?><input type="hidden" name="user_id" value="<?= $uid ?>"><input type="hidden" name="action" value="link">
            <label class="sheet__group"><span class="sheet__label">メンバー</span>
                <select name="member_id" data-sheet-show="<?= h($key) ?>-member">
                    <option value="0" data-label="—" data-href="">紐付けない</option>
                    <?php if ($u['member_id']): ?>
                        <option value="<?= (int)$u['member_id'] ?>" data-href="member?id=<?= (int)$u['member_id'] ?>"<?= $u['no_band'] ? ' data-warn' : '' ?> selected><?= h($u['member_name']) ?></option>
                    <?php endif; ?>
                    <?php foreach ($freeMembers as $m): ?>
                        <option value="<?= (int)$m['member_id'] ?>" data-href="member?id=<?= (int)$m['member_id'] ?>"<?= $m['no_band'] ? ' data-warn' : '' ?>><?= h($m['name']) ?></option>
                    <?php endforeach; ?>
                </select>
            </label>
            <button class="btn btn--ghost btn--sm" type="submit" data-autoform-hide>保存</button>
        </form>
        <form method="post" data-autoform><?= csrf_field() ?><input type="hidden" name="user_id" value="<?= $uid ?>"><input type="hidden" name="action" value="set_role">
            <label class="sheet__group"><span class="sheet__label">権限</span>
                <select name="role" data-sheet-show="<?= h($key) ?>-role">
                    <?php foreach (USER_ROLES as $v => $label): ?>
                        <option value="<?= $v ?>" data-label="<?= h($roleTag($v)) ?>"<?= $role === $v ? ' selected' : '' ?>><?= h($label) ?></option>
                    <?php endforeach; ?>
                </select>
            </label>
            <button class="btn btn--ghost btn--sm" type="submit" data-autoform-hide>保存</button>
        </form>
        <?php if ($uid !== $me['user_id']): ?>
            <div class="sheet__foot">
                <form method="post" data-confirm="<?= h($u['name']) ?> さんを退会処理しますか？ログイン・通知・Google連携ができなくなり、元に戻せません。"><?= csrf_field() ?><input type="hidden" name="user_id" value="<?= $uid ?>"><input type="hidden" name="action" value="deactivate">
                    <button class="btn btn--ghost btn--danger btn--sm" type="submit">退会処理</button>
                </form>
            </div>
        <?php endif; ?>
    <?= sheet_close() ?>
<?php endforeach; ?>
<?php render_footer();
