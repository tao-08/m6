<?php
/**
 * =====================================================================
 *  gakkiya_play.php — たくさん稼げ！楽器屋バイトの試合（gakkiya.php から入る）
 * =====================================================================
 *  画面全体を使うので、共通のヘッダーとフッターは出さない。表示するだけ（POST を受けない）。
 *  ?room= が無ければ CPU 3人と1人で遊ぶ（記録は残さない）。あれば部員どうしの対戦（api_gakkiya.php）。
 *  assets/gakkiya/ … sim.js 試合の計算 / bot.js CPU / main.js 画面と操作 / session.js 対戦の進行 / net.js 対戦の通信 / guitars.js・shelves.js 絵 / sound.js 音
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
$user = require_login();

$roomId = max(0, (int)filter_input(INPUT_GET, 'room', FILTER_VALIDATE_INT));
$watch = false; // 参加していない部屋は観戦
if ($roomId) {
    $st = db()->prepare('SELECT 1 FROM gakkiya_player WHERE room_id = ? AND user_id = ?');
    $st->execute([$roomId, (int)$user['user_id']]);
    $watch = !$st->fetchColumn();
}

// import で読む JS にも更新時刻を付ける（.htaccess が JS を1年覚えさせるため）
$imports = [];
foreach (['sim', 'bot', 'guitars', 'shelves', 'sound', 'session', 'net'] as $name) {
    $imports["./assets/gakkiya/$name.js"] = './' . asset_url("assets/gakkiya/$name.js");
}
$imports['./assets/toon/points.js'] = './' . asset_url('assets/toon/points.js'); // アビーが所持金へ飛ぶ演出
?>
<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="csrf-token" content="<?= h(csrf_token()) ?>">
<title>たくさん稼げ！楽器屋バイト | <?= h(APP_NAME) ?></title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+JP:wght@400;500;700;900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="<?= asset_url('assets/gakkiya/game.css') ?>">
<link rel="stylesheet" href="<?= asset_url('assets/cpu_match.css') ?>">
<script type="importmap"><?= json_encode(['imports' => $imports], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?></script>
</head>
<body data-room="<?= $roomId ?>"<?= $watch ? ' data-watch="1"' : '' ?>>
<div id="time" role="timer" aria-label="残り時間">2:00</div>
<?php if ($watch): ?><a id="watching" href="gakkiya">観戦を終える</a><?php endif; ?>

<main id="play">
  <canvas id="view" role="img" aria-label="楽器屋の店内"></canvas>
  <div id="big" aria-live="polite"></div>
</main>

<ol id="scores" aria-label="金額"></ol>

<div id="stick" hidden><i></i></div>
<button type="button" id="action" aria-label="体当たり">
  <svg id="iTackle" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 5l8 7-8 7v-4H8V9h5zM2 8h4v2H2zM2 14h4v2H2z"/></svg>
  <svg id="iThrow" viewBox="0 0 24 24" aria-hidden="true" hidden><path d="M3 20C4 11 10 6 16 6V2l6 6-6 6v-4c-5 0-10 3-13 10z"/></svg>
</button>

<?php if (!$watch): ?>
<button type="button" id="menu" aria-label="一時停止" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></button>
<?php endif; ?>

<button type="button" id="sound" aria-label="音">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9z"/><path class="wave" d="M15 8.5a5 5 0 0 1 0 7M17.5 5.5a9 9 0 0 1 0 13"/><path class="cross" d="M15.5 9l6 6M21.5 9l-6 6"/></svg>
</button>

<section class="screen" id="start"<?= $roomId ? ' hidden' : '' ?>>
  <div class="panel">
    <h1><span>たくさん稼げ！</span>楽器屋バイト</h1>
    <ul id="rules">
      <li><canvas data-icon="guitar" role="img" aria-label="ギター"></canvas><b>300円</b></li>
      <li><canvas data-icon="drum" role="img" aria-label="ドラム"></canvas><b>600円</b></li>
      <li><canvas data-icon="other" role="img" aria-label="自分以外の印の荷物"></canvas><b>半額</b></li>
      <li><canvas data-icon="special" role="img" aria-label="特注品"></canvas><b>1000円</b></li>
      <li><canvas data-icon="order" aria-hidden="true"></canvas><b>注文<br>1.5倍</b></li>
      <li><canvas data-icon="badge" aria-hidden="true"></canvas><b>店長の証<br>時給×3</b></li>
    </ul>
    <p>自分の印の荷物をカウンターへ。<br>自分以外の印の荷物を持ってくると半額もらえる。<br>お客さんに注文の楽器を届けると、誰の荷物でも1.5倍。<br>時給は毎秒10円。</p>
    <p class="keys">移動 WASD・矢印・スティック<br>投げる・体当たり スペース・丸ボタン</p>
    <fieldset class="pick" id="level">
      <legend>CPUの強さ</legend>
      <label><input type="radio" name="level" value="easy"><span>よわい</span></label>
      <label><input type="radio" name="level" value="normal" checked><span>ふつう</span></label>
      <label><input type="radio" name="level" value="hard"><span>つよい</span></label>
    </fieldset>
    <fieldset class="pick" id="side">
      <legend>ボタンの位置</legend>
      <label><input type="radio" name="side" value="left" checked><span>左</span></label>
      <label><input type="radio" name="side" value="right"><span>右</span></label>
    </fieldset>
    <button type="button" class="go" id="begin">はじめる</button>
    <a class="sub" href="gakkiya">トップへ戻る</a>
  </div>
</section>

<section class="screen" id="pause" hidden>
  <div class="panel">
    <h2>一時停止</h2>
    <button type="button" class="go" id="resume">再開</button>
    <button type="button" class="sub" id="quit">途中終了</button>
  </div>
</section>

<section class="screen" id="result" hidden>
  <div class="panel">
    <h2>結果</h2>
    <ol id="ranking"></ol>
    <p id="note" role="status"></p>
    <button type="button" class="go" id="again"<?= $roomId ? ' hidden' : '' ?>>もう一度</button>
    <button type="button" class="sub" id="back"<?= $roomId ? ' hidden' : '' ?>>強さを選ぶ</button>
    <a class="sub" href="gakkiya">トップへ戻る</a>
  </div>
</section>

<section class="screen" id="stopped" hidden>
  <div class="panel">
    <h2 id="stoppedText"></h2>
    <a class="sub" href="gakkiya">トップへ戻る</a>
  </div>
</section>

<script src="<?= asset_url('assets/cpu_match.js') ?>" defer></script>
<script type="module" src="<?= asset_url('assets/gakkiya/main.js') ?>"></script>
</body>
</html>
