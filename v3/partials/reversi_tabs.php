<?php
/**
 * リバーシの「コンピューター」「対戦」の切り替え（reversi.php と reversi_vs.php）。
 *   読み込む前に $reversiTab（'reversi' か 'reversi_vs'）を用意する
 */
?>
<nav class="tabs tabs--static rv-tabs" aria-label="対戦相手">
    <?php foreach (['reversi' => 'コンピューター', 'reversi_vs' => '対戦'] as $href => $label): ?>
        <a class="tab<?= $href === $reversiTab ? ' is-active' : '' ?>" href="<?= h($href) ?>"<?= $href === $reversiTab ? ' aria-current="page"' : '' ?>><?= h($label) ?><?php if ($href === 'reversi_vs'): ?> <span class="tag">ベータ版</span><?php endif; ?></a>
    <?php endforeach; ?>
</nav>
