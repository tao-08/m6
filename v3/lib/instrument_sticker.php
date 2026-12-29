<?php
/**
 * =====================================================================
 *  lib/instrument_sticker.php — 楽器シミュレーターに部員が追加したステッカー
 * =====================================================================
 *  追加した画像は部員全員が使える。消せるのは追加した本人と管理者。
 *  保存先は storage/stickers/（URL から直接は開けない）。見せるときは instrument_sticker.php がログインを確かめる。
 *  画像の検査は live_image_open（lib/live_image.php）を使い、透明を残して縮めた WebP で保存し直す。
 * =====================================================================
 */
declare(strict_types=1);
require_once __DIR__ . '/live_image.php';

const INSTRUMENT_STICKER_MAX = 12;  // 1人が追加できる数
const INSTRUMENT_STICKER_SIDE = 384; // 長い辺
const INSTRUMENT_STICKER_DIR = __DIR__ . '/../storage/stickers';

/** 画面に渡す一覧（追加した順）。表が無い（migrations/203 を流す前の）サーバーでは null */
function instrument_sticker_list(PDO $pdo, int $userId, bool $admin): ?array
{
    try {
        $rows = $pdo->query('SELECT s.sticker_id, s.user_id, u.name FROM instrument_sticker s JOIN user_account u ON u.user_id = s.user_id ORDER BY s.sticker_id')->fetchAll();
    } catch (PDOException $e) {
        if ($e->getCode() === '42S02') {
            return null;
        }
        throw $e;
    }
    return array_map(static fn(array $r): array => ['id' => (int)$r['sticker_id'], 'name' => (string)$r['name'],
        'mine' => (int)$r['user_id'] === $userId, 'removable' => $admin || (int)$r['user_id'] === $userId], $rows);
}

/** 長い辺を $side 以内に縮める。透明は残す */
function instrument_sticker_shrink(GdImage $src, int $side = INSTRUMENT_STICKER_SIDE): GdImage
{
    [$w, $h] = [imagesx($src), imagesy($src)];
    $k = min(1.0, $side / max($w, $h));
    [$nw, $nh] = [max(1, (int)round($w * $k)), max(1, (int)round($h * $k))];
    $dst = imagecreatetruecolor($nw, $nh);
    imagealphablending($dst, false);
    imagesavealpha($dst, true);
    imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 0, 0, 0, 127));
    imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
    return $dst;
}

/** 追加して番号を返す。上限なら null。画像がおかしければ RuntimeException。$file は $_FILES の1つ */
function instrument_sticker_add(PDO $pdo, int $userId, array $file): ?int
{
    $count = $pdo->prepare('SELECT COUNT(*) FROM instrument_sticker WHERE user_id = ?');
    $count->execute([$userId]);
    if ((int)$count->fetchColumn() >= INSTRUMENT_STICKER_MAX) {
        return null;
    }
    [$src] = live_image_open($file);
    if (!is_dir(INSTRUMENT_STICKER_DIR) && !mkdir(INSTRUMENT_STICKER_DIR, 0775, true)) {
        throw new RuntimeException('保存先のフォルダを作れませんでした');
    }
    $name = bin2hex(random_bytes(8)) . '.webp';
    $path = INSTRUMENT_STICKER_DIR . '/' . $name;
    if (!imagewebp(instrument_sticker_shrink($src), $path, 88)) {
        throw new RuntimeException('画像を保存できませんでした');
    }
    try {
        $pdo->prepare('INSERT INTO instrument_sticker (user_id, file_name) VALUES (?, ?)')->execute([$userId, $name]);
    } catch (PDOException $e) {
        @unlink($path);
        throw $e;
    }
    $id = (int)$pdo->lastInsertId();
    instrument_sticker_sweep($pdo);
    return $id;
}

/** 行の無くなった画像（退会した人の分）を消す。追加の途中のものは残す */
function instrument_sticker_sweep(PDO $pdo): void
{
    $known = array_flip($pdo->query('SELECT file_name FROM instrument_sticker')->fetchAll(PDO::FETCH_COLUMN));
    foreach (glob(INSTRUMENT_STICKER_DIR . '/*.webp') ?: [] as $path) {
        if (!isset($known[basename($path)]) && (int)@filemtime($path) < time() - 3600) {
            @unlink($path);
        }
    }
}

/** 消す。本人の画像でなければ（管理者を除く）false */
function instrument_sticker_remove(PDO $pdo, int $id, int $userId, bool $admin): bool
{
    $st = $pdo->prepare('SELECT user_id, file_name FROM instrument_sticker WHERE sticker_id = ?');
    $st->execute([$id]);
    $row = $st->fetch();
    if (!$row || (!$admin && (int)$row['user_id'] !== $userId)) {
        return false;
    }
    $pdo->prepare('DELETE FROM instrument_sticker WHERE sticker_id = ?')->execute([$id]);
    @unlink(INSTRUMENT_STICKER_DIR . '/' . basename((string)$row['file_name']));
    return true;
}
