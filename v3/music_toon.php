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
foreach (['bot', 'character', 'notes', 'show', 'sim', 'stage', 'stages', 'vendor/three.core', 'vendor/three.module'] as $f) {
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

<a id="back" href="tools?tab=game" aria-label="戻る"><svg viewBox="0 0 24 24"><path d="M14.5 5L8 12l6.5 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
<button type="button" id="mute" aria-label="消音" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path class="on" d="M16 8c2 2 2 6 0 8M19 6c3 3 3 9 0 12" fill="none" stroke="currentColor" stroke-width="2"/><path class="off" d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>

<section class="screen" id="start">
  <div class="panel">
    <h1>ミュージックトゥーン <span id="tag">ベータ版</span></h1>
    <div id="weapons" role="group" aria-label="楽器">
      <button type="button" data-w="guitar" aria-pressed="true">
        <svg viewBox="0 0 48 48"><circle cx="15" cy="33" r="11"/><circle cx="23" cy="25" r="8"/><path d="M24 20l16-16 5 5-16 16z"/></svg>
        <strong>ギター</strong><span>速い連射</span>
      </button>
      <button type="button" data-w="bass" aria-pressed="false">
        <svg viewBox="0 0 48 48"><ellipse cx="13" cy="35" rx="10" ry="9"/><path d="M15 29L41 3l4 4-26 26z"/><path d="M38 2h8v9l-4 1z"/></svg>
        <strong>ベース</strong><span>太い帯、遠くまで</span>
      </button>
      <button type="button" data-w="drum" aria-pressed="false">
        <svg viewBox="0 0 48 48"><ellipse cx="24" cy="20" rx="18" ry="7"/><path d="M6 23c0 4 8 7 18 7s18-3 18-7v12c0 4-8 7-18 7S6 39 6 35z"/><path d="M8 4l14 13-2 2L6 6zM40 4L26 17l2 2L42 6z"/></svg>
        <strong>ドラム</strong><span>連打の衝撃波</span>
      </button>
      <button type="button" data-w="keys" aria-pressed="false">
        <svg viewBox="0 0 48 48"><path fill-rule="evenodd" d="M3 12h42v24H3zM7 16v16h7V16zm9 0v16h7V16zm9 0v16h7V16zm9 0v16h7V16z"/><path d="M11 16h6v10h-6zM20 16h6v10h-6zM33 16h6v10h-6z"/></svg>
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
      <div><dt><kbd>右下のボタン</kbd></dt><dd>撃つ・跳ぶ・潜る</dd></div>
    </dl>
  </div>
</section>

<section class="screen" id="pause" hidden>
  <div class="panel">
    <h2>一時停止</h2>
    <button type="button" class="main" id="resume">再開</button>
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
