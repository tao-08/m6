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
    foreach (['Hotei', 'NeckGrain', 'BoardGrain', 'NeckFinish', 'BodyFinish', 'Fret', 'PuColorC', 'PuColorR', 'Lid', 'Peg', 'PegButton', 'PegColor', 'Knob', 'Knobs', 'KnobColor', 'KnobColors', 'Tip', 'Tips', 'ScrewColor', 'Fit', 'Off', 'Tone'] as $name) { // 標準は足さない（前に保存した文字列と同じ形のまま）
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
        $st = $pdo->prepare('SELECT CONCAT(kind, parts), owner_user_id FROM instrument_favorite WHERE user_id = ?');
        $st->execute([$userId]);
        $holders = $st->fetchAll(PDO::FETCH_KEY_PAIR);
    }
    return array_map(static fn(array $r): array => ['kind' => $r['kind'], 'parts' => $r['parts'], 'memo' => $r['memo']]
        + ($exhibited === null ? [] : ['exhibit' => isset($exhibited[$r['kind'] . $r['raw']])])
        + ($stickers === null ? [] : ['stickers' => instrument_stickers_decode($stickers[$r['kind'] . $r['raw']] ?? null)])
        + ($holders === null ? [] : ['holder' => $holders[$r['kind'] . $r['raw']] ?? null]), $rows);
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

/** 持ち主の列があるか（migrations/209 を流す前のサーバーでは false） */
function instrument_owner_ready(PDO $pdo): bool
{
    try {
        $pdo->query('SELECT owner_user_id FROM instrument_favorite LIMIT 0');
    } catch (PDOException $e) {
        if (in_array($e->getCode(), ['42S02', '42S22'], true)) {
            return false;
        }
        throw $e;
    }
    return true;
}

/** 持ち主に選べる人（本人以外の、メンバーに紐付いた退会していないアカウント）。[user_id => ['name' => メンバー名（重ならない）, 'name_kana' => ふりがな]] */
function instrument_owner_options(PDO $pdo, int $userId): array
{
    $st = $pdo->prepare('SELECT u.user_id, m.name, m.name_kana FROM user_account u JOIN member m ON m.member_id = u.member_id
        WHERE u.deactivated_at IS NULL AND u.user_id <> ? ORDER BY m.name');
    $st->execute([$userId]);
    return $st->fetchAll(PDO::FETCH_UNIQUE | PDO::FETCH_ASSOC);
}

/** 持ち主を決める（null = 作った人）。選べない人なら false */
function instrument_favorite_owner(PDO $pdo, int $userId, string $kind, array $parts, ?int $ownerId): bool
{
    $ownerId = $ownerId === $userId ? null : $ownerId; // 作った人を選ぶのは「自分」と同じ
    if ($ownerId !== null && !isset(instrument_owner_options($pdo, $userId)[$ownerId])) {
        return false;
    }
    $st = $pdo->prepare('UPDATE instrument_favorite SET owner_user_id = ? WHERE user_id = ? AND kind = ? AND parts = ?');
    foreach (instrument_favorite_rows($pdo, $userId) as $r) {
        if ($r['kind'] === $kind && $r['parts'] === $parts) {
            $st->execute([$ownerId, $userId, $kind, $r['raw']]);
        }
    }
    return true;
}

/** 持ち主として名前が出ている人（公開していて、持ち主を決めている）。いなければ null */
function instrument_shown_owner(PDO $pdo, int $userId, string $kind, array $parts): ?int
{
    foreach (instrument_favorite_list($pdo, $userId) ?? [] as $r) {
        if ($r['kind'] === $kind && $r['parts'] === $parts && ($r['exhibit'] ?? false)) {
            return isset($r['holder']) ? (int)$r['holder'] : null;
        }
    }
    return null;
}

/** 持ち主に通知する。公開の切り替えを繰り返しても、同じ人からは1日1回まで */
function instrument_owner_notify(PDO $pdo, int $makerId, int $ownerId): void
{
    $st = $pdo->prepare('SELECT COALESCE(game_name, name) FROM user_account WHERE user_id = ?');
    $st->execute([$makerId]);
    $title = $st->fetchColumn() . 'さんの楽器の持ち主になりました';
    $st = $pdo->prepare('SELECT 1 FROM notice WHERE target_user_id = ? AND title = ? AND created_at > NOW() - INTERVAL 1 DAY');
    $st->execute([$ownerId, $title]);
    if ($st->fetchColumn()) {
        return;
    }
    $st = $pdo->prepare('SELECT member_id FROM user_account WHERE user_id = ?');
    $st->execute([$ownerId]);
    $link = 'member?id=' . (int)$st->fetchColumn();
    $pdo->exec("INSERT IGNORE INTO notice_category (name) VALUES ('システム')");
    $cat = (int)$pdo->query("SELECT category_id FROM notice_category WHERE name = 'システム'")->fetchColumn();
    $pdo->prepare('INSERT INTO notice (target_user_id, category_id, is_important, title, body, link_url) VALUES (?, ?, 0, ?, ?, ?)')
        ->execute([$ownerId, $cat, $title, '持ち主は、楽器を開くと外せます。', $link]);
}

/** 持ち主本人が自分を外す。$parts は instrument_favorite_clean の戻り値 */
function instrument_favorite_disown(PDO $pdo, int $ownerId, string $kind, array $parts): void
{
    if (!instrument_owner_ready($pdo)) {
        return;
    }
    $st = $pdo->prepare('SELECT user_id, parts FROM instrument_favorite WHERE owner_user_id = ? AND kind = ?');
    $st->execute([$ownerId, $kind]);
    $up = $pdo->prepare('UPDATE instrument_favorite SET owner_user_id = NULL WHERE user_id = ? AND kind = ? AND parts = ? AND owner_user_id = ?');
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        if (instrument_favorite_clean($kind, json_decode((string)$r['parts'], true), true) === $parts) {
            $up->execute([$r['user_id'], $kind, $r['parts'], $ownerId]);
        }
    }
}

const INSTRUMENT_GALLERY_MAX = 60; // 「ギャラリー」に流す数（新しく公開した順）

/**
 * 展示中の楽器。名前は持ち主が決まっていれば持ち主の本名（maker に作った人）、なければ作った人の名義（game_name）か本名。
 * 列が無ければ空。$ownerId = その人が持ち主の分だけ。$viewerId が持ち主の楽器には held を付ける。
 * $admin = 管理者が編集する一覧。作った人と持ち主の user_id（by・holder）を付ける
 */
function instrument_gallery(PDO $pdo, ?int $ownerId = null, ?int $viewerId = null, bool $admin = false): array
{
    if (!instrument_exhibit_ready($pdo)) {
        return [];
    }
    $stickers = instrument_stickers_ready($pdo) ? 'f.stickers' : 'NULL';
    $holder = instrument_owner_ready($pdo) ? 'f.owner_user_id' : 'NULL';
    $st = $pdo->prepare('SELECT f.user_id, f.kind, f.parts, f.memo, ' . $stickers . ' AS stickers, COALESCE(u.game_name, u.name) AS maker,
            o.user_id AS holder, o.name AS holder_name
        FROM instrument_favorite f JOIN user_account u ON u.user_id = f.user_id
        LEFT JOIN user_account o ON o.user_id = ' . $holder . '
        WHERE f.exhibited_at IS NOT NULL' . ($ownerId === null ? '' : ' AND COALESCE(' . $holder . ', f.user_id) = ?') . ' ORDER BY f.exhibited_at DESC, f.user_id, f.kind, f.parts
        LIMIT ' . INSTRUMENT_GALLERY_MAX);
    $st->execute($ownerId === null ? [] : [$ownerId]);
    $rows = $st->fetchAll(PDO::FETCH_ASSOC);
    $out = [];
    foreach ($rows as $r) {
        $parts = instrument_favorite_clean($r['kind'], json_decode((string)$r['parts'], true), true);
        if ($parts !== null) {
            $held = $r['holder'] !== null;
            $out[] = ['kind' => $r['kind'], 'parts' => $parts, 'memo' => (string)$r['memo'], 'name' => (string)($held ? $r['holder_name'] : $r['maker']), 'owner' => (int)$r['user_id'],
                'stickers' => instrument_stickers_decode($r['stickers'])]
                + ($held ? ['maker' => (string)$r['maker']] : [])
                + ($held && (int)$r['holder'] === $viewerId ? ['held' => true] : [])
                + ($admin ? ['by' => (int)$r['user_id'], 'holder' => $held ? (int)$r['holder'] : null, 'exhibit' => true] : []);
        }
    }
    return $out;
}

/** 登録する（$on）・外す。上限で登録できなければ false。$parts は instrument_favorite_clean、$stickers は instrument_stickers_clean の戻り値 */
function instrument_favorite_set(PDO $pdo, int $userId, string $kind, array $parts, bool $on, ?array $stickers = null): bool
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
