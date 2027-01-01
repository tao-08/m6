<?php
/**
 * =====================================================================
 *  lib/shirohon.php — 白本（PDF をページごとに読み取り、自己紹介とランキングをメンバーに結びつける）
 * =====================================================================
 *  取り込み・確認・公開は shirohon.php。ここは読み取り、名前の突き合わせ、メンバーページの欄。
 *  AI に送るのはページの画像だけ。部員の名簿は送らず、名前はこちらで突き合わせる
 * =====================================================================
 */
declare(strict_types=1);
require_once __DIR__ . '/special.php';
require_once __DIR__ . '/repository.php';
require_once __DIR__ . '/import/text.php';

/** 突き合わせ用の形: 全角半角をそろえ、空白を取り、よく混ざる異体字を1つにする */
function shirohon_norm(string $name): string
{
    if (class_exists('Normalizer')) {
        $name = (string)Normalizer::normalize($name, Normalizer::FORM_KC);
    }
    $name = preg_replace('/[\s\x{3000}]+/u', '', $name);
    return strtr($name, ['齋' => '斉', '齊' => '斉', '斎' => '斉', '髙' => '高', '﨑' => '崎', '濵' => '浜', '濱' => '浜', '德' => '徳', '邊' => '辺', '邉' => '辺', '澤' => '沢', '廣' => '広', '藏' => '蔵']);
}

/**
 * 同じ形の名前の部員が1人ならその人。2人以上なら決めない
 * @param array $index load_member_index() の結果
 */
function shirohon_match(array $index, string $name): ?array
{
    $key = shirohon_norm($name);
    $hit = $key === '' ? [] : array_values(array_filter($index, static fn($m) => shirohon_norm((string)$m['name']) === $key));
    return count($hit) === 1 ? $hit[0] : null;
}

/** 白本に載っている学年 = 名前が一致した部員に多い入部年度の上位3つ */
function shirohon_years(array $index, array $names): array
{
    $count = [];
    foreach (array_unique($names) as $name) {
        $year = shirohon_match($index, $name)['year'] ?? 0;
        if ($year) {
            $count[$year] = ($count[$year] ?? 0) + 1;
        }
    }
    arsort($count);
    return count($count) < 3 ? [] : array_slice(array_keys($count), 0, 3); // 3つそろわないうちは絞らない
}

/**
 * 読み取った名前を部員にあてる。同じ名前がいない、または3学年の外の人なら、3学年の中のいちばん近い人で補完する
 *   近い = 名簿取り込みの「もしかして」で書き間違い・ふりがな一致と言える、か文字の半分以上が同じ。同じ近さが2人なら決めない
 * @return array{0: string, 1: ?int, 2: string} 保存する name, member_id, read_name（補完したときの読み取ったままの名前）
 */
function shirohon_resolve(array $index, array $years, string $name): array
{
    $exact = shirohon_match($index, $name);
    if ($exact && (!$years || !$exact['year'] || in_array($exact['year'], $years, true))) {
        return [$name, $exact['id'], ''];
    }
    $key = member_key($name);
    $pool = array_filter($index, static fn($m) => !$years || in_array($m['year'], $years, true));
    $best = [];
    foreach (member_suggest($key, $pool) as $c) {
        $lev = mb_levenshtein($key, $c['key']);
        $near = 1 - $lev / max(mb_strlen($key), mb_strlen($c['key']));
        if ($c['strong'] || $near >= 0.5) {
            $best[] = [[(int)$c['strong'], -$lev], $pool[$c['key']]];
        }
    }
    usort($best, static fn($a, $b) => $b[0] <=> $a[0]);
    if ($best && ($best[0][0] !== ($best[1][0] ?? null))) {
        return [(string)$best[0][1]['name'], $best[0][1]['id'], $name];
    }
    return [$name, $exact['id'] ?? null, ''];
}

/** 全ページを取り込んだあとに、$last ページまでの名前をまとめて補完する。戻り値は補完した件数 */
function shirohon_complete(PDO $pdo, int $id, int $last): int
{
    $index = load_member_index($pdo);
    $load = static function (string $table, string $columns) use ($pdo, $id): array {
        $st = $pdo->prepare("SELECT $columns, name, read_name FROM $table WHERE special_id = ? AND name <> ''");
        $st->execute([$id]);
        return $st->fetchAll();
    };
    $pages = $load('shirohon_page', 'page_no');
    $ranks = $load('shirohon_rank', 'page_no, category');
    $raw = static fn(array $r): string => (string)($r['read_name'] !== '' ? $r['read_name'] : $r['name']);
    $years = shirohon_years($index, array_map($raw, array_merge($pages, $ranks)));
    // IGNORE: 同じ部門に同じ人が2回になる行は、読み取ったままにする
    $page = $pdo->prepare('UPDATE shirohon_page SET name = ?, member_id = ?, read_name = ? WHERE special_id = ? AND page_no = ?');
    $rank = $pdo->prepare('UPDATE IGNORE shirohon_rank SET name = ?, member_id = ?, read_name = ? WHERE special_id = ? AND page_no = ? AND category = ? AND name = ?');
    $done = 0;
    foreach ([[$pages, $page], [$ranks, $rank]] as [$rows, $update]) {
        foreach ($rows as $r) {
            if ($r['page_no'] > $last) {
                continue;
            }
            $new = shirohon_resolve($index, $years, $raw($r));
            $update->execute([...$new, $id, $r['page_no'], ...(isset($r['category']) ? [$r['category'], $r['name']] : [])]);
            $done += $new[2] !== '' ? 1 : 0;
        }
    }
    return $done;
}

/**
 * 1ページ分の読み取り結果を、保存できる形にする
 * @return array{kind: string, name: string, ranks: array<int, array{category: string, rank: int, name: string}>}
 */
function shirohon_clean(array $ai): array
{
    $text = static fn(mixed $v, int $len): string => mb_substr(trim(is_scalar($v) ? (string)$v : ''), 0, $len);
    $kind = in_array($ai['kind'] ?? '', ['profile', 'ranking'], true) ? $ai['kind'] : 'other';
    $ranks = [];
    foreach (is_array($ai['ranks'] ?? null) ? $ai['ranks'] : [] as $r) {
        $category = $text($r['category'] ?? '', 40);
        $rank = (int)($r['rank'] ?? 0);
        // 2人組の部門は「A&B」と書かれるので、1人ずつに分ける
        foreach (preg_split('/[&＆]/u', $text($r['name'] ?? '', 200)) as $name) {
            $name = $text($name, 50);
            if ($category !== '' && $name !== '' && $rank >= 1 && $rank <= 255) {
                $ranks[$category . "\n" . shirohon_norm($name)] = ['category' => $category, 'rank' => $rank, 'name' => $name];
            }
        }
    }
    return ['kind' => $kind, 'name' => $kind === 'profile' ? $text($ai['name'] ?? '', 50) : '', 'ranks' => array_values($ranks)];
}

/** ページの画像を Claude（Haiku）に読ませる。失敗は RuntimeException（画面に出してよい文） */
function shirohon_read(string $path): array
{
    require_once __DIR__ . '/claude.php';
    require_once __DIR__ . '/import/ai_reader.php';
    $img = ai_prepare_image($path, 'page.jpg');
    $str = ['type' => 'string'];
    $schema = ['type' => 'object', 'properties' => [
        'kind' => ['type' => 'string', 'enum' => ['profile', 'ranking', 'other']],
        'name' => $str,
        'ranks' => ['type' => 'array', 'items' => ['type' => 'object',
            'properties' => ['category' => $str, 'rank' => ['type' => 'integer'], 'name' => $str],
            'required' => ['category', 'rank', 'name'], 'additionalProperties' => false]],
    ], 'required' => ['kind', 'name', 'ranks'], 'additionalProperties' => false];
    $system = 'サークルの冊子の1ページを読み取る。kind は、1人の自己紹介なら profile、順位の一覧なら ranking、それ以外は other。'
        . 'profile は name に本人の名前（氏名。あだ名ではない）を入れる。ほかの kind は空文字。'
        . 'ranking は ranks に部門名・順位・名前を1人ずつ入れる。同じ順位に2人いれば2件にする。点数は要らない。ほかの kind は空の配列。'
        . '名前は書かれているとおりに写す。';
    return shirohon_clean(claude_json($system, [
        ['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $img['media_type'], 'data' => base64_encode($img['data'])]],
    ], $schema, 4000, 120, 'claude-haiku-5-5'));
}

/**
 * 順位の行を入れ直す（$ranks は shirohon_clean の形）
 * @param array $read 名前 => read_name。直していない名前は、補完の注意を残す
 */
function shirohon_save_ranks(PDO $pdo, int $id, int $page, array $ranks, array $index, array $read = []): void
{
    $pdo->prepare('DELETE FROM shirohon_rank WHERE special_id = ? AND page_no = ?')->execute([$id, $page]);
    $ins = $pdo->prepare('INSERT IGNORE INTO shirohon_rank (special_id, page_no, category, rank_no, name, member_id, read_name) VALUES (?, ?, ?, ?, ?, ?, ?)');
    foreach ($ranks as $r) {
        $ins->execute([$id, $page, $r['category'], $r['rank'], $r['name'], shirohon_match($index, $r['name'])['id'] ?? null, $read[$r['name']] ?? '']);
    }
}

/**
 * メンバーページの「白本」の欄（順位の一覧と、横に並べた自己紹介）。出すものが無ければ空文字
 *   公開済みで、見ている人がそのスペシャルコンテンツを見られるものだけ。本人が非表示にしていれば、本人にだけ切り替えを出す
 */
function shirohon_member_html(PDO $pdo, int $memberId): string
{
    $from = 'JOIN shirohon s ON s.special_id = x.special_id AND s.published = 1
        JOIN special_content c ON c.special_id = x.special_id AND ' . special_visible_sql('c') . '
        WHERE x.member_id = ? ORDER BY c.fiscal_year DESC, c.special_id DESC, x.page_no';
    try {
        $st = $pdo->prepare("SELECT c.fiscal_year, x.special_id, x.page_no, x.category, x.rank_no FROM shirohon_rank x $from, x.rank_no");
        $st->execute([$memberId]);
        $ranks = $st->fetchAll();
        $st = $pdo->prepare("SELECT c.fiscal_year, x.special_id, x.page_no, x.pdf_name FROM shirohon_page x $from");
        $st->execute([$memberId]);
        $pages = $st->fetchAll();
        $st = $pdo->prepare('SELECT 1 FROM shirohon_hide WHERE member_id = ?');
        $st->execute([$memberId]);
        $hidden = (bool)$st->fetchColumn();
    } catch (PDOException $e) {
        if ($e->getCode() === '42S02') { // 表がまだ無いサーバー（migrations/208 を流す前）
            return '';
        }
        throw $e;
    }
    $mine = (int)(current_user()['member_id'] ?? 0) === $memberId;
    if ((!$ranks && !$pages) || ($hidden && !$mine)) {
        return '';
    }
    $html = '<div class="card shirohon"><h3 class="collect__title">白本</h3>';
    if ($mine) {
        $html .= '<form method="post" action="shirohon" class="no-print">' . csrf_field()
            . '<input type="hidden" name="action" value="hide"><input type="hidden" name="hide" value="' . ($hidden ? 0 : 1) . '">'
            . '<button class="btn btn--ghost btn--sm">' . icon($hidden ? 'visibility' : 'visibility_off') . ' ' . ($hidden ? '表示する' : '非表示にする') . '</button></form>';
    }
    if ($hidden) {
        return $html . '<p class="muted small">ほかの人には表示されていません</p></div>';
    }
    // 順位も自己紹介も新しい年度が先（並びは上の SQL）
    $rows = '';
    foreach ($ranks as $r) {
        $year = (int)$r['fiscal_year'];
        $rank = (int)$r['rank_no'];
        $rows .= '<li><span class="muted">\'' . sprintf('%02d', $year % 100) . '</span> ' . h($r['category']) . ' <b>' . $rank . '位</b>'
            . ($rank <= 3 ? partner_medal($rank, (string)$r['category'], '') : '') . '</li>';
    }
    $sheets = '';
    foreach ($pages as $p) {
        $url = 'shirohon?id=' . (int)$p['special_id'] . '&p=' . (int)$p['page_no'] . '&f=';
        $sheets .= '<figure><a href="' . h($url . ($p['pdf_name'] !== null ? 'pdf' : 'jpg')) . '" target="_blank" rel="noopener">'
            . '<img src="' . h($url . 'jpg') . '" alt="自己紹介" loading="lazy"></a>'
            . '<figcaption class="muted small">' . h(fmt_year((int)$p['fiscal_year'])) . '</figcaption></figure>';
    }
    $html .= ($rows === '' ? '' : '<ul class="shirohon__ranks">' . $rows . '</ul>')
        . ($sheets === '' ? '' : '<div class="shirohon__pages">' . $sheets . '</div>');
    return $html . '</div>';
}
