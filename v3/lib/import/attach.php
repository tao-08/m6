<?php
/**
 * =====================================================================
 *  lib/import/attach.php — 登録済みの日程に、名簿・タイムテーブルをあとから追加する
 * =====================================================================
 *  ライブ詳細（live.php）の「名簿を追加」「タイムテーブルを追加」→ import?day=日程ID で始まる。
 *  画面（アップロード → プレビュー → 登録）は新規追加と同じ import.php を使い回し、
 *  セッションの計画（$plan）に 'attach' があるときだけ、ここの関数で動きを変える。
 *
 *  ■ 名簿だけ追加（タイムテーブルのファイルが無い）
 *    DB にあるバンドを、タイムテーブルの枠の代わりに並べる（＝疑似タイムテーブル）。開いた日程だけでなく、そのライブの全日程のバンドを日程ごとに並べる。
 *    → 新規追加と同じしくみ（finish_import_plan）で、名簿のバンドとバンド名で自動の対応付けができる。
 *    メンバーの入れ方（名簿だけ・タイムテーブル同時の両方で同じ）:
 *      メンバー0人のバンド      … 名簿のメンバーを入れる（初期値でON）
 *      すでに登録があるバンド    … プレビューで「登録済み」と「名簿」を見比べて、入れ直す（上書き）かを選ぶ（初期値はOFF）
 *
 *  ■ タイムテーブルを追加（名簿は一緒にあっても無くてもいい）
 *    タイムテーブルの各枠を、DB の既存バンドとバンド名で対応付ける（プレビューで直せる）。
 *      対応する既存バンド  … 出演順・時間を書き換える（名前・メンバー・セトリはそのまま）
 *      対応なし            … 新しいバンドとして追加
 *      タイムテーブルに無い既存バンド … 消さずに、最後に回す
 *    休憩はタイムテーブルの内容で入れ直す。
 *
 *  どちらも「変更履歴」に変更前の日程を残すので、管理者は元に戻せる（lib/history.php）。
 * =====================================================================
 */
declare(strict_types=1);

/**
 * 追加先の日程（とライブ）を取ってくる。無ければ null。
 *   フォームや URL の日程 ID は書き換えられる可能性があるので、必ず DB で存在を確かめてから使う。
 */
function attach_target(PDO $pdo, int $dayId): ?array
{
    $st = $pdo->prepare('SELECT d.live_day_id, d.label, d.held_on, l.live_id, l.fiscal_year, l.name AS live_name
        FROM live_day d JOIN live l ON l.live_id = d.live_id WHERE d.live_day_id = ?');
    $st->execute([$dayId]);
    $row = $st->fetch();
    return $row === false ? null : $row;
}

/**
 * 日程の既存バンドを出演順で取る。member_count = 登録済みのメンバー数（同じ人が2つの楽器でも1人）。
 *   COUNT(DISTINCT 列) … 重複を除いて数える。band_member は (band, member, 楽器) が主キーなので DISTINCT が要る
 */
function attach_day_bands(PDO $pdo, int $dayId): array
{
    $st = $pdo->prepare('SELECT b.band_id, b.name, b.play_order, b.start_time, b.end_time, b.song_count,
            (SELECT COUNT(DISTINCT bm.member_id) FROM band_member bm WHERE bm.band_id = b.band_id) AS member_count
        FROM band b WHERE b.live_day_id = ? ORDER BY b.play_order');
    $st->execute([$dayId]);
    return $st->fetchAll();
}

/** プレビューの見出しに出す「2025年度 文化祭ライブ 1日目」 */
function attach_title(array $attach): string
{
    return "{$attach['fiscal_year']}年度 {$attach['live_name']} {$attach['label']}";
}

/**
 * build_import_plan() の結果を「登録済みの日程への追加」用に作り直す。
 *
 * @param array $target attach_target() の結果
 * @return array $plan（'attach' キー付き）。エラーは $plan['errors'] に入れる（新規追加と同じ出し方）
 */
function build_attach_plan(PDO $pdo, array $plan, array $target): array
{
    $plan['attach'] = $target + ['mode' => $plan['timetables'] ? 'timetable' : 'roster'];

    if ($plan['attach']['mode'] === 'roster') {
        // ---------- 名簿だけ: 日程のバンドを「タイムテーブルの枠」として並べる ----------
        if (!$plan['rosters']) {
            $plan['errors'][] = '名簿かタイムテーブルのファイルを選んでください。';
            return $plan;
        }
        // 名簿だけのときは、このライブの全日程のバンドから探す（バンドがいる日程ごとに疑似タイムテーブルを1枚）
        $dayBands = [];
        $dayLabels = [];
        foreach (attach_live_days($pdo, (int)$target['live_id']) as $d) {
            $b = attach_day_bands($pdo, (int)$d['live_day_id']);
            if ($b) {
                $dayBands[(int)$d['live_day_id']] = $b;
                $dayLabels[(int)$d['live_day_id']] = $d['label'];
            }
        }
        // バンドが1組もないライブ: 名簿のバンドをそのまま新しいバンドとして作る（時間・出演順なし。出演順は未確定のまま）
        //   新規追加の「名簿だけ → スキップ」と同じ扱い。タイムテーブルを追加するときと同じ形（mode = timetable）にそろえる
        if (!$dayBands) {
            $rows = [];
            foreach ($plan['rosters'] as $ri => $r) {
                foreach (array_keys($r['bands']) as $bi) {
                    $rows[] = ['pick' => "$ri:$bi", 'songs' => ''];
                }
            }
            try {
                [$timetables, $refs] = build_manual_timetables($plan, $rows);
            } catch (RuntimeException $e) {
                $plan['errors'][] = $e->getMessage();
                return $plan;
            }
            $timetables[0]['label'] = $target['label'];
            $plan['timetables'] = [$timetables[0]];
            $plan['timetables'][0]['file'] = '名簿のバンド';
            $plan['timetables'][0]['day_id'] = (int)$target['live_day_id'];
            $plan['attach']['mode'] = 'timetable';
            $plan['attach']['from_roster'] = true; // 画面の文言は「名簿を追加」のままにする
            $plan['order_unset'] = true;
            $plan = finish_import_plan($plan);
            // 名前での自動の対応付けは使わず、選んだ名簿のバンドをそのまま枠に対応させる
            foreach ($plan['rosters'] as $ri => $r) {
                foreach (array_keys($r['bands']) as $bi) {
                    $plan['rosters'][$ri]['bands'][$bi]['slot'] = '';
                }
            }
            foreach ($refs as $slotKey => $ref) {
                [$ri, $bi] = array_map('intval', explode(':', $ref));
                $plan['rosters'][$ri]['bands'][$bi]['slot'] = $slotKey;
            }
            foreach ($plan['timetables'][0]['slots'] as &$slot) {
                $slot['band_id'] = null;
            }
            unset($slot);
            return $plan;
        }
        $plan['timetables'] = [];
        foreach ($dayBands as $dayId => $bands) {
            $slots = [];
            foreach ($bands as $b) {
                // メンバー登録済みのバンドも並べる（2人以下・名簿のほうが多いときは上書きするため。決めるのは登録時）
                $slots[] = [
                    'is_band'      => true,
                    'band_name'    => $b['name'],
                    // TIME 型は「18:30:00」で返ってくるので、画面の表記（18:30）に合わせて秒を落とす
                    'start_time'   => $b['start_time'] !== null ? substr($b['start_time'], 0, 5) : null,
                    'end_time'     => $b['end_time'] !== null ? substr($b['end_time'], 0, 5) : null,
                    'song_count'   => $b['song_count'] !== null ? (int)$b['song_count'] : null,
                    'member_count' => null,
                    'key_note'     => '',
                    'band_id'      => (int)$b['band_id'], // ← 登録時はこのバンドにメンバーを入れる
                ];
            }
            $plan['timetables'][] = [
                'title' => '', 'live_name' => '', 'label' => $dayLabels[$dayId], 'month' => null, 'day' => null,
                'venue' => '', 'slots' => $slots, 'file' => '登録済みのバンド', 'day_id' => $dayId,
            ];
        }
        // 疑似タイムテーブルを入れ直したので、名簿 ↔ 枠の自動対応付けをやり直す
        return finish_import_plan($plan);
    }

    // ---------- タイムテーブルあり: 複数枚なら、同じライブの日程に1枚ずつ割り当てる ----------
    $days = attach_live_days($pdo, (int)$target['live_id']);
    if (count($plan['timetables']) > count($days)) {
        $plan['errors'][] = 'タイムテーブルの数がこのライブの日程の数（' . count($days) . '）を超えています。';
        $plan['timetables'] = array_slice($plan['timetables'], 0, count($days));
    }
    $assigned = count($plan['timetables']) > 1
        ? attach_assign_days($plan['timetables'], $days, (int)$target['live_day_id'])
        : [(int)$target['live_day_id']];
    foreach ($plan['timetables'] as $ti => &$tt) {
        $tt['day_id'] = $assigned[$ti] ?? null;
        $tt = attach_match_slots($pdo, $tt);
    }
    unset($tt);
    return $plan;
}

/** 追加先のライブの日程（開催日順） */
function attach_live_days(PDO $pdo, int $liveId): array
{
    $st = $pdo->prepare('SELECT live_day_id, label, held_on FROM live_day WHERE live_id = ? ORDER BY held_on, live_day_id');
    $st->execute([$liveId]);
    return $st->fetchAll();
}

/**
 * 複数のタイムテーブルを、ライブの日程に1枚ずつ割り当てる（日程は1回ずつしか使わない）。
 *   1. 読み取った月日が開催日と同じ  2. 日程名（1日目など）が同じ  3. 開いていた日程が空いていればそれ
 * 決まらないものは null（プレビューで選ぶ）。
 * @return array<int, ?int> タイムテーブルの番号 => live_day_id
 */
function attach_assign_days(array $timetables, array $days, int $entryDayId): array
{
    $out = array_fill_keys(array_keys($timetables), null);
    $used = [];
    $take = static function (int $ti, int $dayId) use (&$out, &$used): void {
        $out[$ti] = $dayId;
        $used[$dayId] = true;
    };
    foreach ($timetables as $ti => $tt) {
        foreach ($days as $d) {
            if (isset($used[$d['live_day_id']]) || $d['held_on'] === null || !$tt['month'] || !$tt['day']) {
                continue;
            }
            if ((int)substr($d['held_on'], 5, 2) === (int)$tt['month'] && (int)substr($d['held_on'], 8, 2) === (int)$tt['day']) {
                $take($ti, (int)$d['live_day_id']);
                break;
            }
        }
    }
    foreach ($timetables as $ti => $tt) {
        if ($out[$ti] !== null || ($tt['label'] ?? '') === '') {
            continue;
        }
        foreach ($days as $d) {
            if (!isset($used[$d['live_day_id']]) && $d['label'] === $tt['label']) {
                $take($ti, (int)$d['live_day_id']);
                break;
            }
        }
    }
    foreach ($timetables as $ti => $tt) {
        if ($out[$ti] === null && !isset($used[$entryDayId])) {
            $take($ti, $entryDayId);
        }
    }
    return $out;
}

/** タイムテーブルの各枠を、割り当てた日程の既存バンドとバンド名で対応付ける（day_id が null なら全部「新規」） */
function attach_match_slots(PDO $pdo, array $tt): array
{
    $bands = !empty($tt['day_id']) ? attach_day_bands($pdo, (int)$tt['day_id']) : [];
    // 各枠を既存バンドとバンド名で対応付ける。名簿の自動対応付け（match_roster_band）を使い回すので、形をそろえる
    $candidates = array_map(static fn($b) => [
        'band_name' => $b['name'],
        'song_count' => $b['song_count'] !== null ? (int)$b['song_count'] : null,
        'member_count' => null,
        'members' => [],
    ], $bands);
    $taken = []; // 既存バンド1つは1枠にだけ対応させる（先に見つかった枠が優先）
    foreach ($tt['slots'] as &$slot) {
        $slot['band_id'] = null;
        if (!$slot['is_band'] || !$candidates) {
            continue;
        }
        $i = match_roster_band($slot, $candidates);
        if ($i !== null && !isset($taken[$i])) {
            $taken[$i] = true;
            $slot['band_id'] = (int)$bands[$i]['band_id'];
        }
    }
    unset($slot); // foreach の参照(&)は使い終わったら必ず unset
    return $tt;
}

/**
 * 登録済みの日程への追加を DB に書き込む（1つのトランザクション）。
 *
 * @return int 追加先の live_id
 * @throws RuntimeException 入力ミス・対応付けのミス（メッセージはそのまま画面に出す）
 */
function commit_attach_plan(PDO $pdo, array $plan, array $input): int
{
    $attach = $plan['attach'];
    // セッションの日程がまだ DB にあるか（プレビュー中に誰かが消したかもしれない）
    $target = attach_target($pdo, (int)$attach['live_day_id']);
    if ($target === null) {
        throw new RuntimeException('追加先の日程が見つかりません（削除された可能性があります）');
    }
    $liveId = (int)$target['live_id'];
    if (!$plan['timetables']) {
        throw new RuntimeException('追加する内容がありません');
    }
    $rosterChoices = roster_choices($plan);
    assert_roster_unique($plan, $input);

    // 日程ごとの追加先。フォームの日程はこのライブの日程だけ受け付ける（他のライブを書き換えさせない）。空欄は追加しない
    $liveDays = array_column(attach_live_days($pdo, $liveId), null, 'live_day_id');
    $jobs = []; // [tt の番号 => [dayId, rows, breakRows, existing, used]]
    $usedDays = [];
    foreach ($plan['timetables'] as $ti => $tt) {
        $form = $input['tt'][$ti] ?? [];
        $dayRaw = array_key_exists('day', $form) ? (string)$form['day'] : (string)($tt['day_id'] ?? '');
        if ($dayRaw === '') {
            continue;
        }
        $dayId = ctype_digit($dayRaw) ? (int)$dayRaw : 0;
        if (!isset($liveDays[$dayId])) {
            throw new RuntimeException('追加先の日程が見つかりません。プレビューを開き直してください');
        }
        if (isset($usedDays[$dayId])) {
            throw new RuntimeException("日程「{$liveDays[$dayId]['label']}」に2つのタイムテーブルを入れようとしています。1つだけにしてください");
        }
        $usedDays[$dayId] = true;
        // 既存バンド: band_id => 行。フォームの band_id はこの中にあるものだけ受け付ける（他の日程のバンドを書き換えさせない）
        $existing = array_column(attach_day_bands($pdo, $dayId), null, 'band_id');
        [$rows, $breakRows] = collect_slot_rows($tt, $form, $rosterChoices, '');
        $used = [];
        foreach ($rows as $r) {
            if ($r['band_id'] === null) {
                continue;
            }
            if (!isset($existing[$r['band_id']])) {
                throw new RuntimeException('対応させたバンドがこの日程にありません。プレビューを開き直してください');
            }
            if (isset($used[$r['band_id']])) {
                throw new RuntimeException("「{$existing[$r['band_id']]['name']}」を2つの枠に対応させています。1つの枠だけにしてください");
            }
            $used[$r['band_id']] = true;
        }
        $jobs[$ti] = [$dayId, $rows, $breakRows, $existing, $used];
    }
    if (!$jobs) {
        throw new RuntimeException('追加先の日程を選んでください');
    }

    $pdo->beginTransaction();
    try {
        $isTimetable = $attach['mode'] === 'timetable';
        $isTimetableFile = $isTimetable && empty($attach['from_roster']); // 文言用: 名簿だけから作ったときは「名簿を追加」
        $op = change_begin($pdo, 'import', $isTimetableFile ? 'タイムテーブルを追加' : '名簿を追加', $liveId);
        $bandRosters = [];
        $overwriteIds = []; // 名簿で入れ直すバンド（プレビューでチェックされた、登録済みのバンド）
        $registeredCount = []; // band_id => 登録済みのメンバー数（今回新しく作ったバンドは 0 人）

        foreach ($jobs as [$dayId, $rows, $breakRows, $existing, $used]) {
            change_capture_day($pdo, $op, $dayId); // 変更前の日程（休憩・全バンド・メンバー）を履歴に残す
            foreach ($existing as $bid => $b) {
                $registeredCount[$bid] = (int)$b['member_count'];
            }
            if ($isTimetable) {
                // ---- 1. 出演順を振り直す ----
                // (live_day_id, play_order) は UNIQUE なので、いきなり 1, 2, 3… を入れると「2番が2つ」になりうる。
                // いったん全部を 1000 番台に逃がしてから入れ直す（timetable_edit.php と同じやり方）
                $pdo->prepare('UPDATE band SET play_order = play_order + 1000 WHERE live_day_id = ?')->execute([$dayId]);
                $update = $pdo->prepare('UPDATE band SET play_order = ?, start_time = ?, end_time = ?, song_count = COALESCE(?, song_count) WHERE band_id = ?');
                $insert = $pdo->prepare('INSERT INTO band (live_day_id, artist_id, name, play_order, start_time, end_time, song_count, note)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
                $order = 0;
                foreach ($rows as $r) {
                    $order++;
                    if ($r['band_id'] !== null) {
                        // 既存バンド: 名前・メンバー・セトリはそのまま、順番と時間だけタイムテーブルに合わせる
                        // COALESCE(?, song_count): 曲数が空欄なら今の値を残す（NULL で消さない）
                        $update->execute([$order, $r['start'], $r['end'], $r['songs'], $r['band_id']]);
                        $bandId = $r['band_id'];
                    } else {
                        $insert->execute([$dayId, find_or_create_artist($pdo, $r['name']), $r['name'], $order,
                            $r['start'], $r['end'], $r['songs'], $r['note'] !== '' ? $r['note'] : null]);
                        $bandId = (int)$pdo->lastInsertId();
                        $registeredCount[$bandId] = 0;
                        change_created($pdo, $op, 'band', $bandId); // 元に戻すと、追加したバンドを消す
                    }
                    if ($r['roster'] !== null) {
                        $bandRosters[] = [$bandId, $r['roster'], $r['overwrite']];
                    }
                }
                // タイムテーブルに無かった既存バンドは消さずに最後へ（元の順番のまま）
                $rest = $pdo->prepare('UPDATE band SET play_order = ? WHERE band_id = ?');
                foreach ($existing as $bandId => $b) {
                    if (!isset($used[$bandId])) {
                        $rest->execute([++$order, $bandId]);
                    }
                }

                // ---- 2. 休憩はタイムテーブルの内容で入れ直す ----
                $pdo->prepare('DELETE FROM live_break WHERE live_day_id = ?')->execute([$dayId]);
                insert_breaks($pdo, $dayId, $rows, $breakRows);

                // ---- 3. 出演順が確定したので、トリを付けられるようにする ----
                //   ただしバンドが1組もない日程に名簿だけ入れたとき（plan['order_unset']）は、名簿の順に並べただけなので未確定のまま
                $pdo->prepare('UPDATE live_day SET order_unset = ? WHERE live_day_id = ?')->execute([!empty($plan['order_unset']) ? 1 : 0, $dayId]);
            } else {
                // ---- 名簿だけ: 対応付けたバンドにメンバーを入れる（順番・時間は触らない） ----
                foreach ($rows as $r) {
                    if ($r['band_id'] !== null && $r['roster'] !== null) {
                        $bandRosters[] = [$r['band_id'], $r['roster'], $r['overwrite']];
                    }
                }
            }
        }

        // 名簿を入れるバンドごとに、入れるか決める
        //   0人のバンド … そのまま入れる / 登録のあるバンド … プレビューで「入れ直す」にチェックしたものだけ（今のメンバーを消して入れ直す）
        //   触らないバンドは名簿の対象から外す（外さないと、🚩の確認依頼だけ付いてメンバーは変わらない、という中途半端な状態になる）
        $apply = [];
        foreach ($bandRosters as [$bandId, $ref, $wantOverwrite]) {
            $registered = $registeredCount[$bandId] ?? 0;
            if ($registered === 0) {
                $apply[] = [$bandId, $ref];
            } elseif ($wantOverwrite) {
                $apply[] = [$bandId, $ref];
                $overwriteIds[] = $bandId;
            }
        }
        register_roster_members($pdo, $plan, $input, $apply, $overwriteIds);
        link_users_to_members($pdo);
        $labels = implode('・', array_map(static fn($j) => $liveDays[$j[0]]['label'], $jobs));
        change_set_summary($pdo, $op, "{$target['fiscal_year']}年度 {$target['live_name']} {$labels}" . ($isTimetableFile ? ' にタイムテーブルを追加' : ' に名簿を追加'), $liveId);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    return $liveId;
}

/**
 * プレビューで「登録済み」と「名簿」を見比べるための材料（JSON で画面に渡して、JS が表示する）。
 *   registered … [band_id => [['名前', '楽器の略称'], ...]]（日程の全バンド分）
 *   roster     … ['ri:bi' => [['名前', 'パート'], ...]]（名簿の全バンド分）
 * 名前の表記ゆれ（髙/高・空白）は画面側で見比べるときにそろえる。
 */
function attach_compare_data(PDO $pdo, array $plan, int $liveId): array
{
    $st = $pdo->prepare('SELECT bm.band_id, m.name, i.short_name
        FROM band_member bm
        JOIN band b ON b.band_id = bm.band_id
        JOIN member m ON m.member_id = bm.member_id
        JOIN instrument i ON i.instrument_id = bm.instrument_id
        JOIN live_day d ON d.live_day_id = b.live_day_id
        WHERE d.live_id = ? ORDER BY i.sort_order, m.name');
    $st->execute([$liveId]);
    $registered = [];
    foreach ($st as $r) {
        $registered[(int)$r['band_id']][] = [$r['name'], $r['short_name']];
    }
    $roster = [];
    foreach ($plan['rosters'] as $ri => $r) {
        foreach ($r['bands'] as $bi => $b) {
            $roster["$ri:$bi"] = array_map(static fn($m) => [$m['name'], $m['part'] ?? ''], $b['members'] ?? []);
        }
    }
    return ['registered' => $registered, 'roster' => $roster];
}

/**
 * プレビューの1行に置く「登録済みと名簿の見比べ」の入れ物（HTML）。最初は隠れていて、JS（import.php の下の script）が
 * 「登録済みのメンバーがいるバンドに名簿を選んだとき」だけ出す。チェックが入っている = 今のメンバーを消して名簿で入れ直す。
 *   $name    … チェックボックスの name（tt[0][s][3][overwrite]）
 *   $checked … 登録失敗で戻ってきたときの前回の選択
 */
function attach_compare_html(string $name, bool $checked): string
{
    return '<div class="member-compare" data-member-compare hidden>'
        . '<label class="check"><input type="checkbox" name="' . h($name) . '" value="1"' . ($checked ? ' checked' : '') . '> 名簿で入れ直す</label> '
        . '<span class="pill" data-compare-count></span> <span class="pill pill--warn" data-compare-hint></span>'
        . '<details><summary class="muted small">登録済みと名簿を比べる</summary>'
        . '<div class="compare-grid"><div><b>登録済み</b><ul data-compare-old></ul></div><div><b>名簿</b><ul data-compare-new></ul></div></div>'
        . '</details></div>';
}
