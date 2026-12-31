<?php
// 楽器の3D（assets/guitar_*.js など）を使うページの importmap。
// JS どうしの import にも更新日の付いた URL を使わせて、古いファイルが混ざらないようにする
declare(strict_types=1);

// face_items.js から読み込まれるファイル。ファイルを足したらここにも足す（tests/face.php が確かめる）
const INSTRUMENT_MODULES = [
    'face_items', 'face_shapes', 'face_guard_art', 'face_instrument_meta', 'instrument_hardware', 'keyboard_build', 'keyboard_shapes', 'face_stage_gear',
    'guitar_shapes_fender', 'guitar_shapes_gibson', 'guitar_shapes_gretsch', 'guitar_shapes_rickenbacker', 'guitar_shapes_yamaha', 'guitar_shapes_musicman', 'guitar_shapes_other',
    'guitar_back', 'guitar_bass_bridge', 'guitar_binding', 'guitar_body', 'guitar_bridge', 'guitar_build', 'guitar_choice', 'guitar_extras', 'guitar_floyd', 'guitar_front', 'guitar_geometry', 'guitar_guard',
    'guitar_head', 'guitar_head_data', 'guitar_inlay', 'guitar_inside', 'guitar_jack', 'guitar_knob', 'guitar_knob_art', 'guitar_knob_print', 'guitar_neck', 'guitar_neck_holes', 'guitar_neck_plate', 'guitar_nut', 'guitar_paint', 'guitar_pickup', 'guitar_pocket', 'guitar_rick_bass', 'guitar_rules',
    'guitar_screws', 'guitar_shapes', 'guitar_springs', 'guitar_strap', 'guitar_switch', 'guitar_tail', 'guitar_tail_parts', 'guitar_vibrato', 'guitar_wiring',
    'toon/vendor/three.core', 'toon/vendor/three.module',
];

// 開いたときに初めて読むファイル（import() の先）。最初には取りに行かせない（tests/face.php が確かめる）
const INSTRUMENT_LATER = [
    'amp_cloth', 'amp_panel', 'instrument_amp_2203', 'instrument_amp_3d', 'instrument_amp_ac30', 'instrument_amp_bassman', 'instrument_amp_dsl', 'instrument_amp_flat',
    'instrument_amp_front', 'instrument_amp_hartke', 'instrument_amp_jc', 'instrument_amp_layout', 'instrument_amp_orange', 'instrument_amp_svt', 'instrument_amp_twin', 'instrument_amp_whole',
    'instrument_pedal_front', 'pedal_board', 'pedal_board_data', 'pedal_model',
];

/** 楽器の音（シミュレーターのプレイ、「演奏する」「楽器を弾く」と、アンプ・中の配線）を管理者だけに出す。全員に出すときは false にする */
const INSTRUMENT_SOUND_ADMIN_ONLY = true;

/** この人に楽器の音を出すか。画面は data-voice の有無で分ける（assets/instrument_sim.js・instrument_gallery.js） */
function instrument_sound_open(): bool
{
    return !INSTRUMENT_SOUND_ADMIN_ONLY || is_admin();
}

/** 音の計算をするファイルの場所。出さない人には空 */
function instrument_sound_attrs(): string
{
    return instrument_sound_open()
        ? ' data-voice="' . asset_url('assets/instrument_voice.js') . '" data-amps="' . asset_url('assets/instrument_amp.js') . '"'
            . ' data-pedals="' . asset_url('assets/instrument_pedal.js') . '"'
        : '';
}

/**
 * importmap と、最初に要るファイルの一覧（modulepreload）。$entry = ページの入口の JS、$names = 楽器のほかに、そのページで import するファイル。
 * 一覧が無いと、1つ読むたびに次のファイルが分かるので、通信の往復を何度も待つ
 */
function instrument_module_head(string $entry, array $names): string
{
    $html = '<script type="importmap">' . instrument_import_map($names) . "</script>\n";
    foreach (array_diff([$entry, ...INSTRUMENT_MODULES, ...$names], INSTRUMENT_LATER) as $name) {
        $html .= '<link rel="modulepreload" href="' . asset_url("assets/{$name}.js") . "\">\n";
    }
    return $html;
}

/** importmap の JSON。$names = 楽器のほかに、そのページで import するファイル */
function instrument_import_map(array $names): string
{
    $imports = [];
    foreach ([...INSTRUMENT_MODULES, ...$names] as $name) {
        $imports["./assets/{$name}.js"] = './' . htmlspecialchars_decode(asset_url("assets/{$name}.js"), ENT_QUOTES);
    }
    return json_encode(['imports' => $imports], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG);
}
