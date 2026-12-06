<?php
/**
 * 自動保存（form[data-autoform]。assets/app_form.js の setupAutoform）のサーバー側の部品。
 *
 *   JS は通常の POST に X-Autosave: 1 を付けて送る。サーバーは保存したあと、
 *   flash() + redirect() の代わりに autosave_done() で画面を移動せず 204 を返す。
 *   失敗は autosave_fail() で 422 + {"error": "文"}。JS がトーストに出す。
 *
 *   使い方（PHP 側の例: account.php）
 *     if (autosave_requested($_SERVER)) { autosave_done(); }   // 保存の直後
 *     flash('…'); redirect('…');                                 // 通常の送信（JS が動かないとき）
 */
declare(strict_types=1);

/** この POST は自動保存か（JS が X-Autosave ヘッダーを付けて送ったもの） */
function autosave_requested(array $server): bool
{
    return ($server['HTTP_X_AUTOSAVE'] ?? '') === '1';
}

/** 保存できたので、画面を移動せず 204 を返して終わる */
function autosave_done(): never
{
    http_response_code(204);
    exit;
}

/** 保存できなかったので 422 とメッセージ（固定の文だけ。JS が textContent 相当で出す）を返して終わる */
function autosave_fail(string $message): never
{
    http_response_code(422);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}
