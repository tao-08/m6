<?php
/**
 * =====================================================================
 *  api_quiz_host.php — 写真当てクイズの、出題者の API（JSON を返す）
 * =====================================================================
 *  ログインした部員。自分の作ったクイズだけ（管理者はすべて）。
 *    {"action":"state","quiz"} → 班の状況・打っている途中の回答
 *    {"action":"start","quiz","photo","mode":"normal"|"buzz"} / "stop" / "lobby" / "end"
 *    {"action":"reveal","quiz","what":"answers"|"correct","on","team"}（回答は team の班だけ。0 なら全班）
 *    写真の追加だけは multipart（action=upload, quiz, photo, answer）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/quiz.php';

header('Content-Type: application/json; charset=utf-8');

$userId = (int)api_user()['user_id'];
session_write_close(); // 1秒ごとに呼ばれるので、ほかの画面を待たせない

$isUpload = isset($_POST['action']);
$body = $isUpload ? $_POST : api_body();
if (!is_array($body)) {
    fail(400, '送信内容が正しくありません');
}
$action = $body['action'] ?? null;
$pdo = db();
$quizId = (int)($body['quiz'] ?? 0);
$quiz = quiz_owned($pdo, $quizId, $userId);
if (!$quiz) {
    fail(404, 'クイズが見つかりません');
}

if ($action === 'upload') {
    if (count(quiz_photos($pdo, $quizId)) >= QUIZ_PHOTOS_PER_QUIZ) {
        fail(400, '写真は' . QUIZ_PHOTOS_PER_QUIZ . '枚までです');
    }
    $file = $_FILES['photo'] ?? null;
    if (!is_array($file) || !is_int($file['error'])) {
        fail(400, '写真を選んでください');
    }
    try {
        $name = quiz_photo_store($file);
    } catch (RuntimeException $e) {
        fail(400, $e->getMessage());
    }
    $pdo->prepare('INSERT INTO quiz_photo (quiz_id, file_name, answer) VALUES (?, ?, ?)')
        ->execute([$quizId, $name, quiz_text($body['answer'] ?? '')]);
    $pdo->prepare('UPDATE quiz_team SET ready = 0 WHERE quiz_id = ?')->execute([$quizId]); // 写真が増えたら、準備しなおし
    api_ok(['ok' => true]);
}

$now = quiz_now();
if ($action === 'start') {
    $photoId = (int)($body['photo'] ?? 0);
    if (!in_array($photoId, array_map('intval', array_column(quiz_photos($pdo, $quizId), 'photo_id')), true)) {
        fail(400, '写真を選んでください');
    }
    $start = $now + QUIZ_LEAD_MS;
    $pdo->prepare('DELETE FROM quiz_answer WHERE quiz_id = ? AND photo_id = ?')->execute([$quizId, $photoId]);
    $pdo->prepare('UPDATE quiz SET phase = \'question\', photo_id = ?, start_ms = ?, end_ms = ?, show_answers = 0, show_correct = 0, played_at = NOW(), mode = ?
        WHERE quiz_id = ?')->execute([$photoId, $start, $start + (int)$quiz['time_limit'] * 1000,
            ($body['mode'] ?? '') === 'buzz' ? 'buzz' : 'normal', $quizId]);
    $pdo->prepare('UPDATE quiz_photo SET played = 1 WHERE photo_id = ?')->execute([$photoId]);
} elseif ($action === 'stop') {
    // 写真が出る前に止めたら、出題をなかったことにする
    if ($quiz['phase'] === 'question' && $now < (int)$quiz['start_ms']) {
        $pdo->prepare('UPDATE quiz SET phase = \'lobby\' WHERE quiz_id = ?')->execute([$quizId]);
        $pdo->prepare('UPDATE quiz_photo SET played = 0 WHERE photo_id = ?')->execute([(int)$quiz['photo_id']]);
    } else {
        $pdo->prepare('UPDATE quiz SET end_ms = LEAST(end_ms, ?) WHERE quiz_id = ?')->execute([$now, $quizId]);
    }
} elseif ($action === 'lobby' || $action === 'end') {
    $pdo->prepare('UPDATE quiz SET phase = ? WHERE quiz_id = ?')->execute([$action, $quizId]);
} elseif ($action === 'reveal') {
    if (!quiz_closed($quiz, $now)) {
        fail(409, '締め切ってから発表してください');
    }
    $on = !empty($body['on']);
    if (($body['what'] ?? '') === 'correct') {
        $pdo->prepare('UPDATE quiz SET show_correct = ? WHERE quiz_id = ?')->execute([$on ? 1 : 0, $quizId]);
    } else {
        $team = (int)($body['team'] ?? 0);
        $bits = $team >= 1 && $team <= QUIZ_TEAMS_MAX ? 1 << ($team - 1) : (1 << QUIZ_TEAMS_MAX) - 1;
        $pdo->prepare('UPDATE quiz SET show_answers = ' . ($on ? 'show_answers | ?' : 'show_answers & ~?') . ' WHERE quiz_id = ?')
            ->execute([$bits, $quizId]);
    }
} elseif ($action !== 'state') {
    fail(400, '送信内容が正しくありません');
}

$quiz = quiz_find($pdo, $quizId);
$photos = quiz_photos($pdo, $quizId);
$byTeam = $quiz['photo_id'] ? quiz_answers($pdo, $quizId, (int)$quiz['photo_id']) : [];
$now = quiz_now();
$teams = quiz_teams($pdo, $quizId);
$answers = [];
foreach ($teams as $t) {
    $answers[$t['no']] = quiz_team_answer($byTeam[$t['no']] ?? [], $quiz['mode'], $now);
}
$ranks = $quiz['mode'] === 'buzz' ? quiz_ranks($answers) : [];
api_ok([
    'now' => $now,
    'phase' => $quiz['phase'],
    'mode' => $quiz['mode'],
    'photo' => (int)$quiz['photo_id'],
    'start' => (int)$quiz['start_ms'],
    'end' => (int)$quiz['end_ms'],
    'showCorrect' => (bool)$quiz['show_correct'],
    'photos' => array_map(static fn($p) => ['id' => (int)$p['photo_id'], 'url' => quiz_photo_url($p['file_name']), 'answer' => $p['answer'], 'played' => (bool)$p['played']], $photos),
    'teams' => array_map(static function (array $t) use ($answers, $ranks, $quiz): array {
        $a = $answers[$t['no']];
        return $t + ['text' => $a['text'], 'others' => $a['others'], 'typing' => $a['typing'],
            'rank' => $ranks[$t['no']] ?? null, 'ms' => $a['at'] === null ? null : $a['at'] - (int)$quiz['start_ms'],
            'shown' => (bool)((int)$quiz['show_answers'] & (1 << ($t['no'] - 1)))];
    }, $teams),
]);
