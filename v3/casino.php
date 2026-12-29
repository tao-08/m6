<?php
/**
 * =====================================================================
 *  casino.php — アビーカジノ（tools.php から入る）
 * =====================================================================
 *  お金の計算と勝敗は lib/casino.php・api_casino.php、画面の動きは assets/casino.js、見た目は assets/casino.css。
 *  ここでは枠と最初の状態を出す。この画面自体は表示するだけ（POST を受けない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
$user = require_login();
require_once __DIR__ . '/lib/casino.php';
require_once __DIR__ . '/lib/repository.php'; // tip_attr
$uid = (int)$user['user_id'];

// asset_url は h() 済みなので、JSON に入れる前に戻す（最後に全体へ h() をかける）
$img = static fn(string $id): string => htmlspecialchars_decode(asset_url("assets/casino/$id.svg"), ENT_QUOTES);
$items = [];
foreach (CASINO_ITEMS as $id => [$kind, $name, $price]) {
    $items[] = ['id' => $id, 'kind' => $kind, 'name' => $name, 'price' => $price, 'img' => $img($id)];
}
// スロットの絵柄: id => 名前。倍率は CASINO_SLOT
$symbols = ['cherry' => 'チェリー', 'lemon' => 'レモン', 'watermelon' => 'スイカ', 'bell' => 'ベル', 'rat' => 'RAT', 'sansamp' => 'SansAmp',
    'bar' => 'BAR', 'dice' => 'ダイス', 'seven' => '7', 'abby' => 'アビー'];
$symbolImg = static fn(string $id): string => asset_url("assets/casino/slot/$id.svg");
$init = [
    'account' => casino_account_view(db(), $uid),
    'rounds' => casino_rounds_view(db(), $uid),
    'rankings' => casino_rankings(db(), $uid),
    'items' => $items,
    'symbols' => array_map(static fn(string $id): array => ['id' => $id, 'name' => $symbols[$id], 'img' => htmlspecialchars_decode($symbolImg($id), ENT_QUOTES),
        'weight' => 2], array_keys($symbols)),
    'safe_img' => $img('pick'), // マフ避けの安全なマス
    'muff_img' => htmlspecialchars_decode(asset_url('assets/big_muff.svg'), ENT_QUOTES),
];
$games = ['slot' => 'スロット', 'roulette' => 'ルーレット', 'blackjack' => 'ブラックジャック', 'hilo' => 'ハイ＆ロー', 'muff' => 'マフ避け', 'chinchiro' => 'チンチロ'];
// ゲームの札に出す飾りの英字
$signs = ['slot' => 'Slots', 'roulette' => 'Roulette', 'blackjack' => 'Blackjack', 'hilo' => 'High & Low', 'muff' => 'Big Muff', 'chinchiro' => 'Dice'];
$mainTabs = ['games' => 'ゲーム', 'shop' => 'ショップ', 'inventory' => 'コレクション', 'ranking' => 'ランキング'];
$reds = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
$spot = static function (string $kind, ?int $value, string $label, string $class = '', string $odds = ''): string {
    return '<button type="button" class="casino-spot ' . $class . '" data-act="place" data-kind="' . $kind . '" data-value="' . ($value ?? '')
        . '" data-label="' . h($label) . '"><span>' . h($label) . '</span>' . ($odds !== '' ? '<small>' . h($odds) . '</small>' : '')
        . '<b class="casino-chip" hidden></b></button>';
};

render_header('アビーカジノ', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/ranking.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/solo_game.css') ?>">
<!-- 看板の英字だけに使う書体 -->
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Monoton&amp;family=Yellowtail&amp;display=swap">
<link rel="stylesheet" href="<?= asset_url('assets/casino.css') ?>">
<!-- このページは明るさの設定に関係なく、いつも暗い配色で出す（設定は書き換えない） -->
<script>document.documentElement.dataset.theme = 'dark'; document.querySelector('meta[name="theme-color"]').content = '#14060f';</script>
<h1 class="casino-sign"><span class="casino-sign__welcome" aria-hidden="true">Welcome to Fabulous</span><span class="casino-sign__logo"><img src="<?= asset_url('assets/logo-abbey.png') ?>" alt="アビー" width="302" height="137"><img src="<?= asset_url('assets/casino/kajino.svg') ?>" alt="カジノ" width="380" height="137"></span></h1>
<div class="casino" id="casino-app" data-state="<?= h(json_encode($init, JSON_UNESCAPED_UNICODE)) ?>">
    <div class="casino-wallet">
        <dl class="casino-money">
            <div class="casino-money__cash"><dt>所持金</dt><dd><?= abby_coin() ?> <b data-cash></b></dd></div>
            <div><dt>総資産</dt><dd><?= abby_coin() ?> <span data-total></span></dd></div>
            <div class="casino-money__debt" data-debt-box hidden><dt>借金</dt><dd><?= abby_coin() ?> <span data-debt></span></dd></div>
        </dl>
        <div class="casino-wallet__acts">
            <button type="button" class="icon-btn icon-btn--lg" data-sheet-open="casino-rates" aria-label="ほかのゲームでもらえるアビー" title="ほかのゲームでもらえるアビー"><?= icon('info') ?></button>
            <button type="button" class="btn casino-go" data-act="bonus" hidden><?= icon('redeem') ?> ボーナス <?= abby_coin() ?> 1,000</button>
            <button type="button" class="btn" data-act="borrow-open" hidden>借りる</button>
            <button type="button" class="btn" data-act="repay-open" hidden>返済</button>
        </div>
        <p class="casino-notice" data-notice role="status"></p>
        <p class="casino-notice casino-notice--error" data-error role="alert"></p>
    </div>

    <div class="tabs casino-tabs" role="tablist" aria-label="アビーカジノ">
        <?php foreach ($mainTabs as $key => $label): ?>
            <button type="button" class="tab<?= $key === 'games' ? ' is-active' : '' ?>" role="tab" aria-selected="<?= $key === 'games' ? 'true' : 'false' ?>" data-tab="<?= h($key) ?>"><?= h($label) ?></button>
        <?php endforeach; ?>
    </div>

    <section class="casino-pane" data-pane="games" aria-label="ゲーム">
        <p class="casino-plate" aria-hidden="true">GAMES</p>
        <div class="tabs tabs--filter casino-picker" role="radiogroup" aria-label="ゲームの種類">
            <?php foreach ($games as $key => $label): ?>
                <label class="tab"><input type="radio" name="game" value="<?= h($key) ?>"<?= $key === 'slot' ? ' checked' : '' ?>><span class="casino-neon" aria-hidden="true"><?= h($signs[$key]) ?></span><?= h($label) ?></label>
            <?php endforeach; ?>
        </div>
        <div class="casino-table">
            <div class="casino-bet">
                <div class="casino-bet__row">
                <label class="field casino-bet__field">賭け金
                    <input type="number" data-bet inputmode="numeric" min="100" max="1000000" step="1" value="100">
                </label>
                <button type="button" class="btn" data-act="bet-clear" aria-label="賭け金をリセット" title="賭け金をリセット">C</button>
                </div>
                <div class="casino-bet__chips" role="group" aria-label="賭け金の追加">
                    <?php foreach ([100, 1000, 10000] as $v): ?>
                        <button type="button" class="btn" data-act="chip" data-chip="<?= $v ?>">+<?= number_format($v) ?></button>
                    <?php endforeach; ?>
                </div>
            </div>

            <div class="casino-game" data-game="slot">
                <div class="casino-slot" data-coin="<?= asset_url('assets/abby.svg') ?>">
                    <div class="casino-slot__top" aria-hidden="true"><span data-slot-top>ABBEY SLOTS</span></div>
                    <button type="button" class="icon-btn casino-sound" data-act="sound" aria-label="効果音" title="効果音" aria-pressed="true"><?= icon('volume_up') ?></button>
                    <div class="casino-reels">
                        <?php foreach (['seven', 'abby', 'seven'] as $id): ?>
                            <div class="casino-reel"><canvas data-reel data-id="<?= h($id) ?>" role="img" aria-label="<?= h($symbols[$id]) ?>"></canvas></div>
                        <?php endforeach; ?>
                        <span class="casino-slot__line" aria-hidden="true"></span>
                        <span class="casino-slot__glass" aria-hidden="true"></span>
                    </div>
                    <button type="button" class="casino-lever" data-act="slot" tabindex="-1" aria-hidden="true"></button>
                </div>
                <p class="casino-result" data-result="slot" role="status"></p>
                <button type="button" class="btn casino-go solo-big" data-act="slot">回す</button>
                <details class="casino-paytable">
                    <summary>配当表</summary>
                    <ul>
                        <?php foreach (array_reverse(CASINO_SLOT, true) as $id => [, $rate]): ?>
                            <li><span><?php for ($i = 0; $i < 3; $i++): ?><img src="<?= $symbolImg($id) ?>" alt="<?= $i === 0 ? h($symbols[$id] . '3つ') : '' ?>" width="32" height="32"><?php endfor; ?></span><b><?= number_format($rate) ?>倍</b></li>
                        <?php endforeach; ?>
                        <li><span><?php for ($i = 0; $i < 2; $i++): ?><img src="<?= $symbolImg('cherry') ?>" alt="<?= $i === 0 ? 'チェリー2つ' : '' ?>" width="32" height="32"><?php endfor; ?></span><b>1倍</b></li>
                    </ul>
                </details>
            </div>

            <div class="casino-game" data-game="roulette" hidden>
                <button type="button" class="icon-btn casino-sound" data-act="sound" aria-label="効果音" title="効果音" aria-pressed="true"><?= icon('volume_up') ?></button>
                <div class="casino-wheel" aria-hidden="true">
                    <canvas data-wheel></canvas>
                    <span class="casino-wheel__num" data-wheel-num hidden></span>
                </div>
                <p class="casino-result" data-result="roulette" role="status"></p>
                <div class="casino-board" role="group" aria-label="賭ける場所">
                    <?= $spot('number', 0, '0', 'casino-spot--zero is-green', '36倍') ?>
                    <?php for ($n = 1; $n <= 36; $n++): ?>
                        <?= $spot('number', $n, (string)$n, in_array($n, $reds, true) ? 'is-red' : 'is-black') ?>
                    <?php endfor; ?>
                    <?php for ($d = 1; $d <= 3; $d++): ?>
                        <?= $spot('dozen', $d, ($d * 12 - 11) . '〜' . ($d * 12), 'casino-spot--third', '3倍') ?>
                    <?php endfor; ?>
                    <?= $spot('low', null, '1〜18', 'casino-spot--third', '2倍') ?>
                    <?= $spot('even', null, '偶数', 'casino-spot--third', '2倍') ?>
                    <?= $spot('red', null, '赤', 'casino-spot--third is-red', '2倍') ?>
                    <?= $spot('black', null, '黒', 'casino-spot--third is-black', '2倍') ?>
                    <?= $spot('odd', null, '奇数', 'casino-spot--third', '2倍') ?>
                    <?= $spot('high', null, '19〜36', 'casino-spot--third', '2倍') ?>
                </div>
                <p class="casino-sum">数字は36倍 / 合計 <?= abby_coin() ?> <b data-roulette-sum>0</b></p>
                <div class="casino-actions">
                    <button type="button" class="btn" data-act="undo">1つ戻す</button>
                    <button type="button" class="btn" data-act="clear">すべて取り消す</button>
                    <button type="button" class="btn casino-go solo-big" data-act="roulette">回す</button>
                </div>
            </div>

            <div class="casino-game" data-game="blackjack" hidden>
                <button type="button" class="icon-btn casino-sound" data-act="sound" aria-label="効果音" title="効果音" aria-pressed="true"><?= icon('volume_up') ?></button>
                <button type="button" class="info-tip casino-rule" <?= tip_attr('合計が21に近いほうが勝ちです。21を超えると負けです。Aは1か11、絵札は10と数えます。ヒットは1枚引きます。スタンドは引かずに勝負します。ダブルは賭け金を2倍にして1枚だけ引きます。') ?> aria-label="ブラックジャックの説明"><?= icon('info') ?></button>
                <div class="casino-hand"><span>ディーラー <b class="casino-total" data-bj-dealer-total></b></span><div class="casino-cards" data-bj-dealer></div></div>
                <div class="casino-hand"><span>自分 <b class="casino-total" data-bj-player-total></b></span><div class="casino-cards" data-bj-player></div></div>
                <p class="casino-result" data-result="blackjack" role="status"></p>
                <div class="casino-actions casino-actions--turn">
                    <button type="button" class="btn casino-go solo-big" data-act="bj-deal">配る</button>
                    <button type="button" class="btn casino-go solo-big" data-act="bj-move" data-move="hit">ヒット</button>
                    <button type="button" class="btn solo-big" data-act="bj-move" data-move="stand">スタンド</button>
                    <button type="button" class="btn solo-big" data-act="bj-move" data-move="double">ダブル</button>
                </div>
            </div>

            <div class="casino-game" data-game="hilo" hidden>
                <button type="button" class="icon-btn casino-sound" data-act="sound" aria-label="効果音" title="効果音" aria-pressed="true"><?= icon('volume_up') ?></button>
                <button type="button" class="info-tip casino-rule" <?= tip_attr('次の札が今の札より上か下かを当てます。最も弱いのは2、最も強いのはAです。同じ数字は負けです。') ?> aria-label="ハイ＆ローの説明"><?= icon('info') ?></button>
                <div class="casino-cards casino-cards--now" data-hl-card></div>
                <div class="casino-cards casino-cards--past" data-hl-past aria-label="これまでの札"></div>
                <p class="casino-result" data-result="hilo" role="status"></p>
                <div class="casino-actions casino-actions--turn casino-actions--hilo">
                    <button type="button" class="btn casino-go solo-big" data-act="hl-start">始める</button>
                    <button type="button" class="btn solo-big" data-act="hl-move" data-move="high">ハイ</button>
                    <button type="button" class="btn solo-big" data-act="hl-move" data-move="low">ロー</button>
                    <button type="button" class="btn casino-go solo-big" data-act="hl-move" data-move="cash">降りる</button>
                </div>
            </div>

            <div class="casino-game" data-game="muff" hidden>
                <button type="button" class="icon-btn casino-sound" data-act="sound" aria-label="効果音" title="効果音" aria-pressed="true"><?= icon('volume_up') ?></button>
                <button type="button" class="info-tip casino-rule" <?= tip_attr('安全なマスを開けるほど倍率が上がり、Big Muff を開けると賭け金を失います。1マス以上開けると降りられます。倍率が1000倍に届くか、安全なマスをすべて開けると自動で降ります。') ?> aria-label="マフ避けの説明"><?= icon('info') ?></button>
                <div class="casino-muffs" data-muffs>
                    <span aria-hidden="true">Big Muff</span>
                    <div class="tabs tabs--filter" role="radiogroup" aria-label="Big Muff の数">
                        <?php foreach (CASINO_MUFF_COUNTS as $i => $count): ?>
                            <label class="tab"><input type="radio" name="muffs" value="<?= $count ?>"<?= $i === 0 ? ' checked' : '' ?>><?= $count ?>個</label>
                        <?php endforeach; ?>
                    </div>
                </div>
                <div class="casino-field" role="group" aria-label="マス">
                    <?php for ($i = 0; $i < CASINO_MUFF_CELLS; $i++): ?>
                        <button type="button" class="casino-cell" data-act="mf-open" data-cell="<?= $i ?>"></button>
                    <?php endfor; ?>
                </div>
                <p class="casino-sum" data-mf-mult></p>
                <p class="casino-result" data-result="muff" role="status"></p>
                <div class="casino-actions casino-actions--turn">
                    <button type="button" class="btn casino-go solo-big" data-act="mf-start">始める</button>
                    <button type="button" class="btn casino-go solo-big" data-act="mf-cash">降りる</button>
                </div>
            </div>

            <div class="casino-game" data-game="chinchiro" hidden>
                <button type="button" class="icon-btn casino-sound" data-act="sound" aria-label="効果音" title="効果音" aria-pressed="true"><?= icon('volume_up') ?></button>
                <button type="button" class="info-tip casino-rule" <?= tip_attr('親、自分の順にサイコロ3つを振ります。役が出るまで3回振れます。強い順にピンゾロ、数字の大きいゾロ目、シゴロ、数字の大きい目、目なし、ヒフミです。2つそろうと残りの1つが目になります。同じ強さは親の勝ちです。払い戻しはピンゾロが7倍、ゾロ目が3倍、ほかの勝ちが2倍です。') ?> aria-label="チンチロの説明"><?= icon('info') ?></button>
                <div class="casino-bowl" data-bowl-box>
                    <canvas data-bowl="<?= asset_url('assets/casino_dice.js') ?>" aria-hidden="true"></canvas>
                    <p class="casino-bowl__turn" data-bowl-turn role="status"></p>
                    <p class="casino-bowl__hint" data-bowl-hint role="status"></p>
                </div>
                <div class="casino-throws">
                <?php foreach (['dealer' => '親', 'player' => '自分'] as $key => $label): ?>
                    <div class="casino-hand"><span><?= h($label) ?> <b data-cc-name="<?= h($key) ?>"></b></span><div class="casino-dice" data-cc-dice="<?= h($key) ?>"></div></div>
                <?php endforeach; ?>
                </div>
                <p class="casino-result" data-result="chinchiro" role="status"></p>
                <button type="button" class="btn casino-go solo-big" data-act="chinchiro">振る</button>
            </div>
        </div>
    </section>

    <section class="casino-pane" data-pane="shop" aria-label="ショップ" data-shop hidden></section>

    <section class="casino-pane" data-pane="inventory" aria-label="コレクション" data-inventory hidden></section>

    <section class="casino-pane" data-pane="ranking" aria-label="ランキング" hidden>
        <p class="casino-plate" aria-hidden="true">HIGH ROLLERS</p>
        <div class="game-ranking card casino-ranking">
            <div class="tabs game-ranking__tabs" role="tablist" aria-label="ランキングの種類">
                <?php foreach (['total' => '総資産', 'worst' => 'ワースト', 'month' => '今月', 'best' => 'ベスト'] as $key => $label): ?>
                    <button type="button" class="tab<?= $key === 'total' ? ' is-active' : '' ?>" role="tab" aria-selected="<?= $key === 'total' ? 'true' : 'false' ?>" data-rank="<?= h($key) ?>"><?= h($label) ?></button>
                <?php endforeach; ?>
            </div>
            <p class="muted small" data-rank-note hidden>カジノの損益のみを集計</p>
            <ol class="game-ranking__list is-collapsed" data-rank-list></ol>
            <p class="game-ranking__empty muted small" data-rank-empty hidden>記録がありません</p>
            <button type="button" class="icon-btn game-ranking__toggle" data-rank-toggle aria-expanded="false" aria-label="すべて表示" title="すべて表示" hidden><?= icon('expand_more') ?></button>
            <p class="game-ranking__last muted small" data-rank-last hidden></p>
        </div>
    </section>

    <?= sheet_open('casino-rates', 'ほかのゲームでもらえるアビー', true) ?>
        <ul class="casino-rates">
            <?php $double = casino_double_game(date('Y-m-d')); ?>
            <?php foreach (casino_games() as $key => $g): ?>
                <li>
                    <span><a href="<?= h($g['href']) ?>"><?= h($g['name']) ?></a><?php if ($key === $double): ?> <span class="tag tag--mine">今日は2倍</span><?php endif; ?></span>
                    <span><?= casino_rate_text($g, casino_day_pct($key, date('Y-m-d'))) ?></span>
                </li>
            <?php endforeach; ?>
        </ul>
        <p>カジノの参加報酬は1分で <span class="abby-amount"><?= abby_coin() ?> <?= number_format(CASINO_PLAY_RATE * 60) ?></span></p>
    <?= sheet_close() ?>

    <?= sheet_open('casino-borrow', '借りる', true) ?>
        <label class="field">借りる額
            <input type="number" data-borrow inputmode="numeric" min="<?= CASINO_LOAN_MIN ?>" step="1">
        </label>
        <p class="muted">上限 <?= abby_coin() ?> <span data-borrow-max></span></p>
        <div class="form-actions">
            <button type="button" class="btn" data-act="borrow-all">上限額</button>
            <button type="button" class="btn btn--primary" data-act="borrow">借りる</button>
        </div>
    <?= sheet_close() ?>

    <?= sheet_open('casino-repay', '返済', true) ?>
        <label class="field">返済額
            <input type="number" data-repay inputmode="numeric" min="1" step="1">
        </label>
        <div class="form-actions">
            <button type="button" class="btn" data-act="repay-all">全額</button>
            <button type="button" class="btn btn--primary" data-act="repay">返済</button>
        </div>
    <?= sheet_close() ?>

    <?= sheet_open('casino-who', 'コレクション', true) ?>
        <ul class="casino-who" data-who></ul>
        <p class="muted" data-who-empty>コレクションがありません</p>
    <?= sheet_close() ?>
</div>
<script src="<?= asset_url('assets/playing_cards.js') ?>" defer></script>
<script src="<?= asset_url('assets/casino_slot.js') ?>" defer></script>
<script src="<?= asset_url('assets/casino_roulette.js') ?>" defer></script>
<script src="<?= asset_url('assets/casino.js') ?>" defer></script>
<?php render_footer();
