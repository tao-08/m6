﻿# アビーと Woody の本番の最新バックアップ（GitHub Actions の Backup）をローカル DB に流し込む
#   使い方: powershell -File scripts/pull_db.ps1
# ⚠ ローカル DB（各 config.php の local.db）のテーブルは DROP されて作り直される。添付画像・型紙は同名のものが上書きされる
# Woody のリポジトリは、このリポジトリの隣の woodyDB フォルダを使う
$ErrorActionPreference = 'Stop'
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$root = Split-Path $PSScriptRoot
$woody = Join-Path (Split-Path $root) 'woodyDB'
$gitBin = Join-Path (Split-Path (Split-Path (Get-Command git).Source)) 'usr\bin' # Git 付属の gpg / gzip
$gpg = Join-Path $gitBin 'gpg.exe'
$mysql = 'C:\xampp\mysql\bin\mysql.exe'

function Unlock($src, $dst, $plain, $keyFile) {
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
    if (-not $done) { throw 'gpg が終わりません' }
    if ($p.ExitCode -ne 0) { Remove-Item $keyFile -Force; throw '復号に失敗。合言葉を消したので、もう一度実行して入れ直してください' }
}

# $label: 表示名（小文字がバックアップ名の頭） / $repoDir: git のフォルダ / $appDir: config.php と添付ファイルの場所
function Pull-Site($label, $repoDir, $appDir, $keyFile) {
    Write-Host "== $label"
    $name = $label.ToLower()
    $repo = (git -C $repoDir remote get-url origin) -replace '^.*github\.com[:/]', '' -replace '\.git$', ''

    # ローカル DB の接続情報は config.php から読む（画面に出さない）
    $cfg = php -r '$c = require $argv[1]; $d = $c[''local''][''db'']; preg_match(''~dbname=([^;]+)~'', $d[''dsn''], $m); echo json_encode([''name''=>$m[1],''user''=>$d[''user''],''pass''=>$d[''pass''],''prefix''=>$d[''prefix''] ?? '''']);' "$appDir\config.php" | ConvertFrom-Json

    # 先に Backup を手動で起動して、終わるまで待つ（スケジュール実行は遅れたり飛ばされたりするので）
    $before = [long](gh run list -R $repo --workflow=backup.yml --limit 1 --json databaseId --jq '.[0].databaseId')
    gh workflow run backup.yml -R $repo --ref main
    $id = $null
    for ($i = 0; $i -lt 30 -and -not $id; $i++) {
        Start-Sleep 2
        $runs = gh run list -R $repo --workflow=backup.yml --event=workflow_dispatch --limit 5 --json databaseId | ConvertFrom-Json
        $id = ($runs | Where-Object { $_.databaseId -gt $before } | Select-Object -First 1).databaseId
    }
    if ($id) {
        Write-Host 'バックアップを作成中...'
        gh run watch $id -R $repo --interval 5 --exit-status | Out-Null
        if ($LASTEXITCODE -ne 0) { $id = $null }
    }
    if (-not $id) {
        Write-Host 'バックアップの作成に失敗したので、前回のものを使います'
        $id = gh run list -R $repo --workflow=backup.yml --status=success --limit 1 --json databaseId --jq '.[0].databaseId'
    }
    if (-not $id) { throw '成功したバックアップがありません' }
    $dir = Join-Path $tmp $name
    gh run download $id -R $repo --dir $dir --pattern "$name-*"
    $gpgFile = Get-ChildItem $dir -Recurse -Filter '*.sql.gz.gpg' | Select-Object -First 1
    Write-Host "バックアップ: $($gpgFile.Name)"

    # 合言葉は初回だけ聞いて、この PC のこのユーザーだけが読める形（DPAPI）で保存する。リセットは保存ファイルを消す
    if (Test-Path $keyFile) {
        $pass = Get-Content $keyFile | ConvertTo-SecureString
    } else {
        $pass = Read-Host "$label の BACKUP_PASSPHRASE" -AsSecureString
        $pass | ConvertFrom-SecureString | Set-Content $keyFile
    }
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($pass))
    $gz = Join-Path $dir 'dump.sql.gz'
    Unlock $gpgFile.FullName $gz $plain $keyFile

    # 添付画像・型紙を展開（同名のファイルは上書き。ローカルだけにあるファイルは残る）
    $tarGpg = Get-ChildItem $dir -Recurse -Filter '*.tar.gz.gpg' | Select-Object -First 1
    if ($tarGpg) {
        $tgz = Join-Path $dir 'files.tar.gz'
        Unlock $tarGpg.FullName $tgz $plain $keyFile
        tar -xzf $tgz -C $appDir
        if ($LASTEXITCODE -ne 0) { throw 'ファイルの展開に失敗' }
    } else { Write-Host '（このバックアップにはファイルがありません）' }

    # gzip 展開 → mysql（パスワードは環境変数で渡す）
    $sql = Join-Path $dir 'dump.sql'
    cmd /c "`"$gitBin\gzip.exe`" -dc `"$gz`" > `"$sql`"" # PowerShell の > は文字コードを変えるので cmd で書き出す

    # ローカルで別のサイトと同じ DB に置くときは、表の名前に接頭辞をつける
    if ($cfg.prefix) {
        $prefixed = Join-Path $dir 'prefixed.sql'
        php -d xdebug.mode=off "$repoDir\scripts\prefix_dump.php" $sql $prefixed $cfg.prefix
        if ($LASTEXITCODE -ne 0) { throw '接頭辞の変換に失敗' }
        # 接頭辞が漏れた表があると別のサイトの表を消すので、流す前に止める
        $leak = Select-String -Path $prefixed -Pattern "^(DROP TABLE IF EXISTS|CREATE TABLE|INSERT INTO) ``(?!$($cfg.prefix))" | Select-Object -First 1
        if ($leak) { throw "接頭辞の付いていない表があります（$($leak.LineNumber) 行目）。lib/db_tables.php に足してください" }
        $sql = $prefixed
    }

    $env:MYSQL_PWD = $cfg.pass
    & $mysql -u $cfg.user --default-character-set=utf8mb4 $cfg.name -e "SET autocommit=0; SET unique_checks=0; SET foreign_key_checks=0; source $($sql -replace '\\','/'); COMMIT" # 1行ずつ保存すると遅いので、まとめて1回で保存する
    if ($LASTEXITCODE -ne 0) { throw '取り込みに失敗' }
    $what = if ($tarGpg) { 'と添付画像・型紙' } else { '' }
    Write-Host "完了: $($cfg.name)（$label）$what を本番のバックアップに置き換えました"
}

$tmp = Join-Path $env:TEMP 'abbey_pull_db'
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory $tmp | Out-Null
try {
    Pull-Site 'Abbey' $root "$root\v3" (Join-Path $env:LOCALAPPDATA 'abbey_pull_db.key')
    Pull-Site 'Woody' $woody $woody (Join-Path $env:LOCALAPPDATA 'woody_pull_db.key')
} finally {
    # 復号したダンプは個人情報を含むので、失敗しても残さない
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
