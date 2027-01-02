<?php
/**
 * lib/page_help.php — 右上のメニュー「このページの使い方」の中身を読む
 *   1ページ = lib/help/<ページ名>.php の1ファイル。返す配列:
 *     'title' => 'ライブ一覧',
 *     'all'   => ['見出し' => ['説明', ...], ...],   // ログインした全員
 *     'exec'  => [...],                              // 幹部・管理者にだけ出す（省略可）
 *     'admin' => [...],                              // 管理者にだけ出す（省略可）
 *   ページの機能を変えたら、同じ名前のファイルも直す（書き忘れたページは tests/page_help.php が見つける）
 */
declare(strict_types=1);

/** メニューとモーダルに出す名前。変えるときはここだけ */
const PAGE_HELP_LABEL = 'このページの使い方';

/** このページの説明。無ければ null。$exec / $admin が false の分は入れない */
function page_help(string $page, bool $exec, bool $admin): ?array
{
    if (!preg_match('/^[a-z0-9_]+$/', $page) || !is_file($file = __DIR__ . "/help/$page.php")) {
        return null;
    }
    $help = require $file;
    $sections = [];
    foreach (['all' => true, 'exec' => $exec, 'admin' => $admin] as $key => $can) {
        foreach ($can ? ($help[$key] ?? []) : [] as $heading => $items) {
            $sections[] = [$heading, $items];
        }
    }
    return $sections ? ['title' => $help['title'], 'sections' => $sections] : null; // 出す分が無い人には、メニューに出さない
}
