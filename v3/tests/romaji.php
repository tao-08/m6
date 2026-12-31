<?php
// ふりがなのローマ字（lib/romaji.php）。run.php から読む
declare(strict_types=1);
require_once __DIR__ . '/../lib/romaji.php';
$names = [
    'たおだ けいご' => 'Keigo Taoda', 'たおだけいご' => 'Taodakeigo', 'さとう　ゆうき' => 'Yuki Sato', 'いのうえ ようこ' => 'Yoko Inoue', 'おおの しょうた' => 'Shota Ono',
    'せのお じゅん' => 'Jun Senoo', 'なんば しんいち' => 'Shinichi Namba', 'ほんま はっとり' => 'Hattori Homma', 'えっちゅう りょう' => 'Ryo Etchu', 'タナカ ジョージ' => 'Joji Tanaka',
    'ｽｽﾞｷ ｱﾝﾅ' => 'Anna Suzuki', 'まつうら ふうか' => 'Fuka Matsuura', 'たけのうち こうし' => 'Koshi Takenouchi', 'おおうち ゆうみ' => 'Yumi Ouchi', '' => '', '<b>' => 'B', '山田' => '',
];
check('ふりがなのローマ字', array_map('romaji_name', array_map('strval', array_keys($names))), array_values($names));
check('ふりがなのローマ字: 未登録は空', romaji_name(null), '');
