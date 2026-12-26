<?php
/**
 * =====================================================================
 *  lib/toon_room.php — スプラッシュトゥーンの通信対戦の部屋。上は判定（DB に触らない）、下は DB
 * =====================================================================
 *  試合は端末どうしが直接つながって進める。サーバーが持つのは、だれがどの席にいるか・試合の条件・つなぐための情報だけ。
 *  state = {host(user_id), level, stage, seed, match, seats[{seat, id, name, weapon, look}]}。seats は試合を始めたときの席順。
 * =====================================================================
 */
declare(strict_types=1);

require_once __DIR__ . '/toon.php';
require_once __DIR__ . '/versus.php'; // 対戦の通知と、待機を続ける秒数

const TOON_SEATS = 4;
const TOON_WEAPONS = ['guitar', 'bass', 'drum', 'keys'];         // assets/toon/sim.js の WEAPONS
const TOON_STAGES = ['fes', 'house', 'studio', 'campus'];        // assets/toon/stages.js の STAGES
const TOON_LOOKS = 10;                                           // assets/toon/settings.js の AVATARS の数
// これより長く通信がない人は外す。待機中は versus_keep_sql()（通知を受け取れる人は長く残す）。対戦中は、別のアプリを少し見ても戻れるように長い
const TOON_WATCH_BYTES = 30000; // 観戦者に見せる状況の上限
const TOON_ALIVE_SEC = ['play' => 60];
const TOON_SIGNAL_BYTES = 16384;
const TOON_SIGNAL_MAX = 100;                                     // 1人が受け取らずにためられる件数

/** 空いている席。人の少ないチームから埋める。満席なら null */
function toon_free_seat(array $taken): ?int
{
    $first = count(array_filter($taken, static fn($s) => $s < 2));
    $order = $first <= count($taken) - $first ? [0, 1, 2, 3] : [2, 3, 0, 1];
    return array_values(array_diff($order, $taken))[0] ?? null;
}

/** 部屋を仕切る人。いなくなっていたら席の順で次の人。$players は席順 */
function toon_host(int $host, array $players): int
{
    $ids = array_column($players, 'user_id');
    return in_array($host, $ids, true) ? $host : $ids[0];
}

/** 試合を始めた state。会場は前と違うものから選ぶ */
function toon_start(array $s, array $players): array
{
    $stages = array_values(array_diff(TOON_STAGES, [$s['stage']]));
    return ['stage' => $stages[random_int(0, count($stages) - 1)], 'seed' => random_int(1, 2147483647), 'match' => $s['match'] + 1,
        'seats' => array_map(static fn($p) => ['seat' => $p['seat'], 'id' => $p['peer'], 'name' => $p['name'], 'weapon' => $p['weapon'], 'look' => $p['look']], $players)] + $s;
}

/** 通信対戦の勝ちを受け付けて [点数, 次の state]。受け付けないときは null。
 *  勝ったチームは端末が知らせるので、1試合につき先に届いた1チームだけ、1人1回まで。相手チームに人がいれば「つよい」と同じ点数
 *  shortcut: 時間を待って嘘の勝ちを送る人は防げない（CPU 戦と同じ）。問題になったら、両チームの結果がそろうのを待つ */
function toon_win(array $s, string $peer, float $now): ?array
{
    $seat = array_column($s['seats'], 'seat', 'id')[$peer] ?? null;
    if ($seat === null || !isset($s['at']) || $now - $s['at'] < TOON_SECONDS || in_array($seat, $s['paid'], true)) {
        return null;
    }
    $team = intdiv($seat, 2);
    if (($s['won'] ?? $team) !== $team) {
        return null;
    }
    $versus = array_filter($s['seats'], static fn($p) => intdiv($p['seat'], 2) !== $team);
    return [TOON_POINTS[$versus ? 'hard' : $s['cpu']], ['won' => $team, 'paid' => [...$s['paid'], $seat]] + $s];
}

/** 画面に返す内容。user_id は返さない */
function toon_room_view(int $roomId, string $phase, array $s, array $players, int $userId, array $inbox): array
{
    $peers = array_column($players, 'peer', 'user_id');
    return ['id' => (string)$roomId, 'me' => $peers[$userId], 'host' => $peers[$s['host']], 'phase' => $phase, 'match' => $s['match'],
        'level' => $s['level'], 'stage' => $s['stage'], 'seed' => $s['seed'], 'seats' => $s['seats'],
        'players' => array_map(static fn($p) => ['id' => $p['peer'], 'seat' => $p['seat'], 'name' => $p['name'], 'weapon' => $p['weapon']], $players),
        'inbox' => $inbox];
}

/* ---------- DB ---------- */

/** 部屋をロックして読む。[phase, state]。無ければ null */
function toon_room_lock(PDO $pdo, int $roomId): ?array
{
    $st = $pdo->prepare('SELECT phase, state FROM toon_room WHERE room_id = ? FOR UPDATE');
    $st->execute([$roomId]);
    $r = $st->fetch();
    return $r ? [(string)$r['phase'], json_decode((string)$r['state'], true, 16, JSON_THROW_ON_ERROR)] : null;
}

function toon_room_save(PDO $pdo, int $roomId, string $phase, array $s): void
{
    $pdo->prepare('UPDATE toon_room SET phase = ?, state = ?, updated_at = NOW() WHERE room_id = ?')
        ->execute([$phase, json_encode($s, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), $roomId]);
}

/** 部屋にいる人（席順）。名前は名義、なければ本名 */
function toon_room_players(PDO $pdo, int $roomId): array
{
    $st = $pdo->prepare('SELECT p.user_id, p.peer, p.seat, p.weapon, p.look, p.hidden, TIMESTAMPDIFF(SECOND, p.last_seen, NOW()) AS age, ' . ranking_name_cols() . '
        FROM toon_player p JOIN user_account u ON u.user_id = p.user_id WHERE p.room_id = ? ORDER BY p.seat');
    $st->execute([$roomId]);
    return array_map(static fn($p) => ['user_id' => (int)$p['user_id'], 'peer' => (string)$p['peer'], 'seat' => (int)$p['seat'],
        'weapon' => (string)$p['weapon'], 'look' => (int)$p['look'], 'hidden' => (bool)$p['hidden'], 'age' => (int)$p['age'], 'name' => (string)$p['name']], $st->fetchAll());
}

function toon_player_add(PDO $pdo, int $roomId, int $userId, string $peer, int $seat, string $weapon, int $look): void
{
    $pdo->prepare('INSERT INTO toon_player (room_id, user_id, peer, seat, weapon, look, last_seen) VALUES (?, ?, ?, ?, ?, ?, NOW())')
        ->execute([$roomId, $userId, $peer, $seat, $weapon, $look]);
}

/** 自分宛ての情報を受け取って消す */
function toon_inbox(PDO $pdo, int $roomId, int $userId): array
{
    $st = $pdo->prepare('SELECT s.signal_id, s.body, p.peer FROM toon_signal s JOIN toon_player p ON p.room_id = s.room_id AND p.user_id = s.from_user
        WHERE s.room_id = ? AND s.to_user = ? ORDER BY s.signal_id');
    $st->execute([$roomId, $userId]);
    $rows = $st->fetchAll();
    if ($rows) {
        $pdo->prepare('DELETE FROM toon_signal WHERE room_id = ? AND to_user = ? AND signal_id <= ?')->execute([$roomId, $userId, end($rows)['signal_id']]);
    }
    return array_map(static fn($r) => ['from' => (string)$r['peer'], 'data' => json_decode((string)$r['body'])], $rows);
}

/** 今ある部屋。待機中を上に出す */
function toon_room_list(PDO $pdo): array
{
    $rows = $pdo->query('SELECT r.room_id, r.phase, r.state, p.user_id, ' . ranking_name_cols() . '
        FROM toon_room r JOIN toon_player p ON p.room_id = r.room_id JOIN user_account u ON u.user_id = p.user_id
        WHERE p.last_seen >= NOW() - INTERVAL IF(r.phase = \'wait\', ' . versus_keep_sql() . ', ' . TOON_ALIVE_SEC['play'] . ') SECOND
        ORDER BY r.phase = \'wait\' DESC, r.room_id DESC, p.seat LIMIT 80')->fetchAll();
    $rooms = [];
    foreach ($rows as $r) {
        $id = (string)$r['room_id'];
        $rooms[$id] ??= ['id' => $id, 'host' => (string)$r['name'], 'count' => 0, 'open' => $r['phase'] === 'wait', 'playing' => $r['phase'] === 'play'];
        if (json_decode((string)$r['state'], true)['host'] === (int)$r['user_id']) {
            $rooms[$id]['host'] = (string)$r['name'];
        }
        $rooms[$id]['count']++;
    }
    return array_values(array_map(static fn($r) => ['open' => $r['open'] && $r['count'] < TOON_SEATS] + $r, $rooms));
}
