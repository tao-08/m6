# Cloudflare の TURN の鍵を、本番の config.php に入れる（スプラッシュトゥーンの通信対戦の中継）
#   powershell -NoProfile -File scripts/set_turn_key.ps1
# 鍵は画面に出さず、手元にも保存しない。ほかの設定が1つでも変わるときは書き換えない。入れ直すときも同じ手順
$ErrorActionPreference = 'Stop'
$id = (Read-Host 'Key ID').Trim()
$secure = Read-Host 'Secret' -AsSecureString
$secret = (New-Object System.Net.NetworkCredential('', $secure)).Password.Trim()
if ($id -notmatch '^[0-9A-Za-z_-]{8,128}$' -or $secret -notmatch '^[0-9A-Za-z._~+/=-]{16,512}$') { Write-Host '形が正しくありません。もう一度コピーしてください'; exit 1 }

# ここから下は本番で動く PHP。文字化けを避けるため ASCII だけで書く
$php = @'
<?php
[$id, $secret] = ['__ID__', '__SECRET__'];
$old = require 'config.php';
$src = file_get_contents('config.php');
$block = "'turn' => ['key_id' => '$id', 'secret' => '$secret'],";
$new = isset($old['common']['turn'])
    ? preg_replace("/'turn' => \[[^\]]*\],/", $block, $src, 1)
    : preg_replace("/^( *)'debug' *=>/m", "$1$block\n$0", $src, 1);
$tmp = 'config.new.php';
file_put_contents($tmp, '');
chmod($tmp, 0600);
file_put_contents($tmp, $new);
try { $got = require $tmp; } catch (Throwable) { $got = null; }
$want = $old;
$want['common']['turn'] = ['key_id' => $id, 'secret' => $secret];
if ($got != $want) { unlink($tmp); echo "NG\n"; exit(1); }
rename($tmp, 'config.php');
if (function_exists('opcache_reset')) { opcache_reset(); }
$ch = curl_init("https://rtc.live.cloudflare.com/v1/turn/keys/$id/credentials/generate-ice-servers");
curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => '{"ttl":60}', CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10,
    CURLOPT_HTTPHEADER => ["Authorization: Bearer $secret", 'Content-Type: application/json']]);
curl_exec($ch);
echo 'SAVED ', curl_getinfo($ch, CURLINFO_RESPONSE_CODE), "\n";
'@
$out = $php.Replace('__ID__', $id).Replace('__SECRET__', $secret) | ssh -i "$HOME\.ssh\core_abbey" tao@m48.coreserver.jp 'cd public_html/abbeyroad.online && php85cli'
if ("$out" -match 'SAVED 201') { Write-Host '鍵を入れました。Cloudflare でも使えることを確かめました' }
elseif ("$out" -match 'SAVED') { Write-Host "鍵は入れましたが、Cloudflare に断られました（$out）。鍵をコピーし直して、もう一度実行してください" }
else { Write-Host '入れられませんでした。config.php は変えていません' }
