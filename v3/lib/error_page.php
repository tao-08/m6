<?php
/**
 * =====================================================================
 *  error_page.php — エラーページの表示
 * =====================================================================
 *  使う所
 *    ・error.php        … Apache が 404 / 403 / 500 などのときに呼ぶ（.htaccess の ErrorDocument）
 *    ・lib/bootstrap.php の error_page() … PHP の中で権限や存在をチェックして止めるとき
 *  bootstrap（DB・セッション）を読まなくても動くようにしてある。
 *  500 のときに DB が落ちていると bootstrap が読めないので、エラーページまで巻き込まれて真っ白にならないように。
 * =====================================================================
 */
declare(strict_types=1);

/**
 * エラーページを出して終わる。
 *   $code   : HTTP ステータス（404 など）
 *   $detail : 見出しに出す文言（空ならステータスごとの標準の文言）。「アルバムが見つかりません」など
 *   $trace  : 「詳細」を押すと開くエラーの中身。管理者のときだけ呼ぶ側（bootstrap）が渡す
 * 画面を開く人（Accept に text/html がある）にはページを、fetch() など JavaScript からの呼び出しには文字だけを返す
 */
function render_error_page(int $code, string $detail = '', string $trace = '', ?string $note = null, string $extraHtml = ''): never
{
    $titles = [
        400 => '不正なリクエスト',
        403 => '権限がありません',
        404 => 'ページが見つかりません',
        405 => '不正なリクエスト',
        500 => 'サーバーエラー',
        502 => '一時的に利用できません',
        503 => '一時的に利用できません',
    ];
    $title = $titles[$code] ?? ($code >= 500 ? $titles[500] : $titles[400]);
    if ($note !== null) {
        $title = 'メンテナンス中'; // メンテナンス画面（lib/maintenance.php）。ブラウザのタブの題も同じにする
    }
    $headline = $detail !== '' ? $detail : $title;

    if (!headers_sent()) {
        http_response_code($code);
        header('Cache-Control: private, no-store');
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: SAMEORIGIN'); // シャッフル再生の外枠（player.php）の中でもエラーの画面を出す
        header('X-Robots-Tag: noindex, nofollow');
    }

    if (!str_contains((string)($_SERVER['HTTP_ACCEPT'] ?? ''), 'text/html')) {
        if (!headers_sent()) {
            header('Content-Type: text/plain; charset=utf-8');
        }
        exit($headline);
    }

    if (!headers_sent()) {
        header('Content-Type: text/html; charset=utf-8');
    }
    $e = static fn(string $s): string => htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
    ?>
<!doctype html>
<html lang="ja">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <title><?= $e($title) ?> | AbbeyRoad.online</title>
    <!-- app.css は読まない: ページの置き場所（/ の下かどうか）に関係なく、これ1枚で完結させる -->
    <!-- ライト / ダークは本体と同じ（localStorage の theme。無ければライト。partials/header.php の説明を参照）。描く前に決めて、ちらつかせない -->
    <script>
        (function () {
            var theme = null;
            try { theme = localStorage.getItem('theme'); } catch (e) {}
            document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
        })();
    </script>
    <style>
        :root { --bg: #f6f5f1; --surface: #fff; --border: #e5e2da; --text: #1b1a1f; --muted: #6c6a75; --accent: #d90f0f; color-scheme: light; }
        [data-theme="dark"] { --bg: #0d0d11; --surface: #16161c; --border: #2b2b36; --text: #f1f0f5; --muted: #9b99a6; color-scheme: dark; }
        .err__logo--dark, [data-theme="dark"] .err__logo--light { display: none !important; }
        [data-theme="dark"] .err__logo--dark { display: block !important; }
        .err button { font: inherit; border: 0; cursor: pointer; padding: 10px 28px; border-radius: 999px; background: var(--accent); color: #fff; font-weight: 700; }
        .err button:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
        .err__extra { margin-top: 16px; }
        .err__extra button { background: none; color: var(--muted); border: 1px solid var(--border); font-weight: 400; }
        * { box-sizing: border-box; }
        body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 16px; background: var(--bg); color: var(--text);
               font-family: "Noto Sans JP", "BIZ UDPGothic", "Hiragino Sans", "Yu Gothic", Meiryo, sans-serif; }
        .err { width: 100%; max-width: 420px; text-align: center; background: var(--surface); border: 1px solid var(--border);
               border-radius: 20px; padding: 36px 24px 32px; box-shadow: 0 8px 30px rgba(0, 0, 0, .06); }
        .err img { display: block; margin: 0 auto 24px; height: 40px; width: auto; }
        .err__code { margin: 0; font-size: 64px; font-weight: 900; line-height: 1; color: var(--accent); letter-spacing: .02em; }
        .err__title { margin: 14px 0 28px; font-size: 18px; font-weight: 700; line-height: 1.5; }
        .err__note { margin: -14px 0 28px; color: var(--muted); font-size: 14px; white-space: pre-line; }
        .err__note + .err__note { margin-top: -20px; }
        .err a { display: inline-block; padding: 10px 28px; border-radius: 999px; background: var(--accent); color: #fff; font-weight: 700; text-decoration: none; }
        .err details { margin-top: 24px; text-align: left; }
        .err summary { cursor: pointer; color: var(--muted); font-size: 14px; text-align: center; }
        .err pre { margin: 12px 0 0; padding: 12px; max-height: 50vh; overflow: auto; border: 1px solid var(--border); border-radius: 12px;
                   font-size: 12px; line-height: 1.5; white-space: pre-wrap; word-break: break-all; }
        .err a:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
    </style>
</head>
<body>
    <main class="err">
        <img class="err__logo--light" src="/assets/online.png" alt="AbbeyRoad.online" width="146" height="40">
        <img class="err__logo--dark" src="/assets/logo-dark.png" alt="" width="146" height="40">
        <p class="err__code"><?= (int)$code ?></p>
        <h1 class="err__title"><?= $e($headline) ?></h1>
<?php if ($note !== null): /* メンテナンス中: $note は終了予定（無ければ ''）。戻っても同じ画面なので、再読み込みにする */ ?>
<?php foreach (array_filter(explode("\n", $note)) as $line): ?>
        <p class="err__note"><?= $e($line) ?></p>
<?php endforeach; ?>
        <a href="/" onclick="location.reload(); return false;">再読み込み</a>
<?php else: ?>
        <!-- 前のページが無い（URL を直接開いた）ときはトップへ -->
        <a href="/" onclick="if (history.length > 1) { history.back(); return false; }">戻る</a>
<?php endif; ?>
<?php if ($extraHtml !== ''): /* 呼ぶ側が作った HTML（メンテナンス中の「管理者に戻る」フォーム）。ユーザーの入力は入れない */ ?>
        <div class="err__extra"><?= $extraHtml ?></div>
<?php endif; ?>
<?php if ($trace !== ''): ?>
        <details>
            <summary>詳細</summary>
            <pre><?= $e($trace) ?></pre>
        </details>
<?php endif; ?>
    </main>
</body>
</html>
<?php
    exit;
}
