<?php
/**
 * =====================================================================
 *  api_sort_order.php — ドラッグで並べ替えた順を保存する API（JSON を返す）
 * =====================================================================
 *  <tbody data-sort-save="role"> の並べ替えから、JavaScript（assets/app_sortable.js の setupSortSave）が離したときに fetch() で呼ぶ。
 *
 *  リクエスト（POST, JSON）:  {"kind": "role", "ids": [3, 1, 2]}     ← 上から順の id
 *  レスポンス（JSON）:        {"ok": true}
 *  エラー                  :  {"error": "..."}（400 / 409）
 *
 *  kind は下の対応表にあるものだけ（テーブル名・列名が SQL に入るので、送られてきた文字は使わない）。
 *  開いている画面と行が違うとき（別の人が足した・消した）は 409 で、何も変えない。
 *  管理者だけ使える。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/repository.php';

header('Content-Type: application/json; charset=utf-8');

api_user('is_admin', '管理者のみ使えます');

// kind => [テーブル, 主キーの列]
const SORT_KINDS = [
    'role'  => ['role', 'role_id'],
    'venue' => ['venue', 'venue_id'],
    'instrument' => ['instrument', 'instrument_id'],
];

$body = api_body();
$kind = is_array($body) && is_string($body['kind'] ?? null) ? $body['kind'] : '';
$ids = is_array($body) && is_array($body['ids'] ?? null) ? $body['ids'] : [];
if (!isset(SORT_KINDS[$kind]) || !$ids) {
    fail(400, '並び順を保存できませんでした');
}
[$table, $idCol] = SORT_KINDS[$kind];
require_once __DIR__ . '/lib/history.php';
// 並べ替えは全行の並び順が変わるので、全行の変更前を残す（行だけ。付いているものは持たない）。順が同じなら記録しない
$current = db()->query("SELECT $idCol FROM $table ORDER BY sort_order, $idCol")->fetchAll(PDO::FETCH_COLUMN);
if (array_map('intval', $current) !== array_map('intval', $ids)) {
    $op = change_master_begin(db(), $kind, CHANGE_MASTERS[$kind]['name'] . 'の並び順を変更', [], true, true);
}
if (!set_sort_order(db(), $table, $idCol, $ids)) {
    if (isset($op)) {
        db()->prepare('DELETE FROM change_op WHERE op_id = ?')->execute([$op]); // 保存できなかったので、記録も消す
    }
    fail(409, 'ほかの場所で変更されました。ページを開き直してください');
}
api_ok(['ok' => true]);
