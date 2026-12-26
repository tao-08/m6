<?php
/**
 * lib/cpu_match.php — CPU 戦の結果と強さの感想。api_cpu_match.php が受け付けて、admin_cpu.php が数える。
 * 結果は画面が知らせる（記録を競うものではないので、確かめない）。
 */
declare(strict_types=1);

// ゲーム => [名前, [強さ => 表示名]]。大富豪の CPU に強さはない
const CPU_GAMES = [
    'reversi' => ['リバーシ', ['1' => 'よわい', '2' => 'ふつう', '3' => 'つよい', '4' => 'さいきょう']],
    'billiards' => ['ビリヤード', ['1' => 'よわい', '2' => 'ふつう', '3' => 'つよい']],
    'daifugo' => ['大富豪', ['' => '-']],
    'gakkiya' => ['楽器屋バイト', ['easy' => 'よわい', 'normal' => 'ふつう', 'hard' => 'つよい']],
    'toon'    => ['スプラッシュトゥーン', ['easy' => 'よわい', 'normal' => 'ふつう', 'hard' => 'つよい', 'max' => 'さいきょう']],
];
const CPU_RATINGS = [1 => 'よわすぎ', 2 => 'よわい', 3 => 'ちょうどいい', 4 => 'つよい', 5 => 'つよすぎ'];
const CPU_RESULTS = ['win', 'lose', 'draw'];

/** 受け付ける試合か */
function cpu_match_valid(mixed $game, mixed $level, mixed $result, mixed $detail): bool
{
    return is_string($game) && is_string($level) && isset(CPU_GAMES[$game][1][$level])
        && in_array($result, CPU_RESULTS, true) && is_string($detail) && mb_strlen($detail) <= 30;
}
