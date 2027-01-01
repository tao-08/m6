<?php
// アビーカジノ（lib/casino.php）のテスト。run.php から require して、run.php の check() を使う
declare(strict_types=1);

require_once __DIR__ . '/../lib/casino.php';

echo "アビーカジノ\n";

// スロット: 抽選の表から戻る割合を出す（10万回あたり）
check('スロット: 戻る割合は108%', array_sum(array_map(static fn(array $s): int => $s[0] * $s[1], CASINO_SLOT)) + CASINO_SLOT_CHERRY2, 108000);
check('スロット: 抽選の回数は10万以内', array_sum(array_column(CASINO_SLOT, 0)) + CASINO_SLOT_CHERRY2 < 100000, true);
check('スロット: チェリー2つは等倍、ほかの2つは0', [casino_slot_payout(['cherry', 'bell', 'cherry'], 100), casino_slot_payout(['bell', 'bell', 'cherry'], 100)], [100, 0]);
check('スロット: 引いた絵柄', array_diff(casino_slot_spin(), array_keys(CASINO_SLOT)), []);
$slotMults = array_map(static fn(int $i): float => casino_slot_high_mult($i * CASINO_SLOT_HIGH_WINDOW), range(0, 999));
$slotMultCounts = array_count_values(array_map('strval', $slotMults));
check('スロット: 20分枠内は同じ倍率', casino_slot_high_mult(1200) === casino_slot_high_mult(2399), true);
check('スロット: 倍率の候補は 1/1.5/2/5/0.7 のみ', array_diff(array_keys($slotMultCounts), ['1', '1.5', '2', '5', '0.7']), []);
check('スロット: 1倍が最も多く約60%', ($slotMultCounts['1'] ?? 0) > 500 && ($slotMultCounts['1'] ?? 0) < 700, true);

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

// 借金: 合計は総資産の10倍まで・1000万まで。総資産が少なくても10万まで
check('借りられる残り', [
    casino_loan_room(500, 0, 0), casino_loan_room(0, 100000, 0), casino_loan_room(0, 40000, 0),
    casino_loan_room(0, 0, 250000), casino_loan_room(0, 500000, 1000000), casino_loan_room(0, 0, 60000000), casino_loan_room(0, 20000000, 0),
], [100000, 0, 60000, 2500000, 4500000, 10000000, 0]);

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
check('1分あたり1100 × 強さの倍率', [casino_typical('reversi', 1), casino_typical('reversi', 4), casino_typical('mines', 3), casino_typical('toon', 'hard'), casino_typical('intro')], [2640, 9900, 33000, 3520, 1650]);
check('リバーシ: 20石差で想定額、石の差の影響は小さい、負けは0', [casino_reversi_pt(2, 20), casino_reversi_pt(2, 2), casino_reversi_pt(2, 0), casino_reversi_pt(2, -5)], [3300, 2558, 0, 0]);
check('マイン: 想定時間で想定額、速いほど多い', [casino_mines_pt(2, 300), casino_mines_pt(2, 120)], [5500, 8250]);
$g = [];
foreach ([100, 110, 1000] as $t) {
    play_tick($g, $t);
}
check('プレイ時間: 無操作は20秒まで', $g['active'], 30.0);
check('プレイ時間: 中央値', [play_median([]), play_median([3, 1, 2]), play_median([4, 1, 2, 3])], [null, 2.0, 2.5]);
check('報酬: 0点以下は0、最低100', array_map(static fn($a) => casino_reward_amount('block', $a, false), [-5, 0, 1, 300000, 1000000]), [0, 0, 100, 54000, 180000]);
check('報酬: ゲームごとの倍率', [casino_reward_amount('intro', 6000, false), casino_reward_amount('mines', 26667, false), casino_reward_amount('reversi', 6000, false),
    casino_reward_amount('daifugo', 1, false), casino_reward_amount('daifugo', 3600, false), casino_reward_amount('daifugo', 30000, false), casino_reward_amount('gakkiya', 3000, false)], [1800, 26667, 6000, 100, 10800, 90000, 3000]);
check('報酬: クレーンゲームは 5 倍', array_map(static fn($a) => casino_reward_amount('crane', $a, false), [0, 250, 2000, 3000]), [0, 1250, 10000, 15000]);
check('報酬: 2倍の日は丸めたあとに2倍', [casino_reward_amount('block', 1, true), casino_reward_amount('intro', 1000000, true), casino_reward_amount('intro', 1000000, true), casino_reward_amount('block', 1000000, true)], [200, 600000, 600000, 360000]);
$cycle = array_map(static fn($i) => casino_double_game(date('Y-m-d', strtotime("2026-12-25 +$i day"))), range(0, count(casino_games()) - 1));
sort($cycle);
$gameKeys = array_keys(casino_games());
sort($gameKeys);
check('2倍のゲームは毎日替わり、ひと回りで全部に当たる', $cycle, $gameKeys);
$pcts = array_map(static fn($i) => casino_day_pct('block', date('Y-m-d', strtotime("2026-12-25 +$i day"))), range(0, 199));
check('日替わりレート: 90〜110%で日ごとに変わる', [min($pcts), max($pcts), count(array_unique($pcts)) > 10], [90, 110, true]);
check('日替わりレート: 丸めたあとに掛ける', [casino_reward_amount('intro', 6000, false, 110), casino_reward_amount('intro', 90000, true, 90)], [1980, 48600]);
$rate = static fn(string $k, int $pct) => trim(strip_tags(casino_rate_text(CASINO_GAMES[$k], $pct)));
check('日替わりレート: 表示はその日の数字', [$rate('block', 96), $rate('daifugo', 90), $rate('toon', 106), $rate('gakkiya', 99), $rate('reversi', 100)],
    ['1pt＝ 0.173', '1pt＝ 2.7', '勝利で  2,226〜63,600', '順位で  891〜10,890', '勝利で  2,000〜15,000']);
check('報酬: 1回の上限はない', array_map(static fn($k) => casino_reward_amount($k, 1000000, false) === (int)(1000000 * CASINO_GAMES[$k]['rate']), array_keys(CASINO_GAMES)), array_fill(0, count(CASINO_GAMES), true));
check('報酬の返事の点数', casino_abby_view(['abby' => ['key' => 'k', 'by' => [10 => 500], 'pt' => [10 => 42]]], 10), ['abby' => ['n' => 500, 'key' => 'k', 'pt' => 42]]);
check('報酬の返事は本人の分だけ', [casino_abby_view(['abby' => ['key' => 'k', 'by' => [10 => 500, 20 => 0]]], 10), casino_abby_view(['abby' => ['key' => 'k', 'by' => [10 => 500]]], 20),
    casino_abby_view([], 10), casino_abby(0, 'k')], [['abby' => ['n' => 500, 'key' => 'k']], [], [], []]);
check('着けている持ち物は商品の順で複数返る', casino_owned([['item' => 'spacia', 'worn' => 1], ['item' => 'ring', 'worn' => 1], ['item' => 'bd2', 'worn' => 0]]),
    [['ring', 'bd2', 'spacia'], ['ring', 'spacia']]);
check('商品は71点で、fuzzface strat centaur を含む', [count(CASINO_ITEMS), isset(CASINO_ITEMS['fuzzface'], CASINO_ITEMS['strat'], CASINO_ITEMS['centaur'])], [71, true]);

check('参加報酬: 秒数に応じ、1勝負は30秒分まで', array_map(static fn($s) => casino_play_amount($s), [-5, 0, 5, 30, 9999]), [0, 0, 90, 540, 540]);

// マフ避け
foreach (CASINO_MUFF_COUNTS as $m) {
    $mines = casino_muff_mines($m);
    check("マフ避け: {$m}個は重複なしで0〜24", [count($mines), count(array_unique($mines)), array_diff($mines, range(0, 24))], [$m, $m, []]);
}
check('マフ避け: 倍率', array_map(static fn($k) => number_format(casino_muff_mult(3, $k), 2), [1, 3]), ['1.10', '1.45']);
$bad = [];
foreach (CASINO_MUFF_COUNTS as $m) {
    $p = 1.0; // k マス続けて安全な確率
    for ($k = 1; $k <= 25 - $m; $k++) {
        $p *= (25 - $m - $k + 1) / (25 - $k + 1);
        if (casino_muff_raw($m, $k) < 1000 && abs($p * casino_muff_mult($m, $k) - 0.97) > 1e-9) {
            $bad[] = "$m/$k";
        }
    }
}
check('マフ避け: 上限未満のどの k でも期待値 0.97', $bad, []);
$s = casino_muff_start(1000, [0, 1, 2]);
$v = casino_muff_view($s);
check('マフ避け: 開始時の view に位置が出ない', [$v['mines'], $v['pot'], $v['muffs'], number_format($v['next'], 2), casino_muff_act($s, 'cash')], [null, 0, 3, '1.10', null]);
$w = casino_muff_act($s, 'open', 3);
check('マフ避け: 安全なマス', [$w['n'], $w['over'], casino_muff_view($w)['pot'], casino_muff_view($w)['mines']], [1, false, 1102, null]);
check('マフ避け: できない手', array_map(static fn($c) => casino_muff_act($w, 'open', $c), [3, -1, 25, '4', 4.0, null]), array_fill(0, 6, null));
check('マフ避け: 降りる', array_intersect_key(casino_muff_act($w, 'cash'), ['over' => 1, 'outcome' => 1, 'payout' => 1]), ['over' => true, 'outcome' => 'cash', 'payout' => 1102]);
$l = casino_muff_act($w, 'open', 1);
$v = casino_muff_view($l);
check('マフ避け: 踏んだら没収', [$v['outcome'], $v['payout'], $v['pot'], $v['hit'], $v['mines'], $v['next'], casino_muff_act($l, 'open', 5)], ['lose', 0, 0, 1, [0, 1, 2], null, null]);
$open = static function (int $muffs): array {
    $s = casino_muff_start(100, range(0, $muffs - 1));
    for ($c = $muffs; $c < 25 && !$s['over']; $c++) {
        $s = casino_muff_act($s, 'open', $c);
    }
    return [count($s['opened']), $s['outcome'], $s['payout']];
};
// 3個は22マス目で約2231倍（21マスは約558倍）、10個は10マス目で約1056倍（9マスは約396倍）になり、上限で止まる
check('マフ避け: 1000倍で自動で降りる', [$open(3), $open(10)], [[22, 'cash', 100000], [10, 'cash', 100000]]);
$s = casino_muff_start(100, range(0, 23)); // 安全なマスが1つだけ
check('マフ避け: 全部開けたら自動で降りる', casino_muff_act($s, 'open', 24)['outcome'], 'cash');

// チンチロ: 216通りの役
$count = [];
foreach (range(1, 6) as $a) {
    foreach (range(1, 6) as $b) {
        foreach (range(1, 6) as $c) {
            [$hand, $point] = casino_cc_hand([$a, $b, $c]);
            $key = $hand . $point;
            $count[$key] = ($count[$key] ?? 0) + 1;
        }
    }
}
ksort($count);
$want = ['hifumi' => 6, 'none' => 108, 'pinzoro' => 1, 'shigoro' => 6];
foreach (range(1, 6) as $p) {
    $want["point$p"] = 15;
}
foreach (range(2, 6) as $p) {
    $want["zorome$p"] = 1;
}
ksort($want);
check('チンチロ: 216通りの役', $count, $want);
check('チンチロ: 役の数字', array_map('casino_cc_hand', [[5, 2, 2], [6, 4, 5], [3, 1, 2], [4, 4, 4], [1, 1, 1]]),
    [['point', 5], ['shigoro', null], ['hifumi', null], ['zorome', 4], ['pinzoro', null]]);
// 3回振ったあとの役の確率（目なし以外は 1 + 1/2 + 1/4 倍、目なしは 1/8）
$turns = [];
foreach ($count as $key => $n) {
    preg_match('/^([a-z]+)(\d?)$/', $key, $m);
    $turns[] = ['hand' => $m[1], 'point' => $m[2] === '' ? null : (int)$m[2], 'p' => $m[1] === 'none' ? 1 / 8 : $n / 216 * 1.75];
}
$rtp = 0.0;
foreach ($turns as $d) {
    foreach ($turns as $p) {
        $rtp += $d['p'] * $p['p'] * casino_cc_payout($d, $p, 1);
    }
}
check('チンチロ: 還元率 0.970 前後 (' . round($rtp, 5) . ')', abs($rtp - 0.97) <= 0.001, true);
check('チンチロ: 同じ目は親の勝ち', array_map(static fn($t) => casino_cc_payout($t, $t, 100), $turns), array_fill(0, count($turns), 0));
$die = static function (int ...$faces): callable {
    return static function () use (&$faces): int {
        return array_shift($faces);
    };
};
$t = casino_cc_turn($die(1, 2, 4, 1, 2, 4, 1, 2, 4, 6, 6, 6));
check('チンチロ: 振り直しは3回まで', [count($t['rolls']), $t['hand']], [3, 'none']);
$t = casino_cc_turn($die(1, 2, 4, 3, 3, 5, 6, 6, 6));
check('チンチロ: 役が出たら止まる', [$t['rolls'], $t['hand'], $t['point']], [[[1, 2, 4], [3, 3, 5]], 'point', 5]);
