<?php
/**
 * =====================================================================
 *  lib/eshiritori.php — 絵しりとりのルールと部屋の読み書き
 * =====================================================================
 *  前半はDBを触らない純粋な関数（時刻はミリ秒の整数を引数で渡す）、後半がDBの関数。
 *  state = {phase: 'wait', laps} → {phase: 'play' | 'end', laps, letter, order: [user_id, …], turn, start, deadline}
 *  turn 番目に描くのは order[turn % 人数]。言葉と絵は eshiritori_drawing（終わるまで言葉は返さない）。
 * =====================================================================
 */
declare(strict_types=1);
require_once __DIR__ . '/versus.php';

const ESR_MIN = 2;
const ESR_MAX = 8;
const ESR_LAPS = [1, 2, 3];
const ESR_DRAW_MS = 60000;
const ESR_ROULETTE_MS = 4000;
const ESR_GRACE_MS = 5000;   // 時間切れの絵が届くのを待つ時間。過ぎたら飛ばす
const ESR_SIZE = 600;        // 絵の一辺（px）
const ESR_IMAGE_MAX = 400000; // base64 の文字数
const ESR_LETTERS = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわ';

/** 言葉を整える（カタカナはひらがなに）。ひらがなと「ー」の20文字まででなければ null */
function esr_word(mixed $raw): ?string
{
    if (!is_string($raw) || !mb_check_encoding($raw, 'UTF-8')) {
        return null;
    }
    $word = mb_convert_kana((string)preg_replace('/[\s\p{Z}]+/u', '', $raw), 'HVc', 'UTF-8');
    return preg_match('/^[ぁ-ゖ][ぁ-ゖー]{0,19}$/u', $word) ? $word : null;
}

/** しりとりで比べる形。小さい字は大きく、濁点・半濁点は外す */
function esr_plain(string $char): string
{
    static $map = null;
    $map ??= array_combine(
        mb_str_split('ぁぃぅぇぉっゃゅょゎゕゖがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔ'),
        mb_str_split('あいうえおつやゆよわかけかきくけこさしすせそたちつてとはひふへほはひふへほう'));
    return $map[$char] ?? $char;
}

/** 語尾の「ー」を外す（rtrim は1バイトずつ削るので、日本語には使わない） */
function esr_stem(string $word): string
{
    return (string)preg_replace('/ー+$/u', '', $word);
}

/** 前の言葉の終わりと、次の言葉の始まりがつながるか。どちらかが空なら null */
function esr_linked(string $prev, string $next): ?bool
{
    if ($prev === '' || $next === '') {
        return null;
    }
    return esr_plain(mb_substr(esr_stem($prev), -1)) === esr_plain(mb_substr($next, 0, 1));
}

/** 出せない理由。出せるなら null。$letter は絵がまだ1枚もないときの最初の文字 */
function esr_word_error(?string $word, ?string $letter): ?string
{
    if ($word === null) {
        return '言葉はひらがなで入力してください';
    }
    if (str_ends_with(esr_stem($word), 'ん')) {
        return '「ん」で終わる言葉は使えません';
    }
    if ($letter !== null && esr_linked($letter, $word) === false) {
        return "「{$letter}」で始まる言葉にしてください";
    }
    return null;
}

/** 部屋の待機から対戦を始める。$uids は描く順、$letter はルーレットで決まる文字 */
function esr_start(array $uids, int $laps, string $letter, int $now): array
{
    return ['phase' => 'play', 'laps' => $laps, 'letter' => $letter, 'order' => array_values($uids), 'turn' => 0,
        'start' => $now, 'deadline' => $now + ESR_ROULETTE_MS + ESR_DRAW_MS];
}

function esr_drawer(array $s): int
{
    return $s['order'][$s['turn'] % count($s['order'])];
}

function esr_next(array $s, int $now): array
{
    $s['turn']++;
    if ($s['turn'] >= count($s['order']) * $s['laps']) {
        $s['phase'] = 'end';
    }
    $s['deadline'] = $now + ESR_DRAW_MS;
    return $s;
}

/** 時間切れから ESR_GRACE_MS たっても絵が届かなければ、次の番にする。進めないなら null */
function esr_step(array $s, int $now): ?array
{
    return $s['phase'] === 'play' && $now >= $s['deadline'] + ESR_GRACE_MS ? esr_next($s, $now) : null;
}

/** 結果の並び。ok = 前の言葉（1枚目は最初の文字）とつながり、「ん」で終わっていないか。言葉がなければ null */
function esr_chain(string $letter, array $drawings): array
{
    $prev = $letter;
    return array_map(static function (array $d) use (&$prev): array {
        $d['ok'] = esr_linked($prev, $d['word']);
        if ($d['ok'] === true && str_ends_with(esr_stem($d['word']), 'ん')) {
            $d['ok'] = false; // 時間切れで送られた言葉は「ん」で終わることがある
        }
        $prev = $d['word'];
        return $d;
    }, $drawings);
}

/** 送られた絵（data URL）から base64 を取り出す。一辺 ESR_SIZE の PNG でなければ null */
function esr_image(mixed $raw): ?string
{
    $head = 'data:image/png;base64,';
    if (!is_string($raw) || !str_starts_with($raw, $head) || strlen($raw) > ESR_IMAGE_MAX + strlen($head)) {
        return null;
    }
    $data = substr($raw, strlen($head));
    $bin = base64_decode($data, true);
    $info = $bin === false ? false : @getimagesizefromstring($bin);
    return $info !== false && $info[2] === IMAGETYPE_PNG && $info[0] === ESR_SIZE && $info[1] === ESR_SIZE ? $data : null;
}

/* ---------- ここから DB ---------- */

function esr_room(PDO $pdo, int $roomId, bool $lock): ?array
{
    $st = $pdo->prepare('SELECT version, state FROM eshiritori_room WHERE room_id = ?' . ($lock ? ' FOR UPDATE' : ''));
    $st->execute([$roomId]);
    $row = $st->fetch();
    return $row ? ['v' => (int)$row['version'], 'state' => json_decode($row['state'], true, 512, JSON_THROW_ON_ERROR)] : null;
}

/** ロックした部屋を書き戻し、新しい version を返す */
function esr_save(PDO $pdo, int $roomId, array $room, array $state): int
{
    $v = $room['v'] + 1;
    $pdo->prepare('UPDATE eshiritori_room SET version = ?, phase = ?, state = ?, updated_at = NOW() WHERE room_id = ?')
        ->execute([$v, $state['phase'], json_encode($state, JSON_THROW_ON_ERROR), $roomId]);
    return $v;
}

function esr_players(PDO $pdo, int $roomId): array
{
    $st = $pdo->prepare('SELECT p.user_id, p.seat, TIMESTAMPDIFF(SECOND, p.last_seen, NOW()) AS age, p.hidden, ' . versus_keep_sql() . ' AS keep, ' . ranking_name_cols() . '
        FROM eshiritori_player p JOIN user_account u ON u.user_id = p.user_id WHERE p.room_id = ? ORDER BY p.seat');
    $st->execute([$roomId]);
    return array_map(static fn($r) => ['user_id' => (int)$r['user_id'], 'seat' => (int)$r['seat'], 'age' => (int)$r['age'], 'name' => (string)$r['name'],
        'hidden' => (bool)$r['hidden'], 'keep' => (int)$r['keep']], $st->fetchAll());
}

/** ホストの user_id。いる人のうち席が一番小さい人（$players は席順） */
function esr_host(array $players): ?int
{
    foreach ($players as $p) {
        if ($p['age'] <= VERSUS_ALIVE_SEC) {
            return $p['user_id'];
        }
    }
    return $players[0]['user_id'] ?? null;
}

/** 参加者を外す（部屋の行はロック済み）。空になった部屋は消す */
function esr_remove(PDO $pdo, int $roomId, array $room, int $userId): void
{
    $del = $pdo->prepare('DELETE FROM eshiritori_player WHERE room_id = ? AND user_id = ?');
    $del->execute([$roomId, $userId]);
    if ($del->rowCount() === 0) {
        return;
    }
    if (esr_players($pdo, $roomId)) {
        esr_save($pdo, $roomId, $room, $room['state']);
    } else {
        $pdo->prepare('DELETE FROM eshiritori_room WHERE room_id = ?')->execute([$roomId]);
    }
}

/**
 * 画面に返す内容。対戦中は直前の絵だけで、言葉は返さない。全部の絵と言葉は終わってから
 */
function esr_view(PDO $pdo, int $roomId, array $s, array $players, int $userId, int $now): array
{
    $ids = array_column($players, 'user_id');
    $res = ['phase' => $s['phase'], 'member' => in_array($userId, $ids, true), 'laps' => $s['laps']];
    if ($s['phase'] === 'wait') {
        return $res + ['host' => esr_host($players) === $userId,
            'players' => array_map(static fn($p) => ['name' => $p['name'], 'away' => $p['age'] > VERSUS_ALIVE_SEC, 'me' => $p['user_id'] === $userId], $players)];
    }
    $res['letter'] = $s['letter'];
    if ($s['phase'] === 'end') {
        $st = $pdo->prepare('SELECT d.word, d.image, ' . ranking_name_cols() . '
            FROM eshiritori_drawing d JOIN user_account u ON u.user_id = d.user_id WHERE d.room_id = ? ORDER BY d.turn_no');
        $st->execute([$roomId]);
        $drawings = array_map(static fn($r) => ['name' => (string)$r['name'], 'word' => (string)$r['word'], 'image' => (string)$r['image']], $st->fetchAll());
        return $res + ['chain' => esr_chain($s['letter'], $drawings)];
    }
    $st = $pdo->prepare('SELECT image FROM eshiritori_drawing WHERE room_id = ? ORDER BY turn_no DESC LIMIT 1');
    $st->execute([$roomId]);
    $prev = $st->fetchColumn();
    $drawer = esr_drawer($s);
    return $res + esr_clock($s, $now) + [
        'turn' => $s['turn'], 'total' => count($s['order']) * $s['laps'],
        'mine' => $drawer === $userId,
        'drawer' => array_column($players, 'name', 'user_id')[$drawer] ?? '',
        'prev' => $prev === false ? null : $prev,
    ];
}

/** 残り時間。left = この番の残り、roll = ルーレットの残り（ミリ秒） */
function esr_clock(array $s, int $now): array
{
    return ['left' => max(0, $s['deadline'] - $now), 'roll' => max(0, $s['start'] + ESR_ROULETTE_MS - $now)];
}
