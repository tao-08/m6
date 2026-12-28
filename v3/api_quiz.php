<?php
/**
 * =====================================================================
 *  api_quiz.php — 写真当てクイズの、回答する端末の API（JSON を返す）
 * =====================================================================
 *  ログインしない。端末は join で受け取った合言葉（token）を本文に入れて送る。
 *  Cookie を使わない（APP_NO_SESSION）ので、よそのサイトから勝手に送らせる攻撃（CSRF）は成り立たない:
 *  合言葉は端末の localStorage にだけあり、ブラウザが自動で付けることはない。
 *    {"action":"lookup","code"}            → {title, teams}
 *    {"action":"join","code","team"}       → {token}
 *    {"action":"state","token","loaded"}   → 画面に出すものすべて
 *    {"action":"team","token","team"} / {"action":"ready","token","ready"}
 *    {"action":"answer","token","photo","text"} → {accepted, text}
 * =====================================================================
 */
declare(strict_types=1);
const APP_NO_SESSION = true;
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/quiz.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

if (!is_post()) {
    fail(405, 'POST only');
}
$body = api_body();
if (!is_array($body)) {
    fail(400, '送信内容が正しくありません');
}
$action = $body['action'] ?? null;
$int = static fn(string $key) => is_int($body[$key] ?? null) ? $body[$key] : 0;
$pdo = db();

if ($action === 'lookup' || $action === 'join') {
    // 参加コードの総当たりを止める。失敗だけを数える（同じ Wi-Fi から30台が入っても止まらない）
    if (too_many_failures('#quiz', 100)) {
        fail(429, 'しばらくたってから試してください');
    }
    $code = is_string($body['code'] ?? null) ? $body['code'] : '';
    $st = $pdo->prepare('SELECT quiz_id, title FROM quiz WHERE code = ?');
    $st->execute([$code]);
    $quiz = $st->fetch();
    if (!$quiz) {
        record_failure('#quiz');
        fail(404, 'コードが違います');
    }
    $quizId = (int)$quiz['quiz_id'];
    if ($action === 'lookup') {
        api_ok(['title' => $quiz['title'], 'teams' => array_column(quiz_teams($pdo, $quizId), 'no')]);
    }
    $count = $pdo->prepare('SELECT COUNT(*) FROM quiz_player WHERE quiz_id = ?');
    $count->execute([$quizId]);
    if ((int)$count->fetchColumn() >= QUIZ_PLAYERS_MAX) {
        fail(409, '参加できる台数を超えています');
    }
    $token = bin2hex(random_bytes(16));
    try {
        $pdo->prepare('INSERT INTO quiz_player (quiz_id, token_hash, team_no, last_seen) VALUES (?, ?, ?, NOW())')
            ->execute([$quizId, hash('sha256', $token), $int('team')]);
    } catch (PDOException $e) {
        if ($e->getCode() !== '23000') {
            throw $e;
        }
        fail(400, '班を選んでください');
    }
    api_ok(['token' => $token]);
}

$me = hash('sha256', is_string($body['token'] ?? null) ? $body['token'] : '');
$st = $pdo->prepare('SELECT q.*, p.team_no, p.loaded FROM quiz_player p JOIN quiz q ON q.quiz_id = p.quiz_id WHERE p.token_hash = ?');
$st->execute([$me]);
$quiz = $st->fetch();
if (!$quiz) {
    fail(401, 'もう一度参加してください');
}
$quizId = (int)$quiz['quiz_id'];
$team = (int)$quiz['team_no'];
$now = quiz_now();

if ($action === 'team') {
    $has = $pdo->prepare('SELECT 1 FROM quiz_team WHERE quiz_id = ? AND team_no = ?');
    $has->execute([$quizId, $int('team')]);
    if (!$has->fetchColumn()) {
        fail(400, '班を選んでください');
    }
    $pdo->prepare('UPDATE quiz_player SET team_no = ? WHERE quiz_id = ? AND token_hash = ?')->execute([$int('team'), $quizId, $me]);
    api_ok(['ok' => true]);
}

if ($action === 'ready') {
    $pdo->prepare('UPDATE quiz_team SET ready = ? WHERE quiz_id = ? AND team_no = ?')
        ->execute([empty($body['ready']) ? 0 : 1, $quizId, $team]);
    api_ok(['ok' => true]);
}

if ($action === 'answer') {
    $photoId = $int('photo');
    if (!quiz_answer_open($quiz, $photoId, $now)) {
        fail(409, '締め切りました');
    }
    $text = quiz_text($body['text'] ?? null);
    $pdo->beginTransaction();
    // 行が無いうちの同時の送信も順番にするため、班の行に鍵をかける
    $pdo->prepare('SELECT 1 FROM quiz_team WHERE quiz_id = ? AND team_no = ? FOR UPDATE')->execute([$quizId, $team]);
    $row = quiz_answers($pdo, $quizId, $photoId)[$team] ?? null;
    $accepted = !quiz_locked($row, $me, $now);
    if ($accepted) {
        $pdo->prepare('INSERT INTO quiz_answer (quiz_id, photo_id, team_no, body, editor, edited_ms) VALUES (?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE body = VALUES(body), editor = VALUES(editor), edited_ms = VALUES(edited_ms)')
            ->execute([$quizId, $photoId, $team, $text, $me, $now]);
    }
    $pdo->commit();
    api_ok(['accepted' => $accepted, 'text' => $accepted ? $text : (string)$row['body']]);
}

if ($action !== 'state') {
    fail(400, '送信内容が正しくありません');
}

$photos = quiz_photos($pdo, $quizId);
$loaded = max(0, min(count($photos), $int('loaded')));
// 毎秒書き込まないように、変わったときと5秒ごとだけ
$pdo->prepare('UPDATE quiz_player SET loaded = ?, last_seen = NOW()
    WHERE quiz_id = ? AND token_hash = ? AND (loaded <> ? OR last_seen < NOW() - INTERVAL 5 SECOND)')
    ->execute([$loaded, $quizId, $me, $loaded]);

$res = [
    'now' => quiz_now(),
    'title' => $quiz['title'],
    'phase' => $quiz['phase'],
    'team' => $team,
    'teams' => quiz_teams($pdo, $quizId),
    'photos' => array_map(static fn($p) => ['id' => (int)$p['photo_id'], 'url' => quiz_photo_url($p['file_name'])], $photos),
    'q' => null,
];

$photoId = (int)$quiz['photo_id'];
if ($quiz['phase'] === 'question' && ($no = array_search($photoId, array_column($res['photos'], 'id'), true)) !== false) {
    $answers = quiz_answers($pdo, $quizId, $photoId);
    $mine = $answers[$team] ?? null;
    $q = [
        'photo' => $photoId,
        'no' => $no + 1,
        'start' => (int)$quiz['start_ms'],
        'end' => (int)$quiz['end_ms'],
        'text' => (string)($mine['body'] ?? ''),
        'mine' => $mine !== null && $mine['editor'] === $me,
        'locked' => quiz_locked($mine, $me, $now),
    ];
    // 正解とほかの班の回答は、出題者が発表するまで送らない
    if ($quiz['show_answers']) {
        $q['answers'] = array_map(static fn($t) => ['team' => $t['no'], 'text' => (string)($answers[$t['no']]['body'] ?? '')], $res['teams']);
    }
    if ($quiz['show_correct']) {
        $q['correct'] = $photos[$no]['answer'];
    }
    $res['q'] = $q;
}
api_ok($res);
