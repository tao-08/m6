<?php
// スプラッシュトゥーンのポイント（lib/toon.php の DB に触らない部分）。run.php から呼ぶ（check() は run.php のもの）
declare(strict_types=1);

require_once __DIR__ . '/../lib/toon_room.php';
require_once __DIR__ . '/../lib/turn.php';

echo "スプラッシュトゥーンのポイント\n";
$game = static fn(string $level) => ['id' => 'abc', 'level' => $level, 'at' => 1000.0];
check('強さごとのポイント', array_map(static fn($l) => toon_claim($game($l), 'abc', 1123.0), ['easy', 'normal', 'hard', 'max']), [1, 3, 7, 15]);
check('1試合分の時間がたつまで受け付けない', [toon_claim($game('max'), 'abc', 1119.9), toon_claim($game('max'), 'abc', 1120.0)], [null, 15]);
check('開始していない・別の試合は受け付けない', [toon_claim(null, 'abc', 9999.0), toon_claim($game('max'), 'abd', 9999.0)], [null, null]);
$js = (string)file_get_contents(__DIR__ . '/../assets/toon/bot.js');
check('強さの名前と試合の長さはゲームとそろっている', [array_filter(array_keys(TOON_POINTS), static fn($l) => !str_contains($js, "\n  $l: {")),
    str_contains((string)file_get_contents(__DIR__ . '/../assets/toon/sim.js'), 'MATCH_TIME = ' . TOON_SECONDS . ';')], [[], true]);

echo "スプラッシュトゥーンの通信対戦の部屋\n";
$seat = static fn(int $n) => ['seat' => $n, 'id' => "p$n"];
$solo = ['seats' => [$seat(0), $seat(1)], 'at' => 1000.0, 'cpu' => 'max', 'won' => null, 'paid' => []];
$versus = ['seats' => [$seat(0), $seat(2)]] + $solo;
[$pt, $paid] = toon_win($solo, 'p0', 1120.0);
check('通信対戦の勝ち: 相手が CPU ならその強さ、人なら「つよい」', [$pt, toon_win($versus, 'p2', 1120.0)[0]], [15, 7]);
check('通信対戦の勝ち: 味方は受け取れて、同じ人は1回だけ', [toon_win($paid, 'p1', 1120.0)[0], toon_win($paid, 'p0', 1120.0)], [15, null]);
check('通信対戦の勝ち: 両チームは受け取れない', toon_win(toon_win($versus, 'p0', 1120.0)[1], 'p2', 1120.0), null);
check('通信対戦の勝ち: 早すぎる・席にいない', [toon_win($solo, 'p0', 1119.0), toon_win($solo, 'x', 1120.0)], [null, null]);
check('空いた席は、人の少ないチームから埋める', array_map('toon_free_seat', [[], [0], [0, 2], [0, 2, 3], [2], [0, 1, 2, 3]]), [0, 2, 1, 1, 0, null]);
$people = [['user_id' => 7, 'peer' => 'p7', 'seat' => 1, 'weapon' => 'bass', 'look' => 8, 'name' => 'あ'], ['user_id' => 5, 'peer' => 'p5', 'seat' => 2, 'weapon' => 'drum', 'look' => 0, 'name' => 'い']];
check('仕切る人がいなくなったら、席の順で次の人', [toon_host(5, $people), toon_host(9, $people)], [5, 7]);
$old = ['host' => 5, 'level' => 'hard', 'stage' => 'fes', 'seed' => 1, 'match' => 2, 'seats' => []];
$starts = array_map(static fn() => toon_start($old, $people), range(1, 60));
check('続けて同じ会場にならず、強さは引き継ぐ', [in_array('fes', array_column($starts, 'stage'), true), array_unique(array_column($starts, 'level')), $starts[0]['match']], [false, ['hard'], 3]);
$view = toon_room_view(4, 'play', $starts[0], $people, 7, []);
check('部屋の内容に user_id を出さない', [$view['me'], $view['host'], str_contains((string)json_encode($view), 'user_id'), $view['seats'][0]], ['p7', 'p5', false, ['seat' => 1, 'id' => 'p7', 'name' => 'あ', 'weapon' => 'bass', 'look' => 8]]);
$read = static fn(string $f) => (string)file_get_contents(__DIR__ . "/../assets/toon/$f.js");
preg_match('/AVATARS = \[(.*?)\]/', $read('settings'), $m);
check('アバターの数と楽器はゲームとそろっている', [substr_count($m[1], ',') + 1, array_filter(TOON_WEAPONS, static fn($w) => !preg_match("/\n  $w: \{/", $read('sim')))], [TOON_LOOKS, []]);
check('会場はゲームとそろっている', array_filter(TOON_STAGES, static fn($s) => !preg_match("/\b$s\b/", $read('stages'))), []);
$ice = turn_parse('{"iceServers":[{"urls":["stun:a:3478","stun:a:53"]},{"urls":["turn:b:53?transport=udp","turns:b:443?transport=tcp","http://c"],"username":"u","credential":"p","x":1}]}');
check('中継の接続情報は、要る項目だけを渡す', $ice, [['urls' => ['stun:a:3478']], ['urls' => ['turns:b:443?transport=tcp'], 'username' => 'u', 'credential' => 'p']]);
check('中継の返事が壊れていれば空', array_map('turn_parse', ['', 'x', '[]', '{"iceServers":null}', '{"iceServers":[1,{"urls":5}]}']), [[], [], [], [], []]);
