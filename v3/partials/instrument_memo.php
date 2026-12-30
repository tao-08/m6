<?php /* お気に入りのメモと公開（自動保存）。楽器シミュレーターとマイギャラリーで使う。$canExhibit = 公開の列がある */ ?>
    <form method="post" action="api_instrument_favorite.php" class="isim-memo" id="isim-memo" data-autoform data-autoform-no-undo>
        <?= csrf_field() ?>
        <input type="hidden" name="kind">
        <input type="hidden" name="parts">
        <label class="field"><span>メモ</span><textarea name="memo" rows="3" maxlength="<?= INSTRUMENT_MEMO_MAX ?>"></textarea></label>
        <?php if ($canExhibit): ?>
        <input type="hidden" name="exhibit" value="0">
        <div class="isim-exhibit">
            <label class="icon-btn isim-exhibit__lock" title="公開"><input type="checkbox" name="exhibit" value="1" aria-label="公開"><?= icon('lock', 'isim-exhibit__off') ?><?= icon('lock_open', 'isim-exhibit__on') ?></label>
            <span class="icon icon--sm isim-exhibit__tip"<?= tip_attr('公開すると、「みんなのギャラリー」に名前とメモが表示されます') ?>>info</span>
        </div>
        <?php endif; ?>
    </form>
