<?php
/**
 * =====================================================================
 *  lib/daifugo.php — 大富豪のルールと部屋の読み書き
 * =====================================================================
 *  前半はDBを触らない純粋な関数（時刻はミリ秒の整数を引数で渡す）、後半がDBの関数。
 *  カードは 0〜53。0〜51: スート = c÷13（0♠ 1♥ 2♦ 3♣）、強さ = c%13（0='3' … 5='8' … 8='J' … 12='2'）。52・53 = ジョーカー。
 *  状態（daifugo_room.state の JSON）の席は常に4つ。seats[i] = user_id（null は CPU）。
 * =====================================================================
 */
declare(strict_types=1);
require_once __DIR__ . '/ranking.php';
require_once __DIR__ . '/versus.php';
require_once __DIR__ . '/casino.php';

const DFG_RULES = ['yagiri' => true, 'kaidan' => true, 'spade3' => true, 'shibari' => false, 'back11' => false, 'miyako' => false,
    'skip5' => false, 'rev9' => false, 'suna' => false, 'nana7' => false, 'sute10' => false, 'kinshi' => false, 'kaidankaku' => false,
    'kazu' => false, 'emperor' => false, 'gekoku' => false, 'bomb12' => false,
    'yagiri_nokaidan' => false, 'kinshi_spade3' => false, 'blind' => false,
    'start_loser' => false, 'start_renmei' => false];
const DFG_GAMES = [1, 3, 4, 5];
const DFG_CPU_MS = 1500;
const DFG_CPU_GROUP = 0.15; // CPU の評価: 組が1つ残るごとの重み
const DFG_CPU_SHED = 0.7;   // CPU の評価: 7渡し・10捨てで減らせる札の重み
const DFG_CPU_KEEP = 0.4;   // CPU の評価: 強い札を使う重み（大きいほど温存する）
const DFG_CPU_LOCK = 1.0;   // CPU の評価: しばって親を取り返せることの重み
const DFG_CPU_SINGLE = 0.8; // CPU の評価: 返せる札が1枚残るごとに、親を取れる見込みに掛ける
const DFG_CPU_GROUPED = 0.6; // CPU の評価: 返せる組を持つ相手が、それを出す見込み
const DFG_CPU_JOKER = 1.6;  // CPU の評価: ジョーカーを手放す重み（残りが少ないほど軽くする）
const DFG_CPU_BOMB = 0.15; // CPU の評価: 12ボンバーで相手の強い札を減らす重み
const DFG_HUMAN_MS = 30000;
const DFG_AWAY_MS = 5000;
const DFG_RESULT_MS = 8000;
const DFG_AWAY_SEC = 15;   // これより長く通信がなければ「離れている」
const DFG_ALIVE_SEC = 30;  // 募集一覧・ホスト・開始時に「いる」とみなす
const DFG_TITLES = [1 => '大富豪', 2 => '富豪', 3 => '貧民', 4 => '大貧民'];

function dfg_rank(int $c): int
{
    return $c >= 52 ? 13 : $c % 13;
}

/** 数字の強さ。ジョーカー（13）は向きに関係なく最強 */
function dfg_power(int $rank, bool $reversed): int
{
    return $reversed && $rank < 13 ? 12 - $rank : $rank;
}

/** 弱い順（$reversed を渡さなければ向きは考えない） */
function dfg_sort(array $cards, bool $reversed = false): array
{
    usort($cards, static fn($a, $b) => [dfg_power(dfg_rank($a), $reversed), $a] <=> [dfg_power(dfg_rank($b), $reversed), $b]);
    return $cards;
}

function dfg_reversed(array $s): bool
{
    return $s['rev'] !== $s['back'];
}

/** 札の組の読み方（組 → 階段 → エンペラー）。rank は組の数字、階段とエンペラーは一番下の数字。読み方が複数あれば強い順 */
function dfg_combos(array $cards, bool $kaidan, bool $reversed, bool $emperor = false): array
{
    $n = count($cards);
    $natural = array_values(array_filter($cards, static fn($c) => $c < 52));
    $ranks = array_map('dfg_rank', $natural);
    if (!$natural) {
        return $n === 1 || $n === 2 ? [['type' => 'set', 'rank' => 13, 'n' => $n]] : [];
    }
    $out = [];
    if (count(array_unique($ranks)) === 1) {
        $out[] = ['type' => 'set', 'rank' => $ranks[0], 'n' => $n];
    }
    $suits = count(array_unique(array_map(static fn($c) => intdiv($c, 13), $natural)));
    $type = null;
    if (count(array_unique($ranks)) === count($ranks) && max($ranks) - min($ranks) < $n) {
        if ($kaidan && $n >= 3 && $n <= 13 && $suits === 1) {
            $type = 'seq';
        } elseif ($emperor && $n === 4 && count($natural) >= 3 && $suits === count($natural)) {
            $type = 'emp';
        }
    }
    if ($type !== null) {
        // 穴を埋めて余ったジョーカーの分だけ読み方がある。階段のジョーカーは一番強い札の外（2の上、革命中は3の下）にも置ける
        $min = $type === 'seq' && $reversed ? -1 : 0;
        $max = $type === 'seq' && !$reversed ? 14 - $n : 13 - $n;
        $los = range(max($min, max($ranks) - $n + 1), min(min($ranks), $max));
        foreach ($reversed ? $los : array_reverse($los) as $lo) {
            $out[] = ['type' => $type, 'rank' => $lo, 'n' => $n];
        }
    }
    return $out;
}

/** これを超える組がない（ジョーカー2枚の組・6枚の組・最強の階段） */
function dfg_top(array $combo, bool $reversed): bool
{
    if ($combo['type'] === 'set') {
        return $combo['n'] === 6 || ($combo['rank'] === 13 && $combo['n'] === 2);
    }
    return $combo['type'] === 'seq' && ($reversed ? $combo['rank'] === -1 : $combo['rank'] + $combo['n'] === 14);
}

/** 今の場に出せるなら組の読み方、出せなければ null。出せる組の列挙と、送られた札の判定の両方がこれを使う */
function dfg_judge(array $cards, array $s, bool $stairs = false): ?array
{
    $field = $s['field'];
    if ($s['rules']['spade3'] && $cards === [0] && $field !== null && $field['n'] === 1 && $field['rank'] === 13) {
        return ['type' => 'set', 'rank' => 0, 'n' => 1, 'spade3' => true];
    }
    $natural = array_filter($cards, static fn($c) => $c < 52);
    if (!$stairs && $s['rules']['suna'] && count($cards) === 3 && $natural && !array_filter($natural, static fn($c) => dfg_rank($c) !== 0)) {
        return ['type' => 'set', 'rank' => 0, 'n' => 3, 'suna' => true];
    }
    if ($s['lock'] !== null) {
        foreach ($cards as $c) {
            if ($c < 52 && !in_array(intdiv($c, 13), $s['lock'], true)) {
                return null;
            }
        }
    }
    $reversed = dfg_reversed($s);
    foreach (dfg_combos($cards, $s['rules']['kaidan'], $reversed, $s['rules']['emperor']) as $combo) {
        if ($stairs && $combo['type'] !== 'seq') { // 場が空で、組でなく階段を選んだとき
            continue;
        }
        if ($field === null || ($combo['type'] === $field['type'] && $combo['n'] === $field['n']
            && dfg_power($combo['rank'], $reversed) > dfg_power($field['rank'], $reversed)
            && (!$s['nlock'] || $combo['rank'] === 13 || dfg_power($combo['rank'], $reversed) === dfg_power($field['rank'], $reversed) + 1))) {
            return $combo;
        }
    }
    return null;
}

/** $items から $k 個を選ぶ全通り */
function dfg_choose(array $items, int $k): array
{
    if ($k === 0) {
        return [[]];
    }
    $out = [];
    for ($i = 0; $i <= count($items) - $k; $i++) {
        foreach (dfg_choose(array_slice($items, $i + 1), $k - 1) as $rest) {
            $out[] = [$items[$i], ...$rest];
        }
    }
    return $out;
}

/** 手札で出せる組のすべて。[['cards' => […], 'combo' => […]], …] */
function dfg_moves(array $hand, array $s): array
{
    $jokers = array_values(array_filter($hand, static fn($c) => $c >= 52));
    $sets = [];
    $runs = [];
    foreach ($hand as $c) {
        if ($c < 52) {
            $sets[$c % 13][] = $c;
            $runs[intdiv($c, 13)][$c % 13] = $c;
        }
    }
    $found = [];
    // $pool の自然札 1 枚以上 + ジョーカー $j 枚で、合わせて $n 枚
    $add = static function (array $pool, int $n, int $j) use ($jokers, &$found): void {
        if ($n - $j < 1 || $n - $j > count($pool)) {
            return;
        }
        foreach (dfg_choose($pool, $n - $j) as $a) {
            foreach (dfg_choose($jokers, $j) as $b) {
                $cards = [...$a, ...$b];
                sort($cards);
                $found[implode(',', $cards)] = $cards;
            }
        }
    };
    for ($j = 0; $j <= count($jokers); $j++) {
        foreach ($sets as $pool) {
            for ($n = $j + 1; $n <= count($pool) + $j; $n++) {
                $add($pool, $n, $j);
            }
        }
        if ($s['rules']['kaidan']) {
            foreach ($runs as $suit) {
                for ($lo = 0; $lo <= 10; $lo++) {
                    for ($n = 3; $lo + $n <= 13; $n++) {
                        $add(array_values(array_intersect_key($suit, array_flip(range($lo, $lo + $n - 1)))), $n, $j);
                    }
                }
            }
        }
    }
    if ($s['rules']['emperor'] && ($s['field'] === null || $s['field']['type'] === 'emp')) {
        $natural = array_values(array_filter($hand, static fn($c) => $c < 52));
        for ($lo = 0; $lo <= 9; $lo++) {
            $pool = array_values(array_filter($natural, static fn($c) => $c % 13 >= $lo && $c % 13 < $lo + 4));
            $add($pool, 4, 0);
            if ($jokers) {
                $add($pool, 4, 1);
            }
        }
    }
    foreach ([1, 2] as $k) {
        foreach (dfg_choose($jokers, $k) as $cards) {
            $found[implode(',', $cards)] = $cards;
        }
    }
    $moves = [];
    foreach ($found as $cards) {
        if (($combo = dfg_judge($cards, $s)) !== null) {
            $moves[] = ['cards' => $cards, 'combo' => $combo];
        }
    }
    return $moves;
}

/** 出した組の中の数字 $rank の枚数。組なら組にしたジョーカーも数え、階段は自然札だけ */
function dfg_count(array $cards, array $combo, int $rank): int
{
    if ($combo['type'] === 'set') {
        return $combo['rank'] === $rank ? $combo['n'] : 0;
    }
    return in_array($rank, array_map('dfg_rank', $cards), true) ? 1 : 0;
}

/** 出す前の状態で見た、渡す・捨てる・指定する枚数と、禁止の札を含むか */
function dfg_effects(array $s, array $cards, array $combo): array
{
    $bomb = $s['rules']['bomb12'] ? dfg_count($cards, $combo, 9) : 0;
    return [
        'bomb' => $bomb,
        'give' => $s['rules']['nana7'] ? dfg_count($cards, $combo, 4) : 0,
        'drop' => $s['rules']['sute10'] ? dfg_count($cards, $combo, 7) : 0,
        'foul' => $s['rules']['kinshi'] && ($bomb || dfg_foul_cards($cards, $combo, $s['rules'], dfg_reversed($s))),
    ];
}

/** 8切りになる組か */
function dfg_cuts(array $cards, array $combo, array $rules): bool
{
    return $rules['yagiri'] && !($rules['yagiri_nokaidan'] && $combo['type'] === 'seq') && in_array(5, array_map('dfg_rank', $cards), true);
}

/** 禁止上がりになる札を含むか: ジョーカー・2（強さが逆なら3）・8（8切りにならない階段は除く）・♠3の1枚 */
function dfg_foul_cards(array $cards, array $combo, array $rules, bool $reversed): bool
{
    $ranks = array_map('dfg_rank', $cards);
    return array_intersect($ranks, [13, $reversed ? 0 : 12]) !== []
        || (in_array(5, $ranks, true) && !($rules['yagiri_nokaidan'] && $combo['type'] === 'seq'))
        || ($rules['kinshi_spade3'] && array_values($cards) === [0]);
}

/**
 * CPU から見えるもの。相手の手札は枚数だけで、中身は見ない。
 * unseen = 自分の手札にも出た札にもない札（数字 => スートの配列。ジョーカーは 13）
 */
function dfg_eye(array $s, int $seat): array
{
    $counts = [];
    foreach ($s['hands'] as $i => $h) {
        if ($i !== $seat && $s['place'][$i] === null) {
            $counts[] = count($h);
        }
    }
    $unseen = array_fill(0, 14, []);
    foreach (array_diff(range(0, 53), $s['hands'][$seat], $s['out']) as $c) {
        $unseen[dfg_rank($c)][] = intdiv($c, 13);
    }
    return ['rules' => $s['rules'], 'most' => max($counts ?: [0]), 'active' => count($counts), 'unseen' => $unseen, 'memo' => []];
}

/** その組を出したとき、そのまま親を取れる見込み（0〜1）。$lock・$nlock = 出したあとのしばり */
function dfg_win(array $cards, array $combo, array $eye, bool $reversed, ?array $lock = null, bool $nlock = false): float
{
    $rules = $eye['rules'];
    $n = $combo['n'];
    if ($n > $eye['most'] || isset($combo['suna']) || isset($combo['spade3']) || dfg_cuts($cards, $combo, $rules) || (!$rules['suna'] && dfg_top($combo, $reversed))
        || ($rules['suna'] && $combo['type'] === 'set' && $n === 3 && $combo['rank'] === 0)) {
        return 1.0;
    }
    if ($rules['back11'] && dfg_count($cards, $combo, 8)) {
        $reversed = !$reversed;
    }
    $power = dfg_power($combo['rank'], $reversed);
    if ($combo['type'] !== 'set') {
        $win = 0.6 + 0.4 * $power / 13;
    } elseif ($combo['rank'] === 13) {
        $win = $n === 1 && $rules['spade3'] && in_array(0, $eye['unseen'][0], true) ? 0.9 : 1.0;
    } else {
        $win = 1.0;
        $jokers = count($eye['unseen'][13]);
        foreach ($eye['unseen'] as $rank => $suits) { // 返せる札が残っている数字ごとに下げる
            $up = dfg_power($rank, $reversed) - $power;
            if ($up <= 0 || ($nlock && $up > 1 && $rank < 13)) {
                continue;
            }
            $k = count($lock === null || $rank === 13 ? $suits : array_intersect($suits, $lock));
            if ($n === 1) {
                $win *= DFG_CPU_SINGLE ** $k;
            } elseif ($k && $k + ($rank === 13 ? 0 : $jokers) >= $n) {
                // 1人がそろえて持っている見込み。ジョーカーが要るなら低い
                $win *= 1 - DFG_CPU_GROUPED * ($k < $n ? 0.15 : ([2 => [2 => 0.33, 3 => 0.78, 4 => 1], 3 => [3 => 0.11, 4 => 0.33]][$n][$k] ?? 0.04));
            }
        }
    }
    if ($rules['skip5'] && ($k = dfg_count($cards, $combo, 2))) {
        $win += (1 - $win) * min(1, $k / max(1, $eye['active']));
    }
    return $win;
}

/** 手札を組に分ける分け方。まず階段を2本まで抜き、残りは同じ数字でまとめる。ジョーカーは1枚ずつ */
function dfg_splits(array $hand, bool $kaidan): array
{
    $sets = [];
    $suits = [];
    foreach ($hand as $c) {
        $sets[$c >= 52 ? $c : $c % 13][] = $c; // ジョーカー（52・53）は別々の組
        if ($c < 52) {
            $suits[intdiv($c, 13)][$c % 13] = $c;
        }
    }
    $out = [array_values($sets)];
    if (!$kaidan) {
        return $out;
    }
    $runs = [];
    foreach ($suits as $suit) {
        for ($lo = 0; $lo <= 10; $lo++) {
            for ($run = [], $r = $lo; isset($suit[$r]); $r++) {
                $run[] = $suit[$r];
                if (count($run) >= 3) {
                    $runs[] = $run;
                }
            }
        }
    }
    foreach ($runs as $i => $a) {
        $rest = array_diff($hand, $a);
        $out[] = [$a, ...dfg_splits($rest, false)[0]];
        foreach (array_slice($runs, $i + 1) as $b) {
            if (!array_intersect($a, $b)) {
                $out[] = [$a, $b, ...dfg_splits(array_diff($rest, $b), false)[0]];
            }
        }
    }
    return $out;
}

/** 手札を出しきるまでに、親を手放す回数の見込み。小さいほどよい手札 */
function dfg_cost(array $hand, array &$eye, bool $rev): float
{
    if (!$hand) {
        return 0.0;
    }
    $rules = $eye['rules'];
    $best = INF;
    foreach (dfg_splits($hand, $rules['kaidan']) as $groups) {
        $losses = [];
        $last = -3; // 最後の組は親を取れなくてよい。禁止の札しか残らないなら、大きく下げる
        $shed = 0;
        foreach ($groups as $g) {
            $key = ($rev ? 'r' : '') . implode(',', $g);
            if (!isset($eye['memo'][$key])) { // 同じ組は、分け方が違っても何度も出てくる
                $ranks = array_map('dfg_rank', $g);
                $combo = ['type' => count(array_unique($ranks)) === 1 ? 'set' : 'seq', 'rank' => min($ranks), 'n' => count($g)];
                $eye['memo'][$key] = [
                    1 - dfg_win($g, $combo, $eye, $rev),
                    $rules['kinshi'] && (dfg_foul_cards($g, $combo, $rules, $rev) || ($rules['bomb12'] && dfg_count($g, $combo, 9))),
                    ($rules['nana7'] ? dfg_count($g, $combo, 4) : 0) + ($rules['sute10'] ? dfg_count($g, $combo, 7) : 0),
                ];
            }
            [$loss, $foul, $k] = $eye['memo'][$key];
            $losses[] = $loss;
            $shed += $k;
            if (!$foul) {
                $last = max($last, $loss);
            }
        }
        $cost = array_sum($losses) + DFG_CPU_GROUP * count($groups) - $last;
        if ($shed) { // 7渡し・10捨てで、弱い札を減らせる
            rsort($losses);
            $cost -= DFG_CPU_SHED * array_sum(array_slice($losses, 1, $shed));
        }
        $best = min($best, $cost);
    }
    return $best;
}

/** CPU が手放す札（交換・7渡し・10捨て）を $n 枚。残りの手札が最もよくなるように選ぶ */
function dfg_shed(array $s, int $seat, int $n, ?array &$eye = null): array
{
    $eye ??= dfg_eye($s, $seat);
    $hand = dfg_sort($s['hands'][$seat], $s['rev']); // 同じ評価なら弱い札から
    $out = [];
    while (count($out) < $n && $hand) {
        $best = INF;
        foreach ($hand as $i => $c) {
            $cost = dfg_cost(array_values(array_diff($hand, [$c])), $eye, $s['rev']);
            if ($cost < $best - 1e-9) {
                [$best, $pick] = [$cost, $i];
            }
        }
        $out[] = $hand[$pick];
        array_splice($hand, $pick, 1);
    }
    return $out;
}

/**
 * CPU が12ボンバーで指定する数字を $n 個。相手の手札は見ず、
 * 自分の残りの手札がよくなり、まだ出ていない強い札が多い数字ほど選ぶ
 */
function dfg_aim(array $s, int $seat, int $n, ?array &$eye = null): array
{
    $eye ??= dfg_eye($s, $seat);
    $hand = $s['hands'][$seat];
    $out = [];
    while (count($out) < $n) {
        $best = INF;
        foreach (array_diff(range(0, 12), $out) as $rank) {
            $rest = array_values(array_filter($hand, static fn($c) => dfg_rank($c) !== $rank));
            $v = dfg_cost($rest, $eye, $s['rev']) - DFG_CPU_BOMB * count($eye['unseen'][$rank]) * (dfg_power($rank, $s['rev']) / 12 - 0.5);
            if ($v < $best - 1e-9) {
                [$best, $pick] = [$v, $rank];
            }
        }
        $out[] = $pick;
        $hand = array_values(array_filter($hand, static fn($c) => dfg_rank($c) !== $pick));
    }
    return $out;
}

/** しばったまま番が戻ったとき、親を取り返せる見込み（手札で一番強い返し） */
function dfg_back(array $s, int $seat, array $eye): float
{
    $best = 0.0;
    $sets = [];
    foreach ($s['hands'][$seat] as $c) {
        if ($c >= 52 || in_array(intdiv($c, 13), $s['lock'], true)) {
            $sets[dfg_rank($c)][] = $c;
        }
    }
    foreach ($sets as $cards) {
        $cards = array_slice($cards, 0, $s['field']['n']);
        if (($combo = dfg_judge($cards, $s)) !== null) {
            $best = max($best, dfg_win($cards, $combo, $eye, dfg_reversed($s), $s['lock']));
        }
    }
    return $best;
}

/**
 * CPU が出す札。null はパス。
 * 手ごとに「残りの手札の評価 + 親を取られる見込み」を比べ、最も小さい手を選ぶ
 */
function dfg_cpu(array $s, int $seat): ?array
{
    $eye = dfg_eye($s, $seat);
    $best = null;
    $score = $s['field'] === null ? INF : dfg_cost($s['hands'][$seat], $eye, $s['rev']) + 1; // パス
    foreach (dfg_moves($s['hands'][$seat], $s) as $m) {
        $next = dfg_play($s, $seat, $m['cards'], $m['combo'], 0);
        while ($next['phase'] === 'play' && $next['turn'] === $seat && ($todo = dfg_todo($next, $seat)) !== null) {
            if ($todo['type'] !== 'bomb') {
                $next = dfg_give($next, $seat, dfg_shed($next, $seat, $todo['n'], $eye), 0);
                continue;
            }
            // 読むのは自分の手札の減り方だけ。dfg_bomb を使うと相手の手札をのぞくことになる
            $aim = dfg_aim($next, $seat, $todo['n'], $eye);
            $next['hands'][$seat] = array_values(array_filter($next['hands'][$seat], static fn($c) => !in_array(dfg_rank($c), $aim, true)));
            $next['todo']['bomb'] = 0;
            $next = dfg_settle($next, $seat, 0);
        }
        if (!$next['hands'][$seat]) {
            $v = $next['last']['note'] === '禁止上がり' ? 90 : -90;
        } else {
            // 11バックは dfg_win が見るので、出す前の向きを渡す（革命は出したあとの向き）
            $win = $next['field'] === null && $next['turn'] === $seat ? 1.0
                : dfg_win($m['cards'], $m['combo'], $eye, $next['rev'] !== $s['back'], $next['lock'], $next['nlock']);
            $v = dfg_cost($next['hands'][$seat], $eye, $next['rev']) + 1 - $win + DFG_CPU_KEEP * $win; // 11バックは場が流れれば戻る
            if ($next['lock'] !== null && $win < 1) {
                $v -= DFG_CPU_LOCK * (1 - $win) * dfg_back($next, $seat, $eye);
            }
            $jokers = count(array_filter($m['cards'], static fn($c) => $c >= 52));
            $v += DFG_CPU_JOKER * $jokers * min(1, count($next['hands'][$seat]) / 8);
        }
        if ($v < $score - 1e-9) {
            [$score, $best] = [$v, $m['cards']];
        }
    }
    return $best;
}

/** 1対戦の始まりの状態。$uids は4席分（null = CPU） */
function dfg_start(array $uids, int $games, array $rules, int $now): array
{
    return dfg_deal(['games' => $games, 'rules' => $rules, 'seats' => $uids, 'game' => 1, 'points' => [0, 0, 0, 0], 'prev' => null, 'start' => $now], $now);
}

function dfg_deal(array $s, int $now): array
{
    $deck = range(0, 53);
    if ($s['rules']['blind']) { // ジョーカー以外の2枚を伏せて抜き、13枚ずつ配る。抜く札は対戦の間変えない
        $s['hidden'] ??= array_rand(range(0, 51), 2);
        $deck = array_values(array_diff($deck, $s['hidden']));
    }
    for ($i = count($deck) - 1; $i > 0; $i--) {
        $j = random_int(0, $i);
        [$deck[$i], $deck[$j]] = [$deck[$j], $deck[$i]];
    }
    $hands = [[], [], [], []];
    $start = random_int(0, 3);
    foreach ($deck as $i => $c) {
        $hands[($start + $i) % 4][] = $c;
    }
    $s = ['phase' => 'play', 'at' => $now, 'hands' => $hands, 'place' => [null, null, null, null], 'passed' => [false, false, false, false],
        'field' => null, 'turn' => null, 'rev' => false, 'back' => false, 'lock' => null, 'last' => null, 'swap' => null,
        'got' => [[], [], [], []], 'result' => null, 'todo' => null, 'ccw' => false, 'nlock' => false, 'out' => [], 'fell' => null, 'sent' => [[], [], [], []]] + $s;
    if ($s['prev'] === null) {
        $s['turn'] = dfg_starter($s);
        return $s;
    }
    $s['phase'] = 'swap';
    foreach ([1, 2, 3, 4] as $place) {
        $seat = array_search($place, $s['prev'], true);
        $s['swap'][$seat] = $s['seats'][$seat] === null ? dfg_auto_swap($s, $seat) : null;
    }
    return dfg_swap_apply($s, $now);
}

/** ゲームを始める席。連盟式の1ゲーム目は最初の席、大貧民から始めるときは前のゲームの4位、ほかは ♦3 */
function dfg_starter(array $s): int
{
    if ($s['prev'] === null) {
        return $s['rules']['start_renmei'] ? 0 : dfg_diamond3($s['hands']);
    }
    return $s['rules']['start_loser'] ? (int)array_search(4, $s['prev'], true) : dfg_diamond3($s['hands']);
}

/** ♦3 を持つ席。♦3 が抜かれていたら ♣3、♥3 の順 */
function dfg_diamond3(array $hands): int
{
    foreach ([26, 39, 13] as $three) {
        foreach ($hands as $seat => $hand) {
            if (in_array($three, $hand, true)) {
                return $seat;
            }
        }
    }
    return 0;
}

/** 交換で渡す枚数。大富豪と大貧民は2枚、富豪と貧民は1枚 */
function dfg_swap_count(int $place): int
{
    return $place === 1 || $place === 4 ? 2 : 1;
}

/**
 * 下位の人が渡せる札。[必ず渡す札, その中から残りを選ぶ札]。
 * 強い順に渡すので、選べるのは境目の数字が余るときのマーク（とジョーカー）だけ
 */
function dfg_tribute(array $hand, int $n): array
{
    $hand = dfg_sort($hand);
    $edge = dfg_rank($hand[count($hand) - $n]);
    return [array_values(array_filter($hand, static fn($c) => dfg_rank($c) > $edge)),
        array_values(array_filter($hand, static fn($c) => dfg_rank($c) === $edge))];
}

/** CPU と時間切れの人が渡す札。上位はいらない札、下位は強い札 */
function dfg_auto_swap(array $s, int $seat): array
{
    $place = $s['prev'][$seat];
    $n = dfg_swap_count($place);
    return $place <= 2 ? dfg_shed($s, $seat, $n) : array_slice(dfg_sort($s['hands'][$seat]), -$n);
}

/** 全員の札がそろっていれば交換して対戦へ */
function dfg_swap_apply(array $s, int $now): array
{
    if (in_array(null, $s['swap'], true)) {
        return $s;
    }
    foreach ($s['swap'] as $upper => $give) {
        $place = $s['prev'][$upper];
        if ($place > 2) {
            continue;
        }
        $lower = array_search(5 - $place, $s['prev'], true);
        $take = $s['swap'][$lower] ?? array_slice(dfg_sort($s['hands'][$lower]), -dfg_swap_count($place));
        $s['hands'][$upper] = array_values(array_merge(array_diff($s['hands'][$upper], $give), $take));
        $s['hands'][$lower] = array_values(array_merge(array_diff($s['hands'][$lower], $take), $give));
        $s['got'][$upper] = $s['sent'][$lower] = $take;
        $s['got'][$lower] = $s['sent'][$upper] = $give;
    }
    return ['phase' => 'play', 'at' => $now, 'swap' => null, 'turn' => dfg_starter($s)] + $s;
}

/** $from の次の、まだ上がっていない席（向きは ccw に従う） */
function dfg_next(array $s, int $from): int
{
    $d = $s['ccw'] ? 3 : 1;
    for ($i = 1; $i < 4 && $s['place'][($from + $i * $d) % 4] !== null; $i++) {
    }
    return ($from + $i * $d) % 4;
}

/** 場を流す。$by が上がっていれば次の席が親 */
function dfg_flow(array $s, int $by): array
{
    return ['field' => null, 'passed' => [false, false, false, false], 'back' => false, 'lock' => null, 'nlock' => false,
        'turn' => $s['place'][$by] === null ? $by : dfg_next($s, $by)] + $s;
}

/** 次の番。$skip 人飛ばす。場の札を出した席まで一周したら流す */
function dfg_advance(array $s, int $from, int $skip = 0): array
{
    $d = $s['ccw'] ? 3 : 1;
    for ($seat = ($from + $d) % 4; $seat !== $s['field']['by']; $seat = ($seat + $d) % 4) {
        if ($s['place'][$seat] === null && !$s['passed'][$seat] && $skip-- <= 0) {
            $s['turn'] = $seat;
            return $s;
        }
    }
    $s['last']['cleared'] = true;
    return dfg_flow($s, $s['field']['by']);
}

function dfg_pass(array $s, int $seat, int $now): array
{
    $s['passed'][$seat] = true;
    $s['last'] = ['by' => $seat, 'cards' => null, 'cleared' => false, 'note' => null];
    $s['at'] = $now;
    return dfg_advance($s, $seat);
}

/** $combo は dfg_judge の戻り値 */
function dfg_play(array $s, int $seat, array $cards, array $combo, int $now): array
{
    $field = $s['field'];
    ['rev' => $rev, 'back' => $back] = $s;
    $todo = dfg_effects($s, $cards, $combo);
    $s['hands'][$seat] = array_values(array_diff($s['hands'][$seat], $cards));
    $s['out'] = array_merge($s['out'], $cards); // このゲームで出た札（CPU が数える）
    $natural = array_values(array_filter($cards, static fn($c) => $c < 52));
    $ranks = array_map('dfg_rank', $natural);
    $spade3 = isset($combo['spade3']);
    $suna = isset($combo['suna']);
    $clear = $spade3 || $suna;
    $notes = []; // 先に入れたものほど優先して見せる
    if ($spade3) {
        $notes[] = 'スペ3返し';
    }
    if ($suna) {
        $notes[] = '砂嵐';
    }
    if ($combo['type'] === 'emp' || ($combo['n'] >= 4 && ($combo['type'] === 'set' || $s['rules']['kaidankaku']))) {
        $s['rev'] = !$s['rev'];
        $notes[] = $s['rev'] ? '革命' : '革命返し';
    }
    if (!$s['rules']['suna'] && dfg_top($combo, dfg_reversed(['rev' => $rev, 'back' => $back]))) {
        $clear = true; // 砂嵐があるときは、3を3枚出せるので流さない
    }
    if (dfg_cuts($cards, $combo, $s['rules'])) {
        $clear = true;
        $notes[] = '8切り';
    }
    if ($todo['bomb']) {
        $notes[] = '12ボンバー';
    }
    if ($todo['give']) {
        $notes[] = '7渡し';
    }
    if ($todo['drop']) {
        $notes[] = '10捨て';
    }
    $skip = $s['rules']['skip5'] ? dfg_count($cards, $combo, 2) : 0;
    if ($skip) {
        $notes[] = '5スキップ';
    }
    if ($s['rules']['rev9'] && dfg_count($cards, $combo, 6)) {
        $s['ccw'] = !$s['ccw'];
        $notes[] = '9リバース';
    }
    if ($s['rules']['back11'] && in_array(8, $ranks, true)) {
        $s['back'] = !$s['back'];
        $notes[] = '11バック';
    }
    $suits = static function (array $list): array {
        $x = array_values(array_unique(array_map(static fn($c) => intdiv($c, 13), $list)));
        sort($x);
        return $x;
    };
    if ($s['rules']['shibari'] && $combo['type'] !== 'emp' && $s['lock'] === null && $field !== null && count($natural) === count($cards)
        && max($field['cards']) < 52 && $suits($cards) === $suits($field['cards'])) {
        $s['lock'] = $suits($cards);
        $notes[] = 'しばり';
    }
    $reversed = dfg_reversed(['rev' => $rev, 'back' => $back]); // 出す直前の向き
    if ($s['rules']['kazu'] && !$s['nlock'] && $field !== null && $field['rank'] !== 13 && $combo['rank'] !== 13
        && dfg_power($combo['rank'], $reversed) === dfg_power($field['rank'], $reversed) + 1) {
        $s['nlock'] = true;
        $notes[] = '数しばり';
    }
    if ($combo['type'] === 'emp') { // マーク順でなく数字順に見せる
        $cards = dfg_sort($cards);
    }
    $s['field'] = ['cards' => $cards, 'by' => $seat] + $combo;
    $s['last'] = ['by' => $seat, 'cards' => $cards, 'cleared' => false, 'note' => $notes[0] ?? null];
    $s['todo'] = $todo + ['clear' => $clear, 'skip' => $skip];
    return dfg_settle($s, $seat, $now);
}

/** 札を出したあと。渡す・捨てる・指定するものがあれば選ぶのを待ち、なければ順位を付けて次へ進む */
function dfg_settle(array $s, int $seat, int $now): array
{
    $s['at'] = $now;
    $todo = $s['todo'];
    // 12ボンバーの指定は、手札がなくなっていてもする
    if (($s['hands'][$seat] && ($todo['give'] || $todo['drop'])) || !empty($todo['bomb'])) {
        return $s;
    }
    $s['todo'] = null;
    // 同時に手札がなくなったら、出した人から番の順に順位が付く
    $d = $s['ccw'] ? 3 : 1;
    for ($i = 0; $i < 4; $i++) {
        $out = ($seat + $i * $d) % 4;
        if ($s['hands'][$out] || $s['place'][$out] !== null) {
            continue;
        }
        $foul = $out === $seat && $todo['foul'];
        $free = array_diff([1, 2, 3, 4], $s['place']);
        $s['place'][$out] = $foul ? max($free) : min($free);
        if ($foul) {
            if (($king = $s['fell'] ?? null) !== null) { // 禁止上がりは都落ちより下
                $s['place'][$out] = $s['place'][$king];
                $s['place'][$king] = null;
                $s['place'][$king] = max(array_diff([1, 2, 3, 4], $s['place']));
            }
            $s['last']['note'] = '禁止上がり';
        }
        if ($s['rules']['gekoku'] && $s['prev'] !== null && $s['place'][$out] === 1 && $s['prev'][$out] === 4) {
            $s['place'] = array_map(static fn($p) => 5 - $p, $s['prev']); // 先に付いた順位も上書き
            $s['last'] = ['cleared' => $todo['clear'], 'note' => '下剋上'] + $s['last'];
            return dfg_finish($s);
        }
        if ($s['rules']['miyako'] && $s['prev'] !== null && $s['place'][$out] === 1 && $s['prev'][$out] !== 1) {
            $king = array_search(1, $s['prev'], true);
            if ($s['place'][$king] === null) { // 禁止で先に順位が付いていれば、そのまま
                $s['place'][$king] = max(array_diff([1, 2, 3, 4], $s['place']));
                $s['hands'][$king] = [];
                $s['fell'] = $king;
                $s['last']['note'] = '都落ち';
            }
        }
    }
    $rest = array_keys($s['place'], null, true);
    if (count($rest) <= 1) {
        foreach ($rest as $r) {
            $s['place'][$r] = min(array_diff([1, 2, 3, 4], $s['place']));
        }
        $s['last']['cleared'] = $todo['clear'];
        return dfg_finish($s);
    }
    if ($todo['clear']) {
        $s['last']['cleared'] = true;
        return dfg_flow($s, $seat);
    }
    return dfg_advance($s, $seat, $todo['skip']);
}

/** 札選び待ちの種類と枚数（渡すのが先）。待ちでなければ null */
function dfg_todo(array $s, int $seat): ?array
{
    if ($s['todo'] === null) {
        return null;
    }
    foreach (['give', 'drop'] as $type) {
        if ($s['todo'][$type] && $s['hands'][$seat]) {
            return ['type' => $type, 'n' => min($s['todo'][$type], count($s['hands'][$seat]))];
        }
    }
    return ['type' => 'bomb', 'n' => $s['todo']['bomb']];
}

/** 12ボンバー。まだ上がっていない全員が、指定された数字の札を捨てる */
function dfg_bomb(array $s, int $seat, array $ranks, int $now): array
{
    $hits = [];
    foreach ($s['hands'] as $i => $hand) {
        $hit = array_values(array_filter($hand, static fn($c) => in_array(dfg_rank($c), $ranks, true)));
        $s['hands'][$i] = array_values(array_diff($hand, $hit));
        $s['out'] = array_merge($s['out'], $hit);
        $hits[$i] = $hit;
    }
    sort($ranks);
    $s = dfg_fx($s, ['type' => 'bomb', 'by' => $seat, 'ranks' => $ranks, 'hits' => $hits]);
    $s['last']['bomb'] = $ranks;
    $s['todo']['bomb'] = 0;
    return dfg_settle($s, $seat, $now);
}

/** 画面で動かす出来事（渡す・捨てる・ボンバー）。k が変わったら1回だけ動かす */
function dfg_fx(array $s, array $fx): array
{
    $s['fx'] = ['k' => ($s['fx']['k'] ?? 0) + 1] + $fx;
    return $s;
}

/** 見る人に合わせた出来事。札の中身は本人と、渡された人にだけ返す */
function dfg_fx_view(?array $fx, ?int $me): ?array
{
    if ($fx === null) {
        return null;
    }
    $cards = [];
    if ($me !== null) {
        $cards = $fx['type'] === 'give' && $me === $fx['to'] ? $fx['hits'][$fx['by']] : ($fx['hits'][$me] ?? []);
    }
    return ['k' => $fx['k'], 'type' => $fx['type'], 'by' => $fx['by'], 'to' => $fx['to'] ?? null, 'ranks' => $fx['ranks'] ?? [],
        'n' => count($fx['hits'][$fx['by']] ?? []), 'cards' => $cards];
}

/** 選んだ札を渡す、または捨てる */
function dfg_give(array $s, int $seat, array $cards, int $now): array
{
    $type = dfg_todo($s, $seat)['type'];
    $s['hands'][$seat] = array_values(array_diff($s['hands'][$seat], $cards));
    $to = $type === 'give' ? dfg_next($s, $seat) : null;
    $s = dfg_fx($s, ['type' => $type, 'by' => $seat, 'to' => $to, 'hits' => [$seat => array_values($cards)]]);
    if ($type === 'give') {
        $s['hands'][$to] = array_merge($s['hands'][$to], $cards);
        $s['got'][$to] = array_merge($s['got'][$to], $cards);
    }
    $s['todo'][$type] = 0;
    return dfg_settle($s, $seat, $now);
}

/** 1ゲームの終わり。最後のゲームなら result を出さず end */
function dfg_finish(array $s): array
{
    $result = [];
    $end = $s['game'] >= $s['games'];
    foreach ($s['place'] as $seat => $place) {
        $gain = (4 - $place) * 1000 + ($end && $place === 1 ? 1000 : 0); // 最後のゲームの1位は加点
        $s['points'][$seat] += $gain;
        $result[] = ['seat' => $seat, 'place' => $place, 'gain' => $gain, 'points' => $s['points'][$seat]];
    }
    if ($end) { // 最終順位（同点は同順位）
        foreach ($result as &$r) {
            $r['place'] = 1 + count(array_filter($s['points'], static fn($p) => $p > $r['points']));
        }
        unset($r);
    }
    usort($result, static fn($a, $b) => [$a['place'], $a['seat']] <=> [$b['place'], $b['seat']]);
    return ['phase' => $end ? 'end' : 'result', 'field' => null, 'turn' => null, 'result' => $result] + $s;
}

/** 対戦の結果から今月の score に足す数。[user_id => 点数の合計]（0 は入れない） */
function dfg_month_gains(array $s): array
{
    $out = [];
    foreach ($s['seats'] as $seat => $uid) {
        if ($uid !== null && $s['points'][$seat] > 0) {
            $out[$uid] = $s['points'][$seat];
        }
    }
    return $out;
}

/** 人が出す・パスする・交換の札や渡す札を選ぶ（bomb の $cards は数字）。できれば新しい状態、できなければ日本語の理由 */
function dfg_act(array $s, int $seat, string $action, array $cards, int $now, bool $stairs = false): array|string
{
    sort($cards);
    $mine = !array_diff($cards, $s['hands'][$seat] ?? []);
    if ($action === 'swap') {
        if ($s['phase'] !== 'swap' || !array_key_exists($seat, $s['swap']) || $s['swap'][$seat] !== null) {
            return '交換はできません';
        }
        $n = dfg_swap_count($s['prev'][$seat]);
        if (!$mine || count($cards) !== $n) {
            return '枚数が違います';
        }
        if ($s['prev'][$seat] > 2) {
            [$must, $pick] = dfg_tribute($s['hands'][$seat], $n);
            if (array_diff($must, $cards) || array_diff($cards, $must, $pick)) {
                return '強い札から渡してください';
            }
        }
        $s['swap'][$seat] = $cards;
        return dfg_swap_apply($s, $now);
    }
    if ($s['phase'] !== 'play' || $s['turn'] !== $seat) {
        return '自分の番ではありません';
    }
    $todo = dfg_todo($s, $seat);
    if ($action === 'bomb') {
        if (($todo['type'] ?? null) !== 'bomb') {
            return '自分の番ではありません';
        }
        return array_diff($cards, range(0, 12)) || count(array_unique($cards)) !== count($cards) || count($cards) !== $todo['n']
            ? '数が違います' : dfg_bomb($s, $seat, $cards, $now);
    }
    if ($action === 'give') {
        if ($todo === null || $todo['type'] === 'bomb') {
            return '自分の番ではありません';
        }
        return !$mine || count($cards) !== $todo['n'] ? '枚数が違います' : dfg_give($s, $seat, $cards, $now);
    }
    if ($todo !== null) {
        return '先に札を選んでください';
    }
    if ($action === 'pass') {
        return $s['field'] === null ? 'パスはできません' : dfg_pass($s, $seat, $now);
    }
    $combo = $mine && $cards ? dfg_judge($cards, $s, $stairs) : null;
    return $combo === null ? '出せない組み合わせです' : dfg_play($s, $seat, $cards, $combo, $now);
}

/**
 * 途中終了した席を CPU に引き継ぐ。抜けた人には記録も報酬も付かない。
 * 交換を選んでいなければ CPU が代わりに選ぶ
 */
function dfg_quit(array $s, int $seat, int $now): array
{
    $s['seats'][$seat] = null;
    if ($s['phase'] === 'swap' && array_key_exists($seat, $s['swap']) && $s['swap'][$seat] === null) {
        $s['swap'][$seat] = dfg_auto_swap($s, $seat);
        return dfg_swap_apply($s, $now);
    }
    return $s;
}

/** その席の番の制限時間 */
function dfg_limit(array $s, int $seat, array $away): int
{
    if ($s['seats'][$seat] === null) {
        return DFG_CPU_MS;
    }
    $limit = $away[$seat] ? DFG_AWAY_MS : DFG_HUMAN_MS;
    // 猶予はいる人にも同じ式（戻った瞬間に制限が縮んで、いきなり自動で打たれないように）
    return isset($s['start']) ? max($limit, $s['start'] + VERSUS_GRACE_MS - $s['at']) : $limit;
}

/**
 * 時間が来ていれば1手だけ進めた状態を返す。来ていなければ null。
 * $away = [席 => 離れているか]。人が全員離れていた場合は、戻ってきたところから時間を計り直す
 */
function dfg_step(array $s, int $now, array $away): ?array
{
    if (!in_array($s['phase'], ['play', 'swap', 'result'], true)) {
        return null;
    }
    $humans = array_keys(array_filter($s['seats'], static fn($u) => $u !== null));
    if ($humans && !array_filter($humans, static fn($seat) => !$away[$seat])) {
        return ['at' => $now] + $s;
    }
    $elapsed = $now - $s['at'];
    if ($s['phase'] === 'result') {
        return $elapsed >= DFG_RESULT_MS ? dfg_deal(['game' => $s['game'] + 1, 'prev' => $s['place']] + $s, $now) : null;
    }
    if ($s['phase'] === 'swap') {
        foreach ($s['swap'] as $seat => $picked) {
            if ($picked === null && $elapsed >= dfg_limit($s, $seat, $away)) {
                $s['swap'][$seat] = dfg_auto_swap($s, $seat);
                // 全員そろうまでは at を変えない（もう1人の残り時間を延ばさない）
                return dfg_swap_apply($s, $now);
            }
        }
        return null;
    }
    $seat = $s['turn'];
    if ($elapsed < dfg_limit($s, $seat, $away)) {
        return null;
    }
    if (($todo = dfg_todo($s, $seat)) !== null) {
        if ($todo['type'] === 'bomb') {
            return dfg_bomb($s, $seat, dfg_aim($s, $seat, $todo['n']), $now);
        }
        return dfg_give($s, $seat, $s['seats'][$seat] === null ? dfg_shed($s, $seat, $todo['n'])
            : array_slice(dfg_sort($s['hands'][$seat], dfg_reversed($s)), 0, $todo['n']), $now);
    }
    if ($s['seats'][$seat] === null) {
        $cards = dfg_cpu($s, $seat);
    } else {
        $cards = $s['field'] === null ? [dfg_sort($s['hands'][$seat], dfg_reversed($s))[0]] : null;
    }
    return $cards === null ? dfg_pass($s, $seat, $now) : dfg_play($s, $seat, $cards, dfg_judge($cards, $s), $now);
}

/** [席 => 離れているか]。$players = dfg_players() の戻り値 */
function dfg_away(array $s, array $players): array
{
    $age = array_column($players, 'age', 'user_id');
    return array_map(static fn($uid) => $uid !== null && ($age[$uid] ?? PHP_INT_MAX) > DFG_AWAY_SEC, $s['seats']);
}

/** ホストの user_id。いる人のうち席が一番小さい人（$players は席順） */
function dfg_host(array $players): ?int
{
    foreach ($players as $p) {
        if ($p['age'] <= DFG_ALIVE_SEC) {
            return $p['user_id'];
        }
    }
    return $players[0]['user_id'] ?? null;
}

/** 今の制限時間と残り時間（ミリ秒）。[left, limit]。時間制限がなければ [null, null] */
function dfg_clock(array $s, array $away, ?int $me, int $now): array
{
    $limit = match ($s['phase']) {
        'play' => dfg_limit($s, $s['turn'], $away),
        'result' => DFG_RESULT_MS,
        'swap' => $me !== null && array_key_exists($me, $s['swap']) && $s['swap'][$me] === null
            ? dfg_limit($s, $me, $away)
            : max(array_map(static fn($seat) => dfg_limit($s, $seat, $away), array_keys($s['swap'], null, true))),
        default => null,
    };
    return $limit === null ? [null, null] : [max(0, $s['at'] + $limit - $now), $limit];
}

/** 返事に入れる中身。他人の手札は枚数だけ。$peek = 観戦者が全員の手札を見る（席にいる人には効かない） */
function dfg_view(array $s, array $players, int $userId, int $now, bool $peek = false): array
{
    $byUser = array_column($players, null, 'user_id');
    $host = dfg_host($players);
    $wait = $s['phase'] === 'wait';
    $uids = $wait ? array_column($players, 'user_id') : $s['seats'];
    $me = array_search($userId, $uids, true);
    $me = $me === false ? null : $me;
    $seats = [];
    $cpu = 0;
    foreach ($uids as $i => $uid) {
        $prev = $wait ? null : ($s['prev'][$i] ?? null);
        $seats[] = [
            'name' => $uid === null ? 'CPU ' . ++$cpu : (string)($byUser[$uid]['name'] ?? '退会'),
            'me' => $uid === $userId, 'cpu' => $uid === null, 'host' => $uid !== null && $uid === $host,
            'away' => $uid !== null && ($byUser[$uid]['age'] ?? PHP_INT_MAX) > DFG_AWAY_SEC,
            'count' => $wait ? 0 : count($s['hands'][$i]), 'points' => $wait ? 0 : $s['points'][$i],
            'passed' => $wait ? false : $s['passed'][$i], 'place' => $wait ? null : $s['place'][$i],
            'title' => $prev === null ? null : DFG_TITLES[$prev],
        ];
    }
    $view = ['phase' => $s['phase'], 'member' => $me !== null, 'games' => $s['games'], 'game' => $s['game'] ?? 1, 'rules' => $s['rules'],
        'seats' => $seats, 'me' => $me, 'turn' => null, 'left' => null, 'limit' => null, 'hand' => [], 'playable' => [], 'can_pass' => false,
        'field' => null, 'last' => null, 'reversed' => false, 'ccw' => false, 'lock' => null, 'nlock' => false, 'todo' => null, 'swap' => null, 'got' => [], 'sent' => [], 'result' => null];
    if ($wait) {
        return $view;
    }
    [$view['left'], $view['limit']] = dfg_clock($s, dfg_away($s, $players), $me, $now);
    $view['turn'] = $s['turn'];
    if ($s['field'] !== null) {
        $view['field'] = ['cards' => $s['field']['cards'], 'by' => $s['field']['by']];
    }
    $view['last'] = $s['last'];
    $view['reversed'] = dfg_reversed($s);
    $view['ccw'] = $s['ccw'];
    $view['lock'] = $s['lock'];
    $view['nlock'] = $s['nlock'];
    $view['result'] = $s['result'];
    $view['fx'] = dfg_fx_view($s['fx'] ?? null, $me);
    if ($me === null) { // 観戦
        if ($peek) {
            $view['hands'] = array_map('dfg_sort', $s['hands']);
        }
        return $view;
    }
    $view['hand'] = dfg_sort($s['hands'][$me]);
    if ($s['phase'] === 'play' && $s['turn'] === $me && ($todo = dfg_todo($s, $me)) !== null) {
        $view['todo'] = $todo;
        $view['playable'] = $todo['type'] === 'bomb' ? [] : $view['hand'];
    } elseif ($s['phase'] === 'play' && $s['turn'] === $me) {
        $view['playable'] = array_values(array_unique(array_merge([], ...array_column(dfg_moves($s['hands'][$me], $s), 'cards'))));
        $view['can_pass'] = $s['field'] !== null;
    }
    if ($s['phase'] === 'swap') {
        $giver = array_key_exists($me, $s['swap']);
        $n = $giver ? dfg_swap_count($s['prev'][$me]) : 0;
        [$must, $pick] = $giver && $s['prev'][$me] > 2 ? dfg_tribute($s['hands'][$me], $n) : [[], $view['hand']];
        $view['swap'] = ['give' => $n, 'done' => !$giver || $s['swap'][$me] !== null, 'must' => $must, 'cards' => $giver ? [...$must, ...$pick] : []];
    }
    if ($s['phase'] === 'play') {
        $view['got'] = $s['got'][$me];
        $view['sent'] = $s['sent'][$me] ?? [];
    }
    return $view + casino_abby_view($s, $userId);
}

/* ---------------------------------------------------------------------
 *  ここから DB
 * ------------------------------------------------------------------- */

/** 部屋の参加者を席順に。age = 最後に通信してからの秒数 */
function dfg_players(PDO $pdo, int $roomId): array
{
    $st = $pdo->prepare('SELECT p.user_id, p.seat, TIMESTAMPDIFF(SECOND, p.last_seen, NOW()) AS age, p.hidden, ' . versus_keep_sql() . ' AS keep, ' . ranking_name_cols() . '
        FROM daifugo_player p JOIN user_account u ON u.user_id = p.user_id WHERE p.room_id = ? ORDER BY p.seat');
    $st->execute([$roomId]);
    return array_map(static fn($r) => ['user_id' => (int)$r['user_id'], 'seat' => (int)$r['seat'], 'age' => (int)$r['age'], 'name' => (string)$r['name'],
        'hidden' => (bool)$r['hidden'], 'keep' => (int)$r['keep']],
        $st->fetchAll());
}

/** 保存済みの部屋に無いキーを補う */
function dfg_fill(array $s): array
{
    $s['rules'] += array_fill_keys(array_keys(DFG_RULES), false);
    return $s['phase'] === 'wait' ? $s : $s + ['todo' => null, 'ccw' => false, 'nlock' => false, 'out' => [], 'fell' => null];
}

/** 部屋の行。$lock なら FOR UPDATE（書くときは必ず最初に部屋の行をロックする）。無ければ null */
function dfg_room(PDO $pdo, int $roomId, bool $lock): ?array
{
    $st = $pdo->prepare('SELECT version, state FROM daifugo_room WHERE room_id = ?' . ($lock ? ' FOR UPDATE' : ''));
    $st->execute([$roomId]);
    $row = $st->fetch();
    return $row ? ['v' => (int)$row['version'], 'state' => dfg_fill(json_decode($row['state'], true, 512, JSON_THROW_ON_ERROR))] : null;
}

/** ロックした部屋を書き戻す。end になったときだけ月間とアビーを足す（同じトランザクションで1回だけ）。新しい version を返す。$state には付けたアビーが入る */
function dfg_save(PDO $pdo, int $roomId, array $room, array &$state): int
{
    $v = $room['v'] + 1;
    $ended = $state['phase'] === 'end' && $room['state']['phase'] !== 'end';
    if (isset($state['at'], $room['state']['at'])) { // 遊んでいた時間（ms）。手の間が空いた分は数えない
        $state['active'] = ($state['active'] ?? 0) + min(PLAY_IDLE_SEC * 1000, max(0, $state['at'] - $room['state']['at']));
    }
    if ($ended) {
        $gains = dfg_month_gains($state);
        $scores = [];
        $points = [];
        foreach ($state['seats'] as $seat => $uid) {
            if ($uid !== null) {
                $points[$uid] = (int)$state['points'][$seat];
                $scores[$uid] = max(1, (int)$state['points'][$seat]); // 0点でも最低額
            }
        }
        $state['abby'] = casino_reward_many($pdo, 'daifugo', $scores, $points);
        play_log($pdo, 'daifugo', '', ($state['active'] ?? 0) / 1000 / $state['games']); // 1ゲームあたり
    }
    $pdo->prepare('UPDATE daifugo_room SET version = ?, phase = ?, state = ?, updated_at = NOW() WHERE room_id = ?')
        ->execute([$v, $state['phase'], json_encode($state, JSON_THROW_ON_ERROR), $roomId]);
    if ($ended) {
        // 対戦中にアカウントが消えた人は飛ばす（SELECT が0行になる）
        $st = $pdo->prepare('INSERT INTO daifugo_month (user_id, month_start, score, updated_at)
            SELECT user_id, ?, ?, NOW() FROM user_account WHERE user_id = ?
            ON DUPLICATE KEY UPDATE score = daifugo_month.score + VALUES(score), updated_at = VALUES(updated_at)');
        foreach ($gains as $uid => $n) {
            $st->execute([ranking_month_start(), $n, $uid]);
        }
    }
    return $v;
}

/** 参加者を外す（部屋の行はロック済み）。空になった部屋は消す */
function dfg_remove(PDO $pdo, int $roomId, array $room, int $userId): void
{
    $del = $pdo->prepare('DELETE FROM daifugo_player WHERE room_id = ? AND user_id = ?');
    $del->execute([$roomId, $userId]);
    if ($del->rowCount() === 0) {
        return;
    }
    if (dfg_players($pdo, $roomId)) {
        dfg_save($pdo, $roomId, $room, $room['state']);
    } else {
        $pdo->prepare('DELETE FROM daifugo_room WHERE room_id = ?')->execute([$roomId]);
    }
}
