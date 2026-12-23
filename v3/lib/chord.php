<?php
/**
 * =====================================================================
 *  lib/chord.php — コード鍵盤（chord.php）の「音当て」の出題
 * =====================================================================
 *  10 問。前半 5 問は単音（基準のドのあとに鳴る音を当てる）、後半 5 問はコードの種類を当てる。
 *  コード名の判定（鍵盤モード）は assets/chord.js だけにある。点数は lib/intro.php の intro_points。
 * =====================================================================
 */
declare(strict_types=1);

const CHORD_QUESTIONS = 10;
const CHORD_SECONDS   = 10;  // 1 問の制限時間（秒。assets/chord.js の SECONDS と同じ）
const CHORD_LEAD      = 1.0; // 単音の問で、基準のドを聞かせる時間（秒。assets/chord.js の LEAD と同じ）
const CHORD_NOTES     = ['C', 'C#', 'D', 'E♭', 'E', 'F', 'F#', 'G', 'A♭', 'A', 'B♭', 'B'];
const CHORD_TYPES     = [ // 種類 => 根音からの半音
    'メジャー' => [0, 4, 7], 'マイナー' => [0, 3, 7], '7' => [0, 4, 7, 10], 'maj7' => [0, 4, 7, 11],
    'm7' => [0, 3, 7, 10], 'sus4' => [0, 5, 7], 'dim' => [0, 3, 6], 'aug' => [0, 4, 8],
];

/** 正解 + 残りから選んだダミー 3 つを混ぜる。[選択肢 4 つ, 正解の位置] */
function chord_choices(string $answer, array $all): array
{
    $rest = array_values(array_diff($all, [$answer]));
    shuffle($rest);
    $choices = [$answer, ...array_slice($rest, 0, 3)];
    shuffle($choices);
    return [$choices, (int)array_search($answer, $choices, true)];
}

/** 1 ラウンド分の問題。[['kind' => 'note'|'chord', 'notes' => [MIDI…], 'choices' => [4つ], 'correct' => 0〜3], …] */
function chord_make_questions(): array
{
    $out = [];
    $half = intdiv(CHORD_QUESTIONS, 2);

    $pcs = range(0, 11);
    shuffle($pcs); // 先頭から使うので、同じ音は出ない
    foreach (array_slice($pcs, 0, $half) as $pc) {
        [$choices, $correct] = chord_choices(CHORD_NOTES[$pc], CHORD_NOTES);
        $out[] = ['kind' => 'note', 'notes' => [60 + $pc], 'choices' => $choices, 'correct' => $correct];
    }

    // 数字の '7' はキーにすると int になるので、文字列に戻す
    $types = array_map('strval', array_keys(CHORD_TYPES));
    $order = $types;
    shuffle($order);
    foreach (array_slice($order, 0, $half) as $type) {
        $root = random_int(48, 59);
        [$choices, $correct] = chord_choices($type, $types);
        $out[] = ['kind' => 'chord', 'notes' => array_map(static fn($i) => $root + $i, CHORD_TYPES[$type]), 'choices' => $choices, 'correct' => $correct];
    }
    return $out;
}
