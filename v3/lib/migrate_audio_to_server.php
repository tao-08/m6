<?php
/**
 * lib/migrate_audio_to_server.php — ドライブの音源を、サーバー（storage/audio/）へ移す。1回だけ動かす
 *   php lib/migrate_audio_to_server.php            … 何を移すか見るだけ（変更なし）
 *   php lib/migrate_audio_to_server.php --run      … 移す。--limit=N で N ファイルまで（試し用）
 *   php lib/migrate_audio_to_server.php --run --local … 手元に落としたファイル（下）だけを移す。ドライブへは行かない
 *   やること: ドライブから元のファイルを落とす → band_drive_file の file_id と、チャプターの印（'d:ID'）を新しい ID（loc_…）に付け替える
 *   ドライブのファイルは消さない。同じ ID は同じファイルに決まる（sha1）ので、途中で止まっても続きから動く
 *   自分でドライブから落としたファイルを使うとき: storage/audio_inbox/drive/ に（フォルダ分けしてあってもよい）元の名前のまま置く。
 *     名前と大きさが同じファイルがあれば、落とさずにそれを使う（チャプター・ミックスの設定はそのまま引き継ぐ）。使ったファイルは storage/audio/ へ移る
 *   shortcut: 1ファイル 1GB まで（drive_download の上限）。超えたものは「toobig」で飛ばす。必要なら手でアップロードする
 *   lib/ は .htaccess で外から開けない。念のため、コマンドライン以外では何もしない
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
define('APP_NO_SESSION', true);
require __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/drive.php';
require_once __DIR__ . '/drive_cache.php';
@set_time_limit(0);

$run = in_array('--run', $argv, true);
$limit = 0;
$localOnly = in_array('--local', $argv, true);
foreach ($argv as $a) {
    if (str_starts_with($a, '--limit=')) {
        $limit = max(0, (int)substr($a, 8));
    }
}

$pdo = db();
$rows = $pdo->query("SELECT file_id, MAX(name) AS name, MAX(size) AS size FROM band_drive_file
    WHERE mime_type LIKE 'audio/%' AND file_id NOT LIKE 'loc\\_%' GROUP BY file_id ORDER BY file_id")->fetchAll();
echo count($rows) . " ファイルが対象" . ($run ? '' : '（見るだけ。移すには --run）') . "\n";

if (!is_dir(audio_store_dir())) {
    @mkdir(audio_store_dir(), 0775, true);
}
// 手元に落としたファイル（audio_inbox/drive/）: 「名前|大きさ」→ パス。大きさが分からない行は名前だけで探す
$mine = [];
$mineDir = __DIR__ . '/../storage/audio_inbox/drive';
if (is_dir($mineDir)) {
    foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($mineDir, FilesystemIterator::SKIP_DOTS)) as $f) {
        if ($f->isFile()) {
            $mine[$f->getFilename() . '|' . $f->getSize()] ??= $f->getPathname();
            $mine[$f->getFilename() . '|'] ??= $f->getPathname();
        }
    }
}
$moveKey = $pdo->prepare("UPDATE band_audio_chapter SET audio_key = ? WHERE audio_key = ?");
$moveUnc = $pdo->prepare("UPDATE band_audio_unconfirmed SET audio_key = ? WHERE audio_key = ?");
$moveRow = $pdo->prepare('UPDATE band_drive_file SET file_id = ? WHERE file_id = ?');
$done = $failed = $blocked = 0;
foreach ($rows as $r) {
    if ($limit > 0 && $done + $failed >= $limit) {
        break;
    }
    $old = (string)$r['file_id'];
    $new = 'loc_' . substr(sha1($old), 0, 24);
    $size = (int)$r['size'];
    $orig = audio_orig_path($new);
    $have = $mine[$r['name'] . '|' . $size] ?? ($size === 0 ? $mine[$r['name'] . '|'] ?? null : null); // 手元に落としたファイル
    if ($localOnly && $have === null) {
        continue;
    }
    echo ($run ? '' : '[見るだけ] ') . ($have !== null ? '[手元にある] ' : '') . "{$r['name']}  " . round($size / 1048576, 1) . "MB  $old -> $new\n";
    if (!$run) {
        continue;
    }
    if (!is_file($orig) && $have !== null && is_file($have) && rename($have, $orig)) {
        echo "  手元のファイルを使いました\n";
    }
    if (!is_file($orig)) {
        $free = @disk_free_space(audio_store_dir());
        if ($free !== false && $free < $size * 2 + 1073741824) { // 作業コピー（.dat）の分と余裕 1GB
            echo "  空き容量が足りないので止めます\n";
            break;
        }
        $part = $orig . '.part';
        if ($err = drive_download($old, $part, $size)) {
            @unlink($part);
            echo "  失敗: {$err[0]} {$err[1]}\n";
            $failed++;
            if ($err[0] === 403 && ++$blocked >= 3) { // ドライブ側の制限（「Sorry...」）。続けても通らず、制限が長引くので止める。しばらくあけて、もう一度動かす（続きから）
                echo "ドライブに止められたので終わります。数時間あけてもう一度動かしてください\n";
                break;
            }
            continue;
        }
        $blocked = 0;
        rename($part, $orig);
        sleep(2); // 続けて落としすぎない
    }
    $got = (int)filesize($orig);
    $pdo->beginTransaction();
    try {
        $moveRow->execute([$new, $old]);
        $moveKey->execute(['d:' . $new, 'd:' . $old]);
        $moveUnc->execute(['d:' . $new, 'd:' . $old]);
        $pdo->prepare('UPDATE band_drive_file SET size = ? WHERE file_id = ?')->execute([$got, $new]); // 再生のとき大きさが合うように、落とした実際の値にする
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        echo '  DB を直せませんでした: ' . $e->getMessage() . "\n";
        $failed++;
        continue;
    }
    drive_cache_forget($pdo, [$old]); // 前の 160 のキャッシュを消す
    $done++;
}
echo "移した: $done / 失敗: $failed\n";
