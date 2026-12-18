<?php
/**
 * =====================================================================
 *  live_edit.php — ライブの新規追加 / 編集
 * =====================================================================
 *    live_edit.php          … 新しいライブを手入力で追加（タイムテーブルのファイルが無いとき用）
 *                              「＋ 日程を追加」ボタンで、2日目以降の日程もまとめて入れられる（xd[番号][...]）
 *    live_edit.php?id=ID    … ライブ名・年度・各日程の情報を直す。日程の追加もここ
 *
 *  live（1行）と live_day（日程の数だけ）をまとめて1つのフォームで更新する。
 *  日付は必須（年度を日付から決めるため）。会場は「分からなければ空欄」= NULL で保存する。
 *  バンドとメンバーは、保存したあとライブページの「＋ バンドを追加」（band_edit.php）から入れる。
 * =====================================================================
 */
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require_once __DIR__ . '/lib/repository.php';
require_once __DIR__ . '/lib/youtube.php';
require_once __DIR__ . '/lib/drive.php'; // Google ドライブのフォルダ（中のサブフォルダをバンドに割り当てる）
require_once __DIR__ . '/lib/live_image.php'; // 添付画像（最大10枚）
require_once __DIR__ . '/lib/history.php'; // 変更履歴（元に戻すための「変更前の状態」を残す）
require_login();

$pdo = db();
$liveId = (int)($_GET['id'] ?? $_POST['live_id'] ?? 0);
$isNew = $liveId === 0; // id が無ければ「新規追加」モード

// 今年度（4月始まり）。新規追加のときの年度の初期値
$thisYear = current_fiscal_year();

if ($isNew) {
    $live = ['live_id' => 0, 'fiscal_year' => $thisYear, 'name' => '', 'youtube_url' => null, 'drive_url' => null, 'yt_title' => null];
    $days = [];
} else {
    $live = live_or_404($pdo, $liveId);
    // band_count: その日程に登録済みのバンド数。総バンド数はこれより少なくできない
    $st = $pdo->prepare('SELECT d.*, v.name AS venue_name,
            (SELECT COUNT(*) FROM band b WHERE b.live_day_id = d.live_day_id) AS band_count
        FROM live_day d LEFT JOIN venue v ON v.venue_id = d.venue_id
        WHERE d.live_id = ? ORDER BY d.held_on IS NULL, d.held_on, d.live_day_id');
    $st->execute([$liveId]);
    $days = $st->fetchAll();
}
$images = $isNew ? [] : (live_images($pdo, [$liveId])[$liveId] ?? []); // 添付済みの画像

/**
 * フォームの日程1つ分を取り出してチェックする。
 * 既存の日程（d[ID][...]）と追加する日程（nd[...]）の両方で同じチェックを使うので関数にしている。
 * @return array{0: array, 1: string[]}  [入力値, エラーメッセージの配列]
 */
function read_day_input(mixed $in, array $venues, array $labels, int $registered = 0): array
{
    $in = is_array($in) ? $in : []; // 改造されたリクエストで配列以外が来ても落ちないように
    $labelSel = (string)($in['label'] ?? '');            // 日程名 / '__new__'（新しく作る）
    $labelNew = trim((string)($in['label_new'] ?? ''));  // '__new__' のときの新しい日程名
    $date = (string)($in['held_on'] ?? '');
    $venueSel = (string)($in['venue_id'] ?? '');      // venue_id / 'new' / ''（未設定）
    $venueNew = trim((string)($in['venue_new'] ?? '')); // 'new' のときの新しい会場名
    $total = trim(mb_convert_kana((string)($in['total_bands'] ?? ''), 'n')); // 総バンド数。全角数字も受け付ける。空欄 = 未入力
    $errors = [];
    // 日程名: プルダウンで選んだ日程名 or 新規作成（lib/repository.php。取り込み画面と同じ）
    [$label, $labelError] = resolve_day_label($labelSel, $labelNew, $labels);
    if ($labelError !== null) {
        $errors[] = $labelError;
    }
    if ($date === '') {
        $errors[] = "「{$label}」の日付を入力してください";
    } elseif (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $date, $m) || !checkdate((int)$m[2], (int)$m[3], (int)$m[1])) {
        $errors[] = "「{$label}」の日付が正しくありません";
    }
    // 会場: プルダウンで選んだ既存の会場 or 新規作成（取り込み画面と同じ）。後の処理は会場名で扱う
    $venue = '';
    if ($venueSel === 'new') {
        $venue = $venueNew;
        if ($venue === '' || mb_strlen($venue) > 50) {
            $errors[] = "「{$label}」の新しい会場名は1〜50文字で入力してください";
        }
    } elseif ($venueSel !== '') {
        // フォームの値は書き換えられる可能性があるので、本当にある会場か確かめる
        if (ctype_digit($venueSel) && isset($venues[(int)$venueSel])) {
            $venue = $venues[(int)$venueSel];
        } else {
            $errors[] = "「{$label}」の会場の選択が正しくありません";
            $venueSel = '';
        }
    }
    // 総バンド数: 登録済みより多いのはOK（タイムテーブルが一部しか無い日程用）、少ないのはNG
    if ($total !== '' && (!ctype_digit($total) || (int)$total > 999)) {
        $errors[] = "「{$label}」の総バンド数は 0〜999 の数字で入力してください";
    } elseif ($total !== '' && (int)$total < $registered) {
        $errors[] = "「{$label}」の総バンド数が登録済みのバンド数（{$registered}組）より少ないです。{$registered} 以上にするか、空欄にしてください";
    }
    // compact は ['label' => $label, ...] と同じ。*_sel / *_new はエラーで戻ったときの表示用
    return [compact('label', 'date', 'venue', 'note', 'total') + ['venue_sel' => $venueSel, 'venue_new' => $venueNew,
        'label_sel' => $labelSel, 'label_new' => $labelNew, 'order_unset' => !empty($in['order_unset'])], $errors];
}

/** 会場のプルダウン（＋「新しい会場を作る」を選んだときだけ出る入力欄）。$prefix は d[ID] / nd */
function venue_field(string $prefix, string $sel, string $newName, array $venues): string
{
    $html = '<div class="field"><span>会場</span><select name="' . $prefix . '[venue_id]" aria-label="会場" data-venue-select>'
        . '<option value="">— 未設定 —</option>';
    foreach ($venues as $id => $name) {
        $html .= '<option value="' . (int)$id . '"' . ($sel === (string)$id ? ' selected' : '') . '>' . h($name) . '</option>';
    }
    $html .= '<option value="new"' . ($sel === 'new' ? ' selected' : '') . '>＋ 新しい会場を作る</option></select>'
        . '<input autocomplete="off" name="' . $prefix . '[venue_new]" value="' . h($newName) . '" maxlength="50" placeholder="新しい会場名"'
        . ' aria-label="新しい会場名" data-venue-new' . ($sel === 'new' ? '' : ' hidden') . '></div>';
    return $html;
}

/**
 * 日程名の欄（プルダウン ＋ 新しい日程名の入力欄 ＋ 警告）。$prefix は d[ID] / nd / xd[番号]
 * $attrs は select に付ける属性（追加する日程には data-new-day を足す）
 */
function day_label_field(string $prefix, string $sel, string $newName, array $labels, string $attrs = ''): string
{
    return '<div class="field"><span>日程名</span>' . day_label_control($prefix, $sel, $newName, $labels, ' data-day-label' . $attrs)
        . '<small class="merge-note merge-note--warn" data-overwrite-note hidden>⚠ 統合先にもある日程です（両方にバンドがいれば、バンドごとに選べます）</small>'
        . '<small class="merge-note merge-note--warn" data-dup-note hidden>⚠ 他の日程と重複しています</small></div>';
}

/**
 * 新規ライブの2つ目以降の日程の入力欄（「＋ 日程を追加」ボタンで増える）。$i は番号（<template> の中では __i__）
 * 名前を xd[番号][...] にして、PHP では $_POST['xd'] の配列として受け取る
 */
function extra_day_block(string $i, array $d, array $venues, array $labels): string
{
    $p = "xd[$i]";
    return '<div data-extra-day><h2 class="section-title">日程</h2><div class="form-grid">'
        . day_label_field($p, $d['label_sel'], $d['label_new'], $labels)
        . '<label class="field"><span>日付</span><input type="date" name="' . $p . '[held_on]" value="' . h($d['date']) . '" required></label>'
        . venue_field($p, $d['venue_sel'], $d['venue_new'], $venues)
        . total_bands_field($p, $d['total'], 0)
        . '<label class="field field--wide"><span>メモ</span><input autocomplete="off" name="' . $p . '[note]" value="' . h($d['note']) . '"></label>'
        . '</div><p class="day-actions"><button type="button" class="btn btn--ghost btn--danger btn--sm" data-extra-day-remove>この日程をやめる</button></p></div>';
}

/**
 * 日程の総バンド数の欄。$prefix は d[ID] / nd / xd[番号]
 * min に登録済みのバンド数を入れて、少ない数だとブラウザが送信前に止める（サーバーでも read_day_input でチェックする）
 */
function total_bands_field(string $prefix, string $value, int $registered): string
{
    return '<label class="field"><span>総バンド数（任意）</span>'
        . '<input type="number" name="' . $prefix . '[total_bands]" value="' . h($value) . '" min="' . $registered . '" max="999" step="1" inputmode="numeric"'
        . ' placeholder="' . $registered . '">'
        . '<small class="merge-note">登録済み ' . $registered . ' 組より少ない数は保存できません。</small></label>';
}

/** 日程1つ分の値を、SQL に渡す配列にする（空欄 → NULL） */
function day_params(PDO $pdo, array $in): array
{
    return [
        $in['label'],
        $in['date'],                                       // 必須（read_day_input でチェック済み）
        find_or_create_venue($pdo, $in['venue']),           // 空欄 → NULL
        $in['note'] !== '' ? $in['note'] : null,
        $in['total'] !== '' ? (int)$in['total'] : null,    // 総バンド数。空欄 → NULL
    ];
}

/**
 * 画像の欄: 添付済みのサムネイル（✕で削除にチェック）＋ 追加ボタン。10枚に達したら追加ボタンは無効
 * 統合 ON のとき（$hidden）は隠して、画像の欄ごと送らない（data-merge-hide）
 */
function live_image_field(array $images, bool $hidden = false): string
{
    $html = '<div class="field field--wide live-img-edit" data-merge-hide data-live-img-edit data-max="' . LIVE_IMAGE_MAX . '"' . ($hidden ? ' hidden' : '') . '>'
        . '<span>画像の追加・削除</span><div class="live-img-edit__list">';
    foreach ($images as $im) {
        $id = (int)$im['image_id'];
        $html .= '<label class="live-img-edit__item" title="削除"><img src="live_image?id=' . $id . '&amp;t=1" alt="" loading="lazy">'
            . '<input type="checkbox" name="image_remove[]" value="' . $id . '" data-live-img-remove' . ($hidden ? ' disabled' : '') . '>'
            . '<span class="live-img-edit__x">' . icon('delete') . '</span></label>';
    }
    return $html . '</div><label class="btn btn--ghost btn--sm live-img-edit__add">' . icon('add_photo_alternate') . '<input type="file" name="images[]" accept="image/*" multiple hidden data-live-img-input' . ($hidden ? ' disabled' : '') . '></label>'
        . '<small class="merge-note" data-live-img-note></small></div>';
}

// 2つ目以降の YouTube（live_video。1つ目は live.youtube_url）
$st = $pdo->prepare('SELECT url FROM live_video WHERE live_id = ? ORDER BY sort_order');
$st->execute([$liveId]);
$savedExtras = $ytExtras = $st->fetchAll(PDO::FETCH_COLUMN);

// 保存済みのリンクがプレイリストなら「バンドに割り当てる」ボタンを出す（live_youtube.php）
$savedPlaylist = !$isNew && array_filter(array_map('youtube_playlist_id', array_map('strval', [$live['youtube_url'], ...$savedExtras])));
// 同じく、保存済みのライブには「ファイルを割り当てる」ボタンを出す（live_drive.php。ドライブのフォルダが無くても、サーバーのフォルダで使える）
$savedFolder = !$isNew;

// 追加する日程の初期値: まだ使っていない最初の日程名（新規ライブなら「1日目」）
$usedLabels = array_column($days, 'label');
$freeLabels = array_values(array_diff(DAY_LABELS, $usedLabels));
$newDay = ['label' => $freeLabels[0] ?? DAY_LABELS[0], 'date' => '', 'venue' => '', 'note' => '', 'total' => '', 'add' => false,
    'venue_sel' => '', 'venue_new' => ''];
$newDay += ['label_sel' => $newDay['label'], 'label_new' => ''];

// 新規ライブで「＋ 日程を追加」ボタンで増やした日程（エラーで戻ったときに入力値を出し直す用）
$extraDays = [];

// 会場はプルダウンで選ばせる（表記ゆれ防止）。FETCH_KEY_PAIR で [venue_id => name] の形になる
$venues = $pdo->query('SELECT venue_id, name FROM venue ORDER BY sort_order, name')->fetchAll(PDO::FETCH_KEY_PAIR);

// 日程名のプルダウンの中身: いつもの日程名 ＋ これまでに新しく作られた日程名（lib/repository.php）
$dayLabels = day_labels($pdo);

// 「他のライブに統合」で選んだライブ（統合しないなら null）
$mergeLive = null;
// 統合先と日程名がかぶった日程の、バンドごとの扱い（POST の中で作る。中身は下の説明）
$bandPairs = [];
$bandChoice = [];

$errors = [];
if (is_post()) {
    verify_csrf();
    $name = trim((string)($_POST['name'] ?? $live['name'])); // 統合 ON のときはライブ名の欄は送られてこない
    $youtube = trim((string)($_POST['youtube_url'] ?? ($live['youtube_url'] ?? '')));
    if (isset($_POST['youtube_url'])) { // 統合 ON のときは送られてこないので、今の値を使う
        // ＋ で足した欄。空欄は捨てる。1つ目が空なら繰り上げる（band_edit と同じ）
        $ytExtras = array_values(array_filter(array_map('trim', array_filter((array)($_POST['youtube_extra'] ?? []), 'is_string')), 'strlen'));
        if ($youtube === '' && $ytExtras) {
            $youtube = array_shift($ytExtras);
        }
    }
    $drive = trim((string)($_POST['drive_url'] ?? ($live['drive_url'] ?? ''))); // 統合 ON のときは送られてこないので、今の値を使う
    $ytTitle = trim((string)($_POST['yt_title'] ?? ($live['yt_title'] ?? '')));

    // ---- 他のライブに統合（管理者のみ。統合先の日程・バンドを消すことがあるので） ----
    $merge = !$isNew && !empty($_POST['merge']);
    if ($merge && !is_admin()) {
        // ボタンは管理者にしか出さないが、リクエストを自作すれば送れてしまうのでサーバーでも止める
        error_page(403, '統合は管理者のみできます');
    }
    if ($merge) {
        // フォームの値は書き換えられる可能性があるので、本当に存在するライブか DB で確認する
        $mergeIdIn = (string)($_POST['merge_live_id'] ?? '');
        $st = $pdo->prepare("SELECT l.live_id, l.fiscal_year, l.name,
                GROUP_CONCAT(d.label ORDER BY d.label SEPARATOR '・') AS labels
            FROM live l LEFT JOIN live_day d ON d.live_id = l.live_id
            WHERE l.live_id = ? GROUP BY l.live_id, l.fiscal_year, l.name");
        $st->execute([ctype_digit($mergeIdIn) ? (int)$mergeIdIn : 0]);
        $mergeLive = $st->fetch() ?: null;
        if ($mergeLive === null || (int)$mergeLive['live_id'] === $liveId) {
            $errors[] = '統合先のライブを選んでください';
            $mergeLive = null;
        }
    } else {
        if ($name === '' || mb_strlen($name) > 50) {
            $errors[] = 'ライブ名は1〜50文字で入力してください';
        }
        if (mb_strlen($ytTitle) > 50) {
            $errors[] = '動画タイトルの先頭は50文字以内で入力してください';
        }
        // 空欄はOK（リンクなし）。入れたなら YouTube の https のリンクだけ受け付ける
        if (array_filter([$youtube, ...$ytExtras], static fn($u) => $u !== '' && (!youtube_url_valid($u) || strlen($u) > 500))) {
            $errors[] = 'YouTube のリンクは https://www.youtube.com/… か https://youtu.be/… の形で入力してください';
        }
        if (count($ytExtras) > 9) {
            $errors[] = 'YouTube のリンクは10本までです';
        }
        // ドライブはフォルダのリンクだけ受け付ける（ファイルのリンクを貼るのはバンド編集）
        if ($drive !== '' && drive_folder_id($drive) === null) {
            $errors[] = 'ドライブのリンクは https://drive.google.com/drive/folders/… の形（フォルダの共有リンク）で入力してください';
        }
    }

    $dayInputs = [];
    foreach ($days as $d) {
        [$in, $dayErrors] = read_day_input($_POST['d'][$d['live_day_id']] ?? [], $venues, $dayLabels, (int)$d['band_count']);
        $errors = array_merge($errors, $dayErrors);
        $dayInputs[(int)$d['live_day_id']] = $in;
    }

    // 追加する日程: 新規ライブなら必須。既存ライブでは「この日程を追加する」にチェックしたときだけ追加する
    // （日程名は選択式で常に値が入るので、「何か入力されたか」では判定できない）
    $nd = is_array($_POST['nd'] ?? null) ? $_POST['nd'] : [];
    $wantsNewDay = $isNew || !empty($nd['add']);
    [$newDay, $newDayErrors] = read_day_input($nd, $venues, $dayLabels);
    $newDay['add'] = $wantsNewDay;
    if ($wantsNewDay) {
        $errors = array_merge($errors, $newDayErrors);
    }
    // 新規ライブの2つ目以降の日程。番号は途中で消されて飛ぶことがあるので、値だけ順に読む
    //   リクエストを自作して大量に送られても困らないよう、20 日程より多い分は読まない
    if ($isNew && is_array($_POST['xd'] ?? null)) {
        foreach (array_slice($_POST['xd'], 0, 20) as $x) {
            [$in, $xErrors] = read_day_input($x, $venues, $dayLabels);
            $errors = array_merge($errors, $xErrors);
            $extraDays[] = $in;
        }
    }

    // 日程名の重複チェック（同じライブに「1日目」が2つは保存できない）
    //   プルダウンでは入れ替えのために一時的に重複させられるので、保存のときにここで止める
    $labels = array_column($dayInputs, 'label');
    if ($wantsNewDay) {
        $labels[] = $newDay['label'];
    }
    $labels = array_merge($labels, array_column($extraDays, 'label'));
    foreach (array_count_values($labels) as $label => $count) {
        if ($count > 1) {
            $errors[] = "日程名「{$label}」が{$count}つあります。別々の日程名にしてください";
        }
    }

    // 添付画像: 削除にチェックされた分を引いて、新しく選んだ分を足して10枚まで（統合のときは触らない）
    $removeIds = [];
    $uploads = [];
    if (!$isNew && !$mergeLive) {
        $own = array_map('intval', array_column($images, 'image_id'));
        $removeIds = array_values(array_intersect($own, array_map('intval', (array)($_POST['image_remove'] ?? [])))); // 自分のライブの画像だけ
        $uploads = live_image_uploads($_FILES['images'] ?? null);
        if (count($images) - count($removeIds) + count($uploads) > LIVE_IMAGE_MAX) {
            $errors[] = '画像は ' . LIVE_IMAGE_MAX . ' 枚までです';
        }
    }

    // 年度は入力させず、日程の日付から決める（取り込みと同じ。年度の入れ間違いが起きない）
    //   一番早い日付の年度にする（日付は必須。日程が1つも無いときだけ今の年度のまま）
    $dates = array_filter(array_column($dayInputs, 'date'));
    if ($wantsNewDay && $newDay['date'] !== '') {
        $dates[] = $newDay['date'];
    }
    $dates = array_merge($dates, array_filter(array_column($extraDays, 'date')));
    $year = $dates ? (fiscal_year_from_date(min($dates)) ?? (int)$live['fiscal_year']) : (int)$live['fiscal_year'];
    if (!$mergeLive && ($year < 1990 || $year > 2100)) { // live.fiscal_year の CHECK 制約と同じ範囲
        $errors[] = '日付の年が範囲外です（年度は日付から自動で決まります）';
    }

    // ---- 統合先に同じ日程名があり、両方にバンドがいる日程（$bandPairs）は、バンドごとに扱いを選ばせる ----
    //   1回目の「保存」では統合せず、下に選択欄を出して画面に戻す。選んでもう一度「保存」で統合する。
    //   扱い（bp[統合元の band_id]）: keep = 別のバンドとして統合先の日程に追加 / drop = 捨てる / m:ID = 統合先のバンド ID にまとめる
    $bandPairs = [];    // 日程名 => ['source_day', 'target_day', 'source' => バンドの行..., 'target' => バンドの行...]
    $bandChoice = [];   // 統合元の band_id => 扱い（画面の初期値・統合に使う値）
    $bandReady = false; // 全部の扱いが送られてきた = 統合してよい
    if (!$errors && $mergeLive !== null) {
        $targetId = (int)$mergeLive['live_id'];
        $bandsOf = $pdo->prepare('SELECT band_id, name, play_order FROM band WHERE live_day_id = ? ORDER BY play_order');
        $findSame = $pdo->prepare('SELECT live_day_id FROM live_day WHERE live_id = ? AND label = ?');
        foreach ($dayInputs as $id => $in) {
            $findSame->execute([$targetId, $in['label']]);
            $sameId = $findSame->fetchColumn();
            if ($sameId === false) {
                continue;
            }
            $bandsOf->execute([$id]);
            $source = $bandsOf->fetchAll();
            $bandsOf->execute([(int)$sameId]);
            $target = $bandsOf->fetchAll();
            if ($source && $target) {
                $bandPairs[$in['label']] = ['source_day' => $id, 'target_day' => (int)$sameId, 'source' => $source, 'target' => $target];
            }
        }
        // 前の画面で選んだ扱い。統合先のライブを変えていたら（bp_for が違う）使わない
        $posted = (int)($_POST['bp_for'] ?? 0) === $targetId && is_array($_POST['bp'] ?? null) ? $_POST['bp'] : [];
        $bandReady = true;
        foreach ($bandPairs as $pair) {
            $targetIds = array_map(static fn($b) => (int)$b['band_id'], $pair['target']);
            foreach ($pair['source'] as $b) {
                $sid = (int)$b['band_id'];
                $p = $posted[$sid] ?? null;
                // 送られてきた値は、この日程の統合先のバンドだけ受け付ける（ほかのライブのバンドにまとめさせない）
                $valid = is_string($p) && ($p === 'keep' || $p === 'drop'
                    || (str_starts_with($p, 'm:') && in_array((int)substr($p, 2), $targetIds, true)));
                if ($valid) {
                    $bandChoice[$sid] = $p;
                    continue;
                }
                $bandReady = false;
                // 初期値: 統合先に同じ名前のバンド（括弧・全角半角などの違いは無視）があれば「まとめる」、無ければ「残す」
                $bandChoice[$sid] = 'keep';
                foreach ($pair['target'] as $t) {
                    if (band_key($t['name']) === band_key($b['name'])) {
                        $bandChoice[$sid] = 'm:' . (int)$t['band_id'];
                        break;
                    }
                }
            }
        }
    }

    if (!$errors && $mergeLive !== null && !$bandReady) {
        // 1回目: 統合しないで、バンドごとの選択欄を出す（下の「入力値で表示し直す」で画面に戻る）
    } elseif (!$errors && $mergeLive !== null) {
        // ---- 統合: このライブの日程を全部、統合先のライブへ移す ----
        $pdo->beginTransaction();
        try {
            // 変更前の統合元・統合先のライブ全体を履歴に残す（統合先のバンドにも曲などが足されるので両方）
            $op = change_begin($pdo, 'live_merge', '「' . $live['fiscal_year'] . '年度 ' . $live['name'] . '」を「' . $mergeLive['fiscal_year'] . '年度 ' . $mergeLive['name'] . '」に統合', $targetId);
            change_capture_live($pdo, $op, $liveId);
            change_capture_live($pdo, $op, $targetId);
            // バンドごとに選んだ日程: 統合先の日程を残し、統合元のバンドを1組ずつ処理して、統合元の日程を消す
            //   統合先の日程の日付・会場などはそのまま（統合元の日程の入力は使わない）
            $deleteDay = $pdo->prepare('DELETE FROM live_day WHERE live_day_id = ?');
            $moveBand = $pdo->prepare('UPDATE band SET live_day_id = ?, play_order = ? WHERE band_id = ?');
            $handled = []; // 処理済みの統合元の日程 ID（下でもう移さない）
            foreach ($bandPairs as $pair) {
                $td = $pair['target_day'];
                foreach ($pair['source'] as $b) { // 出演順に処理するので、「残す」バンドは統合先の最後に出演順のまま並ぶ
                    $sid = (int)$b['band_id'];
                    $choice = $bandChoice[$sid];
                    if ($choice === 'drop') {
                        delete_band($pdo, $sid);
                    } elseif ($choice === 'keep') {
                        $moveBand->execute([$td, next_play_order($pdo, $td), $sid]);
                    } else {
                        merge_band_into($pdo, $sid, (int)substr($choice, 2));
                    }
                }
                renumber_bands($pdo, $td);
                sync_day_total_bands($pdo, $td);
                $deleteDay->execute([$pair['source_day']]); // 残った休憩なども一緒に消える
                $handled[$pair['source_day']] = true;
            }

            // それ以外で統合先に同じ日程名がある日程
            //   統合先にバンドがいない → 統合先の日程を消して、こちらの日程で置き換える
            //   こちらにバンドがいない → 統合先の日程を残し、こちらの日程を消す（統合先のバンドを消さない）
            //   delete_live_day() は「日程が0になったライブも消す」ので、統合先が消えないようにここでは直接 DELETE する
            $countBands = $pdo->prepare('SELECT COUNT(*) FROM band WHERE live_day_id = ?');
            $sameTargetDay = static function (string $label) use ($findSame, $targetId) {
                $findSame->execute([$targetId, $label]);
                $id = $findSame->fetchColumn();
                return $id === false ? null : (int)$id;
            };
            $hasBands = static function (int $dayId) use ($countBands): bool {
                $countBands->execute([$dayId]);
                return (int)$countBands->fetchColumn() > 0;
            };
            $move = $pdo->prepare('UPDATE live_day SET label = ?, held_on = ?, venue_id = ?, note = ?, total_bands = ?, live_id = ? WHERE live_day_id = ?');
            foreach ($dayInputs as $id => $in) {
                if (isset($handled[$id])) {
                    continue;
                }
                $sameId = $sameTargetDay($in['label']);
                if ($sameId !== null && $hasBands($sameId)) {
                    $deleteDay->execute([$id]);
                    continue;
                }
                if ($sameId !== null) {
                    $deleteDay->execute([$sameId]);
                }
                $move->execute([...day_params($pdo, $in), $targetId, $id]);
            }
            // 新しく追加する日程（バンドはいない）。統合先に同じ日程名があれば、統合先の日程を残す
            if ($wantsNewDay && $sameTargetDay($newDay['label']) === null) {
                $pdo->prepare('INSERT INTO live_day (label, held_on, venue_id, note, total_bands, live_id) VALUES (?, ?, ?, ?, ?, ?)')
                    ->execute([...day_params($pdo, $newDay), $targetId]);
                change_created($pdo, $op, 'day', (int)$pdo->lastInsertId());
            }
            // 元のライブの画像は統合先へ移す（統合先が10枚になったら、入りきらない分は消す）
            $moveFiles = [];
            change_capture_files($pdo, $op, 'live', $liveId); // 移す分も入りきらない分も、戻せるように残す
            $room = LIVE_IMAGE_MAX - (int)$pdo->query('SELECT COUNT(*) FROM live_image WHERE live_id = ' . $targetId)->fetchColumn();
            foreach (live_images($pdo, [$liveId])[$liveId] ?? [] as $im) {
                if ($room-- > 0) {
                    $pdo->prepare('UPDATE live_image SET live_id = ? WHERE image_id = ?')->execute([$targetId, $im['image_id']]);
                } else {
                    $moveFiles[] = $im['file_name'];
                }
            }
            // 日程が全部いなくなった元のライブを消す
            $pdo->prepare('DELETE FROM live WHERE live_id = ? AND NOT EXISTS (SELECT 1 FROM live_day WHERE live_id = ?)')
                ->execute([$liveId, $liveId]);
            $pdo->commit();
            array_map('live_image_trash', $moveFiles);
            flash('「' . $mergeLive['fiscal_year'] . '年度 ' . $mergeLive['name'] . '」に統合しました');
            redirect('live?id=' . $targetId);
        } catch (Throwable $e) { // バンドの統合（merge_band_into）の RuntimeException でも、途中までの変更を戻す
            $pdo->rollBack();
            if (!$e instanceof PDOException || $e->getCode() !== '23000') {
                throw $e;
            }
            // 移す日程どうしで日程名がかぶっている（例: 2つとも「1日目」）
            $errors[] = 'このライブの日程どうしで日程名が重複しています。別々の日程名にしてください';
        }
    } elseif (!$errors) {
        if ($ytExtras) {
            youtube_titles_fetch($pdo, [$youtube, ...$ytExtras]); // 一覧に出すタイトル（通信なので、トランザクションの前に）
        }
        $pdo->beginTransaction();
        $newFiles = []; // この保存で作った画像ファイル（失敗したら消す）
        try {
            // 変更履歴: 編集ならライブの行と日程の変更前を残す。新しいライブ・日程は「作った」ことを残す
            $op = change_begin($pdo, $isNew ? 'live_add' : 'live_edit', $year . '年度 ' . $name . ($isNew ? ' を追加' : ' のライブ情報・日程'), $isNew ? null : $liveId);
            if ($isNew) {
                $pdo->prepare('INSERT INTO live (fiscal_year, name, youtube_url, drive_url, yt_title) VALUES (?, ?, ?, ?, ?)')
                    ->execute([$year, $name, $youtube !== '' ? $youtube : null, $drive !== '' ? $drive : null, $ytTitle !== '' ? $ytTitle : null]);
                $liveId = (int)$pdo->lastInsertId();
                change_created($pdo, $op, 'live', $liveId);
                change_set_summary($pdo, $op, $year . '年度 ' . $name . ' を追加', $liveId);
            } else {
                change_capture($pdo, $op, 'live', $liveId);
                foreach (array_keys($dayInputs) as $id) {
                    change_capture($pdo, $op, 'day', (int)$id);
                }
                $pdo->prepare('UPDATE live SET fiscal_year = ?, name = ?, youtube_url = ?, drive_url = ?, yt_title = ? WHERE live_id = ?')
                    ->execute([$year, $name, $youtube !== '' ? $youtube : null, $drive !== '' ? $drive : null, $ytTitle !== '' ? $ytTitle : null, $liveId]);
            }
            $pdo->prepare('DELETE FROM live_video WHERE live_id = ?')->execute([$liveId]);
            $addVideo = $pdo->prepare('INSERT INTO live_video (live_id, sort_order, url) VALUES (?, ?, ?)');
            foreach ($ytExtras as $i => $u) {
                $addVideo->execute([$liveId, $i + 1, $u]);
            }
            // 「1日目 ⇄ 2日目」の入れ替えは、1行ずつ UPDATE すると途中で UNIQUE(live_id, label) にぶつかる
            //   → いったん全部の日程名を重ならない仮の名前（#日程ID）にしてから、本当の値を入れる
            $tmp = $pdo->prepare("UPDATE live_day SET label = CONCAT('#', live_day_id) WHERE live_day_id = ?");
            foreach (array_keys($dayInputs) as $id) {
                $tmp->execute([$id]);
            }
            $update = $pdo->prepare('UPDATE live_day SET label = ?, held_on = ?, venue_id = ?, note = ?, total_bands = ? WHERE live_day_id = ?');
            $updateTori = $pdo->prepare('UPDATE live_day SET order_unset = ? WHERE live_day_id = ?'); // 「トリなし」のチェック
            foreach ($dayInputs as $id => $in) {
                $update->execute([...day_params($pdo, $in), $id]); // ...（スプレッド構文）で配列を展開して、最後に id を足す
                $updateTori->execute([$in['order_unset'] ? 1 : 0, $id]);
            }
            $insertDay = $pdo->prepare('INSERT INTO live_day (label, held_on, venue_id, note, total_bands, live_id) VALUES (?, ?, ?, ?, ?, ?)');
            foreach ($wantsNewDay ? [$newDay, ...$extraDays] : [] as $in) {
                $insertDay->execute([...day_params($pdo, $in), $liveId]);
                if (!$isNew) {
                    change_created($pdo, $op, 'day', (int)$pdo->lastInsertId()); // 新しいライブなら、ライブを消せば日程も消える
                }
            }
            // 添付画像: 削除 → 追加（コミット前に失敗したら、作ったファイルを catch で消す）
            $removeFiles = [];
            $mine = array_values(array_intersect($removeIds, array_map('intval', array_column($images, 'image_id'))));
            if ($mine) {
                change_master_begin($pdo, 'img_live', $year . '年度 ' . $name . ' の画像を削除', $mine);
            }
            foreach ($removeIds as $rid) {
                foreach ($images as $im) {
                    if ((int)$im['image_id'] === $rid) {
                        $removeFiles[] = $im['file_name'];
                    }
                }
                $pdo->prepare('DELETE FROM live_image WHERE image_id = ? AND live_id = ?')->execute([$rid, $liveId]);
            }
            $order = (int)$pdo->query('SELECT COALESCE(MAX(sort_order), 0) FROM live_image WHERE live_id = ' . $liveId)->fetchColumn();
            foreach ($uploads as $up) {
                $saved = live_image_store($up);
                $newFiles[] = $saved['file_name'];
                $pdo->prepare('INSERT INTO live_image (live_id, file_name, taken_at, sort_order) VALUES (?, ?, ?, ?)')
                    ->execute([$liveId, $saved['file_name'], $saved['taken_at'], ++$order]);
            }
            $pdo->commit();
            array_map('live_image_trash', $removeFiles);
            // 意図的な口調。直さない（ui-wording の対象外）
            flash($isNew ? 'ライブを追加しました。次は「＋ バンドを追加」から出演バンドを入れよう' : 'ライブ情報を更新しました');
            // プレイリストのリンクを新しく貼った（変えた）ら、そのまま動画をバンドに割り当てる画面へ
            //   バンドがまだいない（新規ライブ）なら割り当てる先がないので、いつもどおりライブページへ
            $added = array_diff(array_filter([$youtube, ...$ytExtras]), [(string)$live['youtube_url'], ...$savedExtras]);
            if (!$isNew && array_filter(array_map('youtube_playlist_id', $added)) && $days) {
                redirect('live_youtube?id=' . $liveId);
            }
            // ドライブのフォルダも同じ。新しく貼った（変えた）ら、そのままドライブのファイルの割り当て画面へ
            if (!$isNew && $drive !== (string)($live['drive_url'] ?? '') && $drive !== '' && $days) {
                redirect('live_drive?id=' . $liveId);
            }
            redirect('live?id=' . $liveId);
        } catch (RuntimeException $e) { // 画像のエラー（形式・大きさなど）
            $pdo->rollBack();
            array_map('live_image_unlink', $newFiles);
            $errors[] = $e->getMessage();
        } catch (PDOException $e) {
            $pdo->rollBack();
            array_map('live_image_unlink', $newFiles);
            if ($isNew) {
                $liveId = 0; // ロールバックで INSERT は取り消されているので、新規モードに戻す
            }
            // 23000 = 一意制約違反（UNIQUE）。「同じ年度に同じ名前のライブ」「同じライブに同じ日程名」が既にある
            // → DB の制約にチェックを任せて、引っかかったらメッセージにする
            if ($e->getCode() !== '23000') {
                throw $e;
            }
            $errors[] = '同じ年度・名前のライブ、または同じ日程名がすでにあります';
        }
    }
    // エラー時は入力値で表示し直す
    $live = array_merge($live, ['fiscal_year' => $year, 'name' => $name, 'youtube_url' => $youtube, 'drive_url' => $drive, 'yt_title' => $ytTitle]);
    foreach ($days as &$d) {
        $in = $dayInputs[(int)$d['live_day_id']];
        $d = array_merge($d, ['label' => $in['label'], 'label_sel' => $in['label_sel'], 'label_new' => $in['label_new'], 'held_on' => $in['date'], 'venue_name' => $in['venue'], 'venue_sel' => $in['venue_sel'], 'venue_new' => $in['venue_new'],
            'note' => $in['note'], 'total_bands' => $in['total'], 'order_unset' => $in['order_unset']]);
    }
    unset($d);
}

$canMerge = !$isNew && is_admin(); // 「他のライブに統合」ボタンは管理者だけに出す
$merging = $canMerge && is_post() && !empty($_POST['merge']); // エラーで戻ったときもトグル ON のまま見せる
if ($canMerge) {
    $lives = lives_with_labels($pdo); // 統合先のポップアップ用
    $excludeLiveId = $liveId;         // 自分自身には統合させない
}
if ($isNew) {
    // 新規追加は「新規追加」ページの1タブとして見せる（見出しとタブは共通パーツ）
    render_header('新規追加', 'import');
    $addTab = 'live';
    require __DIR__ . '/partials/add_tabs.php';
} else {
    render_header('ライブを編集', 'lives'); ?>
    <nav class="crumbs"><a href="live?id=<?= $liveId ?>"><?= h($live['name']) ?></a><span>/</span>編集</nav>
    <h1 class="display display--sm">ライブを編集</h1>
<?php } ?>
<?php foreach ($errors as $e): ?><div class="flash flash--error"><?= h($e) ?></div><?php endforeach; ?>

<?php
// フォームで送られた動画のタイトルの先頭（「9月 バンド名」の「9月」）。空ならライブ名から決まる（lib/youtube.php の live_yt_title）。統合 ON のときは隠す
$ytTitleField = '<label class="field field--wide"' . ($canMerge ? ' data-merge-hide' . ($merging ? ' hidden' : '') : '') . '><span>動画タイトルの先頭（任意）</span>'
    . '<input autocomplete="off" name="yt_title" value="' . h((string)($live['yt_title'] ?? '')) . '" maxlength="50" placeholder="' . h($live['name'] !== '' ? live_yt_title(null, $live['name']) : '例: 9月') . '"'
    . ($merging ? ' disabled' : '') . '></label>';
// YouTube の欄。＋ で下に欄を足す（app_ui.js の data-yt-add）。空欄のまま保存すると消える
$ytFields = static function (bool $off) use ($live, $ytExtras): string {
    $input = static fn(string $name, ?string $value, string $extra = '') => '<input autocomplete="off" type="url" name="' . $name . '" value="' . h($value) . '" maxlength="500" inputmode="url" aria-label="YouTube のリンク"'
        . $extra . ($off ? ' disabled' : '') . '>';
    $html = '<div class="yt-urls" data-yt-urls>' . $input('youtube_url', $live['youtube_url'], ' placeholder="https://www.youtube.com/playlist?list=…"')
        . '<button type="button" class="btn btn--ghost btn--sm" data-yt-add aria-label="リンクを追加" title="リンクを追加"' . (count($ytExtras) >= 9 ? ' hidden' : '') . '>' . icon('add') . '</button>';
    foreach ($ytExtras as $u) {
        $html .= $input('youtube_extra[]', $u);
    }
    return $html . '</div>';
};
?>
<form method="post" enctype="multipart/form-data" class="card form-card" id="live-form" data-same-year<?= unsaved_attr() ?>><!-- 日付の年を変えると、ほかの日程の年もそろう（assets/app_import.js の setupSameYear） -->
    <?= csrf_field() ?>
    <input type="hidden" name="live_id" value="<?= $liveId ?>">
    <?php if (!$canMerge): ?>
        <div class="form-grid">
            <label class="field field--wide"><span>ライブ名</span><input autocomplete="off" name="name" value="<?= h($live['name']) ?>" maxlength="50" placeholder="例: 9月ライブ" required></label>
            <div class="field field--wide"><span>YouTubeプレイリストのリンク（任意）</span><?= $ytFields(false) ?></div>
            <?php if ($savedPlaylist): ?><p class="field--wide yt-assign"><a class="btn btn--ghost btn--sm" href="live_youtube?id=<?= $liveId ?>"><?= youtube_icon() ?> プレイリストの動画をバンドに割り当てる</a></p><?php endif; ?>
            <label class="field field--wide"><span>ドライブのフォルダ（任意）</span><input autocomplete="off" type="url" name="drive_url" value="<?= h($live['drive_url'] ?? '') ?>" maxlength="500" placeholder="https://drive.google.com/drive/folders/…" inputmode="url"></label>
            <?php if ($savedFolder): ?><p class="field--wide yt-assign"><a class="btn btn--ghost btn--sm" href="live_drive?id=<?= $liveId ?>"><?= drive_icon() ?> ファイルをバンドに割り当て</a></p><?php endif; ?>
            <?= $ytTitleField ?>
            <?php if (!$isNew): ?><?= live_image_field($images) ?><?php endif; ?>
        </div>
    <?php else: ?>
        <!-- 取り込み画面と同じ「統合」トグル（assets/app_import.js の setupMergeToggle / setupLiveEditMerge）
             ON: 年度・ライブ名の欄を隠して disabled（送信されない）にし、統合先のライブを選ばせる -->
        <?php require __DIR__ . '/partials/live_picker.php'; ?>
        <div class="form-grid" data-live-merge>
            <div class="field field--wide" data-merge data-year="<?= (int)$live['fiscal_year'] ?>">
                <span class="live-name-head">ライブ名
                    <button type="button" class="merge-toggle" aria-pressed="<?= $merging ? 'true' : 'false' ?>" data-merge-toggle><?= icon('merge') ?> 他のライブに統合</button>
                </span>
                <input autocomplete="off" name="name" value="<?= h($live['name']) ?>" maxlength="50" placeholder="例: 9月ライブ" required data-live-name<?= $merging ? ' hidden disabled' : '' ?>>
                <!-- disabled の欄は送信されない → OFF のときは merge / merge_live_id を送らない -->
                <input type="hidden" name="merge" value="1" data-merge-flag<?= $merging ? '' : ' disabled' ?>>
                <input type="hidden" name="merge_live_id" value="<?= $mergeLive ? (int)$mergeLive['live_id'] : '' ?>" data-live-id<?= $merging ? '' : ' disabled' ?>>
                <div class="live-pick" data-live-pick-wrap<?= $merging ? '' : ' hidden' ?>>
                    <button type="button" class="live-pick__btn" aria-haspopup="listbox" aria-expanded="false" data-live-pick
                        data-year="<?= $mergeLive ? (int)$mergeLive['fiscal_year'] : '' ?>" data-labels="<?= $mergeLive ? h($mergeLive['labels']) : '' ?>"
                        data-name="<?= $mergeLive ? h($mergeLive['name']) : '' ?>">
                        <span data-live-pick-text<?= $mergeLive ? '' : ' class="is-placeholder"' ?>><?= $mergeLive ? h($mergeLive['fiscal_year'] . '年度 ' . $mergeLive['name']) : 'ライブを選択' ?></span>
                        <?= icon('expand_more') ?>
                    </button>
                </div>
                <small class="merge-note" data-merge-note></small>
            </div>
            <!-- 統合するとこのライブは消えるので、統合 ON のときは隠す（data-merge-hide） -->
            <div class="field field--wide" data-merge-hide<?= $merging ? ' hidden' : '' ?>><span>YouTubeプレイリストのリンク（任意）</span><?= $ytFields($merging) ?></div>
            <?php if ($savedPlaylist): ?><p class="field--wide yt-assign" data-merge-hide<?= $merging ? ' hidden' : '' ?>><a class="btn btn--ghost btn--sm" href="live_youtube?id=<?= $liveId ?>"><?= youtube_icon() ?> プレイリストの動画をバンドに割り当てる</a></p><?php endif; ?>
            <label class="field field--wide" data-merge-hide<?= $merging ? ' hidden' : '' ?>><span>ドライブのフォルダ（任意）</span><input autocomplete="off" type="url" name="drive_url" value="<?= h($live['drive_url'] ?? '') ?>" maxlength="500" placeholder="https://drive.google.com/drive/folders/…" inputmode="url"<?= $merging ? ' disabled' : '' ?>></label>
            <?php if ($savedFolder): ?><p class="field--wide yt-assign" data-merge-hide<?= $merging ? ' hidden' : '' ?>><a class="btn btn--ghost btn--sm" href="live_drive?id=<?= $liveId ?>"><?= drive_icon() ?> ファイルをバンドに割り当て</a></p><?php endif; ?>
            <?= $ytTitleField ?>
            <?= live_image_field($images, $merging) ?>
        </div>
        <?php if ($bandPairs): ?>
            <!-- 統合先にも同じ日程名があり、両方にバンドがいる日程: バンドごとに扱いを選んでから、もう一度「保存する」 -->
            <div class="flash flash--warn">
                統合先にも同じ日程があります。このライブのバンドを1組ずつ、どうするか選んでから、もう一度「保存する」を押してください。
                統合先の日程の日付・会場などはそのまま使います。
            </div>
            <input type="hidden" name="bp_for" value="<?= (int)$mergeLive['live_id'] ?>">
            <?php foreach ($bandPairs as $label => $pair): ?>
                <h2 class="section-title"><?= h($label) ?>のバンド</h2>
                <p class="muted small">統合先の「<?= h($label) ?>」: <?= h(implode(' / ', array_column($pair['target'], 'name'))) ?></p>
                <div class="table-scroll">
                    <table class="table">
                        <thead><tr><th>順</th><th>このライブのバンド</th><th>どうする</th></tr></thead>
                        <tbody>
                        <?php foreach ($pair['source'] as $b): $sid = (int)$b['band_id']; $c = $bandChoice[$sid] ?? 'keep'; ?>
                            <tr>
                                <td class="num"><?= (int)$b['play_order'] ?></td>
                                <td class="strong"><?= h($b['name']) ?></td>
                                <td>
                                    <select name="bp[<?= $sid ?>]" aria-label="「<?= h($b['name']) ?>」をどうするか">
                                        <option value="keep"<?= $c === 'keep' ? ' selected' : '' ?>>残す（別のバンドとして統合先に追加）</option>
                                        <optgroup label="統合する（統合先のこのバンドにまとめる）">
                                            <?php foreach ($pair['target'] as $t): $v = 'm:' . (int)$t['band_id']; ?>
                                                <option value="<?= $v ?>"<?= $c === $v ? ' selected' : '' ?>>統合 → <?= (int)$t['play_order'] ?>. <?= h($t['name']) ?></option>
                                            <?php endforeach; ?>
                                        </optgroup>
                                        <option value="drop"<?= $c === 'drop' ? ' selected' : '' ?>>捨てる（このバンドを消す）</option>
                                    </select>
                                </td>
                            </tr>
                        <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
            <?php endforeach; ?>
            <p class="muted small">「統合する」: 統合先の内容を優先し、空いているところ（曲数・時刻・メモ・YouTube など）だけこのバンドの内容で埋めます。メンバーは両方を合わせ、セットリストは統合先に無いときだけ持っていきます。</p>
        <?php endif; ?>
    <?php endif; ?>

    <?php foreach ($days as $d): $id = (int)$d['live_day_id']; ?>
        <h2 class="section-title"><?= h($d['label'] ?: '日程') ?></h2>
        <div class="form-grid">
            <?= day_label_field("d[$id]", $d['label_sel'] ?? (string)$d['label'], $d['label_new'] ?? '', $dayLabels) ?>
            <label class="field"><span>日付</span><input type="date" name="d[<?= $id ?>][held_on]" value="<?= h($d['held_on']) ?>" required></label>
            <?= venue_field("d[$id]", $d['venue_sel'] ?? (string)$d['venue_id'], $d['venue_new'] ?? '', $venues) ?>
            <?= total_bands_field("d[$id]", (string)$d['total_bands'], (int)$d['band_count']) ?>
            <label class="field field--wide"><span>メモ</span><input autocomplete="off" name="d[<?= $id ?>][note]" value="<?= h($d['note']) ?>"></label>
        </div>
        <label class="new-day-toggle"><input type="checkbox" name="d[<?= $id ?>][order_unset]" value="1"<?= !empty($d['order_unset']) ? ' checked' : '' ?>> トリなし</label>
        <p class="day-actions">
            <a class="btn btn--ghost btn--sm" href="band_edit?day=<?= $id ?>">＋ この日程にバンドを追加</a>
            <a class="btn btn--ghost btn--sm" href="import?day=<?= $id ?>"><?= icon('group_add') ?> 名簿・タイムテーブルを追加</a>
            <?php if (is_admin()): ?>
                <!-- form の中に form は入れられない（HTML のルール）ので、削除フォームは下の </form> の外に置き、
                     form="del-day-ID" 属性でボタンとつなぐ -->
                <button class="btn btn--ghost btn--danger btn--sm" type="submit" form="del-day-<?= $id ?>">この日程を削除</button>
            <?php endif; ?>
        </p>
    <?php endforeach; ?>

    <!-- 追加する日程。新規ライブでは最初の日程（必須）。
         既存ライブでは「＋ 日程を追加」のチェックボックスだけ見せ、チェックすると入力欄が開く（assets/app_import.js の setupNewDayToggle） -->
    <?php if ($isNew): ?>
        <h2 class="section-title">日程</h2>
    <?php else: ?>
        <label class="new-day-toggle"><input type="checkbox" name="nd[add]" value="1" data-new-day-add<?= $newDay['add'] ? ' checked' : '' ?>> ＋ 日程を追加</label>
    <?php endif; ?>
    <div class="form-grid" data-new-day-fields<?= !$isNew && !$newDay['add'] ? ' hidden' : '' ?>>
        <?= day_label_field('nd', $newDay['label_sel'], $newDay['label_new'], $dayLabels, ' data-new-day') ?>
        <label class="field"><span>日付</span><input type="date" name="nd[held_on]" value="<?= h($newDay['date']) ?>"<?= $isNew || $newDay['add'] ? ' required' : '' ?>></label>
        <?= venue_field('nd', $newDay['venue_sel'], $newDay['venue_new'], $venues) ?>
        <?= total_bands_field('nd', $newDay['total'], 0) ?>
        <label class="field field--wide"><span>メモ</span><input autocomplete="off" name="nd[note]" value="<?= h($newDay['note']) ?>"></label>
    </div>
    <?php if ($isNew): ?>
        <!-- 2つ目以降の日程。「＋ 日程を追加」で <template> を複製して増やす（assets/app_import.js の setupExtraDays） -->
        <div data-extra-days><?php foreach ($extraDays as $i => $x) echo extra_day_block((string)$i, $x, $venues, $dayLabels); ?></div>
        <template id="extra-day-tpl"><?= extra_day_block('__i__', ['label_sel' => '', 'label_new' => '', 'date' => '', 'venue_sel' => '', 'venue_new' => '', 'note' => '', 'total' => ''], $venues, $dayLabels) ?></template>
        <p class="day-actions"><button type="button" class="btn btn--ghost btn--sm" data-extra-day-add>＋ 日程を追加</button></p>
    <?php endif; ?>

    <div class="form-actions">
        <?php if (!$isNew): ?><a class="btn btn--ghost" href="live?id=<?= $liveId ?>">キャンセル</a><?php endif; ?>
        <button class="btn btn--primary" type="submit"><?= $isNew ? '追加する' : '保存する' ?></button>
    </div>
</form>
<?php if (is_admin()): foreach ($days as $d): ?>
    <form method="post" action="live_delete" id="del-day-<?= (int)$d['live_day_id'] ?>" hidden data-dirty-check="live-form" data-confirm="<?= h($d['label'] . ' のデータを削除します。元に戻せません。よろしいですか？') ?>">
        <?= csrf_field() ?>
        <input type="hidden" name="live_day_id" value="<?= (int)$d['live_day_id'] ?>">
    </form>
<?php endforeach; endif; ?>
<?php render_footer();
