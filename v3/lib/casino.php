<?php
/**
 * =====================================================================
 *  lib/casino.php — アビーカジノ。上は判定（DB に触らない）、下は DB
 * =====================================================================
 *  通貨はアビー。口座（casino_account）は最初に書き込むときに作る。行が無い人は初期値として見せる。
 *  書き込みは必ず casino_tx（口座の行を FOR UPDATE してから残高を確かめる）か casino_reward を通す。
 *  勝負の乱数は random_int。判定の関数は乱数の結果を引数で受け取る。
 *  casino_month.score はカジノのゲームの賭け金と払い戻しの差し引き（ボーナス・借金・売買・参加報酬・ほかのゲームの報酬は入れない）。
 *  札は {rank, suit: 0〜3}。ブラックジャックの rank は 1〜13、ハイ＆ローは 2〜14（A=14）。
 * =====================================================================
 */
declare(strict_types=1);

require_once __DIR__ . '/ranking.php';
require_once __DIR__ . '/mines.php';
require_once __DIR__ . '/nanpure.php';
require_once __DIR__ . '/playtime.php';

const CASINO_START = 10000;
const CASINO_BONUS = 1000;
const CASINO_LOAN_MIN = 1000;      // 1回に借りる額の下限
const CASINO_LOAN_MAX = 10000000;  // 借金の合計の上限
const CASINO_LOAN_RATE = 10;       // 借金の合計は総資産の10倍まで
const CASINO_LOAN_FLOOR = 100000;  // 総資産が少なくても、借金の合計がここまでは借りられる
const CASINO_BET_MIN = 100;
const CASINO_BET_MAX = 1000000;
const CASINO_REWARD_MIN = 100;
// 参加報酬。カジノの1勝負が終わるたびに、前の勝負からの秒数に応じて付ける（ほかのゲームの約2倍。連打しても増えない）
const CASINO_PLAY_RATE = 18; // 1秒あたり
const CASINO_PLAY_GAP = 30;  // 1勝負で数える秒数の上限
/** アビーがもらえるほかのゲーム。額は 点数 × rate（最低 CASINO_REWARD_MIN）。pt と abby は画面に出す「○pt＝コイン○」（abby が空なら1アビー、pt が null なら順位で決まる）。
 *  1回の上限も1日の上限もない。
 *  額は「ふつうの腕で CASINO_MINUTES 分遊ぶと 1分あたり CASINO_PER_MIN × 強さの倍率」になるように決めている */
const CASINO_GAMES = [
    'block' => ['name' => 'ブロックパズル', 'href' => 'block', 'rate' => 0.18, 'pt' => '1', 'abby' => '0.18'],
    'intro' => ['name' => 'イントロクイズ', 'href' => 'intro', 'rate' => 0.3, 'pt' => '1', 'abby' => '0.3'],
    'mines' => ['name' => 'マフスイーパー', 'href' => 'mines', 'rate' => 1, 'pt' => null, 'label' => 'クリアで ', 'abby' => '1,320〜62,857'], // 点数 = casino_mines_pt
    'reversi' => ['name' => 'リバーシ', 'href' => 'reversi', 'rate' => 1, 'pt' => null, 'label' => '勝利で ', 'abby' => '2,000〜15,000'], // 点数 = casino_reversi_pt
    'nanpure' => ['name' => 'ナンプレ', 'href' => 'nanpure', 'rate' => 1, 'pt' => null, 'label' => 'クリアで ', 'abby' => '800〜158,824'], // 点数 = nanpure_score
    'billiards' => ['name' => 'ビリヤード', 'href' => 'billiards', 'rate' => 1, 'pt' => null, 'label' => '勝利で ', 'abby' => '1,100〜12,375', 'tip' => '打数が少ないほど多い'], // 点数 = casino_billiards_pt
    'daifugo' => ['name' => '大富豪', 'href' => 'daifugo', 'rate' => 3, 'pt' => '1', 'abby' => '3'],
    'gakkiya' => ['name' => '楽器屋バイト', 'href' => 'gakkiya', 'rate' => 1, 'pt' => null, 'abby' => '900〜11,000'], // 点数 = GKY_ABBY を強さに合わせた額
    'toon' => ['name' => 'スプラッシュトゥーン', 'href' => 'music_toon', 'rate' => 1, 'pt' => null, 'label' => '勝利で ', 'abby' => '2,100〜60,000', 'tip' => '面積差0.1%ごとに+10〜40'], // 点数 = casino_toon_pt。勝ちだけ
    'crane' => ['name' => 'クレーンゲーム', 'href' => 'crane', 'rate' => 5, 'pt' => '1', 'abby' => '5'],
];

const CASINO_PER_MIN = 1100;
/** ゲーム1回の想定時間（分）。実際の時間は admin_playtime.php で見る */
const CASINO_MINUTES = ['block' => 5, 'intro' => 1.5, 'mines' => [1 => 1.5, 2 => 5, 3 => 10], 'nanpure' => [1 => 2, 2 => 3, 3 => 6, 4 => 10, 5 => 15, 6 => 25], 'reversi' => 3, 'billiards' => 3, 'daifugo' => 4, 'gakkiya' => 3.5, 'toon' => 2];
/** 強さの倍率。無いゲーム・強さは 1 */
const CASINO_MULT = [
    'mines' => [1 => 0.8, 2 => 1, 3 => 3],
    'reversi' => [1 => 0.8, 2 => 1, 3 => 1.6, 4 => 3],
    'billiards' => [1 => 0.5, 2 => 1, 3 => 2.5],
    'gakkiya' => ['easy' => 0.8, 'normal' => 1, 'hard' => 1.6],
    'toon' => ['easy' => 0.8, 'normal' => 1, 'hard' => 1.6, 'max' => 3],
];

/** ふつうの成績で1回遊んだときの額 */
function casino_typical(string $game, int|string $level = ''): int
{
    $min = CASINO_MINUTES[$game];
    return (int)round(CASINO_PER_MIN * (is_array($min) ? $min[$level] : $min) * (CASINO_MULT[$game][$level] ?? 1));
}

const CASINO_TOON_ABBY = ['easy' => 2100, 'normal' => 3700, 'hard' => 7000, 'max' => 50000];
const CASINO_TOON_BONUS_PER_TENTH = ['easy' => 10, 'normal' => 20, 'hard' => 30, 'max' => 40]; // 相手を上回った面積 0.1% ごとの加算アビー

/** スプラッシュトゥーンの勝ちの額。基本額に、相手を上回った面積 0.1% ごとの加算アビーを足す */
function casino_toon_pt(string $level, float $diffPct = 0.0): int
{
    $tenths = (int)floor(max(0.0, min(100.0, $diffPct)) * 10 + 1e-7);
    return CASINO_TOON_ABBY[$level] + $tenths * CASINO_TOON_BONUS_PER_TENTH[$level];
}

/** リバーシの勝ちの額。石の差の影響は小さくしてある（20石差で casino_typical と同じ） */
function casino_reversi_pt(int $level, int $diff): int
{
    return $diff > 0 ? (int)round(casino_typical('reversi', $level) * ($diff + 60) / 80) : 0;
}

/** マインスイーパーの勝ちの額。想定時間でクリアすると casino_typical。点数と同じ形で、速いほど多い */
function casino_mines_pt(int $level, float $seconds): int
{
    $par = MINES_LEVELS[$level]['par'];
    return (int)round(casino_typical('mines', $level) * ($par + CASINO_MINUTES['mines'][$level] * 60) / ($par + max(0.0, $seconds)));
}

/** ビリヤードの勝ちの額。自分が 12 打で勝つと casino_typical。少ないほど多く、最大 1.5 倍（9番がまぐれで落ちた勝ちが大当たりにならないように） */
function casino_billiards_pt(int $level, int $strokes): int
{
    return (int)round(casino_typical('billiards', $level) * min(1.5, 24 / (12 + max(0, $strokes))));
}

/** 絵柄 => [10万回のうち3つ揃いになる回数, 倍率] */
const CASINO_SLOT = ['cherry' => [4000, 5], 'lemon' => [2500, 7], 'watermelon' => [1200, 10], 'bell' => [600, 15], 'rat' => [350, 20], 'sansamp' => [200, 22],
    'bar' => [100, 40], 'dice' => [42, 60], 'seven' => [5, 777], 'abby' => [3, 1000]];
/** 10万回のうちチェリー2つ（賭け金が戻る）になる回数。戻る割合は合わせて 108% */
const CASINO_SLOT_CHERRY2 = 24695;
const CASINO_RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
const CASINO_HL_RATE = 0.97;
const CASINO_HL_WINS = 10;
const CASINO_HL_MULT = 1000.0;
const CASINO_MUFF_CELLS = 25;
const CASINO_MUFF_COUNTS = [3, 5, 10];
const CASINO_MUFF_MULT = 1000.0;
const CASINO_CC_THROWS = 3;

const CASINO_WEAR_MAX = 3; // 同時に着けられる持ち物の数

/** id => [種類, 名前, 定価]。画面はこの順で出す */
const CASINO_ITEMS = [
    'ring'       => ['acc', 'シルバーリング', 20000],
    'trophy'     => ['acc', 'トロフィー', 50000],
    'applewatch' => ['acc', 'Apple Watch Series 12', 80000],
    'chrome'     => ['acc', 'Chrome Hearts リング', 100000],
    'sapphire'   => ['acc', 'サファイア', 250000],
    'ruby'       => ['acc', 'ルビー', 300000],
    'neverfull'  => ['acc', 'Louis Vuitton Neverfull', 350000],
    'emerald'    => ['acc', 'エメラルド', 400000],
    'bzero'      => ['acc', 'BVLGARI B.zero1', 430000],
    'crown'      => ['acc', '王冠', 500000],
    'tiara'      => ['acc', 'ティアラ', 800000],
    'diamond'    => ['acc', 'ダイヤモンド', 1000000],
    'matelasse'  => ['acc', 'Chanel Matelassé', 1700000],
    'birkin'     => ['acc', 'Hermès Birkin', 2000000],
    'daytona'    => ['acc', 'Rolex Daytona', 2500000],
    'himalaya'   => ['acc', 'Hermès Himalaya Birkin', 30000000],
    'strat'      => ['inst', 'Fender Stratocaster', 250000],
    'jazzmaster' => ['inst', 'Fender Jazzmaster', 260000],
    'flyingv'    => ['inst', 'Gibson Flying V', 300000],
    'lespaul'    => ['inst', 'Gibson Les Paul', 400000],
    'gretsch'    => ['inst', 'Gretsch 6120', 450000],
    'prs'        => ['inst', 'PRS Custom 24', 650000],
    'burst'      => ['inst', 'Gibson Les Paul 1959年製', 60000000],
    'hendrix'    => ['inst', 'Jimi Hendrix Astoria Stratocaster', 300000000],
    'bb434'      => ['inst', 'YAMAHA BB434', 59000],
    'jazzbass'   => ['inst', 'Fender Jazz Bass', 310000],
    'rick4003'   => ['inst', 'Rickenbacker 4003', 530000],
    'junods'     => ['inst', 'Roland JUNO-DS61', 90000],
    'fantom'     => ['inst', 'Roland FANTOM 8 EX', 500000],
    'steinway'   => ['inst', 'Steinway D-274', 28000000],
    'carbonply'  => ['inst', 'Pearl CarbonPly Maple', 55000],
    'crystal'    => ['inst', 'TAMA クリスタルドラム', 5000000],
    'jc120'      => ['amp', 'Roland JC-120', 138000],
    'ac30'       => ['amp', 'VOX AC30', 160000],
    'twin'       => ['amp', 'Fender Twin Reverb', 350000],
    'marshall'   => ['amp', 'Marshall 1959', 500000],
    'triamp'     => ['amp', 'Hughes & Kettner TriAmp', 570000],
    'matchless'  => ['amp', 'Matchless DC-30', 671000],
    'bd2'        => ['fx', 'BOSS Blues Driver', 14000],
    'muff'       => ['fx', 'Big Muff', 15000],
    'ms60b'      => ['fx', 'ZOOM MS-60B+', 15000],
    'gt1'        => ['fx', 'BOSS GT-1', 20000],
    'bc1x'       => ['fx', 'BOSS BC-1X', 22000],
    'g6'         => ['fx', 'ZOOM G6', 30000],
    'mxrdi'      => ['fx', 'MXR Bass D.I.+', 33000],
    'sansamp'    => ['fx', 'TECH21 SansAmp Bass Driver DI', 40000],
    'm9'         => ['fx', 'Line 6 M9', 40000],
    'guvnor'     => ['fx', "Marshall Guv'nor 初期型", 40000],
    'hxstomp'    => ['fx', 'Line 6 HX Stomp', 97000],
    'ts808'      => ['fx', 'Ibanez TS808 初期型', 200000],
    'kemper'     => ['fx', 'Kemper Profiler', 270000],
    'fuzzface'   => ['fx', 'Fuzz Face 初期型', 500000],
    'centaur'    => ['fx', 'Klon Centaur', 1000000],
    'sm58'       => ['camera', 'Shure SM58', 17000],
    'u87'        => ['camera', 'Neumann U87', 510000],
    'macbook'    => ['camera', 'MacBook Pro 16 M5 Max', 930000],
    'leica'      => ['camera', 'Leica M11', 1600000],
    'sigma'      => ['camera', 'Sigma 200-500mm F2.8', 2500000],
    'rf1200'     => ['camera', 'Canon RF1200mm F8', 2900000],
    'ef1200'     => ['camera', 'Canon EF1200mm F5.6', 70000000],
    'sr400'      => ['car', 'ヤマハ SR400', 750000],
    'spacia'     => ['car', 'スズキ スペーシア', 1740000],
    'tank'       => ['car', 'トヨタ タンク', 1840000],
    'copen'      => ['car', 'ダイハツ コペン', 2000000],
    'roadster'   => ['car', 'マツダ ロードスター', 3500000],
    'odyssey'    => ['car', 'ホンダ オデッセイ', 5090000],
    'porsche'    => ['car', 'Porsche Cayman GT4', 10640000],
    'gtr'        => ['car', '日産 GT-R', 14000000],
    'ferrari'    => ['car', 'Ferrari 296 GTB', 37000000],
    'lambo'      => ['car', 'Lamborghini Revuelto', 66000000],
    'admin'      => ['right', '管理者権限', 9999999999], // 権限は付けない。買うと管理者に申請が届く（casino_admin_request）
];

/** 利用者に返すエラー。code は HTTP の状態 */
class CasinoError extends RuntimeException
{
}

function casino_fail(string $message = '送信内容が正しくありません', int $status = 400): never
{
    throw new CasinoError($message, $status);
}

function casino_is_bet(mixed $bet): bool
{
    return is_int($bet) && $bet >= CASINO_BET_MIN && $bet <= CASINO_BET_MAX;
}

/* ---------- スロット ---------- */

const CASINO_SLOT_HIGH_WINDOW = 1200; // スイカ以上の倍率を切り替える間隔（20分）
const CASINO_SLOT_HIGH_LOW = ['cherry', 'lemon']; // これ以外の絵柄（スイカ以上）に倍率を掛ける

/** 現在の 20 分枠でのスイカ以上の当選倍率（1 が 60%、1.5・2・5・0.7 が各 10%） */
function casino_slot_high_mult(?int $now = null): float
{
    $bucket = intdiv($now ?? time(), CASINO_SLOT_HIGH_WINDOW);
    $roll = (int)(sprintf('%u', crc32('casino_slot_high:' . $bucket)) % 10);
    return match ($roll) {
        6 => 1.5,
        7 => 2.0,
        8 => 5.0,
        9 => 0.7,
        default => 1.0,
    };
}

function casino_slot_spin(?int $now = null): array
{
    // 先に当たりを抽選してから、その結果になる絵柄を並べる
    $mult = casino_slot_high_mult($now);
    $r = random_int(0, 99999);
    foreach (CASINO_SLOT as $id => [$hits]) {
        $w = in_array($id, CASINO_SLOT_HIGH_LOW, true) ? $hits : (int)round($hits * $mult);
        if ($r < $w) {
            return [$id, $id, $id];
        }
        $r -= $w;
    }
    $ids = array_keys(CASINO_SLOT);
    if ($r < CASINO_SLOT_CHERRY2) {
        $reels = ['cherry', 'cherry', 'cherry'];
        $others = array_values(array_diff($ids, ['cherry']));
        $reels[random_int(0, 2)] = $others[random_int(0, count($others) - 1)];
        return $reels;
    }
    do { // はずれ
        $reels = [$ids[random_int(0, count($ids) - 1)], $ids[random_int(0, count($ids) - 1)], $ids[random_int(0, count($ids) - 1)]];
    } while (casino_slot_payout($reels, 1) > 0);
    return $reels;
}

/** 賭け金込みの払い戻し */
function casino_slot_payout(array $reels, int $bet): int
{
    if (count(array_unique($reels)) === 1) {
        return $bet * CASINO_SLOT[$reels[0]][1];
    }
    return count(array_keys($reels, 'cherry', true)) === 2 ? $bet : 0;
}

/* ---------- ルーレット ---------- */

/** 賭け方を調べて [{kind, value, amount}] にする。正しくなければ null */
function casino_roulette_bets(mixed $raw): ?array
{
    if (!is_array($raw) || !array_is_list($raw) || count($raw) < 1 || count($raw) > 50) {
        return null;
    }
    $out = [];
    $sum = 0;
    foreach ($raw as $b) {
        $kind = is_array($b) ? ($b['kind'] ?? null) : null;
        $value = is_array($b) ? ($b['value'] ?? null) : null;
        $amount = is_array($b) ? ($b['amount'] ?? null) : null;
        $ok = match ($kind) {
            'number' => is_int($value) && $value >= 0 && $value <= 36,
            'dozen' => is_int($value) && $value >= 1 && $value <= 3,
            'red', 'black', 'odd', 'even', 'low', 'high' => $value === null,
            default => false,
        };
        if (!$ok || !casino_is_bet($amount) || isset($out["$kind:$value"])) {
            return null;
        }
        $out["$kind:$value"] = ['kind' => $kind, 'value' => $value, 'amount' => $amount];
        $sum += $amount;
    }
    return $sum <= CASINO_BET_MAX ? array_values($out) : null;
}

/** [払い戻しの合計, 当たった賭けの添字] */
function casino_roulette_payout(int $n, array $bets): array
{
    $payout = 0;
    $wins = [];
    $red = in_array($n, CASINO_RED, true);
    foreach ($bets as $i => $b) {
        $rate = match ($b['kind']) {
            'number' => $n === $b['value'] ? 36 : 0,
            'dozen' => $n > 0 && intdiv($n - 1, 12) + 1 === $b['value'] ? 3 : 0,
            'red' => $red ? 2 : 0,
            'black' => $n > 0 && !$red ? 2 : 0,
            'odd' => $n % 2 === 1 ? 2 : 0,
            'even' => $n > 0 && $n % 2 === 0 ? 2 : 0,
            'low' => $n >= 1 && $n <= 18 ? 2 : 0,
            'high' => $n >= 19 ? 2 : 0,
        };
        if ($rate > 0) {
            $payout += $b['amount'] * $rate;
            $wins[] = $i;
        }
    }
    return [$payout, $wins];
}

/* ---------- ブラックジャック ---------- */

function casino_bj_deck(): array
{
    $deck = [];
    foreach (range(0, 3) as $suit) {
        foreach (range(1, 13) as $rank) {
            $deck[] = ['rank' => $rank, 'suit' => $suit];
        }
    }
    for ($i = 51; $i > 0; $i--) { // shuffle() は予測できる乱数なので使わない
        $j = random_int(0, $i);
        [$deck[$i], $deck[$j]] = [$deck[$j], $deck[$i]];
    }
    return $deck;
}

function casino_bj_total(array $cards): int
{
    $total = 0;
    $ace = false;
    foreach ($cards as $c) {
        $total += min(10, $c['rank']);
        $ace = $ace || $c['rank'] === 1;
    }
    return $ace && $total <= 11 ? $total + 10 : $total;
}

function casino_bj_end(array $s, string $outcome): array
{
    $payout = match ($outcome) {
        'blackjack' => intdiv($s['bet'] * 5, 2),
        'win' => $s['bet'] * 2,
        'push' => $s['bet'],
        'lose' => 0,
    };
    return ['over' => true, 'outcome' => $outcome, 'payout' => $payout] + $s;
}

/** $deck の先頭から 人・ディーラー・人・ディーラー の順に配る */
function casino_bj_deal(int $bet, array $deck): array
{
    $s = ['n' => 0, 'bet' => $bet, 'player' => [$deck[0], $deck[2]], 'dealer' => [$deck[1], $deck[3]], 'deck' => array_slice($deck, 4),
        'over' => false, 'outcome' => null, 'payout' => 0];
    $p = casino_bj_total($s['player']) === 21;
    $d = casino_bj_total($s['dealer']) === 21;
    return $p || $d ? casino_bj_end($s, $p && $d ? 'push' : ($p ? 'blackjack' : 'lose')) : $s;
}

/** ディーラーが引いて勝敗を決める */
function casino_bj_stand(array $s): array
{
    while (casino_bj_total($s['dealer']) < 17) {
        $s['dealer'][] = array_shift($s['deck']);
    }
    $p = casino_bj_total($s['player']);
    $d = casino_bj_total($s['dealer']);
    return casino_bj_end($s, $d > 21 || $p > $d ? 'win' : ($p === $d ? 'push' : 'lose'));
}

/** hit / stand / double の1手。できない手なら null */
function casino_bj_act(array $s, string $move): ?array
{
    if ($s['over'] || !in_array($move, ['hit', 'stand', 'double'], true) || ($move === 'double' && count($s['player']) !== 2)) {
        return null;
    }
    $s['n']++;
    if ($move === 'stand') {
        return casino_bj_stand($s);
    }
    if ($move === 'double') {
        $s['bet'] *= 2;
    }
    $s['player'][] = array_shift($s['deck']);
    $total = casino_bj_total($s['player']);
    if ($total > 21) {
        return casino_bj_end($s, 'lose');
    }
    return $move === 'double' || $total === 21 ? casino_bj_stand($s) : $s;
}

/** ブラウザに渡す形。山札と、進行中の伏せ札は入れない */
function casino_bj_view(array $s): array
{
    return ['n' => $s['n'], 'bet' => $s['bet'], 'player' => $s['player'], 'dealer' => $s['over'] ? $s['dealer'] : [$s['dealer'][0]],
        'player_total' => casino_bj_total($s['player']), 'dealer_total' => $s['over'] ? casino_bj_total($s['dealer']) : null,
        'can_double' => !$s['over'] && count($s['player']) === 2, 'over' => $s['over'], 'outcome' => $s['outcome'], 'payout' => $s['payout']];
}

/* ---------- ハイ＆ロー ---------- */

function casino_hl_card(): array
{
    return ['rank' => random_int(2, 14), 'suit' => random_int(0, 3)];
}

function casino_hl_start(int $bet, array $card): array
{
    return ['n' => 0, 'bet' => $bet, 'cards' => [$card], 'wins' => 0, 'odds' => 1.0, 'over' => false, 'outcome' => null, 'payout' => 0];
}

function casino_hl_prob(int $rank, string $side): float
{
    return ($side === 'high' ? 14 - $rank : $rank - 2) / 13;
}

/** 今の倍率（控除込み、上限あり） */
function casino_hl_mult(array $s): float
{
    return min(CASINO_HL_MULT, CASINO_HL_RATE * $s['odds']);
}

/** 降りたときの払い戻し。1e-7 は浮動小数の誤差で1少なくならないように */
function casino_hl_pot(array $s): int
{
    return $s['wins'] > 0 ? (int)floor($s['bet'] * casino_hl_mult($s) + 1e-7) : 0;
}

/** high / low（$card = 次の札）か cash の1手。できない手なら null */
function casino_hl_act(array $s, string $move, ?array $card = null): ?array
{
    if ($s['over']) {
        return null;
    }
    if ($move === 'cash') {
        return $s['wins'] > 0 ? ['n' => $s['n'] + 1, 'over' => true, 'outcome' => 'cash', 'payout' => casino_hl_pot($s)] + $s : null;
    }
    if (($move !== 'high' && $move !== 'low') || $card === null) {
        return null;
    }
    $rank = $s['cards'][count($s['cards']) - 1]['rank'];
    $p = casino_hl_prob($rank, $move);
    if ($p <= 0) {
        return null;
    }
    $s['n']++;
    $s['cards'][] = $card;
    if ($move === 'high' ? $card['rank'] <= $rank : $card['rank'] >= $rank) {
        return ['over' => true, 'outcome' => 'lose'] + $s;
    }
    $s['wins']++;
    $s['odds'] /= $p;
    if ($s['wins'] >= CASINO_HL_WINS || CASINO_HL_RATE * $s['odds'] >= CASINO_HL_MULT) {
        return ['over' => true, 'outcome' => 'cash', 'payout' => casino_hl_pot($s)] + $s;
    }
    return $s;
}

function casino_hl_view(array $s): array
{
    $card = $s['cards'][count($s['cards']) - 1];
    $side = static function (string $side) use ($s, $card): ?array {
        $p = casino_hl_prob($card['rank'], $side);
        return $s['over'] || $p <= 0 ? null : ['mult' => min(CASINO_HL_MULT, CASINO_HL_RATE * $s['odds'] / $p)];
    };
    return ['n' => $s['n'], 'bet' => $s['bet'], 'card' => $card, 'cards' => $s['cards'], 'wins' => $s['wins'], 'mult' => casino_hl_mult($s),
        'pot' => $s['outcome'] === 'lose' ? 0 : casino_hl_pot($s), 'high' => $side('high'), 'low' => $side('low'),
        'over' => $s['over'], 'outcome' => $s['outcome'], 'payout' => $s['payout']];
}

/* ---------- マフ避け ---------- */

/** ビッグマフの位置（0〜24）を $muffs 個 */
function casino_muff_mines(int $muffs): array
{
    $mines = [];
    while (count($mines) < $muffs) {
        $mines[random_int(0, CASINO_MUFF_CELLS - 1)] = true;
    }
    $mines = array_keys($mines);
    sort($mines);
    return $mines;
}

function casino_muff_start(int $bet, array $mines): array
{
    return ['n' => 0, 'bet' => $bet, 'mines' => $mines, 'opened' => [], 'over' => false, 'outcome' => null, 'payout' => 0, 'hit' => null];
}

/** $k マス開けたときの倍率（控除込み、上限なし）。0.97 × C(25,k) / C(25−muffs,k) */
function casino_muff_raw(int $muffs, int $k): float
{
    $odds = 1.0;
    for ($i = 0; $i < $k; $i++) {
        $odds *= (CASINO_MUFF_CELLS - $i) / (CASINO_MUFF_CELLS - $muffs - $i);
    }
    return CASINO_HL_RATE * $odds;
}

function casino_muff_mult(int $muffs, int $k): float
{
    return min(CASINO_MUFF_MULT, casino_muff_raw($muffs, $k));
}

/** 降りたときの払い戻し。丸めは casino_hl_pot と同じ */
function casino_muff_pot(array $s): int
{
    $k = count($s['opened']);
    return $k > 0 ? (int)floor($s['bet'] * casino_muff_mult(count($s['mines']), $k) + 1e-7) : 0;
}

/** open（$cell = 0〜24）か cash の1手。できない手なら null */
function casino_muff_act(array $s, string $move, mixed $cell = null): ?array
{
    if ($s['over']) {
        return null;
    }
    if ($move === 'cash') {
        return $s['opened'] ? ['n' => $s['n'] + 1, 'over' => true, 'outcome' => 'cash', 'payout' => casino_muff_pot($s)] + $s : null;
    }
    if ($move !== 'open' || !is_int($cell) || $cell < 0 || $cell >= CASINO_MUFF_CELLS || in_array($cell, $s['opened'], true)) {
        return null;
    }
    $s['n']++;
    if (in_array($cell, $s['mines'], true)) {
        return ['over' => true, 'outcome' => 'lose', 'hit' => $cell] + $s;
    }
    $s['opened'][] = $cell;
    $muffs = count($s['mines']);
    $k = count($s['opened']);
    if ($k >= CASINO_MUFF_CELLS - $muffs || casino_muff_raw($muffs, $k) >= CASINO_MUFF_MULT) {
        return ['over' => true, 'outcome' => 'cash', 'payout' => casino_muff_pot($s)] + $s;
    }
    return $s;
}

/** ブラウザに渡す形。進行中はビッグマフの位置を入れない */
function casino_muff_view(array $s): array
{
    $muffs = count($s['mines']);
    $k = count($s['opened']);
    return ['n' => $s['n'], 'bet' => $s['bet'], 'muffs' => $muffs, 'opened' => $s['opened'], 'mult' => casino_muff_mult($muffs, $k),
        'pot' => $s['outcome'] === 'lose' ? 0 : casino_muff_pot($s), 'next' => $s['over'] ? null : casino_muff_mult($muffs, $k + 1),
        'over' => $s['over'], 'outcome' => $s['outcome'], 'payout' => $s['payout'], 'hit' => $s['hit'], 'mines' => $s['over'] ? $s['mines'] : null];
}

/* ---------- チンチロ ---------- */

/** サイコロ3つの役 [hand, point]。point はゾロ目と目ありの数字、ほかは null */
function casino_cc_hand(array $dice): array
{
    sort($dice);
    [$a, $b, $c] = $dice;
    return match (true) {
        $a === $c => $a === 1 ? ['pinzoro', null] : ['zorome', $a],
        $dice === [4, 5, 6] => ['shigoro', null],
        $dice === [1, 2, 3] => ['hifumi', null],
        $a === $b => ['point', $c],
        $b === $c => ['point', $a],
        default => ['none', null],
    };
}

/** 役が出るまで最大3回振る。$die は出目を返す（テストで差し替える） */
function casino_cc_turn(?callable $die = null): array
{
    $die ??= static fn(): int => random_int(1, 6);
    $rolls = [];
    do {
        $rolls[] = $dice = [$die(), $die(), $die()];
        [$hand, $point] = casino_cc_hand($dice);
    } while ($hand === 'none' && count($rolls) < CASINO_CC_THROWS);
    return ['rolls' => $rolls, 'hand' => $hand, 'point' => $point];
}

/** 役の強さ。大きいほど強い */
function casino_cc_rank(string $hand, ?int $point): int
{
    return match ($hand) {
        'hifumi' => 0,
        'none' => 1,
        'point' => 1 + $point,
        'shigoro' => 8,
        'zorome' => 8 + $point,
        'pinzoro' => 15,
    };
}

/** 賭け金込みの払い戻し。同じ強さは親の勝ち */
function casino_cc_payout(array $dealer, array $player, int $bet): int
{
    if (casino_cc_rank($player['hand'], $player['point']) <= casino_cc_rank($dealer['hand'], $dealer['point'])) {
        return 0;
    }
    return $bet * match ($player['hand']) {
        'pinzoro' => 7,
        'zorome' => 3,
        default => 2,
    };
}

/* ---------- ほかのゲームの報酬 ---------- */

/** 公開しているゲーム。楽器屋バイトの部員対戦は、lib/gakkiya.php が入ってから数える */
function casino_games(): array
{
    return is_file(__DIR__ . '/gakkiya.php') ? CASINO_GAMES : array_diff_key(CASINO_GAMES, ['gakkiya' => 1]);
}

/** その日（Y-m-d）に2倍になるゲーム。毎日1つずつ順に回る */
function casino_double_game(string $date): string
{
    $keys = array_keys(casino_games());
    return $keys[intdiv(strtotime($date . ' UTC'), 86400) % count($keys)];
}

/** その日のレート（%）。ゲームごとに 90〜110 で毎日変わる */
function casino_day_pct(string $game, string $date): int
{
    return 90 + crc32("$date $game") % 21;
}

/** 点数に応じて付ける額。点数が0以下なら0 */
function casino_reward_amount(string $game, int $score, bool $double, int $pct = 100): int
{
    if ($score <= 0) {
        return 0;
    }
    $g = CASINO_GAMES[$game];
    $n = max(CASINO_REWARD_MIN, (int)floor($score * $g['rate'] + 1e-7));
    return intdiv($n * $pct, 100) * ($double ? 2 : 1);
}

/** 前の勝負から $elapsed 秒の参加報酬 */
function casino_play_amount(int $elapsed): int
{
    return max(0, min($elapsed, CASINO_PLAY_GAP)) * CASINO_PLAY_RATE;
}

/** アビーのコイン */
function abby_coin(): string
{
    return '<span class="abby-coin" role="img" aria-label="アビー"></span>';
}

/** 「1pt＝コイン 0.25」の形。$g は CASINO_GAMES の1行、$pct はその日のレート。コインの側の数字を今日の値にして出す */
function casino_rate_text(array $g, int $pct = 100): string
{
    $abby = $g['abby'];
    if ($pct !== 100) {
        $abby = preg_replace_callback('/[0-9][0-9,.]*/', static function (array $m) use ($pct): string {
            $v = (float)str_replace(',', '', $m[0]) * $pct / 100;
            return $v < 100 ? (string)round($v, 3) : number_format($v);
        }, $abby);
    }
    return ($g['pt'] === null ? ($g['label'] ?? '順位で ') : h($g['pt']) . 'pt＝') . abby_coin() . ($abby === '' ? '' : ' ' . h($abby));
}

const CASINO_BEST_SECONDS = 30; // 表示する最大額は、この秒数でクリアしたときの額

/**
 * 難しさごとの額の幅 [下, 上]。同じなら固定額。
 * ナンプレとマフスイーパーは目安の時間〜CASINO_BEST_SECONDS 秒（ナンプレの上はノーミス）、リバーシは石の差 1〜64、ビリヤードは 24〜4 打
 */
function casino_level_range(string $game, int|string $level): array
{
    return match ($game) {
        'nanpure' => [NANPURE_LEVELS[$level]['ref'], nanpure_score($level, CASINO_BEST_SECONDS, NANPURE_LIVES)],
        'mines' => [casino_typical($game, $level), casino_mines_pt($level, CASINO_BEST_SECONDS)],
        'reversi' => [casino_reversi_pt($level, 1), casino_reversi_pt($level, 64)],
        'billiards' => [casino_billiards_pt($level, 24), casino_billiards_pt($level, 4)],
        'toon' => [casino_toon_pt((string)$level, 0.0), casino_toon_pt((string)$level, 25.0)],
        default => [casino_typical($game, $level), casino_typical($game, $level)],
    };
}

/**
 * ゲームの開始画面に出す倍率。
 * $level（最初に選んでいる難しさ）を渡すと、難しさごとの額の幅にして、選び直すと切り替える（assets/rate.js）。
 * $selected は選ばれている難しさの要素を指す CSS セレクタ。値は value か data-l
 */
function casino_rate_html(string $game, int|string|null $level = null, string $selected = 'input[name="level"]:checked'): string
{
    $today = date('Y-m-d');
    $pct = casino_day_pct($game, $today);
    $double = casino_double_game($today) === $game ? ' <span class="tag tag--mine label-inline">今日は2倍</span>' : '';
    $tip = isset(CASINO_GAMES[$game]['tip']) ? ' ' . tip_attr(CASINO_GAMES[$game]['tip']) : '';
    if ($level === null) {
        return '<p class="small abby-rate"><span class="abby-chip"' . $tip . '>' . casino_rate_text(CASINO_GAMES[$game], $pct) . '</span>' . $double . '</p>';
    }
    $chips = '';
    foreach (array_keys(CASINO_MULT[$game] ?? CASINO_MINUTES[$game]) as $lv) {
        [$min, $max] = casino_level_range($game, $lv);
        $range = number_format($min) . ($max === $min ? '' : '〜' . number_format($max));
        $text = casino_rate_text(['abby' => $range] + CASINO_GAMES[$game], $pct);
        $chips .= '<span class="abby-chip"' . $tip . ' data-rate-level="' . h((string)$lv) . '"' . ($lv === $level ? '' : ' hidden') . '>' . $text . '</span>';
    }
    return '<p class="small abby-rate" data-rate-from="' . h($selected) . '">' . $chips . $double . '</p>'
        . '<script src="' . asset_url('assets/rate.js') . '" defer></script>';
}

/** API の返事に足すキー。n = 0 なら何も足さない。pt は画面に出すゲームの点数 */
function casino_abby(int $n, ?string $key = null, ?int $pt = null): array
{
    return $n > 0 ? ['abby' => ['n' => $n, 'key' => $key ?? bin2hex(random_bytes(8))] + ($pt === null ? [] : ['pt' => $pt])] : [];
}

/** 対戦の state に残した報酬（state['abby']）のうち、呼んだ本人の分だけ返す */
function casino_abby_view(array $s, int $userId): array
{
    return casino_abby($s['abby']['by'][$userId] ?? 0, $s['abby']['key'] ?? null, $s['abby']['pt'][$userId] ?? null);
}

/* ---------------------------------------------------------------------
 *  ここから DB
 * ------------------------------------------------------------------- */

/** 口座が無ければ作り、行をロックして返す（トランザクションの中で呼ぶ）。user_account に無い人は null */
function casino_lock(PDO $pdo, int $userId): ?array
{
    // INSERT IGNORE は重複時に共有ロックになり、同時の初回操作でデッドロックするので、排他ロックになる形にする
    $pdo->prepare('INSERT INTO casino_account (user_id, cash, updated_at) SELECT user_id, ?, NOW() FROM user_account WHERE user_id = ?
        ON DUPLICATE KEY UPDATE user_id = casino_account.user_id')->execute([CASINO_START, $userId]);
    $st = $pdo->prepare('SELECT cash, debt, bonus_on, play_at FROM casino_account WHERE user_id = ? FOR UPDATE');
    $st->execute([$userId]);
    return $st->fetch() ?: null;
}

/** ほかのゲーム（CASINO_GAMES のキー）の点数に応じた報酬を付けて、付けた額を返す。呼び出し側のトランザクションがあればその中で動く。複数人には user_id の小さい順に呼ぶ */
function casino_reward(PDO $pdo, int $userId, string $game, int $score): int
{
    if ($score <= 0) {
        return 0;
    }
    $own = !$pdo->inTransaction();
    if ($own) {
        $pdo->beginTransaction();
    }
    try {
        $acc = casino_lock($pdo, $userId);
        $n = $acc === null ? 0 : casino_reward_amount($game, $score, casino_double_game(date('Y-m-d')) === $game, casino_day_pct($game, date('Y-m-d')));
        if ($n > 0) {
            $pdo->prepare('UPDATE casino_account SET cash = cash + ?, updated_at = NOW() WHERE user_id = ?')->execute([$n, $userId]);
        }
        if ($own) {
            $pdo->commit();
        }
        return $n;
    } catch (Throwable $e) {
        if ($own && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}

/** 対戦の報酬。[user_id => 点数] に応じて付けて、state['abby'] に入れる形を返す */
function casino_reward_many(PDO $pdo, string $game, array $scores, array $points = []): array
{
    ksort($scores); // 口座のロックを user_id 順にする（デッドロック防止）
    $by = [];
    foreach ($scores as $userId => $score) {
        $by[$userId] = casino_reward($pdo, $userId, $game, $score);
    }
    return ['key' => bin2hex(random_bytes(8)), 'by' => $by, 'pt' => $points];
}

/** [持ち物の id, 着けている id]（どちらも CASINO_ITEMS の順）を作る */
function casino_owned(array $rows): array
{
    $worn = array_column($rows, 'worn', 'item');
    $items = array_values(array_intersect(array_keys(CASINO_ITEMS), array_keys($worn)));
    return [$items, array_values(array_filter($items, static fn($id) => (bool)$worn[$id]))];
}

function casino_assets(array $items): int
{
    return array_sum(array_map(static fn($id) => CASINO_ITEMS[$id][2], $items));
}

/** あといくら借りられるか。総資産（所持金＋持ち物−借金）で決めるので、借りても買っても上限は増えない */
function casino_loan_room(int $cash, int $debt, int $assets): int
{
    $limit = max(CASINO_LOAN_FLOOR, ($cash + $assets - $debt) * CASINO_LOAN_RATE);
    return max(0, min(CASINO_LOAN_MAX, $limit) - $debt);
}

/** 画面に返す口座。行が無い人は初期値 */
function casino_account_view(PDO $pdo, int $userId): array
{
    $st = $pdo->prepare('SELECT cash, debt, bonus_on FROM casino_account WHERE user_id = ?');
    $st->execute([$userId]);
    $acc = $st->fetch() ?: ['cash' => CASINO_START, 'debt' => 0, 'bonus_on' => null];
    $st = $pdo->prepare('SELECT item, worn FROM casino_item WHERE user_id = ?');
    $st->execute([$userId]);
    [$items, $wear] = casino_owned($st->fetchAll());
    $cash = (int)$acc['cash'];
    $debt = (int)$acc['debt'];
    $assets = casino_assets($items);
    $room = casino_loan_room($cash, $debt, $assets);
    return ['cash' => $cash, 'debt' => $debt, 'total' => $cash + $assets - $debt, 'assets' => $assets, 'items' => $items, 'wear' => $wear,
        'bonus' => $acc['bonus_on'] !== date('Y-m-d'), // borrow は、いま借りられる上限（0 なら借りられない）
        'borrow' => $cash < CASINO_BONUS && $room >= CASINO_LOAN_MIN ? $room : 0];
}

/** 進行中の勝負の state。無ければ null */
function casino_round(PDO $pdo, int $userId, string $game): ?array
{
    $st = $pdo->prepare('SELECT state FROM casino_round WHERE user_id = ? AND game = ?');
    $st->execute([$userId, $game]);
    $state = $st->fetchColumn();
    return $state === false ? null : json_decode($state, true, 512, JSON_THROW_ON_ERROR);
}

function casino_round_view(string $game, array $s): array
{
    return match ($game) {
        'blackjack' => casino_bj_view($s),
        'hilo' => casino_hl_view($s),
        'muff' => casino_muff_view($s),
    };
}

function casino_rounds_view(PDO $pdo, int $userId): array
{
    $out = [];
    foreach (['blackjack', 'hilo', 'muff'] as $game) {
        $s = casino_round($pdo, $userId, $game);
        $out[$game] = $s === null ? null : casino_round_view($game, $s);
    }
    return $out;
}

/**
 * 口座をロックして $fn(&$acc) を実行し、残高を書き戻す。$acc['month'] を足したら月間の稼ぎに反映する。
 * ロックしてから残高を確かめるので、同時に届いても二重に払わない
 */
function casino_tx(PDO $pdo, int $userId, callable $fn): array
{
    $pdo->beginTransaction();
    try {
        $acc = casino_lock($pdo, $userId) ?? casino_fail('ログインしてください', 401);
        $acc['cash'] = (int)$acc['cash'];
        $acc['debt'] = (int)$acc['debt'];
        $out = $fn($acc);
        $pdo->prepare('UPDATE casino_account SET cash = ?, debt = ?, bonus_on = ?, play_at = ?, updated_at = NOW() WHERE user_id = ?')
            ->execute([$acc['cash'], $acc['debt'], $acc['bonus_on'], $acc['play_at'], $userId]);
        if (isset($acc['month'])) {
            $pdo->prepare('INSERT INTO casino_month (user_id, month_start, score, updated_at) VALUES (?, ?, ?, NOW())
                ON DUPLICATE KEY UPDATE score = score + VALUES(score), updated_at = VALUES(updated_at)')
                ->execute([$userId, ranking_month_start(), $acc['month']]);
        }
        $pdo->commit();
        return isset($acc['play']) ? $out + ['play' => $acc['play']] : $out;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}

/** 「管理者権限」を買った人がいることを、管理者全員に知らせる。権限を渡すかは管理者が users.php で決める */
function casino_admin_request(PDO $pdo, int $userId): void
{
    $st = $pdo->prepare('SELECT name FROM user_account WHERE user_id = ?');
    $st->execute([$userId]);
    $name = (string)$st->fetchColumn();
    $pdo->exec("INSERT IGNORE INTO notice_category (name, color) VALUES ('システム', 'gray')"); // 分類は画面から消せるので、無ければ作る
    $pdo->prepare("INSERT INTO notice (target_user_id, category_id, is_important, title, body, link_url)
        SELECT u.user_id, c.category_id, 1, ?, ?, 'users' FROM user_account u JOIN notice_category c ON c.name = 'システム' WHERE u.is_admin = 1 AND u.deactivated_at IS NULL")
        ->execute(["{$name}さんが管理者権限を申請しました", "{$name}さんがアビーカジノで管理者権限を購入しました。\n権限を渡す場合は、アカウント管理で変更してください。"]);
}

/** 賭け金を払う */
function casino_pay(array &$acc, int $bet): void
{
    if ($bet > $acc['cash']) {
        casino_fail('アビーが足りません');
    }
    $acc['cash'] -= $bet;
    $acc['month'] = ($acc['month'] ?? 0) - $bet;
}

/** 勝負の終わり。払い戻しと参加報酬を付ける（参加報酬は月間の稼ぎに入れない） */
function casino_win(array &$acc, int $payout): void
{
    $now = time();
    $acc['play'] = casino_play_amount($now - (int)$acc['play_at']);
    $acc['play_at'] = $now;
    $acc['cash'] += $payout + $acc['play'];
    $acc['month'] = ($acc['month'] ?? 0) + $payout;
}

/** 勝負を保存する。終わっていれば払い戻して行を消す */
function casino_keep(PDO $pdo, int $userId, string $game, array $s, array &$acc): void
{
    if ($s['over']) {
        casino_win($acc, $s['payout']);
        $pdo->prepare('DELETE FROM casino_round WHERE user_id = ? AND game = ?')->execute([$userId, $game]);
        return;
    }
    $pdo->prepare('INSERT INTO casino_round (user_id, game, state, updated_at) VALUES (?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE state = VALUES(state), updated_at = VALUES(updated_at)')
        ->execute([$userId, $game, json_encode($s, JSON_THROW_ON_ERROR)]);
}

/** api_casino.php の1操作。返事のうち account 以外を返す。できなければ CasinoError */
function casino_act(PDO $pdo, int $userId, array $body): array
{
    $action = $body['action'] ?? null;
    switch ($action) {
        case 'state':
            return ['rounds' => casino_rounds_view($pdo, $userId)];

        case 'rankings':
            return ['rankings' => casino_rankings($pdo, $userId)];

        case 'bonus':
            return casino_tx($pdo, $userId, static function (array &$acc): array {
                if ($acc['bonus_on'] === date('Y-m-d')) {
                    casino_fail('受け取り済みです');
                }
                $acc['cash'] += CASINO_BONUS;
                $acc['bonus_on'] = date('Y-m-d');
                return [];
            });

        case 'borrow':
            $amount = $body['amount'] ?? null;
            return casino_tx($pdo, $userId, static function (array &$acc) use ($pdo, $userId, $amount): array {
                if ($acc['cash'] >= CASINO_BONUS) {
                    casino_fail('今は借りられません');
                }
                $st = $pdo->prepare('SELECT item, worn FROM casino_item WHERE user_id = ?');
                $st->execute([$userId]);
                $assets = casino_assets(casino_owned($st->fetchAll())[0]);
                if (!is_int($amount) || $amount < CASINO_LOAN_MIN || $amount > casino_loan_room($acc['cash'], $acc['debt'], $assets)) {
                    casino_fail();
                }
                $acc['cash'] += $amount;
                $acc['debt'] += $amount;
                return [];
            });

        case 'repay':
            $amount = $body['amount'] ?? null;
            return casino_tx($pdo, $userId, static function (array &$acc) use ($amount): array {
                if (!is_int($amount) || $amount < 1 || $amount > $acc['debt']) {
                    casino_fail();
                }
                if ($amount > $acc['cash']) {
                    casino_fail('アビーが足りません');
                }
                $acc['cash'] -= $amount;
                $acc['debt'] -= $amount;
                return [];
            });

        case 'buy':
        case 'sell':
            $item = $body['item'] ?? null;
            if (!is_string($item) || !isset(CASINO_ITEMS[$item])) {
                casino_fail();
            }
            return casino_tx($pdo, $userId, static function (array &$acc) use ($pdo, $userId, $item, $action): array {
                $price = CASINO_ITEMS[$item][2];
                $st = $pdo->prepare('SELECT 1 FROM casino_item WHERE user_id = ? AND item = ?');
                $st->execute([$userId, $item]);
                $has = (bool)$st->fetchColumn();
                if ($action === 'buy') {
                    if ($has) {
                        casino_fail('すでに持っています');
                    }
                    if ($price > $acc['cash']) {
                        casino_fail('アビーが足りません');
                    }
                    $acc['cash'] -= $price;
                    $pdo->prepare('INSERT INTO casino_item (user_id, item, bought_at) VALUES (?, ?, NOW())')->execute([$userId, $item]);
                    if ($item === 'admin') {
                        casino_admin_request($pdo, $userId);
                    }
                } else {
                    if (!$has) {
                        casino_fail('持っていません');
                    }
                    $acc['cash'] += intdiv($price, 2);
                    $pdo->prepare('DELETE FROM casino_item WHERE user_id = ? AND item = ?')->execute([$userId, $item]);
                }
                return [];
            });

        case 'wear':
            $item = $body['item'] ?? null;
            $on = $body['on'] ?? null;
            if (!is_string($item) || !isset(CASINO_ITEMS[$item]) || !is_bool($on)) {
                casino_fail();
            }
            return casino_tx($pdo, $userId, static function () use ($pdo, $userId, $item, $on): array {
                $st = $pdo->prepare('SELECT item, worn FROM casino_item WHERE user_id = ?');
                $st->execute([$userId]);
                [$items, $wear] = casino_owned($st->fetchAll());
                if (!in_array($item, $items, true)) {
                    casino_fail('持っていません');
                }
                if ($on && !in_array($item, $wear, true) && count($wear) >= CASINO_WEAR_MAX) {
                    casino_fail('着けられるのは' . CASINO_WEAR_MAX . 'つまでです');
                }
                $pdo->prepare('UPDATE casino_item SET worn = ? WHERE user_id = ? AND item = ?')->execute([(int)$on, $userId, $item]);
                return [];
            });

        case 'slot':
            $bet = $body['bet'] ?? null;
            if (!casino_is_bet($bet)) {
                casino_fail();
            }
            return casino_tx($pdo, $userId, static function (array &$acc) use ($bet): array {
                casino_pay($acc, $bet);
                $reels = casino_slot_spin();
                $payout = casino_slot_payout($reels, $bet);
                casino_win($acc, $payout);
                return ['reels' => $reels, 'payout' => $payout];
            });

        case 'roulette':
            $bets = casino_roulette_bets($body['bets'] ?? null) ?? casino_fail();
            return casino_tx($pdo, $userId, static function (array &$acc) use ($bets): array {
                casino_pay($acc, array_sum(array_column($bets, 'amount')));
                $number = random_int(0, 36);
                [$payout, $wins] = casino_roulette_payout($number, $bets);
                casino_win($acc, $payout);
                return ['number' => $number, 'payout' => $payout, 'wins' => $wins];
            });

        case 'chinchiro':
            $bet = $body['bet'] ?? null;
            if (!casino_is_bet($bet)) {
                casino_fail();
            }
            return casino_tx($pdo, $userId, static function (array &$acc) use ($bet): array {
                casino_pay($acc, $bet);
                $dealer = casino_cc_turn();
                $player = casino_cc_turn();
                $payout = casino_cc_payout($dealer, $player, $bet);
                casino_win($acc, $payout);
                return ['dealer' => $dealer, 'player' => $player, 'outcome' => $payout > 0 ? 'win' : 'lose', 'payout' => $payout];
            });

        case 'blackjack':
        case 'hilo':
        case 'muff':
            $bet = $body['bet'] ?? null;
            $muffs = $body['muffs'] ?? null;
            if (!casino_is_bet($bet) || ($action === 'muff' && !in_array($muffs, CASINO_MUFF_COUNTS, true))) {
                casino_fail();
            }
            return casino_tx($pdo, $userId, static function (array &$acc) use ($pdo, $userId, $action, $bet, $muffs): array {
                if (casino_round($pdo, $userId, $action) !== null) {
                    casino_fail('勝負の途中です', 409);
                }
                casino_pay($acc, $bet);
                $s = match ($action) {
                    'blackjack' => casino_bj_deal($bet, casino_bj_deck()),
                    'hilo' => casino_hl_start($bet, casino_hl_card()),
                    'muff' => casino_muff_start($bet, casino_muff_mines($muffs)),
                };
                casino_keep($pdo, $userId, $action, $s, $acc);
                return ['round' => casino_round_view($action, $s)];
            });

        case 'blackjack_act':
        case 'hilo_act':
        case 'muff_act':
            $cell = $body['cell'] ?? null;
            $move = $body['move'] ?? null;
            $n = $body['n'] ?? null;
            if (!is_string($move) || !is_int($n)) {
                casino_fail();
            }
            $game = substr($action, 0, -strlen('_act'));
            return casino_tx($pdo, $userId, static function (array &$acc) use ($pdo, $userId, $game, $move, $n, $cell): array {
                $s = casino_round($pdo, $userId, $game);
                if ($s === null || $s['n'] !== $n) {
                    casino_fail('勝負が進んでいます', 409);
                }
                if ($game === 'blackjack') {
                    $next = casino_bj_act($s, $move) ?? casino_fail();
                    if ($next['bet'] > $s['bet']) { // ダブル
                        casino_pay($acc, $next['bet'] - $s['bet']);
                    }
                } else {
                    $next = ($game === 'hilo' ? casino_hl_act($s, $move, casino_hl_card()) : casino_muff_act($s, $move, $cell)) ?? casino_fail();
                }
                casino_keep($pdo, $userId, $game, $next, $acc);
                return ['round' => casino_round_view($game, $next)];
            });

        default:
            casino_fail();
    }
}

/** 総資産（高い順・低い順）と、月間の稼ぎ（今月・1人の一番多い月）。今月は負けの人も出し、ベストはプラスの人だけ */
function casino_rankings(PDO $pdo, int $userId): array
{
    $owned = [];
    foreach ($pdo->query('SELECT user_id, item, worn FROM casino_item')->fetchAll() as $r) {
        $owned[(int)$r['user_id']][] = $r;
    }
    $owned = array_map('casino_owned', $owned);
    $st = $pdo->query('SELECT b.user_id, ' . ranking_name_cols() . ', b.cash, b.debt, b.updated_at
        FROM casino_account b JOIN user_account u ON u.user_id = b.user_id ORDER BY b.updated_at, b.user_id');
    $rows = [];
    foreach ($st->fetchAll() as $r) {
        $uid = (int)$r['user_id'];
        $rows[] = ['user_id' => $uid, 'uid' => $uid, 'name' => $r['name'], 'real' => $r['real'],
            'score' => (int)$r['cash'] + casino_assets($owned[$uid][0] ?? []) - (int)$r['debt']];
    }
    usort($rows, static fn($a, $b) => $b['score'] <=> $a['score']); // usort は同点の元の順を保つ
    $total = ranking_rank_rows($rows, $userId);
    usort($rows, static fn($a, $b) => $a['score'] <=> $b['score']);
    $lists = [
        'total' => $total,
        'worst' => ranking_rank_rows($rows, $userId),
        'month' => ranking_fetch($pdo, 'casino_month', 'b.user_id AS uid', ranking_month_start(), $userId, true)[0],
        'best'  => ranking_fetch($pdo, 'casino_month', 'b.user_id AS uid', null, $userId)[0],
    ];
    foreach ($lists as &$list) {
        foreach ($list as &$row) {
            [$items, $wear] = $owned[$row['uid']] ?? [[], []];
            unset($row['uid']);
            $row += ['wear' => $wear, 'items' => $items];
        }
        unset($row);
    }
    unset($list);
    return $lists + ['last_month_top' => ranking_last_top($pdo, 'casino_month')];
}
