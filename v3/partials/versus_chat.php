<?php
/**
 * 対戦の部屋のチャット。呼ぶ側が $chatGame（VERSUS_GAMES のキー）と $roomId を用意する。
 * 出し入れは各ゲームの JS（versusChat.show）、中身は assets/versus_chat.js
 */
declare(strict_types=1);
?>
<section class="card vchat" id="versus-chat" data-game="<?= h($chatGame) ?>" data-room="<?= (int)$roomId ?>" aria-label="チャット" hidden>
    <ul class="vchat__list" role="log" hidden></ul>
    <form class="vchat__form">
        <input type="text" maxlength="100" autocomplete="off" enterkeyhint="send" aria-label="メッセージ" placeholder="メッセージ">
        <button type="submit" class="btn btn--primary" aria-label="送信"><?= icon('send') ?></button>
    </form>
</section>
