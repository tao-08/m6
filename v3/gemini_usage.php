<?php
/**
 * =====================================================================
 *  gemini_usage.php — Gemini の使用量と概算の料金（管理者のみ。tools.php の運営ツールから入る）
 * =====================================================================
 *  lib/gemini_chapters.php の gemini_usage_log が残すログ（1行1回の JSON）を、直近30日の 日×処理 でまとめる。
 *  料金は下の単価表から出す概算。ドルで計算し、表示は円（yen_per_usd() で換算。Claude の料金表示と同じレート。管理者がこの画面で変える）。正しい額は Google AI Studio の請求で確認する。
 *  表示するだけ（POST を受けない）。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/gemini_chapters.php';
require_once __DIR__ . '/lib/claude.php'; // 円の換算（yen_per_usd）をそろえる
require_admin();
require_once __DIR__ . '/lib/autosave.php'; // 自動保存（form[data-autoform]）の 204 / 422

const USAGE_DAYS = 30;
// 100万トークンあたりのドル [この日から, 入力, 出力（考えた分も）]。2026-12 に ai.google.dev/gemini-api/docs/pricing で確認
// shortcut: 単価は手で書いている。モデルや値段が変わったらここを直す
const USAGE_PRICES = [
    'gemini-3.8-flash' => [['2000-01-01', 0.75, 3.75], ['2027-01-01', 1.50, 7.50]],
    'gemini-4-hydrogen' => [['2000-01-01', 1.50, 7.50]], // 音声の単価は見つからなかったので、文と同じで計算している
    'gemini-decision-2' => [['2000-01-01', 0.10, 0.0]], // Decisions API（出力トークンは0。入力は音声も同じ単価）
];
const USAGE_SEARCH_FREE = 5000;   // Google 検索つきは月5,000回まで無料（3.x のモデル全部で）
const USAGE_SEARCH_PRICE = 0.014; // それを超えた1回あたりのドル

/** 1回分の概算（ドル）。単価が無いモデルは null */
function usage_cost(array $r): ?float
{
    $rate = null;
    foreach (USAGE_PRICES[$r['m'] ?? ''] ?? [] as [$from, $in, $out]) {
        if ((int)$r['t'] >= strtotime($from)) $rate = [$in, $out];
    }
    if ($rate === null) return null;
    $usd = (($r['a'] + $r['p']) * $rate[0] + ($r['o'] + $r['th']) * $rate[1]) / 1e6;
    return !empty($r['x']) ? $usd / 2 : $usd; // Flex は半額
}

/** 円の表示。小さい額は小数1桁まで */
function usage_yen(float $usd): string
{
    $yen = $usd * USAGE_YEN;
    return number_format($yen, $yen < 100 ? 1 : 0) . '円';
}

/** 処理の名前（ログには関数名・ファイル名が入っている） */
function usage_label(string $f): string
{
    return match (true) {
        $f === 'api_lyrics_search' => '歌詞検索',
        str_starts_with($f, 'gemini_setlist') => '曲の解析',
        str_contains($f, 'chapter') => 'チャプター',
        default => $f,
    };
}

if (is_post()) {
    verify_csrf();
    $rate = trim((string)($_POST['rate'] ?? ''));
    if (!is_numeric($rate) || (float)$rate < 50 || (float)$rate > 500) {
        autosave_requested($_SERVER) ? autosave_fail('50〜500 の数字で入力してください') : flash('50〜500 の数字で入力してください', 'error');
    } else {
        set_yen_per_usd((float)$rate, (int)current_user()['user_id']);
        autosave_requested($_SERVER) ? autosave_done() : flash('レートを保存しました');
    }
    redirect('gemini_usage');
}
define('USAGE_YEN', yen_per_usd()); // この画面の円換算レート

$since = strtotime('-' . (USAGE_DAYS - 1) . ' days 00:00');
$monthStart = strtotime(date('Y-m-01 00:00')); // 検索の無料枠は月ごと。表の期間より前でも今月の分は数える
$rows = [];         // "日付\0処理" => 合計
$searchMonth = [];  // "Y-m" => Google 検索つきの回数（無料枠は月ごと）
$fh = @fopen(gemini_usage_path(), 'r');
while ($fh && ($line = fgets($fh)) !== false) {
    $r = json_decode($line, true);
    if (!is_array($r) || (int)($r['t'] ?? 0) < min($since, $monthStart)) continue;
    $r += ['a' => 0, 'p' => 0, 'o' => 0, 'th' => 0];
    if ((int)$r['t'] < $since) {
        if (!empty($r['g'])) {
            $searchMonth[date('Y-m', (int)$r['t'])] = ($searchMonth[date('Y-m', (int)$r['t'])] ?? 0) + 1;
        }
        continue;
    }
    $key = date('Y-m-d', (int)$r['t']) . "\0" . usage_label((string)($r['f'] ?? ''));
    $row = &$rows[$key];
    $row ??= ['n' => 0, 'in' => 0, 'out' => 0, 'usd' => 0.0, 'unknown' => false, 'g' => 0];
    $row['n']++;
    $row['in'] += $r['a'] + $r['p'];
    $row['out'] += $r['o'] + $r['th'];
    $cost = usage_cost($r);
    $cost === null ? $row['unknown'] = true : $row['usd'] += $cost;
    if (!empty($r['g'])) {
        $row['g']++;
        $searchMonth[date('Y-m', (int)$r['t'])] = ($searchMonth[date('Y-m', (int)$r['t'])] ?? 0) + 1;
    }
    unset($row);
}
if ($fh) fclose($fh);
krsort($rows);

$total = array_sum(array_column($rows, 'usd'));
$thisMonth = $searchMonth[date('Y-m')] ?? 0;
$searchUsd = max(0, $thisMonth - USAGE_SEARCH_FREE) * USAGE_SEARCH_PRICE;

render_header('Gemini の使用量');
?>
<?= admin_crumbs() ?>
<h1 class="display display--sm">Gemini の使用量</h1>
<div class="card">
    <p>直近<?= USAGE_DAYS ?>日 約 <b><?= usage_yen($total) ?></b>
        <span class="muted small">・今月の Google 検索 <?= number_format($thisMonth) ?> / <?= number_format(USAGE_SEARCH_FREE) ?>回<?= $searchUsd > 0 ? '・超過分 約 ' . usage_yen($searchUsd) : '' ?></span></p>
    <form method="post" class="usage-rate" data-autoform>
        <?= csrf_field() ?>
        <label class="field"><span>1ドル =</span><input type="number" name="rate" value="<?= h(rtrim(rtrim(number_format(USAGE_YEN, 2, '.', ''), '0'), '.')) ?>" min="50" max="500" step="0.01" inputmode="decimal" required><span>円</span></label>
    </form>
    <?php if (!$rows): ?>
        <p class="muted">直近<?= USAGE_DAYS ?>日の使用はありません</p>
    <?php else: ?>
    <div class="table-scroll table-scroll--flush"><table class="table table--jobs">
        <thead><tr><th>日付</th><th>処理</th><th class="num only-wide">回数</th><th class="num only-wide">入力トークン</th><th class="num only-wide">出力トークン</th><th class="num">料金</th><th class="only-narrow"></th></tr></thead>
        <tbody>
        <?php $i = 0; foreach ($rows as $key => $row): [$day, $label] = explode("\0", $key); $i++; ?>
            <tr>
                <td class="nowrap"><?= h(date('n/j', strtotime($day))) ?></td>
                <td><?= h($label) ?></td>
                <td class="num only-wide"><?= number_format($row['n']) ?></td>
                <td class="num only-wide"><?= number_format($row['in']) ?></td>
                <td class="num only-wide"><?= number_format($row['out']) ?></td>
                <td class="num"><?= $row['unknown'] ? '—' : usage_yen($row['usd']) ?></td><?php // 単価表に無いモデルが混ざった日は出さない ?>
                <td class="only-narrow"><button class="btn-move btn-row-edit" type="button" data-sheet-open="usage-<?= $i ?>" aria-label="<?= h(date('n/j', strtotime($day)) . ' ' . $label) ?>の詳細" title="詳細"><?= icon('info') ?></button></td>
            </tr>
        <?php endforeach; ?>
        </tbody>
    </table></div>
    <?php $i = 0; foreach ($rows as $key => $row): [$day, $label] = explode("\0", $key); $i++; ?>
        <?= sheet_open('usage-' . $i, date('n/j', strtotime($day)) . ' ' . $label) ?>
        <dl class="kv">
            <dt>料金</dt><dd><?= $row['unknown'] ? '—' : usage_yen($row['usd']) ?></dd>
            <dt>回数</dt><dd><?= number_format($row['n']) ?></dd>
            <dt>入力トークン</dt><dd><?= number_format($row['in']) ?></dd>
            <dt>出力トークン</dt><dd><?= number_format($row['out']) ?></dd>
            <?php if ($row['g'] > 0): ?><dt>Google 検索</dt><dd><?= number_format($row['g']) ?>回</dd><?php endif; ?>
        </dl>
        <?= sheet_close() ?>
    <?php endforeach; ?>
    <?php if (array_filter(array_column($rows, 'unknown'))): ?>
        <p class="muted small">— の日は料金を含みません。</p>
    <?php endif; ?>
    <?php endif; ?>
</div>
<?php render_footer();
