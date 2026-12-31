<?php
/**
 * lib/instrument_shot.php — 楽器の絵をサーバーに残す（「サウンドシミュレーター」とギャラリーの一覧、シミュレーターと工房の見本）
 *
 * 絵は最初に開いた人の端末で描いて送り、2回目からはそれを出す。サーバーでは描かない（共用サーバーには重い）。
 * 絵を描くファイルが1つでも変わると版が変わり、古い版の絵は使わずに消す。
 * 絵は、一覧を開いたログイン中の人なら誰でも送れる。残るのは最初の1枚だけで、後から差し替えられない。
 * 名前は中身と持ち主からサーバーが作り、画面を出した人にだけ渡す。
 * 見本はログイン中の人なら誰でも送れて、同じく最初の1枚だけが残る。
 */
declare(strict_types=1);

const INSTRUMENT_SHOT_DIR = __DIR__ . '/../storage/instrument_shots';
const INSTRUMENT_SHOT_WIDTH = 360; // assets/instrument_gallery.js の shoot の大きさ
const INSTRUMENT_SHOT_HEIGHT = 480;
const INSTRUMENT_SHOT_BYTES = 600 * 1024;

// シミュレーターの見本。名前は画面の JS が選択肢の中身から作るので、枚数と大きさに上限を置く
const INSTRUMENT_THUMB_DIR = __DIR__ . '/../storage/instrument_thumbs';
const INSTRUMENT_THUMB_SIZES = [128, 192, 256]; // assets/instrument_sim.js の shoot の大きさ
const INSTRUMENT_THUMB_BYTES = 200 * 1024;
const INSTRUMENT_THUMB_MAX = 8000; // 全部で残す枚数
const INSTRUMENT_THUMB_PER_SESSION = 1500; // 1回のログインで送れる枚数

/** 絵の版。楽器の形と材質のファイルの中身から作る（音だけのファイルは除く） */
function instrument_shot_version(): string
{
    static $version = null;
    if ($version === null) {
        $assets = __DIR__ . '/../assets';
        $files = array_merge(
            glob($assets . '/{face,guitar,instrument,keyboard}_*.js', GLOB_BRACE) ?: [],
            glob($assets . '/toon/vendor/*.js') ?: []
        );
        $sum = '';
        foreach ($files as $file) {
            if (!preg_match('/^instrument_(amp|pedal|sound|voice)/', basename($file))) {
                $sum .= basename($file) . md5_file($file);
            }
        }
        $version = substr(md5($sum), 0, 12);
    }
    return $version;
}

/**
 * 一覧の楽器に、残してある絵の URL（shot）か、送り先の名前（save）を付ける。持ち主の番号（owner）は画面に出さないので外す。
 * 代表的な機種（preset がある）は持ち主なし
 */
function instrument_shot_attach(array $items): array
{
    $version = instrument_shot_version();
    foreach ($items as &$item) {
        $owner = $item['owner'] ?? null;
        unset($item['owner']);
        $parts = $item['parts'] ?? [];
        ksort($parts);
        $key = sha1(json_encode([$owner, $item['kind'], $item['preset'] ?? null, $parts, $item['stickers'] ?? []]));
        if (is_file(INSTRUMENT_SHOT_DIR . "/$version/$key.png")) {
            $item['shot'] = "instrument_shot?v=$version&k=$key";
        } else {
            $_SESSION['instrument_shots'][$key] = $version;
            $item['save'] = $key;
        }
    }
    unset($item);
    return $items;
}

/**
 * PNG から画像に必要な部分だけを残す（紛れた中身は捨てる）。壊れていれば null。
 * GD で描き直すと半透明の細かさが半分に落ちるので、画素のデータはそのまま使う
 */
function instrument_shot_strip(string $png): ?string
{
    if (!str_starts_with($png, "\x89PNG\r\n\x1a\n")) {
        return null;
    }
    $out = substr($png, 0, 8);
    for ($at = 8; $at + 12 <= strlen($png); $at += $length + 12) {
        $length = unpack('N', $png, $at)[1];
        $type = substr($png, $at + 4, 4);
        if ($length > strlen($png) - $at - 12) {
            return null;
        }
        if (in_array($type, ['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'], true)) {
            $out .= substr($png, $at, $length + 12);
        }
        if ($type === 'IEND') {
            return $out;
        }
    }
    return null;
}

/** 送られた絵を残す。名前は、この人に画面を出したときに渡した物だけ。だめなら理由を RuntimeException で返す */
function instrument_shot_save(mixed $key, mixed $file): void
{
    $version = is_string($key) ? ($_SESSION['instrument_shots'][$key] ?? null) : null;
    if ($version === null || $version !== instrument_shot_version()) {
        throw new RuntimeException('この絵は保存できません');
    }
    $png = instrument_shot_png($file, INSTRUMENT_SHOT_BYTES, static fn (int $w, int $h): bool => $w === INSTRUMENT_SHOT_WIDTH && $h === INSTRUMENT_SHOT_HEIGHT)
        ?? throw new RuntimeException('この絵は保存できません');
    instrument_shot_write(INSTRUMENT_SHOT_DIR, $version, $key, $png);
}

/** 見本を残す。$version は送る人が開いている画面の版。だめなら理由を RuntimeException で返す */
function instrument_thumb_save(mixed $version, mixed $key, mixed $file): void
{
    if ($version !== instrument_shot_version() || !is_string($key) || !preg_match('/^[0-9a-f]{32}$/', $key)
        || ($_SESSION['instrument_thumbs'] ?? 0) >= INSTRUMENT_THUMB_PER_SESSION) {
        throw new RuntimeException('この絵は保存できません');
    }
    $png = instrument_shot_png($file, INSTRUMENT_THUMB_BYTES, static fn (int $w, int $h): bool => $w === $h && in_array($w, INSTRUMENT_THUMB_SIZES, true))
        ?? throw new RuntimeException('この絵は保存できません');
    if (count(instrument_thumb_keys()) >= INSTRUMENT_THUMB_MAX) {
        return;
    }
    $_SESSION['instrument_thumbs'] = ($_SESSION['instrument_thumbs'] ?? 0) + 1;
    instrument_shot_write(INSTRUMENT_THUMB_DIR, $version, $key, $png);
}

/** いまの版で残してある見本の名前 */
function instrument_thumb_keys(): array
{
    return array_map(static fn (string $path): string => basename($path, '.png'), glob(INSTRUMENT_THUMB_DIR . '/' . instrument_shot_version() . '/*.png') ?: []);
}

/** 送られたファイルが決まった大きさの PNG なら、画像の部分だけを返す。違えば null */
function instrument_shot_png(mixed $file, int $bytes, Closure $sized): ?string
{
    $tmp = is_array($file) && ($file['error'] ?? null) === UPLOAD_ERR_OK && is_string($file['tmp_name'] ?? null) ? $file['tmp_name'] : null;
    $info = $tmp !== null && is_uploaded_file($tmp) && filesize($tmp) <= $bytes ? @getimagesize($tmp) : false;
    if (!$info || $info[2] !== IMAGETYPE_PNG || !$sized($info[0], $info[1]) || !@imagecreatefrompng($tmp)) {
        return null;
    }
    return instrument_shot_strip((string)file_get_contents($tmp));
}

/** $root/版/名前.png に書き、古い版の絵を消す。先に送られた絵があれば残す */
function instrument_shot_write(string $root, string $version, string $key, string $png): void
{
    $dir = "$root/$version";
    if (is_file("$dir/$key.png")) {
        return;
    }
    if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('保存先のフォルダを作れませんでした');
    }
    $part = "$dir/" . bin2hex(random_bytes(8)) . '.tmp';
    if (file_put_contents($part, $png) !== strlen($png) || !rename($part, "$dir/$key.png")) {
        @unlink($part);
        throw new RuntimeException('画像を保存できませんでした');
    }
    foreach (glob("$root/*", GLOB_ONLYDIR) ?: [] as $old) { // 古い版の絵
        if (basename($old) !== $version) {
            array_map('unlink', glob("$old/*") ?: []);
            @rmdir($old);
        }
    }
}
