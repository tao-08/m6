<?php
/**
 * =====================================================================
 *  artist_names_pick.php — 保存済みのアーティスト名を、登録済みのアーティスト・別称から選んで変える（管理者のみ）
 * =====================================================================
 *  Spotify を呼ばない（回数制限に当たらない）。
 *  保存済みの曲（track）・マイアルバム（member_favorite_album）のアーティスト名のうち、
 *  アーティスト名または別称（artist_alias）と同じ名前のものを一覧にし、
 *  同じアーティストの名前・別称から、表示したい名前を選んで変える。
 *
 *  カタカナだけの名前は、登録済みのアーティスト・別称に無くても出す（自由に打ち直せる）。
 *  変更後の欄を押すと、変更前の名前（よみ）で候補を探して出す（共通部品 setupSuggest の data-suggest-seed）。
 *  POST from, to … from の名前を to に変える。from は今保存されている名前だけ（サーバーが確かめる）
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_admin();

$pdo = db();

/** artist_id => [名前, 別称...]（名前が先頭） */
function anp_names(PDO $pdo): array
{
    $names = [];
    foreach ($pdo->query('SELECT artist_id, name FROM artist ORDER BY artist_id') as $r) {
        $names[(int)$r['artist_id']][] = (string)$r['name'];
    }
    foreach ($pdo->query('SELECT artist_id, name FROM artist_alias ORDER BY name') as $r) {
        if (isset($names[(int)$r['artist_id']])) {
            $names[(int)$r['artist_id']][] = (string)$r['name'];
        }
    }
    return $names;
}

$byArtist = anp_names($pdo);
$kanaOf = []; // 名前・別称 => アーティストのふりがな（入力候補の「よみ」検索用）
foreach ($pdo->query('SELECT artist_id, name_kana FROM artist WHERE name_kana IS NOT NULL AND name_kana <> \'\'') as $r) {
    foreach ($byArtist[(int)$r['artist_id']] ?? [] as $n) {
        $kanaOf[$n] = (string)$r['name_kana'];
    }
}
$owner = []; // 名前 => artist_id（COLLATE の違いで大文字小文字が同じ扱いにならないよう、完全一致で見る）
foreach ($byArtist as $id => $list) {
    foreach ($list as $n) {
        $owner[$n] = $id;
    }
}

// 保存済みの名前と件数
$used = [];
foreach (['track', 'member_favorite_album'] as $table) {
    foreach ($pdo->query("SELECT artist_name, COUNT(*) AS n FROM $table GROUP BY artist_name") as $r) {
        $used[(string)$r['artist_name']] = ($used[(string)$r['artist_name']] ?? 0) + (int)$r['n'];
    }
}

// 対象外にした名前（migrations/169。表がまだ無い本番でも、この画面が動くように読めなければ空にする）
$skipReady = true;
$skip = [];
try {
    $skip = array_flip(array_map('strval', $pdo->query('SELECT name FROM artist_name_skip ORDER BY name')->fetchAll(PDO::FETCH_COLUMN)));
} catch (PDOException) {
    $skipReady = false;
}

$msg = null;
$act = (string)($_POST['action'] ?? '');
if (is_post() && ($act === 'skip' || $act === 'unskip')) {
    verify_csrf();
    $name = (string)($_POST['from'] ?? '');
    if (!$skipReady || $name === '' || mb_strlen($name) > 255) {
        $msg = '変更できませんでした';
    } elseif ($act === 'skip' && isset($used[$name])) {
        $pdo->prepare('INSERT IGNORE INTO artist_name_skip (name) VALUES (?)')->execute([$name]);
        $skip[$name] = true;
        $msg = "「{$name}」を対象外にしました";
    } elseif ($act === 'unskip') {
        $pdo->prepare('DELETE FROM artist_name_skip WHERE name = ?')->execute([$name]);
        unset($skip[$name]);
        $msg = "「{$name}」を対象に戻しました";
    }
} elseif (is_post()) {
    verify_csrf();
    $from = (string)($_POST['from'] ?? '');
    $to = trim((string)($_POST['to'] ?? ''));
    if (isset($used[$from]) && $to !== '' && mb_strlen($to) <= 255 && $from !== $to) {
        $n = 0;
        foreach (['track', 'member_favorite_album'] as $table) {
            $st = $pdo->prepare("UPDATE $table SET artist_name = ? WHERE artist_name = BINARY ?");
            $st->execute([$to, $from]);
            $n += $st->rowCount();
        }
        $msg = "「{$from}」を「{$to}」に変更しました（{$n}件）";
        $used[$to] = ($used[$to] ?? 0) + $n;
        unset($used[$from]);
    } else {
        $msg = '変更できませんでした';
    }
}

$rows = [];
$skipped = [];
foreach ($used as $name => $n) {
    $name = (string)$name;
    $id = $owner[$name] ?? null;
    $choices = $id !== null && count($byArtist[$id]) >= 2 ? $byArtist[$id] : []; // 名前が1つだけのアーティストは、自分の名前しか候補にならないので、全候補（choices-all）を使う
    // 出すもの: カタカナだけの名前（登録済みのアーティスト・別称が無くても直せる）。英字・漢字・ひらがなを含む名前は除く
    if (preg_match('/\A[ァ-ヶー・\s,]+\z/u', $name)) {
        $row = ['name' => $name, 'n' => $n, 'choices' => $choices];
        if (isset($skip[$name])) {
            $skipped[] = $row; // 対象外にした名前は、一覧の下の「対象外」にしまう
        } else {
            $rows[] = $row;
        }
    }
}
// 対象の絞り込み: 名前・ふりがな・よみ（カタカナ⇔ひらがな・全角半角・大文字小文字・空白は区別しない）
$q = trim((string)($_GET['q'] ?? ''));
$norm = static fn(string $t): string => preg_replace('/\s+/u', '', mb_strtolower(mb_convert_kana($t, 'cHVKa'), 'UTF-8')) ?? '';
if ($q !== '') {
    $needle = $norm($q);
    $rows = array_values(array_filter($rows, static function (array $r) use ($norm, $needle, $kanaOf): bool {
        $hay = $norm($r['name'] . ' ' . ($kanaOf[$r['name']] ?? '') . ' ' . implode(' ', $r['choices']));
        return str_contains($hay, $needle);
    }));
}

// 候補: すでにあるアーティスト名・別称と、保存済みのカタカナ以外の名前（Oasis など）。カタカナ名の欄に打ち始めると出る
$all = [];
foreach ($owner as $n => $_) {
    $all[(string)$n] = true;
}
foreach ($used as $n => $_) {
    if (!preg_match('/[ァ-ヶ]/u', (string)$n)) {
        $all[(string)$n] = true;
    }
}
$all = array_keys($all);
sort($all, SORT_STRING);
usort($rows, static fn($a, $b) => strcmp($a['name'], $b['name']));
usort($skipped, static fn($a, $b) => strcmp($a['name'], $b['name']));

render_header('アーティスト名の選択');
?>
<section class="hero">
    <div>
        <?= admin_crumbs('アーティスト名の取り直し', 'artist_names') ?>
        <h1 class="display display--sm">アーティスト名の選択</h1>
        <p class="muted">カタカナだけの名前を、選ぶか入力して変更します。</p>
    </div>
    <dl class="stats"><div><dt>対象</dt><dd><?= count($rows) ?></dd></div></dl>
</section>

<form method="get" role="search">
    <input type="search" class="search" name="q" value="<?= h($q) ?>" placeholder="名前・よみで探す" data-suggest-list="target-names" autocomplete="off" aria-label="対象を探す">
</form>

<?php if ($msg !== null): ?><p class="muted"><?= h($msg) ?></p><?php endif; ?>

<div class="card table-card">
    <div class="table-scroll table-scroll--flush">
    <table class="table table--cards table--pick">
        <thead><tr><th>今の名前</th><th>件数</th><th class="cards__only"></th><th>変更後</th><th></th></tr></thead>
        <tbody>
        <?php foreach ($rows as $i => $r): ?>
            <tr>
                <td class="cards__title cards__title--row"><?= h($r['name']) ?><input type="hidden" value="<?= h($r['name']) ?>" data-from-name></td>
                <td class="num cards__meta"><?= (int)$r['n'] ?>件</td>
                <td class="cards__only cards__action"><button class="icon-btn" type="button" data-row-toggle aria-expanded="false" aria-label="変更後の名前を開く"><?= icon('edit') ?></button></td>
                <td class="pick-edit">
                    <label class="field"><span class="cards__only">変更後</span>
                        <input name="to" form="pick-<?= $i ?>" value="" placeholder="<?= h($r['name']) ?>" maxlength="255" required data-suggest-seed="[data-from-name]" data-suggest-list="<?= $r['choices'] ? 'choices-' . $i : 'choices-all' ?>" aria-label="変更後の名前" autocomplete="off">
                    </label>
                    <?php if ($r['choices']): ?><?= render_suggest_datalist('choices-' . $i, $r['choices'], $kanaOf) ?><?php endif; ?>
                </td>
                <td class="pick-edit">
                    <form id="pick-<?= $i ?>" method="post" data-confirm="「<?= h($r['name']) ?>」の<?= (int)$r['n'] ?>件を、入力した名前に変更します。よろしいですか？"><?= csrf_field() ?>
                        <input type="hidden" name="from" value="<?= h($r['name']) ?>">
                        <button class="btn btn--sm" type="submit">変更</button>
                    </form>
                    <?php if ($skipReady): ?>
                    <form method="post" class="pick-skip"><?= csrf_field() ?>
                        <input type="hidden" name="action" value="skip">
                        <input type="hidden" name="from" value="<?= h($r['name']) ?>">
                        <button class="btn btn--ghost btn--sm" type="submit">対象外</button>
                    </form>
                    <?php endif; ?>
                </td>
            </tr>
        <?php endforeach; ?>
        <?php if (!$rows): ?>
            <tr><td colspan="5" class="muted"><?= $q !== '' ? '見つかりません' : 'ありません' ?></td></tr>
        <?php endif; ?>
        </tbody>
    </table>
    </div>
</div>
<?php if ($skipReady && ($skipped || $skip)): ?>
<details class="card togglecard pick-skipped">
    <summary>対象外 <span class="muted"><?= count($skipped) ?></span></summary>
    <ul class="pick-skipped__list">
    <?php foreach ($skipped as $r): ?>
        <li>
            <span><?= h($r['name']) ?> <span class="muted"><?= (int)$r['n'] ?>件</span></span>
            <form method="post"><?= csrf_field() ?>
                <input type="hidden" name="action" value="unskip">
                <input type="hidden" name="from" value="<?= h($r['name']) ?>">
                <button class="btn btn--ghost btn--sm" type="submit">戻す</button>
            </form>
        </li>
    <?php endforeach; ?>
    <?php if (!$skipped): ?><li class="muted">ありません</li><?php endif; ?>
    </ul>
</details>
<?php endif; ?>
<?= render_suggest_datalist('choices-all', $all, $kanaOf) ?>
<?= render_suggest_datalist('target-names', array_column($rows, 'name'), $kanaOf) ?>
<?php render_footer();
