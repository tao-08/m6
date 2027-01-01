/*
 * 楽器の3D: 電装のつなぎ方（どの部品のどの端子から、どこへ線を引くか）。線を描くのは guitar_inside.js
 *
 * 出典（公式の図）
 *   フェンダー: ストラト fmicassets 0992235000、テレキャスター 010-8400、ジャズマスター 010-0800、ムスタング SM_0149783XXX、プレシジョン 013-6100、ジャズベース 013-6200
 *   グレッチ: gretschguitars.com の Basic Control Guide（Tone Pot・Tone Switch・Tone Switch with Stand By Switch）、リッケンバッカー: harnesses.pdf
 * 出典（部品店・ピックアップの会社の図）
 *   レスポールと SG: WD Music、V とエクスプローラー: Fralin、PRS・Jackson・パシフィカ: Axekool、スティングレイ: Seymour Duncan STC-3M4（つまみの並びは公式の図）
 *   レブスター: ヤマハの整備書の配線図（RSS20 と、P-90型の RSP02T。つなぎ方は同じ）。引き上げる Focus Switch の変圧器、切り替えの 0.0033µF 2つ、RSS20 の音量の入口と真ん中に付く 330kΩ と 561（560pF）は描いていない。2つのコンデンサは音にだけ入れてある。3段切り替えの RSE20 の図は確かめていない
 *   TRBX: ヤマハの整備書の TRBX604FM/605FM の配線図（504/505 と同じ）。ピックアップもつまみも基板へつなぎ、小さいスイッチを通ってジャックへ。基板の中は、バランサー → 音量 → スイッチ → 音を整える回路の順（回路図）。つまみの並びは総組立図。バランサーと音量は基板に直に付く（MAIN 基板の図）
 * guess: true は、つなぎ方の図が無く、似た作りの機種から当てはめた形。
 *   BB は「音量2つとトーン」という仕様だけ確かめた
 *
 * pots = つまみの役目。guitar_shapes.js の並び順。V 音量・T トーン（数字が付くものは、その番号のピックアップだけに効く。0 がネック側）、F リッケンバッカーの5つめ、
 *   B・M 電池で動く形の低音・中音。V0 と V1 だけの形は、それぞれの音量を通った後に合わさる
 * two = つまみが2つのモデル（角付きヘッドのエクスプローラー）の役目
 * type = gretsch（ピックアップを音量の真ん中の端子へつなぎ、切り替えの後に全体の音量）、mustang（ピックアップごとのスイッチを順につなぐ）、trbx（バランサーと音量も基板へつなぐ）、earth = ジャックのアースの行き先
 * ジャズマスターとジャガーの上の角の回路（preset・roller）は、切り替えの片側がフロントの行き先、もう片側がジャックへ出る側を選ぶ。ジャガーはピックアップごとの切り替えの後に、低音を削るコンデンサ付きの切り替え。
 *   920D Custom の配線済みキット（JGH-VINTAGE）の写真4枚、1966年の電装の写真、Premier Guitar「Rewiring a Fender Jaguar」の説明に合わせた。公式の図（010-0900）は開けず、端子ごとの行き先は未確認
 * plate = 金属の板に付く形（つまみどうしのアースは板がつなぐ）、mix = ピックアップを音量の真ん中の端子へつなぐ、blend = トーンが切り替えの端子ごとに付く（ストラト）、through = 切り替えからトーンのつまみを通って音量へ（レブスター）
 * bundled = 切り替えからの3本が、並んで1本の道で電装の穴まで来る（StewMac の Les Paul 用の配線済みキットの説明書）
 */
const EACH = 'T0 V0 T1 V1', RICK = 'V0 T0 V1 T1 F';
const WIRING = {
  gt: {
    0: { pots: 'V T0 T1', blend: true }, 1: { pots: 'V T', plate: true }, 2: { pots: EACH, bundled: true }, 3: { pots: 'V T' }, 5: { pots: EACH }, 6: { pots: 'V0 T0 V1 T1' },
    7: { pots: 'V0 V1 T' }, 8: { pots: 'V0 V1 T', two: 'V T' }, 9: { pots: 'V T' }, 11: { pots: 'V T', earth: 'V', through: true }, 12: { pots: 'V V0 V1 T', type: 'gretsch' },
    13: { pots: 'V T', earth: 'V' }, 14: { pots: 'V T', type: 'mustang', plate: true }, 15: { pots: 'V T' }, 16: { pots: RICK }, 17: { pots: RICK }, 18: { pots: RICK }, 19: { pots: RICK },
    20: { pots: 'V T', guess: true }, 21: { pots: EACH, bundled: true }, 22: { pots: EACH, bundled: true }, 23: { pots: 'V V0 V1', type: 'gretsch' }, 24: { pots: 'V V0 V1', type: 'gretsch' },
  },
  ba: { // 5弦は、もとの4弦の番号で呼ばれる
    0: { pots: 'V T' }, 1: { pots: 'V0 V1 T', mix: true, plate: true }, 2: { pots: 'V T M B' }, 6: { pots: 'V B F M T', type: 'trbx' }, 7: { pots: 'V0 V1 T', mix: true, guess: true },
    12: { pots: EACH }, 13: { pots: EACH },
  },
};
export const wiringOf = (pre, shape) => WIRING[pre][shape];
/** 形のつまみの役目。count = 絵のつまみの数 */
export const potsOf = (spec, count) => (count === 2 && spec.two || spec.pots).split(' ').filter((name) => !(count === 3 && name === 'M')); // 5弦のスティングレイは中音のつまみが無い
/** つまみの役目の名前。roles = その楽器の役目の並び、eq = TRBX の電池で動く回路、on = そのアクティブ側、master = グレッチのように全体の音量・トーンがある形 */
export function knobName(roles, name, { eq = false, on = true, master = false } = {}) {
  if (eq) return { V: 'マスターボリューム', B: 'ベース', F: 'バランス', M: 'ミドル', T: on ? 'トレブル' : 'マスタートーン' }[name];
  const [kind, n] = name;
  if (kind === 'B' || kind === 'M' || kind === 'F') return { B: 'ベース', M: 'ミドル', F: 'ブレンド' }[kind];
  const text = kind === 'V' ? 'ボリューム' : 'トーン';
  if (n === undefined) return master ? `マスター${text}` : text; // マスターは グレッチ（全体の音量・トーン）だけ
  return `${n === '0' ? 'フロント' : roles.includes('V0') ? 'リア' : 'センター・リア'}${text}`;
}
/** n 番目のつまみが、真ん中を基準に上げ下げするものか（電池で動く形の低音・中音・高音とバランサー） */
export const halfway = (pre, shape, n, count) => { const spec = WIRING[pre][shape], name = spec && potsOf(spec, count)[n]; return name === 'B' || name === 'M' || (spec?.type === 'trbx' && (name === 'F' || name === 'T')); };

/**
 * 線の一覧。controls = guitar_inside.js の電装の並び、count = ピックアップの数。
 * 返すもの: [{ from, to, kind, role, used }]。端子は [部品, 端子の名前]。部品 = controls の番号・'pickup0'…・'jack'・'bridge'・'board'（電池で動く形の基板）
 *   ポットの端子: in 入口・out 真ん中・earth 反対の端・can 背中。切り替え: a0〜a2 入口・out 出口・b0〜b2 ストラトのトーン側。preset は com がもう片側の出口。ジャック: tip・sleeve
 *   kind = hot 信号・earth アース・cap コンデンサ・split コイルの途中から出る線、role = 流れる電流（instrument_voice.js の FLOWS。null は流れない）、used = 鳴っているときだけ流れるピックアップの番号（null はいつも）
 */
export function wiresOf(pre, shape, controls, count, jack) {
  const spec = WIRING[pre][shape];
  if (!spec || !controls.length) return [];
  const list = [], roles = potsOf(spec, controls.filter((v) => v.kind === 'pot').length);
  const pots = Object.fromEntries(controls.flatMap((v, i) => (v.kind === 'pot' ? [i] : [])).map((at, n) => [roles[n], at]));
  const of = (...kinds) => controls.flatMap((v, i) => (kinds.includes(v.kind) ? [i] : []));
  const [selector, ...others] = of('blade', 'toggle'), minis = of('mini'), slides = of('slide'), [change, ...singles] = of('preset'), [RV, RT] = of('roller');
  // 端子の無い線は引かない（ムスタングはスイッチが2つなので、3つめのピックアップの行き先が無い）
  const line = (kind) => (from, to, role = null, used = null) => { if (from?.[0] !== undefined && to?.[0] !== undefined) list.push({ kind, from, to, role, used }); };
  const hot = line('hot'), earth = line('earth'), cap = line('cap'), split = line('split');
  const active = 'B' in pots, late = spec.type === 'gretsch';
  const { V, T, F } = pots;
  const own = (i) => pots[`V${i}`];
  const tone = (at, from, used = null) => { if (at === undefined) return; hot(from, [at, 'in'], 'tone', used); cap([at, 'out'], [at, 'can'], 'tone', used); };
  const ground = active ? ['board', 'can'] : [V ?? own(1), 'can'];
  const tip = jack && ['jack', 'tip'];

  const each = Array.from({ length: count }, (_, i) => i);
  for (const i of each) {
    const from = [`pickup${i}`, 'hot'];
    if (spec.type === 'mustang' && slides.length) { hot(from, [slides[i], 'a0'], 'pickup', [i]); earth([`pickup${i}`, 'earth'], [slides[i], 'can'], 'pickup', [i]); continue; }
    if (change !== undefined) { // フロントは、上の角の切り替えを先に通る
      const into = [singles[i] ?? selector, singles.length ? 'a0' : `a${i}`];
      earth([`pickup${i}`, 'earth'], ground, 'pickup', [i]);
      hot(from, i ? into : [change, 'out'], 'pickup', [i]);
      if (!i) hot([change, 'a0'], into, 'pickup', [0]);
      continue;
    }
    earth([`pickup${i}`, 'earth'], own(i) !== undefined ? [own(i), 'can'] : ground, 'pickup', [i]);
    if (active) { hot(from, ['board', `in${i}`], 'pickup', [i]); if (spec.type === 'trbx') hot(['board', `in${i}mix`], [F, i ? 'earth' : 'in'], 'pickup', [i]); continue; }
    if (own(i) === undefined) {
      hot(from, selector === undefined ? [V, 'in'] : [selector, `a${i}`], 'pickup', [i]);
      if (minis[i] !== undefined) { split([`pickup${i}`, 'split'], [minis[i], 'a0']); earth([minis[i], 'out'], [V, 'can']); } // コイルの切り替え。途中の線をアースへ落とす
      continue;
    }
    if (F !== undefined && i === 0) { hot(from, [F, 'in'], 'pickup', [0]); hot([F, 'out'], [own(0), 'in'], 'pickup', [0]); } // 5つめのつまみは、ネック側のピックアップと音量の間に入る
    else hot(from, [own(i), spec.mix || late ? 'out' : 'in'], 'pickup', [i]);
    tone(pots[`T${i}`], [own(i), 'in'], [i]);
    if (selector !== undefined) hot([own(i), late ? 'in' : 'out'], [selector, i ? 'a2' : 'a0'], 'toCable', [i]);
  }

  if (spec.type === 'mustang' && slides.length) {
    hot([slides[0], 'out'], [slides[1], 'out'], 'pickup', [0]);
    hot([slides[1], 'out'], [V, 'out'], 'pickup');
    earth([slides[0], 'can'], [slides[1], 'can'], 'pickup', [0]);
    earth([slides[1], 'can'], [V, 'can'], 'pickup');
    hot([V, 'in'], [T, 'out'], 'tone');
    cap([T, 'in'], [T, 'can'], 'tone');
    hot([V, 'in'], tip, 'toCable');
  } else if (change !== undefined) {
    const [front, rear, cut] = singles;
    if (cut !== undefined) {
      hot([front, 'out'], [rear, 'out'], 'pickup', [0]);
      hot([rear, 'out'], [cut, 'a0'], 'pickup');
      cap([cut, 'a0'], [cut, 'out']); // 切り替えが短絡するか、コンデンサを通すか
      hot([cut, 'out'], [V, 'in'], 'pickup');
    } else hot([selector, 'out'], [V, 'in'], 'pickup');
    tone(T, [V, 'in']);
    hot([V, 'out'], [change, 'b0'], 'toCable');
    hot([change, 'com'], tip, 'toCable');
    hot([change, 'a1'], [RV, 'in']); hot([RV, 'in'], [RT, 'in']); cap([RT, 'out'], [RT, 'can']); hot([RV, 'out'], [change, 'b1']);
    earth([RV, 'can'], ground);
  } else if (late) {
    const [filter, standby] = others, out = [selector, 'out'];
    if (filter !== undefined) { // トーンの切り替え。選んだ側のコンデンサからアースへ
      hot(out, [filter, 'out'], 'tone');
      cap([filter, 'a0'], [filter, 'can'], 'tone');
      cap([filter, 'a2'], [filter, 'can']);
    }
    hot(out, [V, 'in'], 'toVolume');
    if (T !== undefined) { hot([V, 'out'], [T, 'out'], 'toCable'); cap([T, 'in'], [T, 'can'], 'tone'); }
    if (standby !== undefined) { hot([V, 'out'], [standby, 'a0'], 'toCable'); hot([standby, 'out'], tip, 'toCable'); } else hot(T === undefined ? [V, 'out'] : [T, 'out'], tip, 'toCable');
  } else if (spec.type === 'trbx') {
    for (const [name, at] of Object.entries(pots)) if (name !== 'V' && name !== 'F') hot(['board', `to${name}`], [at, 'in'], 'tone');
    hot([F, 'out'], ['board', 'inMixed'], 'toVolume');
    hot(['board', 'inV'], [V, 'in'], 'toVolume');
    hot([V, 'out'], ['board', 'inLow'], 'toCable');
    if (minis[0] !== undefined) hot(['board', 'out'], [minis[0], 'a0'], 'toCable');
    hot(minis[0] === undefined ? ['board', 'out'] : [minis[0], 'out'], tip, 'toCable');
  } else if (active) { // 基板がつまみの間に入る。音量の後がジャック
    for (const [name, at] of Object.entries(pots)) if (name !== 'V') hot(['board', `to${name}`], [at, 'in'], 'tone');
    hot(['board', 'out'], [V, 'in'], 'toVolume');
    hot([V, 'out'], tip, 'toCable');
  } else if (spec.mix) { // 2つの音量が合わさってトーンとジャックへ
    hot([own(0), 'in'], [own(1), 'in'], 'toCable', [0]);
    hot([own(1), 'in'], [T, 'in'], 'toCable');
    cap([T, 'out'], [T, 'can'], 'tone');
    hot([T, 'in'], tip, 'toCable');
  } else {
    let out = selector === undefined ? null : [selector, 'out'];
    if (V !== undefined) { if (out) hot(out, [spec.through ? T : V, 'in'], 'pickup'); out = [V, 'out']; }
    if (spec.blend) { // ネック側はトーン1、ほかの2つはトーン2。コンデンサは1つを分け合う
      hot([selector, 'b0'], [pots.T0, 'in'], 'tone', [0]); hot([selector, 'b1'], [pots.T1, 'in'], 'tone', [1, 2]);
      cap([pots.T0, 'out'], [pots.T0, 'can'], 'tone'); hot([pots.T1, 'out'], [pots.T0, 'out'], 'tone', [1, 2]);
    }
    if (spec.through) { hot([T, 'in'], [V, 'in'], 'toVolume'); cap([T, 'out'], [T, 'can'], 'tone'); } else tone(T, own(0) === undefined ? [V, 'in'] : out);
    hot(own(0) !== undefined && T !== undefined ? [T, 'in'] : out, tip, 'toCable');
  }

  /* アース。金属の板に付く形は、板がつないでいる */
  const last = T ?? pots.T1 ?? V ?? own(1);
  if (jack && !(spec.plate && (spec.mix || spec.type === 'mustang'))) earth(['jack', 'sleeve'], spec.type === 'trbx' ? ['board', 'sleeve'] : active ? ground : spec.blend || spec.earth === 'V' ? [V, 'can'] : [last, 'can'], 'toCable');
  const cans = spec.bundled ? ['T0', 'V0', 'V1', 'T1'].map((name) => pots[name]) : Object.values(pots); // 四角に並ぶ4つは、となりどうしを順につなぐ
  if (spec.type === 'trbx') { // 基板をはさんで、ポットの側と裏側に分かれる
    for (const [a, z] of [['V', 'F'], ['B', 'M'], ['M', 'T']]) earth([pots[a], 'can'], [pots[z], 'can']);
    earth([F, 'can'], ground);
  } else if (!spec.plate) for (let i = 1; i < cans.length; i++) earth([cans[i - 1], 'can'], [cans[i], 'can'], active ? null : 'tone');
  if (active) earth([cans.at(-1), 'can'], ground);
  for (const at of [V, own(0), own(1)]) if (at !== undefined && !spec.mix && spec.type !== 'trbx') earth([at, 'earth'], [at, 'can'], active ? null : 'volume');
  earth(['bridge', 'earth'], active ? ground : [spec.blend || spec.through ? V : last, 'can']); // 弦のアース
  return list;
}
