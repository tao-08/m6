<?php
/**
 * lib/maintenance.php — メンテナンス中の表示
 *   管理者ページ（admin_maintenance.php）で切り替える。設定は app_setting の 'maintenance' に JSON で置く（{"on":true,"until":"2026-12-16 15:00"}）。
 *   中は、管理者以外の全ページをメンテナンス画面（503）にする。ログイン・ログアウト・DB のバックアップ取得は通す。
 *   DB に置くので、バックアップから別のサーバーへ戻しても引き継がれる。lib/bootstrap.php の最後で maintenance_gate() を呼ぶ
 */
declare(strict_types=1);

const MAINTENANCE_KEY = 'maintenance';
/** メンテナンス中でも開けるページ（管理者がログインできるように／バックアップを取れるように） */
const MAINTENANCE_OPEN = ['login.php', 'logout.php', 'backup_dump.php', 'preview.php']; // preview.php: 一般ユーザー表示から管理者に戻る

/** メッセージの最大文字数（app_setting.setting_value が VARCHAR(255) なので、JSON に収まる長さ。日本語は \u エスケープしないので 1 文字 3 バイト） */
const MAINTENANCE_MESSAGE_MAX = 60;

/** @return array{on: bool, until: string, message: string} until は 'Y-m-d H:i'。無ければ '' */
function maintenance_state(): array
{
    static $cache = null; // 1 回のアクセスで、止める判定とヘッダーの帯が続けて読むので覚えておく
    if ($cache !== null) {
        return $cache;
    }
    $state = ['on' => false, 'until' => '', 'message' => ''];
    try {
        $st = db()->prepare('SELECT setting_value FROM app_setting WHERE setting_key = ?');
        $st->execute([MAINTENANCE_KEY]);
        $json = json_decode((string)$st->fetchColumn(), true);
        if (is_array($json)) {
            $state = ['on' => !empty($json['on']), 'until' => (string)($json['until'] ?? ''), 'message' => (string)($json['message'] ?? '')];
        }
    } catch (Throwable $e) {
        // app_setting が読めないときは、メンテナンスにしない（サイトごと閉じてしまわないように）
    }
    return $cache = $state;
}

function maintenance_set(bool $on, string $until, string $message, int $userId): void
{
    db()->prepare('INSERT INTO app_setting (setting_key, setting_value, updated_by) VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)')
        ->execute([MAINTENANCE_KEY, json_encode(['on' => $on, 'until' => $until, 'message' => $message], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $userId]);
}

/** <input type="datetime-local"> の値（2026-12-16T15:00）を 'Y-m-d H:i' にする。空は ''、日時でなければ null */
function maintenance_parse_until(string $input): ?string
{
    if ($input === '') {
        return '';
    }
    $dt = DateTime::createFromFormat('!Y-m-d\TH:i', $input);
    return $dt !== false && $dt->format('Y-m-d\TH:i') === $input ? $dt->format('Y-m-d H:i') : null;
}

/** メンテナンス中で、このページを開く人が管理者でなければ、メンテナンス画面を出して終わる */
function maintenance_gate(): void
{
    if (PHP_SAPI === 'cli' || in_array(basename((string)($_SERVER['SCRIPT_FILENAME'] ?? '')), MAINTENANCE_OPEN, true)) {
        return;
    }
    $state = maintenance_state();
    if (!$state['on'] || is_admin()) {
        return;
    }
    $until = $state['until'] !== '' ? strtotime($state['until']) : false;
    if ($until !== false && $until > time() && !headers_sent()) {
        header('Retry-After: ' . ($until - time()));
    }
    require_once __DIR__ . '/error_page.php';
    // 管理者が一般ユーザー表示にしているときは、この画面から戻れるようにする（戻るボタンが無いと、管理者に戻れなくなる）
    $back = is_preview()
        ? '<form method="post" action="preview">' . csrf_field() . '<input type="hidden" name="mode" value="off"><button type="submit">管理者に戻る</button></form>'
        : '';
    // 画面に出す補足は 1 行ずつ（メッセージ、終了予定の順）。error_page.php が改行で分けて出す
    $lines = array_filter([$state['message'], $until !== false ? '終了予定 ' . date('n月j日 H:i', $until) : '']);
    render_error_page(503, 'メンテナンス中', '', implode("\n", $lines), $back);
}
