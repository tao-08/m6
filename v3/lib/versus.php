<?php
/**
 * =====================================================================
 *  lib/versus.php — 対戦ゲームの「待機中・対戦中」を調べる（ツールの印・待機のトースト・通知）
 * =====================================================================
 *  対戦ゲームの表は、どれも {名前}_room（room_id, phase, updated_at）と {名前}_player（room_id, user_id, seat, last_seen, hidden）の形。
 *  対戦ゲームを増やしたら VERSUS_GAMES に1行足す（表の名前に使うので、入力値は渡さない）。
 *  部屋のチャット（api_versus_chat.php）を付けるゲームは、表 {名前}_chat と VERSUS_CHAT_PHASES の1行も要る。
 * =====================================================================
 */
declare(strict_types=1);
require_once __DIR__ . '/ranking.php'; // ranking_name_cols（名義があれば名義）
require_once __DIR__ . '/push.php';

// 表の名前の頭 => [名前, ページ, ツールのカード（tools.php の行き先）, 定員]
const VERSUS_GAMES = [
    'daifugo' => ['大富豪', 'daifugo', 'daifugo', 4],
    'reversi' => ['リバーシ', 'reversi_vs', 'reversi', 2],
    'billiards' => ['ビリヤード', 'billiards_vs', 'billiards', 2],
    'gakkiya' => ['たくさん稼げ！楽器屋バイト', 'gakkiya', 'gakkiya', 4],
    'toon'    => ['スプラッシュトゥーン', 'music_toon', 'music_toon', 4],
];
// 待機のトーストを出すページ（assets/versus_toast.js を読み込む）
const VERSUS_TOAST_PAGES = ['block', 'intro', 'drum', 'chord', 'reversi', 'reversi_vs', 'billiards', 'billiards_vs', 'mines', 'nanpure', 'piano', 'daifugo', 'casino', 'gakkiya', 'crane', 'train', 'pinball'];
const VERSUS_ALIVE_SEC = 30; // これより長く通信がない人は、いないとみなす
// チャットを送れる場面。大富豪の対戦中は手札を教え合えるので除く
const VERSUS_CHAT_PHASES = ['daifugo' => ['wait', 'end'], 'reversi' => ['play', 'end'], 'billiards' => ['play', 'end']];

/** チャットの本文を整える。改行・制御文字・連続する空白は空白1つに。送れないもの（空・100文字超・文字列でない）は null */
function versus_chat_text(mixed $raw): ?string
{
    if (!is_string($raw) || !mb_check_encoding($raw, 'UTF-8')) {
        return null;
    }
    $text = trim((string)preg_replace('/[\p{Cc}\p{Z}\s]+/u', ' ', $raw), ' ');
    return $text === '' || mb_strlen($text) > 100 ? null : $text;
}
const VERSUS_KEEP_SEC = 600;  // 通知を受け取れる人の待機を続ける秒数
const VERSUS_AWAY_SEC = 15;   // これより長く通信がなければ、画面を見ていないとみなして通知する
const VERSUS_GRACE_MS = 60000; // 開始からこの時間は、通知を見て戻る人を待つ
const VERSUS_RECRUIT_MIN = 15; // 募集の通知は、同じ人・同じゲームでこの分数に1回まで
const VERSUS_RECRUIT_WAIT_SEC = 10; // 部屋を作ってこの秒数たっても待っていれば知らせる

/** その人の待機を何秒続けるかの SQL 式（u は user_account の別名） */
function versus_keep_sql(): string
{
    return push_enabled()
        ? 'IF(u.push_versus = 1 AND EXISTS (SELECT 1 FROM push_subscription ps WHERE ps.user_id = u.user_id), ' . VERSUS_KEEP_SEC . ', ' . VERSUS_ALIVE_SEC . ')'
        : (string)VERSUS_ALIVE_SEC;
}

/** 通知する相手の user_id。$actor 以外で、画面を見ていない人 */
function versus_away_users(array $players, int $actor): array
{
    return array_values(array_column(array_filter($players,
        static fn($p) => $p['user_id'] !== $actor && ($p['hidden'] || $p['age'] > VERSUS_AWAY_SEC)), 'user_id'));
}

/** 対戦の通知を送る。取り消された操作で送らないように、必ず commit のあとに呼ぶ */
function versus_push(string $game, int $roomId, array $userIds, string $kind, string $body): void
{
    if (!$userIds || !push_enabled()) {
        return;
    }
    [$title, $page] = VERSUS_GAMES[$game];
    push_defer(static fn() => push_send(push_subscriptions('push_versus', $userIds), [
        'title' => $title,
        'body'  => $body,
        'url'   => $page . '?room=' . $roomId,
        'tag'   => "versus-{$game}-{$roomId}-{$kind}",
    ], ['TTL' => VERSUS_KEEP_SEC, 'urgency' => 'high']));
}

/** 募集の通知を今送ってよいか。送ってよいなら、送った時刻を app_setting に残す（同時に呼ばれても1回だけ true） */
function versus_recruit_due(PDO $pdo, string $game, int $userId): bool
{
    $st = $pdo->prepare('INSERT INTO app_setting (setting_key, setting_value) VALUES (?, \'1\')
        ON DUPLICATE KEY UPDATE updated_at = IF(updated_at <= NOW() - INTERVAL ' . VERSUS_RECRUIT_MIN . ' MINUTE, NOW(), updated_at)');
    $st->execute(["recruit:{$game}:{$userId}"]);
    return $st->rowCount() > 0; // 追加は1、時刻を進めたら2、変えなければ0
}

/** 部屋を作ったことを、対戦の通知がオンのほかの人へ知らせる。部屋の作成を commit して、api_detach で返事を返したあとに呼ぶ */
function versus_recruit(PDO $pdo, string $game, int $roomId, int $userId): void
{
    if (!push_enabled()) {
        return;
    }
    try {
        sleep(VERSUS_RECRUIT_WAIT_SEC);
        $waiting = $pdo->prepare("SELECT 1 FROM {$game}_player p JOIN {$game}_room r ON r.room_id = p.room_id
            WHERE p.room_id = ? AND p.user_id = ? AND r.phase = 'wait'");
        $waiting->execute([$roomId, $userId]);
        if (!$waiting->fetchColumn()) {
            return; // すぐ出た・始まった
        }
        $st = $pdo->prepare('SELECT user_id FROM user_account WHERE push_versus = 1 AND user_id <> ?');
        $st->execute([$userId]);
        $to = $st->fetchAll(PDO::FETCH_COLUMN);
        if (!$to || !versus_recruit_due($pdo, $game, $userId)) {
            return;
        }
        $name = $pdo->prepare('SELECT COALESCE(game_name, name) FROM user_account WHERE user_id = ?');
        $name->execute([$userId]);
        versus_push($game, $roomId, $to, 'recruit', $name->fetchColumn() . 'が対戦相手を待っています');
    } catch (Throwable $e) {
        error_log('versus_recruit: ' . $e->getMessage()); // 通知が出せなくても、部屋は作れる
    }
}

/** 自分の部屋1行を、浮かせる「待機中」に出すか。待機が切れた部屋・画面を開いた対戦・始まって10分を過ぎた対戦は出さない */
function versus_mine_shown(array $row, int $nowMs): bool
{
    return $row['phase'] === 'wait'
        ? (int)$row['age'] <= (int)$row['keep']
        : (bool)$row['hidden'] && $nowMs - (int)$row['start'] < VERSUS_KEEP_SEC * 1000;
}

/** 自分が待機している部屋と、待機中に始まってまだ開いていない対戦。others = 自分以外の名前 */
function versus_mine(PDO $pdo, int $userId): array
{
    $now = (int)(microtime(true) * 1000);
    $out = [];
    foreach (VERSUS_GAMES as $game => [$name, $page]) {
        $st = $pdo->prepare("SELECT r.room_id, r.phase, p.hidden, TIMESTAMPDIFF(SECOND, p.last_seen, NOW()) AS age, " . versus_keep_sql() . " AS keep,
                IF(r.phase = 'wait', NULL, JSON_VALUE(r.state, '$.start')) AS start
            FROM {$game}_player p JOIN {$game}_room r ON r.room_id = p.room_id JOIN user_account u ON u.user_id = p.user_id
            WHERE p.user_id = ? AND r.phase <> 'end' ORDER BY r.room_id");
        try {
            $st->execute([$userId]);
        } catch (PDOException $e) {
            error_log('versus_mine: ' . $e->getMessage());
            continue;
        }
        foreach ($st->fetchAll() as $row) {
            if (!versus_mine_shown($row, $now)) {
                continue;
            }
            $others = $pdo->prepare('SELECT ' . ranking_name_cols() . " FROM {$game}_player p JOIN user_account u ON u.user_id = p.user_id
                WHERE p.room_id = ? AND p.user_id <> ? ORDER BY p.seat");
            $others->execute([(int)$row['room_id'], $userId]);
            $out[] = ['key' => $game . ':' . $row['room_id'], 'url' => $page . '?room=' . $row['room_id'], 'name' => $name,
                'started' => $row['phase'] !== 'wait', 'others' => array_map('strval', array_column($others->fetchAll(), 'name'))];
        }
    }
    return $out;
}

/** ほかのページを見ている間も待機を続ける。$rooms = versus_mine()。待機の画面が別のタブで開いていれば（10秒以内に通信がある）何もしない */
function versus_keep_waiting(PDO $pdo, int $userId, array $rooms): void
{
    foreach ($rooms as $r) {
        if (!$r['started']) {
            [$game, $id] = explode(':', $r['key']);
            $pdo->prepare("UPDATE {$game}_player SET last_seen = NOW(), hidden = 1
                WHERE room_id = ? AND user_id = ? AND last_seen <= NOW() - INTERVAL IF(hidden, 4, 10) SECOND")->execute([(int)$id, $userId]);
        }
    }
}

/** 参加者の行（部屋・席の順）を部屋ごとにまとめる。誰もいない部屋は除く。open = 今参加できる */
function versus_group(array $rows, int $max): array
{
    $rooms = [];
    foreach ($rows as $r) {
        $id = (int)$r['room_id'];
        $rooms[$id] ??= ['id' => $id, 'wait' => $r['phase'] === 'wait', 'seats' => 0, 'users' => [], 'host' => null];
        $rooms[$id]['seats']++;
        $keep = $r['phase'] === 'wait' ? (int)($r['keep'] ?? VERSUS_ALIVE_SEC) : VERSUS_ALIVE_SEC;
        if ((int)$r['age'] <= $keep) {
            $rooms[$id]['users'][] = (int)$r['user_id'];
            $rooms[$id]['host'] ??= (string)$r['name'];
        }
    }
    $rooms = array_values(array_filter($rooms, static fn($r) => $r['users']));
    return array_map(static fn($r) => ['id' => $r['id'], 'open' => $r['wait'] && $r['seats'] < $max, 'playing' => !$r['wait'],
        'users' => $r['users'], 'host' => $r['host']], $rooms);
}

/** 人がいる部屋。[ゲーム => [部屋, …]] */
function versus_rooms(PDO $pdo): array
{
    $out = [];
    foreach (VERSUS_GAMES as $game => [, , , $max]) {
        try {
            $rows = $pdo->query("SELECT r.room_id, r.phase, p.user_id, TIMESTAMPDIFF(SECOND, p.last_seen, NOW()) AS age, " . versus_keep_sql() . " AS keep, " . ranking_name_cols() . "
            FROM {$game}_room r JOIN {$game}_player p ON p.room_id = r.room_id JOIN user_account u ON u.user_id = p.user_id
            WHERE r.phase <> 'end' AND EXISTS (SELECT 1 FROM {$game}_player a WHERE a.room_id = r.room_id
                AND a.last_seen >= NOW() - INTERVAL IF(r.phase = 'wait', " . VERSUS_KEEP_SEC . ", " . VERSUS_ALIVE_SEC . ") SECOND)
            ORDER BY r.room_id, p.seat")->fetchAll();
        } catch (PDOException $e) {
            error_log('versus_rooms: ' . $e->getMessage()); // 表をまだ流していないゲームは、飛ばして続ける
            continue;
        }
        $out[$game] = versus_group($rows, $max);
    }
    return $out;
}

/** ツールの印。[カードの行き先 => '待機中' | '対戦中']。誰もいないゲームは入れない */
function versus_marks(array $roomsByGame): array
{
    $marks = [];
    foreach ($roomsByGame as $game => $rooms) {
        if ($rooms) {
            $marks[VERSUS_GAMES[$game][2]] = array_filter($rooms, static fn($r) => $r['open']) ? '待機中' : '対戦中';
        }
    }
    return $marks;
}

/** トーストに出す、今参加できる部屋。自分がいる部屋は除く。自分が対戦中なら空 */
function versus_waiting(array $roomsByGame, int $userId): array
{
    $out = [];
    foreach ($roomsByGame as $game => $rooms) {
        foreach ($rooms as $r) {
            $mine = in_array($userId, $r['users'], true);
            if ($mine && $r['playing']) {
                return [];
            }
            if (!$mine && $r['open']) {
                $out[] = ['key' => $game . ':' . $r['id'], 'url' => VERSUS_GAMES[$game][1] . '?room=' . $r['id'],
                    'text' => $r['host'] . 'が' . VERSUS_GAMES[$game][0] . 'で待機しています'];
            }
        }
    }
    return $out;
}
