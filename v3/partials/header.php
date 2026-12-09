<?php
/**
 * =====================================================================
 *  partials/header.php — 全ページ共通の <head> とナビゲーション
 * =====================================================================
 *  render_header('タイトル', 'lives') から呼ばれる。
 *    $pageTitle : <title> に出す文字
 *    $activeNav : ナビのどれを「今いるページ」として光らせるか
 * =====================================================================
 */
/** @var string $pageTitle @var string $activeNav */
$user = current_user();
$unreadNotices = 0;
if ($user) {
    // 行が無いお知らせ＝未読（notice_read は読んだ記録）。告知（お知らせ）と自動の通知（ベル）は別に数える
    // 2種類の未読数は、問い合わせ1回でまとめて数える
    $unreadCounts = notice_unread_counts((int)$user['user_id']);
    $unreadNotices = $unreadCounts['notice'];
    $unreadNotifs = $unreadCounts['notif'];
    // ベルのポップアップのタブ（key は api_notice_read.php の kind と同じ）
    $notifTabs = [
        'notif'  => ['label' => '通知', 'href' => 'notices', 'unread' => $unreadNotifs, 'items' => notice_recent((int)$user['user_id'], true)],
        'notice' => ['label' => 'サイトからのお知らせ', 'href' => 'notices', 'unread' => $unreadNotices, 'items' => notice_recent((int)$user['user_id'], false)],
    ];
    $notifTab = $unreadNotices > 0 ? 'notice' : 'notif';
    // 掲示板: 未読の書き込みがあるスレの数（見られるスレだけ。lib/board.php）
    require_once __DIR__ . '/../lib/board.php';
    $unreadBoard = board_unread_count($user);
    require_once __DIR__ . '/../lib/repository.php';
    // ツールのバッジ: 回答受付中のスタジオ割と未回答の日程調整の数（lib/repository.php）
    $toolBadge = count(studio_answer_open_lives(db(), (int)$user['user_id']))
        + (!empty($user['member_id']) ? count(sched_todo_polls(db(), (int)$user['member_id'])) : 0);
}
$nav = [
    'lives'   => ['./', 'ライブ'],
    'members' => ['members', 'メンバー'],
    'artists' => ['artists', 'アーティスト'],
    'stats'   => ['stats', '集計'],
    'tools'   => ['tools', 'ツール'], // バンドに紐づかない道具（白紙のセッティングシートなど）
    // 「新規追加」（import）はメニューに出さない。入力するのは一部の人だけなので、入口はライブ一覧の「＋ 新規追加」ボタン
];
?>
<!doctype html>
<html lang="ja">
<head>
    <meta charset="utf-8">
    <!-- viewport-fit=cover: iPhone の画面の端（下のホームバーの所）まで使う。
         はみ出す分は CSS の env(safe-area-inset-*) で避けている（下のタブバー・戻るボタン） -->
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <!-- JavaScript の fetch() から CSRF トークンを送るために置いておく（assets/app.js） -->
    <meta name="csrf-token" content="<?= h(csrf_token()) ?>">
    <!--
        <title> は「ページ名 | AbbeyRoad.online」の形に統一する。
        ただしランディング（partials/landing.php）は render_header(APP_NAME) で呼ぶので、
        そのまま出すと「AbbeyRoad.online | AbbeyRoad.online」とアプリ名が重なってしまう。
        ページ名がアプリ名そのもののときは、アプリ名を1回だけ出す。
    -->
    <title><?= $pageTitle === APP_NAME ? h(APP_NAME) : h($pageTitle) . ' | ' . h(APP_NAME) ?></title>
    <!-- 左下の「← 前のページ」ボタンに出すページ名（assets/app_ui.js の setupBackButton）。
         ログインしていないページ（ログイン・新規登録）には置かない → ボタンが出ない＆戻り先としても覚えない -->
    <?php if ($user): ?><meta name="page-title" content="<?= h($pageTitle) ?>"><?php endif; ?>
    <!-- セトリの曲名を押したとき、ページ移動せずに曲カードを開くために、最初に使うときだけ読み込むファイル（assets/app_ui.js の setupSongModalLinks） -->
    <?php if ($user): ?><meta name="songs-modal-assets" content="<?= asset_url('assets/tab.css') ?> <?= asset_url('assets/songs.css') ?> <?= asset_url('assets/songs.js') ?>"><?php endif; ?>
    <!-- アカウント設定で「戻るボタンを表示する」を外した人。戻り先は覚え続ける（また表示にしたとき、すぐ出せるように） -->
    <?php if ($user && ($user['back_button'] ?? true) === false): ?><meta name="back-button" content="off"><?php endif; ?>
    <!--
        X（Twitter）・LINE・Discord などに URL を貼ったときのカード（OGP）。
        SNS のサーバーはログインしていないので、どのページの URL でもログイン画面に飛ばされる。
        だから全ページ同じ中身にする（ページ名を出すと「ログイン | …」になる。ライブ名などを出すとログインの外に漏れる）
    -->
    <meta name="description" content="<?= h(APP_DESCRIPTION) ?>">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="<?= h(APP_NAME) ?>">
    <meta property="og:title" content="<?= h(APP_NAME) ?>">
    <meta property="og:description" content="<?= h(APP_DESCRIPTION) ?>">
    <meta property="og:url" content="<?= h(APP_URL) ?>">
    <meta property="og:image" content="<?= h(APP_URL) ?>assets/og.png?v=2"><!-- 画像を変えたら数字を上げる（SNS は同じ URL の画像を長く覚えている） -->
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:locale" content="ja_JP">
    <meta name="twitter:card" content="summary_large_image">
    <!-- ファビコンは元の m6 の「A」に、角の丸い白い背景を付けたもの（ダークモードのタブでも埋もれない）。
         ブラウザはファビコンを特にしつこく覚えているので、画像を変えたら ?v= の数字を上げる -->
    <link rel="icon" href="assets/favicons/240.png?v=3" sizes="any">
    <link rel="icon" type="image/png" href="assets/favicons/48.png?v=3" sizes="48x48">
    <!--
        ホーム画面に追加したとき「アプリ」として開く（PWA）。
          manifest.json … アプリの名前・アイコン・開いたときの最初のページ（Android / PC の Chrome が読む。iPhone も読む）
          apple-touch-icon … iPhone のホーム画面のアイコン。透明な所は iPhone が黒く塗るので、白い背景を付けた画像にしてある
          *-web-app-capable … ホーム画面から開いたとき、Safari のアドレスバーを出さない
    -->
    <?php // 練習プレイヤーなど、ページごとに別のアプリとして追加したいページは $GLOBALS['page_manifest'] に manifest の URL を入れる（Cookie つきで読ませる） ?>
    <link rel="manifest" href="<?= h($GLOBALS['page_manifest'] ?? 'manifest.json') ?>"<?= isset($GLOBALS['page_manifest']) ? ' crossorigin="use-credentials"' : '' ?>>
    <link rel="apple-touch-icon" href="assets/favicons/apple-touch-icon.png?v=2" sizes="180x180">
    <meta name="mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-title" content="AbbeyRoad">
    <meta name="apple-mobile-web-app-status-bar-style" content="default">
    <!-- 画面の一番上（時計・電池の所）の色。下の script でライト/ダークに合わせて書き換える -->
    <meta name="theme-color" content="#f6f5f1">
    <!--
        ライト / ダークの切り替え。
        CSS が読み込まれる「前」に <html data-theme="..."> を決めておかないと、
        一瞬白く光ってから黒くなる（ちらつく）ので、ここだけ <head> の中に直接書いている。
        保存先は localStorage（ブラウザごとの保存領域）。無ければライト（白）で始める。
        theme-color の色は assets/app.css の --bg と同じ（変えたら assets/app.js の THEME_COLORS も）
    -->
    <script>
        (function () {
            var theme = null;
            try { theme = localStorage.getItem('theme'); } catch (e) {}
            if (theme !== 'light' && theme !== 'dark') {
                theme = 'light';
            }
            document.documentElement.dataset.theme = theme;
            document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#0d0d11' : '#f6f5f1';
            // シャッフル再生（player.php）の中か（app.css の .in-shell）。描く前に付けないと、ページを移るたびに下のナビが一瞬高く出る
            try { if (window.frameElement && window.frameElement.matches('[data-shell-frame]')) document.documentElement.classList.add('in-shell'); } catch (e) { /* 別のサイトの中 */ }
        })();
    </script>
    <!--
        豪華な演出（assets/fx.css / assets/fx.js）のスイッチ。CSS が読み込まれる「前」に <html> にクラスを付ける。
          FX_MODE … 'full'（全部盛り）/ 'lite'（軽量: 背景のゆらぎ・傾き・ぼかしを止める）/ 'off'（演出なし = 元の見た目）
                    ★ 全員まとめて元に戻したいときは、ここを 'off' にして main へ反映（デプロイ）するだけ。
          個人の設定 … ブラウザのコンソールで localStorage.setItem('fx', 'off' か 'lite')。消すと元に戻る。
                    （FX_MODE より重くはできない。FX_MODE が 'off' なら個人設定で 'full' にしても付かない）
          自動で下げる場合 … 「視差効果を減らす」設定の端末は 'off'、通信節約モード・メモリ少なめの端末は 'lite'
          fx-noreveal … 位置の計算が大事な編集画面（セッティングシート・TAB譜・練習・スタジオ割・新規追加）では、
                        スクロールで出てくる演出だけ使わない
          fx-boot … 読み込み中のちらつき防止の仮の非表示。fx.js が外す。動かなくても 2.5 秒で必ず外れる
    -->
    <script>
        (function () {
            var FX_MODE = 'off'; // 2026-11-03 いったん演出を止めて元の見た目に戻した（再開するときは 'full' か 'lite'。作業ブランチ claude/fancy-motion は 'full'）
            var level = { off: 0, lite: 1, full: 2 };
            var mode = FX_MODE;
            try {
                var mine = localStorage.getItem('fx');
                if (level[mine] !== undefined && level[mine] < level[mode]) mode = mine;
            } catch (e) {}
            var c = navigator.connection;
            if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) mode = 'off';
            else if (mode === 'full' && ((c && c.saveData) || (navigator.deviceMemory && navigator.deviceMemory <= 2))) mode = 'lite';
            if (mode === 'off') return;
            var html = document.documentElement;
            html.classList.add('fx');
            if (mode === 'lite') html.classList.add('fx-lite');
            if (/\/(setting_sheet|tab|practice|studio|import)(\.php)?\/?$/.test(location.pathname)) {
                html.classList.add('fx-noreveal');
            } else {
                html.classList.add('fx-boot');
                setTimeout(function () { html.classList.remove('fx-boot'); }, 2500);
            }
        })();
    </script>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+JP:wght@400;500;700;900&display=swap" rel="stylesheet">
    <!-- アイコン用フォント（Material Symbols Rounded）。lib/bootstrap.php の icon() で使う。
         display=block: 読み込み中にアイコン名の英単語（edit など）が一瞬見えるのを防ぐ
         icon_names: 使う名前だけ入れて軽くする（lib/icon_names.php。約 1.2MB → 約 70KB） -->
    <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,400..600,0..1,0&icon_names=<?= h(implode(',', require __DIR__ . '/../lib/icon_names.php')) ?>&display=block" rel="stylesheet">
    <!-- ?v= はキャッシュ対策。ファイルの更新時刻が入る（lib/bootstrap.php の asset_url）ので、CSS・JS を変えても数字を上げなくてよい -->
    <link rel="stylesheet" href="<?= asset_url('assets/app.css') ?>">
    <!-- 豪華な演出。app.css の「後」に読む（同じ強さの規則は後に書いたほうが勝つため）。全部 html.fx 始まりなので、fx クラスが無ければ効かない -->
    <link rel="stylesheet" href="<?= asset_url('assets/fx.css') ?>">
    <?php if (($instCss = instrument_color_css()) !== ''): ?>
    <!-- 楽器の色（楽器の管理 instruments.php で変更した色）。中身は lib/bootstrap.php の instrument_color_css()。
         色は '#rrggbb' の形だけを通しているので、そのまま書き出して安全 -->
    <style><?= $instCss ?></style>
    <?php endif; ?>
    <?php
    /*
     * =====================================================================
     *  読む JavaScript を「ページごとに要る分だけ」に絞る（2026-12 変更）
     * =====================================================================
     *  以前は全ページで app 系 13 本を全部読んでいた（合計 約550KB・非圧縮）。
     *  ログイン画面でも管理画面用（app_admin）や取り込み用（app_import）が
     *  流れてくるなど、ほとんどのページで大半が無駄になっていた（UI監査 H3）。
     *
     *  ■ 安全な理由（なぜ削っても壊れないか）
     *    各ファイルの役割は「data-◯◯ の目印がある要素にだけ setup◯◯ が働く」
     *    こと。目印の無いページでは、読んでも何も起きない作りになっている。
     *    さらに app.js の起動側を「ある setup◯◯ だけ呼ぶ」形に変えてあるので、
     *    ファイルを読まなかったページで ReferenceError になることもない
     *    （app.js の DOMContentLoaded のコメント参照）。ここがセットで必要。
     *
     *  ■ 振り分けの考え方
     *    $coreJs   … どのページでも使う土台。削らない。
     *                app（起動と共通部品）/ app_ui（通知・戻るボタン・テーマ等、
     *                ヘッダー自体が使う）/ app_list（絞り込み・並び替えは
     *                一覧も詳細も使う）/ app_form（確認ダイアログや未保存警告は
     *                表示系ページにもある）/ app_sortable（並び替えの共通部品。
     *                ページ専用 JS（studio_info.js 等）からも呼ばれる）/
     *                app_tutorial（初回チュートリアルは全ページに出る）
     *    app_player … ヘッダーのシャッフル再生が全ページ（ログイン中）にある
     *                ため、ログイン中は常時読む。未ログイン画面には無いので読まない。
     *    $extraJs  … ページ専用の重いファイル。使うページだけに足す。
     *                app_songs（曲の編集・試聴）/ app_board（掲示板・コメント・❤）/
     *                app_album（アルバム）/ app_import（取り込み・ライブ編集）/
     *                app_timetable（タイムテーブル・名簿編集）/
     *                app_admin（管理・編集の補助。読み仮名AI・楽器・添付画像など）
     *
     *  ■ 新しいページを足すとき／新しい setup◯◯ を足すとき
     *    1. そのページが使うファイルが $extraJs の自分の行に入っているか見る。
     *    2. 無ければ足す。迷ったら「全部読み」のフォールバック側に置く
     *       （下の $extraJs に行が無いページは、以前どおり全部読む＝安全側）。
     *    3. 管理画面（admin_*.php）は利用者が少なく、編集補助の組み合わせも
     *       多いので、あえて行を作らずフォールバック（全部読み）に任せてある。
     *
     *  ■ 共有ヘルパーの置き場所（重要・レビューで指摘された点）
     *    setup◯◯ 以外の関数でも、複数ファイルから呼ばれるものは「全ページで
     *    読まれるファイル（core）」に置くこと。置き場所を間違えると、そのファイルを
     *    読まないページで ReferenceError になる（実際に踏んだ）。
     *      iconEl … app.js / renumberSlots・autoScrollWhileDragging … app_sortable.js
     *      openWithoutAnimation … app_ui.js / setupPartnerBox … app_list.js
     *    依存が正しいかは scripts/check-js-deps.mjs で機械チェックできる（node で実行）。
     *
     *  ■ ページ側から追加したいとき
     *    render_header() の前に $GLOBALS['page_scripts'] = ['app_admin']; のように
     *    ファイル名（拡張子なし）を入れれば、そのページだけ追加で読む。
     *    （ページ別 manifest の $GLOBALS['page_manifest'] と同じ流儀）
     *
     *  ■ 並び順について
     *    defer のスクリプトは「書いた順」に実行される。app.js が先頭で、
     *    続きのファイルが app.js の後に動く前提は今までどおり。
     *    下の $allJs の順番（＝以前の読み込み順）は変えないこと。
     */
    $coreJs = ['app', 'app_ui', 'app_list', 'app_form', 'app_sortable', 'app_tutorial'];
    $extraJs = [
        // 公開・認証まわり（未ログインでも開けるページ）
        'login.php'          => [],
        'register.php'       => [],
        'password_reset.php' => [],
        'privacy.php'        => [],
        'terms.php'          => [],
        'contact_guest.php'  => [],
        // 一覧・詳細（見るページ）
        'index.php'          => [], // ライブ一覧。曲カードは開くときに別途読む（上の songs-modal-assets）
        'live.php'           => ['app_songs', 'app_board', 'app_album', 'app_admin'], // app_admin は添付画像のモーダル（setupLiveImages）
        'band.php'           => ['app_songs', 'app_board', 'app_album'],
        'member.php'         => ['app_songs', 'app_board', 'app_album'],
        'members.php'        => ['app_album'],
        'artist.php'         => ['app_songs', 'app_album', 'app_admin'], // app_admin は読み仮名AI（artist.php の編集欄）
        'artists.php'        => [],
        'songs.php'          => ['app_songs', 'app_album'],
        'search.php'         => [],
        'stats.php'          => ['app_album'], // 楽器別ランキングの開け閉め（setupKings）とジャケットのモーダル
        'tools.php'          => [],
        'notices.php'        => [],
        'studio_list.php'    => [],
        'studio_info.php'    => [], // 専用の studio_info.js が別に読まれる。並び替えの土台は $coreJs の app_sortable
        'eat.php'            => ['app_board'],
        'special.php'        => ['app_songs', 'app_board', 'app_album', 'app_admin'], // app_admin は添付画像のモーダル
        'intro.php'          => ['app_songs', 'app_album'], // app_album はランキングの開け閉め（setupKings）
        'tab.php'            => ['app_songs', 'app_album', 'app_admin'], // app_admin は変更履歴シート、app_album はジャケットのモーダル
        'setlist_jobs.php'   => ['app_songs', 'app_admin'], // app_admin はドライブ振り分け・チャプター一括・検出の再試行
        // 掲示板
        'board.php'          => ['app_board'],
        'board_thread.php'   => ['app_board'],
        'board_reports.php'  => ['app_board'],
        'block.php'          => ['app_board', 'app_album'], // app_album はランキングの開け閉め（setupKings）
        // 編集・入力
        'live_edit.php'      => ['app_import', 'app_admin'], // 会場の候補は app_import、添付画像は app_admin
        'band_edit.php'      => [],
        'member_edit.php'    => [],
        'member_new.php'     => [],
        'members_entry.php'  => ['app_import', 'app_album', 'app_admin'], // app_admin はスマホ用の一括編集シート（setupEntrySheet）
        'members_merge.php'  => ['app_import'],
        'import.php'         => ['app_import', 'app_timetable'], // 名簿の列操作は app_timetable
        'timetable_edit.php' => ['app_timetable'],
        'tt_builder.php'     => ['app_timetable'],
        'songs_edit.php'     => ['app_songs', 'app_album', 'app_admin'], // app_admin は検出の再試行・オムニバス集計、app_album はジャケットのモーダル
        'account.php'        => [],
        'contact.php'        => [],
    ];
    // いま開いているページのファイル名（きれいな URL でも、実際に動いている .php で判定する）
    $thisScript = basename((string)($_SERVER['SCRIPT_NAME'] ?? ''));
    $needJs = $coreJs;
    if ($user) {
        $needJs[] = 'app_player'; // ヘッダーのシャッフル再生（ログイン中のみ表示）
    }
    if (array_key_exists($thisScript, $extraJs)) {
        $needJs = array_merge($needJs, $extraJs[$thisScript]);
    } else {
        // 行が無いページ（管理画面・埋め込み・新しめのページ等）は安全側に倒して全部読む。
        // 「軽くしたいページ」から優先して上の $extraJs に行を足していくこと。
        $needJs = array_merge($needJs, ['app_songs', 'app_board', 'app_album', 'app_import', 'app_timetable', 'app_admin']);
    }
    // ページ側からの追加指定（render_header の前に $GLOBALS['page_scripts'] に入れる）
    if (!empty($GLOBALS['page_scripts']) && is_array($GLOBALS['page_scripts'])) {
        $needJs = array_merge($needJs, $GLOBALS['page_scripts']);
    }
    // 出力は以前と同じ順番で（defer は書いた順に実行されるため、順番が前提になっている）
    $allJs = ['app', 'app_ui', 'app_songs', 'app_board', 'app_list', 'app_player', 'app_form', 'app_sortable', 'app_import', 'app_timetable', 'app_album', 'app_tutorial', 'app_admin'];
    foreach ($allJs as $appJs) :
        if (!in_array($appJs, $needJs, true)) continue;
    ?>
    <script src="<?= asset_url('assets/' . $appJs . '.js') ?>" defer></script>
    <?php endforeach; ?><!-- app.js を先頭に、分けたファイルを続けて読み込む（上の振り分けで選ばれた分だけ） -->
    <script src="<?= asset_url('assets/fx.js') ?>" defer></script><!-- 演出。app.js の「後」に動かす（defer は書いた順に動く） -->
</head>
<body<?= embed_mode() ? ' class="is-embed"' : '' ?>>
<?php if (!embed_mode()): // 埋め込み表示（モーダルの <iframe> の中）ではナビを出さない ?>
<header class="topbar">
    <?php if (is_preview()): // 一般ユーザー表示の帯（preview.php）。上に固定のヘッダーの中に置き、どの画面でも見えるようにする ?>
    <div class="preview-bar">
        <span class="preview-bar__label"><?= icon('visibility') ?>一般ユーザー表示</span>
        <form method="post" action="preview">
            <?= csrf_field() ?>
            <input type="hidden" name="mode" value="off">
            <input type="hidden" name="back" value="<?= h((string)($_SERVER['REQUEST_URI'] ?? './')) ?>">
            <button type="submit" class="btn btn--sm preview-bar__btn">管理者に戻る</button>
        </form>
    </div>
    <?php endif; ?>
    <div class="topbar__inner">
        <!--
            ロゴは元の m6 のヘッダーと同じ src/assets/online.png。
            ダークモードでは「.Online」の黒文字が背景に溶けるので、文字だけ白くした logo-dark.png に CSS で切り替える。
        -->
        <a class="brand" href="./" aria-label="AbbeyRoad.online トップへ">
            <img src="assets/online.png" alt="AbbeyRoad.online" class="brand__logo brand__logo--light" width="146" height="40">
            <img src="assets/logo-dark.png" alt="" class="brand__logo brand__logo--dark" width="146" height="40">
        </a>
        <?php if ($user): /* ナビ・検索・掲示板・通知は同じ条件なので、ひとつの if にまとめてある */ ?>
        <nav class="nav" aria-label="メイン">
            <?php foreach ($nav as $key => [$href, $label]): ?>
                <a href="<?= h($href) ?>" class="nav__link<?= $activeNav === $key ? ' is-active' : '' ?>"><?= h($label) ?><?php if ($key === 'tools' && !empty($toolBadge)): ?><span class="badge-dot badge-dot--nav" aria-label="未回答"><?= (int)$toolBadge ?></span><?php endif; ?></a>
            <?php endforeach; ?>
        </nav>
        <a href="search" class="icon-btn<?= $activeNav === 'search' ? ' is-active' : '' ?>" aria-label="検索" title="検索">
            <?= icon('search') ?>
        </a>
        <a href="board" class="icon-btn<?= $activeNav === 'board' ? ' is-active' : '' ?>" aria-label="アビーボード" title="アビーボード">
            <?= icon('forum') ?>
            <?php if ($unreadBoard > 0): ?><span class="badge-dot"><?= $unreadBoard > 9 ? '9+' : $unreadBoard ?></span><?php endif; ?>
        </a>
        <details class="usermenu notifmenu">
            <summary class="icon-btn<?= $activeNav === 'notices' ? ' is-active' : '' ?>" aria-label="通知" title="通知" data-notice-open>
                <?= icon('notifications') ?>
                <?php $unreadAll = $unreadNotices + $unreadNotifs; if ($unreadAll > 0): ?><span class="badge-dot" data-notice-badge><?= $unreadAll > 9 ? '9+' : $unreadAll ?></span><?php endif; ?>
            </summary>
            <div class="usermenu__panel notifmenu__panel">
                <!-- タブ: 通知（自動）とお知らせ（告知）。未読のお知らせがあればお知らせのタブから開く（告知を埋もれさせない） -->
                <div class="tabs tabs--static notifmenu__tabs" role="tablist">
                    <?php foreach ($notifTabs as $key => $t): ?>
                        <button type="button" class="tab<?= $key === $notifTab ? ' is-active' : '' ?>" role="tab" data-notif-tab="<?= $key ?>" aria-selected="<?= $key === $notifTab ? 'true' : 'false' ?>"><?= $t['label'] ?><?php if ($t['unread'] > 0): ?> <span class="badge-dot notifmenu__count" data-notif-count><?= $t['unread'] > 9 ? '9+' : $t['unread'] ?></span><?php endif; ?></button>
                    <?php endforeach; ?>
                </div>
                <?php foreach ($notifTabs as $key => $t): ?>
                <div data-notif-pane="<?= $key ?>"<?= $key === $notifTab ? '' : ' hidden' ?>>
                    <?php foreach ($t['items'] as $n): ?>
                        <a href="<?= h($n['link_url'] ?? $t['href']) ?>" class="notifmenu__item"<?= $n['is_important'] && $n['is_new'] ? ' data-notice-read="' . (int)$n['notice_id'] . '"' : '' ?>>
                            <span class="notifmenu__title"><?= $n['is_important'] ? icon('priority_high', 'notice__mark') : '' ?><?= h($n['title']) ?><?= $n['is_new'] ? ' <span class="tag tag--plan">NEW</span>' : '' ?></span>
                            <span class="muted small"><?= h(substr($n['publish_at'], 0, 16)) ?></span>
                        </a>
                    <?php endforeach; ?>
                    <?php if (!$t['items']): ?><p class="muted small notifmenu__empty"><?= $t['label'] ?>はありません</p><?php endif; ?>
                    <a href="<?= $t['href'] ?>" class="notifmenu__all">すべて見る</a>
                </div>
                <?php endforeach; ?>
            </div>
        </details>
        <?php else: ?>
        <!-- テーマ切り替えボタン（中身のアイコンは CSS で太陽/月を出し分け） -->
        <button type="button" class="icon-btn" data-theme-toggle aria-label="ライト/ダーク切り替え" title="ライト/ダーク切り替え">
            <?= icon('light_mode', 'icon-sun') ?>
            <?= icon('dark_mode', 'icon-moon') ?>
        </button>
        <?php endif; ?>
        <?php if ($user): ?>
        <?php
        // シャッフル再生: 範囲を選ぶと外枠 player.php に今のページを入れて鳴らす。外枠の中では app_player.js の setupShuffleLinks が外枠に範囲だけ渡し、アイコンは外枠の再生中の曲を開く（再生中は回る）
        $shuffleUri = (string)($_SERVER['REQUEST_URI'] ?? '');
        $shuffleU = preg_replace('~^.*/~', '', (string)parse_url($shuffleUri, PHP_URL_PATH)) . (($q = parse_url($shuffleUri, PHP_URL_QUERY)) ? '?' . $q : '');
        $shuffleScopes = [['all', 0, 'サイト全体']];
        $shufflePage = basename((string)($_SERVER['SCRIPT_NAME'] ?? ''), '.php');
        // 表示中のライブ・バンド・メンバー・アーティスト: 曲のチャプターが付いた音源が無ければ出さない（流す曲が無い）
        $shuffleHas = static function (string $page, int $id): bool {
            $w = ['live' => 'd.live_id = ?', 'band' => 'b.band_id = ?', 'member' => 'b.band_id IN (SELECT band_id FROM band_member WHERE member_id = ?)',
                'artist' => '(b.artist_id = ? OR b.band_id IN (SELECT band_id FROM song WHERE artist_id = ?))'][$page]; // api_shuffle.php と同じ
            $st = db()->prepare("SELECT 1 FROM band_audio_chapter c JOIN band b ON b.band_id = c.band_id JOIN live_day d ON d.live_day_id = b.live_day_id
                WHERE c.kind = 'song' AND b.setlist_unconfirmed = 0 AND $w
                AND NOT EXISTS (SELECT 1 FROM band_audio_unconfirmed u WHERE u.band_id = c.band_id AND u.audio_key = c.audio_key) LIMIT 1"); // 未確認は流さない（api_shuffle.php と同じ）
            $st->execute(array_fill(0, substr_count($w, '?'), $id));
            return (bool)$st->fetchColumn();
        };
        if (in_array($shufflePage, ['live', 'band', 'member', 'artist'], true) && (int)($_GET['id'] ?? 0) > 0 && $shuffleHas($shufflePage, (int)$_GET['id'])) {
            $st = db()->prepare(['live' => "SELECT CONCAT(LPAD(fiscal_year % 100, 2, '0'), '’ ', name) FROM live WHERE live_id = ?", 'band' => 'SELECT name FROM band WHERE band_id = ?',
                'member' => 'SELECT name FROM member WHERE member_id = ?', 'artist' => 'SELECT name FROM artist WHERE artist_id = ?'][$shufflePage]);
            $st->execute([(int)$_GET['id']]);
            $shuffleScopes[] = [$shufflePage, (int)$_GET['id'], ['live' => '表示中のライブ', 'band' => '表示中のバンド', 'member' => '表示中のメンバー', 'artist' => '表示中のアーティスト'][$shufflePage], (string)$st->fetchColumn()];
        }
        ?>
        <details class="usermenu" data-shuffle-menu>
            <summary class="icon-btn" aria-label="シャッフル再生" title="シャッフル再生"><?= icon('play_circle') ?></summary>
            <div class="usermenu__panel">
                <?php foreach ($shuffleScopes as $s): [$sc, $sid, $label] = $s; ?>
                    <a href="player?<?= h(http_build_query(['scope' => $sc] + ($sid ? ['id' => $sid] : []) + ['u' => $shuffleU])) ?>" target="_top" data-shuffle="<?= h($sc) ?>" data-shuffle-id="<?= (int)$sid ?>" data-shuffle-name="<?= h($s[3] ?? '') ?>"><?= h($label) ?></a>
                <?php endforeach; ?>
            </div>
        </details>
        <?php endif; ?>
        <?php if ($user): ?>
        <!-- <details> はクリックで開閉する HTML 標準の部品。JS なしでメニューが作れる -->
        <details class="usermenu">
            <!-- 検索ボタンと同じ見た目の丸いボタンに、人型のアイコン（person）を出す -->
            <summary class="icon-btn" aria-label="アカウント" title="アカウント"><?= icon('person') ?></summary>
            <div class="usermenu__panel">
                <div class="usermenu__name">
                    <span class="usermenu__who"><?= h($user['name']) ?><?= $user['admin'] ? ' <span class="tag">管理者</span>' : (!empty($user['executive']) ? ' <span class="tag">幹部</span>' : '') ?></span>
                    <!-- テーマ切り替え（中身のアイコンは CSS で太陽/月を出し分け） -->
                    <button type="button" class="icon-btn icon-btn--sm" data-theme-toggle aria-label="ライト/ダーク切り替え" title="ライト/ダーク切り替え">
                        <?= icon('light_mode', 'icon-sun') ?>
                        <?= icon('dark_mode', 'icon-moon') ?>
                    </button>
                </div>
                <?php if (!empty($user['member_id'])): ?>
                    <a href="member?id=<?= (int)$user['member_id'] ?>">マイページ</a>
                <?php else: ?>
                    <!-- メンバー未紐付けだとマイページが無い。紐付けは管理者がアカウント管理で行う（アカウント設定に案内を出している） -->
                    <a href="account">マイページ <span class="muted small">（管理者の紐付け待ち）</span></a>
                <?php endif; ?>
                <a href="account">アカウント設定</a>
                <a href="contact">問い合わせ・要望</a>
                <button type="button" class="linkbtn" data-tutorial-open>チュートリアル</button>
                <!-- スマホ・タブレットだけ出す（.touch-only）。ホーム画面から開いているときは、もう追加済みなので出さない。説明は partials/add_to_home.php -->
                <button type="button" class="linkbtn touch-only" data-a2hs-open>ホーム画面に追加する</button>
                <form method="post" action="logout"><?= csrf_field() ?><button type="submit" class="linkbtn">ログアウト</button></form>
                <?php if ($user['admin']): ?>
                    <!-- 管理者専用のメニューは単色の背景の枠でまとめて、一般メニューと見分けられるようにする -->
                    <div class="usermenu__admin">
                        <div class="usermenu__admin-label">管理者専用メニュー</div>
                        <a href="admin">管理者ページ</a>
                        <form method="post" action="preview"><?= csrf_field() ?><input type="hidden" name="mode" value="on"><button type="submit" class="linkbtn">一般ユーザー表示</button></form>
                    </div>
                <?php endif; ?>
            </div>
        </details>
        <?php endif; ?>
    </div>
</header>
<?php endif; ?>
<!-- シャッフル再生を × で閉じたら、下のバーを下へ沈めて消す（assets/player.js が shell_bar にバーの写しを置く）。
     描く前に写しと沈める前のナビを置かないと、スマホで戻ったナビが一瞬出てからバーが出て沈むので、ここに直接書く。
     動き自体は DOMContentLoaded から（読み込み中に始めた動きは進まないことがある） -->
<script>
try {
  const html = sessionStorage.getItem('shell_bar');
  if (html) {
    sessionStorage.removeItem('shell_bar');
    document.body.insertAdjacentHTML('beforeend', html);
    const ghost = document.body.lastElementChild;
    ghost.classList.add('shell-bar--ghost');
    const h = ghost.offsetHeight;
    const css = getComputedStyle(document.documentElement);
    const opt = { duration: (parseFloat(css.getPropertyValue('--t-base')) || .2) * 1000, easing: 'ease-in' };
    const run = [() => ghost.animate([{ transform: 'none' }, { transform: `translateY(${h}px)` }], opt).finished.then(() => ghost.remove(), () => ghost.remove())];
    // スマホは下のナビがバーの上に乗っていたので、バーと一緒に下へ滑らせる
    const nav = document.querySelector('.nav');
    // 外枠の中では細かったので（app.css の .in-shell .nav）、その太さから戻す
    if (nav && getComputedStyle(nav).position === 'fixed') {
      const els = [nav, ...nav.querySelectorAll('.nav__link')];
      const pad = (el) => { const c = getComputedStyle(el); return { paddingTop: c.paddingTop, paddingBottom: c.paddingBottom }; };
      const to = els.map(pad);
      document.documentElement.classList.add('in-shell');
      const from = els.map(pad);
      document.documentElement.classList.remove('in-shell');
      from[0].transform = `translateY(${-h}px)`;
      to[0].transform = 'none';
      els.forEach((el, i) => Object.assign(el.style, from[i])); // 動き出すまでの形
      run.push(() => els.forEach((el, i) => { el.style.cssText = ''; el.animate([from[i], to[i]], opt); }));
    }
    addEventListener('DOMContentLoaded', () => run.forEach((f) => f()), { once: true });
  }
} catch (e) { /* 保存できない設定 */ }
// シャッフル再生を開いたとき: 外枠のバーが出るのに合わせて、スマホの下のナビを太いまま押し上げながら細くする
try {
  const shell = window.frameElement && window.frameElement.matches('[data-shell-frame]') ? parent.document.body : null;
  if (shell && !shell.classList.contains('is-ready')) {
    const nav = document.querySelector('.nav');
    const run = [() => shell.classList.add('is-ready')];
    if (nav && getComputedStyle(nav).position === 'fixed') {
      const els = [nav, ...nav.querySelectorAll('.nav__link')];
      const pad = (el) => { const c = getComputedStyle(el); return { paddingTop: c.paddingTop, paddingBottom: c.paddingBottom }; };
      const to = els.map(pad);
      document.documentElement.classList.remove('in-shell');
      const from = els.map(pad);
      document.documentElement.classList.add('in-shell');
      els.forEach((el, i) => Object.assign(el.style, from[i]));
      const css = getComputedStyle(document.documentElement);
      const opt = { duration: (parseFloat(css.getPropertyValue('--t-base')) || .2) * 1000, easing: css.getPropertyValue('--ease-out').trim() || 'ease-out' };
      run.push(() => els.forEach((el, i) => { el.style.cssText = ''; el.animate([from[i], to[i]], opt); }));
    }
    addEventListener('DOMContentLoaded', () => run.forEach((f) => f()), { once: true });
  }
} catch (e) { /* 別のサイトの中 */ }
</script>
<!-- お知らせ（「更新しました」など）はヘッダーの下に固定で出し、4秒で消す（assets/app_ui.js の setupToasts） -->
<div class="toasts" data-toasts aria-live="polite">
<?php foreach (take_flashes() as $f): ?>
    <div class="flash flash--<?= h($f['type']) ?> toast" role="status"><?= nl2br(h($f['message'])) ?></div>
<?php endforeach; ?>
</div>
<main class="container">
