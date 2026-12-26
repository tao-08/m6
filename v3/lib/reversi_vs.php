<?php
/**
 * =====================================================================
 *  lib/reversi_vs.php — 部員どうしのリバーシ。上はルール（DB に触らない）、下は DB
 * =====================================================================
 *  state: wait = {phase}。play = {phase, seats:{1:黒,2:白}, power, board, turn, at, last, pass, n}。end は play + result。
 *  石のルールは lib/reversi.php。点数はコンピューター戦と同じ solo_best（game = 'reversi'）に入れる。
 * =====================================================================
 */
declare(strict_types=1);

require_once __DIR__ . '/reversi.php';
require_once __DIR__ . '/solo_game.php';
require_once __DIR__ . '/versus.php';
require_once __DIR__ . '/casino.php';

const RVV_HUMAN_MS = 60000;
const RVV_AWAY_MS = 5000;
const RVV_AWAY_SEC = 15;  // これより長く通信がなければ離席
const RVV_ALIVE_SEC = 30; // これより長く通信がない人しかいない部屋は一覧に出さない

/** 相手を倒したときの倍率。コンピューター戦（1〜4倍）より必ず高い */
const RVV_POWERS = [5, 6, 7];

/** 自己ベストの順位が上の 1/3 なら 7、2/3 なら 6、それ以外と記録なしは 5 */
function rvv_power(?int $rank, int $total): int
{
    if ($rank === null) {
        return RVV_POWERS[0];
    }
    return $rank <= (int)ceil($total / 3) ? RVV_POWERS[2] : ($rank <= (int)ceil(2 * $total / 3) ? RVV_POWERS[1] : RVV_POWERS[0]);
}

/** $powers = [user_id => 強さ]（2人分）。先手（黒）は抽選 */
function rvv_start(array $powers, int $now): array
{
    $uids = array_keys($powers);
    if (random_int(0, 1)) {
        $uids = array_reverse($uids);
    }
    return ['phase' => 'play', 'seats' => [1 => $uids[0], 2 => $uids[1]], 'power' => [1 => $powers[$uids[0]], 2 => $powers[$uids[1]]],
        'board' => rv_new_board(), 'turn' => 1, 'at' => $now, 'last' => null, 'pass' => null, 'n' => 0, 'start' => $now];
}

/** 終局。点数は勝った側だけ（石の差 × 負けた側の強さ × 100）。降参では石の差が負でも最低 1 */
function rvv_finish(array $s, int $winner, string $reason): array
{
    [$black, $white] = rv_count($s['board']);
    $score = $winner === 0 ? 0 : max(1, $winner === 1 ? $black - $white : $white - $black) * $s['power'][3 - $winner] * 100;
    $s['phase'] = 'end';
    $s['result'] = ['winner' => $winner, 'reason' => $reason, 'black' => $black, 'white' => $white,
        'score' => $score, 'best' => false, 'month_best' => false];
    // 最後まで打たない終局（降参など）は石の差に比例。始めてすぐの降参で満額にならないように
    $s['result']['reward'] = $reason === 'count' && $winner !== 0
        ? casino_reversi_pt(2, abs($black - $white))
        : ($winner === 0 ? 0 : min(casino_reversi_pt(2, max(1, abs($black - $white))), (int)round(casino_typical('reversi', 2) * max(1, abs($black - $white)) / 20)));
    return $s;
}

/** 手番の側が $at に打つ（打てる番号を渡すこと） */
function rvv_move(array $s, int $at, int $now): array
{
    $side = $s['turn'];
    $s['board'] = rv_put($s['board'], $side, $at);
    $s['last'] = $at;
    $s['pass'] = null;
    $s['active'] = ($s['active'] ?? 0) + min(PLAY_IDLE_SEC * 1000, $now - $s['at']);
    $s['at'] = $now;
    $s['n']++;
    if (rv_legal($s['board'], 3 - $side)) {
        $s['turn'] = 3 - $side;
    } elseif (rv_legal($s['board'], $side)) {
        $s['pass'] = 3 - $side;
    } else {
        [$black, $white] = rv_count($s['board']);
        return rvv_finish($s, $black > $white ? 1 : ($black < $white ? 2 : 0), 'count');
    }
    return $s;
}

/** 今の手番の制限時間。$away = [1 => 離れているか, 2 => …] */
function rvv_limit(array $s, array $away): int
{
    $limit = $away[$s['turn']] ? RVV_AWAY_MS : RVV_HUMAN_MS;
    // 猶予はいる人にも同じ式（戻った瞬間に制限が縮んで、いきなり自動で打たれないように）
    return isset($s['start']) ? max($limit, $s['start'] + VERSUS_GRACE_MS - $s['at']) : $limit;
}

/** 時間が来ていれば1手だけ進めた状態を返す。来ていなければ null。2人とも離れていれば時間を計り直す */
function rvv_step(array $s, int $now, array $away): ?array
{
    if ($s['phase'] !== 'play') {
        return null;
    }
    if ($away[1] && $away[2]) {
        return ['at' => $now] + $s;
    }
    if ($now - $s['at'] < rvv_limit($s, $away)) {
        return null;
    }
    // rv_cpu は白の手を選ぶので、黒の代打ちは石の色を入れ替えて渡す
    $board = $s['turn'] === 2 ? $s['board'] : array_map(static fn($c) => $c ? 3 - $c : 0, $s['board']);
    return rvv_move($s, rv_cpu($board, 2), $now);
}

/** [1 => 離れているか, 2 => …]。$players = rvv_players() の戻り値 */
function rvv_away(array $s, array $players): array
{
    $age = array_column($players, 'age', 'user_id');
    return array_map(static fn($uid) => ($age[$uid] ?? PHP_INT_MAX) > RVV_AWAY_SEC, $s['seats']);
}

/** 返事に入れる中身。user_id は返さない */
function rvv_view(array $s, array $players, int $userId, int $now): array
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
            'power' => $wait ? null : $s['power'][$side],
            'away' => ($byUser[$uid]['age'] ?? PHP_INT_MAX) > RVV_AWAY_SEC,
            'me' => $uid === $userId,
        ];
    }
    $view = ['phase' => $s['phase'], 'member' => $me !== null, 'me' => $me, 'seats' => $seats, 'board' => [], 'turn' => null,
        'legal' => [], 'n' => 0, 'last' => null, 'pass' => null, 'left' => null, 'limit' => null, 'result' => null];
    if ($wait) {
        return $view;
    }
    foreach (['board', 'turn', 'n', 'last', 'pass'] as $key) {
        $view[$key] = $s[$key];
    }
    if ($s['phase'] === 'play') {
        $view['limit'] = rvv_limit($s, rvv_away($s, $players));
        $view['left'] = max(0, $s['at'] + $view['limit'] - $now);
        if ($me === $s['turn']) {
            $view['legal'] = rv_legal($s['board'], $me);
        }
        return $view;
    }
    $view['result'] = $s['result'];
    if ($me !== $s['result']['winner']) {
        $view['result']['best'] = $view['result']['month_best'] = false;
    }
    return $view + casino_abby_view($s, $userId);
}

/* ---------------------------------------------------------------------
 *  ここから DB
 * ------------------------------------------------------------------- */

/** 部屋の参加者を席順に。age = 最後に通信してからの秒数 */
function rvv_players(PDO $pdo, int $roomId): array
{
    $st = $pdo->prepare('SELECT p.user_id, TIMESTAMPDIFF(SECOND, p.last_seen, NOW()) AS age, p.hidden, ' . versus_keep_sql() . ' AS keep, ' . ranking_name_cols() . '
        FROM reversi_player p JOIN user_account u ON u.user_id = p.user_id WHERE p.room_id = ? ORDER BY p.seat');
    $st->execute([$roomId]);
    return array_map(static fn($r) => ['user_id' => (int)$r['user_id'], 'age' => (int)$r['age'], 'name' => (string)$r['name'],
        'hidden' => (bool)$r['hidden'], 'keep' => (int)$r['keep']], $st->fetchAll());
}

/** 部屋の行。$lock なら FOR UPDATE（書くときは必ず最初に部屋の行をロックする）。無ければ null */
function rvv_room(PDO $pdo, int $roomId, bool $lock): ?array
{
    $st = $pdo->prepare('SELECT version, state FROM reversi_room WHERE room_id = ?' . ($lock ? ' FOR UPDATE' : ''));
    $st->execute([$roomId]);
    $row = $st->fetch();
    return $row ? ['v' => (int)$row['version'], 'state' => json_decode($row['state'], true, 512, JSON_THROW_ON_ERROR)] : null;
}

/** ロックした部屋を書き戻して、新しい部屋（v, state）を返す。終局したときだけ勝者の記録を入れる（同じトランザクションで1回だけ） */
function rvv_save(PDO $pdo, int $roomId, array $room, array $state): array
{
    if ($state['phase'] === 'end' && $room['state']['phase'] !== 'end') {
        $winner = $state['result']['winner'];
        $score = $state['result']['score'];
        if ($score > 0) {
            $uid = $state['seats'][$winner];
            $st = $pdo->prepare('SELECT 1 FROM user_account WHERE user_id = ?'); // 対戦中にアカウントが消えた人は記録しない
            $st->execute([$uid]);
            if ($st->fetchColumn()) {
                [$state['result']['best'], $state['result']['month_best']] = solo_save_best($pdo, 'reversi', $uid, $score);
            }
        }
        if ($state['result']['reason'] === 'count') {
            play_log($pdo, 'reversi', 'vs', ($state['active'] ?? 0) / 1000);
        }
        $scores = [];
        foreach ($state['seats'] as $side => $uid) {
            $scores[$uid] = $side === $winner ? $state['result']['reward'] : 1; // 負けと引き分けは最低額
        }
        $state['abby'] = casino_reward_many($pdo, 'reversi', $scores, $winner === null || $score <= 0 ? [] : [$state['seats'][$winner] => $score]);
    }
    $v = $room['v'] + 1;
    $pdo->prepare('UPDATE reversi_room SET version = ?, phase = ?, state = ?, updated_at = NOW() WHERE room_id = ?')
        ->execute([$v, $state['phase'], json_encode($state, JSON_THROW_ON_ERROR), $roomId]);
    return ['v' => $v, 'state' => $state];
}

/** 2人の強さ [user_id => 倍率]。順位は月を問わない自己ベストで決める */
function rvv_powers(PDO $pdo, array $userIds): array
{
    $bests = array_map('intval', $pdo->query("SELECT user_id, MAX(score) FROM solo_best WHERE game = 'reversi' AND score > 0 GROUP BY user_id")
        ->fetchAll(PDO::FETCH_KEY_PAIR));
    $out = [];
    foreach ($userIds as $uid) {
        $rank = isset($bests[$uid]) ? 1 + count(array_filter($bests, static fn($b) => $b > $bests[$uid])) : null;
        $out[$uid] = rvv_power($rank, count($bests));
    }
    return $out;
}

/** 自分が作った募集中の部屋を消す。1部屋ずつのトランザクションにして、ロックを同時に2つ持たない */
function rvv_drop_waiting(PDO $pdo, int $userId): void
{
    // ロックする前の読み取りはトランザクションの外で（中で読むと、そのあとも古い内容が見える）
    $st = $pdo->prepare('SELECT p.room_id FROM reversi_player p JOIN reversi_room r ON r.room_id = p.room_id
        WHERE p.user_id = ? AND r.phase = \'wait\'');
    $st->execute([$userId]);
    foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $id) {
        $pdo->beginTransaction();
        if ((rvv_room($pdo, (int)$id, true)['state']['phase'] ?? null) === 'wait') {
            $pdo->prepare('DELETE FROM reversi_room WHERE room_id = ?')->execute([$id]);
        }
        $pdo->commit();
    }
}
