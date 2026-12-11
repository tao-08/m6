<?php
/**
 * lib/lyrics_search.php — 歌詞検索（Gemini + Google 検索）の順番待ちと検索そのもの
 *   api_lyrics_search.php が lyrics-<id>.json に「queued」で積む → cron の lib/cron_worker.php が lyrics_worker で検索して「done」にする → 画面が poll で受け取って消す
 *   画面の PHP で Gemini を待つと Entry Processes（上限10）がふさがるので、待つのは cron のコマンドラインの PHP だけ
 *   cron は1分ごとにしか動かないので、セットリスト編集ページが開いている間（lyrics_touch_active の印が新しい間）は、1秒ごとに順番待ちを見る
 *   歌詞本文は回答・表示・保存しない。
 */
declare(strict_types=1);
require_once __DIR__ . '/tracks.php';
require_once __DIR__ . '/gemini_chapters.php'; // gemini_call
require_once __DIR__ . '/ytdlp.php';           // ytdlp_dir

const LYRICS_ACTIVE_SEC = 300; // 編集ページを開いてから、1秒ごとに見続ける秒数（開いている間は画面が印を更新する）
const LYRICS_STALE_SEC = 180;  // 順番待ち・検索中のまま、これだけ動かなければ止まったとみなす

/** 検索の結果を置くファイル */
function lyrics_job_path(string $id): string
{
    return ytdlp_dir() . '/lyrics-' . $id . '.json';
}

function lyrics_active_path(): string
{
    return ytdlp_dir() . '/lyrics-active';
}

/** 「編集ページが開いている」印を更新する */
function lyrics_touch_active(): void
{
    if (!is_dir(ytdlp_dir())) @mkdir(ytdlp_dir(), 0700, true);
    @touch(lyrics_active_path());
}

function lyrics_is_active(): bool
{
    return time() - (int)@filemtime(lyrics_active_path()) < LYRICS_ACTIVE_SEC;
}

/** 票を丸ごと書き換える。tmp に書いて rename するので、poll が空・途中の票を読むことがない */
function lyrics_job_write(string $path, array $job): void
{
    $tmp = $path . '.tmp';
    file_put_contents($tmp, json_encode($job, JSON_UNESCAPED_UNICODE));
    rename($tmp, $path);
}

/** 順番待ちに積む。返り値は id */
function lyrics_job_queue(string $q, string $artist): string
{
    lyrics_touch_active();
    foreach (glob(ytdlp_dir() . '/lyrics-*.json') ?: [] as $old) { // 取りにこなかった結果を片付ける
        if (time() - (int)@filemtime($old) > 3600) @unlink($old);
    }
    $id = bin2hex(random_bytes(16));
    file_put_contents(lyrics_job_path($id), json_encode(['state' => 'queued', 'q' => $q, 'artist' => $artist, 'at' => time()], JSON_UNESCAPED_UNICODE), LOCK_EX);
    return $id;
}

/**
 * 順番待ちの1件を検索して結果を書く。順番待ちが無ければ false
 *   動かすのは lyrics_worker の1本だけ（lyrics-worker.lock）なので、取り合いは起きない
 */
function lyrics_job_run_next(): bool
{
    $best = null;
    foreach (glob(ytdlp_dir() . '/lyrics-*.json') ?: [] as $file) {
        $job = json_decode((string)@file_get_contents($file), true);
        if (is_array($job) && ($job['state'] ?? '') === 'queued' && ($best === null || $job['at'] < $best[1]['at'])) {
            $best = [$file, $job];
        }
    }
    if ($best === null) return false;
    [$file, $job] = $best;
    lyrics_job_write($file, ['state' => 'running', 'at' => time()]);
    try {
        [$status, $body] = lyrics_search((string)$job['q'], (string)$job['artist']);
    } catch (Throwable $e) {
        error_log('lyrics search: ' . $e->getMessage());
        [$status, $body] = [502, ['error' => '歌詞検索に失敗しました。もう一度検索してください']];
    }
    lyrics_job_write($file, ['state' => 'done', 'status' => $status, 'body' => $body, 'at' => time()]);
    return true;
}

/**
 * cron から呼ぶ。順番待ちを見て、編集ページが開いている間は1秒ごとに見続ける（最大 $maxSec 秒）。
 * もう1本が動いていれば何もしない
 */
function lyrics_worker(int $maxSec = 55): void
{
    $lock = fopen(ytdlp_dir() . '/lyrics-worker.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) return;
    $end = time() + $maxSec;
    do {
        while (lyrics_job_run_next()) {
        }
        if (!lyrics_is_active()) break; // 誰も開いていなければ1回見て終わる（居座らない）
        sleep(1);
    } while (time() < $end);
    flock($lock, LOCK_UN);
    fclose($lock);
}

/** poll の答え。[HTTP ステータス, 中身] */
function lyrics_job_poll(string $id): array
{
    $path = lyrics_job_path($id);
    if (!is_file($path)) return [404, ['error' => '検索が中断されました。もう一度検索してください']];
    $job = json_decode((string)@file_get_contents($path), true);
    if (!is_array($job)) return [200, ['state' => 'running']]; // cron の書き込み中（空・途中）を読んだだけ。次の poll で読める
    if (($job['state'] ?? '') === 'done') {
        @unlink($path);
        return [(int)$job['status'], $job['body']];
    }
    if (time() - (int)($job['at'] ?? 0) > LYRICS_STALE_SEC) {
        @unlink($path);
        return [504, ['error' => '歌詞検索が止まりました。もう一度検索してください']];
    }
    lyrics_touch_active(); // 待っている人がいる間は1秒ごとの確認を続ける
    return [200, ['state' => 'running']];
}

/** 表記ゆれを考慮した曲名・アーティスト名の類似度（0〜100）。 */
function lyrics_similarity(string $actual, string $expected): int
{
    $a = album_match_key($actual);
    $e = album_match_key($expected);
    if ($a === '' || $e === '') return 0;
    if ($a === $e) return 100;
    if (mb_strlen($e, 'UTF-8') >= 3 && (str_contains($a, $e) || str_contains($e, $a))) return 85;
    similar_text($a, $e, $percent);
    return (int)round($percent);
}

/**
 * Gemini（Google 検索つき）で歌詞の一節から最大10曲を推定する。返り値は [HTTP ステータス, 中身]（エラーは ['error' => 文言, 'detail' => 理由]）
 * iTunes（無ければ Spotify）との照合は、候補の ▶・選択が押されたときだけ（api_lyrics_search.php の action=match）。
 *   検索のたびに10曲ぶん照合すると、時間がかかり iTunes の回数制限（1分に約20回）にも当たるため
 */
function lyrics_search(string $q, string $requestedArtist): array
{
    $gemini = (array)(config('gemini') ?? []);
    $apiKey = trim((string)($gemini['api_key'] ?? ''));
    $model = trim((string)($gemini['lyrics_search_model'] ?? 'gemini-3.8-flash'));
    if ($apiKey === '') {
        return [503, ['error' => '歌詞検索は現在使えません', 'detail' => 'config.php の common.gemini.api_key が未設定です']];
    }
    if (!preg_match('/^gemini-[a-zA-Z0-9.-]+$/', $model)) {
        return [503, ['error' => '歌詞検索は現在使えません', 'detail' => 'Gemini のモデル設定が不正です']];
    }

    $prompt = "あなたは楽曲特定アシスタントです。入力された歌詞の一節から該当する曲を推定してください。"
        . ($requestedArtist !== '' ? "対象アーティストは「{$requestedArtist}」です。このアーティストの楽曲を優先して候補にしてください。別アーティストの曲は、歌詞がほぼ完全に一致すると確信できる場合だけ confidence を high にして含めてください。" : "アーティスト指定はありません。邦楽・洋楽・インディーズ、メジャー・マイナーを幅広く対象にします。")
        . "確信度が異なる候補も含め、可能性の高い順に最大10件返してください。"
        . "曲名・アーティスト名は正式表記を優先し、別バージョンやカバーは区別してください。"
        . "歌詞本文、入力された歌詞の引用、歌詞の続きは絶対に回答に含めないでください。"
        . "まず歌詞の一節を Google 検索で調べてから答えてください。"
        // JSON で答えさせると Google 検索を使わなくなる（2026-11 に試した）ので、1行1曲で受け取る
        . "答えは1行に1曲、「曲名 | アーティスト名 | high・medium・low のどれか」の形だけを書いてください。説明は書かないでください。"
        . "\n検索する歌詞の一節: " . $q;

    $request = [
        'contents' => [['role' => 'user', 'parts' => [['text' => $prompt]]]],
        // 考える量を絞る。上限なしだと約800トークン考えて16秒かかった。256 にすると同じ答えで約6秒になった（2026-11）
        'generationConfig' => ['temperature' => 0.1, 'maxOutputTokens' => 2200, 'thinkingConfig' => ['thinkingBudget' => 256]],
        // Gemini 3.8 FlashのGoogle検索グラウンディングを有効化。
        'tools' => [['google_search' => new stdClass()]],
    ];
    $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent';
    // album_http は接続を3秒で諦めるので、検出と同じ gemini_call（接続10秒）で呼ぶ。つながらなければ1回だけやり直す
    $opts = [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($request, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
    ];
    $res = gemini_call($url, $apiKey, $opts, 60);
    if ($res === null && gemini_why() !== 'cURL errno 28') { // 時間切れ（28）はやり直さない
        $res = gemini_call($url, $apiKey, $opts, 60);
    }
    if ($res === null) {
        return [502, ['error' => '歌詞検索に失敗しました', 'detail' => 'Gemini API に接続できません: ' . gemini_why()]];
    }
    $json = json_decode($res[2], true);
    $status = $res[0];
    if ($status !== 200 || !is_array($json)) {
        $detail = ['detail' => trim('HTTP ' . $status . ' ' . gemini_error_text($res))]; // 画面には管理者だけ（api_hide_detail）
        error_log('Gemini lyrics search failed: ' . $detail['detail']);
        if (in_array($status, [402, 429, 503], true)) return [503, ['error' => gemini_fail_text($res, '')] + $detail]; // 文言は解析と同じ。402 は管理者にメール
        if ($status === 400 || $status === 404) return [502, ['error' => '歌詞検索は現在使えません'] + $detail];
        return [502, ['error' => '歌詞検索に失敗しました'] + $detail];
    }

    $text = '';
    foreach (($json['candidates'][0]['content']['parts'] ?? []) as $part) {
        if (is_array($part) && is_string($part['text'] ?? null)) $text .= $part['text'];
    }
    $candidates = lyrics_parse_lines($text);
    if (!$candidates) {
        error_log('Gemini lyrics search returned invalid candidate JSON');
        return [502, ['error' => '曲の候補を読み取れませんでした。別の歌詞で検索してください']];
    }

    // 指定アーティスト以外は、Gemini がほぼ完全一致（high）とした曲だけ残す。同じ曲の別表記は1つにまとめる
    $tracks = [];
    $seen = [];
    foreach (array_slice($candidates, 0, 10) as $candidate) {
        $title = $candidate['title'];
        $artist = $candidate['artist'];
        $isRequested = $requestedArtist === '' || lyrics_similarity($artist, $requestedArtist) >= 65;
        if (!$isRequested && $candidate['confidence'] !== 'high') continue;
        $groupKey = album_match_key($artist) . "\0" . song_title_key($title, $artist);
        if (isset($seen[$groupKey])) continue;
        $seen[$groupKey] = true;
        $tracks[] = ['title' => $title, 'artist_name' => $artist, 'artist_match' => $requestedArtist !== '' && $isRequested];
    }
    usort($tracks, static fn(array $a, array $b): int => $b['artist_match'] <=> $a['artist_match']); // 同じなら Gemini の順のまま
    $tracks = array_map(static fn(array $t): array => ['title' => $t['title'], 'artist_name' => $t['artist_name']], $tracks);

    // Google 検索を使ったときは、Gemini が返す検索の候補（Google 指定の HTML）を出す決まり。中身は変えずにそのまま渡す
    $suggest = (string)($json['candidates'][0]['groundingMetadata']['searchEntryPoint']['renderedContent'] ?? '');
    return [200, ['tracks' => $tracks, 'provider' => 'Gemini + Google Search', 'search_suggest' => $suggest]];
}
