<?php
/**
 * =====================================================================
 *  lib/instrument_favorite.php — 楽器シミュレーターのお気に入りの検証と DB
 * =====================================================================
 *  楽器の部品はアビーコレクションの顔と同じ項目なので、検証は face_parts_clean（lib/face.php）を使う。
 *  保存するのは、その楽器の項目（gt…・ba…・kb…）と、ネジの有無。左利きのときだけ lefty = 1 を足す。貼ったステッカーは別の列（stickers）に持つ。
 * =====================================================================
 */
declare(strict_types=1);
require_once __DIR__ . '/face.php';

const INSTRUMENT_FAVORITE_MAX = 50; // 1人が登録できる数
const INSTRUMENT_KINDS = ['gt', 'ba', 'kb'];
const INSTRUMENT_MEMO_MAX = 100;
const INSTRUMENT_PLACED_MAX = 40; // 1つの楽器に保存するステッカーの数

/** 保存する形（キーの順が固定の配列）にそろえる。種類や値がおかしければ null。$stored は face_parts_clean と同じ */
function instrument_favorite_clean(mixed $kind, mixed $in, bool $stored = false): ?array
{
    if (!in_array($kind, INSTRUMENT_KINDS, true) || !is_array($in)) {
        return null;
    }
    $screws = $in['screws'] ?? 0;
    $lefty = $in['lefty'] ?? 0;
    $parts = face_parts_clean(array_filter($in, static fn($k): bool => str_starts_with((string)$k, $kind), ARRAY_FILTER_USE_KEY), $stored);
    if ($parts === null || ($screws !== 0 && $screws !== 1) || ($lefty !== 0 && $lefty !== 1)) {
        return null;
    }
    $out = array_filter($parts, static fn(string $k): bool => str_starts_with($k, $kind), ARRAY_FILTER_USE_KEY);
    foreach (['Hotei', 'NeckGrain', 'BoardGrain', 'NeckFinish', 'BodyFinish', 'Fret', 'PuColorC', 'PuColorR', 'Lid', 'Peg', 'PegButton', 'PegColor', 'Knob', 'Knobs', 'KnobColor', 'KnobColors', 'Tip', 'Tips', 'ScrewColor', 'Fit', 'Off', 'Tone', 'Metals'] as $name) { // 標準は足さない（前に保存した文字列と同じ形のまま）
        $key = $kind . $name;
        if (isset($out[$key]) && $out[$key] === FACE_FIELDS[$key][2]) {
            unset($out[$key]);
        }
    }
    if ($kind !== 'kb') {
        $out['screws'] = $screws;
        if ($lefty === 1) { // 右利きでは足さない（前に保存した文字列と同じ形のまま）
            $out['lefty'] = 1;
        }
    }
    return $out;
}

/** 貼ったステッカー（assets/instrument_stickers.js の形）。多すぎる分は古いものから捨てる。形がおかしければ null */
function instrument_stickers_clean(mixed $in): ?array
{
    if (!is_array($in) || !array_is_list($in)) {
        return null;
    }
    $out = [];
    foreach (array_slice($in, -INSTRUMENT_PLACED_MAX) as $s) {
        $image = is_array($s) ? ($s['image'] ?? null) : null;
        if (!is_string($image) || !preg_match('/\A[a-z0-9]{1,12}\z/', $image)) {
            return null;
        }
        $row = ['image' => $image];
        $side = (bool)($s['side'] ?? false); // 側面に貼ったものは、高さ z と面の向き angle も持つ
        foreach (array_merge(['x', 'y', 'size', 'turn'], $side ? ['z', 'angle'] : []) as $k) {
            $v = $s[$k] ?? null;
            if ((!is_int($v) && !is_float($v)) || !is_finite((float)$v) || abs($v) > 360) {
                return null;
            }
            $row[$k] = round((float)$v, 4);
        }
        $row['back'] = (bool)($s['back'] ?? false);
        $out[] = $side ? ['image' => $image, 'x' => $row['x'], 'y' => $row['y'], 'size' => $row['size'], 'turn' => $row['turn'], 'back' => $row['back'], 'side' => true, 'z' => $row['z'], 'angle' => $row['angle']] : $row;
    }
    return $out;
}

/** ステッカーを保存する列があるか（migrations/204 を流す前のサーバーでは false） */
function instrument_stickers_ready(PDO $pdo): bool
{
    try {
        $pdo->query('SELECT stickers FROM instrument_favorite LIMIT 0');
    } catch (PDOException $e) {
        if (in_array($e->getCode(), ['42S02', '42S22'], true)) {
            return false;
        }
        throw $e;
    }
    return true;
}

/** 保存した文字列を戻す。保存していない（この機能より前の登録）・壊れていれば null */
function instrument_stickers_decode(mixed $json): ?array
{
    return is_string($json) ? instrument_stickers_clean(json_decode($json, true)) : null;
}

/** 貼ったステッカーを書き換える。その組み合わせが登録に無ければ false */
function instrument_favorite_stickers(PDO $pdo, int $userId, string $kind, array $parts, array $stickers): bool
{
    $st = $pdo->prepare('UPDATE instrument_favorite SET stickers = ? WHERE user_id = ? AND kind = ? AND parts = ?');
    $found = false;
    foreach (instrument_favorite_rows($pdo, $userId) as $r) {
        if ($r['kind'] === $kind && $r['parts'] === $parts) {
            $st->execute([json_encode($stickers), $userId, $kind, $r['raw']]);
            $found = true;
        }
    }
    return $found;
}

/** メモ。前後の空白を除き、改行は \n にそろえる。空でもよい。長すぎる・文字でないものは null */
function instrument_memo_clean(mixed $in): ?string
{
    if (!is_string($in) || !mb_check_encoding($in, 'UTF-8')) {
        return null;
    }
    $memo = str_replace(["\r\n", "\r"], "\n", $in);
    $memo = (string)preg_replace('/\A[\s\x{3000}]+|[\s\x{3000}]+\z/u', '', $memo);
    return mb_strlen($memo) > INSTRUMENT_MEMO_MAX || preg_match('/[^\P{Cc}\n]/u', $memo) ? null : $memo;
}

/** 本人の登録を新しい順に。[['kind' => 'gt', 'parts' => [...], 'memo' => '', 'raw' => 保存した文字列], ...] */
function instrument_favorite_rows(PDO $pdo, int $userId): array
{
    $st = $pdo->prepare('SELECT kind, parts, memo FROM instrument_favorite WHERE user_id = ? ORDER BY created_at DESC, kind, parts');
    $st->execute([$userId]);
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $parts = instrument_favorite_clean($r['kind'], json_decode((string)$r['parts'], true), true);
        if ($parts !== null) {
            $out[] = ['kind' => $r['kind'], 'parts' => $parts, 'memo' => (string)$r['memo'], 'raw' => $r['parts']];
        }
    }
    return $out;
}

/** 画面に渡す一覧。表や列が無い（migrations/200 を流す前の）サーバーでは null */
function instrument_favorite_list(PDO $pdo, int $userId): ?array
{
    try {
        $rows = instrument_favorite_rows($pdo, $userId);
    } catch (PDOException $e) {
        if (in_array($e->getCode(), ['42S02', '42S22'], true)) {
            return null;
        }
        throw $e;
    }
    $exhibited = instrument_exhibited_raws($pdo, $userId);
    $stickers = null; // 列が無ければ null のまま（画面は保存しない）
    if (instrument_stickers_ready($pdo)) {
        $st = $pdo->prepare('SELECT CONCAT(kind, parts), stickers FROM instrument_favorite WHERE user_id = ?');
        $st->execute([$userId]);
        $stickers = $st->fetchAll(PDO::FETCH_KEY_PAIR);
    }
    $holders = null;
    if (instrument_owner_ready($pdo)) {
        $st = $pdo->prepare('SELECT CONCAT(kind, parts), owner_member_id, owner_name, show_maker FROM instrument_favorite WHERE user_id = ?');
        $st->execute([$userId]);
        $holders = $st->fetchAll(PDO::FETCH_UNIQUE | PDO::FETCH_ASSOC);
    }
    return array_map(static fn(array $r): array => ['kind' => $r['kind'], 'parts' => $r['parts'], 'memo' => $r['memo']]
        + ($exhibited === null ? [] : ['exhibit' => isset($exhibited[$r['kind'] . $r['raw']])])
        + ($stickers === null ? [] : ['stickers' => instrument_stickers_decode($stickers[$r['kind'] . $r['raw']] ?? null)])
        + ($holders === null ? [] : ['holder' => $holders[$r['kind'] . $r['raw']]['owner_member_id'] ?? null,
            'ownerName' => $holders[$r['kind'] . $r['raw']]['owner_name'] ?? null,
            'showMaker' => (bool)($holders[$r['kind'] . $r['raw']]['show_maker'] ?? true)]), $rows);
}

/** 展示に使う列があるか（migrations/202 を流す前のサーバーでは false） */
function instrument_exhibit_ready(PDO $pdo): bool
{
    try {
        $pdo->query('SELECT exhibited_at FROM instrument_favorite LIMIT 0');
    } catch (PDOException $e) {
        if (in_array($e->getCode(), ['42S02', '42S22'], true)) {
            return false;
        }
        throw $e;
    }
    return true;
}

/** 本人が展示中の組み合わせ（キーは kind + 保存した文字列）。列が無ければ null */
function instrument_exhibited_raws(PDO $pdo, int $userId): ?array
{
    if (!instrument_exhibit_ready($pdo)) {
        return null;
    }
    $st = $pdo->prepare('SELECT CONCAT(kind, parts) FROM instrument_favorite WHERE user_id = ? AND exhibited_at IS NOT NULL');
    $st->execute([$userId]);
    return array_fill_keys($st->fetchAll(PDO::FETCH_COLUMN), true);
}

/** 展示する（$on）・やめる。展示中の楽器をもう一度 on にしても並び順は変わらない */
function instrument_favorite_exhibit(PDO $pdo, int $userId, string $kind, array $parts, bool $on): void
{
    $st = $pdo->prepare('UPDATE instrument_favorite SET exhibited_at = ' . ($on ? 'COALESCE(exhibited_at, NOW())' : 'NULL')
        . ' WHERE user_id = ? AND kind = ? AND parts = ?');
    foreach (instrument_favorite_rows($pdo, $userId) as $r) {
        if ($r['kind'] === $kind && $r['parts'] === $parts) {
            $st->execute([$userId, $kind, $r['raw']]);
        }
    }
}

/** 所有者の列があるか（migrations/210 を流す前のサーバーでは false） */
function instrument_owner_ready(PDO $pdo): bool
{
    try {
        $pdo->query('SELECT owner_member_id, owner_name, show_maker FROM instrument_favorite LIMIT 0');
    } catch (PDOException $e) {
        if (in_array($e->getCode(), ['42S02', '42S22'], true)) {
            return false;
        }
        throw $e;
    }
    return true;
}

/** 所有者に選べるメンバー。[member_id => ['name' => 名前（重ならない）, 'name_kana' => ふりがな]] */
function instrument_owner_options(PDO $pdo): array
{
    return $pdo->query('SELECT member_id, name, name_kana FROM member ORDER BY name')->fetchAll(PDO::FETCH_UNIQUE | PDO::FETCH_ASSOC);
}

const INSTRUMENT_ANONYMOUS = '匿名ユーザー';
const INSTRUMENT_OWNER_NAME_MAX = 50;

/**
 * 所有者を決める。$memberId = メンバー、$name = サークル外の名前（メンバーと同じ名前ならメンバー）。どちらも無ければ制作者。
 * 選べない・名前がおかしければ false
 */
function instrument_favorite_owner(PDO $pdo, int $userId, string $kind, array $parts, ?int $memberId, ?string $name = null): bool
{
    $name = trim((string)$name, " \t\u{3000}");
    if ($name !== '') {
        if (!mb_check_encoding($name, 'UTF-8') || mb_strlen($name) > INSTRUMENT_OWNER_NAME_MAX || preg_match('/\p{Cc}/u', $name)) {
            return false;
        }
        $st = $pdo->prepare('SELECT member_id FROM member WHERE name = ?');
        $st->execute([$name]);
        $found = $st->fetchColumn();
        if ($found !== false) {
            [$memberId, $name] = [(int)$found, ''];
        } else {
            $memberId = null;
        }
    }
    if ($memberId !== null) {
        if (!isset(instrument_owner_options($pdo)[$memberId])) {
            return false;
        }
        $st = $pdo->prepare('SELECT member_id FROM user_account WHERE user_id = ?');
        $st->execute([$userId]);
        if ((int)$st->fetchColumn() === $memberId) {
            $memberId = null; // 制作者を選ぶのは「自分」と同じ
        }
    }
    $st = $pdo->prepare('UPDATE instrument_favorite SET owner_member_id = ?, owner_name = ? WHERE user_id = ? AND kind = ? AND parts = ?');
    foreach (instrument_favorite_rows($pdo, $userId) as $r) {
        if ($r['kind'] === $kind && $r['parts'] === $parts) {
            $st->execute([$memberId, $name === '' ? null : $name, $userId, $kind, $r['raw']]);
        }
    }
    return true;
}

/** 制作者の名前をギャラリーに出すか */
function instrument_favorite_show_maker(PDO $pdo, int $userId, string $kind, array $parts, bool $show): void
{
    $st = $pdo->prepare('UPDATE instrument_favorite SET show_maker = ? WHERE user_id = ? AND kind = ? AND parts = ?');
    foreach (instrument_favorite_rows($pdo, $userId) as $r) {
        if ($r['kind'] === $kind && $r['parts'] === $parts) {
            $st->execute([(int)$show, $userId, $kind, $r['raw']]);
        }
    }
}

/** 所有者のメンバーとして名前が出ている人（公開していて、所有者がメンバー）。いなければ null */
function instrument_shown_owner(PDO $pdo, int $userId, string $kind, array $parts): ?int
{
    foreach (instrument_favorite_list($pdo, $userId) ?? [] as $r) {
        if ($r['kind'] === $kind && $r['parts'] === $parts && ($r['exhibit'] ?? false)) {
            return isset($r['holder']) ? (int)$r['holder'] : null;
        }
    }
    return null;
}

/** 所有者に通知する（アカウントがある人だけ）。公開の切り替えを繰り返しても、同じ人からは1日1回まで */
function instrument_owner_notify(PDO $pdo, int $makerId, int $memberId, bool $showMaker): void
{
    $st = $pdo->prepare('SELECT user_id FROM user_account WHERE member_id = ? AND deactivated_at IS NULL AND user_id <> ?');
    $st->execute([$memberId, $makerId]);
    $ownerId = (int)$st->fetchColumn();
    if (!$ownerId) {
        return;
    }
    $st = $pdo->prepare('SELECT name FROM user_account WHERE user_id = ?');
    $st->execute([$makerId]);
    $title = ($showMaker ? $st->fetchColumn() . 'さん' : INSTRUMENT_ANONYMOUS) . 'があなたの楽器を制作しました';
    $st = $pdo->prepare('SELECT 1 FROM notice WHERE target_user_id = ? AND title = ? AND created_at > NOW() - INTERVAL 1 DAY');
    $st->execute([$ownerId, $title]);
    if ($st->fetchColumn()) {
        return;
    }
    $pdo->exec("INSERT IGNORE INTO notice_category (name) VALUES ('システム')");
    $cat = (int)$pdo->query("SELECT category_id FROM notice_category WHERE name = 'システム'")->fetchColumn();
    $pdo->prepare('INSERT INTO notice (target_user_id, category_id, is_important, title, body, link_url) VALUES (?, ?, 0, ?, ?, ?)')
        ->execute([$ownerId, $cat, $title, '所有者は、楽器を開くと外せます。', 'member?id=' . $memberId]);
}

/** 所有者本人が自分を外す。$parts は instrument_favorite_clean の戻り値 */
function instrument_favorite_disown(PDO $pdo, int $memberId, string $kind, array $parts): void
{
    if (!instrument_owner_ready($pdo)) {
        return;
    }
    $st = $pdo->prepare('SELECT user_id, parts FROM instrument_favorite WHERE owner_member_id = ? AND kind = ?');
    $st->execute([$memberId, $kind]);
    $up = $pdo->prepare('UPDATE instrument_favorite SET owner_member_id = NULL WHERE user_id = ? AND kind = ? AND parts = ? AND owner_member_id = ?');
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        if (instrument_favorite_clean($kind, json_decode((string)$r['parts'], true), true) === $parts) {
            $up->execute([$r['user_id'], $kind, $r['parts'], $memberId]);
        }
    }
}

const INSTRUMENT_GALLERY_MAX = 60; // 「ギャラリー」に流す数（新しく公開した順）

const INSTRUMENT_GALLERY_TABS = ['all' => 'すべて', 'active' => '現役', 'near' => '上下3学年', 'grade' => '学年指定', 'other' => 'その他'];

/**
 * ギャラリーのタブに入るか。$entry = 所有者の入部年度（サークル外・不明・非公開の制作者は null = その他）。
 * $year = 学年指定の入部年度、$myEntry = 見る人の入部年度
 */
function instrument_gallery_in_tab(string $tab, ?int $entry, int $thisYear, ?int $year, ?int $myEntry): bool
{
    return match ($tab) {
        'active' => $entry !== null && $entry >= $thisYear - 3 && $entry <= $thisYear,
        'near'   => $entry !== null && $myEntry !== null && abs($entry - $myEntry) <= 3,
        'grade'  => $entry !== null && $entry === $year,
        'other'  => $entry === null,
        default  => true,
    };
}

/**
 * 展示中の楽器。名前は所有者が決まっていれば所有者（メンバー名かサークル外の名前）、なければ制作者の本名。
 * 所有者が決まっていれば owned を付ける。制作者は maker に入れる。制作者を公開しない楽器は maker を付けず、所有者がいなければ名前も空。
 * 列が無ければ空。$memberId = その人が所有者の分だけ。$viewer の所有の楽器には held を付ける。
 * $admin = 管理者が編集する一覧。制作者の user_id（by）と所有者（holder・ownerName）を付ける。
 * $keep = 所有者の入部年度を受け取って、出すかを返す（タブの絞り込み）
 */
function instrument_gallery(PDO $pdo, ?int $memberId = null, ?int $viewer = null, bool $admin = false, ?Closure $keep = null): array
{
    if (!instrument_exhibit_ready($pdo)) {
        return [];
    }
    $stickers = instrument_stickers_ready($pdo) ? 'f.stickers' : 'NULL';
    $ready = instrument_owner_ready($pdo);
    $holder = $ready ? 'f.owner_member_id' : 'NULL';
    $outside = $ready ? 'f.owner_name' : 'NULL';
    $show = $ready ? 'f.show_maker' : '1';
    $st = $pdo->prepare('SELECT f.user_id, f.kind, f.parts, f.memo, ' . $stickers . ' AS stickers, u.name AS maker, ' . $show . ' AS show_maker,
            o.member_id AS holder, o.name AS holder_name, ' . $outside . ' AS outside, o.entry_year AS holder_entry,
            m.entry_year AS maker_entry, m.member_id AS maker_member
        FROM instrument_favorite f JOIN user_account u ON u.user_id = f.user_id
        LEFT JOIN member m ON m.member_id = u.member_id
        LEFT JOIN member o ON o.member_id = ' . $holder . '
        WHERE f.exhibited_at IS NOT NULL'
        . ($memberId === null ? '' : ' AND (' . $holder . ' = ? OR (' . $holder . ' IS NULL AND ' . $outside . ' IS NULL AND u.member_id = ?))')
        . ' ORDER BY f.exhibited_at DESC, f.user_id, f.kind, f.parts');
    $st->execute($memberId === null ? [] : [$memberId, $memberId]);
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $parts = instrument_favorite_clean($r['kind'], json_decode((string)$r['parts'], true), true);
        if ($parts === null) {
            continue;
        }
        $member = $r['holder'] !== null;
        $held = $member || $r['outside'] !== null;
        $shown = (bool)$r['show_maker'];
        // 制作者を公開しない楽器は、本人以外には制作者のページにも出さない
        if (!$held && !$shown && $memberId !== null && $memberId !== $viewer) {
            continue;
        }
        // 名前を出さない制作者は、学年でも分けない
        $entry = $member ? $r['holder_entry'] : ($held || !$shown ? null : $r['maker_entry']);
        if ($keep !== null && !$keep($entry === null ? null : (int)$entry)) {
            continue;
        }
        $maker = $shown ? (string)$r['maker'] : '';
        // 表示する名前がメンバーならその人。サークル外の名前と非公開の制作者は null
        $face = $member ? $r['holder'] : ($held || !$shown ? null : $r['maker_member']);
        $out[] = ['kind' => $r['kind'], 'parts' => $parts, 'memo' => (string)$r['memo'], 'name' => (string)($member ? $r['holder_name'] : ($held ? $r['outside'] : $maker)), 'owner' => (int)$r['user_id'],
            'stickers' => instrument_stickers_decode($r['stickers'])]
            + ($held ? ['owned' => true] : [])
            + ($shown ? ['maker' => $maker] : [])
            + ($face === null ? [] : ['member' => (int)$face])
            + ($member && (int)$r['holder'] === $viewer ? ['held' => true] : [])
            + ($admin ? ['by' => (int)$r['user_id'], 'holder' => $member ? (int)$r['holder'] : null, 'ownerName' => $r['outside'], 'showMaker' => $shown, 'exhibit' => true] : []);
        if (count($out) >= INSTRUMENT_GALLERY_MAX) {
            break;
        }
    }
    return $out;
}

/** 登録する（$on）・外す。上限で登録できなければ false。$parts は instrument_favorite_clean、$stickers は instrument_stickers_clean の戻り値 */
function instrument_favorite_set(PDO $pdo, int $userId, string $kind, array $parts, bool $on, ?array $stickers = null, ?bool $exhibit = null): bool
{
    // 項目が後から増えると保存した文字列と変わるので、そろえ直した形どうしで比べる
    $rows = instrument_favorite_rows($pdo, $userId);
    $same = array_values(array_filter($rows, static fn(array $r): bool => $r['kind'] === $kind && $r['parts'] === $parts));
    if (!$on) {
        $del = $pdo->prepare('DELETE FROM instrument_favorite WHERE user_id = ? AND kind = ? AND parts = ?');
        foreach ($same as $r) {
            $del->execute([$userId, $kind, $r['raw']]);
        }
        return true;
    }
    if ($same) {
        return true;
    }
    if (count($rows) >= INSTRUMENT_FAVORITE_MAX) {
        return false;
    }
    $pdo->prepare('INSERT IGNORE INTO instrument_favorite (user_id, kind, parts) VALUES (?, ?, ?)')
        ->execute([$userId, $kind, json_encode($parts)]);
    if (instrument_exhibit_ready($pdo) && ($exhibit ?? true)) { // 登録のとき公開する（省いたら公開。上書きや既存分は変えない）
        instrument_favorite_exhibit($pdo, $userId, $kind, $parts, true);
    }
    if ($stickers !== null && instrument_stickers_ready($pdo)) {
        instrument_favorite_stickers($pdo, $userId, $kind, $parts, $stickers);
    }
    return true;
}

/** メモを書き換える。その組み合わせが登録に無ければ false */
function instrument_favorite_memo(PDO $pdo, int $userId, string $kind, array $parts, string $memo): bool
{
    $st = $pdo->prepare('UPDATE instrument_favorite SET memo = ? WHERE user_id = ? AND kind = ? AND parts = ?');
    $found = false;
    foreach (instrument_favorite_rows($pdo, $userId) as $r) {
        if ($r['kind'] === $kind && $r['parts'] === $parts) {
            $st->execute([$memo, $userId, $kind, $r['raw']]);
            $found = true;
        }
    }
    return $found;
}

/**
 * 登録の中身を、今の楽器（$to）で上書きする。メモ・公開・作った日時は残す。
 * 戻り値: 'ok' / 'missing'（$from の登録が無い）/ 'exists'（$to と同じ楽器が別に登録済み）
 */
function instrument_favorite_overwrite(PDO $pdo, int $userId, string $kind, array $from, array $to, ?array $stickers): string
{
    $rows = instrument_favorite_rows($pdo, $userId);
    $old = null;
    foreach ($rows as $r) {
        if ($r['kind'] !== $kind) {
            continue;
        }
        if ($r['parts'] === $from) {
            $old = $r;
        } elseif ($r['parts'] === $to) {
            return 'exists';
        }
    }
    if ($old === null) {
        return 'missing';
    }
    $st = $pdo->prepare('UPDATE instrument_favorite SET parts = ? WHERE user_id = ? AND kind = ? AND parts = ?');
    $st->execute([json_encode($to), $userId, $kind, $old['raw']]);
    if ($stickers !== null && instrument_stickers_ready($pdo)) {
        instrument_favorite_stickers($pdo, $userId, $kind, $to, $stickers);
    }
    return 'ok';
}
