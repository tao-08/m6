<?php
/**
 * =====================================================================
 *  lib/board.php — 掲示板の共通処理（board.php・board_thread.php・partials/header.php）
 * =====================================================================
 *  スレの種類（board_thread.kind）
 *    free   … 誰でも立てられる。ログインしていれば全員が読み書きできる
 *    active … 現役用。1〜4年で退会していないメンバーだけ
 *    cohort … 同期用。入部年度（member.entry_year）が同じメンバーだけ。学年が上がっても同じスレ
 *  管理者はすべて見られる（削除されたスレ・書き込みも）。
 *  メンバーに紐付いていないアカウントは free だけ。
 * =====================================================================
 */
declare(strict_types=1);

/** ログイン中のユーザーが読み書きできる範囲。['entry_year' => 2025 か null, 'active' => bool] */
function board_scope(array $user): array
{
    static $cache = [];
    $uid = (int)$user['user_id'];
    if (isset($cache[$uid])) {
        return $cache[$uid];
    }
    $entryYear = null;
    $active = false;
    if (!empty($user['member_id'])) {
        $me = request_member_info(); // ログイン中の本人なら require_login() が読み済み（毎ページの問い合わせを1回減らす）
        if ($me !== null && $me['user_id'] === $uid && $me['member_id'] === (int)$user['member_id']) {
            $m = ['entry_year' => $me['entry_year'], 'retired' => $me['retired']];
        } else {
            // 他の人（lib/push.php が通知先ごとに呼ぶ）や require_login を通っていない場合は、今までどおり DB から引く
            $st = db()->prepare('SELECT entry_year, retired FROM member WHERE member_id = ?');
            $st->execute([(int)$user['member_id']]);
            $m = $st->fetch();
        }
        if ($m) {
            $entryYear = $m['entry_year'] === null ? null : (int)$m['entry_year'];
            $grade = grade_of($entryYear);
            $active = !$m['retired'] && $grade !== null && $grade <= 4;
        }
    }
    return $cache[$uid] = ['entry_year' => $entryYear, 'active' => $active];
}

/**
 * 見られるスレだけに絞る WHERE 句（テーブルの別名は t）と、その ? に入れる値。
 * 管理者は削除されたスレも含めてすべて。
 */
function board_visible_sql(array $user): array
{
    if (!empty($user['admin'])) {
        return ['1 = 1', []];
    }
    $s = board_scope($user);
    $a = $s['active'] ? 1 : 0;
    $y = $s['entry_year'] ?? 0;
    // 自由スレは、立てた人本人か、現役のみ・同期のみ・入部年度の指定（board_thread_year。行なし = 制限なし）をすべて満たす人
    return [
        "t.deleted_at IS NULL AND ((t.kind = 'free' AND (t.user_id = ? OR ((t.only_active = 0 OR ? = 1) AND (t.cohort_year IS NULL OR t.cohort_year = ?)
            AND (NOT EXISTS (SELECT 1 FROM board_thread_year y WHERE y.thread_id = t.thread_id)
                OR EXISTS (SELECT 1 FROM board_thread_year y WHERE y.thread_id = t.thread_id AND y.entry_year = ?)))))
            OR (t.kind = 'active' AND ? = 1) OR (t.kind = 'cohort' AND t.entry_year = ?))",
        [(int)$user['user_id'], $a, $y, $y, $a, $y],
    ];
}

/** そのスレを読み書きできるか */
function board_can_view(array $user, array $thread): bool
{
    if (!empty($user['admin'])) {
        return true;
    }
    if ($thread['deleted_at'] !== null) {
        return false;
    }
    $s = board_scope($user);
    return match ($thread['kind']) {
        'free'   => board_can_view_free($user, $thread, $s),
        'active' => $s['active'],
        'cohort' => $s['entry_year'] !== null && (int)$thread['entry_year'] === $s['entry_year'],
        default  => false,
    };
}

/** 自由スレの参加制限（board_visible_sql と同じ決まり。制限は $thread ではなく DB から読む） */
function board_can_view_free(array $user, array $thread, array $scope): bool
{
    static $cache = [];
    $id = (int)$thread['thread_id'];
    if (!isset($cache[$id])) {
        $st = db()->prepare('SELECT user_id, only_active, cohort_year FROM board_thread WHERE thread_id = ?');
        $st->execute([$id]);
        $t = $st->fetch() ?: ['user_id' => null, 'only_active' => 0, 'cohort_year' => null];
        $st = db()->prepare('SELECT entry_year FROM board_thread_year WHERE thread_id = ?');
        $st->execute([$id]);
        $cache[$id] = $t + ['years' => array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN))];
    }
    $t = $cache[$id];
    if ($t['user_id'] !== null && (int)$t['user_id'] === (int)$user['user_id']) {
        return true;
    }
    $y = $scope['entry_year'];
    return (!$t['only_active'] || $scope['active'])
        && ($t['cohort_year'] === null || $y === (int)$t['cohort_year'])
        && (!$t['years'] || ($y !== null && in_array($y, $t['years'], true)));
}

/**
 * 現役用スレと、メンバーにいる入部年度ぶんの同期スレを用意する（無ければ作る）。
 * fixed_key が UNIQUE なので、何回呼んでも1本ずつにしかならない。
 */
function board_ensure_fixed(): void
{
    $pdo = db();
    $pdo->exec("INSERT IGNORE INTO board_thread (kind, fixed_key, title) VALUES ('active', 'active', '現役')");
    $pdo->exec("INSERT IGNORE INTO board_thread (kind, entry_year, fixed_key, title)
        SELECT DISTINCT 'cohort', entry_year, CONCAT('cohort:', entry_year), CONCAT(entry_year, '年度入部')
          FROM member WHERE entry_year IS NOT NULL");
}

/**
 * 通知設定。['cohort_active' => bool, 'categories' => int[] | null]
 * categories が null = 設定を保存していない人（すべてのカテゴリを通知）
 */
function board_notify_pref(int $userId): array
{
    $st = db()->prepare('SELECT cohort_active, participating FROM board_notify WHERE user_id = ?');
    $st->execute([$userId]);
    $row = $st->fetch();
    if (!$row) {
        return ['cohort_active' => true, 'participating' => true, 'categories' => null];
    }
    $st = db()->prepare('SELECT category_id FROM board_notify_category WHERE user_id = ?');
    $st->execute([$userId]);
    return ['cohort_active' => (bool)$row['cohort_active'], 'participating' => (bool)$row['participating'], 'categories' => array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN))];
}

/**
 * 通知する（ヘッダーのバッジに数える）スレの数。通知設定で決まる:
 *   ・現役 / 自分の同期スレ … 未読の書き込みがあるとき（cohort_active が ON のとき）
 *   ・自由スレ             … 選んだカテゴリの「まだ開いていない新しいスレ」だけ（書き込みが増えても数えない）
 * 一覧の NEW タグは通知設定に関係なく、これまで通り全スレの未読に付く。
 * 管理者も数えるのは自分の現役 / 同期スレだけ（他の年度のスレは数えない）。
 */
function board_unread_count(array $user): int
{
    [$where, $params] = board_visible_sql($user);
    $uid = (int)$user['user_id'];
    $s = board_scope($user);
    $pref = board_notify_pref($uid);

    $catSql = '1 = 1';
    $catParams = [];
    if ($pref['categories'] !== null) {
        if (!$pref['categories']) {
            $catSql = '1 = 0';
        } else {
            $catSql = 't.category_id IN (' . implode(',', array_fill(0, count($pref['categories']), '?')) . ')';
            $catParams = $pref['categories'];
        }
    }
    // ミュートしたスレは、下のどの条件でも数えない。次の2つは通知設定に関係なく数える:
    //   ・自分の書き込みへの返信（>>N）の、未読のもの（常に）
    //   ・48時間以内に自分が書き込んだスレの、未読の書き込み（participating が ON のとき。通知設定で変えられる）
    $st = db()->prepare("SELECT COUNT(*) FROM board_thread t
        LEFT JOIN board_read r ON r.thread_id = t.thread_id AND r.user_id = ?
        LEFT JOIN board_thread_mute m ON m.thread_id = t.thread_id AND m.user_id = ?
        WHERE t.deleted_at IS NULL AND m.thread_id IS NULL AND $where AND (
            (t.kind = 'active' AND ? = 1 AND t.last_post_id > COALESCE(r.last_post_id, 0))
            OR (t.kind = 'cohort' AND ? = 1 AND t.entry_year = ? AND t.last_post_id > COALESCE(r.last_post_id, 0))
            OR (t.kind = 'free' AND r.thread_id IS NULL AND t.last_post_id > 0 AND $catSql)
            OR (? = 1 AND t.last_post_id > COALESCE(r.last_post_id, 0) AND EXISTS (
                SELECT 1 FROM board_post mp WHERE mp.thread_id = t.thread_id AND mp.user_id = ?
                    AND mp.deleted_at IS NULL AND mp.created_at >= NOW() - INTERVAL 48 HOUR))
            OR EXISTS (
                SELECT 1 FROM board_post_reply rr
                JOIN board_post mp ON mp.post_id = rr.reply_to_post_id
                JOIN board_post np ON np.post_id = rr.post_id
                WHERE mp.thread_id = t.thread_id AND mp.user_id = ? AND np.deleted_at IS NULL
                    AND np.user_id <> ? AND np.post_id > COALESCE(r.last_post_id, 0))
        )");
    $on = $pref['cohort_active'];
    $st->execute([$uid, $uid, ...$params, ($on && $s['active']) ? 1 : 0, $on ? 1 : 0, $s['entry_year'] ?? 0, ...$catParams, $pref['participating'] ? 1 : 0, $uid, $uid, $uid]);
    return (int)$st->fetchColumn();
}

const BOARD_PER_PAGE = 100; // スレの中身は、書き込み100件ごとにページを分ける

/** その書き込みが、スレの何ページ目にあるか（削除された書き込みも番号に数える） */
function board_post_page(int $threadId, int $postId): int
{
    $st = db()->prepare('SELECT COUNT(*) FROM board_post WHERE thread_id = ? AND post_id <= ?');
    $st->execute([$threadId, $postId]);
    return max(1, (int)ceil((int)$st->fetchColumn() / BOARD_PER_PAGE));
}

/**
 * 掲示板の書き込みを、個人宛てのお知らせ（カテゴリ「掲示板」）にする。呼ぶのは lib/push.php の board_push_send()。
 *   $to … お知らせを出す user_id の一覧（誰に出すかは呼ぶ側で決める）/ $replied … そのうち、書き込みへ返信された人
 *   ・自分への返信は毎回出す。それ以外は、同じスレの未読のお知らせが残っている人には足さない（現役・同期スレで山にならないように）
 *   ・アプリ通知は board_push_send() が別に送るので、ここでは pushed_at を入れて、お知らせ側の通知（push_dispatch_due）で二重に飛ばない
 *   ・スレ名・本文は通知のときの文字を保存する（あとで消しても残る。表示側で h() する）
 */
function board_notice_add(array $thread, int $postId, int $authorId, ?int $authorMemberId, string $authorName, string $body, array $to, array $replied, ?string $alias = null): void
{
    if (!$to) {
        return;
    }
    if ($alias !== null) { // 匿名・名義あり: 本名もリンクも送り主も通知に残さない
        $authorId = 0;
        $authorMemberId = null;
        $authorName = $alias;
    }
    $pdo = db();
    $threadId = (int)$thread['thread_id'];
    $cat = board_notice_category();

    $in = implode(',', array_fill(0, count($to), '?'));
    $st = $pdo->prepare("SELECT DISTINCT n.target_user_id FROM notice n
        LEFT JOIN notice_read r ON r.notice_id = n.notice_id AND r.user_id = n.target_user_id
        WHERE n.category_id = ? AND r.user_id IS NULL AND n.link_url LIKE ? AND n.target_user_id IN ($in)");
    $st->execute([$cat, 'board_thread?id=' . $threadId . '&%', ...$to]);
    $pending = array_flip(array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN)));

    $link = 'board_thread?id=' . $threadId . '&page=' . board_post_page($threadId, $postId) . '#p' . $postId;
    $who = $authorMemberId !== null ? '[[member?id=' . $authorMemberId . '|' . $authorName . ']]' : ($authorName !== '' ? $authorName : '退会ユーザー');
    $excerpt = $body === '' ? '' : "\n\n" . mb_substr($body, 0, 200) . (mb_strlen($body) > 200 ? '…' : '');
    $threadName = mb_substr((string)$thread['title'], 0, 70);
    $head = '[[board_thread?id=' . $threadId . '|' . $thread['title'] . ']] に' . $who;
    $ins = $pdo->prepare('INSERT INTO notice (user_id, target_user_id, category_id, is_important, title, body, link_url, pushed_at)
        VALUES (?, ?, ?, 0, ?, ?, ?, NOW())');
    foreach ($to as $uid) {
        $isReply = in_array($uid, $replied, true);
        if (!$isReply && isset($pending[$uid])) {
            continue;
        }
        $ins->execute([
            $authorId > 0 ? $authorId : null, $uid, $cat,
            $threadName . ($isReply ? ' に返信がありました' : ' に書き込みがありました'),
            $head . ($isReply ? 'が返信しました' : 'が書き込みました') . $excerpt,
            $link,
        ]);
    }
}

/** お知らせのカテゴリ「掲示板」の ID（名前で探す。無ければ作る。NOTICE_SYSTEM_CATEGORIES なので画面からは変えられない） */
function board_notice_category(): int
{
    $pdo = db();
    $pdo->exec("INSERT IGNORE INTO notice_category (name, color) VALUES ('掲示板', 'purple')");
    return (int)$pdo->query("SELECT category_id FROM notice_category WHERE name = '掲示板'")->fetchColumn();
}

/** ここまで読んだ、を記録する（戻ることはしない） */
function board_mark_read(int $userId, int $threadId, int $postId): void
{
    db()->prepare('INSERT INTO board_read (user_id, thread_id, last_post_id) VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE last_post_id = GREATEST(last_post_id, VALUES(last_post_id))')
        ->execute([$userId, $threadId, $postId]);
}

/** 書き込む。スレの最終書き込みを更新し、自分の書き込みは既読にする。新しい post_id を返す */
function board_add_post(int $threadId, int $userId, string $body, bool $anonymous = false, ?string $displayName = null): int
{
    $pdo = db();
    $pdo->prepare('INSERT INTO board_post (thread_id, user_id, body, anonymous, display_name) VALUES (?, ?, ?, ?, ?)')->execute([$threadId, $userId, $body, (int)$anonymous, $displayName]);
    $postId = (int)$pdo->lastInsertId();
    $pdo->prepare('UPDATE board_thread SET last_post_id = ?, last_posted_at = NOW() WHERE thread_id = ?')->execute([$postId, $threadId]);
    board_mark_read($userId, $threadId, $postId);
    return $postId;
}

const POLL_MAX = 10;       // 選択肢の数（2〜10）
const POLL_LABEL_MAX = 25; // 選択肢の文字数

/** 送られた選択肢（poll[]）を整える。空欄は捨てる。2個未満なら投票なし（[]） */
function board_poll_labels(mixed $raw): array
{
    $labels = array_values(array_filter(array_map(static fn($v) => mb_substr(trim((string)$v), 0, POLL_LABEL_MAX), array_slice((array)$raw, 0, POLL_MAX)), static fn($v) => $v !== ''));
    return count($labels) >= 2 ? $labels : [];
}

/** 書き込みに選択肢を保存する（トランザクションの中で呼ぶ） */
function board_poll_add(PDO $pdo, int $postId, array $labels): void
{
    $ins = $pdo->prepare('INSERT INTO board_poll_option (post_id, sort, label) VALUES (?, ?, ?)');
    foreach ($labels as $i => $label) {
        $ins->execute([$postId, $i, $label]);
    }
}

/** 投票の選択肢の入力欄（返信欄・スレッド作成で使う）。閉じている間は disabled で送らない。開閉は board_poll_button_html（assets/app_board.js の setupBoardPoll） */
function board_poll_field_html(): string
{
    $html = '<fieldset class="board-poll-edit" data-board-poll hidden disabled><legend class="board-poll-edit__title">投票</legend>';
    for ($i = 1; $i <= POLL_MAX; $i++) {
        // 最初は2つ。3つ目からは + で1つずつ出す（隠れた空欄は board_poll_labels が捨てる）
        $html .= '<input type="text" name="poll[]" maxlength="' . POLL_LABEL_MAX . '" autocomplete="off" placeholder="選択肢' . $i . '" aria-label="選択肢' . $i . '"' . ($i > 2 ? ' hidden' : '') . '>';
    }
    return $html . '<button type="button" class="btn btn--ghost btn--sm board-poll-edit__add" data-board-poll-add aria-label="選択肢を追加" title="選択肢を追加">' . icon('add') . '</button></fieldset>';
}

/** 投票の入力欄を開閉するボタン（画像ボタンの左に置く） */
function board_poll_button_html(): string
{
    return '<button type="button" class="btn btn--ghost btn--sm board-poll-open" data-board-poll-open aria-expanded="false" aria-label="投票" title="投票">' . icon('how_to_vote') . '</button>';
}

/**
 * 書き込みごとの投票。post_id => ['options' => [[id, label, count], ...], 'total' => int, 'mine' => option_id か null]
 */
function board_polls(PDO $pdo, int $userId, array $postIds): array
{
    if (!$postIds) {
        return [];
    }
    $in = implode(',', array_fill(0, count($postIds), '?'));
    $st = $pdo->prepare("SELECT o.post_id, o.option_id, o.label, COUNT(v.user_id) AS cnt, MAX(v.user_id = ?) AS mine
        FROM board_poll_option o LEFT JOIN board_poll_vote v ON v.option_id = o.option_id
        WHERE o.post_id IN ($in) GROUP BY o.option_id ORDER BY o.post_id, o.sort");
    $st->execute([$userId, ...$postIds]);
    $polls = [];
    foreach ($st->fetchAll() as $r) {
        $p = &$polls[(int)$r['post_id']];
        $p['options'][] = ['id' => (int)$r['option_id'], 'label' => $r['label'], 'count' => (int)$r['cnt']];
        $p['total'] = ($p['total'] ?? 0) + (int)$r['cnt'];
        $p['mine'] ??= null;
        if ((int)$r['mine']) {
            $p['mine'] = (int)$r['option_id'];
        }
        unset($p);
    }
    return $polls;
}

/** 投票の表示。投票前は選択肢のボタン、投票後（と書いた本人）は割合のバー */
function board_poll_html(array $poll, int $postId, bool $showResult, string $hidden): string
{
    if (!$showResult) {
        $html = '<form method="post" class="board-poll">' . csrf_field() . $hidden
            . '<input type="hidden" name="action" value="vote"><input type="hidden" name="post_id" value="' . $postId . '">';
        foreach ($poll['options'] as $o) {
            $html .= '<button class="btn btn--sm board-poll__choice" type="submit" name="option_id" value="' . $o['id'] . '">' . h($o['label']) . '</button>';
        }
        return $html . '<p class="muted small board-poll__total">' . $poll['total'] . '票</p></form>';
    }
    $max = max(array_column($poll['options'], 'count'));
    $html = '<div class="board-poll">';
    foreach ($poll['options'] as $o) {
        $pct = $poll['total'] ? (int)round($o['count'] * 100 / $poll['total']) : 0;
        $cls = ($o['count'] === $max && $max > 0 ? ' is-top' : '') . ($o['id'] === $poll['mine'] ? ' is-mine' : '');
        $html .= '<div class="board-poll__row' . $cls . '" style="--pct: ' . $pct . '%"><span class="board-poll__label">' . h($o['label'])
            . ($o['id'] === $poll['mine'] ? ' ' . icon('check_circle') : '') . '</span><span class="board-poll__pct">' . $pct . '%</span></div>';
    }
    return $html . '<p class="muted small board-poll__total">' . $poll['total'] . '票</p></div>';
}

/** 通報の理由（board_report.reason）。並びは画面に出す順 */
const BOARD_REPORT_REASONS = [
    1 => '不適切な投稿',
    2 => '誹謗中傷',
    3 => '個人情報が含まれる',
    4 => 'スパム・宣伝',
    5 => 'なりすまし',
    6 => 'その他',
];
const BOARD_REPORT_DISCLOSE_AT = 2; // 通報がこの件数になった匿名・名義の書き込みは、本名の開示請求（board_post.disclosure = 1）になる

/** 書き込みごとの通報の数と、自分が通報しているか。post_id => ['count' => int, 'mine' => bool] */
function board_report_counts(PDO $pdo, int $userId, array $postIds): array
{
    if (!$postIds) {
        return [];
    }
    $in = implode(',', array_fill(0, count($postIds), '?'));
    $st = $pdo->prepare("SELECT post_id, COUNT(*) AS cnt, SUM(user_id = ?) AS mine FROM board_report WHERE post_id IN ($in) GROUP BY post_id");
    $st->execute([$userId, ...$postIds]);
    $out = [];
    foreach ($st->fetchAll() as $r) {
        $out[(int)$r['post_id']] = ['count' => (int)$r['cnt'], 'mine' => (int)$r['mine'] > 0];
    }
    return $out;
}

/**
 * 通報の信号。0件 = 旗、1件 = 黄、2件以上 = 黄と赤（見た目は assets/app.css の .signal）。
 * 自分の書き込みは押せない（件数があるときだけ出す）。通報済みなら .is-mine で、もう一度押すと取り消せる
 */
function board_signal_html(int $postId, array $report, bool $own): string
{
    $n = min(2, $report['count'] ?? 0);
    if ($own && $n === 0) {
        return '';
    }
    $mine = !empty($report['mine']);
    $inner = '<span class="signal__flag">' . icon('flag') . '</span><span class="signal__lamp signal__lamp--y"></span><span class="signal__lamp signal__lamp--r"></span>';
    if ($own) {
        return '<span class="signal signal--led" data-n="' . $n . '" role="img" aria-label="通報">' . $inner . '</span>';
    }
    $label = $mine ? '通報を取り消す' : '通報';
    return '<button type="button" class="signal signal--led' . ($mine ? ' is-mine' : '') . '" data-board-report="' . $postId . '" data-n="' . $n
        . '" aria-label="' . $label . '" title="' . $label . '">' . $inner . '</button>';
}

/** 通報のモーダル（理由のプルダウンと送信が同じ画面。開閉と送信は assets/app_board.js の setupBoardReport） */
function board_report_modal_html(string $api = ''): string
{
    $opts = '';
    foreach (BOARD_REPORT_REASONS as $k => $label) {
        $opts .= '<option value="' . $k . '">' . h($label) . '</option>';
    }
    return '<dialog class="modal" data-board-report-dialog' . ($api !== '' ? ' data-api="' . h($api) . '"' : '') . ' aria-labelledby="board-report-title"><form method="dialog" class="modal__body">'
        . '<h3 id="board-report-title" class="modal__title">' . icon('flag') . ' 通報</h3>'
        . '<label class="field"><span>理由</span><select data-board-report-reason>' . $opts . '</select></label>'
        . '<div class="form-actions"><button type="submit" class="btn btn--ghost">キャンセル</button>'
        . '<button type="button" class="btn btn--primary" data-board-report-send>通報する</button></div>'
        . '</form></dialog>';
}

/**
 * 通報する。書き込みの行（board_thread の列 + p.user_id / p.anonymous / p.display_name）を渡す。通報の数を返す。
 *   ・初めての通報だけ、書き込んだ人に重要のお知らせを出す（理由は伝える。通報した人は出さない）
 *   ・匿名・名義の書き込みが BOARD_REPORT_DISCLOSE_AT 件に達したら、開示請求にする（まだ何も決まっていないときだけ）
 */
function board_report_add(PDO $pdo, array $post, int $userId, int $reason): int
{
    $postId = (int)$post['post_id'];
    $st = $pdo->prepare('INSERT IGNORE INTO board_report (post_id, user_id, reason) VALUES (?, ?, ?)');
    $st->execute([$postId, $userId, $reason]);
    $isNew = $st->rowCount() > 0;
    $st = $pdo->prepare('SELECT COUNT(*) FROM board_report WHERE post_id = ?');
    $st->execute([$postId]);
    $count = (int)$st->fetchColumn();
    if ($isNew && $post['user_id'] !== null) {
        $pdo->prepare('INSERT INTO notice (target_user_id, category_id, is_important, title, body, link_url) VALUES (?, ?, 1, ?, ?, ?)')
            ->execute([(int)$post['user_id'], board_notice_category(), 'あなたの投稿が通報されました',
                '[[board_thread?id=' . (int)$post['thread_id'] . '|' . $post['title'] . ']] のあなたの書き込みが通報されました

理由: ' . (BOARD_REPORT_REASONS[$reason] ?? ''),
                'board_thread?id=' . (int)$post['thread_id'] . '&page=' . board_post_page((int)$post['thread_id'], $postId) . '#p' . $postId]);
    }
    if ($count >= BOARD_REPORT_DISCLOSE_AT && ((int)$post['anonymous'] === 1 || ($post['display_name'] ?? '') !== '')) {
        $pdo->prepare('UPDATE board_post SET disclosure = 1 WHERE post_id = ? AND disclosure = 0')->execute([$postId]);
    }
    return $count;
}

/** 自分の通報を取り消す。件数が開示請求の基準を割り、管理者がまだ決めていなければ請求も取り下げる。通報の数を返す */
function board_report_cancel(PDO $pdo, int $postId, int $userId): int
{
    $pdo->prepare('DELETE FROM board_report WHERE post_id = ? AND user_id = ?')->execute([$postId, $userId]);
    $st = $pdo->prepare('SELECT COUNT(*) FROM board_report WHERE post_id = ?');
    $st->execute([$postId]);
    $count = (int)$st->fetchColumn();
    if ($count < BOARD_REPORT_DISCLOSE_AT) {
        $pdo->prepare('UPDATE board_post SET disclosure = 0 WHERE post_id = ? AND disclosure = 1')->execute([$postId]);
    }
    return $count;
}
