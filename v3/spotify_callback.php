<?php
/**
 * =====================================================================
 *  spotify_callback.php — Spotify のログイン後に戻ってくる所。トークンをセッションに置いて、セトリの編集に戻す
 * =====================================================================
 *  Spotify のダッシュボードの Redirect URI に、この URL（spotify_redirect_uri()）を登録しておく
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/playlist_import.php';
require_login();

$oauth = $_SESSION['spotify_oauth'] ?? null;
unset($_SESSION['spotify_oauth']); // 合言葉は1回だけ
$back = 'songs_edit?band=' . (int)($oauth['band'] ?? 0);
if (!is_array($oauth) || !hash_equals((string)$oauth['state'], (string)($_GET['state'] ?? ''))) {
    error_page(400, 'もう一度やり直してください');
}
$code = (string)($_GET['code'] ?? '');
if ($code === '' || isset($_GET['error'])) {
    flash('Spotify のログインをやめました', 'error');
    redirect($back);
}
$conf = config('spotify');
$res = album_http('https://accounts.spotify.com/api/token', [
    'Authorization: Basic ' . base64_encode($conf['client_id'] . ':' . $conf['client_secret']),
    'Content-Type: application/x-www-form-urlencoded',
], http_build_query(['grant_type' => 'authorization_code', 'code' => $code, 'redirect_uri' => spotify_redirect_uri()]), null, 15);
$token = $res['json']['access_token'] ?? null;
if ($res === null || $res['status'] !== 200 || !is_string($token)) {
    flash('Spotify にログインできませんでした', 'error');
    redirect($back);
}
$_SESSION['spotify_user'] = ['token' => $token, 'expires' => time() + (int)($res['json']['expires_in'] ?? 3600) - 60];
redirect($back);
