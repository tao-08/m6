<?php
/**
 * =====================================================================
 *  lib/live_image.php — ライブの添付画像（live_image）
 * =====================================================================
 *  保存先は storage/live_images/（.htaccess で URL から直接は開けない）。
 *  見せるときは live_image.php がログインを確かめてから出す。
 *  アップロードで確かめていること:
 *    ・ちゃんとアップロードされたファイルか（is_uploaded_file）
 *    ・中身が本当に JPEG / PNG / WebP / GIF か（getimagesize。拡張子は信用しない）
 *    ・保存する名前はこちらで決める（ランダム）。送られてきたファイル名は使わない
 *    ・最大 2400px に縮小して JPEG で保存し直す（EXIF の位置情報などは消える）
 *  撮影日時だけは、縮小する前に EXIF（DateTimeOriginal）から読んで DB に残す
 * =====================================================================
 */
declare(strict_types=1);

const LIVE_IMAGE_MAX = 10;                       // 1ライブに付けられる枚数
const LIVE_IMAGE_MAX_BYTES = 15 * 1024 * 1024;  // 1枚あたり（スマホの写真が入る大きさ）
const LIVE_PDF_MAX_BYTES = 20 * 1024 * 1024;    // PDF（TAB 譜の添付だけ。attach_add の $allowPdf）
const LIVE_AUDIO_MAX_BYTES = 60 * 1024 * 1024;  // バンドのミックス MP3（1ファイル）
const LIVE_IMAGE_DIR =__DIR__ . '/../storage/live_images';

/** @return array live_id => [画像の行, ...]（表示順） */
function live_images(PDO $pdo, array $liveIds): array
{
    if (!$liveIds) {
        return [];
    }
    $in = implode(',', array_fill(0, count($liveIds), '?'));
    $st = $pdo->prepare("SELECT * FROM live_image WHERE live_id IN ($in) ORDER BY sort_order, image_id");
    $st->execute(array_values($liveIds));
    $by = [];
    foreach ($st as $r) {
        $by[(int)$r['live_id']][] = $r;
    }
    return $by;
}

/**
 * フォームの <input type="file" name="images[]" multiple> を PHP が扱いやすい形（1枚ずつの配列）にする。
 * 選ばれていない枠（UPLOAD_ERR_NO_FILE）は捨てる
 */
function live_image_uploads(mixed $files): array
{
    if (!is_array($files) || !is_array($files['name'] ?? null)) {
        return [];
    }
    $out = [];
    foreach (array_keys($files['name']) as $i) {
        if (($files['error'][$i] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
            continue;
        }
        $out[] = ['error' => $files['error'][$i], 'tmp_name' => $files['tmp_name'][$i], 'size' => $files['size'][$i], 'name' => (string)($files['name'][$i] ?? '')];
    }
    return $out;
}

/** 撮影日時（EXIF）。読めなければ null。Y-m-d H:i:s */
function live_image_taken_at(string $path): ?string
{
    if (!function_exists('exif_read_data')) {
        return null;
    }
    $exif = @exif_read_data($path, 'EXIF');
    $raw = is_array($exif) ? (string)($exif['DateTimeOriginal'] ?? $exif['DateTimeDigitized'] ?? '') : '';
    // 形式は「2025:09:20 18:30:00」
    if (!preg_match('/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/', $raw, $m) || !checkdate((int)$m[2], (int)$m[3], (int)$m[1])) {
        return null;
    }
    return "$m[1]-$m[2]-$m[3] $m[4]:$m[5]:$m[6]";
}

/** GD の画像を長辺 $max 以内に縮小して JPEG で書き出す */
function live_image_write(GdImage $src, int $max, string $dest, int $quality): void
{
    $w = imagesx($src);
    $h = imagesy($src);
    $scale = min(1.0, $max / max($w, $h));
    $nw = max(1, (int)round($w * $scale));
    $nh = max(1, (int)round($h * $scale));
    $dst = imagecreatetruecolor($nw, $nh);
    imagefill($dst, 0, 0, imagecolorallocate($dst, 255, 255, 255)); // 透過 PNG は白地に
    imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
    $ok = imagejpeg($dst, $dest, $quality);
    if (!$ok) {
        throw new RuntimeException('画像を保存できませんでした');
    }
}

/**
 * アップロードされた1枚を確かめて、見た目の向きに直した画像を返す（縮小・保存は呼び出し側。lib/quiz.php も使う）。
 * @return array{0: GdImage, 1: ?string} 画像と撮影日時
 * ダメなら理由の文字列を投げる（RuntimeException）
 */
function live_image_open(array $file): array
{
    $err = $file['error'];
    if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE || $file['size'] > LIVE_IMAGE_MAX_BYTES) {
        throw new RuntimeException('画像が大きすぎます（15MB まで）');
    }
    if ($err !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
        throw new RuntimeException('画像のアップロードに失敗しました。もう一度選んでください');
    }
    $info = @getimagesize($file['tmp_name']);
    $loaders = [IMAGETYPE_JPEG => 'imagecreatefromjpeg', IMAGETYPE_PNG => 'imagecreatefrompng',
        IMAGETYPE_WEBP => 'imagecreatefromwebp', IMAGETYPE_GIF => 'imagecreatefromgif'];
    if ($info === false || !isset($loaders[$info[2]])) {
        throw new RuntimeException('JPEG・PNG・WebP・GIF の画像を選んでください');
    }
    if ($info[0] * $info[1] > 50_000_000) { // 縮小で使うメモリが膨らみすぎる巨大画像は断る
        throw new RuntimeException('画像のサイズが大きすぎます');
    }
    $takenAt = $info[2] === IMAGETYPE_JPEG ? live_image_taken_at($file['tmp_name']) : null;
    $src = @$loaders[$info[2]]($file['tmp_name']);
    if (!$src) {
        throw new RuntimeException('画像を読み込めませんでした');
    }
    // スマホの写真は「回転する向き」を EXIF に持っているので、見た目の向きに直してから保存する
    if ($info[2] === IMAGETYPE_JPEG && function_exists('exif_read_data')) {
        $o = (int)(@exif_read_data($file['tmp_name'], 'IFD0')['Orientation'] ?? 1);
        $angle = [3 => 180, 6 => -90, 8 => 90][$o] ?? 0;
        if ($angle !== 0 && ($rot = imagerotate($src, $angle, 0))) {
            $src = $rot;
        }
    }
    return [$src, $takenAt];
}

/**
 * アップロードされた1枚を確かめて保存する。
 * @return array{file_name: string, taken_at: ?string}
 * ダメなら理由の文字列を投げる（RuntimeException）
 */
function live_image_store(array $file): array
{
    [$src, $takenAt] = live_image_open($file);
    if (!is_dir(LIVE_IMAGE_DIR) && !mkdir(LIVE_IMAGE_DIR, 0775, true)) {
        throw new RuntimeException('保存先のフォルダを作れませんでした');
    }
    $name = bin2hex(random_bytes(8)) . '.jpg'; // 名前はこちらで決める（推測されにくく、ぶつからない）
    live_image_write($src, 2400, LIVE_IMAGE_DIR . '/' . $name, 85);
    live_image_write($src, 360, LIVE_IMAGE_DIR . '/t_' . $name, 80); // サムネイル
    return ['file_name' => $name, 'taken_at' => $takenAt];
}

/** PDF か（file_name の拡張子。名前はこちらで決めたものだけが DB に入る） */
function live_file_is_pdf(string $fileName): bool
{
    return str_ends_with($fileName, '.pdf');
}

/** アップロードされたファイルの中身が PDF か（拡張子ではなく先頭の %PDF- で見る） */
function live_upload_is_pdf(array $file): bool
{
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
        return false;
    }
    $head = @file_get_contents($file['tmp_name'], false, null, 0, 5);
    return $head === '%PDF-';
}

/** PDF を検査して保存する（画像と違い、縮小も作り直しもしない）。サムネイルは無い。ダメなら RuntimeException */
function live_pdf_store(array $file): array
{
    if ($file['size'] > LIVE_PDF_MAX_BYTES) {
        throw new RuntimeException('PDF が大きすぎます（20MB まで）');
    }
    if (!is_dir(LIVE_IMAGE_DIR) && !mkdir(LIVE_IMAGE_DIR, 0775, true)) {
        throw new RuntimeException('保存先のフォルダを作れませんでした');
    }
    $name = bin2hex(random_bytes(8)) . '.pdf';
    if (!move_uploaded_file($file['tmp_name'], LIVE_IMAGE_DIR . '/' . $name)) {
        throw new RuntimeException('PDF を保存できませんでした');
    }
    return ['file_name' => $name, 'taken_at' => null];
}

/** 画像でも PDF でもない file_name（hex16.拡張子）か。ディスク上は ".dat" を付けた名前で置く（拡張子で実行・解釈されないように） */
function live_file_is_other(string $fileName): bool
{
    return (bool)preg_match('/^[0-9a-f]{16}\.[a-z0-9]{1,8}$/', $fileName) && !str_ends_with($fileName, '.jpg') && !str_ends_with($fileName, '.pdf');
}

/** DB の file_name → ディスク上のファイル名 */
function live_file_disk_name(string $fileName): string
{
    return live_file_is_other($fileName) ? $fileName . '.dat' : $fileName;
}

/** 拡張子（小文字）。file_name の末尾 */
function live_file_ext(string $fileName): string
{
    return strtolower(pathinfo($fileName, PATHINFO_EXTENSION));
}

/** 画像・PDF 以外のファイル（アプリの書き出しファイルなど）をそのまま保存する。中身は見ない。表示はせずダウンロードだけ。ダメなら RuntimeException */
function live_other_store(array $file): array
{
    if ($file['error'] === UPLOAD_ERR_INI_SIZE || $file['error'] === UPLOAD_ERR_FORM_SIZE || $file['size'] > LIVE_PDF_MAX_BYTES) {
        throw new RuntimeException('ファイルが大きすぎます（20MB まで）');
    }
    if ($file['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
        throw new RuntimeException('アップロードに失敗しました。もう一度選んでください');
    }
    $ext = strtolower(pathinfo((string)($file['name'] ?? ''), PATHINFO_EXTENSION));
    if (!preg_match('/^[a-z0-9]{1,8}$/', $ext) || in_array($ext, ['jpg', 'pdf', 'dat'], true)) {
        $ext = 'bin'; // 拡張子が無い・変な形なら bin
    }
    if (!is_dir(LIVE_IMAGE_DIR) && !mkdir(LIVE_IMAGE_DIR, 0775, true)) {
        throw new RuntimeException('保存先のフォルダを作れませんでした');
    }
    $name = bin2hex(random_bytes(8)) . '.' . $ext;
    if (!move_uploaded_file($file['tmp_name'], LIVE_IMAGE_DIR . '/' . live_file_disk_name($name))) {
        throw new RuntimeException('ファイルを保存できませんでした');
    }
    return ['file_name' => $name, 'taken_at' => null];
}

/** MP3 を検査して保存する（バンドのミックス音源）。先頭が ID3 タグか MP3 のフレームなら MP3 とみなす。ダメなら RuntimeException */
function live_audio_store(array $file): array
{
    if ($file['error'] === UPLOAD_ERR_INI_SIZE || $file['error'] === UPLOAD_ERR_FORM_SIZE || $file['size'] > LIVE_AUDIO_MAX_BYTES) {
        throw new RuntimeException('MP3 が大きすぎます（60MB まで）');
    }
    if ($file['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
        throw new RuntimeException('MP3 のアップロードに失敗しました。もう一度選んでください');
    }
    $head = (string)@file_get_contents($file['tmp_name'], false, null, 0, 3);
    if ($head !== 'ID3' && !(strlen($head) >= 2 && $head[0] === "\xFF" && (ord($head[1]) & 0xE0) === 0xE0)) {
        throw new RuntimeException('MP3 のファイルを選んでください');
    }
    if (!is_dir(LIVE_IMAGE_DIR) && !mkdir(LIVE_IMAGE_DIR, 0775, true)) {
        throw new RuntimeException('保存先のフォルダを作れませんでした');
    }
    $name = bin2hex(random_bytes(8)) . '.mp3';
    if (!move_uploaded_file($file['tmp_name'], LIVE_IMAGE_DIR . '/' . live_file_disk_name($name))) {
        throw new RuntimeException('MP3 を保存できませんでした');
    }
    return ['file_name' => $name, 'taken_at' => null];
}

/** 画像ファイル（本体とサムネイル）を消す。file_name は DB の値だが、念のため形も確かめる */
/** 削除したファイルを残す日数。過ぎたものは、次に削除や履歴の記録があったときに消す（定期実行は無い） */
const LIVE_TRASH_DAYS = 30;

/** このファイル名に属する実ファイル（サムネイル・再生用の MP3 を含む）のうち、$dir にあるもの */
function live_image_paths(string $fileName, string $dir): array
{
    if (preg_match('/^[0-9a-f]{16}\.pdf$/', $fileName)) {
        $paths = [$dir . '/' . $fileName];
    } elseif (live_file_is_other($fileName)) {
        $p = $dir . '/' . live_file_disk_name($fileName);
        $paths = [$p, ...(glob($p . '.[0-9]*') ?: [])];
    } elseif (preg_match('/^[0-9a-f]{16}\.jpg$/', $fileName)) {
        $paths = [$dir . '/' . $fileName, $dir . '/t_' . $fileName];
    } else {
        return [];
    }
    return array_values(array_filter($paths, 'is_file'));
}

/** 削除: すぐには消さず trash に移す（変更履歴から戻せるように） */
function live_image_trash(string $fileName): void
{
    live_trash_purge();
    $dir = LIVE_IMAGE_DIR . '/trash';
    if (!is_dir($dir) && !mkdir($dir, 0775, true)) {
        return; // 移せないときは元の場所に残す（消さない）
    }
    foreach (live_image_paths($fileName, LIVE_IMAGE_DIR) as $path) {
        $to = $dir . '/' . basename($path);
        if (rename($path, $to)) {
            touch($to); // ここから LIVE_TRASH_DAYS 日
        }
    }
}

/** trash から戻す。戻したあと（または元から）ファイルがあれば true */
function live_image_untrash(string $fileName): bool
{
    foreach (live_image_paths($fileName, LIVE_IMAGE_DIR . '/trash') as $path) {
        rename($path, LIVE_IMAGE_DIR . '/' . basename($path));
    }
    return live_image_paths($fileName, LIVE_IMAGE_DIR) !== [];
}

function live_trash_purge(): void
{
    foreach (glob(LIVE_IMAGE_DIR . '/trash/*') ?: [] as $f) {
        if (filemtime($f) < time() - LIVE_TRASH_DAYS * 86400) {
            @unlink($f);
        }
    }
}

function live_image_unlink(string $fileName): void
{
    if (preg_match('/^[0-9a-f]{16}\.pdf$/', $fileName)) {
        @unlink(LIVE_IMAGE_DIR . '/' . $fileName);
    } elseif (live_file_is_other($fileName)) {
        foreach ([$p = LIVE_IMAGE_DIR . '/' . live_file_disk_name($fileName), ...(glob($p . '.[0-9]*') ?: [])] as $f) { // 再生用の軽い MP3（lib/audio_stream.php）も
            @unlink($f);
        }
    } elseif (preg_match('/^[0-9a-f]{16}\.jpg$/', $fileName)) {
        @unlink(LIVE_IMAGE_DIR . '/' . $fileName);
        @unlink(LIVE_IMAGE_DIR . '/t_' . $fileName);
    }
}
