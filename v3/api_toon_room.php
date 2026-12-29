<?php
/**
 * =====================================================================
 *  api_toon_room.php — スプラッシュトゥーンの通信対戦の部屋の API（JSON を返す。assets/toon/lobby.js が呼ぶ）
 * =====================================================================
 *  リクエスト（POST, JSON。CSRF は X-CSRF-Token ヘッダー）: {"action": "...", "token": タブごとの乱数, "room": 部屋の番号, …}
 *    list → {rooms}
 *    ice  → {iceServers} … 中継の接続情報（lib/turn.php の turn_ice）。中継が使えなければ空
 *    create {weapon, look} / join {weapon, look} / state {hidden} / seat {seat} / weapon {weapon} / signal {to, data} → 部屋の内容（lib/toon_room.php の toon_room_view）
 *    level {level} / start / finish … 部屋を仕切る人だけ → 部屋の内容
 *    result {match} … 勝った人が送る。アビーを付けて、部屋の内容に abby を足して返す
 *    leave → {ok}
 *  名前は受け取らない。名義、なければ本名を DB から引く。自分宛ての情報（inbox）を渡すのは state のときだけ。
 *  エラー: {"error": "..."}（400 / 401 / 403 / 404 / 405 / 409 / 500）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/toon_room.php';
require_once __DIR__ . '/lib/casino.php';
require_once __DIR__ . '/lib/turn.php';

header('Content-Type: application/json; charset=utf-8');

$userId = (int)api_user()['user_id'];
session_write_close(); // 1秒ごとに呼ばれるので、ほかの画面を待たせない

// 連想配列にすると、中継する data の {} が [] に変わる。1段目だけ配列にする
$body = json_decode((string)file_get_contents('php://input', false, null, 0, 65536), false, 64);
$in = is_object($body) ? (array)$body : [];
$action = $in['action'] ?? null;
$token = $in['token'] ?? null;
$pdo = db();

/** エラーを返して終わる。トランザクション中なら取り消してから */
function toon_fail(int $status, string $message = '送信内容が正しくありません'): never
{
    if (db()->inTransaction()) {
        db()->rollBack();
    }
    fail($status, $message);
}
$choice = static fn(string $key, array $allowed): string => in_array($in[$key] ?? null, $allowed, true) ? $in[$key] : toon_fail(400);
$look = static fn(): int => is_int($in['look'] ?? null) && $in['look'] >= 0 && $in['look'] < TOON_LOOKS ? $in['look'] : toon_fail(400);

if (!is_string($token) || !preg_match('/^[0-9a-f]{32}$/D', $token)
    || !in_array($action, ['list', 'ice', 'create', 'join', 'leave', 'state', 'seat', 'weapon', 'level', 'start', 'finish', 'signal', 'result', 'watch', 'snap'], true)) {
    toon_fail(400);
}
$peer = substr(hash('sha256', $token), 0, 12); // token そのものは、ほかの人に見せない

try {
    if ($action === 'list') {
        api_ok(['rooms' => toon_room_list($pdo)]);
    }

    if ($action === 'ice') {
        api_ok(['iceServers' => turn_ice($userId)]);
    }

    if ($action === 'create') {
        [$weapon, $avatar] = [$choice('weapon', TOON_WEAPONS), $look()];
        $pdo->exec('DELETE FROM toon_room WHERE updated_at < NOW() - INTERVAL 1 DAY');
        $pdo->prepare('DELETE FROM toon_player WHERE user_id = ?')->execute([$userId]); // 入れる部屋は1つだけ
        $pdo->beginTransaction();
        $s = ['host' => $userId, 'level' => 'normal', 'stage' => '', 'seed' => 0, 'match' => 0, 'seats' => []];
        $pdo->prepare('INSERT INTO toon_room (phase, state, updated_at) VALUES (\'wait\', ?, NOW())')->execute([json_encode($s, JSON_THROW_ON_ERROR)]);
        $roomId = (int)$pdo->lastInsertId();
        toon_player_add($pdo, $roomId, $userId, $peer, 0, $weapon, $avatar);
        $players = toon_room_players($pdo, $roomId);
        $pdo->commit();
        api_detach(toon_room_view($roomId, 'wait', $s, $players, $userId, []));
        versus_recruit($pdo, 'toon', $roomId, $userId);
        exit;
    }

    $roomId = is_string($in['room'] ?? null) && preg_match('/^[1-9][0-9]{0,8}$/D', $in['room']) ? (int)$in['room'] : toon_fail(400);
    if ($action === 'watch' || $action === 'snap') { // 観戦。部屋を仕切る人が snap で状況を置き、部員はだれでも watch で受け取る
        $st = $pdo->prepare('SELECT phase, state, watch_data, watched_at >= NOW() - INTERVAL 5 SECOND AS watched FROM toon_room WHERE room_id = ?');
        $st->execute([$roomId]);
        $r = $st->fetch() ?: toon_fail(404, '部屋がなくなりました');
        $s = json_decode((string)$r['state'], true, 16, JSON_THROW_ON_ERROR);
        if ($action === 'snap') {
            if ($s['host'] !== $userId || $r['phase'] !== 'play') {
                toon_fail(403, '送れません');
            }
            $data = $in['data'] ?? null;
            if (is_string($data) && strlen($data) <= TOON_WATCH_BYTES) {
                $pdo->prepare('UPDATE toon_room SET watch_data = ? WHERE room_id = ?')->execute([$data, $roomId]);
            }
            api_ok(['watched' => (bool)$r['watched']]);
        }
        $pdo->prepare('UPDATE toon_room SET watched_at = NOW() WHERE room_id = ? AND (watched_at IS NULL OR watched_at <= NOW() - INTERVAL 2 SECOND)')->execute([$roomId]);
        api_ok(['phase' => $r['phase'], 'match' => $s['match'], 'stage' => $s['stage'], 'seed' => $s['seed'],
            'seats' => array_map(static fn($p) => ['seat' => $p['seat'], 'name' => $p['name'], 'weapon' => $p['weapon'], 'look' => $p['look']], $s['seats']),
            'data' => $r['phase'] === 'play' ? $r['watch_data'] : null]);
    }
    if ($action === 'join') {
        $pdo->prepare('DELETE FROM toon_player WHERE user_id = ? AND room_id <> ?')->execute([$userId, $roomId]);
    }
    $pdo->beginTransaction();
    [$phase, $s] = toon_room_lock($pdo, $roomId) ?? toon_fail(404, '部屋がなくなりました');
    // 自分の時刻を先に進めてから、通信の切れた人を外す
    $pdo->prepare('UPDATE toon_player SET last_seen = NOW(), hidden = ? WHERE room_id = ? AND user_id = ? AND peer = ?')
        ->execute([(int)(($in['hidden'] ?? false) === true), $roomId, $userId, $peer]);
    $keep = $phase === 'wait' ? versus_keep_sql() : (string)TOON_ALIVE_SEC['play'];
    $pdo->prepare('DELETE p FROM toon_player p JOIN user_account u ON u.user_id = p.user_id WHERE p.room_id = ? AND p.last_seen < NOW() - INTERVAL ' . $keep . ' SECOND')->execute([$roomId]);
    $notify = null; // 対戦の通知 [相手, 種類, 本文]。commit のあとに送る
    $players = toon_room_players($pdo, $roomId);
    $mine = array_column($players, 'peer', 'user_id')[$userId] ?? null;

    if ($action === 'join') {
        [$weapon, $avatar] = [$choice('weapon', TOON_WEAPONS), $look()];
        if ($mine === null) {
            if (!$players) {
                toon_fail(404, '部屋がなくなりました');
            }
            if ($phase !== 'wait') {
                toon_fail(409, '対戦中です');
            }
            $seat = toon_free_seat(array_column($players, 'seat')) ?? toon_fail(409, '満員です');
            toon_player_add($pdo, $roomId, $userId, $peer, $seat, $weapon, $avatar);
            // 仕切る人が画面を見ていなければ知らせる
            $name = array_column(toon_room_players($pdo, $roomId), 'name', 'user_id')[$userId];
            $notify = [array_values(array_intersect([toon_host($s['host'], $players)], versus_away_users($players, $userId))), 'join', $name . 'が入室しました'];
        } else { // 別のタブから入り直した。前のタブは次の通信で外れる
            $pdo->prepare('UPDATE toon_player SET peer = ?, weapon = ?, look = ?, last_seen = NOW() WHERE room_id = ? AND user_id = ?')
                ->execute([$peer, $weapon, $avatar, $roomId, $userId]);
            if ($mine !== $peer) {
                $pdo->prepare('DELETE FROM toon_signal WHERE room_id = ? AND (from_user = ? OR to_user = ?)')->execute([$roomId, $userId, $userId]);
            }
        }
    } elseif ($mine !== $peer) {
        $pdo->commit(); // 切れた人を外した結果は残す
        toon_fail(403, '部屋に入っていません');
    } elseif ($action === 'leave') {
        $pdo->prepare(count($players) > 1 ? 'DELETE FROM toon_player WHERE room_id = ? AND user_id = ?' : 'DELETE FROM toon_room WHERE room_id = ?')
            ->execute(count($players) > 1 ? [$roomId, $userId] : [$roomId]);
        $pdo->commit();
        api_ok(['ok' => true]);
    }

    $players = toon_room_players($pdo, $roomId);
    $next = ['host' => toon_host($s['host'], $players)] + $s;
    $nextPhase = $phase;
    if (in_array($action, ['level', 'start', 'finish'], true) && $next['host'] !== $userId) {
        toon_fail(403, '部屋を作った人だけができます');
    }
    if (in_array($action, ['seat', 'level', 'start'], true) && $phase !== 'wait') {
        toon_fail(409, '対戦中です');
    }

    $abby = [];
    switch ($action) {
        case 'seat':
            $seat = $in['seat'] ?? null;
            if (!is_int($seat) || $seat < 0 || $seat >= TOON_SEATS) {
                toon_fail(400);
            }
            if (in_array($seat, array_column($players, 'seat'), true)) {
                toon_fail(409, 'その席は埋まっています');
            }
            $pdo->prepare('UPDATE toon_player SET seat = ? WHERE room_id = ? AND user_id = ?')->execute([$seat, $roomId, $userId]);
            break;
        case 'weapon':
            $pdo->prepare('UPDATE toon_player SET weapon = ? WHERE room_id = ? AND user_id = ?')->execute([$choice('weapon', TOON_WEAPONS), $roomId, $userId]);
            break;
        case 'level':
            $next['level'] = $choice('level', array_keys(TOON_POINTS));
            break;
        case 'start':
            $notify = [versus_away_users($players, $userId), 'start', '対戦が始まりました'];
            $next = ['start' => (int)(microtime(true) * 1000), 'at' => microtime(true), 'cpu' => $next['level'], 'won' => null, 'paid' => []] + toon_start($next, $players);
            $nextPhase = 'play';
            break;
        case 'finish':
            $nextPhase = 'wait';
            break;
        case 'result':
            $won = ($in['match'] ?? null) === $s['match'] ? toon_win($next, $peer, microtime(true)) : null;
            if ($won !== null) {
                [$pt, $next] = $won;
                $diff = isset($in['diff']) && is_numeric($in['diff']) ? max(0.0, min(100.0, (float)$in['diff'])) : 0.0;
                $abby = casino_abby(casino_reward($pdo, $userId, 'toon', casino_toon_pt((string)array_search($pt, TOON_POINTS, true), $diff)));
            }
            break;
        case 'signal':
            $to = array_search($in['to'] ?? null, array_column($players, 'peer', 'user_id'), true);
            if ($to === false || $to === $userId) {
                toon_fail(404, '相手がいません');
            }
            $data = json_encode($in['data'] ?? null, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if ($data === false || strlen($data) > TOON_SIGNAL_BYTES) {
                toon_fail(400);
            }
            $st = $pdo->prepare('SELECT COUNT(*) FROM toon_signal WHERE room_id = ? AND to_user = ?');
            $st->execute([$roomId, $to]);
            if ((int)$st->fetchColumn() >= TOON_SIGNAL_MAX) {
                toon_fail(409, '通信できません');
            }
            $pdo->prepare('INSERT INTO toon_signal (room_id, from_user, to_user, body) VALUES (?, ?, ?, ?)')->execute([$roomId, $userId, $to, $data]);
            break;
    }
    if ($next !== $s || $nextPhase !== $phase) {
        toon_room_save($pdo, $roomId, $nextPhase, $next);
    }
    $inbox = $action === 'state' ? toon_inbox($pdo, $roomId, $userId) : [];
    $players = toon_room_players($pdo, $roomId);
    $pdo->commit();
    if ($notify !== null) {
        versus_push('toon', $roomId, ...$notify);
    }
    api_ok(toon_room_view($roomId, $nextPhase, $next, $players, $userId, $inbox) + $abby);
} catch (Throwable $e) {
    toon_fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
