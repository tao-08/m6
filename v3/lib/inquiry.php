<?php
/**
 * 問い合わせの保存とメール通知（contact.php・contact_guest.php・api_face.php で共通）
 */

const CONTACT_PER_HOUR = 5; // ログインしている人が1時間に送れる数（どの画面から送っても合わせて数える）

/** 1行の入力。前後の空白を除いて1〜$max文字。改行などの制御文字は断る。だめなら null */
function inquiry_line(mixed $in, int $max): ?string
{
    if (!is_string($in) || !mb_check_encoding($in, 'UTF-8')) {
        return null;
    }
    $text = (string)preg_replace('/\A[\s\x{3000}]+|[\s\x{3000}]+\z/u', '', $in);
    return $text === '' || mb_strlen($text) > $max || preg_match('/\p{Cc}/u', $text) ? null : $text;
}

/**
 * ログインしている人の問い合わせを保存して、管理者にメールする。送りすぎなら保存せず false。
 *   $user は require_login() / api_user() の戻り値。匿名なら user_id を残さない。
 *   メールを送れなくても、保存できていれば true
 */
function inquiry_send(PDO $pdo, array $user, string $category, string $body, bool $anonymous): bool
{
    // 1時間より前のものは捨ててから数える。名前を出して送った分は DB でも数える（ログアウトでセッションを消されても効くように）
    $recent = array_filter($_SESSION['contact_sent'] ?? [], fn($t) => $t > time() - 3600);
    $st = $pdo->prepare('SELECT COUNT(*) FROM inquiry WHERE user_id = ? AND created_at > NOW() - INTERVAL 1 HOUR');
    $st->execute([$user['user_id']]);
    if (max(count($recent), (int)$st->fetchColumn()) >= CONTACT_PER_HOUR) {
        return false;
    }
    $pdo->prepare('INSERT INTO inquiry (user_id, category, body) VALUES (?, ?, ?)')
        ->execute([$anonymous ? null : $user['user_id'], $category, $body]);
    $inquiryId = (int)$pdo->lastInsertId();
    $recent[] = time();
    $_SESSION['contact_sent'] = array_values($recent);

    $sender = $anonymous ? '匿名' : "{$user['name']}（ログインID: {$user['login_id']}）";
    if (send_inquiry_mail($pdo, $sender, $category, $body)) {
        $pdo->prepare('UPDATE inquiry SET mailed = 1 WHERE inquiry_id = ?')->execute([$inquiryId]);
    }
    return true;
}

/**
 * 通知先を登録している管理者全員にメールを送る。1人以上に送れたら true
 *   件名・差出人は固定の文字だけで作る（ユーザーの入力をヘッダーに入れると、改行を混ぜて
 *   宛先を勝手に足される「メールヘッダーインジェクション」ができてしまう）。入力は本文にだけ入れる
 *   $sender は本文に書く送信元の表記（匿名なら '匿名'）
 */
function send_inquiry_mail(PDO $pdo, string $sender, string $category, string $body): bool
{
    return send_admin_mail($pdo, '【AbbeyRoad.online】問い合わせ・要望が届きました', "種類: {$category}\n"
        . "送信元: {$sender}\n"
        . '日時: ' . date('Y-m-d H:i') . "\n\n"
        . $body . "\n");
}

/** 通知先を登録している管理者全員に送る。$subject は固定の文字だけにする（上のヘッダーインジェクション）。1人以上に送れたら true */
function send_admin_mail(PDO $pdo, string $subject, string $text): bool
{
    $from = (string)(config('mail_from') ?? '');
    if ($from === '' || filter_var($from, FILTER_VALIDATE_EMAIL) === false) {
        return false;
    }
    $to = $pdo->query('SELECT email FROM user_account WHERE is_admin = 1 AND email IS NOT NULL')->fetchAll(PDO::FETCH_COLUMN);
    if (!$to) {
        return false;
    }

    mb_language('uni'); // UTF-8 で送る
    $sent = false;
    foreach ($to as $addr) {
        // 1人ずつ送る（To に全員並べると、管理者同士のアドレスが見えてしまう）
        // From の「Abbey Road」はメールソフトに出る送信者名。
        // -f で封筒の差出人（Return-Path）も $from にする。付けないとサーバーの内部アドレスになり、SPF が合わずに捨てられやすい
        $sent = @mb_send_mail($addr, $subject, $text, 'From: Abbey Road <' . $from . '>', '-f' . $from) || $sent;
    }
    return $sent;
}
