/* =====================================================================
 *  assets/instrument_bend.js — アームを動かしたときの、弦ごとの音の高さ（ファイルを読み込まない計算だけ）
 * =====================================================================
 *  アームは弦を留める所を動かす。弦が伸び縮みして張りが変わり、高さが変わる。
 *   縮む長さは、ナットから糸巻きまでと、駒から弦留めまでの弦も分け合う。同じだけ動かしても、もとの伸びが小さい弦ほど大きく変わる
 *  式は Kemp「The physics of unwound and wound strings on the electric guitar applied to the pitch intervals produced by tremolo/vibrato arm systems」（PLoS ONE 12, 2017）。
 *  tests/instrument_sound.test.mjs が、同じ論文のストラトの実測と比べる
 * ===================================================================== */
const STEEL = 2e11; // 芯の鉄の硬さ（Pa）。instrument_sound.js の弦の硬さと同じ値
const LOOSE = 0.004; // これより張りの割合が下がった弦は、だらりと垂れる

/**
 * アームの種類。tilt = 台ごと傾いて駒も動く形か（false は、駒の後ろの弦留めだけが動く）
 * r = 傾く軸から弦を留める所まで（m）、phi = その向きの角（rad）、down・up = 傾く範囲（rad）、inertia = 傾く部品の回りにくさ（kg·m²）、fade = 離した後の揺れの、1回ごとに残る割合
 *  trem   ストラト型。r・phi は論文の6本の平均
 *         up は、台の後ろを 1/8 インチ浮かせる調整で胴に当たるまで。3弦が約1音半、2弦が約1音、1弦が約半音上がる、という利用者の報告とも合う（harmonycentral.com の Strat floating tremolo の話題）
 *  prs    寸法は trem と同じと置いた。up は、平行に 1/16 インチ浮かせた台の後ろが胴に当たるまで。6弦が約1音上がる、という調整の目安とも合う（sweetwater.com の PRS の調整の記事）
 *  floyd  柱に掛かる刃と、弦を支える所の図面の位置から
 *  bigsby 弦を巻く棒の半径。実物の写真で、弦の間隔と比べて測った
 *  ほかの r は3Dの形から。範囲・inertia・fade は推定（ビグスビーの範囲は、上下に半音から2半音という記事に合わせた）
 */
export const ARMS = {
  trem: { tilt: true, r: 0.0106, phi: 1.05, down: 0.2, up: 0.08, inertia: 6e-4, fade: 0.72 },
  prs: { tilt: true, r: 0.0106, phi: 1.05, down: 0.2, up: 0.044, inertia: 6e-4, fade: 0.72 },
  floyd: { tilt: true, r: 0.0138, phi: 0.96, down: 0.28, up: 0.085, inertia: 6e-4, fade: 0.8 },
  bigsby: { r: 0.00475, down: 0.12, up: 0.06, inertia: 5e-4, fade: 0.5 },
  leaf: { r: 0.0085, down: 0.07, up: 0.04, inertia: 5e-4, fade: 0.55 },
  bar: { r: 0.0117, down: 0.07, up: 0.035, inertia: 5e-4, fade: 0.6 },
  plate: { r: 0.01, down: 0.08, up: 0.04, inertia: 5e-4, fade: 0.6 },
  lever: { r: 0.016, down: 0.05, up: 0.03, inertia: 5e-4, fade: 0.55 },
  side: { r: 0.01, down: 0.08, up: 0.04, inertia: 5e-4, fade: 0.55 },
};

/** 弦を留める所が angle（rad、正 = 緩む向き）で動く長さ（m） */
const slipOf = ({ tilt, r, phi }, angle) => (tilt ? 2 * r * Math.sin(angle / 2) * Math.sin(phi + angle / 2) : r * Math.sin(angle));

/**
 * 音の高さの倍率。string = { core 芯の太さ, tension 張り }、scale = 弦長、rest = 鳴らない所の長さ（ナットから糸巻きまでと、駒から弦留めまで）
 * 押さえているフレットによらず、同じ倍率になる
 */
export function bendOf(kind, { core, tension }, { scale, rest }, angle) {
  const slip = slipOf(kind, angle), stretch = tension / (STEEL * Math.PI * core * core / 4), long = scale / (1 + stretch) * stretch; // long = 調弦したときに伸びている長さ
  const shared = slip * scale / (scale + rest), pull = Math.max(LOOSE, 1 - shared / long);
  return Math.sqrt(pull * (1 - shared / scale)) / (kind.tilt ? 1 - slip / scale : 1);
}

/**
 * 台ごと傾くトレモロの、裏のばね。台は、弦が引く力とばねが引く力の釣り合いで浮いている。
 *  寸法は交換部品の公表値（Philadelphia Luthier Tools: 線 0.050 インチ・巻いた所 2 1/32 インチ、Klein Pickups: 線 1.3mm・外径 8.5mm）。
 *  硬さ k は G d⁴ / (8 D³ N)、重さ m は線の長さから。count = 掛ける本数、arm = 支点からばねの端まで（m）で、この2つは標準的な値
 */
const COIL = { wire: 0.0013, mean: 0.0072, turns: 40, shear: 7.9e10, rho: 7850 };
export const SPRINGS = {
  count: 3, arm: 0.042, loss: 0.002,
  k: COIL.shear * COIL.wire ** 4 / (8 * COIL.mean ** 3 * COIL.turns),
  m: Math.PI * COIL.mean * COIL.turns * Math.PI * COIL.wire ** 2 / 4 * COIL.rho,
};
const SPRUNG = SPRINGS.count * SPRINGS.k * SPRINGS.arm ** 2; // ばねが台を引き戻す硬さ（N·m/rad）
/** 弦が台を引き戻す硬さ（N·m/rad） */
const strungOf = ({ tilt, r, phi }, strings, { scale, rests }) => strings.reduce((sum, { core }, i) => sum + STEEL * Math.PI * core * core / 4 / (scale + rests[i]), 0) * (tilt ? r * Math.sin(phi) : r) ** 2;

/** 離した後の揺れ。弦とばねが引き戻す硬さと、部品の回りにくさで決まる。台ごと傾かない形のばねは、弦の4割とした推定。{ hz, decay（1秒あたり） } */
export function flutterOf(kind, strings, { scale, rests }) {
  const strung = strungOf(kind, strings, { scale, rests }), stiff = kind.tilt ? strung + SPRUNG : strung * 1.4;
  const hz = Math.sqrt(stiff / kind.inertia) / (2 * Math.PI);
  return { hz, decay: -Math.log(kind.fade) * hz };
}
/** 離してから t 秒後の傾き */
export const settle = ({ hz, decay }, from, t) => from * Math.exp(-decay * t) * Math.cos(2 * Math.PI * hz * t);

// ナットから糸巻きまでの長さ（m、高い弦から）。Kemp の表1、アメリカ製のストラト
const NUTS = [0.1591, 0.1354, 0.1123, 0.0879, 0.0645, 0.0411];
/**
 * 浮いた台が、弾いた弦とほかの弦へ及ぼす影響に使う値（instrument_voice.js の yieldOf・kickOf と、instrument_play.js の揺れ）。台ごと傾く形だけ
 *  back・up = 支点から弦の当たる所まで（後ろへ・上へ、m）、strung = 弦が引き戻す硬さ、heavy = 台の回りにくさ、drag = 台の動きを止める力
 *  slopes = 弦ごとの、台が 1rad 傾いたときの高さの変わり方（倍率）、rests = 鳴らない所の長さ
 */
export function floatOf(name, strings, scale) {
  const kind = ARMS[name];
  if (!kind?.tilt) return null;
  const rests = strings.map((_, i) => (name === 'floyd' ? 0 : NUTS[Math.min(NUTS.length - 1, strings.length - 1 - i)])), way = flutterOf(kind, strings, { scale, rests }), tip = 1e-4;
  return {
    back: kind.r * Math.cos(kind.phi), up: kind.r * Math.sin(kind.phi), strung: strungOf(kind, strings, { scale, rests }), heavy: kind.inertia, drag: 2 * way.decay * kind.inertia,
    springs: SPRINGS, ...way, rests, slopes: strings.map((string, i) => (bendOf(kind, string, { scale, rest: rests[i] }, tip) - 1) / tip),
  };
}
