<?php
/**
 * =====================================================================
 *  spotify_login.php?band=バンドID — Spotify のログイン画面へ送る（プレイリストの取り込み用）
 * =====================================================================
 *  読む許可だけを求める（自分のプレイリスト）。戻り先は spotify_callback.php
 *  state: 戻ってきたのが自分の操作の続きか確かめる合言葉（セッションに置く）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/playlist_import.php';
require_login();

spotify_enabled() || error_page(503, 'Spotify は設定されていません');
$_SESSION['spotify_oauth'] = ['state' => bin2hex(random_bytes(16)), 'band' => (int)($_GET['band'] ?? 0)];
redirect('https://accounts.spotify.com/authorize?' . http_build_query([
    'response_type' => 'code',
    'client_id'     => config('spotify')['client_id'],
    'scope'         => 'playlist-read-private playlist-read-collaborative',
    'redirect_uri'  => spotify_redirect_uri(),
    'state'         => $_SESSION['spotify_oauth']['state'],
]));
