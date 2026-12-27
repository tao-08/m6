<?php
/**
 * =====================================================================
 *  api_face.php — アビーコレクション（face.php）の API（JSON を返す）
 * =====================================================================
 *  リクエスト（POST, JSON。CSRF は X-CSRF-Token ヘッダー）: {"action": "...", ...}
 *    rooms   {}                                     … 部屋に出る人の一覧（公開の顔だけ）
 *    faces   {ids: [...]}                           … 顔の中身。見えないものは返さない
 *    face    {id}                                   … 顔を1つ。無い・見えないは 404
 *    versions {member か name, offset}              … その人の版（公開だけ）
 *    mine    {offset, q}                            … 自分が作った顔（非公開も）。q は名前かニックネーム
 *    secret  {}                                     … シークレットルームの顔の番号
 *    save    {id?, member? / name?, nickname, parts, private} … id が無ければ新しく作る。上書きは作った人だけ（だれの顔かは変えない）
 *    privacy {id, private}                          … 公開と非公開の切り替え（作った人だけ）
 *    delete  {id}                                   … 作った人。公開の顔は、描かれた本人と管理者も
 *    request {text}                                 … 好きなもののリクエスト（問い合わせに入る）
 *  非公開の顔は作った人のほかには「無い」と同じ返事（404）にする。
 *  エラー: {"error": "..."}（400 / 401 / 403 / 404 / 405 / 409 / 429 / 500 / 503）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/api.php';
require_once __DIR__ . '/lib/face.php';
require_once __DIR__ . '/lib/inquiry.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store'); // 非公開の顔を端末に残さない

$user = api_user();
$userId = (int)$user['user_id'];
$memberId = empty($user['member_id']) ? null : (int)$user['member_id'];

$body = api_body();
if (!is_array($body)) {
    fail(400, '送信内容が正しくありません');
}
$pdo = db();

/** 正の整数だけを受け取る */
$int = static function (mixed $v): int {
    if (!is_int($v) || $v < 1 || $v > 4294967295) {
        fail(400, '送信内容が正しくありません');
    }
    return $v;
};
$flag = static function (mixed $v): bool {
    if (!is_bool($v)) {
        fail(400, '送信内容が正しくありません');
    }
    return $v;
};
$offset = static function (mixed $v): int {
    if (!is_int($v) || $v < 0 || $v > 1000000) {
        fail(400, '送信内容が正しくありません');
    }
    return $v;
};
/** 見える顔を取り出す。無ければ 404 */
$find = static function (mixed $id) use ($pdo, $userId, $int): array {
    return face_find($pdo, $userId, $int($id)) ?? fail(404, '見つかりません');
};

try {
    switch ($body['action'] ?? null) {
        case 'rooms':
            $st = $pdo->prepare('SELECT 1 FROM face WHERE user_id = ? AND is_private = 1 LIMIT 1');
            $st->execute([$userId]);
            api_ok(['date' => date('Y-m-d'), 'secret' => (bool)$st->fetchColumn()] + face_index($pdo));

        case 'faces':
            $ids = $body['ids'] ?? null;
            if (!is_array($ids) || !array_is_list($ids) || count($ids) > FACE_FETCH_MAX) {
                fail(400, '送信内容が正しくありません');
            }
            if ($ids === []) {
                api_ok(['faces' => []]);
            }
            $ids = array_map($int, $ids);
            api_ok(['faces' => face_rows($pdo, $userId, 'f.face_id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')', $ids)]);

        case 'face':
            api_ok(['face' => $find($body['id'] ?? null)]);

        case 'versions':
            if (isset($body['member'])) {
                $where = 'f.is_private = 0 AND f.member_id = ?';
                $params = [$int($body['member'])];
            } else {
                $where = 'f.is_private = 0 AND f.name = ?';
                $params = [face_name_clean($body['name'] ?? null) ?? fail(400, '送信内容が正しくありません')];
            }
            api_ok(['faces' => face_rows($pdo, $userId, $where, $params, 'f.face_id DESC', FACE_PAGE, $offset($body['offset'] ?? 0)),
                'total' => face_count($pdo, $userId, $where, $params)]);

        case 'mine':
            $where = 'f.user_id = ?';
            $params = [$userId];
            $q = $body['q'] ?? '';
            if (!is_string($q) || !mb_check_encoding($q, 'UTF-8') || mb_strlen($q) > 50) {
                fail(400, '送信内容が正しくありません');
            }
            $q = trim($q);
            if ($q !== '') {
                $like = '%' . addcslashes($q, '%_\\') . '%';
                $where .= ' AND (m.name LIKE ? OR CONVERT(f.name USING utf8mb4) COLLATE utf8mb4_general_ci LIKE ? OR f.nickname LIKE ?)';
                array_push($params, $like, $like, $like);
            }
            api_ok(['faces' => face_rows($pdo, $userId, $where, $params, 'f.face_id DESC', FACE_PAGE, $offset($body['offset'] ?? 0)),
                'total' => face_count($pdo, $userId, $where, $params),
                'count' => face_count($pdo, $userId, 'f.user_id = ?', [$userId]), 'max' => FACE_MAX]);

        case 'secret':
            api_ok(face_secret($pdo, $userId, $memberId));

        case 'save':
            $parts = face_parts_clean($body['parts'] ?? null) ?? fail(400, '送信内容が正しくありません');
            $private = $flag($body['private'] ?? null);
            $nickname = face_nickname_clean($body['nickname'] ?? null);
            if ($nickname === false) {
                fail(400, 'ニックネームは' . FACE_NAME_MAX . '文字までで入力してください');
            }
            if (isset($body['id'])) {
                $face = $find($body['id']);
                if (!$face['mine']) {
                    fail(403, '上書きできるのは作った人だけです');
                }
                if (!array_key_exists('nickname', $body)) {
                    $nickname = $face['nickname'];
                }
                $pdo->prepare('UPDATE face SET parts = ?, is_private = ?, nickname = ? WHERE face_id = ? AND user_id = ?')
                    ->execute([json_encode($parts), (int)$private, $nickname, $face['id'], $userId]);
                api_ok(['face' => face_find($pdo, $userId, $face['id'])]);
            }
            $member = $body['member'] ?? null;
            $name = $body['name'] ?? null;
            if (($member === null) === ($name === null)) {
                fail(400, '誰の顔かを選んでください');
            }
            if ($member !== null) {
                $member = $int($member);
                $st = $pdo->prepare('SELECT 1 FROM member WHERE member_id = ?');
                $st->execute([$member]);
                if (!$st->fetchColumn()) {
                    fail(400, 'メンバーが見つかりません');
                }
            } else {
                $name = face_name_clean($name) ?? fail(400, '名前は1〜' . FACE_NAME_MAX . '文字で入力してください');
            }
            $id = face_create($pdo, $userId, $member, $name, $nickname, $parts, $private);
            if (is_string($id)) {
                fail(409, $id === 'all' ? '保存できるのは' . FACE_MAX . '体までです' : '同じ人の顔は' . FACE_PER_PERSON . '体までです');
            }
            api_ok(['face' => face_find($pdo, $userId, $id)]);

        case 'privacy':
            $private = $flag($body['private'] ?? null);
            $face = $find($body['id'] ?? null);
            if (!$face['mine']) {
                fail(403, '変更できるのは作った人だけです');
            }
            $pdo->prepare('UPDATE face SET is_private = ? WHERE face_id = ? AND user_id = ?')->execute([(int)$private, $face['id'], $userId]);
            api_ok(['face' => face_find($pdo, $userId, $face['id'])]);

        case 'delete':
            $face = $find($body['id'] ?? null); // 他人の非公開の顔はここで 404
            if (!$face['mine'] && !is_admin() && ($memberId === null || $face['member'] !== $memberId)) {
                fail(403, '削除できません');
            }
            $pdo->prepare('DELETE FROM face WHERE face_id = ?' . ($face['mine'] ? '' : ' AND is_private = 0'))->execute([$face['id']]);
            api_ok([]);

        case 'request':
            $text = inquiry_line($body['text'] ?? null, 50) ?? fail(400, '1〜50文字で入力してください');
            $sent = inquiry_send($pdo, $user, '要望', 'アビーコレクションの好きなもの: ' . $text, false);
            if (!$sent) {
                fail(429, '送信回数が多すぎます。しばらくたってからもう一度送ってください');
            }
            api_ok([]);

        default:
            fail(400, '送信内容が正しくありません');
    }
} catch (PDOException $e) {
    if ($e->getCode() === '42S02') {
        fail(503, '準備中です');
    }
    error_log('api_face: ' . $e->getMessage());
    fail(500, '処理できませんでした');
}
