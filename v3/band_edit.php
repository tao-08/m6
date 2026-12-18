<?php
/**
 * =====================================================================
 *  band_edit.php — バンドの編集 / 追加 / 削除
 * =====================================================================
 *    band_edit.php?id=バンドID   … 既存バンドの編集
 *    band_edit.php?day=日程ID    … その日程に新しいバンドを追加
 *
 *  メンバーは「フォームの内容との差分だけ」更新する（sync_band_members）。
 *  曲ごとに誰が演奏したかは songs_edit.php で編集する。
 *
 *  出演順を変えると、同じ日のほかのバンドも 1,2,3... と振り直される（renumber_bands）。
 *  バンドを削除・追加すると、その後ろのバンドと休憩の時刻は持ち時間の分だけ自動で詰まる / 繰り下がる（shift_day_times）。
 *  休憩の位置（after_order）も出演順に合わせて直す。追加で時刻を空欄にすると、直前の行の終了から隣のバンドと同じ持ち時間で入る。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/youtube.php'; // プレイリストの動画から選ぶプルダウン
require_once __DIR__ . '/lib/drive.php'; // Google ドライブのファイル（何個でも。band_drive_file）
require_once __DIR__ . '/lib/history.php'; // 変更履歴（元に戻すための「変更前の状態」を残す）
require_once __DIR__ . '/lib/attach_image.php'; // バンドの添付画像（最大10枚）
require_login();

$pdo = db();
$bandId = (int)($_GET['id'] ?? $_POST['band_id'] ?? 0);
$dayId = (int)($_GET['day'] ?? $_POST['day_id'] ?? 0);
$isNew = $bandId === 0; // id が無ければ「新規追加」モード

if ($isNew) {
    $st = $pdo->prepare('SELECT d.live_day_id, d.live_id, d.label, l.name AS live_name, l.youtube_url AS live_youtube_url
        FROM live_day d JOIN live l ON l.live_id = d.live_id WHERE d.live_day_id = ?');
    $st->execute([$dayId]);
    $band = $st->fetch();
    if (!$band) {
        error_page(404, '日程が見つかりません');
    }
    $band += ['band_id' => 0, 'name' => '', 'artist_name' => '', 'song_count' => '', 'note' => '', 'youtube_url' => '', 'needs_check' => 0,
        'start_time' => null, 'end_time' => null, 'play_order' => next_play_order($pdo, $dayId)];
} else {
    $st = $pdo->prepare('SELECT b.*, a.name AS artist_name, d.live_id, d.label, l.name AS live_name, l.youtube_url AS live_youtube_url FROM band b
        JOIN live_day d ON d.live_day_id = b.live_day_id
        JOIN live l ON l.live_id = d.live_id
        LEFT JOIN artist a ON a.artist_id = b.artist_id
        WHERE b.band_id = ?');
    $st->execute([$bandId]);
    $band = $st->fetch();
    if (!$band) {
        error_page(404, 'バンドが見つかりません');
    }
}
$dayId = (int)$band['live_day_id'];
$liveUrl = 'live?id=' . (int)$band['live_id'] . '#day-' . $dayId;
// 戻り先: 既存のバンドはバンド詳細、新しく追加するときはライブページ
$backUrl = $isNew ? $liveUrl : 'band?id=' . $bandId;
// 紐付け済みのドライブのファイル（新規バンドは無し）
$driveFiles = $isNew ? [] : (drive_load_files($pdo, [$bandId])[$bandId] ?? []);
// フォームから YouTube に上げた動画（scripts/yt_pipeline.py）。そのバンドのメンバーと幹部だけ、モーダルでタイトル・概要欄・サムネイルを直せる（api_yt_video.php）
$ytUploads = [];
if (!$isNew && yt_video_can_edit($pdo, current_user(), $bandId)) {
    $st = $pdo->prepare('SELECT video_id, title, description, pending FROM yt_upload_video WHERE band_id = ? ORDER BY title');
    $st->execute([$bandId]);
    $ytUploads = $st->fetchAll();
}
// 2本目以降の YouTube（band_video。1本目は band.youtube_url）
$st = $pdo->prepare('SELECT url FROM band_video WHERE band_id = ? ORDER BY sort_order');
$st->execute([$bandId]);
$ytExtras = $st->fetchAll(PDO::FETCH_COLUMN);
// 音源の区分（なし / MIX / YouTube。migrations/153）: 'y:動画ID' はこのバンドの動画だけ通す。ほかは ''（なし）
$audioKind = static function (mixed $k, array $urls): string {
    $vids = array_filter(array_map(static fn($u) => youtube_video_id((string)$u), $urls));
    return $k === 'mix' || (is_string($k) && str_starts_with($k, 'y:') && in_array(substr($k, 2), $vids, true)) ? $k : '';
};

// 今のメンバー。セトリに出ている人（locked = 1）は楽器をセトリの実績で決めるので、この画面では変えられない
//   （sync_band_members もその人の行には触らない）
$editableRows = [];
$lockedRows = [];
if (!$isNew) {
    $st = $pdo->prepare('SELECT bm.band_id, bm.member_id, m.name, bm.instrument_id,
            EXISTS (SELECT 1 FROM song_performer sp WHERE sp.band_id = bm.band_id AND sp.member_id = bm.member_id) AS locked
        FROM band_member bm
        JOIN member m ON m.member_id = bm.member_id
        JOIN instrument i ON i.instrument_id = bm.instrument_id
        WHERE bm.band_id = ? ORDER BY i.sort_order, m.name');
    $st->execute([$bandId]);
    foreach ($st as $r) {
        if ($r['locked']) {
            $lockedRows[] = $r;
        } else {
            $editableRows[] = $r;
        }
    }
}
$lockedMembers = merge_vocal_roles($lockedRows); // Vo と Gt の2行を持つ人は「Vo/Gt」の1行にまとめて見せる
// 🚩「誰について」の候補（今のメンバー。Vo と Gt の2行を持つ人も1人）と、いま選ばれている人
$checkCandidates = array_column(array_merge($lockedRows, $editableRows), 'name', 'member_id');
$checkWho = $isNew ? [] : array_keys(load_check_members($pdo, $bandId));
// ボーカル（Vo の行を持つ人 = Vo / Vo/Gt など）。「VoかVo/Gtか不明」を押すと自動で選ばれる
$checkVocals = array_map('intval', array_column(array_filter(array_merge($lockedRows, $editableRows),
    static fn($r) => (int)$r['instrument_id'] === instrument_id_by_short('Vo')), 'member_id'));

$errors = [];
$images = $isNew ? [] : (attach_images($pdo, 'band', [$bandId])[$bandId] ?? []); // 添付済みの画像
$audios = $isNew ? [] : (attach_images($pdo, 'band_audio', [$bandId])[$bandId] ?? []); // 添付済みのミックス MP3
if (is_post()) {
    verify_csrf();

    // ---------- 削除（管理者のみ） ----------
    if (($_POST['action'] ?? '') === 'delete' && !$isNew) {
        if (!is_admin()) {
            error_page(403, '削除は管理者のみできます');
        }
        $pdo->beginTransaction();
        $op = change_begin($pdo, 'band_delete', '「' . $band['name'] . '」を削除', (int)$band['live_id']);
        // 消す前の状態（日程・休憩・全バンド。メンバー・セトリごと）を履歴に残す。後ろの時刻も動かすので、消すバンドだけでなく全部
        change_capture_day($pdo, $op, $dayId);
        $order = (int)$band['play_order'];
        $files = change_capture_files($pdo, $op, 'band', $bandId);
        delete_band($pdo, $bandId);   // band_member は ON DELETE CASCADE で一緒に消える
        // 開始と終了の両方があるときだけ、後ろの時刻（と消したバンドの直後の休憩）をその持ち時間の分だけ前へ詰める
        //   日付をまたぐ（false）ことは詰める方向では起きないはずだが、起きたらずらさずに続ける
        $len = time_to_sec($band['end_time']) !== null && time_to_sec($band['start_time']) !== null
            ? time_to_sec($band['end_time']) - time_to_sec($band['start_time']) : null; // 持ち時間（秒）
        if ($len !== null) {
            shift_day_times($pdo, $dayId, $order + 1, $order, -$len);
        }
        shift_breaks_for_delete($pdo, $dayId, $order); // 休憩の「どのバンドの後か」も1つ前へ
        renumber_bands($pdo, $dayId); // 抜けた番号を詰める
        $pdo->commit();
        array_map('live_image_trash', $files);
        flash('「' . $band['name'] . '」を削除しました');
        redirect($liveUrl);
    }

    // ---------- 保存 ----------
    $omnibus = !empty($_POST['omnibus']);
    $wasOmnibus = !empty($band['is_omnibus']);
    $name = trim((string)($_POST['name'] ?? ''));
    $artistName = trim((string)($_POST['artist'] ?? ''));
    $songs = (string)($_POST['song_count'] ?? '');
    $note = trim((string)($_POST['note'] ?? ''));
    $youtube = trim((string)($_POST['youtube_url'] ?? ''));
    // 2本目以降（＋で足した欄）。空欄は捨てる。1本目が空なら繰り上げる
    $ytExtras = array_values(array_filter(array_map('trim', array_filter((array)($_POST['youtube_extra'] ?? []), 'is_string')), 'strlen'));
    if ($youtube === '' && $ytExtras) {
        $youtube = array_shift($ytExtras);
    }
    // ドライブ: 外すファイル（チェック）と、追加するリンク（1行に1つ）
    $driveRemove = array_map('strval', (array)($_POST['drive_remove'] ?? []));
    $driveAdd = trim((string)($_POST['drive_add'] ?? ''));
    // タイトル: drive_title[ファイル ID] = 入力した文字（空欄ならファイル名を出す）
    $driveTitles = array_filter((array)($_POST['drive_title'] ?? []), 'is_string');
    // 区分: drive_kind[ファイル ID] / audio_kind[MP3 の ID] = '' | 'mix' | 'y:動画ID'（MP3 は '' なら MIX）
    $driveKinds = [];
    foreach ($driveFiles as $f) {
        $driveKinds[(string)$f['file_id']] = $audioKind($_POST['drive_kind'][(string)$f['file_id']] ?? '', [$youtube, ...$ytExtras]);
    }
    $audioKinds = [];
    foreach ($audios as $a) {
        $audioKinds[(int)$a['image_id']] = $audioKind($_POST['audio_kind'][(int)$a['image_id']] ?? '', [$youtube, ...$ytExtras]) ?: 'mix';
    }
    // 🚩 確認依頼（チェックが無ければ外す）。理由はビットで複数、誰についてはメンバーID の配列
    $chk = is_array($_POST['chk'] ?? null) ? $_POST['chk'] : [];
    $flag = check_bits($chk['flag'] ?? null, $chk['reason'] ?? []);
    $checkWho = array_map('intval', (array)($chk['who'] ?? []));
    $order = max(1, (int)($_POST['play_order'] ?? 1));
    $start = (string)($_POST['start_time'] ?? '');
    $end = (string)($_POST['end_time'] ?? '');

    $rows = [];    // 登録する [名前, instrument_id]（ギターボーカルは Vo と Gt の2つ、Gt/Cho は Gt と Cho の2つ）
    $picked = [];  // エラーで画面に戻すとき用の [名前, 楽器欄の値]
    foreach ((array)($_POST['m_name'] ?? []) as $i => $memberName) {
        $memberName = member_display((string)$memberName);
        $choice = $_POST['m_inst'][$i] ?? '';
        $cho = ($_POST['m_cho'][$i] ?? '') === '1'; // Cho のトグル（Gt/Cho）。m_inst[] と同じ番号の行
        if ($memberName === '') {
            continue;
        }
        $choice2 = $_POST['m_inst2'][$i] ?? ''; // 2つ目の楽器（空 = なし）
        $choice2 = is_string($choice2) ? $choice2 : '';
        $picked[] = ['name' => $memberName, 'choice' => is_string($choice) ? $choice : '', 'cho' => $cho, 'choice2' => $choice2];
        foreach ([...instruments_for_choice($choice, $cho), ...($choice2 !== '' ? instruments_for_choice($choice2) : [])] as $inst) {
            $rows[] = [$memberName, $inst]; // 同じ楽器が重なっても sync_band_members のキーで1つになる
        }
    }

    if ($name === '' || mb_strlen($name) > 100) {
        $errors[] = 'バンド名は1〜100文字で入力してください';
    }
    // 曲数は任意。空欄なら NULL（不明）で保存する。0 は「0曲」の意味なので空欄と分ける（migrations/014）
    if ($songs !== '' && (!ctype_digit($songs) || (int)$songs > 255)) {
        $errors[] = '曲数を0〜255の数字で入力してください';
    }
    foreach ([$start, $end] as $t) {
        if ($t !== '' && !preg_match('/^\d{2}:\d{2}$/', $t)) {
            $errors[] = '時刻が正しくありません';
        }
    }
    if ($start !== '' && $end !== '' && $end <= $start) {
        $errors[] = '終了時刻は開始時刻より後にしてください'; // DB の CHECK 制約 ck_band_time と同じルール
    }
    if (mb_strlen($note) > 255) {
        $errors[] = 'メモは255文字以内にしてください';
    }
    // 添付画像: 削除にチェックされた分を引いて、新しく選んだ分を足して10枚まで
    $removeIds = array_values(array_intersect(array_map('intval', array_column($images, 'image_id')), array_map('intval', (array)($_POST['image_remove'] ?? []))));
    // ファイルの追加: .mp3 はミックス MP3（band_audio）へ、残り（画像・PDF）は band_image へ。中身は保存時に確かめる
    $uploads = live_image_uploads($_FILES['images'] ?? null);
    $isMp3 = static fn($u) => strtolower(pathinfo($u['name'], PATHINFO_EXTENSION)) === 'mp3';
    $audioUploads = array_values(array_filter($uploads, $isMp3));
    $uploads = array_values(array_filter($uploads, static fn($u) => !$isMp3($u)));
    if (count($images) - count($removeIds) + count($uploads) > ATTACH_KINDS['band']['max']) {
        $errors[] = '画像・PDF は ' . ATTACH_KINDS['band']['max'] . ' つまでです';
    }
    // ミックス MP3: 外すチェックを引いて、新しく選んだ分を足して3つまで。タイトルは audio_title[ID]
    $audioRemoveIds = array_values(array_intersect(array_map('intval', array_column($audios, 'image_id')), array_map('intval', (array)($_POST['audio_remove'] ?? []))));
    $audioTitles = array_filter((array)($_POST['audio_title'] ?? []), 'is_string');
    if (count($audios) - count($audioRemoveIds) + count($audioUploads) > ATTACH_KINDS['band_audio']['max']) {
        $errors[] = 'MP3 は ' . ATTACH_KINDS['band_audio']['max'] . ' つまでです';
    }
    // 空欄はOK（リンクなし）。入れたなら YouTube の https のリンクだけ受け付ける（live_edit.php と同じ）
    if (array_filter([$youtube, ...$ytExtras], static fn($u) => $u !== '' && (!youtube_url_valid($u) || strlen($u) > 500))) {
        $errors[] = 'YouTube のリンクは https://www.youtube.com/… か https://youtu.be/… の形で入力してください';
    }
    if (count($ytExtras) > 9) {
        $errors[] = 'YouTube のリンクは10本までです';
    }
    // ドライブ: 残すファイル + 追加するリンクで、保存後の一覧を作る
    //   追加分は API で名前と種類を取る（通信なので、DB のトランザクションの前に済ませる）
    $driveNext = array_values(array_filter($driveFiles, fn($f) => !in_array($f['file_id'], $driveRemove, true)));
    $driveHave = array_flip(array_column($driveNext, 'file_id')); // array_flip: 値 → キー（あるかどうかを isset で速く調べる）
    foreach (preg_split('/\R/u', $driveAdd) ?: [] as $line) { // \R = 改行（\n でも \r\n でも）
        $line = trim($line);
        if ($line === '') {
            continue;
        }
        $fid = drive_file_id($line); // 貼られた URL から ID だけ取り出す（URL はこちらで組み立てる）
        if ($fid === null) {
            $errors[] = 'ドライブのリンクは https://drive.google.com/file/d/… の形（ファイルの共有リンク）で入力してください';
            break;
        }
        if (isset($driveHave[$fid])) {
            continue; // もう紐付けてある
        }
        try {
            $driveNext[] = drive_file_meta($fid);
            $driveHave[$fid] = true;
        } catch (RuntimeException $e) {
            $errors[] = $e->getMessage();
            break;
        }
    }

    if (!$errors) {
        $index = load_member_index($pdo);
        // アーティスト欄が空ならバンド名から推測（「ヨルシカ（安田）」→ ヨルシカ）
        // オムニバスのバンドはコピー元アーティストを持たない（欄は入力できないので、送られてきても見ない）
        $artistId = $omnibus ? null : ($artistName !== '' ? find_or_create_artist($pdo, $artistName, false) : find_or_create_artist($pdo, $name));
        $values = [$artistId, $name, $songs !== '' ? (int)$songs : null, $start ?: null, $end ?: null, $note !== '' ? $note : null, $youtube !== '' ? $youtube : null, $flag];

        if ($ytExtras) {
            youtube_titles_fetch($pdo, [$youtube, ...$ytExtras]); // 一覧のポップアップに出すタイトル（通信なので、トランザクションの前に）
        }
        $newFiles = [];
        $pdo->beginTransaction();
        try {
            // 変更履歴: 編集なら変更前の状態を残す。追加なら「作った」ことを残す（元に戻す = 消す）
            $op = change_begin($pdo, $isNew ? 'band_add' : 'band_edit', '「' . $name . '」を' . ($isNew ? '追加' : '更新'), (int)$band['live_id']);
            if ($isNew) {
                // 差し込む位置 $position は 1〜(既存の数 + 1)（renumber_bands と同じ丸め）。数えるのは INSERT の前
                $st = $pdo->prepare('SELECT COUNT(*) FROM band WHERE live_day_id = ?');
                $st->execute([$dayId]);
                $position = max(1, min($order, (int)$st->fetchColumn() + 1));
                // ほかのバンドの時刻も動かすので、日程・休憩・全バンドの「変更前」を残す（この後の change_created はそのまま）
                change_capture_day($pdo, $op, $dayId);

                // 新しいバンドの時刻: 両方入力 → その値 / 両方空 → 直前の行の終了から、隣のバンドと同じ持ち時間で自動 / 片方だけ → そのまま（追随しない）
                $newStart = $start !== '' ? $start : null;
                $newEnd = $end !== '' ? $end : null;
                if ($start === '' && $end === '') {
                    $st = $pdo->prepare('SELECT COUNT(*) FROM band WHERE live_day_id = ? AND (start_time IS NOT NULL OR end_time IS NOT NULL)');
                    $st->execute([$dayId]);
                    if ((int)$st->fetchColumn() > 0) { // その日程に時刻の入ったバンドがあるときだけ
                        // 隣のバンド: 1つ前（位置 1 のときは、今の1番）
                        $st = $pdo->prepare('SELECT start_time, end_time FROM band WHERE live_day_id = ? AND play_order = ?');
                        $st->execute([$dayId, max(1, $position - 1)]);
                        $near = $st->fetch() ?: ['start_time' => null, 'end_time' => null];
                        // 差し込む場所の直前に並ぶ休憩のうち、いちばん遅い終了
                        $st = $pdo->prepare('SELECT MAX(end_time) FROM live_break WHERE live_day_id = ? AND after_order = ?');
                        $st->execute([$dayId, $position - 1]);
                        $breakEnd = $st->fetchColumn();
                        // 開始 = 直前の行の終了（バンドの終了と休憩の終了の遅い方。位置 1 なら 今の1番の開始と、その前の休憩の終了の遅い方）
                        //   'HH:MM:SS' の文字列は、そのまま max で時刻の早い遅いを比べられる
                        $before = array_filter([$position > 1 ? $near['end_time'] : $near['start_time'], $breakEnd === false ? null : $breakEnd], static fn($t) => $t !== null);
                        $nearLen = time_to_sec($near['end_time']) !== null && time_to_sec($near['start_time']) !== null
                            ? time_to_sec($near['end_time']) - time_to_sec($near['start_time']) : null; // 隣の持ち時間（秒）
                        if ($before && $nearLen !== null && $nearLen > 0) {
                            $newStart = max($before);
                            $newEnd = shift_time_by($newStart, $nearLen);
                            if ($newEnd === false) {
                                throw new RuntimeException('日付をまたぐので追加できません');
                            }
                        }
                    }
                }
                // 開始と終了が決まったら、後ろのバンド・休憩をその持ち時間の分だけ繰り下げる（INSERT の前なので、新しいバンドは動かない）
                if ($newStart !== null && $newEnd !== null && !shift_day_times($pdo, $dayId, $position, $position, time_to_sec($newEnd) - time_to_sec($newStart))) {
                    throw new RuntimeException('日付をまたぐので追加できません'); // 下の catch で取り消して、フォームに戻す
                }
                shift_breaks_for_insert($pdo, $dayId, $position); // 休憩の「どのバンドの後か」も後ろへ送る（INSERT の前）
                $values[3] = $newStart; // $values の並びは start_time, end_time が 4・5 番目
                $values[4] = $newEnd;
                // 出演順は UNIQUE なので、いったん最後尾に入れてから renumber_bands で正しい位置に動かす
                $pdo->prepare('INSERT INTO band (artist_id, name, song_count, start_time, end_time, note, youtube_url, needs_check, live_day_id, play_order)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')->execute([...$values, $dayId, next_play_order($pdo, $dayId)]);
                $bandId = (int)$pdo->lastInsertId();
                $pdo->prepare('UPDATE band SET is_omnibus = ? WHERE band_id = ?')->execute([(int)$omnibus, $bandId]);
                change_created($pdo, $op, 'band', $bandId);
            } else {
                change_capture($pdo, $op, 'band', $bandId);
                if ($omnibus && !$wasOmnibus) {
                    make_band_omnibus($pdo, $bandId); // UPDATE より先: 今のコピー元を曲に書き込んでから外す
                } elseif (!$omnibus && $wasOmnibus) {
                    // セットリスト編集で外したときと同じ: 曲ごとのアーティストを消して、全曲バンドと同じにする
                    $pdo->prepare('UPDATE song SET artist_id = NULL WHERE band_id = ?')->execute([$bandId]);
                    $pdo->prepare('UPDATE band SET is_omnibus = 0 WHERE band_id = ?')->execute([$bandId]);
                }
                $pdo->prepare('UPDATE band SET artist_id = ?, name = ?, song_count = ?, start_time = ?, end_time = ?, note = ?, youtube_url = ?, needs_check = ?
                    WHERE band_id = ?')->execute([...$values, $bandId]);
            }
            // 差分だけ更新（全部消すと曲ごとの演奏記録が CASCADE で消えるため。sync_band_members の説明参照）
            sync_band_members($pdo, $index, $bandId, $rows);
            save_check_members($pdo, $bandId, $flag, $checkWho); // メンバーを入れ替えた後に（外した人は入らない）
            $pdo->prepare('DELETE FROM band_video WHERE band_id = ?')->execute([$bandId]);
            $addVideo = $pdo->prepare('INSERT INTO band_video (band_id, sort_order, url) VALUES (?, ?, ?)');
            foreach ($ytExtras as $i => $u) {
                $addVideo->execute([$bandId, $i + 1, $u]);
            }
            drive_save_files($pdo, $bandId, $driveNext); // ドライブのファイル（変更前は change_capture で履歴に残っている）
            drive_save_kind($pdo, $bandId, $driveKinds); // 画面に出したファイルだけ（今回足したものは初期値のまま）
            // タイトルは今回残したファイルの分だけ（外したファイルや、改造されたリクエストの ID は UPDATE が0件で終わる）
            drive_save_titles($pdo, $bandId, array_intersect_key($driveTitles, array_flip(array_column($driveNext, 'file_id'))));
            renumber_bands($pdo, $dayId, $bandId, $isNew ? $position : $order);
            if ($isNew) {
                sync_day_total_bands($pdo, $dayId); // バンドが増えて総バンド数を超えたら追いつかせる
            }
            $removeFiles = $isNew ? [] : attach_remove($pdo, 'band', $bandId, $removeIds);
            attach_add($pdo, 'band', $bandId, $uploads, (int)current_user()['user_id'], $newFiles);
            // ミックス MP3: タイトルを直し（このバンドの分だけ）、外す・足す
            $setTitle = $pdo->prepare('UPDATE band_audio SET title = ? WHERE image_id = ? AND band_id = ?');
            $setVideo = $pdo->prepare('UPDATE band_audio SET video_id = ? WHERE image_id = ? AND band_id = ?');
            foreach ($audios as $a) {
                $t = $audioTitles[$a['image_id']] ?? null;
                if ($t !== null) {
                    $setTitle->execute([mb_substr(trim(mb_scrub($t)), 0, 100), $a['image_id'], $bandId]);
                }
                $k = $audioKinds[(int)$a['image_id']];
                $setVideo->execute([str_starts_with($k, 'y:') ? substr($k, 2) : null, $a['image_id'], $bandId]);
            }
            $removeFiles = array_merge($removeFiles, $isNew ? [] : attach_remove($pdo, 'band_audio', $bandId, $audioRemoveIds));
            $delChapters = $pdo->prepare('DELETE FROM band_audio_chapter WHERE band_id = ? AND audio_key = ?'); // 外した MP3 のチャプターも消す
            foreach ($isNew ? [] : $audioRemoveIds as $aid) {
                $delChapters->execute([$bandId, 'a:' . $aid]);
            }
            attach_add($pdo, 'band_audio', $bandId, $audioUploads, null, $newFiles);
            audio_chapters_to_video($pdo, $bandId); // 区分を YouTube にした音源のチャプターを動画と共有する
            $pdo->commit();
            array_map('live_image_trash', $removeFiles);
        } catch (RuntimeException $e) { // 画像のエラー（形式・大きさなど）。保存ごと取り消して、入力を表示し直す
            $pdo->rollBack();
            array_map('live_image_unlink', $newFiles);
            if ($isNew) {
                $bandId = 0;
            }
            $errors[] = $e->getMessage();
        } catch (Throwable $e) {
            $pdo->rollBack();
            array_map('live_image_unlink', $newFiles);
            throw $e;
        }
    }
    if (!$errors) {
        flash('「' . $name . '」を' . ($isNew ? '追加' : '更新') . 'しました');
        // YouTube のリンクを新しく入れて、セトリがまだ空なら、概要欄の曲名を確認する画面へ（読み取れなければ songs_edit がバンドへ戻す）
        if ($youtube !== '' && $youtube !== (string)($band['youtube_url'] ?? '') && youtube_video_id($youtube) !== null) {
            $st = $pdo->prepare('SELECT COUNT(*) FROM song WHERE band_id = ?');
            $st->execute([$bandId]);
            if ((int)$st->fetchColumn() === 0) {
                redirect('songs_edit?band=' . $bandId . '&from_yt=1');
            }
        }
        redirect((($_POST['next'] ?? '') === 'setlist' ? 'songs_edit?band=' : 'band?id=') . $bandId);
    }
    // エラーのときは入力した値をそのまま表示し直す
    $band = array_merge($band, ['name' => $name, 'artist_name' => $artistName, 'song_count' => $songs, 'note' => $note, 'youtube_url' => $youtube, 'needs_check' => $flag,
        'play_order' => $order, 'start_time' => $start, 'end_time' => $end, 'is_omnibus' => (int)$omnibus]);
    $members = $picked;
} elseif ($isNew) {
    $members = array_map(static fn($i) => ['name' => '', 'choice' => (string)$i], [1, 2, 3, 4]); // Vo Gt Ba Dr の空欄
} else {
    // 同じ人の2つ目の行は、1つ目の行の「2つ目の楽器」欄にまとめる（3つ目以降は別の行のまま）
    $members = [];
    $firstOf = []; // 名前 => $members の番号
    foreach (merge_vocal_roles($editableRows) as $m) {
        $k = $firstOf[$m['name']] ?? null;
        if ($k !== null && !isset($members[$k]['choice2']) && !$m['cho']) {
            $members[$k]['choice2'] = $m['choice'];
            continue;
        }
        $firstOf[$m['name']] ??= count($members);
        $members[] = $m;
    }
}
if (!$members) {
    $members[] = ['name' => '', 'choice' => '2']; // メンバー0人でも1行は出す（「＋ 行を追加」は最後の行をコピーして作るので）
}
$allNames = member_name_choices($pdo); // 名前の入力候補 [名前 => ふりがな]（lib/repository.php）
$allArtists = $pdo->query('SELECT name FROM artist ORDER BY name')->fetchAll(PDO::FETCH_COLUMN);
$allBandNames = band_name_choices($pdo); // バンド名の入力候補（新しい順。lib/repository.php）

// ---------- ライブの YouTube がプレイリストなら、その動画から選べるプルダウンを出す ----------
//   後からバンドを追加したとき、URL を手で探して貼らなくて済むように。
//   並び: 候補（タイトルにバンド名が入っている）→ まだどのバンドにも入っていない動画 → ほかのバンドに入っている動画
//   プルダウンは選ぶと URL 欄に入れるだけ（assets/app.js）。保存するのは今までどおり URL 欄
$ytVideos = [];     // video_id => タイトル（プレイリストの順）
$ytError = null;    // 読めなかった理由（プルダウンの代わりに出す）
$ytCandidates = []; // 候補の video_id
$ytTaken = [];      // video_id => その動画が入っているほかのバンドの名前
$liveLinks = live_video_urls($pdo, [['live_id' => $band['live_id'], 'youtube_url' => $band['live_youtube_url']]])[(int)$band['live_id']] ?? [];
if ($liveLinks) {
    try {
        $ytVideos = youtube_playlists_videos($liveLinks);
    } catch (RuntimeException $e) {
        $ytError = $e->getMessage();
    }
}
if ($ytVideos) {
    $st = $pdo->prepare('SELECT b.name, b.youtube_url FROM band b JOIN live_day d ON d.live_day_id = b.live_day_id
        WHERE d.live_id = ? AND b.band_id <> ? AND b.youtube_url IS NOT NULL');
    $st->execute([(int)$band['live_id'], (int)$band['band_id']]);
    foreach ($st as $r) {
        $vid = youtube_video_id((string)$r['youtube_url']);
        if ($vid !== null) {
            $ytTaken[$vid] = $r['name'];
        }
    }
    // 名前が入っているとき（既存のバンド・保存に失敗して戻ったとき）だけ、タイトルにバンド名が入っている動画を候補にする
    //   探す名前は live_youtube.php と同じ: バンド名・アーティスト名・アーティストの別称
    if ($band['name'] !== '') {
        $names = [];
        if ($band['artist_name'] !== '' && $band['artist_name'] !== null) {
            $names[] = (string)$band['artist_name'];
            $st = $pdo->prepare('SELECT al.name FROM artist_alias al JOIN artist a ON a.artist_id = al.artist_id WHERE a.name = ?');
            $st->execute([$band['artist_name']]);
            array_push($names, ...$st->fetchAll(PDO::FETCH_COLUMN));
        }
        $list = [];
        foreach ($ytVideos as $vid => $title) {
            $list[] = ['video_id' => $vid, 'title' => $title];
        }
        $ytCandidates = youtube_match_bands($list, [0 => ['name' => $band['name'], 'names' => $names]])['bands'][0] ?? [];
    }
}
// n 番目の URL 欄の動画（プレイリストにあるものだけ）。n 番目の選択欄をその動画を選んだ状態で出す。最後のプレイリストの動画まで欄を出す（最低1つ）
$ytPicks = array_map(static fn($u) => isset($ytVideos[$v = (string)youtube_video_id((string)$u)]) ? $v : null, [$band['youtube_url'], ...$ytExtras]);
while (count($ytPicks) > 1 && end($ytPicks) === null) {
    array_pop($ytPicks);
}
$ytPicks = $ytPicks ?: [null];
// 音源の区分のセレクト（ドライブの音源・MP3 の行）。動画が2本以上なら「YouTube 1」「YouTube 2」
$kindVids = array_values(array_filter(array_map(static fn($u) => youtube_video_id((string)$u), [$band['youtube_url'], ...$ytExtras])));
$kindSelect = static function (string $name, string $label, string $value, bool $none, bool $audio) use ($kindVids): string {
    $opts = ($none ? ['' => 'なし'] : []) + ['mix' => 'MIX'];
    foreach ($audio ? $kindVids : [] as $i => $vid) {
        $opts['y:' . $vid] = count($kindVids) > 1 ? 'YouTube ' . ($i + 1) : 'YouTube';
    }
    $html = '<select class="drive-edit__kind" name="' . h($name) . '" aria-label="' . h($label) . '">';
    foreach ($opts as $v => $t) {
        $html .= '<option value="' . h($v) . '"' . ($v === $value ? ' selected' : '') . '>' . h($t) . '</option>';
    }
    return $html . '</select>';
};
/** プルダウンの1行。value は URL（こちらで組み立てる）、表示はタイトル */
$ytOption = static fn(string $vid, string $label, ?string $sel) => '<option value="' . h(youtube_watch_url($vid)) . '"'
    . ($vid === $sel ? ' selected' : '') . '>' . h($label) . '</option>';

render_header($isNew ? 'バンドを追加' : 'バンドを編集', 'lives');
?>
<nav class="crumbs"><a href="<?= h($liveUrl) ?>"><?= h($band['live_name']) ?></a><span>/</span><?= h($band['label']) ?></nav>
<h1 class="display display--sm"><?= $isNew ? 'バンドを追加' : 'バンドを編集' ?></h1>
<?php foreach ($errors as $e): ?><div class="flash flash--error"><?= h($e) ?></div><?php endforeach; ?>

<form method="post" enctype="multipart/form-data" class="card form-card" id="band-form"<?= unsaved_attr() ?>>
    <?= csrf_field() ?>
    <input type="hidden" name="band_id" value="<?= (int)$band['band_id'] ?>">
    <input type="hidden" name="day_id" value="<?= $dayId ?>">
    <div class="form-grid">
        <label class="field field--wide"><span>バンド名（タイムテーブルの表記）</span><input name="name" value="<?= h($band['name']) ?>" data-suggest-list="band-names" autocomplete="off" maxlength="100" required <?= $isNew ? 'autofocus' : '' ?>></label>
        <!-- オムニバスはコピー元アーティストを持たないので、空欄で入力できなくする（JS: setupBandOmnibus） -->
        <label class="field field--wide"><span>コピー元アーティスト</span><input name="artist" value="<?= h($band['is_omnibus'] ?? 0 ? '' : $band['artist_name']) ?>" data-suggest-list="artists" autocomplete="off" maxlength="100"<?= !empty($band['is_omnibus']) ? ' disabled placeholder="オムニバス"' : '' ?>></label>
        <label class="check field--wide"><input type="checkbox" name="omnibus" value="1" data-band-omnibus<?= !empty($band['is_omnibus']) ? ' checked' : '' ?>> オムニバス</label>
        <label class="field"><span>出演順</span><input type="number" min="1" name="play_order" value="<?= h($band['play_order']) ?>" required></label>
        <label class="field"><span>曲数</span><input type="number" min="0" max="255" name="song_count" value="<?= h($band['song_count']) ?>"></label>
        <label class="field"><span>開始</span><input type="time" step="300" name="start_time" value="<?= h(fmt_time($band['start_time'])) ?>"></label>
        <label class="field"><span>終了</span><input type="time" step="300" name="end_time" value="<?= h(fmt_time($band['end_time'])) ?>"></label>
        <label class="field field--wide"><span>メモ</span><input autocomplete="off" name="note" value="<?= h($band['note']) ?>" maxlength="255"></label>
        <div class="field field--wide"><span>ファイルの追加・削除</span><?= attach_field_html('band', $images) ?></div>
        <?php if ($audios): ?><!-- 追加は「ファイルの追加」から（.mp3 はここに入る）。ここは名前の変更・外すだけ -->
        <div class="field field--wide"><span>MP3</span>
                <!-- 1行 = 1ファイル: タイトルの入力欄・✕（押すと外すにチェック → 行が薄くなる）。ドライブのファイルと同じ見た目 -->
                <ul class="drive-edit">
                    <?php foreach ($audios as $a): $aid = (int)$a['image_id']; ?>
                        <li>
                            <?= icon('audio_file', 'file-icon file-icon--audio') ?>
                            <input type="text" name="audio_title[<?= $aid ?>]" value="<?= h($audioTitles[$aid] ?? $a['title']) ?>" maxlength="100" aria-label="タイトル" autocomplete="off">
                            <?= $kindSelect("audio_kind[$aid]", '区分', $audioKinds[$aid] ?? ($a['video_id'] !== null ? 'y:' . $a['video_id'] : 'mix'), false, true) ?>
                            <label class="drive-edit__remove" title="外す"><input type="checkbox" name="audio_remove[]" value="<?= $aid ?>" hidden<?= in_array($aid, $audioRemoveIds ?? [], true) ? ' checked' : '' ?>><?= icon('close') ?></label>
                        </li>
                    <?php endforeach; ?>
                </ul>
        </div>
        <?php endif; ?>
        <div class="field field--wide"><span>YouTube のリンク（任意）</span><span class="field__hint"><a href="live_edit?id=<?= (int)$band['live_id'] ?>">ライブを編集</a>からプレイリストを追加すると各バンドのリンクを一括で登録できます</span>
            <!-- ＋ で下に欄を足す（app_ui.js の data-yt-add）。空欄のまま保存すると消える -->
            <div class="yt-urls" data-yt-urls>
                <input autocomplete="off" type="url" name="youtube_url" value="<?= h($band['youtube_url']) ?>" maxlength="500" placeholder="https://www.youtube.com/watch?v=…" inputmode="url" aria-label="YouTube のリンク">
                <button type="button" class="btn btn--ghost btn--sm" data-yt-add aria-label="リンクを追加" title="リンクを追加"<?= count($ytExtras) >= 9 ? ' hidden' : '' ?>><?= icon('add') ?></button>
                <?php foreach ($ytExtras as $u): ?><input autocomplete="off" type="url" name="youtube_extra[]" value="<?= h($u) ?>" maxlength="500" inputmode="url" aria-label="YouTube のリンク"><?php endforeach; ?>
            </div>
        </div>
        <?php if ($ytUploads): ?>
            <div class="field field--wide"><span>フォームから送った動画</span>
                <ul class="yt-uploads">
                    <?php foreach ($ytUploads as $v): ?>
                        <li data-yt-upload="<?= h($v['video_id']) ?>">
                            <span class="yt-uploads__title" data-yt-upload-title><?= h($v['title']) ?></span>
                            <span class="tag" data-yt-upload-pending<?= $v['pending'] ? '' : ' hidden' ?>>反映待ち</span>
                            <button type="button" class="btn btn--ghost btn--sm" data-yt-edit="<?= h($v['video_id']) ?>" data-title="<?= h($v['title']) ?>" data-desc="<?= h($v['description']) ?>" aria-label="動画を編集" title="動画を編集"><?= icon('edit') ?></button>
                        </li>
                    <?php endforeach; ?>
                </ul>
            </div>
        <?php endif; ?>
        <?php if ($ytVideos): ?>
            <!-- name を付けない（送信しない）。選ぶと JS が上の URL 欄の同じ順番の欄に入れる。＋ で選択欄を下に足す（app_ui.js の data-yt-pick-add） -->
            <div class="field field--wide"><span>ライブのプレイリストから選択</span>
              <div class="yt-urls" data-yt-picks>
                <?php foreach ($ytPicks as $sel): ?>
                <select data-yt-pick aria-label="ライブのプレイリストから選択">
                    <option value="">— 動画を選択 —</option>
                    <?php if ($ytCandidates): ?>
                        <optgroup label="候補（タイトルにバンド名が入っている）">
                            <?php foreach ($ytCandidates as $vid): ?><?= $ytOption($vid, $ytVideos[$vid], $sel) ?><?php endforeach; ?>
                        </optgroup>
                    <?php endif; ?>
                    <optgroup label="まだどのバンドにも入っていない動画">
                        <?php foreach ($ytVideos as $vid => $title): if (in_array($vid, $ytCandidates, true) || isset($ytTaken[$vid])) continue; ?><?= $ytOption($vid, $title, $sel) ?><?php endforeach; ?>
                    </optgroup>
                    <optgroup label="ほかのバンドに入っている動画" class="is-muted">
                        <?php foreach ($ytVideos as $vid => $title): if (in_array($vid, $ytCandidates, true) || !isset($ytTaken[$vid])) continue; ?><?= $ytOption($vid, $title . ' — ' . $ytTaken[$vid], $sel) ?><?php endforeach; ?>
                    </optgroup>
                </select>
                <?php endforeach; ?>
                <button type="button" class="btn btn--ghost btn--sm" data-yt-pick-add aria-label="動画を追加" title="動画を追加"<?= count($ytPicks) >= 10 ? ' hidden' : '' ?>><?= icon('add') ?></button>
              </div>
            </div>
        <?php elseif ($ytError !== null): ?>
            <p class="field--wide muted small">ライブのプレイリストを読めなかったので、動画から選べません（<?= h($ytError) ?>）。リンクを直接貼ってください。</p>
        <?php endif; ?>
        <!-- ドライブのファイル: 紐付け済みは押すと ✕（外す）にチェック。追加はファイルの共有リンクを1行に1つ。
             まとめて入れるならライブを編集 → フォルダを貼ってサブフォルダごと割り当て（live_drive.php） -->
        <div class="field field--wide"><span>ドライブのファイル</span>
            <?php if ($driveFiles): ?>
                <!-- 1行 = 1ファイル: 種類のアイコン・タイトルの入力欄（空欄ならファイル名）・✕（押すと外すにチェック → 行が薄くなる） -->
                <ul class="drive-edit">
                    <?php foreach ($driveFiles as $f): $fid = (string)$f['file_id']; ?>
                        <li>
                            <?= drive_type_icon((string)$f['mime_type']) ?>
                            <input type="text" name="drive_title[<?= h($fid) ?>]" value="<?= h($driveTitles[$fid] ?? $f['title'] ?? '') ?>" maxlength="100"
                                placeholder="<?= h(drive_strip_ext((string)$f['name'])) ?>" aria-label="「<?= h($f['name']) ?>」のタイトル" autocomplete="off">
                            <?= $kindSelect("drive_kind[$fid]", '区分', $driveKinds[$fid] ?? ($f['video_id'] !== null ? 'y:' . $f['video_id'] : ($f['is_mix'] ? 'mix' : '')), true, str_starts_with((string)$f['mime_type'], 'audio/')) ?>
                            <label class="drive-edit__remove" title="外す"><input type="checkbox" name="drive_remove[]" value="<?= h($fid) ?>" hidden<?= in_array($fid, $driveRemove ?? [], true) ? ' checked' : '' ?>><?= icon('close') ?></label>
                        </li>
                    <?php endforeach; ?>
                </ul>
            <?php endif; ?>
            <textarea name="drive_add" rows="2" placeholder="https://drive.google.com/file/d/…" aria-label="ドライブのリンクを追加（1行に1つ）"><?= h($driveAdd ?? '') ?></textarea>
        </div>
    </div>
    <?= render_suggest_datalist('band-names', $allBandNames) ?>
    <datalist id="artists"><?php foreach ($allArtists as $n): ?><option value="<?= h($n) ?>"><?php endforeach; ?></datalist>

    <?php
    // メンバーの一覧（見るだけ）。編集は ✎ で開くシート（#member-sheet）で。閉じると JS（setupMemberSheet）が入力欄から一覧を作り直す
    $memberItem = static fn(array $m, bool $locked = false): string => '<li' . ($locked ? ' data-member-locked' : '') . '>'
        . choice_badge((string)$m['choice'], !empty($m['cho']))
        . (($m['choice2'] ?? '') !== '' ? choice_badge((string)$m['choice2']) : '')
        . '<span>' . h($m['name']) . '</span></li>';
    $namedMembers = array_filter($members, static fn($m) => $m['name'] !== '');
    ?>
    <h2 class="section-title section-title--tool">メンバー<button type="button" class="icon-btn icon-btn--sm" data-sheet-open="member-sheet" aria-label="メンバーを編集" title="メンバーを編集"><?= icon('edit') ?></button></h2>
    <ul class="member-summary" data-member-summary>
        <?php foreach ($lockedMembers as $m) echo $memberItem($m, true); ?>
        <?php foreach ($namedMembers as $m) echo $memberItem($m); ?>
    </ul>
    <p class="muted small" data-member-empty<?= $lockedMembers || $namedMembers ? ' hidden' : '' ?>>未登録</p>
    <?php // 楽器ラベルの見本（見えない）。一覧・シートのラベルと、ラベルを押したときの選択肢はここから複製する（JS: setupMemberSheet）。並びは楽器のプルダウンと同じ ?>
    <?php // data-group: 選択肢を種類ごとの行に分ける（vo = ボーカルと兼任 / band = Gt Ba Dr Key / other = Cho・そのほか）。data-short / data-also で Vo/Gt の真下に Gt を置く。Vo と兼任は1つ目の楽器だけ ?>
    <div hidden data-member-palette>
        <?php foreach (instruments() as $ins): $iid = (string)$ins['instrument_id'];
            $group = $ins['short_name'] === 'Vo' ? 'vo' : (in_array($ins['short_name'], ['Gt', 'Ba', 'Dr', 'Key'], true) ? 'band' : 'other'); ?>
            <span data-choice="<?= h($iid) ?>" data-group="<?= $group ?>" data-short="<?= h($ins['short_name']) ?>"<?= $group === 'vo' ? ' data-main-only' : '' ?>><?= choice_badge($iid) ?></span>
            <?php if (chorus_allowed($iid)): // コーラスありのときの「Gt/Cho」（選択肢には出さない） ?>
                <span data-choice="<?= h($iid) ?>+cho" data-no-pick><?= choice_badge($iid, true) ?></span>
            <?php endif; ?>
            <?php if ($ins['short_name'] === 'Vo'): foreach (VOCAL_ROLES as $key => $role): if ($role['also'] !== null): ?>
                <span data-choice="vo:<?= h($key) ?>" data-group="vo" data-also="<?= h($role['also']) ?>" data-main-only><?= choice_badge("vo:$key") ?></span>
            <?php endif; endforeach; endif; ?>
        <?php endforeach; ?>
    </div>
    <!-- 🚩 楽器の確認待ち（取り込み・タイムテーブル編集と同じ部品）。付けるとバンドページ・メンバーのトップで知らせる。
         いま付いているときは、確認をうながす文を一緒に出す（外して保存 = 確認した） -->
    <div class="check-flag<?= $band['needs_check'] ? ' flash flash--warn' : '' ?>">
        <?php if ($band['needs_check']): ?><span>確認依頼： <?= h(implode(' / ', check_reason_labels((int)$band['needs_check']))) ?>。確認できたらフラッグを外して保存してください。</span><?php endif; ?>
        <?= check_picker('chk', (int)$band['needs_check'], $checkCandidates, $checkWho, '確認をメンバーにお願いする', $checkVocals) ?>
    </div>
    <?php // シートはフォームの中に置く（中の入力欄も一緒に送信される）。入れ子の form は作れないので、閉じるボタンは type=button ?>
    <dialog class="modal modal--sheet member-sheet" id="member-sheet" aria-labelledby="member-sheet-title" data-member-sheet>
        <div class="modal__body"><div class="sheet__head">
            <h3 class="modal__title" id="member-sheet-title">メンバー</h3>
            <button type="button" class="icon-btn icon-btn--sm" data-member-sheet-close aria-label="閉じる" title="閉じる"><?= icon('close') ?></button>
        </div>
        <p class="muted small">サポートメンバーを含めて出演者を全員登録してください。<br>セットリストを登録すると曲ごとの楽器の持ち替えも記録できます。</p>
        <?php if ($lockedMembers): ?>
            <!-- セトリに出ている人: 楽器はセトリから自動で決まるので、ここでは見るだけ（disabled なので送信もされない） -->
            <!-- ⚠ のポップアップの中身（JS が複製して出す。ここ自体は hidden で見えない） -->
            <div id="lock-tip" hidden data-tip-body>セットリストが登録されているので、ここでは編集できません。<a class="tip-link" href="songs_edit?band=<?= (int)$band['band_id'] ?>" data-leave-check="band-form">セットリスト編集画面</a>で編集してください。</div>
            <p class="muted small">セットリストに出ている人の楽器は、セットリストの内容から自動で設定されます。変更する場合は<a href="songs_edit?band=<?= (int)$band['band_id'] ?>">セットリストを編集</a>してください。</p>
            <div class="member-rows">
                <?php foreach ($lockedMembers as $m): ?>
                    <div class="member-row-edit member-row-edit--locked">
                        <span class="member-row-edit__label"><?= choice_badge($m['choice'], (bool)$m['cho']) ?></span>
                        <input autocomplete="off" value="<?= h($m['name']) ?>" disabled aria-label="名前" class="name-input">
                        <!-- ⚠ マウスを乗せる・押すと、上の #lock-tip（リンク付き）をポップアップで出す（assets/app_ui.js の setupTip） -->
                        <button type="button" class="lock-warn" data-tip data-tip-from="#lock-tip" aria-label="編集できない理由を見る"><?= icon('warning') ?></button>
                    </div>
                <?php endforeach; ?>
            </div>
        <?php endif; ?>
        <div class="member-rows" data-rows>
            <?php foreach ($members as $m): ?>
                <div class="member-row-edit">
                    <!-- 楽器ラベル / 名前 / コーラスあり / ✕。ラベルを押すと、下に楽器のラベルが並ぶ（[data-inst-pick]。中身は JS が見本から作る）。
                         選んだ値は見えないプルダウンに入れて送る（Cho のトグルが見る楽器欄 = 行の最初の select） -->
                    <button type="button" class="member-row-edit__label" data-inst-label aria-label="楽器を選ぶ" title="楽器を選ぶ" aria-expanded="false"><?= choice_badge($m['choice'], !empty($m['cho'])) ?><?= ($m['choice2'] ?? '') !== '' ? choice_badge($m['choice2']) : '' ?></button>
                    <input name="m_name[]" value="<?= h($m['name']) ?>" data-suggest-list="member-names" autocomplete="off" placeholder="名前" aria-label="名前" class="name-input" data-name-cell>
                    <?= chorus_toggle('m_cho[]', $m['cho'] ?? false, $m['choice']) ?>
                    <button type="button" class="btn btn--ghost btn--sm" data-remove-row aria-label="この行を削除" title="この行を削除"><?= icon('close') ?></button>
                    <select name="m_inst[]" hidden data-native aria-label="楽器"><?= instrument_choice_options($m['choice']) ?></select>
                    <select name="m_inst2[]" hidden data-native aria-label="2つ目の楽器" data-inst2><option value=""></option><?= instrument_choice_options($m['choice2'] ?? '') ?></select>
                    <div class="inst-pick" data-inst-pick hidden></div>
                </div>
            <?php endforeach; ?>
        </div>
        <button type="button" class="btn btn--ghost btn--sm" data-add-row>＋ メンバーを追加</button>
        </div>
    </dialog>
    <?= render_suggest_datalist('member-names', array_keys($allNames), $allNames) ?>

    <div class="form-actions">
        <a class="btn btn--ghost" href="<?= h($backUrl) ?>">キャンセル</a>
        <button class="btn btn--primary" type="submit"><?= $isNew ? '追加する' : '保存する' ?></button>
        <?php // 保存してからセットリスト編集へ。Enter で送ったときは「保存する」になるよう後ろに置き、見た目だけ先頭に出す ?>
        <?php if (!$isNew): ?><button class="btn btn--ghost form-actions__first" type="submit" name="next" value="setlist">セットリストを編集</button><?php endif; ?>
    </div>
</form>

<?php if (!$isNew && is_admin()): ?>
    <!-- 削除は別フォーム（保存フォームの中に入れると、Enter キーで誤って削除が送られることがある） -->
    <form method="post" class="danger-zone" data-confirm="「<?= h($band['name']) ?>」を削除します。メンバーの出演記録も消えます。よろしいですか？">
        <?= csrf_field() ?>
        <input type="hidden" name="band_id" value="<?= (int)$band['band_id'] ?>">
        <input type="hidden" name="action" value="delete">
        <button class="btn btn--ghost btn--danger btn--sm" type="submit">このバンドを削除</button>
    </form>
<?php endif; ?>
<?php if ($ytUploads): ?>
<!-- 動画のタイトル・概要欄・サムネイル。バンドの保存とは別に、ここだけで保存する（api_yt_video.php）。YouTube には30分以内に反映 -->
<dialog class="modal" data-yt-edit-dialog aria-labelledby="yt-edit-title">
    <form class="modal__body" data-yt-edit-form>
        <h3 id="yt-edit-title" class="modal__title">動画を編集</h3>
        <input type="hidden" name="video_id">
        <label class="field"><span>タイトル</span><input name="title" maxlength="100" required autocomplete="off"></label>
        <label class="field"><span>概要欄</span><textarea name="description" rows="6"></textarea></label>
        <label class="field"><span>サムネイル（任意）</span><input type="file" name="thumb" accept="image/*"></label>
        <div class="flash flash--error" data-yt-edit-error hidden></div>
        <div class="form-actions">
            <button type="button" class="btn btn--ghost" data-yt-edit-cancel>キャンセル</button>
            <button type="submit" class="btn btn--primary">保存する</button>
        </div>
    </form>
</dialog>
<script>
(() => {
  const dialog = document.querySelector('[data-yt-edit-dialog]');
  const form = dialog.querySelector('form');
  const error = dialog.querySelector('[data-yt-edit-error]');
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-yt-edit]');
    if (!btn) return;
    form.reset();
    form.elements.video_id.value = btn.dataset.ytEdit;
    form.elements.title.value = btn.dataset.title;
    form.elements.description.value = btn.dataset.desc;
    error.hidden = true;
    dialog.showModal();
  });
  dialog.querySelector('[data-yt-edit-cancel]').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    const res = await fetch('api_yt_video', { method: 'POST', headers: { 'X-CSRF-Token': csrfToken() }, body: new FormData(form) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    submit.disabled = false;
    if (!res?.ok || !data?.ok) {
      error.textContent = data?.error || '保存できませんでした';
      error.hidden = false;
      return;
    }
    const row = document.querySelector(`[data-yt-upload="${form.elements.video_id.value}"]`);
    row.querySelector('[data-yt-upload-title]').textContent = data.title;
    row.querySelector('[data-yt-upload-pending]').hidden = false;
    Object.assign(row.querySelector('[data-yt-edit]').dataset, { title: data.title, desc: form.elements.description.value });
    dialog.close();
  });
})();
</script>
<?php endif; ?>
<!-- 未保存の変更があるままページを移動しようとしたときの確認（JS の setupLeaveCheck が開く） -->
<dialog class="modal" data-leave-dialog aria-labelledby="leave-title">
    <form method="dialog" class="modal__body">
        <h3 id="leave-title" class="modal__title">保存されていません</h3>
        <p class="muted small">変更が保存されていません。このまま移動すると変更は失われます。よろしいですか？</p>
        <div class="form-actions">
            <button type="submit" class="btn btn--ghost" value="cancel">戻る</button>
            <button type="submit" class="btn btn--primary" value="leave">移動する</button>
        </div>
    </form>
</dialog>
<?php render_footer();
