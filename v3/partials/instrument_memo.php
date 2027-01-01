<?php /* お気に入りの所有者・メモ・公開（自動保存）。楽器シミュレーターとマイギャラリーで使う。$canExhibit = 公開の列がある。$editAll = 管理者がほかの人の楽器も編集する */
$editAll = $editAll ?? false;
$owners = $canExhibit && instrument_owner_ready(db()) ? instrument_owner_options(db()) : []; ?>
    <form method="post" action="api_instrument_favorite.php" class="isim-memo" id="isim-memo" data-autoform data-autoform-no-undo>
        <?= csrf_field() ?>
        <input type="hidden" name="kind">
        <input type="hidden" name="parts">
        <?php if ($editAll): ?><input type="hidden" name="by"><?php endif; ?>
        <?php if ($owners): // 名前を打って候補から選ぶ。送るのは member_id（assets/app_form.js の data-suggest-id）。サークル外は打った名前のまま ?>
        <label class="field"><span>所有者</span><input name="owner_name" data-suggest-list="owner-names" data-suggest-id="owner" maxlength="<?= INSTRUMENT_OWNER_NAME_MAX ?>" placeholder="<?= $editAll ? '作った人' : '自分' ?>" autocomplete="off"></label>
        <input type="hidden" name="outside" value="0">
        <label class="check"><input type="checkbox" name="outside" value="1" data-suggest-free> サークル外</label>
        <input type="hidden" name="owner">
        <datalist id="owner-names"><?php foreach ($owners as $id => $o): ?><option value="<?= h($o['name']) ?>" data-id="<?= (int)$id ?>" data-kana="<?= h((string)$o['name_kana']) ?>"><?php endforeach; ?></datalist>
        <?php endif; ?>
        <label class="field"><span>メモ</span><textarea name="memo" rows="3" maxlength="<?= INSTRUMENT_MEMO_MAX ?>"></textarea></label>
        <?php if ($canExhibit): ?>
        <input type="hidden" name="exhibit" value="0">
        <div class="isim-exhibit">
            <label class="icon-btn isim-exhibit__lock" title="公開"><input type="checkbox" name="exhibit" value="1" aria-label="公開"><?= icon('lock', 'isim-exhibit__off') ?><?= icon('lock_open', 'isim-exhibit__on') ?></label>
            <span class="icon icon--sm isim-exhibit__tip"<?= tip_attr('公開すると、「みんなのギャラリー」に名前とメモが表示されます') ?>>info</span>
        </div>
        <?php endif; ?>
    </form>
