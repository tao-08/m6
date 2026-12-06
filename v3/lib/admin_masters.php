<?php
/**
 * admin_masters.php — 会場・係・アーティストの管理ページ（admin_venues / admin_roles / admin_artists）が共有する部品
 */
declare(strict_types=1);

/** 消せないときのグレーアウトしたゴミ箱（disabled のボタンはマウスの反応が鈍いので、外側の span でポップアップを出す）
 *  ポップアップは app_ui.js の setupTip（data-tip）が出す。PC は乗せる、スマホは押すと出て、自動で消える。
 *  文字は h()（htmlspecialchars）を通して属性に入れ、JS 側は textContent で入れる（XSS 対策の二重がけ） */
function trash_disabled(string $why): string
{
    return '<span class="tooltip" data-tip="' . h($why) . '" tabindex="0">'
        . '<button class="btn-trash" type="button" disabled aria-label="削除（' . h($why) . '）">' . icon('delete') . '</button></span>';
}

/**
 * 並び替えの ↑↓ ボタン（会場・係の行の左端）。1つのフォームに2つの送信ボタンを置き、押したほうの dir（up / down）が送られる。
 * 一番上の ↑・一番下の ↓ は押せなくする
 */
function move_buttons(string $idCol, int $id, string $name, int $index, int $count): string
{
    return '<form method="post" class="move-btns">' . csrf_field()
        . '<input type="hidden" name="action" value="move">'
        . '<input type="hidden" name="' . h($idCol) . '" value="' . $id . '">'
        . '<button class="btn-move" type="submit" name="dir" value="up" aria-label="「' . h($name) . '」を上へ"' . ($index === 0 ? ' disabled' : '') . '>' . icon('arrow_upward') . '</button>'
        . '<button class="btn-move" type="submit" name="dir" value="down" aria-label="「' . h($name) . '」を下へ"' . ($index === $count - 1 ? ' disabled' : '') . '>' . icon('arrow_downward') . '</button>'
        . '</form>';
}

/**
 * 付いている人の人数。乗せる（スマホは押す）と名前のポップアップが出る（app_ui.js の setupTip の [data-tip-body]）
 *   $people … [['member_id' => …, 'name' => …], …]。0人ならポップアップなし
 */
function people_count(array $people): string
{
    if (!$people) {
        return '0人';
    }
    $names = implode('、', array_column($people, 'name'));
    $links = '';
    foreach ($people as $p) {
        $links .= '<a class="chip" href="member?id=' . (int)$p['member_id'] . '">' . h($p['name']) . '</a>';
    }
    return '<span class="people-count" tabindex="0" ' . tip_attr($names) . ' aria-label="' . h($names) . '">' . count($people) . '人'
        . '<span class="chip-list" data-tip-body hidden>' . $links . '</span></span>';
}

/**
 * 並び替えの ≡ ボタン（行の左端）。<tbody data-sort-save="…"> の中の <tr data-sort-id="…"> で使う（assets/app_sortable.js の setupSortSave）
 *   ドラッグ、または ≡ にフォーカスして ↑↓ キー。押しても何も実行されないので、説明は title だけ
 */
function sort_handle(string $name): string
{
    return '<button class="drag-handle" type="button" data-sort-handle aria-label="「' . h($name) . '」を並び替え（↑↓キーでも動く）" title="ドラッグで並び替え">'
        . icon('drag_indicator') . '</button>';
}
