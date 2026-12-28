<?php
/**
 * =====================================================================
 *  daifugo.php — 大富豪（tools.php から入る対戦ゲーム）
 * =====================================================================
 *  ?room= が無ければトップ（1人で始める・部屋の作成・募集中の一覧・ランキング）、あれば部屋（待機 → 対戦 → 結果）。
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
    'spade3' => ['スペ3返し', '1枚出しのジョーカーに♠3を出せます。', true],
    'shibari' => ['しばり', '同じマークが続くと、場が流れるまでそのマークしか出せません。', false],
    'back11' => ['11バック', 'Jを出すと、場が流れるまで強さが逆になります。', false],
    'miyako' => ['都落ち', '前のゲームの1位が最初に上がれないと、最下位になります。', false],
    'skip5' => ['5スキップ', '5を出した枚数だけ、次の人の番を飛ばします。', false],
    'rev9' => ['9リバース', '9を出すと、次に9が出るまで順番が逆回りになります。', false],
    'suna' => ['砂嵐', '3を3枚出すと、いつでも場を流せます。', false],
    'nana7' => ['7渡し', '7を出した枚数だけ、次の人に札を渡します。', false],
    'sute10' => ['10捨て', '10を出した枚数だけ、札を捨てます。', false],
    'kinshi' => ['禁止上がり', '最後に8・2・ジョーカーを出すと、最下位になります。12ボンバーがあるときはQも同じです。強さが逆のときは、2の代わりに3です。', false],
    'kaidankaku' => ['階段革命', '階段を4枚以上で出すと、革命になります。', false],
    'kazu' => ['数しばり', '場の数字が連続すると、場が流れるまで次の数字しか出せません。', false],
    'emperor' => ['エンペラー', 'マークが4種類とも違い、数字が続く4枚を出すと、革命になります。', false],
    'gekoku' => ['下剋上', '大貧民が1位で上がると、その場でゲームが終わり、全員の順位が逆になります。', false],
    'bomb12' => ['12ボンバー', 'Qを出した枚数だけ数字を指定し、全員がその数字の札を捨てます。', false],
    'blind' => ['ブラインド', '2枚を伏せて抜き、残りを配ります。', false],
    'yagiri_nokaidan' => ['階段は8切りなし', '8を含む階段では場が流れません。', false],
    'kinshi_spade3' => ['♠3上がり禁止', '最後に♠3を1枚で出すと、最下位になります。', false],
    'start_loser' => ['大貧民から開始', '♦3：毎ゲーム♦3の人から。大貧民：2ゲーム目から大貧民。連盟式：最初は部屋を作った人、次から大貧民。', false],
    'start_renmei' => ['最初は作った人', '1ゲーム目は部屋を作った人から始めます。', false],
];
// 3つから選ぶルール。キー => [上乗せのキー, 選択肢]
$segments = [
    'yagiri' => ['yagiri_nokaidan', ['なし', 'あり', '階段は除く'], '8切り'],
    'kinshi' => ['kinshi_spade3', ['なし', 'あり', '♠3も禁止'], '禁止上がり'],
    'start_loser' => ['start_renmei', ['♦3', '大貧民', '連盟式'], 'ゲーム開始'],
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
        <div class="dfg-top">
            <button type="button" class="btn btn--primary" id="dfg-solo"><?= icon('play_arrow') ?> 1人で始める</button>
            <button type="button" class="btn" data-sheet-open="dfg-create"><?= icon('add') ?> 部屋を作成</button>
        </div>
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
        <?php foreach (DFG_GAMES as $n): ?>
            <label class="tab"><input type="radio" name="games" value="<?= $n ?>"<?= $n === 3 ? ' checked' : '' ?>><?= $n ?>ゲーム</label>
        <?php endforeach; ?>
    </div>
    <div class="dfg-presets">
    <button type="button" class="btn btn--sm" data-all>全選択</button>
    <button type="button" class="btn btn--sm" data-preset="kaidan spade3 shibari miyako blind yagiri yagiri_nokaidan kinshi kinshi_spade3 start_loser start_renmei" data-games="4">大富豪連盟公式ルール</button>
    </div>
    <?php foreach ($segments as $key => [$extra, $choices, $label]): [, $help, $on] = $rules[$key]; ?>
        <div class="dfg-seg">
            <span><?= h($label) ?></span>
            <button type="button" class="info-tip" <?= tip_attr($help) ?> aria-label="<?= h($label) ?>の説明"><?= icon('info') ?></button>
            <div class="tabs tabs--filter" role="radiogroup" aria-label="<?= h($label) ?>" data-extra="<?= h($extra) ?>">
                <?php foreach ($choices as $v => $choice): ?>
                    <label class="tab"><input type="radio" name="<?= h($key) ?>" value="<?= $v ?>"<?= $v === (int)$on ? ' checked' : '' ?>><?= h($choice) ?></label>
                <?php endforeach; ?>
            </div>
        </div>
    <?php endforeach; ?>
    <div class="dfg-checks">
        <?php foreach ($rules as $key => [$label, $help, $on]): ?>
            <?php if (isset($segments[$key]) || in_array($key, array_column($segments, 0), true)) continue; ?>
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
