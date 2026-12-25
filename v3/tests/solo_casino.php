<?php
// アビーカジノ（lib/casino.php）のテスト。run.php から require して、run.php の check() を使う
declare(strict_types=1);

require_once __DIR__ . '/../lib/casino.php';

echo "アビーカジノ\n";

// スロット: 重み通りに並べた 20 コマ × 3 リールの全 8000 通り
$strip = [];
foreach (CASINO_SLOT as $id => [$weight]) {
    $strip = array_merge($strip, array_fill(0, $weight, $id));
}
$sum = 0;
foreach ($strip as $a) {
    foreach ($strip as $b) {
        foreach ($strip as $c) {
            $sum += casino_slot_payout([$a, $b, $c], 1);
        }
    }
}
check('スロット: 重みの合計と還元率', [count($strip), $sum], [20, 7585]);
check('スロット: pick 2つは等倍、ほかの2つは0', [casino_slot_payout(['pick', 'mic', 'pick'], 100), casino_slot_payout(['mic', 'mic', 'pick'], 100)], [100, 0]);
check('スロット: 引いた絵柄', array_diff(casino_slot_spin(), array_keys(CASINO_SLOT)), []);

// ルーレット: どの賭け方も 37 通りの合計が 36 倍
$kinds = [['red', null], ['black', null], ['odd', null], ['even', null], ['low', null], ['high', null], ['dozen', 1], ['dozen', 2], ['dozen', 3]];
foreach (range(0, 36) as $v) {
    $kinds[] = ['number', $v];
}
$bad = [];
foreach ($kinds as [$kind, $value]) {
    $sum = 0;
    foreach (range(0, 36) as $n) {
        $sum += casino_roulette_payout($n, [['kind' => $kind, 'value' => $value, 'amount' => 100]])[0];
    }
    if ($sum !== 3600) {
        $bad[] = "$kind $value";
    }
}
check('ルーレット: 全部の賭け方の還元率が 36/37', $bad, []);
$bets = casino_roulette_bets([['kind' => 'red', 'amount' => 100], ['kind' => 'number', 'value' => 0, 'amount' => 200]]);
check('ルーレット: 0 は number だけ当たる', casino_roulette_payout(0, $bets), [7200, [1]]);
$one = static fn(array $b) => casino_roulette_bets([$b]) !== null;
check('ルーレット: 正しくない賭け', array_map($one, [
    ['kind' => 'number', 'value' => 37, 'amount' => 100], ['kind' => 'number', 'value' => '1', 'amount' => 100],
    ['kind' => 'dozen', 'value' => 0, 'amount' => 100], ['kind' => 'red', 'value' => 1, 'amount' => 100],
    ['kind' => 'x', 'amount' => 100], ['kind' => 'red', 'amount' => 99],
]), array_fill(0, 6, false));
$num = static fn(int $v, int $a) => ['kind' => 'number', 'value' => $v, 'amount' => $a];
check('ルーレット: 同じ賭け方2つ・合計超過・0点・51点', [
    casino_roulette_bets([$num(1, 100), $num(1, 100)]), casino_roulette_bets([$num(1, 500001), $num(2, 500000)]),
    casino_roulette_bets([]), casino_roulette_bets(array_map(static fn($v) => $num($v % 37, 100), range(0, 50))),
], [null, null, null, null]);

check('賭け金の検証', array_map('casino_is_bet', ['100', 100.0, -100, 99, 1000001, null, 100, 1000000]),
    [false, false, false, false, false, false, true, true]);

// ブラックジャック
$cards = static fn(int ...$ranks) => array_map(static fn($r) => ['rank' => $r, 'suit' => 0], $ranks);
check('合計: A は 11 か 1', array_map(static fn($r) => casino_bj_total($cards(...$r)),
    [[1, 13], [1, 1], [1, 1, 9], [1, 5, 13], [11, 12, 2], [1, 6]]), [21, 12, 21, 16, 22, 17]);
$deal = static fn(int ...$ranks) => casino_bj_deal(101, $cards(...$ranks)); // 人, ディーラー, 人, ディーラー, 以降の山
$out = static fn(array $s) => [$s['over'], $s['outcome'], $s['payout']];
check('配った時点: 人だけ BJ は 2.5 倍切り捨て', $out($deal(1, 9, 13, 8)), [true, 'blackjack', 252]);
check('配った時点: 両方 BJ は引き分け', $out($deal(1, 1, 13, 12)), [true, 'push', 101]);
check('配った時点: ディーラーだけ BJ', $out($deal(10, 1, 9, 13)), [true, 'lose', 0]);
$s = $deal(10, 10, 9, 8);
check('stand: 勝ちは 2 倍', $out(casino_bj_act($s, 'stand')), [true, 'win', 202]);
check('stand: 引き分けは等倍', $out(casino_bj_act($deal(10, 10, 8, 8), 'stand')), [true, 'push', 101]);
check('stand: 負け', $out(casino_bj_act($deal(10, 10, 7, 8), 'stand')), [true, 'lose', 0]);
check('ディーラーはソフト17で止まる', casino_bj_act($deal(10, 1, 8, 6, 5), 'stand')['dealer'], $cards(1, 6));
check('ディーラーは16以下で引き、バーストは勝ち', $out(casino_bj_act($deal(10, 10, 2, 6, 13), 'stand')), [true, 'win', 202]);
check('hit でバースト', $out(casino_bj_act($deal(10, 10, 9, 7, 5), 'hit')), [true, 'lose', 0]);
$h = casino_bj_act($deal(10, 10, 5, 7, 6), 'hit');
check('21 になったら自動で stand', [$out($h), $h['n']], [[true, 'win', 202], 1]);
$d = casino_bj_act($deal(5, 10, 6, 8, 2), 'double');
check('double: 1枚引いて終了、賭け金は倍', [$d['bet'], count($d['player']), $out($d)], [202, 3, [true, 'lose', 0]]);
$h = casino_bj_act($deal(2, 10, 3, 7, 4), 'hit');
check('3枚目のあとは double できない・終了後は打てない', [casino_bj_act($h, 'double'), casino_bj_act($d, 'hit'), casino_bj_act($h, 'x')], [null, null, null]);
$v = casino_bj_view($s);
check('進行中の view: 伏せ札と山札を出さない', [$v['dealer'], $v['dealer_total'], isset($v['deck']), $v['can_double']], [$cards(10), null, false, true]);
$deck = casino_bj_deck();
check('52枚の山札', count(array_unique(array_map(static fn($c) => $c['rank'] . '-' . $c['suit'], $deck))), 52);

// ハイ＆ロー
$card = static fn(int $r) => ['rank' => $r, 'suit' => 0];
$s = casino_hl_start(1000, $card(8));
check('開始時の view', [casino_hl_view($s)['pot'], casino_hl_view($s)['high'], casino_hl_act($s, 'cash')], [0, ['mult' => 0.97 * 13 / 6], null]);
$w = casino_hl_act($s, 'high', $card(9));
check('当たりと倍率', [$w['wins'], casino_hl_view($w)['pot'], $w['over']], [1, (int)floor(1000 * 0.97 * 13 / 6), false]);
check('降りる', array_intersect_key(casino_hl_act($w, 'cash'), ['over' => 1, 'outcome' => 1, 'payout' => 1]), ['over' => true, 'outcome' => 'cash', 'payout' => 2101]);
$l = casino_hl_act($s, 'high', $card(8));
check('同じ数字は負け', [$l['over'], $l['outcome'], $l['payout'], casino_hl_view($l)['pot']], [true, 'lose', 0, 0]);
check('確率0の側は選べない', [casino_hl_act(casino_hl_start(100, $card(14)), 'high', $card(2)), casino_hl_act(casino_hl_start(100, $card(2)), 'low', $card(3)),
    casino_hl_view(casino_hl_start(100, $card(14)))['high']], [null, null, null]);
$t = casino_hl_start(100, $card(2));
for ($i = 0; $i < 10; $i++) { // 当たりやすい側を 10 回
    $t = casino_hl_act($t, $i % 2 ? 'low' : 'high', $card($i % 2 ? 2 : 14));
}
check('10連勝で自動で降りる', [$t['over'], $t['outcome'], $t['wins']], [true, 'cash', 10]);
$big = casino_hl_start(100, $card(13));
for ($i = 0; $i < 3 && !$big['over']; $i++) { // 1/13 を続けて当てる
    $big = casino_hl_act($big, $i % 2 ? 'low' : 'high', $card($i % 2 ? 2 : 14));
    $big['cards'][count($big['cards']) - 1] = $card($i % 2 ? 13 : 3);
}
check('倍率は1000で止まって自動で降りる', [$big['over'], $big['payout']], [true, 100000]);
$worst = 0.0;
foreach (range(2, 14) as $r) {
    foreach (['high', 'low'] as $side) {
        $sum = 0;
        foreach (range(2, 14) as $next) {
            $n = casino_hl_act(casino_hl_start(1000000, $card($r)), $side, $card($next));
            if ($n !== null) {
                $sum += $n['over'] ? $n['payout'] : casino_hl_pot($n);
            }
        }
        if (casino_hl_prob($r, $side) > 0) {
            $worst = max($worst, abs($sum / 13 / 1000000 - 0.97));
        }
    }
}
check('どの数字・側でも期待値 0.97', $worst < 0.00001, true);

// ほかのゲームの報酬
check('報酬: 0以下は0、500〜5000に丸める', array_map(static fn($a) => casino_reward_amount($a, 0), [-5, 0, 1, 500, 1234, 9000]), [0, 0, 500, 500, 1234, 5000]);
check('報酬: 1日の残り枠で切る', [casino_reward_amount(5000, 28000), casino_reward_amount(100, 29900), casino_reward_amount(500, 30000), casino_reward_amount(500, 31000)], [2000, 100, 0, 0]);
check('報酬の返事は本人の分だけ', [casino_abby_view(['abby' => ['key' => 'k', 'by' => [10 => 500, 20 => 0]]], 10), casino_abby_view(['abby' => ['key' => 'k', 'by' => [10 => 500]]], 20),
    casino_abby_view([], 10), casino_abby(0, 'k')], [['abby' => ['n' => 500, 'key' => 'k']], [], [], []]);
check('商品は29点で、スロットの絵柄 muff strat centaur を含む', [count(CASINO_ITEMS), isset(CASINO_ITEMS['muff'], CASINO_ITEMS['strat'], CASINO_ITEMS['centaur'])], [29, true]);
