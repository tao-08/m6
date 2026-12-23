<?php
// コード鍵盤の出題。run.php から require する（check() は run.php のもの）
declare(strict_types=1);
require_once __DIR__ . '/../lib/chord.php';

echo "コード鍵盤\n";
$bad = [];
for ($n = 0; $n < 20; $n++) {
    $qs = chord_make_questions();
    if (array_column($qs, 'kind') !== [...array_fill(0, 5, 'note'), ...array_fill(0, 5, 'chord')]) {
        $bad[] = '内訳';
    }
    $answers = [];
    foreach ($qs as $q) {
        $answer = $q['choices'][$q['correct']] ?? null;
        $answers[$q['kind']][] = $answer;
        if (count(array_unique($q['choices'])) !== 4) {
            $bad[] = '選択肢';
        }
        $ok = $q['kind'] === 'note'
            ? count($q['notes']) === 1 && $q['notes'][0] >= 60 && $q['notes'][0] <= 71 && CHORD_NOTES[$q['notes'][0] % 12] === $answer
            : $q['notes'][0] >= 48 && $q['notes'][0] <= 59
                && array_map(static fn($m) => $m - $q['notes'][0], $q['notes']) === (CHORD_TYPES[$answer] ?? null);
        if (!$ok) {
            $bad[] = '正解の音';
        }
    }
    foreach ($answers as $list) {
        if (count(array_unique($list)) !== 5) {
            $bad[] = '重複出題';
        }
    }
}
check('問題の件数・内訳・選択肢・正解・重複なし', array_values(array_unique($bad)), []);
