<?php
/**
 * =====================================================================
 *  quiz.php — 写真当てクイズの出題者の画面
 * =====================================================================
 *  ?id が無ければ一覧と作成。?id=番号 は準備（写真と正解）、&view=run は進行（assets/quiz_host.js）。
 *  回答する端末の画面は quiz_play.php。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/autosave.php';
require_once __DIR__ . '/lib/quiz.php';
$user = require_login();
$userId = (int)$user['user_id'];
$pdo = db();

$quizId = max(0, (int)filter_input(INPUT_GET, 'id', FILTER_VALIDATE_INT));
$quiz = $quizId ? quiz_owned($pdo, $quizId, $userId) : null;
if ($quizId && !$quiz) {
    not_found_page('クイズが見つかりません', 'quiz');
}

if (is_post()) {
    verify_csrf();
    $action = (string)($_POST['action'] ?? '');
    $title = mb_substr(trim((string)($_POST['title'] ?? '')), 0, 50);
    if ($action === 'create') {
        $id = quiz_create($pdo, $userId, $title !== '' ? $title : '写真当てクイズ',
            quiz_team_count($_POST['teams'] ?? 0), quiz_limit($_POST['time_limit'] ?? 0));
        redirect('quiz?id=' . $id);
    }
    if (!$quiz) {
        redirect('quiz');
    }
    if ($action === 'save') {
        if ($title === '') {
            if (autosave_requested($_SERVER)) {
                autosave_fail('タイトルを入力してください');
            }
            $title = $quiz['title'];
        }
        // 空欄は今のまま（消した途中で保存されて、班が減らないように）
        $limit = is_numeric($_POST['time_limit'] ?? null) ? quiz_limit($_POST['time_limit']) : (int)$quiz['time_limit'];
        $pdo->prepare('UPDATE quiz SET title = ?, time_limit = ? WHERE quiz_id = ?')->execute([$title, $limit, $quizId]);
        if (is_numeric($_POST['teams'] ?? null)) {
            quiz_set_teams($pdo, $quizId, quiz_team_count($_POST['teams']));
        }
        $upd = $pdo->prepare('UPDATE quiz_photo SET answer = ? WHERE photo_id = ? AND quiz_id = ?');
        foreach ((array)($_POST['answer'] ?? []) as $photoId => $answer) {
            $upd->execute([quiz_text($answer), (int)$photoId, $quizId]);
        }
        if (autosave_requested($_SERVER)) {
            autosave_done();
        }
        flash('保存しました');
    } elseif ($action === 'delete_photo') {
        $photoId = (int)($_POST['photo'] ?? 0);
        foreach (quiz_photos($pdo, $quizId) as $p) {
            if ((int)$p['photo_id'] === $photoId) {
                $pdo->prepare('DELETE FROM quiz_photo WHERE photo_id = ?')->execute([$photoId]);
                quiz_unlink([$p['file_name']]);
            }
        }
    } elseif ($action === 'delete') {
        quiz_delete($pdo, $quizId);
        flash('削除しました');
        redirect('quiz');
    }
    redirect('quiz?id=' . $quizId);
}

$view = ($_GET['view'] ?? '') === 'run' ? 'run' : 'edit';
if (!$quiz) {
    quiz_purge($pdo);
    $st = $pdo->prepare('SELECT q.quiz_id, q.title, COUNT(p.photo_id) AS photos FROM quiz q LEFT JOIN quiz_photo p ON p.quiz_id = q.quiz_id
        WHERE q.host_user_id = ? GROUP BY q.quiz_id, q.title ORDER BY q.quiz_id DESC');
    $st->execute([$userId]);
    $list = $st->fetchAll();
}

/** 班の数・秒数の欄（作成と準備で同じ） */
$fields = static function (string $title, int $teams, int $limit): void { ?>
    <label class="field field--wide"><span>タイトル</span>
        <input type="text" name="title" value="<?= h($title) ?>" maxlength="50" autocomplete="off"></label>
    <label class="field"><span>班の数</span>
        <input type="number" name="teams" value="<?= $teams ?>" min="<?= QUIZ_TEAMS_MIN ?>" max="<?= QUIZ_TEAMS_MAX ?>" inputmode="numeric"></label>
    <label class="field"><span>制限時間（秒）</span>
        <input type="number" name="time_limit" value="<?= $limit ?>" min="<?= QUIZ_LIMIT_MIN ?>" max="<?= QUIZ_LIMIT_MAX ?>" inputmode="numeric"></label>
<?php };

render_header('写真当てクイズ', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/quiz.css') ?>">
<?php if (!$quiz): ?>
    <h1>写真当てクイズ</h1>
    <form method="post" action="quiz" class="card quiz-form">
        <?= csrf_field() ?>
        <input type="hidden" name="action" value="create">
        <?php $fields('', 5, 30); ?>
        <button class="btn btn--primary" type="submit"><?= icon('add') ?> 作成</button>
    </form>
    <ul class="quiz-list">
        <?php foreach ($list as $q): ?>
            <li><a class="card quiz-list__item" href="quiz?id=<?= (int)$q['quiz_id'] ?>"><strong><?= h($q['title']) ?></strong><span class="muted"><?= (int)$q['photos'] ?>枚</span></a></li>
        <?php endforeach; ?>
    </ul>
    <p><a class="btn btn--ghost" href="quiz_play">参加画面</a></p>
<?php else: ?>
    <nav class="crumbs"><a href="quiz">写真当てクイズ</a></nav>
    <h1><?= h($quiz['title']) ?></h1>
    <nav class="tabs">
        <a class="tab<?= $view === 'edit' ? ' is-active' : '' ?>" href="quiz?id=<?= $quizId ?>">準備</a>
        <a class="tab<?= $view === 'run' ? ' is-active' : '' ?>" href="quiz?id=<?= $quizId ?>&amp;view=run">進行</a>
    </nav>
    <div id="quiz-host" data-quiz="<?= $quizId ?>" data-view="<?= $view ?>" data-code="<?= h($quiz['code']) ?>">
    <?php if ($view === 'edit'): $teams = count(quiz_teams($pdo, $quizId)); $photos = quiz_photos($pdo, $quizId); ?>
        <form method="post" action="quiz?id=<?= $quizId ?>" id="quiz-save" data-autoform data-autoform-blur>
            <?= csrf_field() ?>
            <input type="hidden" name="action" value="save">
            <div class="card quiz-form"><?php $fields($quiz['title'], $teams, (int)$quiz['time_limit']); ?></div>
            <div class="form-actions"><button class="btn" type="submit">保存</button></div>
        </form>
        <label class="btn btn--primary quiz-add"><?= icon('add_photo_alternate') ?> 写真を追加
            <input type="file" accept="image/*" multiple data-quiz-upload hidden></label>
        <p class="muted small" data-quiz-progress role="status"></p>
        <ol class="quiz-photos">
            <?php foreach ($photos as $p): ?>
                <li class="card quiz-photo">
                    <img src="<?= h(quiz_photo_url($p['file_name'])) ?>" alt="" loading="lazy">
                    <label class="field"><span>正解</span>
                        <input type="text" form="quiz-save" name="answer[<?= (int)$p['photo_id'] ?>]" value="<?= h($p['answer']) ?>" maxlength="100" autocomplete="off"></label>
                    <form method="post" action="quiz?id=<?= $quizId ?>" data-confirm="この写真を削除しますか？">
                        <?= csrf_field() ?>
                        <input type="hidden" name="action" value="delete_photo">
                        <input type="hidden" name="photo" value="<?= (int)$p['photo_id'] ?>">
                        <button class="icon-btn icon-btn--sm" type="submit" aria-label="削除" title="削除"><?= icon('delete') ?></button>
                    </form>
                </li>
            <?php endforeach; ?>
        </ol>
        <form method="post" action="quiz?id=<?= $quizId ?>" data-confirm="クイズと写真をすべて削除しますか？">
            <?= csrf_field() ?>
            <input type="hidden" name="action" value="delete">
            <button class="btn btn--ghost" type="submit"><?= icon('delete') ?> クイズを削除</button>
            <span class="muted small">最後の出題から<?= QUIZ_KEEP_PLAYED_DAYS ?>日で自動削除</span>
        </form>
    <?php else: ?>
        <p class="solo-error quiz-offline" data-offline role="status" hidden><?= icon('cloud_off') ?> 通信できません</p>
        <div class="card quiz-code">
            <span class="muted small">参加コード</span>
            <strong><?= h($quiz['code']) ?></strong>
            <button type="button" class="btn btn--sm" data-copy><?= icon('link') ?> リンクをコピー</button>
        </div>
        <ul class="quiz-teams" data-teams></ul>
        <div class="card quiz-stage">
            <p class="quiz-timer" data-timer role="timer"></p>
            <div class="tabs tabs--filter quiz-mode">
                <label class="tab"><input type="radio" name="mode" value="normal" checked>通常</label>
                <label class="tab"><input type="radio" name="mode" value="buzz">早押し</label>
            </div>
            <div class="quiz-picker" data-picker></div>
            <img class="quiz-img" data-img alt="" hidden>
            <p class="quiz-correct" data-answer></p>
            <div class="quiz-actions">
                <button type="button" class="btn btn--primary" data-act="start"><?= icon('play_arrow') ?> 開始</button>
                <button type="button" class="btn" data-act="stop"><?= icon('stop') ?> 締め切る</button>
                <button type="button" class="btn" data-act="answers" aria-pressed="false">全班を発表</button>
                <button type="button" class="btn" data-act="correct" aria-pressed="false">正解を発表</button>
                <button type="button" class="btn btn--ghost" data-act="end">クイズを終了</button>
            </div>
        </div>
    <?php endif; ?>
    </div>
    <script src="<?= asset_url('assets/quiz_host.js') ?>" defer></script>
<?php endif; ?>
<?php render_footer();
