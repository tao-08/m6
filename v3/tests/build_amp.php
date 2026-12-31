<?php
/* assets/instrument_amp.c を WebAssembly にして、instrument_amp.js の CORE に書き込む。clang と wasm-ld が要る。
 *   php v3/tests/build_amp.php          作り直す
 * 行頭の印は、C のファイルの指紋。tests/instrument_amp.test.mjs が、直し忘れを確かめる */
$dir = __DIR__ . '/../assets';
$out = tempnam(sys_get_temp_dir(), 'amp');
$flags = '--target=wasm32 -O3 -ffast-math -fno-builtin -nostdlib -Wl,--no-entry -Wl,--import-memory -Wl,-z,stack-size=16384 -Wl,--strip-debug -Wl,--export=__heap_base';
passthru("clang $flags -o " . escapeshellarg($out) . ' ' . escapeshellarg("$dir/instrument_amp.c"), $code);
if ($code !== 0) exit($code);
$js = file_get_contents("$dir/instrument_amp.js");
$mark = substr(hash_file('sha256', "$dir/instrument_amp.c"), 0, 16);
$js = preg_replace('~/\*CORE.*?\*/const CORE = \'[^\']*\';/\*END\*/~', "/*CORE $mark*/const CORE = '" . base64_encode(file_get_contents($out)) . "';/*END*/", $js, 1, $count);
unlink($out);
if ($count !== 1) { fwrite(STDERR, "CORE の行が見つからない\n"); exit(1); }
file_put_contents("$dir/instrument_amp.js", $js);
echo "CORE $mark\n";
