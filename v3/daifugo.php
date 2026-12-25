<?php
/**
 * =====================================================================
 *  daifugo.php — 大富豪（tools.php から入る対戦ゲーム）
 * =====================================================================
 *  ?room= が無ければトップ（部屋の作成・募集中の一覧・ランキング）、あれば部屋（待機 → 対戦 → 結果）。
 *  進行と判定はすべて api_daifugo.php。画面の描画は assets/daifugo.js。
 *  この画面自体は表示するだけ（POST を受けない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/daifugo.php';
$user = require_login();

$roomId = max(0, (int)filter_input(INPUT_GET, 'room', FILTER_VALIDATE_INT));
$rankingData = ranking_payload(db(), 'daifugo_month', 'daifugo_month', '', (int)$user['user_id']);

// キー => [名前, 説明, 初期値]。JS にも data-rules で渡す
$rules = [
    'yagiri' => ['8切り', '8を出すと場が流れ、出した人が親になります。', true],
    'kaidan' => ['階段', '同じマークで数字が続く3枚以上を出せます。', true],
    'spade3' => ['スペ3返し', '1枚で出たジョーカーに♠3を出せます。', true],
    'shibari' => ['しばり', '同じマークが続くと、場が流れるまでそのマークしか出せません。', false],
    'back11' => ['11バック', 'Jを出すと、場が流れるまで強さが逆になります。', false],
    'miyako' => ['都落ち', '前のゲームの1位が最初に上がれないと、最下位になります。', false],
    'skip5' => ['5スキップ', '5を出した枚数だけ、次の人の番を飛ばします。', false],
    'rev9' => ['9リバース', '9を出すと、次に9が出るまで順番が逆に回ります。', false],
    'suna' => ['砂嵐', '3の3枚組は、どの3枚組にも勝って場が流れます。', false],
    'nana7' => ['7渡し', '7を出した枚数だけ、次の人に札を渡します。', false],
    'sute10' => ['10捨て', '10を出した枚数だけ、札を捨てます。', false],
    'kinshi' => ['禁止上がり', '最後に8・2・ジョーカーを出すと、最下位になります。12ボンバーがあるときはQも同じです。強さが逆のときは、2の代わりに3です。', false],
    'kaidankaku' => ['階段革命', '階段を4枚以上で出すと、革命になります。', false],
    'kazu' => ['数しばり', '数字が1つ続くと、場が流れるまで続きの数字しか出せません。', false],
    'emperor' => ['エンペラー', 'マークが4種類とも違い、数字が続く4枚を出すと、革命になります。', false],
    'gekoku' => ['下剋上', '大貧民が1位で上がると、その場でゲームが終わり、全員の順位が逆になります。', false],
    'bomb12' => ['12ボンバー', 'Qを出した枚数だけ数字を指定し、全員がその数字の札を捨てます。', false],
];

render_header('大富豪', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/ranking.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/game_end.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/daifugo.css') ?>">
<?php if ($roomId): ?><link rel="stylesheet" href="<?= asset_url('assets/versus_chat.css') ?>"><?php endif; ?>
<h1 class="<?= $roomId ? 'dfg-sr' : 'display display--sm' ?>">大富豪<?php if (!$roomId): ?> <span class="tag label-inline">ベータ版</span><?php endif; ?></h1>

<div class="dfg-offline" id="dfg-offline" role="status" hidden><?= icon('cloud_off') ?> 通信できません</div>
<div id="dfg" class="dfg-app" data-room="<?= $roomId ?>" data-rules="<?= h(json_encode($rules, JSON_UNESCAPED_UNICODE)) ?>">
    <?php if (!$roomId): ?>
        <button type="button" class="btn btn--primary" data-sheet-open="dfg-create"><?= icon('add') ?> 部屋を作成</button>
        <?= casino_rate_html('daifugo') ?>
        <ul class="dfg-rooms" id="dfg-rooms" aria-label="待機中の部屋"></ul>
        <p class="muted small" id="dfg-empty" hidden>待機中の部屋はありません</p>
    <?php endif; ?>
</div>

<?php if ($roomId): ?><div class="dfg-push" id="dfg-push" hidden><?php require __DIR__ . '/partials/versus_push.php'; ?></div><?php endif; ?>
<?php if ($roomId) { $chatGame = 'daifugo'; require __DIR__ . '/partials/versus_chat.php'; } ?>

<div class="dfg-ranking" id="dfg-ranking-wrap"<?= $roomId ? ' hidden' : '' ?>>
    <?php $rankingId = 'dfg-ranking'; require __DIR__ . '/partials/ranking_card.php'; ?>
</div>

<?php if (!$roomId): ?>
<?= sheet_open('dfg-create', '部屋を作成') ?>
<form id="dfg-create-form">
    <div class="tabs tabs--filter" role="radiogroup" aria-label="ゲーム数">
        <?php foreach ([1, 3, 5] as $n): ?>
            <label class="tab"><input type="radio" name="games" value="<?= $n ?>"<?= $n === 3 ? ' checked' : '' ?>><?= $n ?>ゲーム</label>
        <?php endforeach; ?>
    </div>
    <div class="dfg-checks">
        <?php foreach ($rules as $key => [$label, $help, $on]): ?>
            <div class="dfg-check">
                <label class="check"><input type="checkbox" name="<?= h($key) ?>"<?= $on ? ' checked' : '' ?>> <?= h($label) ?></label>
                <button type="button" class="info-tip" <?= tip_attr($help) ?> aria-label="<?= h($label) ?>の説明"><?= icon('info') ?></button>
            </div>
        <?php endforeach; ?>
    </div>
    <div class="form-actions"><button type="submit" class="btn btn--primary">作成</button></div>
</form>
<?= sheet_close() ?>
<?php endif; ?>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/ranking.js') ?>" defer></script>
<?php if ($roomId): ?><script src="<?= asset_url('assets/versus_chat.js') ?>" defer></script><?php endif; ?>
<link rel="stylesheet" href="<?= asset_url('assets/cpu_match.css') ?>">
<script src="<?= asset_url('assets/cpu_match.js') ?>" defer></script>
<script src="<?= asset_url('assets/daifugo.js') ?>" defer></script>
<?php render_footer();
