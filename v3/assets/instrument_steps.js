/*
 * =====================================================================
 *  assets/instrument_steps.js — 楽器工房（instrument_workshop.php）の工程
 * =====================================================================
 *  塗装なしの胴だけから始めて、部品を1つずつ付けていく。順番は、実物の作り方に合わせてネックの付け方で変える（ORDERS）。
 *  選ぶ欄は1枚に1項目のカードにする。選んだだけでは進まず、「次へ」で次のカードへ、最後のカードなら次の工程へ進む（advance）。
 *  選んだ結果は普段の編集と同じ項目（FaceParts.FIELDS）なので、できた楽器はそのままお気に入りに入る。
 *  普段の編集中の楽器とは別に持ち、行き来しても互いに変わらない。どちらも isim-state に保存する（instrument_sim.js）。
 *  3D の途中の姿と動きは instrument_making.js。選ぶ欄は instrument_sim.js の部品（sim.groups）を使う。
 * ===================================================================== */
import { createMover } from './instrument_making.js';
import { KNOB_SPOTS, knobAt, knobsWith } from './guitar_choice.js';
import { INNARDS, LOADED, OFF, boundsOf, isOff, missing, slice, stage, unstage } from './instrument_stage.js';
import { binding, effectOf, effectsOn, pegSwap, pegging, screwDrives, sound } from './instrument_effects.js';
import { INSTRUMENT_BURST_SWATCHES } from './face_instrument_meta.js';
import spray from './instrument_fx_spray.js';
import { RAW, SANDED, scrape } from './instrument_fx_sand.js';
import { FITS, fitOf } from './guitar_choice.js';
import { BOLT_ON, GLITTER, PRS } from './guitar_rules.js';
import { FIVE_OF } from './guitar_shapes.js';
import { knobNamesOf } from './instrument_sound.js';

const { FaceParts } = window;

/** 胴の木材。色は INSTRUMENT_COLORS、grain・flat は柾目と板目の GRAIN の番号。板目にするかは、欄の「板目」で選ぶ */
const ALDER = { name: 'アルダー', color: 19, grain: 14, flat: 15, neck: 71, board: 9 };
const ASH = { name: 'アッシュ', color: 25, grain: 17, flat: 16, neck: 74, board: 12 };
const MAPLE = { name: 'メイプル', color: 18, grain: 18, flat: 19, neck: 1, board: 0 };
export const WOODS = [
  ALDER, ASH, MAPLE,
  { name: 'マホガニー', color: 26, grain: 2, flat: 20, neck: 3, board: 15 }, { name: 'ウォルナット', color: 27, grain: 2, flat: 21, neck: 4, board: 16 }, { name: 'ローズウッド', color: 28, grain: 2, flat: 22, neck: 5, board: 1 },
  { name: 'アルダー・淡色', color: 47, grain: 14, flat: 15, neck: 72, board: 10 }, ALDER, { name: 'アルダー・濃色', color: 49, grain: 14, flat: 15, neck: 73, board: 11 },
  { name: 'アッシュ・淡色', color: 46, grain: 17, flat: 16, neck: 75, board: 13 }, ASH, { name: 'アッシュ・飴色', color: 48, grain: 17, flat: 16, neck: 76, board: 14 },
  { name: 'メイプル・淡色', color: 46, grain: 18, flat: 19, neck: 20, board: 2 }, MAPLE, { name: 'メイプル・飴色', color: 48, grain: 18, flat: 19, neck: 9, board: 5 },
];
export const WOOD_ORDER = [0, 6, 8, 1, 9, 11, 2, 12, 14, 3, 4, 5]; // 見せる順。途中の楽器には番号で残るので、WOODS は末尾へ足し、間を詰めない
export const FLAT_GRAINS = [3, 15, 16, 19, 20, 21, 22]; // 3 はどの木でもない板目。形の標準と、前に保存した楽器に残る
export const woodAs = (wood, flat) => ({ ...wood, grain: flat ? wood.flat : wood.grain });
/** 選び直すと、工程に入ったときの取り付けの動きをもう一度見せる欄 */
const REPLAYS = { inlay: ['Inlay', 'InlayColor'], fret: ['Fret'], join: ['Plate'] };
export const NECK_PAINTS = [6, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18, 19]; // gtWood・baWood の塗装。残りは木
export const isNeckPaint = (i) => NECK_PAINTS.includes(i) || FaceParts.neckPaintOf(i) >= 0; // 胴の色から選んだものも塗装
const GIBSON = { gt: [2, 5, 6, 7, 8, 9, 21, 22], ba: [] }; // 初めの木材をマホガニーにする形

const STEPS = [
  { id: 'body', name: 'ボディ', adds: ['body'] },
  { id: 'bind', name: 'バインディング', adds: ['bind'] },
  { id: 'paint', name: '塗装', adds: [] },
  { id: 'figure', name: '柄', adds: [] },
  { id: 'age', name: '加工', adds: [] },
  { id: 'neck', name: 'ネック', adds: ['neck'] },
  { id: 'board', name: '指板', adds: ['board'] },
  { id: 'inlay', name: 'インレイ', adds: ['inlay'] },
  { id: 'fret', name: 'フレット', adds: ['fret'] },
  { id: 'varnish', name: 'ネックの塗装', adds: [] },
  { id: 'nut', name: 'ナット', adds: ['nut'] },
  { id: 'peg', name: 'ペグ', adds: ['peg', 'gscrew'] },
  { id: 'join', name: 'ネック取り付け', adds: ['bolt', 'nscrew'] },
  { id: 'wiring', name: '電装', adds: ['pickup', 'pscrew', 'pot', 'switch', 'jack', 'shaft', 'stem', 'coil', 'wire'] },
  { id: 'cover', name: 'ピックガード', adds: ['guard', 'screw', 'moat', 'lid'] },
  { id: 'mount', name: 'ピックガード取り付け', adds: ['screw', 'moat', 'lid'] }, // 電装を板に組む形だけ（order）
  { id: 'bridge', name: 'ブリッジ', adds: ['bridge', 'bscrew'] },
  { id: 'knob', name: 'ノブ', adds: ['knob', 'tip'] },
  { id: 'pin', name: 'ストラップピン', adds: ['pin', 'ascrew'] },
  { id: 'finish', name: '仕上げ', adds: [] },
  { id: 'done', name: '完成', adds: ['string'] },
];
/**
 * 工程の順番。工場の記録と写真で確かめた順で、普段の編集のタブの分け方とは関係ない。
 * ネックは単体で仕上げてから胴に付ける。選ぶ物の無い工程は、動きが終わると次へ進む（go）。
 *   bolt = ネックをボルトで留める形。別々に塗り、ペグまで付けたネックを留めてから、ピックガードとブリッジを付ける。ナットは塗る前、ピンは電装の前（Fender の公式写真と見学の写真）
 *   gibson = 接着してから塗る。ナットは塗る前。塗ったあとはペグ → ピン → 電装とノブ → ブリッジと弦（Gibson USA の工場見学の動画）
 *   prs = 接着してから塗る。ピン → ペグ → ブリッジ → 電装 → ナット → 弦（PRS 公式の組み立ての動画。ノブの前後は未確認）
 *   rick = 接着してから塗る。ペグ・ブリッジ・ナットを付けてから電装（4003 の工場の写真。ナットがブリッジのあとなのは、低い解像度の写真1枚から）
 *   acoustic = 別々に塗ってから接着し、そのあとフレット → ブリッジ → ナット → ペグ（Yamaha の説明と、島村楽器の掛川工場の見学。ピックガードとピンは最後（Martin の製造責任者の説明。工場では弦を張ったあと））
 *   set = そのほかの接着の形。グレッチは、接着してから塗り、ペグ・ブリッジ・電装を付ける（カスタムショップの見学の動画）。ナットとピンの前後は未確認
 * バインディングは、ネックを付ける前の白木の胴に巻く（グレッチと Gibson の動画）。描いた f字孔（drawn）は塗装のうちなので、胴を塗るまで出さない。
 * つまみがピックガードやコントロールプレートに付く形は、ピックガードを先に選び、電装を板に組んでから胴に載せる（own.board）。
 *   pickups = ピックアップも板に付く形（ストラト）。ピックガード → 電装 → 取り付け
 *   pots = ピックアップは胴に付く形（ジャズマスター、テレキャスター）。取り付けの中で、胴にピックアップを付ける → 板を載せる
 * ノブは、ボルトの形だけ、板を載せる前に付ける（Fender の公式写真）。リッケンバッカーは最後（工場の写真の板に、ノブが無い）
 */
const NECK_WORK = ['neck', 'board', 'inlay', 'fret'];
const PAINTING = ['paint', 'figure', 'age'];
/** 木そのものの木目（なしを含む）。木材のカードで決まる */
const NATURAL = [0, ...FaceParts.WOOD_GRAINS];
/** 選ぶ物がこの数までの欄は、楽器を大きく映す */
const FEW = 10;
const HARDWARE = ['wiring', 'cover', 'bridge', 'knob'];
const ORDERS = {
  bolt: ['body', 'bind', ...PAINTING, ...NECK_WORK, 'nut', 'varnish', 'peg', 'join', 'pin', ...HARDWARE, 'finish', 'done'],
  gibson: ['body', 'bind', ...NECK_WORK, 'join', 'nut', ...PAINTING, 'peg', 'pin', 'wiring', 'cover', 'knob', 'bridge', 'finish', 'done'],
  prs: ['body', 'bind', ...NECK_WORK, 'join', ...PAINTING, 'pin', 'peg', 'bridge', 'wiring', 'cover', 'knob', 'nut', 'finish', 'done'],
  rick: ['body', 'bind', ...NECK_WORK, 'join', ...PAINTING, 'peg', 'bridge', 'nut', 'wiring', 'cover', 'knob', 'pin', 'finish', 'done'],
  acoustic: ['body', 'bind', ...PAINTING, 'neck', 'board', 'inlay', 'varnish', 'join', 'fret', ...HARDWARE.filter((id) => id !== 'cover'), 'nut', 'peg', 'cover', 'pin', 'finish', 'done'],
  set: ['body', 'bind', ...NECK_WORK, 'join', ...PAINTING, 'nut', 'peg', 'bridge', 'wiring', 'cover', 'knob', 'pin', 'finish', 'done'],
};
const MAKERS = { gibson: { gt: [2, 5, 6, 7, 8, 21, 22], ba: [] }, prs: { gt: [PRS], ba: [] }, rick: { gt: [16, 17, 18, 19], ba: [12, 13] }, acoustic: { gt: [FaceParts.ACOUSTIC], ba: [] } };
const [PICKUP, KNOBS] = [['pickup', 'coil', 'pscrew'], ['knob', 'tip']];
const BOARDS = ['pot', 'switch', 'jack', 'shaft', 'stem', 'wire'];
const BOLTED = { gt: BOLT_ON.gt, ba: [...BOLT_ON.ba, 6] }; // TRBX は板を使わず、4本のボルトで直に留める

/** 項目を変えたときに付け直す部品。ここに無い項目は色や木目なので、吹き付けて変える */
const PART_OF = {
  Guard: ['guard', 'screw'], Rest: ['guard', 'screw'], Lid: ['lid', 'screw'], PuF: ['pickup', 'pscrew'], PuC: ['pickup', 'pscrew'], PuR: ['pickup', 'pscrew'], PuRing: ['pickup', 'pscrew'], Fence: ['pickup', 'pscrew'], Arm: ['bridge', 'bscrew'], Bridge: ['bridge', 'bscrew'], Pin: ['pin', 'ascrew'], Plate: ['bolt', 'nscrew'], String: ['string'],
  Bind: ['bind'], Nut: ['nut'], Peg: ['peg', 'gscrew'], PegButton: ['peg', 'gscrew'], Knob: ['knob', 'shaft', 'stem'], Knobs: ['knob', 'stem'], Tip: ['tip'], Wrap: ['string'],
};

/**
 * sim = instrument_sim.js が渡すもの。
 *   kind()・parts()・object()・spots 今の楽器、setParts(変更)、look・render・canvas 3D、groups 選ぶ欄、
 *   pack()・unpack() 編集中の楽器の取り出しと入れ替え、redraw() 画面の作り直し
 */
export function createSteps({ sim, stepsEl, navEl, el }) {
  let on = false;
  let other = null; // 組み立てている間は普段の楽器、普段の間は組み立て中の楽器
  let own = null; // 組み立てだけが持つもの { step, card, wood, neck, painted }（それぞれ gt・ba）
  const mover = createMover({ canvas: sim.canvas, render: sim.render, look: sim.look });

  const fresh = () => ({ step: { gt: 'body', ba: 'body' }, card: { gt: 0, ba: 0 }, wood: {}, neck: {}, painted: {}, board: {}, figure: {}, varnished: {}, seated: {}, screwed: {} });
  const pre = () => sim.kind();
  let seat = 0; // ノブを付ける所。-1 は全部
  let landing = []; // いま初めてノブを付けた所
  let glance = false; // 胴の塗装の艶を選ぶ欄を出している（胴に光が映る角度から見る）
  let zoom = ''; // 寄って見る欄を出している。'tip' = スイッチの先（後ろの数字は、選んだスイッチの番号）、'neck' = ネックのネジ
  const value = (name) => sim.parts()[pre() + name];
  const headless = () => pre() === 'gt' && FaceParts.HEADLESS_GT.includes(value('Shape'));
  const acoustic = () => pre() === 'gt' && value('Shape') === FaceParts.ACOUSTIC;
  const inside = () => sim.object()?.children[0].userData.inside || {};

  /** 胴の範囲。3D を作り直すまで覚えておく */
  function bodyBox() {
    const mesh = sim.object().children[0];
    return mesh.userData.bodyBox ||= boundsOf(slice(mesh.geometry, (name) => name === 'body'));
  }

  /** ネックだけの範囲 */
  function neckBox() {
    const mesh = sim.object().children[0];
    return mesh.userData.neckBox ||= boundsOf(slice(mesh.geometry, (name) => name === 'neck' || name === 'board' || name === 'peg'));
  }

  /** ネックの付け方とメーカーで決まる、工程の順番（ORDERS） */
  function joint() {
    const shape = value('Shape');
    const like = pre() === 'ba' ? FIVE_OF[shape] ?? shape : shape; // 5弦は、もとの4弦と同じ
    return BOLTED[pre()].includes(like) ? 'bolt' : Object.keys(MAKERS).find((maker) => MAKERS[maker][pre()].includes(like)) || 'set';
  }
  /** 胴とネックを別々に塗る形か */
  const apart = () => ORDERS[joint()].includes('varnish');
  /** 今の姿で、電装が付く板。無ければ undefined */
  const carry = () => sim.object()?.children[0].userData.carry;
  /** 電装を板に組んでから胴に載せる形か。途中でピックガードを外しても、工程の順番は変えない */
  const boarded = () => own.board[pre()]; // 3D を作り直すたびに dress() で覚える
  /* ネジは、付ける工程のネジの色の欄で選ぶまで出さない。kind = guitar_screws.js の SCREW_PARTS */
  const SCREWS = { pickup: 'pscrew', neck: 'nscrew', peg: 'gscrew', guard: 'screw', bridge: 'bscrew', pin: 'ascrew' };
  const screwStep = (kind) => ({ pickup: boarded() === 'pots' ? 'mount' : 'wiring', neck: 'join', guard: shutAt() })[kind] || kind;
  const screwDone = (kind) => Boolean(own.screwed?.[`${pre()}:${kind}`]);
  const setScrewed = (kind) => { (own.screwed ||= {})[`${pre()}:${kind}`] = true; };
  /** 工程 id の時点で、まだ締めていないネジの種類 */
  const waiting = (id) => Object.keys(SCREWS).filter((kind) => !screwDone(kind) && sim.object()?.children[0].userData.choices?.screws?.includes(kind) && stepIndex(id) <= stepIndex(screwStep(kind)));
  const hiddenAt = (id) => waiting(id).map((kind) => SCREWS[kind]);
  /** ノブを、板を載せる前に付ける形か */
  const knobsFirst = () => joint() === 'bolt';
  const order = () => ORDERS[joint()].flatMap((id) => (!boarded() ? [id] : id === 'wiring' ? ['cover', 'wiring', ...(knobsFirst() ? ['knob'] : []), 'mount'] : id === 'cover' || id === 'knob' && knobsFirst() ? [] : [id]));
  /** 胴に載せる前に、板だけを見せる工程か */
  const onBench = (id) => Boolean(carry()) && stepIndex(id) >= stepIndex('cover') && stepIndex(id) < stepIndex('mount');
  /** 板を胴に載せて、穴がふさがる工程 */
  const shutAt = () => (boarded() ? 'mount' : 'cover');
  /** 板に組んだ部品。ノブを付けるまでは、軸が見える */
  const loaded = (id) => LOADED.filter((name) => (KNOBS.includes(name) ? stepIndex(id) >= stepIndex('knob') : name !== 'shaft' || stepIndex(id) < stepIndex('knob')) && (!PICKUP.includes(name) || boarded() === 'pickups' || id === 'mount'));
  /** ノブが付く場所の数と、付けたノブ [true…] */
  const knobCount = () => Math.min(KNOB_SPOTS, sim.object()?.children[0].userData.knobs?.length || 0);
  const seats = () => Array.from({ length: sim.object()?.children[0].userData.knobs?.length || 0 }, (_, n) => n >= KNOB_SPOTS || Boolean(own.seated[pre()]?.[n]));
  const stepIndex = (id) => order().indexOf(id);
  const stepOf = (id) => STEPS.find((s) => s.id === id);
  /** その工程で付く部品 */
  const addsOf = (id) => [...(id === 'cover' && boarded() ? ['guard'] : stepOf(id).adds)];
  /** 胴に付ける前のネックだけを見せる工程か */
  const alone = (id) => stepIndex(id) >= stepIndex('neck') && stepIndex(id) < stepIndex('join') && (NECK_WORK.includes(id) || ['varnish', 'nut', 'peg'].includes(id));

  /** 今の形で通る工程 */
  function route() {
    const rear = Boolean(inside().rear);
    return order().map(stepOf).filter(({ id }) => !(id === 'peg' && headless()) && !(id === 'nut' && !sim.groups.nut().length)
      && !(id === 'age' && value('Age') === GLITTER)
      && !(acoustic() && ['wiring', 'knob'].includes(id))
      && !(id === 'cover' && !sim.groups.hasGuard() && (!rear || boarded())));
  }
  const nameOf = ({ id, name }) => (id === 'cover' && !sim.groups.hasGuard() ? '裏蓋' : id === 'mount' && boarded() === 'pots' ? '取り付け' : id === 'join' && joint() !== 'bolt' ? 'ネック接着' : name);
  const current = () => {
    const steps = route();
    const at = Math.max(0, stepIndex(own.step[pre()]));
    return steps.find((s) => stepIndex(s.id) >= at) || steps.at(-1);
  };

  /* ----- 途中の姿 ----- */
  /** 空洞の胴の電装は、表の板を外して見せる。そのとき、板に付いた物も一緒に外す */
  const onTop = (id) => (id === 'wiring' && inside().hollow ? ['bridge', 'bscrew', 'drawn'] : []);
  /** 工程 id を終えた姿 { show, cavity }。neck = 胴に付ける前のネックだけの姿 */
  function stateAt(id, neck = alone(id)) {
    const state = builtAt(id, neck);
    const hidden = [...hiddenAt(id), ...(id === 'wiring' && unfitted() ? BOARDS : [])];
    return { ...state, show: state.show.filter((name) => !hidden.includes(name)) };
  }
  /** 電装は、ピックアップを選んでから取り付ける（fit）。選ぶ物がある間は、ポットと線を出さない */
  const unfitted = () => !own.fitted?.[pre()] && panel('wiring').length > 0;
  function builtAt(id, neck) {
    const n = stepIndex(id);
    if (onBench(id)) return { show: id === 'cover' ? ['guard'] : loaded(id), cavity: [], bench: true, ...(id === 'knob' && { seated: seats() }) };
    const shut = stepIndex(shutAt());
    const loose = n < stepIndex('join'); // まだネックが付いていない
    const drawn = own.painted[pre()] && n >= stepIndex('paint') ? ['drawn'] : [];
    const show = order().slice(0, n + 1).filter((step) => (neck ? alone(step) : !loose || !alone(step))).flatMap(addsOf).concat(neck ? [] : drawn);
    const closed = n >= shut && !isOff(value('Off'), 'Guard');
    const none = missing(sim.parts(), pre());
    if (neck) return { show: show.filter((name) => !none.hide.includes(name)), cavity: show.includes('peg') && !none.cavity.includes('head') ? [] : ['head'] };
    const knobs = n >= stepIndex('knob');
    const cavity = [show.includes('neck') && (!show.includes('peg') || none.cavity.includes('head')) && 'head', loose && 'pocket', (n < stepIndex('bridge') || none.cavity.includes('bridge')) && 'bridge', !closed && 'route', n < shut && 'rear', id === 'wiring' && !closed && 'hollow'].filter(Boolean);
    return { show: show.filter((name) => !none.hide.includes(name) && !onTop(id).includes(name) && !(!closed && n >= shut && name === 'moat') && !(closed && INNARDS.includes(name)) && !(knobs && name === 'shaft')), cavity, ...(id === 'knob' && { seated: seats() }) };
  }

  /** 工程ごとの見る所 { spot: 高さの名前（または y）, dx・dy ずらす分(m), w・h 写す広さ(m), yaw, pitch }。behind = 裏から */
  function viewOf(id, behind = false) {
    const { spots, choices } = sim.object()?.children[0].userData || {};
    const tip = zoom.startsWith('tip') && id === 'knob' && (choices?.tips[zoom.slice(3)] || spots?.tip);
    if (tip) return { yaw: 0.2, pitch: -0.45, y: tip.y, dx: tip.x, w: 0.11, h: 0.13 }; // 小さい部品なので寄る
    if (zoom === 'neck' && id === 'join') return { yaw: Math.PI + 0.5, pitch: 0.3, spot: 'plate', w: 0.13, h: 0.16 };
    if (glance && id === 'paint') return { ...viewAt(id, behind), yaw: -0.45, pitch: -0.5 }; // 前の灯り（instrument_real.js の lamps）が映る向き
    return viewAt(id, behind);
  }
  function viewAt(id, behind) {
    const whole = { spot: null, w: 0.46, h: 1.14 };
    const { min, max } = bodyBox();
    let body = { y: (min.y + max.y) / 2, w: (max.x - min.x) * 1.22, h: (max.y - min.y) * 1.16 };
    if (onBench(id)) { // 板だけを大きく写す
      const points = carry().rings.flat();
      const [xs, ys] = [0, 1].map((k) => points.map((q) => q[k])).map((list) => [Math.min(...list), Math.max(...list)]);
      body = { y: (ys[0] + ys[1]) / 2, dx: (xs[0] + xs[1]) / 2, w: (xs[1] - xs[0]) * 1.35, h: (ys[1] - ys[0]) * 1.3 };
    }
    if (alone(id) && id !== 'peg' && id !== 'nut') { // 細長いネックは、画面いっぱいに入れる
      const { min, max } = neckBox();
      return { yaw: behind ? Math.PI - 0.25 : 0.25, pitch: 0.12, y: (min.y + max.y) / 2, w: (max.x - min.x) * 1.3, h: (max.y - min.y) * 1.08 };
    }
    const painted = apart() ? body : whole;
    const peg = { spot: 'peg', dx: 0.02, w: 0.27, h: 0.28 };
    const view = {
      body, bind: body, grain: painted, paint: painted, figure: painted, age: painted, join: whole, finish: whole, done: whole,
      nut: peg, peg, fret: whole, pin: whole,
      wiring: body, cover: body, mount: body, bridge: { spot: 'bridge', w: 0.34, h: 0.42 }, knob: knobView(),
    }[id];
    return { yaw: behind ? Math.PI - 0.25 : 0.25, pitch: 0.12, ...view };
  }

  /** ノブの並ぶ所を、手前の低い所から見る。軸が画面の上を向き、ノブが真上から落ちてくる */
  function knobView() {
    const at = sim.object()?.children[0].userData.knobs || [];
    if (!at.length) return {};
    const [xs, ys] = ['x', 'y'].map((k) => at.map((q) => q[k])).map((list) => [Math.min(...list), Math.max(...list)]);
    return { y: (ys[0] + ys[1]) / 2 + 0.03, dx: (xs[0] + xs[1]) / 2, w: xs[1] - xs[0] + 0.13, h: ys[1] - ys[0] + 0.16, yaw: 0.12, pitch: -0.75 };
  }

  /** 工程 id に進むときの動き。電装と裏蓋は、裏から見る番を分ける */
  function phasesOf(id, before, only = null) { // 電装の only: 'pickups' = 選ぶ前にピックアップだけ、'boards' = 選んだ後に残り
    const later = [...effectsOn.enter(id).flatMap((effect) => effect.holds || []), ...hiddenAt(id)]; // 加工の動きが自分で付ける部品と、まだ出さないネジ
    const { hide } = missing(sim.parts(), pre());
    const adds = addsOf(id).filter((name) => !later.includes(name) && !hide.includes(name));
    const held = stateAt(before, alone(id));
    const rear = Boolean(inside().rear);
    const group = [];
    const push = (list, view, cavity = held.cavity, still = []) => { // still = 動かさずに見せる部品
      const names = list.filter((name) => !later.includes(name)); // 加工の動きが自分で付ける部品は、飛ばさない
      const earlier = group.flatMap((g) => g.names);
      group.push({ names, view, cavity, show: [...held.show.filter((name) => !onTop(id).includes(name)), ...earlier, ...names, ...still] });
    };
    if (onBench(id)) {
      const pickups = boarded() === 'pickups' ? [PICKUP] : [];
      const parts = { cover: [['guard']], wiring: [...(only === 'boards' ? [] : pickups), ...(only === 'pickups' ? [] : [BOARDS])], knob: [['tip']] }[id];
      for (const names of parts) push(names, viewOf(id, id === 'wiring' && only !== 'pickups'), [], only === 'boards' && pickups.length ? ['pickup', 'coil'] : []);
      for (const phase of group) phase.bench = true;
      return group;
    }
    if (id === shutAt() && carry()) {
      const { show, cavity } = stateAt(order()[stepIndex('cover') - 1], false);
      const names = loaded(id).filter((name) => !hiddenAt(id).includes(name)); // 胴に直に付くピックアップのネジは、色を選んでから締める
      group.push({ names, view: viewOf(id), show, cavity, load: 'rest' }, { names, view: viewOf(id), show, cavity, load: 'board', together: true });
      push(['screw'], viewOf(id), cavity, ['moat']); // 載せた板をネジで留める
      if (rear) push(['lid'], viewOf(id, true), cavity, ['moat']);
      if (rear) push([], viewOf(id), cavity, ['moat']);
    } else if (id === 'mount') {
      if (rear) push(['lid'], viewOf(id, true));
    } else if (id === 'wiring') {
      const cavity = [...held.cavity, 'hollow'];
      if (only !== 'boards') push(PICKUP, viewOf(id), cavity);
      if (only !== 'pickups') push(BOARDS, viewOf(id, rear), cavity, only === 'boards' ? ['pickup', 'coil'] : []);
    } else if (id === 'cover') {
      if (sim.groups.hasGuard()) push(['guard'], viewOf(id), held.cavity, ['moat']); // ピックアップの周りの溝は飛ばさない
      push(['screw'], viewOf(id), held.cavity, ['moat']);
      if (rear) push(['lid'], viewOf(id, true), held.cavity, ['moat']);
      if (rear && sim.groups.hasGuard()) push([], viewOf(id), held.cavity, ['moat']); // 表に戻る
    } else if (id === 'join') { // 仕上げたネックをまとめて差し込む。ボルトの形は、裏からボルトで留める
      const neck = order().filter(alone).flatMap(addsOf).filter((name) => !hide.includes(name));
      const cavity = [...held.cavity, ...(neck.includes('peg') ? [] : ['head'])];
      push(neck, viewOf(id), cavity);
      Object.assign(group[0], { together: true, by: [0, 0.3, 0.1] });
    } else if (id === 'knob') push(['tip'], viewOf(id)); // ノブは、選ぶたびに1つずつ付ける
    else if (id !== 'body') push(adds, viewOf(id), alone(id) && id !== 'peg' ? stateAt(id).cavity : held.cavity); // ペグは、穴の開いたヘッドに差す
    return group;
  }

  /** 工程を移る。1つ先へ進むときだけ、部品を付ける動きを見せる */
  function go(id, card = 0) {
    const from = current().id;
    if (from === id) return;
    stay();
    if (seatRest()) { stay = mover.after(() => go(id, card)); return; } // 残りのノブを付けてから進む
    fitting = false;
    mover.skip();
    own.card[pre()] = card;
    zoom = '';
    own.step[pre()] = id;
    const steps = route();
    const ahead = steps.findIndex((s) => s.id === id) === steps.findIndex((s) => s.id === from) + 1;
    if (ahead && id === 'knob') delete own.seated[pre()]; // ノブの工程に入ったら、ノブを順に落とす
    const whole = () => { if (id === 'done') stay = mover.after(() => { unstage(sim.object()); sim.render(); }); };
    const last = { ...stateAt(id), view: viewOf(id, lastBehind(id)) };
    sim.home(last.view);
    sim.redraw();
    sandedTone();
    sound.wake();
    if (ahead) {
      const view = last.view;
      const plays = (list) => ({ list: list.map((effect) => ({ effect })), more: { sim, painted: Boolean(own.painted[pre()]), from: sim.parts(), home: view } });
      const leaving = plays(effectsOn.leave(from, { painted: own.painted[pre()], gloss: value('BodyFinish') <= 1 && !own.buffed?.[pre()] })); // 磨き終えた塗装は、もう磨かない
      if (leaving.list.some(({ effect }) => effect.id === 'buff')) (own.buffed ||= {})[pre()] = true;
      for (const kind of waiting(from).filter((k) => screwStep(k) === from)) { setScrewed(kind); leaving.list.push({ effect: screwDrives[kind] }); } // 色を選ばずに進むときは、そのまま締める
      const entering = plays(effectsOn.enter(id).filter(({ id: name }) => name !== 'tune' || !missing(sim.parts(), pre()).hide.includes('string')));
      const choosing = id === 'wiring' && panel(id).length > 0; // ピックアップを選ぶ間は、ハンダ付けをしない
      const phases = phasesOf(id, from, choosing ? 'pickups' : null);
      const attach = () => mover.attach(sim.object(), phases, last, () => { if (!choosing) mover.play(entering.list, entering.more); });
      if (leaving.list.length) { stage(sim.object(), stateAt(from)); mover.play(leaving.list, { ...leaving.more, next: attach }); }
      else attach();
      whole();
      if (id === 'wiring' && !choosing) proceed(); // 選ぶ物が無ければ、付け終わったら次へ
      if (id === 'knob') defer(() => { if (seatRest()) sim.redraw(); });
      // ネックの塗装は、初めに入ったときに塗っておく
      if (id === 'varnish' && !own.varnished[pre()]) stay = mover.after(() => { own.varnished[pre()] = true; sim.setParts({ [`${pre()}NeckFinish`]: 0 }); });
    } else {
      stage(sim.object(), last);
      mover.turnTo(last.view);
      whole();
    }
  }
  /** 今の動きが終わってから fn を呼ぶ。stay() でやめる。動きを始める前に呼んでもよい */
  function defer(fn) {
    let cancel = () => {};
    const handle = requestAnimationFrame(() => { cancel = mover.after(fn); });
    stay = () => { cancelAnimationFrame(handle); cancel(); };
  }
  /** 「電装系取付け中…」を出して、動きが終わったら次の工程へ */
  function proceed() {
    const steps = route();
    const next = steps[steps.indexOf(current()) + 1];
    if (!next) return;
    fitting = true;
    sim.redraw();
    defer(() => go(next.id));
  }
  /** 選んだピックアップのあとに、ポットと線を付けてハンダ付けする */
  function fit() {
    const steps = route();
    const before = steps[steps.indexOf(current()) - 1]?.id ?? current().id;
    stay();
    mover.skip();
    (own.fitted ||= {})[pre()] = true;
    const view = viewOf('wiring', lastBehind('wiring'));
    const last = { ...stateAt('wiring'), view };
    const more = { sim, painted: Boolean(own.painted[pre()]), from: sim.parts(), home: view };
    sim.home(view);
    sound.wake();
    mover.attach(sim.object(), phasesOf('wiring', before, 'boards'), last, () => mover.play(effectsOn.enter('wiring').map((effect) => ({ effect })), more));
    proceed();
  }
  /** 塗る前の胴は、研磨の前は暗く、研磨のあとは明るくする。作り直していない 3D にも効くように、材質の色で掛ける */
  function sandedTone() {
    const source = sim.object()?.children[0];
    if (!on || !source || !Array.isArray(source.material)) return;
    const raw = !own.painted[pre()] && stepIndex(current().id) < stepIndex('paint');
    source.material.forEach((skin, i) => {
      if (!source.geometry.userData.finishes[i]?.startsWith('body')) return;
      const base = skin.userData.base ||= skin.color.clone();
      skin.color.copy(base);
      const [r, g, b] = raw ? RAW : SANDED;
      if (!own.painted[pre()]) skin.color.multiply({ r, g, b });
    });
  }
  /** ネジの色を選べる工程で、そのネジが裏にあるもの */
  const screwsBehind = (id) => id === 'join' || id === 'peg' || id === 'cover' && !sim.groups.hasGuard();
  const lastBehind = (id) => id === 'wiring' && (Boolean(inside().rear) || onBench(id)) || id === 'cover' && !sim.groups.hasGuard();

  /* ----- 選んだ中身 ----- */
  const gibson = () => GIBSON[pre()].includes(value('Shape'));
  const woodAt = () => WOODS.indexOf(WOODS[own.wood[pre()] ?? (gibson() ? 3 : 0)]); // 同じ木を指す番号は、見せる方に寄せる
  const neckAt = () => own.neck[pre()] ?? (gibson() ? 3 : 1);
  const flatNow = () => own.flat?.[pre()] ?? FLAT_GRAINS.includes(value('Grain'));
  const woodOf = () => woodAs(WOODS[woodAt()], flatNow());
  /** 塗装なしの胴の色と木目 */
  const unpainted = (wood) => {
    const p = pre();
    return { [`${p}Color`]: wood.color, [`${p}Grain`]: wood.grain, [`${p}GrainDepth`]: 1, [`${p}GrainBody`]: 1, [`${p}Metallic`]: 0, [`${p}Age`]: 0, [`${p}BodyFinish`]: 3, ...(p === 'gt' ? { gtBack: 0 } : {}) };
  };

  /** 形かモデルを選んだとき。色・木目・ネックは選んだ木のまま、部品はその形の標準にする */
  function shapeParts(shape, model = 0) {
    const p = pre();
    delete own.pattern?.[p];
    delete own.buffed?.[p];
    delete own.fitted?.[p];
    const mahogany = GIBSON[p].includes(shape);
    own.painted[p] = false;
    own.board[p] = false;
    delete own.figure[p];
    delete own.varnished[p];
    delete own.seated[p];
    return { ...sim.standard(p, shape, model), ...unpainted(woodAs(WOODS[own.wood[p] ?? (mahogany ? 3 : 0)], flatNow())), [`${p}Bind`]: 0, [`${p}Wood`]: own.neck[p] ?? (mahogany ? 3 : 1), [`${p}Head`]: p === 'gt' && shape === FaceParts.ACOUSTIC ? 3 : 0, [`${p}NeckFinish`]: 3, ...(own.wood[p] === undefined ? {} : { [`${p}Neck`]: WOODS[own.wood[p]].board }) };
  }

  function pickWood(i) {
    own.wood[pre()] = i;
    delete own.pattern?.[pre()];
    const wood = woodAs(WOODS[i], flatNow());
    own.neck[pre()] = wood.neck; // ネックと指板も同じ木にする。あとから別の木に選び直せる
    const neck = { [`${pre()}Wood`]: wood.neck, [`${pre()}Neck`]: wood.board };
    sim.setParts(own.painted[pre()] ? { [`${pre()}Grain`]: value('Grain') && wood.grain, ...neck } : { [`${pre()}Color`]: wood.color, [`${pre()}Grain`]: wood.grain, ...neck });
  }

  function pickFlat(on) {
    (own.flat ||= {})[pre()] = on;
    pickWood(woodAt());
  }

  /** 塗る。初めて塗るときは、塗装の艶を形の標準に戻す。単色は木目を隠し、バーストは木目を残す */
  function paint(color) {
    const p = pre();
    const first = !own.painted[p];
    own.painted[p] = true;
    if (value('Grain')) own.figure[p] = value('Grain'); // 単色からバーストに替えたら戻す
    const chosen = own.pattern?.[p]; // 選んだ柄は、塗り替えても残す
    const keep = own.keep?.[p]; // 「木目を残す」を選んだあとは、色に合わせて変えない
    const grain = keep === undefined ? chosen ?? (INSTRUMENT_BURST_SWATCHES[color] ? own.figure[p] ?? 0 : 0) : keep ? chosen || own.figure[p] || woodOf().grain : 0;
    sim.setParts({ [`${p}Color`]: color, [`${p}Grain`]: grain, ...(first ? { [`${p}BodyFinish`]: 0, ...(apart() ? {} : { [`${p}NeckFinish`]: 0 }) } : {}) });
  }
  /** n か所目（-1 は全部）に kind のノブを付ける。軸の上へ落とす */
  function pickKnob(n, kind) {
    const p = pre(), spots = n < 0 ? Array.from({ length: knobCount() }, (_, i) => i) : [n];
    const [all, each] = n < 0 ? [kind, 0] : [0, knobsWith(sim.parts(), p, knobCount(), n, kind)];
    landing = spots.filter((i) => !own.seated[p]?.[i]);
    for (const i of spots) (own.seated[p] ||= [])[i] = true;
    if (each !== sim.parts()[`${p}Knobs`] || all !== sim.parts()[`${p}Knob`]) sim.setParts({ [`${p}Knob`]: all, [`${p}Knobs`]: each });
    else { sim.redraw(); drop(spots); }
  }
  /** 選ばずに進んだ所には、今のノブを付ける */
  function seatRest(only = null) {
    const list = Array.from({ length: knobCount() }, (_, n) => n).filter((n) => !own.seated[pre()]?.[n] && (only === null || n === only));
    if (current().id !== 'knob' || !list.length) return false;
    for (const n of list) (own.seated[pre()] ||= [])[n] = true;
    drop(list);
    return true;
  }
  function drop(list) {
    const state = stateAt('knob');
    sound.wake();
    mover.attach(sim.object(), [{ ...state, names: [], drop: list }], state);
  }
  /** 塗った下の木目を残すか */
  function keepGrain(on) {
    const p = pre();
    (own.keep ||= {})[p] = on;
    if (value('Grain')) own.figure[p] = value('Grain');
    sim.setParts({ [`${p}Grain`]: on ? own.pattern?.[p] || own.figure[p] || woodOf().grain : 0 });
  }
  let stripping = false; // 塗装を落とすときは、吹かずに削る
  function strip() {
    const p = pre();
    stripping = Boolean(own.painted[p]);
    own.painted[p] = false;
    const { [`${p}GrainDepth`]: depth, ...bare } = unpainted(woodOf());
    sim.setParts({ ...bare, [`${p}Grain`]: value('Grain') || own.figure[p] || woodOf().grain, ...(apart() ? {} : { [`${p}Wood`]: neckAt(), [`${p}NeckFinish`]: 3 }) });
  }

  /* ----- 選ぶ欄 ----- */
  function panel(id = current().id) {
    const g = sim.groups;
    const p = pre();
    const has = (name) => FaceParts.FIELDS[p + name];
    const pickups = () => [...g.pickups().map((group) => {
      if (group.classList.contains('isim-pickup-screws')) return screwCard('pickup')(group);
      if (titleOf(group).endsWith('ピックアップ')) group.classList.add('isim-card--pickup'); // 「なし」は色の欄が出ないが、楽器の大きさは変えない（instrument_sim.css）
      return group;
    }), ...g.toggles(['Fence'])];
    const closing = () => [...g.toggles(['Lid', 'Rest']), ...g.screws('guard').map(screwCard('guard'))];
    switch (id) {
      case 'body': return [
        g.shape(), ...g.models(),
        g.woods('ボディの木材', WOODS.map((w) => woodAs(w, flatNow())), WOOD_ORDER, own.painted[p] ? null : woodAt(), pickWood, flatNow(), pickFlat),
        ...g.toggles(['FHole']),
      ];
      case 'bind': return g.bind();
      case 'figure': return g.patterns(!own.painted[p] || (own.keep?.[p] ?? Boolean(INSTRUMENT_BURST_SWATCHES[value('Color')])) ? woodOf().grain : 0); // 単色は木目を隠す
      case 'paint': return g.paint({
        painted: Boolean(own.painted[p]), bare: woodOf(), paint, strip, keepGrain,
        necks: apart() ? null : (i) => isNeckPaint(i) || i === neckAt() || i === value('Wood'), bareNeck: neckAt(),
      });
      case 'age': return g.age();
      case 'neck': return g.neckWoods(neckAt(), (i) => { own.neck[p] = i; sim.setParts({ [`${p}Wood`]: i }); });
      case 'board': return g.boardWoods();
      case 'inlay': return g.inlay();
      case 'fret': return g.fret();
      case 'varnish': return [
        g.neckPaint((i) => isNeckPaint(i) || i === neckAt() || i === value('Wood'), neckAt()),
        ...g.neckFinish(),
      ];
      case 'join': return [...g.plate(), ...g.screws('neck').map((group) => { group.classList.add('isim-zoom-neck'); return screwCard('neck')(group); })];
      case 'nut': return g.nut();
      case 'peg': return [...g.pegs(), ...metal('peg'), ...g.screws('peg').map(screwCard('peg'))];
      case 'wiring': return boarded() === 'pots' ? [] : pickups();
      case 'cover': return [...g.guards(), ...(boarded() ? [] : closing())];
      case 'mount': return [...(boarded() === 'pots' ? pickups() : []), ...closing()];
      case 'bridge': return [...g.bridge(), ...metal('bridge'), ...g.screws('bridge').map(screwCard('bridge'))];
      case 'knob': return [...knobCard(), ...g.knobs().slice(1), ...metal('knob')];
      case 'pin': return [...g.pins(), ...g.screws('pin').map(screwCard('pin'))];
      case 'finish': return [...g.stickers(), ...(has('Wrap') ? g.toggles(['Wrap']) : []), ...g.strings()];
      default: return [g.done(restart)];
    }
  }
  /** ネジの色の欄。色を選ぶと、ネジが落ちてきて締まる */
  const screwCard = (kind) => (group) => {
    if (!screwDone(kind)) for (const button of group.querySelectorAll('[aria-pressed="true"]')) button.setAttribute('aria-pressed', 'false');
    group.addEventListener('click', (e) => { // 色を変える処理のあとに呼ばれる
      if (!e.target.closest('.isim-swatch')) return;
      mover.skip();
      setScrewed(kind);
      stage(sim.object(), stateAt(current().id));
      sandedTone();
      sim.redraw();
      sound.wake();
      mover.play([{ effect: screwDrives[kind] }], { sim, painted: Boolean(own.painted[pre()]), from: { ...sim.parts() }, home: sim.here() || viewOf(current().id) });
    });
    return group;
  };
  /** ノブは1枚のカードで、付ける所を選んでから種類を選ぶ。付けた所には印を付ける */
  function knobCard() {
    const count = knobCount();
    if (!count) return [];
    seat = Math.min(seat, count - 1);
    const n = count > 1 ? seat : 0;
    const spots = n < 0 ? Array.from({ length: count }, (_, i) => i) : [n];
    const same = spots.every((i) => own.seated[pre()]?.[i]) && new Set(spots.map((i) => knobAt(sim.parts(), pre(), i))).size === 1;
    const group = sim.groups.knobAt(spots[0], same, (kind) => pickKnob(n, kind));
    const names = knobNamesOf(sim.parts(), pre(), count);
    if (count > 1) {
      group.querySelector('.isim-thumbs').before(el('div', { class: 'tabs isim-tabs isim-knob-seats' }, ...['すべて', ...names].map((name, k) => [name, k - 1]).map(([name, i]) => el('button', {
        type: 'button', class: i === n ? 'tab is-active' : 'tab', 'aria-pressed': String(i === n), on: { click: () => pickSeat(i) },
      }, name))));
    }
    return [group];
  }
  function pickSeat(i) {
    if (seat === i) return;
    seat = i;
    sim.redraw();
  }
  /** 3D の上で押した所が、ノブの付く所なら選ぶ。(x, y) = 画面の中の位置（-1〜1）、size = 画面の大きさ(px) */
  function tap({ x, y }, size) {
    const mesh = sim.object()?.children[0];
    if (!on || current().id !== 'knob' || !mesh?.userData.knobs) return;
    mesh.updateWorldMatrix(true, false);
    let best = null;
    for (let i = 0; i < knobCount(); i++) {
      const at = mesh.userData.knobs[i];
      const point = sim.project(mesh.localToWorld(new mesh.position.constructor(at.x, at.y, at.z)));
      const far = Math.hypot((point.x - x) * size.w / 2, (point.y - y) * size.h / 2);
      if (far < 32 && (!best || far < best.far)) best = { i, far };
    }
    if (best) pickSeat(best.i);
  }
  /** パーツの色は全部の部品で同じなので、初めに付ける工程でだけ選ぶ */
  function metal(id) {
    const off = (name) => isOff(value('Off'), name);
    const first = route().map((s) => s.id).find((step) => ['peg', 'bridge', 'knob'].includes(step) && !(step === 'peg' && (off('Peg') || headless())) && !(step === 'bridge' && off('Bridge')));
    return id === first ? [sim.groups.metal()] : [];
  }

  /* ----- カード ----- */
  let stay = () => {}; // 次へ進むのを待っている間なら、やめる
  let fitting = false; // 電装を取り付けている間
  let count = 1; // 今の工程のカードの数
  let shown = null; // 出ているカード { place 工程とカードの番号, key }
  const titleOf = (group) => group.querySelector('.isim-group__title')?.textContent.trim() || '';

  /** 今の工程のカード [{ key, group }]。「なし」だけの欄は、同じ名前の欄の見出しに入れる */
  function cards() {
    const list = [];
    for (const group of panel()) {
      const last = list.at(-1);
      if (last && titleOf(last.group) === titleOf(group) && !last.group.querySelector('.isim-thumb, .isim-swatch')) {
        const head = el('div', { class: 'isim-group__head' }, group.querySelector('.isim-group__title'), last.group.querySelector('.isim-toggles'));
        group.prepend(head);
        last.group = group;
      } else list.push({ group });
    }
    list.forEach((card, i) => { card.key = `${titleOf(card.group)}:${list.slice(0, i).filter((c) => titleOf(c.group) === titleOf(card.group)).length}`; });
    return list;
  }

  /** 今のカード。選んだ結果でカードが増減しても、同じ項目を出し続ける */
  function card() {
    if (fitting) return el('section', { class: 'isim-group isim-card', role: 'status' }, el('h2', { class: 'isim-group__title', text: '電装系取付け中…' }));
    const p = pre();
    const list = cards();
    const step = `${p}:${current().id}`;
    count = list.length;
    if (!count) list.push({ key: '', group: el('section', { class: 'isim-group' }, el('h2', { class: 'isim-group__title', text: nameOf(current()) })) });
    let at = Math.min(own.card[p], list.length - 1);
    if (shown?.place === `${step}:${own.card[p]}`) {
      const same = list.findIndex((c) => c.key === shown.key);
      if (same >= 0) at = same;
    }
    own.card[p] = at;
    const { key, group } = list[at];
    const rank = stepIndex(current().id) * 100 + at;
    const shine = group.classList.contains('isim-glance');
    const near = (['tip', 'neck'].find((name) => group.classList.contains(`isim-zoom-${name}`)) || '') + (group.dataset.seat || '');
    if (shine !== glance || near !== zoom) {
      [glance, zoom] = [shine, near];
      const { id } = current();
      if (shown?.step === step) queueMicrotask(() => { const view = viewOf(id, lastBehind(id)); sim.home(view); mover.turnTo(view); }); // 工程を移るときは go() がカメラを運ぶ
    }
    const moved = shown && (shown.step !== step || shown.key !== key) ? Math.sign(rank - shown.rank) || 1 : 0;
    shown = { place: `${step}:${at}`, step, key, rank };
    group.classList.add('isim-card');
    group.classList.toggle('isim-card--toggle', !group.querySelector('.isim-thumb, .isim-swatch, .isim-stickers, .isim-done'));
    group.classList.toggle('isim-card--few', group.querySelectorAll('.isim-thumb, .isim-swatch').length <= FEW && !group.querySelector('.isim-stickers'));
    // 選んだだけでは進まない（次へを押して進む）。選んである物を押し直したときは、動きを繰り返さない
    group.addEventListener('click', (e) => {
      if (e.target.closest('.isim-thumb, .isim-swatch, .isim-variant')?.getAttribute('aria-pressed') === 'true') e.stopPropagation();
    }, true);
    if (moved) queueMicrotask(() => {
      sim.panel.scrollTop = 0;
      motion.slide([group], { x: moved * 28 });
      if (document.activeElement === document.body) { const title = group.querySelector('.isim-group__title'); title.tabIndex = -1; title.focus({ preventScroll: true }); }
    });
    return group;
  }

  /** 次のカードへ。工程の最後なら次の工程へ。ノブを選ばずに進むときは、付ける動きを待ってから工程を移る */
  function advance() {
    stay();
    const gently = seatRest(own.card[pre()]);
    const steps = route();
    const next = steps[steps.indexOf(current()) + 1];
    if (own.card[pre()] < count - 1) { own.card[pre()]++; sim.redraw(); }
    else if (current().id === 'wiring' && !fitting && unfitted()) fit();
    else if (next) { if (gently) stay = mover.after(() => go(next.id)); else go(next.id); }
  }
  function back() {
    stay();
    if (fitting) { fitting = false; mover.skip(); sim.redraw(); return; }
    const steps = route();
    const before = steps.slice(0, steps.indexOf(current())).findLast(({ id }) => panel(id).length); // 選ぶ物の無い工程には止まらない
    if (own.card[pre()] > 0) { own.card[pre()]--; sim.redraw(); }
    else if (before) go(before.id, Infinity);
  }

  /* ----- 工程の進み具合と、戻る・次へ ----- */
  const icon = (name) => el('span', { class: 'icon icon--sm', 'aria-hidden': 'true', text: name });
  /** 1つ前の工程が左端に見える所まで、バーを名前ごと送る。はみ出した側だけを透明にする */
  function slide() {
    const [view, track] = [stepsEl.querySelector('[data-step-bar]'), stepsEl.querySelector('[data-step-track]')];
    const before = track.querySelector('.is-now')?.previousElementSibling;
    const rest = Math.max(0, track.offsetWidth - view.clientWidth);
    const x = Math.min(rest, before?.previousElementSibling ? before.offsetLeft - 28 : 0);
    track.style.transform = `translateX(${-x}px)`;
    view.classList.toggle('is-cut', x > 0);
    view.classList.toggle('is-more', x < rest);
  }
  new ResizeObserver(() => { if (on) slide(); }).observe(stepsEl);
  function renderNav() {
    stepsEl.hidden = navEl.hidden = !on;
    if (!on) return;
    const steps = route();
    const at = steps.indexOf(current());
    const [view, track, label] = [stepsEl.querySelector('[data-step-bar]'), stepsEl.querySelector('[data-step-track]'), stepsEl.querySelector('[data-step-count]')];
    label.textContent = `${at + 1} / ${steps.length}`;
    while (track.children.length < steps.length) track.append(el('span', { class: 'isim-progress__step' }));
    while (track.children.length > steps.length) track.lastChild.remove(); // 工程の数は、ネックの付け方で変わる
    [...track.children].forEach((step, i) => {
      step.textContent = nameOf(steps[i]);
      step.classList.toggle('is-done', i <= at);
      step.classList.toggle('is-now', i === at);
      step.style.setProperty('--at', i === at ? `${((own.card[pre()] + 1) / Math.max(1, count)) * 100}%` : '100%');
    });
    view.setAttribute('aria-valuemax', String(steps.length));
    view.setAttribute('aria-valuenow', String(at + 1));
    view.setAttribute('aria-valuetext', `${label.textContent} ${nameOf(steps[at])}`);
    slide();
    const next = steps[at + 1];
    navEl.replaceChildren(
      el('button', { type: 'button', class: 'btn btn--sm', disabled: !at && !own.card[pre()], on: { click: back } }, icon('chevron_left'), '戻る'),
      ...(next ? [
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': '最初から', title: '最初から', on: { click: restart } }, icon('restart_alt')),
        el('button', { type: 'button', class: 'btn btn--sm', on: { click: () => go(next.id) } }, el('span', { class: 'isim-step-nav__name' }, nameOf(next)), icon('skip_next')),
        el('button', { type: 'button', class: 'btn btn--sm btn--primary', on: { click: () => advance() } }, '次へ', icon('chevron_right')),
      ] : []),
    );
  }

  function restart() {
    if (!confirm('組み立て中の楽器を消して、最初からやり直しますか？')) return;
    stay();
    mover.skip();
    const shape = value('Shape');
    for (const key of ['wood', 'neck', 'painted', 'figure', 'pattern', 'buffed', 'varnished', 'seated', 'fitted', 'screwed']) delete own[key]?.[pre()];
    start();
    sim.clear(shapeParts(shape));
    sim.home(viewOf('body'));
    mover.turnTo(viewOf('body'));
  }

  /** シェイプのカードに戻る（最初から・ギターとベースの切り替え） */
  function start() {
    stay();
    own.step[pre()] = 'body';
    own.card[pre()] = 0;
  }

  /** 組み立てと普段の編集を行き来する。ページを開いた直後は、まだ 3D が無いことがある */
  function toggle(next = !on) {
    if (on === next) return;
    mover.skip();
    const mine = sim.pack();
    const theirs = other;
    if (on && sim.object()) unstage(sim.object());
    on = next;
    other = mine;
    own ||= fresh();
    if (theirs) sim.unpack(theirs);
    else {
      const first = {};
      const back = pre();
      for (const kind of ['gt', 'ba']) { sim.setKind(kind); Object.assign(first, shapeParts(0)); }
      sim.setKind(back === 'kb' ? 'gt' : back);
      sim.unpack({ instrument: pre(), parts: first, lefty: {}, touched: [], stickers: { gt: [], ba: [] } });
    }
    sim.redraw(true);
    if (on) enter();
  }

  /** 今の工程の姿と見る所にする（開いた直後・楽器の種類を替えたあと） */
  function enter() {
    const { id } = current();
    const view = viewOf(id, lastBehind(id));
    sim.home(view);
    sim.look(view, 1);
    sim.render();
  }

  return {
    get on() { return on; },
    get last() { return on && current().id === 'done'; },
    get stickable() { return on && ['finish', 'done'].includes(current().id); },
    /** 部品や加工が動いているか。見本を描くと動きが止まる */
    get moving() { return on && mover.busy(); },
    card, start, renderNav, toggle, enter, tap,
    skip: () => mover.skip(),
    shapeParts,
    /** 3D を作り直した直後に、今の工程の姿にする */
    dress(obj) {
      const { carry: board } = obj.children[0].userData;
      if (board) own.board[pre()] = board.pickups ? 'pickups' : 'pots';
      if (current().id === 'done') unstage(obj); // 完成した楽器は1つの形に戻す（弦を弾くと震える）
      else stage(obj, stateAt(current().id));
      sandedTone();
    },
    /** 胴の中に見える、塗っていない木の色と木目 */
    wood: () => ({ color: FaceParts.INSTRUMENT_COLORS[woodOf().color], grain: woodOf().grain }),
    /** 項目を変えるときの動き。change() で 3D が新しくなり、中身は next になる */
    animate(keys, change, colorOf, next) {
      const fit = `${pre()}Fit`;
      const off = `${pre()}Off`;
      const names = keys.flatMap((key) => (key === fit ? FITS.filter((name) => fitOf(next[fit], name) !== fitOf(sim.parts()[fit], name)) : key === off ? OFF.filter((name) => isOff(next[off], name) !== isOff(sim.parts()[off], name)) : [key.slice(2)]));
      const state = () => stateAt(current().id);
      const parted = [...new Set(names.flatMap((name) => PART_OF[name] || []))];
      const [had, has] = [sim.parts(), next].map((p) => missing(p, pre()).hide); // 付けない部品
      const flying = parted.filter((name) => state().show.includes(name));
      const [gone, added] = [flying.filter((name) => has.includes(name) && !had.includes(name)), parted.filter((name) => had.includes(name) && !has.includes(name))];
      stay();
      mover.skip();
      const keep = sim.here(); // 自分で決めた視点は、選んだあとも変えない
      const patterned = current().id === 'figure' && names.includes('Grain');
      if (patterned) (own.pattern ||= {})[pre()] = NATURAL.includes(next[`${pre()}Grain`]) ? undefined : next[`${pre()}Grain`];
      if (current().id === 'knob' && (names.includes('Knobs') || names.includes('Knob'))) {
        const put = seats().flatMap((_, n) => (knobAt(next, pre(), n) !== knobAt(sim.parts(), pre(), n) || landing.includes(n) ? [n] : []));
        landing = [];
        change();
        drop(put);
      } else if (current().id !== 'done' && names.every((name) => name === 'String' || name === 'Wrap')) change(); // 弦は最後に張るので、まだ見えない
      else if (names.includes('Shape') || names.includes('HeadShape')) {
        change();
        sim.home(viewOf('body'));
        const view = keep || viewOf('body');
        mover.attach(sim.object(), [{ names: ['body'], view, ...state() }], { ...state(), view });
      } else if (flying.length === 1 && flying[0] === 'bind') {
        sound.wake();
        mover.play([{ effect: binding }], { change, sim, painted: Boolean(own.painted[pre()]), from: { ...sim.parts() }, home: keep || viewOf(current().id) });
      } else if (REPLAYS[current().id]?.some((name) => names.includes(name)) && !(current().id === 'fret' && sim.parts()[`${pre()}Fret`] === 1)) { // 選んだ貝・フレット・プレートを付け直して見せる
        change();
        sound.wake();
        mover.play(effectsOn.enter(current().id).map((effect) => ({ effect })), { sim, painted: Boolean(own.painted[pre()]), from: { ...sim.parts() }, home: keep || viewOf(current().id) });
      } else if (gone.includes('peg')) { // 「なし」。レンチで緩めて、裏へ抜く
        change();
        const now = state();
        const view = keep || viewOf(current().id);
        stage(sim.object(), { ...now, show: [...now.show, 'peg'] });
        mover.play([{ effect: pegging, quick: true, undo: true }], { sim, from: { ...sim.parts() }, next: () => { stage(sim.object(), state()); mover.turnTo(view); } });
      } else if (added.includes('peg') || flying.includes('peg') && (names.includes('Peg') || names.includes('PegButton'))) { // 付け直すときと、ほかのペグやつまみに替えるとき。ロッドカバーは動かさない
        change();
        sound.wake();
        const swapped = !added.includes('peg') && names.includes('PegButton');
        mover.play([{ effect: swapped ? pegSwap : pegging, quick: !added.includes('peg') && !swapped }], { sim, from: { ...sim.parts() }, home: keep || viewOf(current().id) });
      } else if (gone.length || added.length) {
        change();
        mover.attach(sim.object(), [{ ...state(), names: gone.length ? gone : added.filter((name) => state().show.includes(name)), out: gone.length > 0 }], state());
      } else if (flying.length) {
        const old = sim.object().children[0].geometry;
        change();
        // 替えた部品のある側へ回る
        const back = names.some((name) => name === 'Lid' || name === 'Peg' || name === 'Plate');
        const view = back === sim.behind() ? null : viewOf(current().id, back);
        const at = pre() === 'ba' ? ['PuF', 'PuR'] : ['PuF', 'PuC', 'PuR'];
        const slots = names.every((name) => at.includes(name)) ? names.map((name) => at.indexOf(name)) : null;
        mover.attach(sim.object(), [{ ...state(), names: flying, view, old, slots }], state());
      } else if (names.includes('ScrewColor') && screwsBehind(current().id) !== sim.behind()) { // ネジの見える側へ回る
        change();
        mover.turnTo(viewOf(current().id, screwsBehind(current().id)));
      } else if (keys.length) {
        const painting = current().id === 'paint' || current().id === 'varnish' && names.includes('Wood') && isNeckPaint(next[`${pre()}Wood`]);
        const stripped = stripping;
        stripping = false;
        const entry = stripped ? { effect: scrape }
          : patterned && NATURAL.includes(next[`${pre()}Grain`]) ? { effect: spray, plain: true } // 塗った上は削らない
          : effectOf(names, pre(), next, painting) || { effect: spray, plain: true };
        sound.wake();
        if (entry.effect.id === 'buff') (own.buffed ||= {})[pre()] = true;
        else if (names.includes('Color') || names.includes('BodyFinish')) delete own.buffed?.[pre()]; // 塗り直したら、また磨く
        if (entry.effect.faces) { mover.skip(); sim.look(viewOf(current().id), 1); } // 杢の動きは胴の面が見えないと出せないので、回していても正面に戻す
        mover.play([entry], { change, sim, painted: Boolean(own.painted[pre()]), from: { ...sim.parts() }, color: painting ? colorOf(names) : null, home: keep || viewOf(current().id, sim.behind()) });
      }
      else change();
    },
    /** 保存する形。普段の楽器は、組み立て中でも前と同じ場所に置く */
    save: (mine) => (on ? { ...other, making: true, draft: mine, build: own } : { ...mine, making: false, draft: other, build: own }),
    /** 保存したものを戻す。組み立て中だったら、組み立ての楽器を返す */
    restore(saved) {
      if (!saved?.draft?.parts || !saved.build?.step) return null;
      own = { ...fresh(), ...saved.build };
      for (const kind of ['gt', 'ba']) if (!STEPS.some((s) => s.id === own.step[kind])) own.step[kind] = own.step[kind] === 'grain' ? 'paint' : 'body'; // 「木目」の工程はなくした
      if (!saved.making) { other = saved.draft; return null; }
      on = true;
      const { making, draft, build, ...normal } = saved;
      other = normal;
      return draft;
    },
    /** 3D が使えないときに、普段の編集へ戻す */
    cancel() { if (!on) return null; const back = other; on = false; other = sim.pack(); return back; },
  };
}
