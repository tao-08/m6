<?php
// クレーンゲーム（lib/crane.php）のテスト。run.php から require して、run.php の check() を使う
declare(strict_types=1);

require_once __DIR__ . '/../lib/crane.php';

echo "クレーンゲーム\n";

$lineup = ['penguin', 'penguin', 'capsule', 'tofu'];
$base = array_map(static fn(array $p): int => $p[0], CRANE_PRIZES);
$pts = ['penguin' => 130, 'capsule' => 500, 'tofu' => 90];
check('点数: 何も取れなければ 0', crane_score([], $lineup, $pts), 0);
check('点数: 始めたときの点数で合計', crane_score(['penguin', 'capsule', 'penguin'], $lineup, $pts), 760);
check('点数: 知らない景品', crane_score(['x'], [...$lineup, 'x'], $pts), null);
check('点数: 置いていない景品', crane_score(['bear'], $lineup, $base), null);
check('点数: 置いた数より多い', crane_score(['capsule', 'capsule'], $lineup, $pts), null);
check('点数: 一覧でないもの', [crane_score(null, $lineup, $pts), crane_score('penguin', $lineup, $pts), crane_score(['a' => 'penguin'], $lineup, $pts)], [null, null, null]);
check('点数: 文字列でない id', [crane_score([1], $lineup, $pts), crane_score([['penguin']], $lineup, $pts)], [null, null]);

// 景品の点数の動き。$rate 倍の腕前の人たちが、どれも $placed 個ずつ遊んだ記録を作る
$record = static fn(int $placed, float $rate): array => array_map(static fn(array $p): array => [$placed, (int)round($placed * $p[2] * $rate)], CRANE_PRIZES);
check('景品の点数: 記録が無ければ基本の点数', crane_points([]), $base);
check('景品の点数: 見込みどおりなら基本の点数', crane_points($record(10000, 1)), $base);
check('景品の点数: みんなが下手でも変わらない', crane_points($record(10000, .5)), $base);
check('景品の点数: みんなが上手でも変わらない', crane_points($record(10000, 1.6)), $base);
$never = crane_points(['penguin' => [600, 0]] + $record(600, 1));
check('景品の点数: 取られない景品は上がり、上限で止まる', $never['penguin'], (int)($base['penguin'] * CRANE_POINT_RANGE[1]));
$half = crane_points(['mug' => [2000, (int)(2000 * CRANE_PRIZES['mug'][2] / 2)]] + $record(2000, 1));
check('景品の点数: 見込みの半分しか取られない景品は2倍以上', $half['mug'] >= $base['mug'] * 2, true);
$often = crane_points(['tofu' => [600, 240]] + $record(600, 1));
check('景品の点数: よく取られる景品は下がる（下限あり）', $often['tofu'] < $base['tofu'] && $often['tofu'] >= $base['tofu'] * CRANE_POINT_RANGE[0], true);
$few = crane_points(['penguin' => [2, 0]]);
check('景品の点数: 記録が少ないうちはほとんど動かない', abs($few['penguin'] - $base['penguin']) <= 10, true);
check('景品の点数: 10点きざみ', array_filter([...$never, ...$often], static fn(int $n): bool => $n % 10 !== 0), []);

// 表の定義は、流すファイルと schema.sql で同じ
$tableSql = static function (string $file): string {
    preg_match('/CREATE TABLE crane_prize_stat \(.*?;/s', (string)file_get_contents(__DIR__ . "/../$file"), $m);
    return str_replace("\r", '', $m[0] ?? $file);
};
check('crane_prize_stat の定義が schema.sql と同じ', $tableSql('migrations/194_crane_prize_stat.sql'), $tableSql('schema.sql'));
check('景品の id は表の列に入る長さ', array_filter(array_keys(CRANE_PRIZES), static fn(string $id): bool => strlen($id) > 12), []);

check('組ごとの数は合計24', array_sum(CRANE_GROUPS), 24);
$ok = true;
$seen = [];
for ($n = 0; $n < 300; $n++) {
    $drawn = crane_lineup();
    $groups = array_count_values(array_map(static fn(string $id): string => CRANE_PRIZES[$id][1], $drawn));
    $ok = $ok && $groups == CRANE_GROUPS && max(array_count_values($drawn)) <= CRANE_SAME_MAX;
    $seen += array_flip($drawn);
}
check('景品の選び方: 組ごとの数と、同じものは2個まで', $ok, true);
check('景品の選び方: どれも選ばれる', count($seen), count(CRANE_PRIZES));

preg_match_all("/^\\s*(\\w+): \\{ name: '[^']*', mass: /m", (string)file_get_contents(__DIR__ . '/../assets/crane/prizes.js'), $m);
$ids = array_keys(CRANE_PRIZES);
sort($ids);
sort($m[1]);
check('景品の id が prizes.js と同じ', $m[1], $ids);
