<?php
/* assets/instrument_amp.c と instrument_pedal.c を WebAssembly にして、同じ名前の .js の CORE に書き込む。clang と wasm-ld が要る。
 *   php v3/tests/build_amp.php          C を直した方を作り直す
 * 行頭の印は、C のファイルの指紋。tests/instrument_amp.test.mjs と instrument_pedal.test.mjs が、直し忘れを確かめる */
$dir = __DIR__ . '/../assets';
$common = '--target=wasm32 -O3 -ffast-math -fno-builtin -nostdlib -Wl,--no-entry -Wl,-z,stack-size=16384 -Wl,--strip-debug';
$places = ['M', 'live', 'base', 'g', 'j', 'v', 'p', 'i', 'is', 'vt', 'knee', 'fet', 'pnp', 'm', 'f', 'k', 'devices', 'type', 'look', 'flow', 'turns', 'stuck']; // JS が読み書きする置き場
foreach (['instrument_amp' => '-Wl,--import-memory -Wl,--export=__heap_base', 'instrument_pedal' => '-Wl,--export=' . implode(' -Wl,--export=', $places)] as $name => $flags) {
    $js = file_get_contents("$dir/$name.js");
    $mark = substr(hash_file('sha256', "$dir/$name.c"), 0, 16);
    if (str_contains($js, "/*CORE $mark*/")) { echo "$name は最新\n"; continue; }
    $out = tempnam(sys_get_temp_dir(), 'amp');
    passthru("clang $common $flags -o " . escapeshellarg($out) . ' ' . escapeshellarg("$dir/$name.c"), $code);
    if ($code !== 0) exit($code);
    $js = preg_replace('~/\*CORE.*?\*/const CORE = \'[^\']*\';/\*END\*/~', "/*CORE $mark*/const CORE = '" . base64_encode(file_get_contents($out)) . "';/*END*/", $js, 1, $count);
    unlink($out);
    if ($count !== 1) { fwrite(STDERR, "$name.js の CORE の行が見つからない\n"); exit(1); }
    file_put_contents("$dir/$name.js", $js);
    echo "$name CORE $mark\n";
}
