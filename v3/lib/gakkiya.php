<?php
/**
 * =====================================================================
 *  lib/gakkiya.php — たくさん稼げ！楽器屋バイトの対戦。上は判定（DB に触らない）、下は DB
 * =====================================================================
 *  state: wait = {phase, level}。play = {phase, level, seed, start(ms), host(席), epoch, names[席], results[席 => money], first(ms|null)}。
 *  end は play + result{money, winners, counted}。試合はホストの端末が進め、サーバーは席・ホスト・結果だけを決める。
 * =====================================================================
 */
declare(strict_types=1);

require_once __DIR__ . '/versus.php';
require_once __DIR__ . '/casino.php';

const GKY_SEATS = 4;
const GKY_LEVELS = ['easy' => 'よわい', 'normal' => 'ふつう', 'hard' => 'つよい'];
const GKY_AWAY_SEC = 5;          // これより長く通信がなければ離席
const GKY_MIN_MS = 120000;       // 開始からこの時間がたつまで結果を受けない
const GKY_RESULT_WAIT_MS = 10000; // 最初の結果からこれだけ待っても一致しなければ記録しない
const GKY_MAX_MS = 300000;       // 開始からこれだけたったら記録せず終える
const GKY_SEND_MAX = 6;
const GKY_BODY_MAX = 8000;       // バイト
const GKY_ABBY = [3000, 2000, 1000, 500]; // 金額の順位ごとのアビー

/** 空いている最小の席。満席なら null */
function gky_free_seat(array $taken): ?int
{
    $free = array_diff(range(0, GKY_SEATS - 1), $taken);
    return $free ? min($free) : null;
}

/** [席 => 離れているか]。$players = gky_players() の戻り値 */
function gky_away(array $players): array
{
    $away = [];
    foreach ($players as $p) {
        $away[$p['seat']] = $p['hidden'] || $p['age'] > GKY_AWAY_SEC;
    }
    return $away;
}

/** 次のホストの席。今のホストが離れていて、離れていない人がいれば、そのうち最小の席 */
function gky_host(int $host, array $away): int
{
    $here = array_keys($away, false, true);
    return ($away[$host] ?? true) && $here ? min($here) : $host;
}

/** 4席分の金額。整数（0〜1000000）4つの並びでなければ null */
function gky_money(mixed $raw): ?array
{
    if (!is_array($raw) || !array_is_list($raw) || count($raw) !== GKY_SEATS) {
        return null;
    }
    foreach ($raw as $n) {
        if (!is_int($n) || $n < 0 || $n > 1000000) {
            return null;
        }
    }
    return $raw;
}

/** 送る内容を調べる。$seats = 参加者の席。[[to, kind, body], …]、正しくなければ null */
function gky_send(mixed $raw, array $seats, int $me): ?array
{
    if (!is_array($raw) || !array_is_list($raw) || count($raw) > GKY_SEND_MAX) {
        return null;
    }
    $out = [];
    foreach ($raw as $m) {
        $to = $m['to'] ?? null;
        $kind = $m['kind'] ?? null;
        $body = $m['body'] ?? null;
        if (!is_int($to) || $to === $me || !in_array($to, $seats, true) || !in_array($kind, ['sdp', 'data'], true)
            || !is_string($body) || strlen($body) > GKY_BODY_MAX) {
            return null;
        }
        $out[] = [$to, $kind, $body];
    }
    return $out;
}

/**
 * 終了の判定。続けるなら null、終わるなら state.result。
 * $results = [席 => money]、$away = [参加者の席 => 離れているか]、$firstAge = 最初の結果からの ms（無ければ null）
 */
function gky_judge(array $results, array $away, int $elapsed, ?int $firstAge): ?array
{
    $seen = [];
    foreach ($results as $money) {
        $key = implode(',', $money);
        if (isset($seen[$key])) {
            return ['money' => $money, 'winners' => array_keys($money, max($money), true), 'counted' => true];
        }
        $seen[$key] = true;
    }
    // 1件だけでは「一致しない」と言えないので、相手が離れていても10秒は待つ
    $allSent = count($results) >= 2 && !array_diff_key(array_filter($away, static fn($a) => !$a), $results);
    if ($allSent || ($firstAge !== null && $firstAge >= GKY_RESULT_WAIT_MS) || $elapsed >= GKY_MAX_MS) {
        return ['money' => null, 'winners' => [], 'counted' => false];
    }
    return null;
}

/** 終了かホストの交代があれば、変わった state を返す。何もなければ null */
function gky_advance(array $s, array $away, int $now): ?array
{
    if ($s['phase'] !== 'play') {
        return null;
    }
    $result = gky_judge($s['results'], $away, $now - $s['start'], $s['first'] === null ? null : $now - $s['first']);
    if ($result !== null) {
        return ['phase' => 'end', 'result' => $result] + $s;
    }
    $host = gky_host($s['host'], $away);
    return $host === $s['host'] ? null : ['host' => $host, 'epoch' => $s['epoch'] + 1] + $s;
}

/** 開始した state。$players = 開始する参加者 */
function gky_start(string $level, array $players, int $host, int $now): array
{
    $names = array_fill(0, GKY_SEATS, null);
    foreach ($players as $p) {
        $names[$p['seat']] = $p['name'];
    }
    return ['phase' => 'play', 'level' => $level, 'seed' => random_int(1, 2147483647), 'start' => $now,
        'host' => $host, 'epoch' => 1, 'names' => $names, 'results' => [], 'first' => null];
}

/** 開始できる人の席。通信が途切れていない人のうち最小の席（いなければ null） */
function gky_starter(array $players): ?int
{
    $seats = array_column(array_filter($players, static fn($p) => $p['age'] <= $p['keep']), 'seat');
    return $seats ? min($seats) : null;
}

/** 待機画面に返す内容。user_id は返さない */
function gky_view(array $s, array $players, int $userId): array
{
    $seats = array_fill(0, GKY_SEATS, null);
    $away = gky_away($players);
    $me = null;
    foreach ($players as $p) {
        $mine = $p['user_id'] === $userId;
        $seats[$p['seat']] = ['name' => $p['name'], 'away' => $away[$p['seat']], 'me' => $mine];
        $me = $mine ? $p['seat'] : $me;
    }
    return ['phase' => $s['phase'], 'me' => $me, 'canStart' => $s['phase'] === 'wait' && $me !== null && $me === gky_starter($players),
        'level' => $s['level'], 'seats' => $seats] + casino_abby_view($s, $userId);
}

/* ---------------------------------------------------------------------
 *  ここから DB
 * ------------------------------------------------------------------- */

/** 部屋の参加者を席順に。age = 最後に通信してからの秒数 */
function gky_players(PDO $pdo, int $roomId): array
{
    $st = $pdo->prepare('SELECT p.user_id, p.seat, TIMESTAMPDIFF(SECOND, p.last_seen, NOW()) AS age, p.hidden, ' . versus_keep_sql() . ' AS keep, ' . ranking_name_cols() . '
        FROM gakkiya_player p JOIN user_account u ON u.user_id = p.user_id WHERE p.room_id = ? ORDER BY p.seat');
    $st->execute([$roomId]);
    return array_map(static fn($r) => ['user_id' => (int)$r['user_id'], 'seat' => (int)$r['seat'], 'age' => (int)$r['age'],
        'name' => (string)$r['name'], 'hidden' => (bool)$r['hidden'], 'keep' => (int)$r['keep']], $st->fetchAll());
}

/** 部屋の行。$lock なら FOR UPDATE（書くときは必ず最初に部屋の行をロックする）。無ければ null */
function gky_room(PDO $pdo, int $roomId, bool $lock): ?array
{
    $st = $pdo->prepare('SELECT version, state FROM gakkiya_room WHERE room_id = ?' . ($lock ? ' FOR UPDATE' : ''));
    $st->execute([$roomId]);
    $row = $st->fetch();
    return $row ? ['v' => (int)$row['version'], 'state' => json_decode($row['state'], true, 512, JSON_THROW_ON_ERROR)] : null;
}

/** ロックした部屋を書き戻して、新しい部屋を返す。終了したときだけ勝利数を入れて接続情報を消す（1回だけ） */
function gky_save(PDO $pdo, int $roomId, array $room, array $state): array
{
    $v = $room['v'] + 1;
    $ended = $state['phase'] === 'end' && $room['state']['phase'] !== 'end';
    if ($ended && $state['result']['counted']) {
        $money = $state['result']['money'];
        $amounts = [];
        foreach (gky_players($pdo, $roomId) as $p) {
            $mine = $money[$p['seat']];
            $rank = count(array_filter($money, static fn($n) => $n > $mine));
            // GKY_ABBY の比のまま、平均がその強さの casino_typical になる額にする
            $amounts[$p['user_id']] = (int)round(GKY_ABBY[$rank] * casino_typical('gakkiya', $state['level']) * count(GKY_ABBY) / array_sum(GKY_ABBY));
        }
        $state['abby'] = casino_reward_many($pdo, 'gakkiya', $amounts);
        play_log($pdo, 'gakkiya', $state['level'], (microtime(true) * 1000 - $state['start']) / 1000);
    }
    $pdo->prepare('UPDATE gakkiya_room SET version = ?, phase = ?, state = ?, updated_at = NOW() WHERE room_id = ?')
        ->execute([$v, $state['phase'], json_encode($state, JSON_THROW_ON_ERROR), $roomId]);
    if ($ended) {
        // 対戦中にアカウントが消えた人は飛ばす（SELECT が0行になる）
        $st = $pdo->prepare('INSERT INTO gakkiya_month (user_id, month_start, score, updated_at)
            SELECT user_id, ?, 1, NOW() FROM user_account WHERE user_id = ?
            ON DUPLICATE KEY UPDATE score = gakkiya_month.score + 1, updated_at = VALUES(updated_at)');
        foreach (gky_players($pdo, $roomId) as $p) {
            if (in_array($p['seat'], $state['result']['winners'], true)) {
                $st->execute([ranking_month_start(), $p['user_id']]);
            }
        }
        $pdo->prepare('DELETE FROM gakkiya_signal WHERE room_id = ?')->execute([$roomId]);
    }
    return ['v' => $v, 'state' => $state];
}

/** ロックした部屋から参加者を外す。空になった部屋は消す */
function gky_remove(PDO $pdo, int $roomId, array $room, int $userId): void
{
    $pdo->prepare('DELETE FROM gakkiya_player WHERE room_id = ? AND user_id = ?')->execute([$roomId, $userId]);
    if (gky_players($pdo, $roomId)) {
        gky_save($pdo, $roomId, $room, $room['state']);
    } else {
        $pdo->prepare('DELETE FROM gakkiya_room WHERE room_id = ?')->execute([$roomId]);
    }
}

/** $except 以外の募集中の部屋から退出する。1部屋ずつのトランザクションにして、ロックを同時に2つ持たない */
function gky_leave_waiting(PDO $pdo, int $userId, int $except): void
{
    $st = $pdo->prepare('SELECT p.room_id FROM gakkiya_player p JOIN gakkiya_room r ON r.room_id = p.room_id
        WHERE p.user_id = ? AND r.phase = \'wait\' AND r.room_id <> ?');
    $st->execute([$userId, $except]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $id) {
        $pdo->beginTransaction();
        $room = gky_room($pdo, (int)$id, true);
        if (($room['state']['phase'] ?? null) === 'wait') {
            gky_remove($pdo, (int)$id, $room, $userId);
        }
        $pdo->commit();
    }
}
