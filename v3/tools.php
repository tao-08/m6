<?php
/**
 * =====================================================================
 *  tools.php — ツール（バンドやライブに紐づかない道具の入口）
 * =====================================================================
 *  今あるもの:
 *    ・セッティングシート（白紙から）… setting_sheet.php を band なしで開く
 *  道具が増えたら、下の $tools に1行足すだけでカードが増える。
 *
 *  POST で受けるのは、見出しの横のニックネームだけ（対戦の通知のスイッチは api_push_subscribe.php が保存する）。
 *  DB を読むのは、ニックネーム・回答を待っている日程のカード・対戦の「待機中・対戦中」・対戦の通知の設定。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_login();
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/instrument_modules.php'; // instrument_sound_open()
require_once __DIR__ . '/lib/ranking.php'; // game_name_save()
require_once __DIR__ . '/lib/autosave.php';

// 見出しの横のニックネーム（自動保存。JS が動かないときは保存ボタン）
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    verify_csrf();
    $auto = autosave_requested($_SERVER);
    $input = $_POST['game_name'] ?? null;
    $saved = is_string($input) ? game_name_save(db(), (int)current_user()['user_id'], (string)current_user()['name'], $input) : null;
    if ($saved === null) {
        $auto ? autosave_fail('その名前はほかの人が使っています') : flash('その名前はほかの人が使っています', 'error');
    } else {
        $auto ? autosave_done() : flash('ニックネームを保存しました');
    }
    redirect('tools');
}
$st = db()->prepare('SELECT game_name FROM user_account WHERE user_id = ?');
$st->execute([(int)current_user()['user_id']]);
$gameName = (string)$st->fetchColumn();

// [行き先, アイコン, 名前, 説明, タグ（権限のラベル。無ければ省略）]
$tools = [
    // 楽曲データベース・練習プレイヤー（ログインしていれば誰でも。TAB 譜の作成・編集だけ管理人）
    ['songs', 'library_music', '楽曲データベース',
        '過去の演奏曲の確認や、練習動画・耳コピメモの登録ができます。'],
    // 年度・ライブに付けるリンクとファイル（誰でも追加。削除は追加した人と管理者 = special.php）
    ['special', 'redeem', 'スペシャルコンテンツ', 'みんなが作ったライブごとや年度ごとの動画・ファイルなどが閲覧できます。'],
    // キャンパス周辺の飲食店の口コミ（投稿はログインしていれば誰でも。削除は投稿した人と管理者 = eat.php）
    ['eat', 'restaurant', 'おすすめ飲食店', 'キャンパス周辺の飲食店の口コミを投稿・検索できます。'],
    ['practice', 'slow_motion_video', '練習プレイヤー',
        'YouTubeの動画を再生できます。'],
    ['setting_sheet', 'description', 'セッティングシート作成',
        'セットリストやセット図を記入し、提出用の PDF を作成します。'],
    // 型紙（会場ごとの PDF と座標）の登録。誰でも作れる（編集・削除は作った人と管理者だけ）
    ['sheet_templates', 'edit_document', 'セッティングシート編集（PC推奨）',
        '新しい会場の PDF を取り込み、作成用テンプレートを編集します。'],
    // 会場の最寄り駅・機材・過去のライブ（誰でも見られて、誰でも編集できる）
    ['venue_list', 'location_on', 'ライブ会場リスト', '会場の最寄り駅・機材・過去のライブを確認できます。'],
    // 練習スタジオの情報・料金シミュレーション・地図（見るのも編集もログインしていれば誰でも。変更は編集履歴から復元できる = studio_info.php）
    ['studio_list', 'piano', 'スタジオ情報', '練習スタジオの料金・学割・機材・予約ページを確認でき、料金シミュレーションとスタジオマップも使えます。'],
    // 落ちものパズル（ログインしていれば誰でも。点数は自己ベストだけ block_best に残り、ランキングに出る）
    ['block', 'grid_view', 'ブロックパズル', 'テ◯リスができます。月間ランキング付き。'],
    // イントロクイズ（ログインしていれば誰でも。点数は自己ベストだけ intro_best に残り、ランキングに出る）
    ['intro', 'headphones', 'イントロクイズ', 'サークルで演奏された曲を聴いて曲名を当てるクイズです。月間ランキングもあります。'],
    // 合宿の班対抗クイズ。回答する端末はログインなしで quiz_play.php から入る
    ['quiz', 'photo_camera', '写真当てクイズ', '写真を全員の端末に一斉に表示して、班ごとに回答します。'],
    // 対戦できるゲーム（イントロの次にまとめて置く）。大富豪の月間の成績は daifugo_month、リバーシの一人用の点数は solo_best
    ['daifugo', 'playing_cards', '大富豪', '4人で対戦できます。人数が足りなければ CPU が入ります。', 'ベータ版'],
    ['gakkiya', 'storefront', 'たくさん稼げ！楽器屋バイト', '1人でも部員とも遊べます。月間ランキングもあります。', 'ベータ版'],
    ['billiards', 'counter_9', 'ビリヤード', 'CPU や部員と9ボールで対戦できます。', 'ベータ版'],
    ['reversi', 'contrast', 'リバーシ', 'CPU や部員と対戦できます。月間ランキングもあります。', 'ベータ版'],
    // 楽器で床を塗り合う3Dゲーム（CPU と2対2。DB は使わない）
    ['music_toon', 'format_paint', 'スプラッシュトゥーン', 'ス◯ラトゥーン風のゲームです。', 'ベータ版'],
    // アビーを賭けて遊ぶゲームとショップ（casino.php）
    ['casino', 'casino', 'アビーカジノ', 'アビーを賭けてスロットやブラックジャックなどで遊べます。ショップとランキングもあります。', 'ベータ版'],
    // 顔を作って、公園・スタジオ・ライブの部屋で動かす（face.php）
    ['face', 'face', 'アビーコレクション', 'パーツを選んで顔を作ります。作った顔は公園やスタジオ、ライブに登場します。', 'ベータ版'],
    // アビーコレクションの楽器データと描画をそのまま参照する単体の3D楽器シミュレーター
    ['instrument_sim', 'music_note', '楽器シミュレーター', '色やパーツをカスタムして楽器のモデルを作成できます。', 'ベータ版'],
    // シミュレーターで公開（鍵を開ける）にした楽器が横に流れる
    ['instrument_gallery', 'account_balance', 'ギャラリー', 'みんなが作ったギターやベースを鑑賞できます。', 'ベータ版'],
    // 代表的な機種とギャラリーの楽器を、その場で弾く（音は弦の動きの計算 = assets/instrument_voice.js）
    ...(instrument_sound_open() ? [['instrument_play', 'play_circle', 'サウンドシミュレーター', '回路をシミュレートした楽器とアンプで試奏できます。', INSTRUMENT_SOUND_ADMIN_ONLY ? '管理者' : 'ベータ版']] : []),
    // 実物のスネアの3Dを叩く（音は胴・ヘッド・響き線の計算 = assets/snare_voice.js）
    ...(is_admin() ? [['snare', 'album', 'スネアを叩く', 'スネアを選んで、叩く位置や強さによる音の違いを試せます。', '管理者']] : []),
    // 実物のエフェクターの3D。外観・中・基板（音は出さない = pedal.php）
    ...(is_admin() ? [['pedal', 'tune', 'エフェクターを見る', 'オーバードライブとブルースドライバーの外観と基板を見られます。', '管理者']] : []),
    // シミュレーターの画面で、木のボディから工程の順に作る（instrument_workshop.php）
    ['instrument_workshop', 'handyman', '楽器工房', '木のボディに塗装やパーツを加えて、ギターやベースを作ります。', 'ベータ版'],
    // マフスイーパー（一人用。点数は自己ベストだけ solo_best に残り、ランキングに出る = lib/solo_game.php）
    ['mines', 'flag', 'マフスイーパー', 'マインスイーパーならぬマフスイーパーです。ビッグマフを避けてマスを開けます。月間ランキングもあります。', 'ベータ版'],
    // 中央線快速の中野 → 東京を運転する（一人用。記録は残さず、DB は使わない = train.php）
    ['train', 'train', '電車シミュレーター', '路線を選んで運転し、時刻どおりに停止位置へ止めます。', 'ベータ版'],
    // 3Dのクレーンゲーム（一人用。物理演算はブラウザ = assets/crane/。点数は自己ベストだけ solo_best に残る）
    ['crane', 'toys', 'クレーンゲーム', 'ぬいぐるみやお菓子をアームでつかみます。月間ランキングもあります。', 'ベータ版'],
    // ナンプレ（一人用。点数は自己ベストだけ solo_best に残り、ランキングに出る = lib/solo_game.php）
    ['nanpure', 'grid_on', 'ナンプレ', '5段階の難しさで遊べます。月間ランキングもあります。', 'ベータ版'],
    // クラシックのメロディーの練習（進み具合はブラウザだけに残る = piano.php）
    ['piano', 'piano', 'ピアノ', '有名なクラシックのメロディーを練習できます。', 'ベータ版'],
    // 画面のドラムセット（個人演奏とレッスン）。記録は端末の中だけで、DB は使わない
    ['drum', 'music_note', 'ドラム', '画面のドラムセットを演奏できます。基本のリズムを練習するレッスンもあります。', 'ベータ版'],
    // 3D のピンボール（一人用。点数は自己ベストだけ solo_best に残り、ランキングに出る）
    ['pinball', 'sports_esports', 'ミッドナイトパーク', '停電した遊園地を復旧していく3Dピンボールです。月間ランキングもあります。', 'ベータ版'],
    // 一人用ゲーム（ログインしていれば誰でも。点数は自己ベストだけ solo_best に残り、ランキングに出る = lib/solo_game.php）
    ['chord', 'piano', 'コード鍵盤', '鍵盤で選んだ音のコード名を表示します。音当てもできます。月間ランキングもあります。', 'ベータ版'],
];
// 名簿から出順を決める（管理者だけ。公開するまでは部員に見せない）
if (is_executive()) {
    $tools[] = ['tt_builder', 'view_timeline', 'タイムテーブル作成',
        '名簿または登録済みの予定ライブから、日程希望・連続出演・学年を見ながら出演順を決めます。', '幹部'];
    // ライブ前のスタジオ練習の部屋割り（studio.php）
    $tools[] = ['studio', 'meeting_room', 'スタジオ割',
        '練習が必要かどうかを集め、メンバーが重ならない順番と部屋を決めて画像にまとめます。', '幹部'];
}
// バンド希望調査（作れる幹部と、見られる調査がある人だけ）
require_once __DIR__ . '/lib/band_survey.php';
require_once __DIR__ . '/lib/versus.php';
$versusMarks = versus_marks(versus_rooms(db())); // カードの「待機中・対戦中」
if (band_survey_ready() && (band_survey_can_create() || band_survey_list(db()))) {
    $tools[] = ['band_survey', 'poll', 'バンド希望調査', '部員の希望順位から、バンドごとの優先度を集計します。', '幹部'];
}
// ライブの写真を撮影時刻でバンドに振り分ける（ログインしていれば誰でも。photo_sort.php）
$tools[] = ['photo_sort', 'photo_library', '写真の振り分け', 'ライブの写真を撮影時刻からバンドごとに分けて登録します。'];
// 曲とチャプターの解析（ログインしていれば誰でも）。運営ツールの一番上
array_unshift($tools, ['setlist_jobs', 'timer', 'ライブ音源の編集状況', 'セットリストとチャプターの登録がどこまで進んだかを確認できます。']);
// スタ連（スタジオ練習）の日程調整（sched.php）。ログインしていれば誰でも
$tools[] = ['sched', 'event_available', 'スタジオ練習の日程調整',
    '時間割・カレンダーからメンバー全員の空きを出し、スタジオの料金と一緒に候補を並べます。'];
// 回答受付中のスタジオ割に自分が出るバンドがあれば、回答ページのカードをタブの上に出す
$answerCards = []; // 回答受付中のカード。タブの上に常に出す
foreach (studio_answer_open_lives(db(), (int)current_user()['user_id']) as $r) {
    $answerCards[] = ['studio_answer?live=' . (int)$r['live_id'], 'meeting_room', $r['name'] . ' スタジオ練習', '練習を希望するかどうか回答してください。', '回答受付中'];
}
foreach (!empty(current_user()['member_id']) ? sched_todo_polls(db(), (int)current_user()['member_id']) : [] as $p) {
    $answerCards[] = ['sched_me?poll=' . (int)$p['sched_poll_id'], 'event_available', $p['title'] . ' 日程調整', date('n/j', strtotime((string)$p['date_from'])) . '〜' . date('n/j', strtotime((string)$p['date_to'])) . ' の空きを回答してください。', '未回答'];
}

// タブ: 行き先 => タブ。ここに無いツールは「便利ツール」に入る
$tabs = ['data' => 'データ', 'useful' => '便利ツール', 'admin' => '運営ツール', 'game' => 'ゲーム'];
// ゲームタブの中の小タブ: 行き先 => 小タブ（tools?tab=game&sub=…）
$subTabs = ['battle' => '対戦', 'solo' => '一人用', 'instrument' => '楽器'];
$subOf = ['daifugo' => 'battle', 'gakkiya' => 'battle', 'billiards' => 'battle', 'reversi' => 'battle', 'music_toon' => 'battle',
    'block' => 'solo', 'pinball' => 'solo', 'intro' => 'solo', 'mines' => 'solo', 'nanpure' => 'solo', 'crane' => 'solo', 'train' => 'solo', 'casino' => 'solo', 'face' => 'solo',
    'instrument_sim' => 'instrument', 'instrument_gallery' => 'instrument', 'instrument_play' => 'instrument', 'snare' => 'instrument', 'pedal' => 'instrument', 'instrument_workshop' => 'instrument', 'piano' => 'instrument', 'drum' => 'instrument', 'chord' => 'instrument'];
$tabOf = [
    'songs' => 'data', 'venue_list' => 'data', 'studio_list' => 'data', 'eat' => 'data', 'special' => 'data',
    'tt_builder' => 'admin', 'studio' => 'admin', 'sheet_templates' => 'admin', 'band_survey' => 'admin', 'setlist_jobs' => 'admin',
    'daifugo' => 'game', 'gakkiya' => 'game', 'billiards' => 'game', 'reversi' => 'game', 'music_toon' => 'game',
    'block' => 'game', 'pinball' => 'game', 'intro' => 'game', 'mines' => 'game', 'nanpure' => 'game', 'crane' => 'game', 'train' => 'game', 'casino' => 'game', 'face' => 'game',
    'instrument_sim' => 'game', 'instrument_gallery' => 'game', 'instrument_play' => 'game', 'snare' => 'game', 'pedal' => 'game', 'instrument_workshop' => 'game', 'piano' => 'game', 'drum' => 'game', 'chord' => 'game',
];
$grouped = array_fill_keys(array_keys($tabs), []);
foreach ($tools as $t) {
    $grouped[$tabOf[$t[0]] ?? 'useful'][] = $t;
}
$grouped = array_filter($grouped); // 中身が無いタブは出さない
$tab = (string)($_GET['tab'] ?? '');
$sub = (string)($_GET['sub'] ?? '');
if (!isset($subTabs[$sub])) {
    $sub = 'battle';
}
if (!isset($grouped[$tab])) {
    $tab = (string)array_key_first($grouped);
}

render_header('ツール', 'tools');
?>
<div class="tools-head">
    <h1 class="display display--sm">ツール</h1>
    <form method="post" action="tools" class="tools-head__name" data-autoform data-autoform-blur>
        <?= csrf_field() ?>
        <label for="tools-game-name" class="muted small">ニックネーム</label>
        <input type="text" id="tools-game-name" name="game_name" maxlength="30" autocomplete="off" value="<?= h($gameName) ?>" placeholder="<?= h((string)current_user()['name']) ?>">
        <button type="button" class="info-tip" <?= tip_attr('ランキングや対戦、ギャラリーに表示される名前です。空欄は本名になります。') ?> aria-label="ニックネームの説明"><?= icon('info') ?></button>
        <button type="submit" class="btn btn--sm" data-autoform-hide>保存</button>
    </form>
</div>
<?php if ($answerCards): ?>
<div class="tool-list">
    <?php foreach ($answerCards as $t): [$href, $ic, $name, $desc] = $t; ?>
        <a class="card tool-card" href="<?= h($href) ?>">
            <span class="tool-card__icon"><?= icon($ic) ?></span>
            <span class="tool-card__body">
                <span class="tool-card__name"><?= h($name) ?> <span class="tag"><?= h($t[4]) ?></span></span>
                <span class="muted small"><?= h($desc) ?></span>
            </span>
        </a>
    <?php endforeach; ?>
</div>
<?php endif; ?>
<nav class="tabs tabs--static" aria-label="ツールの種類" data-tool-tabs>
    <?php foreach (array_keys($grouped) as $k): ?>
        <a class="tab<?= $k === $tab ? ' is-active' : '' ?>" href="tools?tab=<?= h($k) ?><?= $k === 'game' ? '&amp;sub=' . h($sub) : '' ?>" data-tab="<?= h($k) ?>"<?= $k === $tab ? ' aria-current="page"' : '' ?>><?= h($tabs[$k]) ?></a>
    <?php endforeach; ?>
</nav>
<?php foreach ($grouped as $k => $list): ?>
<?php // ゲームは小タブごとに一覧を分け、全部出力して見せる方だけを切り替える
$panes = [];
foreach ($list as $t) {
    $panes[$k === 'game' ? ($subOf[$t[0]] ?? '') : ''][] = $t;
}
?>
<?php if ($k === 'game'): ?>
<nav class="tabs tabs--static" aria-label="ゲームの種類" data-tool-pane="game" data-tool-subtabs<?= $k === $tab ? '' : ' hidden' ?>>
    <?php foreach ($subTabs as $sk => $sl): ?>
        <a class="tab<?= $sk === $sub ? ' is-active' : '' ?>" href="tools?tab=game&amp;sub=<?= h($sk) ?>" data-sub="<?= h($sk) ?>"<?= $sk === $sub ? ' aria-current="page"' : '' ?>><?= h($sl) ?></a>
    <?php endforeach; ?>
</nav>
<?php endif; ?>
<?php foreach ($panes as $sk => $items): ?>
<div class="tool-list" data-tool-pane="<?= h($k) ?>"<?= $sk !== '' ? ' data-tool-sub="' . h($sk) . '"' : '' ?><?= $k === $tab && ($sk === '' || $sk === $sub) ? '' : ' hidden' ?>>
    <?php foreach ($items as $t): [$href, $ic, $name, $desc] = $t; $tag = $t[4] ?? null; ?>
        <a class="card tool-card" href="<?= h($href) ?>">
            <span class="tool-card__icon"><?= icon($ic) ?></span>
            <span class="tool-card__body">
                <span class="tool-card__name"><?= h($name) ?><?= $tag !== null ? ' <span class="tag">' . h($tag) . '</span>' : '' ?><?= isset($versusMarks[$href]) ? ' <span class="tag tag--ok">' . h($versusMarks[$href]) . '</span>' : '' ?></span>
                <span class="muted small"><?= h($desc) ?></span>
            </span>
        </a>
    <?php endforeach; ?>
</div>
<?php endforeach; ?>
<?php endforeach; ?>
<p class="muted small" data-tool-pane="useful"<?= $tab === 'useful' ? '' : ' hidden' ?>>登録済みのバンドのシートは、バンドのページの「セッティングシート作成」から作ると、メンバーと曲が最初から入ります。</p>
<div class="versus-push-fab" data-tool-pane="game" data-tool-sub="battle"<?= $tab === 'game' && $sub === 'battle' ? '' : ' hidden' ?>><?php require __DIR__ . '/partials/versus_push.php'; ?></div>
<?php render_footer();
