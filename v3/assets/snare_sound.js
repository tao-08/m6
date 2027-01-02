/* =====================================================================
 *  assets/snare_sound.js — スネアの音: 機種と部品 → 計算に使う数字
 * =====================================================================
 *  数字 → 波形は snare_voice.js。寸法と部品は3Dの絵（snare_model.js）と同じ表を使う。長さは mm。
 *  SNARES の出どころ: 販売店の掲載（公式ページは開けなかった）。
 *    carbonply = Pearl CMN1455S/B（14×5.5、メイプル6プライ5.4mm の内外にカーボンクロス、ダイキャスト、S-030N）
 *    lm402     = Ludwig LM402（14×6.5、継ぎ目のないアルミ1.7mm、10ラグ、2.3mm トリプルフランジ）
 *  推定: edge（ベアリングエッジの角度）、ダイキャストの厚み、LM402 の響き線の本数（販売店の記載）、LM402 の打面の2プライ（実物の音に近いとユーザーが選んだ）、カーボンプライのヘッドの品番
 * ===================================================================== */
export const SNARES = {
  carbonply: {
    name: 'Pearl カーボンプライメイプル', diameter: 356, depth: 140, shell: { material: 'carbonply', thick: 5.4 }, edge: 45,
    hoop: { type: 'diecast', thick: 5 }, lugs: 10, batter: 'coated', reso: 'snare3', wires: 'steel24',
  },
  lm402: {
    name: 'Ludwig LM402', diameter: 356, depth: 165, shell: { material: 'aluminum', thick: 1.7 }, edge: 45,
    hoop: { type: 'triple', thick: 2.3 }, lugs: 10, batter: 'twoply', reso: 'snare3', wires: 'steel18',
  },
};

/** 差し替えられる部品。shell の thick は標準の厚み（mm）。wires の strands は本数、plate は端の板、wire は線の材料 */
export const PARTS = {
  shell: {
    carbonply: { name: 'カーボンプライメイプル', thick: 5.4 },
    aluminum: { name: 'アルミ', thick: 1.7 },
    maple: { name: 'メイプル', thick: 5.4 },
    birch: { name: 'バーチ', thick: 5.4 },
    oak: { name: 'オーク', thick: 5.4 },
    walnut: { name: 'ウォルナット', thick: 5.4 },
    mahogany: { name: 'マホガニー', thick: 5.4 },
    brass: { name: '真鍮', thick: 1.2 },
    steel: { name: 'スチール', thick: 1.0 },
  },
  hoop: {
    diecast: { name: 'ダイキャスト', type: 'diecast', thick: 5, material: 'zinc' },
    triple: { name: 'トリプルフランジ 2.3mm', type: 'triple', thick: 2.3, material: 'steel' },
    triple16: { name: 'トリプルフランジ 1.6mm', type: 'triple', thick: 1.6, material: 'steel' },
    triplebrass: { name: '真鍮フランジ 2.3mm', type: 'triple', thick: 2.3, material: 'brass' },
    wood: { name: 'ウッド', type: 'wood', thick: 8, material: 'maple' },
  },
  batter: { coated: { name: 'コーテッド 1プライ' }, clear: { name: 'クリア 1プライ' }, twoply: { name: 'コーテッド 2プライ' } },
  reso: { snare2: { name: '薄手' }, snare3: { name: '標準' }, snare5: { name: '厚手' } },
  wires: {
    steel16: { name: 'スチール 16本', strands: 16, plate: 'steel', wire: 'steel' },
    steel18: { name: 'スチール 18本', strands: 18, plate: 'steel', wire: 'steel' },
    steel24: { name: 'スチール 24本', strands: 24, plate: 'steel', wire: 'steel' },
    steel42: { name: 'スチール 42本', strands: 42, plate: 'steel', wire: 'steel' },
    bronze20: { name: 'ブロンズ 20本', strands: 20, plate: 'brass', wire: 'bronze' },
  },
};

/*
 * 胴の材料。layers = [厚みの割合, ヤング率 Pa, 密度 kg/m³]（内側から）。loss = 内部の損失。
 * 木の硬さと密度は米国農務省 Wood Handbook の無垢材の値。胴は合板なので、まわりの方向の硬さは PLY_KEEPS 倍にする（推定）。
 * 金属は便覧の値。カーボンクロスと、全部の loss は代表値の推定
 */
const PLY_KEEPS = 0.72;
const wood = (e, rho, loss) => ({ layers: [[1, e * 1e9 * PLY_KEEPS, rho]], loss });
const CARBON = [0.045, 60e9, 1550], PLY = [0.91, 12.6e9 * PLY_KEEPS, 700];
const SHELLS = {
  carbonply: { layers: [CARBON, PLY, CARBON], loss: 0.009 },
  aluminum: { layers: [[1, 69e9, 2700]], loss: 0.003 },
  maple: wood(12.6, 700, 0.011),
  birch: wood(13.9, 670, 0.011),
  oak: wood(12.5, 700, 0.012),
  walnut: wood(11.6, 610, 0.011),
  mahogany: wood(10.1, 560, 0.01),
  brass: { layers: [[1, 105e9, 8500]], loss: 0.0025 },
  steel: { layers: [[1, 200e9, 7850]], loss: 0.0022 },
};
/*
 * フープ。mass = 1本の重さ kg、ei = 面の外へ曲げる硬さ N·m²、loss = 内部の損失、split = 張りのむらで対の振動がずれる割合。
 * どれも断面の形と材料からの推定
 */
const HOOPS = {
  diecast: { mass: 0.65, ei: 190, loss: 0.007, split: 0.004 },
  triple: { mass: 0.42, ei: 110, loss: 0.003, split: 0.008 },
  triple16: { mass: 0.3, ei: 76, loss: 0.003, split: 0.011 },
  triplebrass: { mass: 0.45, ei: 58, loss: 0.0028, split: 0.01 },
  wood: { mass: 0.22, ei: 130, loss: 0.012, split: 0.004 },
};
/* 響き線の線の重さ（スチールを1とする）。ブロンズは密度の分だけ重い */
const WIRE_MASS = { steel: 1, bronze: 1.12 };
/*
 * ヘッド。mu = 1m² の重さ kg（PET 1390kg/m³ × 厚み。コーテッドは塗膜の分を足す）、h = フィルムの厚み m、
 * loss = 曲げたときに材料が失う割合。PET は 0.005、塗膜や2枚の重なりでこすれる分は多めにした（どれも推定。スナッピーなしの実音2本の、6300Hz の減り方に近い値）
 */
const HEADS = {
  coated: { mu: 0.40, h: 0.254e-3, loss: 0.008 },
  clear: { mu: 0.353, h: 0.254e-3, loss: 0.005 },
  twoply: { mu: 0.55, h: 0.356e-3, loss: 0.02 },
  snare2: { mu: 0.070, h: 0.051e-3, loss: 0.005 },
  snare3: { mu: 0.106, h: 0.076e-3, loss: 0.005 },
  snare5: { mu: 0.176, h: 0.127e-3, loss: 0.005 },
};
/** 標準の締め具合。ボルトが手で締まった所からの回転数 */
export const TURNS = { batter: 1.5, reso: 2.6 };
/** 標準の締め具合での張り（N/m）。片面だけを叩いたときの音が、打面は約356Hz、裏面は約400Hz（tune-bot の表の高めの調律）。両面では一番低い音が約212Hz */
export const TENSION = { batter: 5880, reso: 2430 };
const PLIES = { twoply: 1.15 }; // 同じ回転数でも、厚いヘッドは伸びにくい分だけ強く張れる（推定。両面の一番低い音が約200Hz）
const SLACK = 250; // 手で締めただけの張り（N/m。推定）
const HOOP_EVENS = { diecast: 0.5, triple: 0.8, triple16: 0.9, triplebrass: 0.85, wood: 0.5 }; // ボルトごとのむらが、ヘッドに残る割合。硬いフープほどならされる（推定）

/** ボルトごとの回転数 → 張りの平均と、対の振動のずれ。まわりに 2m 個の波を持つむらが、直径の節が m 本の対を割る（1次の摂動: Δf/f = むら / 2） */
function tuned(side, turns, hoop, head) {
  const base = TURNS[side], list = Array.isArray(turns) && turns.length ? turns.map((t) => Math.min(4, Math.max(0, Number.isFinite(t) ? t : base))) : [base];
  const pulls = list.map((t) => SLACK + (TENSION[side] * (PLIES[head] ?? 1) - SLACK) * t / base), tension = pulls.reduce((a, b) => a + b, 0) / pulls.length;
  const uneven = Array.from({ length: 9 }, (_, m) => {
    if (!m || list.length < 2) return 0;
    let [x, y] = [0, 0];
    pulls.forEach((p, i) => { const th = 2 * Math.PI * 2 * m * i / pulls.length; x += (p - tension) * Math.cos(th); y += (p - tension) * Math.sin(th); });
    return Math.min(0.2, Math.hypot(x, y) * 2 / pulls.length / tension / 2 * HOOP_EVENS[hoop]);
  });
  return { tension, uneven };
}

const pick = (kind, value, fallback) => (Object.hasOwn(PARTS[kind], value) ? value : fallback);

/** kind = 'carbonply'・'lm402'、parts = { shell, hoop, batter, reso, wires }（PARTS の名前。省いた所は標準。wires は 'off' で外す）。
 * tune = { batter: [ボルトごとの回転数], reso: [同じ] }、strain = ストレイナーの張り 0〜1（標準 0.5 = 170N。0 で 1/3、1 で 3倍。倍率は推定）、hoops = { batter, reso }（false でフープを外す）。長さは m にして返す */
export function soundOf(kind, parts = {}) {
  const base = SNARES[Object.hasOwn(SNARES, kind) ? kind : 'carbonply'];
  const material = pick('shell', parts.shell, base.shell.material);
  const thick = material === base.shell.material ? base.shell.thick : PARTS.shell[material].thick;
  const batter = pick('batter', parts.batter, base.batter), reso = pick('reso', parts.reso, base.reso);
  const hoop = pick('hoop', parts.hoop, base.hoop.type);
  const wires = parts.wires === 'off' || parts.wires === false ? null : PARTS.wires[pick('wires', parts.wires, base.wires)];
  return {
    radius: base.diameter / 2000, depth: base.depth / 1000, lugs: base.lugs,
    shell: { ...SHELLS[material], thick: thick / 1000 },
    hoop: { ...HOOPS[hoop] },
    batter: parts.hoops?.batter === false ? null : { ...HEADS[batter], ...tuned('batter', parts.tune?.batter, hoop, batter) },
    reso: parts.hoops?.reso === false ? null : { ...HEADS[reso], ...tuned('reso', parts.tune?.reso, hoop, reso) },
    wires: wires ? { strands: wires.strands, heavy: WIRE_MASS[wires.wire], pull: 3 ** (2 * Math.min(1, Math.max(0, Number.isFinite(parts.strain) ? parts.strain : 0.5)) - 1) } : null,
  };
}
