<?php
/**
 * =====================================================================
 *  history.php — 変更履歴と「元に戻す」（画面は ../history.php。migrations/028）
 * =====================================================================
 *  しくみ:
 *    ・保存ボタン1回 = change_op 1行（誰が・いつ・何をしたか）
 *    ・その操作で変わるもの（ライブ / 日程 / バンド）の「変更前の状態」を change_unit に1つずつ保存する
 *      変更前は無かった（その操作で作られた）ものは snapshot = NULL
 *    ・「元に戻す」は、その op の unit を全部「変更前の状態」に戻す。戻す前の状態も新しい op として残すので、戻したこともまた戻せる
 *
 *  使い方（各ページの保存処理。必ずトランザクションの中で、変更する「前」に呼ぶ）:
 *      $op = change_begin($pdo, 'band_edit', '「King Gnu」を更新', $liveId);
 *      change_capture($pdo, $op, 'band', $bandId);   // ← ここで今の状態を保存
 *      ...UPDATE / DELETE...
 *    新しく作ったものは、作った「後」に change_created($pdo, $op, 'band', $newId)
 *    失敗してロールバックすると、履歴も一緒に取り消される（同じトランザクションなので）
 * =====================================================================
 */
declare(strict_types=1);
require_once __DIR__ . '/repository.php';
require_once __DIR__ . '/history_master.php'; // 係・会場・楽器・アーティスト（1行で決まるマスター）
require_once __DIR__ . '/live_image.php'; // 削除したファイルを trash から戻す

/** 操作の種類 → 画面に出す名前 */
const CHANGE_ACTIONS = [
    'band_add'    => 'バンド追加',
    'band_edit'   => 'バンド編集',
    'band_delete' => 'バンド削除',
    'setlist'     => 'セットリスト編集',
    'flag_check'  => '確認済み',
    'timetable'   => 'タイムテーブル編集',
    'youtube'     => 'YouTube のリンク',
    'drive'       => 'ドライブのファイル',
    'live_add'    => 'ライブ追加',
    'live_edit'   => 'ライブ編集',
    'live_merge'  => 'ライブ統合',
    'day_delete'  => '日程削除',
    'day_rename'  => '日程名の変更',
    'import'      => '取り込み',
    'restore'     => '元に戻す',
    'role_edit'       => '係の編集',
    'venue_edit'      => '会場の編集',
    'instrument_edit' => '楽器の編集',
    'artist_edit'     => 'アーティストの編集',
    'member_edit'     => 'メンバーの編集',
    'eat_review_edit' => '飲食店の口コミ',
    'account_edit'        => 'アカウントの管理',
    'song_catalog_edit'   => '曲カタログ',
    'sheet_template_edit' => '型紙の編集',
    'board_category_edit' => '掲示板のカテゴリ',
    'board_thread_edit'   => 'スレッドの削除',
    'board_post_edit'     => '書き込みの削除',
    'notice_edit' => 'お知らせの削除',
    'special_edit' => 'スペシャルコンテンツの削除',
    'comment_edit' => 'コメントの削除',
    'song_part_edit' => 'TAB のパートの削除',
    'song_meta_edit' => 'TAB のメモの削除',
    'song_link_edit' => 'リンクの削除',
    'img_live_edit' => '画像の削除',
    'img_notice_edit' => '画像の削除',
    'img_band_edit' => '画像の削除',
    'img_band_audio_edit' => '音源の削除',
    'img_venue_edit' => '画像の削除',
    'img_song_tab_edit' => '画像の削除',
    'img_song_meta_edit' => '画像の削除',
];

/** 履歴を残す日数。これより古い操作は、新しく記録するときに消す */
const CHANGE_KEEP_DAYS = 365;

/** バンドの snapshot に入れる表（どれも band_id を持つ） */
const CHANGE_BAND_CHILDREN = ['band_member', 'band_check_member', 'song', 'song_performer', 'band_like', 'check_dismiss', 'band_drive_file', 'band_video'];

/** SQL に名前を入れてよい表（ここに書いたものだけ。外から来た文字は入れない） */
const CHANGE_TABLES = ['live', 'live_video', 'live_day', 'live_break', 'band', ...CHANGE_BAND_CHILDREN,
    'artist', 'venue', 'member', 'instrument', 'user_account', 'track',
    'role', 'member_role', 'artist_alias', 'band_member', 'song_performer', 'eat_review', 'band_check_member', 'member_favorite_album',
    'song_catalog', 'sheet_template', 'sheet_template_venue', 'board_category', 'board_thread', 'board_post',
    'notice', 'notice_image', 'notice_read', 'special_content', 'special_view_year', 'comment', 'eat_place',
    'song_part', 'song_meta', 'song_meta_image', 'song_tab_image', 'song_link', 'song_link_practice', 'song_link_chapter', 'song_link_shared_mark',
    'band_image', 'band_audio', 'venue_image', 'live_image', 'venue_station', 'venue_equipment']; // マスター（history_master.php）の表は change_columns で列を引く

// =====================================================================
//  記録する
// =====================================================================

/** 操作を1つ始める（change_op を1行作る）。戻り値の op_id を change_capture などに渡す */
function change_begin(PDO $pdo, string $action, string $summary = '', ?int $liveId = null): int
{
    // 1年より古い履歴を消す（change_unit は ON DELETE CASCADE で一緒に消える）
    $pdo->exec('DELETE FROM change_op WHERE created_at < NOW() - INTERVAL ' . CHANGE_KEEP_DAYS . ' DAY');
    live_trash_purge();
    $pdo->prepare('INSERT INTO change_op (user_id, action, summary, live_id) VALUES (?, ?, ?, ?)')
        ->execute([current_user()['user_id'] ?? null, $action, mb_substr($summary, 0, 255), $liveId]);
    return (int)$pdo->lastInsertId();
}

/** 操作の説明を後から書き換える（取り込みのように、終わるまで中身が決まらないとき） */
function change_set_summary(PDO $pdo, int $op, string $summary, ?int $liveId = null): void
{
    $pdo->prepare('UPDATE change_op SET summary = ?, live_id = COALESCE(?, live_id) WHERE op_id = ?')
        ->execute([mb_substr($summary, 0, 255), $liveId, $op]);
}

/** ライブ / 日程 / バンドの「今の状態」を保存する。変更する前に呼ぶ。同じ op で2回目は何もしない（最初の状態を残す） */
function change_capture(PDO $pdo, int $op, string $type, int $id, bool $light = false): void
{
    if (change_has_unit($pdo, $op, $type, $id)) {
        return;
    }
    $snapshot = change_snapshot($pdo, $type, $id, $light);
    $pdo->prepare('INSERT INTO change_unit (op_id, unit_type, unit_id, label, snapshot) VALUES (?, ?, ?, ?, ?)')
        ->execute([$op, $type, $id, change_label($pdo, $type, $id), $snapshot === null ? null : change_encode($snapshot)]);
}

/** この操作で新しく作ったもの（変更前は無かった）を記録する。作った後に呼ぶ */
function change_created(PDO $pdo, int $op, string $type, int $id): void
{
    if (change_has_unit($pdo, $op, $type, $id)) {
        return;
    }
    $pdo->prepare('INSERT INTO change_unit (op_id, unit_type, unit_id, label, snapshot) VALUES (?, ?, ?, ?, NULL)')
        ->execute([$op, $type, $id, change_label($pdo, $type, $id)]);
}

/**
 * ライブ・バンド・会場を消すと一緒に消える添付を、同じ操作に足す。消す前に呼ぶ
 * @param string $owner live / band / venue
 * @return string[] ファイル名（確定した後で live_image_trash する）
 */
function change_capture_files(PDO $pdo, ?int $op, string $owner, int $ownerId): array
{
    $files = [];
    $types = ['live' => ['img_live'], 'band' => ['img_band', 'img_band_audio'], 'venue' => ['img_venue']][$owner];
    foreach ($types as $type) {
        $table = CHANGE_MASTERS[$type]['table']; // 表と列の名前は定数だけ
        $st = $pdo->prepare("SELECT image_id, file_name FROM `$table` WHERE `{$owner}_id` = ?");
        $st->execute([$ownerId]);
        foreach ($st->fetchAll() as $r) {
            change_master_add($pdo, $op, $type, (int)$r['image_id']);
            $files[] = $r['file_name'];
        }
    }
    return $files;
}

/** 日程と、その日程の全バンドを保存する */
function change_capture_day(PDO $pdo, int $op, int $dayId): void
{
    change_capture($pdo, $op, 'day', $dayId);
    $st = $pdo->prepare('SELECT band_id FROM band WHERE live_day_id = ?');
    $st->execute([$dayId]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $bandId) {
        change_capture($pdo, $op, 'band', (int)$bandId);
    }
}

/** ライブと、その全日程・全バンドを保存する */
function change_capture_live(PDO $pdo, int $op, int $liveId): void
{
    change_capture($pdo, $op, 'live', $liveId);
    $st = $pdo->prepare('SELECT live_day_id FROM live_day WHERE live_id = ?');
    $st->execute([$liveId]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $dayId) {
        change_capture_day($pdo, $op, (int)$dayId);
    }
}

function change_has_unit(PDO $pdo, int $op, string $type, int $id): bool
{
    $st = $pdo->prepare('SELECT 1 FROM change_unit WHERE op_id = ? AND unit_type = ? AND unit_id = ?');
    $st->execute([$op, $type, $id]);
    return (bool)$st->fetchColumn();
}

/** 今の状態を配列にする。無ければ null */
function change_snapshot(PDO $pdo, string $type, int $id, bool $light = false): ?array
{
    if (change_is_master($type)) {
        return change_master_snapshot($pdo, $type, $id, $light);
    }
    $rows = static function (string $sql) use ($pdo, $id): array {
        $st = $pdo->prepare($sql);
        $st->execute([$id]);
        return $st->fetchAll(PDO::FETCH_ASSOC);
    };
    if ($type === 'live') {
        $live = $rows('SELECT * FROM live WHERE live_id = ?');
        return $live ? ['live' => $live[0], 'live_video' => $rows('SELECT * FROM live_video WHERE live_id = ? ORDER BY sort_order')] : null;
    }
    if ($type === 'day') {
        $day = $rows('SELECT * FROM live_day WHERE live_day_id = ?');
        return $day ? ['live_day' => $day[0], 'live_break' => $rows('SELECT * FROM live_break WHERE live_day_id = ?')] : null;
    }
    $band = $rows('SELECT * FROM band WHERE band_id = ?');
    if (!$band) {
        return null;
    }
    $data = ['band' => $band[0]];
    foreach (CHANGE_BAND_CHILDREN as $table) { // 表の名前は上の定数だけ
        $data[$table] = $rows("SELECT * FROM `$table` WHERE band_id = ?");
    }
    // バンド・曲のアーティストの行も残す。オムニバスにしたとき使われなくなったアーティストは消える
    //   （delete_artist_if_unused）ので、戻すときに作り直せるように名前ごと持っておく
    $st = $pdo->prepare('SELECT * FROM artist WHERE artist_id IN (
            SELECT artist_id FROM band WHERE band_id = ? UNION SELECT artist_id FROM song WHERE band_id = ?)');
    $st->execute([$id, $id]);
    $data['artist'] = $st->fetchAll(PDO::FETCH_ASSOC);
    return $data;
}

/** 画面に出す名前（2024年度 2月ライブ 1日目「King Gnu」）。無ければ「（削除済み）」 */
function change_label(PDO $pdo, string $type, int $id): string
{
    if (change_is_master($type)) {
        return change_master_label($pdo, $type, $id);
    }
    $sql = [
        'live' => 'SELECT l.fiscal_year, l.name AS live_name, NULL AS label, NULL AS band_name FROM live l WHERE l.live_id = ?',
        'day'  => 'SELECT l.fiscal_year, l.name AS live_name, d.label, NULL AS band_name FROM live_day d JOIN live l ON l.live_id = d.live_id WHERE d.live_day_id = ?',
        'band' => 'SELECT l.fiscal_year, l.name AS live_name, d.label, b.name AS band_name FROM band b
                   JOIN live_day d ON d.live_day_id = b.live_day_id JOIN live l ON l.live_id = d.live_id WHERE b.band_id = ?',
    ][$type];
    $st = $pdo->prepare($sql);
    $st->execute([$id]);
    $r = $st->fetch();
    if (!$r) {
        return '（削除済み）';
    }
    $text = $r['fiscal_year'] . '年度 ' . $r['live_name'] . ($r['label'] !== null ? ' ' . $r['label'] : '')
        . ($r['band_name'] !== null ? '「' . $r['band_name'] . '」' : '');
    return mb_substr($text, 0, 150);
}

/**
 * snapshot を DB に入れる文字にする。JSON を圧縮して base64（BLOB に文字コードの変換をさせないため ASCII にしておく）。
 * 圧縮の関数が無いサーバーでは JSON のまま。先頭1文字（Z / J）でどちらか分かるようにする
 */
function change_encode(array $data): string
{
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    if (function_exists('gzdeflate')) {
        $z = gzdeflate($json, 6);
        if ($z !== false) {
            return 'Z' . base64_encode($z);
        }
    }
    return 'J' . $json;
}

function change_decode(?string $blob): ?array
{
    if ($blob === null) {
        return null;
    }
    $json = ($blob[0] ?? '') === 'Z' ? gzinflate((string)base64_decode(substr($blob, 1), true)) : substr($blob, 1);
    if (!is_string($json)) {
        throw new RuntimeException('履歴の中身を読めませんでした');
    }
    return json_decode($json, true, 512, JSON_THROW_ON_ERROR);
}

// =====================================================================
//  元に戻す
// =====================================================================

/**
 * 操作 $opId の前の状態に戻す。
 *   1. 戻す前の状態を、新しい op（restore）として残す（戻したこともまた戻せる）
 *   2. その操作で作られたもの（snapshot = NULL）を消す（バンド → 日程 → ライブ）
 *   3. 変更前の状態を入れ直す（ライブ → 日程 → バンド。ID は前と同じ）
 * @return array{live_id: ?int, skipped: int} skipped = 参照先（メンバーなど）が消えていて戻せなかった行の数
 * @throws RuntimeException 戻せないとき（画面にそのまま出す文）
 */
function restore_change_op(PDO $pdo, int $opId): array
{
    $st = $pdo->prepare('SELECT * FROM change_op WHERE op_id = ?');
    $st->execute([$opId]);
    $op = $st->fetch();
    if (!$op) {
        throw new RuntimeException('その変更履歴は見つかりません（1年より前のものは消えています）');
    }
    $st = $pdo->prepare('SELECT unit_type, unit_id, snapshot FROM change_unit WHERE op_id = ?');
    $st->execute([$opId]);
    $units = ['live' => [], 'day' => [], 'band' => []]; // 種類 => [id => snapshot（null = 作られたもの）]
    foreach ($st as $u) {
        $units[$u['unit_type']][(int)$u['unit_id']] = change_decode($u['snapshot']);
    }

    foreach ($units as $type => $list) {
        if ($list && change_is_master($type) && !change_master_restorable($type)) {
            throw new RuntimeException(CHANGE_MASTERS[$type]['name'] . 'の変更は記録だけで、元に戻せません');
        }
    }

    $skipped = 0;
    $trash = [];
    $pdo->beginTransaction();
    try {
        // 1. 戻す前の状態を残す
        $new = change_begin($pdo, 'restore', '#' . $opId . '「' . (CHANGE_ACTIONS[$op['action']] ?? $op['action']) . '」を元に戻した', $op['live_id'] !== null ? (int)$op['live_id'] : null);
        //   下の 2. で消すもの（その操作で作られたもの）は中身ごと消えるので、中の日程・バンドまで残す
        //   （残さないと、この「元に戻す」をさらに戻したときに、空の日程だけが戻ってしまう）
        foreach ($units as $type => $list) {
            foreach ($list as $id => $snap) {
                if ($snap === null && $type === 'live') {
                    change_capture_live($pdo, $new, $id);
                } elseif ($snap === null && $type === 'day') {
                    change_capture_day($pdo, $new, $id);
                } else {
                    change_capture($pdo, $new, $type, $id);
                }
            }
        }

        // 2. その操作で作られたものを消す（中身は ON DELETE CASCADE で一緒に消える）
        foreach (array_reverse(array_keys(CHANGE_MASTERS)) as $mt) { // マスター（history_master.php）。付いている側を先に消す
            foreach ($units[$mt] ?? [] as $id => $snap) {
                if ($snap === null) {
                    array_push($trash, ...restore_master_created($pdo, $mt, $id));
                }
            }
        }
        foreach ($units['band'] as $id => $snap) {
            if ($snap === null) {
                $dayId = change_band_day($pdo, $id);
                $pdo->prepare('DELETE FROM band WHERE band_id = ?')->execute([$id]);
                if ($dayId !== null) {
                    renumber_bands($pdo, $dayId); // 抜けた出演順を詰める
                }
            }
        }
        foreach ($units['day'] as $id => $snap) {
            if ($snap === null) {
                $pdo->prepare('DELETE FROM live_day WHERE live_day_id = ?')->execute([$id]);
            }
        }
        foreach ($units['live'] as $id => $snap) {
            if ($snap === null) {
                $pdo->prepare('DELETE FROM live WHERE live_id = ?')->execute([$id]);
            }
        }

        // 3. 変更前の状態を入れ直す（親から順に）
        //    マスターは、全部の行を先に入れてから、付いているもの（統合で付け替わった行）を戻す
        foreach (array_keys(CHANGE_MASTERS) as $mt) {
            $masters = str_starts_with($mt, 'img_') ? [] : array_filter($units[$mt] ?? []); // 添付は下で
            foreach ($masters as $id => $snap) {
                restore_master_row($pdo, $mt, $id, $snap);
            }
            foreach ($masters as $id => $snap) {
                $skipped += restore_master_links($pdo, $mt, $id, $snap);
            }
        }
        foreach (array_filter($units['live']) as $id => $snap) {
            restore_live_row($pdo, $id, $snap['live']);
            restore_live_videos($pdo, $id, $snap);
        }
        restore_days($pdo, array_filter($units['day']));
        // バンドは元の出演順の小さい順に戻す（1組ずつ「元の位置」へ差し込むので、前から入れれば全部が元の並びになる）
        $bands = array_filter($units['band']);
        uksort($bands, static fn($a, $b) => [$bands[$a]['band']['live_day_id'], $bands[$a]['band']['play_order']]
            <=> [$bands[$b]['band']['live_day_id'], $bands[$b]['band']['play_order']]);
        foreach ($bands as $id => $snap) {
            $skipped += restore_band($pdo, $id, $snap);
        }
        // 添付（画像・音源）は持ち主を戻した後で。ファイルが保管期間を過ぎていたら、その添付だけ飛ばす
        foreach (array_keys(CHANGE_MASTERS) as $mt) {
            foreach (str_starts_with($mt, 'img_') ? array_filter($units[$mt] ?? []) : [] as $id => $snap) {
                if (!live_image_untrash($snap['row']['file_name'])) {
                    $skipped++;
                    continue;
                }
                restore_master_row($pdo, $mt, $id, $snap);
            }
        }

        $pdo->prepare('UPDATE change_op SET restored_at = NOW(), restored_by = ? WHERE op_id = ?')
            ->execute([current_user()['user_id'] ?? null, $opId]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    array_map('live_image_trash', $trash);

    // 戻した後に見せるライブ（まだあれば）
    $liveId = $op['live_id'] !== null ? (int)$op['live_id'] : null;
    if ($liveId !== null && !change_row_exists($pdo, 'live', 'live_id', $liveId)) {
        $liveId = null;
    }
    return ['live_id' => $liveId, 'skipped' => $skipped];
}

function restore_live_row(PDO $pdo, int $id, array $row): void
{
    $st = $pdo->prepare('SELECT live_id FROM live WHERE fiscal_year = ? AND name = ? AND live_id <> ?');
    $st->execute([$row['fiscal_year'], $row['name'], $id]);
    if ($st->fetchColumn()) {
        throw new RuntimeException("同じ年度・同じ名前のライブ（{$row['fiscal_year']}年度 {$row['name']}）が別にあるので戻せません。先にそのライブを統合・改名してください");
    }
    change_upsert($pdo, 'live', 'live_id', $id, $row);
}

/** ライブの2つ目以降の YouTube を入れ直す。表を足す前の履歴には無いので、そのときは触らない */
function restore_live_videos(PDO $pdo, int $id, array $snap): void
{
    if (!isset($snap['live_video'])) {
        return;
    }
    $pdo->prepare('DELETE FROM live_video WHERE live_id = ?')->execute([$id]);
    foreach ($snap['live_video'] as $v) {
        change_insert($pdo, 'live_video', $v, true);
    }
}

/** 日程をまとめて戻す。「1日目 ⇄ 2日目」の入れ替えを戻せるよう、先に全部を仮の名前（#ID）にしてから入れる */
function restore_days(PDO $pdo, array $days): void
{
    $tmp = $pdo->prepare("UPDATE live_day SET label = CONCAT('#', live_day_id) WHERE live_day_id = ?");
    foreach (array_keys($days) as $id) {
        $tmp->execute([$id]);
    }
    foreach ($days as $id => $snap) {
        $row = $snap['live_day'];
        if (!change_row_exists($pdo, 'live', 'live_id', (int)$row['live_id'])) {
            throw new RuntimeException("日程「{$row['label']}」のライブがもう無いので戻せません");
        }
        if ($row['venue_id'] !== null && !change_row_exists($pdo, 'venue', 'venue_id', (int)$row['venue_id'])) {
            $row['venue_id'] = null; // 会場が消えていたら「会場なし」で戻す
        }
        try {
            change_upsert($pdo, 'live_day', 'live_day_id', $id, $row);
        } catch (PDOException $e) {
            if ($e->getCode() !== '23000') {
                throw $e;
            }
            throw new RuntimeException("同じライブに「{$row['label']}」という日程が別にあるので戻せません");
        }
        // 休憩は日程ごとに入れ直す（break_id は新しく振る）
        $pdo->prepare('DELETE FROM live_break WHERE live_day_id = ?')->execute([$id]);
        foreach ($snap['live_break'] as $k) {
            unset($k['break_id']);
            change_insert($pdo, 'live_break', $k);
        }
    }
}

/**
 * バンドを1組、前の状態に戻す（同じ band_id で入れ直す）。
 * @return int 参照先が消えていて入れられなかった行の数
 */
function restore_band(PDO $pdo, int $id, array $snap): int
{
    $row = $snap['band'];
    $dayId = (int)$row['live_day_id'];
    if (!change_row_exists($pdo, 'live_day', 'live_day_id', $dayId)) {
        throw new RuntimeException("「{$row['name']}」の日程がもう無いので戻せません。日程を消した変更を先に元に戻してください");
    }
    $skipped = 0;

    // いいね・お知らせの ✕ は、戻した後も今の分を残す（戻す操作で、関係ない人のいいねを消さない）
    $keep = [];
    foreach (['band_like', 'check_dismiss'] as $table) {
        $st = $pdo->prepare("SELECT * FROM `$table` WHERE band_id = ?");
        $st->execute([$id]);
        $keep[$table] = $st->fetchAll(PDO::FETCH_ASSOC);
    }

    // 今のバンドを消して（中身は CASCADE で消える）、同じ ID で入れ直す。出演順はいったん最後尾 → 元の位置へ
    $oldDay = change_band_day($pdo, $id);
    $pdo->prepare('DELETE FROM band WHERE band_id = ?')->execute([$id]);
    $artistIds = restore_artists($pdo, $snap['artist'] ?? []);
    $row['artist_id'] = restore_artist_id($pdo, $row['artist_id'], $artistIds);
    $position = (int)$row['play_order'];
    $row['play_order'] = next_play_order($pdo, $dayId);
    change_insert($pdo, 'band', $row);
    renumber_bands($pdo, $dayId, $id, $position);
    if ($oldDay !== null && $oldDay !== $dayId) {
        renumber_bands($pdo, $oldDay); // 別の日程に移っていたら、そっちの出演順も詰める
    }

    // メンバー（メンバー・楽器が消えていたら飛ばす）
    $roles = []; // 入れられた "member_id:instrument_id"（曲ごとの演奏者は、これがある人だけ入れられる）
    foreach ($snap['band_member'] as $m) {
        if (!change_row_exists($pdo, 'member', 'member_id', (int)$m['member_id'])
            || !change_row_exists($pdo, 'instrument', 'instrument_id', (int)$m['instrument_id'])) {
            $skipped++;
            continue;
        }
        change_insert($pdo, 'band_member', $m);
        $roles[$m['member_id'] . ':' . $m['instrument_id']] = true;
    }
    foreach ($snap['band_check_member'] as $c) {
        if (!change_row_exists($pdo, 'member', 'member_id', (int)$c['member_id'])) {
            $skipped++;
            continue;
        }
        change_insert($pdo, 'band_check_member', $c);
    }

    // 曲。song_id はなるべく同じにする（もう別の曲が使っていたら新しく振って、演奏者の行を付け替える）
    $songIds = []; // 前の song_id => 入れた song_id
    foreach ($snap['song'] as $s) {
        $s['artist_id'] = restore_artist_id($pdo, $s['artist_id'], $artistIds);
        if ($s['track_id'] !== null && !change_track_exists($pdo, (string)$s['track_source'], (string)$s['track_id'])) {
            $s['track_source'] = $s['track_id'] = null; // ck_song_ext_track: 2つとも NULL にする
        }
        $old = (int)$s['song_id'];
        if (change_row_exists($pdo, 'song', 'song_id', $old)) {
            unset($s['song_id']);
            change_insert($pdo, 'song', $s);
            $songIds[$old] = (int)$pdo->lastInsertId();
        } else {
            change_insert($pdo, 'song', $s);
            $songIds[$old] = $old;
        }
    }
    foreach ($snap['song_performer'] as $p) {
        if (!isset($songIds[(int)$p['song_id']], $roles[$p['member_id'] . ':' . $p['instrument_id']])) {
            $skipped++;
            continue;
        }
        $p['song_id'] = $songIds[(int)$p['song_id']];
        change_insert($pdo, 'song_performer', $p);
    }

    // ドライブのファイル（migrations/102 より前の履歴には無いので ?? []）
    foreach ($snap['band_drive_file'] ?? [] as $f) {
        change_insert($pdo, 'band_drive_file', $f, true);
    }

    // 2本目以降の YouTube（band_video。履歴に入れる前の記録には無いので ?? []）
    foreach ($snap['band_video'] ?? [] as $v) {
        change_insert($pdo, 'band_video', $v, true);
    }

    // いいね・✕: 前の分と今の分を両方入れる（同じ人は主キーで1つ。消えたアカウントの分は入れない）
    foreach (['band_like', 'check_dismiss'] as $table) {
        foreach ([...$snap[$table], ...$keep[$table]] as $r) {
            if (change_row_exists($pdo, 'user_account', 'user_id', (int)$r['user_id'])) {
                change_insert($pdo, $table, $r, true);
            }
        }
    }
    sync_day_total_bands($pdo, $dayId);
    return $skipped;
}

/**
 * snapshot のアーティストのうち、今は消えているものを作り直す（オムニバスにして消えたコピー元など）。
 *   同じ名前のアーティストが今あれば（消えた後に作り直された）、そっちを使う。無ければ前と同じ ID で入れ直す
 * @return array<int, int> 前の artist_id => 今の artist_id
 */
function restore_artists(PDO $pdo, array $artists): array
{
    $map = [];
    $byName = $pdo->prepare('SELECT artist_id FROM artist WHERE name = ?');
    foreach ($artists as $a) {
        $old = (int)$a['artist_id'];
        if (change_row_exists($pdo, 'artist', 'artist_id', $old)) {
            $map[$old] = $old;
            continue;
        }
        $byName->execute([$a['name']]);
        $now = $byName->fetchColumn();
        if ($now === false) {
            change_insert($pdo, 'artist', $a);
            $now = $old;
        }
        $map[$old] = (int)$now;
    }
    return $map;
}

/** 戻す行の artist_id を今の ID にする。snapshot に無く、今も無いアーティスト（前の形式の履歴）は NULL */
function restore_artist_id(PDO $pdo, $artistId, array $map): ?int
{
    if ($artistId === null) {
        return null;
    }
    $artistId = (int)$artistId;
    if (isset($map[$artistId])) {
        return $map[$artistId];
    }
    return change_row_exists($pdo, 'artist', 'artist_id', $artistId) ? $artistId : null;
}

// ---------------------------------------------------------------------
//  小さな道具（表・列の名前は CHANGE_TABLES と DB の SHOW COLUMNS からだけ作る）
// ---------------------------------------------------------------------

/** 表の今の列（snapshot の後で列が増えたり減ったりしても、今ある列だけで INSERT する） */
function change_columns(PDO $pdo, string $table): array
{
    static $cache = [];
    if (!in_array($table, CHANGE_TABLES, true)) {
        throw new LogicException("change_columns: {$table}");
    }
    return $cache[$table] ??= $pdo->query("SHOW COLUMNS FROM `$table`")->fetchAll(PDO::FETCH_COLUMN);
}

function change_insert(PDO $pdo, string $table, array $row, bool $ignore = false): void
{
    $cols = array_values(array_intersect(array_keys($row), change_columns($pdo, $table)));
    $sql = 'INSERT ' . ($ignore ? 'IGNORE ' : '') . "INTO `$table` (`" . implode('`, `', $cols) . '`) VALUES ('
        . implode(', ', array_fill(0, count($cols), '?')) . ')';
    $pdo->prepare($sql)->execute(array_map(static fn($c) => $row[$c], $cols));
}

/** 行があれば UPDATE、無ければ同じ ID で INSERT */
function change_upsert(PDO $pdo, string $table, string $key, int $id, array $row): void
{
    if (!change_row_exists($pdo, $table, $key, $id)) {
        change_insert($pdo, $table, $row);
        return;
    }
    $cols = array_values(array_diff(array_intersect(array_keys($row), change_columns($pdo, $table)), [$key]));
    $sql = "UPDATE `$table` SET " . implode(', ', array_map(static fn($c) => "`$c` = ?", $cols)) . " WHERE `$key` = ?";
    $pdo->prepare($sql)->execute([...array_map(static fn($c) => $row[$c], $cols), $id]);
}

function change_row_exists(PDO $pdo, string $table, string $key, int $id): bool
{
    if (!in_array($table, CHANGE_TABLES, true) || !in_array($key, change_columns($pdo, $table), true)) {
        throw new LogicException("change_row_exists: {$table}.{$key}");
    }
    $st = $pdo->prepare("SELECT 1 FROM `$table` WHERE `$key` = ?");
    $st->execute([$id]);
    return (bool)$st->fetchColumn();
}

function change_track_exists(PDO $pdo, string $source, string $trackId): bool
{
    $st = $pdo->prepare('SELECT 1 FROM track WHERE source = ? AND track_id = ?');
    $st->execute([$source, $trackId]);
    return (bool)$st->fetchColumn();
}

/** バンドが今いる日程（いなければ null） */
function change_band_day(PDO $pdo, int $bandId): ?int
{
    $st = $pdo->prepare('SELECT live_day_id FROM band WHERE band_id = ?');
    $st->execute([$bandId]);
    $id = $st->fetchColumn();
    return $id === false ? null : (int)$id;
}

// =====================================================================
//  戻すと何が変わるか（history.php の確認画面）
// =====================================================================

/**
 * 操作 $opId の各ライブ・日程・バンドについて、「その直後の状態」を引く。
 *   直後の状態 = その後で最初に同じものを記録した操作の snapshot（その操作の変更前 = この操作の直後）
 * @return array<string, ?string> "band:12" => 生の snapshot 文字列。NULL は「後の操作で作られた = 直後には無かった」。
 *   キーが無い = 後の操作が無い = 直後の状態は今の状態（array_key_exists で調べること）
 */
function change_after_snapshots(PDO $pdo, int $opId): array
{
    $st = $pdo->prepare('SELECT a.unit_type, a.unit_id, b.snapshot FROM change_unit a
        JOIN change_unit b ON b.unit_type = a.unit_type AND b.unit_id = a.unit_id
            AND b.op_id = (SELECT MIN(c.op_id) FROM change_unit c WHERE c.unit_type = a.unit_type AND c.unit_id = a.unit_id AND c.op_id > a.op_id)
        WHERE a.op_id = ?');
    $st->execute([$opId]);
    $out = [];
    foreach ($st->fetchAll() as $r) {
        $out[$r['unit_type'] . ':' . (int)$r['unit_id']] = $r['snapshot'];
    }
    return $out;
}

/** 種類 → 画面に出す名前 */
function change_type_names(): array
{
    return ['live' => 'ライブ', 'day' => '日程', 'band' => 'バンド'] + array_map(static fn($d) => $d['name'], CHANGE_MASTERS);
}

/**
 * change_preview($pdo, $opId, true) の結果から、変わった項目名を並べる（重複なし、出てきた順）。
 *   変更 → 変わった項目名 / その操作で作られた → 「バンド追加」など / その操作で消えた → 「バンド削除」など
 * @return string[]
 */
function change_op_items(array $preview): array
{
    $typeNames = change_type_names();
    $items = [];
    foreach ($preview as $p) {
        if ($p['kind'] === 'change') {
            foreach ($p['changes'] as $row) {
                $items[] = $row[0];
            }
        } elseif ($p['kind'] === 'delete') {
            $items[] = $typeNames[$p['type']] . '追加';
        } elseif ($p['kind'] === 'revive') {
            $items[] = $typeNames[$p['type']] . '削除';
        }
    }
    return array_values(array_unique($items));
}

/**
 * 操作 $opId を元に戻すと、今の状態から何が変わるかを並べる。
 * @return array<int, array{type: string, label: string, kind: string, changes: array<int, array{0: string, 1: string, 2: string}>}>
 *   kind … change（中身が変わる）/ delete（その操作で作られたので消える）/ revive（今は無いので復活する）/ same（変わらない）
 *   changes … [項目名, 今, 戻した後] の並び
 * $asLog = false: 確認画面。「今の状態」と比べる（戻すと今から何が変わるか）
 * $asLog = true : 一覧の履歴。「その操作の直後の状態」と比べる（あとで別の操作が同じものを変えていても、その差は混ぜない）
 *   直後の状態 = 次にそれを変えた操作の変更前。次の操作が無ければ今の状態
 */
function change_preview(PDO $pdo, int $opId, bool $asLog = false): array
{
    $st = $pdo->prepare("SELECT unit_type, unit_id, label, snapshot FROM change_unit WHERE op_id = ?
        ORDER BY FIELD(unit_type, 'live', 'day', 'band'), label");
    $st->execute([$opId]);
    $out = [];
    $after = $asLog ? change_after_snapshots($pdo, $opId) : [];
    foreach ($st->fetchAll() as $u) {
        $type = $u['unit_type'];
        $id = (int)$u['unit_id'];
        $before = change_decode($u['snapshot']); // 戻した後の状態（null = 消える）
        $key = $type . ':' . $id;
        // 比べる相手: 一覧は「その操作の直後」（後の操作が無ければ今）、確認画面は今
        if ($asLog && array_key_exists($key, $after)) {
            $now = change_decode($after[$key]);
            $label = change_label($pdo, $type, $id); // 今も存在するか（無ければ「（削除済み）」が返る）
            if ($label === '（削除済み）') {
                $label = $u['label'];
            }
        } else {
            $now = change_snapshot($pdo, $type, $id);
            $label = $now !== null ? change_label($pdo, $type, $id) : $u['label'];
        }
        if ($before === null) {
            $kind = $now === null ? 'same' : 'delete';
            $changes = [];
        } else {
            $changes = change_diff($pdo, $type, $now, $before, $asLog);
            $kind = $now === null ? 'revive' : ($changes ? 'change' : 'same');
        }
        $out[] = ['type' => $type, 'id' => $id, 'label' => $label, 'kind' => $kind, 'changes' => $changes];
    }
    $urls = change_unit_urls($pdo, $out);
    foreach ($out as &$p) {
        $p['url'] = $urls[$p['type'] . ':' . $p['id']] ?? null;
    }
    unset($p);
    return $out;
}

/**
 * 変わったもの（バンド・日程・ライブ）のページの URL をまとめて引く。今は無いものは入らない
 * @param array<int, array{type: string, id: int}> $units
 * @return array<string, string> "band:12" => "band?id=12"（日程はそのライブのページ）
 */
function change_unit_urls(PDO $pdo, array $units): array
{
    $ids = ['live' => [], 'day' => [], 'band' => []];
    foreach ($units as $u) {
        $ids[$u['type']][] = (int)$u['id'];
    }
    $urls = [];
    foreach (array_keys(CHANGE_MASTERS) as $mt) {
        if (!empty($ids[$mt])) {
            $urls += change_master_urls($pdo, $mt, $ids[$mt]);
        }
        unset($ids[$mt]);
    }
    $sql = [
        'live' => 'SELECT live_id AS id, live_id FROM live WHERE live_id IN (%s)',
        'day'  => 'SELECT live_day_id AS id, live_id FROM live_day WHERE live_day_id IN (%s)',
        'band' => 'SELECT band_id AS id, NULL AS live_id FROM band WHERE band_id IN (%s)',
    ];
    foreach ($ids as $type => $list) {
        if (!$list) {
            continue;
        }
        $list = array_values(array_unique($list));
        $st = $pdo->prepare(sprintf($sql[$type], implode(',', array_fill(0, count($list), '?'))));
        $st->execute($list);
        foreach ($st as $r) {
            $urls[$type . ':' . $r['id']] = $type === 'band' ? 'band?id=' . (int)$r['id'] : 'live?id=' . (int)$r['live_id'];
        }
    }
    return $urls;
}

/**
 * 比べる表の1マスを HTML にする。
 * $v は文字か、「文字」と ['text' => 名前, 'href' => URL]（リンク）を並べた配列。どちらも h() を通す
 */
function change_cell_html(string|array $v): string
{
    if (is_string($v)) {
        return h($v);
    }
    $html = '';
    foreach ($v as $part) {
        $html .= is_array($part) ? '<a href="' . h($part['href']) . '">' . h($part['text']) . '</a>' : h($part);
    }
    return $html;
}

/** メンバーの名前をリンクにする（消えていたら文字だけ）。$suffix は名前の後ろにつける文字（「（Gt）」など） */
function change_member_part(PDO $pdo, int $id, string $suffix = ''): array|string
{
    $name = change_name($pdo, 'member', $id);
    return $name === '（削除済み）' ? $name . $suffix : ['text' => $name . $suffix, 'href' => 'member?id=' . $id];
}

/** 部品を1行に1つずつ並べる（空なら「（なし）」）。$tail は各行の後ろにつける（「 を追加」など） */
function change_join_parts(array $parts, string $tail = ''): array|string
{
    if (!$parts) {
        return '（なし）';
    }
    $out = [];
    foreach ($parts as $i => $p) {
        if ($i > 0) {
            $out[] = "\n"; // 表のマスは white-space: pre-line なので改行になる
        }
        $out[] = $p;
        if ($tail !== '') {
            $out[] = $tail;
        }
    }
    return $out;
}

/**
 * 2つの状態の違いを [項目名, 今, 戻した後] で返す（$now が null = 今は無い → 戻した後の中身を全部出す）
 * 「今」「戻した後」は文字か、リンクを含む部品の配列（change_cell_html で HTML にする）
 * $asLog = true（一覧の履歴）: メンバー行を「追加 / 削除」の文言にする（$now = その操作の直後の状態）
 */
function change_diff(PDO $pdo, string $type, ?array $now, array $before, bool $asLog = false): array
{
    $rows = [];
    $add = static function (string $name, string $a, string $b) use (&$rows): void {
        if ($a !== $b) {
            $rows[] = [$name, $a === '' ? '（なし）' : $a, $b === '' ? '（なし）' : $b];
        }
    };
    $val = static fn(?array $row, string $col): string => $row === null ? '' : (string)($row[$col] ?? '');

    if (change_is_master($type)) {
        return change_master_diff($pdo, $type, $now, $before);
    }

    if ($type === 'live') {
        $n = $now['live'] ?? null;
        $b = $before['live'];
        $add('年度', $val($n, 'fiscal_year'), $val($b, 'fiscal_year'));
        $add('ライブ名', $val($n, 'name'), $val($b, 'name'));
        $yt = static fn(?array $snap, string $first): string => implode("\n", array_filter([$first, ...array_column($snap['live_video'] ?? [], 'url')]));
        $add('YouTube', $yt($now, $val($n, 'youtube_url')), $yt($before, $val($b, 'youtube_url')));
        $add('ドライブ', $val($n, 'drive_url'), $val($b, 'drive_url'));
        $add('動画タイトルの先頭', $val($n, 'yt_title'), $val($b, 'yt_title'));
        return $rows;
    }

    if ($type === 'day') {
        $n = $now['live_day'] ?? null;
        $b = $before['live_day'];
        $venue = static fn(?array $r) => $r === null || $r['venue_id'] === null ? '' : change_name($pdo, 'venue', (int)$r['venue_id']);
        $add('日程名', $val($n, 'label'), $val($b, 'label'));
        $add('開催日', $n === null ? '' : fmt_date($n['held_on']), fmt_date($b['held_on']));
        $add('会場', $venue($n), $venue($b));
        $add('メモ', $val($n, 'note'), $val($b, 'note'));
        $add('総バンド数', $val($n, 'total_bands'), $val($b, 'total_bands'));
        $add('トリなし', !empty($n['order_unset']) ? '✓' : '', !empty($b['order_unset']) ? '✓' : ''); // 列を足す前の履歴には無いので empty で見る
        $breaks = static fn(array $list) => implode("\n", array_map( // 1行に1つ
            static fn($k) => $k['name'] . ($k['start_time'] ? ' ' . fmt_time($k['start_time']) : '') . '（' . $k['after_order'] . '組目の後）', $list));
        $add('休憩', $breaks($now['live_break'] ?? []), $breaks($before['live_break']));
        return $rows;
    }

    // ---- バンド ----
    $n = $now['band'] ?? null;
    $b = $before['band'];
    // 戻した後の名前は snapshot の名前を優先する（今は消えていても、戻すときに作り直すので）
    $snapArtists = array_column($before['artist'] ?? [], 'name', 'artist_id');
    $artist = static fn(?array $r) => $r === null || $r['artist_id'] === null ? ''
        : ($snapArtists[$r['artist_id']] ?? change_name($pdo, 'artist', (int)$r['artist_id']));
    $day = static fn(?array $r) => $r === null ? '' : change_label($pdo, 'day', (int)$r['live_day_id']);
    $time = static fn(?array $r) => $r === null || (!$r['start_time'] && !$r['end_time']) ? '' : fmt_time($r['start_time']) . '〜' . fmt_time($r['end_time']);
    $flag = static fn(?array $r) => $r === null ? '' : implode(' / ', check_reason_labels((int)$r['needs_check']));
    $onoff = static fn(?array $r, string $col) => $r === null ? '' : ((int)$r[$col] ? 'はい' : 'いいえ');
    $add('バンド名', $val($n, 'name'), $val($b, 'name'));
    if ($day($n) !== $day($b)) { // 日程はそのライブのページへのリンクにする
        $dayPart = static function (?array $r) use ($pdo, $day): array|string {
            if ($r === null) {
                return '（なし）';
            }
            $url = change_unit_urls($pdo, [['type' => 'day', 'id' => (int)$r['live_day_id']]])['day:' . (int)$r['live_day_id']] ?? null;
            return $url === null ? $day($r) : [['text' => $day($r), 'href' => $url]];
        };
        $rows[] = ['日程', $dayPart($n), $dayPart($b)];
    }
    $add('出演順', $val($n, 'play_order'), $val($b, 'play_order'));
    $add('時間', $time($n), $time($b));
    $add('コピー元', $artist($n), $artist($b));
    $add('曲数', $val($n, 'song_count'), $val($b, 'song_count'));
    $add('メモ', $val($n, 'note'), $val($b, 'note'));
    $add('YouTube', $val($n, 'youtube_url'), $val($b, 'youtube_url'));
    // ドライブのファイル: 名前を並べて比べる（拡張子つきのファイル名のまま）
    $driveNames = static fn(?array $snap): string => implode("\n", array_column($snap['band_drive_file'] ?? [], 'name')); // 1行に1つ
    $add('ドライブ', $driveNames($now), $driveNames($before));
    $add('確認依頼', $flag($n), $flag($b));
    $add('オムニバス', $onoff($n, 'is_omnibus'), $onoff($b, 'is_omnibus'));
    $add('セトリ非公開', $onoff($n, 'setlist_private'), $onoff($b, 'setlist_private'));

    // メンバー: 「名前（楽器）」を、外れる人・入る人に分けて出す
    //   比べるのは「名前（楽器）」の文字。画面では名前をメンバーのページへのリンクにする
    $members = static function (array $list) use ($pdo): array {
        $by = [];
        foreach ($list as $m) {
            $by[(int)$m['member_id']][] = change_instrument_short((int)$m['instrument_id']);
        }
        $names = []; // member_id => 「（Gt/Vo）」
        foreach ($by as $id => $insts) {
            $names[$id] = '（' . implode('/', $insts) . '）';
        }
        uksort($names, static fn($x, $y) => strcmp(change_name($pdo, 'member', $x), change_name($pdo, 'member', $y)));
        return $names;
    };
    $nowM = $members($now['band_member'] ?? []);
    $beforeM = $members($before['band_member']);
    $diffM = static function (array $a, array $b) use ($pdo): array {
        $parts = [];
        foreach ($a as $id => $insts) {
            if (($b[$id] ?? null) !== $insts) {
                $parts[] = change_member_part($pdo, $id, $insts);
            }
        }
        return $parts;
    };
    $leave = $diffM($nowM, $beforeM);
    $join = $diffM($beforeM, $nowM);
    if ($leave || $join) {
        $rows[] = $asLog
            ? ['メンバー', $leave ? change_join_parts($leave, ' を追加') : '（追加なし）', $join ? change_join_parts($join, ' を削除') : '（削除なし）']
            : ['メンバー', $leave ? change_join_parts($leave, ' が外れる') : '（外れる人なし）', $join ? change_join_parts($join, ' が入る') : '（入る人なし）'];
    }
    $who = static fn(array $list) => array_map(static fn($c) => (int)$c['member_id'], $list);
    $nowC = $who($now['band_check_member'] ?? []);
    $beforeC = $who($before['band_check_member']);
    if ($nowC !== $beforeC) {
        $whoParts = static fn(array $ids) => change_join_parts(array_map(static fn($id) => change_member_part($pdo, $id), $ids));
        $rows[] = ['確認の対象', $whoParts($nowC), $whoParts($beforeC)];
    }

    // セトリ: 曲名を順番に、番号つきで1行に1曲ずつ並べて比べる
    $songs = static function (array $list): string {
        usort($list, static fn($x, $y) => $x['track_no'] <=> $y['track_no']);
        return implode("\n", array_map(static fn($i, $s) => ($i + 1) . '. ' . $s['title'], array_keys($list), $list));
    };
    $add('セットリスト', $songs($now['song'] ?? []), $songs($before['song']));
    // 曲ごとの演奏者は数が多いので、変わるかどうかと件数だけ（曲の ID ではなく「何曲目・誰・何の楽器」で比べる）
    $perf = static function (array $snap): array {
        $no = array_column($snap['song'] ?? [], 'track_no', 'song_id');
        $list = array_map(static fn($p) => ($no[$p['song_id']] ?? '?') . ':' . $p['member_id'] . ':' . $p['instrument_id'], $snap['song_performer'] ?? []);
        sort($list);
        return $list;
    };
    if ($perf($now ?? []) !== $perf($before)) {
        $rows[] = ['曲ごとの演奏者', count($now['song_performer'] ?? []) . '件', count($before['song_performer']) . '件'];
    }
    return $rows;
}

/**
 * 匿名・別名義の投稿を本人が消した操作か。変更履歴の「操作した人」を出すと投稿者が分かるので、画面では「匿名」にする
 */
function change_actor_hidden(PDO $pdo, int $opId, ?int $userId): bool
{
    if ($userId === null) {
        return false;
    }
    $st = $pdo->prepare("SELECT unit_type, unit_id, snapshot FROM change_unit
        WHERE op_id = ? AND unit_type IN ('comment', 'board_post', 'board_thread')");
    $st->execute([$opId]);
    foreach ($st->fetchAll() as $u) {
        $row = change_decode($u['snapshot'])['row'] ?? null;
        if ($row === null || (int)($row['user_id'] ?? 0) !== $userId) {
            continue;
        }
        if ($u['unit_type'] === 'board_thread') { // スレッドを立てた人 = 最初の書き込みの人
            $q = $pdo->prepare('SELECT anonymous, display_name FROM board_post WHERE thread_id = ? ORDER BY post_id LIMIT 1');
            $q->execute([(int)$u['unit_id']]);
            $row = $q->fetch() ?: [];
        }
        if (!empty($row['anonymous']) || ($row['display_name'] ?? null) !== null) {
            return true;
        }
    }
    return false;
}

/** 名前を1つ引く（会場・アーティスト・メンバー）。消えていたら「（削除済み）」 */
function change_name(PDO $pdo, string $table, int $id): string
{
    static $cache = [];
    $col = ['venue' => 'venue_id', 'artist' => 'artist_id', 'member' => 'member_id'][$table]; // 表の名前はこの3つだけ
    if (!isset($cache[$table][$id])) {
        $st = $pdo->prepare("SELECT name FROM `$table` WHERE `$col` = ?");
        $st->execute([$id]);
        $cache[$table][$id] = (string)($st->fetchColumn() ?: '（削除済み）');
    }
    return $cache[$table][$id];
}

/** 楽器の略称（Vo / Gt …） */
function change_instrument_short(int $id): string
{
    $short = array_column(instruments(), 'short_name', 'instrument_id');
    return (string)($short[$id] ?? '?');
}
