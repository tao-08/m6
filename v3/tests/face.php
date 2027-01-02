<?php
/** アビーコレクション（lib/face.php）の試験。run.php が読み込む */
declare(strict_types=1);
require_once __DIR__ . '/../lib/face.php';
require_once __DIR__ . '/../lib/inquiry.php';

echo "\nアビーコレクション\n";

preg_match('/const FIELDS = \{(.*?)\n  \};/s', (string)file_get_contents(__DIR__ . '/../assets/face_parts.js'), $m);
check('顔: 項目と範囲は PHP と JS で同じ', json_decode('{' . rtrim(trim($m[1] ?? ''), ',') . '}', true), FACE_FIELDS);

$base = face_parts_clean([]);
check('顔: 足りない項目は初期値', [$base !== null, $base['shape'], $base['moleX']], [true, 0, 6]);
check('顔: 知らない項目は捨てる', array_keys(face_parts_clean(['svg' => '<svg onload=x>', 'eye' => 3])), array_keys(FACE_FIELDS));
check('顔: 整数でない・範囲の外は断る', [face_parts_clean(['eye' => '1']), face_parts_clean(['eye' => 1.0]), face_parts_clean(['eye' => 64]), face_parts_clean(['eye' => -1]), face_parts_clean('x')], [null, null, null, null, null]);
$ac = face_parts_clean(['gtShape' => FACE_ACOUSTIC, 'gtArm' => 1, 'gtLine' => 1]);
check('顔: 付けられない飾りは「なし」', [$ac['gtArm'], $ac['gtLine']], [0, 0]);
$js = (string)file_get_contents(__DIR__ . '/../assets/face_parts.js');
preg_match('/const BRIDGES = \[(.*?)\n  \];/s', $js, $br);
check('顔: 形ごとのブリッジは PHP と JS で同じ', json_decode('[' . rtrim(trim($br[1] ?? ''), ',') . ']', true), FACE_BRIDGES);
$bridgeOf = static fn(int $shape, int $v): int => face_parts_clean(['gtShape' => $shape, 'gtArm' => $v])['gtArm'];
check('顔: 付かないブリッジは、形に合うアームか固定の駒にする', [$bridgeOf(13, 1), $bridgeOf(12, 2), $bridgeOf(11, 2), $bridgeOf(5, 4), $bridgeOf(0, 6), $bridgeOf(2, 3), $bridgeOf(3, 5)], [2, 1, 1, 2, 2, 2, 5]);
preg_match_all('/Bind: \{([0-9:, ]+)\}\[i\]/', $js, $bg);
$binds = array_map(static function (string $s): array { preg_match_all('/(\d+): (\d+)/', $s, $m); return array_combine($m[1], array_map('intval', $m[2])); }, $bg[1]);
check('顔: もとからフチのある形は PHP と JS で同じ', $binds, [FACE_BINDS_GT, FACE_BINDS_BA]);
preg_match('/const HIDDEN_SHAPES = \{(.*)\};/', $js, $hidden);
preg_match_all('/(\w+): (\[[0-9, ]*\])/', $hidden[1] ?? '', $pairs);
check('顔: 選べない形は PHP と JS で同じ', array_combine($pairs[1], array_map('json_decode', $pairs[2])), FACE_HIDDEN);
check('顔: やめた斜めのピックガードは、保存済みなら初期値にする', face_parts_clean(['gtGuard' => 3, 'baGuard' => 3], true)['gtGuard'], 2);
foreach (FACE_HIDDEN as $key => $shapes) {
    foreach ($shapes as $shape) {
        $kept = face_parts_clean([$key => $shape, 'eye' => 3], true);
        check("顔: 選べない形は保存できない $key $shape", [face_parts_clean([$key => $shape]), $kept[$key], $kept['eye']], [null, FACE_FIELDS[$key][2], 3]);
    }
}
preg_match('/const PICKUP_SHAPES = (\[[0-9, ]*\]);/', $js, $pu);
check('顔: ピックアップを選べる形は PHP と JS で同じ', json_decode($pu[1] ?? ''), FACE_PICKUP_GT);
$puOf = static fn(array $in): array => array_values(array_intersect_key(face_parts_clean($in), array_flip(['gtPuF', 'gtPuC', 'gtPuR', 'gtPuColor'])));
check('顔: ピックアップは選べる形だけ残し、位置を選ばなければ色も戻す', [$puOf(['gtShape' => 7, 'gtPuF' => 3, 'gtPuC' => 3, 'gtPuR' => 3, 'gtPuColor' => 2]), $puOf(['gtShape' => 5, 'gtPuF' => 3, 'gtPuColor' => 2]), $puOf(['gtShape' => 0, 'gtPuColor' => 2])], [[3, 3, 3, 2], [0, 0, 0, 0], [0, 0, 0, 0]]);
preg_match('/const PICKUP_RING_SHAPES = (\[[0-9, ]*\]);/', $js, $ringShapes);
preg_match('/const PICKUP_RING_TYPES = (\[[0-9, ]*\]);/', $js, $ringTypes);
check('顔: 土台の色を持てる形と種類は PHP と JS で同じ', [json_decode($ringShapes[1] ?? ''), json_decode($ringTypes[1] ?? '')], [FACE_PICKUP_RING_GT, FACE_PICKUP_RING_TYPES]);
$ringOf = static fn(array $in): int => face_parts_clean($in + ['gtPuRing' => 2])['gtPuRing'];
preg_match('/const PICKUP_SHAPES_BA = (\[[0-9, ]*\]);/', $js, $puBa);
check('顔: ピックアップを選べるベースの形は PHP と JS で同じ', json_decode($puBa[1] ?? ''), FACE_PICKUP_BA);
preg_match('/const FENCE_SHAPES = (\[[0-9, ]*\]);/', $js, $fence);
check('顔: ピックアップフェンスを付けられるベースの形は PHP と JS で同じで、ほかの形では外す', [json_decode($fence[1] ?? ''), face_parts_clean(['baShape' => 1, 'baFence' => 1])['baFence'], face_parts_clean(['baShape' => 2, 'baFence' => 1])['baFence']], [FACE_FENCE_BA, 1, 0]);
check('顔: 黒いフィンガーレストは、木のものが付く ’51 では持たない', [face_parts_clean(['baShape' => 0, 'baGuard' => 2, 'baRest' => 1])['baRest'], face_parts_clean(['baShape' => 0, 'baGuard' => 4, 'baRest' => 1])['baRest']], [1, 0]);
$puBaOf = static fn(array $in): array => array_values(array_intersect_key(face_parts_clean($in), array_flip(['baPuF', 'baPuR', 'baPuColor'])));
check('顔: ベースも位置を選ばなければ色を戻す', [$puBaOf(['baShape' => 0, 'baPuR' => 3, 'baPuColor' => 4]), $puBaOf(['baShape' => 0, 'baPuColor' => 4])], [[0, 3, 4], [0, 0, 0]]);
check('顔: 土台の色は土台があるときだけ残す', [$ringOf(['gtShape' => 2]), $ringOf(['gtShape' => 0]), $ringOf(['gtShape' => 0, 'gtPuF' => 3]), $ringOf(['gtShape' => 10, 'gtPuF' => 3])], [2, 0, 2, 0]);
check('顔: 土台の「なし」は保存できる', face_parts_clean(['gtShape' => 2, 'gtPuRing' => 7])['gtPuRing'], 7);
preg_match('/const FIXED_RING_SHAPES = (\[[0-9, ]*\]);/', $js, $fixedRing);
check('顔: 枠を外せない形は PHP と JS で同じ', json_decode($fixedRing[1] ?? ''), FACE_FIXED_RING_GT);
check('顔: 枠を外せない形は「なし」を持てない', array_map(static fn(int $s): int => face_parts_clean(['gtShape' => $s, 'gtPuRing' => 7])['gtPuRing'], FACE_FIXED_RING_GT), array_fill(0, count(FACE_FIXED_RING_GT), 0));
require_once __DIR__ . '/../lib/instrument_favorite.php';
$longest = instrument_favorite_clean('gt', ['gtGuard' => 2] + array_map(static fn(array $f): int => $f[1], array_filter(FACE_FIELDS, static fn(string $k): bool => str_starts_with($k, 'gt'), ARRAY_FILTER_USE_KEY)) + ['screws' => 1, 'lefty' => 1]);
check('顔: お気に入りの保存文字列は列の長さ（VARCHAR(1000)）に収まる', $longest !== null && strlen(json_encode($longest)) <= 1000, true);
$longestBa = instrument_favorite_clean('ba', ['baShape' => 9, 'baGuard' => 2] + array_map(static fn(array $f): int => $f[1], array_filter(FACE_FIELDS, static fn(string $k): bool => str_starts_with($k, 'ba'), ARRAY_FILTER_USE_KEY)) + ['screws' => 1, 'lefty' => 1]);
check('顔: ベースのお気に入りの保存文字列も列の長さに収まる', $longestBa !== null && strlen(json_encode($longestBa)) <= 1000, true);
$bound = face_parts_clean(['gtShape' => 2, 'baShape' => 1]);
preg_match('/BindHead: \[([\d, ]+)\]\.includes\(i\)/', $js, $bh);
$bindHead = static fn(array $in): int => face_parts_clean($in)['gtBindHead'];
check('顔: ヘッドのフチの初期値は JS と PHP で同じで、選んだ値が勝つ', [array_map('intval', explode(',', $bh[1] ?? '')), array_map(static fn(int $s): int => $bindHead(['gtShape' => $s]), FACE_BIND_HEAD_GT), $bindHead(['gtShape' => 13, 'gtBindHead' => 0]), $bindHead(['gtShape' => 2]), $bindHead(['gtShape' => 2, 'gtBindHead' => 1])], [FACE_BIND_HEAD_GT, array_fill(0, count(FACE_BIND_HEAD_GT), 1), 0, 0, 1]);
$carry = static function (array $in, string $pre = 'gt'): array { $p = face_parts_clean($in); return [$p["{$pre}Bind"], $p["{$pre}BindBody"], $p["{$pre}BindHead"], $p["{$pre}GrainBody"], $p["{$pre}GrainHead"]]; };
check('顔: ボディとヘッドを別に選ぶ前のフチは、同じ見た目に引き継ぐ', [$carry(['gtShape' => 13, 'gtBind' => 0, 'gtBindHead' => 1]), $carry(['gtShape' => 6, 'gtBind' => 0, 'gtBindHead' => 1]), $carry(['gtShape' => 2, 'gtBind' => 3, 'gtBindHead' => 1]), $carry(['gtShape' => 11]), $carry(['baBind' => 0, 'baBindHead' => 1], 'ba')], [[1, 0, 1, 1, 0], [2, 0, 1, 1, 0], [3, 1, 1, 1, 0], [2, 0, 1, 1, 0], [1, 0, 1, 1, 0]]);
check('顔: 前のナチュラルは木の色のヘッドにも引き継ぎ、選んだ値が勝つ', [$carry(['gtGrain' => 2])[4], $carry(['gtGrain' => 2, 'gtHead' => 1])[4], $carry(['gtGrain' => 1])[4], $carry(['gtShape' => FACE_ACOUSTIC, 'gtGrain' => 3])[4], $carry(['gtGrain' => 2, 'gtGrainHead' => 0])[4], $carry(['gtBind' => 0, 'gtBindHead' => 1, 'gtBindBody' => 1])], [1, 0, 0, 0, 0, [0, 1, 1, 1, 0]]);
preg_match('/BindBody: \[([\d, ]+)\]\.includes\(i\) \? 0 : 1/', $js, $bo);
preg_match('/const BIND_HEAD_CREAM = (\[[\d, ]+\]);/', $js, $bc);
preg_match('/const WOOD_GRAINS = (\[[\d, ]+\]);/', $js, $wg);
check('顔: フチと木目の引き継ぎの表は PHP と JS で同じ', [array_map('intval', explode(',', $bo[1] ?? '')), json_decode($bc[1] ?? ''), json_decode($wg[1] ?? '')], [FACE_BIND_HEAD_ONLY_GT, FACE_BIND_HEAD_CREAM_GT, FACE_WOOD_GRAINS]);
preg_match_all('/Inlay: \{ ([0-9:, ]+) \}\[i\] \?\? 1, InlayColor: (?:(?:i === 9 \? \d+ : )?(?:i > 22 \? \d+ : )?i === (\d+) \? 1 : 0|0)/', $js, $il);
$inlays = array_map(static function (string $s): array { preg_match_all('/(\d+): (\d+)/', $s, $m); return array_combine($m[1], array_map('intval', $m[2])); }, $il[1]);
if (isset($inlays[1][6])) $inlays[1][11] = $inlays[1][6]; // 5弦は、もとの4弦の標準をそのまま使う（face_parts.js の BASE_BA）
ksort($inlays[1]);
unset($inlays[0][9]); // PRS の鳥は新しく選んだときだけで、保存済みの補完には使わない
check('顔: インレイを保存していない PRS は白いドットのまま', [face_parts_clean(['gtShape' => 9])['gtInlay'], face_parts_clean(['gtShape' => 9])['gtInlayColor']], [1, 0]);
check('顔: もとのインレイは PHP と JS で同じ', [$inlays, $il[2][0] ?? null], [[FACE_INLAYS['gt'], FACE_INLAYS['ba']], (string)FACE_INLAY_BLACK_GT]);
$inlay = static function (array $in): array { $p = face_parts_clean($in); return [$p['gtInlay'], $p['gtInlayColor']]; };
check('顔: インレイの項目が無ければ形の初期値、選んだ値が勝つ', [$inlay(['gtShape' => 0]), $inlay(['gtShape' => 2]), $inlay(['gtShape' => 2, 'gtInlay' => 0, 'gtInlayColor' => 3])], [[1, 1], [2, 0], [0, 3]]);
check('顔: フチの項目が無ければ形の初期値', [$bound['gtBind'], $bound['baBind'], face_parts_clean(['gtShape' => 2, 'gtBind' => 0])['gtBind'], face_parts_clean(['gtBind' => 50])], [2, 0, 0, null]);
check('顔: バインディングは種類と色をまとめた番号で、色の無い番号は断る', [face_parts_clean(['gtBind' => 22, 'baBind' => 31])['gtBind'], face_parts_clean(['gtBind' => 59])['gtBind'], face_parts_clean(['gtBind' => 60]), face_parts_clean(['gtBind' => 20]), face_parts_clean(['baBind' => 10])], [22, 59, null, null, null]);
preg_match('/const F_HOLES = \{ gtShape: (\[[0-9, ]*\]), baShape: (\[[0-9, ]*\]) \};/', $js, $fh);
preg_match('/FHole: (\[[0-9, ]*\])\.includes\(i\) \? 1 : 0/', $js, $fd);
check('顔: f字孔を付け外しできる形と初期値は PHP と JS で同じ', [['gtShape' => json_decode($fh[1] ?? ''), 'baShape' => json_decode($fh[2] ?? '')], json_decode($fd[1] ?? '')], [FACE_F_HOLES, FACE_F_HOLE_GT]);
preg_match('/const LID_GT = (\[[0-9, ]*\]);/', $js, $lg);
$lid = static fn(array $in): int => face_parts_clean($in)['gtLid'];
check('顔: 裏蓋を付けられる形は PHP と JS で同じで、ほかの形と項目の無い保存は「なし」', [json_decode($lg[1] ?? ''), $lid(['gtShape' => 0, 'gtLid' => 1]), $lid(['gtShape' => 0]), $lid(['gtShape' => 1, 'gtLid' => 1])], [FACE_LID_GT, 1, 0, 0]);
preg_match('/const NATURAL_GRAIN = (\d+);/', $js, $ng);
$grain = static fn(array $in): int => face_parts_clean($in)['gtGrain'];
check('顔: 前の「ナチュラル」は木目に引き継ぎ、杢目があれば杢目を残す', [(int)($ng[1] ?? -1), $grain(['gtNatural' => 1]), $grain(['gtNatural' => 1, 'gtGrain' => 1]), $grain(['gtNatural' => 0]), face_parts_clean(['baNatural' => 1])['baGrain']], [FACE_NATURAL_GRAIN, 2, 1, 0, 2]);
$hole = static fn(array $in): int => face_parts_clean($in)['gtFHole'];
check('顔: f字孔は項目が無ければ形の初期値、付けられない形は「なし」', [$hole(['gtShape' => 5]), $hole(['gtShape' => 0]), $hole(['gtShape' => 5, 'gtFHole' => 0]), $hole(['gtShape' => 0, 'gtFHole' => 1]), $hole(['gtShape' => 3, 'gtFHole' => 1]), face_parts_clean(['baShape' => 2, 'baFHole' => 1])['baFHole']], [1, 0, 0, 1, 0, 0]);
preg_match('/const GUARD_ONLY = \{ gt: (\{[^}]*\}), ba: (\{[^}]*\}) \};/', $js, $only);
$map = static fn(string $s): ?array => json_decode((string)preg_replace('/(\d+):/', '"$1":', $s), true);
check('顔: ピックガードの大小を選べない形は PHP と JS で同じ', ['gt' => $map($only[1] ?? ''), 'ba' => $map($only[2] ?? '')], FACE_GUARD_ONLY);
$guard = static fn(string $pre, int $shape, int $v): int => face_parts_clean(["{$pre}Shape" => $shape, "{$pre}Guard" => $v], true)["{$pre}Guard"];
check('顔: 大小を選べない形は「あり」にそろえ、ほかの形はそのまま', [$guard('ba', 0, 0), $guard('ba', 0, 1), $guard('ba', 1, 2), $guard('ba', 1, 3), $guard('ba', 2, 1), $guard('gt', 8, 1), $guard('gt', 10, 1), $guard('gt', 12, 2), $guard('gt', 9, 1)], [0, 2, 2, 2, 1, 2, 2, 1, 1]);
check('顔: ピックガードの無い形は「なし」にする', [$guard('gt', 13, 1), $guard('gt', 13, 2), $guard('ba', 6, 2)], [0, 0, 0]);
preg_match('/const GUARD_EXTRA = \{ gt: (\{[^}]*\}), ba: (\{[^}]*\}) \};/', $js, $extra);
check('顔: 形ごとの追加のピックガードは PHP と JS で同じ', ['gt' => $map($extra[1] ?? ''), 'ba' => $map($extra[2] ?? '')], FACE_GUARD_EXTRA);
// 形 => 番号 0〜5 を保存したときの値。tests/face.test.js が JS の normalize を同じ表で確かめる
$guardTable = json_decode((string)file_get_contents(__DIR__ . '/face_guards.json'), true);
$guardRows = static fn(string $pre): array => array_map(static fn(int $shape): string => implode('', array_map(static fn(int $v): int => $guard($pre, $shape, $v), range(0, 5))), array_combine(array_keys($guardTable[$pre]), array_keys($guardTable[$pre])));
check('顔: ピックガードは、その形で選べる番号にそろえる', ['gt' => $guardRows('gt'), 'ba' => $guardRows('ba')], $guardTable);
check('顔: 追加のピックガードは新しく保存でき、範囲の外は断る', [face_parts_clean(['gtShape' => 10, 'gtGuard' => 5])['gtGuard'] ?? null, face_parts_clean(['gtShape' => 0, 'gtGuard' => 5])['gtGuard'] ?? null, face_parts_clean(['gtGuard' => 6])], [5, 2, null]);
preg_match('/const SHORT_FRONTS = (\[.*?\]);/', $js, $sf);
preg_match('/const SHORT_BACKS = (\[.*?\]);/', $js, $sb);
check('顔: 染め分けられない髪は PHP と JS で同じ', [json_decode($sf[1] ?? '', true), json_decode($sb[1] ?? '', true)], [FACE_SHORT_FRONTS, FACE_SHORT_BACKS]);
check('顔: 短すぎる髪の染め方は「なし」', [face_parts_clean(['hairFront' => 1, 'hairBack' => 21, 'dye' => 2])['dye'], face_parts_clean(['hairFront' => 1, 'hairBack' => 5, 'dye' => 2])['dye']], [0, 2]);
$gl = face_parts_clean(['glasses' => FACE_RIMLESS, 'glassesColor' => FACE_CLEAR]);
check('顔: リムレスのクリアはシルバー、眼鏡なしのレンズは透明', [$gl['glassesColor'], face_parts_clean(['lens' => 2])['lens']], [FACE_SILVER, 0]);
$longest = array_map(static fn(array $f): int => strlen((string)$f[0]) > strlen((string)$f[1]) ? $f[0] : $f[1], FACE_FIELDS);
check('顔: いちばん長い形でも列（VARCHAR(2500)）に収まる', strlen((string)json_encode($longest)) <= 2500, true);

check('顔: 名前は前後の空白を除いて20文字まで', [face_name_clean(' 　たろう　 '), face_name_clean(str_repeat('あ', 20)) !== null, face_name_clean(str_repeat('あ', 21)), face_name_clean(''), face_name_clean("a\nb"), face_name_clean(['a'])], ['たろう', true, null, null, null, null]);
check('顔: ニックネームは空なら「なし」', [face_nickname_clean(null), face_nickname_clean(' 　'), face_nickname_clean(' れん '), face_nickname_clean(str_repeat('あ', 21)), face_nickname_clean("a\tb"), face_nickname_clean(3)], [null, null, 'れん', false, false, false]);
check('顔: 名前の <script> と絵文字は文字のまま', [face_name_clean('<script>x</script>'), face_nickname_clean('ねこ🐱')], ['<script>x</script>', 'ねこ🐱']);
check('顔: リクエストは1行で50文字まで', [inquiry_line(' ギター ', 50), inquiry_line(str_repeat('あ', 51), 50), inquiry_line("a\nb", 50)], ['ギター', null, null]);
check('顔: 上限は全部で100体、同じ相手には10体', [FACE_MAX, FACE_PER_PERSON], [100, 10]);

preg_match('/CREATE TABLE face \(.*?;/s', (string)file_get_contents(__DIR__ . '/../schema.sql'), $a);
preg_match('/CREATE TABLE face \(.*?;/s', (string)file_get_contents(__DIR__ . '/../migrations/197_face.sql'), $b);
check('顔: schema.sql の表は 197_face.sql に 211_face_parts.sql の列幅を当てたものと同じ', [isset($a[0]), $a[0] ?? ''], [true, str_replace('parts      VARCHAR(2000)', 'parts      VARCHAR(2500)', $b[0] ?? '')]);
check('顔: 207_face_parts.sql が列を広げる', str_contains((string)file_get_contents(__DIR__ . '/../migrations/207_face_parts.sql'), 'MODIFY parts VARCHAR(2100)'), true);
check('顔: 211_face_parts.sql が列を広げる', str_contains((string)file_get_contents(__DIR__ . '/../migrations/211_face_parts.sql'), 'MODIFY parts VARCHAR(2500)'), true);

// 楽器の3D の importmap。読み込み漏れがあると、更新したのに古いファイルが使われる
require_once __DIR__ . '/../lib/instrument_modules.php';
$reached = [];
$queue = ['face_items'];
while ($queue) {
    $name = array_pop($queue);
    if (isset($reached[$name])) {
        continue;
    }
    $reached[$name] = true;
    preg_match_all('/^(?:import|export)\b[^;]*?\bfrom \'\.\/([^\']+)\.js\';/m', (string)file_get_contents(__DIR__ . "/../assets/{$name}.js"), $found);
    foreach ($found[1] as $next) {
        $queue[] = str_starts_with($name, 'toon/vendor/') ? "toon/vendor/{$next}" : $next;
    }
}
$modules = INSTRUMENT_MODULES;
sort($modules);
$reached = array_keys($reached);
sort($reached);
check('楽器の3D: 読み込むファイルは INSTRUMENT_MODULES と同じ', $reached, $modules);

// 楽器のページが最初に取りに行かせる一覧（modulepreload）は、入口から import でつながるファイルと同じ。足りないと遅くなり、余ると無駄に読む
foreach (['instrument_sim' => 'instrument_sim.php', 'instrument_gallery' => 'partials/instrument_view.php'] as $entry => $page) {
    $reached = [];
    $queue = [$entry];
    while ($queue) {
        $name = array_pop($queue);
        if (isset($reached[$name])) {
            continue;
        }
        $reached[$name] = true;
        preg_match_all('/^(?:import|export)\b[^;]*?\bfrom \'(\.\/[^\']+)\.js\';/m', (string)file_get_contents(__DIR__ . "/../assets/{$name}.js"), $found);
        foreach ($found[1] as $next) {
            $queue[] = (str_starts_with($name, 'toon/vendor/') ? 'toon/vendor/' : '') . substr($next, 2);
        }
    }
    preg_match('/instrument_module_head\(\'' . $entry . '\', (\[.*?\]\)?\]?)\) \?>/s', (string)file_get_contents(__DIR__ . "/../{$page}"), $call);
    preg_match_all('/\'(\w+)\'/', $call[1] ?? '', $found);
    $names = $found[1];
    if (str_contains($call[1] ?? '', 'instrument_fx_*')) {
        array_push($names, ...array_map(static fn (string $path): string => basename($path, '.js'), glob(__DIR__ . '/../assets/instrument_fx_*.js')));
    }
    $listed = array_unique(array_diff([$entry, ...INSTRUMENT_MODULES, ...$names], INSTRUMENT_LATER));
    $reached = array_keys($reached);
    sort($reached);
    sort($listed);
    check("楽器の3D: {$entry} が最初に読むファイルの一覧", $listed, $reached);
}
$h = face_parts_clean(['gtGrain' => 12]);
check('顔: 前の布袋柄は重ねる柄に移す', [$h['gtGrain'], $h['gtHotei']], [0, 1]);
check('顔: 布袋柄は木目と同時に持てる', array_intersect_key(instrument_favorite_clean('gt', ['gtGrain' => 1, 'gtHotei' => 1]), ['gtGrain' => 0, 'gtHotei' => 0]), ['gtGrain' => 1, 'gtHotei' => 1]);
