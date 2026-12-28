<?php
// 写真当てクイズの判定（lib/quiz.php）。run.php から呼ぶ
declare(strict_types=1);
require_once __DIR__ . '/../lib/quiz.php';

echo "写真当てクイズ\n";
$quizQ = ['phase' => 'question', 'photo_id' => 7, 'start_ms' => 10000, 'end_ms' => 40000];
check('回答: 開始前は受け付けない', quiz_answer_open($quizQ, 7, 9999), false);
check('回答: 締め切り後の3秒までは、送りかけを受け付ける', [quiz_answer_open($quizQ, 7, 43000), quiz_answer_open($quizQ, 7, 43001)], [true, false]);
check('回答: 別の写真・待合室では受け付けない', [quiz_answer_open($quizQ, 8, 20000), quiz_answer_open(['phase' => 'lobby'] + $quizQ, 7, 20000)], [false, false]);
check('発表は締め切ってから', [quiz_closed($quizQ, 39999), quiz_closed($quizQ, 40000)], [false, true]);
$quizR = static fn(int $n, string $body, int $at) => ['n' => $n, 'body' => $body, 'at_ms' => $at];
$quizRows = [$quizR(0, '山田', 100), $quizR(0, '佐藤', 500), $quizR(1, '鈴木', 400), $quizR(2, '田中', 200), $quizR(0, '', 900), $quizR(0, '佐藤', 300)];
$quizN = quiz_team_answer($quizRows, 'normal', 3400);
check('通常: 最後に打った内容が班の回答。同じ内容は1回だけ', [$quizN['text'], $quizN['others'], $quizN['typing']], ['佐藤', ['山田'], ['佐藤']]);
$quizB = quiz_team_answer($quizRows, 'buzz', 9000);
check('早押し: 最初に押した内容が班の回答。2つ目以降も残す', [$quizB['text'], $quizB['at'], $quizB['others'], $quizB['typing']], ['田中', 200, ['鈴木'], []]);
check('早押しの順位: 送信した班だけ、早い順', quiz_ranks([1 => ['at' => 900], 2 => ['at' => null], 3 => ['at' => 100]]), [3 => 1, 1 => 2]);
check('早押しの順位: 送信が無ければ空', quiz_ranks([1 => ['at' => null]]), []);
check('押した時刻: 開始より前・今より後・締め切り後にはしない', [quiz_pressed_at(5, 10, 40, 30), quiz_pressed_at(99, 10, 40, 30), quiz_pressed_at(99, 10, 40, 42), quiz_pressed_at(20, 10, 40, 30), quiz_pressed_at(0, 10, 40, 30)], [10, 30, 40, 20, 30]);
check('回答の本文: 改行・全角空白は空白1つ、100文字まで', [quiz_text(" 山田\n　太郎 "), mb_strlen(quiz_text(str_repeat('あ', 101))), quiz_text(['x']), quiz_text("\xff")], ['山田 太郎', 100, '', '']);
check('班の数と秒数は範囲に収める', [quiz_team_count('1'), quiz_team_count(99), quiz_limit('0'), quiz_limit('9999'), quiz_limit('45')], [2, 12, 5, 600, 45]);
