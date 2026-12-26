<?php
/**
 * admin_playtime.php — ゲームごとの平均時間（管理者専用。表示するだけ）。直近200回の中央値
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/casino.php';
require_admin();

$levels = [
    'block' => ['' => '-'], 'intro' => ['' => '-'], 'daifugo' => ['' => '-'],
    'mines' => [1 => '初級', 2 => '中級', 3 => '上級'],
    'reversi' => [1 => '弱い', 2 => '普通', 3 => '強い', 4 => '最強', 'vs' => '対戦'],
    'nanpure' => [1 => 'かんたん', 2 => 'ふつう', 3 => 'ちょいむず', 4 => 'むずかしい', 5 => '鬼むず'],
    'billiards' => [1 => '弱い', 2 => '普通', 3 => '強い', 'vs' => '対戦'],
    'gakkiya' => ['easy' => 'よわい', 'normal' => 'ふつう', 'hard' => 'つよい'],
];
$rows = [];
try {
    $st = db()->prepare('SELECT seconds FROM play_time WHERE game = ? AND level = ? ORDER BY play_id DESC LIMIT 200');
    foreach ($levels as $game => $list) {
        foreach ($list as $level => $name) {
            $st->execute([$game, (string)$level]);
            $seconds = array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
            $min = CASINO_MINUTES[$game];
            $rows[] = [CASINO_GAMES[$game]['name'], $name, count($seconds), play_median($seconds),
                is_array($min) ? ($min[$level] ?? null) : $min];
        }
    }
} catch (PDOException $e) {
    $rows = [];
}

render_header('プレイ時間');
?>
<div class="card">
    <div class="table-scroll table-scroll--flush"><table class="table">
        <thead><tr><th>ゲーム</th><th>強さ</th><th class="num">回数</th><th class="num">実際</th><th class="num">想定</th></tr></thead>
        <tbody>
        <?php foreach ($rows as [$game, $level, $n, $median, $assumed]): ?>
            <tr><td><?= h($game) ?></td><td><?= h($level) ?></td><td class="num"><?= $n ?></td>
                <td class="num"><?= $median === null ? '-' : h(number_format($median / 60, 1)) . '分' ?></td>
                <td class="num"><?= $assumed === null ? '-' : h((string)$assumed) . '分' ?></td></tr>
        <?php endforeach; ?>
        </tbody>
    </table></div>
</div>
<?php render_footer();
