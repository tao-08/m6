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
// スロットの絵柄: id => [名前, 3つ揃いの倍率]
$symbols = ['pick' => ['ピック', 4], 'stick' => ['スティック', 10], 'mic' => ['マイク', 18],
    'muff' => ['ビッグマフ', 75], 'strat' => ['ストラトキャスター', 300], 'centaur' => ['ケンタウロス', 1000]];
$init = [
    'account' => casino_account_view(db(), $uid),
    'rounds' => casino_rounds_view(db(), $uid),
    'rankings' => casino_rankings(db(), $uid),
    'items' => $items,
    'symbols' => array_map(static fn(string $id): array => ['id' => $id, 'name' => $symbols[$id][0], 'img' => $img($id)], array_keys($symbols)),
];
$games = ['slot' => 'スロット', 'roulette' => 'ルーレット', 'blackjack' => 'ブラックジャック', 'hilo' => 'ハイ＆ロー', 'muff' => 'マフ避け', 'chinchiro' => 'チンチロ'];
$mainTabs = ['games' => 'ゲーム', 'shop' => 'ショップ', 'inventory' => '持ち物', 'ranking' => 'ランキング'];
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
<link rel="stylesheet" href="<?= asset_url('assets/casino.css') ?>">
<h1 class="solo-sr">アビーカジノ</h1>
<div class="casino" id="casino-app" data-state="<?= h(json_encode($init, JSON_UNESCAPED_UNICODE)) ?>">
    <div class="casino-wallet">
        <dl class="casino-money">
            <div class="casino-money__cash"><dt>所持金</dt><dd><b data-cash></b> <small>アビー</small></dd></div>
            <div><dt>総資産</dt><dd data-total></dd></div>
            <div class="casino-money__debt" data-debt-box hidden><dt>借金</dt><dd data-debt></dd></div>
        </dl>
        <div class="casino-wallet__acts">
            <button type="button" class="icon-btn icon-btn--lg" data-sheet-open="casino-rates" aria-label="ほかのゲームでもらえるアビー" title="ほかのゲームでもらえるアビー"><?= icon('info') ?></button>
            <button type="button" class="btn casino-go" data-act="bonus" hidden><?= icon('redeem') ?> ボーナス 1,000</button>
            <button type="button" class="btn" data-act="borrow" hidden>10,000 借りる</button>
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
        <div class="tabs tabs--filter casino-picker" role="radiogroup" aria-label="ゲームの種類">
            <?php foreach ($games as $key => $label): ?>
                <label class="tab"><input type="radio" name="game" value="<?= h($key) ?>"<?= $key === 'slot' ? ' checked' : '' ?>><?= h($label) ?></label>
            <?php endforeach; ?>
        </div>
        <div class="casino-table">
            <div class="casino-bet" data-bet-box>
                <label class="field casino-bet__field">賭け金
                    <input type="number" data-bet inputmode="numeric" min="100" max="1000000" step="1" value="100">
                </label>
                <div class="casino-bet__chips" role="group" aria-label="賭け金の選択">
                    <?php foreach (['100' => '100', '1000' => '1,000', '10000' => '10,000', 'half' => '半分', 'all' => '全額'] as $v => $label): ?>
                        <button type="button" class="btn" data-act="chip" data-chip="<?= h((string)$v) ?>"><?= h($label) ?></button>
                    <?php endforeach; ?>
                </div>
            </div>

            <div class="casino-game" data-game="slot">
                <div class="casino-reels">
                    <?php foreach (['pick', 'stick', 'mic'] as $id): ?>
                        <div class="casino-reel"><img src="<?= asset_url("assets/casino/$id.svg") ?>" alt="<?= h($symbols[$id][0]) ?>" width="96" height="96" data-reel></div>
                    <?php endforeach; ?>
                </div>
                <p class="casino-result" data-result="slot" role="status"></p>
                <button type="button" class="btn casino-go solo-big" data-act="slot">回す</button>
                <details class="casino-paytable">
                    <summary>配当表</summary>
                    <ul>
                        <?php foreach ($symbols as $id => [$name, $rate]): ?>
                            <li><span><?php for ($i = 0; $i < 3; $i++): ?><img src="<?= asset_url("assets/casino/$id.svg") ?>" alt="<?= $i === 0 ? h($name . '3つ') : '' ?>" width="28" height="28"><?php endfor; ?></span><b><?= number_format($rate) ?>倍</b></li>
                        <?php endforeach; ?>
                        <li><span><?php for ($i = 0; $i < 2; $i++): ?><img src="<?= asset_url('assets/casino/pick.svg') ?>" alt="<?= $i === 0 ? 'ピック2つ' : '' ?>" width="28" height="28"><?php endfor; ?></span><b>1倍</b></li>
                    </ul>
                </details>
            </div>

            <div class="casino-game" data-game="roulette" hidden>
                <div class="casino-wheel" aria-hidden="true">
                    <div class="casino-wheel__disc" data-wheel></div>
                    <span class="casino-wheel__num" data-wheel-num>?</span>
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
                <p class="casino-sum">数字は36倍 / 合計 <b data-roulette-sum>0</b> アビー</p>
                <div class="casino-actions">
                    <button type="button" class="btn" data-act="undo">1つ戻す</button>
                    <button type="button" class="btn" data-act="clear">すべて取り消す</button>
                    <button type="button" class="btn casino-go solo-big" data-act="roulette">回す</button>
                </div>
            </div>

            <div class="casino-game" data-game="blackjack" hidden>
                <button type="button" class="info-tip casino-rule" <?= tip_attr('合計が21に近いほうが勝ちです。21を超えると負けです。Aは1か11、絵札は10と数えます。ヒットは1枚引く、スタンドは引かずに勝負、ダブルは賭け金を2倍にして1枚だけ引きます。') ?> aria-label="ブラックジャックの説明"><?= icon('info') ?></button>
                <div class="casino-hand"><span>ディーラー <b data-bj-dealer-total></b></span><div class="casino-cards" data-bj-dealer></div></div>
                <div class="casino-hand"><span>自分 <b data-bj-player-total></b></span><div class="casino-cards" data-bj-player></div></div>
                <p class="casino-sum" data-bj-bet hidden></p>
                <p class="casino-result" data-result="blackjack" role="status"></p>
                <div class="casino-actions">
                    <button type="button" class="btn casino-go solo-big" data-act="bj-deal">配る</button>
                    <button type="button" class="btn casino-go solo-big" data-act="bj-move" data-move="hit">ヒット</button>
                    <button type="button" class="btn solo-big" data-act="bj-move" data-move="stand">スタンド</button>
                    <button type="button" class="btn solo-big" data-act="bj-move" data-move="double">ダブル</button>
                </div>
            </div>

            <div class="casino-game" data-game="hilo" hidden>
                <button type="button" class="info-tip casino-rule" <?= tip_attr('次の札が今の札より上か下かを当てます。一番弱いのは2、一番強いのはAです。同じ数字は負けです。') ?> aria-label="ハイ＆ローの説明"><?= icon('info') ?></button>
                <div class="casino-cards casino-cards--now" data-hl-card></div>
                <div class="casino-cards casino-cards--past" data-hl-past aria-label="これまでの札"></div>
                <p class="casino-sum" data-hl-bet hidden></p>
                <p class="casino-result" data-result="hilo" role="status"></p>
                <div class="casino-actions">
                    <button type="button" class="btn casino-go solo-big" data-act="hl-start">始める</button>
                    <button type="button" class="btn solo-big" data-act="hl-move" data-move="high">ハイ</button>
                    <button type="button" class="btn solo-big" data-act="hl-move" data-move="low">ロー</button>
                    <button type="button" class="btn casino-go solo-big" data-act="hl-move" data-move="cash">降りる</button>
                </div>
            </div>

            <div class="casino-game" data-game="muff" hidden>
                <button type="button" class="info-tip casino-rule" <?= tip_attr('安全なマスを開けるほど倍率が上がり、ビッグマフを開けると賭け金を失います。1マス以上開けると降りられます。倍率が1000倍に届くか、安全なマスをすべて開けると自動で降ります。') ?> aria-label="マフ避けの説明"><?= icon('info') ?></button>
                <div class="casino-muffs" data-muffs>
                    <span aria-hidden="true">ビッグマフ</span>
                    <div class="tabs tabs--filter" role="radiogroup" aria-label="ビッグマフの数">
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
                <p class="casino-sum" data-mf-mult hidden></p>
                <p class="casino-sum" data-mf-bet hidden></p>
                <p class="casino-result" data-result="muff" role="status"></p>
                <div class="casino-actions">
                    <button type="button" class="btn casino-go solo-big" data-act="mf-start">始める</button>
                    <button type="button" class="btn casino-go solo-big" data-act="mf-cash">降りる</button>
                </div>
            </div>

            <div class="casino-game" data-game="chinchiro" hidden>
                <button type="button" class="info-tip casino-rule" <?= tip_attr('親、自分の順にサイコロ3つを振ります。役が出るまで3回振れます。強い順にピンゾロ、数字の大きいゾロ目、シゴロ、数字の大きい目、目なし、ヒフミです。2つそろうと残りの1つが目です。同じ強さは親の勝ちです。払い戻しはピンゾロが7倍、ゾロ目が3倍、ほかの勝ちが2倍です。') ?> aria-label="チンチロの説明"><?= icon('info') ?></button>
                <?php foreach (['dealer' => '親', 'player' => '自分'] as $key => $label): ?>
                    <div class="casino-hand"><span><?= h($label) ?> <b data-cc-name="<?= h($key) ?>"></b></span><div class="casino-dice" data-cc-dice="<?= h($key) ?>"></div></div>
                <?php endforeach; ?>
                <p class="casino-result" data-result="chinchiro" role="status"></p>
                <button type="button" class="btn casino-go solo-big" data-act="chinchiro">振る</button>
            </div>
        </div>
    </section>

    <section class="casino-pane" data-pane="shop" aria-label="ショップ" data-shop hidden></section>

    <section class="casino-pane" data-pane="inventory" aria-label="持ち物" data-inventory hidden></section>

    <section class="casino-pane" data-pane="ranking" aria-label="ランキング" hidden>
        <div class="game-ranking card casino-ranking">
            <div class="tabs game-ranking__tabs" role="tablist" aria-label="ランキングの種類">
                <?php foreach (['total' => '総資産', 'worst' => 'ワースト', 'month' => '今月', 'best' => 'ベスト'] as $key => $label): ?>
                    <button type="button" class="tab<?= $key === 'total' ? ' is-active' : '' ?>" role="tab" aria-selected="<?= $key === 'total' ? 'true' : 'false' ?>" data-rank="<?= h($key) ?>"><?= h($label) ?></button>
                <?php endforeach; ?>
            </div>
            <ol class="game-ranking__list is-collapsed" data-rank-list></ol>
            <p class="game-ranking__empty muted small" data-rank-empty hidden>記録がありません</p>
            <button type="button" class="icon-btn game-ranking__toggle" data-rank-toggle aria-expanded="false" aria-label="すべて表示" title="すべて表示" hidden><?= icon('expand_more') ?></button>
            <p class="game-ranking__last muted small" data-rank-last hidden></p>
        </div>
    </section>

    <?= sheet_open('casino-rates', 'ほかのゲームでもらえるアビー', true) ?>
        <p>今日はあと <b><?= number_format(casino_reward_left(db(), $uid)) ?></b> アビー</p>
        <ul class="casino-rates">
            <?php $double = casino_double_game(date('Y-m-d')); ?>
            <?php foreach (casino_games() as $key => $g): ?>
                <li>
                    <span><a href="<?= h($g['href']) ?>"><?= h($g['name']) ?></a><?php if ($key === $double): ?> <span class="tag tag--mine">今日は2倍</span><?php endif; ?></span>
                    <span><?= h($g['text']) ?><small class="muted">最大 <?= number_format(min(CASINO_REWARD_DAY, $g['max'] * ($key === $double ? 2 : 1))) ?></small></span>
                </li>
            <?php endforeach; ?>
        </ul>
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

    <?= sheet_open('casino-who', '持ち物', true) ?>
        <ul class="casino-who" data-who></ul>
        <p class="muted" data-who-empty>持ち物がありません</p>
    <?= sheet_close() ?>
</div>
<script src="<?= asset_url('assets/casino.js') ?>" defer></script>
<?php render_footer();
