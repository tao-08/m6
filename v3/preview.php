<?php
/**
 * preview.php — 一般ユーザー表示（管理者のプレビュー）の切り替え
 *   mode=on  … 一般ユーザー表示にしてトップへ（ヘッダーのアカウントメニューの管理者専用メニューから）
 *   mode=off … 管理者に戻して元の画面へ（プレビュー中に全ページの上に出る帯から）
 * 仕組みは lib/bootstrap.php の is_preview() / preview_guard()。
 * GET では切り替えない（<img src="preview?mode=on"> のような仕込みで勝手に切り替わらないように）。POST + CSRF のみ。
 * 切り替えられるのは DB 上で本当に管理者の人だけ（real_admin は require_login が毎回 DB から読む）。
 * プレビュー中の POST は preview_guard が止めるが、このファイルだけは戻れるように通している
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';

if (!is_post()) {
    redirect('./');
}
verify_csrf();
require_login();
if (empty($_SESSION['user']['real_admin'])) {
    error_page(403, '管理者のみ実行できます');
}

if (($_POST['mode'] ?? '') === 'on') {
    $_SESSION['user']['preview'] = true;
    $_SESSION['user']['admin'] = false;
    $_SESSION['user']['executive'] = false;
    redirect('./');
}
unset($_SESSION['user']['preview']);
require_login(); // 管理者・幹部の権限を DB の値に戻す
redirect(preview_back((string)($_POST['back'] ?? '')));
