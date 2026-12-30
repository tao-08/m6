<?php
/** 「このページの使い方」のモーダル。右上のメニューから開く（header.php が $pageHelp を作る） */
/** @var array{title: string, sections: array<int, array{string, string[]}>} $pageHelp */
?>
<?= sheet_open('page-help', $pageHelp['title'], true) ?>
    <div class="page-help">
        <?php foreach ($pageHelp['sections'] as [$heading, $items]): ?>
            <h4 class="page-help__heading"><?= h($heading) ?></h4>
            <ul class="page-help__list">
                <?php foreach ($items as $item): ?><li><?= h($item) ?></li><?php endforeach; ?>
            </ul>
        <?php endforeach; ?>
    </div>
<?= sheet_close() ?>
