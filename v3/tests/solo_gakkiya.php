<?php
// 楽器屋バイトの対戦の判定（lib/gakkiya.php の DB に触らない部分）。run.php から呼ぶ（check() は run.php のもの）
declare(strict_types=1);

require_once __DIR__ . '/../lib/gakkiya.php';

echo "楽器屋バイトの対戦\n";
check('席: 空いている最小の席・満席', [gky_free_seat([]), gky_free_seat([0, 2]), gky_free_seat([1, 2, 3]), gky_free_seat([0, 1, 2, 3])], [0, 1, 0, null]);

$p = static fn($uid, $seat, $age = 0, $hidden = false) => ['user_id' => $uid, 'seat' => $seat, 'age' => $age, 'hidden' => $hidden, 'keep' => 30, 'name' => "P$seat"];
check('離席: 5秒超か画面を見ていない', gky_away([$p(1, 0, 5), $p(2, 1, 6), $p(3, 2, 0, true)]), [0 => false, 1 => true, 2 => true]);
check('開始できるのは通信がある最小の席', [gky_starter([$p(1, 0, 31), $p(2, 2), $p(3, 3)]), gky_starter([$p(1, 0, 31)])], [2, null]);

check('ホスト: いれば交代しない', gky_host(2, [0 => false, 2 => false]), 2);
check('ホスト: 離れたら残りの最小の席', gky_host(0, [0 => true, 2 => false, 3 => false]), 2);
check('ホスト: 全員離れていれば交代しない', gky_host(1, [0 => true, 1 => true]), 1);
check('ホスト: いなくなった人は離れた扱い', gky_host(0, [1 => false]), 1);

$a = [500, 300, 100, 0];
$b = [500, 300, 100, 1];
$here = [0 => false, 1 => false, 2 => false];
check('結果: 2席が完全に一致', gky_judge([0 => $a, 2 => $a], $here, 130000, 100), ['money' => $a, 'winners' => [0], 'counted' => true]);
check('結果: 1件では待つ', gky_judge([0 => $a], $here, 130000, 9999), null);
check('結果: 不一致でも未送信の人がいれば待つ', gky_judge([0 => $a, 1 => $b], $here, 130000, 100), null);
$no = ['money' => null, 'winners' => [], 'counted' => false];
check('結果: 全員送って不一致', gky_judge([0 => $a, 1 => $b], [0 => false, 1 => false, 2 => true], 130000, 100), $no);
check('結果: 最初の結果から10秒', gky_judge([0 => $a], $here, 140000, 10000), $no);
check('結果: 開始から300秒', [gky_judge([], $here, 299999, null), gky_judge([], $here, 300000, null)], [null, $no]);
check('結果: 同点は全員が勝ち', gky_judge([0 => [9, 9, 0, 0], 1 => [9, 9, 0, 0]], $here, 130000, 0)['winners'], [0, 1]);
check('結果: CPU だけが1位', gky_judge([0 => [1, 2, 3, 9], 1 => [1, 2, 3, 9]], [0 => false, 1 => false], 130000, 0)['winners'], [3]);

$s = gky_start('hard', [$p(1, 0), $p(2, 2)], 0, 1000);
check('開始の形', [$s['phase'], $s['level'], $s['start'], $s['host'], $s['epoch'], $s['names'], $s['results'], $s['seed'] >= 1 && $s['seed'] <= 2147483647],
    ['play', 'hard', 1000, 0, 1, ['P0', null, 'P2', null], [], true]);
$moved = gky_advance($s, [0 => true, 2 => false], 2000);
check('ホスト交代で epoch が増える', [$moved['host'], $moved['epoch']], [2, 2]);
check('何もなければ null', gky_advance($s, [0 => false, 2 => false], 2000), null);
$s['results'] = [0 => $a, 2 => $a];
$end = gky_advance($s, [0 => false, 2 => false], 130000);
check('一致したら終了。終了後は進まない', [$end['phase'], $end['result']['counted'], gky_advance($end, [], 999999)], ['end', true, null]);
check('JSON を往復しても同じ', json_decode(json_encode($end), true) === $end, true);

check('金額の検証', array_map(static fn($m) => gky_money($m) !== null,
    [[0, 1, 2, 1000000], [0, 1, 2], [0, 1, 2, 3, 4], [-1, 0, 0, 0], [1000001, 0, 0, 0], [1.5, 0, 0, 0], ['1', 0, 0, 0], ['a' => 0, 'b' => 0, 'c' => 0, 'd' => 0], '0000']),
    [true, false, false, false, false, false, false, false, false]);
$msg = ['to' => 2, 'kind' => 'sdp', 'body' => 'x'];
check('送る内容: 正しい', gky_send([$msg], [0, 2], 0), [[2, 'sdp', 'x']]);
check('送る内容: 自分宛て・いない席・種類・長さ・型・件数', array_map(static fn($m) => gky_send($m, [0, 2], 0),
    [[['to' => 0] + $msg], [['to' => 1] + $msg], [['to' => '2'] + $msg], [['kind' => 'x'] + $msg], [['body' => str_repeat('a', 8001)] + $msg],
        [['body' => 1] + $msg], ['x'], array_fill(0, 7, $msg), 'x']), array_fill(0, 9, null));

$view = gky_view(['phase' => 'wait', 'level' => 'normal'], [$p(10, 0), $p(20, 2)], 10);
check('待機の返事: 席と開始できる人', [$view['me'], $view['canStart'], $view['seats'][1], $view['seats'][2]['me']], [0, true, null, false]);
check('待機の返事: user_id を返さない', str_contains((string)json_encode($view), 'user_id'), false);
check('待機の返事: 参加していない人', array_intersect_key(gky_view(['phase' => 'wait', 'level' => 'easy'], [$p(10, 0)], 99), ['me' => 1, 'canStart' => 1]), ['me' => null, 'canStart' => false]);
