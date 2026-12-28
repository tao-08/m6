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
 *    {"action":"answer","token","photo","text"}          打っている途中の内容
 *    {"action":"submit","token","photo","text","n","at"} 早押しの送信（n = この端末の何回目か、at = 押した時刻）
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

if ($action === 'answer' || $action === 'submit') {
    $photoId = $int('photo');
    if (!quiz_answer_open($quiz, $photoId, $now)) {
        fail(409, '締め切りました');
    }
    $text = quiz_text($body['text'] ?? null);
    $n = 0;
    $at = $now;
    if ($action === 'submit') {
        $n = $int('n');
        if ($quiz['mode'] !== 'buzz' || $text === '' || $n < 1 || $n > QUIZ_SUBMITS_MAX) {
            fail(400, '送信できません');
        }
        $at = quiz_pressed_at($int('at'), (int)$quiz['start_ms'], (int)$quiz['end_ms'], $now);
    }
    // 打っている途中（n = 0）は上書き。送信（n >= 1）は、返事が届かず送り直されても1回だけ残す
    $pdo->prepare('INSERT INTO quiz_answer (quiz_id, photo_id, team_no, token_hash, n, body, at_ms) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE body = IF(n = 0, VALUES(body), body), at_ms = IF(n = 0, VALUES(at_ms), at_ms)')
        ->execute([$quizId, $photoId, $team, $me, $n, $text, $at]);
    api_ok(['ok' => true]);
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
    $byTeam = quiz_answers($pdo, $quizId, $photoId);
    $answers = [];
    foreach ($res['teams'] as $t) {
        $answers[$t['no']] = quiz_team_answer($byTeam[$t['no']] ?? [], $quiz['mode'], $now);
    }
    $start = (int)$quiz['start_ms'];
    $mine = array_values(array_filter($byTeam[$team] ?? [], static fn($r) => $r['token_hash'] === $me));
    $q = [
        'photo' => $photoId,
        'mode' => $quiz['mode'],
        'start' => $start,
        'end' => (int)$quiz['end_ms'],
        'draft' => (string)(array_column($mine, 'body', 'n')[0] ?? ''),
        'sent' => count(array_filter($mine, static fn($r) => (int)$r['n'] > 0)),
        'text' => $answers[$team]['text'],
        'others' => $answers[$team]['others'],
    ];
    // 正解とほかの班の回答は、出題者が発表するまで送らない
    $ranks = $quiz['mode'] === 'buzz' ? quiz_ranks($answers) : [];
    $q['answers'] = [];
    foreach ($answers as $no2 => $ans) {
        if ((int)$quiz['show_answers'] & (1 << ($no2 - 1))) {
            $q['answers'][] = ['team' => $no2, 'text' => $ans['text'], 'others' => $ans['others'],
                'rank' => $ranks[$no2] ?? null, 'ms' => $ans['at'] === null ? null : $ans['at'] - $start];
        }
    }
    if ($quiz['show_correct']) {
        $q['correct'] = $photos[$no]['answer'];
    }
    $res['q'] = $q;
}
api_ok($res);
