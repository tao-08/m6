<?php
/**
 * =====================================================================
 *  quiz_play.php — 写真当てクイズの回答画面（ログインなし。参加コードで入る）
 * =====================================================================
 *  画面の切り替えと通信は assets/quiz_play.js、API は api_quiz.php。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';

$code = is_string($_GET['code'] ?? null) && preg_match('/^\d{6}$/', $_GET['code']) ? $_GET['code'] : '';

render_header('写真当てクイズ', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/quiz.css') ?>">
<div id="quiz-play" class="quiz-play" data-code="<?= h($code) ?>">
    <p class="solo-error quiz-offline" data-offline role="status" hidden><?= icon('cloud_off') ?> 通信できません</p>

    <form class="card quiz-join" data-view="join" hidden novalidate>
        <h1>写真当てクイズ</h1>
        <label class="field"><span>参加コード</span>
            <input type="text" name="code" inputmode="numeric" maxlength="6" autocomplete="off" value="<?= h($code) ?>"></label>
        <p class="muted small" data-join-title></p>
        <div class="quiz-join__teams" data-join-teams></div>
    </form>

    <div data-view="game" hidden>
        <div class="quiz-bar">
            <label class="field quiz-bar__team"><span class="quiz-sr">班</span><select name="team" data-team data-native></select></label>
            <span class="muted small" data-loaded></span>
            <span class="quiz-signal" data-signal role="img" aria-label="電波">
                <span class="quiz-signal__bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>
                <span class="muted small" data-ms></span>
            </span>
            <button type="button" class="btn btn--ghost btn--sm" data-leave>退出</button>
        </div>

        <div data-view="lobby">
            <div class="card quiz-lobby">
                <p data-lobby-text></p>
                <button type="button" class="btn btn--primary quiz-big" data-ready aria-pressed="false">準備OK</button>
                <ul class="quiz-teams" data-teams></ul>
            </div>
        </div>

        <div data-view="question" hidden>
            <p class="quiz-timer" data-timer role="timer"></p>
            <img class="quiz-img" data-img alt="出題の写真" hidden>
            <p class="quiz-count" data-count hidden></p>
            <p class="center"><span class="tag" data-buzz hidden>早押し</span></p>
            <form class="quiz-input" data-form>
                <label class="field quiz-answer"><span>回答</span>
                    <input type="text" data-input maxlength="100" autocomplete="off" enterkeyhint="send"></label>
                <button type="submit" class="btn btn--primary" data-send hidden><?= icon('send') ?> 送信</button>
            </form>
            <p class="muted small" data-status role="status"></p>
            <p class="quiz-team-answer" data-mine></p>
            <p class="muted small" data-others></p>
            <p class="quiz-correct" data-correct></p>
            <ul class="quiz-results" data-answers></ul>
        </div>
    </div>
</div>
<script src="<?= asset_url('assets/quiz_play.js') ?>" defer></script>
<?php render_footer();
