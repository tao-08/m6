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

/** 本人の登録を新しい順に。[['kind' => 'gt', 'parts' => [...], 'raw' => 保存した文字列], ...] */
function instrument_favorite_rows(PDO $pdo, int $userId): array
{
    $st = $pdo->prepare('SELECT kind, parts FROM instrument_favorite WHERE user_id = ? ORDER BY created_at DESC, kind, parts');
    $st->execute([$userId]);
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $parts = instrument_favorite_clean($r['kind'], json_decode((string)$r['parts'], true), true);
        if ($parts !== null) {
            $out[] = ['kind' => $r['kind'], 'parts' => $parts, 'raw' => $r['parts']];
        }
    }
    return $out;
}

/** 画面に渡す一覧。表が無い（migrations/200 を流す前の）サーバーでは null */
function instrument_favorite_list(PDO $pdo, int $userId): ?array
{
    try {
        $rows = instrument_favorite_rows($pdo, $userId);
    } catch (PDOException $e) {
        if ($e->getCode() === '42S02') {
            return null;
        }
        throw $e;
    }
    return array_map(static fn(array $r): array => ['kind' => $r['kind'], 'parts' => $r['parts']], $rows);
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
