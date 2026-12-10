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

$msg = null;
if (is_post()) {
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
        $msg = "「{$from}」を「{$to}」に変えました（{$n}件）";
        $used[$to] = ($used[$to] ?? 0) + $n;
        unset($used[$from]);
    } else {
        $msg = '変えられませんでした';
    }
}

$rows = [];
foreach ($used as $name => $n) {
    $name = (string)$name;
    $id = $owner[$name] ?? null;
    $choices = $id !== null ? $byArtist[$id] : [];
    // 出すもの: 登録済みのアーティスト・別称で選べる名前 / カタカナだけの名前（登録が無くても直せる）
    if (count($choices) >= 2 || preg_match('/\A[ァ-ヶー・\s,]+\z/u', $name)) {
        $rows[] = ['name' => $name, 'n' => $n, 'choices' => $choices];
    }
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

render_header('アーティスト名の選択');
?>
<section class="hero">
    <div>
        <?= admin_crumbs('アーティスト名の取り直し', 'artist_names') ?>
        <h1 class="display display--sm">アーティスト名の選択</h1>
        <p class="muted">登録済みのアーティスト・別称と同じ名前と、カタカナだけの名前を、選ぶか打って変えます。</p>
    </div>
    <dl class="stats"><div><dt>対象</dt><dd><?= count($rows) ?></dd></div></dl>
</section>

<?php if ($msg !== null): ?><p class="muted"><?= h($msg) ?></p><?php endif; ?>

<div class="card table-card">
    <div class="table-scroll table-scroll--flush">
    <table class="table">
        <thead><tr><th>今の名前</th><th>件数</th><th>変更後</th><th></th></tr></thead>
        <tbody>
        <?php foreach ($rows as $i => $r): ?>
            <tr>
                <td><?= h($r['name']) ?></td>
                <td class="num"><?= (int)$r['n'] ?></td>
                <td>
                    <input name="to" form="pick-<?= $i ?>" value="" placeholder="<?= h($r['name']) ?>" maxlength="255" required list="<?= $r['choices'] ? 'choices-' . $i : 'choices-all' ?>" aria-label="変更後の名前" autocomplete="off">
                    <?php if ($r['choices']): ?><datalist id="choices-<?= $i ?>"><?php foreach ($r['choices'] as $c): ?><option value="<?= h($c) ?>"><?php endforeach; ?></datalist><?php endif; ?>
                </td>
                <td>
                    <form id="pick-<?= $i ?>" method="post" data-confirm="「<?= h($r['name']) ?>」の<?= (int)$r['n'] ?>件を、入力した名前に変えます。よろしいですか？"><?= csrf_field() ?>
                        <input type="hidden" name="from" value="<?= h($r['name']) ?>">
                        <button class="btn btn--sm" type="submit">変更</button>
                    </form>
                </td>
            </tr>
        <?php endforeach; ?>
        <?php if (!$rows): ?>
            <tr><td colspan="4" class="muted">ありません</td></tr>
        <?php endif; ?>
        </tbody>
    </table>
    </div>
</div>
<datalist id="choices-all"><?php foreach ($all as $c): ?><option value="<?= h($c) ?>"><?php endforeach; ?></datalist>
<?php render_footer();
