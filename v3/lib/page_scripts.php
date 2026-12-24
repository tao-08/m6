<?php
/**
 * lib/page_scripts.php — ページに要る app_*.js だけを選ぶ
 *   render_header()（lib/bootstrap.php）が、出力を最後まで溜めてから page_scripts_insert() に通す。
 *   できあがった HTML に目印（data-◯◯ など）があるファイルだけを <script defer> にして、<head> の PAGE_SCRIPTS_MARK と入れ替える。
 *   ページごとの一覧を手で持たないので、ページを足しても直すところはない。
 *
 *   ★ app_*.js に新しい目印を足したら、PAGE_SCRIPTS の該当ファイルにも足す（足し忘れは tests/page_scripts.php が見つける）
 *   ★ 複数のファイルから呼ぶ関数は、いつも読むファイル（true のもの）に置く
 */
declare(strict_types=1);

/** <head> に置く仮の印。ここが <script> に置き換わる */
const PAGE_SCRIPTS_MARK = '<!--page-scripts-->';

/**
 * 読み込む順のファイル。true = いつも読む / 配列 = このどれかが HTML にあるときだけ読む
 *   'data-x' … 属性の名前 / '.x' … クラス / それ以外 … その文字列そのもの
 */
const PAGE_SCRIPTS = [
    'app'          => true,
    'app_motion'   => true,
    'app_ui'       => true,
    'app_songs'    => [
        'data-song-list', 'data-detect-player', 'data-preview',
        'href="songs?open=', 'src="assets/songs.js', // 曲のモーダルは後から取り込む。中に試聴の ▶ がある
        'src="assets/setting_sheet.js',              // closeResults / openResults を使う
    ],
    'app_board'    => [
        'data-board-mute', 'data-board-tabs', 'data-board-free', 'data-board-panel', 'data-board-panel-open', 'data-board-restrict',
        'data-board-reply', 'data-board-reply-to', 'data-comments', 'data-like', 'data-board-poll-open', 'data-board-report', 'data-board-report-dialog',
    ],
    'app_list'     => true,
    'app_player'   => ['data-yt-form', 'data-drive-toggle', 'data-drive-src', 'data-drive-tpl', 'data-audio-player', '.drive-player__frame'],
    'app_form'     => true,
    'app_sortable' => true,
    'app_import'   => [
        'data-venue-new', 'data-venue-select', 'data-timetable', 'data-day-label', 'data-label-new', 'data-same-year',
        'data-extra-day-add', 'data-merge', 'data-merge-toggle',
    ],
    'app_timetable' => ['data-sortable', '.table--roster', 'data-add-roster-col', 'data-tt-table', '.tt-v2', 'data-pick', 'data-pick-more', 'data-new-instrument'],
    'app_album'    => [
        'data-album-sort', 'data-album-open', 'data-album-results', 'data-album-box', 'data-partner-box', '.kings',
        'data-live',                                 // メンバーページの絞り込み。絞り込んだ後の HTML に data-partner-box が出ることがある
        'href="songs?open=', 'src="assets/songs.js', // 曲のモーダルの中にアルバムがある
    ],
    'app_tutorial' => true,
    'app_admin'    => [
        'data-kana-ai', 'data-artist-edit', '.artist-table', '.table--entry', 'data-inst-form', 'data-inst-box', 'data-inst-hex', 'data-inst-color', 'data-inst-preview',
        'data-live-img', 'data-live-img-edit', 'data-live-modal', 'data-alias-field', 'data-yt-drive', 'data-yt-drive-folders', 'data-detect-retry',
        'data-chapter-one', 'data-chapter-bulk', 'data-history-op', 'data-omnibus-count', 'data-omnibus-submit',
        'src="assets/setting_sheet.js', 'src="assets/sheet_editor.js', // floatWin を使う
    ],
];

/** <html> のタグの中に置く仮の印。ここが class="…" に置き換わる */
const ROOT_CLASS_MARK = ' data-root-class';

/** 最初から HTML にあるときに <html> に付けるクラス => 目印の文字列（条件は assets/app_ui.js の ROOT_STATES と同じ） */
const ROOT_CLASSES = [
    'has-tutorial'    => '/<dialog[^>]*\sdata-tutorial-auto[\s>]/',
    'has-save'        => '/class="(?:[^"]*\s)?(?:songs-form|entry-save)[\s"]/',
    'has-notice-tabs' => '/<nav[^>]*\sdata-notice-tabs[\s>]/',
    'has-posts'       => '/class="(?:[^"]*\s)?board-posts[\s"]/',
];

/** この HTML に要るファイル名（拡張子なし）を、読み込む順に返す */
function page_scripts(string $html): array
{
    $html = preg_replace('/<!--.*?-->/s', '', $html) ?? $html; // コメントの中の目印は数えない
    $has = static function (string $mark) use ($html): bool {
        if (str_starts_with($mark, 'data-')) {
            return preg_match('/\s' . $mark . '(?![\w-])/', $html) === 1;
        }
        if ($mark[0] === '.') {
            return preg_match('/class="(?:[^"]*\s)?' . preg_quote(substr($mark, 1), '/') . '(?=[\s"])/', $html) === 1;
        }
        return str_contains($html, $mark);
    };
    $out = [];
    foreach (PAGE_SCRIPTS as $name => $marks) {
        if ($marks === true) {
            $out[] = $name;
            continue;
        }
        foreach ($marks as $mark) {
            if ($has($mark)) {
                $out[] = $name;
                break;
            }
        }
    }
    return $out;
}

/** <html> に最初から付けるクラス */
function root_classes(string $html): array
{
    return array_keys(array_filter(ROOT_CLASSES, static fn(string $re): bool => preg_match($re, $html) === 1));
}

/** 溜めた出力の仮の印を、<script> と <html> のクラスに置き換える（ob_start のコールバック） */
function page_scripts_insert(string $html): string
{
    $at = strpos($html, PAGE_SCRIPTS_MARK);
    if ($at === false) {
        return $html;
    }
    $tags = '';
    foreach (page_scripts($html) as $name) {
        $tags .= '<script src="' . asset_url('assets/' . $name . '.js') . '" defer></script>' . "\n    ";
    }
    $classes = root_classes($html);
    $html = substr_replace($html, rtrim($tags), $at, strlen(PAGE_SCRIPTS_MARK));
    $root = strpos($html, ROOT_CLASS_MARK);
    return $root === false ? $html
        : substr_replace($html, $classes ? ' class="' . implode(' ', $classes) . '"' : '', $root, strlen(ROOT_CLASS_MARK));
}
