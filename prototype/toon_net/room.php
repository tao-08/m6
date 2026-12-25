<?php
// 通信対戦の試作の部屋 API。POST JSON のみ。保存は data/rooms.json（DB は使わない）。
declare(strict_types=1);
ini_set('display_errors', '0');

const WEAPONS = ['guitar', 'bass', 'drum', 'keys'];
const LEVELS = ['easy', 'normal', 'hard', 'max'];
const STAGE_IDS = ['fes', 'house', 'studio', 'campus'];
const TIMEOUT = 10; // 秒
const TIMEOUT_PLAY = 60; // 対戦中。スマホで少し別のアプリを見ても戻れるように長くする

function reply(array $body, int $code = 200): never
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function fail(int $code, string $message): never { reply(['error' => $message], $code); }

function choice(array $in, string $key, array $allowed): string
{
    $v = $in[$key] ?? null;
    if (!in_array($v, $allowed, true)) fail(400, '入力が正しくありません');
    return $v;
}
function hexId(array $in, string $key, int $length): string
{
    $v = $in[$key] ?? null;
    if (!is_string($v) || !preg_match('/^[0-9a-f]{' . $length . '}$/D', $v)) fail(400, '入力が正しくありません');
    return $v;
}
/** 試作にはログインがないので、空いている番号の仮の名前。本番版は lib/ranking.php の ranking_name_cols（名義、なければ本名）で引く */
function playerName(array $rooms): string
{
    $used = array_merge(...array_map(static fn($r) => array_column($r['players'], 'name'), array_values($rooms)));
    for ($n = 1; in_array("参加者$n", $used, true); $n++);
    return "参加者$n";
}

/** 席順の参加者 */
function seated(array $room): array
{
    $players = array_values($room['players']);
    usort($players, static fn($a, $b) => $a['seat'] <=> $b['seat']);
    return $players;
}
function view(array $room, string $me, bool $takeInbox = false): array
{
    $players = array_map(static fn($p) => ['id' => $p['id'], 'seat' => $p['seat'], 'name' => $p['name'], 'weapon' => $p['weapon']], seated($room));
    $inbox = [];
    if ($takeInbox) {
        // data は文字列で持つ（配列にすると {} が [] に化ける）
        $inbox = array_map(static fn($m) => ['from' => $m['from'], 'data' => json_decode($m['data'])], $room['players'][$me]['inbox']);
    }
    return ['id' => $room['id'], 'me' => $me, 'host' => $room['host'], 'phase' => $room['phase'], 'match' => $room['match'],
        'level' => $room['level'], 'stage' => $room['stage'], 'seed' => $room['seed'], 'seats' => $room['seats'],
        'players' => $players, 'inbox' => $inbox];
}
/** 通信の切れた人を外し、空の部屋を消し、host を引き継ぐ */
function prune(array $rooms): array
{
    foreach ($rooms as $id => &$room) {
        $limit = microtime(true) - ($room['phase'] === 'play' ? TIMEOUT_PLAY : TIMEOUT);
        $room['players'] = array_filter($room['players'], static fn($p) => $p['seen'] >= $limit);
        if (!$room['players']) { unset($rooms[$id]); continue; }
        if (!isset($room['players'][$room['host']])) $room['host'] = seated($room)[0]['id'];
    }
    unset($room);
    return $rooms;
}
function freeSeat(array $room): int
{
    $taken = array_column($room['players'], 'seat');
    $team1 = count(array_filter($taken, static fn($s) => $s < 2));
    $order = $team1 <= count($taken) - $team1 ? [0, 1, 2, 3] : [2, 3, 0, 1];
    return array_values(array_diff($order, $taken))[0];
}

if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') fail(415, 'JSON で送ってください');
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') fail(400, '入力が正しくありません');
$raw = (string) file_get_contents('php://input', false, null, 0, 65537);
if (strlen($raw) > 65536) fail(400, '送る内容が大きすぎます');
$body = json_decode($raw, false, 64);
if (!is_object($body)) fail(400, '入力が正しくありません');
$in = (array) $body;

$action = choice($in, 'action', ['list', 'create', 'join', 'leave', 'state', 'seat', 'weapon', 'level', 'start', 'finish', 'signal']);
$me = substr(hash('sha256', hexId($in, 'token', 32)), 0, 12);

$dir = __DIR__ . '/data';
if (!is_dir($dir)) mkdir($dir);
$fp = fopen("$dir/rooms.json", 'c+');
if (!$fp || !flock($fp, LOCK_EX)) fail(409, '部屋を読み込めません');
$rooms = json_decode((string) stream_get_contents($fp), true);
$rooms = prune(is_array($rooms) ? $rooms : []);

// fail() で抜けたときは保存しない（ロックは終了時に外れる）
$save = static function (array $rooms) use ($fp): void {
    $json = json_encode($rooms, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($json !== false) {
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, $json);
        fflush($fp);
    }
    flock($fp, LOCK_UN);
};

if ($action === 'list') {
    $save($rooms);
    reply(['rooms' => array_values(array_map(static fn($r) => [
        'id' => $r['id'], 'host' => $r['players'][$r['host']]['name'], 'count' => count($r['players']),
        'open' => $r['phase'] === 'wait' && count($r['players']) < 4,
    ], $rooms))]);
}

/** アバターの番号（assets/toon/settings.js の AVATARS） */
$look = is_int($in['look'] ?? null) && $in['look'] >= 0 && $in['look'] < 10 ? $in['look'] : 0;
$newPlayer = static fn(int $seat, string $name, string $weapon) =>
    ['id' => $me, 'seat' => $seat, 'name' => $name, 'weapon' => $weapon, 'look' => $look, 'seen' => microtime(true), 'inbox' => []];

if ($action === 'create') {
    $name = playerName($rooms);
    $weapon = choice($in, 'weapon', WEAPONS);
    $id = bin2hex(random_bytes(6));
    $rooms[$id] = ['id' => $id, 'host' => $me, 'phase' => 'wait', 'match' => 0, 'level' => 'normal', 'stage' => '',
        'seed' => 0, 'seats' => [], 'players' => [$me => $newPlayer(0, $name, $weapon)]];
    $save($rooms);
    reply(view($rooms[$id], $me));
}

$id = hexId($in, 'room', 12);
if (!isset($rooms[$id])) { $save($rooms); fail(404, '部屋がなくなりました'); }
$room = &$rooms[$id];
$member = isset($room['players'][$me]);

if ($action === 'join') {
    $name = $member ? $room['players'][$me]['name'] : playerName($rooms);
    $weapon = choice($in, 'weapon', WEAPONS);
    if ($member) {
        $room['players'][$me] = ['name' => $name, 'weapon' => $weapon, 'look' => $look, 'seen' => microtime(true)] + $room['players'][$me];
    } else {
        if ($room['phase'] !== 'wait') fail(409, '対戦中です');
        if (count($room['players']) >= 4) fail(409, '満席です');
        $room['players'][$me] = $newPlayer(freeSeat($room), $name, $weapon);
    }
    $save($rooms);
    reply(view($room, $me));
}

if (!$member) fail(403, '部屋に入っていません');
$room['players'][$me]['seen'] = microtime(true);
$waiting = $room['phase'] === 'wait';
if (in_array($action, ['level', 'start', 'finish'], true) && $room['host'] !== $me) fail(403, '部屋を作った人だけができます');
if (in_array($action, ['seat', 'level', 'start'], true) && !$waiting) fail(409, '対戦中です');

switch ($action) {
    case 'leave':
        unset($room['players'][$me], $room);
        $save(prune($rooms));
        reply(['ok' => true]);
    case 'seat':
        $seat = $in['seat'] ?? null;
        if (!is_int($seat) || $seat < 0 || $seat > 3) fail(400, '入力が正しくありません');
        foreach ($room['players'] as $p) {
            if ($p['seat'] === $seat && $p['id'] !== $me) fail(409, 'その席は埋まっています');
        }
        $room['players'][$me]['seat'] = $seat;
        break;
    case 'weapon':
        $room['players'][$me]['weapon'] = choice($in, 'weapon', WEAPONS);
        break;
    case 'level':
        $room['level'] = choice($in, 'level', LEVELS);
        break;
    case 'start':
        $stages = array_values(array_diff(STAGE_IDS, [$room['stage']]));
        $room['phase'] = 'play';
        $room['match']++;
        $room['stage'] = $stages[random_int(0, count($stages) - 1)];
        $room['seed'] = random_int(1, 2147483647);
        $room['seats'] = array_map(static fn($p) => ['seat' => $p['seat'], 'id' => $p['id'], 'name' => $p['name'], 'weapon' => $p['weapon'], 'look' => $p['look'] ?? 0], seated($room));
        break;
    case 'finish':
        $room['phase'] = 'wait';
        break;
    case 'signal':
        $to = hexId($in, 'to', 12);
        if (!isset($room['players'][$to])) fail(404, '相手がいません');
        if (!property_exists($body, 'data')) fail(400, '入力が正しくありません');
        $data = json_encode($body->data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($data === false || strlen($data) > 16384) fail(400, '送る内容が大きすぎます');
        if (count($room['players'][$to]['inbox']) >= 100) fail(409, '相手が受け取れません');
        $room['players'][$to]['inbox'][] = ['from' => $me, 'data' => $data];
        break;
}
$out = view($room, $me, $action === 'state');
if ($action === 'state') $room['players'][$me]['inbox'] = [];
unset($room);
$save($rooms);
reply($out);
