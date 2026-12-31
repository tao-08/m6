/* =====================================================================
 *  assets/instrument_amp_layout.js — 「アンプの中」の絵に使う、全機種の部品の並び
 * =====================================================================
 *  instrument_amp_view.js が、画面が出たあとの手の空いた時間に読む。
 * ===================================================================== */
import { SIZE_DSL, SPACE_DSL, drawDsl } from './instrument_amp_dsl.js';
import { drawFlat, sizeOf } from './instrument_amp_flat.js';
import { SPACE_TWIN } from './instrument_amp_twin.js';
import { SPACE_AC30 } from './instrument_amp_ac30.js';
import { SPACE_JC } from './instrument_amp_jc.js';
import { SPACE_SVT } from './instrument_amp_svt.js';
import { SPACE_BASSMAN } from './instrument_amp_bassman.js';
import { SPACE_ORANGE } from './instrument_amp_orange.js';
import { SPACE_HARTKE } from './instrument_amp_hartke.js';
import { SIZE_2203, SPACE_2203, draw2203 } from './instrument_amp_2203.js';
export { used } from './instrument_amp_dsl.js';

/** 実物の配置。2D と 3D を1つの表から作る */
const placed = (space) => ({ size: sizeOf(space), draw: (kit) => drawFlat(space, kit), space });
export const LAYOUT = {
  fender: placed(SPACE_TWIN),
  marshall: { size: SIZE_2203, draw: draw2203, space: SPACE_2203 },
  dsl: { size: SIZE_DSL, draw: drawDsl, space: SPACE_DSL },
  orange: placed(SPACE_ORANGE), vox: placed(SPACE_AC30), jc: placed(SPACE_JC),
  hartke: placed(SPACE_HARTKE),
  svt: placed(SPACE_SVT), bassman: placed(SPACE_BASSMAN),
};
