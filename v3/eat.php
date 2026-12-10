<?php
/**
 * =====================================================================
 *  eat.php — おすすめ飲食店（tools.php から入る）
 * =====================================================================
 *  表示: キャンパス（駿河台・和泉・中野・生田）のタブ → そのキャンパスの周りのお店のピンを地図（Google マップ）に出し、
 *        その下にお店のカード（平均の★・口コミ数・ジャンル・予算・徒歩の目安・口コミ）。絞り込み・並び替えは JS（assets/eat.js）
 *  投稿: ログインしていれば誰でも。お店は Google の検索（api_eat_search.php）から選ぶ。1人1店1件（もう一度投稿すると上書き）
 *  削除: 自分の口コミと、管理者はすべて。口コミが0件になったお店も消す
 *
 *  セキュリティ:
 *    ・POST は verify_csrf() で CSRF を確認。削除は「自分の口コミか管理者か」をサーバー側で必ず確かめる
 *    ・お店の名前・住所・座標はブラウザから受け取らず、Place ID からサーバーが Google に取り直す（lib/eat.php）
 *    ・SQL はプリペアドステートメント、画面の文字は h() で XSS 対策。地図用のデータは json_encode(JSON_HEX_TAG …) で埋め込む
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/eat.php';
require_once __DIR__ . '/lib/history.php'; // 変更履歴（lib/history_master.php）
$user = require_login();
$userId = (int)$user['user_id'];
$pdo = db();

// 今のキャンパス: ?campus= → 前回見たキャンパス（セッション）→ 駿河台
$campuses = eat_areas();
$campusName = (string)($_GET['campus'] ?? $_POST['campus'] ?? $_SESSION['eat_campus'] ?? '');
if (eat_campus($campusName) === null) {
    $campusName = '駿河台'; // 初めて開いたときは大学のキャンパスから（タブは新宿が先頭）
}
$_SESSION['eat_campus'] = $campusName;
$back = 'eat?campus=' . rawurlencode($campusName);

// =====================================================================
//  POST（口コミの投稿 / 削除）
// =====================================================================
if (is_post()) {
    verify_csrf();
    $action = (string)($_POST['action'] ?? '');

    if ($action === 'delete') {
        $st = $pdo->prepare('SELECT eat_place_id, user_id FROM eat_review WHERE eat_review_id = ?');
        $st->execute([(int)($_POST['review_id'] ?? 0)]);
        $r = $st->fetch();
        if (!$r) {
            redirect($back); // もう消えている（2回押した等）。何もしない
        }
        if ((int)$r['user_id'] !== $userId && !is_admin()) { // 画面にボタンを出していなくても、送られてきたら必ず確かめる
            error_page(403, '削除できません');
        }
        // 変更前を残す。お店が0件で消えても、お店の名前は記録の名前に残る
        $nameSt = $pdo->prepare('SELECT name FROM eat_place WHERE eat_place_id = ?');
        $nameSt->execute([(int)$r['eat_place_id']]);
        change_master_begin($pdo, 'eat_review', '口コミを削除（' . (string)$nameSt->fetchColumn() . '）', [(int)$_POST['review_id']]);
        $pdo->beginTransaction();
        $pdo->prepare('DELETE FROM eat_review WHERE eat_review_id = ?')->execute([(int)($_POST['review_id'])]);
        // 口コミが0件になったお店は消す（NOT EXISTS = 1件も無ければ）
        $pdo->prepare('DELETE FROM eat_place WHERE eat_place_id = ? AND NOT EXISTS (SELECT 1 FROM eat_review WHERE eat_place_id = ?)')
            ->execute([(int)$r['eat_place_id'], (int)$r['eat_place_id']]);
        $pdo->commit();
        flash('削除しました');
        redirect($back);
    }

    // ---- 投稿 ----
    $placeId = (string)($_POST['place_id'] ?? '');
    $genre = (string)($_POST['genre'] ?? '');
    $price = (int)($_POST['price'] ?? 0);
    $rating = (int)($_POST['rating'] ?? 0);
    $menu = mb_substr(trim((string)($_POST['menu'] ?? '')), 0, 40);
    $comment = mb_substr(trim((string)($_POST['comment'] ?? '')), 0, 300);
    if (!eat_valid_place_id($placeId)) {
        flash('お店を選んでください', 'error');
        redirect($back);
    }
    if (!isset(EAT_GENRES[$genre]) || !isset(EAT_PRICES[$price]) || $rating < 1 || $rating > 5) {
        flash('ジャンル・予算・評価を選んでください', 'error');
        redirect($back);
    }

    // すでに誰かが投稿したお店なら DB のものを使う（Google を呼ばない = 料金がかからない）
    $st = $pdo->prepare('SELECT eat_place_id, campus FROM eat_place WHERE google_place_id = ?');
    $st->execute([$placeId]);
    $place = $st->fetch();
    if ($place) {
        $eatPlaceId = (int)$place['eat_place_id'];
        $savedCampus = (string)$place['campus'];
    } else {
        if (!user_take('#u_eat', $userId, 10, 'HOUR')) { // Google の有料の問い合わせを使う前に、1人あたりの回数を絞る
            flash('1時間に投稿できる店は10件までです', 'error');
            redirect($back);
        }
        try {
            $d = eat_place_details($placeId, eat_hours_reserve($pdo)); // 上限なら営業時間なし（hours = null）。あとで cron が取る
        } catch (RuntimeException $e) {
            flash($e->getMessage(), 'error');
            redirect($back);
        }
        // 店名・住所は投稿者が確認・修正した文字を保存する（空なら Google の値）
        $d['name'] = mb_substr(trim((string)($_POST['name'] ?? '')), 0, 120) ?: $d['name'];
        $d['address'] = mb_substr(trim((string)($_POST['address'] ?? '')), 0, 255) ?: $d['address'];
        $savedCampus = eat_nearest_campus($d['lat'], $d['lng']);
        if ($savedCampus === null) {
            flash('キャンパスから遠いお店は投稿できません', 'error');
            redirect($back);
        }
        // INSERT IGNORE: 同じお店を2人が同時に初めて投稿しても、UNIQUE（google_place_id）で1行だけになる。そのあと番号を読み直す
        $pdo->prepare('INSERT IGNORE INTO eat_place (google_place_id, name, address, lat, lng, maps_url, hours, hours_updated_at, campus) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$placeId, $d['name'], $d['address'], $d['lat'], $d['lng'], $d['maps_url'], $d['hours'], $d['hours'] === null ? null : date('Y-m-d H:i:s'), $savedCampus]);
        $st->execute([$placeId]);
        $eatPlaceId = (int)$st->fetchColumn();
    }

    // 履歴: もう口コミがあれば「更新」（変更前を残す）、なければ「投稿」（作った後に記録）
    $placeName = $pdo->prepare('SELECT name FROM eat_place WHERE eat_place_id = ?');
    $placeName->execute([$eatPlaceId]);
    $placeName = (string)$placeName->fetchColumn();
    $had = $pdo->prepare('SELECT eat_review_id FROM eat_review WHERE eat_place_id = ? AND user_id = ?');
    $had->execute([$eatPlaceId, $userId]);
    $hadId = (int)$had->fetchColumn();
    $op = $hadId ? change_master_begin($pdo, 'eat_review', "口コミを更新（{$placeName}）", [$hadId]) : change_master_begin($pdo, 'eat_review', "口コミを投稿（{$placeName}）", []);
    // 1人1店1件。ON DUPLICATE KEY UPDATE = UNIQUE（eat_place_id, user_id）がぶつかったら、その行を書き換える（= 上書き）
    $pdo->prepare('INSERT INTO eat_review (eat_place_id, user_id, genre, price, rating, menu, comment) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE genre = VALUES(genre), price = VALUES(price), rating = VALUES(rating), menu = VALUES(menu), comment = VALUES(comment)')
        ->execute([$eatPlaceId, $userId, $genre, $price, $rating, $menu, $comment]);
    if ($hadId) {
        change_master_discard_if_same($pdo, $op); // 同じ内容でもう一度投稿しただけなら残さない
    } else {
        $new = $pdo->prepare('SELECT eat_review_id FROM eat_review WHERE eat_place_id = ? AND user_id = ?');
        $new->execute([$eatPlaceId, $userId]);
        change_master_created($pdo, $op, 'eat_review', (int)$new->fetchColumn());
    }
    flash('投稿しました');
    redirect('eat?campus=' . rawurlencode($savedCampus) . '#eat-' . $eatPlaceId);
}

// =====================================================================
//  表示用のデータ
// =====================================================================
$places = eat_places($pdo, $campusName, $userId);
$campus = eat_campus($campusName);
$jsonFlags = JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT;
$gkey = (string)(config('maps')['api_key'] ?? ''); // 地図専用キー（studio_list.php と同じ）。空なら地図を出さない
$pins = array_map(fn($p) => ['id' => $p['id'], 'name' => $p['name'], 'lat' => $p['lat'], 'lng' => $p['lng'],
    'sub' => EAT_GENRES[$p['genre']] . ' ' . eat_stars($p['avg']), 'color' => EAT_GENRE_COLORS[$p['genre']], 'icon' => EAT_GENRE_ICONS[$p['genre']]], $places);

render_header('おすすめ飲食店', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/studio_info.css') ?>"><!-- 地図・ピン・大学の吹き出しはスタジオマップと共通 -->
<link rel="stylesheet" href="<?= asset_url('assets/eat.css') ?>">
<nav class="crumbs"><a href="tools">ツール</a></nav>
<h1 class="display display--sm">おすすめ飲食店</h1>

<nav class="tabs" aria-label="キャンパス">
    <?php foreach ($campuses as $c): ?>
        <a class="tab<?= $c['name'] === $campusName ? ' is-active' : '' ?>" href="eat?campus=<?= h(rawurlencode($c['name'])) ?>"<?= $c['name'] === $campusName ? ' aria-current="page"' : '' ?>><?= h($c['name']) ?></a>
    <?php endforeach; ?>
</nav>

<!-- 地図。data は JS（assets/eat.js）が読んでピンを立てる。キャンパスの吹き出しは今のキャンパスだけ -->
<?php if ($gkey !== ''): ?>
<div class="card sinfo-mapcard">
    <div class="sinfo-map sinfo-map--list" id="eat-map" role="region" aria-label="<?= h($campusName) ?>周辺の地図"></div>
</div>
<script type="application/json" id="eat-pins"><?= json_encode($pins, $jsonFlags) ?></script>
<script type="application/json" id="eat-campus" data-logo="<?= h(asset_url('assets/meiji-logo.svg')) ?>"><?= json_encode($campus, $jsonFlags) ?></script>
<?php endif; ?>

<?php if ($places): ?>
    <!-- 絞り込み・並び替え（JS: setupFilter）。ページを移動せず、カードと地図のピンを隠す -->
    <div class="card eat-filter" id="eat-filter">
        <input type="search" class="search" name="q" placeholder="店名・メニュー・口コミ" aria-label="キーワード" autocomplete="off">
        <select name="sort" aria-label="並び順">
            <option value="new">新着順</option>
            <option value="rating">評価順</option>
            <option value="near">近い順</option>
        </select>
        <select name="price" aria-label="予算">
            <option value="">予算</option>
            <?php foreach (EAT_PRICES as $k => $label): ?><option value="<?= $k ?>"><?= h($label) ?></option><?php endforeach; ?>
        </select>
        <select name="genre" aria-label="ジャンル">
            <option value="">ジャンル</option>
            <?php foreach (EAT_GENRES as $k => $label): ?><option value="<?= h($k) ?>"><?= h($label) ?></option><?php endforeach; ?>
        </select>
        <span class="muted small" data-filter-count></span>
    </div>
    <p class="muted small" data-filter-empty hidden><?= icon('search_off') ?> 該当なし</p>

    <ul class="eat-list" id="eat-list">
        <?php foreach ($places as $i => $p): ?>
            <?php
            // 絞り込みのキーワードの対象: 店名・住所・ジャンル・メニュー・口コミ（小文字にそろえて data に入れる）
            $hay = mb_strtolower(implode(' ', [$p['name'], $p['address'], EAT_GENRES[$p['genre']],
                ...array_column($p['reviews'], 'menu'), ...array_column($p['reviews'], 'comment')]));
            $mine = array_values(array_filter($p['reviews'], fn($r) => $r['mine']))[0] ?? null;
            $placeJson = h(json_encode(['gid' => $p['gid'], 'name' => $p['name'], 'address' => $p['address'], 'genre' => $mine['genre'] ?? $p['genre'],
                'price' => $mine['price'] ?? $p['price'], 'rating' => $mine['rating'] ?? 0, 'menu' => $mine['menu'] ?? '', 'comment' => $mine['comment'] ?? ''], $jsonFlags));
            ?>
            <li class="card eat-card" id="eat-<?= $p['id'] ?>" data-eat-id="<?= $p['id'] ?>" data-genre="<?= h($p['genre']) ?>" data-price="<?= $p['price'] ?>"
                data-rating="<?= h((string)$p['avg']) ?>" data-count="<?= $p['count'] ?>" data-walk="<?= $p['walk'] ?>" data-lat="<?= h((string)$p['lat']) ?>" data-lng="<?= h((string)$p['lng']) ?>" data-order="<?= (int)$i ?>" data-hay="<?= h($hay) ?>">
                <div class="eat-card__head">
                    <h2 class="eat-card__name"><?= h($p['name']) ?></h2>
                    <span class="tag tag--c-<?= h(EAT_GENRE_COLORS[$p['genre']]) ?>"><?= h(EAT_GENRES[$p['genre']]) ?></span>
                    <button type="button" class="icon-btn icon-btn--sm eat-card__top" data-to-map aria-label="地図に戻る" title="地図に戻る"><?= icon('arrow_upward') ?></button>
                </div>
                <div class="muted small eat-card__meta">
                    <span class="eat-stars" aria-label="評価 <?= h((string)$p['avg']) ?>"><?= h(eat_stars($p['avg'])) ?></span>
                    <span><?= h(number_format($p['avg'], 1)) ?> ・ <?= $p['count'] ?>件</span>
                    <span><?= icon('payments') ?> <?= h(EAT_PRICES[$p['price']]) ?></span>
                    <span><?= icon('directions_walk') ?> <span data-walk-min><?= $p['walk'] ?></span>分</span>
                    <?php if ($p['today'] !== ''): ?><span<?= $p['open'] ? '' : ' class="eat-closed"' ?>><?= icon('schedule') ?> <?= h($p['today']) ?></span><?php endif; ?>
                </div>
                <ul class="eat-reviews">
                    <?php foreach ($p['reviews'] as $j => $r): ?>
                        <li class="eat-review"<?= $j > 0 ? ' data-more hidden' : '' ?>>
                            <div class="eat-review__head">
                                <span class="eat-stars"><?= h(eat_stars($r['rating'])) ?></span>
                                <span class="muted small"><?= h(date('Y/n/j', strtotime((string)$r['date']))) ?></span>
                                <?php if (sees_real_names($user)): ?><span class="muted small"><?= h($r['author']) ?></span><?php endif; ?>
                                <span class="eat-review__acts"><?php /* 通報・編集・削除は右端にまとめる */ ?>
                                <?= board_signal_html($r['id'], $r['report'], $r['mine']) ?>
                                <?php if ($r['mine']): ?>
                                    <button type="button" class="icon-btn icon-btn--sm icon-btn--plain eat-review__edit" data-write data-place="<?= $placeJson ?>" aria-label="編集" title="編集"><?= icon('edit') ?></button>
                                <?php endif; ?>
                                <?php if ($r['mine'] || is_admin()): ?>
                                    <form method="post" class="eat-review__del" data-confirm="この口コミを削除しますか？">
                                        <?= csrf_field() ?>
                                        <input type="hidden" name="action" value="delete">
                                        <input type="hidden" name="campus" value="<?= h($campusName) ?>">
                                        <input type="hidden" name="review_id" value="<?= $r['id'] ?>">
                                        <button type="submit" class="icon-btn icon-btn--sm icon-btn--plain" aria-label="削除" title="削除"><?= icon('delete') ?></button>
                                    </form>
                                <?php endif; ?>
                                </span>
                            </div>
                            <?php if ($r['menu'] !== ''): ?><div class="eat-review__menu"><span class="muted small">おすすめ：</span><strong><?= h($r['menu']) ?></strong></div><?php endif; ?>
                            <?php if ($r['comment'] !== ''): ?><p class="eat-review__body"><?= nl2br(h($r['comment'])) ?></p><?php endif; ?>
                        </li>
                    <?php endforeach; ?>
                </ul>
                <?php if ($p['count'] > 1): ?>
                    <button type="button" class="eat-more" data-more-toggle><?= icon('expand_more') ?> 口コミ <?= $p['count'] ?>件</button>
                <?php endif; ?>
                <div class="eat-card__foot">
                    <?php if ($p['maps_url'] !== ''): ?>
                        <a class="btn btn--ghost btn--sm" href="<?= h($p['maps_url']) ?>" target="_blank" rel="noopener noreferrer"><?= icon('map') ?> マップで見る</a>
                    <?php endif; ?>
                    <?php if (!$mine): ?>
                        <button type="button" class="btn btn--sm" data-write data-place="<?= $placeJson ?>"><?= icon('rate_review') ?> 口コミを書く</button>
                    <?php endif; ?>
                </div>
            </li>
        <?php endforeach; ?>
    </ul>
<?php else: ?>
    <div class="empty card"><p class="empty__title">投稿がありません</p></div>
<?php endif; ?>

<!-- 投稿フォーム。お店は「探す」で Google から選ぶ（JS: setupPost）。カードの「口コミを書く」からはお店が選ばれた状態で開く -->
<details class="card togglecard eat-post" id="eat-post">
    <summary><?= icon('add') ?> <span class="togglecard__title">お店を投稿</span><?= icon('expand_more', 'togglecard__chevron') ?></summary>
    <div class="togglecard__body">
        <form class="eat-post__search" data-search data-campus="<?= h($campusName) ?>">
            <input type="search" class="search" name="q" maxlength="60" placeholder="店名・料理（<?= h($campusName) ?>周辺）" aria-label="お店を探す" autocomplete="off">
            <button type="submit" class="btn btn--sm" aria-label="探す" title="探す"><?= icon('search') ?></button>
        </form>
        <p class="muted small" data-search-status hidden></p>
        <ul class="eat-results" data-results></ul>

        <form method="post" class="eat-post__form" data-post-form hidden>
            <?= csrf_field() ?>
            <input type="hidden" name="action" value="save">
            <input type="hidden" name="campus" value="<?= h($campusName) ?>">
            <input type="hidden" name="place_id" value="">
            <div class="eat-picked">
                <?= icon('restaurant') ?>
                <div class="eat-picked__fields">
                    <input type="text" name="name" maxlength="120" required autocomplete="off" aria-label="店名" data-picked-name>
                    <input type="text" name="address" maxlength="255" autocomplete="off" aria-label="住所" data-picked-address>
                </div>
                <button type="button" class="icon-btn icon-btn--sm icon-btn--plain" data-unpick aria-label="選び直す" title="選び直す"><?= icon('close') ?></button>
            </div>
            <div class="eat-post__grid">
                <label class="field"><span>ジャンル</span>
                    <select name="genre" required>
                        <?php foreach (EAT_GENRES as $k => $label): ?><option value="<?= h($k) ?>"><?= h($label) ?></option><?php endforeach; ?>
                    </select>
                </label>
                <label class="field"><span>予算</span>
                    <select name="price" required>
                        <?php foreach (EAT_PRICES as $k => $label): ?><option value="<?= $k ?>"<?= $k === 1 ? ' selected' : '' ?>><?= h($label) ?></option><?php endforeach; ?>
                    </select>
                </label>
            </div>
            <div class="field"><span>評価</span>
                <div class="tabs tabs--filter eat-rate" role="radiogroup" aria-label="評価">
                    <?php for ($n = 1; $n <= 5; $n++): ?>
                        <label class="tab"><input type="radio" name="rating" value="<?= $n ?>" required<?= $n === 4 ? ' checked' : '' ?>><?= str_repeat('★', $n) ?></label>
                    <?php endfor; ?>
                </div>
            </div>
            <label class="field"><span>おすすめメニュー</span><input type="text" name="menu" maxlength="40" autocomplete="off"></label>
            <label class="field"><span>口コミ</span><textarea name="comment" rows="3" maxlength="300"></textarea></label>
            <div class="eat-post__actions"><button type="submit" class="btn btn--primary"><?= icon('send') ?> 投稿</button></div>
        </form>
    </div>
</details>

<?= board_report_modal_html('api_eat_report') ?>
<script src="<?= asset_url('assets/eat.js') ?>"></script>
<?php if ($gkey !== ''): ?>
<script async src="https://maps.googleapis.com/maps/api/js?key=<?= h(rawurlencode($gkey)) ?>&amp;loading=async&amp;language=ja&amp;region=JP&amp;callback=eatMapReady"></script>
<?php endif; ?>
<?php render_footer();
