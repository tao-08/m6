<?php
/**
 * lib/gemini_decision.php — Gemini Decisions API（選択肢の確率だけを返す。出力トークン0・約1秒）で、ライブと原曲の試聴を聴き比べる
 *   gemini_setlist_compare が、生成モデルの聴き比べの前に使う。確定できなければ null を返し、呼び出し側が今までの聴き比べに回す
 *   2026-12 に正例24・負例12で現行と比べた: 正解 21/24（現行は 23/24）、誤って確定 0/12（現行は 1/12）、料金は 1/10 以下、待ちは約1秒
 */
declare(strict_types=1);

require_once __DIR__ . '/gemini_chapters.php'; // gemini_call・gemini_usage_path

/** 音声を聴き分けられたのは decision-2 だけ（decision-1 は同じ曲どうしでも 0.85 しか出なかった） */
const GEMINI_DECISION_MODEL = 'gemini-decision-2';

/** 確定する下限。2026-12 の試験で、正例の外れは 0.2〜0.5、負例の誤選択は 0.76 以下だった。質問の構成を変えたら測り直す（数値がずれる） */
const GEMINI_DECISION_CHOICE = 0.85;
const GEMINI_DECISION_SAME = 0.7;

/**
 * Decision の答え → 合った試聴の番号（0 始まり）。確定できなければ null（どれでもない・自信が足りない）
 * 選んだ試聴の「同じ曲か」も下限を超えたときだけ確定する（二重の条件）
 * @param array $answers レスポンスの answers（'m' = choice、'same1'… = noul）
 */
function gemini_decision_pick(array $answers, int $n): ?int
{
    $m = $answers['m'] ?? null;
    if (!is_array($m) || !preg_match('/^p(\d+)$/', (string)($m['choice'] ?? ''), $x) || (float)($m['confidence'] ?? 0) < GEMINI_DECISION_CHOICE) {
        return null;
    }
    $k = (int)$x[1];
    $same = $answers['same' . $k]['noul'] ?? null;
    return $k >= 1 && $k <= $n && is_numeric($same) && (float)$same >= GEMINI_DECISION_SAME ? $k - 1 : null;
}

/** 使ったトークン数を gemini_usage_log と同じ形で残す（gemini_usage.php が料金を出す） */
function gemini_decision_usage_log(array $usage, string $func): void
{
    $audio = 0;
    foreach ((array)($usage['input_tokens_by_modality'] ?? []) as $d) {
        if (is_array($d) && strtolower((string)($d['modality'] ?? '')) === 'audio') {
            $audio += (int)($d['tokens'] ?? 0);
        }
    }
    $line = json_encode(['t' => time(), 'f' => $func, 'm' => GEMINI_DECISION_MODEL, 'x' => 0, 'g' => 0,
        'a' => $audio, 'p' => (int)($usage['total_input_tokens'] ?? 0) - $audio, 'o' => 0, 'th' => 0]);
    @file_put_contents(gemini_usage_path(), $line . "\n", FILE_APPEND | LOCK_EX); // 残せなくても解析は続ける
}

/**
 * ライブ（MP3）と試聴（AAC）のファイルを聴き比べさせる。合った試聴の番号（0 始まり）。確定できない・失敗したら null
 * @param string[] $previewFiles 試聴のファイル（2〜3曲）
 */
function gemini_decision_compare(string $liveFile, array $previewFiles, string $key): ?int
{
    $live = @file_get_contents($liveFile);
    $blocks = [['type' => 'text', 'text' => 'ライブ演奏の音声:'], ['type' => 'audio', 'data' => base64_encode((string)$live), 'mime_type' => 'audio/mpeg']];
    $crit = [];
    $q = [];
    foreach (array_values($previewFiles) as $i => $f) {
        $b = @file_get_contents($f);
        if ($live === false || $b === false || $b === '') {
            return null;
        }
        $blocks[] = ['type' => 'text', 'text' => '原曲の試聴' . ($i + 1) . ':'];
        $blocks[] = ['type' => 'audio', 'data' => base64_encode($b), 'mime_type' => 'audio/aac'];
        $crit['p' . ($i + 1)] = '原曲の試聴' . ($i + 1);
        $q['same' . ($i + 1)] = ['type' => 'noul', 'instructions' => 'ライブ演奏は、原曲の試聴' . ($i + 1) . 'と同じ曲か。メロディ・コード進行・リズム・構成・歌詞で比べる。'];
    }
    $crit['other'] = 'どの試聴とも違う曲';
    $q['m'] = ['type' => 'choice', 'instructions' => 'ライブ演奏と同じ曲の原曲は、どの試聴か。メロディ・コード進行・リズム・構成・歌詞で比べる。', 'criteria' => $crit];
    $opts = [CURLOPT_POST => true, CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
        CURLOPT_POSTFIELDS => json_encode(['model' => GEMINI_DECISION_MODEL, 'input' => $blocks, 'questions' => $q], JSON_UNESCAPED_UNICODE)];
    for ($try = 0; $try < 2; $try++) { // 1回だけやり直す
        $res = gemini_call('https://generativelanguage.googleapis.com/v1beta/decisions', $key, $opts, 60);
        if (($res[0] ?? 0) === 200) {
            $j = json_decode($res[2], true);
            if (is_array($j['usage'] ?? null)) {
                gemini_decision_usage_log($j['usage'], 'gemini_setlist_compare');
            }
            return is_array($j['answers'] ?? null) ? gemini_decision_pick($j['answers'], count($previewFiles)) : null;
        }
    }
    return null;
}
