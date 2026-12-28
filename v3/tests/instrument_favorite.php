<?php
/** 楽器シミュレーターのお気に入り（lib/instrument_favorite.php）の試験。run.php が読み込む */
declare(strict_types=1);
require_once __DIR__ . '/../lib/instrument_favorite.php';

echo "\n楽器のお気に入り\n";

$gt = instrument_favorite_clean('gt', ['gtShape' => 2, 'baShape' => 1, 'eye' => 3, 'screws' => 1]);
check('楽器: その楽器の項目とネジだけを残す', [count(array_filter(array_keys($gt), static fn(string $k): bool => !str_starts_with($k, 'gt'))), $gt['gtShape'], $gt['screws']], [1, 2, 1]);
check('楽器: キーボードにはネジが無い', array_keys(instrument_favorite_clean('kb', ['screws' => 1])), ['kbShape', 'kbColor', 'kbPanel', 'kbStand']);
check('楽器: 種類・値がおかしければ断る', [instrument_favorite_clean('dr', []), instrument_favorite_clean('gt', 'x'), instrument_favorite_clean('gt', ['gtShape' => 99]), instrument_favorite_clean('gt', ['gtShape' => 4]), instrument_favorite_clean('gt', ['screws' => '1'])], [null, null, null, null, null]);
$longest = 0;
foreach (INSTRUMENT_KINDS as $kind) {
    $p = [];
    foreach (FACE_FIELDS as $key => [, $max]) {
        if (str_starts_with($key, $kind)) {
            $p[$key] = $max;
        }
    }
    $longest = max($longest, strlen((string)json_encode($p + ['screws' => 1])));
}
check('楽器: 保存する文字列は列の幅（400）に収まる', $longest <= 400, true);
check('楽器: メモは前後の空白を除き、改行は残す', [instrument_memo_clean("  赤\r\nライブ用\u{3000}"), instrument_memo_clean('')], ["赤\nライブ用", '']);
check('楽器: メモが長すぎる・制御文字・文字でないものは断る', [instrument_memo_clean(str_repeat('あ', INSTRUMENT_MEMO_MAX + 1)), instrument_memo_clean("a\x00b"), instrument_memo_clean(['a'])], [null, null, null]);
