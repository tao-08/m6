<?php
/**
 * =====================================================================
 *  face.php — アビーコレクション（tools.php から入る）
 * =====================================================================
 *  パーツを選んで顔を作り、公園・スタジオ・ライブ・シークレットルームで動かす。
 *  ここは枠と名簿の候補を出すだけ（POST を受けない）。保存と取り出しは api_face.php、
 *  画面の動きは assets/face.js、3D は assets/face_model.js と assets/face_world.js。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php'; // render_suggest_datalist()
require_once __DIR__ . '/lib/face.php';
require_once __DIR__ . '/lib/instrument_modules.php';
$user = require_login();
$pdo = db();

$ready = face_ready($pdo);
$members = $ready ? $pdo->query('SELECT member_id, name, name_kana, retired FROM member ORDER BY name')->fetchAll(PDO::FETCH_ASSOC) : [];
$hideRetired = !empty($_SESSION['user']['hide_retired']);
$choices = [];
foreach ($members as $m) {
    if (!$hideRetired || !$m['retired']) {
        $choices[$m['name']] = (string)$m['name_kana'];
    }
}
$config = [
    'me' => empty($user['member_id']) ? null : (int)$user['member_id'],
    'admin' => is_admin(),
    'max' => FACE_MAX,
    'perPerson' => FACE_PER_PERSON,
    'members' => array_map(static fn(array $m): array => [(int)$m['member_id'], (string)$m['name']], $members),
];

render_header('アビーコレクション', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/face.css') ?>">
<h1 class="face-sr">アビーコレクション</h1>
<?php if (!$ready): ?>
    <p class="card muted">準備中です</p>
<?php render_footer(); exit; endif; ?>
<script type="importmap"><?= instrument_import_map(['face_model', 'face_pose', 'face_world', 'face_camera']) ?></script>
<script type="application/json" id="face-config"><?= json_encode($config, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<?= render_suggest_datalist('face-members', array_keys($choices), $choices) ?>

<div class="face-app" id="face-app">
    <div class="face-bar" data-bar>
        <div class="tabs face-rooms">
            <button type="button" class="tab is-active" data-room="park" aria-pressed="true">公園</button>
            <button type="button" class="tab" data-room="studio" aria-pressed="false">スタジオ</button>
            <button type="button" class="tab" data-room="live" aria-pressed="false">ライブ</button>
            <button type="button" class="tab" data-room="ramen" aria-pressed="false">ラーメン屋</button>
            <button type="button" class="tab" data-room="secret" aria-pressed="false" aria-label="シークレット" hidden><?= icon('lock') ?></button>
            <button type="button" class="tab" data-room="mine" aria-pressed="false">作った顔</button>
        </div>
        <button type="button" class="btn btn--primary btn--sm face-bar__new" data-act="new" aria-label="作る"><?= icon('add') ?> <span>作る</span></button>
    </div>
    <p class="face-error" data-error role="alert" hidden></p>

    <div data-screen="room">
        <div class="face-stage" data-stage="room" tabindex="0" role="group" aria-label="部屋">
            <div class="tabs face-sides" data-sides hidden></div>
            <button type="button" class="icon-btn face-stage__reset" data-act="recenter" aria-label="最初の向きに戻す" title="最初の向きに戻す" hidden><?= icon('restart_alt') ?></button>
            <button type="button" class="icon-btn face-stage__call" data-act="call" aria-label="人を呼ぶ" title="人を呼ぶ" hidden><?= icon('campaign') ?></button>
            <button type="button" class="icon-btn face-stage__camera" data-act="camera" aria-label="写真を撮る" title="写真を撮る" hidden><?= icon('photo_camera') ?></button>
            <button type="button" class="btn btn--primary face-stage__center" data-act="new" data-empty hidden><?= icon('add') ?> 顔を作る</button>
            <button type="button" class="icon-btn face-stage__new" data-act="new" aria-label="作る" title="作る"><?= icon('add') ?></button>
            <button type="button" class="icon-btn face-stage__self" data-act="self" aria-label="自分の顔を作る" title="自分の顔を作る" hidden><?= icon('person_add') ?></button>
            <button type="button" class="icon-btn face-stage__next" data-act="next" aria-label="次の顔ぶれ" title="次の顔ぶれ" hidden><?= icon('chevron_right') ?></button>
        </div>
        <ul class="face-people" data-people aria-label="この部屋にいる人"></ul>
    </div>

    <div data-screen="mine" hidden>
        <div class="face-search"><input type="search" class="search" data-q maxlength="50" aria-label="名前で絞り込み" placeholder="名前"><button type="button" class="icon-btn face-search__new" data-act="new" aria-label="作る" title="作る"><?= icon('add') ?></button></div>
        <p class="muted small" data-count></p>
        <ul class="face-grid" data-mine></ul>
        <div class="face-more"><button type="button" class="icon-btn" data-act="more" aria-label="もっと見る" title="もっと見る" hidden><?= icon('expand_more') ?></button></div>
    </div>

    <div class="face-editor" data-screen="editor" hidden>
        <div class="face-editor__top">
            <button type="button" class="icon-btn" data-act="close" aria-label="戻る" title="戻る"><?= icon('arrow_back') ?></button>
            <strong class="face-editor__who" data-who-label></strong>
            <button type="button" class="icon-btn" data-act="png" aria-label="画像を保存" title="画像を保存"><?= icon('download') ?></button>
        </div>
        <div class="face-stage face-stage--preview" data-stage="preview"></div>
        <div class="face-cats" data-cats></div>
        <div class="face-panel" data-panel></div>
        <div class="face-tools">
            <button type="button" class="icon-btn" data-act="undo" aria-label="元に戻す" title="元に戻す" disabled><?= icon('undo') ?></button>
            <button type="button" class="icon-btn" data-act="random" aria-label="おまかせ" title="おまかせ"><?= icon('shuffle') ?></button>
            <button type="button" class="icon-btn" data-act="private" aria-label="非公開" title="非公開" aria-pressed="false"><?= icon('lock_open') ?></button>
            <button type="button" class="btn btn--primary face-tools__save" data-act="ask-save">保存</button>
        </div>
    </div>

<div class="face-camera" data-camera hidden>
    <div class="face-camera__view" data-camera-view tabindex="0" role="group" aria-label="撮影範囲"></div>
        <button type="button" class="icon-btn face-camera__reset" data-camera-act="recenter" aria-label="最初の向きに戻す" title="最初の向きに戻す" hidden><?= icon('restart_alt') ?></button>
        <button type="button" class="icon-btn face-camera__close" data-camera-act="close" aria-label="閉じる" title="閉じる"><?= icon('close') ?></button>
    <button type="button" class="icon-btn face-camera__call" data-camera-act="call" aria-label="人を呼ぶ" title="人を呼ぶ"><?= icon('campaign') ?></button>
    <div class="face-camera__bar">
        <button type="button" class="icon-btn" data-camera-act="out" aria-label="縮小" title="縮小"><?= icon('zoom_out') ?></button>
        <button type="button" class="face-camera__shutter" data-camera-act="shoot" aria-label="撮影" title="撮影"><?= icon('photo_camera') ?></button>
        <button type="button" class="icon-btn" data-camera-act="in" aria-label="拡大" title="拡大"><?= icon('zoom_in') ?></button>
    </div>
</div>
<div class="face-shot" data-shot hidden>
    <canvas class="face-shot__preview" data-shot-preview role="img" aria-label="撮った写真"></canvas>
    <div class="face-shot__tools">
        <div class="face-shot__frames" data-frames role="group" aria-label="枠"></div>
        <div class="tabs face-shot__names" role="group" aria-label="名前の表示">
            <button type="button" class="tab is-active" data-names="none" aria-pressed="true">なし</button>
            <button type="button" class="tab" data-names="nick" aria-pressed="false">ニックネーム</button>
            <button type="button" class="tab" data-names="name" aria-pressed="false">名前</button>
        </div>
        <textarea class="face-shot__comment" data-comment rows="2" maxlength="60" aria-label="コメント" placeholder="コメント"></textarea>
        <p class="face-shot__note" data-shot-note hidden>ニックネームのない人がいます</p>
        <div class="face-shot__actions">
            <button type="button" class="btn btn--ghost" data-shot-act="retake">撮り直す</button>
            <button type="button" class="btn btn--primary" data-shot-act="save">保存</button>
        </div>
    </div>
</div>
<?php // 開いたときは入力欄でなく枠にフォーカスを置く（スマホのキーボードが勝手に出ない） ?>
<dialog class="modal modal--sheet face-call" data-call aria-labelledby="face-call-title" tabindex="-1" autofocus>
    <div class="face-call__head">
        <button type="button" class="icon-btn" data-camera-act="call-back" data-call-back aria-label="戻る" title="戻る" hidden><?= icon('arrow_back') ?></button>
        <h2 class="modal__title" id="face-call-title" data-call-title>人を呼ぶ</h2>
        <button type="button" class="icon-btn" data-camera-act="call-close" aria-label="閉じる" title="閉じる"><?= icon('close') ?></button>
    </div>
    <input type="search" class="search" data-call-q aria-label="名前" placeholder="名前" autocomplete="off">
    <ul class="face-call__list" data-call-list></ul>
    <div class="face-call__parts" data-call-parts hidden></div>
</dialog>

<dialog class="modal face-picture" data-picture aria-label="画像">
    <div class="modal__body">
        <img alt="保存する画像">
        <div class="form-actions">
            <button type="button" class="btn btn--ghost" data-act="picture-close">閉じる</button>
            <a class="btn btn--primary" download><?= icon('download') ?> 保存</a>
        </div>
    </div>
</dialog>

<dialog class="modal face-save" data-save aria-labelledby="face-save-title">
    <form class="modal__body" data-save-form novalidate>
        <div class="face-detail__head">
            <h2 class="modal__title" id="face-save-title">保存</h2>
            <button type="button" class="icon-btn" data-act="save-close" aria-label="閉じる" title="閉じる"><?= icon('close') ?></button>
        </div>
        <div class="face-who">
            <label class="field" data-who-member><span>誰の顔</span>
                <input type="text" data-member data-suggest-list="face-members" autocomplete="off" maxlength="50" placeholder="メンバー名"></label>
            <label class="field" data-who-other hidden><span>名前</span>
                <input type="text" data-name autocomplete="off" maxlength="20"></label>
            <strong data-who-fixed hidden></strong>
            <button type="button" class="btn btn--ghost face-who__other" data-act="other" aria-pressed="false">メンバー以外</button>
            <label class="field"><span>ニックネーム</span>
                <input type="text" data-nickname autocomplete="off" maxlength="20"></label>
        </div>
        <p class="face-error" data-save-error role="alert" hidden></p>
        <div class="form-actions"><button type="submit" class="btn btn--primary" data-act="save">保存</button></div>
    </form>
</dialog>

<dialog class="modal face-detail" data-detail aria-labelledby="face-detail-title">
    <div class="modal__body">
        <div class="face-detail__head">
            <h2 class="modal__title" id="face-detail-title" data-title></h2>
            <button type="button" class="icon-btn" data-act="detail-close" aria-label="閉じる" title="閉じる"><?= icon('close') ?></button>
        </div>
        <ul class="face-grid" data-versions></ul>
        <div class="face-more"><button type="button" class="icon-btn" data-act="more-versions" aria-label="もっと見る" title="もっと見る" hidden><?= icon('expand_more') ?></button></div>
    </div>
</dialog>

<dialog class="modal" data-request aria-labelledby="face-request-title">
    <form class="modal__body" data-request-form>
        <h2 class="modal__title" id="face-request-title">好きなもののリクエスト</h2>
        <label class="field"><span class="face-sr">好きなもの</span><input type="text" name="text" maxlength="50" required autocomplete="off"></label>
        <p class="face-error" data-request-error role="alert" hidden></p>
        <div class="form-actions">
            <button type="button" class="btn btn--ghost" data-act="request-close">閉じる</button>
            <button type="submit" class="btn btn--primary">送信</button>
        </div>
    </form>
</dialog>
</div>

<script src="<?= asset_url('assets/face_parts.js') ?>"></script>
<script src="<?= asset_url('assets/face_rooms.js') ?>"></script>
<script src="<?= asset_url('assets/face_photo.js') ?>"></script>
<script type="module" src="<?= asset_url('assets/face.js') ?>"></script>
<?php render_footer();
