<?php
/**
 * =====================================================================
 *  api_billiards_vs.php — ビリヤードの対戦の部屋と対局の API（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON）: {"action": "list" | "create" | "join" | "leave" | "state" | "shot" | "resign", …}
 *    list → {rooms} / create {guide} → {room}（guide = 跳ね返りガイドを出すルール） / leave {room} → {ok} / join {room}・shot {room, n, angle, power, cue}・resign {room} は state と同じ返事
 *    state {room, v, hidden}: v が今の version と同じなら {v, left, away} だけ（wait の部屋はいつもすべて返す）。観戦者も呼べる
 *  エラー: {"error": "..."}（400 / 401 / 403 / 404 / 405 / 409 / 500）
 *  判定はすべてサーバーでする（lib/billiards_vs.php）。手番の時間切れは、参加者の state が届いたときに進める。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/billiards_vs.php';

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
function blv_fail(int $status, string $message): never
{
    if (db()->inTransaction()) {
        db()->rollBack();
    }
    fail($status, $message);
}

/** 返事を作る。$room = ['v' => …, 'state' => …] */
function blv_reply(PDO $pdo, int $roomId, array $room, array $players, int $userId, int $now): never
{
    $res = ['v' => $room['v'], 'id' => $roomId] + blv_view($room['state'], $players, $userId, $now);
    api_ok($res);
}

try {
    if ($action === 'list') {
        $st = $pdo->prepare('SELECT r.room_id, r.phase, JSON_VALUE(r.state, \'$.guide\') AS guide FROM billiards_room r JOIN billiards_player p ON p.room_id = r.room_id
            JOIN user_account u ON u.user_id = p.user_id
            WHERE r.phase IN (\'wait\', \'play\')
            GROUP BY r.room_id, r.phase, guide
            HAVING SUM(p.last_seen >= NOW() - INTERVAL IF(r.phase = \'wait\', ' . versus_keep_sql() . ', ' . BLV_ALIVE_SEC . ') SECOND) > 0 OR (r.phase = \'play\' AND SUM(p.user_id = ?) > 0)
            ORDER BY r.phase = \'wait\' DESC, r.room_id DESC LIMIT 20');
        $st->execute([$userId]);
        $rooms = [];
        foreach ($st->fetchAll() as $r) {
            $rooms[(int)$r['room_id']] = ['id' => (int)$r['room_id'], 'phase' => $r['phase'], 'guide' => (bool)(int)$r['guide'], 'names' => [], 'mine' => false];
        }
        if ($rooms) {
            $st = $pdo->prepare('SELECT p.room_id, p.user_id, ' . ranking_name_cols() . ' FROM billiards_player p JOIN user_account u ON u.user_id = p.user_id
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
        $pdo->exec('DELETE FROM billiards_room WHERE updated_at < NOW() - INTERVAL 1 DAY');
        blv_drop_waiting($pdo, $userId);
        $pdo->beginTransaction();
        $pdo->prepare('INSERT INTO billiards_room (version, phase, state, updated_at) VALUES (1, \'wait\', ?, NOW())')
            ->execute([json_encode(['phase' => 'wait', 'guide' => (int)(($body['guide'] ?? false) === true)], JSON_THROW_ON_ERROR)]);
        $id = (int)$pdo->lastInsertId();
        $pdo->prepare('INSERT INTO billiards_player (room_id, user_id, seat, last_seen) VALUES (?, ?, 0, NOW())')->execute([$id, $userId]);
        $pdo->commit();
        api_detach(['room' => $id]);
        versus_recruit($pdo, 'billiards', $id, $userId);
        exit;
    }

    if (!in_array($action, ['join', 'leave', 'state', 'shot', 'resign'], true)) {
        blv_fail(400, '送信内容が正しくありません');
    }

    // hidden = 待機の画面を見ていない（通知を送る相手）。state 以外の操作は画面を見ている
    $hidden = (int)($action === 'state' && ($body['hidden'] ?? false) === true);
    $touch = $pdo->prepare('UPDATE billiards_player SET last_seen = NOW(), hidden = ?
        WHERE room_id = ? AND user_id = ? AND (last_seen <= NOW() - INTERVAL 5 SECOND OR hidden <> ?)');

    if ($action === 'state') {
        $room = blv_room($pdo, $roomId, false) ?? blv_fail(404, '部屋が見つかりません');
        $players = blv_players($pdo, $roomId);
        $member = in_array($userId, array_column($players, 'user_id'), true);
        // まずロックせずに調べ、進める手番が来ていたときだけロックして1手進める
        if ($member && $room['state']['phase'] === 'play' && blv_step($room['state'], $now, blv_away($room['state'], $players)) !== null) {
            $pdo->beginTransaction();
            $room = blv_room($pdo, $roomId, true) ?? blv_fail(404, '部屋が見つかりません');
            $players = blv_players($pdo, $roomId);
            $next = $room['state']['phase'] === 'play' ? blv_step($room['state'], $now, blv_away($room['state'], $players)) : null;
            if ($next !== null) {
                $room = blv_save($pdo, $roomId, $room, $next);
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
            $view = blv_view($room['state'], $players, $userId, $now);
            api_ok(['v' => $room['v'], 'left' => $view['left'], 'away' => blv_away($room['state'], $players)]);
        }
        blv_reply($pdo, $roomId, $room, $players, $userId, $now);
    }

    $pdo->beginTransaction();
    $room = blv_room($pdo, $roomId, true) ?? blv_fail(404, '部屋が見つかりません');
    $touch->execute([$hidden, $roomId, $userId, $hidden]);
    $players = blv_players($pdo, $roomId);
    $member = in_array($userId, array_column($players, 'user_id'), true);
    $s = $room['state'];
    $joined = false;
    $notify = [];

    if ($action === 'join') {
        if (!$member) {
            if ($s['phase'] !== 'wait') {
                blv_fail(409, '対戦は始まっています');
            }
            if (!$players || $players[0]['age'] > $players[0]['keep']) {
                blv_fail(409, '募集は終了しています');
            }
            $pdo->prepare('INSERT INTO billiards_player (room_id, user_id, seat, last_seen) VALUES (?, ?, 1, NOW())')->execute([$roomId, $userId]);
            $room = blv_save($pdo, $roomId, $room, blv_start([$players[0]['user_id'], $userId], $now, $s['guide']));
            $joined = true;
            $notify = versus_away_users($players, $userId);
        }
    } elseif (!$member) {
        blv_fail(403, 'この対戦には参加していません');
    } elseif ($action === 'leave') {
        if ($s['phase'] !== 'wait') {
            blv_fail(400, '対戦中は退出できません');
        }
        $pdo->prepare('DELETE FROM billiards_room WHERE room_id = ?')->execute([$roomId]);
        $pdo->commit();
        api_ok(['ok' => true]);
    } elseif ($action === 'resign') {
        if ($s['phase'] !== 'play') {
            blv_fail(400, '対戦中ではありません');
        }
        $room = blv_save($pdo, $roomId, $room, blv_finish($s, 3 - array_search($userId, $s['seats'], true), 'resign'));
    } else { // shot
        // n の一致を見るので、同じ打ち方が2回届いたときや時間切れで先に進んだときは打たない
        if ($s['phase'] !== 'play' || ($body['n'] ?? null) !== $s['n']) {
            blv_fail(400, '試合が進んでいます');
        }
        if (array_search($userId, $s['seats'], true) !== $s['turn']) {
            blv_fail(400, '自分の番ではありません');
        }
        if ($now < $s['at'] - 500) { // at は前の一打の球が止まる時刻
            blv_fail(400, '球が止まるまで打てません');
        }
        $shot = bl_shot_input($s, $body['angle'] ?? null, $body['power'] ?? null, $body['cue'] ?? null) ?? blv_fail(400, '打てません');
        $room = blv_save($pdo, $roomId, $room, blv_shot($s, $shot, $now));
    }
    $players = blv_players($pdo, $roomId);
    $pdo->commit();
    if ($joined) {
        versus_push('billiards', $roomId, $notify, 'start', array_column($players, 'name', 'user_id')[$userId] . 'との対戦が始まりました');
        blv_drop_waiting($pdo, $userId);
    }
    blv_reply($pdo, $roomId, $room, $players, $userId, $now);
} catch (Throwable $e) {
    blv_fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
