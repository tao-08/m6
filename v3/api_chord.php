<?php
/**
 * =====================================================================
 *  api_chord.php — コード鍵盤（chord.php）の「音当て」の出題・採点の API（JSON を返す）
 * =====================================================================
 *  ラウンドの状態は $_SESSION['chord'] に持つ。点数はサーバーが「reveal した時刻から回答が届くまで」で決める。
 *  shortcut: 音の高さはブラウザに渡るので通信を見れば答えがわかる、問題になったらサーバーで音声を作る
 *
 *  リクエスト（POST, JSON。CSRF は X-CSRF-Token ヘッダー）: {"action": "...", ...}
 *    start  {}                  → {round, total}
 *    reveal {round, q}          → {kind: 'note'|'chord', notes: [MIDI…], choices: [4つ]}
 *    answer {round, q, choice}  → {correct, right, points, score, label, finished}（choice は 0〜3 か null = 時間切れ）
 *        最後の問は finished = true で、best / month_best / ranking / mine / month_ranking / month_mine / last_month_top も返す
 *        直前の問と同じ answer をもう一度送ると、同じ結果を返す（返事を受け取れなかったときの再送）
 *  エラー: {"error": "..."}（400 / 401 / 405 / 500）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/intro.php'; // intro_points
require_once __DIR__ . '/lib/chord.php';
require_once __DIR__ . '/lib/solo_game.php';
require_once __DIR__ . '/lib/casino.php';

header('Content-Type: application/json; charset=utf-8');

$user = api_user(); // 未ログイン・POST 以外・CSRF 不一致はここで JSON のエラーを返して終わる
$userId = (int)$user['user_id'];

$body = api_body();
if (!is_array($body)) {
    fail(400, '送信内容が正しくありません');
}
$action = $body['action'] ?? null;

if ($action === 'start') {
    $round = bin2hex(random_bytes(16));
    $_SESSION['chord'] = ['id' => $round, 'q' => chord_make_questions(), 'current' => 0, 'score' => 0, 'revealed_at' => null, 'last' => null];
    api_ok(['round' => $round, 'total' => CHORD_QUESTIONS]);
}
if ($action !== 'reveal' && $action !== 'answer') {
    fail(400, '送信内容が正しくありません');
}

$r = $_SESSION['chord'] ?? null;
$id = $body['round'] ?? null;
$i = $body['q'] ?? null;
if (!is_array($r) || !is_string($id) || !hash_equals($r['id'], $id) || !is_int($i)) {
    fail(400, '最初からやり直してください');
}
$q = $r['q'][$r['current']] ?? null; // 最後の問まで答えたら current は問題数になり、null

if ($action === 'reveal') {
    if ($i !== $r['current'] || $q === null) {
        fail(400, '最初からやり直してください');
    }
    $r['revealed_at'] ??= microtime(true); // 2 回目以降は記録し直さない
    $_SESSION['chord'] = $r;
    api_ok(['kind' => $q['kind'], 'notes' => $q['notes'], 'choices' => $q['choices']]);
}

$choice = $body['choice'] ?? null;
if ($choice !== null && (!is_int($choice) || $choice < 0 || $choice > 3)) {
    fail(400, '送信内容が正しくありません');
}

try {
    if (($r['last']['q'] ?? null) === $i) { // 再送。点数も記録も足さない
        $out = $r['last']['out'];
        api_ok($out['finished'] ? $out + solo_rankings(db(), 'chord', $userId) : $out);
    }
    if ($i !== $r['current'] || $q === null || $r['revealed_at'] === null) {
        fail(400, '回答できません');
    }
    $elapsed = microtime(true) - $r['revealed_at'] - ($q['kind'] === 'note' ? CHORD_LEAD : 0);
    $points = $choice === $q['correct'] ? intro_points($elapsed) : 0;
    $r['score'] += $points;
    $r['current']++;
    $r['revealed_at'] = null;
    $out = [
        'correct'  => $q['correct'],
        'right'    => $points > 0,
        'points'   => $points,
        'score'    => $r['score'],
        'label'    => $q['choices'][$q['correct']],
        'finished' => $r['current'] >= count($r['q']),
    ];
    if ($out['finished']) { // 保存に失敗したら、状態を進めずエラーにする（セッションを書く前に保存する）
        db()->beginTransaction();
        [$out['best'], $out['month_best']] = solo_save_best(db(), 'chord', $userId, $r['score']);
        $out += casino_abby(casino_reward(db(), $userId, intdiv($r['score'], 2)), $r['id']);
        db()->commit();
    }
    $r['last'] = ['q' => $i, 'out' => $out];
    $_SESSION['chord'] = $r;
    api_ok($out['finished'] ? $out + solo_rankings(db(), 'chord', $userId) : $out);
} catch (PDOException $e) {
    fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
