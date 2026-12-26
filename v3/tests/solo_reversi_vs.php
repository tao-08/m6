<?php
// 部員どうしのリバーシのルール（lib/reversi_vs.php の DB に触らない部分）。run.php から呼ぶ（check() は run.php のもの）
declare(strict_types=1);

require_once __DIR__ . '/../lib/reversi_vs.php';

echo "リバーシの対戦\n";
check('強さ: 記録なし・N=1', [rvv_power(null, 0), rvv_power(null, 5), rvv_power(1, 1)], [5, 5, 7]);
check('強さ: N=3', array_map(static fn($r) => rvv_power($r, 3), [1, 2, 3]), [7, 6, 5]);
check('強さ: N=7 の境目', array_map(static fn($r) => rvv_power($r, 7), [3, 4, 5, 6]), [7, 6, 6, 5]);
check('最弱の対人でもコンピューター戦の最強より高い', rvv_power(null, 0) > 4, true);

$s = rvv_start([10 => 4, 20 => 6], 1000);
check('開始の形', [$s['phase'], $s['turn'], $s['n'], $s['at'], $s['board'] === rv_new_board()], ['play', 1, 0, 1000, true]);
check('席と強さは対応する', [$s['seats'][1] + $s['seats'][2], $s['power'][1] === ($s['seats'][1] === 10 ? 4 : 6)], [30, true]);
$s = ['seats' => [1 => 10, 2 => 20], 'power' => [1 => 4, 2 => 6]] + $s;

$after = rvv_move($s, 19, 2000);
check('打つと相手の番', [$after['turn'], $after['n'], $after['last'], $after['pass'], $after['at']], [2, 1, 19, null, 2000]);

// solo_reversi.php のパスと同じ盤
$board = array_fill(0, 64, 0);
$board[1] = $board[57] = 2;
$board[2] = $board[56] = 1;
$passed = rvv_move(['board' => $board] + $s, 0, 2000);
check('相手が打てなければパスして自分の番のまま', [$passed['phase'], $passed['turn'], $passed['pass']], ['play', 1, 2]);
$end = rvv_move($passed, 58, 3000);
check('両者とも打てなければ終局。点数は石の差 × 負けた側の強さ', [$end['phase'], $end['result']['winner'], $end['result']['reason'], $end['result']['score'],
    $end['result']['score'] === ($end['result']['black'] - $end['result']['white']) * 600], ['end', 1, 'count', 3600, true]);

$win = rvv_finish($after, 1, 'resign');   // 黒 4 白 1
$lose = rvv_finish($after, 2, 'resign');
check('降参: 勝っている側の勝ち・負けている側の勝ち（最低でも1石差）', [$win['result']['score'], $lose['result']['score']], [1800, 400]);
check('アビー: 打ち切れば casino_reversi_pt、降参は石の差に比例', [$end['result']['reward'], $win['result']['reward']],
    [casino_reversi_pt(2, abs($end['result']['black'] - $end['result']['white'])), 495]);
check('引き分けは 0 点', rvv_finish($s, 0, 'count')['result']['score'], 0);

$here = [1 => false, 2 => false];
check('時間切れ前は進めない', rvv_step($s, 1000 + 59999, $here), null);
check('60 秒で1手', rvv_step($s, 61000, $here)['n'], 1);
$gone = [1 => true, 2 => false];
check('離れた人も開始から60秒は待つ', [rvv_step($s, 60999, $gone), rvv_step($s, 61000, $gone)['n']], [null, 1]);
$late = ['at' => 100000] + $s;
check('猶予のあとは、離席の人は 5 秒', [rvv_step($late, 104999, $gone), rvv_step($late, 105000, $gone)['n']], [null, 1]);
$old = $s;
unset($old['start']);
check('start の無い部屋は今までどおり', [rvv_step($old, 5999, $gone), rvv_step($old, 6000, $gone)['n']], [null, 1]);
$both = rvv_step($s, 999000, [1 => true, 2 => true]);
check('2人とも離席なら打たずに時間を計り直す', [$both['n'], $both['at']], [0, 999000]);
check('黒の代打ちは合法', in_array(rvv_step($s, 61000, $here)['last'], rv_legal($s['board'], 1), true), true);
check('白の代打ちは合法', in_array(rvv_step($after, 62000, $here)['last'], rv_legal($after['board'], 2), true), true);
check('JSON を往復しても同じ', [json_decode(json_encode($s), true) === $s, json_decode(json_encode($end), true) === $end], [true, true]);

$players = [['user_id' => 10, 'age' => 0, 'name' => 'A'], ['user_id' => 20, 'age' => 20, 'name' => 'B']];
$watch = rvv_view($s, $players, 99, 1000);
check('観戦者には打てる場所を出さない', [$watch['member'], $watch['me'], $watch['legal'], $watch['seats'][2]['away']], [false, null, [], true]);
check('手番の参加者には打てる場所を出す', [rvv_view($s, $players, 10, 1000)['legal'], rvv_view($s, $players, 20, 1000)['legal']], [[19, 26, 37, 44], []]);
$json = json_encode([$watch, rvv_view(['phase' => 'wait'], [$players[0]], 99, 0)]);
check('user_id を返さない', [str_contains($json, 'user_id'), preg_match('/:(10|20)[,}]/', json_encode($watch['seats']))], [false, 0]);
$win['result']['best'] = $win['result']['month_best'] = true;
check('自己ベストの更新は勝者にだけ', array_map(static fn($u) => rvv_view($win, $players, $u, 0)['result']['best'], [10, 20, 99]), [true, false, false]);
