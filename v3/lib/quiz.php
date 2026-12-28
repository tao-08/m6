<?php
/**
 * =====================================================================
 *  lib/quiz.php — 写真当てクイズ（合宿の班対抗）
 * =====================================================================
 *  出題者は quiz.php（ログインした部員）、回答する端末は quiz_play.php（ログインなし・参加コード）。
 *  電波が悪い場所で使うので、写真は出題の前にすべて端末へ配り、出題のときは「何時に始めるか」だけを伝える。
 *  時刻はすべてサーバーの時刻（ミリ秒）。端末は返事の now とのずれを直して使う。
 *  写真は quiz_photos/ に乱数の名前で置き、Apache がそのまま配る（30台が一斉に受け取っても PHP の同時実行数の上限に当たらないように）。
 * =====================================================================
 */
declare(strict_types=1);
require_once __DIR__ . '/live_image.php';

const QUIZ_PHOTO_DIR = __DIR__ . '/../quiz_photos';
const QUIZ_PHOTO_MAX = 1280;          // 写真の長辺
const QUIZ_PHOTOS_PER_QUIZ = 60;
const QUIZ_TEAMS_MIN = 2;
const QUIZ_TEAMS_MAX = 12;
const QUIZ_PLAYERS_MAX = 150;         // 1つのクイズに参加できる端末
const QUIZ_LIMIT_MIN = 5;             // 1問の秒数
const QUIZ_LIMIT_MAX = 600;
const QUIZ_LEAD_MS = 4000;            // 「開始」を押してから写真が出るまで（全端末に伝わるのを待つ）
const QUIZ_GRACE_MS = 3000;           // 締め切りのあと、送りかけの回答を受け付ける時間
const QUIZ_TYPING_MS = 3000;          // この時間内に打っていれば「入力中」
const QUIZ_SUBMITS_MAX = 10;          // 早押しで1台が送れる回数
const QUIZ_ONLINE_SEC = 15;           // これより長く通信がない端末は、いないとみなす
const QUIZ_KEEP_PLAYED_DAYS = 7;      // 最後の出題からこの日数で削除
const QUIZ_KEEP_UNPLAYED_DAYS = 30;   // 一度も出題していないクイズは、作ってからこの日数で削除

/* ---- DB を使わない判定（tests/solo_quiz.php） ---- */

/** 回答を受け付ける時間か */
function quiz_answer_open(array $quiz, int $photoId, int $now): bool
{
    return $quiz['phase'] === 'question' && (int)$quiz['photo_id'] === $photoId
        && $now >= (int)$quiz['start_ms'] && $now <= (int)$quiz['end_ms'] + QUIZ_GRACE_MS;
}

/** 締め切ったあとか（回答・正解の発表ができる） */
function quiz_closed(array $quiz, int $now): bool
{
    return $quiz['phase'] === 'question' && $now >= (int)$quiz['end_ms'];
}

/**
 * 班の回答をまとめる。$rows = その班の quiz_answer の行。
 *   通常: 打った内容（n = 0）のうち、最後に打ったものが班の回答
 *   早押し: 送信した回答（n >= 1）のうち、押すのが最も早かったものが班の回答
 * @return array{text: string, at: ?int, others: list<string>, typing: list<string>}
 */
function quiz_team_answer(array $rows, string $mode, int $now): array
{
    $list = array_values(array_filter($rows, static fn($r) => $r['body'] !== '' && ($mode === 'buzz') === ((int)$r['n'] > 0)));
    usort($list, static fn($a, $b) => ($mode === 'buzz' ? 1 : -1) * ((int)$a['at_ms'] <=> (int)$b['at_ms']));
    $first = $list[0] ?? null;
    $others = array_column(array_slice($list, 1), 'body');
    if ($mode !== 'buzz') { // 同じ内容を何台打っても1回だけ
        $others = array_values(array_diff(array_unique($others), [$first['body'] ?? '']));
    }
    $typing = array_column(array_filter($rows, static fn($r) => (int)$r['n'] === 0 && $r['body'] !== '' && $now - (int)$r['at_ms'] < QUIZ_TYPING_MS), 'body');
    return ['text' => (string)($first['body'] ?? ''), 'at' => $first ? (int)$first['at_ms'] : null,
        'others' => $others, 'typing' => array_values($typing)];
}

/** 早押しの順位。team_no => 1, 2, …（送信していない班は入らない） */
function quiz_ranks(array $teamAnswers): array
{
    $at = array_filter(array_map(static fn($a) => $a['at'], $teamAnswers), static fn($t) => $t !== null);
    asort($at);
    return array_combine(array_keys($at), $at ? range(1, count($at)) : []);
}

/** 早押しの「押した時刻」。電波が悪くて届くのが遅れても順番が変わらないように、端末の時計（サーバーに合わせたもの）を使う */
function quiz_pressed_at(int $claimed, int $start, int $end, int $now): int
{
    return max($start, min($claimed > 0 ? $claimed : $now, $end, $now));
}

/** 回答の本文を整える。改行や連続する空白は空白1つに。100文字を超える分は切る */
function quiz_text(mixed $raw): string
{
    if (!is_string($raw) || !mb_check_encoding($raw, 'UTF-8')) {
        return '';
    }
    return mb_substr(trim((string)preg_replace('/[\p{Cc}\s　]+/u', ' ', $raw)), 0, 100);
}

function quiz_limit(mixed $raw): int
{
    return max(QUIZ_LIMIT_MIN, min(QUIZ_LIMIT_MAX, (int)(is_scalar($raw) ? $raw : 0)));
}

function quiz_team_count(mixed $raw): int
{
    return max(QUIZ_TEAMS_MIN, min(QUIZ_TEAMS_MAX, (int)(is_scalar($raw) ? $raw : 0)));
}

function quiz_now(): int
{
    return (int)(microtime(true) * 1000);
}

/* ---- DB ---- */

function quiz_find(PDO $pdo, int $quizId): ?array
{
    $st = $pdo->prepare('SELECT * FROM quiz WHERE quiz_id = ?');
    $st->execute([$quizId]);
    return $st->fetch() ?: null;
}

/** 出題者か管理者だけが開ける */
function quiz_owned(PDO $pdo, int $quizId, int $userId): ?array
{
    $quiz = quiz_find($pdo, $quizId);
    return $quiz && ((int)$quiz['host_user_id'] === $userId || is_admin()) ? $quiz : null;
}

function quiz_photos(PDO $pdo, int $quizId): array
{
    $st = $pdo->prepare('SELECT photo_id, file_name, answer, played FROM quiz_photo WHERE quiz_id = ? ORDER BY photo_id');
    $st->execute([$quizId]);
    return $st->fetchAll();
}

function quiz_photo_url(string $fileName): string
{
    return 'quiz_photos/' . $fileName;
}

function quiz_create(PDO $pdo, int $userId, string $title, int $teams, int $limit): int
{
    for ($try = 0; ; $try++) {
        try {
            $pdo->prepare('INSERT INTO quiz (code, host_user_id, title, time_limit) VALUES (?, ?, ?, ?)')
                ->execute([sprintf('%06d', random_int(0, 999999)), $userId, $title, $limit]);
            break;
        } catch (PDOException $e) {
            if ($e->getCode() !== '23000' || $try >= 4) { // コードが重なったら作り直す
                throw $e;
            }
        }
    }
    $quizId = (int)$pdo->lastInsertId();
    quiz_set_teams($pdo, $quizId, $teams);
    return $quizId;
}

/** 班の数を合わせる。減らした班の端末と回答は消える（外部キーの CASCADE） */
function quiz_set_teams(PDO $pdo, int $quizId, int $teams): void
{
    $pdo->prepare('DELETE FROM quiz_team WHERE quiz_id = ? AND team_no > ?')->execute([$quizId, $teams]);
    $ins = $pdo->prepare('INSERT IGNORE INTO quiz_team (quiz_id, team_no) VALUES (?, ?)');
    for ($n = 1; $n <= $teams; $n++) {
        $ins->execute([$quizId, $n]);
    }
}

/** 班ごとの 準備OK・つながっている端末の数・写真を受け取り終えた端末の数 */
function quiz_teams(PDO $pdo, int $quizId): array
{
    $st = $pdo->prepare('SELECT t.team_no, t.ready, COUNT(p.token_hash) AS online,
            COALESCE(SUM(p.loaded >= (SELECT COUNT(*) FROM quiz_photo f WHERE f.quiz_id = t.quiz_id)), 0) AS loaded
        FROM quiz_team t
        LEFT JOIN quiz_player p ON p.quiz_id = t.quiz_id AND p.team_no = t.team_no AND p.last_seen >= NOW() - INTERVAL ' . QUIZ_ONLINE_SEC . ' SECOND
        WHERE t.quiz_id = ? GROUP BY t.team_no, t.ready ORDER BY t.team_no');
    $st->execute([$quizId]);
    return array_map(static fn($r) => [
        'no' => (int)$r['team_no'], 'ready' => (bool)$r['ready'], 'online' => (int)$r['online'], 'loaded' => (int)$r['loaded'],
    ], $st->fetchAll());
}

/** 出題中の写真への回答。team_no => 行の一覧 */
function quiz_answers(PDO $pdo, int $quizId, int $photoId): array
{
    $st = $pdo->prepare('SELECT team_no, token_hash, n, body, at_ms FROM quiz_answer WHERE quiz_id = ? AND photo_id = ? ORDER BY at_ms');
    $st->execute([$quizId, $photoId]);
    $by = [];
    foreach ($st as $r) {
        $by[(int)$r['team_no']][] = $r;
    }
    return $by;
}

/** アップロードされた写真を、向きを直して縮め、EXIF（撮影場所など）を落として保存する。ダメなら RuntimeException */
function quiz_photo_store(array $file): string
{
    [$src] = live_image_open($file);
    if (!is_dir(QUIZ_PHOTO_DIR) && !mkdir(QUIZ_PHOTO_DIR, 0775, true)) {
        throw new RuntimeException('保存先のフォルダを作れませんでした');
    }
    $name = bin2hex(random_bytes(16)) . '.jpg';
    live_image_write($src, QUIZ_PHOTO_MAX, QUIZ_PHOTO_DIR . '/' . $name, 80);
    return $name;
}

function quiz_unlink(array $fileNames): void
{
    foreach ($fileNames as $name) {
        @unlink(QUIZ_PHOTO_DIR . '/' . basename((string)$name));
    }
}

function quiz_delete(PDO $pdo, int $quizId): void
{
    $files = array_column(quiz_photos($pdo, $quizId), 'file_name');
    $pdo->prepare('DELETE FROM quiz WHERE quiz_id = ?')->execute([$quizId]);
    quiz_unlink($files);
}

/**
 * 期限の切れたクイズと、どのクイズにも無い写真（アカウントの削除で表だけ消えた分など）を消す。
 * quiz.php を開いたときと、cron（lib/cron_worker.php）で動く
 */
function quiz_purge(PDO $pdo): void
{
    $old = $pdo->query('SELECT quiz_id FROM quiz WHERE
        (played_at IS NOT NULL AND played_at < NOW() - INTERVAL ' . QUIZ_KEEP_PLAYED_DAYS . ' DAY)
        OR (played_at IS NULL AND created_at < NOW() - INTERVAL ' . QUIZ_KEEP_UNPLAYED_DAYS . ' DAY)')->fetchAll(PDO::FETCH_COLUMN);
    foreach ($old as $id) {
        quiz_delete($pdo, (int)$id);
    }
    $kept = array_flip($pdo->query('SELECT file_name FROM quiz_photo')->fetchAll(PDO::FETCH_COLUMN));
    foreach (glob(QUIZ_PHOTO_DIR . '/*.jpg') ?: [] as $path) {
        // 作った直後（DB に入れる前）のものは残す
        if (!isset($kept[basename($path)]) && filemtime($path) < time() - 3600) {
            @unlink($path);
        }
    }
}
