<?php
/**
 * =====================================================================
 *  api_daifugo.php — 大富豪の部屋と対戦の API（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON）: {"action": "list" | "create" | "join" | "leave" | "start" | "state" | "swap" | "play" | "give" | "bomb" | "pass" | "again" | "quit", …}
 *    create {games, rules, solo} → {room}（solo は待機せず CPU 3人と開始し、募集の通知も出さない） / leave {room} → {ok}（待機中） / quit {room} → {ok}（対戦中。席は CPU が引き継ぐ） / list → {rooms} / ほかは state と同じ返事
 *    state {room, v, hidden}: v が今の version と同じなら {v, left, away} だけ（wait の部屋はいつもすべて返す）
 *  エラー: {"error": "..."}（400 / 401 / 403 / 404 / 405 / 409 / 500）
 *  判定はすべてサーバーでする（lib/daifugo.php）。他人の手札は返さない。
 *  手番の時間切れと CPU は、state が届いたときに1手ずつ進める。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/daifugo.php';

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
function dfg_fail(int $status, string $message): never
{
    if (db()->inTransaction()) {
        db()->rollBack();
    }
    fail($status, $message);
}

/** 返事を作る。$room = ['v' => …, 'state' => …] */
function dfg_reply(PDO $pdo, int $roomId, array $room, array $players, int $userId, int $now, bool $peek = false): never
{
    $res = ['v' => $room['v'], 'id' => $roomId] + dfg_view($room['state'], $players, $userId, $now, $peek);
    if ($res['member'] && $res['phase'] === 'end') {
        $res['ranking'] = ranking_payload($pdo, 'daifugo_month', 'daifugo_month', '', $userId);
    }
    api_ok($res);
}

try {
    if ($action === 'list') {
        $rows = $pdo->query('SELECT r.room_id, r.state FROM daifugo_room r JOIN daifugo_player p ON p.room_id = r.room_id
            JOIN user_account u ON u.user_id = p.user_id
            WHERE r.phase = \'wait\'
            GROUP BY r.room_id, r.state
            HAVING COUNT(*) < 4 AND SUM(p.last_seen >= NOW() - INTERVAL ' . versus_keep_sql() . ' SECOND) > 0
            ORDER BY r.room_id DESC LIMIT 20')->fetchAll();
        $rooms = [];
        foreach ($rows as $r) {
            $players = dfg_players($pdo, (int)$r['room_id']);
            $state = json_decode($r['state'], true);
            $host = array_column($players, 'name', 'user_id')[dfg_host($players)] ?? '';
            $rooms[] = ['id' => (int)$r['room_id'], 'host' => $host, 'count' => count($players), 'games' => $state['games'], 'rules' => $state['rules']];
        }
        // 対戦中の部屋は観戦できる
        $rows = $pdo->query('SELECT r.room_id, r.state FROM daifugo_room r
            WHERE r.phase NOT IN (\'wait\', \'end\') AND EXISTS (SELECT 1 FROM daifugo_player p
                WHERE p.room_id = r.room_id AND p.last_seen >= NOW() - INTERVAL ' . VERSUS_ALIVE_SEC . ' SECOND)
            ORDER BY r.room_id DESC LIMIT 20')->fetchAll();
        foreach ($rows as $r) {
            $players = dfg_players($pdo, (int)$r['room_id']);
            $state = json_decode($r['state'], true);
            $rooms[] = ['id' => (int)$r['room_id'], 'host' => implode('・', array_column($players, 'name')), 'count' => count($players),
                'games' => $state['games'], 'rules' => $state['rules'], 'playing' => true, 'mine' => in_array($userId, array_column($players, 'user_id'), true)];
        }
        api_ok(['rooms' => $rooms]);
    }

    if ($action === 'create') {
        $games = $body['games'] ?? null;
        $in = is_array($body['rules'] ?? null) ? $body['rules'] : [];
        $rules = [];
        foreach (DFG_RULES as $key => $_) {
            $on = array_key_exists($key, $in) ? $in[$key] : false; // 古い画面は新しいルールを送らない
            if (!is_bool($on)) {
                dfg_fail(400, '送信内容が正しくありません');
            }
            $rules[$key] = $on;
        }
        $rules['kaidankaku'] = $rules['kaidankaku'] && $rules['kaidan'];
        if (!in_array($games, DFG_GAMES, true)) {
            dfg_fail(400, '送信内容が正しくありません');
        }
        $solo = $body['solo'] ?? false;
        if (!is_bool($solo)) {
            dfg_fail(400, '送信内容が正しくありません');
        }
        $pdo->exec('DELETE FROM daifugo_room WHERE updated_at < NOW() - INTERVAL 1 DAY');
        // ロックする前の読み取りはトランザクションの外で（中で読むと、そのあとも古い内容が見える）
        $st = $pdo->prepare('SELECT p.room_id FROM daifugo_player p JOIN daifugo_room r ON r.room_id = p.room_id
            WHERE p.user_id = ? AND r.phase = \'wait\' ORDER BY p.room_id');
        $st->execute([$userId]);
        $old = $st->fetchAll(PDO::FETCH_COLUMN);
        $pdo->beginTransaction();
        foreach ($old as $id) {
            $room = dfg_room($pdo, (int)$id, true);
            if ($room !== null && $room['state']['phase'] === 'wait') {
                dfg_remove($pdo, (int)$id, $room, $userId);
            }
        }
        $state = $solo
            ? dfg_start([$userId, null, null, null], $games, $rules, $now)
            : ['phase' => 'wait', 'games' => $games, 'rules' => $rules];
        $pdo->prepare('INSERT INTO daifugo_room (version, phase, state, updated_at) VALUES (1, ?, ?, NOW())')
            ->execute([$state['phase'], json_encode($state, JSON_THROW_ON_ERROR)]);
        $id = (int)$pdo->lastInsertId();
        $pdo->prepare('INSERT INTO daifugo_player (room_id, user_id, seat, last_seen) VALUES (?, ?, 0, NOW())')->execute([$id, $userId]);
        $pdo->commit();
        api_detach(['room' => $id]);
        if (!$solo) {
            versus_recruit($pdo, 'daifugo', $id, $userId);
        }
        exit;
    }

    if (!in_array($action, ['join', 'leave', 'start', 'state', 'swap', 'play', 'give', 'bomb', 'pass', 'again', 'quit'], true)) {
        dfg_fail(400, '送信内容が正しくありません');
    }

    // hidden = 待機の画面を見ていない（通知を送る相手）。state 以外の操作は画面を見ている
    $hidden = (int)($action === 'state' && ($body['hidden'] ?? false) === true);
    $touch = $pdo->prepare('UPDATE daifugo_player SET last_seen = NOW(), hidden = ?
        WHERE room_id = ? AND user_id = ? AND (last_seen <= NOW() - INTERVAL 5 SECOND OR hidden <> ?)');

    if ($action === 'state') {
        $room = dfg_room($pdo, $roomId, false) ?? dfg_fail(404, '部屋が見つかりません');
        $players = dfg_players($pdo, $roomId);
        $member = in_array($userId, array_column($players, 'user_id'), true);
        // まずロックせずに調べ、進める手番が来ていたときだけロックして1手進める
        if ($member && $room['state']['phase'] !== 'wait' && dfg_step($room['state'], $now, dfg_away($room['state'], $players)) !== null) {
            $pdo->beginTransaction();
            $room = dfg_room($pdo, $roomId, true) ?? dfg_fail(404, '部屋が見つかりません');
            $players = dfg_players($pdo, $roomId);
            $next = $room['state']['phase'] === 'wait' ? null : dfg_step($room['state'], $now, dfg_away($room['state'], $players));
            if ($next !== null) {
                $room = ['v' => dfg_save($pdo, $roomId, $room, $next), 'state' => $next];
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
        // wait はホストが version を変えずに交代するので、いつもすべて返す
        if ($member && $room['state']['phase'] !== 'wait' && ($body['v'] ?? null) === $room['v']) {
            $s = $room['state'];
            $away = dfg_away($s, $players);
            [$left] = dfg_clock($s, $away, array_search($userId, $s['seats'], true), $now);
            api_ok(['v' => $room['v'], 'left' => $left, 'away' => $away]);
        }
        dfg_reply($pdo, $roomId, $room, $players, $userId, $now, ($body['peek'] ?? false) === true);
    }

    $cards = $body['cards'] ?? [];
    if (in_array($action, ['swap', 'play', 'give', 'bomb'], true) && (!is_array($cards) || !$cards || count($cards) > 54
        || array_filter($cards, static fn($c) => !is_int($c) || $c < 0 || $c > 53) || count(array_unique($cards)) !== count($cards))) {
        dfg_fail(400, '送信内容が正しくありません');
    }

    $pdo->beginTransaction();
    $room = dfg_room($pdo, $roomId, true) ?? dfg_fail(404, '部屋が見つかりません');
    $touch->execute([$hidden, $roomId, $userId, $hidden]);
    $players = dfg_players($pdo, $roomId);
    $member = in_array($userId, array_column($players, 'user_id'), true);
    $s = $room['state'];
    $notify = null; // [相手, kind, 本文]。commit のあとに送る

    if ($action === 'leave') {
        if ($s['phase'] !== 'wait') {
            dfg_fail(400, '対戦中は退出できません');
        }
        dfg_remove($pdo, $roomId, $room, $userId);
        $pdo->commit();
        api_ok(['ok' => true]);
    }

    if ($action === 'quit') {
        $seat = in_array($s['phase'], ['wait', 'end'], true) ? false : array_search($userId, $s['seats'], true);
        if ($seat === false) {
            dfg_fail(400, '今は終了できません');
        }
        $next = dfg_quit($s, $seat, $now);
        if (array_filter($next['seats'], static fn($u) => $u !== null)) {
            $pdo->prepare('DELETE FROM daifugo_player WHERE room_id = ? AND user_id = ?')->execute([$roomId, $userId]);
            dfg_save($pdo, $roomId, $room, $next);
        } else {
            $pdo->prepare('DELETE FROM daifugo_room WHERE room_id = ?')->execute([$roomId]); // 残りが CPU だけなら部屋を閉じる
        }
        $pdo->commit();
        api_ok(['ok' => true]);
    }

    if ($action === 'join') {
        if (!$member) {
            if ($s['phase'] !== 'wait') {
                dfg_fail(409, '対戦は始まっています');
            }
            $free = array_diff([0, 1, 2, 3], array_column($players, 'seat'));
            if (!$free) {
                dfg_fail(409, '満員です');
            }
            $pdo->prepare('INSERT INTO daifugo_player (room_id, user_id, seat, last_seen) VALUES (?, ?, ?, NOW())')
                ->execute([$roomId, $userId, min($free)]);
            $room['v'] = dfg_save($pdo, $roomId, $room, $s);
            // ホストが画面を見ていなければ知らせる
            $name = array_column(dfg_players($pdo, $roomId), 'name', 'user_id')[$userId];
            $notify = [array_values(array_intersect([dfg_host($players)], versus_away_users($players, $userId))), 'join', $name . 'が入室しました'];
        }
    } elseif (!$member) {
        dfg_fail(403, 'この対戦には参加していません');
    } elseif ($action === 'start') {
        if ($s['phase'] !== 'wait') {
            dfg_fail(400, '対戦は始まっています');
        }
        if (dfg_host($players) !== $userId) {
            dfg_fail(400, '今は開始できません');
        }
        $uids = [];
        $kept = [];
        $del = $pdo->prepare('DELETE FROM daifugo_player WHERE room_id = ? AND user_id = ?');
        $move = $pdo->prepare('UPDATE daifugo_player SET seat = ? WHERE room_id = ? AND user_id = ?');
        foreach ($players as $p) {
            if ($p['age'] > $p['keep'] && $p['user_id'] !== $userId) {
                $del->execute([$roomId, $p['user_id']]);
            } else {
                $move->execute([count($uids), $roomId, $p['user_id']]); // 席順に前へ詰めるので重ならない
                $uids[] = $p['user_id'];
                $kept[] = $p;
            }
        }
        $notify = [versus_away_users($kept, $userId), 'start', '対戦が始まりました'];
        $next = dfg_start(array_pad($uids, 4, null), $s['games'], $s['rules'], $now);
        $room = ['v' => dfg_save($pdo, $roomId, $room, $next), 'state' => $next];
    } elseif ($action === 'again') {
        if ($s['phase'] !== 'end') {
            dfg_fail(400, '対戦は終わっていません');
        }
        $next = ['phase' => 'wait', 'games' => $s['games'], 'rules' => $s['rules']];
        $room = ['v' => dfg_save($pdo, $roomId, $room, $next), 'state' => $next];
    } else { // swap / play / give / bomb / pass
        $seat = $s['phase'] === 'wait' ? false : array_search($userId, $s['seats'], true);
        $next = $seat === false ? '自分の番ではありません' : dfg_act($s, $seat, $action, $action === 'pass' ? [] : $cards, $now, ($body['stairs'] ?? false) === true);
        if (is_string($next)) {
            dfg_fail(400, $next);
        }
        $room = ['v' => dfg_save($pdo, $roomId, $room, $next), 'state' => $next];
    }
    $players = dfg_players($pdo, $roomId);
    $pdo->commit();
    if ($notify !== null) {
        versus_push('daifugo', $roomId, ...$notify);
    }
    dfg_reply($pdo, $roomId, $room, $players, $userId, $now);
} catch (Throwable $e) {
    dfg_fail(500, config('debug') ? $e->getMessage() : '処理できませんでした');
}
