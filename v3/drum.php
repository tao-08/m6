<?php
/**
 * =====================================================================
 *  drum.php — ドラム（tools.php から入る。個人演奏とレッスン）
 * =====================================================================
 *  画面のドラムセット（インライン SVG）を出すだけ。音・レッスン・判定は assets/drum.js。
 *  POST を受けず、DB にも書かない。レッスンの記録と音の遅れの補正は端末の localStorage。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_login();

/** 太鼓 1 つ分の外枠。$body はヒットで動く部分 */
function drum_piece(string $id, string $name, string $key, string $type, float $x, float $y, float $r, string $body): void
{
    ?>
    <g class="drum-piece drum-piece--<?= h($type) ?>" data-piece="<?= h($id) ?>" role="button" tabindex="0" aria-label="<?= h($name) ?>">
        <circle class="drum-shadow" cx="<?= $x + 3 ?>" cy="<?= $y + 7 ?>" r="<?= $r ?>"/>
        <g class="drum-piece__body"><?= $body ?></g>
        <circle class="drum-piece__ring" cx="<?= $x ?>" cy="<?= $y ?>" r="<?= $r - 6 ?>"/>
        <text class="drum-key" x="<?= $x ?>" y="<?= $y + $r * .62 ?>"><?= h($key) ?></text>
        <circle class="drum-piece__focus" cx="<?= $x ?>" cy="<?= $y ?>" r="<?= $r + 2 ?>"/>
    </g>
    <?php
}

/** 太鼓: 木のシェル・金属のフープ・白いヘッド・テンションボルト */
function drum_tom(float $x, float $y, float $r, int $lugs): string
{
    $s = "<circle cx=\"$x\" cy=\"$y\" r=\"$r\" fill=\"url(#drum-shell)\"/>"
        . '<circle cx="' . $x . '" cy="' . $y . '" r="' . ($r - 5) . '" fill="url(#drum-hoop)"/>'
        . '<circle cx="' . $x . '" cy="' . $y . '" r="' . ($r - 10) . '" fill="url(#drum-head)" stroke="#8d8a84" stroke-width="1"/>'
        . '<circle cx="' . $x . '" cy="' . $y . '" r="' . ($r - 14) . '" fill="none" stroke="#000" stroke-opacity=".08" stroke-width="3"/>';
    for ($i = 0; $i < $lugs; $i++) {
        $a = 360 / $lugs * $i + 180 / $lugs;
        $s .= '<g transform="rotate(' . $a . " $x $y)\"><rect x=\"" . ($x - 3) . '" y="' . ($y - $r - 1) . '" width="6" height="11" rx="2" fill="url(#drum-hoop)" stroke="#3c3d42" stroke-width=".8"/></g>';
    }
    return $s;
}

/** シンバル: 金色の面・同心円の溝・反射・中央のカップとネジ */
function drum_cymbal(float $x, float $y, float $r): string
{
    $s = "<circle cx=\"$x\" cy=\"$y\" r=\"$r\" fill=\"url(#drum-gold)\" stroke=\"#7a5a14\" stroke-width=\"1.5\"/>";
    for ($k = .92; $k > .3; $k -= .09) {
        $s .= "<circle cx=\"$x\" cy=\"$y\" r=\"" . round($r * $k, 1) . '" fill="none" stroke="#6b4c0c" stroke-opacity=".28" stroke-width=".8"/>';
    }
    $d = round($r * .707, 1);
    $s .= "<path d=\"M$x $y L" . ($x - $r) . " $y A$r $r 0 0 1 " . ($x - $d) . ' ' . ($y - $d) . " Z M$x $y L" . ($x + $r) . " $y A$r $r 0 0 1 " . ($x + $d) . ' ' . ($y + $d) . ' Z" fill="#fff" opacity=".16"/>';
    return $s . "<circle cx=\"$x\" cy=\"$y\" r=\"" . ($r * .23) . '" fill="url(#drum-cup)" stroke="#7a5a14" stroke-width=".8"/>'
        . "<circle cx=\"$x\" cy=\"$y\" r=\"" . max(3, $r * .07) . '" fill="url(#drum-hoop)" stroke="#3c3d42" stroke-width="1"/>';
}

$samples = []; // 録音の音。キーは data-piece
foreach (['BD', 'SD', 'T1', 'T2', 'FT', 'HH', 'HO', 'CR', 'RD'] as $id) {
    $samples[$id] = asset_url('assets/drum/' . strtolower($id) . '.wav');
}
$backings = []; // レッスンの伴奏。キーは assets/drum.js の LESSONS の bpm
foreach ([75, 80, 90, 95, 115] as $bpm) {
    $backings[$bpm] = asset_url('assets/drum/backing-' . $bpm . '.mp3');
}
render_header('ドラム', 'tools');
?>
<link rel="stylesheet" href="<?= asset_url('assets/drum.css') ?>">
<h1 class="drum-sr">ドラム</h1>
<div class="drum-app" id="drum-app" data-samples="<?= h(json_encode($samples, JSON_UNESCAPED_SLASHES)) ?>" data-backings="<?= h(json_encode($backings, JSON_UNESCAPED_SLASHES)) ?>">
    <div class="drum-top">
        <div class="tabs">
            <button type="button" class="tab is-active" data-mode="free" aria-pressed="true">個人演奏</button>
            <button type="button" class="tab" data-mode="lesson" aria-pressed="false">レッスン</button>
        </div>
        <span class="tag drum-beta">ベータ版</span>
        <button type="button" class="icon-btn" data-act="settings" aria-label="設定" title="設定"><?= icon('settings') ?></button>
    </div>

    <?php /* 個人演奏の伴奏。Google の規約により、AI で作った曲とわかるようにする */ ?>
    <div class="drum-row drum-backing" data-backing>
        <button type="button" class="icon-btn" data-act="backing" aria-label="伴奏を再生" title="伴奏を再生"><?= icon('play_arrow') ?></button>
        <span class="drum-backing__name">Platform Two Arrivals</span>
        <span class="muted small">Gemini で生成</span>
        <audio src="<?= asset_url('assets/drum/platform-two-arrivals.mp3') ?>" preload="none"></audio>
    </div>

    <div class="drum-lesson" hidden>
        <div class="drum-row">
            <label class="field drum-select"><span class="drum-sr">レッスン</span><select data-lesson></select></label>
            <span class="drum-bpm" data-bpm></span>
        </div>
        <div class="drum-row drum-speed">
        <div class="tabs drum-tempo">
            <button type="button" class="tab is-active" data-stage="0" aria-pressed="true">ゆっくり</button>
            <button type="button" class="tab" data-stage="1" aria-pressed="false">少し速く</button>
            <button type="button" class="tab" data-stage="2" aria-pressed="false">目標</button>
        </div>
        <label class="check" data-lesson-backing hidden><input type="checkbox" checked> 伴奏</label>
        </div>
        <div class="drum-score" data-score role="group" aria-label="譜面"></div>
        <div class="drum-row drum-bar">
            <p class="drum-status" data-status aria-live="polite"></p>
            <button type="button" class="btn btn--sm btn--primary" data-act="start"><?= icon('play_arrow') ?>開始</button>
            <button type="button" class="btn btn--sm" data-act="stop" hidden><?= icon('stop') ?>停止</button>
            <button type="button" class="btn btn--sm" data-act="again" hidden><?= icon('restart_alt') ?>もう一度</button>
            <button type="button" class="btn btn--sm btn--primary" data-act="next" hidden>次へ<?= icon('arrow_forward') ?></button>
        </div>
    </div>

    <svg class="drum-kit" viewBox="0 0 360 444" role="group" aria-label="ドラムセット">
        <defs>
            <radialGradient id="drum-head" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#fff"/><stop offset=".7" stop-color="#eeebe4"/><stop offset="1" stop-color="#c9c5bc"/></radialGradient>
            <linearGradient id="drum-shell" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b4462c"/><stop offset=".5" stop-color="#7d1f17"/><stop offset="1" stop-color="#3f0d0b"/></linearGradient>
            <linearGradient id="drum-hoop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7f8fa"/><stop offset=".45" stop-color="#8f939c"/><stop offset=".7" stop-color="#d8dbe0"/><stop offset="1" stop-color="#5c6069"/></linearGradient>
            <radialGradient id="drum-gold" cx="42%" cy="38%" r="68%"><stop offset="0" stop-color="#fff0b0"/><stop offset=".45" stop-color="#e0b23c"/><stop offset=".75" stop-color="#c7952a"/><stop offset="1" stop-color="#94691a"/></radialGradient>
            <radialGradient id="drum-cup" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#fff3c4"/><stop offset="1" stop-color="#a5781d"/></radialGradient>
            <linearGradient id="drum-barrel" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a0b09"/><stop offset=".35" stop-color="#b4462c"/><stop offset=".6" stop-color="#8c261a"/><stop offset="1" stop-color="#330908"/></linearGradient>
        </defs>

        <rect class="drum-floor" width="360" height="444" rx="16"/>
        <rect class="drum-rug" x="14" y="112" width="332" height="326" rx="10"/>
        <rect class="drum-rug-line" x="24" y="122" width="312" height="306" rx="6"/>

        <g class="drum-piece drum-piece--kick" data-piece="BD" role="button" tabindex="0" aria-label="バスドラム">
            <rect class="drum-shadow" x="154" y="347" width="122" height="76" rx="8"/>
            <g class="drum-piece__body">
                <rect x="153" y="342" width="118" height="74" fill="url(#drum-barrel)"/>
                <rect x="148" y="338" width="128" height="11" rx="4" fill="url(#drum-hoop)" stroke="#3c3d42"/>
                <rect x="148" y="409" width="128" height="11" rx="4" fill="url(#drum-hoop)" stroke="#3c3d42"/>
                <?php foreach ([164, 196, 228, 260] as $x): ?>
                    <rect x="<?= $x - 3 ?>" y="347" width="6" height="15" rx="2" fill="url(#drum-hoop)"/>
                    <rect x="<?= $x - 3 ?>" y="396" width="6" height="15" rx="2" fill="url(#drum-hoop)"/>
                <?php endforeach; ?>
                <g class="drum-pedal">
                    <rect x="206" y="414" width="12" height="10" rx="3" fill="#2a2b30"/>
                    <path d="M203 422 H221 L227 441 H197 Z" fill="url(#drum-hoop)" stroke="#3c3d42"/>
                    <path d="M202 428 H222 M200 434 H224" stroke="#55585f" stroke-width="1.5"/>
                </g>
            </g>
            <ellipse class="drum-piece__ring" cx="212" cy="379" rx="58" ry="38"/>
            <text class="drum-key" x="212" y="383">Space</text>
            <rect class="drum-piece__focus" x="145" y="335" width="134" height="108" rx="10"/>
        </g>

        <?php
        drum_piece('FT', 'フロアタム', 'L', 'drum', 296, 290, 58, drum_tom(296, 290, 58, 8));
        drum_piece('T1', 'ハイタム', 'J', 'drum', 143, 160, 45, drum_tom(143, 160, 45, 6));
        drum_piece('T2', 'ロータム', 'K', 'drum', 231, 176, 47, drum_tom(231, 176, 47, 6));
        drum_piece('SD', 'スネア', 'F', 'drum', 128, 290, 55, drum_tom(128, 290, 55, 10));
        drum_piece('HH', 'ハイハット', 'D', 'cymbal', 58, 228, 49, drum_cymbal(58, 228, 49));
        drum_piece('RD', 'ライドシンバル', ';', 'cymbal', 290, 90, 62, drum_cymbal(290, 90, 62));
        drum_piece('CR', 'クラッシュシンバル', 'A', 'cymbal', 75, 72, 57, drum_cymbal(75, 72, 57));
        drum_piece('HO', 'ハイハットのオープン', 'S', 'cymbal', 37, 162, 34, drum_cymbal(37, 162, 34) . '<text class="drum-open" x="37" y="155">OPEN</text>');
        ?>
    </svg>
</div>
<dialog class="modal drum-set" id="drum-settings" aria-labelledby="drum-set-title">
    <div class="modal__body">
        <div class="drum-set__head">
            <h2 class="modal__title" id="drum-set-title">設定</h2>
            <button type="button" class="icon-btn icon-btn--plain icon-btn--lg" data-set="close" aria-label="閉じる" title="閉じる"><?= icon('close') ?></button>
        </div>
        <label class="field"><span>音の遅れの補正 <output></output></span>
            <input type="range" min="-100" max="400" step="5">
        </label>
        <button type="button" class="btn" data-set="measure">測定</button>
        <button type="button" class="btn btn--primary" data-set="tap" hidden>叩く</button>
        <p data-set="msg" aria-live="polite"></p>
        <p class="muted">ドラムの音：<a href="https://github.com/sfzinstruments/WilkinsonAudio.NakedDrums" target="_blank" rel="noopener noreferrer">Naked Drums</a>（Wilkinson Audio、<a href="https://creativecommons.org/licenses/by/4.0/deed.ja" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>）を加工<br>伴奏：Gemini で生成</p>
    </div>
</dialog>
<script src="<?= asset_url('assets/drum.js') ?>" defer></script>
<?php render_footer();
