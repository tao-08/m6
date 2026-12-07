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
if (!set_sort_order(db(), $table, $idCol, $ids)) {
    fail(409, 'ほかの場所で変更されました。ページを開き直してください');
}
api_ok(['ok' => true]);
