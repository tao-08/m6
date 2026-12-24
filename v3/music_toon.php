<?php
/**
 * =====================================================================
 *  music_toon.php — ミュージックトゥーン（tools.php から入る。楽器で床を塗り合う3Dゲーム）
 * =====================================================================
 *  画面いっぱいで遊ぶので、共通のヘッダーは出さない。動きはすべて assets/toon/（main.js から読み込む）。
 *  POST を受けず、DB にも書かない。試合の計算は sim.js、CPU は bot.js、テストは tests/toon.test.mjs。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_login();

// import の先にも ?v=更新時刻 を付ける。付けないと .htaccess の1年キャッシュで、直しても古いファイルが混ざる
$imports = [];
foreach (['bot', 'character', 'layout', 'notes', 'show', 'sim', 'stage', 'stages', 'vendor/three.core', 'vendor/three.module'] as $f) {
    $imports["./assets/toon/$f.js"] = './' . asset_url("assets/toon/$f.js");
}
?>
<!doctype html>
<html lang="ja">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
    <title>ミュージックトゥーン | <?= h(APP_NAME) ?></title>
    <link rel="icon" href="assets/favicons/240.png?v=3" sizes="any">
    <link rel="apple-touch-icon" href="assets/favicons/apple-touch-icon.png?v=2" sizes="180x180">
    <link rel="stylesheet" href="<?= asset_url('assets/toon/style.css') ?>">
    <script type="importmap"><?= json_encode(['imports' => $imports], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?></script>
</head>
<body>
<canvas id="view"></canvas>
<div id="vignette"></div>
<div id="dim"></div>
<div id="flash"></div>

<div id="hud" hidden>
  <div id="top">
    <div id="time">2:00</div>
    <div id="ratio" role="img" aria-label="塗った割合">
      <i id="barA"></i><i id="barB"></i><b id="pctA">0%</b><b id="pctB">0%</b>
    </div>
  </div>
  <div id="cross"></div>
  <div id="charge" hidden></div>
  <div id="mark" hidden>✕</div>
  <div class="gauge" id="hp" role="img" aria-label="体力"><i></i></div>
  <div class="gauge" id="ink" role="img" aria-label="絵の具の残量"><i></i></div>
  <div id="big" aria-live="polite"></div>
  <div id="final" hidden></div>
</div>

<div id="cue" aria-live="assertive" hidden></div>
<div id="tally" aria-hidden="true" hidden>
  <div class="track"><i class="a"></i><i class="b"></i></div>
  <b class="a" id="tallyA"></b><b class="b" id="tallyB"></b>
</div>
<p id="say" class="sr" aria-live="polite"></p>

<div id="touch" hidden>
  <div id="stick" hidden><i></i></div>
  <button type="button" id="bFire" aria-label="撃つ"><svg viewBox="0 0 24 24"><path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/></svg></button>
  <button type="button" id="bJump" aria-label="ジャンプ"><svg viewBox="0 0 24 24"><path d="M12 4l7 8h-4v8H9v-8H5z"/></svg></button>
  <button type="button" id="bDive" aria-label="潜る"><svg viewBox="0 0 24 24"><path d="M9 3h6v7h4l-7 8-7-8h4zM4 20h16v2H4z"/></svg></button>
</div>

<div id="arrange" hidden>
  <input type="range" id="size" aria-label="ボタンの大きさ">
  <button type="button" id="reset" aria-label="最初の配置に戻す"><svg viewBox="0 0 24 24"><path d="M5 5v5h5M5.5 10a7.5 7.5 0 1 1-.8 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
  <button type="button" id="done">完了</button>
</div>

<a id="back" href="tools?tab=game" aria-label="戻る"><svg viewBox="0 0 24 24"><path d="M14.5 5L8 12l6.5 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
<button type="button" id="mute" aria-label="消音" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path class="on" d="M16 8c2 2 2 6 0 8M19 6c3 3 3 9 0 12" fill="none" stroke="currentColor" stroke-width="2"/><path class="off" d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>

<section class="screen" id="start">
  <div class="panel">
    <h1>ミュージックトゥーン <span id="tag">ベータ版</span></h1>
    <div id="weapons" role="group" aria-label="楽器">
      <button type="button" data-w="guitar" aria-pressed="true">
        <svg viewBox="0 0 48 48"><g transform="rotate(43 24 24)"><path d="M21.5 31C21.3 27.5 19.3 23.6 15.9 23.2 13 22.9 12.3 25.9 13.6 28.8 15 31.7 15.5 33.5 14.4 36.1 13.1 39.2 10.4 40.8 10.4 44.8 10.4 50.2 16 53 24 53S37.6 50.2 37.6 44.8C37.6 40.8 34.8 39 33.7 36.1 32.8 33.7 33.3 32.3 34.6 30.1 36 27.7 34.8 25.7 32.4 26.1 29.1 26.7 26.7 28.2 26.5 31z"/><path d="M22.2 4h3.6v28h-3.6zM21.6 5 20.7-2.6C21.3-5 25.2-5.5 27.6-3.7 28.5-2.9 27.6-1.5 26.9-.6L26.4 5zM17.7-2.3h3.5v1.7h-3.5zM17.9.5h3.5v1.7h-3.5zM18.1 3.3h3.5V5h-3.5z"/><path class="cut" d="M19.6 33.5h8.8v2.3h-8.8zM19.6 38.5h8.8v2.3h-8.8zM20 44.5h8v1.9h-8z"/><circle class="cut" cx="31.7" cy="43" r="1.3"/><circle class="cut" cx="31.3" cy="47" r="1.3"/></g></svg>
        <strong>ギター</strong><span>速い連射</span>
      </button>
      <button type="button" data-w="bass" aria-pressed="false">
        <svg viewBox="0 0 48 48"><g transform="rotate(43 24 24)"><path d="M22 39C21.9 35.2 20.7 31 17.7 30.4 15.3 30 14.5 32.5 15.3 35.3 16.1 37.8 16.8 39.3 15.8 41.5 14.7 43.8 13.6 45 13.6 47.9 13.6 52.3 18 55 23.7 55 30 55 34.5 52.4 34.5 47.7 34.5 44.7 32.7 43.4 32 41.3 31.4 39.6 32 38.2 32.7 36.7 33.6 34.6 32.5 33.2 30.7 33.6 28.1 34.2 26.1 36 26 39z"/><path d="M22.5 2h3v38h-3zM22 3 21.2-6C21.9-8.7 25.6-9 27.8-6.9 28.7-6 27.6-4.7 26.7-3.6L26 3z"/><path d="M18.5-5.7h3.5v1.3h-3.5zM18.6-2.7h3.5v1.3h-3.5zM18.7.3h3.5v1.3h-3.5z"/><circle cx="18" cy="-5" r="1.9"/><circle cx="18.1" cy="-2" r="1.9"/><circle cx="18.2" cy="1" r="1.9"/><path class="cut" d="M20 43h4v2.6h-4zM24 45.6h4v2.6h-4zM20.7 50.7h6.6v1.7h-6.6z"/></g></svg>
        <strong>ベース</strong><span>太い帯、遠くまで</span>
      </button>
      <button type="button" data-w="drum" aria-pressed="false">
        <svg viewBox="0 0 48 48"><path d="M7 24.5c0 3.3 7.6 6 17 6s17-2.7 17-6V38c0 3.7-7.6 6.5-17 6.5S7 41.7 7 38z"/><ellipse cx="24" cy="23" rx="19" ry="6.7"/><ellipse class="cut" cx="24" cy="22.6" rx="16" ry="4.5"/><path class="cut" d="M10.3 32.2l1.8.6v7.2l-1.8-.6zM17.3 34.2l1.9.3v7.3l-1.9-.3zM28.8 34.5l1.9-.3v7.3l-1.9.3zM35.9 32.8l1.8-.6v7.2l-1.8.6z"/><path d="M6.3 5.5 27 22.3M41.7 5.5 21 22.3" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><ellipse cx="27.3" cy="22.5" rx="2.5" ry="1.9" transform="rotate(39 27.3 22.5)"/><ellipse cx="20.7" cy="22.5" rx="2.5" ry="1.9" transform="rotate(-39 20.7 22.5)"/></svg>
        <strong>ドラム</strong><span>連打の衝撃波</span>
      </button>
      <button type="button" data-w="keys" aria-pressed="false">
        <svg viewBox="0 0 48 48"><rect x="2" y="11" width="44" height="26.5" rx="3"/><path class="cut" d="M5.5 21.5h4.75V35h-4.75zM10.85 21.5h4.75V35h-4.75zM16.2 21.5h4.75V35h-4.75zM21.55 21.5h4.75V35h-4.75zM26.9 21.5h4.75V35h-4.75zM32.25 21.5h4.75V35h-4.75zM37.6 21.5h4.75V35h-4.75z"/><path d="M8.95 20h3.2v9h-3.2zM14.3 20h3.2v9h-3.2zM25 20h3.2v9h-3.2zM30.35 20h3.2v9h-3.2zM35.7 20h3.2v9h-3.2z"/><path class="cut" d="M6 14.2h11v3.2H6z"/><circle class="cut" cx="33" cy="15.8" r="1.6"/><circle class="cut" cx="37.5" cy="15.8" r="1.6"/><circle class="cut" cx="42" cy="15.8" r="1.6"/></svg>
        <strong>キーボード</strong><span>ためて遠くへ</span>
      </button>
    </div>
    <div id="stages" role="group" aria-label="ステージ"></div>
    <div id="levels" role="group" aria-label="CPUの強さ">
      <span aria-hidden="true">CPU</span>
      <button type="button" data-l="easy" aria-pressed="false">よわい</button>
      <button type="button" data-l="normal" aria-pressed="true">ふつう</button>
      <button type="button" data-l="hard" aria-pressed="false">つよい</button>
      <button type="button" data-l="max" aria-pressed="false">さいきょう</button>
    </div>
    <p id="unsupported" role="alert" hidden>この端末のブラウザでは遊べません。</p>
    <button type="button" class="main" id="go" disabled>始める</button>
    <button type="button" class="arrange">ボタンの配置</button>
    <dl class="keys fine">
      <div><dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd>移動</dd></div>
      <div><dt><kbd>マウス</kbd></dt><dd>視点</dd></div>
      <div><dt><kbd>左クリック</kbd></dt><dd>撃つ</dd></div>
      <div><dt><kbd>Space</kbd></dt><dd>ジャンプ</dd></div>
      <div><dt><kbd>Shift</kbd></dt><dd>潜る</dd></div>
      <div><dt><kbd>Esc</kbd></dt><dd>一時停止</dd></div>
    </dl>
    <dl class="keys coarse">
      <div><dt><kbd>左側をなぞる</kbd></dt><dd>移動</dd></div>
      <div><dt><kbd>右側をなぞる</kbd></dt><dd>視点</dd></div>
      <div><dt><kbd>ボタン</kbd></dt><dd>撃つ・跳ぶ・潜る</dd></div>
    </dl>
  </div>
</section>

<section class="screen" id="pause" hidden>
  <div class="panel">
    <h2>一時停止</h2>
    <button type="button" class="main" id="resume">再開</button>
    <button type="button" class="arrange">ボタンの配置</button>
  </div>
</section>

<section class="screen" id="result" hidden>
  <h2 id="verdict" aria-hidden="true" hidden></h2>
  <div class="panel">
    <p id="score"><b class="a"></b><span>対</span><b class="b"></b></p>
    <p id="kills"></p>
    <button type="button" class="main" id="again">もう一度</button>
    <button type="button" id="change">設定を変える</button>
  </div>
</section>

<script type="module" src="<?= asset_url('assets/toon/main.js') ?>"></script>
</body>
</html>
