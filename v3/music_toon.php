<?php
/**
 * =====================================================================
 *  music_toon.php — スプラッシュトゥーン（tools.php から入る。楽器で床を塗り合う3Dゲーム）
 * =====================================================================
 *  画面いっぱいで遊ぶので、共通のヘッダーは出さない。動きはすべて assets/toon/（main.js から読み込む）。
 *  勝ったときのポイントとランキングは api_toon.php、通信対戦の部屋は api_toon_room.php。試合の計算は sim.js、CPU は bot.js、テストは tests/toon.test.mjs。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/toon.php';
require_once __DIR__ . '/lib/casino.php';
require_once __DIR__ . '/lib/repository.php'; // casino_rate_html() の tip_attr()
$user = require_login();
$st = db()->prepare('SELECT COALESCE(game_name, name) FROM user_account WHERE user_id = ?');
$st->execute([(int)$user['user_id']]);
$shownName = (string)$st->fetchColumn(); // 名義、なければ本名

// import の先にも ?v=更新時刻 を付ける。付けないと .htaccess の1年キャッシュで、直しても古いファイルが混ざる
$imports = [];
foreach (['bot', 'character', 'layout', 'lobby', 'music', 'net', 'notes', 'points', 'settings', 'show', 'sim', 'smooth', 'stage', 'stages', 'sync', 'watch', 'vendor/three.core', 'vendor/three.module'] as $f) {
    $imports["./assets/toon/$f.js"] = './' . asset_url("assets/toon/$f.js");
}
?>
<!doctype html>
<html lang="ja">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
    <meta name="csrf-token" content="<?= h(csrf_token()) ?>">
    <title>スプラッシュトゥーン | <?= h(APP_NAME) ?></title>
    <link rel="icon" href="assets/favicons/240.png?v=3" sizes="any">
    <link rel="apple-touch-icon" href="assets/favicons/apple-touch-icon.png?v=2" sizes="180x180">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Noto+Sans+JP:wght@400;500;700;900&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="<?= asset_url('assets/toon/style.css') ?>">
    <link rel="stylesheet" href="<?= asset_url('assets/cpu_match.css') ?>">
    <link rel="stylesheet" href="<?= asset_url('assets/toon/lobby.css') ?>">
    <script type="importmap"><?= json_encode(['imports' => $imports], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?></script>
</head>
<body data-rooms="api_toon_room.php" data-real="<?= h($user['name']) ?>" data-name="<?= h($shownName) ?>">
<canvas id="view"></canvas>
<div id="vignette"></div>
<div id="dim"></div>
<div id="flash"></div>

<div id="hud" hidden>
  <div id="names"></div>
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
  <div class="zone" id="zMove">移動</div>
  <div class="zone" id="zLook">カメラ</div>
  <div id="stick" hidden><i></i></div>
  <button type="button" id="bFire" aria-label="撃つ"><svg viewBox="0 0 24 24"><path d="M10.5 3h2.2c.3 3.2 5.800 4 5.800 8.600 0 1.500-.5 2.900-1.200 3.900.5-3.200-1.500-5-4.600-5.900V17c0 2.300-2 4-4.300 4S4.800 19.700 4.800 17.900s1.800-3.400 3.900-3.400c.7 0 1.300.1 1.800.4z"/></svg></button>
  <button type="button" id="bJump" aria-label="ジャンプ"><svg viewBox="0 0 24 24"><path d="M12 4l7 8h-4v8H9v-8H5z"/></svg></button>
  <button type="button" id="bDive" aria-label="潜る"><svg viewBox="0 0 24 24"><path d="M9 3h6v7h4l-7 8-7-8h4zM4 20h16v2H4z"/></svg></button>
</div>

<div id="arrange" hidden>
  <input type="range" id="size" aria-label="ボタンの大きさ">
  <button type="button" id="reset" aria-label="最初の配置に戻す"><svg viewBox="0 0 24 24"><path d="M5 5v5h5M5.5 10a7.5 7.5 0 1 1-.8 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
  <button type="button" id="done">完了</button>
</div>

<a id="back" href="tools?tab=game&amp;sub=battle" aria-label="戻る"><svg viewBox="0 0 24 24"><path d="M14.5 5L8 12l6.5 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
<button type="button" id="mute" aria-label="消音" aria-pressed="false"><svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path class="on" d="M16 8c2 2 2 6 0 8M19 6c3 3 3 9 0 12" fill="none" stroke="currentColor" stroke-width="2"/><path class="off" d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>

<section class="screen" id="start">
  <div class="panel">
    <button type="button" id="trophy" aria-label="ランキング" hidden><svg viewBox="0 0 24 24"><path d="M7 3h10v2h4v3a4 4 0 0 1-4.300 4A5 5 0 0 1 13 14.900V18h3v3H8v-3h3v-3.100A5 5 0 0 1 7.300 12 4 4 0 0 1 3 8V5h4zm0 4H5v1a2 2 0 0 0 2 2zm10 0v3a2 2 0 0 0 2-2V7z"/></svg></button>
    <h1>スプラッシュトゥーン <span id="tag">ベータ版</span></h1>
    <div id="weapons" role="group" aria-label="楽器">
      <button type="button" data-w="guitar" aria-pressed="true">
        <svg viewBox="0 0 48 48"><g transform="translate(23.4 24.6) rotate(45) scale(1.62) translate(0 1.15)"><path d="M-1.1 3.9C-1.6 3.72 -1.63 3.6 -1.9 3.3C-2.17 3 -2.43 2.52 -2.7 2.1C-2.97 1.68 -3.2 1.11 -3.5 0.8C-3.8 0.49 -4.18 0.23 -4.5 0.25C-4.82 0.27 -5.19 0.53 -5.4 0.9C-5.61 1.27 -5.74 1.9 -5.75 2.5C-5.76 3.1 -5.61 3.88 -5.45 4.5C-5.29 5.12 -4.95 5.67 -4.8 6.2C-4.65 6.73 -4.52 7.17 -4.55 7.7C-4.58 8.23 -4.72 8.82 -4.95 9.4C-5.18 9.98 -5.66 10.6 -5.9 11.2C-6.14 11.8 -6.42 12.38 -6.4 13C-6.38 13.62 -6.25 14.4 -5.8 14.9C-5.35 15.4 -4.67 15.77 -3.7 16C-2.73 16.23 -1.22 16.33 0 16.3C1.22 16.27 2.65 16.12 3.6 15.8C4.55 15.48 5.23 14.95 5.7 14.4C6.17 13.85 6.34 13.13 6.4 12.5C6.46 11.87 6.28 11.22 6.05 10.6C5.82 9.98 5.3 9.37 5.05 8.8C4.8 8.23 4.57 7.72 4.55 7.2C4.53 6.68 4.75 6.18 4.9 5.7C5.05 5.22 5.35 4.75 5.45 4.3C5.55 3.85 5.61 3.35 5.5 3C5.39 2.65 5.08 2.28 4.8 2.2C4.52 2.12 4.13 2.27 3.8 2.5C3.47 2.73 3.12 3.31 2.8 3.6C2.48 3.89 2.18 4.12 1.9 4.25C1.62 4.38 1.6 4.46 1.1 4.4C0.6 4.34 -.6 4.08 -1.1 3.9z"/><path d="M-.95 -10.5H0.95L1.15 5.5H-1.15z"/><path d="M-.95 -10.5C-1.34 -10.67 -1.32 -11.02 -1.4 -11.51C-1.48 -11.99 -1.47 -12.72 -1.46 -13.41C-1.44 -14.1 -1.35 -14.98 -1.29 -15.65C-1.22 -16.32 -1.22 -16.96 -1.06 -17.44C-.91 -17.93 -.66 -18.34 -.34 -18.56C-.01 -18.79 0.52 -18.86 0.9 -18.79C1.27 -18.71 1.73 -18.41 1.9 -18.12C2.08 -17.82 2.06 -17.31 1.96 -17C1.86 -16.68 1.42 -16.53 1.29 -16.21C1.16 -15.89 1.15 -15.52 1.18 -15.09C1.2 -14.66 1.42 -14.18 1.46 -13.64C1.49 -13.09 1.48 -12.37 1.4 -11.84C1.32 -11.32 1.34 -10.72 0.95 -10.5C0.56 -10.28 -.56 -10.33 -.95 -10.5z"/><path d="M-2.09 -12.24H-.9v0.45H-2.09z"/><ellipse cx="-2.09" cy="-12.01" rx="0.41" ry="0.36"/><path d="M-2.09 -13.27H-.9v0.45H-2.09z"/><ellipse cx="-2.09" cy="-13.04" rx="0.41" ry="0.36"/><path d="M-2.04 -14.3H-.9v0.45H-2.04z"/><ellipse cx="-2.04" cy="-14.07" rx="0.41" ry="0.36"/><path d="M-1.97 -15.33H-.9v0.45H-1.97z"/><ellipse cx="-1.97" cy="-15.1" rx="0.41" ry="0.36"/><path d="M-1.9 -16.36H-.9v0.45H-1.9z"/><ellipse cx="-1.9" cy="-16.13" rx="0.41" ry="0.36"/><path d="M-1.82 -17.39H-.9v0.45H-1.82z"/><ellipse cx="-1.82" cy="-17.16" rx="0.41" ry="0.36"/><rect class="cut" x="-1.9" y="5.6" width="3.8" height="0.95" rx="0.45"/><rect class="cut" x="-1.9" y="8.1" width="3.8" height="0.95" rx="0.45"/><g transform="rotate(-10 0 10.9)"><rect class="cut" x="-1.9" y="10.4" width="3.8" height="0.95" rx="0.45"/></g><rect class="cut" x="-1.6" y="12.3" width="3.2" height="1.3" rx="0.2"/><circle class="cut" cx="3.6" cy="11" r=".6"/><circle class="cut" cx="4.2" cy="12.9" r=".6"/></g></svg>
        <strong>ギター</strong><span>速い連射</span>
      </button>
      <button type="button" data-w="bass" aria-pressed="false">
        <svg viewBox="0 0 48 48"><g transform="translate(23.6 24.4) rotate(45) scale(1.36) translate(0 3.55)"><path d="M-1.15 4.6C-1.67 4.32 -1.69 4.27 -1.95 3.9C-2.21 3.53 -2.46 2.9 -2.7 2.4C-2.94 1.9 -3.13 1.27 -3.4 0.9C-3.67 0.53 -3.99 0.22 -4.3 0.2C-4.61 0.18 -5.03 0.4 -5.25 0.8C-5.47 1.2 -5.64 1.92 -5.65 2.6C-5.66 3.28 -5.46 4.18 -5.3 4.9C-5.14 5.62 -4.82 6.28 -4.7 6.9C-4.58 7.52 -4.51 7.98 -4.6 8.6C-4.69 9.22 -4.98 9.92 -5.25 10.6C-5.52 11.28 -5.99 12.03 -6.2 12.7C-6.41 13.37 -6.58 13.97 -6.5 14.6C-6.42 15.23 -6.22 16 -5.7 16.5C-5.18 17 -4.35 17.37 -3.4 17.6C-2.45 17.83 -1.15 17.95 0 17.9C1.15 17.85 2.57 17.67 3.5 17.3C4.43 16.93 5.13 16.32 5.6 15.7C6.07 15.08 6.24 14.28 6.3 13.6C6.36 12.92 6.17 12.23 5.95 11.6C5.73 10.97 5.24 10.37 5 9.8C4.76 9.23 4.53 8.73 4.5 8.2C4.47 7.67 4.7 7.1 4.85 6.6C5 6.1 5.31 5.63 5.4 5.2C5.49 4.77 5.52 4.32 5.4 4C5.28 3.68 4.98 3.35 4.7 3.3C4.42 3.25 4.03 3.43 3.7 3.7C3.37 3.97 3 4.6 2.7 4.9C2.4 5.2 2.16 5.38 1.9 5.5C1.64 5.62 1.66 5.75 1.15 5.6C0.64 5.45 -.63 4.88 -1.15 4.6z"/><path d="M-.95 -15.5H0.95L1.25 6.5H-1.25z"/><path d="M-1.1 -15.5C-1.56 -15.7 -1.53 -16.11 -1.62 -16.67C-1.72 -17.23 -1.71 -18.08 -1.69 -18.88C-1.67 -19.68 -1.57 -20.7 -1.49 -21.48C-1.42 -22.26 -1.42 -23 -1.23 -23.56C-1.05 -24.12 -.77 -24.6 -.39 -24.86C-.01 -25.12 0.61 -25.21 1.04 -25.12C1.47 -25.03 2 -24.69 2.21 -24.34C2.42 -23.99 2.39 -23.41 2.27 -23.04C2.16 -22.67 1.65 -22.5 1.49 -22.13C1.34 -21.76 1.33 -21.33 1.37 -20.83C1.4 -20.33 1.65 -19.77 1.69 -19.14C1.73 -18.51 1.72 -17.67 1.62 -17.06C1.53 -16.45 1.56 -15.76 1.1 -15.5C0.65 -15.24 -.65 -15.3 -1.1 -15.5z"/><path d="M-2.74 -17.52H-1.04v0.52H-2.74z"/><ellipse cx="-2.74" cy="-17.25" rx="0.83" ry="0.72"/><path d="M-2.71 -19.51H-1.04v0.52H-2.71z"/><ellipse cx="-2.71" cy="-19.25" rx="0.83" ry="0.72"/><path d="M-2.57 -21.5H-1.04v0.52H-2.57z"/><ellipse cx="-2.57" cy="-21.24" rx="0.83" ry="0.72"/><path d="M-2.43 -23.5H-1.04v0.52H-2.43z"/><ellipse cx="-2.43" cy="-23.23" rx="0.83" ry="0.72"/><rect class="cut" x="-2.1" y="8" width="2.2" height="1.5" rx="0.2"/><rect class="cut" x="-.1" y="9.5" width="2.2" height="1.5" rx="0.2"/><rect class="cut" x="-1.7" y="13.6" width="3.4" height="1.7" rx="0.2"/><circle class="cut" cx="4" cy="12.3" r=".7"/><circle class="cut" cx="3.9" cy="14.5" r=".7"/></g></svg>
        <strong>ベース</strong><span>太い帯、遠くまで</span>
      </button>
      <button type="button" data-w="drum" aria-pressed="false">
        <svg viewBox="0 0 48 48"><path d="M5.5 21v18c0 3.9 8.3 7 18.5 7s18.5-3.1 18.5-7V21z"/><path class="cut" d="M7.3 25.6v11.3c1.3 3 8.3 5.3 16.7 5.3s15.400-2.3 16.7-5.3V25.6c-2.7 2.7-9.2 4.5-16.7 4.5s-14-1.8-16.7-4.5z"/><path d="M7.96 24.54h.9v16.5h-.9zM7.36 29.84h2.1v5.6h-2.1zM13.68 26.91h.9v16.5h-.9zM12.73 32.21h2.8v5.6h-2.8zM23.55 28h.9v16.5h-.9zM22.6 33.3h2.8v5.6h-2.8zM33.42 26.91h.9v16.5h-.9zM32.47 32.21h2.8v5.6h-2.8zM39.14 24.54h.9v16.5h-.9zM38.54 29.84h2.1v5.6h-2.1z"/><ellipse cx="24" cy="21.5" rx="19.5" ry="7"/><ellipse class="cut" cx="24" cy="20.9" rx="17" ry="5.2"/><path d="M4.3 5.8l1.3-1.7 23.3 14.8-.7 1.1z"/><path d="M43.7 5.8l-1.3-1.7-23.3 14.8.7 1.1z"/><ellipse cx="29.5" cy="20" rx="1.9" ry="1.3" transform="rotate(32 29.5 20)"/><ellipse cx="18.5" cy="20" rx="1.9" ry="1.3" transform="rotate(-32 18.5 20)"/></svg>
        <strong>ドラム</strong><span>連打の衝撃波</span>
      </button>
      <button type="button" data-w="keys" aria-pressed="false">
        <svg viewBox="0 0 48 48"><rect x=".8" y="13.5" width="46.4" height="21.3" rx="1.8"/><path class="cut" d="M2.8 21.4h2.66V33h-2.66zM5.86 21.4h2.66V33h-2.66zM8.91 21.4h2.66V33h-2.66zM11.97 21.4h2.66V33h-2.66zM15.03 21.4h2.66V33h-2.66zM18.09 21.4h2.66V33h-2.66zM21.14 21.4h2.66V33h-2.66zM24.2 21.4h2.66V33h-2.66zM27.26 21.4h2.66V33h-2.66zM30.31 21.4h2.66V33h-2.66zM33.37 21.4h2.66V33h-2.66zM36.43 21.4h2.66V33h-2.66zM39.49 21.4h2.66V33h-2.66zM42.54 21.4h2.66V33h-2.66zM19 15.9h10v3H19z"/><path d="M4.71 21h1.9v7h-1.9zM7.76 21h1.9v7h-1.9zM13.88 21h1.9v7h-1.9zM16.94 21h1.9v7h-1.9zM19.99 21h1.9v7h-1.9zM26.11 21h1.9v7h-1.9zM29.16 21h1.9v7h-1.9zM35.28 21h1.9v7h-1.9zM38.34 21h1.9v7h-1.9zM41.39 21h1.9v7h-1.9z"/><circle class="cut" cx="5" cy="17.4" r="1.1"/><circle class="cut" cx="8.8" cy="17.4" r="1.1"/><circle class="cut" cx="12.6" cy="17.4" r="1.1"/><circle class="cut" cx="35.4" cy="17.4" r="1.1"/><circle class="cut" cx="39.2" cy="17.4" r="1.1"/><circle class="cut" cx="43" cy="17.4" r="1.1"/></svg>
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
    <?= casino_rate_html('toon', 'normal', '#levels [aria-pressed="true"]') ?>
    <p id="unsupported" role="alert" hidden>この端末のブラウザでは遊べません。</p>
    <button type="button" class="main" id="go" disabled>始める</button>
    <button type="button" id="online" hidden>友だちと対戦</button>
    <button type="button" class="settings">設定</button>
    <dl class="keys fine">
      <div><dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd>移動</dd></div>
      <div><dt><kbd>マウス</kbd></dt><dd>カメラ</dd></div>
      <div><dt><kbd>左クリック</kbd></dt><dd>撃つ</dd></div>
      <div><dt><kbd>Space</kbd></dt><dd>ジャンプ</dd></div>
      <div><dt><kbd>Shift</kbd></dt><dd>潜る</dd></div>
      <div><dt><kbd>Esc</kbd></dt><dd>一時停止</dd></div>
    </dl>
    <dl class="keys coarse">
      <div><dt><kbd>左側をなぞる</kbd></dt><dd>移動</dd></div>
      <div><dt><kbd>右側をなぞる</kbd></dt><dd>カメラ</dd></div>
      <div><dt><kbd>ボタン</kbd></dt><dd>撃つ・ジャンプ・潜る</dd></div>
    </dl>
  </div>
</section>

<div id="watchbar" hidden>
  <button type="button" id="watchTop" aria-pressed="false">真上から</button>
  <button type="button" id="watchNext">次の人</button>
  <button type="button" id="watchEnd">観戦を終える</button>
</div>

<section class="screen" id="ranking" hidden>
  <div class="panel">
    <h2>ランキング</h2>
    <div class="tabs" role="group" aria-label="期間">
      <button type="button" data-tab="month">月間</button><button type="button" data-tab="year">年間</button>
    </div>
    <p role="alert" hidden>読み込めませんでした</p>
    <ol data-list="month"></ol>
    <ol data-list="year"></ol>
    <button type="button" class="main" id="ranked">閉じる</button>
  </div>
</section>

<section class="screen" id="pause" hidden>
  <div class="panel">
    <h2>一時停止</h2>
    <button type="button" class="main" id="resume">再開</button>
    <button type="button" class="settings">設定</button>
    <button type="button" id="quit">途中終了</button>
  </div>
</section>

<section class="screen" id="settings" hidden>
  <div class="panel">
    <h2>設定</h2>
    <div id="avatars" role="group" aria-label="アバター" data-faces="<?= asset_url('assets/toon/avatars.webp') ?>"></div>
    <div class="row"><span>グラフィック</span>
      <div id="quality" role="group" aria-label="グラフィック">
        <button type="button" data-q="high">高</button><button type="button" data-q="mid">中</button><button type="button" data-q="low">低</button>
      </div>
    </div>
    <label class="row"><span>BGM</span><input type="range" id="bgm"><output></output></label>
    <label class="row"><span>効果音</span><input type="range" id="se"><output></output></label>
    <label class="row"><span>カメラの速さ</span><input type="range" id="look"><output></output></label>
    <button type="button" class="arrange">タッチ操作の配置</button>
    <button type="button" class="main" id="settled">完了</button>
  </div>
</section>

<div id="turn" role="alert" hidden><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="17" height="30" rx="3"/><path d="M29 41h10a3 3 0 0 0 3-3V28M30 12a12 12 0 0 1 10 9M41 14v7h-7"/></svg>横向きにしてください</div>

<section class="screen" id="result" hidden>
  <h2 id="verdict" aria-hidden="true" hidden></h2>
  <div class="panel">
    <p id="score"><b class="a"></b><span>対</span><b class="b"></b></p>
    <p id="kills"></p>
    <p id="points" aria-live="polite"></p>
    <button type="button" class="main" id="again">もう一度</button>
    <button type="button" id="change">メニューに戻る</button>
  </div>
</section>

<script src="<?= asset_url('assets/cpu_match.js') ?>" defer></script>
<script type="module" src="<?= asset_url('assets/toon/main.js') ?>"></script>
</body>
</html>
