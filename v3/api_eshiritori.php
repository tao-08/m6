<?php
/**
 * =====================================================================
 *  api_eshiritori.php — 絵しりとりの部屋と対戦の API（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON）: {"action": "list" | "create" | "join" | "leave" | "start" | "state" | "draw" | "again", …}
 *    create {laps} → {room} / leave {room} → {ok} / list → {rooms}
 *    draw {room, turn, word, image, auto} / ほかは {room}。返事は state と同じ
 *    state {room, v, hidden}: v が今の version と同じなら {v, left, roll} だけ（wait の部屋はいつもすべて返す）
 *  エラー: {"error": "..."}（400 / 401 / 403 / 404 / 405 / 409 / 500）
 *  時間切れのまま絵が届かない番は、state が届いたときに飛ばす。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/eshiritori.php';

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
function esr_fail(int $status, string $message): never
{
    if (db()->inTransaction()) {
        db()->rollBack();
    }
    fail($status, $message);
}

try {
    if ($action === 'list') {
        $rows = $pdo->query('SELECT r.room_id, r.state FROM eshiritori_room r JOIN eshiritori_player p ON p.room_id = r.room_id
            JOIN user_account u ON u.user_id = p.user_id
            WHERE r.phase = \'wait\'
            GROUP BY r.room_id, r.state
            HAVING COUNT(*) < ' . ESR_MAX . ' AND SUM(p.last_seen >= NOW() - INTERVAL ' . versus_keep_sql() . ' SECOND) > 0
            ORDER BY r.room_id DESC LIMIT 20')->fetchAll();
        $rooms = [];
        foreach ($rows as $r) {
            $players = esr_players($pdo, (int)$r['room_id']);
            $rooms[] = ['id' => (int)$r['room_id'], 'host' => array_column($players, 'name', 'user_id')[esr_host($players)] ?? '',
                'count' => count($players), 'laps' => json_decode($r['state'], true)['laps']];
        }
        api_ok(['rooms' => $rooms]);
    }

    if ($action === 'create') {
        $laps = $body['laps'] ?? null;
        if (!in_array($laps, ESR_LAPS, true)) {
            esr_fail(400, '送信内容が正しくありません');
        }
        $pdo->exec('DELETE FROM eshiritori_room WHERE updated_at < NOW() - INTERVAL 1 DAY'); // 絵も一緒に消える
        $st = $pdo->prepare('SELECT p.room_id FROM eshiritori_player p JOIN eshiritori_room r ON r.room_id = p.room_id
            WHERE p.user_id = ? AND r.phase = \'wait\' ORDER BY p.room_id');
        $st->execute([$userId]);
        $old = $st->fetchAll(PDO::FETCH_COLUMN);
        $pdo->beginTransaction();
        foreach ($old as $id) {
            $room = esr_room($pdo, (int)$id, true);
            if ($room !== null && $room['state']['phase'] === 'wait') {
                esr_remove($pdo, (int)$id, $room, $userId);
            }
        }
        $pdo->prepare('INSERT INTO eshiritori_room (version, phase, state, updated_at) VALUES (1, \'wait\', ?, NOW())')
            ->execute([json_encode(['phase' => 'wait', 'laps' => $laps], JSON_THROW_ON_ERROR)]);
        $id = (int)$pdo->lastInsertId();
        $pdo->prepare('INSERT INTO eshiritori_player (room_id, user_id, seat, last_seen) VALUES (?, ?, 0, NOW())')->execute([$id, $userId]);
        $pdo->commit();
        api_detach(['room' => $id]);
        versus_recruit($pdo, 'eshiritori', $id, $userId);
        exit;
    }

    if (!in_array($action, ['join', 'leave', 'start', 'state', 'draw', 'again'], true)) {
        esr_fail(400, '送信内容が正しくありません');
    }

    $hidden = (int)($action === 'state' && ($body['hidden'] ?? false) === true);
    $touch = $pdo->prepare('UPDATE eshiritori_player SET last_seen = NOW(), hidden = ?
        WHERE room_id = ? AND user_id = ? AND (last_seen <= NOW() - INTERVAL 5 SECOND OR hidden <> ?)');
    $notify = null; // [相手, kind, 本文]。commit のあとに送る

    /** 次に描く人が画面を見ていなければ知らせる */
    $turnNotice = static function (array $s, array $players) use ($userId): ?array {
        if ($s['phase'] !== 'play') {
            return null;
        }
        $to = array_values(array_intersect([esr_drawer($s)], versus_away_users($players, $userId)));
        return [$to, 'turn' . $s['turn'], 'あなたの描く番です'];
    };

    if ($action === 'state') {
        $room = esr_room($pdo, $roomId, false) ?? esr_fail(404, '部屋が見つかりません');
        $players = esr_players($pdo, $roomId);
        $member = in_array($userId, array_column($players, 'user_id'), true);
        if ($member) {
            $touch->execute([$hidden, $roomId, $userId, $hidden]);
        }
        // まずロックせずに調べ、飛ばす番があるときだけロックする
        if ($member && esr_step($room['state'], $now) !== null) {
            $pdo->beginTransaction();
            $room = esr_room($pdo, $roomId, true) ?? esr_fail(404, '部屋が見つかりません');
            $next = esr_step($room['state'], $now);
            if ($next !== null) {
                $room = ['v' => esr_save($pdo, $roomId, $room, $next), 'state' => $next];
                $notify = $turnNotice($next, $players);
            }
            $pdo->commit();
        }
        $players = esr_players($pdo, $roomId);
        if ($notify !== null) {
            versus_push('eshiritori', $roomId, ...$notify);
        }
        $s = $room['state'];
        if ($s['phase'] !== 'wait' && ($body['v'] ?? null) === $room['v']) {
            api_ok(['v' => $room['v']] + ($s['phase'] === 'play' ? esr_clock($s, $now) : []));
        }
        api_ok(['v' => $room['v']] + esr_view($pdo, $roomId, $s, $players, $userId, $now));
    }

    // 画像の確認はロックの外で
    $image = $action === 'draw' ? esr_image($body['image'] ?? null) : null;
    if ($action === 'draw' && $image === null) {
        esr_fail(400, '絵を送れませんでした');
    }

    $pdo->beginTransaction();
    $room = esr_room($pdo, $roomId, true) ?? esr_fail(404, '部屋が見つかりません');
    $touch->execute([$hidden, $roomId, $userId, $hidden]);
    $players = esr_players($pdo, $roomId);
    $member = in_array($userId, array_column($players, 'user_id'), true);
    $s = $room['state'];
    $next = null;

    if ($action === 'leave') {
        if ($s['phase'] === 'play') {
            esr_fail(400, '対戦中は退出できません');
        }
        esr_remove($pdo, $roomId, $room, $userId);
        $pdo->commit();
        api_ok(['ok' => true]);
    }

    if ($action === 'join') {
        if (!$member) {
            if ($s['phase'] !== 'wait') {
                esr_fail(409, '対戦は始まっています');
            }
            $free = array_diff(range(0, ESR_MAX - 1), array_column($players, 'seat'));
            if (!$free) {
                esr_fail(409, '満員です');
            }
            $pdo->prepare('INSERT INTO eshiritori_player (room_id, user_id, seat, last_seen) VALUES (?, ?, ?, NOW())')
                ->execute([$roomId, $userId, min($free)]);
            $room['v'] = esr_save($pdo, $roomId, $room, $s);
            $name = array_column(esr_players($pdo, $roomId), 'name', 'user_id')[$userId];
            $notify = [array_values(array_intersect([esr_host($players)], versus_away_users($players, $userId))), 'join', $name . 'が入室しました'];
        }
    } elseif (!$member) {
        esr_fail(403, 'この対戦には参加していません');
    } elseif ($action === 'start') {
        if ($s['phase'] !== 'wait' || esr_host($players) !== $userId) {
            esr_fail(400, '今は開始できません');
        }
        $uids = [];
        $del = $pdo->prepare('DELETE FROM eshiritori_player WHERE room_id = ? AND user_id = ?');
        foreach ($players as $p) {
            if ($p['age'] > $p['keep'] && $p['user_id'] !== $userId) {
                $del->execute([$roomId, $p['user_id']]);
            } else {
                $uids[] = $p['user_id'];
            }
        }
        if (count($uids) < ESR_MIN) {
            esr_fail(400, ESR_MIN . '人以上で開始できます');
        }
        shuffle($uids);
        $letters = mb_str_split(ESR_LETTERS);
        $next = esr_start($uids, $s['laps'], $letters[random_int(0, count($letters) - 1)], $now);
        $notify = [versus_away_users($players, $userId), 'start', '対戦が始まりました'];
    } elseif ($action === 'again') {
        if ($s['phase'] !== 'end') {
            esr_fail(400, '対戦は終わっていません');
        }
        $pdo->prepare('DELETE FROM eshiritori_drawing WHERE room_id = ?')->execute([$roomId]);
        $next = ['phase' => 'wait', 'laps' => $s['laps']];
    } else { // draw
        if ($s['phase'] !== 'play' || ($body['turn'] ?? null) !== $s['turn'] || esr_drawer($s) !== $userId) {
            esr_fail(409, '自分の番ではありません');
        }
        $word = esr_word($body['word'] ?? null);
        // 時間切れの自動送信は、言葉が足りなくても絵を残す
        $auto = ($body['auto'] ?? false) === true && $now >= $s['deadline'] - 2000;
        if (!$auto) {
            $st = $pdo->prepare('SELECT 1 FROM eshiritori_drawing WHERE room_id = ? LIMIT 1');
            $st->execute([$roomId]);
            $error = esr_word_error($word, $st->fetchColumn() ? null : $s['letter']);
            if ($error !== null) {
                esr_fail(400, $error);
            }
        }
        $pdo->prepare('INSERT INTO eshiritori_drawing (room_id, turn_no, user_id, word, image) VALUES (?, ?, ?, ?, ?)')
            ->execute([$roomId, $s['turn'], $userId, $word ?? '', $image]);
        $next = esr_next($s, $now);
        $notify = $turnNotice($next, $players);
    }
    if ($next !== null) {
        $room = ['v' => esr_save($pdo, $roomId, $room, $next), 'state' => $next];
    }
    $players = esr_players($pdo, $roomId);
    $pdo->commit();
    if ($notify !== null) {
        versus_push('eshiritori', $roomId, ...$notify);
    }
    api_ok(['v' => $room['v']] + esr_view($pdo, $roomId, $room['state'], $players, $userId, $now));
} catch (Throwable $e) {
    esr_fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
