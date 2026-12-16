<?php
/**
 * =====================================================================
 *  lib/audio_store.php — サーバーに置く音源（ドライブを使わない）
 * =====================================================================
 *  置き場: storage/audio/<ID>.orig … 元のファイル（ダウンロードはこれ）。消さない
 *          storage/audio/<ID>.dat  … 再生用の作業コピー。初めて流すときに .orig から作り、160k に置き換える（lib/audio_stream.php）
 *  受け皿: storage/audio_inbox/<ライブID>/ … FTP/SSH かサイトのアップロードで置く。割り当てると storage/audio/ へ移る（live_drive.php）
 *  ID は loc_ + 24 桁の 16 進。band_drive_file.file_id に入れるので、ドライブのファイルと同じ流れ（drive_audio.php）で扱える
 *  shortcut: バンドから外しても .orig は残す（消すと戻せない）。要らなければ手で消す
 * =====================================================================
 */
declare(strict_types=1);

/** 受け付ける拡張子 → mime */
const AUDIO_STORE_EXT = [
    'mp3' => 'audio/mpeg', 'wav' => 'audio/wav', 'm4a' => 'audio/mp4', 'flac' => 'audio/flac', 'aac' => 'audio/aac', 'ogg' => 'audio/ogg',
];

function audio_store_dir(): string
{
    return __DIR__ . '/../storage/audio';
}

function audio_inbox_dir(int $liveId): string
{
    return __DIR__ . '/../storage/audio_inbox/' . $liveId;
}

/** サーバーに置いたファイルの ID か */
function audio_is_local(string $fileId): bool
{
    return (bool)preg_match('/^loc_[0-9a-f]{24}$/', $fileId);
}

function audio_orig_path(string $fileId): string
{
    return audio_store_dir() . '/' . $fileId . '.orig';
}

/** 拡張子から mime。受け付けない拡張子なら null */
function audio_store_mime(string $name): ?string
{
    return AUDIO_STORE_EXT[strtolower(pathinfo($name, PATHINFO_EXTENSION))] ?? null;
}

/**
 * 受け皿のフォルダの中の音源を、サブフォルダの中まで取る（drive_folder_tree と同じ形）
 *   ID は「パス・大きさ・更新時刻」から決める。同じファイルなら読み直しても同じ ID（フォームの値と保存で合う）
 * @return array<int, array{file_id: string, name: string, mime_type: string, folder: string, size: int, path: string}>
 */
function audio_inbox_files(int $liveId): array
{
    $root = audio_inbox_dir($liveId);
    if (!is_dir($root)) {
        return [];
    }
    $out = [];
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root, FilesystemIterator::SKIP_DOTS));
    foreach ($it as $f) {
        $mime = $f->isFile() ? audio_store_mime($f->getFilename()) : null;
        if ($mime === null || $it->getDepth() >= DRIVE_MAX_DEPTH) {
            continue;
        }
        $rel = str_replace('\\', '/', substr($f->getPathname(), strlen($root) + 1));
        $dir = dirname($rel);
        $out[] = [
            'file_id'   => 'loc_' . substr(sha1($rel . '|' . $f->getSize() . '|' . $f->getMTime()), 0, 24),
            'name'      => $f->getFilename(),
            'mime_type' => $mime,
            'folder'    => $dir === '.' ? '' : $dir,
            'size'      => (int)$f->getSize(),
            'path'      => $f->getPathname(),
        ];
    }
    usort($out, static fn($a, $b) => [$a['folder'], $a['name']] <=> [$b['folder'], $b['name']]);
    return $out;
}

/** 受け皿の音源を storage/audio/ へ移す（同じディスクなので rename で一瞬）。移せたら true。もう移してあっても true */
function audio_inbox_adopt(array $f): bool
{
    if (!audio_is_local((string)$f['file_id'])) {
        return false;
    }
    $dest = audio_orig_path((string)$f['file_id']);
    if (is_file($dest)) {
        return true;
    }
    if (!is_dir($dir = audio_store_dir())) {
        @mkdir($dir, 0775, true);
    }
    return is_file((string)$f['path']) && @rename((string)$f['path'], $dest);
}

/**
 * アップロードされた1ファイルを受け皿に置く。失敗なら理由の文（成功は null）
 * @param array $up $_FILES の1件（name / tmp_name / error / size）
 */
function audio_inbox_save(int $liveId, array $up): ?string
{
    $name = trim(preg_replace('/[\x00-\x1f\/\\\\]/', '', basename((string)$up['name'])));
    if (($up['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        return "{$name}: アップロードできませんでした";
    }
    if ($name === '' || $name[0] === '.' || audio_store_mime($name) === null) {
        return "{$name}: 音源（" . implode('・', array_keys(AUDIO_STORE_EXT)) . "）だけ置けます";
    }
    $dir = audio_inbox_dir($liveId);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true)) {
        return "{$name}: 保存できませんでした";
    }
    $dest = $dir . '/' . $name;
    for ($i = 2; is_file($dest); $i++) { // 同じ名前は上書きしない
        $dest = $dir . '/' . pathinfo($name, PATHINFO_FILENAME) . "_$i." . pathinfo($name, PATHINFO_EXTENSION);
    }
    return is_uploaded_file((string)$up['tmp_name']) && move_uploaded_file((string)$up['tmp_name'], $dest) ? null : "{$name}: 保存できませんでした";
}

/**
 * .orig から再生用の .dat を作る（無いときだけ）。同時の要求は flock で1つだけが作り、ほかは待つ
 * @return array{0: int|string, 1: string, 2: int}|null 失敗なら drive_cache_ensure と同じ [状態, 理由, HTTP]
 */
function audio_store_ensure(string $fileId, int $size): ?array
{
    $dat = audio_store_dir() . '/' . $fileId . '.dat';
    $orig = audio_orig_path($fileId);
    if (!is_file($orig)) {
        return ['missing', 'file not found', 404];
    }
    if (drive_cache_ok($dat, $size)) {
        @touch($dat);
        return null;
    }
    $lock = @fopen($dat . '.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) { // 待つのは、ほかの要求がコピーし終わるまで
        return ['fs', 'cannot create copy', 502];
    }
    $err = null;
    clearstatcache();
    if (!drive_cache_ok($dat, $size)) {
        $part = $dat . '.part';
        if (@copy($orig, $part) && rename($part, $dat)) {
            foreach (drive_cache_derived($dat) as $f) { // 前の中身の印は使わない
                @unlink($f);
            }
        } else {
            @unlink($part);
            $err = ['fs', 'cannot copy', 502];
        }
    }
    flock($lock, LOCK_UN);
    fclose($lock);
    return $err;
}
