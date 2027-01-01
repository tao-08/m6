<?php
/**
 * =====================================================================
 *  lib/history_master.php — 変更履歴: 係・会場・楽器・アーティストなど「1行で決まるマスター」の記録と元に戻す
 * =====================================================================
 *  ライブ・日程・バンド（lib/history.php）は中身が複雑なので専用に書いてある。
 *  こちらは「表の1行 ＋ その行に付いているもの」だけで済むものを、下の CHANGE_MASTERS に書くだけで履歴に出せる。
 *
 *  新しい種類を足すとき:
 *    1. CHANGE_MASTERS に1つ足す（表・主キー・名前の列・比べる列・付いているもの・戻せるか）
 *    2. lib/history.php の CHANGE_ACTIONS に操作名、CHANGE_TABLES に表を足す
 *    3. 変更する前に change_master_begin()、新しく作ったら change_master_created() を呼ぶ
 *    履歴の一覧・比べる表・戻す処理は、これだけで動く
 *
 *  付いているもの（記録は「変更前」の状態）
 *    rows … その行を指す行ごと持つ（係のメンバー、アーティストの別称など）。戻すときは消して入れ直す
 *    ids  … その行を指している行の ID だけ持つ（会場の日程、アーティストのバンドなど）。戻すときは向き先だけ戻す
 *  戻せない種類は 'restore' => false（記録だけ。戻すボタンを出さない）
 * =====================================================================
 */
declare(strict_types=1);

const CHANGE_MASTERS = [
    'role' => [
        'name' => '係', 'table' => 'role', 'pk' => 'role_id', 'title' => 'name', 'url' => 'admin_roles',
        'cols' => ['name' => '名前', 'sort_order' => '並び順'],
        'rows' => ['member_role' => 'role_id'],
        'restore' => true,
    ],
    'venue' => [
        'name' => '会場', 'table' => 'venue', 'pk' => 'venue_id', 'title' => 'name', 'url' => 'admin_venues',
        'cols' => ['name' => '名前', 'address' => '住所', 'website_url' => 'サイト', 'note' => 'メモ', 'sort_order' => '並び順'],
        'rows' => ['venue_station' => 'venue_id', 'venue_equipment' => 'venue_id'], // 最寄り駅・機材（画像は img_venue で別に残す）
        'ids' => ['live_day' => ['venue_id', 'live_day_id']],
        'restore' => true,
    ],
    'instrument' => [
        'name' => '楽器', 'table' => 'instrument', 'pk' => 'instrument_id', 'title' => 'name', 'url' => 'instruments',
        'cols' => ['short_name' => '略称', 'name' => '正式名称', 'color' => '色', 'sort_order' => '並び順'],
        'rows' => ['band_member' => 'instrument_id', 'song_performer' => 'instrument_id'], // song_performer は band_member を参照するので、後に入れる
        'ids' => ['song_tab' => ['instrument_id', 'tab_id'], 'song_part' => ['instrument_id', 'part_id']],
        'restore' => true,
    ],
    'member' => [
        'name' => 'メンバー', 'table' => 'member', 'pk' => 'member_id', 'title' => 'name', 'url' => 'member?id=%d',
        'cols' => ['name' => '名前', 'name_kana' => 'ふりがな', 'bio' => 'ひとこと', 'entry_year' => '入部年度', 'faculty' => '学部', 'music_app' => '音楽アプリ', 'retired' => '退会'],
        // 統合（merge_members）で付け替わるものを全部持つ。song_performer は band_member を参照するので、後に入れる
        'rows' => ['member_role' => 'member_id', 'band_member' => 'member_id', 'band_check_member' => 'member_id', 'song_performer' => 'member_id',
            'member_favorite_album' => 'member_id'],
        'ids' => ['user_account' => ['member_id', 'user_id'], 'face' => ['member_id', 'face_id']],
        'light' => ['member_role'], // 軽い記録（プロフィールの編集など）でも持つ付いているもの
        'restore' => true, // スケジュール・アンケートの閲覧など、統合で元から消えているものは戻らない
    ],
    'eat_review' => [
        'name' => '飲食店の口コミ', 'table' => 'eat_review', 'pk' => 'eat_review_id',
        'title' => '(SELECT p.name FROM eat_place p WHERE p.eat_place_id = eat_review.eat_place_id)', // 「お店の名前」（SQL の式）
        'url' => null,
        'cols' => ['genre' => 'ジャンル', 'price' => '予算', 'rating' => '評価', 'menu' => 'メニュー', 'comment' => 'ひとこと'],
        'parent' => ['eat_place', 'eat_place_id'], // 口コミが0件になるとお店の行も消えるので、一緒に持つ
        'restore' => true,
    ],
    'song_catalog' => [
        'name' => '曲カタログ', 'table' => 'song_catalog', 'pk' => 'catalog_id', 'title' => 'title', 'url' => null,
        'cols' => ['title' => '曲名', 'artist_name' => 'アーティスト'],
        'restore' => true,
    ],
    // 型紙の PDF は削除すると消えるので、記録だけ
    'sheet_template' => [
        'name' => 'セッティングシートの型紙', 'table' => 'sheet_template', 'pk' => 'template_id', 'title' => 'label', 'url' => null,
        'cols' => ['label' => '名前', 'pdf_path' => 'PDF', 'config' => '配置の設定'],
        'rows' => ['sheet_template_venue' => 'template_id'],
        'restore' => false,
    ],
    'board_category' => [
        'name' => '掲示板のカテゴリ', 'table' => 'board_category', 'pk' => 'category_id', 'title' => 'name', 'url' => null,
        'cols' => ['name' => '名前', 'color' => '色'],
        'restore' => true,
    ],
    // 削除は deleted_at に日時を入れるだけなので、戻せる
    'board_thread' => [
        'name' => 'スレッド', 'table' => 'board_thread', 'pk' => 'thread_id', 'title' => 'title', 'url' => 'board_thread?id=%d',
        'cols' => ['title' => 'タイトル', 'deleted_at' => '削除'],
        'restore' => true,
    ],
    'board_post' => [
        'name' => '書き込み', 'table' => 'board_post', 'pk' => 'post_id', 'title' => '(SELECT LEFT(p.body, 30) FROM board_post p WHERE p.post_id = board_post.post_id)', 'url' => null,
        'cols' => ['body' => '本文', 'deleted_at' => '削除'],
        'restore' => true,
    ],
    // アカウント: パスワードなどの秘密情報は記録しない（'select' に書いた列だけ持つ）。退会は認証情報を消す操作なので、記録だけ
    'account' => [
        'name' => 'アカウント', 'table' => 'user_account', 'pk' => 'user_id', 'title' => 'name', 'url' => 'users',
        'select' => ['user_id', 'name', 'is_admin', 'is_executive', 'member_id', 'deactivated_at'],
        'cols' => ['is_admin' => '管理者', 'is_executive' => '幹部', 'member_id' => 'メンバー', 'deactivated_at' => '退会'],
        'restore' => false,
    ],
    'artist' => [
        'name' => 'アーティスト', 'table' => 'artist', 'pk' => 'artist_id', 'title' => 'name', 'url' => 'artist?id=%d',
        'cols' => ['name' => '名前', 'name_kana' => 'ふりがな'],
        'rows' => ['artist_alias' => 'artist_id'],
        'ids' => ['band' => ['artist_id', 'band_id'], 'song' => ['artist_id', 'song_id']],
        'restore' => true,
    ],
    'notice' => [
        'name' => 'お知らせ', 'table' => 'notice', 'pk' => 'notice_id', 'title' => 'title', 'url' => 'notices',
        'cols' => ['title' => 'タイトル', 'body' => '本文'],
        'rows' => ['notice_image' => 'notice_id', 'notice_read' => 'notice_id'],
        'restore' => true,
    ],
    'special' => [
        'name' => 'スペシャルコンテンツ', 'table' => 'special_content', 'pk' => 'special_id', 'title' => 'title', 'url' => null,
        'cols' => ['title' => 'タイトル', 'author' => '作者', 'url' => 'URL', 'file_name' => 'ファイル'], 'file' => 'file_name',
        'rows' => ['special_view_year' => 'special_id', 'shirohon' => 'special_id', 'shirohon_page' => 'special_id', 'shirohon_rank' => 'special_id'],
        'restore' => true,
    ],
    'comment' => [
        'name' => 'コメント', 'table' => 'comment', 'pk' => 'comment_id', 'title' => '(LEFT(comment.body, 30))', 'url' => null,
        'cols' => ['body' => '本文', 'deleted_at' => '削除'],
        'restore' => true,
    ],
    'song_part' => [
        'name' => 'TAB のパート', 'table' => 'song_part', 'pk' => 'part_id', 'title' => "(CONCAT(song_part.song_key, ' ', song_part.part))", 'url' => null,
        'cols' => ['part' => 'パート'],
        'restore' => true,
    ],
    'song_meta' => [
        'name' => 'TAB のメモ', 'table' => 'song_meta', 'pk' => 'meta_id', 'title' => "(CONCAT(song_meta.song_key, ' ', song_meta.part))", 'url' => null,
        'cols' => ['memo' => 'メモ'],
        'rows' => ['song_meta_image' => 'meta_id'], // 軽い記録（メモだけ消す）では持たない
        'restore' => true,
    ],
    'song_link' => [
        'name' => 'リンク', 'table' => 'song_link', 'pk' => 'link_id', 'title' => 'title', 'url' => null,
        'cols' => ['part' => 'パート', 'url' => 'URL', 'label' => '表示名'],
        'rows' => ['song_link_practice' => 'link_id', 'song_link_chapter' => 'link_id', 'song_link_shared_mark' => 'link_id'],
        'restore' => true,
    ],
    'img_live' => [
        'name' => 'ライブの画像', 'table' => 'live_image', 'pk' => 'image_id', 'title' => "('ライブの画像')", 'url' => null,
        'cols' => ['file_name' => 'ファイル'], 'file' => 'file_name',
        'restore' => true,
    ],
    'img_notice' => [
        'name' => 'お知らせの画像', 'table' => 'notice_image', 'pk' => 'image_id', 'title' => "('お知らせの画像')", 'url' => null,
        'cols' => ['file_name' => 'ファイル'], 'file' => 'file_name',
        'restore' => true,
    ],
    'img_band' => [
        'name' => 'バンドの画像', 'table' => 'band_image', 'pk' => 'image_id', 'title' => "('バンドの画像')", 'url' => null,
        'cols' => ['file_name' => 'ファイル'], 'file' => 'file_name',
        'restore' => true,
    ],
    'img_band_audio' => [
        'name' => 'バンドの音源', 'table' => 'band_audio', 'pk' => 'image_id', 'title' => "('バンドの音源')", 'url' => null,
        'cols' => ['file_name' => 'ファイル'], 'file' => 'file_name',
        'restore' => true,
    ],
    'img_venue' => [
        'name' => '会場の画像', 'table' => 'venue_image', 'pk' => 'image_id', 'title' => "('会場の画像')", 'url' => null,
        'cols' => ['file_name' => 'ファイル'], 'file' => 'file_name',
        'restore' => true,
    ],
    'img_song_tab' => [
        'name' => 'TAB の画像', 'table' => 'song_tab_image', 'pk' => 'image_id', 'title' => "('TAB の画像')", 'url' => null,
        'cols' => ['file_name' => 'ファイル'], 'file' => 'file_name',
        'restore' => true,
    ],
    'img_song_meta' => [
        'name' => 'TAB のメモの画像', 'table' => 'song_meta_image', 'pk' => 'image_id', 'title' => "('TAB のメモの画像')", 'url' => null,
        'cols' => ['file_name' => 'ファイル'], 'file' => 'file_name',
        'restore' => true,
    ],
];

/** 付いているものを画面に出す名前。名前を並べるもの（NAMES）と件数だけのもの */
const CHANGE_MASTER_CHILD_LABELS = [
    'member_role' => 'メンバー', 'artist_alias' => '別称', 'live_day' => '日程', 'band_member' => '出演記録',
    'song_performer' => '曲ごとの演奏者', 'song_tab' => 'TAB 譜', 'song_part' => 'パート', 'band' => 'バンド', 'song' => '曲',
    'notice_image' => '画像', 'notice_read' => '既読', 'special_view_year' => '閲覧できる年度', 'song_meta_image' => '画像',
    'song_link_practice' => '練習の設定', 'song_link_chapter' => 'チャプター', 'song_link_shared_mark' => 'マーカー',
    'venue_station' => '最寄り駅', 'venue_equipment' => '機材',
    'band_check_member' => '確認依頼', 'member_favorite_album' => 'お気に入りアルバム', 'user_account' => 'アカウント', 'sheet_template_venue' => '会場',
];

function change_is_master(string $type): bool
{
    return isset(CHANGE_MASTERS[$type]);
}

// =====================================================================
//  記録する
// =====================================================================

/**
 * マスターの変更を1操作として記録する。変更する前に呼ぶ（変更前の状態を残すため）。
 *   記録に失敗しても本体の保存は止めない（null を返す。エラーはログに出す）
 * @param int[] $ids 変わる行の ID。$all = true なら、その種類の全行（並べ替え・初期設定に戻すなど）
 * @param bool $light true: 付いているもの（メンバー・出演記録など）は持たず、行だけ残す（全行を残すとき重いので）
 * @return ?int op_id（あとで change_master_created に渡す）
 */
function change_master_begin(PDO $pdo, string $type, string $summary, array $ids, bool $all = false, bool $light = false): ?int
{
    try {
        $def = CHANGE_MASTERS[$type];
        if ($all) {
            $ids = array_map('intval', $pdo->query("SELECT `{$def['pk']}` FROM `{$def['table']}`")->fetchAll(PDO::FETCH_COLUMN));
        }
        $op = change_begin($pdo, $type . '_edit', $summary);
        foreach (array_unique(array_map('intval', $ids)) as $id) {
            change_capture($pdo, $op, $type, $id, $light);
        }
        return $op;
    } catch (Throwable $e) {
        error_log('history master #' . $type . ': ' . $e->getMessage());
        return null;
    }
}

/** 同じ操作に、別の種類の行を足す（TAB のパートを消すと、メモやリンクも消える） */
function change_master_add(PDO $pdo, ?int $op, string $type, int $id): void
{
    if ($op === null) {
        return;
    }
    try {
        change_capture($pdo, $op, $type, $id);
    } catch (Throwable $e) {
        error_log('history master add: ' . $e->getMessage());
    }
}

/** この操作で新しく作った行（変更前は無かった）を記録する。作った後に呼ぶ。$op が null（記録できなかった）なら何もしない */
function change_master_created(PDO $pdo, ?int $op, string $type, int $id): void
{
    if ($op === null) {
        return;
    }
    try {
        change_created($pdo, $op, $type, $id);
    } catch (Throwable $e) {
        error_log('history master created: ' . $e->getMessage());
    }
}

/** 操作の説明を後で書き換える（追加のように、作ってから名前が決まるとき） */
function change_master_summary(PDO $pdo, ?int $op, string $summary): void
{
    if ($op !== null) {
        change_set_summary($pdo, $op, $summary);
    }
}

/**
 * 変更前から何も変わらなかった操作の記録を消す（画面の「保存」を押しただけの操作が履歴に積もらないように）。保存した後に呼ぶ
 */
function change_master_discard_if_same(PDO $pdo, ?int $op): void
{
    if ($op === null) {
        return;
    }
    try {
        $st = $pdo->prepare('SELECT unit_type, unit_id, snapshot FROM change_unit WHERE op_id = ?');
        $st->execute([$op]);
        foreach ($st->fetchAll() as $u) {
            $before = change_decode($u['snapshot']);
            $def = CHANGE_MASTERS[$u['unit_type']];
            $light = $before !== null && array_diff(array_keys(($def['rows'] ?? []) + ($def['ids'] ?? [])), array_keys($before)) !== []; // 付いているものが足りない = 軽い記録
            $now = change_snapshot($pdo, $u['unit_type'], (int)$u['unit_id'], $light);
            if ($before === null || $now === null || $before != $now) { // 追加・削除・変更があった
                return;
            }
        }
        $pdo->prepare('DELETE FROM change_op WHERE op_id = ?')->execute([$op]);
    } catch (Throwable $e) {
        error_log('history master discard: ' . $e->getMessage());
    }
}

// =====================================================================
//  今の状態・名前・URL
// =====================================================================

/** 今の状態を配列にする。無ければ null。$light = true は付いているものを持たない */
function change_master_snapshot(PDO $pdo, string $type, int $id, bool $light = false): ?array
{
    $def = CHANGE_MASTERS[$type];
    $cols = isset($def['select']) ? '`' . implode('`, `', $def['select']) . '`' : '*'; // 秘密の列を持つ表は、書いた列だけ
    $st = $pdo->prepare("SELECT $cols FROM `{$def['table']}` WHERE `{$def['pk']}` = ?"); // 表・列は定数の中のものだけ
    $st->execute([$id]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        return null;
    }
    $data = ['row' => $row];
    if (isset($def['parent'])) {
        [$parent, $key] = $def['parent'];
        $q = $pdo->prepare("SELECT * FROM `$parent` WHERE `$key` = ?");
        $q->execute([$row[$key]]);
        $data['parent'] = $q->fetch(PDO::FETCH_ASSOC) ?: null;
    }
    foreach ($def['rows'] ?? [] as $table => $fk) {
        if ($light && !in_array($table, $def['light'] ?? [], true)) {
            continue;
        }
        $q = $pdo->prepare("SELECT * FROM `$table` WHERE `$fk` = ?");
        $q->execute([$id]);
        $data[$table] = $q->fetchAll(PDO::FETCH_ASSOC);
    }
    foreach ($def['ids'] ?? [] as $table => [$fk, $idCol]) {
        if ($light) {
            continue;
        }
        try {
            $q = $pdo->prepare("SELECT `$idCol` FROM `$table` WHERE `$fk` = ? ORDER BY `$idCol`");
            $q->execute([$id]);
            $data[$table] = array_map('intval', $q->fetchAll(PDO::FETCH_COLUMN));
        } catch (PDOException $e) {
            if ($e->getCode() !== '42S02') { // まだ作っていない表（アビーコレクション）
                throw $e;
            }
            $data[$table] = [];
        }
    }
    return $data;
}

/** 画面に出す名前（広報）。種類の名前（係）は一覧が別に出す。無ければ「（削除済み）」 */
function change_master_label(PDO $pdo, string $type, int $id): string
{
    $def = CHANGE_MASTERS[$type];
    $col = str_starts_with($def['title'], '(') ? $def['title'] : "`{$def['title']}`"; // '(' で始まるものは SQL の式（定数の中のものだけ）
    $st = $pdo->prepare("SELECT $col FROM `{$def['table']}` WHERE `{$def['pk']}` = ?");
    $st->execute([$id]);
    $title = $st->fetchColumn();
    return $title === false ? '（削除済み）' : mb_substr((string)$title, 0, 150);
}

/** 今あるものの管理ページの URL。$ids は [id, ...] */
function change_master_urls(PDO $pdo, string $type, array $ids): array
{
    $def = CHANGE_MASTERS[$type];
    $ids = array_values(array_unique(array_map('intval', $ids)));
    if (!$ids || $def['url'] === null) {
        return [];
    }
    $st = $pdo->prepare("SELECT `{$def['pk']}` FROM `{$def['table']}` WHERE `{$def['pk']}` IN (" . implode(',', array_fill(0, count($ids), '?')) . ')');
    $st->execute($ids);
    $urls = [];
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $id) {
        $urls[$type . ':' . (int)$id] = str_contains($def['url'], '%d') ? sprintf($def['url'], (int)$id) : $def['url'] . '#row-' . (int)$id;
    }
    return $urls;
}

// =====================================================================
//  比べる表
// =====================================================================

/** 比べる表に出す値（コードで持っている値を、画面の言葉にする） */
function change_master_value(string $type, string $col, $v): string
{
    if ($v === null || $v === '') {
        return '';
    }
    if ($type === 'member' && $col === 'retired') {
        return (int)$v === 1 ? '退会済み' : ''; // 0 は「なし」と同じ扱い
    }
    if ($type === 'sheet_template' && $col === 'config') {
        return '版 ' . substr(md5((string)$v), 0, 6); // 長い設定は中身を出さず、変わったかだけ分かるようにする
    }
    if ($type === 'account') {
        if ($col === 'member_id') {
            return change_name(db(), 'member', (int)$v);
        }
        if ($col === 'deactivated_at') {
            return '退会済み';
        }
        return (int)$v === 1 ? 'はい' : ''; // 管理者・幹部
    }
    if ($col === 'file_name') {
        return 'あり';
    }
    if ($col === 'deleted_at') {
        return '削除済み';
    }
    if ($type === 'eat_review') {
        if ($col === 'genre' && defined('EAT_GENRES')) {
            return (string)(EAT_GENRES[$v] ?? $v);
        }
        if ($col === 'price' && defined('EAT_PRICES')) {
            return (string)(EAT_PRICES[(int)$v] ?? $v);
        }
        if ($col === 'rating') {
            return str_repeat('★', (int)$v);
        }
    }
    return (string)$v;
}

/** 2つの状態の違いを [項目名, 今, 戻した後] で返す（change_diff と同じ形） */
function change_master_diff(PDO $pdo, string $type, ?array $now, array $before): array
{
    $def = CHANGE_MASTERS[$type];
    $rows = [];
    $add = static function (string $name, string $a, string $b) use (&$rows): void {
        if ($a !== $b) {
            $rows[] = [$name, $a === '' ? '（なし）' : $a, $b === '' ? '（なし）' : $b];
        }
    };
    // アカウントの権限は2つの印を「区分」1行にまとめる（一般 → 幹部 → 管理者）
    $level = static fn(?array $s): string => $s === null ? '' : ((int)($s['row']['is_admin'] ?? 0) === 1 ? '管理者' : ((int)($s['row']['is_executive'] ?? 0) === 1 ? '幹部' : '一般'));
    foreach ($def['cols'] as $col => $label) {
        if ($type === 'account' && ($col === 'is_admin' || $col === 'is_executive')) {
            if ($col === 'is_admin') {
                $add('区分', $level($now), $level($before));
            }
            continue;
        }
        $add($label, $now === null ? '' : change_master_value($type, $col, $now['row'][$col] ?? null), change_master_value($type, $col, $before['row'][$col] ?? null));
    }
    // 付いているもの。「戻した後」の記録に無い（軽い記録）ものは比べない
    $names = static function (string $table, array $list) use ($pdo, $type): string {
        if ($table === 'member_role') {
            if ($type === 'member') { // メンバーの係（係の名前を並べる）
                $roles = array_column($pdo->query('SELECT role_id, name FROM role')->fetchAll(PDO::FETCH_ASSOC), 'name', 'role_id');
                return implode("\n", array_map(static fn($r) => $roles[$r['role_id']] ?? '（削除済み）', $list));
            }
            return implode("\n", array_map(static fn($r) => change_name($pdo, 'member', (int)$r['member_id']), $list));
        }
        if ($table === 'sheet_template_venue') {
            return implode("\n", array_map(static fn($r) => change_name($pdo, 'venue', (int)$r['venue_id']), $list));
        }
        if ($table === 'member_favorite_album') {
            return implode("\n", array_column($list, 'title'));
        }
        if ($table === 'artist_alias') {
            return implode("\n", array_column($list, 'name'));
        }
        if ($table === 'venue_station') { // 1行に1駅（並び順どおり）
            usort($list, static fn($x, $y) => $x['sort_order'] <=> $y['sort_order']);
            return implode("\n", array_map(static fn($r) => $r['station_name'] . '駅 徒歩' . $r['walk_minutes'] . '分', $list));
        }
        if ($table === 'venue_equipment') { // 1行に1機材（区分 メーカー 型番 キャビネット ×台数（メモ））
            usort($list, static fn($x, $y) => $x['sort_order'] <=> $y['sort_order']);
            return implode("\n", array_map(static fn($r) => implode(' ', array_filter([$r['category'], $r['maker'] ?? '', $r['model_name'], $r['cabinet'] ?? '',
                (int)$r['quantity'] > 1 ? '×' . $r['quantity'] : '', ($r['note'] ?? '') !== '' ? '（' . $r['note'] . '）' : ''], 'strlen')), $list));
        }
        return $list ? count($list) . ' 件' : '';
    };
    foreach (array_keys(($def['rows'] ?? []) + ($def['ids'] ?? [])) as $table) {
        // 顔は、非公開のものがあることも分からないように、数も出さない（元に戻すためだけに持つ）
        if ($table === 'face' || !array_key_exists($table, $before)) {
            continue;
        }
        $add($type === 'member' && $table === 'member_role' ? '係' : CHANGE_MASTER_CHILD_LABELS[$table], $names($table, $now[$table] ?? []), $names($table, $before[$table]));
    }
    return $rows;
}

// =====================================================================
//  元に戻す
// =====================================================================

/** この種類は元に戻せるか */
function change_master_restorable(string $type): bool
{
    return (CHANGE_MASTERS[$type]['restore'] ?? false) === true;
}

/**
 * その操作で作られた行を消す（戻す 2.）
 * @return string[] 消した行が持っていたファイル（確定した後で live_image_trash する）
 * @throws RuntimeException 使われていて消せないとき
 */
function restore_master_created(PDO $pdo, string $type, int $id): array
{
    $def = CHANGE_MASTERS[$type];
    $snap = change_master_snapshot($pdo, $type, $id);
    if ($snap === null) {
        return [];
    }
    $files = [];
    if (isset($def['file']) && ($snap['row'][$def['file']] ?? null) !== null) {
        $files[] = $snap['row'][$def['file']];
    }
    foreach (array_keys($def['rows'] ?? []) as $table) {
        foreach ($snap[$table] ?? [] as $row) {
            if (isset($row['file_name'])) {
                $files[] = $row['file_name'];
            }
        }
    }
    foreach (array_keys($def['rows'] ?? []) as $table) { // 付いている行（係のメンバーなど）は先に消す
        $fk = $def['rows'][$table];
        $pdo->prepare("DELETE FROM `$table` WHERE `$fk` = ?")->execute([$id]);
    }
    try {
        $pdo->prepare("DELETE FROM `{$def['table']}` WHERE `{$def['pk']}` = ?")->execute([$id]);
    } catch (PDOException $e) {
        if ($e->getCode() !== '23000') {
            throw $e;
        }
        throw new RuntimeException($def['name'] . 'が使われているので、追加を取り消せません');
    }
    if (isset($def['parent'])) { // 付いている行が無くなった親（口コミの無いお店）は残さない
        [$parent, $key] = $def['parent'];
        $pdo->prepare("DELETE FROM `$parent` WHERE `$key` = ? AND NOT EXISTS (SELECT 1 FROM `{$def['table']}` WHERE `$key` = ?)")
            ->execute([$snap['row'][$key], $snap['row'][$key]]);
    }
    return $files;
}

/**
 * 変更前の行を入れ直す（同じ ID で）。付いているものは restore_master_links で別に戻す（全部の行を入れてから）
 * @throws RuntimeException 同じ名前の行が別にあるとき
 */
function restore_master_row(PDO $pdo, string $type, int $id, array $snap): void
{
    $def = CHANGE_MASTERS[$type];
    $file = isset($def['file']) ? ($snap['row'][$def['file']] ?? null) : null;
    if ($file !== null && !live_image_untrash($file)) {
        throw new RuntimeException('削除から' . LIVE_TRASH_DAYS . '日を過ぎたファイルは戻せません');
    }
    try {
        if (isset($def['parent'], $snap['parent'])) {
            [$parent, $key] = $def['parent'];
            if (!change_row_exists($pdo, $parent, $key, (int)$snap['parent'][$key])) {
                change_insert($pdo, $parent, $snap['parent']);
            }
        }
        change_upsert($pdo, $def['table'], $def['pk'], $id, $snap['row']);
    } catch (PDOException $e) {
        if ($e->getCode() !== '23000') {
            throw $e;
        }
        throw new RuntimeException($def['name'] . 'を戻せません。同じものがすでにあるか、元の場所が削除されています');
    }
}

/**
 * 付いているものを戻す。
 * @return int 参照先が消えていて戻せなかった行の数
 */
function restore_master_links(PDO $pdo, string $type, int $id, array $snap): int
{
    $def = CHANGE_MASTERS[$type];
    $skipped = 0;
    foreach ($def['rows'] ?? [] as $table => $fk) {
        if (!array_key_exists($table, $snap)) {
            continue; // 軽い記録（並べ替えなど）は付いているものを持っていない
        }
        $pdo->prepare("DELETE FROM `$table` WHERE `$fk` = ?")->execute([$id]);
        foreach ($snap[$table] as $row) {
            if (isset($row['file_name']) && !live_image_untrash($row['file_name'])) {
                $skipped++; // 保管期間を過ぎてファイルが無い
                continue;
            }
            $cols = array_values(array_intersect(array_keys($row), change_columns($pdo, $table)));
            $st = $pdo->prepare("INSERT IGNORE INTO `$table` (`" . implode('`, `', $cols) . '`) VALUES (' . implode(', ', array_fill(0, count($cols), '?')) . ')');
            $st->execute(array_map(static fn($c) => $row[$c], $cols));
            $skipped += $st->rowCount() === 0 ? 1 : 0; // メンバーが消えているなどで入らなかった
        }
    }
    foreach ($def['ids'] ?? [] as $table => [$fk, $idCol]) {
        if (!array_key_exists($table, $snap) || !$snap[$table]) {
            continue;
        }
        $in = implode(',', array_fill(0, count($snap[$table]), '?'));
        $pdo->prepare("UPDATE `$table` SET `$fk` = ? WHERE `$idCol` IN ($in)")->execute([$id, ...$snap[$table]]);
    }
    if ($type === 'member' && function_exists('sync_account_names')) {
        sync_account_names($pdo, $id); // 付け替わったアカウントの名前を、このメンバーの名前にそろえる
    }
    return $skipped;
}
