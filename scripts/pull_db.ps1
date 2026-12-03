# 本番の最新バックアップ（GitHub Actions の Backup）をローカル DB に流し込む
#   使い方: powershell -File scripts/pull_db.ps1
# ⚠ ローカル DB（config.php の local.db）のテーブルは DROP されて作り直される。v3/ の添付画像・型紙は同名のものが上書きされる
$ErrorActionPreference = 'Stop'
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$root = Split-Path $PSScriptRoot
$tmp = Join-Path $env:TEMP 'abbey_pull_db'
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory $tmp | Out-Null

# ローカル DB の接続情報は config.php から読む（画面に出さない）
$cfg = php -r '$c = require $argv[1]; $d = $c[''local''][''db'']; preg_match(''~dbname=([^;]+)~'', $d[''dsn''], $m); echo json_encode([''name''=>$m[1],''user''=>$d[''user''],''pass''=>$d[''pass'']]);' "$root\v3\config.php" | ConvertFrom-Json

# 先に Backup を手動で起動して、終わるまで待つ（スケジュール実行は遅れたり飛ばされたりするので）
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$before = [long](gh run list --workflow=backup.yml --limit 1 --json databaseId --jq '.[0].databaseId')
gh workflow run backup.yml --ref main
$id = $null
for ($i = 0; $i -lt 30 -and -not $id; $i++) {
    Start-Sleep 2
    $runs = gh run list --workflow=backup.yml --event=workflow_dispatch --limit 5 --json databaseId | ConvertFrom-Json
    $id = ($runs | Where-Object { $_.databaseId -gt $before } | Select-Object -First 1).databaseId
}
if ($id) {
    Write-Host 'バックアップを作成中...'
    gh run watch $id --interval 5 --exit-status | Out-Null
    if ($LASTEXITCODE -ne 0) { $id = $null }
}
if (-not $id) {
    Write-Host 'バックアップの作成に失敗したので、前回のものを使います'
    $id = gh run list --workflow=backup.yml --status=success --limit 1 --json databaseId --jq '.[0].databaseId'
}
if (-not $id) { Write-Host '成功したバックアップがありません'; exit 1 }
gh run download $id --dir $tmp --pattern 'abbey-*'
$gpgFile = Get-ChildItem $tmp -Recurse -Filter '*.sql.gz.gpg' | Select-Object -First 1
Write-Host "バックアップ: $($gpgFile.Name)"

# 合言葉は初回だけ聞いて、この PC のこのユーザーだけが読める形（DPAPI）で保存する。リセットは保存ファイルを消す
$keyFile = Join-Path $env:LOCALAPPDATA 'abbey_pull_db.key'
if (Test-Path $keyFile) {
    $pass = Get-Content $keyFile | ConvertTo-SecureString
} else {
    $pass = Read-Host 'BACKUP_PASSPHRASE' -AsSecureString
    $pass | ConvertFrom-SecureString | Set-Content $keyFile
}
$plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($pass))
$gitBin = Join-Path (Split-Path (Split-Path (Get-Command git).Source)) 'usr\bin' # Git 付属の gpg / gzip
$gpg = Join-Path $gitBin 'gpg.exe'
function Unlock($src, $dst) {
    # 合言葉は改行なしのファイルで渡す（パイプだと PowerShell が \r\n を足し、Actions の printf '%s' と合わなくなる）
    $pf = Join-Path $tmp 'pp'
    [IO.File]::WriteAllText($pf, $plain)
    # 標準入力は閉じて渡す（対話ターミナルで gpg が終わらないことがあった）。60秒で打ち切る
    # Start-Process は ExitCode が空になることがあるので Process を直接使う
    $psi = New-Object Diagnostics.ProcessStartInfo $gpg
    $psi.Arguments = "--batch --yes --pinentry-mode loopback --passphrase-file `"$pf`" -d -o `"$dst`" `"$src`""
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardError = $true
    $p = [Diagnostics.Process]::Start($psi)
    $p.StandardInput.Close()
    $done = $p.WaitForExit(60000)
    if (-not $done) { $p.Kill() }
    Remove-Item $pf -Force
    if (-not $done) { Write-Host 'gpg が終わりません'; exit 1 }
    if ($p.ExitCode -ne 0) { Remove-Item $keyFile -Force; Write-Host '復号に失敗。合言葉を消したので、もう一度実行して入れ直してください'; exit 1 }
}
$gz = Join-Path $tmp 'dump.sql.gz'
Unlock $gpgFile.FullName $gz

# 添付画像・型紙は v3/ に展開（同名のファイルは上書き。ローカルだけにあるファイルは残る）
$tarGpg = Get-ChildItem $tmp -Recurse -Filter '*.tar.gz.gpg' | Select-Object -First 1
if ($tarGpg) {
    $tgz = Join-Path $tmp 'files.tar.gz'
    Unlock $tarGpg.FullName $tgz
    tar -xzf $tgz -C "$root\v3"
    if ($LASTEXITCODE -ne 0) { Write-Host 'ファイルの展開に失敗'; exit 1 }
} else { Write-Host '（このバックアップにはファイルがありません）' }

# gzip 展開 → mysql（パスワードは環境変数で渡す）
$env:MYSQL_PWD = $cfg.pass
$mysql = 'C:\xampp\mysql\bin\mysql.exe'
$sql = Join-Path $tmp 'dump.sql'
cmd /c "`"$gitBin\gzip.exe`" -dc `"$gz`" > `"$sql`"" # PowerShell の > は文字コードを変えるので cmd で書き出す
& $mysql -u $cfg.user --default-character-set=utf8mb4 $cfg.name -e "SET autocommit=0; SET unique_checks=0; SET foreign_key_checks=0; source $($sql -replace '\\','/'); COMMIT" # 1行ずつ保存すると遅いので、まとめて1回で保存する
if ($LASTEXITCODE -ne 0) { Write-Host '取り込みに失敗'; exit 1 }
Remove-Item $tmp -Recurse -Force
$what = if ($tarGpg) { 'と添付画像・型紙' } else { '' }
Write-Host "完了: $($cfg.name)$what を本番のバックアップに置き換えました"
