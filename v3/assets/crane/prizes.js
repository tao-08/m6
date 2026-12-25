/* =====================================================================
 *  assets/crane/prizes.js — 景品の一覧（名前・当たり判定・重さ・つかみ具合）
 *  点数は lib/crane.php の CRANE_PRIZES。id と stock はそちらと同じにする（tests/solo_crane.php が照合する）。見た目は models.js。
 *    shapes … 当たり判定。[種類, 寸法…, x, y, z]。原点は景品の中心
 *             ball r / box 半分の幅・高さ・奥行き / can 高さの半分・r / rod r・始点xyz・終点xyz
 *    stock  … 1ゲームで置く数
 * ===================================================================== */
const ring = (r, tube, n) => Array.from({ length: n }, (_, i) => {
  const at = (k) => [Math.cos((k / n) * Math.PI * 2) * r, 0, Math.sin((k / n) * Math.PI * 2) * r];
  return ['rod', tube, ...at(i), ...at(i + 1)];
});
const handle = (z) => [
  ['rod', .018, -.1, .24, z, -.1, .4, z],
  ['rod', .018, .1, .24, z, .1, .4, z],
  ['rod', .018, -.1, .4, z, .1, .4, z],
];

export const PRIZES = {
  // ぬいぐるみ
  penguin: { name: 'ナスペン', stock: 3, mass: .16, grip: 1.1, shapes: [['ball', .24, 0, -.08, 0], ['ball', .17, 0, .16, 0]] },
  tofu: { name: 'とうふねこ', stock: 3, mass: .16, grip: 1.1, shapes: [['box', .2, .17, .17, 0, -.02, 0], ['ball', .06, -.13, .19, 0], ['ball', .06, .13, .19, 0]] },
  bear: { name: 'きのこぐま', stock: 3, mass: .16, grip: 1.1, shapes: [['ball', .2, 0, -.13, 0], ['ball', .25, 0, .1, 0]] },
  rabbit: { name: 'ぽてうさ', stock: 3, mass: .16, grip: 1.1, shapes: [['ball', .22, 0, -.1, 0], ['ball', .17, 0, .06, 0], ['rod', .045, -.08, .2, 0, -.11, .38, 0], ['rod', .045, .08, .2, 0, .11, .38, 0]] },
  // お菓子
  sticks: { name: 'ポリポリスティック', stock: 2, mass: .1, grip: .6, shapes: [['box', .16, .26, .07, 0, 0, 0]] },
  cookies: { name: '星くずクッキー', stock: 2, mass: .14, grip: .6, shapes: [['box', .25, .09, .17, 0, 0, 0]] },
  chips: { name: 'つつポテト', stock: 2, mass: .12, grip: .6, shapes: [['can', .27, .11, 0, 0, 0]] },
  candy: { name: 'おおきなキャンディ', stock: 2, mass: .1, grip: .8, shapes: [['ball', .17, 0, 0, 0], ['ball', .08, -.24, 0, 0], ['ball', .08, .24, 0, 0]] },
  // そのほか
  bag: { name: '紙袋', stock: 1, mass: .12, grip: .7, shapes: [['box', .2, .24, .11, 0, 0, 0], ...handle(-.08), ...handle(.08)] },
  donut: { name: 'ドーナツクッション', stock: 2, mass: .14, grip: 1.1, shapes: ring(.2, .09, 8) },
  capsule: { name: '金のカプセル', stock: 1, mass: .12, grip: .35, shapes: [['ball', .17, 0, 0, 0]] },
};
