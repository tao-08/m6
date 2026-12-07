<?php
/**
 * アーティストの名前・ふりがな・別称を1項目ずつ保存する（admin_artists.php の自動保存 = action=artist_save から呼ぶ）
 *
 *   artist_edit_field($pdo, 12, 'name', 'ヨルシカ')
 *   field: name（1〜100文字・他のアーティストと同じ名前は不可）/ name_kana（空なら NULL）/ aliases（「、」「,」「，」区切り。この欄の中身で別称をまるごと置き換える）
 *   保存できなかったら、画面に出せる固定の文で InvalidArgumentException を投げる（何も書き換えない）
 *
 *   なぜ「1項目ずつ」か: 名前だけ直したのに、ふりがなまで古い値で上書きしてしまう事故を防ぐため。呼ぶ側（admin_artists.php）が、DB と違う項目だけを渡す
 */
declare(strict_types=1);
require_once __DIR__ . '/albums.php'; // album_match_key（別称の表記ゆれ判定）
require_once __DIR__ . '/history.php'; // 変更履歴（lib/history_master.php）

/** 画面の入力欄の別称（「、」区切り）を、保存する形（表記ゆれを除いた配列）にする。記号だけ・長すぎる別称は例外 */
function artist_alias_list(string $value): array
{
    $list = [];
    foreach (preg_split('/[、,，]/u', $value) ?: [] as $alias) {
        $alias = trim($alias);
        if ($alias === '') {
            continue;
        }
        if (mb_strlen($alias) > 255 || album_match_key($alias) === '') { // 記号だけの別称は、マイアルバムと突き合わせても当たらない
            throw new InvalidArgumentException('別称は記号だけにせず、255文字以内にしてください');
        }
        $list[album_match_key($alias)] ??= $alias; // 表記ゆれ（大文字小文字・全角半角）で同じものは先に書いた方だけ残す
    }
    return array_values($list);
}

/** @throws InvalidArgumentException 保存できないとき（メッセージは画面に出せる文） */
function artist_edit_field(PDO $pdo, int $artistId, string $field, string $value): void
{
    $value = trim($value);
    $st = $pdo->prepare('SELECT name, name_kana FROM artist WHERE artist_id = ?');
    $st->execute([$artistId]);
    $row = $st->fetch();
    if (!$row) {
        throw new InvalidArgumentException('アーティストが見つかりません');
    }
    $current = (string)$row['name'];

    if ($field === 'name') {
        // ---- 名前: 1〜100文字。artist.name は UNIQUE なので、ほかのアーティストと同じ名前は不可（まとめるなら「統合」） ----
        if ($value === '' || mb_strlen($value) > 100) {
            throw new InvalidArgumentException('アーティスト名は1〜100文字で入力してください');
        }
        $dup = $pdo->prepare('SELECT 1 FROM artist WHERE name = ? AND artist_id <> ?');
        $dup->execute([$value, $artistId]);
        if ($dup->fetchColumn()) {
            throw new InvalidArgumentException("「{$value}」というアーティストはすでにあります（まとめるときは「統合」を使ってください）");
        }
        if ($value !== $current) {
            change_master_begin($pdo, 'artist', "アーティスト「{$current}」を「{$value}」に変更", [$artistId], false, true);
        }
        $pdo->prepare('UPDATE artist SET name = ? WHERE artist_id = ?')->execute([$value, $artistId]);
        return;
    }

    if ($field === 'name_kana') {
        // ---- ふりがな: 空なら NULL（artist.php・member_edit.php と同じ） ----
        if (mb_strlen($value) > 100) {
            throw new InvalidArgumentException('ふりがなは100文字以内にしてください');
        }
        if ((string)$row['name_kana'] !== $value) {
            change_master_begin($pdo, 'artist', "アーティスト「{$current}」のふりがなを変更", [$artistId], false, true);
        }
        $pdo->prepare('UPDATE artist SET name_kana = ? WHERE artist_id = ?')->execute([$value !== '' ? $value : null, $artistId]);
        return;
    }

    if ($field === 'aliases') {
        // ---- 別称: 「、」「,」「，」で区切って複数。空欄ならすべて外す ----
        $list = artist_alias_list($value);
        // 本名・ほかのアーティストの名前や別称と同じ別称は付けない（どのアーティストか分からなくなる。artist.php の alias_add と同じ決まり）
        $own = $pdo->prepare('SELECT a.artist_id, a.name FROM artist a WHERE a.name = ?
            UNION SELECT a.artist_id, a.name FROM artist_alias al JOIN artist a ON a.artist_id = al.artist_id WHERE al.name = ? LIMIT 1');
        foreach ($list as $alias) {
            $own->execute([$alias, $alias]);
            $owner = $own->fetch();
            if ($owner && (int)$owner['artist_id'] !== $artistId) {
                throw new InvalidArgumentException("「{$alias}」はアーティスト「{$owner['name']}」の名前か別称として使われています（同じアーティストなら統合してください）");
            }
            if ($owner && $owner['name'] === $alias) { // 自分の本名と同じ別称は意味がない
                throw new InvalidArgumentException("「{$alias}」はこのアーティストの名前と同じです");
            }
        }
        $oldAliases = $pdo->prepare('SELECT name FROM artist_alias WHERE artist_id = ? ORDER BY name');
        $oldAliases->execute([$artistId]);
        $oldList = $oldAliases->fetchAll(PDO::FETCH_COLUMN);
        $newList = $list;
        sort($newList);
        if ($oldList !== $newList) {
            change_master_begin($pdo, 'artist', "アーティスト「{$current}」の別称を変更", [$artistId]);
        }
        // 全部消してから入れ直す（途中で失敗しても元に戻るようにトランザクション）。主キー name は大文字小文字を区別しないので INSERT IGNORE
        $pdo->beginTransaction();
        try {
            $pdo->prepare('DELETE FROM artist_alias WHERE artist_id = ?')->execute([$artistId]);
            $ins = $pdo->prepare('INSERT IGNORE INTO artist_alias (name, artist_id) VALUES (?, ?)');
            foreach ($list as $alias) {
                $ins->execute([$alias, $artistId]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        return;
    }

    throw new InvalidArgumentException('保存する項目が不明です');
}
