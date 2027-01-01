<?php
/**
 * lib/member_collect.php — メンバーページの「白本・コレクション」欄（白本・マイ楽器・アバター・カジノの持ち物）
 *   楽器 = ギャラリーに公開した分、アバター = 本人が自分を描いた公開の顔、カジノ = ショップで買った物
 *   ゲーム名（game_name）を使っている人の楽器と持ち物は、ギャラリーやランキングでは別名で出ている。
 *   本名のページに並べると誰の別名か分かるので、本人と本名が見える管理者にだけ出す
 *   （ほかの人が作った楽器の所有者にされた分はギャラリーも本名なので、そのまま出す）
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
    // ほかの人が作ってこの人を所有者にした楽器（maker あり）は、ギャラリーでも本名なので誰にでも出す
    $gallery = array_filter(instrument_gallery($pdo, $memberId, (int)($viewer['member_id'] ?? 0)), static fn(array $it): bool => $named || isset($it['maker']));
    // 名前を空にして、モーダルの見出しを機種名にする
    $instruments = array_map(static fn(array $it): array => ['name' => ''] + $it, instrument_shot_attach(array_values($gallery)));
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
<details class="card album-box collect" data-collect<?= $instruments ? ' data-gallery="' . asset_url('assets/instrument_gallery.js') . '"' : '' ?>>
    <summary class="album-box__toggle"><span class="album-box__chevron" aria-hidden="true">▸</span> 白本・コレクション</summary>
    <?= $book ?>
    <?php if ($instruments || $isMe): ?>
        <?= $head('マイ楽器', 'ギャラリーに公開した楽器が表示されます') ?>
        <ul class="collect__list" id="igal-list">
            <?php foreach ($instruments as $i => $it): ?>
            <li><button type="button" class="collect__open" data-index="<?= $i ?>"><img class="collect__inst" data-shot="<?= $i ?>" alt="<?= h($it['memo'] !== '' ? $it['memo'] : '楽器') ?>" width="360" height="480"<?= isset($it['shot']) ? ' src="' . h($it['shot']) . '"' : '' ?>></button></li>
            <?php endforeach; ?>
            <?php if ($isMe): ?><li><a class="collect__add collect__inst" href="instrument_sim" aria-label="楽器を作る" title="楽器を作る"><?= icon('add') ?></a></li><?php endif; ?>
        </ul>
    <?php endif; ?>
    <?php if ($faces || $isMe): ?>
        <?= $head('アバター', 'アビーコレクションで公開した自分の顔が表示されます') ?>
        <ul class="collect__list">
            <?php foreach ($faces as $f): ?>
            <li><button type="button" class="collect__open" data-view="<?= h($f['nickname'] ?? $f['name']) ?>"><img class="collect__face" alt="<?= h($f['nickname'] ?? $f['name']) ?>" width="144" height="144" data-face="<?= $json($f['parts']) ?>"></button></li>
            <?php endforeach; ?>
            <?php if ($isMe): ?><li><a class="collect__add collect__face" href="face" aria-label="アバターを作る" title="アバターを作る"><?= icon('add') ?></a></li><?php endif; ?>
        </ul>
    <?php endif; ?>
    <?php if ($items || $isMe): ?>
        <?= $head('カジノ', 'アビーカジノのショップで買った物が表示されます') ?>
        <ul class="collect__list">
            <?php foreach ($items as $id): ?>
            <li><button type="button" class="collect__open collect__item" data-view="<?= h(CASINO_ITEMS[$id][1]) ?>"><img src="<?= asset_url("assets/casino/$id.svg") ?>" alt="" width="64" height="64" loading="lazy"><span class="small"><?= h(CASINO_ITEMS[$id][1]) ?></span></button></li>
            <?php endforeach; ?>
        </ul>
        <?php if (!$items): ?><a class="btn btn--ghost btn--sm" href="casino"><?= icon('add') ?> ショップを見る</a><?php endif; ?>
    <?php endif; ?>
</details>
<?= sheet_open('collect-view', 'コレクション') ?>
    <img class="collect__big" alt="" data-collect-big>
<?= sheet_close() ?>
<?php if ($instruments): ?>
    <link rel="stylesheet" href="<?= asset_url('assets/instrument_sim.css') ?>">
    <link rel="stylesheet" href="<?= asset_url('assets/instrument_gallery.css') ?>">
    <?php // assets/instrument_gallery.js をギャラリーと同じモーダルで使う。流れる列はこのページでは出さない ?>
    <div id="igal" hidden<?= instrument_sound_attrs() ?> data-items="<?= $json($instruments) ?>"><ul class="igal__track"></ul></div>
    <?php $mine = $isMe; $editable = false; $lazy = true; require __DIR__ . '/../partials/instrument_view.php'; ?>
<?php else: ?>
    <script type="importmap"><?= instrument_import_map(['face_model', 'face_pose', 'face_world', 'face_camera']) ?></script>
    <script src="<?= asset_url('assets/face_parts.js') ?>"></script>
<?php endif; ?>
<script type="module" src="<?= asset_url('assets/member_collect.js') ?>"></script>
    <?php
    return (string)ob_get_clean();
}
