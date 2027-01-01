<?php
/**
 * lib/member_collect.php — メンバーページの「白本・コレクション」欄（白本・マイ楽器・アバター・カジノの持ち物）
 *   楽器 = ギャラリーに公開した分、アバター = 本人が自分を描いた公開の顔、カジノ = ショップで買った物
 *   ゲーム名（game_name）を使っている人の楽器と持ち物は、ギャラリーやランキングでは別名で出ている。
 *   本名のページに並べると誰の別名か分かるので、本人と本名が見える管理者にだけ出す
 */
declare(strict_types=1);
require_once __DIR__ . '/instrument_favorite.php';
require_once __DIR__ . '/instrument_shot.php';
require_once __DIR__ . '/instrument_modules.php';
require_once __DIR__ . '/face.php';
require_once __DIR__ . '/casino.php';
require_once __DIR__ . '/repository.php'; // tip_attr

/** 出すものが無ければ空文字。本人（$isMe）には作る場所へのリンクを出すので、空でも欄を出す。$book = 欄の先頭に入れる白本の HTML */
function member_collect_html(PDO $pdo, int $memberId, array $viewer, bool $isMe, string $book = ''): string
{
    $viewerUserId = (int)$viewer['user_id'];
    $st = $pdo->prepare('SELECT user_id, game_name FROM user_account WHERE member_id = ?');
    $st->execute([$memberId]);
    $owner = $st->fetch() ?: ['user_id' => 0, 'game_name' => null]; // アカウントが無い人は 0
    $ownerId = (int)$owner['user_id'];
    $named = $ownerId && ($isMe || $owner['game_name'] === null || sees_real_names($viewer));
    $instruments = $named ? instrument_shot_attach(instrument_gallery($pdo, $ownerId)) : [];
    $items = [];
    if ($named) {
        $st = $pdo->prepare('SELECT item, worn FROM casino_item WHERE user_id = ?');
        $st->execute([$ownerId]);
        [$items] = casino_owned($st->fetchAll());
    }
    $faces = $ownerId && face_ready($pdo)
        ? face_rows($pdo, $viewerUserId, 'f.member_id = ? AND f.user_id = ? AND f.is_private = 0', [$memberId, $ownerId])
        : [];
    if (!$instruments && !$faces && !$items && $book === '' && !$isMe) {
        return '';
    }
    $json = static fn(array $v): string => h(json_encode($v, JSON_UNESCAPED_UNICODE));
    $head = static fn(string $title, string $tip): string => '<h3 class="collect__title">' . $title
        . ($isMe ? ' <span class="collect__info"' . tip_attr($tip) . '>' . icon('info', 'icon--sm') . '</span>' : '') . '</h3>';

    ob_start();
    ?>
<details class="card album-box collect" data-collect>
    <summary class="album-box__toggle"><span class="album-box__chevron" aria-hidden="true">▸</span> 白本・コレクション</summary>
    <?= $book ?>
    <?php if ($instruments || $isMe): ?>
        <?= $head('マイ楽器', 'ギャラリーに公開した楽器が表示されます') ?>
        <ul class="collect__list">
            <?php foreach ($instruments as $it): ?>
            <li><a href="instrument_gallery"><img class="collect__inst" alt="<?= h($it['memo'] !== '' ? $it['memo'] : '楽器') ?>" width="360" height="480" loading="lazy"<?= isset($it['shot'])
                ? ' src="' . h($it['shot']) . '"'
                : ' data-inst="' . $json(['kind' => $it['kind'], 'parts' => $it['parts']]) . '"' ?>></a></li>
            <?php endforeach; ?>
        </ul>
        <?php if (!$instruments): ?><a class="btn btn--ghost btn--sm" href="instrument_sim"><?= icon('add') ?> 楽器を作る</a><?php endif; ?>
    <?php endif; ?>
    <?php if ($faces || $isMe): ?>
        <?= $head('アバター', 'アビーコレクションで公開した自分の顔が表示されます') ?>
        <ul class="collect__list">
            <?php foreach ($faces as $f): ?>
            <li><a href="face"><img class="collect__face" alt="<?= h($f['nickname'] ?? $f['name']) ?>" width="144" height="144" data-face="<?= $json($f['parts']) ?>"></a></li>
            <?php endforeach; ?>
        </ul>
        <?php if (!$faces): ?><a class="btn btn--ghost btn--sm" href="face"><?= icon('add') ?> アバターを作る</a><?php endif; ?>
    <?php endif; ?>
    <?php if ($items || $isMe): ?>
        <?= $head('カジノ', 'アビーカジノのショップで買った物が表示されます') ?>
        <ul class="collect__list">
            <?php foreach ($items as $id): ?>
            <li class="collect__item"><img src="<?= asset_url("assets/casino/$id.svg") ?>" alt="" width="64" height="64" loading="lazy"><span class="small"><?= h(CASINO_ITEMS[$id][1]) ?></span></li>
            <?php endforeach; ?>
        </ul>
        <?php if (!$items): ?><a class="btn btn--ghost btn--sm" href="casino"><?= icon('add') ?> ショップを見る</a><?php endif; ?>
    <?php endif; ?>
    <script type="importmap"><?= instrument_import_map(['face_model', 'face_pose', 'face_world', 'face_camera']) ?></script>
    <script src="<?= asset_url('assets/face_parts.js') ?>"></script>
    <script type="module" src="<?= asset_url('assets/member_collect.js') ?>"></script>
</details>
    <?php
    return (string)ob_get_clean();
}
