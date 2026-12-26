<?php
/**
 * admin_cpu.php — CPU 戦の勝敗と、強さの感想の集計（管理者専用）。ゲームと強さごとに記録を消して数え直せる
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/cpu_match.php';
require_admin();

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    verify_csrf();
    $game = (string)($_POST['game'] ?? '');
    $level = (string)($_POST['level'] ?? '');
    if (isset(CPU_GAMES[$game][1][$level])) {
        db()->prepare('DELETE FROM cpu_match WHERE game = ? AND level = ?')->execute([$game, $level]);
        flash('集計をリセットしました');
    }
    redirect('admin_cpu');
}

$rows = [];
foreach (db()->query('SELECT game, level, result, rating, COUNT(*) AS n FROM cpu_match GROUP BY game, level, result, rating') as $r) {
    $row = &$rows[$r['game']][$r['level']];
    $row ??= ['total' => 0, 'win' => 0, 'ratings' => []];
    $row['total'] += (int)$r['n'];
    if ($r['result'] === 'win') {
        $row['win'] += (int)$r['n'];
    }
    if ($r['rating'] !== null) {
        $row['ratings'][(int)$r['rating']] = ($row['ratings'][(int)$r['rating']] ?? 0) + (int)$r['n'];
    }
    unset($row);
}

render_header('CPUの強さアンケート');
?>
<section class="hero">
    <div>
        <?= admin_crumbs() ?>
        <h1 class="display display--sm">CPUの強さアンケート</h1>
    </div>
</section>

<div class="card">
    <div class="table-scroll table-scroll--flush"><table class="table">
        <thead><tr><th>ゲーム</th><th>強さ</th><th class="num">試合</th><th class="num">プレイヤー勝率</th><?php foreach (CPU_RATINGS as $label): ?><th class="num"><?= h($label) ?></th><?php endforeach; ?><th></th></tr></thead>
        <tbody>
        <?php foreach (CPU_GAMES as $game => [$name, $levels]): ?>
            <?php foreach ($levels as $level => $levelName): $row = $rows[$game][$level] ?? null; ?>
                <tr><td><?= h($name) ?></td><td><?= h($levelName) ?></td>
                    <td class="num"><?= (int)($row['total'] ?? 0) ?></td>
                    <td class="num"><?= $row ? round($row['win'] * 100 / $row['total']) . '%' : '-' ?></td>
                    <?php foreach (CPU_RATINGS as $rating => $label): ?><td class="num"><?= (int)($row['ratings'][$rating] ?? 0) ?></td><?php endforeach; ?>
                    <td><?php if ($row): ?>
                        <form method="post" class="inline-form" data-confirm="「<?= h(trim($name . ' ' . $levelName)) ?>」の試合数と回答を消します。元に戻せません。"><?= csrf_field() ?><input type="hidden" name="game" value="<?= h($game) ?>"><input type="hidden" name="level" value="<?= h((string)$level) ?>"><button type="submit" class="btn">リセット</button></form>
                    <?php endif; ?></td>
                </tr>
            <?php endforeach; ?>
        <?php endforeach; ?>
        </tbody>
    </table></div>
</div>
<?php render_footer();
