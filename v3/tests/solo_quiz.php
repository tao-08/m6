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
$quizRow = ['editor' => 'a', 'edited_ms' => 1000];
check('回答: ほかの端末が打っている3秒間は上書きさせない', [quiz_locked($quizRow, 'b', 3999), quiz_locked($quizRow, 'b', 4000), quiz_locked($quizRow, 'a', 1001), quiz_locked(null, 'b', 0)], [true, false, false, false]);
check('回答の本文: 改行・全角空白は空白1つ、100文字まで', [quiz_text(" 山田\n　太郎 "), mb_strlen(quiz_text(str_repeat('あ', 101))), quiz_text(['x']), quiz_text("\xff")], ['山田 太郎', 100, '', '']);
check('班の数と秒数は範囲に収める', [quiz_team_count('1'), quiz_team_count(99), quiz_limit('0'), quiz_limit('9999'), quiz_limit('45')], [2, 12, 5, 600, 45]);
