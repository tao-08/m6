/*
 * 楽器の3D: 電装のつなぎ方（どの部品のどの端子から、どこへ線を引くか）。線を描くのは guitar_inside.js
 *
 * フェンダーは公式の部品図（Service & Instrument Diagram）とピックアップの配線図、レスポールと SG は WD Music の配線図、リッケンバッカーは公式の部品図による。
 *   ストラト fmicassets 0992235000、テレキャスター 010-8400、ジャズマスター 010-0800、プレシジョン 013-6100、ジャズベース 013-6200
 * guess: true は、同じ作りの機種の図から当てはめた形。
 *
 * pots = つまみの役目。guitar_shapes.js の並び順。V 音量・T トーン（数字が付くものは、その番号のピックアップだけに効く。0 がネック側）、F リッケンバッカーの5つめ、
 *   B・M 電池で動く形の低音・中音。V0 と V1 だけの形は、それぞれの音量を通った後に合わさる
 * plate = 金属の板に付く形（つまみどうしのアースは板がつなぐ）、mix = ピックアップを音量の真ん中の端子へつなぐ、blend = トーンが切り替えの端子ごとに付く（ストラト）
 */
const EACH = 'T0 V0 T1 V1', RICK = 'V0 T0 V1 T1 F';
const WIRING = {
  gt: {
    0: { pots: 'V T0 T1', blend: true }, 1: { pots: 'V T', plate: true }, 2: { pots: EACH }, 3: { pots: 'V T' }, 5: { pots: EACH }, 6: { pots: 'V0 T0 V1 T1' },
    7: { pots: 'V0 V1 T', guess: true }, 8: { pots: 'V0 V1 T', guess: true }, 9: { pots: 'V T', guess: true }, 11: { pots: 'V T', guess: true }, 12: { pots: 'V V0 V1 T', guess: true },
    13: { pots: 'V T', guess: true }, 14: { pots: 'V T', plate: true, guess: true }, 15: { pots: 'V T', guess: true }, 16: { pots: RICK }, 17: { pots: RICK }, 18: { pots: RICK }, 19: { pots: RICK },
    20: { pots: 'V T', guess: true }, 21: { pots: EACH }, 22: { pots: EACH }, 23: { pots: 'V V0 V1', guess: true }, 24: { pots: 'V V0 V1', guess: true },
  },
  ba: {
    0: { pots: 'V T' }, 1: { pots: 'V0 V1 T', mix: true, plate: true }, 2: { pots: 'V T M B', guess: true }, 6: { pots: 'V F B M T', guess: true }, 7: { pots: 'V0 V1 T', mix: true, guess: true }, 8: { pots: 'V T' },
    9: { pots: 'V0 V1 T', mix: true, plate: true }, 10: { pots: 'V T B', guess: true }, 11: { pots: 'V F B M T', guess: true }, 12: { pots: EACH }, 13: { pots: EACH },
  },
};
export const wiringOf = (pre, shape) => WIRING[pre][shape];

/**
 * 線の一覧。controls = guitar_inside.js の電装の並び、count = ピックアップの数。
 * 返すもの: [{ from, to, kind, role, used }]。端子は [部品, 端子の名前]。部品 = controls の番号・'pickup0'…・'jack'・'bridge'・'board'（電池で動く形の基板）
 *   ポットの端子: in 入口・out 真ん中・earth 反対の端・can 背中。切り替え: a0〜a2 入口・out 出口・b0〜b2 ストラトのトーン側。ジャック: tip・sleeve
 *   kind = hot 信号・earth アース・cap コンデンサ、role = 流れる電流（instrument_voice.js の FLOWS。null は流れない）、used = 鳴っているときだけ流れるピックアップの番号（null はいつも）
 */
export function wiresOf(pre, shape, controls, count, jack) {
  const spec = WIRING[pre][shape];
  if (!spec || !controls.length) return [];
  const list = [], roles = spec.pots.split(' ');
  const pots = Object.fromEntries(controls.flatMap((v, i) => (v.kind === 'pot' ? [i] : [])).map((at, n) => [roles[n], at]));
  const of = (...kinds) => controls.flatMap((v, i) => (kinds.includes(v.kind) ? [i] : []));
  const [selector, ...others] = of('blade', 'toggle'), minis = of('mini'), slides = of('slide');
  const line = (kind) => (from, to, role = null, used = null) => { if (from && to) list.push({ kind, from, to, role, used }); };
  const hot = line('hot'), earth = line('earth'), cap = line('cap');
  const active = 'B' in pots;
  const { V, T, F } = pots;
  const own = (i) => pots[`V${i}`];
  const tone = (at, from, used = null) => { if (at === undefined) return; hot(from, [at, 'in'], 'tone', used); cap([at, 'out'], [at, 'can'], 'tone', used); };
  const ground = active ? ['board', 'can'] : [V ?? own(1), 'can'];
  const tip = jack && ['jack', 'tip'];

  const each = Array.from({ length: count }, (_, i) => i);
  for (const i of each) {
    const from = [`pickup${i}`, 'hot'];
    earth([`pickup${i}`, 'earth'], own(i) !== undefined ? [own(i), 'can'] : ground, 'pickup', [i]);
    if (active) { hot(from, ['board', `in${i}`], 'pickup', [i]); continue; }
    if (own(i) === undefined) {
      const stop = minis[i] ?? slides[i]; // コイルの切り替えや、ピックアップごとのスイッチを先に通る
      if (stop !== undefined) hot(from, [stop, 'a0'], 'pickup', [i]);
      hot(stop === undefined ? from : [stop, 'out'], selector === undefined ? [V, 'in'] : [selector, `a${i}`], 'pickup', [i]);
      continue;
    }
    if (F !== undefined && i === 0) { hot(from, [F, 'in'], 'pickup', [0]); hot([F, 'out'], [own(0), 'in'], 'pickup', [0]); } // 5つめのつまみは、ネック側のピックアップと音量の間に入る
    else hot(from, [own(i), spec.mix ? 'out' : 'in'], 'pickup', [i]);
    tone(pots[`T${i}`], [own(i), 'in'], [i]);
    if (selector !== undefined) hot([own(i), 'out'], [selector, i ? 'a2' : 'a0'], 'toCable', [i]);
  }

  if (active) { // 基板がつまみの間に入る。音量の後がジャック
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
    const [filter, standby] = V !== undefined && own(0) !== undefined ? others : [];
    if (filter !== undefined) { hot(out, [filter, 'a1'], 'toCable'); cap([filter, 'a0'], [filter, 'can'], 'tone'); out = [filter, 'out']; } // グレッチのトーンの切り替え
    if (V !== undefined) { if (out) hot(out, [V, 'in'], own(0) === undefined ? 'pickup' : 'toVolume'); out = [V, 'out']; }
    if (spec.blend) { // ネック側はトーン1、ほかの2つはトーン2。コンデンサは1つを分け合う
      hot([selector, 'b0'], [pots.T0, 'in'], 'tone', [0]); hot([selector, 'b1'], [pots.T1, 'in'], 'tone', [1, 2]);
      cap([pots.T0, 'out'], [pots.T0, 'can'], 'tone'); hot([pots.T1, 'out'], [pots.T0, 'out'], 'tone', [1, 2]);
    }
    tone(T, own(0) === undefined ? [V, 'in'] : out);
    if (standby !== undefined) { hot(out, [standby, 'a0'], 'toCable'); out = [standby, 'out']; }
    hot(out, tip, 'toCable');
  }

  /* アース。金属の板に付く形は、板がつないでいる */
  const last = T ?? pots.T1 ?? V ?? own(1);
  if (jack && !(spec.mix && spec.plate)) earth(['jack', 'sleeve'], active ? ground : spec.blend ? [V, 'can'] : [last, 'can'], 'toCable');
  const cans = Object.values(pots);
  if (!spec.plate && !active) for (let i = 1; i < cans.length; i++) earth([cans[i - 1], 'can'], [cans[i], 'can'], 'tone');
  for (const at of [V, own(0), own(1)]) if (at !== undefined && !spec.mix) earth([at, 'earth'], [at, 'can'], active ? null : 'volume');
  earth(['bridge', 'earth'], active ? ground : [spec.blend ? V : last, 'can']); // 弦のアース
  return list;
}
