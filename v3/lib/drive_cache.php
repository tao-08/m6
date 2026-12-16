<?php
/**
 * =====================================================================
 *  lib/drive_cache.php — ドライブの音源を、サーバーに1回だけ落として、そこから流す
 * =====================================================================
 *  シークや自動チャプターのたびにドライブへ問い合わせると、Google に止められる（上限・IP 制限）。
 *  そこで storage/drive_cache/<ファイルID>.dat に丸ごと保存し、2回目からはディスクから流す（drive_audio.php）。
 *  ・同じファイルの同時のダウンロードは、<ID>.lock の flock で1つだけ。ほかは終わるのを待つ
 *  ・落としている途中は <ID>.part。最後まで落とせて大きさが合ったときだけ .dat に rename する（半端なファイルを流さない）
 *  ・合計が DRIVE_CACHE_MAX_BYTES を超えたら、使われていない順（更新時刻の古い順）に消す
 *  ・storage/ は外から読めない（storage/.htaccess とルートの .htaccess）
 * =====================================================================
 */
declare(strict_types=1);

require_once __DIR__ . '/audio_stream.php'; // 音源は 160 に置き換えるので、元の大きさは印から（audio_orig_size）
require_once __DIR__ . '/audio_store.php';  // サーバーに置いた音源

/** キャッシュの合計の上限（20GB。サーバーは 300GB） */
const DRIVE_CACHE_MAX_BYTES = 20 * 1024 ** 3;

/** 1ファイルの落とす大きさの上限（1GB）。超えたら途中で止める */
const DRIVE_DOWNLOAD_MAX_BYTES = 1024 ** 3;

function drive_cache_dir(): string
{
    $dir = __DIR__ . '/../storage/drive_cache';
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    return $dir;
}

/** 落とし終えたファイルの場所（$fileId は drive_id_valid を通ったものだけ） */
function drive_cache_path(string $fileId): string
{
    return (audio_is_local($fileId) ? audio_store_dir() : drive_cache_dir()) . '/' . $fileId . '.dat'; // サーバーに置いた音源は .orig の作業コピー（lib/audio_store.php）
}

/** 元のファイルに付いたもの（160 に置き換えた印 <ID>.dat.160 など。lib/audio_stream.php）。元を消す・差し替えるときに一緒に消す。落としている途中の .part は含めない */
function drive_cache_derived(string $dat): array
{
    return glob($dat . '.[0-9]*') ?: [];
}

/** 流してよいキャッシュか。ある、かつ（大きさが分かっているなら）合っている */
function drive_cache_ok(string $path, int $size): bool
{
    return is_file($path) && ($size <= 0 || audio_orig_size($path) === $size);
}

/** バンドから外したファイルのキャッシュを消す。ほかのバンドがまだ使っているなら残す */
function drive_cache_forget(PDO $pdo, array $fileIds): void
{
    $st = $pdo->prepare('SELECT 1 FROM band_drive_file WHERE file_id = ? LIMIT 1');
    foreach ($fileIds as $id) {
        if (!drive_id_valid((string)$id)) {
            continue;
        }
        $st->execute([$id]);
        if (!$st->fetchColumn()) {
            foreach ([$dat = drive_cache_path((string)$id), ...drive_cache_derived($dat)] as $f) {
                @unlink($f);
            }
        }
    }
}

/** 上限を超えていたら、古い順に消す。$keep（今落としたもの）は消さない */
function drive_cache_trim(string $keep): void
{
    $files = [];
    $total = 0;
    $bytes = [];
    foreach (glob(drive_cache_dir() . '/*.dat') ?: [] as $f) {
        $files[$f] = (int)filemtime($f);
        $bytes[$f] = array_sum(array_map('filesize', [$f, ...drive_cache_derived($f)]));
        $total += $bytes[$f];
    }
    asort($files);
    foreach ($files as $f => $mtime) {
        if ($total <= DRIVE_CACHE_MAX_BYTES) {
            break;
        }
        if ($f !== $keep) {
            $total -= $bytes[$f];
            foreach ([$f, ...drive_cache_derived($f)] as $g) {
                @unlink($g);
            }
        }
    }
}

/**
 * ドライブが返したエラーの理由を、ヘッダーに載せられる短い文字にする（鍵・URL は含めない）
 *   Google の JSON の error.errors[0].reason か error.status。読めなければ本文の先頭 80 文字（英数字と . _ : - と空白だけ）
 */
function drive_upstream_reason(string $body): string
{
    $j = json_decode($body, true);
    $r = $j['error']['errors'][0]['reason'] ?? $j['error']['status'] ?? null;
    return substr(preg_replace('/[^A-Za-z0-9 ._:-]/', '', is_string($r) && $r !== '' ? $r : $body), 0, 80);
}

/**
 * ドライブのファイルを丸ごと $dest に落とす。成功なら null、失敗なら [状態（HTTP の番号か curl-番号）, 理由]
 *   全体の時間制限は付けない（大きいファイル）。止まったままなら 60 秒で切る
 *   リダイレクトには付いていかない（API キーのヘッダーがリダイレクト先にも送られるため）
 */
function drive_download(string $fileId, string $dest, int $dbSize, ?AudioLiveStream $live = null): ?array
{
    try {
        $key = drive_api_key();
    } catch (RuntimeException) {
        return ['nokey', 'no api key'];
    }
    if ($dbSize > DRIVE_DOWNLOAD_MAX_BYTES) {
        return ['toobig', 'file too large'];
    }
    if (!($fp = @fopen($dest, 'wb'))) {
        return ['fs', 'cannot write cache'];
    }
    $status = 0;
    $len = -1;
    $errBody = '';
    $total = 0;
    $ch = curl_init('https://www.googleapis.com/drive/v3/files/' . rawurlencode($fileId) . '?alt=media&supportsAllDrives=true');
    curl_setopt_array($ch, [
        CURLOPT_HTTPHEADER      => ['X-Goog-Api-Key: ' . $key, 'User-Agent: AbbeyRoad.online'], // キーは URL ではなくヘッダーで渡す
        CURLOPT_CONNECTTIMEOUT  => 5,
        CURLOPT_LOW_SPEED_LIMIT => 1024,
        CURLOPT_LOW_SPEED_TIME  => 60,
        CURLOPT_FOLLOWLOCATION  => false,
        CURLOPT_HEADERFUNCTION  => static function ($c, string $line) use (&$status, &$len): int {
            if (str_starts_with($line, 'HTTP/')) {
                $status = (int)(explode(' ', $line)[1] ?? 0);
                $len = -1;
            } elseif (stripos($line, 'content-length:') === 0) {
                $len = (int)trim(substr($line, 15));
            }
            return strlen($line);
        },
        CURLOPT_WRITEFUNCTION   => static function ($c, string $chunk) use (&$status, &$errBody, &$total, $fp, $live): int {
            if ($status === 200) {
                $total += strlen($chunk);
                if ($total > DRIVE_DOWNLOAD_MAX_BYTES) {
                    return 0; // 上限を超えたら止める（呼び出し側が .part を消す）
                }
                $w = (int)fwrite($fp, $chunk); // 書けなかったら 0 を返して止める（ディスクが一杯など）
                fflush($fp); // 待っているほかの要求が、書いた分から流す（drive_cache_follow）
                $live?->feed($chunk);
                return $w;
            }
            $errBody .= $chunk; // エラーの本文は 4KB だけ取っておく（理由を読むため）
            return strlen($errBody) > 4096 ? 0 : strlen($chunk);
        },
    ]);
    $abort = ignore_user_abort(true); // 聞く人が切っても（届いた分から流しているとき）、落とすのは最後まで続ける
    curl_exec($ch);
    ignore_user_abort((bool)$abort);
    $errno = curl_errno($ch);
    $curlError = curl_error($ch);
    fclose($fp); // curl_close() は PHP 8.0 から何もせず、8.5 で非推奨なので呼ばない
    if ($status !== 200) {
        return $status > 0 ? [$status, drive_upstream_reason($errBody)] : ['curl-' . $errno, drive_upstream_reason($curlError)];
    }
    if ($errno) {
        return ['curl-' . $errno, drive_upstream_reason($curlError)];
    }
    clearstatcache(true, $dest);
    $got = (int)filesize($dest);
    $want = $len >= 0 ? $len : $dbSize; // 上流の長さがあればそれ、無ければ DB の大きさ
    return $want > 0 && $got !== $want ? [200, "short got $got want $want"] : null;
}

/**
 * ほかの要求が落としている <ID>.dat.part に付いていき、伸びた分を $live に渡す。落とし終わる（$lock が取れる）・送り終える・流せない形式・60 秒伸びないで戻る
 *   rename されても開いたファイルはそのまま読める
 */
function drive_cache_follow(string $dat, $lock, AudioLiveStream $live): void
{
    if (!($fp = @fopen($dat . '.part', 'rb'))) {
        return; // まだ始まっていない・もう終わった
    }
    $idle = time();
    $pos = 0;
    while (!$live->done()) {
        fseek($fp, $pos); // 前に末尾まで読んでも、伸びた分を読めるように
        $chunk = (string)fread($fp, 65536);
        if ($chunk !== '') {
            $pos += strlen($chunk);
            $live->feed($chunk);
            $idle = time();
            continue;
        }
        if (flock($lock, LOCK_EX | LOCK_NB)) { // 落とし終わった（失敗も）。残りを読み切る
            flock($lock, LOCK_UN);
            clearstatcache();
            if (is_file($dat)) {
                while (!$live->done() && ($chunk = (string)fread($fp, 65536)) !== '') {
                    $live->feed($chunk);
                }
                $live->end();
            }
            break;
        }
        if (time() - $idle > 60) {
            break;
        }
        usleep(200000);
    }
    fclose($fp);
}

/**
 * キャッシュに無ければ、ドライブから落とす（要 lib/drive.php）。同時の要求は1つだけが落とし、ほかは終わるのを待つ
 * @param int  $size 期待する大きさ（DB の値）。ドライブ側で変わっていたら DB を直し、ここも実際の値にする
 * @param bool $miss 落としたとき true
 * @param AudioLiveStream|null $live 落としている途中なら、届いた分から流す（自分で落としていても、ほかの要求が落としていても）
 * @return array{0: int|string, 1: string, 2: int}|null 失敗したら [上流の状態, 理由, HTTP ステータス]
 */
function drive_cache_ensure(string $fileId, int &$size, bool &$miss = false, ?AudioLiveStream $live = null): ?array
{
    if (audio_is_local($fileId)) { // ドライブへは行かない
        return audio_store_ensure($fileId, $size);
    }
    $dat = drive_cache_path($fileId);
    $lock = null;
    $deadline = time() + 90;
    // shortcut: $size は最初に読んだ DB の値。待っている間に DB の大きさが直されても、この回は古いままで比べる（次の回から合う）
    while (!drive_cache_ok($dat, $size)) {
        $lock ??= @fopen(drive_cache_dir() . '/' . $fileId . '.lock', 'c');
        if (!$lock) {
            return ['fs', 'cannot create cache', 502];
        }
        if (flock($lock, LOCK_EX | LOCK_NB)) { // 落とすのは1つだけ。ほかの同時のリクエストは、下で終わるのを待つ
            clearstatcache();
            if (!drive_cache_ok($dat, $size)) {
                $part = $dat . '.part'; // 最後まで落とせて大きさが合ってから .dat にする
                if ($err = drive_download($fileId, $part, $size, $live)) {
                    @unlink($part);
                    return [$err[0], $err[1], 502];
                }
                $got = (int)filesize($part);
                rename($part, $dat);
                foreach (drive_cache_derived($dat) as $f) { // 前の中身の印は使わない
                    @unlink($f);
                }
                if ($got !== $size) { // DB の大きさが違う（ドライブ側で差し替わった）。直さないと毎回落とし直しになる
                    db()->prepare('UPDATE band_drive_file SET size = ? WHERE file_id = ?')->execute([$got, $fileId]);
                }
                drive_cache_trim($dat);
                $miss = true;
            }
            flock($lock, LOCK_UN);
            break;
        }
        if ($live && !$live->done()) { // ほかの要求が落としている: 待たずに、届いた分から流す
            drive_cache_follow($dat, $lock, $live);
            if ($live->ok()) {
                return null; // 流した（落とし終わったかは問わない）
            }
        }
        if (time() >= $deadline) {
            return ['busy', 'download in progress', 503];
        }
        usleep(500000);
        clearstatcache();
    }
    @touch($dat); // 使った印（上限を超えたとき、使われていない順に消す）
    return null;
}
