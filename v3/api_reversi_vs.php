<?php
/**
 * =====================================================================
 *  api_reversi_vs.php — リバーシの対戦の部屋と対局の API（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON）: {"action": "list" | "create" | "join" | "leave" | "state" | "move" | "resign", …}
 *    list → {rooms} / create → {room} / leave {room} → {ok} / join {room}・move {room, n, at}・resign {room} は state と同じ返事
 *    state {room, v, hidden}: v が今の version と同じなら {v, left, away} だけ（wait の部屋はいつもすべて返す）。観戦者も呼べる
 *  エラー: {"error": "..."}（400 / 401 / 403 / 404 / 405 / 409 / 500）
 *  判定はすべてサーバーでする（lib/reversi_vs.php）。手番の時間切れは、参加者の state が届いたときに1手ずつ進める。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/reversi_vs.php';

header('Content-Type: application/json; charset=utf-8');

$userId = (int)api_user()['user_id'];
session_write_close(); // 1秒ごとに呼ばれるので、ほかの画面を待たせない

$body = api_body();
if (!is_array($body)) {
    fail(400, '送信内容が正しくありません');
}
$action = $body['action'] ?? null;
$roomId = is_int($body['room'] ?? null) ? $body['room'] : 0;
$now = (int)(microtime(true) * 1000);
$pdo = db();

/** エラーを返して終わる。トランザクション中なら取り消してから */
function rvv_fail(int $status, string $message): never
{
    if (db()->inTransaction()) {
        db()->rollBack();
    }
    fail($status, $message);
}

/** 返事を作る。$room = ['v' => …, 'state' => …] */
function rvv_reply(PDO $pdo, int $roomId, array $room, array $players, int $userId, int $now): never
{
    $res = ['v' => $room['v'], 'id' => $roomId] + rvv_view($room['state'], $players, $userId, $now);
    if ($res['phase'] === 'end') {
        $res += solo_rankings($pdo, 'reversi', $userId);
    }
    api_ok($res);
}

try {
    if ($action === 'list') {
        $st = $pdo->prepare('SELECT r.room_id, r.phase FROM reversi_room r JOIN reversi_player p ON p.room_id = r.room_id
            JOIN user_account u ON u.user_id = p.user_id
            WHERE r.phase IN (\'wait\', \'play\')
            GROUP BY r.room_id, r.phase
            HAVING SUM(p.last_seen >= NOW() - INTERVAL IF(r.phase = \'wait\', ' . versus_keep_sql() . ', ' . RVV_ALIVE_SEC . ') SECOND) > 0 OR (r.phase = \'play\' AND SUM(p.user_id = ?) > 0)
            ORDER BY r.phase = \'wait\' DESC, r.room_id DESC LIMIT 20');
        $st->execute([$userId]);
        $rooms = [];
        foreach ($st->fetchAll() as $r) {
            $rooms[(int)$r['room_id']] = ['id' => (int)$r['room_id'], 'phase' => $r['phase'], 'names' => [], 'mine' => false];
        }
        if ($rooms) {
            $st = $pdo->prepare('SELECT p.room_id, p.user_id, ' . ranking_name_cols() . ' FROM reversi_player p JOIN user_account u ON u.user_id = p.user_id
                WHERE p.room_id IN (' . implode(',', array_fill(0, count($rooms), '?')) . ') ORDER BY p.room_id, p.seat');
            $st->execute(array_keys($rooms));
            foreach ($st->fetchAll() as $p) {
                $id = (int)$p['room_id'];
                $rooms[$id]['names'][] = (string)$p['name'];
                $rooms[$id]['mine'] = $rooms[$id]['mine'] || (int)$p['user_id'] === $userId;
            }
        }
        api_ok(['rooms' => array_values($rooms)]);
    }

    if ($action === 'create') {
        $pdo->exec('DELETE FROM reversi_room WHERE updated_at < NOW() - INTERVAL 1 DAY');
        rvv_drop_waiting($pdo, $userId);
        $pdo->beginTransaction();
        $pdo->prepare('INSERT INTO reversi_room (version, phase, state, updated_at) VALUES (1, \'wait\', ?, NOW())')
            ->execute([json_encode(['phase' => 'wait'], JSON_THROW_ON_ERROR)]);
        $id = (int)$pdo->lastInsertId();
        $pdo->prepare('INSERT INTO reversi_player (room_id, user_id, seat, last_seen) VALUES (?, ?, 0, NOW())')->execute([$id, $userId]);
        $pdo->commit();
        api_detach(['room' => $id]);
        versus_recruit($pdo, 'reversi', $id, $userId);
        exit;
    }

    if (!in_array($action, ['join', 'leave', 'state', 'move', 'resign'], true)) {
        rvv_fail(400, '送信内容が正しくありません');
    }

    // hidden = 待機の画面を見ていない（通知を送る相手）。state 以外の操作は画面を見ている
    $hidden = (int)($action === 'state' && ($body['hidden'] ?? false) === true);
    $touch = $pdo->prepare('UPDATE reversi_player SET last_seen = NOW(), hidden = ?
        WHERE room_id = ? AND user_id = ? AND (last_seen <= NOW() - INTERVAL 5 SECOND OR hidden <> ?)');

    if ($action === 'state') {
        $room = rvv_room($pdo, $roomId, false) ?? rvv_fail(404, '部屋が見つかりません');
        $players = rvv_players($pdo, $roomId);
        $member = in_array($userId, array_column($players, 'user_id'), true);
        // まずロックせずに調べ、進める手番が来ていたときだけロックして1手進める
        if ($member && $room['state']['phase'] === 'play' && rvv_step($room['state'], $now, rvv_away($room['state'], $players)) !== null) {
            $pdo->beginTransaction();
            $room = rvv_room($pdo, $roomId, true) ?? rvv_fail(404, '部屋が見つかりません');
            $players = rvv_players($pdo, $roomId);
            $next = $room['state']['phase'] === 'play' ? rvv_step($room['state'], $now, rvv_away($room['state'], $players)) : null;
            if ($next !== null) {
                $room = rvv_save($pdo, $roomId, $room, $next);
            }
            $pdo->commit();
        }
        if ($member) {
            $touch->execute([$hidden, $roomId, $userId, $hidden]);
            foreach ($players as &$p) {
                if ($p['user_id'] === $userId) {
                    $p['age'] = 0;
                }
            }
            unset($p);
        }
        if ($room['state']['phase'] !== 'wait' && ($body['v'] ?? null) === $room['v']) {
            $view = rvv_view($room['state'], $players, $userId, $now);
            api_ok(['v' => $room['v'], 'left' => $view['left'], 'away' => rvv_away($room['state'], $players)]);
        }
        rvv_reply($pdo, $roomId, $room, $players, $userId, $now);
    }

    $pdo->beginTransaction();
    $room = rvv_room($pdo, $roomId, true) ?? rvv_fail(404, '部屋が見つかりません');
    $touch->execute([$hidden, $roomId, $userId, $hidden]);
    $players = rvv_players($pdo, $roomId);
    $member = in_array($userId, array_column($players, 'user_id'), true);
    $s = $room['state'];
    $joined = false;
    $notify = [];

    if ($action === 'join') {
        if (!$member) {
            if ($s['phase'] !== 'wait') {
                rvv_fail(409, '対戦は始まっています');
            }
            if (!$players || $players[0]['age'] > $players[0]['keep']) {
                rvv_fail(409, '募集は終了しています');
            }
            $pdo->prepare('INSERT INTO reversi_player (room_id, user_id, seat, last_seen) VALUES (?, ?, 1, NOW())')->execute([$roomId, $userId]);
            $room = rvv_save($pdo, $roomId, $room, rvv_start(rvv_powers($pdo, [$players[0]['user_id'], $userId]), $now));
            $joined = true;
            $notify = versus_away_users($players, $userId);
        }
    } elseif (!$member) {
        rvv_fail(403, 'この対戦には参加していません');
    } elseif ($action === 'leave') {
        if ($s['phase'] !== 'wait') {
            rvv_fail(400, '対戦中は退出できません');
        }
        $pdo->prepare('DELETE FROM reversi_room WHERE room_id = ?')->execute([$roomId]);
        $pdo->commit();
        api_ok(['ok' => true]);
    } elseif ($action === 'resign') {
        if ($s['phase'] !== 'play') {
            rvv_fail(400, '対戦中ではありません');
        }
        $room = rvv_save($pdo, $roomId, $room, rvv_finish($s, 3 - array_search($userId, $s['seats'], true), 'resign'));
    } else { // move
        // n の一致を見るので、同じ手が2回届いたときや時間切れで先に進んだときは打たない
        if ($s['phase'] !== 'play' || ($body['n'] ?? null) !== $s['n']) {
            rvv_fail(400, '盤が進んでいます');
        }
        if (array_search($userId, $s['seats'], true) !== $s['turn']) {
            rvv_fail(400, '自分の番ではありません');
        }
        $at = $body['at'] ?? null;
        if (!is_int($at) || !in_array($at, rv_legal($s['board'], $s['turn']), true)) {
            rvv_fail(400, 'そこには打てません');
        }
        $room = rvv_save($pdo, $roomId, $room, rvv_move($s, $at, $now));
    }
    $players = rvv_players($pdo, $roomId);
    $pdo->commit();
    if ($joined) {
        versus_push('reversi', $roomId, $notify, 'start', array_column($players, 'name', 'user_id')[$userId] . 'との対戦が始まりました');
        rvv_drop_waiting($pdo, $userId);
    }
    rvv_reply($pdo, $roomId, $room, $players, $userId, $now);
} catch (Throwable $e) {
    rvv_fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
