<?php
/** lib/zip.php — 無圧縮の ZIP を順に書き出す（画像は圧縮済みなので縮まない。zip 拡張に頼らず、一時ファイルも作らない） */
declare(strict_types=1);

/**
 * shortcut: ZIP64 は書かない（合計 4GB・65535 ファイルまで）。超えるようになったら足す
 * @param iterable<string, string> $files ZIP の中の名前 => 実ファイルのパス
 */
function zip_stream(iterable $files, callable $out): void
{
    $offset = 0;
    $central = '';
    $n = 0;
    foreach ($files as $name => $path) {
        $data = @file_get_contents($path);
        if ($data === false) {
            continue;
        }
        // 版 20・フラグ 0x0800（名前は UTF-8）・無圧縮・日時 2026-01-01
        $head = pack('vvvvvVVVv', 20, 0x0800, 0, 0, 0x5C21, crc32($data), strlen($data), strlen($data), strlen($name)) . pack('v', 0);
        $out("PK\x03\x04" . $head . $name . $data);
        $central .= "PK\x01\x02" . pack('v', 20) . $head . pack('vvvVV', 0, 0, 0, 0, $offset) . $name;
        $offset += 4 + strlen($head) + strlen($name) + strlen($data);
        $n++;
    }
    $out($central . "PK\x05\x06" . pack('vvvvVVv', 0, 0, $n, $n, strlen($central), $offset, 0));
}
