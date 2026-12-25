<?php
// v3/music_toon.php の HTML をそのまま使う。ログイン・DB・lib は読み込まない。
declare(strict_types=1);

$v3 = __DIR__ . '/../../v3';
$asset = static function (string $p) use ($v3): string {
    return "./$p" . (is_file("$v3/$p") ? '?v=' . filemtime("$v3/$p") : '');
};
$imports = [];
foreach (array_merge(glob("$v3/assets/toon/*.js"), glob("$v3/assets/toon/vendor/*.js")) as $file) {
    $f = substr($file, strlen("$v3/"));
    $imports["./$f"] = $asset($f);
}

$src = (string) file_get_contents("$v3/music_toon.php");
$html = (string) strstr($src, '<!doctype');
$html = preg_replace_callback('/<\?=\s*(.*?)\s*\?>/s', static function (array $m) use ($asset, $imports): string {
    if (preg_match("/^asset_url\('([^']+)'\)$/", $m[1], $a)) return $asset($a[1]);
    if (str_starts_with($m[1], 'json_encode(')) return (string) json_encode(['imports' => $imports], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG);
    if (preg_match("/^TOON_POINTS\['(\w+)'\]$/", $m[1], $a)) return (string) ['easy' => 1, 'normal' => 3, 'hard' => 7, 'max' => 15][$a[1]];
    if ($m[1] === 'h(APP_NAME)') return 'AbbeyRoad.online';
    return '';
}, $html);

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
echo strtr($html, [
    '<body>' => '<body data-rooms="room.php">',
    'href="tools?tab=game"' => 'href="/"',
    '</head>' => '    <link rel="stylesheet" href="' . $asset('assets/toon/lobby.css') . "\">\n</head>",
]);
