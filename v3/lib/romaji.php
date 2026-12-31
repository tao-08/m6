<?php
// ふりがなをローマ字にする。つづりはパスポートのヘボン式（長音は書かない、b・m・p の前の「ん」は m）
declare(strict_types=1);

const ROMAJI = [
    'あ' => 'a', 'い' => 'i', 'う' => 'u', 'え' => 'e', 'お' => 'o', 'か' => 'ka', 'き' => 'ki', 'く' => 'ku', 'け' => 'ke', 'こ' => 'ko',
    'さ' => 'sa', 'し' => 'shi', 'す' => 'su', 'せ' => 'se', 'そ' => 'so', 'た' => 'ta', 'ち' => 'chi', 'つ' => 'tsu', 'て' => 'te', 'と' => 'to',
    'な' => 'na', 'に' => 'ni', 'ぬ' => 'nu', 'ね' => 'ne', 'の' => 'no', 'は' => 'ha', 'ひ' => 'hi', 'ふ' => 'fu', 'へ' => 'he', 'ほ' => 'ho',
    'ま' => 'ma', 'み' => 'mi', 'む' => 'mu', 'め' => 'me', 'も' => 'mo', 'や' => 'ya', 'ゆ' => 'yu', 'よ' => 'yo',
    'ら' => 'ra', 'り' => 'ri', 'る' => 'ru', 'れ' => 're', 'ろ' => 'ro', 'わ' => 'wa', 'ゐ' => 'i', 'ゑ' => 'e', 'を' => 'o', 'ん' => 'n',
    'が' => 'ga', 'ぎ' => 'gi', 'ぐ' => 'gu', 'げ' => 'ge', 'ご' => 'go', 'ざ' => 'za', 'じ' => 'ji', 'ず' => 'zu', 'ぜ' => 'ze', 'ぞ' => 'zo',
    'だ' => 'da', 'ぢ' => 'ji', 'づ' => 'zu', 'で' => 'de', 'ど' => 'do', 'ば' => 'ba', 'び' => 'bi', 'ぶ' => 'bu', 'べ' => 'be', 'ぼ' => 'bo',
    'ぱ' => 'pa', 'ぴ' => 'pi', 'ぷ' => 'pu', 'ぺ' => 'pe', 'ぽ' => 'po', 'ゔ' => 'bu',
    'ぁ' => 'a', 'ぃ' => 'i', 'ぅ' => 'u', 'ぇ' => 'e', 'ぉ' => 'o', 'ゃ' => 'ya', 'ゅ' => 'yu', 'ょ' => 'yo', 'ゎ' => 'wa', 'ー' => '',
    'しゃ' => 'sha', 'しゅ' => 'shu', 'しょ' => 'sho', 'しぇ' => 'she', 'ちゃ' => 'cha', 'ちゅ' => 'chu', 'ちょ' => 'cho', 'ちぇ' => 'che',
    'じゃ' => 'ja', 'じゅ' => 'ju', 'じょ' => 'jo', 'じぇ' => 'je', 'てぃ' => 'ti', 'でぃ' => 'di',
    'ふぁ' => 'fa', 'ふぃ' => 'fi', 'ふぇ' => 'fe', 'ふぉ' => 'fo',
    'ゔぁ' => 'ba', 'ゔぃ' => 'bi', 'ゔぇ' => 'be', 'ゔぉ' => 'bo',
];

/** 1語を小文字のローマ字にする。英字はそのまま、読めない文字は飛ばす */
function romaji_word(string $kana): string
{
    static $table = null;
    if ($table === null) {
        $table = ROMAJI;
        foreach (['き' => 'k', 'ぎ' => 'g', 'に' => 'n', 'ひ' => 'h', 'び' => 'b', 'ぴ' => 'p', 'み' => 'm', 'り' => 'r'] as $head => $sound) {
            $table += [$head . 'ゃ' => $sound . 'ya', $head . 'ゅ' => $sound . 'yu', $head . 'ょ' => $sound . 'yo'];
        }
    }
    $kana = str_replace('ヴ', 'ゔ', mb_convert_kana($kana, 'KVas'));
    $kana = mb_convert_kana($kana, 'c');
    $out = '';
    $double = false; // 前が「っ」
    for ($i = 0, $n = mb_strlen($kana); $i < $n; $i++) {
        $one = mb_substr($kana, $i, 1);
        if ($one === 'っ') {
            $double = true;
            continue;
        }
        $pair = mb_substr($kana, $i, 2);
        $now = preg_match('/\A[A-Za-z]\z/', $one) ? strtolower($one) : ($table[$one] ?? '');
        if (mb_strlen($pair) === 2 && isset($table[$pair])) {
            $now = $table[$pair];
            $i++;
        }
        // 長音は書かない。語の切れ目の「う」（いのうえ・まつうら・たけのうち・おおうち）と、最後の「お」（せのお）は読むので残す
        $next = mb_substr($kana, $i + 1, 1);
        $before = mb_substr($kana, 0, $i);
        $apart = $next === 'え' || preg_match('/(つ|おお)\z/u', $before) || ($next === 'ち' && str_ends_with($before, 'の'));
        $long = ($one === 'う' && preg_match('/[ou]\z/', $out) && !$apart) || ($one === 'お' && str_ends_with($out, 'o') && $next !== '');
        if ($now === '' || $long) {
            continue;
        }
        if ($double) {
            $now = (str_starts_with($now, 'ch') ? 't' : (preg_match('/\A[aiueo]/', $now) ? '' : $now[0])) . $now;
            $double = false;
        }
        if (preg_match('/\A[bmp]/', $now) && str_ends_with($out, 'n')) {
            $out = substr($out, 0, -1) . 'm';
        }
        $out .= $now;
    }
    return $out;
}

/** 名前のふりがなをローマ字にする。空白で姓と名が分かれていれば、名・姓の順に並べる */
function romaji_name(?string $kana): string
{
    $words = preg_split('/[\s　]+/u', trim((string)$kana), -1, PREG_SPLIT_NO_EMPTY) ?: [];
    return implode(' ', array_filter(array_map(static fn(string $word): string => ucfirst(romaji_word($word)), array_reverse($words)), static fn(string $word): bool => $word !== ''));
}

/** 楽器のラベルに書く、ログイン中の人の名前。メンバーに紐付いていない人と、ふりがなが無い人は空 */
function my_romaji_name(PDO $pdo): string
{
    $id = current_user()['member_id'] ?? null;
    if ($id === null) {
        return '';
    }
    $st = $pdo->prepare('SELECT name_kana FROM member WHERE member_id = ?');
    $st->execute([(int)$id]);
    return romaji_name((string)$st->fetchColumn());
}
