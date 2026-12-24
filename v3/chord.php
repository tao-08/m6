<?php
/**
 * =====================================================================
 *  chord.php — コード鍵盤（tools.php から入る）
 * =====================================================================
 *  「鍵盤」= 押した音のコード名を出す（assets/chord.js だけで完結）。
 *  「音当て」= 10 問 4 択。出題・採点は api_chord.php。ランキングは音当ての点数。
 *  この画面自体は表示するだけ（POST を受けない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/chord.php';
require_once __DIR__ . '/lib/solo_game.php';
$user = require_login();

$rankingData = solo_rankings(db(), 'chord', (int)$user['user_id']);

render_header('コード鍵盤', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/ranking.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/game_end.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/intro.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/solo_game.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/chord.css') ?>">
<h1 class="solo-sr">コード鍵盤</h1>
<div class="solo-layout">
    <div class="solo-app chord-app" id="chord-app">
        <div class="tabs tabs--static" role="tablist">
            <button type="button" class="tab is-active" role="tab" aria-selected="true" aria-controls="chord-keys" data-mode="chord-keys">鍵盤</button>
            <button type="button" class="tab" role="tab" aria-selected="false" aria-controls="chord-quiz" data-mode="chord-quiz">音当て</button>
        </div>

        <div class="chord-panel" id="chord-keys" role="tabpanel">
            <div class="chord-readout">
                <p class="chord-name" data-name aria-live="polite">—</p>
                <p class="chord-alt muted" data-alt></p>
                <p class="chord-tones" data-tones></p>
            </div>
            <div class="chord-scroll">
                <div class="chord-kb">
                    <?php for ($m = 48; $m <= 83; $m++):
                        $name = CHORD_NOTES[$m % 12];
                        if (in_array($m % 12, [1, 3, 6, 8, 10], true)) { continue; } // 黒鍵は、左の白鍵と同じ枠に入れる
                        $black = in_array(($m + 1) % 12, [1, 3, 6, 8, 10], true) ? $m + 1 : null;
                        $oct = intdiv($m, 12) - 1;
                    ?>
                        <span class="chord-slot">
                            <button type="button" class="chord-key" data-midi="<?= $m ?>" aria-pressed="false" aria-label="<?= h($name . $oct) ?>"><?= $m % 12 === 0 ? h($name . $oct) : '' ?></button>
                            <?php if ($black !== null): ?><button type="button" class="chord-key chord-key--black" data-midi="<?= $black ?>" aria-pressed="false" aria-label="<?= h(CHORD_NOTES[$black % 12] . $oct) ?>"></button><?php endif; ?>
                        </span>
                    <?php endfor; ?>
                </div>
            </div>
            <div class="chord-actions">
                <button type="button" class="btn btn--primary solo-big" data-act="play" disabled><?= icon('play_arrow') ?> 鳴らす</button>
                <button type="button" class="btn btn--ghost solo-big" data-act="clear" disabled><?= icon('close') ?> クリア</button>
            </div>
        </div>

        <!-- intro-app: 「動きを減らす」設定のときに動きを止める指定（intro.css）を使う -->
        <div class="intro-app" id="chord-quiz" role="tabpanel" hidden>
            <div class="intro-screen intro-title card" data-screen="ready">
                <button type="button" class="btn btn--primary intro-big intro-start" data-act="start"><?= icon('play_arrow') ?> 開始</button>
                <p class="intro-note muted small">1〜5問目は、最初に C が鳴ります</p>
                <p class="intro-error" data-error hidden></p>
            </div>

            <div class="intro-screen card" data-screen="play" hidden>
                <div class="intro-stats">
                    <span class="intro-stat"><b data-stat="n">1</b>/<span data-stat="total">10</span></span>
                    <span class="intro-stat intro-stat--score"><b data-stat="score">0</b></span>
                </div>
                <div class="intro-timer" role="progressbar" aria-label="残り時間"><span class="intro-timer__bar" data-timer></span></div>
                <button type="button" class="btn solo-big" data-act="replay" disabled><?= icon('play_arrow') ?> もう一度聴く</button>
                <div class="intro-choices" data-choices></div>
                <p class="intro-error" data-error hidden></p>
                <button type="button" class="btn intro-big" data-act="retry" hidden><?= icon('restart_alt') ?> 再送信</button>

                <div class="intro-answer" data-answer hidden>
                    <p class="intro-answer__verdict" data-verdict role="status"><span data-verdict-icon></span><b data-points></b></p>
                    <p class="intro-track__title" data-label></p>
                    <button type="button" class="btn btn--primary intro-big" data-act="next">次へ <?= icon('arrow_forward') ?></button>
                </div>
            </div>

            <div class="intro-screen card" data-screen="over" hidden>
                <p class="intro-result__score" data-result="score">0</p>
                <p class="intro-result__best" data-result="best" hidden></p>
                <p class="intro-result__rank" data-result="rank"></p>
                <button type="button" class="btn btn--primary intro-big" data-act="again"><?= icon('restart_alt') ?> もう一度</button>
            </div>
        </div>
    </div>

    <?php $rankingId = 'chord-ranking'; require __DIR__ . '/partials/ranking_card.php'; ?>
</div>
<script src="<?= asset_url('assets/ranking.js') ?>" defer></script>
<script src="<?= asset_url('assets/game_end.js') ?>" defer></script>
<script src="<?= asset_url('assets/chord.js') ?>" defer></script>
<?php render_footer();
