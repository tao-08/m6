<?php
/**
 * =====================================================================
 *  history.php — 変更履歴と「元に戻す」（画面は ../history.php。migrations/028）
 * =====================================================================
 *  しくみ:
 *    ・保存ボタン1回 = change_op 1行（誰が・いつ・何をしたか）
 *    ・その操作で変わるもの（ライブ / 日程 / バンド / メンバー）の「変更前の状態」を change_unit に1つずつ保存する
      メンバーなど、ライブ以外の種類は CHANGE_ENTITIES に書く（change_capture / change_created はそのまま使える）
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
require_once __DIR__ . '/albums.php'; // MUSIC_APPS（メンバーの履歴に音楽アプリの名前を出す）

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
    'import'      => '取り込み',
    'restore'     => '元に戻す',
    'member_add'    => 'メンバー追加',
    'member_edit'   => 'メンバー編集',
    'member_delete' => 'メンバー削除',
    'member_merge'  => 'メンバー統合',
    'venue_edit'     => '会場編集',
    'venue_merge'    => '会場統合',
    'venue_delete'   => '会場削除',
    'artist_edit'    => 'アーティスト編集',
    'artist_merge'   => 'アーティスト統合',
    'artist_delete'  => 'アーティスト削除',
    'artist_omnibus' => 'オムニバスにした',
    'instrument_add'    => '楽器追加',
    'instrument_edit'   => '楽器編集',
    'instrument_merge'  => '楽器統合',
    'instrument_delete' => '楽器削除',
    'user_role'         => 'アカウントの権限',
    'user_link'         => 'アカウントとメンバーの紐付け',
];

/**
 * ライブ・日程・バンド以外で履歴に残すもの（change_unit.unit_type に入る種類）。
 *   table / key … 本体の表と主キー
 *   children    … 一緒に残す表 => その表でこのものを指す列（本体を消すと CASCADE で消えるもの）
 *   url         … ページの URL（末尾に ID をつける）
 * 新しい種類は、ここに足して migrations で change_unit.unit_type の ENUM にも足す
 */
const CHANGE_ENTITIES = [
    'member' => [
        'name'     => 'メンバー',
        'table'    => 'member',
        'key'      => 'member_id',
        'children' => ['member_role' => 'member_id', 'member_favorite_album' => 'member_id'],
        'url'      => 'member?id=',
    ],
    'venue' => [
        'name'     => '会場',
        'table'    => 'venue',
        'key'      => 'venue_id',
        'children' => ['venue_station' => 'venue_id', 'venue_equipment' => 'venue_id'], // 画像（venue_image）はファイルなので残せない
        'url'      => 'venue?id=',
        'fields'   => ['name' => '会場名', 'address' => '住所', 'website_url' => 'Web サイト', 'note' => 'メモ'],
        'lists'    => ['venue_station' => '最寄り駅', 'venue_equipment' => '機材'],
    ],
    'artist' => [
        'name'     => 'アーティスト',
        'table'    => 'artist',
        'key'      => 'artist_id',
        'children' => ['artist_alias' => 'artist_id'],
        'url'      => 'artist?id=',
        'fields'   => ['name' => '名前', 'name_kana' => 'ふりがな'],
        'lists'    => ['artist_alias' => '別名'],
    ],
    'instrument' => [
        'name'     => '楽器',
        'table'    => 'instrument',
        'key'      => 'instrument_id',
        'children' => [],
        'url'      => 'instruments#row-',
        'fields'   => ['name' => '正式名称', 'short_name' => '略称', 'color' => '色', 'sort_order' => '表示順'],
        'lists'    => [],
    ],
    // アカウント: 権限とメンバーとの紐付けだけを残す。パスワード・メールなどは履歴に入れない（columns に書いた列だけ）。
    //   アカウントは消えないので（退会は印をつけるだけ）、無いものは作り直さない（existing_only）
    'user' => [
        'name'          => 'アカウント',
        'table'         => 'user_account',
        'key'           => 'user_id',
        'children'      => [],
        'url'           => 'users#user-',
        'columns'       => ['user_id', 'login_id', 'name', 'is_admin', 'is_executive', 'member_id'],
        'existing_only' => true,
        'conflict'      => '紐付け先のメンバーが、ほかのアカウントに紐付いているので戻せません',
    ],
];

/** 一覧・復元で並べる順（親から。バンドは出演者を参照するので最後） */
const CHANGE_UNIT_ORDER = ['live', 'day', 'venue', 'artist', 'instrument', 'member', 'user', 'band'];

/**
 * 一覧の絞り込み（?type=）: 種類 => [画面に出す名前, その種類の操作, その種類の change_unit]
 *   「元に戻す」の操作（restore）は、戻した中身（change_unit）の種類の方に入れる
 */
const CHANGE_CATEGORIES = [
    'live'   => ['ライブ', null, ['live', 'day', 'band']], // 操作 null = 下のどれにも入らない操作すべて
    'member' => ['メンバー', ['member_add', 'member_edit', 'member_delete', 'member_merge'], ['member']],
    'user'   => ['アカウント', ['user_role', 'user_link'], ['user']],
    'master' => ['マスタ', ['venue_edit', 'venue_merge', 'venue_delete', 'artist_edit', 'artist_merge', 'artist_delete', 'artist_omnibus',
        'instrument_add', 'instrument_edit', 'instrument_merge', 'instrument_delete'], ['venue', 'artist', 'instrument']],
];

/** 履歴を残す日数。これより古い操作は、新しく記録するときに消す */
const CHANGE_KEEP_DAYS = 365;

/** バンドの snapshot に入れる表（どれも band_id を持つ） */
const CHANGE_BAND_CHILDREN = ['band_member', 'band_check_member', 'song', 'song_performer', 'band_like', 'check_dismiss', 'band_drive_file'];

/** SQL に名前を入れてよい表（ここに書いたものだけ。外から来た文字は入れない） */
const CHANGE_TABLES = ['live', 'live_day', 'live_break', 'band', ...CHANGE_BAND_CHILDREN,
    'artist', 'venue', 'member', 'instrument', 'user_account', 'track', 'member_role', 'member_favorite_album', 'role',
    'venue_station', 'venue_equipment', 'artist_alias', 'song_tab', 'song_part'];

// =====================================================================
//  記録する
// =====================================================================

/** 操作を1つ始める（change_op を1行作る）。戻り値の op_id を change_capture などに渡す */
function change_begin(PDO $pdo, string $action, string $summary = '', ?int $liveId = null): int
{
    // 1年より古い履歴を消す（change_unit は ON DELETE CASCADE で一緒に消える）
    $pdo->exec('DELETE FROM change_op WHERE created_at < NOW() - INTERVAL ' . CHANGE_KEEP_DAYS . ' DAY');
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
function change_capture(PDO $pdo, int $op, string $type, int $id): void
{
    if (change_has_unit($pdo, $op, $type, $id)) {
        return;
    }
    $snapshot = change_snapshot($pdo, $type, $id);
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

/** メンバーが出ているバンド（出演・確認の対象）すべてを保存する。メンバーの統合・削除で、バンドの中身も変わるので */
function change_capture_member_bands(PDO $pdo, int $op, int $memberId): void
{
    $st = $pdo->prepare('SELECT band_id FROM band_member WHERE member_id = ?
        UNION SELECT band_id FROM band_check_member WHERE member_id = ?');
    $st->execute([$memberId, $memberId]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $bandId) {
        change_capture($pdo, $op, 'band', (int)$bandId);
    }
}

/** 会場を使っている日程（統合で付け替わる）をすべて保存する */
function change_capture_venue_days(PDO $pdo, int $op, int $venueId): void
{
    $st = $pdo->prepare('SELECT live_day_id FROM live_day WHERE venue_id = ?');
    $st->execute([$venueId]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $dayId) {
        change_capture($pdo, $op, 'day', (int)$dayId);
    }
}

/** アーティストをコピー元にしているバンドと、曲のアーティストにしているバンドをすべて保存する（統合・オムニバスで付け替わる） */
function change_capture_artist_bands(PDO $pdo, int $op, int $artistId): void
{
    $st = $pdo->prepare('SELECT band_id FROM band WHERE artist_id = ? UNION SELECT band_id FROM song WHERE artist_id = ?');
    $st->execute([$artistId, $artistId]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $bandId) {
        change_capture($pdo, $op, 'band', (int)$bandId);
    }
}

/**
 * 楽器を使っているバンド（出演・曲ごとの演奏者）をすべて保存する。さらに TAB・パートの楽器を、楽器の snapshot の 'refs' に足す
 * （TAB・パートは履歴の対象外で、バンドの snapshot に入らないため。統合で付け替わる）。楽器を change_capture した「後」に呼ぶ
 */
function change_capture_instrument_uses(PDO $pdo, int $op, int $instrumentId): void
{
    $st = $pdo->prepare('SELECT band_id FROM band_member WHERE instrument_id = ?');
    $st->execute([$instrumentId]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $bandId) {
        change_capture($pdo, $op, 'band', (int)$bandId);
    }
    $st = $pdo->prepare("SELECT snapshot FROM change_unit WHERE op_id = ? AND unit_type = 'instrument' AND unit_id = ?");
    $st->execute([$op, $instrumentId]);
    $snap = change_decode($st->fetchColumn() ?: null);
    if ($snap === null) {
        return;
    }
    $refs = [];
    foreach (['song_tab' => 'tab_id', 'song_part' => 'part_id'] as $table => $key) { // 表・列の名前はこの2つだけ
        $q = $pdo->prepare("SELECT `$key` FROM `$table` WHERE instrument_id = ?");
        $q->execute([$instrumentId]);
        $refs[$table] = array_map('intval', $q->fetchAll(PDO::FETCH_COLUMN));
    }
    $snap['refs'] = $refs;
    $pdo->prepare("UPDATE change_unit SET snapshot = ? WHERE op_id = ? AND unit_type = 'instrument' AND unit_id = ?")
        ->execute([change_encode($snap), $op, $instrumentId]);
}

/**
 * 保存してみたら何も変わっていなかったとき、この操作の記録を消す（変更なしの保存で履歴を埋めない）。
 * 変更した「後」に呼ぶ。後の操作が無い直後なので、今の状態と比べれば分かる
 * @return bool 消したか
 */
function change_discard_if_unchanged(PDO $pdo, int $op): bool
{
    foreach (change_preview($pdo, $op) as $p) {
        if ($p['kind'] !== 'same') {
            return false;
        }
    }
    $pdo->prepare('DELETE FROM change_op WHERE op_id = ?')->execute([$op]); // change_unit は CASCADE で一緒に消える
    return true;
}

/**
 * 操作を1つ始めて、変更前の状態をまとめて残す。変更する「前」に、トランザクションの中で呼ぶ
 * @param array<int, array{0: string, 1: int}> $units [[種類, ID], ...]（例: [['venue', 3]]）
 * @return int op_id
 */
function change_record(PDO $pdo, string $action, string $summary, array $units, ?int $liveId = null): int
{
    $op = change_begin($pdo, $action, $summary, $liveId);
    foreach ($units as [$type, $id]) {
        change_capture($pdo, $op, $type, (int)$id);
    }
    return $op;
}

function change_has_unit(PDO $pdo, int $op, string $type, int $id): bool
{
    $st = $pdo->prepare('SELECT 1 FROM change_unit WHERE op_id = ? AND unit_type = ? AND unit_id = ?');
    $st->execute([$op, $type, $id]);
    return (bool)$st->fetchColumn();
}

/** 今の状態を配列にする。無ければ null */
function change_snapshot(PDO $pdo, string $type, int $id): ?array
{
    $rows = static function (string $sql) use ($pdo, $id): array {
        $st = $pdo->prepare($sql);
        $st->execute([$id]);
        return $st->fetchAll(PDO::FETCH_ASSOC);
    };
    if ($type === 'live') {
        $live = $rows('SELECT * FROM live WHERE live_id = ?');
        return $live ? ['live' => $live[0]] : null;
    }
    if ($type === 'day') {
        $day = $rows('SELECT * FROM live_day WHERE live_day_id = ?');
        return $day ? ['live_day' => $day[0], 'live_break' => $rows('SELECT * FROM live_break WHERE live_day_id = ?')] : null;
    }
    if (isset(CHANGE_ENTITIES[$type])) {
        return change_entity_snapshot($pdo, $type, $id);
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

/**
 * ライブ・日程・バンド以外（CHANGE_ENTITIES）の今の状態。無ければ null
 *   ['row' => 本体の行, 子の表名 => [行...], ...]。メンバーは紐付いているアカウントの ID も 'user_id' に入れる
 *   （メンバーを消す・統合すると、アカウントの紐付けが外れるので、戻すときに付け直せるように）
 */
function change_entity_snapshot(PDO $pdo, string $type, int $id): ?array
{
    $def = CHANGE_ENTITIES[$type]; // 表・列の名前は定数だけ
    $cols = isset($def['columns']) ? '`' . implode('`, `', $def['columns']) . '`' : '*'; // 列を絞るもの（アカウントはパスワードなどを入れない）
    $st = $pdo->prepare("SELECT $cols FROM `{$def['table']}` WHERE `{$def['key']}` = ?");
    $st->execute([$id]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        return null;
    }
    $data = ['row' => $row];
    foreach ($def['children'] as $table => $col) {
        $st = $pdo->prepare("SELECT * FROM `$table` WHERE `$col` = ?");
        $st->execute([$id]);
        $data[$table] = $st->fetchAll(PDO::FETCH_ASSOC);
    }
    if ($type === 'member') {
        $st = $pdo->prepare('SELECT user_id FROM user_account WHERE member_id = ?');
        $st->execute([$id]);
        $userId = $st->fetchColumn();
        $data['user_id'] = $userId === false ? null : (int)$userId;
    }
    return $data;
}

/** 画面に出す名前（2024年度 2月ライブ 1日目「King Gnu」）。無ければ「（削除済み）」 */
function change_label(PDO $pdo, string $type, int $id): string
{
    if (isset(CHANGE_ENTITIES[$type])) {
        $def = CHANGE_ENTITIES[$type]; // 表・列の名前は定数だけ
        $st = $pdo->prepare("SELECT name FROM `{$def['table']}` WHERE `{$def['key']}` = ?");
        $st->execute([$id]);
        $name = $st->fetchColumn();
        return $name === false ? '（削除済み）' : mb_substr((string)$name, 0, 150);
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
    $units = array_fill_keys(CHANGE_UNIT_ORDER, []); // 種類 => [id => snapshot（null = 作られたもの）]
    foreach ($st as $u) {
        $units[$u['unit_type']][(int)$u['unit_id']] = change_decode($u['snapshot']);
    }

    $skipped = 0;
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
        foreach (CHANGE_ENTITIES as $type => $def) { // メンバーなどは、中のバンドを消した後に消す（出演の記録が残っていると消せないので）
            foreach ($units[$type] as $id => $snap) {
                if ($snap === null) {
                    delete_entity($pdo, $type, $id);
                }
            }
        }

        // 3. 変更前の状態を入れ直す（親から順に）。会場・アーティスト・楽器・メンバーは、日程・バンドが参照するので先に
        $skipped += restore_entities($pdo, $units);
        foreach (array_filter($units['live']) as $id => $snap) {
            restore_live_row($pdo, $id, $snap['live']);
        }
        restore_days($pdo, array_filter($units['day']));
        // バンドは元の出演順の小さい順に戻す（1組ずつ「元の位置」へ差し込むので、前から入れれば全部が元の並びになる）
        $bands = array_filter($units['band']);
        uksort($bands, static fn($a, $b) => [$bands[$a]['band']['live_day_id'], $bands[$a]['band']['play_order']]
            <=> [$bands[$b]['band']['live_day_id'], $bands[$b]['band']['play_order']]);
        foreach ($bands as $id => $snap) {
            $skipped += restore_band($pdo, $id, $snap);
        }

        $pdo->prepare('UPDATE change_op SET restored_at = NOW(), restored_by = ? WHERE op_id = ?')
            ->execute([current_user()['user_id'] ?? null, $opId]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }

    // 戻した後に見せるライブ（まだあれば）
    $liveId = $op['live_id'] !== null ? (int)$op['live_id'] : null;
    if ($liveId !== null && !change_row_exists($pdo, 'live', 'live_id', $liveId)) {
        $liveId = null;
    }
    return ['live_id' => $liveId, 'skipped' => $skipped];
}

/** CHANGE_ENTITIES のもの（メンバーなど）を1つ消す。ほかから参照されていて消せないときは、画面に出す文で止める */
function delete_entity(PDO $pdo, string $type, int $id): void
{
    $def = CHANGE_ENTITIES[$type]; // 表・列の名前は定数だけ
    $name = change_label($pdo, $type, $id);
    try {
        $pdo->prepare("DELETE FROM `{$def['table']}` WHERE `{$def['key']}` = ?")->execute([$id]);
    } catch (PDOException $e) {
        if ($e->getCode() !== '23000') {
            throw $e;
        }
        throw new RuntimeException("{$def['name']}「{$name}」は、ほかで使われているので消せず、戻せません");
    }
}

/**
 * CHANGE_ENTITIES のもの（メンバー・会場・アーティスト・楽器）を、まとめて前の状態に戻す。
 *   先に全部の子の行を消してから入れ直す（統合で別のものに移った別名などが、戻す順番でぶつからないように）
 * @param array<string, array<int, ?array>> $units 種類 => [id => snapshot]
 * @return int 参照先が消えていて入れられなかった行の数
 */
function restore_entities(PDO $pdo, array $units): int
{
    $skipped = 0;
    $links = []; // メンバー ID => アカウント ID（戻した後に付け直す）
    foreach (CHANGE_ENTITIES as $type => $def) {
        foreach (array_filter($units[$type]) as $id => $snap) {
            foreach ($def['children'] as $table => $col) { // 表・列の名前は定数だけ
                $pdo->prepare("DELETE FROM `$table` WHERE `$col` = ?")->execute([$id]);
            }
        }
    }
    foreach (CHANGE_ENTITIES as $type => $def) {
        foreach (array_filter($units[$type]) as $id => $snap) {
            $skipped += restore_entity($pdo, $type, $id, $snap);
            if ($type === 'member') {
                $links[$id] = $snap['user_id'] ?? null;
            }
        }
    }
    if (!empty($units['user']) && (int)$pdo->query('SELECT COUNT(*) FROM user_account WHERE is_admin = 1 AND deactivated_at IS NULL')->fetchColumn() === 0) {
        throw new RuntimeException('戻すと管理者がいなくなるので戻せません（先に別の人を管理者にしてください）');
    }
    return $skipped + restore_member_links($pdo, $links);
}

/**
 * CHANGE_ENTITIES のものを1つ、前の状態に戻す（同じ ID で入れ直す。子の行は restore_entities が先に消してある）
 * @return int 参照先が消えていて入れられなかった行の数
 */
function restore_entity(PDO $pdo, string $type, int $id, array $snap): int
{
    $def = CHANGE_ENTITIES[$type]; // 表・列の名前は定数だけ
    $row = $snap['row'];
    if (!empty($def['existing_only']) && !change_row_exists($pdo, $def['table'], $def['key'], $id)) {
        throw new RuntimeException("{$def['name']}「{$row['name']}」がもう無いので戻せません");
    }
    try {
        change_upsert($pdo, $def['table'], $def['key'], $id, $row);
    } catch (PDOException $e) {
        if ($e->getCode() !== '23000') {
            throw $e;
        }
        throw new RuntimeException($def['conflict'] ?? "{$def['name']}「{$row['name']}」と同じ名前が別にあるので戻せません。先にそちらを統合・改名してください");
    }
    if ($type === 'user' && $row['member_id'] !== null) {
        sync_account_names($pdo, (int)$row['member_id']); // 紐付けを戻したら、アカウント名もメンバー名にそろえる
    }
    $skipped = 0;
    foreach ($def['children'] as $table => $col) {
        foreach ($snap[$table] ?? [] as $r) {
            try {
                change_insert($pdo, $table, $r);
            } catch (PDOException $e) { // 係が消えているなど、参照先が無い行は飛ばす
                if ($e->getCode() !== '23000') {
                    throw $e;
                }
                $skipped++;
            }
        }
    }
    // 楽器の統合で付け替わった TAB・パートの楽器を戻す（change_capture_instrument_uses が入れた 'refs'）
    foreach ($snap['refs'] ?? [] as $table => $ids) {
        if (!$ids || !in_array($table, ['song_tab', 'song_part'], true)) {
            continue;
        }
        $key = $table === 'song_tab' ? 'tab_id' : 'part_id';
        $in = implode(',', array_fill(0, count($ids), '?'));
        $pdo->prepare("UPDATE `$table` SET instrument_id = ? WHERE `$key` IN ($in)")->execute([$id, ...$ids]);
    }
    return $skipped;
}

/**
 * メンバーとアカウントの紐付けを、前の状態に付け直す（メンバーを消す・統合すると外れるので）。
 * @param array<int, ?int> $links メンバー ID => アカウント ID（null = 紐付けなし）
 * @return int 付け直せなかった数（アカウントが消えている・別のメンバーに紐付いているなど）
 */
function restore_member_links(PDO $pdo, array $links): int
{
    $users = array_values(array_unique(array_filter($links)));
    if (!$users) {
        return 0;
    }
    // 統合で付け替わったアカウントを、いったん外してから付け直す（member_id は UNIQUE）
    $in = implode(',', array_fill(0, count($users), '?'));
    $pdo->prepare("UPDATE user_account SET member_id = NULL WHERE user_id IN ($in)")->execute($users);
    $skipped = 0;
    foreach ($links as $memberId => $userId) {
        if ($userId === null) {
            continue;
        }
        try {
            $pdo->prepare('UPDATE user_account SET member_id = ? WHERE user_id = ?')->execute([$memberId, $userId]);
        } catch (PDOException $e) {
            if ($e->getCode() !== '23000') {
                throw $e;
            }
            $skipped++;
        }
        sync_account_names($pdo, $memberId);
    }
    return $skipped;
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
    $st = $pdo->prepare('SELECT unit_type, unit_id, label, snapshot FROM change_unit WHERE op_id = ?
        ORDER BY ' . change_unit_order_sql() . ', label');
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

/** change_unit を並べる SQL の ORDER BY 部分（FIELD で CHANGE_UNIT_ORDER の順） */
function change_unit_order_sql(): string
{
    return "FIELD(unit_type, '" . implode("', '", CHANGE_UNIT_ORDER) . "')";
}

/**
 * 一覧の絞り込み（?type=）の WHERE。知らない種類は null（絞り込まない）
 * @return ?array{0: string, 1: array} [SQL（change_op は o）, 値]
 */
function change_category_where(?string $category): ?array
{
    if ($category === null || !isset(CHANGE_CATEGORIES[$category])) {
        return null;
    }
    [, $actions, $unitTypes] = CHANGE_CATEGORIES[$category];
    $marks = static fn(array $list) => implode(',', array_fill(0, count($list), '?'));
    if ($actions !== null) {
        $byAction = 'o.action IN (' . $marks($actions) . ')';
        $params = $actions;
    } else {
        // ライブ: ほかの種類に入っていない操作すべて（新しい種類を足しても、ライブの方は書き換えなくてよい）
        $others = array_merge(...array_filter(array_column(CHANGE_CATEGORIES, 1)));
        $byAction = 'o.action NOT IN (' . $marks($others) . ')';
        $params = $others;
    }
    // 元に戻す操作は、戻した中身の種類で入れる（restore は「ほかの操作」に入ってしまうので、操作の方からは外す）
    $sql = "(($byAction AND o.action <> 'restore') OR (o.action = 'restore' AND EXISTS (
        SELECT 1 FROM change_unit u WHERE u.op_id = o.op_id AND u.unit_type IN (" . $marks($unitTypes) . '))))';
    return [$sql, [...$params, ...$unitTypes]];
}

/** 種類 => 画面に出す名前（ライブ・日程・バンド・メンバー…） */
function change_type_names(): array
{
    return ['live' => 'ライブ', 'day' => '日程', 'band' => 'バンド'] + array_map(static fn($d) => $d['name'], CHANGE_ENTITIES);
}

/**
 * 変わったもの（バンド・日程・ライブ・メンバーなど）のページの URL をまとめて引く。今は無いものは入らない
 * @param array<int, array{type: string, id: int}> $units
 * @return array<string, string> "band:12" => "band?id=12"（日程はそのライブのページ）
 */
function change_unit_urls(PDO $pdo, array $units): array
{
    $ids = array_fill_keys(CHANGE_UNIT_ORDER, []);
    foreach ($units as $u) {
        $ids[$u['type']][] = (int)$u['id'];
    }
    $urls = [];
    $sql = [
        'live' => 'SELECT live_id AS id, live_id FROM live WHERE live_id IN (%s)',
        'day'  => 'SELECT live_day_id AS id, live_id FROM live_day WHERE live_day_id IN (%s)',
        'band' => 'SELECT band_id AS id, NULL AS live_id FROM band WHERE band_id IN (%s)',
    ];
    foreach (CHANGE_ENTITIES as $type => $def) { // 表・列の名前は定数だけ
        $sql[$type] = "SELECT `{$def['key']}` AS id, NULL AS live_id FROM `{$def['table']}` WHERE `{$def['key']}` IN (%s)";
    }
    foreach ($ids as $type => $list) {
        if (!$list) {
            continue;
        }
        $list = array_values(array_unique($list));
        $st = $pdo->prepare(sprintf($sql[$type], implode(',', array_fill(0, count($list), '?'))));
        $st->execute($list);
        foreach ($st as $r) {
            $urls[$type . ':' . $r['id']] = isset(CHANGE_ENTITIES[$type]) ? CHANGE_ENTITIES[$type]['url'] . (int)$r['id']
                : ($type === 'band' ? 'band?id=' . (int)$r['id'] : 'live?id=' . (int)$r['live_id']);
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

    if ($type === 'member') {
        return change_diff_member($pdo, $now, $before);
    }
    if ($type === 'user') {
        return change_diff_user($pdo, $now, $before);
    }
    if (isset(CHANGE_ENTITIES[$type])) {
        return change_diff_entity($type, $now, $before);
    }

    if ($type === 'live') {
        $n = $now['live'] ?? null;
        $b = $before['live'];
        $add('年度', $val($n, 'fiscal_year'), $val($b, 'fiscal_year'));
        $add('ライブ名', $val($n, 'name'), $val($b, 'name'));
        $add('YouTube', $val($n, 'youtube_url'), $val($b, 'youtube_url'));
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
 * 会場・アーティスト・楽器の違い（CHANGE_ENTITIES の fields と lists で比べる）。「今」「戻した後」は change_diff と同じ形で返す
 */
function change_diff_entity(string $type, ?array $now, array $before): array
{
    $def = CHANGE_ENTITIES[$type];
    $rows = [];
    $add = static function (string $name, string $a, string $b) use (&$rows): void {
        if ($a !== $b) {
            $rows[] = [$name, $a === '' ? '（なし）' : $a, $b === '' ? '（なし）' : $b];
        }
    };
    $n = $now['row'] ?? null;
    $b = $before['row'];
    foreach ($def['fields'] as $col => $label) {
        $add($label, $n === null ? '' : (string)($n[$col] ?? ''), (string)($b[$col] ?? ''));
    }
    foreach ($def['lists'] as $table => $label) {
        $add($label, change_list_text($table, $now[$table] ?? []), change_list_text($table, $before[$table] ?? []));
    }
    return $rows;
}

/** 子の表の行を、1行に1つの文字にする（会場の最寄り駅・機材、アーティストの別名） */
function change_list_text(string $table, array $list): string
{
    $lines = [];
    if ($table === 'venue_station' || $table === 'venue_equipment') {
        usort($list, static fn($x, $y) => $x['sort_order'] <=> $y['sort_order']);
    }
    foreach ($list as $r) {
        $lines[] = match ($table) {
            'venue_station'   => $r['station_name'] . '駅 徒歩' . $r['walk_minutes'] . '分',
            'venue_equipment' => trim($r['category'] . ' ' . ($r['maker'] ?? '') . ' ' . $r['model_name']
                . (($r['cabinet'] ?? '') !== '' ? ' ' . $r['cabinet'] : '') . ((int)$r['quantity'] > 1 ? ' ×' . $r['quantity'] : '')
                . (($r['note'] ?? '') !== '' ? '（' . $r['note'] . '）' : '')),
            'artist_alias'    => $r['name'],
            default           => '',
        };
    }
    if ($table === 'artist_alias') {
        sort($lines);
    }
    return implode("\n", $lines); // 1行に1つ
}

/** アカウントの違い（権限・紐付けるメンバー） */
function change_diff_user(PDO $pdo, ?array $now, array $before): array
{
    $role = static fn(?array $snap): string => $snap === null ? '' : (!empty($snap['row']['is_admin']) ? '管理者' : (!empty($snap['row']['is_executive']) ? '幹部' : '一般'));
    $member = static fn(?array $snap): string => $snap === null || ($snap['row']['member_id'] ?? null) === null ? '' : change_name($pdo, 'member', (int)$snap['row']['member_id']);
    $rows = [];
    foreach ([['権限', $role], ['メンバー', $member]] as [$label, $f]) {
        $a = $f($now);
        $b = $f($before);
        if ($a !== $b) {
            $rows[] = [$label, $a === '' ? '（なし）' : $a, $b === '' ? '（なし）' : $b];
        }
    }
    return $rows;
}

/** メンバーの違い。「今」「戻した後」は change_diff と同じ形で返す */
function change_diff_member(PDO $pdo, ?array $now, array $before): array
{
    $rows = [];
    $add = static function (string $name, string $a, string $b) use (&$rows): void {
        if ($a !== $b) {
            $rows[] = [$name, $a === '' ? '（なし）' : $a, $b === '' ? '（なし）' : $b];
        }
    };
    $n = $now['row'] ?? null;
    $b = $before['row'];
    $val = static fn(?array $row, string $col): string => $row === null ? '' : (string)($row[$col] ?? '');
    $add('名前', $val($n, 'name'), $val($b, 'name'));
    $add('ふりがな', $val($n, 'name_kana'), $val($b, 'name_kana'));
    $add('メッセージ', $val($n, 'bio'), $val($b, 'bio'));
    $add('入部年度', $val($n, 'entry_year'), $val($b, 'entry_year'));
    $add('学部', $val($n, 'faculty'), $val($b, 'faculty'));
    $app = static fn(?array $r): string => $r === null || $r['music_app'] === null ? '' : (MUSIC_APPS[$r['music_app']] ?? (string)$r['music_app']);
    $add('音楽アプリ', $app($n), $app($b));
    $add('退会済み', !empty($n['retired']) ? '✓' : '', !empty($b['retired']) ? '✓' : '');

    static $roleNames = null;
    $roleNames ??= $pdo->query('SELECT role_id, name FROM role')->fetchAll(PDO::FETCH_KEY_PAIR);
    $roles = static function (?array $snap) use ($roleNames): string {
        $names = array_map(static fn($r) => $roleNames[$r['role_id']] ?? '（削除済み）', $snap['member_role'] ?? []);
        sort($names);
        return implode("\n", $names); // 1行に1つ
    };
    $add('係', $roles($now), $roles($before));

    $albums = static function (?array $snap): string {
        $list = $snap['member_favorite_album'] ?? [];
        usort($list, static fn($x, $y) => $x['sort_order'] <=> $y['sort_order']);
        return implode("\n", array_map(static fn($a) => $a['title'] . '（' . $a['artist_name'] . '）', $list));
    };
    $add('好きなアルバム', $albums($now), $albums($before));

    $account = static function (?array $snap) use ($pdo): string {
        $id = $snap['user_id'] ?? null;
        if ($id === null) {
            return '';
        }
        $st = $pdo->prepare('SELECT login_id FROM user_account WHERE user_id = ?');
        $st->execute([$id]);
        $login = $st->fetchColumn();
        return $login === false ? '（削除済み）' : (string)$login;
    };
    $add('アカウント', $account($now), $account($before));
    return $rows;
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
