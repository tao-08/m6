<?php
/** 楽器シミュレーターのお気に入り（lib/instrument_favorite.php）の試験。run.php が読み込む */
declare(strict_types=1);
require_once __DIR__ . '/../lib/instrument_favorite.php';

echo "\n楽器のお気に入り\n";

$gt = instrument_favorite_clean('gt', ['gtShape' => 2, 'baShape' => 1, 'eye' => 3, 'screws' => 1]);
check('楽器: その楽器の項目とネジだけを残す', [count(array_filter(array_keys($gt), static fn(string $k): bool => !str_starts_with($k, 'gt'))), $gt['gtShape'], $gt['screws']], [1, 2, 1]);
check('楽器: キーボードにはネジが無い', array_keys(instrument_favorite_clean('kb', ['screws' => 1])), ['kbShape', 'kbColor', 'kbPanel', 'kbStand']);
check('楽器: 種類・値がおかしければ断る', [instrument_favorite_clean('dr', []), instrument_favorite_clean('gt', 'x'), instrument_favorite_clean('gt', ['gtShape' => 99]), instrument_favorite_clean('gt', ['gtShape' => 4]), instrument_favorite_clean('gt', ['screws' => '1'])], [null, null, null, null, null]);
check('楽器: 左利きのときだけ lefty を残す', [instrument_favorite_clean('gt', ['lefty' => 1])['lefty'] ?? null, array_key_exists('lefty', instrument_favorite_clean('gt', ['lefty' => 0])), array_key_exists('lefty', instrument_favorite_clean('kb', ['lefty' => 1])), instrument_favorite_clean('ba', ['lefty' => '1'])], [1, false, false, null]);
check('楽器: 裏蓋は付けたときだけ残す', [array_key_exists('gtLid', instrument_favorite_clean('gt', ['gtShape' => 0])), instrument_favorite_clean('gt', ['gtShape' => 0, 'gtLid' => 1])['gtLid'] ?? null], [false, 1]);
check('楽器: 木目の濃さは標準のとき残さない', [array_key_exists('gtNeckGrain', instrument_favorite_clean('gt', ['gtNeckGrain' => 2])), instrument_favorite_clean('gt', ['gtNeckGrain' => 0])['gtNeckGrain'] ?? null, instrument_favorite_clean('ba', ['baBoardGrain' => 3])['baBoardGrain'] ?? null], [false, 0, 3]);
check('楽器: ボディの塗装は選んだときだけ残す', [array_key_exists('gtBodyFinish', instrument_favorite_clean('gt', [])), instrument_favorite_clean('ba', ['baBodyFinish' => 3])['baBodyFinish'] ?? null], [false, 3]);
check('楽器: ネックの塗装は選んだときだけ残す', [array_key_exists('gtNeckFinish', instrument_favorite_clean('gt', [])), instrument_favorite_clean('ba', ['baNeckFinish' => 2])['baNeckFinish'] ?? null, instrument_favorite_clean('gt', ['gtNeckFinish' => 4])], [false, 2, null]);
$longest = 0;
foreach (INSTRUMENT_KINDS as $kind) {
    $p = [];
    foreach (FACE_FIELDS as $key => [, $max]) {
        if (str_starts_with($key, $kind)) {
            $p[$key] = $max;
        }
    }
    $longest = max($longest, strlen((string)json_encode($p + ['screws' => 1, 'lefty' => 1])));
}
check('楽器: 保存する文字列は列の幅（1000）に収まる', $longest <= 1000, true);
check('楽器: メモは前後の空白を除き、改行は残す', [instrument_memo_clean("  赤\r\nライブ用\u{3000}"), instrument_memo_clean('')], ["赤\nライブ用", '']);
check('楽器: メモが長すぎる・制御文字・文字でないものは断る', [instrument_memo_clean(str_repeat('あ', INSTRUMENT_MEMO_MAX + 1)), instrument_memo_clean("a\x00b"), instrument_memo_clean(['a'])], [null, null, null]);

require_once __DIR__ . '/../lib/instrument_sticker.php';
$wide = imagecreatetruecolor(1000, 500);
imagealphablending($wide, false);
imagefill($wide, 0, 0, imagecolorallocatealpha($wide, 0, 0, 0, 127));
imagefilledrectangle($wide, 500, 0, 999, 499, imagecolorallocate($wide, 255, 0, 0));
$small = instrument_sticker_shrink($wide);
$alpha = static fn(int $x): int => imagecolorsforindex($small, imagecolorat($small, $x, 90))['alpha'];
check('ステッカー: 長い辺を縮め、透明を残す', [imagesx($small), imagesy($small), $alpha(20), $alpha(360)], [INSTRUMENT_STICKER_SIDE, 192, 127, 0]);
check('ステッカー: 小さい画像は広げない', imagesx(instrument_sticker_shrink(imagecreatetruecolor(50, 20))), 50);

$one = ['image' => 's3', 'x' => 0.123456, 'y' => -0.1, 'size' => 0.09, 'turn' => -30, 'back' => true, 'extra' => 1];
check('ステッカー: 保存する項目だけを丸めて残す', instrument_stickers_clean([$one]), [['image' => 's3', 'x' => 0.1235, 'y' => -0.1, 'size' => 0.09, 'turn' => -30.0, 'back' => true]]);
$rim = ['side' => true, 'z' => -0.0201, 'angle' => -179.5] + $one;
check('ステッカー: 側面は高さと向きも残す', instrument_stickers_clean([$rim])[0]['angle'] ?? null, -179.5);
check('ステッカー: 側面で向きが無ければ断る', instrument_stickers_clean([['side' => true] + $one]), null);
check('ステッカー: 形がおかしければ断る', [instrument_stickers_clean('x'), instrument_stickers_clean(['a' => $one]), instrument_stickers_clean([['image' => '../a'] + $one]), instrument_stickers_clean([['x' => '1'] + $one])], [null, null, null, null]);
check('ステッカー: 多すぎる分は古いものから捨てる', count(instrument_stickers_clean(array_fill(0, INSTRUMENT_PLACED_MAX + 5, $one))), INSTRUMENT_PLACED_MAX);
check('ステッカー: 保存の無い登録は null、貼っていなければ空', [instrument_stickers_decode(null), instrument_stickers_decode('[]')], [null, []]);
$tabs = static fn(?int $entry): array => array_values(array_filter(array_keys(INSTRUMENT_GALLERY_TABS), static fn(string $t): bool => instrument_gallery_in_tab($t, $entry, 2026, 2019, 2022)));
check('ギャラリー: 所有者の入部年度でタブに分ける', [$tabs(2026), $tabs(2019), $tabs(null)], [['all', 'active'], ['all', 'near', 'grade'], ['all', 'other']]);
