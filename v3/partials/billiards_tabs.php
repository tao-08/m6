<?php
/**
 * ビリヤードの「CPU」「対戦」の切り替え（billiards.php と billiards_vs.php）。
 *   読み込む前に $billiardsTab（'billiards' か 'billiards_vs'）を用意する
 */
?>
<nav class="tabs tabs--static rv-tabs" aria-label="対戦相手">
    <?php foreach (['billiards' => 'CPU', 'billiards_vs' => '対戦'] as $href => $label): ?>
        <a class="tab<?= $href === $billiardsTab ? ' is-active' : '' ?>" href="<?= h($href) ?>"<?= $href === $billiardsTab ? ' aria-current="page"' : '' ?>><?= h($label) ?></a>
    <?php endforeach; ?>
</nav>
