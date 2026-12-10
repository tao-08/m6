<?php
/**
 * =====================================================================
 *  timetable_edit.php?id=ライブID — タイムテーブルをまとめて編集
 * =====================================================================
 *  ライブの全日程・全バンドの「時間・バンド名・出演順・休憩・出演者の名前」を1画面で直す。
 *  楽器はここでは触らない → バンドごとに band_edit.php（セトリがあれば songs_edit.php）で直す。
 *
 *  ・出演者は「1セル1人」で横に並べる（名前だけ。足りなければ「＋ 列を追加」）。
 *    名前を書き換えた人は、前の人の楽器をそのまま引き継ぐ（隠し項目 id = 元の member_id）。
 *    新しく足した人は楽器が分からないので「その他」で登録し、バンドに 🚩（楽器の確認待ち）を立てる。
 *    セトリに出ている人は、曲ごとの演奏記録とつながっているので名前を変えられない（readonly。sync_band_members も触らない）
 *  ・出演者の名前欄は取り込み画面と同じ色分け（緑 = DB に登録済み / 黄 = 似た人がいる / 赤 = 新しいメンバー）。
 *    色は JS が api_name_check.php に聞いて付ける（assets/app_form.js の setupNameCheck）
 *  ・メンバーは差分だけ更新する（sync_band_members）。曲ごとの演奏記録を消さないため
 *  ・入力欄が多い（20バンド × 5人 …）ので、取り込みと同じく JS が JSON 1個にまとめて送る（data-pack / read_form_input）
 *  ・左端の ≡ をドラッグで出演順を並び替える（assets/app_timetable.js の setupSlotSort。取り込み画面と同じ部品）。
 *    時間の欄は「何行目か」に固定 = 並び替えたバンドは、その位置の時間に出ることになる
 *  ・休憩・転換など（live_break）も同じ表に1行で出し、並び替え・名前の変更・追加・削除ができる。
 *    まだ1つも登録されていない日程は、バンドの間の空き時間を「休憩」として出す（保存すると登録される）。
 *    「＋ 休憩を追加」で足した行だけは、時間を行に付けたまま動かす（位置に固定すると、差し込んだ所から下の時間が全部ずれるので）
 *  ・「開始」の見出しの 🔗 が ON の間は「追随」: 時刻を変えると、それより下の行の時刻も同じ分だけ一緒にずれる
 *    （1行目の開始 = 集合時間のズレ。休憩の行を動かす・消すときも詰める）。サーバーは何もしない。ずれた結果を入力欄に入れるだけで、保存は今までどおり
 *    （assets/app_timetable.js の setupTimetableFollow。重なり・終了が開始以前の欄だけ is-error の色が付く）
 *  ・各日程の「取り込み」ボタン = 修正後のタイムテーブル（画像・CSV など）を import?day=日程ID のプレビューへ渡す（lib/import/attach.php）
 *  ・曲数・メモ・コピー元アーティストはここでは触らない（band_edit.php で直す）。
 *    ただしバンド名を変えたときは、コピー元アーティストも新しい名前から決め直す（オムニバスのバンドは無しのまま）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/autosave.php';
require_once __DIR__ . '/lib/history.php'; // 変更履歴（元に戻すための「変更前の状態」を残す）
require_login();

$pdo = db();
$liveId = (int)($_GET['id'] ?? 0);
$v2 = is_admin(); // 新しい見た目（スマホのカード・出演者のシート・楽器の編集・オムニバスのピル）は管理者だけ。ほかの人は今までの表
$live = live_or_404($pdo, $liveId);

// ---- 日程・バンド・メンバー（live.php と同じく SQL 3回でまとめて取る = N+1 にしない） ----
$st = $pdo->prepare('SELECT * FROM live_day WHERE live_id = ? ORDER BY held_on IS NULL, held_on, live_day_id');
$st->execute([$liveId]);
$days = $st->fetchAll();

$st = $pdo->prepare('SELECT b.band_id, b.live_day_id, b.artist_id, b.name, b.play_order, b.start_time, b.end_time, b.needs_check, b.is_omnibus FROM band b
    JOIN live_day d ON d.live_day_id = b.live_day_id
    WHERE d.live_id = ? ORDER BY b.play_order');
$st->execute([$liveId]);
$bands = []; // band_id => バンド（このライブのバンドだけ。POST で来た band_id はここに有るかで確かめる）
foreach ($st as $b) {
    $bands[(int)$b['band_id']] = $b + ['members' => []];
}

// メンバー: 1人1セル（Vo と Gt の2行を持つ人も1セル）。楽器はセルに出さず、名前を変えたときに引き継ぐために覚えておく
$st = $pdo->prepare('SELECT bm.band_id, bm.member_id, m.name, bm.instrument_id,
        EXISTS (SELECT 1 FROM song_performer sp WHERE sp.band_id = bm.band_id AND sp.member_id = bm.member_id) AS locked
    FROM band_member bm
    JOIN member m ON m.member_id = bm.member_id
    JOIN instrument i ON i.instrument_id = bm.instrument_id
    JOIN band b ON b.band_id = bm.band_id
    JOIN live_day d ON d.live_day_id = b.live_day_id
    WHERE d.live_id = ? ORDER BY i.sort_order, m.name');
$st->execute([$liveId]);
$instsOf = []; // [band_id][member_id] = [instrument_id, ...]（このライブのメンバーだけ。POST の id はここに有るかで確かめる）
$lockedOf = []; // [band_id][member_id] = 名前（セトリに出ている人）
foreach ($st as $r) {
    $bandId = (int)$r['band_id'];
    $memberId = (int)$r['member_id'];
    if (!isset($instsOf[$bandId][$memberId])) {
        $bands[$bandId]['members'][] = ['id' => $memberId, 'name' => $r['name'], 'locked' => (bool)$r['locked']];
    }
    $instsOf[$bandId][$memberId][] = (int)$r['instrument_id'];
    if ($r['locked']) {
        $lockedOf[$bandId][$memberId] = $r['name'];
    }
}

// 🚩「誰について」に選ばれている人: [band_id] => [member_id, ...]（このライブの分を1回で取る）
$st = $pdo->prepare('SELECT c.band_id, c.member_id FROM band_check_member c
    JOIN band b ON b.band_id = c.band_id
    JOIN live_day d ON d.live_day_id = b.live_day_id
    WHERE d.live_id = ?');
$st->execute([$liveId]);
foreach ($st as $r) {
    $bands[(int)$r['band_id']]['check_who'][] = (int)$r['member_id'];
}

$errors = [];
if (is_post()) {
    verify_csrf();
    $input = read_form_input();
    $in = is_array($input['b'] ?? null) ? $input['b'] : [];
    $breakIn = is_array($input['k'] ?? null) ? $input['k'] : [];
    $checkTimes = static function (string $label, string $start, string $end) use (&$errors): void {
        foreach ([$start, $end] as $t) {
            if ($t !== '' && !preg_match('/^\d{2}:\d{2}$/', $t)) {
                $errors[] = "{$label}: 時刻が正しくありません";
            }
        }
        if ($start !== '' && $end !== '' && $end <= $start) {
            $errors[] = "{$label}: 終了時刻は開始時刻より後にしてください"; // DB の CHECK 制約 ck_band_time / ck_break_time と同じルール
        }
    };
    $entries = []; // live_day_id => [[pos, 'band', band_id] | [pos, 'break', 休憩の行], ...]（表の上から何行目か）

    $edits = [];        // band_id => [name, start, end, order, flag, 登録する [名前, instrument_id] の配列（null = メンバーは触らない）]
    $ordersByDay = [];  // live_day_id => [出演順 => band_id]（同じ日に同じ番号が2つないか確かめる）
    $timedDays = [];    // live_day_id => true（今回、開始時刻を入力・変更した日程）。保存時に「トリなし」（order_unset）を外す
    foreach ($bands as $id => $b) {
        $row = $in[$id] ?? null;
        if (!is_array($row)) {
            continue; // フォームに無かったバンドは触らない
        }
        $name = trim((string)($row['name'] ?? ''));
        $start = (string)($row['start'] ?? '');
        $end = (string)($row['end'] ?? '');
        $order = filter_var($row['order'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 999]]);
        $flag = check_bits($row['flag'] ?? null, $row['reason'] ?? []); // 🚩 確認待ちの理由のビット（チェックが無ければ 0 = 外す）
        $who = array_map('intval', (array)($row['who'] ?? [])); // 誰について（保存するときに band_member にいる人だけ残る）
        $label = $b['play_order'] . '番目「' . ($name !== '' ? $name : $b['name']) . '」'; // エラー文でどのバンドか分かるように

        if ($name === '' || mb_strlen($name) > 100) {
            $errors[] = "{$label}: バンド名は1〜100文字で入力してください";
        }
        $checkTimes($label, $start, $end);
        if ($order === false) {
            $errors[] = "{$label}: 出演順が正しくありません";
            $order = (int)$b['play_order'];
        } elseif (isset($ordersByDay[(int)$b['live_day_id']][$order])) {
            $errors[] = "{$label}: 出演順 {$order} が重なっています"; // DB の UNIQUE (live_day_id, play_order) と同じルール
        }
        $ordersByDay[(int)$b['live_day_id']][$order] = $id;
        // 開始時刻が入った（空欄でない）うえで、保存前から変わっていたら「時刻を入力した」とみなす
        if ($start !== '' && $start !== substr((string)$b['start_time'], 0, 5)) {
            $timedDays[(int)$b['live_day_id']] = true;
        }
        $entries[(int)$b['live_day_id']][] = [(int)($row['pos'] ?? 9999), 'band', $id];

        // ---- 出演者（名前だけ） ----
        $assign = null; // 出演者の欄が送られてこなかったバンドはメンバーに触らない（消してしまわないように）
        $picked = [];   // エラーで画面に戻すとき用
        if (is_array($row['m'] ?? null)) {
            $assign = [];
            foreach ($row['m'] as $m) {
                if (!is_array($m)) {
                    continue;
                }
                $memberName = member_display((string)($m['name'] ?? ''));
                // 元の人（このバンドのメンバーの member_id だけ受け付ける。書き換えられた値は「新しく足した人」扱い）
                $origId = filter_var($m['id'] ?? null, FILTER_VALIDATE_INT);
                $origId = is_int($origId) && isset($instsOf[$id][$origId]) ? $origId : null;
                if ($origId !== null && isset($lockedOf[$id][$origId])) {
                    // セトリに出ている人は変えられない（sync_band_members も触らない）。画面にはそのまま出す
                    $picked[] = ['id' => $origId, 'name' => $lockedOf[$id][$origId], 'locked' => true];
                    continue;
                }
                if ($memberName === '') {
                    continue; // 名前を消した = バンドから外す
                }
                if (mb_strlen($memberName) > 50) {
                    $errors[] = "{$label}: 名前は50文字以内にしてください（{$memberName}）";
                }
                // 楽器: シートで選んだ値（inst / cho / inst2）があればそれ。無ければ（列を足しただけの欄など）前の人の楽器を引き継ぐ
                $insts = null;
                $chosen = [];
                if ($v2 && is_string($m['inst'] ?? null) && $m['inst'] !== '') {
                    $cho = ($m['cho'] ?? '') === '1';
                    $choice2 = is_string($m['inst2'] ?? null) ? $m['inst2'] : '';
                    $insts = [...instruments_for_choice($m['inst'], $cho), ...($choice2 !== '' ? instruments_for_choice($choice2) : [])];
                    $chosen = ['choice' => $m['inst'], 'cho' => $cho, 'choice2' => $choice2];
                }
                $picked[] = ['id' => $origId, 'name' => $memberName, 'locked' => false] + $chosen;
                if ($origId === null && ($insts === null || $insts === [OTHER_INSTRUMENT_ID])) {
                    $flag |= 1; // 新しく足した人で楽器を選んでいない → 🚩「担当楽器が合っているか不明」を足す
                }
                // 名前を書き換えた人は、楽器を選び直さなければ前の人の楽器を引き継ぐ。新しく足した人は選ばなければ「その他」
                foreach ($insts ?? ($origId !== null ? $instsOf[$id][$origId] : [OTHER_INSTRUMENT_ID]) as $inst) {
                    $assign[] = [$memberName, $inst];
                }
            }
        }
        $omnibus = !empty($row['omnibus']) || $b['is_omnibus']; // オムニバスの解除はここでは出来ない（曲の編集で外す）
        $edits[$id] = compact('name', 'start', 'end', 'order', 'flag', 'who', 'assign', 'omnibus');
        // エラーで戻ったときに入力した値で表示し直すため、先に上書きしておく
        $bands[$id] = array_merge($bands[$id], ['name' => $name, 'start_time' => $start, 'end_time' => $end, 'play_order' => $order, 'needs_check' => $flag, 'check_who' => $who, 'is_omnibus' => (int)$omnibus]
            + ($assign !== null ? ['members' => $picked] : []));
    }

    // ---- 休憩 ----
    // 書き換えられたリクエストで他のライブの日程に足されないよう、このライブの「バンドがいる日程」だけ受け付ける
    //（バンドがいない日程は表を出していないので、休憩もフォームに無い）
    $editDays = array_unique(array_map(static fn($b) => (int)$b['live_day_id'], $bands));
    foreach ($breakIn as $k) {
        if (!is_array($k)) {
            continue;
        }
        $dayId = (int)($k['day'] ?? 0);
        if (!in_array($dayId, $editDays, true)) {
            continue;
        }
        $name = trim((string)($k['name'] ?? ''));
        $start = (string)($k['start'] ?? '');
        $end = (string)($k['end'] ?? '');
        $label = '休憩「' . $name . '」';
        if ($name === '' || mb_strlen($name) > 50) {
            $errors[] = "{$label}: 名前は1〜50文字で入力してください";
        }
        $checkTimes($label, $start, $end);
        $entries[$dayId][] = [(int)($k['pos'] ?? 9999), 'break', ['name' => $name, 'start_time' => $start, 'end_time' => $end]];
    }

    // 表の上から順に見て、休憩に「どのバンドの後か」（after_order）と、同じ場所での並び（seq）を付ける
    $breaksByDay = array_fill_keys($editDays, []);
    foreach ($entries as $dayId => $list) {
        usort($list, static fn($x, $y) => $x[0] <=> $y[0]);
        $after = 0;
        $seq = 0;
        foreach ($list as [, $type, $v]) {
            if ($type === 'band') {
                $after = (int)$bands[$v]['play_order'];
                $seq = 0;
            } else {
                $breaksByDay[$dayId][] = $v + ['after_order' => $after, 'seq' => $seq++];
            }
        }
    }

    if ($errors && $v2 && autosave_requested($_SERVER)) {
        autosave_fail($errors[0]); // 自動保存: 直るまで保存しない（最初の1件をトーストで知らせる）
    }
    if (!$errors) {
        $index = load_member_index($pdo);
        $old = $pdo->prepare('SELECT name, artist_id, is_omnibus FROM band WHERE band_id = ?');
        $update = $pdo->prepare('UPDATE band SET name = ?, artist_id = ?, start_time = ?, end_time = ?, play_order = ?, needs_check = ? WHERE band_id = ?');
        // 出演順は UNIQUE (live_day_id, play_order)。1組ずつ書き換えると途中で「3番目が2組」になって弾かれるので、
        // 先に全部を使っていない大きい番号（1000 + 新しい番号）へ逃がしてから、本当の番号を入れる
        $park = $pdo->prepare('UPDATE band SET play_order = ? WHERE band_id = ?');
        $pdo->beginTransaction();
        try {
            // 変更前のライブ全体（日程・休憩・全バンド）を履歴に残す
            // 自動保存は変えるたびに保存されるので、直前の自分の保存（10分以内・その後に別の操作なし）の履歴に足していく
            //   同じ操作の中では最初の状態が残る（change_capture）ので、1回の編集作業が履歴1件にまとまる
            $op = 0;
            if ($v2 && autosave_requested($_SERVER)) {
                $last = $pdo->prepare('SELECT op_id, user_id, action, restored_at, created_at > NOW() - INTERVAL 10 MINUTE AS fresh FROM change_op WHERE live_id = ? ORDER BY op_id DESC LIMIT 1');
                $last->execute([$liveId]);
                $prev = $last->fetch();
                if ($prev && $prev['action'] === 'timetable' && $prev['restored_at'] === null && (int)$prev['fresh'] === 1
                    && (int)$prev['user_id'] === (int)(current_user()['user_id'] ?? 0)) {
                    $op = (int)$prev['op_id'];
                }
            }
            $op = $op ?: change_begin($pdo, 'timetable', 'タイムテーブル（' . count($edits) . 'バンド）', $liveId);
            change_capture_live($pdo, $op, $liveId);
            foreach ($edits as $id => $e) {
                $park->execute([1000 + $e['order'], $id]);
            }
            // 休憩は行ごとの履歴を持たないので、日程ごとに全部消して入れ直す
            $delBreaks = $pdo->prepare('DELETE FROM live_break WHERE live_day_id = ?');
            $insBreak = $pdo->prepare('INSERT INTO live_break (live_day_id, after_order, seq, name, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)');
            foreach ($breaksByDay as $dayId => $list) {
                $delBreaks->execute([$dayId]);
                foreach ($list as $k) {
                    $insBreak->execute([$dayId, $k['after_order'], $k['seq'], $k['name'], $k['start_time'] ?: null, $k['end_time'] ?: null]);
                }
            }
            foreach ($edits as $id => $e) {
                $old->execute([$id]);
                $before = $old->fetch();
                // バンド名を変えたときだけ、コピー元アーティストを新しい名前から決め直す（「ヨルシカ（安田）」→ ヨルシカ）
                // オムニバスのバンドはコピー元アーティストを持たないので、名前を変えても NULL のまま
                $artistId = $before['is_omnibus'] || $before['name'] === $e['name'] ? $before['artist_id'] : find_or_create_artist($pdo, $e['name']);
                $update->execute([$e['name'], $artistId, $e['start'] ?: null, $e['end'] ?: null, $e['order'], $e['flag'], $id]);
                if ($e['omnibus'] && !$before['is_omnibus']) {
                    make_band_omnibus($pdo, $id); // 名前を変えた直後でも、今の artist_id から外す
                }
                if ($e['assign'] !== null) {
                    sync_band_members($pdo, $index, $id, $e['assign']);
                }
                save_check_members($pdo, $id, $e['flag'], $e['who']); // メンバーを入れ替えた後に（外した人は入らない）
            }
            $settle = $pdo->prepare('UPDATE live_day SET order_unset = 0 WHERE live_day_id = ?');
            // 時刻を入力・変更した日程は出演順が確定したので、トリなしを外す（時刻を触らない保存では外れない）
            foreach (array_keys($timedDays) as $dayId) {
                $settle->execute([$dayId]);
            }
            $pdo->commit();
        } catch (Throwable $ex) {
            $pdo->rollBack();
            throw $ex;
        }
        if ($v2 && autosave_requested($_SERVER)) {
            autosave_done();
        }
        flash('タイムテーブルを更新しました');
        redirect('live?id=' . $liveId);
    }
}

$bandsByDay = [];
foreach ($bands as $id => $b) {
    $bandsByDay[(int)$b['live_day_id']][$id] = $b;
}
// エラーで戻ってきたときは、並び替えた後の順番で出す（キーの band_id は保ったまま）
foreach ($bandsByDay as &$dayBands) {
    uasort($dayBands, static fn($x, $y) => (int)$x['play_order'] <=> (int)$y['play_order']);
}
unset($dayBands); // 参照のまま残すと、下の foreach ($dayBands) で最後の日が書き換わる
if (!isset($breaksByDay)) { // 初めて開いたとき（エラーで戻ってきたときは、上で入力から作ったもの）
    $breaksByDay = load_breaks_by_day($pdo, $liveId);
    foreach ($bandsByDay as $dayId => $dayBands) {
        // まだ休憩を1つも登録していない日程は、バンドの間の空き時間を休憩として出す
        $breaksByDay[$dayId] ??= gap_breaks($dayBands, '休憩');
    }
}
$instShortOf = array_column(instruments(), 'short_name', 'instrument_id'); // 楽器ID => 略称（出演者のラベル用）
$allNames = member_name_choices($pdo); // 名前の入力候補 [名前 => ふりがな]（lib/repository.php）

// 出演者欄の色分け + 「もしかして」の候補を最初から出す（取り込み画面と同じ。入力後は JS の setupNameCheck が付け替える）
require_once __DIR__ . '/lib/import/planner.php';
$nameCells = [];
foreach ($bandsByDay as $dayBands) {
    foreach ($dayBands as $id => $b) {
        foreach (array_values($b['members']) as $n => $m) {
            $nameCells["$id-$n"] = (string)$m['name'];
        }
    }
}
$nameStatus = array_combine(array_keys($nameCells), classify_cells($pdo, array_values($nameCells)) ?: []) ?: [];

/**
 * 休憩の1行（ページの表と、JS が複製する <template> の両方で使う）
 * @param bool $free true = 「＋ 休憩を追加」で足す行。時間を位置に固定せず、行と一緒に動かす
 */
function render_break_row(string $n, string $dayId, array $k, int $cols, bool $free, int $pos = 0): void
{
    $p = "k[$n]"; ?>
    <tr class="tt-break" data-name-prefix="<?= h($p) ?>"<?= $free ? ' data-free-time' : '' ?>>
        <td><button type="button" class="drag-handle" data-drag-handle aria-label="ドラッグで並び替え（↑↓キーでも動く）" title="ドラッグで並び替え"><?= icon('drag_indicator') ?></button>
            <input type="hidden" name="<?= h($p) ?>[pos]" value="<?= $pos ?>" data-pos>
            <input type="hidden" name="<?= h($p) ?>[day]" value="<?= h($dayId) ?>"></td>
        <td class="muted" title="休憩など（出演順には数えない）"><?= icon('coffee') ?></td>
        <td data-time><input type="time" step="300" name="<?= h($p) ?>[start]" value="<?= h(fmt_time($k['start_time'])) ?>" aria-label="開始" data-time-field="start"></td>
        <td data-time><input type="time" step="300" name="<?= h($p) ?>[end]" value="<?= h(fmt_time($k['end_time'])) ?>" aria-label="終了" data-time-field="end"></td>
        <td><input autocomplete="off" name="<?= h($p) ?>[name]" value="<?= h($k['name']) ?>" maxlength="50" required aria-label="休憩の名前" placeholder="休憩 / 転換 など"></td>
        <td colspan="<?= $cols ?>" data-break-fill>
            <button type="button" class="btn btn--ghost btn--sm" data-remove-break aria-label="この行を消す" title="この行を消す"><?= icon('close') ?> この行を消す</button>
        </td>
    </tr>
<?php }

/**
 * 出演者の楽器（instrument_id の配列）→ シートの楽器欄の値。1人1行（Vo/Gt は1つにまとめ、Gt + Cho は Cho のトグルに）。
 * 3つ以上に分かれる複雑な人は null（シートでは楽器を変えられない。バンド編集で直す）
 * @return ?array{choice: string, cho: bool, choice2: string}
 */
function member_choice(array $instIds): ?array
{
    $rows = array_map(static fn($i) => ['name' => 'x', 'instrument_id' => $i], $instIds);
    $m = merge_vocal_roles($rows);
    if (!$m || count($m) > 2) {
        return null;
    }
    return ['choice' => $m[0]['choice'], 'cho' => (bool)$m[0]['cho'], 'choice2' => $m[1]['choice'] ?? ''];
}

/** 楽器欄の値（'2' / 'vo:gt'）→ ラベル（色付き）。Vo/Gt は Vo と Gt の2色 */
function choice_badge(string $choice): string
{
    $segs = [];
    if (preg_match('/^vo:(\w+)$/', $choice, $mm) && isset(VOCAL_ROLES[$mm[1]])) {
        $role = VOCAL_ROLES[$mm[1]];
        foreach (['Vo', $role['also']] as $short) {
            if ($short !== null) {
                $segs[] = ['short' => $short, 'class' => instrument_class($short)];
            }
        }
        $title = $role['title'];
    } else {
        $ins = array_values(array_filter(instruments(), static fn($i) => (string)$i['instrument_id'] === $choice))[0] ?? null;
        $short = (string)($ins['short_name'] ?? 'etc');
        $segs[] = ['short' => $short, 'class' => instrument_class($short)];
        $title = (string)($ins['name'] ?? 'その他');
    }
    return part_badge(['segments' => $segs, 'title' => $title]);
}

render_header('タイムテーブルを編集', 'lives'); ?>
<nav class="crumbs"><a href="live?id=<?= $liveId ?>"><?= h($live['name']) ?></a><span>/</span>タイムテーブルを編集</nav>
<h1 class="display display--sm">タイムテーブルを編集</h1>
<?php foreach ($errors as $e): ?><div class="flash flash--error"><?= h($e) ?></div><?php endforeach; ?>


<?php if (count($days) > 1): ?>
<!-- 日程タブ（live.php と同じ。JS が動かなければ全日程が縦に並ぶ）。隠れている日程の入力欄もちゃんと送信される -->
<div class="tabs tabs--days" role="tablist">
    <?php foreach ($days as $i => $d): ?>
        <a href="#day-<?= (int)$d['live_day_id'] ?>" class="tab<?= $i === 0 ? ' is-active' : '' ?>" data-tab>
            <?= h($d['label']) ?><small><?= h(fmt_date($d['held_on'])) ?></small>
        </a>
    <?php endforeach; ?>
</div>
<?php endif; ?>

<!-- 「＋ 休憩を追加」で JS が複製する行。__N__ = 休憩の番号、__DAY__ = 日程の ID（JS が置き換える）
     data-free-time: この行の時間は位置に固定せず、行と一緒に動かす -->
<template id="tpl-tt-break"><table><tbody><?php render_break_row('__N__', '__DAY__', ['name' => '休憩', 'start_time' => null, 'end_time' => null], 1, true); ?></tbody></table></template>

<!-- data-pack: 送信時に JS が全項目を JSON 1個にまとめる（read_form_input() の説明参照） -->
<form method="post" class="tt-form<?= $v2 ? ' tt-v2' : '' ?>" data-pack<?= $v2 ? ' data-autoform data-autoform-no-undo data-autoform-blur data-autoform-hidden' : '' ?><?= unsaved_attr() ?>>
    <?= csrf_field() ?>
    <?= render_suggest_datalist('member-names', array_keys($allNames), $allNames) ?>

    <?php $breakNo = 0; // 休憩の行の番号（name の k[番号]。ページ全体で通し番号。JS で足す行はこの続きから）
    foreach ($days as $i => $d):
        $dayId = (int)$d['live_day_id'];
        $dayBands = $bandsByDay[$dayId] ?? [];
        // 出演者の列の数: その日いちばん人数が多いバンド + 1（空きを1つ）。少なくても5列
        $cols = max(5, 1 + max(array_map(static fn($b) => count($b['members']), $dayBands ?: [['members' => []]]))); ?>
        <section class="day card import-day" id="day-<?= $dayId ?>" <?= $i > 0 && count($days) > 1 ? 'data-hidden' : '' ?>>
            <header class="import-day__head">
                <div>
                    <p class="eyebrow"><?= h($d['label']) ?></p>
                    <h2 class="import-day__title"><?= h(fmt_date($d['held_on']) ?: '日付未設定') ?> · <?= count($dayBands) ?> バンド</h2>
				<div class="legend">
					<span><i class="swatch swatch--ok"></i>DB に登録済み</span>
					<span><i class="swatch swatch--similar"></i>候補あり</span>
					<span><i class="swatch swatch--new"></i>新しいメンバーとして登録</span>
					<span><?= icon('flag', 'icon--fill flag-icon') ?> 出演者に確認を依頼する</span>
				</div>

				</div>
                <div class="tt-actions">
                    <?php if ($dayBands): ?>
                        <button type="button" class="btn btn--ghost btn--sm" data-add-tt-break data-day="<?= $dayId ?>">＋ 休憩を追加</button>
                        <?php if ($v2): ?>
                            <button type="button" class="btn btn--ghost btn--sm tt-follow-btn" data-tt-follow aria-pressed="true" <?= tip_attr('時刻を変更すると他のバンドも連動します') ?>><span class="icon-combo"><?= icon('schedule') ?><?= icon('link', 'icon-combo__badge') ?></span> 連動</button>
                        <?php else: ?>
                            <button type="button" class="btn btn--ghost btn--sm" data-add-tt-col>＋ 列を追加</button>
                        <?php endif; ?>
                    <?php endif; ?>
                    <!-- 修正されたタイムテーブルの画像・CSV・Excel・PDF を取り込む（import.php?day= → lib/import/attach.php。バンド名で既存バンドに対応付けるプレビューで確認してから反映。
                         この画面で未保存の変更があれば、離れる前にブラウザが警告する） -->
                    <a class="btn btn--ghost btn--sm" href="import?day=<?= $dayId ?>" aria-label="タイムテーブルを取り込む" title="画像・CSV などから取り込む"><?= icon('upload_file') ?> 取り込み</a>
                </div>
            </header>
            <?php if (!$dayBands): ?>
                <p class="muted">バンドが登録されていません</p>
            <?php else: ?>
            <div class="table-scroll">
                <!-- data-cols: 今ある出演者の列の数。「＋ 列を追加」が新しい列の番号に使う（assets/app_timetable.js の setupTimetableColumns） -->
                <table class="table table--edit table--roster table--tt" data-tt-table data-cols="<?= $cols ?>">
                    <thead><tr>
                        <th aria-label="並び替え"></th><th>順</th><th title="並び替えても時間はその位置に残る">開始
                            <!-- 追随のトグル（ON: 時刻を変えると、それより下の時刻も一緒にずれる。assets/app_timetable.js の setupTimetableFollow。全日程で同じ状態） -->
                            <button type="button" class="tt-follow" data-tt-follow aria-pressed="true" title="追随"><?= icon('link') ?></button></th><th title="並び替えても時間はその位置に残る">終了</th><th>バンド名<?php if (!$v2): ?>
                            <label class="tt-omnibus" <?= tip_attr('すべてオムニバス') ?>><input type="checkbox" data-omnibus-all aria-label="すべてオムニバス"><?= icon('library_music') ?></label><?php endif; ?></th>
                        <th colspan="<?= $cols ?>" data-tt-members-head>出演者</th>
                    </tr></thead>
                    <!-- data-sortable: 左端の ≡ をドラッグで行を並び替える（assets/app_timetable.js の setupSlotSort）。
                         時間のセル（data-time）は動かない。JS が入力欄の name を、その位置に来た行の b[ID] / k[番号] に付け直す
                         pos: 表の上から何行目か（休憩が「どのバンドの後か」を PHP が決めるのに使う。並び替えたら JS が振り直す） -->
                    <tbody data-sortable>
                    <?php foreach (timetable_rows($dayBands, $breaksByDay[$dayId] ?? []) as $pos => $r):
                        if ($r['type'] === 'break') {
                            render_break_row((string)$breakNo++, (string)$dayId, $r['row'], $cols, false, $pos);
                            continue;
                        }
                        $id = $r['key'];
                        $b = $r['row'];
                        $members = array_values($b['members']);
                        $p = "b[$id]"; ?>
                        <tr data-name-prefix="<?= $p ?>">
                            <td><button type="button" class="drag-handle" data-drag-handle aria-label="ドラッグで並び替え（↑↓キーでも動く）" title="ドラッグで並び替え"><?= icon('drag_indicator') ?></button>
                                <input type="hidden" name="<?= $p ?>[pos]" value="<?= $pos ?>" data-pos></td>
                            <td class="mono nowrap"><span data-order-text><?= (int)$b['play_order'] ?></span>
                                <input type="hidden" name="<?= $p ?>[order]" value="<?= (int)$b['play_order'] ?>" data-order></td>
                            <td data-time><input type="time" step="300" name="<?= $p ?>[start]" value="<?= h(fmt_time($b['start_time'])) ?>" aria-label="開始" data-time-field="start"></td>
                            <td data-time><input type="time" step="300" name="<?= $p ?>[end]" value="<?= h(fmt_time($b['end_time'])) ?>" aria-label="終了" data-time-field="end"></td>
                            <!-- バンド名の横に 🚩（楽器の確認待ち。取り込み画面の名簿と同じ部品）。列を増やすと並び替え・列の追加の JS に響くので同じセルに置く -->
                            <td<?= $v2 ? ' data-contents' : '' ?>><div class="tt-band-name"><input autocomplete="off" name="<?= $p ?>[name]" value="<?= h($b['name']) ?>" maxlength="100" required data-band-name aria-label="バンド名">
                                <?= check_picker($p, (int)$b['needs_check'], array_column(array_filter($members, static fn($m) => $m['id'] !== null), 'name', 'id'), $b['check_who'] ?? [], $v2 ? '確認を依頼する' : '',
                                    array_keys(array_filter($instsOf[$id] ?? [], static fn($insts) => in_array(instrument_id_by_short('Vo'), $insts, true)))) ?>
                                <!-- オムニバス（まとめてチェック）。すでにオムニバスのバンドは外せない（曲の編集で外す） -->
                                <?php if ($v2): ?><label class="tt-omnibus" <?= tip_attr('曲ごとにアーティストが違うバンド') ?>><input type="checkbox" name="<?= $p ?>[omnibus]" value="1" data-omnibus-check<?= $b['is_omnibus'] ? ' checked disabled' : '' ?>>オムニバス</label><?php else: ?><label class="tt-omnibus" <?= tip_attr('オムニバス') ?>><input type="checkbox" name="<?= $p ?>[omnibus]" value="1" data-omnibus-check<?= $b['is_omnibus'] ? ' checked disabled' : '' ?> aria-label="オムニバス"><?= icon('library_music') ?></label><?php endif; ?>
                                </div>
                                <?php if ($v2): // 出演者の編集（シート / モーダル）を開くボタン。出演者の行の右端に出す（CSS） ?>
                                    <button type="button" class="btn-move btn-row-edit tt-members-edit" data-tt-members-edit aria-label="出演者を編集" title="出演者を編集"><?= icon('edit') ?></button>
                                <?php endif; ?>
                                    <?php if ($v2 && !empty($lockedOf[$id])): ?>
                                        <div id="lock-tip-<?= (int)$id ?>" hidden data-tip-body>セットリストが登録されているので、ここでは編集できません。<a class="tip-link" href="songs_edit?band=<?= (int)$id ?>">セットリスト編集画面</a>で編集してください。</div>
                                    <?php endif; ?></td>
                            <?php for ($n = 0; $n < $cols; $n++):
                                $m = $members[$n] ?? ['id' => null, 'name' => '', 'locked' => false];
                                $stt = $nameStatus["$id-$n"] ?? ['status' => '', 'hint' => '', 'suggest' => []]; ?>
                                <?php // 楽器: 空き欄は「その他」から、いる人はいまの楽器から（エラーで戻ったときは選んだ値）。セトリに出ている人・3つ以上に分かれる人は変えられない
                                if (isset($m['choice'])) {
                                    $mc = ['choice' => $m['choice'], 'cho' => !empty($m['cho']), 'choice2' => (string)($m['choice2'] ?? '')];
                                } elseif ($m['id'] === null) {
                                    $mc = ['choice' => (string)OTHER_INSTRUMENT_ID, 'cho' => false, 'choice2' => ''];
                                } else {
                                    $mc = member_choice($instsOf[$id][(int)$m['id']] ?? []);
                                }
                                $canEditInst = $v2 && $mc !== null && !$m['locked']; ?>
                                <td<?= $m['locked'] ? ' class="is-locked" data-locked' : '' ?>>
                                    <?php if ($v2 && $m['locked']): // セトリ登録済み: シートでは ⚠ を出す（バンド編集と同じ。一覧では隠す） ?>
                                        <button type="button" class="lock-warn tt-lock-warn" data-tip data-tip-from="#lock-tip-<?= (int)$id ?>" aria-label="編集できない理由を見る"><?= icon('warning') ?></button>
                                    <?php endif; ?>
                                    <?php if ($v2 && $mc !== null): ?>
                                        <span data-tt-badges class="tt-badges"><?= choice_badge($mc['choice']) ?><?= $mc['cho'] ? choice_badge((string)instrument_id_by_short('Cho')) : '' ?><?= $mc['choice2'] !== '' ? choice_badge($mc['choice2']) : '' ?></span>
                                    <?php endif; ?>
                                    <?php if ($canEditInst): $q = $p . '[m][' . $n . ']'; ?>
                                        <div class="tt-inst-edit" data-tt-inst-edit>
                                            <select name="<?= h($q) ?>[inst]" aria-label="楽器"><?= instrument_choice_options($mc['choice']) ?></select>
                                            <?= chorus_toggle($q . '[cho]', $mc['cho'], $mc['choice']) ?>
                                            <?php if ($mc['choice2'] !== ''): ?>
                                                <select name="<?= h($q) ?>[inst2]" aria-label="2つ目の楽器"><option value="">—</option><?= instrument_choice_options($mc['choice2']) ?></select>
                                            <?php endif; ?>
                                        </div>
                                    <?php endif; ?>
                                    <!-- id: 元の人。名前を書き換えたら、その人の楽器を引き継ぐ。空 = 新しく足した人 -->
                                    <input type="hidden" name="<?= $p ?>[m][<?= $n ?>][id]" value="<?= $m['id'] === null ? '' : (int)$m['id'] ?>">
                                    <input name="<?= $p ?>[m][<?= $n ?>][name]" value="<?= h($m['name']) ?>" data-suggest-list="member-names" autocomplete="off" class="name-input<?= $stt['status'] ? ' is-' . h($stt['status']) : '' ?>" data-name-cell aria-label="出演者"
                                        title="<?= h($stt['hint']) ?>"<?= !empty($stt['suggest']) ? ' data-suggest="' . h(json_encode($stt['suggest'], JSON_UNESCAPED_UNICODE)) . '"' : '' ?>
                                        <?= $m['locked'] ? ' readonly title="セットリストに出ているので、ここでは変えられません（セットリストの編集で直してください）"' : '' ?>>
                                </td>
                            <?php endfor; ?>
                        </tr>
                    <?php endforeach; ?>
                    </tbody>
                </table>
            </div>
            <?php endif; ?>
        </section>
    <?php endforeach; ?>
    <!-- JS が「＋ 休憩を追加」で使う、次の休憩の番号（disabled なので送信はされない） -->
    <input type="hidden" value="<?= $breakNo ?>" data-next-break disabled>

    <?php if ($v2): ?>
    <?php // スマホの出演者の編集シート。フォームの中に置く（入力欄を移しても送信に含まれるように）。閉じるボタンは type=button（入れ子の form は作れない） ?>
    <dialog class="modal modal--sheet" id="tt-members-sheet" aria-labelledby="tt-members-sheet-title">
        <div class="modal__body"><div class="sheet__head">
            <h3 class="modal__title" id="tt-members-sheet-title"></h3>
            <button type="button" class="icon-btn icon-btn--sm" data-tt-sheet-close aria-label="閉じる" title="閉じる"><?= icon('close') ?></button>
        </div>
        <div class="tt-sheet__list" data-tt-sheet-list></div>
        <button type="button" class="btn-move tt-sheet__add" data-tt-sheet-add aria-label="メンバーを追加" title="メンバーを追加" hidden><?= icon('add') ?></button></div>
        <?php // 楽器を選び直したときにラベルを入れ替えるための見本（見えない） ?>
        <div hidden data-tt-palette>
            <?php foreach (instruments() as $ins): ?><span data-choice="<?= (int)$ins['instrument_id'] ?>"><?= choice_badge((string)$ins['instrument_id']) ?></span><?php endforeach; ?>
            <span data-cho-badge><?= choice_badge((string)instrument_id_by_short('Cho')) ?></span>
            <?php foreach (VOCAL_ROLES as $key => $role): if ($role['also'] !== null): ?><span data-choice="vo:<?= h($key) ?>"><?= choice_badge("vo:$key") ?></span><?php endif; endforeach; ?>
        </div>
    </dialog>
    <?php // 🚩 確認依頼のモーダル。旗を押すと、そのバンドの 🚩 の部品（理由・対象）をここへ移して編集する（閉じたら戻す。JS: setupTimetableCheck） ?>
    <dialog class="modal modal--sheet" id="tt-check-sheet" aria-labelledby="tt-check-sheet-title">
        <div class="modal__body"><div class="sheet__head">
            <h3 class="modal__title" id="tt-check-sheet-title"></h3>
            <button type="button" class="icon-btn icon-btn--sm" data-tt-sheet-close aria-label="閉じる" title="閉じる"><?= icon('close') ?></button>
        </div>
        <div data-tt-check-slot></div></div>
    </dialog>
    <?php endif; ?>

    <?php if ($v2) echo undo_redo_html(); // 左下の 元に戻す / やり直す（ほかの編集画面と同じ部品。JS: setupTimetableHistory） ?>
    <div class="sticky-actions">
        <?php if ($v2): ?><a class="btn btn--primary" href="live?id=<?= $liveId ?>">完了</a><?php endif; ?>
        <button class="btn btn--primary" type="submit"<?= $v2 ? ' data-autoform-hide' : '' ?>>保存する</button>
    </div>
</form>
<?php render_footer();
