<?php
/**
 * =====================================================================
 *  api_chapter_bulk.php — ライブの未解析の YouTube に、裏でまとめてチャプターを付ける API（JSON）。ログインしていれば誰でも
 * =====================================================================
 *  setlist_jobs.php の「チャプター」タブの「未解析を解析」が fetch() で呼ぶ。
 *  リクエスト（POST, JSON）: {"live_id": 3}
 *  未解析 = チャプターが1つも無く、解析中・順番待ちでもない動画（失敗したものはやり直す）。その動画の MP3（YouTube の区分）がある動画だけ
 *  ミックスの音源（band_mix_audio）も同じ条件で積む
 *  band_id と key（音源キー y:動画ID / a:N / d:ファイルID）も送ると、その1本だけ（行の「解析」）
 *  全部を順番待ち（queued）にして {"count": 本数} を返す。cron の lib/cron_worker.php が出演順に解析し、終わったものから保存する
 *  エラー: {"error": "..."}（400 / 401 / 403 / 404 / 405 / 503）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/youtube.php';
require_once __DIR__ . '/lib/chapter_job.php';

header('Content-Type: application/json; charset=utf-8');
$user = api_user();

$body = api_body();
$liveId = is_array($body) && is_int($body['live_id'] ?? null) ? $body['live_id'] : 0;
$pdo = db();
$st = $pdo->prepare('SELECT b.band_id, b.youtube_url FROM band b JOIN live_day d ON d.live_day_id = b.live_day_id
    WHERE d.live_id = ? ORDER BY d.held_on IS NULL, d.held_on, d.live_day_id, b.play_order, b.band_id'); // 出演順（live.php と同じ）
$st->execute([$liveId]);
$bands = $st->fetchAll();
if (!$bands) {
    fail(404, 'ライブが見つかりません');
}
$done = []; // "band_id|音源キー" => true（チャプターがある）
$st = $pdo->prepare("SELECT DISTINCT c.band_id, c.audio_key FROM band_audio_chapter c JOIN band b ON b.band_id = c.band_id
    JOIN live_day d ON d.live_day_id = b.live_day_id WHERE d.live_id = ?");
$st->execute([$liveId]);
foreach ($st as $r) {
    $done[$r['band_id'] . '|' . $r['audio_key']] = true;
}
$todo = []; // 解析の ID => [解析の ID, band_id]
$open = static fn(int $bandId, string $key): bool => !isset($done[$bandId . '|' . $key])
    && in_array(chapter_job_get(chapter_job_id($key))['state'] ?? 'error', ['error', 'edited'], true);
foreach (band_video_urls($pdo, $bands) as $bandId => $urls) {
    foreach ($urls as $url) {
        $vid = youtube_video_id($url);
        if ($vid !== null && $open($bandId, 'y:' . $vid) && band_video_mp3($bandId, $vid) !== null) { // MP3 の無い動画は聴かせられない
            $todo[$vid] = [$vid, $bandId]; // 同じ動画を2つのバンドが持つときは1回だけ
        }
    }
}
foreach (band_mix_audio($pdo, array_column($bands, 'band_id')) as $bandId => $list) {
    foreach ($list as $a) {
        if ($open($bandId, $a['key'])) {
            $todo[chapter_job_id($a['key'])] = [chapter_job_id($a['key']), $bandId];
        }
    }
}
$key = is_array($body) && is_string($body['key'] ?? null) ? $body['key'] : null;
if ($key !== null) {
    $one = chapter_job_id($key);
    $todo = isset($todo[$one]) && $todo[$one][1] === ($body['band_id'] ?? null) ? [$one => $todo[$one]] : [];
}
if (!$todo) {
    api_ok(['count' => 0]);
}
chapter_job_config() ?? fail(503, '自動チャプターは未設定です');
api_ai_take($user);
foreach ($todo as [$id, $bandId]) {
    chapter_job_put($id, ['state' => 'queued', 'band_id' => $bandId, 'at' => time(), 'q' => microtime(true)]); // q: 出演順に動かす
}
api_ok(['count' => count($todo)]);
