<?php
/**
 * =====================================================================
 *  lib/instrument_favorite.php — 楽器シミュレーターのお気に入りの検証と DB
 * =====================================================================
 *  楽器の部品はアビーコレクションの顔と同じ項目なので、検証は face_parts_clean（lib/face.php）を使う。
 *  保存するのは、その楽器の項目（gt…・ba…・kb…）と、ネジの有無だけ。
 * =====================================================================
 */
declare(strict_types=1);
require_once __DIR__ . '/face.php';

const INSTRUMENT_FAVORITE_MAX = 50; // 1人が登録できる数
const INSTRUMENT_KINDS = ['gt', 'ba', 'kb'];
const INSTRUMENT_MEMO_MAX = 100;

/** 保存する形（キーの順が固定の配列）にそろえる。種類や値がおかしければ null。$stored は face_parts_clean と同じ */
function instrument_favorite_clean(mixed $kind, mixed $in, bool $stored = false): ?array
{
    if (!in_array($kind, INSTRUMENT_KINDS, true) || !is_array($in)) {
        return null;
    }
    $screws = $in['screws'] ?? 0;
    $parts = face_parts_clean(array_filter($in, static fn($k): bool => str_starts_with((string)$k, $kind), ARRAY_FILTER_USE_KEY), $stored);
    if ($parts === null || ($screws !== 0 && $screws !== 1)) {
        return null;
    }
    $out = array_filter($parts, static fn(string $k): bool => str_starts_with($k, $kind), ARRAY_FILTER_USE_KEY);
    if ($kind !== 'kb') {
        $out['screws'] = $screws;
    }
    return $out;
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
    return array_map(static fn(array $r): array => ['kind' => $r['kind'], 'parts' => $r['parts'], 'memo' => $r['memo']]
        + ($exhibited === null ? [] : ['exhibit' => isset($exhibited[$r['kind'] . $r['raw']])]), $rows);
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

const INSTRUMENT_GALLERY_MAX = 60; // 「みんなの楽器」に流す数（新しく公開した順）

/** 展示中の楽器。名前は名義（game_name）があれば名義。列が無ければ空 */
function instrument_gallery(PDO $pdo): array
{
    if (!instrument_exhibit_ready($pdo)) {
        return [];
    }
    $rows = $pdo->query('SELECT f.kind, f.parts, f.memo, COALESCE(u.game_name, u.name) AS name
        FROM instrument_favorite f JOIN user_account u ON u.user_id = f.user_id
        WHERE f.exhibited_at IS NOT NULL ORDER BY f.exhibited_at DESC, f.user_id, f.kind, f.parts
        LIMIT ' . INSTRUMENT_GALLERY_MAX)->fetchAll(PDO::FETCH_ASSOC);
    $out = [];
    foreach ($rows as $r) {
        $parts = instrument_favorite_clean($r['kind'], json_decode((string)$r['parts'], true), true);
        if ($parts !== null) {
            $out[] = ['kind' => $r['kind'], 'parts' => $parts, 'memo' => (string)$r['memo'], 'name' => (string)$r['name']];
        }
    }
    return $out;
}

/** 登録する（$on）・外す。上限で登録できなければ false。$parts は instrument_favorite_clean の戻り値 */
function instrument_favorite_set(PDO $pdo, int $userId, string $kind, array $parts, bool $on): bool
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
