<?php
/**
 * =====================================================================
 *  lib/face.php — アビーコレクション（face.php・api_face.php）の定義・検証・DB
 * =====================================================================
 *  顔は整数だけの parts で持つ。SVG や絵はブラウザから受け取らない（絵は assets/face_*.js が parts から作る）。
 *  非公開の顔（is_private = 1）は作った本人にしか返さない。取り出す SQL の条件で除く。
 * =====================================================================
 */
declare(strict_types=1);

const FACE_MAX = 100;      // 1人が保存できる数（非公開も数える）
const FACE_PER_PERSON = 10; // 1人が同じ相手（メンバーか、メンバー以外の同じ名前）に作れる数
const FACE_PAGE = 24;      // 一覧を一度に返す数
const FACE_FETCH_MAX = 30; // 一度に取り出せる数
const FACE_NAME_MAX = 20;  // メンバー以外の名前とニックネームの長さ
/* 短すぎて染め分けられない髪（assets/face_parts.js の SHORT_FRONTS・SHORT_BACKS と同じ） */
const FACE_SHORT_FRONTS = [0, 1];
const FACE_SHORT_BACKS = [0, 1, 21];
const FACE_RIMLESS = 7;    // glasses のリムレス。クリアの縁は選べず、シルバーにする
const FACE_SILVER = 6;
const FACE_CLEAR = 7;
const FACE_ACOUSTIC = 10;  // gtShape のアコースティック
const FACE_VIOLIN = 3;     // baShape のバイオリン型
// もとからフチのある形 [形 => フチの色]（送られた parts にフチの項目が無いときの初期値）
const FACE_BINDS_GT = [2 => 2, 5 => 2, 9 => 2, 10 => 3, 11 => 2, 12 => 1, 13 => 1, 17 => 1, 18 => 1, 19 => 31, 23 => 27, 24 => 2];
const FACE_BINDS_BA = [3 => 2, 12 => 1, 13 => 31];
const FACE_BIND_HEAD_ONLY_GT = [11, 13]; // そのうちヘッドだけに付く gtShape
const FACE_BIND_HEAD_CREAM_GT = [2, 5, 6, 7, 8, 11]; // 前に保存したヘッドだけのフチがクリームの gtShape。ほかは白
const FACE_WOOD_GRAINS = [2, 3, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]; // ネックにも出る木目
const FACE_BIND_HEAD_GT = [11, 12, 13, 23]; // もとからヘッドにもフチのある gtShape
// もとのインレイがドットでない形 [形 => インレイ] と、黒いインレイの gtShape（送られた parts に項目が無いときの初期値）
const FACE_INLAYS = ['gt' => [2 => 2, 4 => 0, 6 => 2, 11 => 0, 12 => 4, 13 => 5, 17 => 5, 18 => 5, 19 => 5, 23 => 4, 24 => 4], 'ba' => [3 => 0, 4 => 0, 5 => 0, 12 => 5, 13 => 5]];
const FACE_INLAY_BLACK_GT = 0;
const FACE_LID_GT = [0]; // 裏蓋（gtLid）を付け外しできる形。assets/face_parts.js の LID_GT と同じ
// f字孔を付け外しできる形と、もとからf字孔のある形（parts に項目が無いときの初期値）。assets/face_parts.js と同じにする（tests/face.php が確かめる）
const FACE_F_HOLES = ['gtShape' => [0, 1, 2, 5, 9, 12, 16, 17, 23, 24], 'baShape' => [0, 1, 8, 9]];
const FACE_F_HOLE_GT = [5, 12, 16, 17, 23, 24];
// ピックガードの大小を選べない形。値は「あり」の番号（0 は付けられない）。assets/face_parts.js の GUARD_ONLY と同じ
const FACE_GUARD_ONLY = ['gt' => [8 => 2, 10 => 2, 12 => 1, 13 => 0, 14 => 2, 15 => 2, 16 => 2, 17 => 2, 18 => 2, 19 => 2, 20 => 0, 21 => 2, 22 => 2, 23 => 1, 24 => 1], 'ba' => [0 => 2, 1 => 2, 6 => 0, 8 => 2, 9 => 2, 11 => 0, 12 => 2, 13 => 2]];
// 「なし・小・大」に加えて選べるピックガード（4 と 5）。ほかの形では「あり」にそろえる。assets/face_parts.js の GUARD_EXTRA と同じ
const FACE_GUARD_EXTRA = ['gt' => [1 => [4], 3 => [4], 10 => [4, 5], 14 => [4, 5]], 'ba' => [0 => [4]]];
const FACE_GUARD_LARGE = 2;
const FACE_NATURAL_GRAIN = 2; // gtGrain・baGrain の「ナチュラル」
const FACE_PICKUP_GT = [0, 1, 2, 3, 6, 7, 8, 9, 11, 13, 14, 15, 21, 22]; // ピックアップを選べる gtShape。assets/face_parts.js の PICKUP_SHAPES と同じ
const FACE_PICKUP_BA = [0, 1, 2, 6, 7, 8, 9, 10, 11]; // ピックアップを選べる baShape。face_parts.js の PICKUP_SHAPES_BA と同じ
const FACE_FENCE_BA = [0, 1, 8, 9]; // ピックアップフェンスを付けられるベースの形（JS の FENCE_SHAPES と同じ）
const FACE_PICKUP_RING_GT = [2, 5, 6, 7, 8, 9, 11, 12, 13, 15, 23, 24]; // 土台が元からある gtShape。face_parts.js の PICKUP_RING_SHAPES と同じ
const FACE_FIXED_RING_GT = [5, 12, 23, 24]; // 枠を外せない gtShape（gtPuRing の「なし」= 7 を持てない）。face_parts.js の FIXED_RING_SHAPES と同じ
const FACE_PICKUP_RING_TYPES = [3, 4, 5]; // 土台が付くピックアップ。face_parts.js の PICKUP_RING_TYPES と同じ
// gtShape ごとの付けられるブリッジ（gtArm）。assets/face_parts.js の BRIDGES と同じ
const FACE_BRIDGES = [
    [2, 0, 1, 3, 11, 8], [0, 4, 1, 2, 3, 11, 8], [0, 6, 9, 11, 8, 12, 13, 16, 17, 1, 10, 14, 2], [2, 7, 0, 5, 8, 1, 11, 9], [0], [0, 6, 9, 11, 8, 12, 19, 16, 17, 1, 10, 14, 18, 2], [0, 6, 9, 11, 8, 12, 13, 16, 17, 1, 10, 14, 18, 2],
    [0, 6, 9, 11, 8, 13, 15, 16, 17, 1, 10, 2], [0, 6, 9, 11, 8, 13, 16, 17, 1, 2], [2, 0, 9, 11, 8, 5, 13, 16, 1, 3], [0], [0, 6, 9, 11, 8, 12, 13, 16, 17, 1, 10, 14], [1, 0, 12, 19, 8], [2, 0, 3, 11, 8],
    [7, 0, 4, 5, 8, 1, 11], [2, 0, 1, 3, 11, 8], [0, 12], [0, 12], [0, 12], [0, 20], [0], [6, 0, 9, 11, 8], [6, 0, 9, 11, 8], [1, 0, 12, 19, 8], [8, 1, 0, 12, 19],
];
// まだ描き直していない形と、やめたピックガード。保存できない。assets/face_parts.js の HIDDEN_SHAPES と同じにする（tests/face.php が確かめる）
const FACE_HIDDEN = ['gtShape' => [4], 'baShape' => [3, 4, 5], 'gtGuard' => [3], 'baGuard' => [3]];

/** 項目 => [最小, 最大, 初期値]。assets/face_parts.js の FIELDS と同じにする（tests/face.php が確かめる） */
const FACE_FIELDS = [
    'shape' => [0, 7, 0], 'skin' => [0, 7, 1], 'hairFront' => [0, 32, 3], 'hairBack' => [0, 25, 0],
    'hairColor' => [0, 16, 1], 'dye' => [0, 3, 0], 'dyeColor' => [0, 16, 4], 'brow' => [0, 11, 1], 'browColor' => [0, 16, 1], 'browY' => [-4, 4, 0],
    'browGap' => [-4, 4, 0], 'browSize' => [-4, 4, 0], 'browRot' => [-4, 4, 0], 'browStretch' => [-3, 3, 0],
    'eye' => [0, 63, 0], 'eyeColor' => [0, 6, 0], 'eyeY' => [-4, 4, 0], 'eyeGap' => [-4, 4, 0],
    'eyeSize' => [-4, 4, 0], 'eyeRot' => [-4, 4, 0], 'eyeStretch' => [-3, 3, 0], 'nose' => [0, 11, 1],
    'noseY' => [-4, 4, 0], 'noseSize' => [-4, 4, 0], 'mouth' => [0, 27, 0], 'mouthColor' => [0, 5, 0],
    'mouthY' => [-4, 4, 0], 'mouthSize' => [-4, 4, 0], 'mouthStretch' => [-3, 3, 0], 'beard' => [0, 5, 0],
    'beardColor' => [0, 16, 1], 'beardY' => [-4, 4, 0], 'beardSize' => [-4, 4, 0], 'glasses' => [0, 7, 0],
    'glassesColor' => [0, 7, 0], 'lens' => [0, 2, 0], 'glassesY' => [-4, 4, 0], 'glassesSize' => [-4, 4, 0], 'mole' => [0, 3, 0],
    'moleX' => [-12, 12, 6], 'moleY' => [-12, 12, 2], 'moleSize' => [-4, 4, 0], 'cheek' => [0, 5, 0],
    'top' => [0, 27, 0], 'topColor' => [0, 11, 5], 'bottom' => [0, 12, 0], 'bottomColor' => [0, 11, 4],
    'shoe' => [0, 7, 0], 'shoeColor' => [0, 11, 0], 'hat' => [0, 7, 0], 'hatColor' => [0, 12, 3], 'like1' => [0, 19, 0], 'like2' => [0, 19, 0], 'like3' => [0, 19, 0],
    'gtShape' => [0, 24, 0], 'gtColor' => [0, 50, 3], 'gtBack' => [0, 51, 0], 'gtGuard' => [0, 5, 2], 'gtGuardColor' => [0, 23, 2],
    'gtNeck' => [0, 16, 0], 'gtHead' => [0, 61, 0], 'gtWood' => [0, 77, 0], 'gtGrain' => [0, 23, 0], 'gtNeckGrain' => [0, 3, 2], 'gtBoardGrain' => [0, 3, 2], 'gtNeckFinish' => [0, 3, 0], 'gtBodyFinish' => [0, 3, 0], 'gtGrainDepth' => [0, 3, 1], 'gtGrainBody' => [0, 1, 1], 'gtGrainHead' => [0, 1, 0], 'gtHotei' => [0, 1, 0], 'gtMetallic' => [0, 2, 0], 'gtAge' => [0, 5, 0], 'gtArm' => [0, 20, 0],
    'gtLine' => [0, 1, 0], 'gtMetal' => [0, 4, 0], 'gtMetals' => [0, 10077695, 0], 'gtTail' => [0, 5, 0], 'gtBind' => [0, 59, 0], 'gtBindBody' => [0, 1, 1], 'gtBindHead' => [0, 1, 0], 'gtInlay' => [0, 7, 1], 'gtInlayColor' => [0, 5, 0], 'gtFret' => [0, 5, 0], 'gtFHole' => [0, 1, 0], 'gtLid' => [0, 1, 0], 'gtPuF' => [0, 11, 0], 'gtPuC' => [0, 11, 0], 'gtPuR' => [0, 11, 0], 'gtPuColor' => [0, 12, 0], 'gtPuColorC' => [0, 12, 0], 'gtPuColorR' => [0, 12, 0], 'gtPuRing' => [0, 8, 0], 'gtPeg' => [0, 8, 0], 'gtPegButton' => [0, 7, 0], 'gtPegColor' => [0, 9, 0], 'gtKnob' => [0, 28, 0], 'gtKnobs' => [0, 31066603, 0], 'gtKnobColor' => [0, 18, 0], 'gtKnobColors' => [0, 19483218, 0], 'gtTip' => [0, 9, 0], 'gtTips' => [0, 9513, 0], 'gtScrewColor' => [0, 16515072, 0], 'gtFit' => [0, 15650, 0], 'gtOff' => [0, 31, 0], 'gtTone' => [0, 221337237, 0], 'baShape' => [0, 13, 0], 'baColor' => [0, 50, 4],
    'baGuard' => [0, 5, 2], 'baGuardColor' => [0, 23, 1], 'baNeck' => [0, 16, 1], 'baHead' => [0, 61, 0], 'baWood' => [0, 77, 0],
    'baGrain' => [0, 23, 0], 'baNeckGrain' => [0, 3, 2], 'baBoardGrain' => [0, 3, 2], 'baNeckFinish' => [0, 3, 0], 'baBodyFinish' => [0, 3, 0], 'baGrainDepth' => [0, 3, 1], 'baGrainBody' => [0, 1, 1], 'baGrainHead' => [0, 1, 0], 'baHotei' => [0, 1, 0], 'baMetallic' => [0, 2, 0], 'baAge' => [0, 5, 0], 'baLine' => [0, 1, 0], 'baMetal' => [0, 4, 0], 'baMetals' => [0, 10077695, 0], 'baBind' => [0, 59, 0], 'baBindBody' => [0, 1, 1], 'baBindHead' => [0, 1, 0], 'baInlay' => [0, 7, 1], 'baInlayColor' => [0, 5, 0], 'baFret' => [0, 5, 0], 'baFHole' => [0, 1, 0], 'baPuF' => [0, 6, 0], 'baPuR' => [0, 6, 0], 'baPuColor' => [0, 6, 0], 'baPuColorR' => [0, 7, 0], 'baFence' => [0, 1, 0], 'baWrap' => [0, 1, 0], 'baRest' => [0, 1, 0], 'baPeg' => [0, 4, 0], 'baPegButton' => [0, 4, 0], 'baPegColor' => [0, 9, 0], 'baKnob' => [0, 28, 0], 'baKnobs' => [0, 31066603, 0], 'baKnobColor' => [0, 18, 0], 'baKnobColors' => [0, 19483218, 0], 'baTip' => [0, 9, 0], 'baScrewColor' => [0, 16515072, 0], 'baFit' => [0, 5456, 0], 'baOff' => [0, 31, 0], 'baTone' => [0, 221337237, 0], 'kbShape' => [0, 5, 0],
    'kbColor' => [0, 11, 0], 'kbPanel' => [0, 11, 0], 'kbStand' => [0, 2, 0],
];

/**
 * 送られた parts を検証する。知らないキーは捨て、足りないキーは初期値。整数でない・範囲の外・選べない形なら null。
 * $stored = 保存済みの値を読むとき。選べない形は初期値に置き換え、ほかの部品は残す
 */
function face_parts_clean(mixed $in, bool $stored = false): ?array
{
    if (!is_array($in)) {
        return null;
    }
    $out = [];
    foreach (FACE_FIELDS as $key => [$min, $max, $def]) {
        $v = array_key_exists($key, $in) ? $in[$key] : $def;
        if (!is_int($v) || $v < $min || $v > $max) {
            return null;
        }
        if (in_array($v, FACE_HIDDEN[$key] ?? [], true)) {
            if (!$stored) {
                return null;
            }
            $v = $def;
        }
        $out[$key] = $v;
    }
    foreach (['gtBind', 'baBind'] as $key) { // 種類 × 10 + 色（face_parts.js の bindOf）。色の無い番号は使わない
        if ($out[$key] !== 0 && $out[$key] % 10 === 0) {
            return null;
        }
    }
    // 形によって付けられない飾りは「なし」にそろえる（face_parts.js の normalize と同じ）
    if (in_array($out['hairFront'], FACE_SHORT_FRONTS, true) && in_array($out['hairBack'], FACE_SHORT_BACKS, true)) {
        $out['dye'] = 0;
    }
    if ($out['glasses'] === 0) {
        $out['lens'] = 0;
    }
    if ($out['glasses'] === FACE_RIMLESS && $out['glassesColor'] === FACE_CLEAR) {
        $out['glassesColor'] = FACE_SILVER;
    }
    foreach (['gt' => FACE_BINDS_GT, 'ba' => FACE_BINDS_BA] as $pre => $binds) {
        if (!array_key_exists("{$pre}Bind", $in)) {
            $out["{$pre}Bind"] = $binds[$out["{$pre}Shape"]] ?? 0;
        }
        if (!array_key_exists("{$pre}Inlay", $in)) {
            $out["{$pre}Inlay"] = FACE_INLAYS[$pre][$out["{$pre}Shape"]] ?? 1;
        }
        // 木目が1つの項目になる前の「ナチュラル」を引き継ぐ（face_parts.js の normalize と同じ）
        if (($in["{$pre}Natural"] ?? 0) === 1 && $out["{$pre}Grain"] === 0) {
            $out["{$pre}Grain"] = FACE_NATURAL_GRAIN;
        }
    }
    foreach (['gt', 'ba'] as $pre) {
        $shape = $out["{$pre}Shape"];
        $guard = $out["{$pre}Guard"];
        if ($guard !== 0 && !in_array($guard, FACE_GUARD_EXTRA[$pre][$shape] ?? [], true)) {
            $out["{$pre}Guard"] = FACE_GUARD_ONLY[$pre][$shape] ?? min($guard, FACE_GUARD_LARGE);
        }
    }
    if (!array_key_exists('gtBindHead', $in)) {
        $out['gtBindHead'] = in_array($out['gtShape'], FACE_BIND_HEAD_GT, true) ? 1 : 0;
    }
    // ボディとヘッドを別に選べるようになる前の楽器を、同じ見た目に引き継ぐ（face_parts.js の normalize と同じ）
    foreach (['gt', 'ba'] as $pre) {
        $shape = $pre === 'gt' ? $out['gtShape'] : -1;
        if (!array_key_exists("{$pre}BindBody", $in)) {
            $headOnly = $out["{$pre}Bind"] === 0 && $out["{$pre}BindHead"] === 1;
            if ($headOnly) {
                $out["{$pre}Bind"] = in_array($shape, FACE_BIND_HEAD_CREAM_GT, true) ? 2 : 1;
            }
            $out["{$pre}BindBody"] = $headOnly || (!array_key_exists("{$pre}Bind", $in) && in_array($shape, FACE_BIND_HEAD_ONLY_GT, true)) ? 0 : 1;
        }
        if (!array_key_exists("{$pre}GrainHead", $in)) {
            $wood = $out["{$pre}Head"] === 3 || ($out["{$pre}Head"] === 0 && $shape !== FACE_ACOUSTIC);
            $out["{$pre}GrainHead"] = $wood && in_array($out["{$pre}Grain"], FACE_WOOD_GRAINS, true) ? 1 : 0;
        }
        // 布袋柄が木目の 12 番だった楽器は、重ねる柄へ移す（face_parts.js の normalize と同じ）
        if ($out["{$pre}Grain"] === 12) {
            [$out["{$pre}Hotei"], $out["{$pre}Grain"]] = [$out["{$pre}GrainBody"], 0];
        }
    }
    if (!array_key_exists('gtInlayColor', $in)) {
        $out['gtInlayColor'] = $out['gtShape'] === FACE_INLAY_BLACK_GT ? 1 : 0;
    }
    if (!array_key_exists('gtFHole', $in)) {
        $out['gtFHole'] = in_array($out['gtShape'], FACE_F_HOLE_GT, true) ? 1 : 0;
    }
    foreach (['gt', 'ba'] as $pre) {
        if (!in_array($out["{$pre}Shape"], FACE_F_HOLES["{$pre}Shape"], true)) {
            $out["{$pre}FHole"] = 0;
        }
    }
    if (!in_array($out['gtShape'], FACE_LID_GT, true)) {
        $out['gtLid'] = 0;
    }
    if (!in_array($out['gtShape'], FACE_PICKUP_GT, true)) {
        $out['gtPuF'] = $out['gtPuC'] = $out['gtPuR'] = 0;
    }
    if ($out['gtPuF'] === 0 && $out['gtPuC'] === 0 && $out['gtPuR'] === 0) {
        $out['gtPuColor'] = $out['gtPuColorC'] = $out['gtPuColorR'] = 0;
    }
    if (!in_array($out['gtShape'], FACE_PICKUP_RING_GT, true) && !array_intersect([$out['gtPuF'], $out['gtPuC'], $out['gtPuR']], FACE_PICKUP_RING_TYPES)) {
        $out['gtPuRing'] = 0;
    }
    if ($out['gtPuRing'] === 7 && in_array($out['gtShape'], FACE_FIXED_RING_GT, true)) {
        $out['gtPuRing'] = 0;
    }
    if (!in_array($out['baShape'], FACE_PICKUP_BA, true)) {
        $out['baPuF'] = $out['baPuR'] = 0;
    }
    if ($out['baPuF'] === 0 && $out['baPuR'] === 0) {
        $out['baPuColor'] = $out['baPuColorR'] = 0;
    }
    if (!in_array($out['baShape'], FACE_FENCE_BA, true)) {
        $out['baFence'] = 0;
    }
    if ($out['baShape'] === 0 && $out['baGuard'] === 4) { // ’51 は木のフィンガーレストが元から付く
        $out['baRest'] = 0;
    }
    if ($out['gtShape'] === FACE_ACOUSTIC) {
        $out['gtArm'] = $out['gtLine'] = 0;
    }
    // その形に付かないブリッジは、揺れるものなら形に合うアームへ、ほかは標準の固定の駒へ
    $bridges = FACE_BRIDGES[$out['gtShape']];
    if (!in_array($out['gtArm'], $bridges, true)) {
        $out['gtArm'] = $out['gtArm'] === 0 ? 0 : (in_array(2, $bridges, true) ? 2 : (in_array(1, $bridges, true) ? 1 : 0));
    }
    if ($out['baShape'] === FACE_VIOLIN) {
        $out['baLine'] = 0;
    }
    return $out;
}

/** メンバー以外の名前。前後の空白を除いて1〜FACE_NAME_MAX文字。改行などの制御文字は断る。だめなら null */
function face_name_clean(mixed $in): ?string
{
    if (!is_string($in) || !mb_check_encoding($in, 'UTF-8')) {
        return null;
    }
    $name = (string)preg_replace('/\A[\s\x{3000}]+|[\s\x{3000}]+\z/u', '', $in);
    return $name === '' || mb_strlen($name) > FACE_NAME_MAX || preg_match('/\p{Cc}/u', $name) ? null : $name;
}

/** ニックネーム。null か空は「なし」。だめなら false */
function face_nickname_clean(mixed $in): string|null|false
{
    if ($in === null) {
        return null;
    }
    if (!is_string($in) || !mb_check_encoding($in, 'UTF-8')) {
        return false;
    }
    if (preg_replace('/[\s\x{3000}]+/u', '', $in) === '') {
        return null;
    }
    return face_name_clean($in) ?? false;
}

/** 表があるか（まだ migrations/197_face.sql を流していないサーバーでも画面を壊さない） */
function face_ready(PDO $pdo): bool
{
    try {
        $pdo->query('SELECT 1 FROM face LIMIT 1');
        return true;
    } catch (PDOException $e) {
        if ($e->getCode() === '42S02') {
            return false;
        }
        throw $e;
    }
}

/** 本人に見える顔だけにする条件（利用者の番号を1つ渡す） */
const FACE_VISIBLE = '(f.is_private = 0 OR f.user_id = ?)';

/** 画面に渡す形の顔。$where と $order はコードの固定の文字列だけ（値は $params で渡す） */
function face_rows(PDO $pdo, int $userId, string $where, array $params, string $order = 'f.face_id DESC', ?int $limit = null, int $offset = 0): array
{
    $st = $pdo->prepare('SELECT f.face_id, f.user_id, f.member_id, f.name, f.nickname, f.parts, f.is_private,
            m.name AS member_name, COALESCE(u.game_name, u.name) AS author
        FROM face f
        JOIN user_account u ON u.user_id = f.user_id
        LEFT JOIN member m ON m.member_id = f.member_id
        WHERE ' . FACE_VISIBLE . " AND $where
        ORDER BY $order" . ($limit === null ? '' : ' LIMIT ' . $limit . ' OFFSET ' . $offset));
    $st->execute([$userId, ...$params]);
    return array_map(static fn(array $r): array => [
        'id' => (int)$r['face_id'],
        'member' => $r['member_id'] === null ? null : (int)$r['member_id'],
        'name' => (string)($r['member_name'] ?? $r['name']),
        'nickname' => $r['nickname'] === null ? null : (string)$r['nickname'],
        'parts' => face_parts_clean(json_decode((string)$r['parts'], true), true) ?? face_parts_clean([]),
        'author' => (string)$r['author'],
        'private' => (bool)$r['is_private'],
        'mine' => (int)$r['user_id'] === $userId,
    ], $st->fetchAll(PDO::FETCH_ASSOC));
}

/** face_rows と同じ条件の数 */
function face_count(PDO $pdo, int $userId, string $where, array $params): int
{
    $st = $pdo->prepare('SELECT COUNT(*) FROM face f LEFT JOIN member m ON m.member_id = f.member_id WHERE ' . FACE_VISIBLE . " AND $where");
    $st->execute([$userId, ...$params]);
    return (int)$st->fetchColumn();
}

/** 本人に見える顔を1つ。無い・見えないは null（区別しない） */
function face_find(PDO $pdo, int $userId, int $faceId): ?array
{
    return face_rows($pdo, $userId, 'f.face_id = ?', [$faceId])[0] ?? null;
}

/**
 * 部屋に出る人の一覧。公開の顔だけ。退会した人は出さない。
 * 返り値: members = [{m, faces:[face_id], role}]（role = いちばん多い担当の組み合わせ [instrument_id…]）、others = [{name, faces}]（メンバー以外）、
 * nicks = {face_id: ニックネーム}、ramen = [face_id]
 */
function face_index(PDO $pdo): array
{
    $rows = $pdo->query('SELECT f.face_id, f.member_id, f.name, f.nickname, f.parts FROM face f
        LEFT JOIN member m ON m.member_id = f.member_id
        WHERE f.is_private = 0 AND (f.member_id IS NULL OR m.retired = 0)
        ORDER BY f.face_id')->fetchAll(PDO::FETCH_ASSOC);
    $members = [];
    $others = [];
    $nicks = [];
    $ramen = [];
    foreach ($rows as $r) {
        if ($r['nickname'] !== null) {
            $nicks[(int)$r['face_id']] = (string)$r['nickname'];
        }
        $p = json_decode((string)$r['parts'], true);
        if (is_array($p) && in_array(7, [$p['like1'] ?? 0, $p['like2'] ?? 0, $p['like3'] ?? 0], true)) {
            $ramen[] = (int)$r['face_id'];
        }
        if ($r['member_id'] === null) {
            $others[(string)$r['name']][] = (int)$r['face_id'];
        } else {
            $members[(int)$r['member_id']][] = (int)$r['face_id'];
        }
    }
    $roles = [];
    if ($members) {
        $in = implode(',', array_fill(0, count($members), '?'));
        // 1バンドごとの担当の組み合わせを作り、いちばん多い組み合わせを選ぶ。同じ回数なら新しいバンドの組み合わせ
        $st = $pdo->prepare("SELECT t.member_id, t.combo FROM (
                SELECT bm.member_id, bm.band_id, d.held_on, GROUP_CONCAT(bm.instrument_id ORDER BY bm.instrument_id) AS combo
                FROM band_member bm JOIN band b ON b.band_id = bm.band_id JOIN live_day d ON d.live_day_id = b.live_day_id
                WHERE bm.member_id IN ($in) GROUP BY bm.member_id, bm.band_id, d.held_on
            ) t GROUP BY t.member_id, t.combo
            ORDER BY t.member_id, COUNT(*) DESC, MAX(t.held_on) DESC, MAX(t.band_id) DESC");
        $st->execute(array_keys($members));
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $roles[(int)$r['member_id']] ??= array_map('intval', explode(',', (string)$r['combo']));
        }
    }
    return [
        'nicks' => (object)$nicks, // face_id => ニックネーム（呼ぶ人を探すため）
        'ramen' => $ramen,         // 好きなものがラーメンの顔
        'members' => array_map(static fn(int $m, array $faces): array => ['m' => $m, 'faces' => $faces, 'role' => $roles[$m] ?? null], array_keys($members), $members),
        // 数字だけの名前は配列のキーが int になるので文字に戻す
        'others' => array_map(static fn($name, array $faces): array => ['name' => (string)$name, 'faces' => $faces], array_keys($others), $others),
    ];
}

/**
 * シークレットルーム: 自分の非公開の顔の番号すべてと、自分自身の1体。非公開の顔が無ければ空。
 * 自分自身は、自分に紐づくメンバーの顔。非公開の中に自分の顔があればそれがそうなので足さない。
 * 無ければ自分が作った版（新しい順）、それも無ければほかの人の公開の版
 */
function face_secret(PDO $pdo, int $userId, ?int $memberId): array
{
    $st = $pdo->prepare('SELECT face_id, member_id FROM face WHERE user_id = ? AND is_private = 1 ORDER BY face_id DESC');
    $st->execute([$userId]);
    $rows = $st->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) {
        return ['ids' => [], 'self' => null];
    }
    $ids = array_map(static fn(array $r): int => (int)$r['face_id'], $rows);
    if ($memberId === null) {
        return ['ids' => $ids, 'self' => null];
    }
    foreach ($rows as $r) {
        if ((int)$r['member_id'] === $memberId) {
            return ['ids' => $ids, 'self' => (int)$r['face_id']];
        }
    }
    $self = face_rows($pdo, $userId, 'f.member_id = ?', [$memberId], '(f.user_id = ' . $userId . ') DESC, f.face_id DESC', 1)[0]['id'] ?? null;
    return ['ids' => $self === null ? $ids : [$self, ...$ids], 'self' => $self];
}

/**
 * 新しい顔を保存して番号を返す。上限に当たったら 'all'（FACE_MAX）か 'person'（FACE_PER_PERSON）。
 * 同時に送られても超えないように、利用者の行をロックしてから数える
 */
function face_create(PDO $pdo, int $userId, ?int $memberId, ?string $name, ?string $nickname, array $parts, bool $private): int|string
{
    $pdo->beginTransaction();
    try {
        $pdo->prepare('SELECT user_id FROM user_account WHERE user_id = ? FOR UPDATE')->execute([$userId]);
        $same = $memberId !== null ? 'member_id = ?' : 'name = ?';
        $st = $pdo->prepare("SELECT COUNT(*), COALESCE(SUM($same), 0) FROM face WHERE user_id = ? FOR UPDATE");
        $st->execute([$memberId ?? $name, $userId]);
        [$all, $person] = array_map('intval', $st->fetch(PDO::FETCH_NUM));
        if ($all >= FACE_MAX || $person >= FACE_PER_PERSON) {
            $pdo->rollBack();
            return $all >= FACE_MAX ? 'all' : 'person';
        }
        $pdo->prepare('INSERT INTO face (user_id, member_id, name, nickname, parts, is_private) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$userId, $memberId, $name, $nickname, json_encode($parts), (int)$private]);
        $id = (int)$pdo->lastInsertId();
        $pdo->commit();
        return $id;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}
