<?php
/** partials/instrument_request.php — 楽器の形や色のリクエストのボタンとシート。保存先は問い合わせ（instrument_gallery.php が受ける） */
?>
<button type="button" class="btn btn--sm" data-sheet-open="isim-request"><?= icon('add_comment') ?> リクエスト</button>
<?= sheet_open('isim-request', 'リクエスト', true) ?>
    <form method="post" action="instrument_gallery">
        <?= csrf_field() ?>
        <label class="field"><span>追加してほしい形や色</span><textarea name="body" rows="4" maxlength="500" required></textarea></label>
        <div class="form-actions"><button class="btn btn--primary btn--sm" type="submit">送信</button></div>
    </form>
<?= sheet_close() ?>
