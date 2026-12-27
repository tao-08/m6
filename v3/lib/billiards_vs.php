<?php
/**
 * =====================================================================
 *  lib/billiards_vs.php — 部員どうしのビリヤード。上はルール（DB に触らない）、下は DB
 * =====================================================================
 *  state: wait = {phase}。play = {phase, seats:{1,2}, bl_new_game() の形, at, start, shot, active}。end は play + result。
 *  球の動きと反則は lib/billiards.php。
 * =====================================================================
 */
declare(strict_types=1);

require_once __DIR__ . '/billiards.php';
require_once __DIR__ . '/versus.php';
require_once __DIR__ . '/casino.php';

const BLV_HUMAN_MS = 60000;
const BLV_AWAY_MS = 5000;
const BLV_AWAY_SEC = 15;  // これより長く通信がなければ離席
const BLV_ALIVE_SEC = 30; // これより長く通信がない人しかいない部屋は一覧に出さない

/** 先にブレイクする人は抽選 */
function blv_start(array $userIds, int $now, int $guide = 0): array
{
    if (random_int(0, 1)) {
        $userIds = array_reverse($userIds);
    }
    return ['phase' => 'play', 'seats' => [1 => $userIds[0], 2 => $userIds[1]]] + bl_new_game() + ['at' => $now, 'start' => $now, 'shot' => null, 'active' => 0, 'guide' => $guide];
}

/** 終局。9番を落とした勝ちは、打数が少ないほど多い。降参の報酬は打数に比例（始めてすぐの降参で満額にならないように） */
function blv_finish(array $s, int $winner, string $reason): array
{
    $full = casino_typical('billiards', 2);
    $s['phase'] = 'end';
    $s['over'] = true;
    $s['winner'] = $winner;
    $s['result'] = ['winner' => $winner, 'reason' => $reason,
        'reward' => $reason === 'nine' ? casino_billiards_pt(2, $s['strokes'][$winner]) : min($full, (int)round($full * max(1, $s['n']) / 20))];
    return $s;
}

/** 手番の側が打つ（$shot = bl_shot_input() の戻り値） */
function blv_shot(array $s, array $shot, int $now): array
{
    [$s, $played] = bl_apply($s, $shot);
    $s['shot'] = ['n' => $s['n']] + $played;
    $s['active'] += min(PLAY_IDLE_SEC * 1000, max(0, $now - $s['at']));
    // 球が止まるまでは、次の人の持ち時間を減らさない
    $s['at'] = $now + intdiv(count($played['frames']) * 1000, BL_FPS);
    return $s['over'] ? blv_finish($s, $s['winner'], 'nine') : $s;
}

/** 今の手番の制限時間。$away = [1 => 離れているか, 2 => …] */
function blv_limit(array $s, array $away): int
{
    $limit = $away[$s['turn']] ? BLV_AWAY_MS : BLV_HUMAN_MS;
    return max($limit, $s['start'] + VERSUS_GRACE_MS - $s['at']);
}

/** 時間切れなら、相手の番（手球を自由に置ける）にした状態を返す。まだなら null。2人とも離れていれば時間を計り直す */
function blv_step(array $s, int $now, array $away): ?array
{
    if ($s['phase'] !== 'play') {
        return null;
    }
    if ($away[1] && $away[2]) {
        return ['at' => $now] + $s;
    }
    if ($now - $s['at'] < blv_limit($s, $away)) {
        return null;
    }
    $s['turn'] = 3 - $s['turn'];
    $s['hand'] = $s['hand'] === BL_HAND_HEAD ? BL_HAND_HEAD : BL_HAND_ANY;
    $s['foul'] = true;
    $s['n']++;
    $s['shot'] = null;
    $s['at'] = $now;
    return $s;
}

/** [1 => 離れているか, 2 => …]。$players = blv_players() の戻り値 */
function blv_away(array $s, array $players): array
{
    $age = array_column($players, 'age', 'user_id');
    return array_map(static fn($uid) => ($age[$uid] ?? PHP_INT_MAX) > BLV_AWAY_SEC, $s['seats']);
}

/** 返事に入れる中身。user_id は返さない */
function blv_view(array $s, array $players, int $userId, int $now): array
{
    $byUser = array_column($players, null, 'user_id');
    $wait = $s['phase'] === 'wait';
    $uids = $wait ? [1 => $players[0]['user_id'] ?? null, 2 => null] : $s['seats'];
    $me = array_search($userId, $uids, true);
    $me = $me === false ? null : $me;
    $seats = [];
    foreach ($uids as $side => $uid) {
        $seats[$side] = $uid === null ? null : [
            'name' => (string)($byUser[$uid]['name'] ?? '退会'),
            'away' => ($byUser[$uid]['age'] ?? PHP_INT_MAX) > BLV_AWAY_SEC,
        ];
    }
    $view = ['phase' => $s['phase'], 'member' => $me !== null, 'me' => $me, 'seats' => $seats,
        'balls' => [], 'turn' => null, 'hand' => 0, 'foul' => false, 'n' => 0, 'shot' => null, 'left' => null, 'limit' => null, 'result' => null, 'guide' => !empty($s['guide'])];
    if ($wait) {
        return $view;
    }
    foreach (['balls', 'turn', 'hand', 'foul', 'n', 'shot'] as $key) {
        $view[$key] = $s[$key];
    }
    if ($s['phase'] === 'play') {
        $view['limit'] = blv_limit($s, blv_away($s, $players));
        $view['left'] = max(0, $s['at'] + $view['limit'] - $now);
        return $view;
    }
    $view['result'] = $s['result'];
    return $view + casino_abby_view($s, $userId);
}

/* ---------------------------------------------------------------------
 *  ここから DB
 * ------------------------------------------------------------------- */

/** 部屋の参加者を席順に。age = 最後に通信してからの秒数 */
function blv_players(PDO $pdo, int $roomId): array
{
    $st = $pdo->prepare('SELECT p.user_id, TIMESTAMPDIFF(SECOND, p.last_seen, NOW()) AS age, p.hidden, ' . versus_keep_sql() . ' AS keep, ' . ranking_name_cols() . '
        FROM billiards_player p JOIN user_account u ON u.user_id = p.user_id WHERE p.room_id = ? ORDER BY p.seat');
    $st->execute([$roomId]);
    return array_map(static fn($r) => ['user_id' => (int)$r['user_id'], 'age' => (int)$r['age'], 'name' => (string)$r['name'],
        'hidden' => (bool)$r['hidden'], 'keep' => (int)$r['keep']], $st->fetchAll());
}

/** 部屋の行。$lock なら FOR UPDATE（書くときは必ず最初に部屋の行をロックする）。無ければ null */
function blv_room(PDO $pdo, int $roomId, bool $lock): ?array
{
    $st = $pdo->prepare('SELECT version, state FROM billiards_room WHERE room_id = ?' . ($lock ? ' FOR UPDATE' : ''));
    $st->execute([$roomId]);
    $row = $st->fetch();
    return $row ? ['v' => (int)$row['version'], 'state' => json_decode($row['state'], true, 512, JSON_THROW_ON_ERROR)] : null;
}

/** ロックした部屋を書き戻して、新しい部屋（v, state）を返す。終局したときだけ報酬を入れる（同じトランザクションで1回だけ） */
function blv_save(PDO $pdo, int $roomId, array $room, array $state): array
{
    if ($state['phase'] === 'end' && $room['state']['phase'] !== 'end') {
        if ($state['result']['reason'] === 'nine') {
            play_log($pdo, 'billiards', 'vs', $state['active'] / 1000);
        }
        $scores = [];
        foreach ($state['seats'] as $side => $uid) {
            $scores[$uid] = $side === $state['result']['winner'] ? $state['result']['reward'] : 1; // 負けは最低額
        }
        $state['abby'] = casino_reward_many($pdo, 'billiards', $scores);
    }
    $v = $room['v'] + 1;
    $pdo->prepare('UPDATE billiards_room SET version = ?, phase = ?, state = ?, updated_at = NOW() WHERE room_id = ?')
        ->execute([$v, $state['phase'], json_encode($state, JSON_THROW_ON_ERROR), $roomId]);
    return ['v' => $v, 'state' => $state];
}

/** 自分が作った募集中の部屋を消す。1部屋ずつのトランザクションにして、ロックを同時に2つ持たない */
function blv_drop_waiting(PDO $pdo, int $userId): void
{
    // ロックする前の読み取りはトランザクションの外で（中で読むと、そのあとも古い内容が見える）
    $st = $pdo->prepare('SELECT p.room_id FROM billiards_player p JOIN billiards_room r ON r.room_id = p.room_id
        WHERE p.user_id = ? AND r.phase = \'wait\'');
    $st->execute([$userId]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $id) {
        $pdo->beginTransaction();
        if ((blv_room($pdo, (int)$id, true)['state']['phase'] ?? null) === 'wait') {
            $pdo->prepare('DELETE FROM billiards_room WHERE room_id = ?')->execute([$id]);
        }
        $pdo->commit();
    }
}
