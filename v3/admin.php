<?php
/**
 * =====================================================================
 *  admin.php — 管理者ページ（管理者専用の画面への入口）
 * =====================================================================
 *  各管理画面へのカードを並べるだけ（POST を受けないので CSRF 対策は不要）。
 *  管理画面を増やすときは、下の $groups に1行足す。
 *  権限は各ページの require_admin() が守る（ここは入口を隠すだけ）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_admin();

// [見出し => [[行き先, アイコン, 名前], ...]]
$groups = [
    'アカウント・メンバー' => [
        ['users', 'admin_panel_settings', 'アカウント管理'],
        ['members_entry', 'edit_note', 'メンバープロフィールの一括編集'],
        ['members_merge', 'merge', 'メンバーの統合'],
    ],
    'データ' => [
        ['admin_venues', 'location_on', '会場'],
        ['admin_days', 'event', '日程名'],
        ['admin_roles', 'label', '係'],
        ['admin_artists', 'mic', 'アーティスト'],
        ['instruments', 'piano', '楽器'],
    ],
    '記録' => [
        ['history', 'history', '変更履歴'],
        ['sheet_log', 'picture_as_pdf', 'PDF作成ログ'],
        ['board_reports', 'flag', '通報'],
        ['gemini_usage', 'monitoring', 'Gemini の使用量'],
    ],
    'サイト' => [
        ['admin_maintenance', 'build', 'メンテナンス'],
        ['admin_cpu', 'monitoring', 'CPUの強さアンケート'],
        ['admin_playtime', 'schedule', 'プレイ時間'],
    ],
    '一括処理' => [
        ['intro_previews', 'headphones', '試聴の一括調査'],
        ['artist_names', 'translate', 'アーティスト名の取り直し'],
    ],
];

render_header('管理者ページ');
?>
<h1 class="display display--sm">管理者ページ</h1>
<?php foreach ($groups as $label => $list): ?>
<h2 class="section-title"><?= h($label) ?></h2>
<div class="tool-list">
    <?php foreach ($list as [$href, $ic, $name]): ?>
        <a class="card tool-card" href="<?= h($href) ?>">
            <span class="tool-card__icon"><?= icon($ic) ?></span>
            <span class="tool-card__body">
                <span class="tool-card__name"><?= h($name) ?></span>
            </span>
        </a>
    <?php endforeach; ?>
</div>
<?php endforeach; ?>
<?php render_footer();
