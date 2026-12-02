<?php
/**
 * lib/eat_hours_cron.php — おすすめ飲食店の営業時間を Google から取り直す。cron が1日1回動かす
 *   cron: 0 4 * * * php /…/v3/lib/eat_hours_cron.php        （--dry を付けると、取り直す対象を表示するだけで Google は呼ばない）
 *   対象: 口コミが EAT_HOURS_ACTIVE_DAYS 日以内にあって、最後に取ってから EAT_HOURS_REFRESH_DAYS 日以上たったお店。古い順に最大 EAT_HOURS_BATCH 件
 *   料金: 1件 = Place Details Enterprise の1回。月1,000回まで無料（件数・間隔は lib/eat.php の定数で変える）
 *   お店が見つからない（404）ときは営業時間を消し、取った日時だけ更新する。それ以外の失敗は何も変えず、次の日にもう一度
 *   連続で5回失敗したら止める（キーの制限・上限・請求の問題なので、続けても無駄）
 *   lib/ は .htaccess で外から開けない。念のため、コマンドライン以外では何もしない
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
define('APP_NO_SESSION', true);
require __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/eat.php';

$dry = in_array('--dry', $argv ?? [], true);
$pdo = db();
$st = $pdo->prepare('SELECT p.eat_place_id, p.google_place_id, p.name FROM eat_place p
    WHERE (p.hours_updated_at IS NULL OR p.hours_updated_at < ?)
      AND EXISTS (SELECT 1 FROM eat_review r WHERE r.eat_place_id = p.eat_place_id AND r.updated_at > ?)
    ORDER BY p.hours_updated_at IS NOT NULL, p.hours_updated_at ASC
    LIMIT ' . EAT_HOURS_BATCH); // LIMIT は定数（数値）なので連結してよい
$st->execute([
    date('Y-m-d H:i:s', strtotime('-' . EAT_HOURS_REFRESH_DAYS . ' days')),
    date('Y-m-d H:i:s', strtotime('-' . EAT_HOURS_ACTIVE_DAYS . ' days')),
]);
$targets = $st->fetchAll();
echo count($targets), " 件\n";

$upd = $pdo->prepare('UPDATE eat_place SET hours = ?, hours_updated_at = NOW() WHERE eat_place_id = ?');
$fails = 0;
foreach ($targets as $t) {
    if ($dry) {
        echo '  ', $t['name'], "\n";
        continue;
    }
    if (!eat_hours_reserve($pdo)) {
        echo "今月の上限（" . EAT_HOURS_MONTHLY_LIMIT . "回）に達したので止めました\n";
        break;
    }
    try {
        $upd->execute([eat_place_hours((string)$t['google_place_id']), $t['eat_place_id']]); // 営業時間が無いお店は null（= 消す）
        $fails = 0;
    } catch (RuntimeException $e) {
        if ($e->getCode() === 404) {
            $upd->execute([null, $t['eat_place_id']]);
            $fails = 0;
            continue;
        }
        error_log('eat_hours_cron: ' . $t['eat_place_id'] . ' ' . $e->getMessage());
        if (++$fails >= 5) {
            echo "連続で失敗したので止めました\n";
            exit(1);
        }
    }
}
