<?php
// 試作用のルーター。LAN に公開されるので、ここに書いたもの以外は何も出さない（data/ も出さない）。
//   php -d xdebug.mode=off -S 0.0.0.0:8123 -t prototype/toon_net prototype/toon_net/router.php
// XAMPP の Xdebug が有効だと 1 リクエストに約 0.4 秒かかるので切る。
declare(strict_types=1);

$path = rawurldecode((string) parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH));
if ($path === '/') { require __DIR__ . '/index.php'; return true; }
if ($path === '/room.php') { require __DIR__ . '/room.php'; return true; }

if (preg_match('#^/assets/(toon|favicons)/([^\x00]+)$#D', $path, $m)) {
    $base = realpath(__DIR__ . "/../../v3/assets/$m[1]");
    $file = $base === false ? false : realpath("$base/$m[2]");
    if ($file !== false && is_file($file) && str_starts_with($file, $base . DIRECTORY_SEPARATOR)) {
        $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
        $types = ['js' => 'text/javascript; charset=utf-8', 'css' => 'text/css; charset=utf-8', 'json' => 'application/json', 'webp' => 'image/webp'];
        if ($m[1] === 'favicons') $types = ['png' => 'image/png'];
        $type = $types[$ext] ?? null;
        if ($type === null && str_starts_with($file, $base . DIRECTORY_SEPARATOR . 'vendor' . DIRECTORY_SEPARATOR)) {
            $type = 'text/plain; charset=utf-8';
        }
        if ($type !== null) {
            header("Content-Type: $type");
            header('Cache-Control: no-store');
            header('X-Content-Type-Options: nosniff');
            readfile($file);
            return true;
        }
    }
}
http_response_code(404);
header('Content-Type: text/plain; charset=utf-8');
echo 'Not Found';
return true;
