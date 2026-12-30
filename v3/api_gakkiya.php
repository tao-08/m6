<?php
/**
 * =====================================================================
 *  api_gakkiya.php — たくさん稼げ！楽器屋バイトの部屋と対戦の API（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON）: {"action": …}。人は席番号 0〜3 で表し、user_id は返さない
 *    ice → {iceServers} … 中継の接続情報（lib/turn.php の turn_ice）。中継が使えなければ空
 *    list → {rooms} / create {level} → {room} / leave {room} → {ok}
 *    state {room, hidden}・join {room}・start {room} → {phase, me, canStart, level, seats}（待機画面）
 *    sync {room, hidden, since, send:[{to, kind, body}]} → {phase, me, host, epoch, seed, level, age, names, away, msgs, result}（参加者だけ）
 *    result {room, money, since?} → sync と同じ返事
 *    watch {room} → {phase, host, epoch, seed, level, age, names, away, data, result}（観戦。部員ならだれでも）
 *    観戦者がいる間は sync の返事に watched が付き、ホストは watch に試合の状況を入れて送る
 *  エラー: {"error": "..."}（400 / 401 / 403 / 404 / 405 / 409 / 500）
 *  試合はホストの端末が進める。席・ホストの交代・結果の一致はサーバーで決める（lib/gakkiya.php）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/gakkiya.php';
require_once __DIR__ . '/lib/turn.php';

header('Content-Type: application/json; charset=utf-8');

$userId = (int)api_user()['user_id'];
session_write_close(); // 短い間隔で呼ばれるので、ほかの画面を待たせない

$body = api_body();
if (!is_array($body)) {
    fail(400, '送信内容が正しくありません');
}
$action = $body['action'] ?? null;
$roomId = is_int($body['room'] ?? null) ? $body['room'] : 0;
$now = (int)(microtime(true) * 1000);
$pdo = db();

/** エラーを返して終わる。トランザクション中なら取り消してから */
function gky_fail(int $status, string $message): never
{
    if (db()->inTransaction()) {
        db()->rollBack();
    }
    fail($status, $message);
}

/** sync と result の返事。$me = 呼んだ人の席 */
function gky_reply(PDO $pdo, int $roomId, array $s, array $players, int $me, int $since, int $userId, int $now): never
{
    if ($s['phase'] === 'wait') {
        api_ok(['phase' => 'wait']);
    }
    $msgs = [];
    if ($s['phase'] === 'play') {
        $st = $pdo->prepare('SELECT from_seat, kind, rev, body FROM gakkiya_signal WHERE room_id = ? AND to_seat = ? AND rev > ? ORDER BY rev');
        $st->execute([$roomId, $me, $since]);
        $msgs = array_map(static fn($r) => ['from' => (int)$r['from_seat'], 'kind' => $r['kind'], 'rev' => (int)$r['rev'], 'body' => $r['body']], $st->fetchAll());
    }
    $away = gky_away($players);
    $res = ['phase' => $s['phase'], 'me' => $me, 'host' => $s['host'], 'epoch' => $s['epoch'], 'seed' => $s['seed'], 'level' => $s['level'],
        'age' => $now - $s['start'], 'names' => $s['names'],
        'away' => array_map(static fn($name, $seat) => $name !== null && ($away[$seat] ?? true), $s['names'], array_keys($s['names'])),
        'msgs' => $msgs, 'result' => $s['result'] ?? null];
    if ($s['phase'] === 'play' && $me === $s['host']) {
        $st = $pdo->prepare('SELECT watched_at >= NOW() - INTERVAL 5 SECOND FROM gakkiya_room WHERE room_id = ?');
        $st->execute([$roomId]);
        $res['watched'] = (bool)$st->fetchColumn();
    }
    if ($s['phase'] === 'end') {
        $res['ranking'] = ranking_payload($pdo, 'gakkiya_month', 'gakkiya_month', '', $userId);
        $res += casino_abby_view($s, $userId);
    }
    api_ok($res);
}

try {
    if ($action === 'ice') {
        api_ok(['iceServers' => turn_ice($userId)]);
    }

    if ($action === 'list') {
        $st = $pdo->prepare('SELECT r.room_id, r.phase FROM gakkiya_room r JOIN gakkiya_player p ON p.room_id = r.room_id
            JOIN user_account u ON u.user_id = p.user_id
            WHERE r.phase IN (\'wait\', \'play\')
            GROUP BY r.room_id, r.phase
            HAVING SUM(p.last_seen >= NOW() - INTERVAL IF(r.phase = \'wait\', ' . versus_keep_sql() . ', ' . VERSUS_ALIVE_SEC . ') SECOND) > 0 OR (r.phase = \'play\' AND SUM(p.user_id = ?) > 0)
            ORDER BY r.phase = \'wait\' DESC, r.room_id DESC LIMIT 20');
        $st->execute([$userId]);
        $rooms = [];
        foreach ($st->fetchAll() as $r) {
            $rooms[(int)$r['room_id']] = ['id' => (int)$r['room_id'], 'phase' => $r['phase'], 'names' => [], 'mine' => false];
        }
        foreach ($rooms as $id => &$room) {
            foreach (gky_players($pdo, $id) as $p) {
                $room['names'][] = $p['name'];
                $room['mine'] = $room['mine'] || $p['user_id'] === $userId;
            }
        }
        unset($room);
        api_ok(['rooms' => array_values($rooms)]);
    }

    if ($action === 'create') {
        $level = $body['level'] ?? null;
        if (!is_string($level) || !isset(GKY_LEVELS[$level])) {
            gky_fail(400, '送信内容が正しくありません');
        }
        $pdo->exec('DELETE FROM gakkiya_room WHERE updated_at < NOW() - INTERVAL 1 DAY');
        gky_leave_waiting($pdo, $userId, 0);
        $pdo->beginTransaction();
        $pdo->prepare('INSERT INTO gakkiya_room (version, phase, state, updated_at) VALUES (1, \'wait\', ?, NOW())')
            ->execute([json_encode(['phase' => 'wait', 'level' => $level], JSON_THROW_ON_ERROR)]);
        $id = (int)$pdo->lastInsertId();
        $pdo->prepare('INSERT INTO gakkiya_player (room_id, user_id, seat, last_seen) VALUES (?, ?, 0, NOW())')->execute([$id, $userId]);
        $pdo->commit();
        api_detach(['room' => $id]);
        versus_recruit($pdo, 'gakkiya', $id, $userId);
        exit;
    }

    if ($action === 'watch') {
        $room = gky_room($pdo, $roomId, false) ?? gky_fail(404, '部屋が見つかりません');
        $s = $room['state'];
        if ($s['phase'] === 'wait') {
            api_ok(['phase' => 'wait']);
        }
        $pdo->prepare('UPDATE gakkiya_room SET watched_at = NOW() WHERE room_id = ? AND (watched_at IS NULL OR watched_at <= NOW() - INTERVAL 2 SECOND)')
            ->execute([$roomId]);
        $st = $pdo->prepare('SELECT watch_data FROM gakkiya_room WHERE room_id = ?');
        $st->execute([$roomId]);
        $away = gky_away(gky_players($pdo, $roomId));
        api_ok(['phase' => $s['phase'], 'host' => $s['host'], 'epoch' => $s['epoch'], 'seed' => $s['seed'], 'level' => $s['level'],
            'age' => $now - $s['start'], 'names' => $s['names'],
            'away' => array_map(static fn($name, $seat) => $name !== null && ($away[$seat] ?? true), $s['names'], array_keys($s['names'])),
            'data' => $st->fetchColumn() ?: null, 'result' => $s['result'] ?? null]);
    }

    if (!in_array($action, ['state', 'join', 'leave', 'start', 'sync', 'result', 'quit'], true)) {
        gky_fail(400, '送信内容が正しくありません');
    }
    $since = $body['since'] ?? ($action === 'result' ? 0 : null);
    if (in_array($action, ['sync', 'result'], true) && (!is_int($since) || $since < 0)) {
        gky_fail(400, '送信内容が正しくありません');
    }

    if ($action === 'state' || $action === 'sync') {
        // hidden = 画面を見ていない（通知を送る相手・ホストを任せない人）
        $hidden = (int)(($body['hidden'] ?? false) === true);
        $pdo->prepare('UPDATE gakkiya_player SET last_seen = NOW(), hidden = ?
            WHERE room_id = ? AND user_id = ? AND (last_seen <= NOW() - INTERVAL 1 SECOND OR hidden <> ?)')
            ->execute([$hidden, $roomId, $userId, $hidden]);
        $room = gky_room($pdo, $roomId, false) ?? gky_fail(404, '部屋が見つかりません');
        $players = gky_players($pdo, $roomId);
        if ($action === 'state') {
            api_ok(gky_view($room['state'], $players, $userId));
        }
        $me = array_column($players, 'seat', 'user_id')[$userId] ?? gky_fail(403, 'この対戦には参加していません');
        $send = $body['send'] ?? [];
        if ($room['state']['phase'] === 'play' && $send !== []) {
            $send = gky_send($send, array_keys(array_filter($room['state']['names'], 'is_string')), $me) ?? gky_fail(400, '送信内容が正しくありません');
            // 途中終了した人あての分は捨てる（席の行が無いので書けない）
            $seats = array_column($players, 'seat');
            $send = array_filter($send, static fn($m) => in_array($m[0], $seats, true));
            // 部屋の行をロックして順番に書く（小さい rev が後から確定すると、受け取る側が取りこぼす）
            $pdo->beginTransaction();
            gky_room($pdo, $roomId, true) ?? gky_fail(404, '部屋が見つかりません');
            $st = $pdo->prepare('INSERT INTO gakkiya_signal (room_id, from_seat, to_seat, kind, rev, body)
                VALUES (?, ?, ?, ?, CAST(UNIX_TIMESTAMP(NOW(6)) * 1000000 AS UNSIGNED), ?)
                ON DUPLICATE KEY UPDATE rev = GREATEST(rev + 1, VALUES(rev)), body = VALUES(body)');
            foreach ($send as [$to, $kind, $text]) {
                $st->execute([$roomId, $me, $to, $kind, $text]);
            }
            $pdo->commit();
        }
        $watch = $body['watch'] ?? null; // 観戦者に見せる状況。ホストだけが書ける
        if (is_string($watch) && strlen($watch) <= GKY_BODY_MAX && $room['state']['phase'] === 'play' && $me === $room['state']['host']) {
            $pdo->prepare('UPDATE gakkiya_room SET watch_data = ? WHERE room_id = ?')->execute([$watch, $roomId]);
        }
        // まずロックせずに調べ、終了かホストの交代があるときだけロックして読み直す
        if (gky_advance($room['state'], gky_away($players), $now) !== null) {
            $pdo->beginTransaction();
            $room = gky_room($pdo, $roomId, true) ?? gky_fail(404, '部屋が見つかりません');
            $players = gky_players($pdo, $roomId);
            $next = gky_advance($room['state'], gky_away($players), $now);
            if ($next !== null) {
                $room = gky_save($pdo, $roomId, $room, $next);
            }
            $pdo->commit();
        }
        gky_reply($pdo, $roomId, $room['state'], $players, $me, $since, $userId, $now);
    }

    $pdo->beginTransaction();
    $room = gky_room($pdo, $roomId, true) ?? gky_fail(404, '部屋が見つかりません');
    // result は画面を見ていなくても届くので、hidden は変えない
    $pdo->prepare('UPDATE gakkiya_player SET last_seen = NOW()' . ($action === 'result' ? '' : ', hidden = 0') . ' WHERE room_id = ? AND user_id = ?')
        ->execute([$roomId, $userId]);
    $players = gky_players($pdo, $roomId);
    $me = array_column($players, 'seat', 'user_id')[$userId] ?? null;
    $s = $room['state'];

    if ($action === 'join') {
        if ($me === null) {
            if ($s['phase'] !== 'wait') {
                gky_fail(409, '対戦は始まっています');
            }
            if (gky_starter($players) === null) {
                gky_fail(409, '募集は終了しています');
            }
            $seat = gky_free_seat(array_column($players, 'seat')) ?? gky_fail(409, '満員です');
            $pdo->prepare('INSERT INTO gakkiya_player (room_id, user_id, seat, last_seen) VALUES (?, ?, ?, NOW())')->execute([$roomId, $userId, $seat]);
            $room = gky_save($pdo, $roomId, $room, $s);
            $players = gky_players($pdo, $roomId);
            $pdo->commit();
            // 開始できる人が画面を見ていなければ知らせる
            versus_push('gakkiya', $roomId, array_values(array_intersect([gky_starter($players)], versus_away_users($players, $userId))), 'join',
                array_column($players, 'name', 'user_id')[$userId] . 'が入室しました');
            gky_leave_waiting($pdo, $userId, $roomId);
        } else {
            $pdo->commit();
        }
        api_ok(gky_view($room['state'], $players, $userId));
    }

    if ($me === null) {
        gky_fail(403, 'この対戦には参加していません');
    }

    if ($action === 'leave') {
        if ($s['phase'] !== 'wait') {
            gky_fail(400, '対戦中は退出できません');
        }
        gky_remove($pdo, $roomId, $room, $userId);
        $pdo->commit();
        api_ok(['ok' => true]);
    }

    if ($action === 'quit') {
        if ($s['phase'] !== 'play') {
            gky_fail(400, '今は終了できません');
        }
        // 参加者から外すと、席は CPU が代わり（離席と同じ）、報酬も勝利数も付かない
        gky_remove($pdo, $roomId, $room, $userId);
        $pdo->commit();
        api_ok(['ok' => true]);
    }

    if ($action === 'start') {
        if ($s['phase'] !== 'wait') {
            gky_fail(409, '対戦は始まっています');
        }
        if ($me !== gky_starter($players)) {
            gky_fail(403, '開始できません');
        }
        $here = array_values(array_filter($players, static fn($p) => $p['age'] <= $p['keep']));
        if (count($here) < 2) {
            gky_fail(409, '対戦相手がいません');
        }
        foreach (array_diff(array_column($players, 'user_id'), array_column($here, 'user_id')) as $uid) {
            $pdo->prepare('DELETE FROM gakkiya_player WHERE room_id = ? AND user_id = ?')->execute([$roomId, $uid]);
        }
        $room = gky_save($pdo, $roomId, $room, gky_start($s['level'], $here, $me, $now));
        $pdo->commit();
        versus_push('gakkiya', $roomId, versus_away_users($here, $userId), 'start', array_column($here, 'name', 'user_id')[$userId] . 'との対戦が始まりました');
        api_ok(gky_view($room['state'], $here, $userId));
    }

    // result
    $money = gky_money($body['money'] ?? null) ?? gky_fail(400, '送信内容が正しくありません');
    if ($s['phase'] === 'wait') {
        gky_fail(400, '対戦中ではありません');
    }
    if ($s['phase'] === 'play') {
        if ($now - $s['start'] < GKY_MIN_MS) {
            gky_fail(400, '対戦中です');
        }
        if (!isset($s['results'][$me])) { // 1席1回
            $s['results'][$me] = $money;
            $s['first'] ??= $now;
            $room = gky_save($pdo, $roomId, $room, gky_advance($s, gky_away($players), $now) ?? $s);
        }
    }
    $pdo->commit();
    gky_reply($pdo, $roomId, $room['state'], $players, $me, $since, $userId, $now);
} catch (Throwable $e) {
    gky_fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
