<?php
/**
 * =====================================================================
 *  api_tab_save.php — TAB 譜の保存・削除 API（JSON を返す）
 * =====================================================================
 *  tab.php の編集モードから、assets/tab.js が fetch() で呼ぶ。
 *
 *  リクエスト（POST, JSON）:
 *    保存: {"action":"save", "tab_id":12, "updated_at":"2026-10-24 10:00:00", "part":"Gt1",
 *           "tuning":"E A D G B E", "bpm":120, "beats_per_bar":4, "steps_per_beat":4,
 *           "offset_ms":1500, "capo":0, "first_bar":1, "is_partial":false, "memo":"…", "links":[{"u":"https://…","l":"表示名"}], "youtube_url":"https://youtu.be/…"（空なら ""）, "data":{"bars":[…]}}
 *    削除: {"action":"delete", "tab_id":12}
 *    曲のメモ: {"action":"song_memo", "song_key":"…", "memo":"…"}（画像の追加・削除は api_tab_image.php）
 *    リンク（曲ごと。song_link）。link_add・yt_link_search・song_memo は "part":"Gt1" を付けるとそのパートのカード（無ければ曲全体）:
 *      パート追加: {"action":"part_add", "song_key":"…", "instrument_id":2} … {"ok":true,"part":"Gt1"}　削除: {"action":"part_delete", "song_key":"…", "part":"Gt1"}（自作 TAB が無いパートだけ）
 *      YouTube 検索: {"action":"yt_link_search", "song_key":"…", "q":"検索語（任意）"} … {"ok":true,"q":"…","items":[{video_id,url,title,channel,added}]}
 *      AI 検索: {"action":"link_search", "song_key":"…", "song_id":3（任意）}            … {"ok":true,"items":[{site,url,title}]}（登録はしない）
 *      登録:    {"action":"link_add", "song_key":"…", "url":"https://…", "label":"…", "kind":"mv"（任意。YouTube の動画を MV として登録）,
 *                "instrument":"Gt"（任意。Gt/Ba/Dr/Key/Vo。part が無いとき、その楽器のパートのカードへ。無ければ作る）} …{"ok":true,"link":{id,site,url,label,part}}
 *      削除:    {"action":"link_delete", "link_id":5}
 *      付け替え: {"action":"link_move", "link_id":5, "part":"Gt1"（'' = 曲全体） または "instrument":"Ba"（その楽器のパートへ。無ければ作る）} … {"ok":true,"part":"Ba"}
 *      練習:    {"action":"link_practice", "link_id":5, "data":{m,ab,rate,back}}（自分だけ。YouTube のプレイヤー）
 *    履歴: {"action":"history", "tab_id":12}   … {"ok":true,"items":[{rev_id,action,label,at,user}]}（新しい順）
 *    復元: {"action":"restore", "rev_id":34}    … {"ok":true,"redirect":"tab?id=12"}（削除した TAB も同じ tab_id で戻せる）
 *  レスポンス（JSON）:
 *    保存: {"ok":true, "updated_at":"…"}   ← 次の保存でこの値を送り返す（楽観ロック）
 *    削除: {"ok":true, "redirect":"tab?key=…"}
 *  エラー: {"error":"..."}（400 / 401 / 403 / 404 / 405 / 409）
 *
 *  楽観ロック: 誰でも編集できるので、開いている間に別の人が保存していたら上書きしてしまう。
 *    そこで「開いたときの updated_at」を一緒に送らせ、DB の値と違えば 409 で断る（相手の変更を消さない）。
 *  編集・削除・復元はログイン者なら誰でもできる（wiki 型）。そのかわり、変更のたびに履歴（song_tab_revision）を残して、いつでも戻せる。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/tabs.php';
require_once __DIR__ . '/lib/repository.php'; // band_setlist_visibility（tab_resolve_song）
require_once __DIR__ . '/lib/attach_image.php'; // パートのカードを消すとき、メモの画像も消す
require_once __DIR__ . '/lib/youtube.php'; // youtube_video_id()
require_once __DIR__ . '/lib/claude.php';  // claude_json()（BPM の AI 推定）

header('Content-Type: application/json; charset=utf-8');

// API なのでログイン画面へのリダイレクトではなく、エラーの JSON を返す
$user = current_user();
if (!is_post()) {
    fail(405, 'POST only');
}
verify_csrf(); // JS から X-CSRF-Token ヘッダーで送られてくる

$body = api_body();
if (!is_array($body)) {
    fail(400, '送られた内容が正しくありません');
}
$action = $body['action'] ?? '';
// 練習プレイヤー（practice.php・tab?link=）に要る操作はログイン者なら誰でも。それ以外（TAB 譜の編集・リンクの削除や移動など）は管理人だけ
if ($user === null) { // 未ログインは動画の検索と登録だけ（1時間あたりの回数制限つき。設定の保存は端末に持つ）
    if (!in_array($action, ['yt_link_search', 'yt_free_search', 'link_add', 'link_shared'], true)) {
        fail(401, 'ログインしてください');
    }
    if (!guest_take(['link_add' => '#g_link', 'link_shared' => '#g_shared'][$action] ?? '#g_yts', ['link_add' => 20, 'link_shared' => 120][$action] ?? 30)) {
        fail(429, '操作が多すぎます。しばらくたってからもう一度お試しください');
    }
} elseif (!tab_allowed() && !in_array($action, ['yt_link_search', 'link_add', 'link_practice', 'practice_prefs', 'link_practicing', 'link_shared'], true)) {
    fail(403, 'ログインしてください'); // lib/tabs.php の tab_allowed
}
$tabId = tab_int($body['tab_id'] ?? null) ?? 0;
if ($tabId <= 0 && !in_array($action, ['restore', 'song_memo', 'link_search', 'yt_link_search', 'yt_free_search', 'link_add', 'link_delete', 'link_move', 'link_practice', 'link_practicing', 'practice_prefs', 'link_shared', 'part_add', 'part_delete'], true)) { // 復元は rev_id、曲のメモ・リンクは song_key / link_id で指定する
    fail(400, 'TAB の指定が正しくありません');
}
$userId = $user === null ? null : (int)$user['user_id']; // 未ログインの登録は作成者なし（NULL）
$pdo = db();

/** DB のエラーの文言。本番では中身（テーブル名など）を見せない */
function db_error(PDOException $e, string $fallback): string
{
    return config('debug') ? $e->getMessage() : $fallback;
}

/**
 * 画面から届いたパート名を、DB にあるパート名（大文字小文字は DB の表記）にする。'' = 曲全体。無いパートなら 404、形がおかしければ 400
 */
function resolve_part(PDO $pdo, string $songKey, mixed $raw): string
{
    if ($raw === null || $raw === '') {
        return '';
    }
    if (!tab_part_valid($raw)) {
        fail(400, 'パートの指定が正しくありません');
    }
    $found = tab_find_part($pdo, $songKey, $raw);
    if ($found === null) {
        fail(404, 'パートが見つかりません');
    }
    return $found['part'];
}

/** YouTube のリンク（link_id）があるか確かめる。無ければ 404 */
function require_youtube_link(PDO $pdo, int $linkId): void
{
    $st = $pdo->prepare('SELECT 1 FROM song_link WHERE link_id = ? AND site = \'youtube\'');
    $st->execute([$linkId]);
    if (!$st->fetchColumn()) {
        fail(404, 'リンクが見つかりません');
    }
}

/** 1枚のカード（曲 + パート）のリンクが上限に達していたら 400 */
function require_link_room(PDO $pdo, string $songKey, string $part): void
{
    $st = $pdo->prepare('SELECT COUNT(*) FROM song_link WHERE song_key = ? AND part = ?');
    $st->execute([$songKey, $part]);
    if ((int)$st->fetchColumn() >= TAB_SONG_LINK_MAX) {
        fail(400, 'リンクは1カードに' . TAB_SONG_LINK_MAX . '件までです');
    }
}

/** そのカードに登録済みの URL（array_flip 済み。isset($have[URL]) で調べる） */
function song_link_urls(PDO $pdo, string $songKey, string $part): array
{
    $st = $pdo->prepare('SELECT url FROM song_link WHERE song_key = ? AND part = ?');
    $st->execute([$songKey, $part]);
    return array_flip($st->fetchAll(PDO::FETCH_COLUMN));
}

if ($action === 'yt_free_search') {
    // DB に無い曲の動画検索（未ログイン用。曲に紐付けない = DB に何も書かない）。検索語は必須
    $q = is_string($body['q'] ?? null) ? trim($body['q']) : '';
    if ($q === '' || mb_strlen($q) > 100 || preg_match('/[\x00-\x1F\x7F]/u', $q)) {
        fail(400, '検索語は1〜100文字です');
    }
    $cacheKey = 'yt_free:' . $q; // yt_link_search と同じ理由で、同じ検索はセッションに覚える
    if (!isset($_SESSION['tab_search'][$cacheKey])) {
        try {
            $found = youtube_search($q, 10);
        } catch (RuntimeException $e) {
            fail(502, $e->getMessage());
        }
        if ($found) {
            $_SESSION['tab_search'][$cacheKey] = $found;
        }
    } else {
        $found = $_SESSION['tab_search'][$cacheKey];
    }
    $items = array_map(static fn($v) => ['video_id' => $v['video_id'], 'url' => youtube_watch_url($v['video_id']), 'title' => $v['title'],
        'channel' => $v['channel'], 'added' => false], $found);
    api_ok(['ok' => true, 'q' => $q, 'items' => $items]);
}

if ($action === 'delete') {
    // 誰でも削除できる。消す直前の状態を履歴に残すので、あとで「復元」で戻せる（同じトランザクションで行う）
    try {
        $pdo->beginTransaction();
        $st = $pdo->prepare('SELECT * FROM song_tab WHERE tab_id = ? FOR UPDATE');
        $st->execute([$tabId]);
        $row = $st->fetch();
        if (!$row) {
            $pdo->rollBack();
            fail(404, 'TAB が見つかりません');
        }
        tab_record_revision($pdo, $tabId, 'delete', $userId, $row);
        $pdo->prepare('DELETE FROM song_tab WHERE tab_id = ?')->execute([$tabId]);
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        fail(500, db_error($e, '削除できませんでした'));
    }
    flash('TAB を削除しました');
    api_ok(['ok' => true, 'redirect' => 'tab?key=' . rawurlencode($row['song_key'])]);
}

if ($action === 'history') {
    // 履歴の一覧（新しい順）。先頭 = 今の状態なので、画面側で先頭には「復元」を出さない
    $st = $pdo->prepare('SELECT r.rev_id, r.action, r.created_at, u.name
        FROM song_tab_revision r LEFT JOIN user_account u ON u.user_id = r.user_id
        WHERE r.tab_id = ? ORDER BY r.rev_id DESC LIMIT ' . TAB_REVISION_KEEP);
    $st->execute([$tabId]);
    $items = array_map(static fn($r) => [
        'rev_id' => (int)$r['rev_id'],
        'action' => $r['action'],
        'label'  => TAB_ACTION_LABELS[$r['action']] ?? $r['action'],
        'at'     => date('Y/n/j H:i', (int)strtotime($r['created_at'])),
        'user'   => $r['name'] ?? '（削除済み）',
    ], $st->fetchAll());
    api_ok(['ok' => true, 'items' => $items]);
}

if ($action === 'song_memo') {
    // 曲のメモ（曲全体、または part で指定したパートのカード。song_meta）。最初に保存したときに行を作る
    $key = $body['song_key'] ?? null;
    $memo = tab_sanitize_memo($body['memo'] ?? null);
    if (!is_string($key) || !tab_key_valid($key)) {
        fail(400, '曲の指定が正しくありません');
    }
    $part = resolve_part($pdo, $key, $body['part'] ?? '');
    if ($memo === false) {
        fail(400, 'メモは' . TAB_MEMO_MAX . '文字までです');
    }
    if ($memo === '') { // メモを消すときは、前の文を変更履歴に残す
        $st = $pdo->prepare("SELECT meta_id FROM song_meta WHERE song_key = ? AND part = ? AND memo IS NOT NULL AND memo <> ''");
        $st->execute([$key, $part]);
        if (($metaId = (int)$st->fetchColumn()) > 0) {
            change_master_begin($pdo, 'song_meta', 'TAB のメモを削除', [$metaId], false, true);
        }
    }
    try {
        $pdo->prepare('INSERT INTO song_meta (song_key, part, memo, updated_by) VALUES (?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE memo = VALUES(memo), updated_by = VALUES(updated_by)')
            ->execute([$key, $part, $memo === '' ? null : $memo, $userId]);
    } catch (PDOException $e) {
        fail(500, db_error($e, '保存できませんでした'));
    }
    api_ok(['ok' => true]);
}

if (in_array($action, ['link_search', 'link_add', 'yt_link_search', 'part_add', 'part_delete'], true)) {
    // 曲は song_key で指定。曲名・アーティストは DB から引く（AI の検索語・保存する曲をブラウザに決めさせない）
    $key = $body['song_key'] ?? null;
    if (!is_string($key) || !tab_key_valid($key)) {
        fail(400, '曲の指定が正しくありません');
    }
    //   song_id（セットリストの曲から開いたとき）があればそこから曲キーを計算し直して、送られた song_key と一致するか確かめる
    $songId = tab_int($body['song_id'] ?? null);
    $song = tab_resolve_song($pdo, $songId, $songId === null ? $key : null);
    if ($song === null || $song['key'] !== $key) {
        fail(404, '曲が見つかりません');
    }
    if ($action === 'part_add') {
        // 「楽器を追加」: 楽器を選ぶと、パート名（Gt1・Ba など）は空いている名前を自動で付ける（自作 TAB が無くてもカードを作れる）
        // 'live' = ライブ版のカード（楽器マスタには足さず、その他（etc）の楽器で「Live」というパート名にする）
        // 'lead' / 'backing' = リードギター・バッキングギター（楽器は Gt、パート名が Lead / Backing）
        $kind = $body['instrument_id'] ?? null;
        $isLive = $kind === 'live';
        $partBase = $kind === 'lead' ? 'Lead' : ($kind === 'backing' ? 'Backing' : null);
        $instId = ($isLive || $kind === 'etc') ? (int)(instrument_id_by_short('etc') ?? 0)
            : ($partBase !== null ? (int)(instrument_id_by_short('Gt') ?? 0) : (tab_int($kind) ?? 0));
        $st = $pdo->prepare('SELECT short_name FROM instrument WHERE instrument_id = ?');
        $st->execute([$instId]);
        $short = $st->fetchColumn();
        if ($short === false) {
            fail(400, '楽器の指定が正しくありません');
        }
        $parts = tab_song_parts($pdo, $key);
        if (count($parts) >= TAB_MAX_PARTS) {
            fail(400, 'パートは1曲' . TAB_MAX_PARTS . '個までです');
        }
        $existing = array_column($parts, 'part');
        $name = $isLive ? 'Live' : tab_suggest_part($partBase ?? (string)$short, false, $existing); // 番号なしから（2本目から 2 を付ける）
        try {
            $pdo->prepare('INSERT INTO song_part (song_key, part, instrument_id, created_by) VALUES (?, ?, ?, ?)')
                ->execute([$key, $name, $instId, $userId]);
        } catch (PDOException $e) {
            fail(($e->errorInfo[1] ?? 0) === 1062 ? 409 : 500, ($e->errorInfo[1] ?? 0) === 1062 ? '同じパート名がすでにあります' : db_error($e, '追加できませんでした'));
        }
        api_ok(['ok' => true, 'part' => $name]);
    }
    if ($action === 'part_delete') {
        // パートのカードを消す（リンク・メモ・画像ごと）。自作 TAB があるパートは消せない（TAB の削除は TAB の画面から）
        $part = resolve_part($pdo, $key, $body['part'] ?? '');
        $found = $part === '' ? null : tab_find_part($pdo, $key, $part);
        if ($found === null) {
            fail(400, 'パートの指定が正しくありません');
        }
        if ($found['has_tab']) {
            fail(400, 'TAB があるパートは削除できません');
        }
        $removeFiles = [];
        try {
            $pdo->beginTransaction();
            $st = $pdo->prepare('SELECT meta_id FROM song_meta WHERE song_key = ? AND part = ?');
            $st->execute([$key, $part]);
            $metaId = (int)$st->fetchColumn();
            // パート・メモ（画像ごと）・リンクをまとめて1操作として残す
            $op = change_master_begin($pdo, 'song_part', "TAB のパート「{$part}」を削除", []);
            foreach (['song_part' => 'part_id', 'song_link' => 'link_id'] as $table => $pk) {
                $q = $pdo->prepare("SELECT $pk FROM $table WHERE song_key = ? AND part = ?");
                $q->execute([$key, $part]);
                foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $id) {
                    change_master_add($pdo, $op, $table, (int)$id);
                }
            }
            if ($metaId > 0) {
                change_master_add($pdo, $op, 'song_meta', $metaId);
                $removeFiles = attach_files_of($pdo, 'song_meta', [$metaId]); // 画像の行は CASCADE で消える
                $pdo->prepare('DELETE FROM song_meta WHERE meta_id = ?')->execute([$metaId]);
            }
            $pdo->prepare('DELETE FROM song_link WHERE song_key = ? AND part = ?')->execute([$key, $part]); // 練習の設定（song_link_practice）は外部キーで一緒に消える
            $pdo->prepare('DELETE FROM song_part WHERE song_key = ? AND part = ?')->execute([$key, $part]);
            $pdo->commit();
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            fail(500, db_error($e, '削除できませんでした'));
        }
        array_map('live_image_trash', $removeFiles); // コミットのあとにファイルを trash へ
        api_ok(['ok' => true]);
    }
    $part = resolve_part($pdo, $key, $body['part'] ?? ''); // リンクの検索・登録: '' = 曲全体のカード、それ以外 = そのパートのカード
    if ($action === 'link_search') {
        if (!claude_enabled() && !tab_search_enabled()) {
            fail(503, '検索は設定されていません');
        }
        // U-FRET・楽器.me は Tavily、Songsterr は AI（Tavily が無ければ全部 AI）。lib/tabs.php の tab_link_find()
        $cacheKey = 'link_find:' . $key; // AI・Tavily は1回ごとにお金・無料枠を使うので、同じ曲の結果はセッションに覚えて使い回す（空の結果は覚えない）
        $usage = null; // 今回 AI を呼んだときの使用量と実費（覚えた結果を使い回したときは null = 0円）
        $searches = 0;   // 今回使った Tavily の検索回数
        if (!isset($_SESSION['tab_search'][$cacheKey])) {
            session_write_close(); // ウェブ検索で数十秒かかるので、その間セッションを手放す（BPM の AI 推定と同じ）
            try {
                $r = tab_link_find($song['title'], $song['artist']);
                [$items, $usage, $searches] = [$r['items'], $r['usage'], $r['searches']];
            } catch (RuntimeException $e) {
                fail(502, $e->getMessage());
            }
            session_start();
            if ($items) {
                $_SESSION['tab_search'][$cacheKey] = $items;
            }
        } else {
            $items = $_SESSION['tab_search'][$cacheKey];
        }
        // 登録済みのものには印を付ける（画面で「登録」ボタンを出さない）
        $have = song_link_urls($pdo, $key, $part);
        $items = array_map(static fn($it) => $it + ['added' => isset($have[$it['url']])], $items);
        api_ok(['ok' => true, 'items' => $items, 'usage' => $usage, 'searches' => $searches]);
    }
    if ($action === 'yt_link_search') {
        // YouTube 専用の検索（埋め込みできる動画だけ）。検索語は画面で直せる（ギター・ベースなどを足せるように）が、長さと文字は絞る。空なら曲名 + アーティスト
        if (!is_string($body['q'] ?? '')) {
            fail(400, '検索語が正しくありません');
        }
        $q = trim((string)($body['q'] ?? ''));
        if ($q === '') {
            $q = trim($song['title'] . ' ' . ($song['artist'] ?? '') . ($part !== '' ? ' ' . tab_find_part($pdo, $key, $part)['name'] : '')); // パートのカードは楽器名（ギターなど）も足す
        }
        if (mb_strlen($q) > 100 || preg_match('/[\x00-\x1F\x7F]/u', $q)) {
            fail(400, '検索語は100文字までです');
        }
        $cacheKey = 'yt_link:' . $key . '|' . $q; // search.list は1回 100 ユニット（1日 10,000 まで無料）。同じ検索はセッションに覚えて使い回す
        if (!isset($_SESSION['tab_search'][$cacheKey])) {
            try {
                $found = youtube_search($q, 10);
            } catch (RuntimeException $e) {
                fail(502, $e->getMessage());
            }
            if ($found) {
                $_SESSION['tab_search'][$cacheKey] = $found;
            }
        } else {
            $found = $_SESSION['tab_search'][$cacheKey];
        }
        $have = song_link_urls($pdo, $key, $part);
        $items = array_map(static fn($v) => ['video_id' => $v['video_id'], 'url' => youtube_watch_url($v['video_id']), 'title' => $v['title'],
            'channel' => $v['channel'], 'added' => isset($have[youtube_watch_url($v['video_id'])])], $found);
        api_ok(['ok' => true, 'q' => $q, 'items' => $items]);
    }
    // 登録
    $norm = tab_link_normalize($body['url'] ?? null);
    if ($norm === null) {
        fail(400, 'URL が正しくありません（https のみ。YouTube は動画の URL）');
    }
    if ($user === null && ($norm[0] !== 'youtube' || ($body['kind'] ?? '') === 'mv')) { // 未ログインが足せるのは YouTube の動画だけ（MV の置き換え・他サイトのリンクは不可）
        fail(400, 'YouTube の動画の URL を貼り付けてください');
    }
    if (($body['kind'] ?? '') === 'mv') { // ミュージックビデオとして登録（YouTube の動画だけ）
        if ($norm[0] !== 'youtube') {
            fail(400, 'MV は YouTube の動画の URL だけです');
        }
        $norm[0] = 'mv';
    }
    $label = $body['label'] ?? '';
    if (!is_string($label) || preg_match('/[\x00-\x1F\x7F]/u', $label)) {
        fail(400, '表示名が正しくありません');
    }
    $label = trim(mb_substr(trim($label), 0, 100));
    // "instrument":"Gt" など（練習プレイヤーの入口が動画タイトルから判別）: その楽器のパートのカードに入れる。カードが無ければ作る
    $newPart = null; // 作るパート [パート名, 楽器ID]
    $inst = $body['instrument'] ?? null;
    if ($part === '' && $norm[0] === 'youtube' && is_string($inst) && in_array($inst, ['Gt', 'Ba', 'Dr', 'Key', 'Vo', 'etc'], true)) {
        $instId = (int)(instrument_id_by_short($inst) ?? 0);
        $parts = tab_song_parts($pdo, $key);
        $same = array_values(array_filter($parts, static fn($p) => $p['instrument_id'] === $instId
            && !($inst === 'etc' && mb_strtolower($p['part']) === 'live'))); // etc の Live（ライブ版）のカードには入れない
        if ($same) {
            $part = $same[0]['part']; // 同じ楽器のパートが複数あれば最初のもの（Gt1 と Gt2 など）
        } elseif ($instId > 0 && count($parts) < TAB_MAX_PARTS) {
            $part = tab_suggest_part($inst, false, array_column($parts, 'part'));
            $newPart = [$part, $instId];
        }
    }
    require_link_room($pdo, $key, $part);
    try {
        $pdo->beginTransaction();
        if ($newPart !== null) {
            $pdo->prepare('INSERT INTO song_part (song_key, part, instrument_id, created_by) VALUES (?, ?, ?, ?)')
                ->execute([$key, $newPart[0], $newPart[1], $userId]);
        }
        $op = null;
        if ($norm[0] === 'mv') { // MV は1曲（カード）に1本: 設定し直すと前のものを置き換える
            $q = $pdo->prepare('SELECT link_id FROM song_link WHERE song_key = ? AND part = ? AND site = \'mv\'');
            $q->execute([$key, $part]);
            if ($old = $q->fetchAll(PDO::FETCH_COLUMN)) {
                $op = change_master_begin($pdo, 'song_link', '動画を差し替え', $old);
            }
            $pdo->prepare('DELETE FROM song_link WHERE song_key = ? AND part = ? AND site = \'mv\'')->execute([$key, $part]);
        }
        $pdo->prepare('INSERT INTO song_link (song_key, part, site, url, label, title, artist_name, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$key, $part, $norm[0], $norm[1], $label === '' ? null : $label, $song['title'], $song['artist'], $userId]);
        $linkId = (int)$pdo->lastInsertId(); // commit のあとだと 0 になるので、ここで取る
        change_master_created($pdo, $op, 'song_link', $linkId);
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        fail(($e->errorInfo[1] ?? 0) === 1062 ? 409 : 500, ($e->errorInfo[1] ?? 0) === 1062 ? '登録済みです' : db_error($e, '登録できませんでした'));
    }
    api_ok(['ok' => true, 'link' => ['id' => $linkId, 'site' => $norm[0], 'url' => $norm[1], 'label' => $label, 'part' => $part]]);
}

if ($action === 'link_delete') {
    // 誰でも削除できる（wiki 型）。管理者が変更履歴から戻せる
    $linkId = tab_int($body['link_id'] ?? null) ?? 0;
    if (!change_row_exists($pdo, 'song_link', 'link_id', $linkId)) {
        fail(404, 'リンクが見つかりません');
    }
    change_master_begin($pdo, 'song_link', 'リンクを削除', [$linkId]);
    $pdo->prepare('DELETE FROM song_link WHERE link_id = ?')->execute([$linkId]);
    api_ok(['ok' => true]);
}

if ($action === 'link_move') {
    // リンクを別のカード（楽器）へ移す。動画のタイトルからの楽器の判別が外れたときの直し用。誰でもできる（wiki 型）
    $st = $pdo->prepare('SELECT song_key, part, site FROM song_link WHERE link_id = ?');
    $st->execute([tab_int($body['link_id'] ?? null) ?? 0]);
    $link = $st->fetch();
    if (!$link || $link['site'] === 'mv') {
        fail(404, 'リンクが見つかりません');
    }
    $key = (string)$link['song_key'];
    $newPart = null; // 作るパート [パート名, 楽器ID]
    if (isset($body['part'])) {
        $part = $body['part'] === '' ? '' : resolve_part($pdo, $key, $body['part']);
    } else {
        $inst = $body['instrument'] ?? null;
        if (!is_string($inst) || !in_array($inst, ['Gt', 'Ba', 'Dr', 'Key', 'Vo', 'etc'], true)) {
            fail(400, '楽器の指定が正しくありません');
        }
        $instId = (int)(instrument_id_by_short($inst) ?? 0);
        $parts = tab_song_parts($pdo, $key);
        $same = array_values(array_filter($parts, static fn($p) => $p['instrument_id'] === $instId
            && !($inst === 'etc' && mb_strtolower($p['part']) === 'live')));
        if ($same) {
            $part = $same[0]['part'];
        } elseif ($instId > 0 && count($parts) < TAB_MAX_PARTS) {
            $part = tab_suggest_part($inst, false, array_column($parts, 'part'));
            $newPart = [$part, $instId];
        } else {
            fail(400, 'パートを追加できません');
        }
    }
    if (mb_strtolower($part) === mb_strtolower((string)$link['part'])) {
        api_ok(['ok' => true, 'part' => $link['part']]); // 同じカードへ: 何もしない
    }
    require_link_room($pdo, $key, $part);
    try {
        $pdo->beginTransaction();
        if ($newPart !== null) {
            $pdo->prepare('INSERT INTO song_part (song_key, part, instrument_id, created_by) VALUES (?, ?, ?, ?)')
                ->execute([$key, $newPart[0], $newPart[1], $userId]);
        }
        $pdo->prepare('UPDATE song_link SET part = ? WHERE link_id = ?')->execute([$part, (int)$body['link_id']]);
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        fail(500, db_error($e, '変更できませんでした'));
    }
    api_ok(['ok' => true, 'part' => $part]);
}

if ($action === 'link_practice') {
    // YouTube のプレイヤーの設定（自分だけ）。JS が止まってから約1秒で自動で送ってくる
    $linkId = tab_int($body['link_id'] ?? null) ?? 0;
    $clean = tab_sanitize_link_practice($body['data'] ?? null);
    if ($clean === null) {
        fail(400, 'データが正しくありません');
    }
    require_youtube_link($pdo, $linkId);
    try {
        $pdo->prepare('INSERT INTO song_link_practice (link_id, user_id, data) VALUES (?, ?, ?)
                ON DUPLICATE KEY UPDATE data = VALUES(data)')
            ->execute([$linkId, $userId, json_encode($clean, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
    } catch (PDOException $e) {
        fail(500, db_error($e, '保存できませんでした'));
    }
    api_ok(['ok' => true]);
}

if ($action === 'practice_prefs') {
    // 練習プレイヤーの人ごとの設定（全動画で共通）: 戻す・進める秒数 1〜60 とリピート前後幅 0〜10
    $back = tab_int($body['back'] ?? null);
    $pad = tab_int($body['pad'] ?? null);
    if ($back === null || $back < 1 || $back > 60 || $pad === null || $pad < 0 || $pad > 10) {
        fail(400, 'データが正しくありません');
    }
    try {
        $pdo->prepare('UPDATE user_account SET practice_back = ?, practice_pad = ? WHERE user_id = ?')->execute([$back, $pad, $userId]);
    } catch (PDOException $e) {
        fail(500, db_error($e, '保存できませんでした'));
    }
    api_ok(['ok' => true]);
}

if ($action === 'link_shared') {
    // 共通マーカー（曲構成のラベル付き。動画ごと・全員共通）。未ログインも保存できるので、ラベルは定型のものだけ・個数を絞る。全体を置き換える
    $linkId = tab_int($body['link_id'] ?? null) ?? 0;
    $clean = tab_sanitize_practice(['m' => $body['m'] ?? null]);
    if ($clean === null || count($clean['m']) > 50) {
        fail(400, 'データが正しくありません');
    }
    $m = [];
    foreach ($clean['m'] as $mk) {
        if (!in_array($mk['l'], TAB_SHARED_LABELS, true)) {
            fail(400, 'ラベルが正しくありません');
        }
        $m[] = ['t' => $mk['t'], 'l' => $mk['l']];
    }
    require_youtube_link($pdo, $linkId);
    try {
        $pdo->prepare('INSERT INTO song_link_shared_mark (link_id, data) VALUES (?, ?) ON DUPLICATE KEY UPDATE data = VALUES(data)')
            ->execute([$linkId, json_encode($m, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
    } catch (PDOException $e) {
        fail(500, db_error($e, error_detail('保存できませんでした', 'マイグレーション 080 が未実行です')));
    }
    api_ok(['ok' => true]);
}

if ($action === 'link_practicing') {
    // 練習中リスト（practice.php）に出す / 外す（自分だけ）。再生したら on、× で off。外しても練習の設定は残す
    $linkId = tab_int($body['link_id'] ?? null) ?? 0;
    require_youtube_link($pdo, $linkId);
    try {
        if (($body['on'] ?? false) === true) {
            $default = json_encode(tab_sanitize_link_practice(['m' => [], 'ab' => null]), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
            $pdo->prepare('INSERT INTO song_link_practice (link_id, user_id, data) VALUES (?, ?, ?)
                    ON DUPLICATE KEY UPDATE practicing = 1')
                ->execute([$linkId, $userId, $default]);
        } else {
            $pdo->prepare('UPDATE song_link_practice SET practicing = 0 WHERE link_id = ? AND user_id = ?')->execute([$linkId, $userId]);
        }
    } catch (PDOException $e) {
        fail(500, db_error($e, '保存できませんでした'));
    }
    api_ok(['ok' => true]);
}

if ($action === 'practice') {
    // 練習用マーカー（自分だけ）。TAB の編集履歴には入れない。JS が止まってから約1秒で自動で送ってくる
    $clean = tab_sanitize_practice($body['data'] ?? null);
    if ($clean === null) {
        fail(400, 'マーカーのデータが正しくありません');
    }
    $st = $pdo->prepare('SELECT 1 FROM song_tab WHERE tab_id = ?');
    $st->execute([$tabId]);
    if (!$st->fetchColumn()) {
        fail(404, 'TAB が見つかりません');
    }
    try {
        // 主キー (tab_id, user_id): 人ごとに1行。自分の行だけを入れ替える
        $pdo->prepare('INSERT INTO song_tab_practice (tab_id, user_id, data) VALUES (?, ?, ?)
                ON DUPLICATE KEY UPDATE data = VALUES(data)')
            ->execute([$tabId, $userId, json_encode($clean, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
    } catch (PDOException $e) {
        fail(500, db_error($e, '保存できませんでした'));
    }
    api_ok(['ok' => true]);
}

if (in_array($action, ['yt_search', 'bpm_ai'], true)) {
    // 音源の動画・BPM の候補を探す。検索語は DB の曲名・アーティスト名から作る（ブラウザから好きな語で API を叩かせない）
    //   YouTube の検索は1回 100 ユニット（無料枠 1日 10,000）、AI は1回数円かかるので、同じ TAB の結果はセッションに覚えて使い回す
    $st = $pdo->prepare('SELECT title, artist_name FROM song_tab WHERE tab_id = ?');
    $st->execute([$tabId]);
    $song = $st->fetch();
    if (!$song) {
        fail(404, 'TAB が見つかりません');
    }
    // 'bpm_ai' の「見つかりませんでした」が古い版（ウェブ検索なし）のまま覚えられていたので、キーを変えて捨てる。以後は空の結果を覚えない（下）
    $cacheKey = ($action === 'bpm_ai' ? 'bpm_ai2' : $action) . ':' . $tabId;
    if (!isset($_SESSION['tab_search'][$cacheKey])) {
        // AI の推定は十数秒かかる（ウェブ検索）。そのあいだセッションを掴んだままだと、同じ人の他のリクエスト（練習マーカーの自動保存など）が待たされるので、先に手放す
        session_write_close();
        try {
            $items = match ($action) {
                'yt_search' => youtube_search(trim($song['title'] . ' ' . ($song['artist_name'] ?? ''))),
                default     => tab_bpm_ai($song['title'], $song['artist_name']),
            };
        } catch (RuntimeException $e) {
            fail(502, $e->getMessage());
        }
        session_start(); // 結果を覚えるために開き直す（$_SESSION は読み直される）
        if ($items) { // 空（見つからなかった）は覚えない: 覚えると、あとで設定や検索が良くなっても、ずっと「見つかりません」になる
            $_SESSION['tab_search'][$cacheKey] = $items;
        }
    } else {
        $items = $_SESSION['tab_search'][$cacheKey];
    }
    api_ok(['ok' => true, 'items' => $items]);
}

if ($action === 'restore') {
    // 履歴の1行の時点に戻す。保存されていた JSON をそのまま信用せず、保存と同じ検査を通し直す
    $revId = tab_int($body['rev_id'] ?? null) ?? 0;
    $st = $pdo->prepare('SELECT tab_id, song_key, snapshot FROM song_tab_revision WHERE rev_id = ?');
    $st->execute([$revId]);
    $rev = $st->fetch();
    if (!$rev) {
        fail(404, '履歴が見つかりません');
    }
    $c = tab_snapshot_clean($rev['snapshot']);
    if ($c === null) {
        fail(400, 'この履歴は復元できません');
    }
    $tabId = (int)$rev['tab_id'];
    try {
        $pdo->beginTransaction();
        $st = $pdo->prepare('SELECT tab_id, song_key FROM song_tab WHERE tab_id = ? FOR UPDATE');
        $st->execute([$tabId]);
        $cur = $st->fetch();
        // 同じ曲・同じパート名の別の TAB が今ある（削除したあとに作り直された）なら、重複になるので断る
        $st = $pdo->prepare('SELECT 1 FROM song_tab WHERE song_key = ? AND part = ? AND tab_id <> ?');
        $st->execute([$rev['song_key'], $c['part'], $tabId]);
        if ($st->fetchColumn()) {
            $pdo->rollBack();
            fail(409, '同じパート名の TAB がすでにあります。名前を変えるか、先に削除してください');
        }
        $json = json_encode($c['data'], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        $linksJson = json_encode($c['links'], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        if ($cur) {
            // tab_id が別の曲に使い回されていたら上書きしない
            if ($cur['song_key'] !== $rev['song_key']) {
                $pdo->rollBack();
                fail(409, '復元できません（別の TAB に置き換わっています）');
            }
            // updated_at = NOW(3) で必ず更新日時を進める（開きっぱなしの人の保存が 409 になり、復元を上書きしない）
            $pdo->prepare('UPDATE song_tab SET part = ?, instrument_id = ?, tuning = ?, bpm = ?, beats_per_bar = ?, steps_per_beat = ?,
                    offset_ms = ?, first_bar = ?, is_partial = ?, capo = ?, youtube_id = ?, links = ?, memo = ?, data = ?, updated_by = ?, updated_at = NOW(3) WHERE tab_id = ?')
                ->execute([$c['part'], $c['instrument_id'], $c['tuning'], $c['bpm'], $c['beats_per_bar'], $c['steps_per_beat'],
                    $c['offset_ms'], $c['first_bar'], $c['is_partial'], $c['capo'], $c['youtube_id'], $linksJson, $c['memo'], $json, $userId, $tabId]);
        } else {
            // 削除されていた: 同じ tab_id で入れ直す。曲（track）やアカウントがもう無ければ NULL にする（外部キーを通すため）
            $source = $c['track_source'];
            $trackId = $c['track_id'];
            if ($source !== null) {
                $st = $pdo->prepare('SELECT 1 FROM track WHERE source = ? AND track_id = ?');
                $st->execute([$source, $trackId]);
                if (!$st->fetchColumn()) {
                    $source = $trackId = null;
                }
            }
            $createdBy = null;
            if ($c['created_by'] !== null) {
                $st = $pdo->prepare('SELECT 1 FROM user_account WHERE user_id = ?');
                $st->execute([$c['created_by']]);
                $createdBy = $st->fetchColumn() ? $c['created_by'] : null;
            }
            $pdo->prepare('INSERT INTO song_tab (tab_id, song_key, track_source, track_id, title, artist_name, part, instrument_id, tuning,
                    bpm, beats_per_bar, steps_per_beat, offset_ms, first_bar, is_partial, kind, capo, youtube_id, links, memo, data, created_by, updated_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
                ->execute([$tabId, $rev['song_key'], $source, $trackId, $c['title'], $c['artist_name'], $c['part'], $c['instrument_id'],
                    $c['tuning'], $c['bpm'], $c['beats_per_bar'], $c['steps_per_beat'], $c['offset_ms'], $c['first_bar'], $c['is_partial'], $c['kind'], $c['capo'], $c['youtube_id'], $linksJson, $c['memo'], $json,
                    $createdBy, $userId]);
        }
        tab_record_revision($pdo, $tabId, 'restore', $userId);
        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        fail(500, db_error($e, '復元できませんでした'));
    }
    flash('TAB を復元しました');
    api_ok(['ok' => true, 'redirect' => 'tab?id=' . $tabId]);
}

if ($action !== 'save') {
    fail(400, '操作の指定が正しくありません');
}

// ---- 保存: 届いた値を1つずつ検証する（ブラウザから来た値は信用しない）----
$sentUpdatedAt = $body['updated_at'] ?? null;
if (!is_string($sentUpdatedAt) || $sentUpdatedAt === '') {
    fail(400, '更新日時がありません');
}

$part = $body['part'] ?? null;
if (!is_string($part) || preg_match('/[\x00-\x1F\x7F]/u', $part)) {
    fail(400, 'パート名が正しくありません');
}
$part = trim($part);
if ($part === '' || mb_strlen($part) > 20) {
    fail(400, 'パート名は1〜20文字で入力してください');
}

$bpm = $body['bpm'] ?? null;
if ((!is_int($bpm) && !is_float($bpm)) || !is_finite((float)$bpm) || $bpm < 20 || $bpm > 400) {
    fail(400, 'BPM は20〜400で入力してください');
}
$bpm = round((float)$bpm, 2); // DECIMAL(5,2)

$beats = tab_int($body['beats_per_bar'] ?? null);
if ($beats === null || $beats < 1 || $beats > 16) {
    fail(400, '拍子は1〜16拍で入力してください');
}
$steps = tab_int($body['steps_per_beat'] ?? null);
if ($steps === null || !in_array($steps, TAB_STEPS, true)) {
    fail(400, '分割が正しくありません');
}
$capo = tab_int($body['capo'] ?? 0);
if ($capo === null || $capo < 0 || $capo > TAB_MAX_CAPO) {
    fail(400, 'カポは0〜12で入力してください');
}
$memo = tab_sanitize_memo($body['memo'] ?? null);
if ($memo === false) {
    fail(400, 'メモは' . TAB_MEMO_MAX . '文字までです');
}
$memo = $memo === '' ? null : $memo;
$links = tab_sanitize_links($body['links'] ?? []);
if ($links === null) {
    fail(400, 'リンクが正しくありません（https の URL を最大' . TAB_MAX_LINKS . '個）');
}
$linksJson = json_encode($links, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
$offset = tab_int($body['offset_ms'] ?? null);
if ($offset === null || $offset < 0 || $offset > TAB_MAX_MS) {
    fail(400, '開始位置が正しくありません');
}

// YouTube: 空なら NULL。それ以外は URL から動画 ID だけ取り出して保存する（URL の変なものは保存しない）
$youtubeUrl = $body['youtube_url'] ?? '';
if (!is_string($youtubeUrl)) {
    fail(400, 'YouTube の URL が正しくありません');
}
$youtubeUrl = trim($youtubeUrl);
$youtubeId = null;
if ($youtubeUrl !== '') {
    $youtubeId = youtube_video_id($youtubeUrl);
    if ($youtubeId === null) {
        fail(400, 'YouTube の動画の URL ではありません');
    }
}

// 種類（string / drum）は作ったあとに変えられない。チューニング・音符の検査の前に調べる
$st = $pdo->prepare('SELECT kind FROM song_tab WHERE tab_id = ?');
$st->execute([$tabId]);
$kind = $st->fetchColumn();
if ($kind === false) {
    fail(404, 'TAB が見つかりません');
}
$firstBar = tab_int($body['first_bar'] ?? 1);
if ($firstBar === null || $firstBar < 1 || $firstBar > 999) {
    fail(400, '開始小節は1〜999で入力してください');
}
$isPartial = !empty($body['is_partial']) ? 1 : 0;

$tuning = $body['tuning'] ?? null;
if (!is_string($tuning)) {
    fail(400, 'チューニングが正しくありません');
}
$tuning = trim(preg_replace('/ +/', ' ', $tuning) ?? '');
if (!tab_tuning_valid_for($kind, $tuning)) {
    fail(400, 'チューニングが正しくありません');
}

try {
    // 行をロックして読み、更新日時を比べてから書く（比べてから書くまでの間に別の人が書き込めないように）
    $pdo->beginTransaction();
    $st = $pdo->prepare('SELECT tuning, updated_at, song_key, part FROM song_tab WHERE tab_id = ? FOR UPDATE');
    $st->execute([$tabId]);
    $row = $st->fetch();
    if (!$row) {
        $pdo->rollBack();
        fail(404, 'TAB が見つかりません');
    }
    // 弦の数は作ったあとに変えられない（音符の「何弦か」が意味を失うため）
    $strings = tab_string_count($row['tuning']);
    if (tab_string_count($tuning) !== $strings) {
        $pdo->rollBack();
        fail(400, '弦の数は変更できません');
    }
    // 音符の検証。step は「1小節のマス数」の範囲内、string は弦の数の範囲内
    $data = tab_sanitize_data($body['data'] ?? null, $strings, $beats * $steps, $kind);
    if ($data === null) {
        $pdo->rollBack();
        fail(400, '譜面のデータが正しくありません');
    }
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);

    if ($row['updated_at'] !== $sentUpdatedAt) {
        $pdo->rollBack();
        fail(409, '他の人が更新しました。再読み込みしてください');
    }
    $pdo->prepare('UPDATE song_tab SET part = ?, tuning = ?, bpm = ?, beats_per_bar = ?, steps_per_beat = ?,
            offset_ms = ?, first_bar = ?, is_partial = ?, capo = ?, youtube_id = ?, links = ?, memo = ?, data = ?, updated_by = ?
        WHERE tab_id = ?')
        ->execute([$part, $tuning, $bpm, $beats, $steps, $offset, $firstBar, $isPartial, $capo, $youtubeId, $linksJson, $memo, $json, $userId, $tabId]);
    tab_rename_part($pdo, $row['song_key'], $row['part'], $part); // パート名を変えたら、カード・リンク・メモも同じ名前にそろえる
    tab_record_revision($pdo, $tabId, 'save', $userId); // 変更と同じトランザクションで履歴を残す
    // 何も変わっていないと updated_at は動かない。いずれにせよ DB の今の値を返す
    $st = $pdo->prepare('SELECT updated_at FROM song_tab WHERE tab_id = ?');
    $st->execute([$tabId]);
    $updatedAt = (string)$st->fetchColumn();
    $pdo->commit();
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    // 1062 = UNIQUE 違反（同じ曲に同じパート名がもうある）
    if (($e->errorInfo[1] ?? 0) === 1062) {
        fail(409, '同じパート名がすでにあります');
    }
    fail(500, db_error($e, '保存できませんでした'));
}

api_ok(['ok' => true, 'updated_at' => $updatedAt]);
