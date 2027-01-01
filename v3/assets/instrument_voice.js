/* =====================================================================
 *  assets/instrument_voice.js — 楽器の音: 1音の波形を計算する
 * =====================================================================
 *  録音した音は使わない。何の楽器かは instrument_sound.js がまとめた数字（spec）で受け取る。
 *   1. 弦    1秒を 44,100 コマに分けて、弦の動きを1コマずつ解く。ピックが弦を引っかけて外れる所と、弦がフレットに当たる所もここで解く。
 *            硬い弦ほど倍音が上ずること、弾く位置と強さによる音色の違いは、その結果として出る
 *   2. 減り方 空気の抵抗・弦の内部の損失と、フレットと駒から木へ逃げる分。式は Paté・Le Carrou・Fabre
 *            「Predicting the decay time of solid body electric guitar tones」（JASA 135, 2014）の 9〜12 と 20
 *   3. 木    ネックと胴を1本の梁とみなし、30 ほどに分けて揺れ方（固有振動）を解く。木の密度・硬さ・厚みがここに効く
 *   4. 拾う所 ピックアップの位置で、弦のどこの動きを拾うかが変わる。磁石に近いほど強く拾うので波形がゆがむ
 *   5. 回路   コイル・つまみ・ケーブルの共振（Zollner「Physics of the Electric Guitar」5.9 の低域通過の形）
 *  アコースティックは 4・5 の代わりに、駒が胴の板を揺らす音にする。
 *  箱物（f字孔のある形）は、表板・裏板・中の空気・真ん中の木をまとめて先に解いた表（instrument_box_data.js）を使う。
 *  弦が駒から板へ逃げる分（2）と、板ごと揺れるピックアップから見た弦の動き（4）に効く
 *  重い計算なので、画面では Worker として動かす（最後の部分。読み込みは instrument_play.js）。ほかのファイルは import しない。
 *  tests/instrument_sound.test.mjs は、普通のモジュールとして読んで確かめる。
 * ===================================================================== */
const { PI } = Math;
/** 音の高さ（MIDI の番号 → Hz） */
export const pitch = (midi) => 440 * 2 ** ((midi - 69) / 12);

/* ----- 木 ----- */
/**
 * 木。e = 木目方向の硬さ（GPa）、rho = 密度（kg/m³）、loss = 内部の損失。
 * アルダー・アッシュ・バスウッドは米国農務省 Wood Handbook の値。ほかは一般に出回っている代表値。loss は 0.006〜0.012 の範囲での推定
 */
export const WOODS = {
  alder: { e: 9.5, rho: 410, loss: 0.009 },
  ash: { e: 12, rho: 600, loss: 0.008 },
  mahogany: { e: 10.1, rho: 560, loss: 0.008 },
  basswood: { e: 10.1, rho: 370, loss: 0.011 },
  maple: { e: 12.6, rho: 700, loss: 0.009 },
  walnut: { e: 11.6, rho: 610, loss: 0.009 },
  rosewood: { e: 11.5, rho: 830, loss: 0.006 },
  roasted: { e: 12.6, rho: 640, loss: 0.007 },
  pauferro: { e: 10.9, rho: 865, loss: 0.007 },
  ebony: { e: 16.9, rho: 955, loss: 0.007 },
};
/**
 * 同じ種類の木の、1本ごとの重さの違い。dense = 平均の何倍か
 * 密度のばらつきは標準偏差で 10%、硬さは密度の 0.7 乗に比例（どちらも Wood Handbook 第5章の表 5–6 と 5–11a。広葉樹、含水率12%）。損失は変えない（密度との関係の資料がない）
 */
const grown = (wood, dense = 1) => ({ ...wood, rho: wood.rho * dense, e: wood.e * dense ** 0.7 });
const HOLD = (f) => 0.03 + 2.5 / f; // 体と手で支えることで増える損失（推定。揺れの山の高さが、計測の 0.02〜0.1 s/kg に収まる大きさ）
const REST = 0.0002; // 梁で表せない、ねじれや細かい揺れの分（s/kg。計測の山と山の間の大きさからの推定）
const TOP = 3000; // これより高い固有振動は使わない（Hz）

/** 対称行列の固有値と固有ベクトル（ヤコビ法）。a は壊れる。vec[k] が k 番目 */
function eigen(a) {
  const n = a.length;
  const vec = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n }, (__, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = 0, all = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = a[i][j] ** 2; all += v; if (i !== j) off += v; }
    if (off <= all * 1e-22) break;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      if (a[p][q] === 0) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = (theta < 0 ? -1 : 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      const [ap, aq, vp, vq] = [a[p], a[q], vec[p], vec[q]];
      for (let k = 0; k < n; k++) { const x = ap[k], y = aq[k]; ap[k] = c * x - s * y; aq[k] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const row = a[k], x = row[p], y = row[q]; row[p] = c * x - s * y; row[q] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = vp[k], y = vq[k]; vp[k] = c * x - s * y; vq[k] = s * x + c * y; }
    }
  }
  return { values: a.map((row, i) => row[i]), vec };
}

/** 両端が自由な梁の固有振動。parts = [{ len, ei, m }]（長さ m、曲げの硬さ N·m²、1m の重さ kg）を並べたもの */
export function beamModes(parts) {
  const nodes = parts.length + 1, n = nodes * 2;
  const zero = () => Array.from({ length: n }, () => new Float64Array(n));
  const [K, M] = [zero(), zero()];
  parts.forEach(({ len: l, ei, m }, e) => {
    const k = ei / l ** 3, w = m * l / 420;
    const ke = [[12, 6 * l, -12, 6 * l], [6 * l, 4 * l * l, -6 * l, 2 * l * l], [-12, -6 * l, 12, -6 * l], [6 * l, 2 * l * l, -6 * l, 4 * l * l]];
    const me = [[156, 22 * l, 54, -13 * l], [22 * l, 4 * l * l, 13 * l, -3 * l * l], [54, 13 * l, 156, -22 * l], [-13 * l, -3 * l * l, -22 * l, 4 * l * l]];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { K[e * 2 + i][e * 2 + j] += ke[i][j] * k; M[e * 2 + i][e * 2 + j] += me[i][j] * w; }
  });
  // M = LLᵀ に分け、L⁻¹KL⁻ᵀ の固有値を解く
  const L = zero();
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = M[i][j];
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    L[i][j] = i === j ? Math.sqrt(s) : s / L[j][j];
  }
  const solve = (rows) => { for (let i = 0; i < n; i++) for (let c = 0; c < n; c++) { let s = rows[i][c]; for (let k = 0; k < i; k++) s -= L[i][k] * rows[k][c]; rows[i][c] = s / L[i][i]; } return rows; };
  const flip = (a) => a.map((_, i) => Float64Array.from(a, (row) => row[i]));
  const A = solve(flip(solve(K)));
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) A[i][j] = A[j][i] = (A[i][j] + A[j][i]) / 2;
  const { values, vec } = eigen(A);
  const at = parts.reduce((list, { len }) => [...list, list.at(-1) + len], [0]);
  return values.map((value, k) => {
    const y = Float64Array.from(vec[k]);
    for (let i = n - 1; i >= 0; i--) { for (let j = i + 1; j < n; j++) y[i] -= L[j][i] * y[j]; y[i] /= L[i][i]; }
    return { f: Math.sqrt(Math.max(0, value)) / (2 * Math.PI), y, at };
  }).filter((mode) => mode.f > 5 && mode.f < TOP).sort((a, b) => a.f - b.f); // 5Hz 以下は、曲がらずに動くだけのもの
}
/** 固有振動の、胴の端から x（m）の所の揺れ幅 */
function shapeAt({ y, at }, x) {
  let e = 0;
  while (e < at.length - 2 && x > at[e + 1]) e++;
  const l = at[e + 1] - at[e], t = Math.min(1, Math.max(0, (x - at[e]) / l));
  return (1 - 3 * t * t + 2 * t ** 3) * y[e * 2] + l * (t - 2 * t * t + t ** 3) * y[e * 2 + 1] + (3 * t * t - 2 * t ** 3) * y[e * 2 + 2] + l * (t ** 3 - t * t) * y[e * 2 + 3];
}

/** 長方形の板を重ねた断面の、曲げの硬さと 1m の重さ。layers = [幅, 厚み, 木]（下から）。round = 丸いネックの裏で減る分、channel = 裏の丸みと、調整の鉄芯を通す溝で曲がりやすくなる分 */
function section(layers, round = 1, channel = 1) {
  let z = 0, ea = 0, ez = 0, ei = 0, m = 0;
  layers.forEach(([w, t, wood], i) => {
    const k = i ? 1 : round, area = w * t * k, e = wood.e * 1e9, mid = z + t / 2;
    ea += e * area; ez += e * area * mid; ei += e * (area * mid * mid + w * t ** 3 / 12 * k * (i ? 1 : channel)); m += wood.rho * area;
    z += t;
  });
  return { ei: ei - ez * ez / ea, m };
}

/**
 * 胴の表の板の揺れ。アコースティックだけ（ほかの箱物は boxModes）。[高さ Hz, 動く重さ kg]。
 * ドレッドノートの下の3つ（空気・表板・裏板と組んだもの）は、計測の報告に多い高さ。上は間隔をならした推定で、重さは表板の材と厚みからの計算に合わせた
 */
const PLATES = { box: { first: [[98, 0.6], [186, 0.3], [232, 0.5]], step: 92, mass: 0.35, loss: 0.03 } };
function plateModes(kind, wood) {
  const plate = PLATES[kind];
  if (!plate) return [];
  const list = [...plate.first];
  // 高いほど間を広げ、その分だけ1つを軽くして、揺れやすさの平均を保つ
  for (let f = list.at(-1)[0] + plate.step, i = 0; f < 9000; i++) {
    const wide = 1 + f / 2500;
    list.push([f, plate.mass * (1 + 0.3 * Math.sin(i * 1.7)) / wide]);
    f += plate.step * wide * (1 + 0.22 * Math.sin(i * 2.4));
  }
  return list.map(([f, mass], i) => ({ f, mass, q: 1 / (plate.loss + (wood.loss - 0.008) * 1.5), out: i < 3 ? 1 : (i % 2 ? -0.5 : 0.5) }));
}

/**
 * 箱物の揺れの表を、選んだ胴の木に合わせる。box = { rows, at, from（表を作ったときの胴の木） }
 * 板の揺れの高さは 硬さ ÷ 密度 の平方根、重さは密度で決まる。空気の揺れは木で変わらない
 */
export function boxModes({ rows, at, from }, wood, loss) {
  const was = WOODS[from], tune = Math.sqrt(wood.e / wood.rho * was.rho / was.e), light = Math.sqrt(was.rho / wood.rho);
  return rows.map(([f, foot, air, ...top]) => { const high = f * tune ** (1 - air); return { f: high, loss: loss + HOLD(high), foot: foot * light, top: [foot, ...top].map((v) => v * light), at }; });
}
/** 表板の、駒から x（m）の所の振れ幅 */
function topAt({ top, at }, x) {
  const i = Math.max(1, Math.min(at.length - 1, at.findIndex((v) => v >= x) < 0 ? at.length - 1 : at.findIndex((v) => v >= x))), t = Math.min(1, Math.max(0, (x - at[i - 1]) / (at[i] - at[i - 1])));
  return top[i - 1] + (top[i] - top[i - 1]) * t;
}

/** 1つの揺れのコンダクタンス。shape2 = 揺れ幅の2乗 / 重さ */
const conductance = (f, f0, loss, shape2) => { const w = 2 * Math.PI * f, w0 = 2 * Math.PI * f0; const d = w0 * w0 - w * w, r = loss * w0 * w; return shape2 * w * r / (d * d + r * r); };

/**
 * 楽器の木の揺れ。長さは m
 * b = { bass, scale, body, neck, board（WOODS の名前）, hollow（null・'semi'・'hollow'・'box'）, headless, thick: [胴], neckThick, neckWide: [ナット, 付け根] }
 *   dense = { body, neck } 同じ種類の木の平均の何倍の重さか
 *   box = 箱物の揺れの表（instrument_sound.js が形ごとに渡す。無ければ null）
 * 返すもの: modes（固有振動の高さ）、neck(f, x)（弦の駒から x m の所の揺れやすさ s/kg）、bridge(f)、plates（アコースティックの胴の響き）、box（箱物の揺れ）
 */
export function buildBody(b) {
  const body = grown(WOODS[b.body], b.dense?.body), neck = grown(WOODS[b.neck], b.dense?.neck), board = WOODS[b.board];
  const tail = b.bass ? 0.11 : b.hollow === 'box' ? 0.17 : 0.13; // 駒から胴の端
  const join = b.scale * 2 ** -((b.hollow === 'box' ? 14 : 16.5) / 12); // 駒から胴の付け根
  const head = b.headless ? 0.03 : b.bass ? 0.22 : 0.18;
  const wide = b.bass ? 0.3 : 0.28; // くびれと角をならした胴の幅
  // 中空の胴は、重さと硬さを、板と空気の割合だけ減らす
  const [mass, stiff] = { semi: [0.62, 0.8], hollow: [0.36, 0.5], box: [0.13, 0.22] }[b.hollow] || [1, 1];
  const parts = [];
  const add = (len, n, of) => { for (let i = 0; i < n; i++) parts.push({ len: len / n, ...of((i + 0.5) / n) }); };
  const solid = section([[wide, b.thick, body]]);
  add(tail + join, 9, () => ({ ei: solid.ei * stiff, m: solid.m * mass }));
  const long = b.scale - join;
  add(long, 15, (t) => {
    const s = 1 - t, w = b.neckWide[0] + (b.neckWide[1] - b.neckWide[0]) * s * 0.7;
    return section([[w, b.neckThick - 0.005 + 0.002 * s, neck], [w, 0.005, board]], 0.78, 0.6);
  });
  add(head, 4, () => { const s = section([[b.headless ? 0.045 : 0.078, 0.0155, neck]]); return { ei: s.ei, m: s.m + (b.headless ? 0 : (b.bass ? 0.36 : 0.2) / head) }; }); // ペグの重さを足す
  const loss = neck.loss * 0.7 + board.loss * 0.3;
  const modes = beamModes(parts);
  const plates = b.box ? [] : plateModes(b.hollow, body), box = b.box ? boxModes(b.box, body, body.loss) : null;
  const seen = new Map();
  const at = (x) => { if (!seen.has(x)) seen.set(x, modes.map((mode) => shapeAt(mode, tail + x) ** 2)); return seen.get(x); };
  const beam = (f, x) => { const amp = at(x); return modes.reduce((sum, mode, i) => sum + conductance(f, mode.f, loss + HOLD(mode.f), amp[i]), REST); };
  return {
    modes: modes.map((mode) => mode.f), plates, box,
    neck: beam,
    // 箱物の表には、ネックと胴全体の曲がりも入っている
    bridge: (f) => (box ? box.reduce((sum, m) => sum + conductance(f, m.f, m.loss, m.foot ** 2), REST) : beam(f, 0)) + plates.reduce((sum, p) => sum + conductance(f, p.f, 1 / p.q, 1 / p.mass), 0),
  };
}

/* ----- 裏のばねと釣り合って浮いている台 -----
 * float = instrument_bend.js の floatOf が返す値
 */
/**
 * 台の揺れやすさ（s/kg）のうち、弦の勢いを奪う分。弦が台を上下に押すと、支点を軸に、弦とばねに引き戻されながら傾く。
 *  ばねは重さのある巻き線なので、中を波が往復する。引き戻す硬さは k の θ·cot(θ) 倍（θ = 波が端から端まで進む間の位相）で、共振の高さで大きく変わる
 */
function yieldOf({ back, strung, heavy, drag, springs }, f) {
  const w = 2 * PI * f, t = w * Math.sqrt(springs.m / springs.k), u = t * springs.loss / 2; // 位相 = t − ju
  // cot(t − ju) = (sin 2t + j·sinh 2u) / (cosh 2u − cos 2t)
  const under = Math.cosh(2 * u) - Math.cos(2 * t), re = Math.sin(2 * t) / under, im = Math.sinh(2 * u) / under, k = springs.count * springs.k * springs.arm ** 2;
  const hard = strung + k * (t * re + u * im) - heavy * w * w, lose = k * (t * im - u * re) + w * drag;
  return w * back * back * lose / (hard * hard + lose * lose);
}
const KICK = { seconds: 1.2, rate: 400, fine: 8 };
/**
 * 弾いた反動での、台の傾き（rad、正 = 緩む向き）。1秒に KICK.rate 個の並び
 *  弾くまでは、弦を押す力の駒の分が台の後ろを沈め、弦が伸びて増えた張りが前へ引く。外れた後は、平均すると押す力は消え、張りの増えは半分になって、揺れと一緒に減る
 */
function kickOf({ back, up, hz, heavy, drag, rests }, scale, string, { list, L, string: s, gone, push, spot, lean }, rate) {
  const till = Math.max(1, gone) / rate, bent = push * Math.hypot(1, lean) * spot * (L - spot) / (L * s.tension); // bent = 外れるときの、弦のずれ
  const more = 2e11 * PI * s.core ** 2 / 4 / (scale + rests[string]) * bent * bent / 2 * (1 / spot + 1 / (L - spot)); // 張りの増え（N）
  const hard = heavy * (2 * PI * hz) ** 2, dt = 1 / (KICK.rate * KICK.fine), out = new Float32Array(KICK.seconds * KICK.rate + 1);
  let angle = 0, speed = 0;
  for (let i = 1; i < out.length; i++) {
    for (let j = 0; j < KICK.fine; j++) {
      const t = ((i - 1) * KICK.fine + j) * dt, part = t / till;
      const turn = part < 1 ? more * part * part * up - push * part * (1 - spot / L) * back : more / 2 * Math.exp(-2 * list[0].decay * (t - till)) * up;
      speed += (turn - hard * angle - drag * speed) / heavy * dt;
      angle += speed * dt;
    }
    out[i] = angle * Math.min(1, 4 * (1 - i / (out.length - 1))); // 終わりは 0 へ寄せる
  }
  return { tilt: out, seconds: KICK.seconds };
}

/* ----- ピックアップ -----
 * h = コイルのインダクタンス（H）、r = 直流抵抗（kΩ）、c = 巻き線の容量（pF）、coils = 拾う列の位置（mm、ピックアップの中心から）、wide = 1列が拾う幅（mm）、gap = 弦から磁石（mm）、press = 最後のフレットを押さえたときの弦から磁石（mm、[低い弦, 高い弦]。開放弦や手前のフレットでは、その分だけ離れる）、level = 出力の強さ、wire = 巻き線の太さ（mm。無ければ 0.063）。
 * press はフェンダーのベースの説明書の調整値（プレベ・ジャズベの昔の型 8/64・6/64 インチ。ソープバーは現行の型の 7/64・5/64 を当てた推定）、open は開放弦のままの距離で、スティングレイの Music Man の工場の値（6/32 インチ）
 * h は、ストラトの単巻きが Zollner と Fender の公表値、PAF 型が Mojotone の示す 3.2〜4.6、P90 と丸耳の単巻きが利用者の実測の報告（6.45、4.54）、プレベ型が Gavet の公表値。ほか（guess: true）は、大きさと直流抵抗からの推定
 * level = 電圧の大きさ（ストラトの単巻きが 1。2列の型は、2列を合わせた値）。hum は、リアどうしの電圧が単巻きの 2倍になる値。DiMarzio の公表の出力は PAF 36th Anniversary Bridge 285mV、True Velvet Bridge 142mV
 * hot は hum の 1.34倍（同じく Seymour Duncan の SH-6 792mV と SH-1 593mV。DiMarzio の Super Distortion 425mV なら 1.5倍）、rail は「単巻きの約2倍」（DiMarzio Fast Track 1 の説明）、tron は公表値が無く、hum との比を直流抵抗と巻き数から置いた推定
 */
export const PICKUPS = {
  single: { h: 2.4, r: 5.9, c: 110, coils: [0], wide: 9, gap: 3, level: 1 },
  tele: { h: 2.9, r: 7, c: 120, coils: [0], wide: 9, gap: 3, level: 1.1, guess: true },
  lipstick: { h: 1.9, r: 7, c: 110, coils: [0], wide: 8, gap: 3.2, level: 0.8, guess: true },
  hum: { h: 4.2, r: 7.8, c: 100, coils: [-9.4, 9.4], wide: 9, gap: 2.8, level: 2.05 },
  hot: { h: 6.5, r: 12, c: 110, coils: [-9.4, 9.4], wide: 9, gap: 2.6, level: 2.75, wire: 0.05, guess: true },
  range: { h: 4.75, r: 10.6, c: 100, coils: [-8.5, 8.5], wide: 9, gap: 3, level: 2.05, guess: true }, // h・r はフェンダーの公表値（フロント 4.2H・10.3kΩ、リア 5.3H・10.9kΩ）の真ん中。level は hum と同じと置いた推定
  rail: { h: 4, r: 10, c: 90, coils: [-4.5, 4.5], wide: 6, gap: 2.8, level: 2.05, wire: 0.05, guess: true },
  p90: { h: 6.45, r: 8.2, c: 150, coils: [0], wide: 14, gap: 3, level: 1.45 },
  jazzmaster: { h: 4.54, r: 8, c: 150, coils: [0], wide: 14, gap: 3.4, level: 1.15 },
  jaguar: { h: 3.8, r: 6.8, c: 110, coils: [0], wide: 9, gap: 3, level: 1.15 }, // h・r は Zollner の実測（クロー付き。無しは 3.15H）。音は「ストラトより大きい」だけで、level・c は推定
  tron: { h: 1.6, r: 4.2, c: 80, coils: [-8.5, 8.5], wide: 7, gap: 3, level: 1.45, guess: true },
  higain: { h: 5, r: 10, c: 140, coils: [0], wide: 9, gap: 3, level: 1.25, guess: true },
  toaster: { h: 2.3, r: 7.2, c: 120, coils: [0], wide: 10, gap: 3.6, level: 0.85, guess: true },
  split: { h: 3.36, r: 6.5, c: 30, coils: [0], wide: 11, press: [3.2, 2.4], level: 1.1 },
  jazz: { h: 3.4, r: 7.4, c: 150, coils: [0], wide: 9, press: [3.2, 2.4], level: 0.85, guess: true },
  mm: { h: 1.9, r: 2.9, c: 160, coils: [-9.5, 9.5], wide: 11, open: 4.8, level: 0.6, guess: true },
  soap: { h: 4, r: 8, c: 120, coils: [-8, 8], wide: 9, press: [2.8, 2], level: 0.7, guess: true },
};
/** アンプを通さないときの音量。電圧の大きいピックアップでも、同じくらいの大きさで聞こえるようにそろえる */
export const evenOf = (pickups) => 1 / Math.max(1, ...pickups.map(({ kind }) => PICKUPS[kind].level));

/* ----- 1音 ----- */
const AIR = { rho: 1.2, eta: 1.8e-5 };
const DISLOCATION = 1 / 5500; // 鉄の結晶のずれによる損失。論文の値
const SIDE = { top: 12, level: 0.15, lost: 0.15, shift: 1.0003 }; // 論文の IV-C（ピックアップは板と垂直の揺れをおもに拾う）に合わせた推定
/** n 番目の倍音の1秒あたりの減り方。fret までの長さ L の弦。side = 木へ逃げる分の割合 */
function decayOf(s, wood, f, L, side = 1) {
  const air = (2 * PI * AIR.eta + 2 * PI * s.d * Math.sqrt(PI * AIR.eta * AIR.rho * f)) / (2 * PI * s.mass * f);
  const bend = 4 * PI * PI * s.mass * s.ei * f * f * s.bend / s.tension ** 2;
  const lost = side * s.tension * (wood.neck(f, L) + wood.bridge(f)) / (PI * L * f);
  return PI * f * (air + bend + DISLOCATION + s.rub + lost);
}
/** 弦の倍音ごとの高さ・減り方・波の数。長さは押さえたフレットから駒まで */
export function partialsOf(sound, string, fret, rate = 44100) {
  const s = sound.strings[string], L = sound.scale * 2 ** (-fret / 12), f0 = pitch(s.midi + fret);
  const stiff = PI * PI * s.ei / (s.tension * L * L);
  const list = [];
  for (let n = 1; n < 400; n++) {
    const f = n * f0 * Math.sqrt((1 + stiff * n * n) / (1 + stiff)); // 1倍音で合わせて調弦する
    if (f > Math.min(12000, rate * 0.4)) break;
    const k = n * PI / L;
    list.push({ n, f, k, decay: decayOf(s, sound.wood, f, L) });
    // 板と平行な向きの揺れ。木へ逃げにくいので、小さいが長く残る。高さがわずかに違い、ゆっくりうなる
    if (n <= SIDE.top) list.push({ n, f: f * SIDE.shift, k, decay: decayOf(s, sound.wood, f, L, SIDE.lost), side: true });
  }
  return { list, L, f0, string: s };
}

/* ----- 弦を1コマずつ動かす -----
 * push = 弦がピック・指から外れる力（N）、angle = そのうち板と垂直な向きの割合、speed = 手の速さ（m/s）、
 * hold = ピック・指の硬さ（N/m）、tip = 外れるまでに滑る長さ（m）、soft = 弦に当たる幅（m）。どれも推定
 * ベースの push は、G弦を駒から 9cm で弾き、13.5cm で板と垂直に測った揺れ（指で約 -0.9〜+0.35mm、ピックで幅 0.5mm ほど）に合わせた。Mustonen ほか、ISMA 2014 の図5・図6
 */
const PICK = { push: { gt: 2.16, ba: 3 }, angle: 0.5, speed: 0.6, tip: 0.0001, soft: 0.0025 };
// ピックの素材の硬さ（Pa）。ウルテムは製造元の公表値。トーテックスは Delrin 500 の曲げの公表値（ISO 178）。ナイロンは水分を含んだときの、セルロイドは似た樹脂からの推定
export const PICK_KINDS = { nylon: 1.6e9, celluloid: 2.2e9, tortex: 3e9, ultem: 3.5e9 };
export const PICK_MM = 0.73; // 標準の厚さ
// 指から出ている長さ・幅（m）と、弦が滑り落ちるまでに先がしなる量（m）。どれも推定
const BLADE = { long: 0.008, wide: 0.012, slip: 0.0016 };
/**
 * ピックを、指で根元を挟んだ板ばねとみなす。硬さは厚さの3乗と素材で決まる。
 * 薄いとしなって先が逃げるので、弦を強く引けない。厚いと角が丸く、弦が外れるまでに長く滑るので、高い音が減る
 */
export function pickOf({ kind = 'celluloid', mm = PICK_MM }, pre) {
  const hold = PICK_KINDS[kind] * BLADE.wide * (mm / 1000) ** 3 / (4 * BLADE.long ** 3);
  const push = PICK.push[pre], most = hold * BLADE.slip;
  return { ...PICK, springy: true, hold, push: (force) => 1 / (1 / (push * force) + 1 / most), tip: PICK.tip * mm / PICK_MM };
}
const FINGER = { push: 5.6, angle: 0.4, speed: 0.8, hold: 2500, tip: 0.00015, soft: 0.009 };
/** 弾く物。tool = { kind: 'finger' か PICK_KINDS の名前, mm: 厚さ }。無ければ、ベースは指、ほかは標準のピック */
const handOf = (sound, tool) => ((tool?.kind ?? (sound.bass ? 'finger' : '')) === 'finger' ? { ...FINGER, push: (force) => (sound.bass ? FINGER.push : 2.1) * force } : pickOf(tool || {}, sound.pre));
const FRET = { hard: 4e5, longest: 0.3 }; // 弦がフレットを押したときの硬さ（N/m）と、当たるかどうかを調べる最長の時間（秒）
// 弦高（m）。nut = 1フレットの上のすき間、mid = 12フレットの上のすき間 [低い弦, 高い弦]、bow = ネックの反り。一般的な調整の値
const ACTION = { gt: { nut: 0.0004, mid: [0.002, 0.0016], bow: 0.0002 }, ba: { nut: 0.0005, mid: [0.0026, 0.002], bow: 0.0003 }, ac: { nut: 0.0005, mid: [0.0025, 0.002], bow: 0.0002 } };

/** 弦の下の面の、フレットの面からの高さを決める値。xOf = フレットの駒からの距離、saddle = 駒の所の高さ、slope = 開放弦の傾き */
function heightOf(sound, string) {
  const { nut, mid } = ACTION[sound.acoustic ? 'ac' : sound.pre], S = sound.scale, xOf = (n) => S * 2 ** (-n / 12);
  const slope = (mid[0] + (mid[1] - mid[0]) * string / Math.max(1, sound.count - 1) - nut) / (xOf(1) - xOf(12));
  return { xOf, slope, saddle: nut + slope * xOf(1) };
}
const LOW_PRESS = [2.8, 2]; // 調整値の資料が無いベース（リッケンバッカー）のすき間（mm）。フェンダーの現行の型の値を当てた推定
/** 弦から磁石までの距離（m）。x = 駒からの距離。最後のフレットを押さえて測った値に、今の弦が浮いている分を足す */
export function gapOf(sound, { gap, open, press = sound.bass ? LOW_PRESS : null }, x, string, fret) {
  if (open || !press) return (open || gap) / 1000;
  const { xOf, slope, saddle } = heightOf(sound, string);
  const rise = fret ? saddle * (1 - x / xOf(fret)) : saddle - slope * x;
  return (press[0] + (press[1] - press[0]) * string / Math.max(1, sound.count - 1)) / 1000 + rise - saddle * (1 - x / xOf(sound.frets));
}

/** 押さえた所より胴側のフレットの、駒からの距離 x と、止まっている弦とのすき間 room（m） */
export function fretsUnder(sound, string, fret) {
  const { nut, bow } = ACTION[sound.acoustic ? 'ac' : sound.pre], S = sound.scale, { xOf, slope, saddle } = heightOf(sound, string);
  const dip = (x) => { const t = Math.min(1, (S - x) / (S * 0.65)); return bow * 4 * t * (1 - t); };
  const from = fret ? xOf(fret) : S, start = fret ? -dip(from) : nut - slope * (S - xOf(1));
  const out = [];
  for (let n = fret + 1; n <= sound.frets; n++) {
    const x = xOf(n);
    out.push({ x, room: start + (saddle - start) * (1 - x / from) + dip(x) });
  }
  return out;
}

/**
 * 弾いてから、弦がフレットに当たらなくなるまでを、1標本ずつ進める。
 * 倍音1つ1つがばねとおもりで、次の位置 = a × 今 − b × 1つ前 + 受けた力。力は、ピックが押す分と、フレットが押し返す分。
 *  ピック: 弦を押しながら進み、力が push を超えると先端を滑って外れる。外れる速さは、弦の重さと張りで決まる
 *  フレット: 弦がすき間より下がったら押し返す。強く弾くほど当たり、音がびびる
 * 返すもの: lean は swayOf のための値、push・spot = 外れるときの板の向きの力と弾いた所、line = 1コマごとの全倍音の位置、steps = コマの数、hits = フレットに当たったコマの数、a・b = 続きを解くための係数
 */
export function swing(sound, { string, fret = 0, force = 1, at, tool }, rate = 44100) {
  const { list, L, string: s } = partialsOf(sound, string, fret, rate);
  const hand = handOf(sound, tool), count = list.length, dt = 1 / rate;
  const spot = Math.min(at ?? (sound.bass ? 0.15 : sound.acoustic ? 0.14 : 0.12), L * 0.45);
  const a = new Float64Array(count), b = new Float64Array(count), give = new Float64Array(count), pick = new Float64Array(count), feel = new Float64Array(count);
  list.forEach((q, m) => {
    const w = 2 * PI * q.f, r = Math.exp(-q.decay * dt), half = q.k * hand.soft / 2;
    a[m] = 2 * r * Math.cos(w * dt); b[m] = r * r;
    give[m] = (1 - a[m] + b[m]) / (w * w * s.mass * L / 2); // 押し続けたとき、ちょうど力のつり合う所で止まる
    pick[m] = Math.sin(q.k * spot) * Math.sin(half) / half;
    if (!q.side) feel[m] = pick[m];
  });
  const under = fretsUnder(sound, string, fret), rows = under.map(({ x }) => Float64Array.from(list, (q) => (q.side ? 0 : Math.sin(q.k * x))));
  const reach = (p, q) => { let sum = 0; for (let m = 0; m < count; m++) sum += p[m] * q[m] * give[m]; return sum; }; // q を 1N で押したとき、次のコマで p が動く長さ
  const own = reach(feel, feel), cross = rows.map((p) => rows.map((q) => reach(p, q)));
  const side = list.map((q) => (q.side ? SIDE.level : 1));
  const limit = hand.push(force) * hand.angle, speed = hand.speed * hand.angle * (0.5 + 0.5 * force);
  const longest = Math.ceil(FRET.longest * rate), calm = Math.ceil(3 * rate / list[0].f); // 3回揺れる間当たらなければ、もう当たらない
  let line = new Float64Array(count * 4096), now = new Float64Array(count), back = new Float64Array(count), next = new Float64Array(count);
  const press = new Float64Array(under.length), low = new Float64Array(under.length);
  // 外れ始めると、しなっていたピックが戻り、その分だけ早く外れる。指の肉は戻るのが遅いので数えない。0.15 は、ピックの重さで戻り切れない分
  const snap = hand.springy ? Math.max(0.15, 1 - limit / (hand.hold * hand.tip)) : 1;
  let slipAt = -1, slipFrom = 0, gone = -1, last = 0, hits = 0, i = 0;
  for (; i < longest; i++) {
    for (let m = 0; m < count; m++) next[m] = a[m] * now[m] - b[m] * back[m];
    if (gone < 0) { // 板の向きへ押す
      let u = 0;
      for (let m = 0; m < count; m++) u -= feel[m] * next[m];
      let F = 0;
      if (slipAt < 0) {
        F = Math.max(0, hand.hold * (speed * i * dt - u) / (1 + hand.hold * own));
        if (F >= limit) { F = limit; slipAt = i; slipFrom = u + own * F; }
      } else {
        const slid = slipFrom - (u + own * limit) + speed * (i - slipAt) * dt;
        F = limit * Math.min(1, 1 - slid / (hand.tip * snap));
        if (F <= 0) { F = 0; gone = last = i; }
      }
      for (let m = 0; m < count; m++) next[m] -= give[m] * pick[m] * side[m] * F;
    }
    // フレット。隣どうしが押し合うので、2回くり返して合わせる
    let touch = false;
    for (let j = 0; j < under.length; j++) {
      const row = rows[j];
      let u = under[j].room;
      for (let m = 0; m < count; m++) u += row[m] * next[m];
      low[j] = u; press[j] = 0;
      if (u < 0) touch = true;
    }
    if (touch) {
      for (let turn = 0; turn < 2; turn++) for (let j = 0; j < under.length; j++) {
        let u = low[j];
        for (let l = 0; l < under.length; l++) if (l !== j) u += cross[j][l] * press[l];
        press[j] = u < 0 ? -u * FRET.hard / (1 + FRET.hard * cross[j][j]) : 0;
      }
      for (let j = 0; j < under.length; j++) if (press[j]) { const row = rows[j], P = press[j]; for (let m = 0; m < count; m++) next[m] += give[m] * row[m] * P; }
      hits++; last = i;
    }
    if ((i + 1) * count > line.length) { const more = new Float64Array(line.length * 2); more.set(line); line = more; }
    line.set(next, i * count);
    [back, now, next] = [now, next, back];
    if (gone >= 0 && i - last > calm) { i++; break; }
  }
  return { list, L, string: s, line, steps: i, hits, gone, a, b, push: limit, spot, lean: Math.sqrt(1 - hand.angle ** 2) / hand.angle };
}

/** 弦の動きを、gains[列](倍音) の重みで列ごとに足す。当たらなくなった後は、力を受けずに減っていくだけなので、倍音ごとに続きを解く */
function ring({ list, line, steps, a, b }, gains, size, rate) {
  const rows = gains.map(() => new Float64Array(size)), wave = new Float64Array(size), count = list.length;
  const heavy = list.map((q) => gains.map((g) => g(q))), head = Math.min(steps, size);
  // 残った揺れの大きさ。耳に届くのは速さなので、高さも掛けて比べる
  const left = list.map((q, m) => {
    const w = 2 * PI * q.f / rate, x = line[(steps - 1) * count + m], y = line[(steps - 2) * count + m];
    return Math.hypot(x, (y * Math.sqrt(b[m]) - x * Math.cos(w)) / Math.sin(w)) * q.f * Math.max(...heavy[m].map(Math.abs));
  });
  const top = Math.max(...left);
  list.forEach((q, m) => {
    for (let i = 0; i < head; i++) wave[i] = line[i * count + m];
    const loud = left[m] / top;
    const end = loud > 1e-5 ? Math.min(size, steps + Math.ceil(Math.log(loud / 1e-5) / q.decay * rate)) : head;
    let x = wave[head - 1], back = wave[head - 2];
    const [am, bm] = [a[m], b[m]];
    for (let i = head; i < end; i++) { const next = am * x - bm * back; back = x; x = next; wave[i] = x; }
    rows.forEach((row, j) => { const v = heavy[m][j]; for (let i = 0; i < end; i++) row[i] += v * wave[i]; });
  });
  return rows;
}

/**
 * 箱物の表板の動きを、弦の動き rows から引く。ピックアップは表板に付いて一緒に動くので、拾うのは弦と板の差。
 * 駒が動いた分は弦も動く（駒の所で全部、フレットの所で 0）。push = 駒が受ける力（N）、spots = rows ごとの駒からの距離（m）
 */
function shake(rows, push, modes, spots, L, rate) {
  const size = push.length, ways = modes.map((mode) => {
    const w = 2 * PI * mode.f / rate, r = Math.exp(-w * mode.loss / 2);
    return { a: 2 * r * Math.cos(w), b: -r * r, give: mode.foot * r * Math.sin(w) / (w * rate * rate), heavy: spots.map((x) => mode.foot * (1 - x / L) - topAt(mode, x)) };
  });
  // 揺れ方が160ほどあり、1つずつ全部の標本を回すと1音に0.3秒かかる。4つの揺れ方と2つの列をまとめて、1回で進める
  const none = { a: 0, b: 0, give: 0, heavy: spots.map(() => 0) }, spare = rows.length % 2 ? new Float64Array(size) : null;
  for (let k = 0; k < ways.length; k += 4) for (let j = 0; j < rows.length; j += 2) {
    const [m0, m1 = none, m2 = none, m3 = none] = ways.slice(k, k + 4), one = rows[j], two = rows[j + 1] ?? spare;
    const { a: a0, b: b0, give: g0 } = m0, { a: a1, b: b1, give: g1 } = m1, { a: a2, b: b2, give: g2 } = m2, { a: a3, b: b3, give: g3 } = m3;
    const [p0, p1, p2, p3] = [m0.heavy[j], m1.heavy[j], m2.heavy[j], m3.heavy[j]], [q0, q1, q2, q3] = [m0, m1, m2, m3].map((m) => m.heavy[j + 1] ?? 0);
    let x0 = 0, x1 = 0, x2 = 0, x3 = 0, y0 = 0, y1 = 0, y2 = 0, y3 = 0; // x = 今、y = 1つ前
    for (let i = 1; i < size; i++) {
      const u = push[i - 1];
      const n0 = a0 * x0 + b0 * y0 + g0 * u, n1 = a1 * x1 + b1 * y1 + g1 * u, n2 = a2 * x2 + b2 * y2 + g2 * u, n3 = a3 * x3 + b3 * y3 + g3 * u;
      y0 = x0; x0 = n0; y1 = x1; x1 = n1; y2 = x2; x2 = n2; y3 = x3; x3 = n3;
      one[i] += p0 * n0 + p1 * n1 + p2 * n2 + p3 * n3;
      two[i] += q0 * n0 + q1 * n1 + q2 * n2 + q3 * n3;
    }
  }
}

/* ----- 回路 ----- */
/** 巻き線の太さ（mm）。0.063 が 42 番、0.056 が 43 番、0.050 が 44 番 */
export const WIRES = [0.063, 0.056, 0.05];
const FULL = 1.2; // 元の巻き数から、同じ太さの線で増やせる上限（推定）。巻き枠に入る量は、細い線ほど多い
export const mostTurns = (kind, wire) => FULL * ((PICKUPS[kind].wire || WIRES[0]) / (wire || PICKUPS[kind].wire || WIRES[0])) ** 2;
/**
 * コイルを巻き直す。turns = 元の巻き数を 1 とした割合、wire = 線の太さ（無ければ元のまま）
 *  インダクタンスは巻き数の2乗、出力は巻き数、抵抗は線の長さ ÷ 断面積。外側ほど1周が長い分も足す
 *  容量は、巻き数ではほとんど変わらず、細い線で増える。5,000〜12,000 回巻いたコイルの共振の実測（arXiv:2409.19782 の式5・6）から逆算した
 */
export function rewind(kind, { turns = 1, wire } = {}) {
  const coil = PICKUPS[kind], own = coil.wire || WIRES[0], d = wire || own, n = Math.min(turns, mostTurns(kind, d));
  return { ...coil, h: coil.h * n * n, r: coil.r * n * (1 + 0.1 * (n - 1)) * (own / d) ** 2, c: coil.c * (own / d) ** 3.5, level: coil.level * n, turns: n, wire: d };
}
/**
 * つまみ（可変抵抗器）の、回した割合 → 抵抗の割合。
 * A カーブは、抵抗の違う2本の帯を真ん中でつないだ作り。半分まで回して 15% とした（代表的な値）。B カーブは回した分だけ変わる
 */
export const taper = (turn, curve = 'A') => (curve === 'B' ? turn : turn < 0.5 ? turn * 0.3 : 0.15 + (turn - 0.5) * 1.7);

const THIN = 3.3e-9; // レブスターの切り替えに付くコンデンサ
const FILTERS = [12e-9, null, 3.9e-9], HELD = 4.7e-9, CUT = 3e-9; // グレッチのトーンの切り替え（深い・なし・浅い）、リッケンバッカーのベースのリア、ジャガーの低音カット
const CABLE = 500e-12, AMP = 1e6; // ケーブル（約5m）の容量と、アンプの入力
/** トーンのつまみの抵抗。並びを渡すと、コンデンサ1つを分け合う分をまとめる。50 = 絞り切っても残る分 */
const toneOhm = (sound, turn) => 1 / [turn].flat().reduce((sum, v) => sum + 1 / Math.max(50, sound.tonePot.value * taper(v, sound.tonePot.curve)), 0);
/** 使うピックアップとつまみから、部品の値を決める。eq = TRBX の低音・中音・高音とスイッチ（EQ）。スイッチがパッシブなら、基板を通らずケーブルへ出て、トーンのつまみが効く。kinds = rewind の戻り値（並列につなぐ）。thin = コンデンサ越しにつなぐピックアップの、kinds の中の番号 */
export function netOf(sound, kinds, { tone = 1, volume = 1, thin = null, eq = null, load = AMP } = {}) {
  if (thin !== null) { const k = kinds[thin]; return { ...netOf(sound, kinds.filter((_, i) => i !== thin), { tone, volume, eq, load }), side: { h: k.h, r: k.r * 1000, coil: k.c * 1e-12, cut: THIN } }; }
  const n = kinds.length || 1, mean = (key) => kinds.reduce((sum, k) => sum + k[key], 0) / n;
  const up = taper(volume, sound.loud), pot = sound.late ? 1e6 : sound.pot;
  return {
    h: mean('h') / n, r: mean('r') * 1000 / n, coil: mean('c') * 1e-12 * n, cable: sound.active && (!eq || eq.on) ? 60e-12 : CABLE, amp: load,
    tone: eq?.on ? 1e9 : toneOhm(sound, tone), cap: sound.cap, // 50 = 絞り切っても残る分
    pot, top: sound.late ? 0 : pot * (1 - up), low: sound.late ? 1e9 : Math.max(1, pot * up), after: sound.late ? up : 1, // スティングレイ（late）は、すぐ後ろが楽器の中のプリアンプで、音量はその後で変える
  };
}

/* ----- つまみごとの回路（ピックアップごとに音量やトーンが付く形） ----- */
/** つまみの初めの位置。sound.knobs の役目ごと */
export const restOf = (sound) => Object.fromEntries([...sound.knobs, ...(sound.switches.some((v) => v.id === 'rhythm') ? ['RV', 'RT'] : [])].map((name) => [name, name === 'B' || name === 'M' || (sound.eq && (name === 'F' || name === 'T')) ? 0.5 : 1]));
/** turns = 役目ごとのつまみの位置、on = TRBX のアクティブ。返すもの: netOf に渡す { tone, volume, eq } と、ピックアップごとのつまみがある形は parallel = 使うピックアップごとの { volume, tone, series } */
export function handsOf(sound, chosen, turns, on = true) {
  const has = (name) => sound.knobs.includes(name), at = (name) => turns[name] ?? 1;
  const own = (i) => (sound.pickups.length < 2 ? Number(sound.pickups[i].slot > 0) : Math.min(i, 1)); // 何番目のつまみか
  const eq = sound.eq ? { on, low: at('B'), mid: at('M'), high: at('T') } : null, volume = has('V') ? at('V') : 1;
  const shared = has('T') ? at('T') : has('T0') && !has('V0') ? [...new Set(chosen.map((i) => at(`T${own(i)}`)))] : 1;
  if (!has('V0') && !sound.eq) return { tone: shared, volume, eq };
  return { tone: shared, volume, eq, parallel: chosen.map((i) => {
    const n = own(i);
    if (sound.eq) return { volume: Math.min(1, 2 * (n ? at('F') : 1 - at('F'))), tone: null, series: 0 }; // バランサー。真ん中では、どちらも絞らない
    return { volume: at(`V${n}`), tone: has(`T${n}`) ? at(`T${n}`) : null, series: has('F') && n === 0 ? 1 - at('F') : 0 };
  }) };
}
/**
 * ピックアップごとの回路を、部品の並びにする。kinds = rewind の戻り値、hands = handsOf の戻り値
 * filter = 合わさる所からアースへ落とすコンデンサ（グレッチのトーンの切り替え）、held = 0.0047µF が直列に入るピックアップの、kinds の中の番号（リッケンバッカーのベース）
 * 節点は、ピックアップごとに [コイルの出口, 音量の入口]、全部が合わさる所、全体の音量の後。mix の形は、ピックアップが音量の真ん中の端子につながり、絞るとピックアップの側がアースへ寄る
 */
export function meshOf(sound, kinds, { tone, volume, eq, parallel }, load = AMP, { filter = null, held = null } = {}) {
  const count = kinds.length, sum = count * 2, end = sound.knobs.includes('V') ? sum + 1 : sum, parts = [], EARTH = -1, small = (v) => Math.max(200, v), series = (v) => Math.max(2000, v); // 直列の 2kΩ より小さい分は、ほぼ全開
  const add = (kind, a, b, value, place) => parts.push({ kind, a, b, value, place });
  const toned = (node, turn) => { const own = end + 1 + parts.length; add('r', node, own, toneOhm(sound, turn), 'tone'); add('c', own, EARTH, sound.cap); };
  const law = (v) => (sound.eq ? v : taper(v)), pot = sound.eq ? 250e3 : sound.pot;
  kinds.forEach((k, i) => {
    const { volume: own, tone: turn, series: extra } = parallel[i], coil = i * 2, top = extra > 0 || i === held ? coil + 1 : coil, up = law(own);
    parts.push({ kind: 'coil', a: coil, b: EARTH, h: k.h, value: k.r * 1000, source: i });
    add('c', coil, EARTH, k.c * 1e-12);
    if (extra > 0) add('r', coil, top, series(sound.pot * extra));
    else if (i === held) add('c', coil, top, HELD);
    if (turn !== null) toned(top, turn);
    add('r', top, sum, series(pot * (1 - up)));
    add('r', sound.mix || sound.eq ? top : sum, EARTH, small(pot * up), 'volume');
  });
  if (filter) add('c', sum, EARTH, filter);
  const late = sound.mix && sound.knobs.includes('V'); // グレッチは、トーンが全体の音量の後
  if (!eq?.on && parallel.every((one) => one.tone === null)) toned(late ? end : sum, tone);
  if (end !== sum) { const up = taper(volume); add('r', sum, end, series(sound.pot * (1 - up))); add('r', end, EARTH, small(sound.pot * up), 'volume'); }
  add('c', end, EARTH, sound.active && (!eq || eq.on) ? 60e-12 : CABLE, 'cable');
  add('r', end, EARTH, load, 'amp');
  return { parts, end };
}
/** 音量とトーンが1つずつの形に、コンデンサを足す。cut = ピックアップと音量の間に直列（ジャガーの低音カット）、bleed = 音量の入口と真ん中の間（絞ったときに高い音を逃がす。PRS）。net = netOf の戻り値 */
export const cutMesh = ({ h, r, coil, cable, tone, cap, top, low, amp }, { cut = null, bleed = null }) => ({ end: 3, parts: [
  { kind: 'coil', a: 0, b: -1, h, value: r, source: 0 }, { kind: 'c', a: 0, b: -1, value: coil }, cut ? { kind: 'c', a: 0, b: 1, value: cut } : { kind: 'r', a: 0, b: 1, value: 10 }, ...(bleed ? [{ kind: 'c', a: 1, b: 3, value: bleed }] : []),
  { kind: 'r', a: 1, b: 2, value: tone, place: 'tone' }, { kind: 'c', a: 2, b: -1, value: cap },
  { kind: 'r', a: 1, b: 3, value: Math.max(2000, top) }, { kind: 'r', a: 3, b: -1, value: Math.max(200, low), place: 'volume' },
  { kind: 'c', a: 3, b: -1, value: cable, place: 'cable' }, { kind: 'r', a: 3, b: -1, value: amp, place: 'amp' },
] });
/** 部品の並びを台形則で解く。inputs = コイルごとの電圧。返すものは circuit と同じ */
export function solve({ parts, end }, inputs, rate) {
  const nodes = [...new Set(parts.flatMap(({ a, b }) => [a, b]).filter((v) => v >= 0))], at = (v) => nodes.indexOf(v), n = nodes.length;
  const A = Array.from({ length: n }, () => Array(n).fill(0)), kept = [];
  for (const part of parts) {
    const { kind, value, h } = part, [a, b] = [at(part.a), at(part.b)];
    const g = kind === 'r' ? 1 / value : kind === 'c' ? 2 * value * rate : 1 / (value + 2 * h * rate);
    if (a >= 0) A[a][a] += g;
    if (b >= 0) A[b][b] += g;
    if (a >= 0 && b >= 0) { A[a][b] -= g; A[b][a] -= g; }
    if (kind !== 'r') kept.push({ ...part, a, b, g, back: kind === 'coil' ? g * (2 * h * rate - value) : 0, now: 0, was: 0 });
  }
  const inv = inverse(A), k = kept.length, P = new Float64Array(n * k); // たまった分 → 節点の電圧
  for (let i = 0; i < n; i++) kept.forEach(({ a, b }, j) => { P[i * k + j] = (a >= 0 ? inv[i][a] : 0) - (b >= 0 ? inv[i][b] : 0); });
  const size = inputs[0].length, out = new Float64Array(size), v = new Float64Array(n), push = new Float64Array(k), step = Math.round(rate / FLOW_RATE), flow = new Float32Array(Math.ceil(size / step) * FLOWS.length), sum = new Float64Array(FLOWS.length);
  const placed = parts.filter((part) => part.place && part.place !== 'cable').map((part) => ({ slot: { tone: 1, volume: 3, amp: 6 }[part.place], a: at(part.a), b: at(part.b), g: 1 / part.value })), cable = parts.find((part) => part.place === 'cable').value * rate, last = at(end);
  let before = 0;
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < k; j++) { const part = kept[j]; push[j] = part.kind === 'coil' ? part.g * inputs[part.source][i] + part.was : part.was; } // どちらも、節点 a へ流れ込む分
    for (let m = 0; m < n; m++) { let x = 0; for (let j = 0; j < k; j++) x += P[m * k + j] * push[j]; v[m] = x; }
    let coils = 0;
    for (let j = 0; j < k; j++) {
      const part = kept[j], u = (part.a >= 0 ? v[part.a] : 0) - (part.b >= 0 ? v[part.b] : 0);
      if (part.kind === 'coil') { const e = inputs[part.source][i] - u, current = part.g * e + part.was; part.was = part.back * current + part.g * e; coils += current * current; } // 出口へ流れる電流
      else part.was = 2 * part.g * u - part.was;
    }
    out[i] = v[last];
    const spent = [0, 0, 0, 0, 0, cable * (out[i] - before), 0];
    before = out[i];
    for (const { slot, a, b, g } of placed) spent[slot] += Math.abs(g * (v[a] - (b >= 0 ? v[b] : 0)));
    sum[0] += coils; sum[1] += spent[1] ** 2; sum[2] += (spent[3] + spent[6]) ** 2; sum[3] += spent[3] ** 2; sum[4] += (spent[5] + spent[6]) ** 2; sum[5] += spent[5] ** 2; sum[6] += spent[6] ** 2;
    if ((i + 1) % step === 0 || i === size - 1) { const row = Math.floor(i / step) * FLOWS.length; for (let j = 0; j < FLOWS.length; j++) { flow[row + j] = Math.sqrt(sum[j] / step); sum[j] = 0; } }
  }
  return { out, flow };
}

/** 逆行列（掃き出し法） */
function inverse(m) {
  const n = m.length, a = m.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(a[k][i]) > Math.abs(a[p][i])) p = k;
    [a[i], a[p]] = [a[p], a[i]];
    const d = a[i][i];
    for (let j = 0; j < 2 * n; j++) a[i][j] /= d;
    for (let k = 0; k < n; k++) if (k !== i) { const f = a[k][i]; for (let j = 0; j < 2 * n; j++) a[k][j] -= f * a[i][j]; }
  }
  return a.map((row) => row.slice(n));
}
/** 電流を測る所（instrument_circuit.js の絵の並び）と、1秒に測る回数 */
export const FLOWS = ['pickup', 'tone', 'toVolume', 'volume', 'toCable', 'cable', 'amp'];
export const FLOW_RATE = 60;
/**
 * コイル → トーン（可変抵抗とコンデンサ）→ ボリューム → ケーブル → アンプの入力。台形則で1標本ずつ解く。
 * 変数は [コイルの電流, コイルの出口の電圧, コンデンサの電圧, アンプの入力の電圧]。ボリュームが全開のときは、2つ目と4つ目が同じ所になる
 * side = コンデンサ（cut）越しにつながる、もう1つのコイル { h, r, coil, cut }。そのコイルの電圧は other。変数に [電流, 出口の電圧] が増える
 * 返すもの: out = アンプの入力の電圧、flow = 所ごとの電流の大きさ（二乗平均の平方根）
 */
export function circuit(input, rate, { h, r, coil, cable, tone, cap, top, low, amp, side }, other) {
  const open = top < 2000, base = open ? 3 : 4, n = base + (side ? 2 : 0), dt = 1 / rate / 2, end = open ? 1 : 3; // 2kΩ より小さい分は、ほぼ全開
  const drain = 1 / low + 1 / amp, near = open ? coil + cable : coil;
  const A = [[-r / h, -1 / h, 0, 0], [1 / near, -(1 / tone + (open ? drain : 1 / top)) / near, 1 / (tone * near), open ? 0 : 1 / (top * near)], [0, 1 / (tone * cap), -1 / (tone * cap), 0], [0, 1 / (top * cable), 0, -(1 / top + drain) / cable]].slice(0, base).map((row) => row.slice(0, base));
  if (side) { // コンデンサでつながる2つの出口は、たまる電気を分け合う。2元の連立方程式を解いた形
    const { cut } = side, det = near * cut + near * side.coil + cut * side.coil, main = A[1];
    for (const row of A) row.push(0, 0);
    A[1] = [...main.map((v) => v * near * (cut + side.coil) / det).slice(0, base), cut / det, 0];
    A.push([...Array(base).fill(0), -side.r / side.h, -1 / side.h], [...main.slice(0, base).map((v) => v * near * cut / det), (near + cut) / det, 0]);
  }
  const inv = inverse(A.map((row, i) => row.map((v, j) => (i === j ? 1 : 0) - dt * v)));
  const P = Float64Array.from(inv.flatMap((row) => row.map((_, j) => row.reduce((sum, v, k) => sum + v * ((k === j ? 1 : 0) + dt * A[k][j]), 0))));
  const B = inv.map((row) => row[0] * dt / h), C = side && inv.map((row) => row[base] * dt / side.h);
  const size = input.length, out = new Float64Array(size), step = Math.round(rate / FLOW_RATE), flow = new Float32Array(Math.ceil(size / step) * FLOWS.length);
  let x = new Float64Array(n), y = new Float64Array(n), last = 0, lastSide = 0, before = 0;
  const sum = new Float64Array(FLOWS.length);
  for (let i = 0; i < size; i++) {
    const e = input[i] + last; last = input[i];
    let e2 = 0;
    if (side) { e2 = other[i] + lastSide; lastSide = other[i]; }
    for (let j = 0; j < n; j++) { let v = B[j] * e + (side ? C[j] * e2 : 0); for (let k = 0; k < n; k++) v += P[j * n + k] * x[k]; y[j] = v; }
    [x, y] = [y, x];
    const u = x[end], iTone = (x[1] - x[2]) / tone, iLow = u / low, iAmp = u / amp, iCable = cable * (u - before) * rate, rest = iCable + iAmp;
    out[i] = before = u;
    sum[0] += (iTone + iLow + rest) ** 2; sum[1] += iTone * iTone; sum[2] += (iLow + rest) ** 2; sum[3] += iLow * iLow; sum[4] += rest * rest; sum[5] += iCable * iCable; sum[6] += iAmp * iAmp;
    if ((i + 1) % step === 0 || i === size - 1) { const at = Math.floor(i / step) * FLOWS.length; for (let j = 0; j < FLOWS.length; j++) { flow[at + j] = Math.sqrt(sum[j] / step); sum[j] = 0; } }
  }
  return { out, flow };
}

/**
 * TRBX の基板の、低音・中音・高音の回路。つながり方とつまみの値はヤマハの整備書の TRBX604FM/605FM の回路図と部品一覧
 * 図の字がつぶれて読めない値は推定: ends・split の抵抗、コンデンサ5つ、合流の先の抵抗。効く高さと強さは、この推定で決まる
 *   入口 → 抵抗 → つまみ → 抵抗 → 出口 の列が3つ並び、つまみの真ん中を増幅の入口へ集める。真ん中（0.5）なら、どの高さの音も変わらない
 */
const EQ = { low: { pot: 50e3, ends: 6800, across: 68e-9 }, mid: { pot: 50e3, ends: 3300, across: 22e-9, wiper: 33e-9 }, high: { pot: 10e3, ends: 1000, wiper: 3.3e-9 }, lowWiper: 1000, join: 22e3, back: 47e-12 };
/** knobs = { low, mid, high } 0〜1。wave = 音量のつまみの後の電圧。返すもの: out と、つまみへ流れる電流 current（1標本ずつ） */
export function equalize(wave, rate, { low, mid, high }) {
  const IN = -1, SUM = -2, OUT = 10, JOIN = 9, n = 11; // 番号の 0〜8 は、つまみ3つの [入口の側, 出口の側, 真ん中]。SUM は増幅の入口で、いつも 0V
  const A = Array.from({ length: n }, () => Array(n).fill(0)), B = Array(n).fill(0), caps = [];
  const link = (p, q, g) => { for (const [a, b] of [[p, q], [q, p]]) { const row = a === SUM ? OUT : a >= 0 && a < OUT ? a : -1; if (row < 0) continue; if (a >= 0) A[row][a] += g; if (b === IN) B[row] += g; else if (b >= 0) A[row][b] -= g; } };
  const cap = (p, q, c) => { link(p, q, 2 * c * rate); caps.push({ p, q, g: 2 * c * rate }); };
  [[EQ.low, low], [EQ.mid, mid], [EQ.high, high]].forEach(([part, turn], i) => {
    const [a, b, w] = [i * 3, i * 3 + 1, i * 3 + 2];
    link(IN, a, 1 / part.ends); link(b, OUT, 1 / part.ends);
    link(a, w, 1 / Math.max(1, part.pot * (1 - turn))); link(w, b, 1 / Math.max(1, part.pot * turn));
    if (part.across) cap(a, b, part.across);
  });
  link(2, JOIN, 1 / EQ.lowWiper); cap(5, JOIN, EQ.mid.wiper); link(JOIN, SUM, 1 / EQ.join); cap(8, SUM, EQ.high.wiper); cap(SUM, OUT, EQ.back);
  const inv = inverse(A), solve = inv.map((row) => row.reduce((sum, v, j) => sum + v * B[j], 0));
  const push = inv.map((row) => caps.map(({ p, q }) => (p === SUM ? row[OUT] : row[p]) - (q === SUM ? row[OUT] : q === OUT ? 0 : row[q]))); // コンデンサにたまった分
  const k = caps.length, kept = new Float64Array(k), next = new Float64Array(k), size = wave.length, out = new Float64Array(size), current = new Float64Array(size);
  const at = (i, u) => { let v = solve[i] * u; for (let j = 0; j < k; j++) v += push[i][j] * kept[j]; return v; };
  for (let i = 0; i < size; i++) {
    const u = wave[i];
    for (let j = 0; j < k; j++) { const { p, q, g } = caps[j]; next[j] = 2 * g * ((p === SUM ? 0 : at(p, u)) - (q === SUM ? 0 : at(q, u))) - kept[j]; }
    out[i] = -at(OUT, u); // 裏返しに増幅するので、向きを戻す
    current[i] = (u - at(0, u)) / EQ.low.ends + (u - at(3, u)) / EQ.mid.ends + (u - at(6, u)) / EQ.high.ends;
    kept.set(next);
  }
  return { out, current };
}

/** 弦の横の位置 x（mm）での、駒からピックアップまでの距離（mm）。slant = 傾き、pair = 左右でずれた2つに分かれるときのずれ */
export const spotOf = (u, x) => u.y + u.slant * x + (x < 0 ? u.pair : -u.pair);

const MAGNET = 0.0024; // 磁石の筒の半径（m）
const LEVELS = { gt: 0.2, ba: 0.09, ac: 0.009 }; // 楽器の種類ごとの、聞きやすい大きさへの倍率
/**
 * 1音の波形（Float32Array）
 * note = { string: 低い弦からの番号, fret, force: 弾く強さ 0.4〜2（1 がふつう）, at: 弾く位置（駒から m）, tool: 弾く物（handOf）, picks: 使うピックアップの番号, thin: そのうちコンデンサ越しにつなぐ番号（無ければ null）, tone・volume: つまみ 0〜1, eq: { on, low, mid, high }（TRBX だけ）, turns: 役目ごとのつまみ（あれば tone・volume・eq の代わり）, on: TRBX のアクティブ, set・flip: 切り替えの位置（下）, seconds }
 */
export const pluck = (sound, note, rate) => sing(sound, note, rate).wave;
/** ジャズマスターとジャガーの、上の角の回路。フロントだけが、専用の音量（1MΩ）とトーン（50kΩ、どちらも B カーブ）を通る */
const rhythmOf = (sound) => ({ ...sound, pot: 1e6, loud: 'B', tonePot: { value: 50e3, curve: 'B' }, cap: 22e-9 });
/**
 * ハムバッカーのコイルを1つだけ使う。2つのコイルは直列なので、巻きの抵抗とインダクタンスは半分になる。keep = 残すコイル（0 駒側、1 ネック側）
 * leak = もう1つのコイルの両端につなぐ抵抗（Ω）。短絡しないので、低い音はそのコイルからも少し出る。残りの回路から見ると、高い音ではほぼこの抵抗だけが直列に入る。コイルどうしの結合は入れていない
 */
function splitOf(k, { keep, leak }) {
  const r = k.r / 2, h = k.h / 2, one = { ...k, coils: [k.coils[keep]], h, r, share: 0.5 };
  if (!leak) return one;
  const all = r * 1000 + leak;
  return { ...one, coils: [k.coils[keep], k.coils[1 - keep]], r: r + leak / 1000, weak: { gain: leak / all, turn: all / h } };
}
/** 波形と、回路の所ごとの電流（アコースティックは null）。set = 切り替えの位置（sound.switches の id ごと）、flip = 2つ目のピックアップを逆相にするか */
export function sing(sound, { string, fret = 0, force = 1, at, tool, picks, thin = null, tone = 1, volume = 1, eq = null, turns = null, on = true, set = {}, flip = false, load = AMP, seconds = 5, fading = 0.25 }, rate = 44100) {
  const size = Math.ceil(seconds * rate);
  const out = new Float32Array(size);
  const move = swing(sound, { string, fret, force, at, tool }, rate), s = move.string;
  let wave, flow = null;
  if (sound.acoustic) {
    const [push] = ring(move, [(q) => s.tension * q.k], size, rate); // 駒が受ける力
    wave = new Float64Array(size);
    for (const { f, mass, q, out: weight } of sound.wood.plates) {
      if (f > rate * 0.4) continue;
      const w = 2 * PI * f / rate, r = Math.exp(-w / (2 * q)), a1 = 2 * r * Math.cos(w), a2 = -r * r, gain = weight / mass * r * Math.sin(w);
      let [y1, y2] = [0, 0];
      let before = 0;
      for (let i = 0; i < size; i++) { // 板の速さ。力の変わり方を入れて、低い音がこもるのを防ぐ
        const y = a1 * y1 + a2 * y2 + gain * (push[i] - before);
        wave[i] += y; before = push[i]; y2 = y1; y1 = y;
      }
    }
  } else {
    const rhythm = Boolean(set.rhythm);
    const chosen = (rhythm ? [0] : picks || sound.choices[sound.start]).filter((i) => sound.pickups[i]), used = chosen.map((i) => sound.pickups[i]), apart = chosen.indexOf(thin);
    if (!used.length || set.standby) return { wave: out, flow };
    const kinds = used.map((u, i) => { const k = rewind(u.kind, sound.wind); return sound.split && k.coils.length > 1 && (set[`split${chosen[i]}`] || (sound.split.joined && chosen.length > 1)) ? splitOf(k, sound.split) : k; });
    const coils = used.flatMap((u, i) => kinds[i].coils.map((dx, n) => ({ x: (spotOf(u, s.x) + dx) / 1000, weak: n ? kinds[i].weak : null, k: kinds[i], share: kinds[i].share ?? 1 / kinds[i].coils.length, own: i })));
    const { box } = sound.wood;
    const rows = ring(move, [...coils.map(({ x, k }) => (q) => { const half = q.k * k.wide / 2000; return Math.sin(q.k * x) * Math.sin(half) / half; }), ...(box ? [(q) => (q.side ? 0 : s.tension * q.k)] : [])], size, rate);
    if (box) shake(rows, rows.pop(), box, coils.map(({ x }) => x), move.L, rate);
    const hands = turns && handsOf(sound, chosen, turns, on), waves = hands?.parallel && used.map(() => new Float64Array(size)); // つまみがピックアップごとに付く形は、混ぜずに回路へ渡す
    if (hands) ({ tone, volume, eq } = hands);
    if (rhythm && turns) [tone, volume] = [turns.RT ?? 1, turns.RV ?? 1];
    wave = new Float64Array(size);
    const other = apart < 0 ? null : new Float64Array(size); // コンデンサ越しのピックアップも混ぜない
    rows.forEach((row, j) => { // 磁石の筒の端から離れるほど、磁束は弱い。近づくほど急に強くなるので波形がゆがむ。変わる速さが電圧になる
      const { x, k, share, own, weak } = coils[j], into = waves ? waves[own] : own === apart ? other : wave, gap = gapOf(sound, k, x, string, fret ?? 0), r2 = MAGNET * MAGNET;
      const slope = (flip && own === 1 ? -1 : 1) * r2 / (gap * gap + r2) ** 1.5, gain = k.level * share * s.pull * rate / (other || waves ? 1 : used.length) / slope;
      const flux = (z) => 1 - z / Math.sqrt(z * z + r2);
      const ease = weak ? 1 - Math.exp(-weak.turn / rate) : 1; // 抵抗越しのコイルは、高い音ほど出ない
      let before = flux(gap), kept = 0;
      for (let i = 0; i < size; i++) { const now = flux(Math.max(0.0003, gap + row[i])); const made = (now - before) * gain; before = now; if (weak) into[i] += kept += (made * weak.gain - kept) * ease; else into[i] += made; }
    });
    const net = netOf(rhythm ? rhythmOf(sound) : sound, kinds, { tone, volume, eq, thin: other ? apart : null, load });
    const held = sound.held || set.held ? chosen.indexOf(1) : -1;
    const solved = waves ? solve(meshOf(sound, kinds, hands, load, { filter: FILTERS[set.filter ?? 1], held: held < 0 ? null : held }), waves, rate) : (set.cut && !rhythm) || sound.bleed ? solve(cutMesh(net, { cut: set.cut ? CUT : null, bleed: sound.bleed }), [wave], rate) : circuit(wave, rate, net, other);
    wave = net.after === 1 ? solved.out : solved.out.map((x) => x * net.after);
    flow = solved.flow;
    if (eq?.on) { // 増幅の先は電流が桁違いに大きい。つまみの抵抗の比でそろえ、トーンの電流の所に入れる
      const { out: made, current } = equalize(wave, rate, eq), step = Math.round(rate / FLOW_RATE), share = EQ.mid.ends / sound.pot;
      wave = made;
      for (let i = 0; i < size; i += step) { let sum = 0; for (let j = i; j < Math.min(size, i + step); j++) sum += current[j] ** 2; flow[i / step * FLOWS.length + 1] = Math.sqrt(sum / step) * share; }
    }
  }
  const gain = LEVELS[sound.acoustic ? 'ac' : sound.pre];
  const fade = Math.min(size, Math.floor(rate * fading)); // 終わりで切れる音を防ぐ
  for (let i = 0; i < size; i++) out[i] = wave[i] * gain * Math.min(1, (size - i) / fade);
  return { wave: out, flow, sway: swayOf(move), kick: sound.float ? kickOf(sound.float, sound.scale, string, move, rate) : null };
}
/** 正面から見える、板と平行な揺れ。弦が外れたときの倍音ごとの [波の数, 振れ幅（m）, 1秒あたりの減り方]。list の幅は、ピックアップが拾う分まで小さくしてあるので戻す。lean = 弾く力の、板と平行な分と垂直な分の比 */
function swayOf({ list, line, gone, L, lean }) {
  const from = Math.max(0, gone) * list.length;
  return { L, modes: list.flatMap((q, m) => (q.side && q.n <= 6 ? [[q.k, Math.abs(line[from + m]) / SIDE.level * lean, q.decay]] : [])) };
}

/** spec（instrument_sound.js の soundOf）に、木の揺れを解いたものを足す */
export const prepare = (spec) => {
  const wood = buildBody(spec.frame);
  return { ...spec, wood: spec.float ? { ...wood, bridge: (f) => wood.bridge(f) + yieldOf(spec.float, f) } : wood };
};

/* ----- Worker として動くとき。{ spec } で楽器を替え、{ id, note, rate } で1音を頼む。{ id, wave, flow, sway, kick } を返す ----- */
if (typeof WorkerGlobalScope !== 'undefined') {
  let sound = null;
  self.onmessage = ({ data }) => {
    if (data.spec) { sound = prepare(data.spec); return; }
    const { wave, flow, sway, kick } = sing(sound, data.note, data.rate);
    self.postMessage({ id: data.id, wave, flow, sway, kick }, [wave.buffer, ...(flow ? [flow.buffer] : [])]);
  };
}
