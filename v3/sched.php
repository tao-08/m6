<?php
/**
 * =====================================================================
 *  sched.php — スタジオ練習の日程調整（一覧・作成・編集）
 * =====================================================================
 *  GET
 *    sched            … 自分が入っている（作った）調整の一覧
 *    sched?new        … 新しく作るフォーム
 *    sched?edit=12    … 編集フォーム（その調整を操作できる人だけ。POST と同じ sched_can_manage で確かめる）
 *  POST（CSRF チェック）
 *    save   … 作成 / 保存（sched_poll_id があれば編集）
 *    delete … 削除
 *
 *  ライブを選ぶと、期間を「ライブ初日の N週間前〜最終日」にする（JS。sched_poll.live_id に保存）
 *  作れるのはログインしている部員なら誰でも。編集・削除は「作った人・呼ばれた部員・幹部」（sched_can_manage）
 *  候補の計算・確定は sched_poll.php、自分の予定の入力は sched_me.php
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php'; // member_name_choices / render_suggest_datalist（名前の入力候補）
require_once __DIR__ . '/lib/sched.php';
require_once __DIR__ . '/lib/sched_google.php'; // 調整の削除・編集を Google カレンダーに反映する
require_once __DIR__ . '/lib/sched_fare.php';   // スタジオを選ぶ目安（交通費・所要時間。NAVITIME + Google。結果は DB に覚える）
$user = require_login(); // ログインしていれば誰でも
$pdo = db();

/* ==================== 保存・削除 ==================== */
if (is_post()) {
    verify_csrf();
    $action = (string)($_POST['action'] ?? '');
    $pollId = (int)($_POST['sched_poll_id'] ?? 0);
    $poll = $pollId > 0 ? sched_poll_load($pdo, $pollId) : null;
    if ($pollId > 0) {
        // 編集・削除は、その調整を操作できる人だけ（HTML を書き換えて他人の調整の id を送られても通さない）
        $mids = $poll ? array_column(sched_poll_members($pdo, $pollId), 'member_id') : [];
        if ($poll === null || !sched_can_manage($poll, $user, $mids)) {
            error_page(403, 'この日程調整は操作できません');
        }
    }

    if ($action === 'trip_stats') {
        // 作成フォームのスタジオの目安（自宅の最寄り駅 → スタジオ。往復の定期外の運賃の1人平均・片道の所要時間の最短〜最長）。JSON で返す
        //   fetch = 1 …「交通費・所要時間を調べる」ボタン。NAVITIME・Google の API を呼ぶ（結果は180日覚える）
        //   fetch = 0 … 覚えてある結果だけ（部員の名前を変えるたびに呼ぶ。API は呼ばない）
        header('Content-Type: application/json; charset=utf-8');
        $fetch = ($_POST['fetch'] ?? '') === '1';
        $names = array_slice(array_values(array_unique(array_filter(array_map(static fn($n) => trim((string)$n), (array)($_POST['m_name'] ?? [])), static fn($n) => $n !== ''))), 0, SCHED_MAX_MEMBERS);
        $profs = [];
        if ($names) {
            $ph = implode(',', array_fill(0, count($names), '?'));
            $st = $pdo->prepare("SELECT m.member_id, p.home_station, p.pass_to, p.pass_via, p.pass_on FROM member m LEFT JOIN sched_profile p ON p.member_id = m.member_id WHERE m.name IN ($ph)");
            $st->execute($names);
            foreach ($st as $r) {
                $profs[(int)$r['member_id']] = ['home_station' => (string)$r['home_station'], 'pass_to' => (string)$r['pass_to'], 'pass_via' => (string)$r['pass_via'], 'pass_on' => $r['pass_on'] === null ? 1 : (int)$r['pass_on']];
            }
        }
        $error = null;
        if ($fetch && sched_nav_key() === '') {
            $fetch = false;
            $error = error_detail('交通費の検索は現在使えません', 'config.php の navitime.api_key が未設定です');
        }
        $transferMin = (int)sched_settings($pdo)['transfer_min'];
        $accessOf = [];
        foreach ($pdo->query('SELECT studio_id, access FROM studio') as $r) {
            $accessOf[(int)$r['studio_id']] = (string)$r['access'];
        }
        $out = [];
        foreach (sched_place_coords($pdo) as $place => $coord) {
            if (!str_starts_with($place, 'studio:')) {
                continue;
            }
            // 行き先はスタジオの最寄り駅（複数あれば全部。同じ駅のスタジオは NAVITIME の結果を共有）+ 駅からの徒歩。メンバーの前に1回だけ決める
            $dest = null;
            $access = $accessOf[(int)substr($place, 7)] ?? '';
            try {
                $dest = sched_studio_dests($pdo, $coord, $access, $fetch);
            } catch (SchedNavMiss $e) {
                // 覚えた結果が無い → このスタジオは不明
            } catch (RuntimeException $e) {
                // 1回の上限・API キーの不備など。残りは覚えてある結果だけで出す
                $error = $e->getMessage();
                $fetch = false;
                try {
                    $dest = sched_studio_dests($pdo, $coord, $access, false);
                } catch (SchedNavMiss $e2) {
                    // 不明
                }
            }
            $trips = [];
            foreach ($profs as $prof) {
                if ($dest === null) {
                    $trips[] = null;
                    continue;
                }
                try {
                    $trips[] = sched_member_trip($pdo, $prof, $dest, $transferMin, $fetch);
                } catch (RuntimeException $e) {
                    // 1回の上限・API キーの不備など。残りは覚えてある結果だけで出す
                    $error = $e->getMessage();
                    $fetch = false;
                    $trips[] = sched_member_trip($pdo, $prof, $dest, $transferMin, false);
                }
            }
            $out[substr($place, 7)] = sched_studio_trip_stats($trips);
        }
        echo json_encode(['studios' => $out, 'members' => count($profs), 'error' => $error], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'delete' && $poll !== null) {
        // 先に Google カレンダーから予定を消す（DELETE すると sched_google_event の行も CASCADE で消えて、どの予定を消せばいいかわからなくなる）
        sched_google_remove_poll($pdo, $pollId);
        $pdo->prepare('DELETE FROM sched_poll WHERE sched_poll_id = ?')->execute([$pollId]); // 部員・スタジオの行は ON DELETE CASCADE で一緒に消える
        flash('日程調整を削除しました');
        redirect('sched');
    }

    if ($action === 'save') {
        // ---- 入力を読む（全部「信用しない」前提でチェックする）----
        $in = [
            'title'     => trim((string)($_POST['title'] ?? '')),
            'date_from' => (string)($_POST['date_from'] ?? ''),
            'date_to'   => (string)($_POST['date_to'] ?? ''),
            'day_start' => (int)($_POST['day_start'] ?? 0),
            'day_end'   => (int)($_POST['day_end'] ?? 0),
            'length'    => (int)($_POST['length'] ?? 0),
            'late_max'  => (int)($_POST['late_max'] ?? 0),
            'live'      => (int)($_POST['live'] ?? 0), // 0 = ライブなし
        ];
        $names = array_values(array_unique(array_filter(array_map(static fn($n) => trim((string)$n), (array)($_POST['m_name'] ?? [])), static fn($n) => $n !== '')));
        $studioOn = ($_POST['use_studio'] ?? '') === '1'; // オフ = スタジオを決めない調整（候補は日付と時間帯だけ。スタジオの行は作らない）
        $studioIds = $studioOn ? array_values(array_unique(array_filter(array_map('intval', (array)($_POST['studio'] ?? [])), static fn($v) => $v > 0))) : [];
        $errors = [];
        if ($in['title'] === '' || mb_strlen($in['title']) > 100) {
            $errors[] = 'タイトルを1〜100文字で入力してください';
        }
        // checkdate で「2026-02-30」のような無い日を弾く
        $validDate = static fn(string $d): bool => (bool)preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $d, $m) && checkdate((int)$m[2], (int)$m[3], (int)$m[1]);
        if (!$validDate($in['date_from']) || !$validDate($in['date_to']) || $in['date_to'] < $in['date_from']) {
            $errors[] = '期間を正しく入力してください';
        } elseif (count(sched_dates($in['date_from'], $in['date_to'])) > SCHED_MAX_DAYS) {
            $errors[] = '期間は' . SCHED_MAX_DAYS . '日以内にしてください';
        }
        if ($in['day_start'] < 0 || $in['day_end'] > 1440 || $in['day_start'] % SCHED_STEP || $in['day_end'] % SCHED_STEP || $in['day_end'] - $in['day_start'] < $in['length']) {
            $errors[] = '開始時間帯から終了時間帯までが練習時間より短くなっています';
        }
        if (!in_array($in['length'], SCHED_LENGTHS, true)) {
            $errors[] = '練習時間を選んでください';
        }
        if (!in_array($in['late_max'], SCHED_LATE_OPTIONS, true)) {
            $errors[] = '遅刻の上限を選んでください';
        }
        if ($in['live'] > 0) {
            // 送られてきた id のライブが本当にあるか（無い id を入れると外部キーで INSERT が落ちる）
            $st = $pdo->prepare('SELECT 1 FROM live WHERE live_id = ?');
            $st->execute([$in['live']]);
            if (!$st->fetchColumn()) {
                $errors[] = 'ライブが見つかりません';
            }
        }
        // 名前 → member_id。名前は member.name と完全一致で探す（同姓同名は考えない方針）
        $memberIds = [];
        if ($names) {
            $ph = implode(',', array_fill(0, count($names), '?'));
            $st = $pdo->prepare("SELECT name, member_id FROM member WHERE name IN ($ph)");
            $st->execute($names);
            $found = $st->fetchAll(PDO::FETCH_KEY_PAIR); // [名前 => member_id]
            foreach ($names as $n) {
                if (isset($found[$n])) {
                    $memberIds[] = (int)$found[$n];
                } else {
                    $errors[] = '「' . $n . '」は部員に見つかりません';
                }
            }
        }
        if (!$memberIds || count($memberIds) > SCHED_MAX_MEMBERS) {
            $errors[] = '部員を1〜' . SCHED_MAX_MEMBERS . '人選んでください';
        }
        if ($studioOn && $studioIds) {
            $ph = implode(',', array_fill(0, count($studioIds), '?'));
            $st = $pdo->prepare("SELECT studio_id FROM studio WHERE studio_id IN ($ph)");
            $st->execute($studioIds);
            $studioIds = array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN)); // 実在するスタジオだけ残す
        }
        if ($studioOn && !$studioIds) {
            $errors[] = 'スタジオを1つ以上選んでください';
        }

        if ($errors) {
            // エラーのときは入力をセッションに預けて、フォームに戻す（PRG パターン。再読み込みで二重送信しない）
            $_SESSION['sched_form'] = ['in' => $in, 'names' => $names, 'studios' => $studioIds, 'studio_on' => $studioOn, 'errors' => $errors];
            redirect($pollId > 0 ? 'sched?edit=' . $pollId : 'sched?new');
        }

        $pdo->beginTransaction();
        try {
            $vals = [$in['title'], $in['date_from'], $in['date_to'], $in['day_start'], $in['day_end'], $in['length'], $in['late_max'], $in['live'] > 0 ? $in['live'] : null];
            if ($poll === null) {
                $pdo->prepare('INSERT INTO sched_poll (title, date_from, date_to, day_start, day_end, length_min, late_max, live_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
                    ->execute([...$vals, (int)$user['user_id']]);
                $pollId = (int)$pdo->lastInsertId();
                $before = [];
            } else {
                $pdo->prepare('UPDATE sched_poll SET title = ?, date_from = ?, date_to = ?, day_start = ?, day_end = ?, length_min = ?, late_max = ?, live_id = ?, version = version + 1 WHERE sched_poll_id = ?')
                    ->execute([...$vals, $pollId]);
                $before = array_map('intval', array_column(sched_poll_members($pdo, $pollId), 'member_id'));
            }
            // 部員: 外れた人だけ消し、新しい人だけ足す（残った人の「回答済み」を消さないため。全部消して入れ直すと消えてしまう）
            $removed = array_diff($before, $memberIds);
            if ($removed) {
                $ph = implode(',', array_fill(0, count($removed), '?'));
                $pdo->prepare("DELETE FROM sched_poll_member WHERE sched_poll_id = ? AND member_id IN ($ph)")->execute([$pollId, ...array_values($removed)]);
            }
            $ins = $pdo->prepare('INSERT IGNORE INTO sched_poll_member (sched_poll_id, member_id) VALUES (?, ?)');
            foreach ($memberIds as $mid) {
                $ins->execute([$pollId, $mid]);
            }
            // スタジオは「回答」のような付随データが無いので、全部消して入れ直してよい
            $pdo->prepare('DELETE FROM sched_poll_studio WHERE sched_poll_id = ?')->execute([$pollId]);
            $ins = $pdo->prepare('INSERT INTO sched_poll_studio (sched_poll_id, studio_id) VALUES (?, ?)');
            foreach ($studioIds as $sid) {
                $ins->execute([$pollId, $sid]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        // 決定済みの練習なら、タイトル・メンバーの変更を Google カレンダーに反映する（外れた人の予定は消え、新しく呼ばれた人には入る）
        sched_google_sync_poll($pdo, $pollId);
        // 新しく呼ばれた人にだけお知らせ（編集のたびに全員に飛ばさない）
        $added = array_diff($memberIds, $before);
        if ($added) {
            $ph = implode(',', array_fill(0, count($added), '?'));
            $st = $pdo->prepare("SELECT DISTINCT u.user_id FROM user_account u WHERE u.member_id IN ($ph)");
            $st->execute(array_values($added));
            $targets = array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
            if ($targets) {
                sched_notify_users($pdo, $targets, $pollId, $in['title'] . ' の日程調整に追加されました',
                    sched_md($in['date_from']) . '〜' . sched_md($in['date_to']) . "\n[[sched_me?poll={$pollId}|空き予定]]を確認して、回答してください", (int)$user['user_id']);
            }
        }
        flash($poll === null ? '日程調整を作成しました' : '保存しました');
        redirect('sched_poll?id=' . $pollId);
    }
    redirect('sched');
}

/* ==================== フォーム（新規・編集） ==================== */
if (isset($_GET['new']) || isset($_GET['edit'])) {
    $pollId = (int)($_GET['edit'] ?? 0);
    $poll = $pollId > 0 ? sched_poll_load($pdo, $pollId) : null;
    if ($pollId > 0 && $poll === null) {
        not_found_page('日程調整が見つかりません', 'sched');
    }
    // 編集フォームも、操作できる人だけに見せる（POST だけ守っていても、URL に ?edit=他人の id と打てば GET で中身が見えてしまう）
    if ($poll !== null && !sched_can_manage($poll, $user, array_column(sched_poll_members($pdo, $pollId), 'member_id'))) {
        error_page(403, 'この日程調整は操作できません');
    }
    // 初期値: 明日から2週間・10:00〜23:00・2時間・遅刻30分まで・ライブなし・自分＋初期候補のスタジオ
    // （ライブを選ぶと、JS が期間を「開催日の2週間前〜当日」に書き換える）
    $me = null;
    if ($user['member_id'] !== null) {
        $st = $pdo->prepare('SELECT name FROM member WHERE member_id = ?');
        $st->execute([(int)$user['member_id']]);
        $me = $st->fetchColumn() ?: null;
    }
    $in = $poll !== null ? [
        'title' => $poll['title'], 'date_from' => $poll['date_from'], 'date_to' => $poll['date_to'], 'day_start' => (int)$poll['day_start'],
        'day_end' => (int)$poll['day_end'], 'length' => (int)$poll['length_min'], 'late_max' => (int)$poll['late_max'],
        'live' => (int)($poll['live_id'] ?? 0),
    ] : ['title' => '', 'date_from' => date('Y-m-d', strtotime('+1 day')), 'date_to' => date('Y-m-d', strtotime('+14 day')), 'day_start' => 600, 'day_end' => 1380, 'length' => 120, 'late_max' => 30, 'live' => 0];
    $names = $poll !== null ? array_column(sched_poll_members($pdo, $pollId), 'name') : ($me !== null ? [$me] : []);
    $chosen = $poll !== null ? array_map('intval', array_column(sched_poll_studios($pdo, $pollId), 'studio_id')) : null;
    $studioOn = $poll === null || (bool)$chosen; // スタジオの行が1つも無い調整 = スタジオを決めない調整
    $errors = [];
    // エラーで戻ってきたときは、さっきの入力で埋める（?? [] … 無ければ空の配列）
    if (isset($_SESSION['sched_form'])) {
        ['in' => $in, 'names' => $names, 'studios' => $chosen, 'studio_on' => $studioOn, 'errors' => $errors] = $_SESSION['sched_form'];
        unset($_SESSION['sched_form']);
    }
    $studios = $pdo->query("SELECT studio_id, name, area, sched_default FROM studio ORDER BY sort_order, studio_id")->fetchAll();
    // オフの調整を編集するときも、オンに戻したときの初期候補は出す
    if (!$chosen) {
        $chosen = array_map('intval', array_column(array_filter($studios, static fn($s) => (int)$s['sched_default'] === 1), 'studio_id'));
    }
    // エリアごとにまとめる（エリアの並び順はスタジオ情報と同じ。エリア未入力は「その他」）
    $byArea = [];
    foreach (studio_areas($pdo) as $a) {
        $byArea[$a] = [];
    }
    foreach ($studios as $s) {
        $byArea[$s['area'] !== null && $s['area'] !== '' ? $s['area'] : 'その他'][] = $s;
    }
    $byArea = array_filter($byArea); // スタジオの無いエリアは出さない
    $times = static function (int $from, int $to, int $selected): string {
        $html = '';
        for ($m = $from; $m <= $to; $m += SCHED_STEP) {
            $html .= '<option value="' . $m . '"' . ($m === $selected ? ' selected' : '') . '>' . h(sched_hm($m)) . '</option>';
        }
        return $html;
    };
    $allNames = member_name_choices($pdo);
    // ライブの選択肢: 最終日が今日以降のライブ（初日の順）。初日・最終日は日程（live_day）の最小・最大
    // 何日目に出るかは練習を決める時点でわからないことが多いので、日程ではなくライブで選ぶ
    // 編集中の調整に保存済みのライブは、終わっていても残す（選び直さないと消えてしまうため）
    // LEFT JOIN + HAVING … 日程の無いライブも行を残し、集計（MAX）したあとで絞る（WHERE では集計前に絞ってしまう）
    $today = date('Y-m-d');
    $st = $pdo->prepare('SELECT l.live_id, l.name, MIN(d.held_on) AS first_on, MAX(d.held_on) AS last_on
        FROM live l LEFT JOIN live_day d ON d.live_id = l.live_id
        GROUP BY l.live_id, l.name
        HAVING last_on >= ? OR l.live_id = ?
        ORDER BY first_on, l.live_id');
    $st->execute([$today, $in['live']]);
    $lives = $st->fetchAll();
    // 期間のタブ（何週間前から）の初期状態: 保存済みの期間が「初日の N週間前〜最終日」と一致すれば N、しなければカスタム（0）
    // 開始日は今日より前にしない（過ぎた日を候補にしても意味がないため）。JS の計算と同じ
    $leadFrom = static function (string $first, string $last, int $weeks) use ($today): string {
        $from = date('Y-m-d', strtotime($first . ' -' . (7 * $weeks) . ' day'));
        return $from < $today && $today <= $last ? $today : $from; // Y-m-d の文字列は、大小の比較がそのまま日付の前後になる
    };
    $span = null; // 選んでいるライブの [初日, 最終日]
    foreach ($lives as $l) {
        if ((int)$l['live_id'] === $in['live'] && $l['first_on'] !== null) {
            $span = [(string)$l['first_on'], (string)$l['last_on']];
        }
    }
    $lead = 2;
    if ($span !== null) {
        $lead = 0;
        foreach ([1, 2, 3] as $w) { // タブにある週だけ（4週前は無い）
            if ($in['date_to'] === $span[1] && $in['date_from'] === $leadFrom($span[0], $span[1], $w)) {
                $lead = $w;
                break;
            }
        }
    }
    $dateLocked = $span !== null && $lead > 0; // 週を選んでいる間は、日付を手で変えられないようにする
    // 「バンドから入力」用: 自分がメンバーで、開催日が今日以降のバンドと、そのメンバーの名前（新規作成のときだけ）
    $bands = [];
    if ($poll === null && $user['member_id'] !== null) {
        // 同じバンドに複数の楽器で入っている人もいるので DISTINCT で重複を消す（DISTINCT + ORDER BY は、並べる列も SELECT に入れる必要がある）
        $st = $pdo->prepare('SELECT DISTINCT b.band_id, b.name AS band_name, l.name AS live_name, l.live_id, d.held_on, b.play_order
            FROM band_member bm
            JOIN band b ON b.band_id = bm.band_id
            JOIN live_day d ON d.live_day_id = b.live_day_id
            JOIN live l ON l.live_id = d.live_id
            WHERE bm.member_id = ? AND d.held_on >= ?
            ORDER BY d.held_on, b.play_order, b.band_id');
        $st->execute([(int)$user['member_id'], date('Y-m-d')]);
        foreach ($st->fetchAll() as $r) {
            $bands[(int)$r['band_id']] = ['id' => (int)$r['band_id'], 'title' => (string)$r['band_name'], 'live' => (string)$r['live_name'], 'liveId' => (int)$r['live_id'], 'names' => []];
        }
        if ($bands) {
            $ph = implode(',', array_fill(0, count($bands), '?'));
            $st = $pdo->prepare("SELECT DISTINCT bm.band_id, m.name, m.name_kana FROM band_member bm JOIN member m ON m.member_id = bm.member_id WHERE bm.band_id IN ($ph) ORDER BY m.name_kana, m.name");
            $st->execute(array_keys($bands));
            foreach ($st as $r) {
                $bands[(int)$r['band_id']]['names'][] = (string)$r['name'];
            }
        }
    }
    render_header($poll === null ? '日程調整を作成' : '日程調整を編集', 'tools');
    ?>
    <link rel="stylesheet" href="<?= asset_url('assets/sched.css') ?>">
    <nav class="crumbs"><a href="tools">ツール</a><span>/</span><a href="sched">スタジオ練習の日程調整</a></nav>
    <h1 class="display display--sm"><?= $poll === null ? '日程調整を作成' : '日程調整を編集' ?></h1>
    <?php foreach ($errors as $e): ?><div class="flash flash--error"><?= h($e) ?></div><?php endforeach; ?>
    <form method="post" class="card form-card sch-form" data-sched-form<?= unsaved_attr() ?>>
        <?= csrf_field() ?>
        <input type="hidden" name="action" value="save">
        <input type="hidden" name="sched_poll_id" value="<?= $pollId ?>">
        <?php if ($bands): ?>
            <label class="field"><span>バンドから入力</span>
                <select data-band-pick>
                    <option value="">選択</option>
                    <?php foreach ($bands as $b): ?><option value="<?= $b['id'] ?>"><?= h($b['title'] . '（' . $b['live'] . '）') ?></option><?php endforeach; ?>
                </select>
            </label>
            <?php // JS に渡すデータ。<script> の中なので JSON_HEX_TAG / JSON_HEX_AMP で < > & をエスケープする（名前に </script> が入っていても壊れない）
            $bandJson = array_map(static fn($b) => ['id' => $b['id'], 'title' => $b['title'], 'liveId' => $b['liveId'], 'names' => $b['names']], array_values($bands)); ?>
            <script type="application/json" id="sched-bands"><?= json_encode($bandJson, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
        <?php endif; ?>
        <label class="field"><span>タイトル</span><input name="title" value="<?= h($in['title']) ?>" maxlength="100" required placeholder="例: バンド名" autocomplete="off"></label>

        <div class="field">
            <span>部員 <small class="muted" data-member-count></small></span>
            <div class="sch-members" data-member-rows>
                <?php foreach ([...$names, ''] as $n): ?>
                    <div class="sch-member-row">
                        <input name="m_name[]" value="<?= h($n) ?>" data-suggest-list="member-names" autocomplete="off" placeholder="名前" aria-label="名前" class="name-input">
                        <button type="button" class="icon-btn icon-btn--sm icon-btn--plain" data-remove-member aria-label="削除" title="削除"><?= icon('close') ?></button>
                    </div>
                <?php endforeach; ?>
            </div>
        </div>
        <?= render_suggest_datalist('member-names', array_keys($allNames), $allNames) ?>

        <label class="field"><span>ライブ</span>
            <?php // data-first / data-last … ライブの初日・最終日。JS がこれと data-today から期間を計算する ?>
            <select name="live" data-live-pick data-today="<?= h($today) ?>">
                <option value="">なし</option>
                <?php foreach ($lives as $l):
                    $first = (string)($l['first_on'] ?? '');
                    $last = (string)($l['last_on'] ?? '');
                    $when = $first === '' ? '' : ' ' . sched_md($first) . ($last !== $first ? '〜' . sched_md($last) : ''); ?>
                    <option value="<?= (int)$l['live_id'] ?>" data-first="<?= h($first) ?>" data-last="<?= h($last) ?>"<?= (int)$l['live_id'] === $in['live'] ? ' selected' : '' ?>><?= h($l['name'] . $when) ?></option>
                <?php endforeach; ?>
            </select>
        </label>
        <?php // 期間のタブ。name="lead_ui" はサーバーでは読まない（送るのは日付だけ。期間の正は日付の欄） ?>
        <div class="field sch-lead" data-lead<?= $span === null ? ' hidden' : '' ?>>
            <span>日程調整期間</span>
            <div class="tabs tabs--filter" role="radiogroup" aria-label="日程調整期間">
                <?php foreach ([1 => '1週前', 2 => '2週前', 3 => '3週前', 0 => 'カスタム'] as $w => $label): ?>
                    <label class="tab"><input type="radio" name="lead_ui" value="<?= $w ?>"<?= $w === $lead ? ' checked' : '' ?>><?= $label ?></label>
                <?php endforeach; ?>
            </div>
        </div>

        <div class="sch-grid2">
            <label class="field"><span>開始日</span><input type="date" name="date_from" value="<?= h($in['date_from']) ?>" required<?= $dateLocked ? ' readonly' : '' ?>></label>
            <label class="field"><span>終了日</span><input type="date" name="date_to" value="<?= h($in['date_to']) ?>" required<?= $dateLocked ? ' readonly' : '' ?>></label>
            <label class="field"><span>開始時間帯</span><select name="day_start"><?= $times(360, 1380, $in['day_start']) ?></select></label>
            <label class="field"><span>終了時間帯</span><select name="day_end"><?= $times(420, 1440, $in['day_end']) ?></select></label>
            <label class="field"><span>練習時間</span><select name="length">
                <?php foreach (SCHED_LENGTHS as $l): ?><option value="<?= $l ?>"<?= $l === $in['length'] ? ' selected' : '' ?>><?= h(studio_fmt_hours($l)) ?></option><?php endforeach; ?>
            </select></label>
            <label class="field"><span>遅刻の上限</span><select name="late_max">
                <?php foreach (SCHED_LATE_OPTIONS as $l): ?><option value="<?= $l ?>"<?= $l === $in['late_max'] ? ' selected' : '' ?>><?= $l === 0 ? '遅刻なし' : $l . '分まで' ?></option><?php endforeach; ?>
            </select></label>
        </div>

        <fieldset class="field sch-studios" data-tip-lazy>
            <legend><label class="check"><input type="checkbox" name="use_studio" value="1" data-studio-toggle<?= $studioOn ? ' checked' : '' ?>> スタジオを決める</label></legend>
            <div data-studio-body<?= $studioOn ? '' : ' hidden' ?>>
            <?php // 交通費・所要時間の目安（中身は assets/sched.js の setupTrip が入れる）。NAVITIME のキーがあるときだけ調べられる ?>
            <?php if ($byArea && sched_nav_key() !== ''): ?>
                <div class="sch-row sch-trip-head" data-trip-head>
                    <button type="button" class="btn btn--sm" data-trip-fetch><?= icon('train') ?> 交通費・所要時間を調べる</button>
                    <span class="info-tip" <?= tip_attr('自宅の最寄り駅から各スタジオまで。往復の定期外の交通費（1人平均）と、片道の所要時間（最短〜最長）。駅はマイスケジュールで登録') ?>><?= icon('info', 'icon--sm') ?></span>
                    <span class="muted small" data-trip-status role="status" aria-live="polite"></span>
                </div>
            <?php endif; ?>
            <?php foreach ($byArea as $area => $list): ?>
                <div class="sch-area" data-area>
                    <label class="check sch-area__head"><input type="checkbox" data-area-all> <strong><?= h($area) ?></strong></label>
                    <div class="sch-area__list">
                        <?php foreach ($list as $s): ?>
                            <label class="check"><input type="checkbox" name="studio[]" value="<?= (int)$s['studio_id'] ?>"<?= in_array((int)$s['studio_id'], $chosen, true) ? ' checked' : '' ?>> <span class="sch-studio-name"><?= h($s['name']) ?><span class="sch-trip muted small" data-trip="<?= (int)$s['studio_id'] ?>" hidden></span></span></label>
                        <?php endforeach; ?>
                    </div>
                </div>
            <?php endforeach; ?>
            <?php if (!$byArea): ?><p class="muted small">スタジオ情報が未登録です。<a class="text-link" href="studio_list">スタジオ情報</a>から追加してください</p><?php endif; ?>
            </div>
        </fieldset>

        <div class="form-actions">
            <a class="btn btn--ghost" href="<?= $poll === null ? 'sched' : 'sched_poll?id=' . $pollId ?>">キャンセル</a>
            <button class="btn btn--primary" type="submit"><?= $poll === null ? '作成' : '保存' ?></button>
        </div>
    </form>
    <?php if ($poll !== null): ?>
        <form method="post" class="danger-zone" data-confirm="「<?= h($poll['title']) ?>」の日程調整を削除します。元に戻せません。よろしいですか？">
            <?= csrf_field() ?>
            <input type="hidden" name="action" value="delete"><input type="hidden" name="sched_poll_id" value="<?= $pollId ?>">
            <button class="btn btn--danger" type="submit"><?= icon('delete') ?> 削除</button>
        </form>
    <?php endif; ?>
    <script src="<?= asset_url('assets/sched.js') ?>" defer></script>
    <?php render_footer();
    exit;
}

/* ==================== 一覧 ==================== */
// 自分が呼ばれている調整・自分が作った調整。終わったもの（最後の決定の日・決定が無ければ期間の最終日が1週間より前）は出さない
//   1つの調整で何回も決められるので、決定（sched_fix）は調整ごとに SELECT せず、下でまとめて1回で読む
$myMember = $user['member_id'] === null ? 0 : (int)$user['member_id'];
// 集計は相関サブクエリ（外側の行ごとに数える）で書く。GROUP BY と p.* を混ぜると、MySQL の設定（ONLY_FULL_GROUP_BY）によっては通らないため
$st = $pdo->prepare('SELECT p.*,
        (SELECT COUNT(*) FROM sched_poll_member x WHERE x.sched_poll_id = p.sched_poll_id) AS n_members,
        (SELECT COUNT(x.answered_at) FROM sched_poll_member x WHERE x.sched_poll_id = p.sched_poll_id) AS n_answered,
        (SELECT l.name FROM live l WHERE l.live_id = p.live_id) AS live_name
    FROM sched_poll p
    WHERE p.created_by = ? OR EXISTS (SELECT 1 FROM sched_poll_member y WHERE y.sched_poll_id = p.sched_poll_id AND y.member_id = ?)');
$st->execute([(int)$user['user_id'], $myMember]);
$polls = $st->fetchAll();
$fixesByPoll = sched_fixes_load($pdo, array_map('intval', array_column($polls, 'sched_poll_id'))); // [調整の id => [決定…]]（日付順）
// 並び順と「終わったか」は、決定の日から決める: 先頭 = 最も早い決定の日（無ければ期間の最初）/ 末尾 = 最も遅い決定の日（無ければ期間の最後）
$cutoff = date('Y-m-d', strtotime('-7 day'));
foreach ($polls as $i => $p) {
    $fx = $fixesByPoll[(int)$p['sched_poll_id']] ?? [];
    $polls[$i]['fixes'] = $fx;
    $polls[$i]['first_day'] = $fx ? (string)$fx[0]['fix_date'] : (string)$p['date_from'];
    $polls[$i]['last_day'] = $fx ? (string)$fx[count($fx) - 1]['fix_date'] : (string)$p['date_to'];
    $polls[$i]['done'] = sched_poll_state($fx) === 3 ? 1 : 0; // 決定済みは後ろ
}
$polls = array_values(array_filter($polls, static fn($p) => $p['last_day'] >= $cutoff));
usort($polls, static fn($a, $b) => [$a['done'], $a['first_day'], (int)$a['sched_poll_id']] <=> [$b['done'], $b['first_day'], (int)$b['sched_poll_id']]);
// マイスケジュールの入力状況（時間割もカレンダーも無ければ、入力を促す）
$hasClass = $hasIcal = false;
if ($myMember > 0) {
    $st = $pdo->prepare('SELECT (SELECT COUNT(*) FROM sched_class WHERE member_id = ?) AS c, (SELECT ical_url IS NOT NULL FROM sched_profile WHERE member_id = ?) AS i');
    $st->execute([$myMember, $myMember]);
    $r = $st->fetch();
    $hasClass = (int)$r['c'] > 0;
    $hasIcal = (bool)$r['i'];
}
render_header('スタジオ練習の日程調整', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/sched.css') ?>">
<nav class="crumbs"><a href="tools">ツール</a></nav>
<div class="sch-head">
    <h1 class="display display--sm">スタジオ練習の日程調整</h1>
    <a class="btn btn--primary" href="sched?new"><?= icon('add') ?> 作成</a>
</div>
<div class="tool-list">
    <a class="card tool-card" href="sched_me">
        <span class="tool-card__icon"><?= icon('event') ?></span>
        <span class="tool-card__body">
            <span class="tool-card__name">マイスケジュール<?= (!$hasClass && !$hasIcal) ? ' <span class="pill pill--warn">未入力</span>' : '' ?></span>
            <span class="muted small">時間割・カレンダー連携・スケジュール編集</span>
        </span>
    </a>
    <?php if (is_executive()): ?>
        <a class="card tool-card" href="sched_settings">
            <span class="tool-card__icon"><?= icon('settings') ?></span>
            <span class="tool-card__body">
                <span class="tool-card__name">設定 <span class="tag">幹部</span></span>
                <span class="muted small">時限・学期・移動時間・初期候補のスタジオ</span>
            </span>
        </a>
    <?php endif; ?>
</div>

<h2 class="section-title">日程調整</h2>
<?php if (!$polls): ?>
    <div class="empty card"><p class="empty__title">日程調整はありません</p></div>
<?php else: ?>
    <div class="tool-list">
        <?php foreach ($polls as $p): $status = sched_poll_state($p['fixes']); ?>
            <a class="card tool-card" href="sched_poll?id=<?= (int)$p['sched_poll_id'] ?>">
                <span class="tool-card__icon"><?= icon($status === 3 ? 'event_available' : 'schedule') ?></span>
                <span class="tool-card__body">
                    <span class="tool-card__name"><?= h($p['title']) ?> <?= sched_status_pill($p['fixes']) ?></span>
                    <span class="muted small">
                        <?= $p['live_name'] !== null ? h($p['live_name']) . ' ・ ' : '' ?>
                        <?php if ($p['fixes']): // 決定・仮決定の日時を並べる（「11/20(金) 13:00〜15:00・11/27(金) 13:00〜16:00」。日だけの仮決定は日付だけ） ?>
                            <?= h(implode('・', array_map(static fn($f) => sched_md((string)$f['fix_date']) . ($f['fix_start'] !== null && $f['fix_end'] !== null ? ' ' . date('G:i', strtotime((string)$f['fix_start'])) . '〜' . date('G:i', strtotime((string)$f['fix_end'])) : ''), $p['fixes']))) ?>
                        <?php else: ?>
                            <?= h(sched_md($p['date_from']) . '〜' . sched_md($p['date_to'])) ?> ・ 回答 <?= (int)$p['n_answered'] ?>/<?= (int)$p['n_members'] ?>
                        <?php endif; ?>
                    </span>
                </span>
            </a>
        <?php endforeach; ?>
    </div>
<?php endif; ?>
<?php render_footer();
